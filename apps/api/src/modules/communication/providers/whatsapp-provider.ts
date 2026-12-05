/**
 * WhatsApp provider abstraction.
 *
 * Two implementations are provided:
 *  - `mock` - no-op driver for local dev/tests.
 *  - `ping` - Ping Africa's official WhatsApp API (see ping-africa-whatsapp.provider.ts).
 *
 * Ping is the official route: the number is provisioned by the provider, so
 * there is no unlinked WhatsApp Web session and no account-ban exposure.
 */

export interface WhatsAppSendInput {
  /** Recipient in E.164, e.g. +254712345678. Drivers convert to their own format. */
  to: string;
  body: string;
}

export interface WhatsAppDocumentInput {
  /** Recipient in E.164, e.g. +254712345678. */
  to: string;
  /** PDF bytes (or another document buffer) for drivers that accept raw data. */
  buffer?: Buffer | Uint8Array;
  /**
   * A publicly reachable URL for the same document. Ping's API delivers a
   * media message from a URL rather than from bytes, so callers that hold a
   * buffer should upload it and pass the link here.
   */
  url?: string;
  fileName: string;
  caption?: string;
}

export type WhatsAppDeliveryStatus = 'QUEUED' | 'SENT' | 'FAILED';

export interface WhatsAppSendResult {
  provider: string;
  /** WhatsApp message id (Baileys `key.id`), stored as `provider_message_id`. */
  providerMessageId: string | null;
  status: WhatsAppDeliveryStatus;
  /** WhatsApp has no per-message cost; always 0. */
  costKes: number;
  raw?: unknown;
}

export interface WhatsAppProvider {
  readonly name: string;
  send(input: WhatsAppSendInput): Promise<WhatsAppSendResult>;
  /** Optional: drivers that support attachments can deliver PDFs (e.g. invoices). */
  sendDocument?(input: WhatsAppDocumentInput): Promise<WhatsAppSendResult>;
}

/**
 * Convert E.164 (+254712345678) to a WhatsApp JID (254712345678@s.whatsapp.net).
 * WhatsApp JIDs never contain the leading '+' or any punctuation.
 */
export function toWhatsAppJid(e164: string): string {
  const digits = (e164 || '').replace(/\D/g, '');
  return `${digits}@s.whatsapp.net`;
}
