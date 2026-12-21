import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeStartupError } from '../server/startup-error';

test('startup diagnostics keep the actionable cause but redact service URLs', () => {
  const detail = sanitizeStartupError(
    new Error('Local development requires Redis to use a loopback host; see rediss://user:pass@cache.example.invalid:6379'),
  );
  assert.match(detail, /Redis.*loopback/);
  assert.doesNotMatch(detail, /cache\.example\.invalid/);
  assert.doesNotMatch(detail, /user:pass/);
  assert.match(detail, /\[redacted-url\]/);
});

test('startup diagnostics redact credential assignments and stay bounded', () => {
  const detail = sanitizeStartupError(
    new Error(`JWT_SECRET=super-secret-value DATABASE_PASSWORD=another-secret ${'x'.repeat(5000)}`),
  );
  assert.doesNotMatch(detail, /super-secret-value/);
  assert.doesNotMatch(detail, /another-secret/);
  assert.ok(detail.length <= 1200);
});
