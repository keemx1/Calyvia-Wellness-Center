import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { KenyaUtils, CommunicationChannel } from '@calyvia/shared';
import { SystemSettingsService } from '../system-admin/settings.service';
import {
  createSmsProvider,
  createWhatsAppProvider,
  bootstrapWhatsApp,
  PingAfricaSmsProvider,
  PingAfricaWhatsAppProvider,
  PING_AFRICA_BASE,
  PING_AFRICA_DEFAULT_SENDER,
  PING_AFRICA_TOP_UP_URL,
  pingSmsUnitPrice,
} from './providers';
import {
  listSmsTemplates,
  saveSmsTemplates,
  resolveSmsTemplateBody,
  SMS_TEMPLATE_SETTING_KEY,
  SmsTemplate,
} from './sms-templates';

export interface SendMessageDto {
  recipient: string;
  channel: CommunicationChannel;
  /** Kept for API compatibility. SMS/WhatsApp have no subject line, so it is not persisted. */
  subject?: string;
  /** Optional when `templateKey` is supplied — the rendered template becomes the body. */
  body?: string;
  /** 'PATIENT' | 'FAMILY' | 'STAFF'. Stored in communication_logs.recipient_type. */
  recipientType?: string;
  /** Optional operator-edited template to render instead of supplying `body`. */
  templateKey?: string;
  /** Values for {{placeholders}} in the template. */
  variables?: Record<string, unknown>;
  /**
   * When the message is about a client, their record. Messages about a client
   * go to the parent or guardian, so this is what routes the message and names
   * the person being addressed.
   */
  patientId?: string;
  /** The client's name, used to address the family when no guardian is on file. */
  patientName?: string;
  /**
   * Optional redacted text stored in communication_logs instead of `body`.
   * Used for one-time credentials so passwords are never persisted in logs.
   */
  logBody?: string;
}

/**
 * Shape the admin UI (CommunicationView.tsx) renders. The underlying table uses
 * different column names, so we translate on both the write and the read path.
 */
export interface CommunicationLogView {
  id: string;
  recipient: string;
  channel: string;
  body: string;
  providerRef: string | null;
  status: string;
  provider: string;
  sentAt: Date | string;
  costKes: number;
}

const DEFAULT_COST_KES = 1.0;

@Injectable()
export class CommunicationService implements OnModuleInit {
  private readonly logger = new Logger(CommunicationService.name);

  constructor(
    private prisma: PrismaService,
    private settings: SystemSettingsService,
  ) {}

  async onModuleInit() {
    // Bring the WhatsApp socket up early so it is paired/connected when we need it.
    await bootstrapWhatsApp(this.settings);
  }

  /**
   * The parent or guardian on a client's record: the person messages about that
   * client are addressed to and sent to. A guardian who has not agreed to be
   * contacted is not used, and the client's own details are used instead.
   */
  private async guardianFor(patientId?: string): Promise<{ name: string; phone: string } | null> {
    if (!patientId || !this.prisma?.emergencyContact?.findMany) return null;
    try {
      const rows = await this.prisma.emergencyContact.findMany({
        where: { patientId, relationship: 'GUARDIAN' },
      });
      const guardian = (rows ?? []).find(
        (row: any) => row?.consentToContact ?? row?.consent_to_contact ?? true,
      );
      if (!guardian) return null;
      const name = String(guardian.fullName ?? guardian.full_name ?? '').trim();
      const phone = String(
        guardian.phone ?? guardian.alternativePhone ?? guardian.alternative_phone ?? '',
      ).trim();
      if (!name && !phone) return null;
      return { name, phone };
    } catch {
      // A lookup problem must never stop a message that is already committed to.
      return null;
    }
  }

