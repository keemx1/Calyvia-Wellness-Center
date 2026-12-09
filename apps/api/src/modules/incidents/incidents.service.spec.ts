import { UserRole } from '@calyvia/shared';

import { IncidentsService } from './incidents.service';

/**
 * The Director alert used to carry wording written into the code, so editing
 * the CRITICAL_EVENT_ALERT message format changed nothing anyone could see.
 * These tests hold the alert to the format store.
 */
describe('IncidentsService (director alert)', () => {
  const makeService = () => {
    const notifications = {
      notifyRoles: jest.fn(),
      notifyRolesTemplate: jest.fn().mockResolvedValue({ delivered: 2, failed: 0 }),
    };
    const prisma = {
      incidentReport: {
        create: jest.fn().mockImplementation((args: any) =>
          Promise.resolve({ id: 'inc-1', ...args.data }),
        ),
      },
    };
    return {
      notifications,
      service: new IncidentsService(prisma as any, notifications as any),
    };
  };

  it('alerts through the editable message format, not wording in the code', async () => {
    const { notifications, service } = makeService();

    await service.reportIncident({
      severity: 'HIGH' as any,
      category: 'SELF_HARM_ATTEMPT',
      description: 'A client was found unresponsive in room 2.',
      immediateAction: 'First aid given',
      reportedBy: 'Nurse Achieng',
    });

    // An operator who edits CRITICAL_EVENT_ALERT changes what these alerts say,
    // on the next alert.
    expect(notifications.notifyRolesTemplate).toHaveBeenCalledWith(
      [UserRole.SUPER_ADMIN, UserRole.DIRECTOR],
      'CRITICAL_EVENT_ALERT',
      expect.objectContaining({
        facility: 'Calyvia Wellness Center',
        staff_name: 'Nurse Achieng',
        summary: expect.stringContaining('SELF_HARM_ATTEMPT'),
      }),
    );
    expect(notifications.notifyRoles).not.toHaveBeenCalled();
  });
});