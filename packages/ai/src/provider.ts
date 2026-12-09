import { isIP } from 'node:net';
import { z } from 'zod';
import { providerUsageSchema, type ProviderTextRequest, type ProviderTextResult, type TextProviderAdapter } from './contracts';

/** Safe categories only: never retain provider bodies, endpoints or credentials. */
export class AiProviderError extends Error {
  constructor(readonly code: 'unavailable' | 'timeout' | 'invalid_output' | 'cancelled', readonly retryable = false) {
    super(`AI provider ${code}`);
    this.name = 'AiProviderError';
  }
}

/** Resolves/rejects on deadline even if an injected implementation ignores abort. */
export async function bounded<T>(
  operation: (signal: AbortSignal) => Promise<T>, timeoutMs: number, parent?: AbortSignal,
): Promise<T> {
  if (parent?.aborted) throw new AiProviderError('cancelled');
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    abort = () => { controller.abort(); reject(new AiProviderError('cancelled')); };
    parent?.addEventListener('abort', abort, { once: true });
    timer = setTimeout(() => { controller.abort(); reject(new AiProviderError('timeout', true)); }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new AiProviderError('cancelled');
      return operation(controller.signal);
    }), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
    if (abort) parent?.removeEventListener('abort', abort);
  }
}

export interface HttpTextAdapterOptions {
  id: string;
  model: string;
  /** Trusted operator configuration only, never derived from user input. */
  endpoint: string;
  /** Exact HTTPS origins approved by the operator for external processing. */
  allowedOrigins: readonly string[];
  apiKey?: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
  fetch?: typeof fetch;
}
const adapterEnvelope = z.object({ output: z.unknown(), usage: providerUsageSchema.optional() }).strict()
  .refine((value) => value.output !== undefined, 'Missing output');
const metadataText = z.string().min(1).max(160).regex(/^[a-zA-Z0-9._:/-]+$/u);

/**
 * Generic JSON text gateway contract; not a claim of support for any vendor API.
 * POST { model, task, system, input, promptVersion, maxOutputTokens }.
 * Response { output: object|string, usage?: { inputTokens, outputTokens, costMicros } }.
 * Redirects are rejected, so credentials cannot follow a redirect elsewhere.
 */
export function createHttpTextAdapter(options: HttpTextAdapterOptions): TextProviderAdapter {
  let endpoint: URL;
  try { endpoint = new URL(options.endpoint); } catch { throw new Error('Invalid AI endpoint configuration'); }
  const host = endpoint.hostname.toLowerCase().replace(/^\[|\]$/gu, '');
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash
    || isIP(host) || !host.includes('.') || host === 'localhost' || host.endsWith('.localhost')
    || host.endsWith('.local') || host.endsWith('.internal')
    || !options.allowedOrigins.includes(endpoint.origin)) throw new Error('Unapproved AI endpoint configuration');
  const id = z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/u).parse(options.id);
  const model = metadataText.parse(options.model);
  const timeoutMs = z.number().int().min(1).max(15000).parse(options.timeoutMs ?? 5000);
  const maxResponseBytes = z.number().int().min(100).max(262144).parse(options.maxResponseBytes ?? 65536);
  if (options.apiKey && /[\r\n]/u.test(options.apiKey)) throw new Error('Invalid AI credential configuration');
  const requestFetch = options.fetch ?? fetch;
  const target = endpoint.toString();
  const apiKey = options.apiKey;
  return {
    metadata: Object.freeze({ id, model, capabilities: Object.freeze(['text'] as const), external: true }),
    async generateText(request: ProviderTextRequest): Promise<ProviderTextResult> {
      try {
        return await bounded(async (signal) => {
          const response = await requestFetch(target, {
            method: 'POST', redirect: 'error', signal,
            headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
            body: JSON.stringify({ model, task: request.task, system: request.system, input: request.input,
              promptVersion: request.promptVersion, maxOutputTokens: request.maxOutputTokens }),
          });
          if (!response.ok) {
            if (response.body) await response.body.cancel();
            throw new AiProviderError('unavailable', response.status === 429 || response.status >= 500);
          }
          if (!/^application\/json(?:\s*;|$)/iu.test(response.headers.get('content-type') ?? '')) {
            if (response.body) await response.body.cancel();
            throw new AiProviderError('invalid_output');
          }
          const reader = response.body?.getReader();
          if (!reader) throw new AiProviderError('invalid_output');
          let size = 0;
          const chunks: Uint8Array[] = [];
          try {
            while (true) {
              const chunk = await reader.read();
              if (chunk.done) break;
              size += chunk.value.byteLength;
              if (size > maxResponseBytes) {
                await reader.cancel();
                throw new AiProviderError('invalid_output');
              }
              chunks.push(chunk.value);
            }
          } finally { reader.releaseLock(); }
          const parsed = adapterEnvelope.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
          if (!parsed.success) throw new AiProviderError('invalid_output');
          return { output: parsed.data.output, usage: parsed.data.usage };
        }, timeoutMs, request.signal);
      } catch (error) {
        if (error instanceof AiProviderError) throw error;
        // Neither underlying network exceptions nor provider response text escape.
        if (error instanceof SyntaxError) throw new AiProviderError('invalid_output');
        throw new AiProviderError('unavailable', true);
      }
    },
  };
}
