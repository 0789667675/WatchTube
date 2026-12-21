process.env.WATCHTUBE_LOCAL_ONLY = '1';
const path = require('node:path');

function loadEnvFile(filePath) {
  if (typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(filePath);
  }
}

const packageEnv = path.resolve(__dirname, '../.env');
try {
  loadEnvFile(packageEnv);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (!process.env.WATCHTUBE_DATABASE_URL?.trim()) {
  throw new Error('Local API development requires WATCHTUBE_DATABASE_URL for the least-privilege API role.');
}
process.env.DATABASE_URL = process.env.WATCHTUBE_DATABASE_URL;
delete process.env.DATABASE_URL_UNPOOLED;
delete process.env.WATCHTUBE_DIRECT_URL;

// Local-only mode must never reach a hosted Redis endpoint. Prefer an explicit
// loopback override and otherwise use the conventional local Redis address.
const localRedisUrl = process.env.WATCHTUBE_LOCAL_REDIS_URL?.trim() || 'redis://127.0.0.1:6379';
let parsedRedis;
try {
  parsedRedis = new URL(localRedisUrl);
} catch {
  throw new Error('WATCHTUBE_LOCAL_REDIS_URL must be a valid redis:// or rediss:// URL.');
}
const redisHostname = parsedRedis.hostname.replace(/^\[|\]$/g, '').toLowerCase();
if (
  !['redis:', 'rediss:'].includes(parsedRedis.protocol)
  || !['localhost', '127.0.0.1', '::1'].includes(redisHostname)
) {
  throw new Error('WATCHTUBE_LOCAL_REDIS_URL must target a loopback Redis host.');
}
process.env.REDIS_URL = localRedisUrl;
delete process.env.REDIS_HOST;
delete process.env.REDIS_PORT;

if (!process.env.NODE_ENV) process.env.NODE_ENV = 'development';

require('ts-node').register({
  project: path.resolve(__dirname, '../tsconfig.json'),
});
require('../src/index.ts');
