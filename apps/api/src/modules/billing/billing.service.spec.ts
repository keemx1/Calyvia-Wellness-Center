import { Test, TestingModule } from '@nestjs/testing';
import { BillingService, CreateInvoiceDto } from './billing.service';
import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';
import { InvoicePdfService } from './invoice-pdf.service';
import { MpesaService } from './mpesa.service';

describe('BillingService (Invoicing Center)', () => {
  let service: BillingService;
  let mockPrisma: any;
  let mockCommunication: any;
  let mockPdf: any;
  let mockMpesa: any;

  beforeEach(async () => {
    mockPrisma = {
      invoice: {
        create: jest.fn().mockImplementation((args) =>
          Promise.resolve({
            id: 'inv-test-1',
            invoiceNumber: args.data.invoiceNumber,
            totalAmountKES: args.data.totalAmountKES,
            balanceKES: args.data.balanceKES,
            paidAmountKES: args.data.paidAmountKES,
            notes: args.data.notes,
            issueDate: args.data.issueDate,
          }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({
          id: 'inv-test-1',
          invoiceNumber: 'INV-2026-0042',
          totalAmountKES: 117000,
          paidAmountKES: 0,
          balanceKES: 117000,
          notes: 'Bill to: Jane Doe | Phone: 0703377395 | Source: MANUAL',
        }),
        update: jest.fn().mockImplementation((args) => Promise.resolve(args.data)),
        delete: jest.fn().mockImplementation((args) => Promise.resolve(args.where)),
      },
      invoiceItem: {
        create: jest.fn().mockImplementation((args) => Promise.resolve(args.data)),
        findMany: jest.fn().mockResolvedValue([
          { id: 'item-1', description: 'Detox', quantity: 7, unitPriceKES: 15000, lineTotal: 105000 },
        ]),
        delete: jest.fn().mockImplementation((args) => Promise.resolve(args.where)),
      },
      payment: {
        create: jest.fn().mockImplementation((args) => Promise.resolve(args.data)),
        findMany: jest.fn().mockResolvedValue([]),
        delete: jest.fn().mockImplementation((args) => Promise.resolve(args.where)),
      },
      admission: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      patient: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'patient-1',
          firstName: 'Jane',
          lastName: 'Doe',
          phone: '0703377395',
        }),
      },
      $transaction: jest.fn().mockImplementation((cb) => cb(mockPrisma)),
    };
    mockCommunication = {
      sendMessage: jest.fn().mockResolvedValue({ id: 'log-0', status: 'SENT', provider: 'PING' }),
      sendWhatsAppDocument: jest.fn().mockResolvedValue({
        id: 'log-1',
        provider: 'BAILEYS',
        status: 'SENT',
      }),
    };
    mockPdf = {
      generate: jest.fn().mockResolvedValue({
        bytes: new Uint8Array([37, 80, 68, 70]),
        fileName: 'Calyvia-INV-2026-0042.pdf',
      }),
    };
    mockMpesa = {
      initiateStk: jest.fn().mockResolvedValue({
        ResponseCode: '0',
        CheckoutRequestID: 'ws_CO_TEST',
        MerchantRequestID: 'MR_TEST',
        CustomerMessage: 'STK Push sent to 254712345678.',
        status: 'PENDING_PIN_PROMPT',
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BillingService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: CommunicationService, useValue: mockCommunication },
        { provide: InvoicePdfService, useValue: mockPdf },
        { provide: MpesaService, useValue: mockMpesa },
      ],
    }).compile();

    service = module.get<BillingService>(BillingService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('calculates totals and writes the fields required by the invoices table', async () => {
    const dto: CreateInvoiceDto = {
      patientId: 'patient-uuid-1',
      items: [
        { description: 'Medical Detox Inpatient Daily Fee (7 days)', quantity: 7, unitPriceKES: 15000 },
        { description: 'Comprehensive Psychiatric Intake Assessment', quantity: 1, unitPriceKES: 12000 },
      ],
    };

    const invoice = await service.createInvoice(dto);

    expect(invoice.totalAmountKES).toBe(117000);
    expect(mockPrisma.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ subtotal: 117000, balanceKES: 117000 }),
      }),
    );
    expect(mockPrisma.invoiceItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ lineTotal: 105000 }),
      }),
    );
  });

  it('keeps separate SMS and WhatsApp numbers on the invoice notes', async () => {
    await service.createInvoice({
      billToName: 'Jane Doe',
      billToPhone: '0703377395',
      whatsappNumber: '0723456789',
      items: [{ description: 'Consultation', quantity: 1, unitPriceKES: 2500 }],
    });

    expect(mockPrisma.invoice.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          notes: expect.stringContaining('Phone: 0703377395 | WhatsApp: 0723456789'),
        }),
      }),
    );
  });

  it('auto-generates one invoice per active admission and skips today\'s auto invoice', async () => {
    mockPrisma.admission.findMany.mockResolvedValue([
      {
        id: 'adm-1',
        admissionNumber: 'ADM-2026-0001',
        patientId: 'patient-1',
        programType: 'DETOX_ONLY',
      },
      {
        id: 'adm-2',
        admissionNumber: 'ADM-2026-0002',
        patientId: 'patient-2',
        programType: 'OUTPATIENT',
      },
    ]);
    mockPrisma.invoice.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 'existing',
          notes: 'Source: AUTO | Admission ADM-2026-0002',
          issueDate: new Date(),
        },
      ]);

    const result = await service.generateAutomaticInvoices();

    expect(result.generated).toBe(1);
    expect(result.skipped).toBe(1);
    expect(mockPrisma.invoice.create).toHaveBeenCalledTimes(1);
  });

  it('bills automatic invoices at the published tariff and skips programmes without one', async () => {
    mockPrisma.admission.findMany.mockResolvedValue([
      { id: 'adm-1', admissionNumber: 'ADM-2026-0001', patientId: 'patient-1', programType: 'DETOX_ONLY' },
      { id: 'adm-2', admissionNumber: 'ADM-2026-0002', patientId: 'patient-2', programType: 'REHAB_30_DAYS' },
    ]);
    mockPrisma.invoice.findMany.mockResolvedValue([]);

    const result = await service.generateAutomaticInvoices();

    expect(result.generated).toBe(1);
    expect(result.skippedAdmissions).toEqual([
      'ADM-2026-0002 (no published tariff for REHAB_30_DAYS)',
    ]);
    // A payer-less admission falls back to the cash schedule, where inpatient
    // detoxification is published at KES 30,000.
    expect(mockPrisma.invoice.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ totalAmountKES: 30000, subtotal: 30000 }),
    });
    expect(mockPrisma.invoiceItem.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        description: expect.stringContaining('Inpatient detoxification package'),
        lineTotal: 30000,
      }),
    });
  });

  it('bills an insured admission from the insurance schedule', async () => {
    mockPrisma.admission.findMany.mockResolvedValue([
      {
        id: 'adm-1',
        admissionNumber: 'ADM-2026-0001',
        patientId: 'patient-1',
        programType: 'DETOX_ONLY',
        paymentMethod: 'INSURANCE',
      },
    ]);
    mockPrisma.invoice.findMany.mockResolvedValue([]);

    await service.generateAutomaticInvoices();

    // KES 60,000 is the insurance rate for inpatient detoxification, not the
    // 30,000 a cash payer is charged.
    expect(mockPrisma.invoice.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ totalAmountKES: 60000, subtotal: 60000 }),
    });
  });

  it('puts the bank details typed at registration on the bill it raises', async () => {
    mockPrisma.admission.findMany.mockResolvedValue([
      {
        id: 'adm-1',
        admissionNumber: 'ADM-2026-0001',
        patientId: 'patient-1',
        programType: 'DETOX_ONLY',
        // The payment method and the bank details are recorded on the
        // registration form, not on the admission's own columns.
        formData: {
          paymentMethod: 'BANK',
          bankName: 'Equity Bank',
          bankAccountNumber: '0100 222 333',
        },
      },
    ]);
    mockPrisma.invoice.findMany.mockResolvedValue([]);

    await service.generateAutomaticInvoices();

    // A payer who chose bank typed the account to pay into, and the bill has
    // to say what was typed. The cash schedule applies, because bank is a
    // cash payer's channel and only insurance is billed the insurance tariff.
    const notes = mockPrisma.invoice.create.mock.calls[0][0].data.notes as string;
    expect(notes).toContain('Bank: Equity Bank');
    expect(notes).toContain('Bank account: 0100 222 333');
    expect(mockPrisma.invoice.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ totalAmountKES: 30000 }),
    });
  });

  describe('the payment code a payer quotes', () => {
    it('is short and sequential, and printed on the invoice', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        { id: 'inv-1', notes: 'Payment code: INV-001 | Source: MANUAL' },
      ]);

      await service.createInvoice({
        patientId: 'patient-1',
        items: [{ description: 'Consultation', quantity: 1, unitPriceKES: 2500 }],
        billToName: 'Jane Doe',
        billToPhone: '0703377395',
      } as any);

      // INV-002 follows INV-001. It is what the payer types into M-Pesa, so it
      // is short and it is exactly what appears on the bill.
      expect(mockPrisma.invoice.create.mock.calls[0][0].data.notes).toContain('Payment code: INV-002');
    });

    it('settles an invoice quoted by its payment code, not only by its invoice number', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-1',
          invoiceNumber: 'INV-2026-5669',
          notes: 'Bill to: Jane Doe | Payment code: INV-007',
          balanceKES: 121700,
        },
      ]);
      mockPrisma.payment.findMany.mockResolvedValue([]);

      const result = await service.confirmPaybillPayment({
        BillRefNumber: 'INV-007',
        TransAmount: '5000',
        MpesaReceiptNumber: 'QFT999',
        PhoneNumber: '254703377395',
      });

      expect(result).toMatchObject({ matched: true, invoiceNumber: 'INV-2026-5669' });
    });

    it('keeps the payment code when an invoice is edited, and gives one when it has none', async () => {
      const stored = {
        id: 'inv-1',
        invoiceNumber: 'INV-2026-5669',
        notes: 'Bill to: Jane Doe | Payment code: INV-007 | Source: MANUAL',
        totalAmountKES: 1000,
        paidAmountKES: 0,
        balanceKES: 1000,
      };
      mockPrisma.invoice.findMany.mockResolvedValue([stored]);
      mockPrisma.invoice.findUnique.mockResolvedValue(stored);

      await service.updateInvoice('inv-1', {
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000 }],
      } as any);

      const saved = mockPrisma.invoice.update.mock.calls[0][0].data.notes;
      // Editing the charges must not drop the number a payer quotes.
      expect(saved).toContain('Payment code: INV-007');
      expect(saved).toContain('Bill to: Jane Doe');
    });

    it('assigns a payment code to an invoice that never had one', async () => {
      const stored = {
        id: 'inv-1',
        invoiceNumber: 'INV-2026-5669',
        notes: 'Bill to: Jane Doe | Source: MANUAL',
        totalAmountKES: 1000,
        paidAmountKES: 0,
        balanceKES: 1000,
      };
      mockPrisma.invoice.findMany.mockResolvedValue([stored]);
      mockPrisma.invoice.findUnique.mockResolvedValue(stored);

      await service.updateInvoice('inv-1', {
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000 }],
      } as any);

      // A bill raised before payment codes existed still needs a number to be
      // paid against, so it is given one rather than left without.
      expect(mockPrisma.invoice.update.mock.calls[0][0].data.notes).toMatch(/Payment code: INV-\d+/);
    });

    it('carries the payment details through a save and back out again', async () => {
      const stored = {
        id: 'inv-1',
        invoiceNumber: 'INV-2026-5669',
        notes: 'Bill to: Jane Doe | Source: MANUAL | Payment code: INV-001',
        totalAmountKES: 1000,
        paidAmountKES: 0,
        balanceKES: 1000,
      };
      mockPrisma.invoice.findMany.mockResolvedValue([stored]);
      mockPrisma.invoice.findUnique.mockResolvedValue(stored);

      await service.updateInvoice('inv-1', {
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000 }],
        bankName: 'Equity Bank',
        bankAccountNumber: '0100 222 333',
      } as any);

      // What is saved is what the editor and the PDF read back. Payment
      // details that vanish on the second edit leave a bill nobody can pay.
      // The paybill is not among them: it is fixed and printed from the shared
      // constant, so no typed copy can ever contradict it.
      const saved = mockPrisma.invoice.update.mock.calls[0][0].data.notes;
      expect(saved).toContain('Bank: Equity Bank');
      expect(saved).toContain('Bank account: 0100 222 333');
      expect(saved).toContain('Payment code: INV-001');
      expect(saved).not.toContain('M-Pesa Paybill');
    });

    it('keeps the payment details when an edit leaves the fields blank', async () => {
      const stored = {
        id: 'inv-1',
        invoiceNumber: 'INV-2026-5669',
        notes:
          'Bill to: Jane Doe | Source: MANUAL | Payment code: INV-001 | M-Pesa Paybill: 247247 | Bank: Equity Bank | Bank account: 0100 222 333',
        totalAmountKES: 1000,
        paidAmountKES: 0,
        balanceKES: 1000,
      };
      mockPrisma.invoice.findMany.mockResolvedValue([stored]);
      mockPrisma.invoice.findUnique.mockResolvedValue(stored);

      await service.updateInvoice('inv-1', {
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000 }],
        paymentMethod: 'BANK',
        bankName: '',
        bankAccountNumber: '',
      } as any);

      // Saving the charges on their own must not take the payment details with
      // them. A bill that loses its bank account on the second edit is a bill
      // nobody can pay. The typed paybill goes the other way: it is cleared,
      // because the printed one comes from the shared constant and a stale
      // copy left in the notes would only contradict it.
      const saved = mockPrisma.invoice.update.mock.calls[0][0].data.notes;
      expect(saved).toContain('Bank: Equity Bank');
      expect(saved).toContain('Bank account: 0100 222 333');
      expect(saved).toContain('Payment code: INV-001');
      expect(saved).not.toContain('M-Pesa Paybill');
    });

    it('drops the bank details when the bill is changed to an M-Pesa bill', async () => {
      const stored = {
        id: 'inv-1',
        invoiceNumber: 'INV-2026-5669',
        notes:
          'Bill to: Jane Doe | Source: MANUAL | Payment code: INV-001 | Bank: Equity Bank | Bank account: 0100 222 333',
        totalAmountKES: 1000,
        paidAmountKES: 0,
        balanceKES: 1000,
      };
      mockPrisma.invoice.findMany.mockResolvedValue([stored]);
      mockPrisma.invoice.findUnique.mockResolvedValue(stored);

      await service.updateInvoice('inv-1', {
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000 }],
        paymentMethod: 'MPESA',
      } as any);

      // Only the chosen channel is printed on a bill, so one changed to M-Pesa
      // keeps no bank details: two sets of instructions on one bill leave the
      // payer to pick between them.
      const saved = mockPrisma.invoice.update.mock.calls[0][0].data.notes;
      expect(saved).toContain('Payment code: INV-001');
      expect(saved).not.toContain('Bank:');
      expect(saved).not.toContain('Bank account:');
    });

    it('never hands out the same payment code twice', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        { id: 'inv-1', notes: 'Payment code: INV-001' },
        { id: 'inv-2', notes: 'Payment code: INV-002' },
        { id: 'inv-3', notes: 'Payment code: INV-004' },
      ]);

      await service.createInvoice({
        patientId: 'patient-1',
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000 }],
      } as any);
      await service.createInvoice({
        patientId: 'patient-1',
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000 }],
      } as any);

      // A payment quoted against a code must mean exactly one invoice, so a
      // code is never handed out twice. The sequence only moves forward:
      // INV-005 and INV-006 follow, and the free INV-003 is left alone rather
      // than re-used for a different bill.
      const codes = mockPrisma.invoice.create.mock.calls.map((call: any) =>
        String(call[0].data.notes).match(/Payment code: (INV-\d+)/)?.[1],
      );
      expect(codes).toEqual(['INV-005', 'INV-006']);
    });
  });

  it('raises no new invoice while an earlier one is still outstanding', async () => {
    mockPrisma.admission.findMany.mockResolvedValue([
      {
        id: 'adm-1',
        admissionNumber: 'ADM-2026-0001',
        patientId: 'patient-1',
        programType: 'DETOX_ONLY',
      },
    ]);
    // Raised a month ago and only partly paid.
    mockPrisma.invoice.findMany.mockResolvedValue([
      {
        id: 'inv-old',
        invoiceNumber: 'INV-2026-0001',
        notes: 'Bill to: Jane Doe | Source: AUTO',
        balanceKES: 230000,
        issueDate: new Date('2026-11-01'),
      },
    ]);

    const result = await service.generateAutomaticInvoices();

    // The day-old guard only stops the same day being charged twice. Without
    // this, a partly paid bill is followed by a second bill for the same care
    // and the dashboard counts both balances.
    expect(result.generated).toBe(0);
    expect(result.skippedAdmissions[0]).toMatch(/outstanding/);
    expect(mockPrisma.invoice.create).not.toHaveBeenCalled();
  });

  describe('reminders before an invoice falls due', () => {
    const dueIn = (days: number) => new Date(Date.now() + days * 86400000).toISOString();

    it('reminds payers whose invoice falls due in five days, and nobody else', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-1',
          invoiceNumber: 'INV-2026-0001',
          dueDate: dueIn(5),
          balanceKES: 10000,
          notes: 'Bill to: Jane Doe | Phone: 0703377395',
        },
        {
          id: 'inv-2',
          invoiceNumber: 'INV-2026-0002',
          dueDate: dueIn(30),
          balanceKES: 10000,
          notes: 'Bill to: Jane Doe | Phone: 0703377395',
        },
        {
          id: 'inv-3',
          invoiceNumber: 'INV-2026-0003',
          dueDate: dueIn(5),
          balanceKES: 0,
          notes: 'Bill to: Jane Doe | Phone: 0703377395',
        },
      ]);
      mockPrisma.communicationLog = { findMany: jest.fn().mockResolvedValue([]) };

      const result = await service.remindDueSoon(5);

      expect(result.sent.map((entry) => entry.invoiceNumber)).toEqual(['INV-2026-0001']);
      expect(result.skipped).toEqual(
        expect.arrayContaining([expect.objectContaining({ invoiceNumber: 'INV-2026-0003' })]),
      );
    });

    it('does not remind the same invoice twice', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-1',
          invoiceNumber: 'INV-2026-0001',
          dueDate: dueIn(5),
          balanceKES: 10000,
          notes: 'Bill to: Jane Doe | Phone: 0703377395',
        },
      ]);
      mockPrisma.communicationLog = {
        findMany: jest.fn().mockResolvedValue([
          {
            messageBody: 'Hello, invoice INV-2026-0001 still has a balance of KES 10,000.',
            sentAt: new Date().toISOString(),
          },
        ]),
      };

      const result = await service.remindDueSoon(5);

      expect(result.sent).toHaveLength(0);
      expect(result.skipped[0]).toMatchObject({ invoiceNumber: 'INV-2026-0001' });
      expect(result.skipped[0].reason).toMatch(/already reminded/);
    });
  });

  describe('paybill payments quoted against an account number', () => {
    const confirmation = (over: Record<string, unknown> = {}) => ({
      BillRefNumber: 'INV-2026-0042',
      TransAmount: '5000',
      MpesaReceiptNumber: 'QFT1234567',
      PhoneNumber: '254703377395',
      ...over,
    });

    it('allocates a payment to the invoice it names', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-test-1',
          invoiceNumber: 'INV-2026-0042',
          totalAmountKES: 117000,
          paidAmountKES: 0,
          balanceKES: 117000,
          notes: 'Bill to: Jane Doe | Phone: 0703377395',
        },
      ]);
      mockPrisma.payment.findMany.mockResolvedValue([]);

      const result = await service.confirmPaybillPayment(confirmation());

      expect(result).toMatchObject({ ResultCode: 0, matched: true, invoiceNumber: 'INV-2026-0042' });
      expect(mockPrisma.payment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ amountKES: 5000, transactionRef: 'QFT1234567' }),
        }),
      );
    });

    it('holds a payment whose account number matches nothing, rather than guessing', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-test-1',
          invoiceNumber: 'INV-2026-0042',
          totalAmountKES: 117000,
          balanceKES: 117000,
          notes: 'Bill to: Jane Doe | Phone: 0703377395',
        },
      ]);

      const result = await service.confirmPaybillPayment(
        confirmation({ BillRefNumber: 'NOT-AN-INVOICE' }),
      );

      // Money that cannot be attributed is never dropped onto the nearest
      // invoice - that would pay somebody else's bill with somebody's money.
      expect(result.matched).toBe(false);
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });

    it('does not book the same M-Pesa receipt twice', async () => {
      mockPrisma.invoice.findMany.mockResolvedValue([
        {
          id: 'inv-test-1',
          invoiceNumber: 'INV-2026-0042',
          totalAmountKES: 117000,
          balanceKES: 117000,
          notes: 'Bill to: Jane Doe | Phone: 0703377395',
        },
      ]);
      mockPrisma.payment.findMany.mockResolvedValue([
        { id: 'pay-1', transactionRef: 'QFT1234567' },
      ]);

      const result = await service.confirmPaybillPayment(confirmation());

      expect(result.ResultDesc).toMatch(/already recorded/i);
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });

    it('rejects a confirmation with no account number or no amount', async () => {
      const result = await service.confirmPaybillPayment(confirmation({ BillRefNumber: '' }));

      expect(result.ResultCode).toBe(1);
      expect(mockPrisma.payment.create).not.toHaveBeenCalled();
    });
  });

  it('sends a real PDF attachment to the patient WhatsApp number', async () => {
    const result = await service.sendInvoiceViaWhatsApp('inv-test-1');

    expect(mockPdf.generate).toHaveBeenCalled();
    expect(mockCommunication.sendWhatsAppDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: '0703377395',
        fileName: 'Calyvia-INV-2026-0042.pdf',
      }),
    );
    expect(result.status).toBe('SENT');
  });

  it('accepts an override recipient when the invoice has no linked phone', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({
      id: 'inv-test-1',
      invoiceNumber: 'INV-2026-0042',
      totalAmountKES: 117000,
      notes: 'Source: MANUAL',
    });

    await service.sendInvoiceViaWhatsApp('inv-test-1', '0712345678');

    expect(mockCommunication.sendWhatsAppDocument).toHaveBeenCalledWith(
      expect.objectContaining({ recipient: '0712345678' }),
    );
  });

  it('deletes an invoice together with its line items and payments', async () => {
    mockPrisma.payment.findMany.mockResolvedValue([{ id: 'pay-1' }]);

    const result = await service.deleteInvoice('inv-test-1');

    expect(mockPrisma.payment.delete).toHaveBeenCalledWith({ where: { id: 'pay-1' } });
    expect(mockPrisma.invoiceItem.delete).toHaveBeenCalledWith({ where: { id: 'item-1' } });
    expect(mockPrisma.invoice.delete).toHaveBeenCalledWith({ where: { id: 'inv-test-1' } });
    expect(result).toMatchObject({ success: true, invoiceNumber: 'INV-2026-0042' });
  });

  it('filters invoices by patient id for the patient dashboard', async () => {
    await service.getInvoices('patient-1');

    expect(mockPrisma.invoice.findMany).toHaveBeenCalledWith({
      where: { patientId: 'patient-1' },
      orderBy: { issueDate: 'desc' },
    });
  });

  it('delegates M-Pesa STK Push to the real Daraja service with the invoice number', async () => {
    const res = await service.triggerDarajaStk({
      invoiceId: 'inv-test-1',
      phoneNumber: '0703377395',
      amountKES: 45000,
    });

    expect(mockMpesa.initiateStk).toHaveBeenCalledWith({
      invoiceId: 'inv-test-1',
      invoiceNumber: 'INV-2026-0042',
      phoneNumber: '0703377395',
      amountKES: 45000,
    });
    expect(res.ResponseCode).toBe('0');
    expect(res.status).toBe('PENDING_PIN_PROMPT');
  });

  it('rejects an STK amount above the invoice balance', async () => {
    await expect(
      service.triggerDarajaStk({
        invoiceId: 'inv-test-1',
        phoneNumber: '0703377395',
        amountKES: 200000,
      }),
    ).rejects.toThrow(/exceeds the invoice balance/);
    expect(mockMpesa.initiateStk).not.toHaveBeenCalled();
  });

  it('recomputes the invoice totals when charges are added, removed or repriced', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({
      id: 'inv-test-1',
      invoiceNumber: 'INV-2026-0042',
      subtotal: 105000,
      discount: 0,
      totalAmountKES: 105000,
      paidAmountKES: 40000,
      balanceKES: 65000,
      notes: 'Source: MANUAL',
    });

    await service.updateInvoice('inv-test-1', {
      items: [
        { description: 'Month 1 - Accommodation and meals', quantity: 1, unitPriceKES: 40000 },
        { description: 'Month 1 - Individual counselling', quantity: 2, unitPriceKES: 10000 },
      ],
      discount: 5000,
    });

    // The old charge line is replaced by the two edited lines.
    expect(mockPrisma.invoiceItem.delete).toHaveBeenCalledWith({ where: { id: 'item-1' } });
    expect(mockPrisma.invoiceItem.create).toHaveBeenCalledTimes(2);
    expect(mockPrisma.invoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-test-1' },
      data: expect.objectContaining({
        subtotal: 60000,
        discount: 5000,
        totalAmountKES: 55000,
        balanceKES: 15000,
        status: 'PARTIALLY_PAID',
      }),
    });
  });

  it('never lets the balance fall below zero when an edited invoice is already settled', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({
      id: 'inv-test-1',
      invoiceNumber: 'INV-2026-0042',
      paidAmountKES: 90000,
      notes: 'Source: MANUAL',
    });

    await service.updateInvoice('inv-test-1', {
      items: [{ description: 'Reduced charge', quantity: 1, unitPriceKES: 50000 }],
    });

    expect(mockPrisma.invoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-test-1' },
      data: expect.objectContaining({ totalAmountKES: 50000, balanceKES: 0, status: 'FULLY_PAID' }),
    });
  });

  it('clamps a discount at the invoice subtotal', async () => {
    await service.updateInvoice('inv-test-1', {
      items: [{ description: 'Single charge', quantity: 1, unitPriceKES: 20000 }],
      discount: 999999,
    });

    expect(mockPrisma.invoice.update).toHaveBeenCalledWith({
      where: { id: 'inv-test-1' },
      data: expect.objectContaining({ subtotal: 20000, discount: 20000, totalAmountKES: 0 }),
    });
  });

  it('refuses to empty an invoice of charge lines', async () => {
    await expect(service.updateInvoice('inv-test-1', { items: [] })).rejects.toThrow(
      /at least one charge line/,
    );
    expect(mockPrisma.invoice.update).not.toHaveBeenCalled();
  });

  it('refuses to edit a voided invoice', async () => {
    mockPrisma.invoice.findUnique.mockResolvedValue({
      id: 'inv-test-1',
      invoiceNumber: 'INV-2026-0042',
      status: 'VOID',
    });

    await expect(
      service.updateInvoice('inv-test-1', {
        items: [{ description: 'Charge', quantity: 1, unitPriceKES: 100 }],
      }),
    ).rejects.toThrow(/voided invoice/);
  });

  it('returns an invoice with its charge lines for the edit form', async () => {
    const invoice = await service.getInvoice('inv-test-1');

    expect(invoice.items).toEqual([
      expect.objectContaining({ id: 'item-1', description: 'Detox', lineTotal: 105000 }),
    ]);
  });

  it('tells the client when a manual invoice is raised', async () => {
    await service.createInvoice({
      patientId: 'patient-1',
      billToName: 'Jane Doe',
      billToPhone: '0703377395',
      items: [{ description: 'Month 1 - Accommodation and meals', quantity: 1, unitPriceKES: 40000 }],
    });

    expect(mockCommunication.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        channel: 'SMS',
        recipient: '0703377395',
        templateKey: 'INVOICE_ISSUED',
        recipientType: 'PATIENT',
        variables: expect.objectContaining({
          patient_name: 'Jane Doe',
          invoice_number: expect.any(String),
          amount_due: expect.stringContaining('40,000'),
        }),
      }),
    );
  });

  it('does not message every active patient from the daily billing run', async () => {
    await service.createInvoice({
      patientId: 'patient-1',
      billToPhone: '0703377395',
      autoGenerated: true,
      items: [{ description: 'Auto charge', quantity: 1, unitPriceKES: 1000 }],
    });

    expect(mockCommunication.sendMessage).not.toHaveBeenCalled();
    expect(mockCommunication.sendWhatsAppDocument).not.toHaveBeenCalled();
  });

  it('raises the invoice even when the SMS announcement fails', async () => {
    mockCommunication.sendMessage.mockRejectedValueOnce(new Error('Ping credits exhausted'));

    const invoice = await service.createInvoice({
      patientId: 'patient-1',
      billToPhone: '0703377395',
      items: [{ description: 'Single charge', quantity: 1, unitPriceKES: 5000 }],
    });

    expect(invoice).toBeTruthy();
    expect(mockPrisma.invoice.create).toHaveBeenCalled();
  });
});
