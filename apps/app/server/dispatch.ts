import 'server-only';
import { createTransport } from './transport';
import { sanitizeStartupError } from './startup-error';

let handler: Promise<ReturnType<typeof createTransport>> | undefined;

function getHandler() {
  process.env.WATCHTUBE_UNIFIED_APP = '1';
  return handler ??= import('@watchtube/api/application')
    .then(module => createTransport(module.app))
    .catch(error => {
      // Never cache a failed initialization: the next request retries after the
      // operator fixes configuration, and the sanitized cause is logged so the
      // generic 503 is not the only diagnostic available.
      handler = undefined;
      console.error('[web] WatchTube API initialization failed:', sanitizeStartupError(error));
      throw error;
    });
}

const unavailable = () => Response.json(
  { error: 'This service is temporarily unavailable. Please retry.', code: 'SERVICE_UNAVAILABLE' },
  { status: 503, headers: { 'Cache-Control': 'no-store' } },
);

export async function dispatch(request: Request): Promise<Response> {
  let transport: ReturnType<typeof createTransport>;
  try {
    transport = await getHandler();
  } catch {
    return unavailable();
  }
  try {
    return await transport(request);
  } catch (error) {
    console.error('[web] WatchTube API request dispatch failed:', sanitizeStartupError(error));
    return unavailable();
  }
}
