import {
  createAiService,
  createAiTextTaskService,
  createOpenAiCompatibleTextAdapter,
  type AiMetric,
  type AiServiceOptions,
  type TextProviderAdapter,
} from '@watchtube/ai';
import { lazyRedisCommands } from '../runtime/queues';
import { createRedisAiUsageStore } from './aiUsageStore';

function optionalInteger(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    console.error(`[AI] Invalid optional configuration ${name}; AI features are disabled.`);
    return fallback;
  }
  return value;
}

function configuredProvider(): TextProviderAdapter | undefined {
  const endpoint = process.env.WATCHTUBE_AI_CHAT_COMPLETIONS_URL?.trim();
  const model = process.env.WATCHTUBE_AI_MODEL_ID?.trim();
  if (!endpoint && !model) return undefined;
  if (!endpoint || !model) {
    console.error('[AI] Provider URL and model must both be configured; AI features are disabled.');
    return undefined;
  }
  try {
    const origin = new URL(endpoint).origin;
    return createOpenAiCompatibleTextAdapter({
      id: 'watchtube-self-hosted',
      model,
      endpoint,
      allowedOrigins: [origin],
      apiKey: process.env.WATCHTUBE_AI_API_KEY,
      allowPrivateNetwork: process.env.WATCHTUBE_AI_ALLOW_PRIVATE_ENDPOINTS === '1',
    });
  } catch {
    console.error('[AI] Provider configuration is invalid; AI features are disabled.');
    return undefined;
  }
}

function configuredPrivacyKey(): Uint8Array | undefined {
  const value = process.env.WATCHTUBE_AI_PRIVACY_KEY;
  if (!value) return undefined;
  const key = Buffer.from(value, 'utf8');
  if (key.byteLength < 32) {
    console.error('[AI] Privacy key must contain at least 32 bytes; production AI remains disabled.');
    return undefined;
  }
  return key;
}

function configuredUsageStore() {
  if (process.env.WATCHTUBE_AI_GOVERNANCE_DURABILITY_APPROVED !== '1') return undefined;
  if (!process.env.REDIS_URL?.trim() && !process.env.REDIS_HOST?.trim()) {
    console.error('[AI] Durable usage accounting requires Redis configuration; AI features are disabled.');
    return undefined;
  }
  return createRedisAiUsageStore((script, numberOfKeys, ...args) =>
    lazyRedisCommands.eval(script, numberOfKeys, ...args));
}

function logMetric(metric: AiMetric): void {
  console.info(JSON.stringify({
    event: 'watchtube.ai.metric',
    task: metric.task,
    outcome: metric.outcome,
    reason: metric.reason,
    providerId: metric.providerId,
    model: metric.model,
    promptVersion: metric.promptVersion,
    latencyMs: metric.latencyMs,
    attempt: metric.attempt,
    usage: metric.usage,
  }));
}

const provider = configuredProvider();
const store = configuredUsageStore();
const privacyKey = configuredPrivacyKey();
const enabled = process.env.WATCHTUBE_AI_ENABLED === '1';
const externalProcessingApproved = process.env.WATCHTUBE_AI_EXTERNAL_PROCESSING_APPROVED === '1';
const environment: 'production' | 'test' | 'development' = process.env.NODE_ENV === 'production'
  ? 'production'
  : process.env.NODE_ENV === 'test' ? 'test' : 'development';
const policy = {
  enabled,
  creatorAssistantEnabled: process.env.WATCHTUBE_AI_CREATOR_ENABLED === '1',
  chatAssistantEnabled: process.env.WATCHTUBE_AI_CHAT_ENABLED === '1',
  semanticSearchEnabled: process.env.WATCHTUBE_AI_SEMANTIC_SEARCH_ENABLED === '1',
  contentUnderstandingEnabled: process.env.WATCHTUBE_AI_CONTENT_UNDERSTANDING_ENABLED === '1',
  moderationAssistantEnabled: process.env.WATCHTUBE_AI_MODERATION_ENABLED === '1',
  recommendationsEnabled: process.env.WATCHTUBE_AI_RECOMMENDATIONS_ENABLED === '1',
  externalProcessingApproved,
  dailyBudgetMicros: optionalInteger('WATCHTUBE_AI_DAILY_BUDGET_MICROS', 0, 0, Number.MAX_SAFE_INTEGER),
  maxCostMicrosPerAttempt: optionalInteger('WATCHTUBE_AI_MAX_COST_MICROS_PER_ATTEMPT', 100000, 1, 1000000000),
  timeoutMs: optionalInteger('WATCHTUBE_AI_TIMEOUT_MS', 8000, 1, 15000),
  maxOutputTokens: optionalInteger('WATCHTUBE_AI_MAX_OUTPUT_TOKENS', 1200, 64, 4096),
};
const commonOptions: AiServiceOptions = {
  policy,
  ...(provider ? { providers: [provider], creatorProviderId: provider.metadata.id } : {}),
  ...(store ? { store } : {}),
  environment,
  ...(privacyKey ? { privacyKey } : {}),
  onMetric: logMetric,
};

const creator = createAiService(commonOptions);
const text = createAiTextTaskService({
  policy,
  provider,
  ...(store ? { store } : {}),
  environment,
  ...(privacyKey ? { privacyKey } : {}),
  onMetric: logMetric,
});
const productionGovernanceReady = environment !== 'production'
  || Boolean(store && privacyKey && privacyKey.byteLength >= 32);

export const aiRuntime = {
  creator,
  text,
  capabilities() {
    const baseEnabled = enabled && Boolean(provider) && externalProcessingApproved
      && policy.dailyBudgetMicros > 0 && productionGovernanceReady;
    return {
      creatorAssistant: {
        enabled: baseEnabled && policy.creatorAssistantEnabled,
        configuredProvider: Boolean(provider),
        localFallback: true,
        requiresConsent: true,
      },
      chatAssistant: {
        enabled: baseEnabled && policy.chatAssistantEnabled,
        configuredProvider: Boolean(provider),
        requiresConsent: true,
        messagesAreEphemeral: false,
        conversationPersistence: 'account' as const,
      },
      recommendations: {
        enabled: baseEnabled && policy.recommendationsEnabled,
        strategy: 'opt-in-model-rerank-of-personalized-public-candidates',
        requiresConsent: true,
        fallback: 'personalized-behavioral-feed',
      },
      semanticSearch: {
        enabled: baseEnabled && policy.semanticSearchEnabled,
        strategy: 'model-reranking-of-public-candidates',
        embeddings: false,
      },
      contentUnderstanding: {
        enabled: baseEnabled && policy.contentUnderstandingEnabled,
        source: 'creator-supplied-transcript',
      },
      moderation: {
        enabled: baseEnabled && policy.moderationAssistantEnabled,
        strategy: 'opt-in-model-assistance-with-local-signals',
        localFallback: true,
        requiresHumanReview: true,
        automatedEnforcement: false,
      },
    };
  },
};
