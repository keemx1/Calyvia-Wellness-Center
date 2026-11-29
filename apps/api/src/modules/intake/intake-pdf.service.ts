import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PDFDocument, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib';

import { AdmissionIntakeFormDto } from './dto/intake-form.dto';

const INK = rgb(0.11, 0.16, 0.17);
const WHITE = rgb(1, 1, 1);

interface Placement {
  page: 0 | 1;
  x: number;
  y: number;
  width: number;
  size?: number;
  bold?: boolean;
  mask?: boolean;
}

interface MultiPlacement {
  page: 0 | 1;
  segments: Array<{ x: number; y: number; width: number }>;
  size?: number;
  bold?: boolean;
}

/** Coordinates are baselines measured from the bottom-left of the owner's A4 form. */
const FIELDS: Record<string, Placement> = {
  admissionDate: { page: 0, x: 150, y: 669.4, width: 105 },
  admissionTime: { page: 0, x: 390, y: 669.4, width: 135 },
  referredBy: { page: 0, x: 242.5, y: 647, width: 280 },
  referralPhone: { page: 0, x: 145, y: 624.5, width: 75 },
  referralEmail: { page: 0, x: 330, y: 624.5, width: 210 },
  causeOfAdmission: { page: 0, x: 231.9, y: 602.1, width: 290 },

  admissionNumber: { page: 0, x: 105, y: 512.7, width: 105 },
  clientSurname: { page: 0, x: 430.6, y: 512.7, width: 130 },
  firstName: { page: 0, x: 125, y: 490.3, width: 120 },
  lastName: { page: 0, x: 448.9, y: 490.3, width: 110 },
  age: { page: 0, x: 95, y: 467.9, width: 85 },
  gender: { page: 0, x: 300, y: 467.9, width: 210 },
  nationality: { page: 0, x: 150, y: 433.1, width: 120 },
  placeOfBirth: { page: 0, x: 325, y: 433.1, width: 145 },
  orderOfBirth: { page: 0, x: 490, y: 433.1, width: 70 },
  idPassportNumber: { page: 0, x: 165, y: 410.9, width: 220 },
  currentResidence: { page: 0, x: 455.1, y: 410.9, width: 105 },
  postalAddress: { page: 0, x: 145, y: 388.5, width: 62 },
  postalCode: { page: 0, x: 280, y: 388.5, width: 145 },
  cellPhone: { page: 0, x: 112, y: 366.1, width: 55 },
  email: { page: 0, x: 220, y: 366.1, width: 310 },
  maritalStatus: { page: 0, x: 150, y: 343.7, width: 55 },
  numberOfChildren: { page: 0, x: 330, y: 343.7, width: 160 },
  languageSpoken: { page: 0, x: 165, y: 321.3, width: 175 },
  educationLevel: { page: 0, x: 491.1, y: 321.3, width: 70 },

  nextOfKinName: { page: 0, x: 308.7, y: 298.9, width: 245 },
  nextOfKinRelationship: { page: 0, x: 245, y: 276.5, width: 135 },
  nextOfKinPhone: { page: 0, x: 491.1, y: 276.5, width: 70 },
  nextOfKinAddress: { page: 0, x: 150, y: 254.1, width: 65 },
  nextOfKinEmail: { page: 0, x: 260, y: 254.1, width: 275 },

  drugsOfChoice: { page: 0, x: 212.7, y: 164.7, width: 330 },
  onsetOfUse: { page: 0, x: 150, y: 142.2, width: 145 },
  frequencyOfUse: { page: 0, x: 489.1, y: 142.2, width: 75 },
  mentalStatusMood: { page: 0, x: 308.5, y: 119.8, width: 235 },
  sleepPattern: { page: 0, x: 150, y: 97.4, width: 70 },
  violentBehavior: { page: 0, x: 365, y: 97.4, width: 165 },
  allergies: { page: 0, x: 323.3, y: 75, width: 220 },
  currentMedication: { page: 0, x: 266.1, y: 52.8, width: 280 },

  everSuicidal: { page: 1, x: 270, y: 490.3, width: 40, mask: false },
  suicideAttemptHistory: { page: 1, x: 457.9, y: 490.3, width: 100 },
  familyMentalIllness: { page: 1, x: 297.5, y: 467.9, width: 245 },
  familyAddictions: { page: 1, x: 261.5, y: 445.5, width: 280 },
  familySuicideHomicide: { page: 1, x: 325.1, y: 423.1, width: 215 },

  everArrested: { page: 1, x: 470, y: 378.5, width: 65, mask: false },
  arrestDetails: { page: 1, x: 405.3, y: 356.1, width: 155 },
  arrestReason: { page: 1, x: 133.4, y: 333.7, width: 405 },
  currentLegalUndertaking: { page: 1, x: 470, y: 311.3, width: 65, mask: false },
  legalDetails: { page: 1, x: 176.8, y: 288.9, width: 360 },
  otherObservations: { page: 1, x: 36, y: 256, width: 520, size: 8 },

  emergencyContact1Name: { page: 1, x: 120, y: 221.8, width: 180 },
  emergencyContact1Phone: { page: 1, x: 370, y: 221.8, width: 170 },
  emergencyContact2Name: { page: 1, x: 120, y: 199.4, width: 180 },
  emergencyContact2Phone: { page: 1, x: 370, y: 199.4, width: 170 },
  emergencyContact3Name: { page: 1, x: 120, y: 177.1, width: 180 },
  emergencyContact3Phone: { page: 1, x: 370, y: 177.1, width: 170 },

  patientFullName: { page: 1, x: 176.2, y: 132.2, width: 370 },
  sponsorFullName: { page: 1, x: 203.9, y: 109.8, width: 340 },
  patientSignature: { page: 1, x: 210.1, y: 87.4, width: 105 },
  patientSignatureDate: { page: 1, x: 385, y: 87.4, width: 155 },
  administratorCounsellor: { page: 1, x: 285.5, y: 65, width: 215 },
  administratorSignature: { page: 1, x: 166.1, y: 42.8, width: 145 },
  administratorSignatureDate: { page: 1, x: 385, y: 42.8, width: 155 },
};

