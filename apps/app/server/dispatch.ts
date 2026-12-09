import 'server-only';
import { createTransport } from './transport';
let handler: Promise<ReturnType<typeof createTransport>> | undefined;
function getHandler() {
  process.env.WATCHTUBE_UNIFIED_APP = '1';
  return handler ??= import('@watchtube/api/application').then(module => createTransport(module.app)).catch(error => { handler = undefined; throw error; });
}
export async function dispatch(request: Request): Promise<Response> {
  try { return await (await getHandler())(request); }
  catch { return Response.json({ error: 'This service is temporarily unavailable. Please retry.', code: 'SERVICE_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } }); }
}
