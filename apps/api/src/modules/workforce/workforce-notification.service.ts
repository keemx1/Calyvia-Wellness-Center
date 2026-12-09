import { Injectable, Logger } from '@nestjs/common';
import { CommunicationChannel, KenyaUtils, UserRole } from '@calyvia/shared';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';

export interface WorkforceNotificationResult {
  /** Distinct active staff with a usable, normalised phone number. */
  recipients: number;
  /** SMS + WhatsApp deliveries attempted. */
  attempts: number;
  delivered: number;
  failed: number;
}

const EMPTY_RESULT: WorkforceNotificationResult = {
  recipients: 0,
  attempts: 0,
  delivered: 0,
  failed: 0,
};

/**
 * Shared staff alert helper. Notification failures are deliberately swallowed:
 * the work record/report that triggered the alert is already committed and must
 * never be rolled back because a gateway is unavailable.
 */
@Injectable()
export class WorkforceNotificationService {
  private readonly logger = new Logger(WorkforceNotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly communication: CommunicationService,
  ) {}

  /** Find active users by role; never include a phone or the body in logs. */
  private async recipientsForRoles(roles: UserRole[]): Promise<string[]> {
    if (!roles.length) return [];
    try {
      const users = await this.prisma.user.findMany({
        where: { role: { in: roles }, isActive: true },
      });
      const unique = new Set<string>();
      for (const user of users ?? []) {
        // The repository query already filters on isActive; keep this guard as a
        // defensive measure for callers that hand back unfiltered rows.
        if (user?.isActive === false) continue;
        const phone = KenyaUtils.normalizePhoneNumber(String(user?.phone ?? ''));
        if (/^\+\d{9,15}$/.test(phone)) unique.add(phone);
      }
      return [...unique];
    } catch {
      this.logger.warn('Staff recipient lookup failed; workforce alert was not sent.');
      return [];
    }
  }

  private async sendToNumbers(
    recipients: string[],
    message: { body?: string; templateKey?: string; variables?: Record<string, unknown> },
  ): Promise<WorkforceNotificationResult> {
    if (!recipients.length || !this.communication?.sendMessage) return EMPTY_RESULT;

    const deliveries: Array<Promise<'delivered' | 'failed'>> = [];
    for (const recipient of recipients) {
      for (const channel of [CommunicationChannel.SMS, CommunicationChannel.WHATSAPP]) {
        deliveries.push(
          Promise.resolve()
            .then(() =>
              this.communication.sendMessage({
                recipient,
                channel,
                ...message,
                recipientType: 'STAFF',
              }),
            )
            .then(() => 'delivered' as const)
            .catch(() => 'failed' as const),
        );
      }
    }

    const settled = await Promise.allSettled(deliveries);
    const delivered = settled.filter(
      (result) => result.status === 'fulfilled' && result.value === 'delivered',
    ).length;
    const failed = settled.length - delivered;
    if (failed > 0) {
      this.logger.warn(`Workforce notification failures: ${failed} of ${settled.length} deliveries.`);
    }
    return {
      recipients: recipients.length,
      attempts: settled.length,
      delivered,
      failed,
    };
  }

  async notifyRoles(roles: UserRole[], body: string): Promise<WorkforceNotificationResult> {
    return this.sendToNumbers(await this.recipientsForRoles(roles), { body });
  }

  /**
   * The same alert, but the wording comes from the message format store - so a
   * format edited in Messaging is what the alert says. An alert written into
   * the code cannot be corrected by anyone but a developer.
   */
  async notifyRolesTemplate(
    roles: UserRole[],
    templateKey: string,
    variables: Record<string, unknown>,
  ): Promise<WorkforceNotificationResult> {
    return this.sendToNumbers(await this.recipientsForRoles(roles), { templateKey, variables });
  }

  /**
   * Resolve recipients from active staff accounts by user id or phone. Only
   * numbers that exist on an active account are contacted; form-supplied phone
   * numbers are used for matching, never as an unchecked destination.
   */
  async notifyUsers(
    selectors: Array<{ id?: string | null; phone?: string | null }>,
    body: string,
  ): Promise<WorkforceNotificationResult> {
    if (!selectors?.length) return EMPTY_RESULT;
    const ids = new Set(
      selectors.map((selector) => String(selector?.id ?? '')).filter(Boolean),
    );
    const phones = new Set(
      selectors
        .map((selector) => KenyaUtils.normalizePhoneNumber(String(selector?.phone ?? '')))
        .filter((phone) => /^\+\d{9,15}$/.test(phone)),
    );
    if (!ids.size && !phones.size) return EMPTY_RESULT;

    try {
      const users = await this.prisma.user.findMany({ where: { isActive: true } });
      const recipients = new Set<string>();
      for (const user of users ?? []) {
        if (user?.isActive === false) continue;
        const phone = KenyaUtils.normalizePhoneNumber(String(user?.phone ?? ''));
        if (!/^\+\d{9,15}$/.test(phone)) continue;
        if ((user?.id && ids.has(String(user.id))) || phones.has(phone)) recipients.add(phone);
      }
      return this.sendToNumbers([...recipients], { body });
    } catch {
      this.logger.warn('Staff recipient lookup failed; workforce alert was not sent.');
      return EMPTY_RESULT;
    }
  }
}
