import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { EmailMessage, EmailSendResult, IEmailTransport } from './types';

/**
 * In-memory email transport for unit and integration testing.
 */
export class MockEmailTransport implements IEmailTransport {
  readonly transportName = 'MOCK';
  private sent: EmailMessage[] = [];
  private simulateFailure = false;

  isConfigured(): boolean {
    return true;
  }

  setSimulateFailure(fail: boolean): void {
    this.simulateFailure = fail;
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    if (this.simulateFailure) {
      return {
        success: false,
        error: 'Simulated email transport failure',
        timestamp: new Date(),
      };
    }
    this.sent.push(message);
    return {
      success: true,
      messageId: `mock-msg-${crypto.randomUUID()}`,
      timestamp: new Date(),
    };
  }

  getSentEmails(): readonly EmailMessage[] {
    return [...this.sent];
  }

  clear(): void {
    this.sent = [];
  }
}

/** Diagnostic transport only; logging is never evidence of delivery. */
export class ConsoleEmailTransport implements IEmailTransport {
  readonly transportName = 'CONSOLE';

  isConfigured(): boolean {
    return false;
  }

  async sendEmail(_message: EmailMessage): Promise<EmailSendResult> {
    return {
      success: false,
      error: 'Console transport does not deliver email.',
      timestamp: new Date(),
    };
  }
}

export interface SmtpConfig {
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  from?: string;
}

export interface SmtpMail {
  to: string;
  from: string;
  subject: string;
  text: string;
  html?: string;
  messageId?: string;
  signal?: AbortSignal;
}

export interface SmtpClient {
  sendMail(message: SmtpMail): Promise<{ accepted?: unknown[]; rejected?: unknown[]; messageId?: string }>;
  close(): void;
}

export interface SmtpOptions {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  auth?: { user: string; pass: string };
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  dnsTimeout: number;
  disableFileAccess: boolean;
  disableUrlAccess: boolean;
  logger: false;
  debug: false;
}

export type SmtpClientFactory = (options: SmtpOptions) => SmtpClient;
const createSmtpClient: SmtpClientFactory = (options) => nodemailer.createTransport(options);
const EMAIL_ADDRESS = /^[^\s@<>,;]+@[^\s@<>,;]+$/;

/** Optional SMTP delivery. Success means server acceptance, not inbox delivery. */
export class SmtpEmailTransport implements IEmailTransport {
  readonly transportName = 'SMTP';
  private readonly config: SmtpConfig;

  constructor(config?: SmtpConfig, private readonly createClient: SmtpClientFactory = createSmtpClient) {
    this.config = config ?? {
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || '587'),
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
      from: process.env.SMTP_FROM || process.env.EMAIL_FROM,
    };
  }

  isConfigured(): boolean {
    const { host, port, user, pass, from } = this.config;
    if (!host || !/^[a-zA-Z0-9.-]+$/.test(host) || !Number.isInteger(port)
      || port! < 1 || port! > 65535 || !from || !EMAIL_ADDRESS.test(from)
      || Boolean(user) !== Boolean(pass)) return false;
    if (process.env.WATCHTUBE_LOCAL_ONLY === '1' && !['localhost', '127.0.0.1'].includes(host)) return false;
    return true;
  }

  async sendEmail(message: EmailMessage): Promise<EmailSendResult> {
    if (!this.isConfigured()) {
      return { success: false, error: 'SMTP transport is not configured or allowed.', timestamp: new Date() };
    }
    const from = message.from || this.config.from!;
    if (!EMAIL_ADDRESS.test(message.to) || !EMAIL_ADDRESS.test(from)) {
      return { success: false, error: 'Invalid email address.', timestamp: new Date() };
    }
    let client: SmtpClient | undefined;
    let deadline: NodeJS.Timeout | undefined;
    const controller = new AbortController();
    try {
      client = this.createClient({
        host: this.config.host!, port: this.config.port!,
        secure: this.config.port === 465, requireTLS: this.config.port !== 465,
        ...(this.config.user ? { auth: { user: this.config.user, pass: this.config.pass! } } : {}),
        connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000, dnsTimeout: 10000,
        disableFileAccess: true, disableUrlAccess: true, logger: false, debug: false,
      });
      const messageId = message.idempotencyKey
        ? `<${crypto.createHash('sha256').update(message.idempotencyKey).digest('hex')}@${from.split('@')[1]}>`
        : undefined;
      const result = await Promise.race([
        client.sendMail({ to: message.to, from, subject: message.subject, text: message.text, html: message.html, messageId, signal: controller.signal }),
        new Promise<never>((_resolve, reject) => {
          deadline = setTimeout(() => {
            controller.abort();
            reject(new Error('SMTP send timed out.'));
          }, 30000);
        }),
      ]);
      const accepted = result.accepted?.some((recipient) => {
        const address = typeof recipient === 'string' ? recipient
          : (recipient && typeof recipient === 'object' && 'address' in recipient ? recipient.address : undefined);
        return typeof address === 'string' && address.toLowerCase() === message.to.toLowerCase();
      });
      if (!accepted || result.rejected?.length) {
        return { success: false, error: 'SMTP did not accept the recipient.', timestamp: new Date() };
      }
      return { success: true, messageId: result.messageId, timestamp: new Date() };
    } catch (error) {
      const responseCode = error && typeof error === 'object' && 'responseCode' in error ? error.responseCode : undefined;
      const prefix = typeof responseCode === 'number' && responseCode >= 400 && responseCode <= 599 ? `${responseCode} ` : '';
      // SMTP responses can echo addresses, authentication, or message content; retain only the numeric code.
      return { success: false, error: `${prefix}SMTP delivery failed.`, timestamp: new Date() };
    } finally {
      if (deadline) clearTimeout(deadline);
      try { client?.close(); } catch { /* Closing cannot turn a rejected send into success. */ }
    }
  }
}

export function resolveDefaultEmailTransport(): IEmailTransport {
  if (process.env.NODE_ENV === 'test' || (process.env.NODE_ENV !== 'production' && process.env.MOCK_EMAIL === 'true')) {
    return new MockEmailTransport();
  }
  return new SmtpEmailTransport();
}
