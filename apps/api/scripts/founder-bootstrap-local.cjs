const path = require('node:path');
const readline = require('node:readline/promises');

const root = path.resolve(__dirname, '../../..');
const apiRoot = path.join(root, 'apps', 'api');

function targetDescription(localUrl) {
  const parsed = new URL(localUrl);
  const database = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  return `${parsed.hostname}:${parsed.port || '5432'}/${database}`;
}

function readHidden(prompt) {
  const input = process.stdin;
  const output = process.stdout;
  if (!input.isTTY || !output.isTTY || typeof input.setRawMode !== 'function') {
    return Promise.reject(new Error('Interactive terminal required.'));
  }

  return new Promise((resolve, reject) => {
    let value = '';
    const previousRawMode = Boolean(input.isRaw);
    output.write(prompt);
    input.setRawMode(true);
    input.resume();

    const finish = (error) => {
      input.off('data', onData);
      input.setRawMode(previousRawMode);
      output.write('\n');
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk) => {
      for (const character of chunk.toString('utf8')) {
        if (character === '\u0003' || character === '\u0004') {
          finish(new Error('Cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          finish();
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = Array.from(value).slice(0, -1).join('');
          continue;
        }
        if (character >= ' ') value += character;
      }
    };

    input.on('data', onData);
  });
}

async function collectCredentials() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Interactive terminal required.');
  }

  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
  let email;
  let ownerConfirmation;
  try {
    email = await prompt.question('Founder email: ');
    ownerConfirmation = await prompt.question('Type OWNER to confirm you are the platform owner: ');
  } finally {
    prompt.close();
  }
  if (ownerConfirmation !== 'OWNER') {
    throw new Error('Owner confirmation did not match.');
  }

  let password = '';
  let confirmation = '';
  try {
    password = await readHidden('Founder password (input hidden): ');
    confirmation = await readHidden('Confirm Founder password (input hidden): ');
    if (password !== confirmation) throw new Error('Password confirmation did not match.');
    return { email: email.trim(), password, ownerConfirmed: true };
  } finally {
    password = '';
    confirmation = '';
  }
}

function reportFailure(error) {
  if (error && error.message === 'Node.js 22 or later is required.') {
    console.error(error.message);
    return;
  }
  if (error && error.message === 'A loopback WATCHTUBE_LOCAL_DATABASE_URL is required; no database was accessed.') {
    console.error(error.message);
    return;
  }
  if (error && error.name === 'FounderBootstrapError') {
    console.error(error.message);
    return;
  }
  if (error && (error.code === 'P2021' || error.code === 'P2022')) {
    console.error('The required local WatchTube schema is missing or outdated. No migration was run.');
    return;
  }
  if (error && error.code === 'P2002') {
    console.error('The email is already in use. No account was provisioned.');
    return;
  }
  if (error && error.message === 'Interactive terminal required.') {
    console.error(error.message);
    return;
  }
  if (error && (
    error.message === 'Cancelled.'
    || error.message === 'Password confirmation did not match.'
    || error.message === 'Owner confirmation did not match.'
  )) {
    console.error(error.message);
    return;
  }
  console.error('Founder bootstrap failed. No credentials or database connection details were displayed.');
}

async function main() {
  if (typeof process.loadEnvFile !== 'function') {
    throw new Error('Node.js 22 or later is required.');
  }
  try {
    process.loadEnvFile(path.join(root, '.env'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const localUrl = process.env.WATCHTUBE_LOCAL_DATABASE_URL?.trim();
  const { isLoopbackDatabaseUrl } = require(path.join(
    root,
    'packages',
    'database',
    'scripts',
    'prisma-local.cjs',
  ));
  if (!localUrl || !isLoopbackDatabaseUrl(localUrl)) {
    throw new Error('A loopback WATCHTUBE_LOCAL_DATABASE_URL is required; no database was accessed.');
  }

  process.env.WATCHTUBE_DATABASE_URL = localUrl;
  process.env.WATCHTUBE_DIRECT_URL = localUrl;
  process.env.DATABASE_URL = localUrl;
  process.env.DATABASE_URL_UNPOOLED = localUrl;
  process.env.WATCHTUBE_LOCAL_ONLY = '1';

  const tsNode = require(require.resolve('ts-node', { paths: [apiRoot] }));
  tsNode.register({ project: path.join(apiRoot, 'tsconfig.json') });
  const { db } = require(path.join(root, 'packages', 'database'));
  const {
    bootstrapInitialFounder,
    founderBootstrapClosed,
  } = require(path.join(apiRoot, 'src', 'services', 'founderBootstrap.service.ts'));

  console.log(`Verified local database target: ${targetDescription(localUrl)}`);
  try {
    await db.$connect();
    if (await founderBootstrapClosed()) {
      console.error('Founder bootstrap has already been completed or previously provisioned; refusing another account.');
      process.exitCode = 1;
      return;
    }

    const credentials = await collectCredentials();
    try {
      await bootstrapInitialFounder(credentials);
      console.log('Initial Founder account provisioned. Email verification remains governed by the existing account flow.');
    } finally {
      credentials.password = '';
    }
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    reportFailure(error);
    process.exitCode = 1;
  });
}

module.exports = { targetDescription };
