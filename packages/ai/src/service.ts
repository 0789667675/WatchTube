import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  creatorAssistantRequestSchema, creatorAssistantResultSchema, creatorSuggestionsSchema, providerUsageSchema,
  type AiMetric, type CreatorAssistantResult, type CreatorContext, type CreatorSuggestions,
  type ProviderUsage, type TextProviderAdapter, type UnavailableReason,
} from './contracts';
import { aiPolicySchema, type AiPolicyInput } from './policy';
import { InMemoryUsageStore, reservationResultSchema, type UsageStore } from './governance';
import { CREATOR_PROMPT_VERSION, CREATOR_SYSTEM_PROMPT } from './prompts';
import { AiProviderError, bounded } from './provider';
import { containsSensitiveInput, safeCreatorSuggestions, type SafetyPolicy } from './safety';

export interface AiServiceOptions {
  policy?: AiPolicyInput;
  providers?: readonly TextProviderAdapter[];
  /** Task-specific route. No model or provider selection is taken from request JSON. */
  creatorProviderId?: string;
  store?: UsageStore;
  environment?: 'development' | 'test' | 'production';
  /** Required in production: >=32 bytes, server-only, stable across replicas. */
  privacyKey?: Uint8Array;
  isKilled?: () => boolean;
  isProviderKilled?: (providerId: string) => boolean;
  safety?: SafetyPolicy;
  onMetric?: (metric: AiMetric) => void | Promise<void>;
  now?: () => number;
}
export interface AiService {
  suggestCreator(context: CreatorContext, request: unknown): Promise<CreatorAssistantResult>;
  /** Removes local cached content and cancels local outstanding work for a user. */
  forgetUser(userId: string): void;
  /** Clears local cache and aborts outstanding work. Does not reset quota counters. */
  dispose(): void;
}
const TASK = 'creator-suggestions' as const;
const contextSchema = z.object({ userId: z.string().trim().min(1).max(200) });
const metadataSchema = z.object({ id: z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/u), model: z.string().regex(/^[a-zA-Z0-9._:/-]{1,160}$/u), external: z.boolean() });
const unavailable = (reason: UnavailableReason): CreatorAssistantResult => ({
  status: 'unavailable', source: 'none', reason, requiresReview: true,
});
function passesPolicy<T>(check: ((value: T) => boolean) | undefined, value: T): boolean {
  if (!check) return true;
  try {
    const decision: unknown = check(value);
    if (typeof decision === 'boolean') return decision;
    // A wrongly injected async policy fails closed without unhandled rejection.
    Promise.resolve(decision).catch(() => {});
    return false;
  } catch { return false; }
}

