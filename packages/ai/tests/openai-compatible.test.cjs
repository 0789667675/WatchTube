const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AiProviderError, createOpenAiCompatibleTextAdapter } = require('../dist');

global.fetch = async () => { throw new Error('Network disabled in AI unit tests'); };

function options(fetch, extra = {}) {
  return {
    id: 'watchtube-test',
    model: 'qwen2.5-instruct',
    endpoint: 'https://inference.example.test/v1/chat/completions',
    allowedOrigins: ['https://inference.example.test'],
    fetch,
    ...extra,
  };
}

function request(task = 'chat-assistant') {
  return {
    task,
    system: 'Fixture system instructions.',
    input: 'Fixture user input.',
    promptVersion: 'fixture/1',
    maxOutputTokens: 128,
    signal: new AbortController().signal,
  };
}

test('OpenAI-compatible adapter sends a bounded, typed request and returns usage', async () => {
  let sent;
  const adapter = createOpenAiCompatibleTextAdapter(options(async (url, init) => {
    sent = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({
      choices: [{ message: { content: 'Fixture response.' } }],
      usage: { prompt_tokens: 4, completion_tokens: 3 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }, { apiKey: 'fixture-credential' }));

  const result = await adapter.generateText(request('chat-assistant'));
  assert.equal(sent.url, 'https://inference.example.test/v1/chat/completions');
  assert.equal(sent.init.redirect, 'error');
  assert.equal(sent.init.headers.authorization, 'Bearer fixture-credential');
  assert.deepEqual(sent.body.messages, [
    { role: 'system', content: 'Fixture system instructions.' },
    { role: 'user', content: 'Fixture user input.' },
  ]);
  assert.equal(sent.body.response_format, undefined);
  assert.equal(result.output, 'Fixture response.');
  assert.deepEqual(result.usage, { inputTokens: 4, outputTokens: 3 });
});

test('structured tasks request JSON output', async () => {
  let sentBody;
  const adapter = createOpenAiCompatibleTextAdapter(options(async (_url, init) => {
    sentBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }));
  await adapter.generateText(request('moderation-assistance'));
  assert.deepEqual(sentBody.response_format, { type: 'json_object' });
});

test('unsafe endpoint configurations are refused before fetch', () => {
  for (const patch of [
    { endpoint: 'http://inference.example.test/v1/chat/completions', allowedOrigins: ['http://inference.example.test'] },
    { endpoint: 'https://127.0.0.1/v1/chat/completions', allowedOrigins: ['https://127.0.0.1'] },
    { endpoint: 'https://other.example.test/v1/chat/completions', allowedOrigins: ['https://inference.example.test'] },
    { endpoint: 'https://inference.example.test/v1/embeddings' },
  ]) {
    assert.throws(() => createOpenAiCompatibleTextAdapter(options(undefined, patch)), /Unapproved AI endpoint/);
  }
});

test('private self-hosted endpoints require explicit operator approval', () => {
  const endpoint = 'https://inference.internal/v1/chat/completions';
  assert.throws(() => createOpenAiCompatibleTextAdapter(options(undefined, {
    endpoint,
    allowedOrigins: ['https://inference.internal'],
  })), /Unapproved AI endpoint/);
  assert.doesNotThrow(() => createOpenAiCompatibleTextAdapter(options(undefined, {
    endpoint,
    allowedOrigins: ['https://inference.internal'],
    allowPrivateNetwork: true,
  })));
});

test('provider failures and malformed responses are sanitized', async () => {
  const unavailable = createOpenAiCompatibleTextAdapter(options(async () => new Response('private fixture body', {
    status: 429,
    headers: { 'content-type': 'text/plain' },
  })));
  await assert.rejects(() => unavailable.generateText(request()), (error) => {
    assert.ok(error instanceof AiProviderError);
    assert.equal(error.code, 'unavailable');
    assert.equal(error.retryable, true);
    assert.equal(error.message.includes('private fixture'), false);
    return true;
  });

  const invalid = createOpenAiCompatibleTextAdapter(options(async () => new Response(
    JSON.stringify({ choices: [{ message: { content: '' } }] }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  )));
  await assert.rejects(() => invalid.generateText(request()), (error) => {
    assert.ok(error instanceof AiProviderError);
    assert.equal(error.code, 'invalid_output');
    return true;
  });
});
