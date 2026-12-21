import assert from 'node:assert/strict';
import express from 'express';
import cookieParser from 'cookie-parser';
import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { afterEach, describe, it } from 'node:test';
import { createFounderRouter } from '../src/routes/founder.route';
import { createAuthRouter } from '../src/routes/auth.route';
import type { AuditEventInput } from '../src/services/audit.service';
import type { AuthRequest } from '../src/middleware/auth';
import { LoginThrottle } from '../src/services/authSecurity.service';

const activeServers: Server[] = [];
const FOUNDER_PASSWORD = 'FounderPassword123!';

afterEach(async () => {
  while (activeServers.length > 0) {
    const server = activeServers.pop();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }
});

interface MockUser {
  id: string;
  email: string;
  passwordHash: string;
  role: string;
  status: string;
}

interface MockSession {
  id: string;
  userId: string;
  tokenHash: string;
  ipHash: string;
  userAgent: string | null;
  expiresAt: Date;
  revokedAt: Date | null;
}

function createMockDatabase(seed: MockUser[] = []) {
  const users: MockUser[] = [...seed];
  const sessions: MockSession[] = [];

  const db: any = {
    user: {
      async count(args: any) {
        const role = args?.where?.role;
        return users.filter((user) => !role || user.role === role).length;
      },
      async findFirst(args: any) {
        const role = args?.where?.role;
        return users.find((user) => !role || user.role === role) ?? null;
      },
      async findUnique(args: any) {
        if (args?.where?.email) {
          return users.find((user) => user.email === args.where.email) ?? null;
        }
        return users.find((user) => user.id === args?.where?.id) ?? null;
      },
      async create(args: any) {
        const user: MockUser = {
          id: randomUUID(),
          createdAt: new Date(),
          ...args.data,
        } as MockUser;
        users.push(user);
        return user;
      },
    },
    authSession: {
      async create(args: any) {
        sessions.push({ ...args.data, revokedAt: null });
        return args.data;
      },
      async updateMany(args: any) {
        let count = 0;
        for (const session of sessions) {
          const matchesId = !args?.where?.id || session.id === args.where.id;
          const matchesUser = !args?.where?.userId || session.userId === args.where.userId;
          const matchesOpen = args?.where?.revokedAt !== null || session.revokedAt === null;
          if (matchesId && matchesUser && matchesOpen) {
            Object.assign(session, args.data);
            count += 1;
          }
        }
        return { count };
      },
    },
    async $transaction(callback: (transaction: any) => Promise<unknown>) {
      return callback(db);
    },
    async $executeRawUnsafe() {
      return undefined;
    },
  };

  return { db, users, sessions };
}

async function startServer(app: express.Express): Promise<string> {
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

async function startFounderApp(
  db: any,
  options: { audit?: AuditEventInput[]; loginThrottle?: LoginThrottle } = {},
): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1/founder', createFounderRouter({
    prismaClient: db,
    loginThrottle: options.loginThrottle,
    auditEvent: async (event) => {
      options.audit?.push(event);
    },
  }));
  return startServer(app);
}

async function startOrdinaryAuthApp(db: any): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1/auth', createAuthRouter({ prismaClient: db }));
  return startServer(app);
}

async function startPortalLinkApp(db: any, role: string): Promise<string> {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', createAuthRouter({
    prismaClient: db,
    authenticateMiddleware: (req, _res, next) => {
      (req as AuthRequest).user = { id: 'portal-link-user', role };
      next();
    },
  }));
  return startServer(app);
}

function founderUser(): MockUser {
  return {
    id: randomUUID(),
    email: 'founder@watchtube.test',
    passwordHash: bcrypt.hashSync(FOUNDER_PASSWORD, 4),
    role: 'SUPER_ADMIN',
    status: 'GOOD_STANDING',
  };
}

