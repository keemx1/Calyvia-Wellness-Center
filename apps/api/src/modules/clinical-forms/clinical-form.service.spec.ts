import { BadRequestException } from '@nestjs/common';

import { ClinicalFormService } from './clinical-form.service';
import { ClinicalFormType } from './clinical-form-type';

const SIGNATURE = {
  signerName: 'Amina Otieno',
  signedAt: '2026-12-02',
  dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
};

const session = (sessionNo: string, subjective = 'Settled week') => ({
  sessionNo,
  date: '2026-12-02',
  subjective,
  counsellorName: 'Grace Wanjiku',
  counsellorSignature: SIGNATURE,
});

const week = (weekNo: number, personal = 'tick') => ({
  weekNo,
  dateFrom: '2026-12-02',
  dateTo: '2026-12-08',
  personal,
  psychiatric: '',
  spiritual: '',
  family: '',
  others: '',
});

describe('ClinicalFormService', () => {
  let rows: any[];
  let repository: any;
  let storage: any;
  let service: ClinicalFormService;
  let pdf: { generate: jest.Mock };

  const patient = { id: 'pt-1', firstName: 'Amina', lastName: 'Otieno', dateOfBirth: '1992-03-14' };

  beforeEach(() => {
    rows = [];
    let counter = 0;
    repository = {
      findMany: jest.fn(async ({ where }: any) =>
        rows.filter((row) => row.patientId === where.patientId && (!where.formType || row.formType === where.formType)),
      ),
      findUnique: jest.fn(async ({ where }: any) => rows.find((row) => row.id === where.id) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `form-${++counter}`, createdAt: new Date().toISOString(), ...data };
        rows.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = rows.find((item) => item.id === where.id);
        Object.assign(row, data);
        return row;
      }),
    };
    storage = {
      upload: jest.fn(async () => ({ error: null })),
      remove: jest.fn(async () => ({ error: null })),
      createSignedUrl: jest.fn(async () => ({ data: { signedUrl: 'https://signed.test/pdf' } })),
    };
    const prisma = {
      clinicalForm: repository,
      patient: { findUnique: jest.fn(async () => patient) },
      admission: { findUnique: jest.fn(async () => null) },
      client: { storage: { from: () => storage } },
    };
    pdf = {
      generate: jest.fn(async () => ({ bytes: new Uint8Array([37, 80, 68, 70, 45]), fileName: 'x.pdf' })),
    };
    service = new ClinicalFormService(prisma as any, pdf as any);
  });

  it('records a counselling consent only once per patient', async () => {
    const formData = {
      clientName: 'Amina Otieno',
      counsellorName: 'Grace Wanjiku',
      clientSignature: SIGNATURE,
    };
    await service.create({ patientId: 'pt-1', formType: ClinicalFormType.COUNSELLING_CONSENT, formData } as any, {
      userId: 'staff-1',
    });

    await expect(
      service.create({ patientId: 'pt-1', formType: ClinicalFormType.COUNSELLING_CONSENT, formData } as any),
    ).rejects.toThrow(BadRequestException);
  });

  it('requires the client to sign the counselling consent', async () => {
    await expect(
      service.create({
        patientId: 'pt-1',
        formType: ClinicalFormType.COUNSELLING_CONSENT,
        formData: { clientName: 'Amina Otieno' },
      } as any),
    ).rejects.toThrow(/client must sign/);
  });

  it('locks earlier SOAP sessions and appends new ones', async () => {
    const first = session('1');
    await service.create({
      patientId: 'pt-1',
      formType: ClinicalFormType.SOAP_NOTES,
      formData: { serviceUserCode: 'CW-0042', sessions: [first] },
    } as any);

    const edited = { ...first, subjective: 'Changed after the fact' };
    await expect(
      service.create({
        patientId: 'pt-1',
        formType: ClinicalFormType.SOAP_NOTES,
        formData: { serviceUserCode: 'CW-0042', sessions: [edited] },
      } as any),
    ).rejects.toThrow(/locked/);

    await service.create({
      patientId: 'pt-1',
      formType: ClinicalFormType.SOAP_NOTES,
      formData: { serviceUserCode: 'CW-0042', sessions: [first, session('2', 'Second week')] },
    } as any);

    expect(rows).toHaveLength(1);
    expect(rows[0].formData.sessions).toHaveLength(2);
    expect(rows[0].formData.sessions[0].subjective).toBe('Settled week');
  });

  it('locks saved session-plan weeks and keeps the client signature once captured', async () => {
    await service.create({
      patientId: 'pt-1',
      formType: ClinicalFormType.COUNSELLING_SESSION_PLAN,
      formData: { clientName: 'Amina Otieno', weeks: [week(1)], clientSignature: SIGNATURE },
    } as any);

    await expect(
      service.create({
        patientId: 'pt-1',
        formType: ClinicalFormType.COUNSELLING_SESSION_PLAN,
        formData: { clientName: 'Amina Otieno', weeks: [week(1, 'x')] },
      } as any),
    ).rejects.toThrow(/Week 1 .* locked/);

    await service.create({
      patientId: 'pt-1',
      formType: ClinicalFormType.COUNSELLING_SESSION_PLAN,
      formData: { clientName: 'Amina Otieno', weeks: [week(1), week(2, 'x')] },
    } as any);

    expect(rows[0].formData.weeks).toHaveLength(2);
    expect(rows[0].formData.clientSignature.signerName).toBe('Amina Otieno');
  });

  it('replaces the intake answers and removes the superseded PDF', async () => {
    await service.create({
      patientId: 'pt-1',
      formType: ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE,
      formData: { blackouts: 'Once' },
    } as any);
    const firstPath = rows[0].pdfStoragePath;

    await service.create({
      patientId: 'pt-1',
      formType: ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE,
      formData: { blackouts: 'Twice' },
    } as any);

    expect(rows).toHaveLength(1);
    expect(rows[0].formData.blackouts).toBe('Twice');
    expect(rows[0].pdfStoragePath).not.toBe(firstPath);
    expect(storage.remove).toHaveBeenCalledWith([firstPath]);
  });

  it('stamps the recording staff member into the PDF audit trail', async () => {
    await service.create(
      {
        patientId: 'pt-1',
        formType: ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE,
        formData: { blackouts: 'Once' },
      } as any,
      { userId: 'staff-9' },
    );

    expect(pdf.generate).toHaveBeenCalledWith(
      expect.objectContaining({ audit: { userId: 'staff-9', patientId: 'pt-1' } }),
    );
  });
});
