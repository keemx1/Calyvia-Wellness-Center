import { ProgrammeAdmissionService } from './programme-admission.service';
import { ProgrammeFormType } from './programme-form-type';

describe('ProgrammeAdmissionService', () => {
  const upload = jest.fn();
  const createSignedUrl = jest.fn();
  const remove = jest.fn();
  const download = jest.fn();
  const list = jest.fn();
  const formCreate = jest.fn();
  const formFindMany = jest.fn();
  const formFindUnique = jest.fn();
  const patientFindUnique = jest.fn();
  const admissionFindUnique = jest.fn();
  const contactFindMany = jest.fn();
  const sendMessage = jest.fn();

  const prisma: any = {
    client: {
      storage: {
        from: jest.fn(() => ({ upload, createSignedUrl, remove, download, list })),
      },
    },
    patient: { findUnique: patientFindUnique },
    admission: { findUnique: admissionFindUnique },
    emergencyContact: { findMany: contactFindMany },
    invoice: { findMany: jest.fn(async () => []) },
    programmeAdmissionForm: {
      create: formCreate,
      findMany: formFindMany,
      findUnique: formFindUnique,
    },
  };

  const pdf: any = {
    generate: jest.fn(async () => ({
      bytes: new Uint8Array([37, 80, 68, 70, 45]),
      fileName: 'Calyvia-Rehab-Test.pdf',
    })),
  };

  const sendWhatsAppDocument = jest.fn(async () => ({}));
  const communication: any = { sendMessage, sendWhatsAppDocument };

  const billing: any = {
    createInvoice: jest.fn(async () => ({ id: 'inv-1', invoiceNumber: 'INV-2026-0001' })),
  };

  const dto: any = {
    patientId: 'patient-1',
    admissionId: 'admission-1',
    programmeId: 'rehabilitation',
    programmeName: 'Rehabilitation',
    mode: 'INPATIENT',
    admissionType: 'VOLUNTARY',
    emergency: false,
    batchId: 'batch-1',
    forms: [
      {
        formType: ProgrammeFormType.VOLUNTARY_ADMISSION,
        formData: { applicantName: 'Amina Otieno' },
        signatures: {
          applicant: {
            signerName: 'Amina Otieno',
            signedAt: '30/11/2026',
            dataUrl: 'data:image/png;base64,AAAA',
          },
        },
      },
      {
        formType: ProgrammeFormType.CONSENT_TO_TREATMENT,
        formData: { serviceUserName: 'Amina Otieno' },
      },
    ],
  };

  const rulesForm = {
    formType: ProgrammeFormType.RULES_AND_REGULATIONS,
    formData: { clientName: 'Amina Otieno', termsAccepted: true, termsAcceptedAt: '2026-11-30' },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    patientFindUnique.mockResolvedValue({
      id: 'patient-1',
      firstName: 'Amina',
      lastName: 'Otieno',
      phone: '0712345678',
    });
    admissionFindUnique.mockResolvedValue({
      id: 'admission-1',
      admissionNumber: 'ADM-2026-0042',
    });
    list.mockResolvedValue({
      data: [{ name: 'ID_FRONT__1-front.jpg' }, { name: 'ID_BACK__1-back.jpg' }],
      error: null,
    });
    upload.mockResolvedValue({ error: null });
    createSignedUrl.mockResolvedValue({ data: { signedUrl: 'https://signed.example/form.pdf' } });
    remove.mockResolvedValue([]);
    contactFindMany.mockResolvedValue([]);
    sendMessage.mockResolvedValue({ status: 'SENT', provider: 'ping' });
    formCreate.mockImplementation(async ({ data }: any) => ({
      id: `form-${data.formType}`,
      ...data,
      createdAt: '2026-11-30T09:00:00.000Z',
    }));
  });

  it('saves every wizard form under one batch with prefilled patient details', async () => {
    const service = new ProgrammeAdmissionService(prisma, pdf);
    const result = await service.create(dto, { userId: 'user-1' });

    expect(result.forms).toHaveLength(2);
    expect(pdf.generate).toHaveBeenCalledTimes(2);
    expect(pdf.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        formType: ProgrammeFormType.VOLUNTARY_ADMISSION,
        fields: expect.objectContaining({ clientName: 'Amina Otieno', date: expect.any(String) }),
        signatures: expect.objectContaining({ applicant: expect.any(Object) }),
      }),
    );
    expect(upload).toHaveBeenCalledWith(
      expect.stringMatching(/^programmes\/rehabilitation\/patient-1\/batch-1\/.+-voluntary_admission\.pdf$/),
      expect.any(Uint8Array),
      { contentType: 'application/pdf', upsert: false },
    );
    expect(formCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        patientId: 'patient-1',
        admissionId: 'admission-1',
        batchId: 'batch-1',
        programmeId: 'rehabilitation',
        programmeMode: 'INPATIENT',
        emergency: false,
        formType: ProgrammeFormType.VOLUNTARY_ADMISSION,
        createdBy: 'user-1',
      }),
    });
    expect(result.forms[0].url).toBe('https://signed.example/form.pdf');
  });

  it('refuses an admission until the front and back of the ID are on file', async () => {
    list.mockResolvedValueOnce({ data: [{ name: 'ID_FRONT__1-front.jpg' }], error: null });
    const service = new ProgrammeAdmissionService(prisma, pdf);

    await expect(service.create(dto)).rejects.toThrow(/back of the patient's ID/);
    expect(pdf.generate).not.toHaveBeenCalled();
  });

  it('refuses a rules acknowledgement that was not accepted', async () => {
    const service = new ProgrammeAdmissionService(prisma, pdf);
    const unaccepted = {
      ...dto,
      forms: [{ formType: ProgrammeFormType.RULES_AND_REGULATIONS, formData: { clientName: 'Amina' } }],
    };

    await expect(service.create(unaccepted)).rejects.toThrow(/Terms and Conditions/);
    expect(pdf.generate).not.toHaveBeenCalled();
  });

  it('welcomes the guardian once the terms are accepted, with the link', async () => {
    contactFindMany.mockResolvedValue([
      {
        relationship: 'GUARDIAN',
        fullName: 'Mary Wanjiku',
        phone: '0722000111',
        alternativePhone: '0733000222',
      },
      { relationship: 'SPOUSE', fullName: 'Other', phone: '0711000000' },
    ]);
    const service = new ProgrammeAdmissionService(prisma, pdf, communication);
    const result = await service.create({ ...dto, forms: [...dto.forms, rulesForm] });

    expect(result.forms).toHaveLength(3);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        templateKey: 'GUARDIAN_ADMISSION_WELCOME',
        variables: expect.objectContaining({
          caregiver_name: 'Mary Wanjiku',
          program: 'Rehabilitation',
          date: expect.stringMatching(/2026/),
        }),
      }),
    );
    // The rules are sent as the document itself. The link is gone: what the
    // guardian receives is the rules in hand, not an address that may move.
    expect(sendMessage.mock.calls[0][0].variables.terms_link).toBeUndefined();
    expect(sendWhatsAppDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: 'Calyvia Rules and Regulations.pdf',
        recipientType: 'FAMILY',
      }),
    );
    expect(result.welcomeNotifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ audience: 'GUARDIAN', status: 'SENT' }),
        expect.objectContaining({ audience: 'GUARDIAN', status: 'SENT' }),
      ]),
    );
  });

  it('keeps the admission when a welcome message fails', async () => {
    contactFindMany.mockResolvedValue([{ relationship: 'GUARDIAN', fullName: 'Mary', phone: '0722000111' }]);
    sendMessage.mockRejectedValueOnce(new Error('gateway down'));
    const service = new ProgrammeAdmissionService(prisma, pdf, communication);
    const result = await service.create({ ...dto, forms: [...dto.forms, rulesForm] });

    expect(result.forms).toHaveLength(3);
    // The failure is reported and the admission is kept. The rules document is
    // attempted separately, so its own entries sit alongside this one.
    expect(result.welcomeNotifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ status: 'FAILED', error: 'gateway down' }),
      ]),
    );
  });

  it('refuses a payment agreement without a priced package for the payment method', async () => {
    const service = new ProgrammeAdmissionService(prisma, pdf, communication, billing);
    const unpriced = {
      ...dto,
      programmeId: 'rehabilitation',
      mode: 'OUTPATIENT',
      forms: [
        {
          formType: ProgrammeFormType.PAYMENT_AGREEMENT,
          formData: { paymentMethod: 'MPESA', tariffPackageId: 'rehab-cash-three-months' },
        },
      ],
    };

    await expect(service.create(unpriced)).rejects.toThrow(/not priced/);
    expect(billing.createInvoice).not.toHaveBeenCalled();
  });

  it('charges the payment agreement at the published package and raises the matching invoice', async () => {
    const service = new ProgrammeAdmissionService(prisma, pdf, communication, billing);
    const payment = {
      formType: ProgrammeFormType.PAYMENT_AGREEMENT,
      formData: {
        paymentMethod: 'MPESA',
        tariffPackageId: 'rehab-cash-three-months',
        pricingBasis: 'CASH',
        totalAmount: '1',
        firstInstalment: '1',
      },
    };

    const result = await service.create({
      ...dto,
      programmeId: 'rehabilitation',
      mode: 'INPATIENT',
      forms: [payment],
    });

    expect(pdf.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        formType: ProgrammeFormType.PAYMENT_AGREEMENT,
        fields: expect.objectContaining({ totalAmount: '260,000', firstInstalment: '100,000', thirdInstalment: '80,000' }),
        schedule: expect.objectContaining({ payableTotalKES: 260000 }),
      }),
    );
    expect(billing.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: 'patient-1',
        discount: 0,
        items: expect.arrayContaining([
          // The invoice quotes the published month fees from the master charge
          // sheet. The sheet gives one figure per month, not a service-by-service
          // breakdown, so the agreement and invoice quote it as published.
          expect.objectContaining({ description: expect.stringContaining('Month 1'), unitPriceKES: 100000 }),
          expect.objectContaining({ description: expect.stringContaining('Month 2'), unitPriceKES: 80000 }),
          expect.objectContaining({ description: expect.stringContaining('Month 3'), unitPriceKES: 80000 }),
        ]),
      }),
    );
    const invoiceItems = billing.createInvoice.mock.calls[0][0].items;
    expect(invoiceItems.reduce((sum: number, item: any) => sum + item.quantity * item.unitPriceKES, 0)).toBe(260000);
    expect(result.invoice).toMatchObject({ invoiceNumber: 'INV-2026-0001', totalAmountKES: 260000 });
  });

  it('puts the typed bank details on the invoice of a payer who chose bank', async () => {
    const service = new ProgrammeAdmissionService(prisma, pdf, communication, billing);
    const payment = {
      formType: ProgrammeFormType.PAYMENT_AGREEMENT,
      formData: {
        paymentMethod: 'BANK',
        bankName: 'Equity Bank',
        bankAccountNumber: '0100 222 333',
        tariffPackageId: 'rehab-cash-three-months',
        pricingBasis: 'CASH',
      },
    };

    await service.create({
      ...dto,
      programmeId: 'rehabilitation',
      mode: 'INPATIENT',
      forms: [payment],
    });

    // The payer typed the account to pay into at registration, and the bill
    // raised from that registration has to say what was typed. The M-Pesa
    // paybill needs no carrying: it is printed on every invoice from the
    // shared constant.
    expect(billing.createInvoice).toHaveBeenCalledWith(
      expect.objectContaining({
        bankName: 'Equity Bank',
        bankAccountNumber: '0100 222 333',
      }),
    );
  });

  it('removes uploaded PDFs when a database write fails', async () => {
    formCreate.mockRejectedValueOnce(new Error('database down'));
    const service = new ProgrammeAdmissionService(prisma, pdf);

    await expect(service.create(dto)).rejects.toThrow('database down');
    expect(remove).toHaveBeenCalledWith([expect.stringMatching(/^programmes\/rehabilitation\//)]);
  });

  it('lists saved forms with short-lived signed URLs', async () => {
    formFindMany.mockResolvedValue([
      {
        id: 'form-1',
        patient_id: 'patient-1',
        batch_id: 'batch-1',
        programme_id: 'rehabilitation',
        programme_name: 'Rehabilitation',
        programme_mode: 'INPATIENT',
        admission_type: 'VOLUNTARY',
        emergency: false,
        form_type: ProgrammeFormType.PAYMENT_AGREEMENT,
        pdf_storage_path: 'programmes/rehabilitation/patient-1/batch-1/1-payment.pdf',
        created_at: '2026-11-30T09:00:00.000Z',
      },
    ]);
    const service = new ProgrammeAdmissionService(prisma, pdf);

    const rows = await service.listForPatient('patient-1');

    expect(formFindMany).toHaveBeenCalledWith({
      where: { patientId: 'patient-1' },
      orderBy: { createdAt: 'DESC' },
      take: 200,
    });
    expect(rows[0]).toEqual(
      expect.objectContaining({
        id: 'form-1',
        batchId: 'batch-1',
        formType: ProgrammeFormType.PAYMENT_AGREEMENT,
        url: 'https://signed.example/form.pdf',
      }),
    );
  });

  it('downloads a saved programme admission PDF', async () => {
    formFindUnique.mockResolvedValue({
      id: 'form-1',
      form_type: ProgrammeFormType.PAYMENT_AGREEMENT,
      pdf_storage_path: 'programmes/rehabilitation/patient-1/batch-1/1-payment.pdf',
    });
    download.mockResolvedValue({
      data: { arrayBuffer: async () => new Uint8Array([37, 80, 68, 70]).buffer },
      error: null,
    });
    const service = new ProgrammeAdmissionService(prisma, pdf);

    const result = await service.getPdf('form-1');

    expect(download).toHaveBeenCalledWith(
      'programmes/rehabilitation/patient-1/batch-1/1-payment.pdf',
    );
    expect(Array.from(result.bytes)).toEqual([37, 80, 68, 70]);
    expect(result.fileName).toBe('Calyvia-Rehab-Payment-Agreement.pdf');
  });
});
