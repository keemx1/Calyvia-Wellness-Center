import { PDFDocument } from 'pdf-lib';

import { ClinicalFormPdfService } from './clinical-form-pdf.service';
import { CLINICAL_FORM_TYPES } from './clinical-form-type';

describe('ClinicalFormPdfService', () => {
  const service = new ClinicalFormPdfService();

  it('fills every owner template and preserves its page count', async () => {
    const expectedPages: Record<string, number> = {
      TREATMENT_DISCHARGE_SUMMARY: 1,
      REFERRAL_LETTER: 2,
      INVOLUNTARY_ADMISSION: 2,
      DISCHARGE_CLEARANCE: 1,
      CLIENT_CONSENT: 1,
      AUTHORIZATION_TO_RELEASE_INFORMATION: 1,
      AFTERCARE_AGREEMENT: 1,
    };

    for (const formType of CLINICAL_FORM_TYPES) {
      const result = await service.generate({
        formType,
        fields: {
          clientName: 'Amina Otieno',
          clientPhone: '0712345678',
          clientAge: '34',
          reportDate: '29 Nov 2026',
          dischargeDate: '29 Nov 2026',
          dischargeSummary: 'Completed the three-month rehabilitation programme.',
          objectives: 'Attend daily group therapy\nComplete family sessions',
          clinicalInterventions: 'CBT session\nRelapse prevention review',
          recipients: ' referring hospital; family physician',
          informationTypes: 'Discharge summary and treatment progress',
          disclosurePurpose: 'Continuity of care',
          aftercareDischargeDate: '29 Nov 2026',
        },
      });

      const header = Buffer.from(result.bytes.slice(0, 5)).toString('ascii');
      expect(header).toBe('%PDF-');
      expect(result.bytes.byteLength).toBeGreaterThan(1000);
      expect(result.fileName).toContain('Calyvia-');

      const pdf = await PDFDocument.load(result.bytes);
      expect(pdf.getPageCount()).toBe(expectedPages[formType]);
      expect(pdf.getPage(0).getWidth()).toBeCloseTo(595.4, 0);
      expect(pdf.getPage(0).getHeight()).toBeCloseTo(841.6, 0);
    }
  });
});
