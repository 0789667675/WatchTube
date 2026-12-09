import { createHash } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ensureQueueReady, getRedisConnection } from './queues';
const SCRIPT = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n";
// Shared across serverless instances. Hash identifiers; never store credentials.
// Local fixtures retain the injected in-process policy used by existing tests.
export const distributedAuthLimit: RequestHandler = async (req, res, next) => {
  if (req.method !== 'POST' || process.env.NODE_ENV !== 'production' || process.env.WATCHTUBE_LOCAL_ONLY === '1') return next();
  try {
    if (!await ensureQueueReady()) { res.status(503).json({ error: 'Sign-in protection is temporarily unavailable. Please retry.' }); return; }
    const identity = `${req.socket.remoteAddress ?? 'unknown'}:${req.baseUrl}:${req.path}`;
    const key = `watchtube:auth-rate:v1:${createHash('sha256').update(identity).digest('hex')}`;
    const count = Number(await getRedisConnection().eval(SCRIPT, 1, key, 900));
    if (count > 30) { res.setHeader('Retry-After', '900'); res.status(429).json({ error: 'Too many account requests. Try again later.' }); return; }
    next();
  } catch { res.status(503).json({ error: 'Sign-in protection is temporarily unavailable. Please retry.' }); }
};
