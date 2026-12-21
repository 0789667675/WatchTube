/**
 * Produces a bounded, secret-free diagnostic for a failed API initialization or
 * dispatch. Service URLs and credential-like assignments are redacted before
 * the message can reach server logs.
 */
export function sanitizeStartupError(error: unknown): string {
  const raw = error instanceof Error
    ? (error.message || error.name || 'Error')
    : String(error ?? 'Unknown error');
  return raw
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`]+/gi, '[redacted-url]')
    .replace(/\b([A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|APIKEY|API_KEY|DSN|CREDENTIAL)[A-Za-z0-9_]*)\s*[=:]\s*[^\s,;]+/gi, '$1=[redacted]')
    .slice(0, 1200);
}
