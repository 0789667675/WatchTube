// Run worker tests against an explicitly supplied disposable local database/Redis.
// Never loads an environment file and never uses real storage credentials.
const { spawnSync } = require('node:child_process');
const path = require('node:path');

if (process.env.NODE_ENV !== 'test' || process.env.WATCHTUBE_LOCAL_ONLY !== '1') {
    throw new Error('Isolated worker tests require NODE_ENV=test and WATCHTUBE_LOCAL_ONLY=1.');
}
for (const name of ['DATABASE_URL', 'WATCHTUBE_DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'WATCHTUBE_DIRECT_URL', 'REDIS_URL']) {
    if (!process.env[name]) continue;
    let hostname;
    try { hostname = new URL(process.env[name]).hostname; } catch { throw new Error(`${name} must be a valid local test URL.`); }
    if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
        throw new Error(`${name} must use loopback for isolated worker tests.`);
    }
}
if (!process.env.DATABASE_URL && !process.env.WATCHTUBE_DATABASE_URL) {
    throw new Error('Supply a disposable local worker test database.');
}

const environment = {
    ...process.env,
    NODE_OPTIONS: '--max-old-space-size=512',
    WATCHTUBE_RUN_QUEUE_TESTS: '1',
    WATCHTUBE_TEST_S3_ENDPOINT: new URL('http://127.0.0.1:9').origin,
};
// Exercise independent email startup without R2 and prevent accidental cloud access.
for (const name of ['CLOUDFLARE_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) {
    delete environment[name];
}
const result = spawnSync('pnpm', ['test'], {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
    env: environment,
});
process.exitCode = result.status ?? 1;
