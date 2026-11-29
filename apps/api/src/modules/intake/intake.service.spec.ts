import { IntakeService } from './intake.service';

describe('IntakeService', () => {
  const upload = jest.fn();
  const createSignedUrl = jest.fn();
  const remove = jest.fn();
  const download = jest.fn();
  const intakeCreate = jest.fn();
  const intakeFindMany = jest.fn();
  const intakeFindUnique = jest.fn();
  const patientFindUnique = jest.fn();

  const prisma: any = {
    client: {
      storage: {
        from: jest.fn(() => ({ upload, createSignedUrl, remove, download })),
      },
    },
    patient: { findUnique: patientFindUnique },
    admissionIntakeForm: {
      create: intakeCreate,
      findMany: intakeFindMany,
      findUnique: intakeFindUnique,
    },
  };

  const pdf: any = {
    generate: jest.fn(async () => ({
      bytes: new Uint8Array([37, 80, 68, 70, 45]),
      fileName: 'Calyvia-Admission-Intake-ADM-2026-0042.pdf',
    })),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    patientFindUnique.mockResolvedValue({ id: 'patient-1', firstName: 'Amina' });
    upload.mockResolvedValue({ error: null });
    createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed.example/intake.pdf' } });
    remove.mockResolvedValue([]);
    intakeCreate.mockImplementation(async ({ data }: any) => ({
      id: 'form-1',
      ...data,
      createdAt: '2026-11-29T09:00:00.000Z',
    }));
  });

  it('stores the generated PDF privately and records the structured form', async () => {
    const service = new IntakeService(prisma, pdf);
    const admission = {
      id: 'admission-1',
      admissionNumber: 'ADM-2026-0042',
      admissionDate: '2026-11-29T09:00:00.000Z',
    };

    const result = await service.create(
      {
        patientId: 'patient-1',
        admissionId: 'admission-1',
        intakeForm: { firstName: 'Amina', programMode: 'INPATIENT' },
      },
      { admission, userId: 'user-1' },
    );

    expect(pdf.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        fields: expect.objectContaining({ admissionNumber: 'ADM-2026-0042' }),
        admission,
      }),
    );
    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(/^intake\/patient-1\/\d+-ADM-2026-0042\.pdf$/),
      expect.any(Uint8Array),
      { contentType: 'application/pdf', upsert: false },
    );
    expect(intakeCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        patientId: 'patient-1',
        admissionId: 'admission-1',
        createdBy: 'user-1',
        pdfStoragePath: expect.stringMatching(/^intake\/patient-1\//),
      }),
    });
    expect(result.url).toBe('https://signed.example/intake.pdf');
  });

  it('lists saved forms with short-lived signed URLs', async () => {
    intakeFindMany.mockResolvedValue([
      {
        id: 'form-1',
        patient_id: 'patient-1',
        admission_id: 'admission-1',
        form_data: { admissionNumber: 'ADM-2026-0042' },
        pdf_storage_path: 'intake/patient-1/1-ADM-2026-0042.pdf',
        created_at: '2026-11-29T09:00:00.000Z',
      },
    ]);

    const service = new IntakeService(prisma, pdf);
    const rows = await service.listForPatient('patient-1');

    expect(intakeFindMany).toHaveBeenCalledWith({
      where: { patientId: 'patient-1' },
      orderBy: { createdAt: 'DESC' },
      take: 50,
    });
    expect(rows[0]).toEqual(
      expect.objectContaining({
        id: 'form-1',
        admissionNumber: 'ADM-2026-0042',
        fileName: 'Calyvia-Admission-Intake-ADM-2026-0042.pdf',
        url: 'https://signed.example/intake.pdf',
      }),
    );
  });

  it('downloads a saved intake PDF', async () => {
    intakeFindUnique.mockResolvedValue({
      id: 'form-1',
      form_data: { admissionNumber: 'ADM-2026-0042' },
      pdf_storage_path: 'intake/patient-1/1-ADM-2026-0042.pdf',
    });
    download.mockResolvedValue({
      data: { arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer },
      error: null,
    });

    const service = new IntakeService(prisma, pdf);
    const result = await service.getPdf('form-1');

    expect(download).toHaveBeenCalledWith('intake/patient-1/1-ADM-2026-0042.pdf');
    expect(Array.from(result.bytes)).toEqual([37, 80, 68, 70]);
    expect(result.fileName).toBe('Calyvia-Admission-Intake-ADM-2026-0042.pdf');
  });
});
