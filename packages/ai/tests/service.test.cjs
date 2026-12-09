const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createAiService, InMemoryUsageStore, AiProviderError, creatorAssistantResultSchema } = require('../dist');

// Clearly synthetic local fixtures. No real users, content, analytics or calls.
const input = { title: 'Test fixture: paper folding', description: 'A paper folding demonstration.', tags: ['paper'], consentToExternalProcessing: true };
const output = { titles: ['Paper folding demonstration'], description: 'A demonstration of paper folding.', tags: ['paper'], accessibilityNotes: ['Review caption accuracy.'] };
const user = { userId: 'test-user-a' };
function adapter(run = async () => ({ output }), metadata = {}) {
  const calls = [];
  return { calls, metadata: { id: 'fixture-provider', model: 'fixture-model', capabilities: ['text'], external: true, ...metadata },
    generateText: async (request) => { calls.push(request); return run(request); } };
}
function configured(provider, extra = {}, policy = {}) {
  return createAiService({ environment: 'test', providers: [provider], policy: {
    enabled: true, creatorAssistantEnabled: true, externalProcessingApproved: true,
    dailyBudgetMicros: 1000000, maxCostMicrosPerAttempt: 100, timeoutMs: 100,
    maxAttempts: 2, retryDelayMs: 0, userTaskRequestsPerMinute: 100, ...policy,
  }, ...extra });
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Deliberately prohibit accidental network use in this entire test process.
global.fetch = async () => { throw new Error('Network disabled in AI unit tests'); };

test('default construction and all activation flags make zero provider calls', async () => {
  const provider = adapter();
  const disabled = createAiService({ providers: [provider] });
  assert.equal((await disabled.suggestCreator(user, input)).reason, 'disabled');
  for (const flag of ['enabled', 'creatorAssistantEnabled', 'externalProcessingApproved']) {
    assert.equal((await configured(provider, {}, { [flag]: false }).suggestCreator(user, input)).reason, 'disabled');
  }
  assert.equal(provider.calls.length, 0);
});

test('consent, request validation and trusted identity are enforced before calls', async () => {
  const provider = adapter();
  const service = configured(provider);
  assert.equal((await service.suggestCreator(user, { ...input, consentToExternalProcessing: false })).reason, 'consent_required');
  assert.equal((await service.suggestCreator(user, { ...input, userId: 'forged-user' })).reason, 'invalid_request');
  assert.equal((await service.suggestCreator({ userId: '' }, input)).reason, 'invalid_request');
  assert.equal((await service.suggestCreator(user, { ...input, title: 'x'.repeat(161) })).reason, 'invalid_request');
  assert.equal((await service.suggestCreator(user, { ...input, consentToExternalProcessing: 'true' })).reason, 'invalid_request');
  assert.equal(provider.calls.length, 0);
});

test('no provider and unsupported task routing return truthful unavailable results', async () => {
  const noText = adapter(undefined, { capabilities: ['embeddings'] });
  assert.equal((await configured(noText).suggestCreator(user, input)).reason, 'no_provider');
  assert.equal((await configured(adapter(), { creatorProviderId: 'missing' }).suggestCreator(user, input)).reason, 'no_provider');
  assert.equal(noText.calls.length, 0);
});

test('production requires durable atomic accounting and a stable secret privacy key', async () => {
  const provider = adapter();
  assert.equal((await configured(provider, { environment: 'production' }).suggestCreator(user, input)).reason, 'durable_store_required');
  const store = new InMemoryUsageStore();
  store.durable = true; // Test double only; never a production adapter.
  assert.equal((await configured(provider, { environment: 'production', store }).suggestCreator(user, input)).reason, 'durable_store_required');
  const service = configured(provider, { environment: 'production', store, privacyKey: Buffer.alloc(32, 1) });
  assert.equal((await service.suggestCreator(user, input)).status, 'suggestions');
  store.atomic = false;
  assert.equal((await configured(provider, { environment: 'production', store, privacyKey: Buffer.alloc(32, 1) }).suggestCreator(user, input)).reason, 'durable_store_required');
  assert.equal(provider.calls.length, 1);
});

test('suggestions have a validated versioned review-only result and minimal provider payload', async () => {
  const provider = adapter(async () => ({ output: JSON.stringify(output), usage: { inputTokens: 12, outputTokens: 10, costMicros: 10 } }));
  const events = [];
  const service = configured(provider, { onMetric: (event) => events.push(event) });
  const result = await service.suggestCreator(user, input);
  assert.equal(creatorAssistantResultSchema.safeParse(result).success, true);
  assert.equal(result.status, 'suggestions');
  assert.equal(result.requiresReview, true);
  assert.equal(result.promptVersion, 'creator-suggestions/1');
  assert.equal(result.source, 'ai');
  assert.equal(provider.calls[0].input, JSON.stringify({ title: input.title, description: input.description, tags: input.tags }));
  assert.equal(provider.calls[0].input.includes(user.userId), false);
  assert.equal(events[0].usage.costMicros, 10);
  assert.equal(JSON.stringify(events).includes(input.title), false);
  assert.equal(JSON.stringify(events).includes(user.userId), false);
});

test('prompt-injection-shaped extra fields and invalid structured outputs cannot trigger actions', async () => {
  for (const malicious of [ { ...output, publish: true }, { ...output, titles: [] }, 'not JSON', { ...output, tags: [1] } ]) {
    const provider = adapter(async () => ({ output: malicious }));
    const result = await configured(provider).suggestCreator(user, input);
    assert.equal(result.reason, 'invalid_output');
    assert.equal(provider.calls.length, 1);
  }
});

test('basic safety filters and injected policy block input/output without publishing', async () => {
  const provider = adapter();
  const service = configured(provider);
  assert.equal((await service.suggestCreator(user, { ...input, description: 'api_key=local-fixture-key' })).reason, 'safety_blocked');
  assert.equal(provider.calls.length, 0);
  assert.equal((await configured(provider, { safety: { allowInput: () => false } }).suggestCreator(user, input)).reason, 'safety_blocked');
  for (const description of ['<script>run()</script>', 'Guaranteed millions of views']) {
    const unsafe = adapter(async () => ({ output: { ...output, description } }));
    assert.equal((await configured(unsafe).suggestCreator(user, input)).reason, 'safety_blocked');
  }
});

test('unknown provider errors never expose raw errors or retry by default', async () => {
  const provider = adapter(async () => { throw new Error('private fixture credential and content'); });
  const events = [];
  const result = await configured(provider, { onMetric: (e) => events.push(e) }).suggestCreator(user, input);
  assert.equal(result.reason, 'provider_unavailable');
  assert.equal(provider.calls.length, 1);
  assert.equal(JSON.stringify([result, events]).includes('private fixture'), false);
});

test('transient failures retry only within bounded attempts and consume separate budget', async () => {
  let attempt = 0;
  const provider = adapter(async () => { if (++attempt === 1) throw new AiProviderError('unavailable', true); return { output }; });
  const service = configured(provider, {}, { dailyBudgetMicros: 200, maxCostMicrosPerAttempt: 100 });
  assert.equal((await service.suggestCreator(user, input)).status, 'suggestions');
  assert.equal(provider.calls.length, 2);
  assert.equal((await service.suggestCreator(user, { ...input, title: 'Another fixture' })).reason, 'budget_exceeded');
});

test('uncertain failed requests retain their budget and block a retry that cannot be reserved', async () => {
  const provider = adapter(async () => { throw new AiProviderError('unavailable', true); });
  const service = configured(provider, {}, { dailyBudgetMicros: 100, maxCostMicrosPerAttempt: 100 });
  assert.equal((await service.suggestCreator(user, input)).reason, 'budget_exceeded');
  assert.equal(provider.calls.length, 1);
});

test('provider timeouts abort and bound even an adapter that ignores its signal', async () => {
  const provider = adapter(async () => new Promise(() => {}));
  const service = configured(provider, {}, { timeoutMs: 10, maxAttempts: 2 });
  const started = Date.now();
  assert.equal((await service.suggestCreator(user, input)).reason, 'timeout');
  assert.ok(Date.now() - started < 500);
  assert.equal(provider.calls.length, 2);
  assert.equal(provider.calls.every((call) => call.signal.aborted), true);
});

test('circuit breaker suppresses calls after repeated failures and allows cooldown recovery', async () => {
  let now = 1000;
  let broken = true;
  const provider = adapter(async () => { if (broken) throw new AiProviderError('unavailable'); return { output }; });
  const service = configured(provider, { now: () => now }, { circuitFailureThreshold: 2, circuitResetMs: 20 });
  assert.equal((await service.suggestCreator(user, input)).reason, 'provider_unavailable');
  assert.equal((await service.suggestCreator(user, input)).reason, 'provider_unavailable');
  assert.equal((await service.suggestCreator(user, input)).reason, 'circuit_open');
  assert.equal(provider.calls.length, 2);
  broken = false;
  now += 21;
  assert.equal((await service.suggestCreator(user, input)).status, 'suggestions');
});

test('quota backend failures and accounting failures fail closed', async () => {
  const provider = adapter();
  const unavailableStore = { durable: true, atomic: true, reserve: async () => { throw new Error('fixture store outage'); }, record: async () => {} };
  assert.equal((await configured(provider, { store: unavailableStore }).suggestCreator(user, input)).reason, 'governance_unavailable');
  assert.equal(provider.calls.length, 0);
  const brokenRecords = new InMemoryUsageStore();
  brokenRecords.record = async () => { throw new Error('fixture record outage'); };
  const service = configured(provider, { store: brokenRecords });
  assert.equal((await service.suggestCreator(user, input)).reason, 'governance_unavailable');
  assert.equal((await service.suggestCreator(user, input)).reason, 'governance_unavailable');
  assert.equal(provider.calls.length, 1);
});

test('observed cost exceeding trusted upper bound latches dispatch off', async () => {
  const provider = adapter(async () => ({ output, usage: { costMicros: 101 } }));
  const service = configured(provider, {}, { maxCostMicrosPerAttempt: 100 });
  assert.equal((await service.suggestCreator(user, input)).reason, 'budget_exceeded');
  assert.equal((await service.suggestCreator(user, input)).reason, 'governance_unavailable');
  assert.equal(provider.calls.length, 1);
});

test('atomic shared quota limits concurrent users/services without overspend', async () => {
  const provider = adapter();
  const store = new InMemoryUsageStore();
  const one = configured(provider, { store }, { dailyBudgetMicros: 100 });
  const two = configured(provider, { store }, { dailyBudgetMicros: 100 });
  const results = await Promise.all([one.suggestCreator(user, input), two.suggestCreator({ userId: 'fixture-user-b' }, input)]);
  assert.equal(results.filter((r) => r.status === 'suggestions').length, 1);
  assert.equal(results.filter((r) => r.reason === 'budget_exceeded').length, 1);
  assert.equal(provider.calls.length, 1);
});

test('stable privacy key scopes per-user quotas across instances', async () => {
  const provider = adapter();
  const store = new InMemoryUsageStore();
  const options = { store, privacyKey: Buffer.alloc(32, 2) };
  const one = configured(provider, options, { userTaskRequestsPerMinute: 1 });
  const two = configured(provider, options, { userTaskRequestsPerMinute: 1 });
  assert.equal((await one.suggestCreator(user, input)).status, 'suggestions');
  assert.equal((await two.suggestCreator(user, input)).reason, 'rate_limited');
  assert.equal((await two.suggestCreator({ userId: 'fixture-user-b' }, input)).status, 'suggestions');
});

test('same-user requests deduplicate but content never crosses user scopes', async () => {
  const provider = adapter(async () => { await sleep(10); return { output }; });
  const service = configured(provider);
  const results = await Promise.all([service.suggestCreator(user, input), service.suggestCreator(user, input), service.suggestCreator({ userId: 'fixture-user-b' }, input)]);
  assert.equal(provider.calls.length, 2);
  results[0].suggestions.titles[0] = 'changed locally';
  assert.equal(results[1].suggestions.titles[0], output.titles[0]);
});

test('cache is optional, expires, honors consent, and can be deleted per user', async () => {
  const provider = adapter();
  const service = configured(provider, {}, { cacheTtlMs: 30 });
  assert.equal((await service.suggestCreator(user, input)).cached, false);
  const cached = await service.suggestCreator(user, input);
  assert.equal(cached.cached, true);
  cached.suggestions.titles[0] = 'tampered';
  assert.equal((await service.suggestCreator(user, input)).suggestions.titles[0], output.titles[0]);
  assert.equal((await service.suggestCreator(user, { ...input, consentToExternalProcessing: false })).reason, 'consent_required');
  service.forgetUser(user.userId);
  assert.equal((await service.suggestCreator(user, input)).cached, false);
  await sleep(40);
  assert.equal((await service.suggestCreator(user, input)).cached, false);
  service.dispose();
  assert.equal((await service.suggestCreator(user, input)).reason, 'disabled');
});

test('kill switches override cached results and results that arrive after a switch', async () => {
  let killed = false;
  const provider = adapter();
  const service = configured(provider, { isKilled: () => killed }, { cacheTtlMs: 1000 });
  await service.suggestCreator(user, input);
  killed = true;
  assert.equal((await service.suggestCreator(user, input)).reason, 'kill_switch');
  service.dispose();
  killed = false;
  const changingProvider = adapter(async () => { killed = true; return { output }; });
  assert.equal((await configured(changingProvider, { isProviderKilled: () => killed }).suggestCreator(user, input)).reason, 'kill_switch');
});

test('user deletion cancels inflight work and never retains a late result', async () => {
  const provider = adapter(async () => { await sleep(20); return { output }; });
  const service = configured(provider, {}, { cacheTtlMs: 1000 });
  const pending = service.suggestCreator(user, input);
  await sleep(5);
  service.forgetUser(user.userId);
  assert.equal((await pending).reason, 'request_cancelled');
  await sleep(25);
  assert.equal((await service.suggestCreator(user, input)).cached, false);
  service.dispose();
});

test('aborted caller does not cancel another caller and invalid telemetry never breaks service', async () => {
  const provider = adapter(async () => { await sleep(10); return { output }; });
  const service = configured(provider, { onMetric: () => { throw new Error('fixture metrics failure'); } });
  const controller = new AbortController();
  const first = service.suggestCreator({ ...user, signal: controller.signal }, input);
  const second = service.suggestCreator(user, input);
  controller.abort();
  assert.equal((await first).reason, 'request_cancelled');
  assert.equal((await second).status, 'suggestions');
});

test('bounded concurrent requests reject excess work before dispatch', async () => {
  const provider = adapter(async () => { await sleep(20); return { output }; });
  const service = configured(provider, {}, { maxConcurrentRequests: 1 });
  const first = service.suggestCreator(user, input);
  assert.equal((await service.suggestCreator({ userId: 'fixture-user-b' }, input)).reason, 'rate_limited');
  assert.equal((await first).status, 'suggestions');
  assert.equal(provider.calls.length, 1);
});

test('malformed quota backend responses are rejected before provider dispatch', async () => {
  const provider = adapter();
  for (const response of [{ allowed: 'true' }, { allowed: false }, { allowed: true, unexpected: 'fixture' }, null]) {
    const store = { durable: true, atomic: true, reserve: async () => response, record: async () => {} };
    assert.equal((await configured(provider, { store }).suggestCreator(user, input)).reason, 'governance_unavailable');
  }
  assert.equal(provider.calls.length, 0);
});

test('asynchronous telemetry failures are isolated and async safety policies fail closed', async () => {
  const provider = adapter();
  const service = configured(provider, { onMetric: async () => { throw new Error('fixture async telemetry failure'); } });
  assert.equal((await service.suggestCreator(user, input)).status, 'suggestions');
  await sleep(0);
  assert.equal((await configured(provider, { safety: { allowInput: async () => false } }).suggestCreator(user, input)).reason, 'safety_blocked');
  assert.equal((await configured(provider, { safety: { allowSuggestions: async () => false } }).suggestCreator(user, input)).reason, 'safety_blocked');
  assert.equal((await configured(provider, { safety: { allowInput: async () => { throw new Error('fixture policy error'); } } }).suggestCreator(user, input)).reason, 'safety_blocked');
  assert.equal((await configured(provider, { safety: { allowSuggestions: () => null } }).suggestCreator(user, input)).reason, 'safety_blocked');
  await sleep(0);
});
