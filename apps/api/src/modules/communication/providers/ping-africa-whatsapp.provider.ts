import { Logger } from '@nestjs/common';
import {
  WhatsAppDocumentInput,
  WhatsAppProvider,
  WhatsAppSendInput,
  WhatsAppSendResult,
} from './whatsapp-provider';
import { ConfigResolver } from './config-resolver';

/**
 * Ping Africa WhatsApp driver (https://bulk.ping.africa/docs/api).
 *
 *   GET  {base}/whatsapp/instances          -> { success, data: [{ name, connectionStatus, profileName }] }
 *   POST {base}/whatsapp/messages/text      { instanceName, number, text }
 *   POST {base}/whatsapp/messages/media     { instanceName, number, mediatype, media, caption?, fileName? }
 *
 * Same bearer token as the SMS driver — one Ping account covers both channels.
 * The recipient `number` is sent WITHOUT the leading '+'. Media is delivered
 * from a URL rather than from bytes, so callers must pass `url`.
 *
 *   PING_API_TOKEN                     (required, shared with the SMS driver)
 *   WHATSAPP_INSTANCE_NAME   gateway.whatsapp.instance_name   (required)
 */

export const PING_AFRICA_WHATSAPP_INSTANCES = '/whatsapp/instances';
const REQUEST_TIMEOUT_MS = 20_000;