/** Long history answers use the printed continuation lines on page two. */
const MULTI_FIELDS: Record<string, MultiPlacement> = {
  presentingProblems: {
    page: 0,
    segments: [
      { x: 260, y: 209.4, width: 290 },
      { x: 36, y: 187.1, width: 520 },
    ],
  },
  generalHealthHistory: {
    page: 1,
    segments: [
      { x: 342.1, y: 669.4, width: 210 },
      { x: 157.1, y: 647, width: 385 },
    ],
  },
  psychiatricHistory: {
    page: 1,
    segments: [
      { x: 471.1, y: 624.5, width: 80 },
      { x: 157.1, y: 602.1, width: 385 },
    ],
  },
  previousAdmissions: {
    page: 1,
    segments: [
      { x: 318.1, y: 580, width: 230 },
      { x: 157.1, y: 557.5, width: 385 },
    ],
  },
  significantMedicalProblems: {
    page: 1,
    segments: [{ x: 168.1, y: 512.7, width: 385 }],
  },
};

/**
 * Fills the owner's admission and client intake form with the values captured
 * in the admission screen. The original PDF is used as the visual template so
 * stationery, headings and line positions exactly match the clinic's form.
 */
@Injectable()
export class IntakePdfService {
  private readonly logger = new Logger(IntakePdfService.name);

