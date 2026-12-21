import { Queue } from 'bullmq';
import IORedis from 'ioredis';
let connection: IORedis | undefined;
let queue: Queue | undefined;
export function getRedisConnection(): IORedis {
  if (!connection) {
    const options = { lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 2000, commandTimeout: 3000, enableOfflineQueue: false, retryStrategy: () => null };
    connection = process.env.REDIS_URL
      ? new IORedis(process.env.REDIS_URL, options)
      : new IORedis({ ...options, host: process.env.REDIS_HOST || '127.0.0.1', port: Number(process.env.REDIS_PORT || 6379) });
    connection.on('error', () => { /* Callers receive bounded errors; never log connection URLs. */ });
  }
  return connection;
}
export async function ensureQueueReady(): Promise<boolean> {
  const redis = getRedisConnection();
  try {
    if (redis.status === 'wait' || redis.status === 'end') await redis.connect();
    if (redis.status !== 'ready') return false;
    const info = await redis.info('server');
    const versionMatch = /^redis_version:(.+)$/m.exec(info);
    if (!versionMatch) return false;
    const major = Number.parseInt(versionMatch[1].trim().split('.')[0] ?? '0', 10);
    return Number.isFinite(major) && major >= 5;
  } catch { return false; }
}
export function getVideoQueue(): Queue {
  if (!queue) {
    queue = new Queue('video-transcode', { connection: getRedisConnection() });
    queue.on('error', () => { /* Operations fail to the request; durable upload state is preserved. */ });
  }
  return queue;
}
export async function closeQueueConnections() {
  const redis = connection;
  // Force disconnect before closing: an unavailable Redis must not hang shutdown.
  redis?.disconnect();
  if (queue) await queue.close();
  queue = undefined;
  connection = undefined;
}

async function readyRedis() {
  if (!await ensureQueueReady()) throw new Error('Queue service unavailable');
  return getRedisConnection();
}
export const lazyRedisCommands = {
  async eval(script: string, numKeys: number, ...args: (string | number)[]) { return (await readyRedis()).eval(script, numKeys, ...args); },
  async sismember(key: string, member: string) { return (await readyRedis()).sismember(key, member); },
  async srem(key: string, ...members: string[]) { return (await readyRedis()).srem(key, ...members); },
  async del(...keys: string[]) { return (await readyRedis()).del(...keys); },
};
