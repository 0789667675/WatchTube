export interface EmailMessage {
  to: string;
  idempotencyKey?: string;
  from?: string;
  subject: string;
  text: string;
  html?: string;
  templateId?: string;
  metadata?: Record<string, unknown>;
}

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  /** Accepted into durable queue; not a delivery claim. */
  queued?: boolean;
  outboxId?: string;
  error?: string;
  timestamp: Date;
}

export interface IEmailTransport {
  readonly transportName: string;
  isConfigured(): boolean;
  sendEmail(message: EmailMessage): Promise<EmailSendResult>;
}
