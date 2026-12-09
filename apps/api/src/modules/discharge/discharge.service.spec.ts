import { DischargeService, ProcessDischargeDto } from './discharge.service';

describe('DischargeService', () => {
  let rows: { discharge: any[]; aftercare: any[] };
  let prisma: any;
  let notifications: any;
  let service: DischargeService;

  const dto = (over: Partial<ProcessDischargeDto> = {}): ProcessDischargeDto => ({
    patientId: 'patient-1',
    medicalSummary: 'Stabilised and medically fit for discharge.',
    signedByDoctor: 'Dr. Wanjiku',
    ...over,
  });

  beforeEach(() => {
    rows = { discharge: [], aftercare: [] };
    notifications = { notifyRoles: jest.fn(async () => ({ attempts: 1, failed: 0 })) };

    const tx: any = {
      dischargeRecord: {
        create: jest.fn(async ({ data }: any) => {
          const record = { id: `discharge-${rows.discharge.length + 1}`, ...data };
          rows.discharge.push(record);
          return record;
        }),
      },
      aftercarePlan: {
        create: jest.fn(async ({ data }: any) => {
          const plan = { id: `plan-${rows.aftercare.length + 1}`, ...data };
          rows.aftercare.push(plan);
          return plan;
        }),
      },
      patient: { update: jest.fn(async ({ data }: any) => data) },
    };

    prisma = {
      // Present only so the service's availability check passes; all writes go
      // through the transaction above.
      dischargeRecord: {},
      $transaction: jest.fn(async (fn: any) => fn(tx)),
      patient: {
        findUnique: jest.fn(async () => ({ firstName: 'Kenneth', lastName: 'Gikunda' })),
      },
      tx,
    };

    service = new DischargeService(prisma as any, undefined, notifications as any);
  });

  it('makes an aftercare plan when the family agreed to one', async () => {
    await service.processDischarge(dto({ aftercareAgreed: true, counsellorInCharge: 'Counsellor Amina' }));

    expect(rows.aftercare).toHaveLength(1);
    expect(rows.aftercare[0]).toMatchObject({ counsellorInCharge: 'Counsellor Amina' });
  });

  it('makes no plan when aftercare was not agreed', async () => {
    // A discharge without follow-up must not leave behind a plan nobody
    // accepted - it would read as though the family had agreed to one.
    await service.processDischarge(dto({ aftercareAgreed: false }));

    expect(rows.aftercare).toHaveLength(0);
    expect(rows.discharge).toHaveLength(1);
  });

  it('tells the accountable officers a client was discharged and whether aftercare was agreed', async () => {
    await service.processDischarge(dto({ aftercareAgreed: true, counsellorInCharge: 'Counsellor Amina' }));

    expect(notifications.notifyRoles).toHaveBeenCalledWith(
      expect.arrayContaining([expect.any(String)]),
      expect.stringMatching(/Discharge recorded for Kenneth Gikunda.*Aftercare agreed with Counsellor Amina/s),
    );
  });

  it('states plainly when a client leaves without follow-up', async () => {
    await service.processDischarge(dto({ aftercareAgreed: false }));

    const body = String(notifications.notifyRoles.mock.calls[0][1]);
    expect(body).toMatch(/No aftercare agreed/);
    expect(body).toMatch(/without a follow-up plan/);
  });

  it('records the discharge even when a notification cannot be sent', async () => {
    notifications.notifyRoles.mockRejectedValueOnce(new Error('notification store down'));

    const result = await service.processDischarge(dto({ aftercareAgreed: true }));

    expect(result).toBeTruthy();
    expect(rows.discharge).toHaveLength(1);
  });
});