function parseBody(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

export class PingAfricaWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'ping';
  private readonly logger = new Logger('PingAfricaWhatsAppProvider');

  constructor(private readonly config: ConfigResolver) {}

  /** Ping numbers are plain digits: 254712345678, never '+254712345678'. */
  private static toPingNumber(e164: string): string {
    return String(e164 || '').replace(/\D/g, '');
  }

  private async loadToken(): Promise<string> {
    const token = ((await this.config.get('PING_API_TOKEN', 'gateway.sms.ping.api_token')) || '').trim();
    if (!token) {
      throw new Error(
        'Ping Africa is not configured. Set PING_API_TOKEN in the deployment environment, ' +
          'or in System Settings (gateway.sms.ping.api_token).',
      );
    }
    return token;
  }

  /**
   * The instance name is optional: when the account has exactly one usable
   * WhatsApp instance it is found automatically, so a deployment only needs the
   * shared Ping token.
   */
  private async resolveInstanceName(token: string): Promise<string> {
    const configured = (
      (await this.config.get('WHATSAPP_INSTANCE_NAME', 'gateway.whatsapp.instance_name')) || ''
    ).trim();
    if (configured) return configured;

    const instances = await this.fetchInstances(token);
    const open = instances.filter(
      (item: any) => String(item?.connectionStatus ?? '').toLowerCase() === 'open',
    );
    const chosen = open[0] ?? instances[0];
    if (!chosen?.name) {
      throw new Error(
        'No WhatsApp instance is available on this Ping Africa account. Connect one from ' +
          'Ping Dashboard > WhatsApp > Instances, or set WHATSAPP_INSTANCE_NAME explicitly.',
      );
    }
    if (!open.length) {
      this.logger.warn(
        `WhatsApp instance "${chosen.name}" is not connected on Ping Africa; sends will fail until it is.`,
      );
    }
    this.logger.log(`Using Ping Africa WhatsApp instance "${chosen.name}".`);
    return String(chosen.name);
  }

  private async fetchInstances(token: string): Promise<any[]> {
    const response = await fetch(`https://bulk.ping.africa/api${PING_AFRICA_WHATSAPP_INSTANCES}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await response.text();
    const parsed = parseBody(text);
    if (!response.ok || parsed?.success === false) {
      throw new Error(`Ping Africa instance lookup failed (${response.status}): ${text.slice(0, 160)}`);
    }
    return Array.isArray(parsed?.data) ? parsed.data : [];
  }

  /** Instances this account can send from. Used by the gateway diagnostics. */
  async getInstances(): Promise<{ status: 'OK' | 'FAILED'; raw: any }> {
    const token = await this.loadToken();
    return { status: 'OK', raw: { success: true, data: await this.fetchInstances(token) } };
  }

  /**
   * What the gateway screen reports: the instance sends will actually use and
   * whether it is connected. Uses the same resolution as `send`, so the screen
   * can never disagree with what happens at dispatch.
   */
  async describe(): Promise<{
    provider: string;
    connected: boolean;
    instanceName: string | null;
    profileName: string | null;
    detail: string;
    instances: Array<{ name: string | null; connectionStatus: string | null; profileName: string | null }>;
  }> {
    const empty = {
      provider: this.name,
      connected: false,
      instanceName: null as string | null,
      profileName: null as string | null,
      detail: '',
      instances: [] as Array<{ name: string | null; connectionStatus: string | null; profileName: string | null }>,
    };

    const token = await this.loadToken();
    const configured = (
      (await this.config.get('WHATSAPP_INSTANCE_NAME', 'gateway.whatsapp.instance_name')) || ''
    ).trim();

    let all: any[];
    try {
      all = await this.fetchInstances(token);
    } catch (err: any) {
      return { ...empty, detail: String(err?.message || err).slice(0, 300) };
    }

    const instances = all.map((item: any) => ({
      name: item?.name ?? null,
      connectionStatus: item?.connectionStatus ?? null,
      profileName: item?.profileName ?? null,
    }));

    const open = all.filter(
      (item: any) => String(item?.connectionStatus ?? '').toLowerCase() === 'open',
    );
    const chosen = configured
      ? all.find((item: any) => String(item?.name ?? '').trim() === configured) ?? null
      : (open[0] ?? all[0] ?? null);

    if (!chosen?.name) {
      return {
        ...empty,
        instances,
        detail:
          'This Ping Africa account has no WhatsApp instance yet. Connect one from Ping Dashboard > WhatsApp > Instances.',
      };
    }

    const connected = String(chosen.connectionStatus ?? '').toLowerCase() === 'open';
    return {
      provider: this.name,
      connected,
      instanceName: String(chosen.name),
      profileName: chosen.profileName ?? null,
      detail: connected
        ? `Instance "${chosen.name}" is connected and can send.`
        : `Instance "${chosen.name}" is not open on Ping Africa, so WhatsApp sends will fail until it is reconnected.`,
      instances,
    };
  }

  async send(input: WhatsAppSendInput): Promise<WhatsAppSendResult> {
    const token = await this.loadToken();
    const number = PingAfricaWhatsAppProvider.toPingNumber(input.to);

    let parsed: any;
    try {
      parsed = await this.post(token, '/whatsapp/messages/text', {
        instanceName: await this.resolveInstanceName(token),
        number,
        text: input.body,
      });
    } catch (err: any) {
      this.logger.error(`Ping Africa WhatsApp request failed: ${err?.message || err}`);
      return {
        provider: this.name,
        providerMessageId: null,
        status: 'FAILED',
        costKes: 0,
        raw: { error: String(err?.message || err) },
      };
    }

    const messageId = parsed?.data?.key?.id ?? parsed?.data?.id ?? null;
    return {
      provider: this.name,
      providerMessageId: messageId ? String(messageId) : null,
      status: 'SENT',
      costKes: 0,
      raw: parsed,
    };
  }

  private async post(token: string, path: string, body: unknown): Promise<any> {
    const response = await fetch(`https://bulk.ping.africa/api${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    const text = await response.text();
    const parsed = parseBody(text);
    if (!response.ok || parsed?.success === false) {
      throw new Error(`Ping Africa rejected the WhatsApp message (${response.status}): ${text.slice(0, 300)}`);
    }
    return parsed;
  }

  async sendDocument(input: WhatsAppDocumentInput): Promise<WhatsAppSendResult> {
    const token = await this.loadToken();
    const number = PingAfricaWhatsAppProvider.toPingNumber(input.to);

    if (!input.url) {
      // Ping delivers media from a URL, not from bytes.
      return {
        provider: this.name,
        providerMessageId: null,
        status: 'FAILED',
        costKes: 0,
        raw: {
          error:
            'Ping Africa delivers WhatsApp attachments from a URL. Provide the document as a reachable link.',
        },
      };
    }

    let parsed: any;
    try {
      parsed = await this.post(token, '/whatsapp/messages/media', {
        instanceName: await this.resolveInstanceName(token),
        number,
        mediatype: 'document',
        media: input.url,
        caption: input.caption,
        fileName: input.fileName,
      });
    } catch (err: any) {
      this.logger.error(`Ping Africa WhatsApp document failed: ${err?.message || err}`);
      return {
        provider: this.name,
        providerMessageId: null,
        status: 'FAILED',
        costKes: 0,
        raw: { error: String(err?.message || err) },
      };
    }

    const messageId = parsed?.data?.key?.id ?? parsed?.data?.id ?? null;
    return {
      provider: this.name,
      providerMessageId: messageId ? String(messageId) : null,
      status: 'SENT',
      costKes: 0,
      raw: parsed,
    };
  }
}
