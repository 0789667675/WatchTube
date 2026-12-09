const { spawnSync } = require('node:child_process');
const path = require('node:path');

const packageRoot = path.resolve(__dirname, '..');
const SAFE_LOCAL_DATABASE_URL = 'postgresql://127.0.0.1:5432/watchtube?schema=public';

function parseDatabaseUrl(value, name) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} must be a PostgreSQL connection URL.`);
  }

  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error(`${name} must be a PostgreSQL connection URL.`);
  }

  if (!url.hostname.endsWith('.neon.tech')) {
    throw new Error(`${name} must target a Neon endpoint.`);
  }
  return url;
}

function createPrismaEnvironment(env) {
  if (env.WATCHTUBE_ALLOW_PRODUCTION_MIGRATIONS !== '1') {
    throw new Error('Set WATCHTUBE_ALLOW_PRODUCTION_MIGRATIONS=1 to confirm a Neon migration.');
  }

  const pooledUrl = parseDatabaseUrl(env.DATABASE_URL, 'DATABASE_URL');
  const directUrl = parseDatabaseUrl(env.DATABASE_URL_UNPOOLED, 'DATABASE_URL_UNPOOLED');
  const directHostFromPooler = pooledUrl.hostname.replace('-pooler', '');

  if (!pooledUrl.hostname.includes('-pooler')) {
    throw new Error('DATABASE_URL must use the Neon pooled endpoint.');
  }
  if (directUrl.hostname.includes('-pooler') || directHostFromPooler !== directUrl.hostname) {
    throw new Error('DATABASE_URL_UNPOOLED must use the matching direct Neon endpoint.');
  }
  if (pooledUrl.pathname !== directUrl.pathname) {
    throw new Error('The Neon pooled and direct URLs must target the same database.');
  }

  return {
    ...env,
    WATCHTUBE_DATABASE_URL: env.DATABASE_URL,
    WATCHTUBE_DIRECT_URL: env.DATABASE_URL_UNPOOLED,
    DATABASE_URL: SAFE_LOCAL_DATABASE_URL,
    DATABASE_URL_UNPOOLED: SAFE_LOCAL_DATABASE_URL,
  };
}

function runPrisma(env) {
  const cliPath = require.resolve('prisma');
  const result = spawnSync(process.execPath, [
    cliPath,
    'migrate',
    'deploy',
    '--schema',
    'prisma/schema.prisma',
  ], {
    cwd: packageRoot,
    env,
    stdio: 'inherit',
  });

  if (result.error) throw result.error;
  if (result.status === null) {
    throw new Error('The Prisma migration process did not exit normally.');
  }
  process.exitCode = result.status;
}

function main() {
  runPrisma(createPrismaEnvironment(process.env));
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error(`[database] ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = {
  createPrismaEnvironment,
};
