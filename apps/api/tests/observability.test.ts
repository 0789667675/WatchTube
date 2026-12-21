import assert from 'node:assert/strict';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import express from 'express';
import { afterEach, test } from 'node:test';
import {
  accessLoggingEnabled,
  createAccessLogEntry,
  createObservabilityMiddleware,
  resolveRequestId,
  sanitizeRequestPath,
} from '../src/middleware/observability';

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  })));
});

async function requestWith(
  middleware: express.RequestHandler,
  path: string,
  headers: Record<string, string> = {},
): Promise<Response> {
  const app = express();
  app.use(middleware);
  app.get('/videos/123', (_request, response) => {
    response.status(201).json({ ok: true });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  servers.push(server);
  const address = server.address() as AddressInfo;
  return fetch(`http://127.0.0.1:${address.port}${path}`, { headers });
}

test('access logging is off in tests and on in production unless explicitly overridden', () => {
  assert.equal(accessLoggingEnabled({ NODE_ENV: 'test' }), false);
  assert.equal(accessLoggingEnabled({}), false);
  assert.equal(accessLoggingEnabled({ NODE_ENV: 'production' }), true);
  assert.equal(accessLoggingEnabled({ NODE_ENV: 'production', WATCHTUBE_ACCESS_LOG: '0' }), false);
  assert.equal(accessLoggingEnabled({ NODE_ENV: 'test', WATCHTUBE_ACCESS_LOG: '1' }), true);
  assert.equal(accessLoggingEnabled({ NODE_ENV: 'test', WATCHTUBE_ACCESS_LOG: '0' }), false);
});

test('request IDs accept bounded tracing values and replace malformed input', () => {
  assert.equal(resolveRequestId('abc-12345678', () => 'generated-id'), 'abc-12345678');
  assert.equal(resolveRequestId(['ordered-id-12345678', 'second'], () => 'generated-id'), 'ordered-id-12345678');
  assert.equal(resolveRequestId('short', () => 'generated-id'), 'generated-id');
  assert.equal(resolveRequestId('bad id with spaces', () => 'generated-id'), 'generated-id');
  assert.equal(resolveRequestId('bad\nheader-value', () => 'generated-id'), 'generated-id');
  assert.equal(resolveRequestId(undefined, () => 'generated-id'), 'generated-id');
});

test('logged paths drop query strings, hashes, control characters, and unbounded input', () => {
  assert.equal(sanitizeRequestPath('/videos/123?token=secret#fragment'), '/videos/123');
  assert.equal(sanitizeRequestPath('/videos/123'), '/videos/123');
  assert.equal(sanitizeRequestPath('videos/123'), '/videos/123');
  assert.equal(sanitizeRequestPath('/videos/\u0000\u001f123'), '/videos/123');
  assert.equal(sanitizeRequestPath(undefined), '/');
  assert.equal(sanitizeRequestPath(`/${'a'.repeat(700)}`).length, 512);
});

test('structured access entries contain no query string, headers, or request body', () => {
  const entry = createAccessLogEntry({
    requestId: 'request-id-12345678',
    method: 'get',
    path: '/videos/123?access_token=must-not-appear',
    status: 201,
    durationMs: 12.6,
    timestamp: Date.UTC(2026, 11, 9, 12, 0, 0),
  });
  assert.deepEqual(entry, {
    timestamp: '2026-12-09T12:00:00.000Z',
    level: 'info',
    service: 'watchtube-api',
    event: 'http_request',
    requestId: 'request-id-12345678',
    method: 'GET',
    path: '/videos/123',
    status: 201,
    durationMs: 13,
  });
  assert.equal(JSON.stringify(entry).includes('access_token'), false);
});

test('middleware reuses a valid request ID and emits one sanitized completion line', async () => {
  const lines: string[] = [];
  const middleware = createObservabilityMiddleware({
    enabled: true,
    write: (line) => lines.push(line),
    now: (() => {
      let value = 1_000;
      return () => (value += 5);
    })(),
    generateRequestId: () => 'generated-id-12345678',
  });

  const response = await requestWith(
    middleware,
    '/videos/123?access_token=must-not-appear',
    { 'x-request-id': 'incoming-id-12345678' },
  );
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('x-request-id'), 'incoming-id-12345678');
  await response.text();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.requestId, 'incoming-id-12345678');
  assert.equal(entry.path, '/videos/123');
  assert.equal(entry.status, 201);
  assert.equal(entry.method, 'GET');
  assert.equal(entry.durationMs, 5);
  assert.equal(lines[0].includes('must-not-appear'), false);
});

test('disabled middleware still propagates a generated request ID without logging', async () => {
  const lines: string[] = [];
  const middleware = createObservabilityMiddleware({
    enabled: false,
    write: (line) => lines.push(line),
    generateRequestId: () => 'generated-id-12345678',
  });

  const response = await requestWith(middleware, '/videos/123');
  await response.text();
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(response.headers.get('x-request-id'), 'generated-id-12345678');
  assert.equal(lines.length, 0);
});
