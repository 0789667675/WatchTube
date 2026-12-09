import { z } from 'zod';
import { bounded } from './provider';

/** Trusted repository must compute these booleans for the requesting viewer. */
export interface DiscoveryCandidate {
  id: string;
  creatorId: string;
  title: string;
  description?: string;
  tags: readonly string[];
  publishedAt: number;
  authorized: boolean;
  safe: boolean;
  ageEligible: boolean;
  spamRisk?: number;
}
export interface DiscoveryPreferences {
  personalizationEnabled?: boolean;
  declaredInterests?: readonly string[];
  excludedVideoIds?: readonly string[];
  excludedCreatorIds?: readonly string[];
}
function tokens(value: string): string[] {
  return [...new Set(value.toLocaleLowerCase('en-US').normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(Boolean))];
}
function eligible(candidates: readonly DiscoveryCandidate[], preferences: DiscoveryPreferences = {}): DiscoveryCandidate[] {
  const deniedVideos = new Set(preferences.excludedVideoIds ?? []);
  const deniedCreators = new Set(preferences.excludedCreatorIds ?? []);
  const seen = new Set<string>();
  return candidates.filter((item) => {
    if (item.authorized !== true || item.safe !== true || item.ageEligible !== true
      || !Number.isFinite(item.publishedAt) || !item.id || !item.creatorId
      || (item.spamRisk !== undefined && (!Number.isFinite(item.spamRisk) || item.spamRisk < 0 || item.spamRisk > 1))
      || deniedVideos.has(item.id) || deniedCreators.has(item.creatorId) || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}
const compareIds = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
const freshness = (publishedAt: number, now: number) => Math.exp(-Math.max(0, now - publishedAt) / (14 * 86400000));

/** Optional metadata-only baseline. Existing API feed ranking remains authoritative. */
export function rankDiscoveryCandidates(
  candidates: readonly DiscoveryCandidate[], preferences: DiscoveryPreferences = {},
  options: { now?: number; limit?: number; maxPerCreator?: number } = {},
): DiscoveryCandidate[] {
  const now = z.number().finite().parse(options.now ?? Date.now());
  const limit = z.number().int().min(1).max(100).parse(options.limit ?? 20);
  const maxPerCreator = z.number().int().min(1).max(100).parse(options.maxPerCreator ?? 2);
  const interests = new Set(preferences.personalizationEnabled ? tokens((preferences.declaredInterests ?? []).join(' ')) : []);
  const ranked = eligible(candidates, preferences).map((item) => {
    const matches = tokens([item.title, ...item.tags].join(' ')).filter((token) => interests.has(token)).length;
    return { item, score: Math.min(matches, 5) * 2 + freshness(item.publishedAt, now) - 5 * (item.spamRisk ?? 0) };
  }).sort((a, b) => b.score - a.score || compareIds(a.item.id, b.item.id));
  const creatorCounts = new Map<string, number>();
  const output: DiscoveryCandidate[] = [];
  for (const { item } of ranked) {
    if ((creatorCounts.get(item.creatorId) ?? 0) >= maxPerCreator) continue;
    output.push(item);
    creatorCounts.set(item.creatorId, (creatorCounts.get(item.creatorId) ?? 0) + 1);
    if (output.length === limit) break;
  }
  return output;
}

export const searchQuerySchema = z.string().trim().min(1).max(200)
  .refine((value) => !/[\u0000-\u001F\u007F]/u.test(value), 'Invalid search query');
export interface LocalSemanticAdapter {
  /** External embeddings require a separate governed task and are NOT wired here. */
  readonly external: false;
  score(input: { query: string; candidates: readonly DiscoveryCandidate[]; signal: AbortSignal }): Promise<unknown>;
}
const semanticScoresSchema = z.array(z.object({ id: z.string().min(1).max(200), score: z.number().finite().min(0).max(1) }).strict()).max(500);
export interface SearchResult {
  strategy: 'keyword' | 'hybrid';
  items: DiscoveryCandidate[];
}

/** Candidate reranking only; caller retains existing authorized keyword retrieval. */
export async function searchCandidates(input: {
  query: string;
  candidates: readonly DiscoveryCandidate[];
  preferences?: DiscoveryPreferences;
  semanticEnabled?: boolean;
  semantic?: LocalSemanticAdapter;
  timeoutMs?: number;
  now?: number;
  limit?: number;
}): Promise<SearchResult> {
  const checked = searchQuerySchema.safeParse(input.query);
  if (!checked.success) return { strategy: 'keyword', items: [] };
  const limit = z.number().int().min(1).max(100).parse(input.limit ?? 20);
  const timeoutMs = z.number().int().min(1).max(1000).parse(input.timeoutMs ?? 200);
  const now = z.number().finite().parse(input.now ?? Date.now());
  const candidates = eligible(input.candidates.slice(0, 500), input.preferences);
  const queryTokens = tokens(checked.data);
  const keyword = new Map(candidates.map((item) => {
    const content = new Set(tokens([item.title, item.description ?? '', ...item.tags].join(' ')));
    return [item.id, queryTokens.length ? queryTokens.filter((token) => content.has(token)).length / queryTokens.length : 0];
  }));
  let semantic = new Map<string, number>();
  let strategy: SearchResult['strategy'] = 'keyword';
  if (input.semanticEnabled && input.semantic?.external === false) {
    try {
      const output = await bounded((signal) => input.semantic!.score({ query: checked.data, candidates: structuredClone(candidates), signal }), timeoutMs);
      const checkedScores = semanticScoresSchema.safeParse(output);
      if (checkedScores.success) {
        const allowed = new Set(candidates.map((item) => item.id));
        semantic = new Map(checkedScores.data.filter((item) => allowed.has(item.id)).map((item) => [item.id, item.score]));
        if (semantic.size) strategy = 'hybrid';
      }
    } catch { /* Keyword results survive adapter errors, invalid data and timeouts. */ }
  }
  const items = candidates.filter((item) => (keyword.get(item.id) ?? 0) > 0 || (semantic.get(item.id) ?? 0) > 0)
    .map((item) => ({ item, score: (keyword.get(item.id) ?? 0) + 0.5 * (semantic.get(item.id) ?? 0)
      + 0.05 * freshness(item.publishedAt, now) - 0.1 * (item.spamRisk ?? 0) }))
    .sort((a, b) => b.score - a.score || compareIds(a.item.id, b.item.id))
    .slice(0, limit).map(({ item }) => item);
  return { strategy, items };
}
