import { Logger } from '@nestjs/common';
import { SmsProvider, SmsSendInput, SmsSendResult, countSmsSegments } from './sms-provider';
import { ConfigResolver } from './config-resolver';

/**
 * Ping Africa bulk SMS driver (https://bulk.ping.africa/docs/api).
 *
 *   POST {base}/sms/send       { recipient, message, sender_id }   -> 201 { success, message: { id, status }, credits_charged }
 *   GET  {base}/credits/balance                                     -> { balance }
 *
 * Authentication is a bearer token created under Account Settings -> API Tokens.
 * Config is resolved per send through `ConfigResolver`: the deployment environment
 * wins, `system_settings` (admin UI) is the fallback.
 *
 *   gateway.sms.ping.api_token   PING_API_TOKEN   (required, encrypted at rest)
 *   gateway.sms.ping.sender_id   PING_SENDER_ID   PING-AFRICA (shared sender)
 */

export const PING_AFRICA_BASE = 'https://bulk.ping.africa/api';
export const PING_AFRICA_TOP_UP_URL = 'https://bulk.ping.africa';
export const PING_AFRICA_PRICING_URL = `${PING_AFRICA_BASE}/credits/pricing`;
export const PING_AFRICA_DEFAULT_SENDER = 'PING-AFRICA';
const REQUEST_TIMEOUT_MS = 15_000;

/**
 * Fallback price per SMS segment, used only when the send response does not
 * report `credits_charged`. Override with PING_SMS_COST_KES.
 */
export function pingCostPerSms(): number {
  const value = Number(process.env.PING_SMS_COST_KES);
  return Number.isFinite(value) && value > 0 ? value : 0.2;
}

function parseBody(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

export interface PingSmsUnitPrice {
  /** Credits charged for one local SMS segment. */
  creditsPerUnit: number;
  /** Where the price came from, so the UI can label estimates honestly. */
  source: 'ping' | 'fallback';
}

/**
 * Read the live local-SMS unit price from Ping's public pricing endpoint.
 * Falls back to PING_SMS_COST_KES when Ping cannot be reached or the price is
 * missing/invalid, so a pricing outage never breaks the balance card.
 */
export async function pingSmsUnitPrice(): Promise<PingSmsUnitPrice> {
  const fallback = pingCostPerSms();
  try {
    const res = await fetch(PING_AFRICA_PRICING_URL, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.ok) {
      const body = parseBody(await res.text());
      const row = (body?.pricing ?? []).find(
        (item: any) => item?.service_type === 'sms_local' && item?.is_active !== false,
      );
      const value = Number(row?.credits_per_unit ?? row?.creditsPerUnit);
      if (Number.isFinite(value) && value > 0) {
        return { creditsPerUnit: value, source: 'ping' };
      }
    }
  } catch {
    // Fall through to the configured rate.
  }
  return { creditsPerUnit: fallback, source: 'fallback' };
}

export class PingAfricaSmsProvider implements SmsProvider {
  readonly name = 'ping';
  private readonly logger = new Logger('PingAfricaSmsProvider');

  constructor(private readonly config: ConfigResolver) {}

  private async loadConfig(): Promise<{ token: string; senderId: string }> {
    const token = ((await this.config.get('PING_API_TOKEN', 'gateway.sms.ping.api_token')) || '').trim();
    if (!token) {
      throw new Error(
        'Ping Africa is not configured. Set PING_API_TOKEN in the deployment environment, ' +
          'or in System Settings (gateway.sms.ping.api_token).',
      );
    }
    const senderId =
      ((await this.config.get('PING_SENDER_ID', 'gateway.sms.ping.sender_id')) || '').trim() ||
      PING_AFRICA_DEFAULT_SENDER;
    return { token, senderId };
  }

  async send(input: SmsSendInput): Promise<SmsSendResult> {
    const cfg = await this.loadConfig();
    // Ping expects the international form with '+', e.g. +254712345678.
    const recipient = `+${input.to.replace(/\D/g, '')}`;
    const segments = countSmsSegments(input.body);

    let res: Response;
    try {
      res = await fetch(`${PING_AFRICA_BASE}/sms/send`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          recipient,
          message: input.body,
          sender_id: input.senderId || cfg.senderId,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err: any) {
      this.logger.error(`Ping Africa request failed: ${err?.message || err}`);
      return {
        provider: this.name,
        providerMessageId: null,
        status: 'FAILED',
        costKes: 0,
        raw: { error: String(err?.message || err) },
      };
    }

    const text = await res.text();
    const parsed = parseBody(text);

    if (!res.ok || parsed?.success === false) {
      this.logger.error(`Ping Africa rejected message (${res.status}): ${text.slice(0, 300)}`);
      return { provider: this.name, providerMessageId: null, status: 'FAILED', costKes: 0, raw: parsed };
    }

    const charged = Number(parsed?.credits_charged);
    const messageId = parsed?.message?.id;
    return {
      provider: this.name,
      providerMessageId: messageId !== undefined && messageId !== null ? String(messageId) : null,
      status: 'SENT',
      costKes: Number.isFinite(charged)
        ? Number(charged.toFixed(2))
        : Number((segments * pingCostPerSms()).toFixed(2)),
      raw: parsed,
    };
  }

  /** Account balance from GET /credits/balance (`{ balance }`). */
  async getBalance(): Promise<{ status: 'OK' | 'FAILED'; raw: any }> {
    const cfg = await this.loadConfig();
    let res: Response;
    try {
      res = await fetch(`${PING_AFRICA_BASE}/credits/balance`, {
        headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err: any) {
      throw new Error(`Ping Africa balance request failed: ${err?.message || err}`);
    }
    const text = await res.text();
    const parsed = parseBody(text);
    if (!res.ok || parsed?.success === false || parsed?.error) {
      throw new Error(`Ping Africa balance request failed (${res.status}): ${text.slice(0, 160)}`);
    }
    return { status: 'OK', raw: parsed };
  }
}