  async sendMessage(dto: SendMessageDto) {
    // A template (when selected) is the single source of the outbound text —
    // an explicitly supplied body is ignored so logs always match what went out.
    // Messages about a client are addressed and sent to the parent or guardian:
    // the family is who brings them, who pays and who is kept informed. The
    // client's own number is used only where there is no guardian on file.
    const guardian = await this.guardianFor(dto.patientId);
    const variables: Record<string, unknown> = { ...(dto.variables || {}) };
    const addressee = guardian?.name || dto.patientName || '';
    // Only fills a gap: a caller that already named the person being addressed
    // knows better than the lookup here.
    if (!variables.caregiver_name && addressee) variables.caregiver_name = addressee;
    const recipientInput = guardian?.phone || dto.recipient;

    const body = dto.templateKey
      ? await resolveSmsTemplateBody(this.settings, dto.templateKey, variables)
      : (dto.body || '').trim();
    if (!body) throw new BadRequestException('Message body is required.');
    if (!recipientInput?.trim()) throw new BadRequestException('Recipient is required.');

    const channel = String(dto.channel || '').toUpperCase();
    const isMsisdnChannel = channel === 'SMS' || channel === 'WHATSAPP';
    const recipient = isMsisdnChannel
      ? KenyaUtils.normalizePhoneNumber(recipientInput)
      : recipientInput.trim();

    if (isMsisdnChannel && !/^\+\d{9,15}$/.test(recipient)) {
      throw new BadRequestException(
        `Recipient "${recipientInput}" is not a valid Kenyan phone number (expected e.g. 0712345678).`,
      );
    }

    // Reject unsupported channels before touching a provider or the database.
    if (channel === 'EMAIL') {
      throw new BadRequestException('Email delivery is not implemented yet. Use SMS or WhatsApp.');
    }
    if (channel !== 'SMS' && channel !== 'WHATSAPP') {
      throw new BadRequestException(`Unsupported channel "${dto.channel}".`);
    }

    // Drivers are resolved per send so a gateway config change takes effect
    // immediately, without restarting the API.
    let providerName = 'unknown';
    let providerMessageId: string | null = null;
    let deliveryStatus: 'QUEUED' | 'SENT' | 'FAILED' = 'FAILED';
    // null = "the driver reported no cost"; a driver reporting 0 (WhatsApp is free)
    // must stay 0 rather than falling back to the DB default.
    let costKes: number | null = null;
    let raw: unknown;
    let dispatchError: string | null = null;

    try {
      if (channel === 'SMS') {
        const driver = await createSmsProvider(this.settings);
        providerName = driver.name;
        const res = await driver.send({ to: recipient, body });
        providerName = res.provider;
        providerMessageId = res.providerMessageId;
        deliveryStatus = res.status;
        costKes = res.costKes;
        raw = res.raw;
      } else {
        const driver = await createWhatsAppProvider(this.settings);
        providerName = driver.name;
        const res = await driver.send({ to: recipient, body });
        providerName = res.provider;
        providerMessageId = res.providerMessageId;
        deliveryStatus = res.status;
        costKes = res.costKes;
        raw = res.raw;
      }

      if (deliveryStatus === 'FAILED') {
        dispatchError =
          (raw as any)?.error || `Delivery to ${recipient} was rejected by ${providerName}.`;
      }
    } catch (err: any) {
      // A driver that cannot be constructed at all (missing credentials/package) lands here.
      dispatchError = err?.message || String(err);
      deliveryStatus = 'FAILED';
    }

    // Persist using the real column names of public.communication_logs.
    const record = await this.prisma.communicationLog.create({
      data: {
        recipientType: (dto.recipientType || 'PATIENT').toUpperCase(),
        recipientPhone: recipient,
        messageType: channel,
        messageBody: (dto.logBody ?? body).trim() || body,
        provider: providerName.toUpperCase(),
        providerMessageId,
        deliveryStatus,
        sentAt: new Date(),
        costKes: costKes ?? DEFAULT_COST_KES,
      },
    });

    if (deliveryStatus === 'FAILED') {
      this.logger.warn(`Dispatch to ${recipient} via ${providerName} FAILED. Raw: ${JSON.stringify(raw ?? {})}`);
      // The FAILED row written above is kept as an audit trail, but the caller must
      // never be told the message went out.
      throw new ServiceUnavailableException(
        dispatchError || `Delivery to ${recipient} failed via ${providerName}.`,
      );
    }

    return this.toView(record);
  }

