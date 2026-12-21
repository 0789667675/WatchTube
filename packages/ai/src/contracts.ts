import { z } from 'zod';

const plainText = (max: number) => z.string().trim().min(1).max(max)
  .refine((value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(value), 'Unsupported control characters');

export const creatorAssistantRequestSchema = z.object({
  title: plainText(160),
  description: z.string().trim().max(4000).default(''),
  tags: z.array(plainText(50)).max(20).default([]),
  consentToExternalProcessing: z.boolean(),
}).strict();
export type CreatorAssistantRequest = z.input<typeof creatorAssistantRequestSchema>;

export const creatorSuggestionsSchema = z.object({
  titles: z.array(plainText(160)).min(1).max(5),
  description: plainText(4000),
  tags: z.array(plainText(50)).max(20),
  accessibilityNotes: z.array(plainText(500)).max(5),
}).strict();
export type CreatorSuggestions = z.infer<typeof creatorSuggestionsSchema>;

export const unavailableReasonSchema = z.enum([
  'disabled', 'kill_switch', 'consent_required', 'invalid_request', 'no_provider',
  'durable_store_required', 'governance_unavailable', 'rate_limited', 'budget_exceeded',
  'circuit_open', 'provider_unavailable', 'timeout', 'invalid_output', 'safety_blocked',
  'request_cancelled',
]);
export type UnavailableReason = z.infer<typeof unavailableReasonSchema>;
export const creatorAssistantResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('suggestions'), source: z.enum(['ai', 'local']),
    suggestions: creatorSuggestionsSchema, promptVersion: z.string(),
    requiresReview: z.literal(true), cached: z.boolean(),
  }).strict(),
  z.object({
    status: z.literal('unavailable'), source: z.literal('none'),
    reason: unavailableReasonSchema, requiresReview: z.literal(true),
  }).strict(),
]);
export type CreatorAssistantResult = z.infer<typeof creatorAssistantResultSchema>;

export const AI_CONSENT_NOTICE = 'If you opt in, the title, description and tags you provide will be sent to the configured AI provider to draft suggestions. Review and edit suggestions before applying them. No video or analytics is sent.';

export type AiCapability = 'text' | 'embeddings' | 'transcription' | 'classification' | 'image-understanding';
export type AiTask =
  | 'creator-suggestions'
  | 'chat-assistant'
  | 'semantic-search'
  | 'content-understanding'
  | 'moderation-assistance'
  | 'personalized-recommendations';
export interface ProviderMetadata {
  /** Internal operational identifier, not a URL or secret. */
  id: string;
  model: string;
  capabilities: readonly AiCapability[];
  external: boolean;
}
export interface ProviderTextRequest {
  task: AiTask;
  system: string;
  input: string;
  promptVersion: string;
  maxOutputTokens: number;
  signal: AbortSignal;
}
export const providerUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  /** Integer millionths of a USD, when reported by the provider. */
  costMicros: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
}).strict();
export type ProviderUsage = z.infer<typeof providerUsageSchema>;
export interface ProviderTextResult { output: unknown; usage?: ProviderUsage; }
export interface TextProviderAdapter {
  readonly metadata: ProviderMetadata;
  /** Must obey AbortSignal; never start its own retries. */
  generateText(request: ProviderTextRequest): Promise<ProviderTextResult>;
}
export interface CreatorContext {
  /** Supplied by the authenticated server session, never the request JSON. */
  userId: string;
  signal?: AbortSignal;
}

/** Internal only. Never return provider errors, private input, or IDs in telemetry. */
export interface AiMetric {
  task: AiTask;
  outcome: 'success' | 'failure' | 'rejected' | 'cache_hit';
  reason?: UnavailableReason;
  providerId?: string;
  model?: string;
  promptVersion: string;
  latencyMs: number;
  attempt?: number;
  reservedCostMicros?: number;
  usage?: ProviderUsage;
}
