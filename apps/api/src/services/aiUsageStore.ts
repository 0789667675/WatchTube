import type {
  ProviderUsage,
  ReservationResult,
  UsageReservation,
  UsageStore,
} from '@watchtube/ai';

type RedisEvaluator = (script: string, numberOfKeys: number, ...args: (string | number)[]) => Promise<unknown>;

const RESERVE_SCRIPT = `
local previous = redis.call('GET', KEYS[5])
if previous == 'allowed' then return {1, 'allowed'} end
if previous and string.sub(previous, 1, 7) == 'denied:' then
  return {0, string.sub(previous, 8)}
end
local checks = {
  {KEYS[1], 1, tonumber(ARGV[1]), tonumber(ARGV[6]), 'rate_limited'},
  {KEYS[2], 1, tonumber(ARGV[2]), tonumber(ARGV[7]), 'rate_limited'},
  {KEYS[3], 1, tonumber(ARGV[3]), tonumber(ARGV[7]), 'rate_limited'},
  {KEYS[4], tonumber(ARGV[5]), tonumber(ARGV[4]), tonumber(ARGV[7]), 'budget_exceeded'}
}
for _, check in ipairs(checks) do
  local current = tonumber(redis.call('GET', check[1]) or '0')
  if current + check[2] > check[3] then
    redis.call('SET', KEYS[5], 'denied:' .. check[5], 'EX', tonumber(ARGV[8]))
    return {0, check[5]}
  end
end
for _, check in ipairs(checks) do
  redis.call('INCRBY', check[1], check[2])
  redis.call('EXPIRE', check[1], check[4])
end
redis.call('SET', KEYS[5], 'allowed', 'EX', tonumber(ARGV[8]))
return {1, 'allowed'}
`;

const RECORD_SCRIPT = `
if redis.call('GET', KEYS[1]) ~= 'allowed' then return 0 end
redis.call('SET', KEYS[2], ARGV[1], 'EX', tonumber(ARGV[2]))
return 1
`;

const DAY_MS = 24 * 60 * 60 * 1000;
const RECORD_TTL_SECONDS = 90 * 24 * 60 * 60;

function assertSafeKeyPart(value: string, label: string, pattern: RegExp): void {
  if (!pattern.test(value)) throw new Error(`Invalid AI usage ${label}.`);
}

function reservationKeys(input: UsageReservation): { keys: string[]; args: number[] } {
  assertSafeKeyPart(input.userScope, 'user scope', /^[a-f0-9]{64}$/u);
  assertSafeKeyPart(input.task, 'task', /^[a-z-]{1,64}$/u);
  assertSafeKeyPart(input.id, 'reservation ID', /^[a-f0-9-]{36}$/u);
  const minute = Math.floor(input.now / 60000);
  const day = Math.floor(input.now / DAY_MS);
  const minuteEnd = (minute + 1) * 60000;
  const dayEnd = (day + 1) * DAY_MS;
  const minuteTtl = Math.max(1, Math.ceil((minuteEnd - input.now) / 1000));
  const dayTtl = Math.max(1, Math.ceil((dayEnd - input.now) / 1000));
  const prefix = 'watchtube:ai-usage:v1:';
  return {
    keys: [
      `${prefix}minute:${minute}:${input.userScope}:${input.task}`,
      `${prefix}user-day:${day}:${input.userScope}:${input.task}`,
      `${prefix}task-day:${day}:${input.task}`,
      `${prefix}budget:${day}`,
      `${prefix}reservation:${input.id}`,
    ],
    args: [
      input.limits.userTaskPerMinute,
      input.limits.userTaskPerDay,
      input.limits.taskPerDay,
      input.limits.dailyBudgetMicros,
      input.maxCostMicros,
      minuteTtl,
      dayTtl,
      dayTtl,
    ],
  };
}

function parseReservationResult(value: unknown): ReservationResult {
  if (!Array.isArray(value) || value.length < 2) throw new Error('Invalid AI usage reservation response.');
  const allowed = Number(value[0]);
  const reason = String(value[1]);
  if (allowed === 1 && reason === 'allowed') return { allowed: true };
  if (allowed === 0 && (reason === 'rate_limited' || reason === 'budget_exceeded')) {
    return { allowed: false, reason };
  }
  throw new Error('Invalid AI usage reservation response.');
}

export function createRedisAiUsageStore(evaluate: RedisEvaluator): UsageStore {
  return {
    durable: true,
    atomic: true,
    async reserve(input) {
      const { keys, args } = reservationKeys(input);
      return parseReservationResult(await evaluate(RESERVE_SCRIPT, keys.length, ...keys, ...args));
    },
    async record(input: { reservationId: string; usage?: ProviderUsage; outcome: 'success' | 'failure' }) {
      assertSafeKeyPart(input.reservationId, 'reservation ID', /^[a-f0-9-]{36}$/u);
      const value = JSON.stringify({ outcome: input.outcome, usage: input.usage });
      const prefix = 'watchtube:ai-usage:v1:';
      const result = await evaluate(
        RECORD_SCRIPT,
        2,
        `${prefix}reservation:${input.reservationId}`,
        `${prefix}result:${input.reservationId}`,
        value,
        RECORD_TTL_SECONDS,
      );
      if (Number(result) !== 1) throw new Error('AI usage reservation could not be recorded.');
    },
  };
}
