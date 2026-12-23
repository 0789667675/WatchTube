/**
 * Runs the Next.js CLI with the monorepo root environment loaded.
 *
 * Next.js only discovers `.env` files next to the application directory. The
 * single source of configuration is the repository-root `.env` (or the file
 * named by WATCHTUBE_ENV_FILE). Existing process variables always win, so a
 * deployment that injects configuration is unaffected.
 *
 * `--local` selects the loopback development database from
 * WATCHTUBE_LOCAL_DATABASE_URL or WATCHTUBE_DATABASE_URL, and isolates its
 * Next.js build output so another app instance cannot take over this runtime.
 * It never writes to a configured remote database.
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const {
  resolveLocalDatabaseUrl,
  resolveLocalRedisUrl,
} = require('./local-endpoint-safety.cjs');

const appRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(appRoot, '../..');
const inheritedPort = process.env.PORT;
const args = process.argv.slice(2);
const localIndex = args.indexOf('--local');
const local = localIndex !== -1;
if (local) args.splice(localIndex, 1);
if (args.length === 0) {
  console.error('Usage: with-root-env.cjs [--local] <next-command> [...args]');
  process.exit(2);
}

function loadFile(filePath) {
  if (typeof process.loadEnvFile !== 'function') {
    console.error(`Node ${process.version} does not support process.loadEnvFile; Node 22+ is required.`);
    process.exit(2);
  }
  try {
    process.loadEnvFile(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
  return true;
}

const envFile = path.resolve(repoRoot, process.env.WATCHTUBE_ENV_FILE || '.env');
if (!loadFile(envFile)) {
  console.warn(`[watchtube] No root environment file at ${path.basename(envFile)}; relying on injected environment.`);
}
// An optional application-local override file is still honoured by Next itself.
loadFile(path.join(appRoot, '.env.local'));

if (local) {
  let localUrl;
  try {
    localUrl = resolveLocalDatabaseUrl();
  } catch (error) {
    console.error(`[watchtube] ${error.message}`);
    process.exit(2);
  }
  process.env.DATABASE_URL = localUrl;
  process.env.DATABASE_URL_UNPOOLED = localUrl;
  process.env.WATCHTUBE_DATABASE_URL = localUrl;
  process.env.WATCHTUBE_DIRECT_URL = localUrl;
  process.env.WATCHTUBE_LOCAL_ONLY = '1';
  process.env.NODE_ENV = 'development';
  process.env.WATCHTUBE_NEXT_DIST_DIR = '.next-local';

  // The API refuses to start in local-only mode when Redis is external. The
  // shared root environment may contain a hosted Redis URL for deployment, so
  // select a loopback endpoint here instead of letting the whole API fail to
  // load (which used to surface as a generic 503 on every request).
  let localRedisUrl;
  try {
    localRedisUrl = resolveLocalRedisUrl();
  } catch (error) {
    console.error(`[watchtube] ${error.message}`);
    process.exit(2);
  }
  process.env.REDIS_URL = localRedisUrl;
  delete process.env.REDIS_HOST;
  delete process.env.REDIS_PORT;
  process.env.PORT = inheritedPort?.trim() || '3000';
  const localOrigin = `http://127.0.0.1:${process.env.PORT}`;
  process.env.WATCHTUBE_PUBLIC_ORIGIN = localOrigin;
  process.env.API_ALLOWED_ORIGINS = localOrigin;
  console.log('[watchtube] Using the loopback development database and Redis endpoint.');
}

const nextBin = require.resolve('next/dist/bin/next');
const result = spawnSync(process.execPath, [nextBin, ...args], {
  stdio: 'inherit',
  env: process.env,
  cwd: appRoot,
});
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
