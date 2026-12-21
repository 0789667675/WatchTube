/**
 * Local development must never connect to hosted services. The root `.env`
 * carries deployment endpoints, so the Next dev launcher replaces the Redis
 * URL with a loopback value before the API composition root is imported.
 */
function resolveLocalRedisUrl(env = process.env) {
  const value = env.WATCHTUBE_LOCAL_REDIS_URL?.trim() || 'redis://127.0.0.1:6379';
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('WATCHTUBE_LOCAL_REDIS_URL must be a valid redis:// or rediss:// URL.');
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !['redis:', 'rediss:'].includes(parsed.protocol)
    || !['localhost', '127.0.0.1', '::1'].includes(hostname)
  ) {
    throw new Error('WATCHTUBE_LOCAL_REDIS_URL must target a loopback Redis host.');
  }
  return value;
}

function resolveLocalDatabaseUrl(env = process.env) {
  const value = env.WATCHTUBE_LOCAL_DATABASE_URL?.trim()
    || env.WATCHTUBE_DATABASE_URL?.trim();
  if (!value) {
    throw new Error('Local development requires a database URL for watchtube_dev.');
  }

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('The local database URL must be a valid PostgreSQL URL for watchtube_dev.');
  }
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  let databaseName;
  try {
    databaseName = decodeURIComponent(parsed.pathname.slice(1));
  } catch {
    throw new Error('The local database URL must target loopback watchtube_dev.');
  }
  if (
    !['postgres:', 'postgresql:'].includes(parsed.protocol)
    || !['localhost', '127.0.0.1', '::1'].includes(hostname)
    || databaseName !== 'watchtube_dev'
  ) {
    throw new Error('The local database URL must target loopback watchtube_dev.');
  }
  return value;
}

module.exports = { resolveLocalDatabaseUrl, resolveLocalRedisUrl };
