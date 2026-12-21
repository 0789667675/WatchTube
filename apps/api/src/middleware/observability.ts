import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
const MAX_PATH_LENGTH = 512;

export interface AccessLogEntry {
  timestamp: string;
  level: 'info';
  service: 'watchtube-api';
  event: 'http_request';
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  aborted?: boolean;
}

export interface ObservabilityOptions {
  enabled?: boolean;
  now?: () => number;
  write?: (line: string) => void;
  generateRequestId?: () => string;
}

export function accessLoggingEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.WATCHTUBE_ACCESS_LOG === '0') return false;
  if (env.WATCHTUBE_ACCESS_LOG === '1') return true;
  return env.NODE_ENV === 'production';
}

export function resolveRequestId(
  header: string | string[] | undefined,
  generate: () => string = randomUUID,
): string {
  const candidate = Array.isArray(header) ? header[0] : header;
  return typeof candidate === 'string' && REQUEST_ID_PATTERN.test(candidate)
    ? candidate
    : generate();
}

export function sanitizeRequestPath(value: string | undefined): string {
  const pathname = (value ?? '/').split('?')[0].split('#')[0];
  const withoutControlCharacters = pathname.replace(/[\u0000-\u001f\u007f]/g, '');
  const bounded = withoutControlCharacters.slice(0, MAX_PATH_LENGTH);
  return bounded.startsWith('/') ? bounded : `/${bounded}`;
}

export function createAccessLogEntry({
  requestId,
  method,
  path,
  status,
  durationMs,
  aborted = false,
  timestamp = Date.now(),
}: {
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  aborted?: boolean;
  timestamp?: number;
}): AccessLogEntry {
  return {
    timestamp: new Date(timestamp).toISOString(),
    level: 'info',
    service: 'watchtube-api',
    event: 'http_request',
    requestId,
    method: method.slice(0, 16).toUpperCase(),
    path: sanitizeRequestPath(path),
    status,
    durationMs: Math.max(0, Math.round(durationMs)),
    ...(aborted ? { aborted: true } : {}),
  };
}

export function createObservabilityMiddleware(
  options: ObservabilityOptions = {},
): RequestHandler {
  const enabled = options.enabled ?? accessLoggingEnabled();
  const now = options.now ?? Date.now;
  const write = options.write ?? ((line: string) => { process.stdout.write(line); });
  const generateRequestId = options.generateRequestId ?? randomUUID;

  return (request: Request, response: Response, next: NextFunction) => {
    const requestId = resolveRequestId(request.headers['x-request-id'], generateRequestId);
    response.locals.requestId = requestId;
    response.setHeader('x-request-id', requestId);

    if (!enabled) {
      next();
      return;
    }

    const startedAt = now();
    let emitted = false;
    const emit = (status: number, aborted: boolean) => {
      if (emitted) return;
      emitted = true;
      const entry = createAccessLogEntry({
        requestId,
        method: request.method,
        path: request.originalUrl ?? request.url,
        status,
        durationMs: now() - startedAt,
        aborted,
        timestamp: now(),
      });
      write(`${JSON.stringify(entry)}\n`);
    };

    response.once('finish', () => emit(response.statusCode, false));
    response.once('close', () => {
      if (!response.writableFinished) emit(499, true);
    });

    next();
  };
}
