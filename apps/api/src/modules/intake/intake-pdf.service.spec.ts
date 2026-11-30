import { decodePDFRawStream, PDFDocument } from 'pdf-lib';
import { IntakePdfService } from './intake-pdf.service';

/** Last content stream on a page is the overlay written by IntakePdfService. */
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

describe('IntakePdfService', () => {
  it('fills the owner intake form template and keeps both A4 pages', async () => {
    const service = new IntakePdfService();
    const result = await service.generate({
      fields: {
        admissionDate: '29 Nov 2026',
        admissionTime: '09:30',
        referredBy: 'Dr. Jane Kamau',
        firstName: 'Amina',
        lastName: 'Otieno',
        admissionNumber: 'ADM-2026-0042',
        programMode: 'INPATIENT',
        drugsOfChoice: 'Alcohol, cannabis',
        generalHealthHistory: 'Generally well; no chronic illness reported.',
        emergencyContact1Name: 'Mary Otieno',
        emergencyContact1Phone: '0700000001',
        patientFullName: 'Amina Otieno',
      },
      patient: { phone: '0712345678', email: 'amina@example.com' },
      admission: { admissionNumber: 'ADM-2026-0042', admissionDate: '2026-11-29T09:30:00Z' },
    });

    const header = Buffer.from(result.bytes.slice(0, 5)).toString('ascii');
    expect(header).toBe('%PDF-');
    expect(result.bytes.byteLength).toBeGreaterThan(1000);
    expect(result.fileName).toBe('Calyvia-Admission-Intake-ADM-2026-0042.pdf');

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.4, 0);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.6, 0);
  });

  it('writes answers above the printed dotted lines without masking them', async () => {
    const service = new IntakePdfService();
    const result = await service.generate({
      fields: { firstName: 'Amina', lastName: 'Otieno' },
    });

    const pdf = await PDFDocument.load(result.bytes);
    const overlay = overlayContent(pdf, 0);

    // First Name line baseline is 490.3; Admission Date line baseline is 669.4.
    expect(overlay).toContain('1 0 0 1 125 500.3 Tm');
    expect(overlay).toContain('1 0 0 1 448.9 500.3 Tm');
    // No white rectangles: the owner's dotted stationery remains visible.
    expect(overlay).not.toMatch(/\bre\b/);
  });
});
