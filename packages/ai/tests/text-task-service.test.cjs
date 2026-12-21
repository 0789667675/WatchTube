const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AiProviderError, InMemoryUsageStore, createAiTextTaskService } = require('../dist');

const user = { userId: 'fixture-user' };
const request = {
  task: 'chat-assistant',
  input: JSON.stringify([{ role: 'user', content: 'Explain a fixture concept.' }]),
  consentToExternalProcessing: true,
};
function provider(run = async () => ({ output: 'A fixture explanation.' })) {
  const calls = [];
  return {
    calls,
    metadata: { id: 'fixture-provider', model: 'fixture-model', capabilities: ['text'], external: true },
    generateText: async (value) => { calls.push(value); return run(value); },
  };
}
function service(adapter, extra = {}, policy = {}) {
  return createAiTextTaskService({
    environment: 'test',
    provider: adapter,
    policy: {
      enabled: true,
      chatAssistantEnabled: true,
      externalProcessingApproved: true,
      dailyBudgetMicros: 1000000,
      maxCostMicrosPerAttempt: 100,
      timeoutMs: 100,
      ...policy,
    },
    ...extra,
  });
}

global.fetch = async () => { throw new Error('Network disabled in AI unit tests'); };

test('chat requests require explicit external-processing consent and valid input', async () => {
  const adapter = provider();
  const ai = service(adapter);
  assert.equal((await ai.run(user, { ...request, consentToExternalProcessing: false })).reason, 'consent_required');
  assert.equal((await ai.run(user, { ...request, extra: true })).reason, 'invalid_request');
  assert.equal((await ai.run({ userId: '' }, request)).reason, 'invalid_request');
  assert.equal(adapter.calls.length, 0);
});

test('chat runs through a configured provider without sending user identity', async () => {
  const adapter = provider();
  const metrics = [];
  const result = await service(adapter, { onMetric: (item) => metrics.push(item) }).run(user, request);
  assert.deepEqual(result, {
    status: 'complete',
    source: 'ai',
    task: 'chat-assistant',
    text: 'A fixture explanation.',
    promptVersion: 'watchtube-assistant/1',
  });
  assert.equal(adapter.calls.length, 1);
  assert.equal(adapter.calls[0].task, 'chat-assistant');
  assert.equal(adapter.calls[0].input.includes(user.userId), false);
  assert.equal(JSON.stringify(metrics).includes(user.userId), false);
});

test('disabled, missing-provider and production-governance paths fail closed', async () => {
  assert.equal((await createAiTextTaskService().run(user, request)).reason, 'disabled');
  assert.equal((await service(undefined, {}, { chatAssistantEnabled: true }).run(user, request)).reason, 'no_provider');
  const adapter = provider();
  const result = await service(adapter, { environment: 'production' }).run(user, request);
  assert.equal(result.reason, 'durable_store_required');
  assert.equal(adapter.calls.length, 0);
});

test('provider timeout and invalid output return safe unavailable results', async () => {
  const hanging = provider(async () => new Promise(() => {}));
  const started = Date.now();
  assert.equal((await service(hanging, {}, { timeoutMs: 10 }).run(user, request)).reason, 'timeout');
  assert.ok(Date.now() - started < 500);

  const leaking = provider(async () => ({ output: 'api_key=fixture-secret-value' }));
  assert.equal((await service(leaking).run(user, request)).reason, 'invalid_output');
  assert.equal(JSON.stringify(await service(leaking).run(user, request)).includes('fixture-secret-value'), false);
});

test('sensitive input, kill switches and provider errors do not reveal content', async () => {
  const adapter = provider(async () => { throw new Error('fixture private response body'); });
  const ai = service(adapter);
  assert.equal((await ai.run(user, { ...request, input: 'token=fixture-secret-value' })).reason, 'safety_blocked');
  assert.equal((await ai.run(user, request)).reason, 'provider_unavailable');
  assert.equal(JSON.stringify(await ai.run(user, request)).includes('fixture private response body'), false);

  const killed = service(adapter, { isKilled: () => true });
  assert.equal((await killed.run(user, request)).reason, 'kill_switch');
});

test('usage reservations and accounting failures fail closed', async () => {
  const adapter = provider();
  const failedReservation = {
    durable: true,
    atomic: true,
    reserve: async () => { throw new Error('fixture store outage'); },
    record: async () => {},
  };
  const result = await service(adapter, { store: failedReservation }).run(user, request);
  assert.equal(result.reason, 'governance_unavailable');
  assert.equal(adapter.calls.length, 0);

  const failedRecord = new InMemoryUsageStore();
  failedRecord.record = async () => { throw new Error('fixture record outage'); };
  assert.equal((await service(adapter, { store: failedRecord }).run(user, request)).reason, 'governance_unavailable');
});

test('each task has a separate default-off feature flag', async () => {
  const adapter = provider();
  const ai = service(adapter, {}, { semanticSearchEnabled: false });
  const result = await ai.run(user, {
    task: 'semantic-search',
    input: 'fixture semantic query',
    consentToExternalProcessing: true,
  });
  assert.equal(result.reason, 'disabled');
  assert.equal(adapter.calls.length, 0);
});

test('creator transcript understanding requires its own feature flag and explicit consent', async () => {
  const adapter = provider(async ({ input }) => ({ output: input }));
  const request = {
    task: 'content-understanding',
    input: JSON.stringify({ transcript: '00:01 An example.' }),
    consentToExternalProcessing: true,
  };
  const disabled = service(adapter);
  assert.equal((await disabled.run(user, request)).reason, 'disabled');
  assert.equal(adapter.calls.length, 0);

  const enabled = service(adapter, {}, { contentUnderstandingEnabled: true });
  assert.equal((await enabled.run(user, { ...request, consentToExternalProcessing: false })).reason, 'consent_required');
  assert.equal(adapter.calls.length, 0);

  const result = await enabled.run(user, request);
  assert.equal(result.status, 'complete');
  assert.equal(adapter.calls.length, 1);
  assert.equal(adapter.calls[0].task, 'content-understanding');
  assert.match(adapter.calls[0].system, /creator-selected video metadata and transcript/u);
});
