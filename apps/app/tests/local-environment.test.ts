import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const {
  resolveLocalDatabaseUrl,
  resolveLocalRedisUrl,
} = require('../scripts/local-endpoint-safety.cjs');

test('local development selects only loopback watchtube_dev from the established database setting', () => {
  assert.equal(
    resolveLocalDatabaseUrl({
      WATCHTUBE_DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/watchtube_dev',
    }),
    'postgresql://user:pass@127.0.0.1:5432/watchtube_dev',
  );
  assert.equal(
    resolveLocalDatabaseUrl({
      WATCHTUBE_LOCAL_DATABASE_URL: 'postgresql://user:pass@localhost:5432/watchtube_dev',
      WATCHTUBE_DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/watchtube_dev',
    }),
    'postgresql://user:pass@localhost:5432/watchtube_dev',
  );
});

test('local database selection rejects hosted URLs and any database other than watchtube_dev', () => {
  assert.throws(
    () => resolveLocalDatabaseUrl({
      WATCHTUBE_DATABASE_URL: 'postgresql://user:pass@db.example.invalid:5432/watchtube_dev',
    }),
    /loopback watchtube_dev/,
  );
  assert.throws(
    () => resolveLocalDatabaseUrl({
      WATCHTUBE_LOCAL_DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/other_db',
      WATCHTUBE_DATABASE_URL: 'postgresql://user:pass@127.0.0.1:5432/watchtube_dev',
    }),
    /loopback watchtube_dev/,
  );
  assert.throws(
    () => resolveLocalDatabaseUrl({}),
    /database URL for watchtube_dev/,
  );
});

test('local development replaces a hosted Redis URL with a loopback endpoint', () => {
  assert.equal(resolveLocalRedisUrl({}), 'redis://127.0.0.1:6379');
  assert.equal(
    resolveLocalRedisUrl({ WATCHTUBE_LOCAL_REDIS_URL: 'redis://localhost:6380' }),
    'redis://localhost:6380',
  );
  assert.equal(
    resolveLocalRedisUrl({ WATCHTUBE_LOCAL_REDIS_URL: 'rediss://[::1]:6380' }),
    'rediss://[::1]:6380',
  );
});

test('local development rejects external or invalid Redis endpoints', () => {
  assert.throws(
    () => resolveLocalRedisUrl({ WATCHTUBE_LOCAL_REDIS_URL: 'rediss://cache.example.invalid:6379' }),
    /loopback Redis host/,
  );
  assert.throws(
    () => resolveLocalRedisUrl({ WATCHTUBE_LOCAL_REDIS_URL: 'http://127.0.0.1:6379' }),
    /loopback Redis host/,
  );
  assert.throws(
    () => resolveLocalRedisUrl({ WATCHTUBE_LOCAL_REDIS_URL: 'not a url' }),
    /valid redis:\/\/ or rediss:\/\/ URL/,
  );
});

test('the Next dev launcher applies the loopback Redis endpoint before spawning', async () => {
  const source = await readFile(new URL('../scripts/with-root-env.cjs', import.meta.url), 'utf8');
  assert.match(source, /resolveLocalDatabaseUrl/);
  assert.match(source, /resolveLocalRedisUrl/);
  assert.match(source, /process\.env\.REDIS_URL = localRedisUrl/);
  assert.match(source, /delete process\.env\.REDIS_HOST/);
  assert.match(source, /WATCHTUBE_LOCAL_ONLY = '1'/);
  assert.match(source, /process\.env\.PORT = inheritedPort\?\.trim\(\) \|\| '3000'/);
  assert.match(source, /process\.env\.API_ALLOWED_ORIGINS = localOrigin/);
  assert.match(source, /process\.env\.WATCHTUBE_NEXT_DIST_DIR = '\.next-local'/);
});

test('the app build directory can be isolated for a local-only runtime', async () => {
  const source = await readFile(new URL('../next.config.mjs', import.meta.url), 'utf8');
  assert.match(source, /distDir: process\.env\.WATCHTUBE_NEXT_DIST_DIR \|\| '\.next'/);
});
