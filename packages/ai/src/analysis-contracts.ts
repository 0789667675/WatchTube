import { z } from 'zod';

/** Contracts only: no media processor, queue producer, or enforcement is installed. */
export const analysisTaskSchema = z.enum(['transcription', 'language-identification', 'topics', 'summary', 'chapters']);
export const analysisStateSchema = z.enum(['queued', 'processing', 'completed', 'failed', 'cancelled']);
export const analysisJobSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1).max(200),
  videoId: z.string().min(1).max(200),
  requestedBy: z.string().min(1).max(200),
  task: analysisTaskSchema,
  state: analysisStateSchema,
  attempt: z.number().int().min(0).max(3),
  /** Reference to an auditable server-side grant, not a self-asserted consent flag. */
  consentReference: z.string().min(1).max(200),
  /** Worker resolves this AFTER checking ownership and current authorization. No signed URL. */
  mediaReference: z.string().min(1).max(200).refine((value) => !/[:/?#\\]/u.test(value), 'Use an opaque media reference'),
  promptVersion: z.string().min(1).max(100),
}).strict();
export type AnalysisJob = z.infer<typeof analysisJobSchema>;
export function canTransitionAnalysis(from: AnalysisJob['state'], to: AnalysisJob['state']): boolean {
  const allowed: Record<AnalysisJob['state'], readonly AnalysisJob['state'][]> = {
    queued: ['processing', 'cancelled'], processing: ['completed', 'failed', 'cancelled'],
    failed: ['queued', 'cancelled'], completed: [], cancelled: [],
  };
  return allowed[from]?.includes(to) ?? false;
}
const evidenceSchema = z.object({
  reference: z.string().min(1).max(200),
  startSeconds: z.number().finite().nonnegative().optional(),
  endSeconds: z.number().finite().nonnegative().optional(),
}).strict().refine((item) => item.startSeconds === undefined || item.endSeconds === undefined || item.endSeconds >= item.startSeconds);
export const moderationSuggestionSchema = z.object({
  version: z.literal(1),
  subjectId: z.string().min(1).max(200),
  reason: z.enum(['possible-spam', 'possible-scam', 'possible-harassment', 'possible-policy-violation', 'uncertain']),
  confidence: z.number().finite().min(0).max(1).nullable(),
  evidence: z.array(evidenceSchema).min(1).max(20),
  uncertainty: z.string().trim().min(1).max(1000),
  requiresHumanReview: z.literal(true),
  enforcement: z.literal('none'),
  reviewStatus: z.literal('pending'),
  promptVersion: z.string().min(1).max(100),
}).strict();
export type ModerationSuggestion = z.infer<typeof moderationSuggestionSchema>;
