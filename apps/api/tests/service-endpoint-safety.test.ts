import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertSafeServiceEndpoints } from '../src/config/serviceEndpointSafety';
import { createRedisAiUsageStore } from '../src/services/aiUsageStore';

const localOptions = {
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/watchtube',
  redisUrl: 'redis://localhost:6379',
  localOnly: true,
};

test('local-only mode accepts loopback PostgreSQL and Redis endpoints', () => {
  assert.doesNotThrow(() => assertSafeServiceEndpoints(localOptions));
});

test('local-only mode rejects external PostgreSQL before a connection is attempted', () => {
  assert.throws(
    () => assertSafeServiceEndpoints({
      ...localOptions,
      databaseUrl: 'postgresql://test:secret@db.example.invalid:5432/watchtube',
    }),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /DATABASE_URL.*loopback/);
      assert.doesNotMatch(error.message, /secret|db\.example/);
      return true;
    },
  );
});

test('local-only mode rejects external Redis endpoints and hosts', () => {
  assert.throws(
    () => assertSafeServiceEndpoints({ ...localOptions, redisUrl: 'rediss://cache.example.invalid:6379' }),
    /Redis.*loopback/,
  );
  assert.throws(
    () => assertSafeServiceEndpoints({ ...localOptions, redisUrl: undefined, redisHost: 'cache.example.invalid' }),
    /Redis.*loopback/,
  );
});

test('external opt-in works for ordinary development but cannot bypass local-only mode', () => {
  assert.doesNotThrow(() => assertSafeServiceEndpoints({
    databaseUrl: 'postgresql://test:test@db.example.invalid:5432/watchtube',
    redisUrl: 'redis://cache.example.invalid:6379',
    allowExternal: true,
  }));
  assert.throws(
    () => assertSafeServiceEndpoints({
      ...localOptions,
      databaseUrl: 'postgresql://test:test@db.example.invalid:5432/watchtube',
      allowExternal: true,
    }),
    /DATABASE_URL.*loopback/,
  );
});

test('production startup is not subject to development endpoint restrictions', () => {
  assert.doesNotThrow(() => assertSafeServiceEndpoints({
    databaseUrl: 'postgresql://test:test@db.example.invalid:5432/watchtube',
    redisUrl: 'rediss://cache.example.invalid:6379',
    nodeEnv: 'production',
  }));
});

test('AI Redis usage reservations use atomic limits without including user identity', async () => {
  const calls: Array<{ script: string; keyCount: number; args: Array<string | number> }> = [];
  const store = createRedisAiUsageStore(async (script, keyCount, ...args) => {
    calls.push({ script, keyCount, args });
    return [1, 'allowed'];
  });
  const reservation = await store.reserve({
    id: '00000000-0000-4000-8000-000000000001',
    userScope: 'a'.repeat(64),
    task: 'chat-assistant',
    now: Date.UTC(2026, 11, 11, 12, 0, 0),
    maxCostMicros: 10,
    limits: {
      userTaskPerMinute: 2,
      userTaskPerDay: 4,
      taskPerDay: 10,
      dailyBudgetMicros: 100,
    },
  });
  assert.deepEqual(reservation, { allowed: true });
  assert.equal(store.durable, true);
  assert.equal(store.atomic, true);
  assert.equal(calls[0].keyCount, 5);
  assert.match(calls[0].script, /INCRBY/u);
  assert.equal(calls[0].args.some((argument) => String(argument).includes('fixture-user')), false);
});

test('AI Redis usage store refuses invalid reservations and requires recorded grants', async () => {
  let response: unknown = [0, 'budget_exceeded'];
  const store = createRedisAiUsageStore(async () => response);
  const reservation = {
    id: '00000000-0000-4000-8000-000000000002',
    userScope: 'b'.repeat(64),
    task: 'chat-assistant' as const,
    now: Date.UTC(2026, 11, 11, 12, 0, 0),
    maxCostMicros: 10,
    limits: {
      userTaskPerMinute: 2,
      userTaskPerDay: 4,
      taskPerDay: 10,
      dailyBudgetMicros: 100,
    },
  };
  assert.deepEqual(await store.reserve(reservation), { allowed: false, reason: 'budget_exceeded' });
  await assert.rejects(() => store.reserve({ ...reservation, userScope: 'not-a-digest' }), /Invalid AI usage user scope/u);
  response = 0;
  await assert.rejects(() => store.record({
    reservationId: reservation.id,
    outcome: 'success',
    usage: { inputTokens: 1 },
  }), /could not be recorded/u);
});
