import { createHash } from 'node:crypto';
import { getEmailOutboxService } from './email/emailOutbox.service';
import { SmtpEmailTransport } from './email/transports';
function publicOrigin(): string | null {
  try {
    const value = process.env.WATCHTUBE_PUBLIC_ORIGIN;
    if (!value) return null;
    const url = new URL(value);
    const local = process.env.WATCHTUBE_LOCAL_ONLY === '1' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}
export function authEmailAvailable() { return Boolean(publicOrigin() && new SmtpEmailTransport().isConfigured()); }
export async function enqueueAuthEmail(kind: 'password-reset' | 'email-verification', input: { email: string; token: string }) {
  const origin = publicOrigin();
  if (!origin || !authEmailAvailable()) throw new Error('Email delivery unavailable');
  const path = kind === 'password-reset' ? '/auth/reset-password' : '/auth/verify-email';
  const link = `${origin}${path}?token=${encodeURIComponent(input.token)}`;
  const subject = kind === 'password-reset' ? 'Reset your WatchTube password' : 'Verify your WatchTube email';
  // Persist before returning; only the dedicated outbox worker sends the message.
  // The raw token is not placed in keys or logs. Outbox payload needs restricted DB access.
  await getEmailOutboxService().enqueueEmail({
    idempotencyKey: `auth:${kind}:${createHash('sha256').update(input.token).digest('hex')}`,
    to: input.email, from: process.env.SMTP_FROM || process.env.EMAIL_FROM,
    subject, text: `${subject}: ${link}\nIf you did not request this, ignore this email.`,
    templateId: kind,
  });
}
