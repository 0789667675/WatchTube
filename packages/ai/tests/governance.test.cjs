const { test } = require('node:test');
const assert = require('node:assert/strict');
const { InMemoryUsageStore } = require('../dist');
const reservation = (id, extra = {}) => ({ id, userScope: 'fixture-hmac', task: 'creator-suggestions', now: 0, maxCostMicros: 10,
  limits: { userTaskPerMinute: 2, userTaskPerDay: 3, taskPerDay: 4, dailyBudgetMicros: 100 }, ...extra });

test('reservation IDs are idempotent and minute/day quotas reset only at their boundary', async () => {
  const store = new InMemoryUsageStore();
  assert.equal((await store.reserve(reservation('one'))).allowed, true);
  assert.equal((await store.reserve(reservation('one'))).allowed, true);
  assert.equal((await store.reserve(reservation('two'))).allowed, true);
  assert.equal((await store.reserve(reservation('three'))).reason, 'rate_limited');
  assert.equal((await store.reserve(reservation('four', { now: 60000 }))).allowed, true);
  assert.equal((await store.reserve(reservation('five', { now: 120000 }))).reason, 'rate_limited');
  assert.equal((await store.reserve(reservation('six', { now: 86400000 }))).allowed, true);
});

test('task and platform budget limits apply to all users and failed reservations do not consume counts', async () => {
  const store = new InMemoryUsageStore();
  const limits = { userTaskPerMinute: 10, userTaskPerDay: 10, taskPerDay: 3, dailyBudgetMicros: 20 };
  assert.equal((await store.reserve(reservation('one', { limits }))).allowed, true);
  assert.equal((await store.reserve(reservation('two', { userScope: 'other-fixture', limits }))).allowed, true);
  assert.equal((await store.reserve(reservation('three', { limits }))).reason, 'budget_exceeded');
  assert.equal((await store.reserve(reservation('four', { maxCostMicros: 0, limits }))).allowed, true);
  assert.equal((await store.reserve(reservation('five', { maxCostMicros: 0, limits }))).reason, 'rate_limited');
  assert.equal(store.durable, false);
});
