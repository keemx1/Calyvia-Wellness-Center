import { UserRole } from '@calyvia/shared';
import { CreateWorkRecordDto, SubmitStaffReportDto } from './dto/workforce.dto';
import { WorkforceActor } from './rules';
import { WorkforceService } from './workforce.service';

const actor = (id: string, role: UserRole, phone?: string): WorkforceActor => ({ id, role, phone });

function makePrisma() {
  return {
    staffOperation: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
    staffReport: {
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
    },
    lead: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
  };
}

function makeNotifications() {
  return {
    notifyRoles: jest
      .fn()
      .mockResolvedValue({ recipients: 2, attempts: 4, delivered: 4, failed: 0 }),
    notifyUsers: jest
      .fn()
      .mockResolvedValue({ recipients: 1, attempts: 2, delivered: 2, failed: 0 }),
  };
}

const MANAGER_NOTIFY_ROLES = [UserRole.SUPER_ADMIN, UserRole.FACILITY_ADMIN];
/** Director alerts go to the Director role as well as the system administrator. */
const DIRECTOR_NOTIFY_ROLES = [UserRole.SUPER_ADMIN, UserRole.DIRECTOR];

describe('WorkforceService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let notifications: ReturnType<typeof makeNotifications>;
  let service: WorkforceService;

  beforeEach(() => {
    prisma = makePrisma();
    notifications = makeNotifications();
    service = new WorkforceService(prisma as any, notifications as any);
  });

  describe('record visibility', () => {
    it('shows staff only records they performed or were assigned to', async () => {
      prisma.staffOperation.findMany.mockResolvedValue([
        {
          id: 'own-1',
          domain: 'JANITOR',
          recordType: 'JOB_CARD',
          status: 'Assigned',
          performedBy: 'janitor-1',
          assignedTo: null,
          occurredAt: new Date().toISOString(),
          data: {},
        },
        {
          id: 'other-1',
          domain: 'JANITOR',
          recordType: 'JOB_CARD',
          status: 'Assigned',
          performedBy: 'janitor-2',
          assignedTo: 'janitor-2',
          occurredAt: new Date().toISOString(),
          data: {},
        },
        {
          id: 'manager-1',
          domain: 'JANITOR',
          recordType: 'JOB_CARD',
          status: 'Assigned',
          performedBy: 'admin-1',
          assignedTo: null,
          occurredAt: new Date().toISOString(),
          data: { janitorMobileNumber: '0712345678' },
        },
      ]);
      const rows = await service.getRecords(actor('janitor-1', UserRole.JANITOR, '0712345678'), {
        domain: 'JANITOR' as any,
      });
      expect(rows.map((row) => row.id)).toEqual(['own-1', 'manager-1']);
    });

    it('finds phone-assigned cards for existing tokens without a phone claim', async () => {
      prisma.staffOperation.findMany.mockResolvedValue([
        {
          id: 'manager-1',
          domain: 'JANITOR',
          recordType: 'JOB_CARD',
          status: 'Assigned',
          performedBy: 'admin-1',
          assignedTo: null,
          occurredAt: new Date().toISOString(),
          data: { janitorMobileNumber: '0712345678' },
        },
      ]);
      prisma.user.findUnique.mockResolvedValue({ phone: '+254712345678' });

      const rows = await service.getRecords(actor('janitor-1', UserRole.JANITOR), {
        domain: 'JANITOR' as any,
      });

      expect(rows.map((row) => row.id)).toEqual(['manager-1']);
    });

    it('shows managers all records in the requested domain', async () => {
      prisma.staffOperation.findMany.mockResolvedValue([
        { id: 'a', domain: 'CHEF', performedBy: 'chef-1', occurredAt: new Date().toISOString() },
        { id: 'b', domain: 'CHEF', performedBy: 'chef-2', occurredAt: new Date().toISOString() },
      ]);
      const rows = await service.getRecords(actor('manager-1', UserRole.FACILITY_ADMIN), {
        domain: 'CHEF' as any,
      });
      expect(rows).toHaveLength(2);
    });
  });

  describe('approval gates and assignment alerts', () => {
    it('lets only management create janitor job cards and alerts the assigned janitor', async () => {
      prisma.staffOperation.create.mockImplementation(({ data }: any) => ({ id: 'card-new', ...data }));
      const dto = {
        domain: 'JANITOR',
        recordType: 'JOB_CARD',
        status: 'Assigned',
        occurredAt: '2026-11-30',
        data: {
          janitorName: 'Kim',
          janitorMobileNumber: '0712345678',
          location: 'Ward B',
          duties: [{ title: 'Clean and mop all the beds' }, { title: 'Clean the wards' }],
        },
      } as CreateWorkRecordDto;

      await expect(
        service.createRecord(actor('janitor-1', UserRole.JANITOR), dto),
      ).rejects.toThrow(/only the director or facility manager/i);

      prisma.user.findMany.mockResolvedValue([
        { id: 'janitor-1', phone: '+254712345678' },
      ]);
      await service.createRecord(actor('manager-1', UserRole.FACILITY_ADMIN), dto);
      expect(prisma.staffOperation.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            assignedTo: 'janitor-1',
            data: expect.objectContaining({ assignedTo: 'janitor-1' }),
          }),
        }),
      );
      expect(notifications.notifyUsers).toHaveBeenCalledWith(
        [{ id: 'janitor-1', phone: '0712345678' }],
        // The assignment message is the JANITOR_JOB_CARD template: written for
        // the worker, with their name and the work in it. No internal ref.
        'Hello Kim, a job card has been assigned to you for 2026-11-30 at Ward B. ' +
          'Duties: Clean and mop all the beds; Clean the wards. ' +
          'Please confirm with the Facility Manager. Questions? Call +254700534306.',
      );
      // Neither message may quote the record key: it is an internal identifier
      // and nothing a reader can act on.
      for (const call of [
        ...notifications.notifyUsers.mock.calls,
        ...notifications.notifyRoles.mock.calls,
      ]) {
        expect(String(call[1])).not.toContain('card-new');
      }
      expect(notifications.notifyRoles).toHaveBeenCalledWith(
        MANAGER_NOTIFY_ROLES,
        expect.stringContaining('assigned to Kim'),
      );
    });

    it('blocks staff from publishing content or approving their own requisitions', async () => {
      await expect(
        service.createRecord(actor('market-1', UserRole.DIGITAL_MARKETER), {
          domain: 'MARKETING',
          recordType: 'CONTENT',
          status: 'Published',
          data: {},
        } as CreateWorkRecordDto),
      ).rejects.toThrow(/only the director or facility manager/i);

      prisma.staffOperation.findUnique.mockResolvedValue({
        id: 'req-1',
        domain: 'CHEF',
        recordType: 'REQUISITION',
        status: 'Awaiting Manager Review',
        performedBy: 'chef-1',
        data: {},
      });
      await expect(
        service.updateRecord(actor('chef-1', UserRole.CHEF), 'req-1', {
          status: 'Approved',
        } as any),
      ).rejects.toThrow(/only the director or facility manager/i);
      expect(prisma.staffOperation.update).not.toHaveBeenCalled();
    });

    it('alerts management when a chef requisition is submitted for review', async () => {
      prisma.staffOperation.create.mockImplementation(({ data }: any) => ({ id: 'req-new', ...data }));
      await service.createRecord(actor('chef-1', UserRole.CHEF), {
        domain: 'CHEF',
        recordType: 'REQUISITION',
        status: 'Awaiting Manager Review',
        data: { items: [] },
      } as CreateWorkRecordDto);
      expect(notifications.notifyRoles).toHaveBeenCalledWith(
        MANAGER_NOTIFY_ROLES,
        expect.stringContaining('requisition'),
      );
    });
  });

  describe('janitor job card actions', () => {
    const card = {
      id: 'card-1',
      domain: 'JANITOR',
      recordType: 'JOB_CARD',
      status: 'Assigned',
      performedBy: 'manager-1',
      assignedTo: 'janitor-1',
      data: { duties: [{ title: 'Mop floor', status: 'Not yet marked' }] },
    };

    beforeEach(() => {
      prisma.staffOperation.findUnique.mockResolvedValue(card);
      prisma.staffOperation.update.mockImplementation(({ data }: any) => ({ ...card, ...data }));
    });

    it('approves an assigned job card and notifies both managers', async () => {
      const result = await service.performAction(actor('janitor-1', UserRole.JANITOR), card.id, {
        action: 'accept',
      } as any);
      expect(result.status).toBe('Approved');
      expect(prisma.staffOperation.update).toHaveBeenCalledWith({
        where: { id: card.id },
        data: expect.objectContaining({ status: 'Approved' }),
      });
      expect(notifications.notifyRoles).toHaveBeenCalledWith(
        MANAGER_NOTIFY_ROLES,
        expect.any(String),
      );
    });

    it('declines an assigned job card with a reason and notifies both managers', async () => {
      const result = await service.performAction(actor('janitor-1', UserRole.JANITOR), card.id, {
        action: 'decline',
        note: 'Unable to attend',
      } as any);
      expect(result.status).toBe('Declined');
      expect(result.data.reason).toBe('Unable to attend');
      expect(notifications.notifyRoles).toHaveBeenCalledWith(
        MANAGER_NOTIFY_ROLES,
        expect.any(String),
      );
    });

    it('rejects a janitor who is not assigned to the card', async () => {
      await expect(
        service.performAction(actor('janitor-2', UserRole.JANITOR), card.id, { action: 'accept' } as any),
      ).rejects.toThrow();
      expect(prisma.staffOperation.update).not.toHaveBeenCalled();
    });

    it('submits a visit with per-duty statuses on complete', async () => {
      prisma.staffOperation.findMany.mockResolvedValue([]);
      prisma.staffOperation.create.mockImplementation(({ data }: any) => ({ id: 'visit-1', ...data }));
      const result = await service.performAction(actor('janitor-1', UserRole.JANITOR), card.id, {
        action: 'complete',
        data: { dutyStatuses: [{ title: 'Mop floor', status: 'Completed' }] },
      } as any);
      expect(result.status).toBe('Submitted for Review');
      expect(result.data.visitId).toBe('visit-1');
      const visitCreate = prisma.staffOperation.create.mock.calls[0][0];
      expect(visitCreate.data).toEqual(
        expect.objectContaining({
          recordType: 'VISIT',
          status: 'Submitted',
          data: expect.objectContaining({
            duties: [{ title: 'Mop floor', status: 'Completed' }],
            jobCardId: card.id,
          }),
        }),
      );
      expect(notifications.notifyRoles).toHaveBeenCalledWith(
        MANAGER_NOTIFY_ROLES,
        expect.any(String),
      );
    });

    it('verifies submitted work and closes the job card', async () => {
      const result = await service.performAction(actor('director-1', UserRole.SUPER_ADMIN), card.id, {
        action: 'verify',
        note: 'All duties completed to standard.',
      } as any);

      expect(result.status).toBe('Closed');
      expect(result.data).toMatchObject({ verified: true, verifiedBy: 'director-1' });
      expect(prisma.staffOperation.update).toHaveBeenCalledWith({
        where: { id: 'card-1' },
        data: expect.objectContaining({ status: 'Closed' }),
      });
    });

    it('refuses to let a janitor verify and close their own job card', async () => {
      await expect(
        service.performAction(actor('janitor-1', UserRole.JANITOR), card.id, {
          action: 'verify',
        } as any),
      ).rejects.toThrow(/Director or Facility Manager/);
      expect(prisma.staffOperation.update).not.toHaveBeenCalled();
    });

    it('refuses to verify a janitor record that is not a job card', async () => {
      prisma.staffOperation.findUnique.mockResolvedValueOnce({
        ...card,
        id: 'issue-1',
        recordType: 'ISSUE',
      });

      await expect(
        service.performAction(actor('director-1', UserRole.SUPER_ADMIN), 'issue-1', {
          action: 'verify',
        } as any),
      ).rejects.toThrow(/janitor job cards/);
    });
  });

  describe('reports and alerts', () => {
    it('gives the Director every work report across all domains with who submitted it', async () => {
      prisma.staffReport.findMany.mockResolvedValue([
        {
          id: 'report-1',
          domain: 'COUNSELLOR',
          reportType: 'Weekly Report',
          summary: 'Fourteen sessions held',
          challenges: 'Room availability',
          nextSteps: 'Add a Friday slot',
          submittedBy: 'staff-1',
          createdAt: '2026-12-01T09:00:00.000Z',
        },
        {
          id: 'report-2',
          domain: 'PSYCHIATRIC_NURSE',
          reportType: 'Shift Report',
          summary: 'Handover completed',
          submittedBy: 'staff-2',
          createdAt: '2026-12-02T09:00:00.000Z',
        },
      ]);
      prisma.user.findMany.mockResolvedValue([
        { id: 'staff-1', firstName: 'Grace', lastName: 'Wanjiku' },
        { id: 'staff-2', firstName: 'Peter', lastName: 'Otieno' },
      ]);

      const reports = await service.getAllReports(actor('director-1', UserRole.SUPER_ADMIN));

      expect(reports).toHaveLength(2);
      expect(reports[0]).toMatchObject({
        domain: 'COUNSELLOR',
        submittedByName: 'Grace Wanjiku',
      });
      expect(reports[1]).toMatchObject({ domain: 'PSYCHIATRIC_NURSE', submittedByName: 'Peter Otieno' });
    });

    it('refuses to show the cross-domain register to staff', async () => {
      await expect(
        service.getAllReports(actor('staff-1', UserRole.COUNSELLOR)),
      ).rejects.toThrow(/management/);
      expect(prisma.staffReport.findMany).not.toHaveBeenCalled();
    });

    it('filters the register by domain and reporting period', async () => {
      prisma.staffReport.findMany.mockResolvedValue([
        { id: 'r1', domain: 'COUNSELLOR', reportType: 'Weekly Report', summary: 'A', submittedBy: 's1', createdAt: '2026-12-01T09:00:00.000Z' },
        { id: 'r2', domain: 'COUNSELLOR', reportType: 'Weekly Report', summary: 'B', submittedBy: 's1', createdAt: '2026-11-01T09:00:00.000Z' },
      ]);

      const reports = await service.getAllReports(actor('director-1', UserRole.SUPER_ADMIN), {
        domain: 'COUNSELLOR',
        from: '2026-12-01',
        to: '2026-12-31',
      });

      expect(prisma.staffReport.findMany).toHaveBeenCalledWith({
        where: { domain: 'COUNSELLOR' },
        orderBy: { createdAt: 'desc' },
        take: expect.any(Number),
      });
      expect(reports.map((row: any) => row.id)).toEqual(['r1']);
    });

    it('notifies the Director and Facility Manager when a staff report is submitted', async () => {
      prisma.staffReport.create.mockImplementation(({ data }: any) => ({ id: 'report-1', ...data }));
      const dto: SubmitStaffReportDto = {
        domain: 'JANITOR' as any,
        reportType: 'Weekly Report',
        summary: 'All duties done',
      };
      await service.submitReport(actor('janitor-1', UserRole.JANITOR), dto);
      expect(prisma.staffReport.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ domain: 'JANITOR', submittedBy: 'janitor-1' }),
      });
      expect(notifications.notifyRoles).toHaveBeenCalledWith(
        MANAGER_NOTIFY_ROLES,
        expect.stringContaining('JANITOR staff report'),
      );
    });

    it('notifies the Director immediately when a critical incident is created', async () => {
      prisma.staffOperation.create.mockImplementation(({ data }: any) => ({ id: 'incident-1', ...data }));
      const dto = {
        domain: 'SECURITY',
        recordType: 'INCIDENT',
        status: 'Open',
        data: { severity: 'Critical' },
      } as CreateWorkRecordDto;
      await service.createRecord(actor('sec-1', UserRole.SECURITY_OFFICER), dto);
      expect(notifications.notifyRoles).toHaveBeenCalledWith(
        DIRECTOR_NOTIFY_ROLES,
        expect.stringContaining('Critical security incident'),
      );
    });

    it('forces unsatisfactory room inspection status even if Satisfactory was requested', async () => {
      prisma.staffOperation.create.mockImplementation(({ data }: any) => ({ id: 'inspection-1', ...data }));
      const dto = {
        domain: 'SECURITY',
        recordType: 'ROOM_INSPECTION',
        status: 'Satisfactory',
        data: { checklist: [{ item: 'Floor', passed: false }] },
      } as CreateWorkRecordDto;
      const created = await service.createRecord(actor('sec-1', UserRole.SECURITY_OFFICER), dto);
      expect(created.status).toBe('Unsatisfactory');
      expect(created.data.result).toBe('Unsatisfactory');
    });
  });

  describe('security verification', () => {
    it('forbids a manager from verifying a record they reported', async () => {
      prisma.staffOperation.findUnique.mockResolvedValue({
        id: 'visit-1',
        domain: 'SECURITY',
        recordType: 'PATROL',
        performedBy: 'manager-1',
        data: {},
      });
      await expect(
        service.performAction(actor('manager-1', UserRole.FACILITY_ADMIN), 'visit-1', {
          action: 'verify',
        } as any),
      ).rejects.toThrow(/reporter/i);
    });

    it('marks an independently reported security record completed and verified', async () => {
      prisma.staffOperation.findUnique.mockResolvedValue({
        id: 'visit-2',
        domain: 'SECURITY',
        recordType: 'PATROL',
        performedBy: 'sec-1',
        data: {},
      });
      prisma.staffOperation.update.mockImplementation(({ data }: any) => ({ id: 'visit-2', ...data }));
      const updated = await service.performAction(
        actor('manager-1', UserRole.FACILITY_ADMIN),
        'visit-2',
        { action: 'verify' } as any,
      );
      expect(updated).toEqual(
        expect.objectContaining({
          status: 'Completed',
          data: expect.objectContaining({ action: 'Completed and verified', verified: true }),
        }),
      );
      expect(notifications.notifyRoles).toHaveBeenCalledWith(DIRECTOR_NOTIFY_ROLES, expect.any(String));
    });
  });

  describe('marketing enquiries', () => {
    it('notifies the Director with phone and status only on follow-up', async () => {
      const lead = {
        id: 'lead-1',
        phone: '0712345678',
        followUpStatus: 'New',
        followUpNote: '',
        serviceInterest: 'General enquiry',
      };
      prisma.lead.findUnique.mockResolvedValue(lead);
      prisma.lead.update.mockImplementation(({ data }: any) => ({ ...lead, ...data }));
      await service.followUpLead(actor('market-1', UserRole.DIGITAL_MARKETER), lead.id, {
        followUpStatus: 'Contacted',
      } as any);
      const call = notifications.notifyRoles.mock.calls[0];
      expect(call[0]).toEqual(DIRECTOR_NOTIFY_ROLES);
      expect(call[1]).toContain('+254712345678');
      expect(call[1]).toContain('Contacted');
      expect(call[1]).not.toContain('General enquiry');
    });
  });
});
