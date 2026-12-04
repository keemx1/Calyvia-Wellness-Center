import { PDFDocument } from 'pdf-lib';

import { ClinicalFormPdfService } from './clinical-form-pdf.service';
import { CLINICAL_FORM_TYPES, ClinicalFormType } from './clinical-form-type';

const SIGNATURE = {
  signerName: 'Amina Otieno',
  signedAt: '02 Dec 2026',
  dataUrl:
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
};

describe('ClinicalFormPdfService', () => {
  const service = new ClinicalFormPdfService();

  const expectHeader = (bytes: Uint8Array) => {
    expect(Buffer.from(bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(1000);
  };

  it('offers exactly the current clinical forms', () => {
    expect([...CLINICAL_FORM_TYPES].sort()).toEqual([
      'BIO_PSYCHOSOCIAL_INTAKE',
      'COUNSELLING_CONSENT',
      'COUNSELLING_SESSION_PLAN',
      'PSYCHIATRIC_ASSESSMENT',
      'SOAP_NOTES',
    ]);
  });

  it('fills the bio psychosocial intake on all five pages', async () => {
    const result = await service.generate({
      formType: ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE,
      fields: {
        clientName: 'Amina Otieno',
        intakeDate: '02 Dec 2026',
        dateOfBirth: '14 Mar 1992',
        age: '34',
        gender: 'Female',
        maritalStatus: 'Married',
        phone: '0712 345 678',
        referralSource: 'Family physician',
        blackouts: 'Twice in the last year',
        mentalHealthExpound: 'Previous depressive episode treated in 2021.',
        drug1Drug: 'Alcohol',
        drug1Freq: 'Daily',
        drug1LastUsed: 'Nov 2026',
        fatherAlive: 'Yes',
        needsAssessment:
          'Client presents with recurring alcohol use and reports blackouts.\nEngaged, insightful and motivated to complete the programme.',
        treatmentRecommendations: 'Twice-weekly individual counselling plus family sessions.',
        counsellorName: 'Grace Wanjiku',
        counsellorDate: '02 Dec 2026',
        counsellorSignature: SIGNATURE,
      },
      audit: { userId: 'staff-1', patientId: 'patient-1' },
    });

    expectHeader(result.bytes);
    expect(result.fileName).toContain('Calyvia-');

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(5);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.4, 1);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.6, 1);
    expect(pdf.getSubject()).toContain('patient patient-1');
    expect(pdf.getSubject()).toContain('recorded by staff-1');
    expect(pdf.getKeywords()).toContain('BIO_PSYCHOSOCIAL_INTAKE');
  });

  it('renders the counselling consent form with both signature blocks', async () => {
    const result = await service.generate({
      formType: ClinicalFormType.COUNSELLING_CONSENT,
      fields: {
        counsellorName: 'Grace Wanjiku',
        institution: 'Calyvia Wellness Center',
        clientName: 'Amina Otieno',
        consentDate: '02 Dec 2026',
        clientSignDate: '02 Dec 2026',
        clientSignature: SIGNATURE,
        counsellorSignature: SIGNATURE,
      },
    });

    expectHeader(result.bytes);

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.4, 1);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.6, 1);
  });

  it('clones one SOAP page per weekly session', async () => {
    const session = (sessionNo: string, date: string) => ({
      sessionNo,
      date,
      time: '10:00',
      duration: '50 min',
      subjective: 'Reports a settled week with one craving episode on Tuesday.',
      objective: 'Alert, oriented, affect congruent. Sleep improved.',
      assessment: 'Progressing well against the treatment plan.',
      plan: 'Continue weekly sessions; review coping cards.',
      counsellorName: 'Grace Wanjiku',
      counsellorSignature: SIGNATURE,
      nextSession: '09 Dec 2026',
      nextSessionTime: '10:00',
    });

    const one = await service.generate({
      formType: ClinicalFormType.SOAP_NOTES,
      fields: { serviceUserCode: 'CW-0042', sessions: [session('1', '02 Dec 2026')] },
    });
    const onePdf = await PDFDocument.load(one.bytes);
    expect(onePdf.getPageCount()).toBe(1);
    expect(onePdf.getPage(0).getWidth()).toBeCloseTo(595.3, 1);
    expect(onePdf.getPage(0).getHeight()).toBeCloseTo(841.7, 1);

    const many = await service.generate({
      formType: ClinicalFormType.SOAP_NOTES,
      fields: {
        serviceUserCode: 'CW-0042',
        sessions: [
          session('1', '02 Dec 2026'),
          session('2', '09 Dec 2026'),
          session('3', '16 Dec 2026'),
        ],
      },
    });
    expectHeader(many.bytes);

    const manyPdf = await PDFDocument.load(many.bytes);
    expect(manyPdf.getPageCount()).toBe(3);
    for (let index = 0; index < 3; index += 1) {
      expect(manyPdf.getPage(index).getWidth()).toBeCloseTo(595.3, 1);
      expect(manyPdf.getPage(index).getHeight()).toBeCloseTo(841.7, 1);
    }
  });

  it('renders the counselling session plan as one landscape page', async () => {
    const result = await service.generate({
      formType: ClinicalFormType.COUNSELLING_SESSION_PLAN,
      fields: {
        clientName: 'Amina Otieno',
        admissionDate: '2026-11-02',
        counsellorName: 'Grace Wanjiku',
        notes: 'Client engaged well across all domains in the opening weeks.',
        clientSignature: SIGNATURE,
        weeks: [
          { weekNo: 1, dateFrom: '02 Dec', dateTo: '08 Dec', personal: 'tick', psychiatric: 'x', spiritual: '', family: 'tick', others: '' },
          { weekNo: 2, dateFrom: '09 Dec', dateTo: '15 Dec', personal: 'tick', psychiatric: 'tick', spiritual: 'tick', family: '', others: 'x' },
          { weekNo: 3, dateFrom: '16 Dec', dateTo: '22 Dec', personal: '', psychiatric: '', spiritual: '', family: '', others: '' },
        ],
      },
    });

    expectHeader(result.bytes);

    const pdf = await PDFDocument.load(result.bytes);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).getWidth()).toBeCloseTo(841.7, 1);
    expect(pdf.getPage(0).getHeight()).toBeCloseTo(595.3, 1);
  });

  it('still produces a readable PDF when every answer is blank', async () => {
    for (const formType of CLINICAL_FORM_TYPES) {
      const result = await service.generate({ formType, fields: {} });
      expectHeader(result.bytes);
      const pdf = await PDFDocument.load(result.bytes);
      expect(pdf.getPageCount()).toBeGreaterThan(0);
    }
  });
});