  private templateBytes(): Uint8Array | null {
    const candidates = [
      path.join(process.cwd(), 'apps', 'api', 'assets', 'admission-intake-form.pdf'),
      path.join(process.cwd(), 'assets', 'admission-intake-form.pdf'),
      path.join(__dirname, '..', '..', '..', 'assets', 'admission-intake-form.pdf'),
      path.join(__dirname, '..', '..', 'assets', 'admission-intake-form.pdf'),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) return fs.readFileSync(file);
    }
    this.logger.warn('Intake form template not found; generating a plain summary PDF.');
    return null;
  }

  private value(source: any, key: string): string {
    const found = source?.[key];
    if (found === undefined || found === null) return '';
    return this.clean(String(found));
  }

  private clean(input?: unknown): string {
    return String(input ?? '')
      .replace(/\r?\n/g, ' ')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7E]/g, '?')
      .replace(/\s+/g, ' ')
      .trim();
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

  private drawValue(
    page: PDFPage,
    font: PDFFont,
    content: string,
    placement: Placement,
  ) {
    if (!content) return;
    const size = placement.size ?? 9;
    const text = this.fit(content, font, size, placement.width);
    if (placement.mask !== false) {
      page.drawRectangle({
        x: placement.x - 1,
        y: placement.y - 2,
        width: placement.width + 2,
        height: size + 4,
        color: WHITE,
        opacity: 1,
      });
    }
    page.drawText(text, {
      x: placement.x,
      y: placement.y,
      size,
      font,
      color: INK,
    });
  }

  private drawWrapped(
    page: PDFPage,
    font: PDFFont,
    content: string,
    placement: MultiPlacement,
  ) {
    if (!content) return;
    const size = placement.size ?? 9;
    const words = content.split(' ').filter(Boolean);
    let wordIndex = 0;

    for (const segment of placement.segments) {
      if (wordIndex >= words.length) break;
      let line = '';
      while (wordIndex < words.length) {
        const candidate = line ? `${line} ${words[wordIndex]}` : words[wordIndex];
        if (line && font.widthOfTextAtSize(candidate, size) > segment.width) break;
        line = candidate;
        wordIndex += 1;
      }
      const text = this.fit(line, font, size, segment.width);
      page.drawRectangle({
        x: segment.x - 1,
        y: segment.y - 2,
        width: segment.width + 2,
        height: size + 4,
        color: WHITE,
        opacity: 1,
      });
      page.drawText(text, { x: segment.x, y: segment.y, size, font, color: INK });
    }
  }

  private drawProgramMode(page: PDFPage, font: PDFFont, mode: string) {
    const normalized = mode.toUpperCase().includes('OUTPATIENT') ? 'OUTPATIENT' : 'INPATIENT';
    const placement: Placement =
      normalized === 'OUTPATIENT'
        ? { page: 0, x: 203, y: 557.5, width: 12, size: 11, bold: true, mask: false }
        : { page: 0, x: 203, y: 580, width: 12, size: 11, bold: true, mask: false };
    page.drawText('X', {
      x: placement.x,
      y: placement.y,
      size: placement.size ?? 11,
      font,
      color: INK,
    });
  }

  private async fallbackDocument(fields: AdmissionIntakeFormDto, fileName: string) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const entries = Object.entries(fields).filter(([, value]) => value);
    const midpoint = Math.ceil(entries.length / 2);

    [entries.slice(0, midpoint), entries.slice(midpoint)].forEach((chunk, pageIndex) => {
      const page = doc.addPage([595.4, 841.6]);
      page.drawText('ADMISSION AND CLIENT INTAKE FORM', {
        x: 36,
        y: 800,
        size: 13,
        font: bold,
        color: INK,
      });
      page.drawText(fileName, { x: 36, y: 780, size: 9, font, color: INK });
      chunk.forEach(([key, value], index) => {
        const y = 750 - index * 22;
        page.drawText(`${key}: ${this.value(fields, key)}`, { x: 36, y, size: 8, font, color: INK });
        if (pageIndex === 1 && value === undefined) return;
      });
    });
    return doc;
  }

  async generate(data: {
    fields: AdmissionIntakeFormDto;
    patient?: any | null;
    admission?: any | null;
  }): Promise<{ bytes: Uint8Array; fileName: string }> {
    const { patient, admission } = data;
    const fields: AdmissionIntakeFormDto = { ...data.fields };
    const issueDate = admission?.admissionDate ? new Date(admission.admissionDate) : new Date();

    if (!fields.admissionDate) {
      fields.admissionDate = Number.isNaN(issueDate.getTime())
        ? ''
        : issueDate.toLocaleDateString('en-GB');
    }
    if (!fields.admissionTime) {
      fields.admissionTime = Number.isNaN(issueDate.getTime())
        ? ''
        : issueDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    }
    fields.admissionNumber =
      fields.admissionNumber || admission?.admissionNumber || admission?.admission_number || '';
    fields.firstName =
      fields.firstName || patient?.firstName || patient?.first_name || '';
    fields.lastName =
      fields.lastName || patient?.lastName || patient?.last_name || '';
    fields.cellPhone = fields.cellPhone || patient?.phone || '';
    fields.email = fields.email || patient?.email || '';
    fields.currentResidence =
      fields.currentResidence || patient?.address || patient?.residentialAddress || '';
    fields.patientFullName =
      fields.patientFullName ||
      [fields.firstName, fields.lastName].filter(Boolean).join(' ');

    const admissionNumber = this.clean(fields.admissionNumber) || 'ADMISSION';
    const fileName = `Calyvia-Admission-Intake-${admissionNumber.replace(/[^A-Za-z0-9_-]/g, '-')}.pdf`;
    const template = this.templateBytes();
    let doc: PDFDocument;

    if (!template) {
      doc = await this.fallbackDocument(fields, fileName);
      return { bytes: await doc.save(), fileName };
    }

    const source = await PDFDocument.load(template);
    doc = await PDFDocument.create();
    const pages = await doc.copyPages(source, [0, 1]);
    pages.forEach((page) => doc.addPage(page));
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const outlines = doc.getPages();

    Object.entries(FIELDS).forEach(([key, placement]) => {
      const content = this.value(fields, key);
      if (!content) return;
      this.drawValue(outlines[placement.page], placement.bold ? bold : regular, content, placement);
    });

    Object.entries(MULTI_FIELDS).forEach(([key, placement]) => {
      const content = this.value(fields, key);
      if (!content) return;
      this.drawWrapped(outlines[placement.page], placement.bold ? bold : regular, content, placement);
    });

    if (fields.programMode) {
      this.drawProgramMode(outlines[0], bold, fields.programMode);
    }

    return { bytes: await doc.save(), fileName };
  }
}
