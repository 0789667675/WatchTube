import { z } from 'zod';
import type { AiTask, ProviderUsage } from './contracts';

export interface UsageReservation {
  id: string;
  /** Stable keyed digest of session identity. Never store raw identity or content. */
  userScope: string;
  task: AiTask;
  now: number;
  maxCostMicros: number;
  limits: {
    userTaskPerMinute: number;
    userTaskPerDay: number;
    taskPerDay: number;
    dailyBudgetMicros: number;
  };
}
export const reservationResultSchema = z.discriminatedUnion('allowed', [
  z.object({ allowed: z.literal(true) }).strict(),
  z.object({ allowed: z.literal(false), reason: z.enum(['rate_limited', 'budget_exceeded']) }).strict(),
]);
export type ReservationResult = z.infer<typeof reservationResultSchema>;
export interface UsageStore {
  /** Production requires both flags and a correctly implemented shared backend. */
  readonly durable: boolean;
  readonly atomic: boolean;
  /**
   * Atomically and idempotently reserve ALL limits before dispatch. Enforce UTC
   * minute/day buckets across instances and users. Expire counters only after
   * the applicable bucket ends; persist reservation IDs at least through day end.
   * A retry is a NEW reservation. Reserve the full worst-case cost even on
   * timeout/error; provider charging is uncertain. Never release it on failure.
   */
  reserve(input: UsageReservation): Promise<ReservationResult>;
  /** Record observed usage, including overage; never reduce reserved budget.
   * A durable backend must account for excess cost and stop later dispatch
   * globally if a configured worst-case cost bound is violated. */
  record(input: { reservationId: string; usage?: ProviderUsage; outcome: 'success' | 'failure' }): Promise<void>;
}

/** For tests/local development only. Never a production quota backend. */
export class InMemoryUsageStore implements UsageStore {
  readonly durable = false;
  readonly atomic = true;
  private counters = new Map<string, { value: number; expires: number }>();
  private reservations = new Map<string, { expires: number; result: ReservationResult }>();
  async reserve(input: UsageReservation): Promise<ReservationResult> {
    for (const [key, item] of this.counters) if (item.expires <= input.now) this.counters.delete(key);
    for (const [key, item] of this.reservations) if (item.expires <= input.now) this.reservations.delete(key);
    const old = this.reservations.get(input.id);
    if (old) return old.result;
    const minute = Math.floor(input.now / 60000);
    const day = Math.floor(input.now / 86400000);
    const dayEnd = (day + 1) * 86400000;
    const checks = [
      { key: `minute:${minute}:${input.userScope}:${input.task}`, increment: 1, limit: input.limits.userTaskPerMinute, expires: (minute + 1) * 60000, reason: 'rate_limited' as const },
      { key: `user-day:${day}:${input.userScope}:${input.task}`, increment: 1, limit: input.limits.userTaskPerDay, expires: dayEnd, reason: 'rate_limited' as const },
      { key: `task-day:${day}:${input.task}`, increment: 1, limit: input.limits.taskPerDay, expires: dayEnd, reason: 'rate_limited' as const },
      { key: `budget:${day}`, increment: input.maxCostMicros, limit: input.limits.dailyBudgetMicros, expires: dayEnd, reason: 'budget_exceeded' as const },
    ];
    for (const check of checks) {
      if ((this.counters.get(check.key)?.value ?? 0) > check.limit - check.increment) {
        const result: ReservationResult = { allowed: false, reason: check.reason };
        this.reservations.set(input.id, { expires: dayEnd, result });
        return result;
      }
    }
    // No await between check and mutation: atomic inside this process only.
    for (const check of checks) this.counters.set(check.key, {
      value: (this.counters.get(check.key)?.value ?? 0) + check.increment, expires: check.expires,
    });
    this.reservations.set(input.id, { expires: dayEnd, result: { allowed: true } });
    return { allowed: true };
  }
  async record(_input: { reservationId: string; usage?: ProviderUsage; outcome: 'success' | 'failure' }): Promise<void> {
    // Local implementation intentionally retains no usage/content history.
  }
}
