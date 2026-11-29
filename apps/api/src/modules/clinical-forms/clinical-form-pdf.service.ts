import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';

import { CLINICAL_FORM_NAMES, ClinicalFormType } from './clinical-form-type';
import { ClinicalFormDataDto } from './dto/clinical-form.dto';

const INK = rgb(0.11, 0.16, 0.17);
const WHITE = rgb(1, 1, 1);

interface Placement {
  page?: number;
  x: number;
  y: number;
  width: number;
  size?: number;
  bold?: boolean;
  mask?: boolean;
  /** Extra baselines for wrapped narrative blocks. */
  ys?: number[];
}

interface FormLayout {
  template: string;
  fields: Record<string, Placement>;
}

const OBJECTIVE_ROWS = [
  587, 574, 561, 548, 535, 522, 509, 496, 483, 470, 457, 444, 431, 418, 405, 392,
];
const INTERVENTION_ROWS = [
  297, 284, 271, 258, 245, 232, 219, 206, 193, 180, 167, 154, 141, 128, 115, 102, 89,
];

/** Baselines are measured from the bottom-left of the owner's A4 PDFs. */
const LAYOUTS: Record<ClinicalFormType, FormLayout> = {
  [ClinicalFormType.TREATMENT_DISCHARGE_SUMMARY]: {
    template: 'TREATMENT DISCHARGE SUMMARY.pdf',
    fields: {
      clientName: { x: 120, y: 641.5, width: 160 },
      reportDate: { x: 365, y: 641.5, width: 130 },
      referralSource: { x: 115, y: 616.8, width: 160 },
      dischargeDate: { x: 365, y: 616.8, width: 140 },
      levelOfCare: { x: 145, y: 591.8, width: 130 },
      lengthOfTreatment: { x: 390, y: 591.8, width: 110 },
      initialReason: { x: 36, y: 550, width: 520, ys: [550, 528] },
      reasonsForDischarge: { x: 36, y: 503, width: 520, ys: [503, 481] },
      servicesProvided: { x: 36, y: 429, width: 520, ys: [429, 407] },
      dischargeSummary: { x: 36, y: 354, width: 520, ys: [354, 331, 308, 285, 262, 239] },
      clinicianName: { x: 160, y: 218.4, width: 120 },
      clinicianSignature: { x: 335, y: 218.4, width: 55 },
      clinicianSignatureDate: { x: 420, y: 218.4, width: 100 },
      clientNameConfirmation: { x: 115, y: 168.8, width: 250 },
    },
  },
  [ClinicalFormType.REFERRAL_LETTER]: {
    template: 'REFERRAL LETTER.pdf',
    fields: {
      referralDate: { x: 145, y: 629.5, width: 160 },
      referralSource: { x: 420, y: 629.5, width: 140 },
      referralReason: { x: 36, y: 590, width: 520 },
      escortName: { x: 140, y: 580.6, width: 170 },
      escortPhone: { x: 420, y: 580.6, width: 140 },
      clientName: { x: 165, y: 556.6, width: 140 },
      clientAge: { x: 370, y: 556.6, width: 40 },
      clientGender: { x: 510, y: 556.6, width: 55 },
      nationality: { x: 140, y: 532.1, width: 160 },
      idPassportNumber: { x: 420, y: 532.1, width: 140 },
      clientPhone: { x: 140, y: 508.1, width: 170 },
      nextOfKinName: { x: 165, y: 483.7, width: 140 },
      nextOfKinAge: { x: 370, y: 483.7, width: 40 },
      nextOfKinGender: { x: 510, y: 483.7, width: 55 },
      nextOfKinPhone: { x: 140, y: 459.7, width: 170 },
      contactPerson: { x: 190, y: 435.2, width: 120 },
      relationship: { x: 420, y: 435.2, width: 140 },
      briefHistory: { x: 36, y: 390, width: 520, ys: [390, 368, 346] },
      problemAreas: { x: 36, y: 317, width: 520, ys: [317, 295, 273] },
      progressMade: { x: 36, y: 250, width: 520 },
      stuckPoints: { x: 36, y: 220, width: 520 },
      prognosis: { x: 36, y: 178, width: 520 },
      familyInvolvement: { x: 36, y: 157, width: 520 },
      plan: { x: 36, y: 123, width: 520, ys: [123, 101, 79] },
      reporterName: { x: 160, y: 71.6, width: 200 },
      reporterDesignation: { x: 130, y: 47.6, width: 220 },
    },
  },
  [ClinicalFormType.INVOLUNTARY_ADMISSION]: {
    template: 'INVOLUNTARY ADMISSION FORM.pdf',
    fields: {
      applicantName: { x: 55, y: 594.8, width: 150 },
      applicantAddress: { x: 220, y: 594.8, width: 180 },
      clientName: { x: 95, y: 556.3, width: 270 },
      relatedPerson: { x: 300, y: 532.1, width: 200 },
      relationshipDetails: { x: 54, y: 517.9, width: 450 },
      noRelativeName: { x: 36, y: 430.9, width: 500 },
      circumstances: { x: 36, y: 368.3, width: 520, ys: [368.3, 353.9, 339.7] },
      recommendedClient: { x: 100, y: 291.3, width: 310 },
      referringDoctor: { x: 90, y: 267.1, width: 290 },
      applicantSignature: { x: 100, y: 242.9, width: 360 },
      decision: { page: 1, x: 170, y: 669.4, width: 320 },
      admittingOfficer: { page: 1, x: 270, y: 647, width: 270 },
      objectives: { page: 1, x: 61, y: 587, width: 250, size: 7, ys: OBJECTIVE_ROWS },
      resourcesRequired: { page: 1, x: 324, y: 587, width: 90, size: 7, ys: OBJECTIVE_ROWS },
      objectivesWhen: { page: 1, x: 419, y: 587, width: 75, size: 7, ys: OBJECTIVE_ROWS },
      objectivesWhere: { page: 1, x: 510, y: 587, width: 55, size: 7, ys: OBJECTIVE_ROWS },
      objectivesClientComments: { page: 1, x: 120, y: 370.5, width: 290, size: 8 },
      objectivesClientSignature: { page: 1, x: 450, y: 370.5, width: 80, size: 8 },
      clinicalInterventions: {
        page: 1,
        x: 61,
        y: 297,
        width: 250,
        size: 7,
        ys: INTERVENTION_ROWS,
      },
      interventionResources: { page: 1, x: 324, y: 297, width: 90, size: 7, ys: INTERVENTION_ROWS },
      interventionWhen: { page: 1, x: 419, y: 297, width: 75, size: 7, ys: INTERVENTION_ROWS },
      interventionWhere: { page: 1, x: 510, y: 297, width: 55, size: 7, ys: INTERVENTION_ROWS },
      interventionClientComments: { page: 1, x: 160, y: 69.4, width: 250, size: 8 },
      interventionClientSignature: { page: 1, x: 450, y: 69.4, width: 80, size: 8 },
    },
  },
  [ClinicalFormType.DISCHARGE_CLEARANCE]: {
    template: 'CLIENTS DISCHARGE CLEARANCE FORM.pdf',
    fields: {
      sponsorName: { x: 150, y: 619, width: 360 },
      clientName: { x: 145, y: 594.8, width: 350 },
      clearanceDate: { x: 330, y: 570.5, width: 150 },
      treatmentBalance: { x: 180, y: 459.3, width: 130 },
      medicationBalance: { x: 180, y: 435.1, width: 130 },
      doctorBalance: { x: 180, y: 410.9, width: 130 },
      otherBalance: { x: 180, y: 386.7, width: 130 },
      receiverName: { x: 190, y: 313.9, width: 200 },
      receiverSignature: { x: 430, y: 313.9, width: 90 },
      companySeal: { x: 140, y: 265.5, width: 200 },
    },
  },
  [ClinicalFormType.CLIENT_CONSENT]: {
    template: 'CLIENTS CONSENT FORM.pdf',
    fields: {
      clientName: { x: 50, y: 667.5, width: 400 },
      clientSignature: { x: 80, y: 511.9, width: 260 },
      clientSignatureDate: { x: 400, y: 511.9, width: 120 },
      sponsorSignature: { x: 150, y: 463.5, width: 190 },
      sponsorSignatureDate: { x: 400, y: 463.5, width: 120 },
      counsellorSignature: { x: 145, y: 414.9, width: 195 },
      counsellorSignatureDate: { x: 400, y: 414.9, width: 120 },
    },
  },
  [ClinicalFormType.AUTHORIZATION_TO_RELEASE_INFORMATION]: {
    template: 'AUTHORIZATION TO RELEASE INFORMATION.pdf',
    fields: {
      clientName: { x: 65, y: 667.5, width: 400 },
      recipients: { x: 36, y: 590.5, width: 520, ys: [590.5, 566.3, 542.1] },
      informationTypes: { x: 36, y: 493.5, width: 520, ys: [493.5, 469.3, 445.1] },
      disclosurePurpose: { x: 36, y: 396.7, width: 520, ys: [396.7, 372.5, 348.3] },
      expiryDate: { x: 140, y: 275.5, width: 100 },
      expiryEvent: { x: 115, y: 251.3, width: 420 },
      expiryCondition: { x: 115, y: 227.1, width: 420 },
      witnessName: { x: 160, y: 178.4, width: 190 },
      witnessDate: { x: 400, y: 178.4, width: 120 },
      clientSignature: { x: 180, y: 154.2, width: 170 },
      clientSignatureDate: { x: 400, y: 154.2, width: 120 },
    },
  },
  [ClinicalFormType.AFTERCARE_AGREEMENT]: {
    template: 'AFTERCARE AGREEMENT.pdf',
    fields: {
      clientName: { x: 55, y: 669.4, width: 330 },
      aftercareDischargeDate: { x: 100, y: 657, width: 180 },
      aftercareClientSignature: { x: 160, y: 244.7, width: 120 },
      aftercareClientSignatureDate: { x: 340, y: 244.7, width: 190 },
      aftercareSponsorName: { x: 250, y: 199.8, width: 270 },
      aftercareSponsorSignature: { x: 110, y: 177.4, width: 190 },
      aftercareSponsorSignatureDate: { x: 340, y: 177.4, width: 140 },
      coordinatorName: { x: 275, y: 132.8, width: 240 },
      coordinatorSignature: { x: 110, y: 110.4, width: 190 },
      coordinatorSignatureDate: { x: 340, y: 110.4, width: 140 },
      counsellorName: { x: 220, y: 65.6, width: 270 },
      aftercareCounsellorSignature: { x: 100, y: 43.2, width: 130 },
      aftercareCounsellorSignatureDate: { x: 280, y: 43.2, width: 180 },
    },
  },
};

