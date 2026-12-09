import { decodePDFRawStream, PDFDocument } from 'pdf-lib';

import { ProgrammeAdmissionPdfService } from './programme-admission-pdf.service';
import { ProgrammeFormType } from './programme-form-type';

const overlayContent = (pdf: PDFDocument, pageIndex: number): string => {
  const contents = (pdf.getPage(pageIndex).node as any).Contents();
  const refs = Array.isArray(contents)
    ? contents
    : contents.asArray
      ? contents.asArray()
      : [contents];
  const stream = (pdf as any).context.lookup(refs[refs.length - 1]);
  return Buffer.from(decodePDFRawStream(stream).decode()).toString('latin1');
};

/** pdf-lib writes most text as hex strings; decode them for readable assertions. */
const overlayText = (pdf: PDFDocument, pageIndex: number): string =>
  overlayContent(pdf, pageIndex).replace(/<([0-9A-Fa-f]+)>\s*Tj/g, (_, hex: string) =>
    Buffer.from(hex, 'hex').toString('latin1'),
  );

const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==';

describe('ProgrammeAdmissionPdfService', () => {
  it('fills the owner voluntary admission PDF and keeps its A4 page', async () => {
    const service = new ProgrammeAdmissionPdfService();
    const result = await service.generate({
      formType: ProgrammeFormType.VOLUNTARY_ADMISSION,
      fields: {
        applicantName: 'Amina Otieno',
        applicantAddress: 'Ruiru, Kiambu',
        decision: 'ADMITTED',
      },
      signatures: {
        applicant: { signerName: 'Amina Otieno', signedAt: '30/11/2026', dataUrl: TINY_PNG },
        admittingOfficer: { signerName: 'Jane Kamau', signedAt: '30/11/2026' },
      },
    });

    expect(Buffer.from(result.bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    expect(result.fileName).toBe('Calyvia-Rehab-Application-for-Voluntary-Admission.pdf');

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.4, 0);

    const overlay = overlayText(pdf, 0);
    expect(overlay).toContain('1 0 0 1 36 528.9 Tm');
    expect(overlay).toContain('Amina Otieno');
    expect(overlay).toContain('Jane Kamau');
  });

  it('writes the three monthly instalments onto the payment agreement', async () => {
    const service = new ProgrammeAdmissionPdfService();
    const result = await service.generate({
      formType: ProgrammeFormType.PAYMENT_AGREEMENT,
      fields: {
        patientName: 'Amina Otieno',
        sponsorName: 'Mary Otieno',
        totalAmount: '260,000',
        firstInstalment: '100,000',
        secondInstalment: '80,000',
        secondDate: '30/12/2026',
        thirdInstalment: '80,000',
        thirdDate: '30/01/2027',
      },
    });

    const pdf = await PDFDocument.load(result.bytes);
    const overlay = overlayText(pdf, 0);
    expect(overlay).toContain('1 0 0 1 210 548.9 Tm');
    expect(overlay).toContain('100,000');
    expect(overlay).toContain('80,000');
    expect(overlay).not.toContain('one time');
  });

  it('prints the fixed M-Pesa paybill on the payment agreement', async () => {
    const service = new ProgrammeAdmissionPdfService();
    const result = await service.generate({
      formType: ProgrammeFormType.PAYMENT_AGREEMENT,
      fields: {
        patientName: 'Amina Otieno',
        paymentMethod: 'MPESA',
        totalAmount: '260,000',
      },
    });

    const pdf = await PDFDocument.load(result.bytes);
    const overlay = overlayText(pdf, 0);
    // The paybill is registered once and never changes, so the agreement and
    // the invoice quote exactly the same number without anyone typing it.
    expect(overlay).toContain('1492106');
  });

  it('prints the bank details typed at registration on the payment agreement', async () => {
    const service = new ProgrammeAdmissionPdfService();
    const result = await service.generate({
      formType: ProgrammeFormType.PAYMENT_AGREEMENT,
      fields: {
        patientName: 'Amina Otieno',
        paymentMethod: 'BANK',
        bankName: 'Equity Bank',
        bankAccountNumber: '0100 222 333',
        totalAmount: '260,000',
      },
    });

    const pdf = await PDFDocument.load(result.bytes);
    const overlay = overlayText(pdf, 0);
    // A payer who chose bank typed the account to pay into, and the agreement
    // has to say what was typed.
    expect(overlay).toContain('Equity Bank');
    expect(overlay).toContain('0100 222 333');
  });

  it('places the rules acknowledgement on the final page of the five-page document', async () => {
    const service = new ProgrammeAdmissionPdfService();
    const result = await service.generate({
      formType: ProgrammeFormType.RULES_AND_REGULATIONS,
      fields: { clientName: 'Amina Otieno', date: '30/11/2026' },
      signatures: { client: { signerName: 'Amina Otieno', signedAt: '30/11/2026' } },
    });

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(5);
    const overlay = overlayText(pdf, 4);
    expect(overlay).toContain('1 0 0 1 36 175.8 Tm');
    expect(overlay).toContain('Amina Otieno');
  });

  it('writes surrender list items on their printed rows', async () => {
    const service = new ProgrammeAdmissionPdfService();
    const result = await service.generate({
      formType: ProgrammeFormType.CLIENT_SURRENDER_LIST,
      fields: {
        clientName: 'Amina Otieno',
        surrenderItems: [
          { item: 'Mobile phone', date: '30/11/2026' },
          { item: 'Wallet', date: '30/11/2026' },
        ],
      },
    });

    const pdf = await PDFDocument.load(result.bytes);
    const overlay = overlayText(pdf, 0);
    expect(overlay).toContain('Mobile phone');
    expect(overlay).toContain('Wallet');
  });
});