describe('Private Founder initialization and authentication isolation', () => {
  it('returns only each active role’s distinct portal link and suppresses colliding paths', async () => {
    const previous = {
      founder: process.env.WATCHTUBE_FOUNDER_PORTAL_PATH,
      legacyFounder: process.env.FOUNDER_PORTAL_PATH,
      admin: process.env.WATCHTUBE_ADMIN_PORTAL_PATH,
      legacyAdmin: process.env.ADMIN_PORTAL_PATH,
      moderator: process.env.WATCHTUBE_MODERATOR_PORTAL_PATH,
      legacyModerator: process.env.MODERATOR_PORTAL_PATH,
    };
    const paths = {
      founder: '/founder-link-fixture-123456789012',
      admin: '/admin-link-fixture-12345678901234',
      moderator: '/moderator-link-fixture-123456789012',
    };
    process.env.WATCHTUBE_FOUNDER_PORTAL_PATH = paths.founder;
    process.env.FOUNDER_PORTAL_PATH = '/legacy-founder-link-123456789012';
    process.env.WATCHTUBE_ADMIN_PORTAL_PATH = paths.admin;
    process.env.WATCHTUBE_MODERATOR_PORTAL_PATH = paths.moderator;
    const { db } = createMockDatabase();
    try {
      for (const [role, expectedPath] of [
        ['SUPER_ADMIN', paths.founder],
        ['ADMIN', paths.admin],
        ['MODERATOR', paths.moderator],
      ] as const) {
        const baseUrl = await startPortalLinkApp(db, role);
        const response = await fetch(`${baseUrl}/api/v1/auth/portal-link`);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), { path: expectedPath });
      }

      process.env.WATCHTUBE_ADMIN_PORTAL_PATH = paths.founder;
      const collidingUrl = await startPortalLinkApp(db, 'SUPER_ADMIN');
      const collidingResponse = await fetch(`${collidingUrl}/api/v1/auth/portal-link`);
      assert.deepEqual(await collidingResponse.json(), { path: null });
    } finally {
      if (previous.founder === undefined) delete process.env.WATCHTUBE_FOUNDER_PORTAL_PATH;
      else process.env.WATCHTUBE_FOUNDER_PORTAL_PATH = previous.founder;
      if (previous.legacyFounder === undefined) delete process.env.FOUNDER_PORTAL_PATH;
      else process.env.FOUNDER_PORTAL_PATH = previous.legacyFounder;
      if (previous.admin === undefined) delete process.env.WATCHTUBE_ADMIN_PORTAL_PATH;
      else process.env.WATCHTUBE_ADMIN_PORTAL_PATH = previous.admin;
      if (previous.legacyAdmin === undefined) delete process.env.ADMIN_PORTAL_PATH;
      else process.env.ADMIN_PORTAL_PATH = previous.legacyAdmin;
      if (previous.moderator === undefined) delete process.env.WATCHTUBE_MODERATOR_PORTAL_PATH;
      else process.env.WATCHTUBE_MODERATOR_PORTAL_PATH = previous.moderator;
      if (previous.legacyModerator === undefined) delete process.env.MODERATOR_PORTAL_PATH;
      else process.env.MODERATOR_PORTAL_PATH = previous.legacyModerator;
    }
  });

  it('keeps initial Founder provisioning out of the public HTTP API', async () => {
    const { db, users } = createMockDatabase();
    const baseUrl = await startFounderApp(db);

    const initialStatus = await fetch(`${baseUrl}/api/v1/founder/auth/status`);
    assert.equal(initialStatus.status, 200);
    const initialBody = await initialStatus.json() as Record<string, unknown>;
    assert.equal(initialBody.initialized, false);
    assert.equal(initialBody.loginAvailable, false);
    assert.equal('setupAvailable' in initialBody, false);
    assert.equal('setupKeyConfigured' in initialBody, false);

    const attempt = await fetch(`${baseUrl}/api/v1/founder/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'founder@watchtube.test',
        password: FOUNDER_PASSWORD,
      }),
    });
    assert.equal(attempt.status, 404);
    assert.equal(users.length, 0);
  });

  it('reports an existing Founder without exposing a public setup capability', async () => {
    const { db, users } = createMockDatabase([founderUser()]);
    const baseUrl = await startFounderApp(db);

    const status = await fetch(`${baseUrl}/api/v1/founder/auth/status`);
    const statusBody = await status.json() as Record<string, unknown>;
    assert.equal(statusBody.initialized, true);
    assert.equal(statusBody.loginAvailable, true);
    assert.equal('setupAvailable' in statusBody, false);

    const attempt = await fetch(`${baseUrl}/api/v1/founder/setup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'founder@watchtube.test',
        password: FOUNDER_PASSWORD,
      }),
    });
    assert.equal(attempt.status, 404);
    assert.equal(users.length, 1);
  });

  it('isolates Founder login, denies non-founders, and revokes the session on logout', async () => {
    const founder = founderUser();
    const partner: MockUser = {
      id: randomUUID(),
      email: 'partner@watchtube.test',
      passwordHash: bcrypt.hashSync(FOUNDER_PASSWORD, 4),
      role: 'ADMIN',
      status: 'GOOD_STANDING',
    };
    const { db, sessions } = createMockDatabase([founder, partner]);
    const audit: AuditEventInput[] = [];
    const founderUrl = await startFounderApp(db, { audit });
    const ordinaryUrl = await startOrdinaryAuthApp(db);

    const partnerAttempt = await fetch(`${founderUrl}/api/v1/founder/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: partner.email, password: FOUNDER_PASSWORD }),
    });
    assert.equal(partnerAttempt.status, 401);
    assert.equal(sessions.length, 0);
    assert.equal(
      audit.some((event) => event.action === 'FOUNDER_LOGIN_DENIED' && event.outcome === 'DENIED'),
      true,
    );

    const ordinaryFounderAttempt = await fetch(`${ordinaryUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: founder.email, password: FOUNDER_PASSWORD }),
    });
    assert.equal(ordinaryFounderAttempt.status, 401);
    assert.equal(sessions.length, 0);

    const founderLogin = await fetch(`${founderUrl}/api/v1/founder/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: founder.email, password: FOUNDER_PASSWORD }),
    });
    assert.equal(founderLogin.status, 200);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].userId, founder.id);
    const setCookie = founderLogin.headers.get('set-cookie');
    assert.ok(setCookie);
    assert.match(setCookie, /token=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.equal(
      audit.some((event) => event.action === 'FOUNDER_LOGIN_SUCCEEDED' && event.outcome === 'SUCCESS'),
      true,
    );

    const logout = await fetch(`${founderUrl}/api/v1/founder/auth/logout`, {
      method: 'POST',
      headers: { Cookie: setCookie.split(';')[0] },
    });
    assert.equal(logout.status, 200);
    assert.ok(sessions[0].revokedAt instanceof Date);
  });

  it('denies suspended Founder accounts and rate-limits repeated login attempts', async () => {
    const suspended = founderUser();
    suspended.status = 'SUSPENDED';
    const suspendedDb = createMockDatabase([suspended]);
    const suspendedUrl = await startFounderApp(suspendedDb.db);

    const denied = await fetch(`${suspendedUrl}/api/v1/founder/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: suspended.email, password: FOUNDER_PASSWORD }),
    });
    assert.equal(denied.status, 403);
    assert.equal(suspendedDb.sessions.length, 0);

    const rateLimitedDb = createMockDatabase();
    const rateLimitedUrl = await startFounderApp(rateLimitedDb.db, {
      loginThrottle: new LoginThrottle({ maxFailures: 1 }),
    });
    const firstAttempt = await fetch(`${rateLimitedUrl}/api/v1/founder/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'unknown@watchtube.test', password: FOUNDER_PASSWORD }),
    });
    const rateLimitedAttempt = await fetch(`${rateLimitedUrl}/api/v1/founder/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'unknown@watchtube.test',
          password: FOUNDER_PASSWORD,
        }),
      });
    assert.equal(firstAttempt.status, 401);
    assert.equal(rateLimitedAttempt.status, 429);
    assert.equal(rateLimitedDb.users.length, 0);
  });
});