/**
 * Fills the owner's original PDF stationery with staff-captured answers. If a
 * template is unavailable, a plain structured PDF is generated instead so a
 * completed form is never lost.
 */
@Injectable()
export class ClinicalFormPdfService {
  private readonly logger = new Logger(ClinicalFormPdfService.name);

  private templateBytes(template: string): Uint8Array | null {
    const candidates = [
      path.join(process.cwd(), 'apps', 'api', 'assets', 'forms', template),
      path.join(process.cwd(), 'assets', 'forms', template),
      path.join(__dirname, '..', '..', '..', 'assets', 'forms', template),
      path.join(__dirname, '..', '..', 'assets', 'forms', template),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) return fs.readFileSync(file);
    }
    this.logger.warn(`Clinical form template ${template} not found; using plain PDF.`);
    return null;
  }

  private clean(input?: unknown, preserveLines = false): string {
    let value = String(input ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E\n]/g, '');
    if (preserveLines) {
      value = value
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
    } else {
      value = value.replace(/\s+/g, ' ').trim();
    }
    return value;
  }

  private value(source: ClinicalFormDataDto | undefined, key: string, preserveLines = false): string {
    return this.clean((source as any)?.[key], preserveLines);
  }

  private fit(content: string, font: PDFFont, size: number, width: number): string {
    if (!content) return '';
    if (font.widthOfTextAtSize(content, size) <= width) return content;
    let value = content;
    while (value.length > 3 && font.widthOfTextAtSize(`${value}...`, size) > width) {
      value = value.slice(0, -1);
    }
    return `${value}...`;
  }

  private wrapLines(content: string, font: PDFFont, size: number, width: number): string[] {
    const result: string[] = [];
    for (const paragraph of content.split('\n').filter(Boolean)) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && font.widthOfTextAtSize(candidate, size) > width) {
          result.push(this.fit(line, font, size, width));
          line = word;
        } else {
          line = candidate;
        }
      }
      if (line) result.push(this.fit(line, font, size, width));
    }
    return result;
  }

  private drawPlacement(
    page: PDFPage,
    font: PDFFont,
    content: string,
    placement: Placement,
  ) {
    if (!content) return;
    const size = placement.size ?? 9;
    const baselines = placement.ys && placement.ys.length ? placement.ys : [placement.y];
    const lines = placement.ys
      ? this.wrapLines(content, font, size, placement.width)
      : [this.fit(content, font, size, placement.width)];

    lines.slice(0, baselines.length).forEach((line, index) => {
      if (!line) return;
      if (placement.mask !== false) {
        page.drawRectangle({
          x: placement.x - 1,
          y: baselines[index] - 2,
          width: placement.width + 2,
          height: size + 4,
          color: WHITE,
          opacity: 1,
        });
      }
      page.drawText(line, {
        x: placement.x,
        y: baselines[index],
        size,
        font,
        color: INK,
      });
    });
  }

  private async fallbackDocument(formType: ClinicalFormType, fields: ClinicalFormDataDto) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const entries = Object.entries(fields)
      .filter(([, value]) => value !== undefined && value !== null && String(value).trim())
      .map(([key, value]) => [key, String(value)] as const);
    const perPage = 30;
    const chunks: Array<Array<readonly [string, string]>> = [];
    for (let i = 0; i < entries.length; i += perPage) chunks.push(entries.slice(i, i + perPage));
    if (chunks.length === 0) chunks.push([]);

    chunks.forEach((chunk, pageIndex) => {
      const page = doc.addPage([595.4, 841.6]);
      page.drawText(CLINICAL_FORM_NAMES[formType], {
        x: 36,
        y: 800,
        size: 13,
        font: bold,
        color: INK,
      });
      page.drawText(`Page ${pageIndex + 1} of ${chunks.length}`, {
        x: 36,
        y: 782,
        size: 8,
        font,
        color: INK,
      });
      chunk.forEach(([key, value], index) => {
        const y = 756 - index * 24;
        page.drawText(`${key}:`, { x: 36, y, size: 8, font: bold, color: INK });
        page.drawText(this.fit(value, font, 8, 330), { x: 190, y, size: 8, font, color: INK });
      });
    });
    return doc;
  }

  async generate(data: {
    formType: ClinicalFormType;
    fields: ClinicalFormDataDto;
  }): Promise<{ bytes: Uint8Array; fileName: string }> {
    const { formType } = data;
    const layout = LAYOUTS[formType];
    const template = this.templateBytes(layout.template);
    const fileName = `Calyvia-${CLINICAL_FORM_NAMES[formType].replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;

    if (!template) {
      const doc = await this.fallbackDocument(formType, data.fields);
      return { bytes: await doc.save(), fileName };
    }

    const doc = await PDFDocument.load(template);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);

    for (const [key, placement] of Object.entries(layout.fields)) {
      const page = doc.getPage(placement.page ?? 0);
      const content = this.value(data.fields, key, Boolean(placement.ys));
      const activeFont = placement.bold ? bold : font;
      this.drawPlacement(page, activeFont, content, placement);
    }

    return { bytes: await doc.save(), fileName };
  }
}
