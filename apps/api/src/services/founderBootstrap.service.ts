import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db as prisma } from '@watchtube/database';

const FOUNDER_BOOTSTRAP_LOCK_ID = 72819431;
const PASSWORD_HASH_ROUNDS = 12;

const founderBootstrapInputSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
  ownerConfirmed: z.literal(true),
}).strict();

export class FounderBootstrapError extends Error {
  constructor(
    readonly code: 'INVALID_INPUT' | 'ALREADY_INITIALIZED' | 'EMAIL_IN_USE',
    message: string,
  ) {
    super(message);
    this.name = 'FounderBootstrapError';
  }
}

interface FounderBootstrapAccount {
  id: string;
  email: string;
}

export interface FounderBootstrapStore {
  acquireBootstrapLock(): Promise<void>;
  hasPriorBootstrap(): Promise<boolean>;
  emailExists(email: string): Promise<boolean>;
  createFounder(input: { email: string; passwordHash: string }): Promise<FounderBootstrapAccount>;
  recordProvisioningAudit(account: FounderBootstrapAccount): Promise<void>;
}

export interface FounderBootstrapDependencies {
  runInTransaction: <T>(
    operation: (store: FounderBootstrapStore) => Promise<T>,
  ) => Promise<T>;
  hashPassword: (password: string, rounds: number) => Promise<string>;
}

async function runInPrismaTransaction<T>(
  operation: (store: FounderBootstrapStore) => Promise<T>,
): Promise<T> {
  return prisma.$transaction((transaction) => operation({
    acquireBootstrapLock: async () => {
      await transaction.$queryRaw`
        SELECT pg_advisory_xact_lock(${FOUNDER_BOOTSTRAP_LOCK_ID})::text AS locked
      `;
    },
    hasPriorBootstrap: async () => {
      const [founder, priorBootstrap] = await Promise.all([
        transaction.user.findFirst({
          where: { role: 'SUPER_ADMIN' },
          select: { id: true },
        }),
        transaction.adminAuditLog.findFirst({
          where: { action: 'FOUNDER_INITIALIZED' },
          select: { id: true },
        }),
      ]);
      return Boolean(founder || priorBootstrap);
    },
    emailExists: async (email) => Boolean(await transaction.user.findUnique({
      where: { email },
      select: { id: true },
    })),
    createFounder: async ({ email, passwordHash }) => transaction.user.create({
      data: {
        email,
        passwordHash,
        role: 'SUPER_ADMIN',
        status: 'GOOD_STANDING',
        emailVerifiedAt: null,
      },
      select: { id: true, email: true },
    }),
    recordProvisioningAudit: async (account) => {
      await transaction.adminAuditLog.create({
        data: {
          actorId: account.id,
          actorRole: 'SUPER_ADMIN',
          action: 'FOUNDER_INITIALIZED',
          targetResource: 'SECURITY',
          targetId: account.id,
          outcome: 'SUCCESS',
          metadata: { source: 'local-cli-bootstrap' },
          userAgent: 'watchtube-founder-bootstrap-local-cli',
        },
      });
    },
  }));
}

export async function founderBootstrapClosed(): Promise<boolean> {
  const [founder, priorBootstrap] = await Promise.all([
    prisma.user.findFirst({
      where: { role: 'SUPER_ADMIN' },
      select: { id: true },
    }),
    prisma.adminAuditLog.findFirst({
      where: { action: 'FOUNDER_INITIALIZED' },
      select: { id: true },
    }),
  ]);
  return Boolean(founder || priorBootstrap);
}

export async function bootstrapInitialFounder(
  input: { email: string; password: string; ownerConfirmed: boolean },
  dependencies: FounderBootstrapDependencies = {
    runInTransaction: runInPrismaTransaction,
    hashPassword: (password, rounds) => bcrypt.hash(password, rounds),
  },
): Promise<FounderBootstrapAccount> {
  const parsed = founderBootstrapInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new FounderBootstrapError(
      'INVALID_INPUT',
      'Founder email or password does not meet the bootstrap requirements.',
    );
  }

  const email = parsed.data.email.toLowerCase();
  const passwordHash = await dependencies.hashPassword(
    parsed.data.password,
    PASSWORD_HASH_ROUNDS,
  );

  return dependencies.runInTransaction(async (store) => {
    await store.acquireBootstrapLock();
    if (await store.hasPriorBootstrap()) {
      throw new FounderBootstrapError(
        'ALREADY_INITIALIZED',
        'Founder bootstrap has already been completed or previously provisioned; refusing another account.',
      );
    }
    if (await store.emailExists(email)) {
      throw new FounderBootstrapError(
        'EMAIL_IN_USE',
        'The supplied email is already registered.',
      );
    }

    const account = await store.createFounder({ email, passwordHash });
    await store.recordProvisioningAudit(account);
    return account;
  });
}
