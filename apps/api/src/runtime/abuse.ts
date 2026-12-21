import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ensureQueueReady, getRedisConnection } from './queues';
const SCRIPT = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n";
// Only credential-entry and email-dispatch endpoints need the shared limiter.
// Session restoration, sign-out, and token-confirmation endpoints must remain
// available even when Redis is degraded: they do not depend on the queue
// service and account verification must report its real backend state.
const RATE_LIMITED_PATHS = new Set([
  '/login',
  '/register',
  '/password-reset/request',
  '/email-verification/request',
  // Founder endpoints are mounted separately and use these relative paths.
  '/auth/login',
  '/setup',
]);
export function isDistributedAuthLimitPath(path: string): boolean {
  return RATE_LIMITED_PATHS.has(path);
}
// Shared across serverless instances. Hash identifiers; never store credentials.
// Local fixtures retain the injected in-process policy used by existing tests.
export const distributedAuthLimit: RequestHandler = async (req, res, next) => {
  if (
    req.method !== 'POST'
    || process.env.NODE_ENV !== 'production'
    || process.env.WATCHTUBE_LOCAL_ONLY === '1'
    || !isDistributedAuthLimitPath(req.path)
  ) return next();
  try {
    if (!await ensureQueueReady()) { res.status(503).json({ error: 'Sign-in protection is temporarily unavailable. Please retry.' }); return; }
    const identity = `${req.socket.remoteAddress ?? 'unknown'}:${req.baseUrl}:${req.path}`;
    const key = `watchtube:auth-rate:v1:${createHash('sha256').update(identity).digest('hex')}`;
    const count = Number(await getRedisConnection().eval(SCRIPT, 1, key, 900));
    if (count > 30) { res.setHeader('Retry-After', '900'); res.status(429).json({ error: 'Too many account requests. Try again later.' }); return; }
    next();
  } catch { res.status(503).json({ error: 'Sign-in protection is temporarily unavailable. Please retry.' }); }
};