export function createAiService(options: AiServiceOptions = {}): AiService {
  if (typeof window !== 'undefined') throw new Error('AI service is server-only');
  const policy = aiPolicySchema.parse(options.policy ?? {});
  const now = options.now ?? Date.now;
  const production = options.environment === 'production' || process.env.NODE_ENV === 'production';
  const store = options.store ?? new InMemoryUsageStore();
  const privacyKey = Buffer.from(options.privacyKey ?? randomBytes(32));
  const governanceReady = !production || Boolean(store.durable && store.atomic && options.privacyKey && options.privacyKey.length >= 32);
  const providers = options.providers ?? [];
  const selected = options.creatorProviderId
    ? providers.find((provider) => provider.metadata.id === options.creatorProviderId)
    : providers.find((provider) => provider.metadata.capabilities.includes('text'));
  const provider = selected && selected.metadata.capabilities.includes('text') && metadataSchema.safeParse(selected.metadata).success ? selected : undefined;
  const cache = new Map<string, { scope: string; expires: number; suggestions: CreatorSuggestions; timer: ReturnType<typeof setTimeout> }>();
  const removeCached = (key: string) => {
    const entry = cache.get(key);
    if (entry) clearTimeout(entry.timer);
    cache.delete(key);
  };
  const pending = new Map<string, { scope: string; controller: AbortController; promise: Promise<CreatorAssistantResult> }>();
  let failures = 0;
  let openUntil = 0;
  let accountingFailed = false;
  let disposed = false;
  const digest = (value: string) => createHmac('sha256', privacyKey).update(value).digest('hex');
  const userScope = (userId: string) => digest(JSON.stringify(['user', userId]));
  const metric = (value: Omit<AiMetric, 'task' | 'promptVersion'>) => {
    try {
      Promise.resolve(options.onMetric?.({ ...value, task: TASK, promptVersion: CREATOR_PROMPT_VERSION })).catch(() => {});
    } catch { /* Observability never breaks optional tasks. */ }
  };
  const guard = (): UnavailableReason | undefined => {
    if (disposed) return 'disabled';
    try {
      if (options.isKilled?.() || (provider && options.isProviderKilled?.(provider.metadata.id))) return 'kill_switch';
    } catch { return 'governance_unavailable'; }
    if (!policy.enabled || !policy.creatorAssistantEnabled) return 'disabled';
    if (!governanceReady) return 'durable_store_required';
    if (accountingFailed) return 'governance_unavailable';
    if (!provider) return 'no_provider';
    if (provider.metadata.external && !policy.externalProcessingApproved) return 'disabled';
    return undefined;
  };
  const circuitFailed = () => {
    failures += 1;
    if (failures >= policy.circuitFailureThreshold) openUntil = now() + policy.circuitResetMs;
  };
  const record = async (reservationId: string, outcome: 'success' | 'failure', usage?: ProviderUsage) => {
    try { await bounded(() => store.record({ reservationId, outcome, usage }), 1000); }
    catch { accountingFailed = true; }
  };
  const generate = async (scope: string, input: string, signal: AbortSignal): Promise<CreatorAssistantResult> => {
    if (!provider) return unavailable('no_provider');
    for (let attempt = 1; attempt <= policy.maxAttempts; attempt += 1) {
      const refusal = guard();
      if (refusal) return unavailable(refusal);
      if (signal.aborted) return unavailable('request_cancelled');
      if (openUntil > now()) return unavailable('circuit_open');
      const reservationId = randomUUID();
      try {
        const reservation = reservationResultSchema.parse(await bounded(() => store.reserve({
          id: reservationId, userScope: scope, task: TASK, now: now(), maxCostMicros: policy.maxCostMicrosPerAttempt,
          limits: { userTaskPerMinute: policy.userTaskRequestsPerMinute, userTaskPerDay: policy.userTaskRequestsPerDay,
            taskPerDay: policy.taskRequestsPerDay, dailyBudgetMicros: policy.dailyBudgetMicros },
        }), 1000, signal));
        if (!reservation.allowed) return unavailable(reservation.reason);
      } catch { return unavailable(signal.aborted ? 'request_cancelled' : 'governance_unavailable'); }
      const afterReservation = guard();
      if (afterReservation || signal.aborted) return unavailable(afterReservation ?? 'request_cancelled');
      const started = now();
      let usage: ProviderUsage | undefined;
      try {
        const response = await bounded((attemptSignal) => provider.generateText({
          task: TASK, system: CREATOR_SYSTEM_PROMPT, input, promptVersion: CREATOR_PROMPT_VERSION,
          maxOutputTokens: policy.maxOutputTokens, signal: attemptSignal,
        }), policy.timeoutMs, signal);
        if (response.usage !== undefined) {
          const checked = providerUsageSchema.safeParse(response.usage);
          if (!checked.success) throw new AiProviderError('invalid_output');
          usage = checked.data;
        }
        if ((usage?.costMicros ?? 0) > policy.maxCostMicrosPerAttempt) {
          // A broken cost bound prevents any later dispatch from this service.
          accountingFailed = true;
          await record(reservationId, 'failure', usage);
          metric({ outcome: 'failure', reason: 'budget_exceeded', providerId: provider.metadata.id, model: provider.metadata.model,
            latencyMs: Math.max(0, now() - started), attempt, reservedCostMicros: policy.maxCostMicrosPerAttempt, usage });
          return unavailable('budget_exceeded');
        }
        let output = response.output;
        if (typeof output === 'string') {
          if (Buffer.byteLength(output, 'utf8') > 65536) throw new AiProviderError('invalid_output');
          try { output = JSON.parse(output); } catch { throw new AiProviderError('invalid_output'); }
        }
        const parsed = creatorSuggestionsSchema.safeParse(output);
        if (!parsed.success) throw new AiProviderError('invalid_output');
        const safe = safeCreatorSuggestions(parsed.data) && passesPolicy(options.safety?.allowSuggestions, parsed.data);
        await record(reservationId, safe ? 'success' : 'failure', usage);
        const finalRefusal = guard();
        if (finalRefusal || signal.aborted) return unavailable(finalRefusal ?? 'request_cancelled');
        if (!safe) return unavailable('safety_blocked');
        failures = 0;
        openUntil = 0;
        metric({ outcome: 'success', providerId: provider.metadata.id, model: provider.metadata.model,
          latencyMs: Math.max(0, now() - started), attempt, reservedCostMicros: policy.maxCostMicrosPerAttempt, usage });
        return creatorAssistantResultSchema.parse({ status: 'suggestions', source: 'ai', suggestions: parsed.data,
          promptVersion: CREATOR_PROMPT_VERSION, requiresReview: true, cached: false });
      } catch (error) {
        await record(reservationId, 'failure', usage);
        const safeError = error instanceof AiProviderError ? error : new AiProviderError('unavailable');
        const reason: UnavailableReason = signal.aborted || safeError.code === 'cancelled' ? 'request_cancelled'
          : safeError.code === 'timeout' ? 'timeout' : safeError.code === 'invalid_output' ? 'invalid_output' : 'provider_unavailable';
        if (reason !== 'request_cancelled') circuitFailed();
        metric({ outcome: 'failure', reason, providerId: provider.metadata.id, model: provider.metadata.model,
          latencyMs: Math.max(0, now() - started), attempt, reservedCostMicros: policy.maxCostMicrosPerAttempt, usage });
        if (!safeError.retryable || attempt >= policy.maxAttempts || signal.aborted) return unavailable(reason);
        if (policy.retryDelayMs) {
          try { await bounded(() => new Promise<void>((resolve) => setTimeout(resolve, policy.retryDelayMs)), policy.retryDelayMs + 50, signal); }
          catch { return unavailable('request_cancelled'); }
        }
      }
    }
    return unavailable('provider_unavailable');
  };
  return {
    async suggestCreator(context, rawRequest) {
      const checkedContext = contextSchema.safeParse(context);
      const parsed = creatorAssistantRequestSchema.safeParse(rawRequest);
      if (!checkedContext.success || !parsed.success) return unavailable('invalid_request');
      if (!parsed.data.consentToExternalProcessing) return unavailable('consent_required');
      if (context.signal?.aborted) return unavailable('request_cancelled');
      const refusal = guard();
      if (refusal) { metric({ outcome: 'rejected', reason: refusal, latencyMs: 0 }); return unavailable(refusal); }
      const { title, description, tags } = parsed.data;
      const metadata = { title, description, tags: [...new Set(tags)] };
      const input = JSON.stringify(metadata);
      try {
        if (containsSensitiveInput(input) || !passesPolicy(options.safety?.allowInput, metadata)) return unavailable('safety_blocked');
      } catch { return unavailable('safety_blocked'); }
      const scope = userScope(checkedContext.data.userId);
      const key = digest(JSON.stringify([scope, TASK, CREATOR_PROMPT_VERSION, provider?.metadata.id, provider?.metadata.model, input]));
      for (const [cacheKey, entry] of cache) if (entry.expires <= now()) removeCached(cacheKey);
      const cached = cache.get(key);
      if (cached) {
        metric({ outcome: 'cache_hit', latencyMs: 0 });
        return { status: 'suggestions', source: 'ai', suggestions: structuredClone(cached.suggestions),
          promptVersion: CREATOR_PROMPT_VERSION, requiresReview: true, cached: true };
      }
      const existing = pending.get(key);
      // Requests with caller signals are not deduplicated: one caller must not cancel another.
      if (existing && !context.signal) return structuredClone(await existing.promise);
      if (pending.size >= policy.maxConcurrentRequests) return unavailable('rate_limited');
      const controller = new AbortController();
      const abort = () => controller.abort();
      context.signal?.addEventListener('abort', abort, { once: true });
      const pendingKey = context.signal ? `${key}:${randomUUID()}` : key;
      const totalDeadlineMs = Math.max(
        500,
        policy.timeoutMs * policy.maxAttempts + policy.retryDelayMs * (policy.maxAttempts - 1),
      );
      const promise = bounded(
        (deadlineSignal) => generate(scope, input, deadlineSignal),
        totalDeadlineMs,
        controller.signal,
      ).catch((error) => {
        if (error instanceof AiProviderError && error.code === 'timeout') return unavailable('timeout');
        return unavailable(controller.signal.aborted ? 'request_cancelled' : 'provider_unavailable');
      }).then((result) => {
        if (result.status === 'suggestions' && policy.cacheTtlMs > 0 && !controller.signal.aborted) {
          removeCached(key);
          if (cache.size >= policy.maxCacheEntries) removeCached(cache.keys().next().value!);
          const timer = setTimeout(() => cache.delete(key), policy.cacheTtlMs);
          timer.unref();
          cache.set(key, { scope, expires: now() + policy.cacheTtlMs, suggestions: structuredClone(result.suggestions), timer });
        }
        return result;
      }).finally(() => {
        pending.delete(pendingKey);
        context.signal?.removeEventListener('abort', abort);
      });
      pending.set(pendingKey, { scope, controller, promise });
      return structuredClone(await promise);
    },
    forgetUser(userId) {
      const scope = userScope(userId);
      for (const [key, entry] of cache) if (entry.scope === scope) removeCached(key);
      for (const entry of pending.values()) if (entry.scope === scope) entry.controller.abort();
    },
    dispose() {
      disposed = true;
      for (const key of cache.keys()) removeCached(key);
      for (const entry of pending.values()) entry.controller.abort();
    },
  };
}
