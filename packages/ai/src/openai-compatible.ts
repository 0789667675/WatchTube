import { isIP } from 'node:net';
import { z } from 'zod';
import {
  providerUsageSchema,
  type ProviderTextRequest,
  type ProviderTextResult,
  type TextProviderAdapter,
} from './contracts';
import { AiProviderError, bounded } from './provider';

export interface OpenAiCompatibleAdapterOptions {
  id: string;
  model: string;
  /** Operator-configured endpoint; never derived from user input. */
  endpoint: string;
  /** Exact origins approved by the operator. */
  allowedOrigins: readonly string[];
  apiKey?: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
  allowPrivateNetwork?: boolean;
  fetch?: typeof fetch;
}

const responseSchema = z.object({
  choices: z.array(z.object({
    message: z.object({ content: z.string().min(1) }).passthrough(),
  }).passthrough()).min(1),
  usage: z.object({
    prompt_tokens: z.number().int().nonnegative().optional(),
    completion_tokens: z.number().int().nonnegative().optional(),
  }).passthrough().optional(),
}).passthrough();
const modelName = z.string().min(1).max(160).regex(/^[a-zA-Z0-9._:/-]+$/u);
const privateHostSuffixes = ['.localhost', '.local', '.internal'] as const;

function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/gu, '');
  return isIP(host) !== 0 || !host.includes('.') || host === 'localhost'
    || privateHostSuffixes.some((suffix) => host.endsWith(suffix));
}

function requiresJson(task: ProviderTextRequest['task']): boolean {
  return task !== 'chat-assistant';
}

export function createOpenAiCompatibleTextAdapter(
  options: OpenAiCompatibleAdapterOptions,
): TextProviderAdapter {
  let endpoint: URL;
  try {
    endpoint = new URL(options.endpoint);
  } catch {
    throw new Error('Invalid AI endpoint configuration');
  }
  const privateNetworkAllowed = options.allowPrivateNetwork === true;
  if (
    endpoint.protocol !== 'https:'
    || endpoint.username
    || endpoint.password
    || endpoint.search
    || endpoint.hash
    || !endpoint.pathname.endsWith('/v1/chat/completions')
    || (!privateNetworkAllowed && isPrivateHost(endpoint.hostname))
    || !options.allowedOrigins.includes(endpoint.origin)
  ) {
    throw new Error('Unapproved AI endpoint configuration');
  }
  const id = z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/u).parse(options.id);
  const model = modelName.parse(options.model);
  const timeoutMs = z.number().int().min(1).max(15000).parse(options.timeoutMs ?? 8000);
  const maxResponseBytes = z.number().int().min(100).max(262144).parse(options.maxResponseBytes ?? 65536);
  if (options.apiKey && /[\r\n]/u.test(options.apiKey)) {
    throw new Error('Invalid AI credential configuration');
  }
  const requestFetch = options.fetch ?? fetch;
  const target = endpoint.toString();
  const apiKey = options.apiKey;

  return {
    metadata: Object.freeze({
      id,
      model,
      capabilities: Object.freeze(['text'] as const),
      external: true,
    }),
    async generateText(request: ProviderTextRequest): Promise<ProviderTextResult> {
      try {
        return await bounded(async (signal) => {
          const response = await requestFetch(target, {
            method: 'POST',
            redirect: 'error',
            signal,
            headers: {
              'content-type': 'application/json',
              ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
            },
            body: JSON.stringify({
              model,
              messages: [
                { role: 'system', content: request.system },
                { role: 'user', content: request.input },
              ],
              max_tokens: request.maxOutputTokens,
              stream: false,
              ...(requiresJson(request.task) ? { response_format: { type: 'json_object' } } : {}),
            }),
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
          } finally {
            reader.releaseLock();
          }
          let payload: unknown;
          try {
            payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          } catch {
            throw new AiProviderError('invalid_output');
          }
          const parsed = responseSchema.safeParse(payload);
          if (!parsed.success) throw new AiProviderError('invalid_output');
          const usage = providerUsageSchema.safeParse({
            inputTokens: parsed.data.usage?.prompt_tokens,
            outputTokens: parsed.data.usage?.completion_tokens,
          });
          return {
            output: parsed.data.choices[0].message.content,
            ...(usage.success ? { usage: usage.data } : {}),
          };
        }, timeoutMs, request.signal);
      } catch (error) {
        if (error instanceof AiProviderError) throw error;
        throw new AiProviderError('unavailable', true);
      }
    },
  };
}
