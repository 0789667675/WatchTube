import { z } from 'zod';

const integer = (min: number, max: number) => z.number().int().min(min).max(max);
export const aiPolicySchema = z.object({
  enabled: z.boolean().default(false),
  creatorAssistantEnabled: z.boolean().default(false),
  chatAssistantEnabled: z.boolean().default(false),
  semanticSearchEnabled: z.boolean().default(false),
  contentUnderstandingEnabled: z.boolean().default(false),
  moderationAssistantEnabled: z.boolean().default(false),
  recommendationsEnabled: z.boolean().default(false),
  externalProcessingApproved: z.boolean().default(false),
  timeoutMs: integer(1, 15000).default(5000),
  maxAttempts: integer(1, 3).default(2),
  retryDelayMs: integer(0, 1000).default(100),
  circuitFailureThreshold: integer(1, 20).default(3),
  circuitResetMs: integer(1, 300000).default(30000),
  maxOutputTokens: integer(64, 4096).default(1200),
  userTaskRequestsPerMinute: integer(1, 100).default(5),
  userTaskRequestsPerDay: integer(1, 10000).default(30),
  taskRequestsPerDay: integer(1, 1000000).default(1000),
  dailyBudgetMicros: integer(0, Number.MAX_SAFE_INTEGER).default(0),
  /** Trusted worst-case bound for one full attempt, including input and output. */
  maxCostMicrosPerAttempt: integer(1, 1000000000).default(100000),
  cacheTtlMs: integer(0, 300000).default(0),
  maxCacheEntries: integer(1, 1000).default(100),
  maxConcurrentRequests: integer(1, 100).default(10),
}).strict();
export type AiPolicy = z.infer<typeof aiPolicySchema>;
export type AiPolicyInput = z.input<typeof aiPolicySchema>;
export const DEFAULT_AI_POLICY: Readonly<AiPolicy> = Object.freeze(aiPolicySchema.parse({}));
