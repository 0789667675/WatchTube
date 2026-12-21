import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import { execFileSync, spawnSync } from 'node:child_process';
import cookieParser from 'cookie-parser';
import express from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import { PrismaClient } from '@watchtube/database';
import { createFounderRouter } from '../src/routes/founder.route';
import {
  bootstrapInitialFounder,
  FounderBootstrapError,
  type FounderBootstrapDependencies,
  type FounderBootstrapStore,
} from '../src/services/founderBootstrap.service';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function findRepoRoot(): string {
  let cursor = __dirname;
  for (let i = 0; i < 8; i++) {
    if (fs.existsSync(path.join(cursor, 'packages', 'database', 'prisma', 'schema.prisma'))) {
      return cursor;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  throw new Error('Could not locate repository root for isolated Founder integration test.');
}

function parseEnvValue(envFilePath: string, key: string): string | undefined {
  if (!fs.existsSync(envFilePath)) return undefined;
  const raw = fs.readFileSync(envFilePath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const separator = trimmed.indexOf('=');
    if (separator <= 0 || trimmed.slice(0, separator).trim() !== key) continue;
    return trimmed.slice(separator + 1).trim().replace(/^['"]|['"]$/g, '');
  }
  return undefined;
}

function resolveLocalPostgresUrl(repoRoot: string): string | null {
  const databaseEnv = path.join(repoRoot, 'packages', 'database', '.env');
  const candidates = [
    process.env.WATCHTUBE_DATABASE_URL,
    process.env.DATABASE_URL,
    parseEnvValue(databaseEnv, 'WATCHTUBE_DATABASE_URL'),
    parseEnvValue(databaseEnv, 'DATABASE_URL'),
  ];
  const candidate = candidates.find(Boolean);
  if (!candidate) return null;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Invalid PostgreSQL connection URL for Founder integration test.');
  }
  if (
    (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:')
    || !LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase())
  ) {
    throw new Error('Founder integration test refuses non-loopback PostgreSQL targets.');
  }
  return candidate;
}

function databaseUrl(baseUrl: string, name: string): string {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${name}`;
  parsed.search = '';
  return parsed.toString();
}

interface MemoryUser {
  id: string;
  email: string;
  passwordHash: string;
  role: string;
  status: string;
  emailVerifiedAt: Date | null;
}

interface MemoryAudit {
  actorId: string;
  action: string;
  metadata: Record<string, string>;
}

function createMemoryDatabase(
  seed: MemoryUser[] = [],
  failAudit = false,
  priorBootstrap = false,
) {
  let state = {
    users: [...seed],
    audits: (priorBootstrap
      ? [{
          actorId: randomUUID(),
          action: 'FOUNDER_INITIALIZED',
          metadata: { source: 'prior-bootstrap' },
        }]
      : []) as MemoryAudit[],
  };
  let transactionTail = Promise.resolve();

  const runInTransaction: FounderBootstrapDependencies['runInTransaction'] = async (operation) => {
    const previous = transactionTail;
    let release = () => {};
    transactionTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;

    const draft = {
      users: state.users.map((user) => ({ ...user })),
      audits: state.audits.map((audit) => ({ ...audit, metadata: { ...audit.metadata } })),
    };
    let lockAcquired = false;
    const store: FounderBootstrapStore = {
      acquireBootstrapLock: async () => {
        lockAcquired = true;
      },
      hasPriorBootstrap: async () => {
        assert.equal(lockAcquired, true);
        return draft.users.some((user) => user.role === 'SUPER_ADMIN')
          || draft.audits.some((audit) => audit.action === 'FOUNDER_INITIALIZED');
      },
      emailExists: async (email) => draft.users.some((user) => user.email === email),
      createFounder: async ({ email, passwordHash }) => {
        const account = {
          id: randomUUID(),
          email,
          passwordHash,
          role: 'SUPER_ADMIN',
          status: 'GOOD_STANDING',
          emailVerifiedAt: null,
        };
        draft.users.push(account);
        return { id: account.id, email: account.email };
      },
      recordProvisioningAudit: async (account) => {
        if (failAudit) throw new Error('simulated audit failure');
        draft.audits.push({
          actorId: account.id,
          action: 'FOUNDER_INITIALIZED',
          metadata: { source: 'local-cli-bootstrap' },
        });
      },
    };

    try {
      const result = await operation(store);
      state = draft;
      return result;
    } finally {
      release();
    }
  };

  return {
    get state() {
      return state;
    },
    runInTransaction,
  };
}

function dependenciesFor(
  database: ReturnType<typeof createMemoryDatabase>,
): FounderBootstrapDependencies {
  return {
    runInTransaction: database.runInTransaction,
    hashPassword: (password, rounds) => bcrypt.hash(password, rounds),
  };
}

const founderCredentials = {
  email: 'Founder@watchtube.test',
  password: 'LocalFounderPassword123!',
  ownerConfirmed: true,
};

const activeServers: Server[] = [];

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

async function startFounderApp(db: unknown): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1/founder', createFounderRouter({
    prismaClient: db,
    auditEvent: async () => {},
  }));
  const server = createServer(app);
  activeServers.push(server);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve(`http://127.0.0.1:${port}`);
    });
  });
}