  /**
   * Deliver a document (currently an invoice PDF) as a real WhatsApp attachment.
   * Reuses the configured WhatsApp driver and writes the same audit trail as a
   * text message, so a rejected delivery never looks successful.
   */
  async sendWhatsAppDocument(input: {
    recipient: string;
    buffer: Buffer | Uint8Array;
    fileName: string;
    caption?: string;
    recipientType?: string;
  }) {
    if (!input.recipient?.trim()) throw new BadRequestException('Recipient is required.');
    const recipient = KenyaUtils.normalizePhoneNumber(input.recipient);
    if (!/^\+\d{9,15}$/.test(recipient)) {
      throw new BadRequestException(`"${input.recipient}" is not a valid Kenyan phone number.`);
    }

    let providerName = 'unknown';
    let providerMessageId: string | null = null;
    let deliveryStatus: 'QUEUED' | 'SENT' | 'FAILED' = 'FAILED';
    let raw: unknown;
    let dispatchError: string | null = null;

    try {
      const driver = await createWhatsAppProvider(this.settings);
      providerName = driver.name;
      if (!driver.sendDocument) {
        throw new Error(`The ${driver.name} WhatsApp driver cannot send attachments.`);
      }
      // Ping delivers a document from a URL rather than from bytes, so the file
      // is published to private storage and handed over as a signed link.
      const url = await this.publishOutboundDocument(input.buffer, input.fileName);
      const res = await driver.sendDocument({
        to: recipient,
        buffer: input.buffer,
        url: url ?? undefined,
        fileName: input.fileName,
        caption: input.caption,
      });
      providerName = res.provider;
      providerMessageId = res.providerMessageId;
      deliveryStatus = res.status;
      raw = res.raw;
      if (deliveryStatus === 'FAILED') {
        dispatchError = (raw as any)?.error || `Attachment delivery was rejected by ${providerName}.`;
      }
    } catch (err: any) {
      dispatchError = err?.message || String(err);
      deliveryStatus = 'FAILED';
    }

    const record = await this.prisma.communicationLog.create({
      data: {
        recipientType: (input.recipientType || 'PATIENT').toUpperCase(),
        recipientPhone: recipient,
        messageType: 'WHATSAPP',
        messageBody: `Document: ${input.fileName}${input.caption ? ` — ${input.caption}` : ''}`,
        provider: providerName.toUpperCase(),
        providerMessageId,
        deliveryStatus,
        sentAt: new Date(),
        costKes: 0,
      },
    });

    if (deliveryStatus === 'FAILED') {
      this.logger.warn(`WhatsApp document to ${recipient} FAILED via ${providerName}.`);
      throw new ServiceUnavailableException(
        dispatchError || `Document delivery to ${recipient} failed via ${providerName}.`,
      );
    }
    return this.toView(record);
  }

  /**
   * Fire-and-forget notification used by operational flows (admission,
   * appointment, discharge, reminder). The caller's work is already committed,
   * so a gateway problem is logged and reported rather than thrown.
   */
  async notifyQuietly(input: {
    recipient: string;
    templateKey: string;
    variables?: Record<string, unknown>;
    recipientType?: string;
    channel?: CommunicationChannel;
    /** Set when the message is about a client, so it goes to their guardian. */
    patientId?: string;
    patientName?: string;
  }): Promise<boolean> {
    try {
      await this.sendMessage({
        recipient: input.recipient,
        channel: input.channel || CommunicationChannel.SMS,
        templateKey: input.templateKey,
        variables: input.variables,
        recipientType: input.recipientType || 'PATIENT',
        patientId: input.patientId,
        patientName: input.patientName,
      });
      return true;
    } catch (err: any) {
      this.logger.warn(
        `Quiet ${input.templateKey} notification to ${input.recipient} failed: ${err?.message || err}`,
      );
      return false;
    }
  }

