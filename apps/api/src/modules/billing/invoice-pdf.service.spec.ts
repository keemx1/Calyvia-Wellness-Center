import { PDFDocument, PDFPage } from 'pdf-lib';
import { InvoicePdfService } from './invoice-pdf.service';

describe('InvoicePdfService', () => {
  const service = new InvoicePdfService();

  it('produces a real PDF on the Calyvia letterhead', async () => {
    const result = await service.generate({
      invoice: {
        invoiceNumber: 'INV-2026-0042',
        issueDate: new Date('2026-11-26T09:00:00Z'),
        dueDate: new Date('2026-12-03T09:00:00Z'),
        status: 'ISSUED',
        subtotal: 117000,
        discount: 0,
        totalAmountKES: 117000,
        paidAmountKES: 0,
        balanceKES: 117000,
        notes: 'Bill to: Jane Doe | Phone: 0703377395 | Source: MANUAL',
      },
      items: [
        { description: 'Detox', quantity: 7, unitPriceKES: 15000, lineTotal: 105000 },
        { description: 'Assessment', quantity: 1, unitPriceKES: 12000, lineTotal: 12000 },
      ],
      payments: [],
      patient: null,
    });

    const header = Buffer.from(result.bytes.slice(0, 5)).toString('ascii');
    expect(header).toBe('%PDF-');
    expect(result.bytes.byteLength).toBeGreaterThan(1000);
    expect(result.fileName).toBe('Calyvia-INV-2026-0042.pdf');

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(612, 0);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(792, 0);
  });

  it('falls back to a plain page when the letterhead asset is absent', async () => {
    const spy = jest
      .spyOn(service as any, 'letterheadBytes')
      .mockReturnValue(null);
    try {
      const result = await service.generate({
        invoice: { invoiceNumber: 'INV-TEST' },
        items: [],
        payments: [],
      });
      expect(Buffer.from(result.bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    } finally {
      spy.mockRestore();
    }
  });

  it('survives characters the standard font cannot encode', async () => {
    // Standard Helvetica is drawn with WinAnsi, which cannot carry a word
    // joiner or a narrow space. pdf-lib refuses the whole document over one
    // such character, so a name or a note typed with one must not stop an
    // invoice being issued.
    const result = await service.generate({
      invoice: {
        invoiceNumber: 'INV-2026-0042',
        issueDate: new Date('2026-11-26T09:00:00Z'),
        notes: 'Bill to: Jane\u2060 Doe\u202F | Bank: Equity \u2014 Bank | Payment code: INV-001',
      },
      items: [{ description: 'Care \u2013 month 1', quantity: 1, unitPriceKES: 1000, lineTotal: 1000 }],
      payments: [],
    });

    expect(Buffer.from(result.bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
  });

  it('prints the fixed paybill and the account number on an M-Pesa bill', async () => {
    const drawn: string[] = [];
    const drawText = PDFPage.prototype.drawText;
    const spy = jest
      .spyOn(PDFPage.prototype as any, 'drawText')
      .mockImplementation(function (this: any, text: string, options: any) {
        drawn.push(String(text));
        return drawText.call(this, text, options);
      });

    try {
      await service.generate({
        invoice: {
          invoiceNumber: 'INV-2026-0042',
          issueDate: new Date('2026-11-26T09:00:00Z'),
          // The notes carry a paybill typed in an earlier version. It must
          // never reach the page.
          notes: 'Bill to: Jane Doe | Payment code: INV-001 | M-Pesa Paybill: 247247',
        },
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000, lineTotal: 1000 }],
        payments: [],
      });
    } finally {
      spy.mockRestore();
    }

    // The part of an invoice a payer acts on has to be on the invoice itself.
    // A bill that does not say where to pay is a bill that does not get paid,
    // and a bill that quotes the wrong paybill sends the money elsewhere.
    const printed = drawn.join('\n');
    expect(printed).toContain('M-Pesa Paybill 1492106');
    expect(printed).toContain('Account number: INV-001');
    expect(printed).not.toContain('247247');
  });

  it('prints only the bank details on a bill the payer settles by bank', async () => {
    const drawn: string[] = [];
    const drawText = PDFPage.prototype.drawText;
    const spy = jest
      .spyOn(PDFPage.prototype as any, 'drawText')
      .mockImplementation(function (this: any, text: string, options: any) {
        drawn.push(String(text));
        return drawText.call(this, text, options);
      });

    try {
      await service.generate({
        invoice: {
          invoiceNumber: 'INV-2026-0042',
          issueDate: new Date('2026-11-26T09:00:00Z'),
          notes:
            'Bill to: Jane Doe | Payment code: INV-001 | Bank: Equity Bank | Bank account: 0100 222 333',
        },
        items: [{ description: 'Care', quantity: 1, unitPriceKES: 1000, lineTotal: 1000 }],
        payments: [],
      });
    } finally {
      spy.mockRestore();
    }

    // Only the chosen channel is printed. Two sets of instructions on one bill
    // leave the payer to pick between them.
    const printed = drawn.join('\n');
    expect(printed).toContain('Bank: Equity Bank');
    expect(printed).toContain('Bank account: 0100 222 333');
    expect(printed).toContain('Reference: INV-001');
    expect(printed).not.toContain('M-Pesa Paybill');
  });
});
