import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { UserRole } from '@calyvia/shared';
import { ProcurementCadence } from './constants';
import { WorkforceNotificationService } from './workforce-notification.service';

const ONE_MINUTE_MS = 60_000;
const SCHEDULED_HOUR = 8;
const WEEKLY_DAY = 4; // Thursday (JavaScript: Sunday = 0)
const MONTHLY_DATE = 30;

export interface ProcurementReminderResult {
  cadence: ProcurementCadence;
  recipients: number;
  attempts: number;
  delivered: number;
  failed: number;
  sentAt: string;
}

/**
 * Manual and scheduled procurement reminders for the chef. Scheduled sends run
 * once per cadence per calendar date, around 08:00 local time.
 */
@Injectable()
export class WorkforceReminderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkforceReminderService.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastWeeklyDate: string | null = null;
  private lastMonthlyDate: string | null = null;

  constructor(private readonly notifications: WorkforceNotificationService) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => {
      void this.tick();
    }, ONE_MINUTE_MS);
    // The timer must not keep a worker process alive on its own.
    if (typeof this.timer?.unref === 'function') this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async triggerProcurement(cadence: ProcurementCadence = 'WEEKLY'): Promise<ProcurementReminderResult> {
    const period = cadence === 'MONTHLY' ? 'this month' : 'this week';
    const body = `Kitchen procurement reminder: please submit your ${period} requisition for manager review.`;
    const result = await this.notifications.notifyRoles([UserRole.CHEF], body);
    return {
      cadence,
      recipients: result.recipients,
      attempts: result.attempts,
      delivered: result.delivered,
      failed: result.failed,
      sentAt: new Date().toISOString(),
    };
  }

  /** Runs every minute; sends only at the scheduled hour and only once per date. */
  async tick(now: Date = new Date()): Promise<ProcurementReminderResult | null> {
    if (process.env.NODE_ENV === 'test') return null;
    if (now.getHours() !== SCHEDULED_HOUR) return null;

    const dateKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate(),
    ).padStart(2, '0')}`;
    const cadences: ProcurementCadence[] = [];
    if (now.getDay() === WEEKLY_DAY && this.lastWeeklyDate !== dateKey) {
      this.lastWeeklyDate = dateKey;
      cadences.push('WEEKLY');
    }
    if (now.getDate() === MONTHLY_DATE && this.lastMonthlyDate !== dateKey) {
      this.lastMonthlyDate = dateKey;
      cadences.push('MONTHLY');
    }
    if (!cadences.length) return null;

    try {
      let result: ProcurementReminderResult | null = null;
      for (const cadence of cadences) {
        result = await this.triggerProcurement(cadence);
      }
      return result;
    } catch {
      // Scheduled delivery is best-effort; the next date can still send.
      this.logger.warn('Scheduled procurement reminder could not be delivered.');
      return null;
    }
  }
}