  /**
   * Puts an outbound attachment into private storage and returns a short-lived
   * signed link, which is the only form Ping Africa will deliver from. Nothing
   * stays public: the link expires and the object is never listed.
   */
  private async publishOutboundDocument(
    buffer: Buffer | Uint8Array,
    fileName: string,
  ): Promise<string | null> {
    const client = (this.prisma as any)?.client;
    if (!client) return null;

    const safeName = String(fileName || 'document.pdf')
      .replace(/[^A-Za-z0-9._-]/g, '_')
      .slice(-60);
    const objectPath = `outbound/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;

    const { error } = await client.storage
      .from('patient-documents')
      .upload(objectPath, Buffer.from(buffer as Uint8Array), {
        contentType: 'application/pdf',
        upsert: false,
      });
    if (error) {
      this.logger.warn(`Could not publish outbound document: ${error.message}`);
      return null;
    }

    const { data } = await client.storage
      .from('patient-documents')
      .createSignedUrl(objectPath, 3600);
    return data?.signedUrl ?? null;
  }

  async getRecentLogs(): Promise<CommunicationLogView[]> {
    try {
      const rows = await this.prisma.communicationLog.findMany({
        orderBy: { sentAt: 'desc' },
        take: 50,
      });
      return (rows || []).map((r: any) => this.toView(r));
    } catch (err) {
      this.logger.warn(`Communication logs fetch error: ${(err as any)?.message || err}`);
      return [];
    }
  }

  /** Remove one outbound log entry from the Communication Hub list. */
  async deleteLog(id: string) {
    if (!this.prisma?.communicationLog?.delete) {
      throw new ServiceUnavailableException('Communication log storage is unavailable.');
    }
    const deleted = await this.prisma.communicationLog.delete({ where: { id } });
    if (!deleted) throw new NotFoundException(`Communication log ${id} not found.`);
    return { success: true, id };
  }

  /** All SMS message formats, with operator edits layered over the defaults. */
  getSmsTemplates(): Promise<SmsTemplate[]> {
    return listSmsTemplates(this.settings);
  }

  /** Persist operator edits to the SMS message formats. */
  updateSmsTemplates(entries: unknown): Promise<SmsTemplate[]> {
    return saveSmsTemplates(this.settings, entries);
  }

  /** Render a template without dispatching anything, for the admin preview. */
  async previewSmsTemplate(key: string, variables: Record<string, unknown> = {}) {
    return { key, body: await resolveSmsTemplateBody(this.settings, key, variables) };
  }

  /** Discard operator edits and restore the built-in message formats. */
  async resetSmsTemplates(): Promise<SmsTemplate[]> {
    await this.settings.set(SMS_TEMPLATE_SETTING_KEY, '', {
      description: 'SMS templates reset to built-in defaults',
    });
    return this.getSmsTemplates();
  }

  /**
   * WhatsApp is delivered through Ping Africa's HTTP API, so there is no local
   * session to pair or keep alive. Status is the state of the connected
   * instance on Ping's side.
   */
  async getWhatsAppStatus() {
    return this.pingWhatsAppStatus();
  }

  async getWhatsAppDiagnostics() {
    return this.pingWhatsAppStatus();
  }

  /**
   * There is no local session to reset: Ping Africa owns the WhatsApp
   * connection. Kept so the admin action still answers sensibly.
   */
  async resetWhatsAppSession() {
    return this.pingWhatsAppStatus();
  }

  private async pingWhatsAppStatus() {
    const cfg = await this.pingConfig();
    try {
      // The driver resolves the instance exactly as send does, so what the
      // operator sees here is what a send will use.
      const described = await new PingAfricaWhatsAppProvider(cfg.resolver).describe();
      return {
        ...described,
        detail: this.redactSecrets([cfg.token], described.detail).slice(0, 300),
      };
    } catch (err: any) {
      return {
        provider: 'ping',
        connected: false,
        instanceName: null,
        profileName: null,
        instances: [],
        detail: this.redactSecrets([cfg.token], err?.message || String(err)).slice(0, 300),
      };
    }
  }

  /**
   * Send one REAL SMS through the effective Ping Africa token.
   *
   * Uses the same precedence as normal sends: PING_API_TOKEN from the deployment
   * environment (Coolify) wins, with Gateway Credentials as the fallback. The
   * token is never returned.
   */
  async testSms(recipient?: string) {
    if (!recipient?.trim()) {
      throw new BadRequestException('Provide a recipient phone number for the test SMS.');
    }
    const to = KenyaUtils.normalizePhoneNumber(recipient.trim());
    const cfg = await this.pingConfig();
    const redact = (text: string) => this.redactSecrets([cfg.token], text);

    try {
      const result = await new PingAfricaSmsProvider(cfg.resolver).send({
        to,
        body: 'Calyvia SMS test. Please ignore.',
        senderId: cfg.senderId,
      });
      return {
        success: result.status === 'SENT',
        status: result.status,
        provider: result.provider,
        recipient: to,
        endpoint: PING_AFRICA_BASE,
        senderId: cfg.senderId,
        providerMessageId: result.providerMessageId,
        costKes: result.costKes,
        detail: redact(JSON.stringify(result.raw ?? {})).slice(0, 1000),
      };
    } catch (err: any) {
      return {
        success: false,
        status: 'FAILED',
        provider: 'ping',
        recipient: to,
        endpoint: PING_AFRICA_BASE,
        senderId: cfg.senderId,
        providerMessageId: null,
        costKes: 0,
        detail: redact(err?.message || String(err)),
      };
    }
  }

  /**
   * Account balance from Ping Africa, read with the effective token. Ping has no
   * top-up API, so the response links to the Ping Africa portal.
   */
  async getSmsBalance() {
    const cfg = await this.pingConfig();
    const redact = (text: string) => this.redactSecrets([cfg.token], text);
    const price = await pingSmsUnitPrice();
    const costPerSmsKes = price.creditsPerUnit;

    try {
      const response = await new PingAfricaSmsProvider(cfg.resolver).getBalance();
      const raw = redact(JSON.stringify(response.raw ?? {})).slice(0, 2000);
      const reported = Number((response.raw as any)?.balance);
      const balanceKes = Number.isFinite(reported) ? reported : null;
      return {
        success: true,
        endpoint: PING_AFRICA_BASE,
        topUpUrl: PING_AFRICA_TOP_UP_URL,
        balanceKes,
        smsAvailable: null,
        costPerSmsKes,
        costSource: price.source,
        // Ping reports one balance figure; the estimate uses Ping's live local-SMS price.
        // Work in whole cents so 106.6 / 0.2 is 533, not 532 from float drift.
        estimatedSmsAvailable:
          balanceKes !== null
            ? Math.max(
                0,
                Math.floor(Math.round(balanceKes * 100) / Math.round(costPerSmsKes * 100)),
              )
            : null,
        raw,
      };
    } catch (err: any) {
      return {
        success: false,
        endpoint: PING_AFRICA_BASE,
        topUpUrl: PING_AFRICA_TOP_UP_URL,
        balanceKes: null,
        smsAvailable: null,
        costPerSmsKes,
        costSource: price.source,
        estimatedSmsAvailable: null,
        raw: null,
        detail: redact(err?.message || String(err)).slice(0, 500),
      };
    }
  }

  /** Replace every secret in diagnostic output so it can never reach the UI or logs. */
  private redactSecrets(secrets: string[], text: string): string {
    return secrets
      .filter(Boolean)
      .reduce((acc, secret) => acc.split(secret).join('<redacted>'), text);
  }

  /**
   * Effective Ping Africa credentials for diagnostics. Deployment environment
   * variables win over Gateway Credentials, exactly as they do for normal sends.
   */
  private async pingConfig() {
    const token = (
      await this.settings.get('PING_API_TOKEN', 'gateway.sms.ping.api_token')
    )?.trim();
    if (!token || token === '[ENCRYPTED_DATA_ACCESS_DENIED]') {
      throw new BadRequestException(
        'No usable Ping Africa API token is configured. Set PING_API_TOKEN in the deployment ' +
          'environment (Coolify), or save it under Gateway Credentials. If it was saved in the ' +
          'UI, make sure ENCRYPTION_MASTER_KEY matches the one used at save time.',
      );
    }
    const senderId =
      (await this.settings.get('PING_SENDER_ID', 'gateway.sms.ping.sender_id'))?.trim() ||
      PING_AFRICA_DEFAULT_SENDER;
    return { token, senderId, resolver: this.settings };
  }

  /**
   * Headless WhatsApp pairing belonged to the Baileys driver. Ping Africa
   * provisions and connects the number, so there is nothing to pair here.
   */
  async requestWhatsAppPairing(_phone: string) {
    throw new ServiceUnavailableException(
      'WhatsApp is now delivered through Ping Africa, which manages the number itself. ' +
        'Connect or replace the instance from Ping Dashboard > WhatsApp > Instances.',
    );
  }

  /** Translate a DB row (snake or camel) into the shape the admin UI expects. */
  private toView(row: any): CommunicationLogView {
    return {
      id: row.id,
      recipient: row.recipientPhone ?? row.recipient_phone ?? '',
      channel: row.messageType ?? row.message_type ?? '',
      body: row.messageBody ?? row.message_body ?? '',
      providerRef: row.providerMessageId ?? row.provider_message_id ?? null,
      status: row.deliveryStatus ?? row.delivery_status ?? 'SENT',
      provider: row.provider ?? 'MOCK',
      sentAt: row.sentAt ?? row.sent_at ?? '',
      costKes: Number(row.costKes ?? row.cost_kes ?? 0),
    };
  }
}
