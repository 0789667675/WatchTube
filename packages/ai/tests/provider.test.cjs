const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHttpTextAdapter, AiProviderError } = require('../dist');
const request = { task: 'creator-suggestions', system: 'fixture system', input: '{"title":"fixture"}', promptVersion: 'fixture/1', maxOutputTokens: 100, signal: new AbortController().signal };
function make(fetcher, extra = {}) {
  return createHttpTextAdapter({ id: 'fixture', model: 'fixture/model', endpoint: 'https://ai.example.test/text',
    allowedOrigins: ['https://ai.example.test'], fetch: fetcher, ...extra });
}
global.fetch = async () => { throw new Error('Network disabled in AI unit tests'); };

test('HTTP adapter uses only operator-approved HTTPS endpoints', () => {
  for (const endpoint of ['http://ai.example.test/text', 'https://localhost/text', 'https://127.0.0.1/text', 'https://[::1]/text',
    'https://10.0.0.1/text', 'https://service.internal/text', 'https://service.local/text', 'https://unapproved.example.test/text',
    'https://user:pass@ai.example.test/text', 'https://ai.example.test/text?token=test', 'https://ai.example.test/text#fragment']) {
    assert.throws(() => make(async () => {}, { endpoint }), /endpoint configuration/);
  }
});

test('adapter sends versioned bounded metadata request and disables redirects', async () => {
  let captured;
  const adapter = make(async (target, options) => {
    captured = { target, options };
    return Response.json({ output: { fixture: true }, usage: { inputTokens: 2, outputTokens: 1 } });
  }, { apiKey: 'fixture-credential' });
  assert.deepEqual(await adapter.generateText(request), { output: { fixture: true }, usage: { inputTokens: 2, outputTokens: 1 } });
  assert.equal(captured.options.redirect, 'error');
  assert.equal(captured.options.headers.authorization, 'Bearer fixture-credential');
  assert.equal(JSON.parse(captured.options.body).maxOutputTokens, 100);
  assert.equal(JSON.parse(captured.options.body).model, 'fixture/model');
  assert.equal(JSON.parse(captured.options.body).promptVersion, 'fixture/1');
});

test('only transient status codes are retryable and raw provider errors never escape', async () => {
  for (const [status, retryable] of [[400, false], [401, false], [403, false], [429, true], [500, true], [503, true]]) {
    const adapter = make(async () => new Response('private fixture provider details', { status }));
    await assert.rejects(adapter.generateText(request), (error) => {
      assert.ok(error instanceof AiProviderError);
      assert.equal(error.retryable, retryable);
      assert.equal(error.message.includes('private fixture'), false);
      return true;
    });
  }
});

test('bad content type, JSON, output shape and usage are rejected', async () => {
  const responses = [
    () => new Response('not json', { headers: { 'content-type': 'text/html' } }),
    () => new Response('not json', { headers: { 'content-type': 'application/json' } }),
    () => Response.json({ usage: { inputTokens: 1 } }),
    () => Response.json({ output: {}, usage: { costMicros: -1 } }),
    () => Response.json({ output: {}, privateDebug: 'fixture' }),
  ];
  for (const response of responses) await assert.rejects(make(async () => response()).generateText(request), { code: 'invalid_output' });
});

test('streaming body size and response time are bounded', async () => {
  const tooLarge = make(async () => Response.json({ output: 'x'.repeat(2000) }), { maxResponseBytes: 100 });
  await assert.rejects(tooLarge.generateText(request), { code: 'invalid_output' });
  let signal;
  const hanging = make(async (_target, options) => { signal = options.signal; return new Promise(() => {}); }, { timeoutMs: 10 });
  await assert.rejects(hanging.generateText(request), { code: 'timeout' });
  assert.equal(signal.aborted, true);
});

test('caller cancellation prevents dispatch', async () => {
  const abort = new AbortController();
  abort.abort();
  let calls = 0;
  const adapter = make(async () => { calls += 1; return Response.json({ output: {} }); });
  await assert.rejects(adapter.generateText({ ...request, signal: abort.signal }), { code: 'cancelled' });
  assert.equal(calls, 0);
});
