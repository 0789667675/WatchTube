import {
  moderationSuggestionSchema,
  type ModerationSuggestion,
} from './analysis-contracts';

/**
 * Deterministic moderation-assistance fallback.
 *
 * This is NOT a classifier and NOT proof of a violation. It surfaces textual
 * signals already present in a human report so a moderator can review them
 * consistently. It never enforces an action, never assigns a sanction and
 * never infers protected personal traits.
 */
export const LOCAL_MODERATION_PROMPT_VERSION = 'local-moderation-rules/1';

export interface ModerationAssistanceInput {
  subjectId: string;
  targetType: 'VIDEO' | 'COMMENT' | 'CHANNEL' | string;
  reason: string;
  details?: string | null;
}

type Signal = {
  reason: 'possible-spam' | 'possible-scam' | 'possible-harassment' | 'possible-policy-violation';
  code: string;
  pattern: RegExp;
  weight: number;
};

const SIGNALS: readonly Signal[] = [
  { reason: 'possible-spam', code: 'repeated-links', pattern: /(?:https?:\/\/|www\.)\S+/giu, weight: 0.2 },
  { reason: 'possible-spam', code: 'engagement-bait', pattern: /\b(?:subscribe|like and share|comment below|click here)\b/giu, weight: 0.15 },
  { reason: 'possible-spam', code: 'repeated-characters', pattern: /([!?*])\1{4,}/gu, weight: 0.1 },
  { reason: 'possible-scam', code: 'payment-request', pattern: /\b(?:send (?:money|cash)|mobile money|momo|airtel money|bitcoin|crypto wallet|seed phrase|prize|winner|claim your)\b/giu, weight: 0.3 },
  { reason: 'possible-scam', code: 'urgency', pattern: /\b(?:act now|urgent|limited time|verify your account|account (?:will be )?suspended)\b/giu, weight: 0.2 },
  { reason: 'possible-harassment', code: 'threat', pattern: /\b(?:i will (?:find|hurt|kill)|you will regret|watch your back|kill yourself)\b/giu, weight: 0.4 },
  { reason: 'possible-harassment', code: 'insult', pattern: /\b(?:idiot|stupid|moron|worthless|loser|trash)\b/giu, weight: 0.15 },
  { reason: 'possible-policy-violation', code: 'copyright-claim', pattern: /\b(?:copyright|stolen|reupload|re-upload|without permission|dmca)\b/giu, weight: 0.2 },
  { reason: 'possible-policy-violation', code: 'misleading-claim', pattern: /\b(?:guaranteed (?:income|earnings|views)|get rich|miracle cure|fake|scam)\b/giu, weight: 0.25 },
];

function mappedReason(reason: string): ModerationSuggestion['reason'] {
  switch (reason) {
    case 'SPAM': return 'possible-spam';
    case 'HARASSMENT': return 'possible-harassment';
    case 'HATE_SPEECH':
    case 'COPYRIGHT':
    case 'MISLEADING':
      return 'possible-policy-violation';
    default:
      return 'uncertain';
  }
}

function evidenceFor(details: string, index: number, match: string) {
  const start = Math.max(0, index - 40);
  const end = Math.min(details.length, index + match.length + 40);
  return {
    reference: `report.details#${start}-${end}`,
    startSeconds: undefined,
    endSeconds: undefined,
  };
}

export function assessModerationReport(input: ModerationAssistanceInput): ModerationSuggestion {
  const details = (input.details ?? '').normalize('NFKC');
  const matched: Array<{ signal: Signal; match: string; index: number }> = [];
  for (const signal of SIGNALS) {
    const pattern = new RegExp(signal.pattern.source, signal.pattern.flags.includes('g') ? signal.pattern.flags : `${signal.pattern.flags}g`);
    const match = pattern.exec(details);
    if (match && match.index >= 0) matched.push({ signal, match: match[0], index: match.index });
    if (matched.length >= 8) break;
  }

  const reportReason = mappedReason(input.reason);
  const preferred = matched.filter((entry) => entry.signal.reason === reportReason);
  const chosen = preferred.length > 0 ? preferred : matched;
  const reason = chosen.length > 0 ? chosen[0].signal.reason : reportReason;
  const confidence = details.trim().length === 0
    ? null
    : Math.min(0.75, 0.2 + chosen.reduce((total, entry) => total + entry.signal.weight, 0));

  const evidence = details.trim().length === 0
    ? [{ reference: `report:${input.subjectId}` }]
    : (chosen.length > 0 ? chosen : [{ signal: SIGNALS[0], match: '', index: 0 }]).slice(0, 20)
      .map((entry) => evidenceFor(details, entry.index, entry.match));

  return moderationSuggestionSchema.parse({
    version: 1,
    subjectId: input.subjectId,
    reason,
    confidence,
    evidence,
    uncertainty: details.trim().length === 0
      ? 'No report details were supplied; the moderator must inspect the reported content directly.'
      : chosen.length === 0
        ? 'No known textual signal matched. This does not indicate compliance; inspect the media and context directly.'
        : 'Signals are keyword and structure matches only. They may be quoted, ironic, mistranslated or otherwise misleading. Inspect the reported content and context before deciding.',
    requiresHumanReview: true,
    enforcement: 'none',
    reviewStatus: 'pending',
    promptVersion: LOCAL_MODERATION_PROMPT_VERSION,
  });
}
