/**
 * Builds the per-player analytics session identifier.
 *
 * Callers pass the impure clock/random inputs explicitly so components can
 * invoke this only from effects or event handlers rather than during render.
 */
export function createHeartbeatSessionId(now: number, randomValue: number): string {
  return `mobile-${now}-${randomValue.toString(36).slice(2, 10)}`;
}
