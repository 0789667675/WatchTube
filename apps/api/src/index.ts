// Legacy listener retained for parity testing and rollback; Next imports application only.
import type { Server } from 'node:http';
import app, { closeApplication } from './application';
const localOnly = process.env.WATCHTUBE_LOCAL_ONLY === '1';
const port = Number(localOnly ? process.env.API_PORT || '3001' : process.env.PORT || process.env.API_PORT || '3001');
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid API port configuration.');
let server: Server | null = null;
let shutdownPromise: Promise<void> | undefined;
function shutdown() {
  return shutdownPromise ??= (async () => {
    if (server?.listening) await new Promise<void>(resolve => server!.close(() => resolve()));
    await closeApplication();
  })();
}
if (!process.env.VERCEL) {
  server = app.listen({ port, ...(localOnly ? { host: '127.0.0.1' } : {}) });
  server.on('error', () => { process.exitCode = 1; void shutdown(); });
  process.once('SIGINT', () => { void shutdown(); });
  process.once('SIGTERM', () => { void shutdown(); });
}
export default app;
export { app, server, shutdown };
