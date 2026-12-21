import { z } from 'zod';

const recommendationOrderSchema = z.object({
  videoIds: z.array(z.string().trim().min(1).max(200)).min(1).max(20),
}).strict();

export function rankEligibleVideosByAiOrder<T extends { id: string }>(
  candidates: readonly T[],
  output: unknown,
): T[] | undefined {
  const parsed = recommendationOrderSchema.safeParse(output);
  if (!parsed.success || candidates.length === 0) return undefined;

  const byId = new Map(candidates.map((candidate) => [candidate.id, candidate]));
  const seen = new Set<string>();
  const ranked: T[] = [];
  for (const id of parsed.data.videoIds) {
    const candidate = byId.get(id);
    if (!candidate || seen.has(id)) continue;
    seen.add(id);
    ranked.push(candidate);
  }
  if (ranked.length === 0) return undefined;

  return [
    ...ranked,
    ...candidates.filter((candidate) => !seen.has(candidate.id)),
  ];
}
