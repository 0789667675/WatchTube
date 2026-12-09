import { randomUUID } from 'node:crypto';
import serverless from 'serverless-http';
import type { Application } from 'express';
const BODY_LIMIT = 100 * 1024;
const mutations = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
async function readBody(request: Request): Promise<Buffer> {
  if (!request.body) return Buffer.alloc(0);
  if (Number(request.headers.get('content-length')) > BODY_LIMIT) throw new RangeError();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > BODY_LIMIT) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
export function createTransport(app: Application) {
  const handler = serverless(app, { binary: true });
  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url);
    // Next may expose an internal loopback URL behind a reverse proxy. Compare
    // CSRF against the explicitly configured public origin, never forwarded headers.
    let publicOrigin = url.origin;
    if (process.env.WATCHTUBE_PUBLIC_ORIGIN) {
      try {
        const configured = new URL(process.env.WATCHTUBE_PUBLIC_ORIGIN);
        const loopback = process.env.WATCHTUBE_LOCAL_ONLY === '1' && ['127.0.0.1', 'localhost', '[::1]'].includes(configured.hostname);
        if ((configured.protocol !== 'https:' && !(loopback && configured.protocol === 'http:')) || configured.username || configured.password || configured.pathname !== '/' || configured.search || configured.hash) throw new Error();
        publicOrigin = configured.origin;
      } catch { return Response.json({ error: 'Application origin is not configured correctly' }, { status: 503 }); }
    }
    const origin = request.headers.get('origin');
    const hasCookie = Boolean(request.headers.get('cookie'));
    if (mutations.has(request.method) && hasCookie && (!origin || origin !== publicOrigin)) {
      return Response.json({ error: 'Request origin is not allowed' }, { status: 403 });
    }
    if (origin && origin !== publicOrigin && mutations.has(request.method)) {
      const allowed = (process.env.API_ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim());
      if (!allowed.includes(origin)) return Response.json({ error: 'Request origin is not allowed' }, { status: 403 });
    }
    let body: Buffer;
    try { body = await readBody(request); } catch { return Response.json({ error: 'Request body is too large' }, { status: 413 }); }
    const headers = Object.fromEntries(request.headers);
    headers.host = new URL(publicOrigin).host;
    // The transport already enforces same-origin CSRF. Legacy middleware
    // continues checking explicitly configured cross-origin clients.
    if (origin === publicOrigin) delete headers.origin;
    const correlationId = randomUUID();
    headers['x-request-id'] = correlationId;
    const started = Date.now();
    const result = await handler({
      version: '2.0', rawPath: url.pathname, rawQueryString: url.search.slice(1), headers,
      requestContext: { requestId: correlationId, http: { method: request.method, path: url.pathname,
        sourceIp: process.env.VERCEL ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || '0.0.0.0' : '127.0.0.1', protocol: 'HTTP/1.1' } },
      body: body.toString('base64'), isBase64Encoded: true,
    }, {}) as { statusCode: number; headers?: Record<string, string>; multiValueHeaders?: Record<string, string[]>; cookies?: string[]; body?: string; isBase64Encoded?: boolean };
    const outgoing = new Headers();
    const omit = new Set(['content-length', 'transfer-encoding', 'connection']);
    for (const [name, value] of Object.entries(result.headers ?? {})) if (!omit.has(name.toLowerCase())) outgoing.set(name, String(value));
    for (const [name, values] of Object.entries(result.multiValueHeaders ?? {})) {
      if (omit.has(name.toLowerCase())) continue;
      outgoing.delete(name);
      values.forEach(value => outgoing.append(name, value));
    }
    result.cookies?.forEach(value => outgoing.append('set-cookie', value));
    outgoing.set('cache-control', 'no-store');
    outgoing.set('x-request-id', correlationId);
    outgoing.set('server-timing', `app;dur=${Date.now() - started}`);
    const empty = request.method === 'HEAD' || [204, 205, 304].includes(result.statusCode);
    const responseBody = empty ? null : Buffer.from(result.body ?? '', result.isBase64Encoded ? 'base64' : 'utf8');
    return new Response(responseBody, { status: result.statusCode, headers: outgoing });
  };
}
