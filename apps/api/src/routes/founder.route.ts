import express, { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { db as prisma } from '@watchtube/database';
import { sendDatabaseErrorResponse } from '../config/databaseErrors';
import { JWT_SECRET } from '../config/jwt';
import { LoginThrottle } from '../services/authSecurity.service';
import { recordAuditEvent, type AuditEventInput } from '../services/audit.service';

const FOUNDER_COOKIE_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
}).strict();

export interface FounderRouterOptions {
  prismaClient?: any;
  loginThrottle?: LoginThrottle;
  now?: () => Date;
  auditEvent?: (input: AuditEventInput) => Promise<void>;
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.WATCHTUBE_UNIFIED_APP === '1' ? 'lax' : process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
    maxAge: FOUNDER_COOKIE_MAX_AGE_MS,
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie('token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.WATCHTUBE_UNIFIED_APP === '1' ? 'lax' : process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/',
  });
}

export function createFounderRouter(options: FounderRouterOptions = {}): express.Router {
  const router = express.Router();
  const dbClient = options.prismaClient ?? prisma;
  const loginThrottle = options.loginThrottle ?? new LoginThrottle();
  const now = options.now ?? (() => new Date());
  const auditEvent = options.auditEvent ?? recordAuditEvent;

  router.get('/auth/status', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const founderCount = await dbClient.user.count({
        where: { role: 'SUPER_ADMIN' },
      });
      const initialized = founderCount > 0;
      res.status(200).json({
        initialized,
        loginAvailable: initialized,
      });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'Founder authentication status is temporarily unavailable because the database is unavailable.',
      );
    }
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const address = req.socket.remoteAddress || 'unknown';
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const retryAfter = loginThrottle.getRetryAfterSeconds(address, email);
    if (retryAfter > 0) {
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({ error: 'Too many Founder sign-in attempts. Try again later.' });
      return;
    }

    try {
      const user = await dbClient.user.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          role: true,
          status: true,
          passwordHash: true,
        },
      });

      const passwordMatches = user
        ? await bcrypt.compare(parsed.data.password, user.passwordHash)
        : false;

      if (!user || !passwordMatches) {
        const retryAfterFailure = loginThrottle.recordFailure(address, email);
        if (retryAfterFailure > 0) res.setHeader('Retry-After', String(retryAfterFailure));
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      if (user.role !== 'SUPER_ADMIN') {
        loginThrottle.recordFailure(address, email);
        await auditEvent({
          actorId: user.id,
          actorRole: user.role,
          action: 'FOUNDER_LOGIN_DENIED',
          targetResource: 'SECURITY',
          targetId: user.id,
          outcome: 'DENIED',
          metadata: { reason: 'Non-founder account attempted dedicated Founder login.' },
          req,
        });
        res.status(401).json({ error: 'Invalid credentials' });
        return;
      }

      if (user.status === 'RESTRICTED' || user.status === 'SUSPENDED') {
        loginThrottle.recordFailure(address, email);
        res.status(403).json({ error: 'Account access is restricted' });
        return;
      }

      if (typeof dbClient.authSession?.create !== 'function') {
        console.error('[API] Founder sign-in unavailable: persistent session storage is not available.');
        res.status(503).json({ error: 'Founder sign-in is temporarily unavailable.' });
        return;
      }

      const sessionId = randomUUID();
      const sessionToken = randomBytes(32).toString('base64url');
      const expiresAt = new Date(now().getTime() + FOUNDER_COOKIE_MAX_AGE_MS);
      await dbClient.authSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          tokenHash: createHash('sha256').update(sessionToken).digest('hex'),
          ipHash: createHash('sha256').update(address).digest('hex'),
          userAgent: String(req.headers['user-agent'] ?? '').slice(0, 500) || null,
          expiresAt,
        },
      });

      loginThrottle.recordSuccess(address, email);
      const token = jwt.sign(
        { id: user.id, sid: sessionId },
        JWT_SECRET,
        { expiresIn: '7d' },
      );
      setSessionCookie(res, token);

      await auditEvent({
        actorId: user.id,
        actorRole: 'SUPER_ADMIN',
        action: 'FOUNDER_LOGIN_SUCCEEDED',
        targetResource: 'SECURITY',
        targetId: user.id,
        outcome: 'SUCCESS',
        metadata: { portal: 'FOUNDER_PRIVATE' },
        req,
      });

      res.status(200).json({ success: true });
    } catch (error) {
      sendDatabaseErrorResponse(
        res,
        error,
        'Founder sign-in is temporarily unavailable because the database is unavailable.',
      );
    }
  });

  router.post('/auth/logout', async (req: Request, res: Response) => {
    const token = req.cookies?.token || (typeof req.headers.authorization === 'string'
      ? req.headers.authorization.split(' ')[1]
      : undefined);
    const clearCookie = () => clearSessionCookie(res);

    if (token) {
      let decoded: string | jwt.JwtPayload | undefined;
      try {
        decoded = jwt.verify(token, JWT_SECRET);
      } catch {
        decoded = undefined;
      }

      if (decoded && typeof decoded !== 'string' && typeof decoded.sid === 'string') {
        if (typeof dbClient.authSession?.updateMany !== 'function') {
          console.error('[API] Founder sign-out unavailable: persistent session storage is not available.');
          clearCookie();
          res.status(503).json({ error: 'Founder sign-out is temporarily unavailable.' });
          return;
        }
        try {
          await dbClient.authSession.updateMany({
            where: { id: decoded.sid, revokedAt: null },
            data: { revokedAt: now() },
          });
        } catch (error) {
          clearCookie();
          sendDatabaseErrorResponse(
            res,
            error,
            'Founder sign-out is temporarily unavailable because the session could not be revoked.',
          );
          return;
        }
      }
    }
    clearCookie();
    res.status(200).json({ success: true });
  });

  return router;
}

export const founderRouter = createFounderRouter();
