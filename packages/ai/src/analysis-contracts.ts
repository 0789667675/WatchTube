import { z } from 'zod';
import { unavailableReasonSchema } from './contracts';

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

export const creatorTranscriptAnalysisSchema = z.object({
  summary: z.string().trim().min(1).max(2000),
  topics: z.array(z.string().trim().min(1).max(100)).max(10),
  chapters: z.array(z.object({
    timestamp: z.string().regex(/^(?:\d{1,2}:)?\d{1,2}:\d{2}$/u),
    title: z.string().trim().min(1).max(160),
  }).strict()).max(20),
}).strict();
export type CreatorTranscriptAnalysis = z.infer<typeof creatorTranscriptAnalysisSchema>;

function containsSourceTimestamp(transcript: string, timestamp: string): boolean {
  let offset = transcript.indexOf(timestamp);
  while (offset !== -1) {
    const previous = transcript[offset - 1];
    const next = transcript[offset + timestamp.length];
    if ((!previous || !/[\d:]/u.test(previous)) && (!next || !/[\d:]/u.test(next))) return true;
    offset = transcript.indexOf(timestamp, offset + 1);
  }
  return false;
}

export function parseCreatorTranscriptAnalysis(
  output: unknown,
  transcript: string,
): { success: true; data: CreatorTranscriptAnalysis } | { success: false } {
  const parsed = creatorTranscriptAnalysisSchema.safeParse(output);
  if (!parsed.success || parsed.data.chapters.some(({ timestamp }) => !containsSourceTimestamp(transcript, timestamp))) {
    return { success: false };
  }
  return { success: true, data: parsed.data };
}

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

export const moderationSuggestionResultSchema = moderationSuggestionSchema.extend({
  source: z.enum(['ai', 'local-rules']),
  aiFallbackReason: unavailableReasonSchema.optional(),
}).strict();
export type ModerationSuggestionResult = z.infer<typeof moderationSuggestionResultSchema>;

export function parseModerationSuggestion(
  output: unknown,
  subjectId: string,
  details: string,
): { success: true; data: ModerationSuggestion } | { success: false } {
  const parsed = moderationSuggestionSchema.safeParse(output);
  if (!parsed.success || parsed.data.subjectId !== subjectId || !details.trim()) {
    return { success: false };
  }

  const validEvidence = parsed.data.evidence.every(({ reference }) => {
    const match = /^report\.details#(\d+)-(\d+)$/u.exec(reference);
    if (!match) return false;
    const start = Number(match[1]);
    const end = Number(match[2]);
    return Number.isSafeInteger(start)
      && Number.isSafeInteger(end)
      && start < end
      && end <= details.length
      && details.slice(start, end).trim().length > 0;
  });
  return validEvidence ? { success: true, data: parsed.data } : { success: false };
}
