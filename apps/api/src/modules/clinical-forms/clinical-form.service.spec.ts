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

  describe('Family Conjoint Form', () => {
    const familySession = (over: Record<string, any> = {}) => ({
      patientId: 'pt-1',
      formType: ClinicalFormType.FAMILY_CONJOINT,
      formData: { familyMember1: 'Peter Otieno', therapistName: 'Grace Wanjiku', ...over },
    });

    it('keeps every family session as its own record', async () => {
      await service.create(familySession({ issuesRaised: 'First session' }) as any, { userId: 'staff-1' });
      await service.create(familySession({ conclusion: 'Second session' }) as any, { userId: 'staff-1' });

      // Two sessions, two records. The second is not merged into the first.
      expect(rows).toHaveLength(2);
      expect(repository.create).toHaveBeenCalledTimes(2);
      expect(repository.update).not.toHaveBeenCalled();
      expect(rows[0].id).not.toBe(rows[1].id);

      // Each keeps its own answers.
      expect(rows[0].formData.issuesRaised).toBe('First session');
      expect(rows[1].formData.conclusion).toBe('Second session');
    });

    it('keeps every session PDF instead of superseding the last one', async () => {
      await service.create(familySession({ issuesRaised: 'First session' }) as any);
      await service.create(familySession({ issuesRaised: 'Second session' }) as any);

      // The intake replaces its PDF; a family session must not, or only the
      // newest session would still be downloadable.
      expect(storage.remove).not.toHaveBeenCalled();
      expect(rows[0].pdfStoragePath).not.toBe(rows[1].pdfStoragePath);
    });

    it('stamps the date it was saved, and does not accept one', async () => {
      const saved = await service.create(familySession({ savedDate: '1999-01-01' }) as any);

      const now = new Date();
      const pad = (value: number) => String(value).padStart(2, '0');
      expect(saved.formData.savedDate).toBe(
        `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
      );
    });

    it('refuses to save a session with nothing recorded', async () => {
      await expect(
        service.create({
          patientId: 'pt-1',
          formType: ClinicalFormType.FAMILY_CONJOINT,
          formData: { therapistName: 'Grace Wanjiku' },
        } as any),
      ).rejects.toThrow(/who was present/);
    });

    it('clears the plan and SOAP rows so a session cannot inherit them', async () => {
      const saved = await service.create(familySession({ weeks: [{ weekNo: 1 }], sessions: [{ sessionNo: '1' }] }) as any);
      expect(saved.formData.weeks).toBeUndefined();
      expect(saved.formData.sessions).toBeUndefined();
    });
  });

  describe('Aftercare Agreement', () => {
    const agreement = (over: Record<string, any> = {}) => ({
      patientId: 'pt-1',
      formType: ClinicalFormType.AFTERCARE_AGREEMENT,
      formData: { clientName: 'Amina Otieno', sponsorName: 'Mary Wanjiku', ...over },
    });

    it('keeps every agreement as its own signed copy', async () => {
      // One agreement per discharge. Two discharges a year apart must not
      // overwrite one another, and the earlier signed copy must survive.
      await service.create(agreement({ sponsorName: 'Mary Wanjiku' }) as any);
      await service.create(agreement({ sponsorName: 'Grace Otieno' }) as any);

      expect(rows).toHaveLength(2);
      expect(rows[0].formData.sponsorName).toBe('Mary Wanjiku');
      expect(rows[1].formData.sponsorName).toBe('Grace Otieno');
      expect(storage.remove).not.toHaveBeenCalled();
    });

    it('dates itself and signs on the day it was recorded', async () => {
      const saved = await service.create(agreement() as any);

      const now = new Date();
      const pad = (value: number) => String(value).padStart(2, '0');
      const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
      expect(saved.formData.dischargeDate).toBe(today);
      expect(saved.formData.clientSignDate).toBe(today);
    });
  });
});
