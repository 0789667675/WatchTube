import {
  creatorAssistantRequestSchema,
  creatorSuggestionsSchema,
  type CreatorAssistantResult,
  type CreatorSuggestions,
} from './contracts';

/**
 * Deterministic, local creator-assistant fallback.
 *
 * It performs no network calls and inspects only the title, description and
 * tags the creator supplied. It drafts editable metadata; it never claims to
 * have watched the video, read analytics or verified facts. It is deliberately
 * labelled `source: 'local'` so it can never be confused with a generated
 * provider response.
 */
export const LOCAL_ASSISTANT_PROMPT_VERSION = 'local-heuristic/1';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'for', 'from', 'has', 'have',
  'how', 'i', 'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'this', 'to',
  'was', 'were', 'what', 'when', 'where', 'which', 'who', 'why', 'will', 'with', 'you',
  'your', 'our', 'we', 'my', 'me', 'they', 'their', 'them', 'he', 'she', 'his', 'her',
  'video', 'watchtube',
]);

function normalize(value: string): string {
  return value.replace(/\s+/gu, ' ').trim();
}

function words(value: string): string[] {
  return normalize(value.toLocaleLowerCase('en-US').normalize('NFKC'))
    .split(/[^\p{L}\p{N}]+/u)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function truncated(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max - 1);
  const boundary = cut.lastIndexOf(' ');
  return `${(boundary > max * 0.6 ? cut.slice(0, boundary) : cut).trimEnd()}…`;
}

function unique(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const raw of values) {
    const value = raw.trim();
    const key = value.toLocaleLowerCase('en-US');
    if (!value || seen.has(key)) continue;
    seen.add(key);
    output.push(value);
  }
  return output;
}

function suggestedTitles(title: string, description: string, tags: readonly string[]): string[] {
  const base = normalize(title) || 'Untitled video';
  const descriptionLower = description.toLocaleLowerCase('en-US');
  const candidates: string[] = [base];
  if (/\bstep\b|\bhow to\b|\btutorial\b|\bguide\b/u.test(`${base} ${descriptionLower}`)) {
    candidates.push(`${base} — Step-by-Step`);
  } else {
    candidates.push(`${base} — Explained`);
  }
  const primaryTag = tags.find((tag) => tag.trim().length > 0);
  if (primaryTag) candidates.push(`${base} (${normalize(primaryTag)})`);
  candidates.push(`${base} — Watch on WatchTube`);
  return unique(candidates.map((candidate) => truncated(candidate, 160))).slice(0, 5);
}

function suggestedDescription(title: string, description: string, tags: readonly string[]): string {
  const baseTitle = normalize(title) || 'this video';
  const existing = normalize(description);
  const topicWords = unique(words(`${title} ${description}`)).slice(0, 6);
  const topicLine = topicWords.length > 0 ? `Topics mentioned: ${topicWords.join(', ')}.` : '';
  const tagLine = tags.length > 0 ? `Tags: ${unique(tags).slice(0, 8).join(', ')}.` : '';
  const parts = [
    existing || `A WatchTube video about ${baseTitle}.`,
    `In this video: ${baseTitle}.`,
    topicLine,
    tagLine,
    'Add any prerequisites, timestamps and links viewers need before publishing.',
  ].filter(Boolean);
  return truncated(parts.join('\n\n'), 4000);
}

function suggestedTags(title: string, description: string, tags: readonly string[]): string[] {
  const supplied = unique(tags).map((tag) => tag.replace(/^#+/u, '').trim()).filter(Boolean);
  const inferred = unique(words(`${title} ${description}`));
  return unique([...supplied, ...inferred])
    .map((tag) => truncated(tag, 50))
    .slice(0, 20);
}

const ACCESSIBILITY_NOTES = [
  'Add accurate captions or a transcript before publishing.',
  'Check colour contrast and avoid text that only appears for a moment.',
  'Describe important on-screen information in the audio or description.',
  'Add chapter timestamps so viewers can navigate the video.',
];

export function draftLocalCreatorSuggestions(rawRequest: unknown, options: { now?: number } = {}): CreatorAssistantResult {
  const parsed = creatorAssistantRequestSchema.safeParse(rawRequest);
  if (!parsed.success) {
    return { status: 'unavailable', source: 'none', reason: 'invalid_request', requiresReview: true };
  }
  // Drafts are produced locally, so external-processing consent is not a
  // precondition for local drafting. The request schema still records intent.
  const { title, description, tags } = parsed.data;
  const suggestions: CreatorSuggestions = creatorSuggestionsSchema.parse({
    titles: suggestedTitles(title, description, tags),
    description: suggestedDescription(title, description, tags),
    tags: suggestedTags(title, description, tags),
    accessibilityNotes: ACCESSIBILITY_NOTES,
  });
  void options.now;
  return {
    status: 'suggestions',
    source: 'local',
    suggestions,
    promptVersion: LOCAL_ASSISTANT_PROMPT_VERSION,
    requiresReview: true,
    cached: false,
  };
}