describe('local Founder bootstrap', () => {
  it('creates a hashed, unverified SUPER_ADMIN and an atomic audit record, then refuses repeats', async () => {
    const database = createMemoryDatabase();
    const dependencies = dependenciesFor(database);
    const account = await bootstrapInitialFounder(founderCredentials, dependencies);
    const user = database.state.users[0];

    assert.equal(account.email, 'founder@watchtube.test');
    assert.equal(user.role, 'SUPER_ADMIN');
    assert.equal(user.status, 'GOOD_STANDING');
    assert.equal(user.emailVerifiedAt, null);
    assert.notEqual(user.passwordHash, founderCredentials.password);
    assert.equal(await bcrypt.compare(founderCredentials.password, user.passwordHash), true);
    assert.equal(database.state.users.filter((candidate) => (
      candidate.role === 'SUPER_ADMIN' && candidate.status === 'GOOD_STANDING'
    )).length, 1);
    assert.deepEqual(database.state.audits, [{
      actorId: account.id,
      action: 'FOUNDER_INITIALIZED',
      metadata: { source: 'local-cli-bootstrap' },
    }]);

    await assert.rejects(
      bootstrapInitialFounder({
        email: 'another@watchtube.test',
        password: founderCredentials.password,
        ownerConfirmed: true,
      }, dependencies),
      (error: unknown) => error instanceof FounderBootstrapError && error.code === 'ALREADY_INITIALIZED',
    );
    assert.equal(database.state.users.length, 1);
    assert.equal(database.state.audits.length, 1);
  });

  it('serializes concurrent bootstrap attempts and refuses existing Founder accounts of any status', async () => {
    const database = createMemoryDatabase();
    const dependencies = dependenciesFor(database);
    const outcomes = await Promise.allSettled([
      bootstrapInitialFounder(founderCredentials, dependencies),
      bootstrapInitialFounder({
        email: 'second@watchtube.test',
        password: founderCredentials.password,
        ownerConfirmed: true,
      }, dependencies),
    ]);

    assert.equal(outcomes.filter((outcome) => outcome.status === 'fulfilled').length, 1);
    assert.equal(outcomes.filter((outcome) => outcome.status === 'rejected').length, 1);
    assert.equal(database.state.users.length, 1);
    assert.equal(database.state.audits.length, 1);

    const inactiveFounder = createMemoryDatabase([{
      id: randomUUID(),
      email: 'inactive@watchtube.test',
      passwordHash: 'already-hashed',
      role: 'SUPER_ADMIN',
      status: 'SUSPENDED',
      emailVerifiedAt: null,
    }]);
    await assert.rejects(
      bootstrapInitialFounder(founderCredentials, dependenciesFor(inactiveFounder)),
      (error: unknown) => error instanceof FounderBootstrapError && error.code === 'ALREADY_INITIALIZED',
    );
    assert.equal(inactiveFounder.state.users.length, 1);

    const historicalBootstrap = createMemoryDatabase([], false, true);
    await assert.rejects(
      bootstrapInitialFounder(founderCredentials, dependenciesFor(historicalBootstrap)),
      (error: unknown) => error instanceof FounderBootstrapError && error.code === 'ALREADY_INITIALIZED',
    );
    assert.equal(historicalBootstrap.state.users.length, 0);
  });

  it('refuses ambiguous legacy Founder records without deleting or downgrading any account', async () => {
    const legacyAccounts: MemoryUser[] = [
      {
        id: randomUUID(),
        email: 'legacy-one@watchtube.local',
        passwordHash: 'first-existing-hash',
        role: 'SUPER_ADMIN',
        status: 'GOOD_STANDING',
        emailVerifiedAt: null,
      },
      {
        id: randomUUID(),
        email: 'legacy-two@watchtube.local',
        passwordHash: 'second-existing-hash',
        role: 'SUPER_ADMIN',
        status: 'SUSPENDED',
        emailVerifiedAt: null,
      },
    ];
    const database = createMemoryDatabase(legacyAccounts);

    await assert.rejects(
      bootstrapInitialFounder(founderCredentials, dependenciesFor(database)),
      (error: unknown) => error instanceof FounderBootstrapError && error.code === 'ALREADY_INITIALIZED',
    );

    assert.deepEqual(database.state.users, legacyAccounts);
    assert.deepEqual(database.state.audits, []);
  });

  it('requires explicit owner confirmation before provisioning', async () => {
    const database = createMemoryDatabase();

    await assert.rejects(
      bootstrapInitialFounder(
        { email: founderCredentials.email, password: founderCredentials.password, ownerConfirmed: false },
        dependenciesFor(database),
      ),
      (error: unknown) => error instanceof FounderBootstrapError && error.code === 'INVALID_INPUT',
    );

    assert.deepEqual(database.state.users, []);
    assert.deepEqual(database.state.audits, []);
  });

  it('rolls back account creation when the transactional audit write fails', async () => {
    const database = createMemoryDatabase([], true);
    await assert.rejects(
      bootstrapInitialFounder(founderCredentials, dependenciesFor(database)),
      /simulated audit failure/,
    );
    assert.equal(database.state.users.length, 0);
    assert.equal(database.state.audits.length, 0);
  });

  it('allows the provisioned account to use the existing Founder password login and session flow', async () => {
    const database = createMemoryDatabase();
    const account = await bootstrapInitialFounder(
      founderCredentials,
      dependenciesFor(database),
    );
    const sessions: Array<{ userId: string }> = [];
    const db = {
      user: {
        async count() {
          return database.state.users.filter((user) => user.role === 'SUPER_ADMIN').length;
        },
        async findUnique({ where }: { where: { email: string } }) {
          return database.state.users.find((user) => user.email === where.email) ?? null;
        },
      },
      authSession: {
        async create({ data }: { data: { userId: string } }) {
          sessions.push({ userId: data.userId });
          return data;
        },
      },
    };
    const baseUrl = await startFounderApp(db);
    const response = await fetch(`${baseUrl}/api/v1/founder/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: founderCredentials.email,
        password: founderCredentials.password,
      }),
    });

    assert.equal(response.status, 200);
    assert.deepEqual(sessions, [{ userId: account.id }]);
    assert.match(response.headers.get('set-cookie') ?? '', /HttpOnly/i);
  });

  it('provisions, authenticates, and persists a Founder session in an isolated real PostgreSQL database', {
    timeout: 120_000,
  }, async (t) => {
    const repoRoot = findRepoRoot();
    const localUrl = resolveLocalPostgresUrl(repoRoot);
    if (!localUrl) {
      t.skip('A loopback PostgreSQL URL is required for the Founder integration test.');
      return;
    }

    const configuredDatabase = decodeURIComponent(new URL(localUrl).pathname.replace(/^\/+/, ''));
    const isolatedDatabase = `watchtube_founder_test_${Date.now()}_${randomBytes(4).toString('hex')}`;
    assert.notEqual(isolatedDatabase, configuredDatabase);
    assert.notEqual(isolatedDatabase, 'watchtube');

    const maintenancePrisma = new PrismaClient({
      datasources: { db: { url: databaseUrl(localUrl, 'postgres') } },
    });
    const persistentPrisma = new PrismaClient({
      datasources: { db: { url: localUrl } },
    });
    const isolatedUrl = databaseUrl(localUrl, isolatedDatabase);
    let databaseCreated = false;
    const testEmail = `founder-db-${randomUUID()}@watchtube.test`;

    try {
      try {
        await maintenancePrisma.$connect();
      } catch {
        t.skip('Loopback PostgreSQL is unavailable for the Founder integration test.');
        return;
      }

      await maintenancePrisma.$executeRawUnsafe(`CREATE DATABASE "${isolatedDatabase}"`);
      databaseCreated = true;

      const databaseRoot = path.join(repoRoot, 'packages', 'database');
      const prismaCli = require.resolve('prisma', { paths: [databaseRoot] });
      execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
        cwd: databaseRoot,
        env: {
          ...process.env,
          WATCHTUBE_DATABASE_URL: isolatedUrl,
          WATCHTUBE_DIRECT_URL: isolatedUrl,
          DATABASE_URL: isolatedUrl,
          DATABASE_URL_UNPOOLED: isolatedUrl,
        },
        stdio: 'ignore',
      });

      await persistentPrisma.$connect();
      assert.equal(await persistentPrisma.user.count({ where: { email: testEmail } }), 0);

      const integrationScript = String.raw`
        const crypto = require('node:crypto');
        const path = require('node:path');
        const root = process.cwd();
        const apiRoot = path.join(root, 'apps', 'api');
        process.env.NODE_ENV = 'test';
        process.env.JWT_SECRET = 'founder-isolated-auth-test-secret-0123456789';
        require(require.resolve('ts-node', { paths: [apiRoot] })).register({
          project: path.join(apiRoot, 'tsconfig.json'),
        });
        const { db } = require(path.join(root, 'packages', 'database'));
        const bcrypt = require(require.resolve('bcryptjs', { paths: [apiRoot] }));
        const express = require(require.resolve('express', { paths: [apiRoot] }));
        const cookieParser = require(require.resolve('cookie-parser', { paths: [apiRoot] }));
        const jwt = require(require.resolve('jsonwebtoken', { paths: [apiRoot] }));
        const { bootstrapInitialFounder } = require(path.join(apiRoot, 'src', 'services', 'founderBootstrap.service.ts'));
        const { createFounderRouter } = require(path.join(apiRoot, 'src', 'routes', 'founder.route.ts'));
        const { authenticate } = require(path.join(apiRoot, 'src', 'middleware', 'auth.ts'));
        const { requireSuperAdmin } = require(path.join(apiRoot, 'src', 'middleware', 'admin.ts'));
        const { createServer } = require('node:http');

        async function main() {
          let server;
          try {
            const password = crypto.randomBytes(32).toString('base64url');
            const email = process.env.FOUNDER_TEST_EMAIL;
            const account = await bootstrapInitialFounder({ email, password, ownerConfirmed: true });
            const storedUser = await db.user.findUnique({
              where: { id: account.id },
              select: { role: true, status: true, emailVerifiedAt: true, passwordHash: true },
            });
            const passwordMatches = Boolean(storedUser)
              && storedUser.role === 'SUPER_ADMIN'
              && storedUser.status === 'GOOD_STANDING'
              && storedUser.emailVerifiedAt === null
              && await bcrypt.compare(password, storedUser.passwordHash);

            const app = express();
            app.use(express.json());
            app.use(cookieParser());
            app.use('/api/v1/founder', createFounderRouter({ auditEvent: async () => {} }));
            app.get('/founder-only', authenticate, requireSuperAdmin, (_req, res) => res.status(204).end());
            server = createServer(app);
            await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
            const address = server.address();
            const baseUrl = 'http://127.0.0.1:' + address.port;
            const login = await fetch(baseUrl + '/api/v1/founder/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, password }),
            });
            const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
            const founderAuthorization = await fetch(baseUrl + '/founder-only', {
              headers: { cookie },
            });
            const founderSessionCount = await db.authSession.count({
              where: { userId: account.id, revokedAt: null },
            });
            const roleDenials = {};
            for (const role of ['ADMIN', 'MODERATOR']) {
              const user = await db.user.create({
                data: {
                  email: role.toLowerCase() + '-' + crypto.randomUUID() + '@watchtube.test',
                  passwordHash: 'test-hash-not-used',
                  role,
                  status: 'GOOD_STANDING',
                },
              });
              const sessionId = crypto.randomUUID();
              await db.authSession.create({
                data: {
                  id: sessionId,
                  userId: user.id,
                  tokenHash: crypto.createHash('sha256').update(crypto.randomBytes(32)).digest('hex'),
                  expiresAt: new Date(Date.now() + 60 * 60 * 1000),
                },
              });
              const token = jwt.sign(
                { id: user.id, sid: sessionId },
                process.env.JWT_SECRET,
                { expiresIn: '1h' },
              );
              const denied = await fetch(baseUrl + '/founder-only', {
                headers: { cookie: 'token=' + token },
              });
              roleDenials[role] = denied.status;
            }

            const result = {
              passwordMatches,
              loginStatus: login.status,
              founderSessionCount,
              founderAuthorizationStatus: founderAuthorization.status,
              roleDenials,
              superAdminCount: await db.user.count({ where: { role: 'SUPER_ADMIN' } }),
              bootstrapAuditCount: await db.adminAuditLog.count({ where: { action: 'FOUNDER_INITIALIZED' } }),
              currentDatabase: (await db.$queryRawUnsafe('SELECT current_database() AS name'))[0].name,
            };
            process.stdout.write(JSON.stringify(result));
          } finally {
            if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
            await db.$disconnect();
          }
        }

        main().catch((error) => {
          process.stderr.write((error && error.stack) || String(error));
          process.exitCode = 1;
        });
      `;
      const child = spawnSync(process.execPath, ['-e', integrationScript], {
        cwd: repoRoot,
        env: {
          ...process.env,
          WATCHTUBE_DATABASE_URL: isolatedUrl,
          WATCHTUBE_DIRECT_URL: isolatedUrl,
          DATABASE_URL: isolatedUrl,
          DATABASE_URL_UNPOOLED: isolatedUrl,
          FOUNDER_TEST_EMAIL: testEmail,
        },
        encoding: 'utf8',
        maxBuffer: 1024 * 1024,
      });
      const sanitizedError = (child.stderr || '').replace(
        /postgres(?:ql)?:\/\/[^\s'"]+/gi,
        '[redacted database URL]',
      );
      assert.equal(child.status, 0, sanitizedError.slice(0, 2_000));
      const result = JSON.parse(child.stdout);
      assert.equal(result.currentDatabase, isolatedDatabase);
      assert.equal(result.passwordMatches, true);
      assert.equal(result.loginStatus, 200);
      assert.equal(result.founderSessionCount, 1);
      assert.equal(result.founderAuthorizationStatus, 204);
      assert.deepEqual(result.roleDenials, { ADMIN: 403, MODERATOR: 403 });
      assert.equal(result.superAdminCount, 1);
      assert.equal(result.bootstrapAuditCount, 1);
      assert.equal(await persistentPrisma.user.count({ where: { email: testEmail } }), 0);
    } finally {
      if (persistentPrisma) await persistentPrisma.$disconnect();
      if (databaseCreated) {
        await maintenancePrisma.$queryRaw`
          SELECT pg_terminate_backend(pid)
          FROM pg_stat_activity
          WHERE datname = ${isolatedDatabase} AND pid <> pg_backend_pid()
        `;
        await maintenancePrisma.$executeRawUnsafe(`DROP DATABASE "${isolatedDatabase}"`);
      }
      await maintenancePrisma.$disconnect();
    }
  });
});
