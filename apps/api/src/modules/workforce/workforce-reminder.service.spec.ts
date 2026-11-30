import { CommunicationChannel, UserRole } from '@calyvia/shared';
import { WorkforceNotificationService } from './workforce-notification.service';
import { WorkforceReminderService } from './workforce-reminder.service';

describe('chef procurement reminders', () => {
  let prisma: { user: { findMany: jest.Mock } };
  let communication: { sendMessage: jest.Mock };
  let notifications: WorkforceNotificationService;

  beforeEach(() => {
    prisma = {
      user: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'chef-1', role: UserRole.CHEF, phone: '0712345678', isActive: true },
          { id: 'chef-2', role: UserRole.CHEF, phone: '', isActive: true },
          { id: 'chef-3', role: UserRole.CHEF, phone: '0722345678', isActive: false },
        ]),
      },
    };
    communication = { sendMessage: jest.fn().mockResolvedValue({ status: 'SENT' }) };
    notifications = new WorkforceNotificationService(prisma as any, communication as any);
  });

  it('sends SMS and WhatsApp only to active chefs with valid phone numbers', async () => {
    const reminders = new WorkforceReminderService(notifications);
    const result = await reminders.triggerProcurement('WEEKLY');

    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { role: { in: [UserRole.CHEF] }, isActive: true },
    });
    expect(result.recipients).toBe(1);
    expect(result.attempts).toBe(2);
    expect(result.delivered).toBe(2);
    expect(communication.sendMessage).toHaveBeenCalledTimes(2);
    expect(communication.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: '+254712345678',
        channel: CommunicationChannel.SMS,
        recipientType: 'STAFF',
      }),
    );
    expect(communication.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ channel: CommunicationChannel.WHATSAPP }),
    );
  });

  it('does not fail when a delivery rejects, and reports generic failure counts', async () => {
    communication.sendMessage
      .mockResolvedValueOnce({ status: 'SENT' })
      .mockRejectedValueOnce(new Error('gateway unavailable'));
    const result = await notifications.notifyRoles([UserRole.CHEF], 'Procurement reminder');
    expect(result).toEqual({ recipients: 1, attempts: 2, delivered: 1, failed: 1 });
  });

  it('does not schedule sends while NODE_ENV is test', async () => {
    const original = process.env.NODE_ENV;
    process.env.NODE_ENV = 'test';
    try {
      const reminders = new WorkforceReminderService(notifications);
      reminders.onModuleInit();
      expect((reminders as any).timer).toBeNull();
      // 1 October 2026 is a Thursday at 08:00 local time.
      expect(await reminders.tick(new Date(2026, 9, 1, 8, 0, 0))).toBeNull();
      expect(communication.sendMessage).not.toHaveBeenCalled();
      reminders.onModuleDestroy();
    } finally {
      process.env.NODE_ENV = original;
    }
  });

  it('sends a scheduled weekly reminder only once per calendar date', async () => {
    const original = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const reminders = new WorkforceReminderService(notifications);
      const thursdayMorning = new Date(2026, 9, 1, 8, 0, 0);
      expect((await reminders.tick(thursdayMorning))?.cadence).toBe('WEEKLY');
      expect(await reminders.tick(thursdayMorning)).toBeNull();
      expect(communication.sendMessage).toHaveBeenCalledTimes(2);
    } finally {
      process.env.NODE_ENV = original;
    }
  });
});
