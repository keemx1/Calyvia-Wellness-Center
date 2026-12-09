import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import {
  PDFDocument,
  PDFImage,
  PDFFont,
  PDFPage,
  StandardFonts,
  rgb,
} from 'pdf-lib';

import { MPESA_PAYBILL, PaymentSchedule, formatKES } from '@calyvia/shared';

import { ProgrammeFormDataDto } from './dto/programme-admission.dto';
import { ProgrammeSignatureCapture } from './dto/programme-admission.dto';
import { PROGRAMME_FORM_NAMES, ProgrammeFormType } from './programme-form-type';

const INK = rgb(0.11, 0.16, 0.17);
const WHITE = rgb(1, 1, 1);
const MUTED = rgb(0.45, 0.47, 0.47);

interface Placement {
  page?: number;
  x: number;
  y: number;
  width: number;
  size?: number;
  bold?: boolean;
  ys?: number[];
}

interface SignaturePlacement {
  page?: number;
  x: number;
  y: number;
  width: number;
  height?: number;
  dateX?: number;
  dateY?: number;
  dateWidth?: number;
}

interface FormLayout {
  template: string;
  fields: Record<string, Placement>;
  signatures: Record<string, SignaturePlacement>;
}

const SURRENDER_ROWS = [
  614, 584.5, 555.3, 526.1, 497, 467.8, 438.7, 409.5, 380.3, 351.2, 321.6, 292.4, 263.3,
  234.1, 205,
];

/** Baselines are measured from the bottom-left of the owner's A4 stationery. */
const LAYOUTS: Record<ProgrammeFormType, FormLayout> = {
  [ProgrammeFormType.VOLUNTARY_ADMISSION]: {
    template: 'VOLUNTARY ADMISSION.pdf',
    fields: {
      applicantName: { x: 36, y: 528.9, width: 250 },
      applicantAddress: { x: 408, y: 528.9, width: 165 },
      decision: { x: 156, y: 348.9, width: 315 },
      decisionDate: { x: 479, y: 348.9, width: 100 },
      admittingOfficerName: { x: 151.8, y: 257.1, width: 160 },
    },
    signatures: {
      applicant: { x: 70.8, y: 447.3, width: 170, dateX: 320.7, dateY: 447.3, dateWidth: 160 },
      admittingOfficer: {
        x: 338.9,
        y: 302.9,
        width: 160,
        dateX: 338.9,
        dateY: 302.9,
        dateWidth: 160,
      },
    },
  },
  [ProgrammeFormType.INVOLUNTARY_ADMISSION]: {
    template: 'INVOLUNTARY ADMISSION FORM Updated.pdf',
    fields: {
      applicantName: { x: 54, y: 594.8, width: 145 },
      applicantAddress: { x: 220, y: 594.8, width: 180 },
      clientName: { x: 95, y: 556.3, width: 270 },
      relationship: { x: 300, y: 532.1, width: 200 },
      noRelativeName: { x: 36, y: 430.9, width: 500 },
      circumstances: { x: 36, y: 368.3, width: 520, ys: [368.3, 353.9, 339.7] },
      recommendedClient: { x: 100, y: 291.3, width: 310 },
      referringDoctor: { x: 90, y: 267.1, width: 290 },
      decision: { x: 168.2, y: 170.1, width: 250 },
      admittingOfficerName: { x: 315.7, y: 147.7, width: 220 },
    },
    signatures: {
      applicant: { x: 100, y: 242.9, width: 360, dateX: 452.1, dateY: 242.9, dateWidth: 100 },
      admittingOfficer: {
        x: 271.7,
        y: 147.7,
        width: 220,
        dateX: 271.7,
        dateY: 147.7,
        dateWidth: 220,
      },
    },
  },
  [ProgrammeFormType.EMERGENCY_ADMISSION]: {
    template: 'APPLICATION FOR EMERGENCY ADMISSION.pdf',
    fields: {
      applicantName: { x: 45, y: 577.8, width: 380 },
      applicantAddress: { x: 47, y: 564.9, width: 250 },
      applicantRole: { x: 314.5, y: 551.9, width: 240 },
      stationName: { x: 140, y: 528.9, width: 400 },
      clientName: { x: 200, y: 506.1, width: 255 },
      clientAddress: { x: 82.8, y: 483.1, width: 240 },
      grounds: { x: 36, y: 437.3, width: 520, ys: [437.3, 414.3, 391.3] },
      custodyPeriod: { x: 47, y: 345.5, width: 500, ys: [345.5, 322.5] },
      decision: { x: 36, y: 116, width: 200 },
      admittingOfficerName: { x: 145.1, y: 70.2, width: 220 },
    },
    signatures: {
      applicant: { x: 36, y: 276.7, width: 220, dateX: 320, dateY: 276.7, dateWidth: 160 },
      admittingOfficer: {
        x: 155.7,
        y: 93,
        width: 220,
        dateX: 400,
        dateY: 93,
        dateWidth: 140,
      },
    },
  },
  [ProgrammeFormType.CONSENT_TO_TREATMENT]: {
    template: 'Consent to Treatment.pdf',
    fields: {
      serviceUserName: { x: 108, y: 322.4, width: 140 },
      admittingStaffName: { x: 80, y: 299.3, width: 140 },
    },
    signatures: {
      serviceUser: { x: 252, y: 322.4, width: 135, dateX: 396, dateY: 322.4, dateWidth: 140 },
      admittingStaff: { x: 252, y: 299.3, width: 135, dateX: 396, dateY: 299.3, dateWidth: 140 },
    },
  },
  [ProgrammeFormType.PAYMENT_AGREEMENT]: {
    template: 'PAYMENT AGREEMENT.pdf',
    fields: {
      patientName: { x: 180, y: 669.3, width: 345 },
      sponsorName: { x: 45, y: 647, width: 250 },
      totalAmount: { x: 290, y: 633.8, width: 165 },
      firstInstalment: { x: 210, y: 548.9, width: 140 },
      secondInstalment: { x: 210, y: 501.7, width: 140 },
      secondDate: { x: 370, y: 501.7, width: 140 },
      thirdInstalment: { x: 210, y: 467.8, width: 140 },
      thirdDate: { x: 370, y: 467.8, width: 140 },
      sponsorFullName: { x: 36, y: 357.2, width: 430 },
      witnessName: { x: 36, y: 265.4, width: 430 },
    },
    signatures: {
      sponsor: { x: 100, y: 334.5, width: 190, dateX: 300, dateY: 334.5, dateWidth: 220 },
      witness: { x: 100, y: 242.7, width: 190, dateX: 300, dateY: 242.7, dateWidth: 220 },
    },
  },
  [ProgrammeFormType.CLIENT_SURRENDER_LIST]: {
    template: "CLIENT'S SURRENDER LIST FORM.pdf",
    fields: {
      clientName: { x: 120, y: 669.3, width: 400 },
      comments: { x: 36, y: 86.6, width: 520, ys: [86.6, 63.9, 40.7] },
    },
    signatures: {
      client: { x: 150, y: 155.7, width: 210, dateX: 390, dateY: 155.7, dateWidth: 150 },
      staff: { x: 160, y: 132.5, width: 210, dateX: 390, dateY: 132.5, dateWidth: 150 },
    },
  },
  [ProgrammeFormType.RULES_AND_REGULATIONS]: {
    template: 'Rules and regulations.pdf',
    fields: {
      clientName: { page: 4, x: 36, y: 175.8, width: 130 },
      date: { page: 4, x: 166.8, y: 175.8, width: 100 },
    },
    signatures: {
      client: {
        page: 4,
        x: 36,
        y: 143.2,
        width: 130,
        dateX: 166.8,
        dateY: 175.8,
        dateWidth: 100,
      },
      staff: { page: 4, x: 36, y: 108, width: 180 },
    },
  },
};

/**
 * Fills the owner's programme PDFs with staff-captured answers and drawn
 * signatures. If a template is unavailable a structured summary PDF is still
 * produced so a completed admission document is never lost.
 */
@Injectable()
export class ProgrammeAdmissionPdfService {
  private readonly logger = new Logger(ProgrammeAdmissionPdfService.name);

  private templateBytes(template: string): Uint8Array | null {
    const candidates = [
      path.join(process.cwd(), 'apps', 'api', 'assets', 'programmes', 'rehab', template),
      path.join(process.cwd(), 'assets', 'programmes', 'rehab', template),
      path.join(__dirname, '..', '..', '..', 'assets', 'programmes', 'rehab', template),
      path.join(__dirname, '..', '..', 'assets', 'programmes', 'rehab', template),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) return fs.readFileSync(file);
    }
    this.logger.warn(`Programme form template ${template} not found; using plain PDF.`);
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

  private value(source: ProgrammeFormDataDto | undefined, key: string, preserveLines = false): string {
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
  ): void {
    if (!content) return;
    const size = placement.size ?? 9;
    const baselines = placement.ys?.length ? placement.ys : [placement.y];
    const lines = placement.ys
      ? this.wrapLines(content, font, size, placement.width)
      : [this.fit(content, font, size, placement.width)];

    lines.slice(0, baselines.length).forEach((line, index) => {
      if (!line) return;
      page.drawRectangle({
        x: placement.x - 1,
        y: baselines[index] - 2,
        width: placement.width + 2,
        height: size + 4,
        color: WHITE,
      });
      page.drawText(line, {
        x: placement.x,
        y: baselines[index],
        size,
        font,
        color: INK,
      });
    });
  }

  private async signatureImage(doc: PDFDocument, dataUrl?: string): Promise<PDFImage | null> {
    if (!dataUrl) return null;
    const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
    if (!match) return null;
    try {
      const bytes = Buffer.from(match[2], 'base64');
      return match[1] === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    } catch {
      return null;
    }
  }

  private async drawSignature(
    doc: PDFDocument,
    page: PDFPage,
    font: PDFFont,
    capture: ProgrammeSignatureCapture | undefined,
    placement: SignaturePlacement,
  ): Promise<void> {
    const height = placement.height ?? 20;
    const signerName = this.clean(capture?.signerName);
    const image = await this.signatureImage(doc, capture?.dataUrl);

    page.drawRectangle({
      x: placement.x - 1,
      y: placement.y - 2,
      width: placement.width + 2,
      height: height + 4,
      color: WHITE,
    });

    if (image) {
      const scaled = image.scaleToFit(placement.width, height);
      page.drawImage(image, {
        x: placement.x,
        y: placement.y,
        width: scaled.width,
        height: scaled.height,
      });
      if (signerName) {
        page.drawText(this.fit(signerName, font, 6.5, placement.width), {
          x: placement.x,
          y: placement.y + height + 2,
          size: 6.5,
          font,
          color: INK,
        });
      }
    } else if (signerName) {
      page.drawText(this.fit(signerName, font, 9, placement.width), {
        x: placement.x,
        y: placement.y,
        size: 9,
        font,
        color: INK,
      });
    }

    const signedAt = this.clean(capture?.signedAt);
    if (signedAt && placement.dateX !== undefined && placement.dateY !== undefined) {
      this.drawPlacement(page, font, signedAt, {
        x: placement.dateX,
        y: placement.dateY,
        width: placement.dateWidth ?? 140,
        size: 8,
      });
    }
  }

  private drawSurrenderItems(page: PDFPage, font: PDFFont, fields: ProgrammeFormDataDto): void {
    const items = Array.isArray(fields.surrenderItems) ? fields.surrenderItems : [];
    SURRENDER_ROWS.forEach((y, index) => {
      const item = this.clean(items[index]?.item);
      const date = this.clean(items[index]?.date);
      if (item) {
        page.drawRectangle({ x: 68, y: y - 2, width: 260, height: 13, color: WHITE });
        page.drawText(this.fit(item, font, 9, 260), { x: 69, y, size: 9, font, color: INK });
      }
      if (date) {
        page.drawRectangle({ x: 385, y: y - 2, width: 110, height: 13, color: WHITE });
        page.drawText(this.fit(date, font, 8, 110), { x: 386, y, size: 8, font, color: INK });
      }
    });
  }

  private async fallbackDocument(
    formType: ProgrammeFormType,
    fields: ProgrammeFormDataDto,
  ): Promise<PDFDocument> {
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
      page.drawText(PROGRAMME_FORM_NAMES[formType], {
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

  private drawBox(page: PDFPage, x: number, y: number, size: number, ticked: boolean): void {
    page.drawRectangle({ x, y, width: size, height: size, borderColor: INK, borderWidth: 0.6 });
    if (!ticked) return;
    page.drawLine({
      start: { x: x + size * 0.2, y: y + size * 0.5 },
      end: { x: x + size * 0.42, y: y + size * 0.2 },
      thickness: 1,
      color: INK,
    });
    page.drawLine({
      start: { x: x + size * 0.42, y: y + size * 0.2 },
      end: { x: x + size * 0.86, y: y + size * 0.82 },
      thickness: 1,
      color: INK,
    });
  }

  /** Payment method row sits in the blank band between the wording and the guardian block. */
  private drawPaymentMethod(page: PDFPage, font: PDFFont, bold: PDFFont, fields: ProgrammeFormDataDto): void {
    const method = this.value(fields, 'paymentMethod');
    page.drawText('Payment method:', { x: 36, y: 413, size: 9, font: bold, color: INK });
    const options: Array<[string, string, number]> = [
      ['MPESA', 'M-Pesa', 128],
      ['CASH', 'Cash', 200],
      ['INSURANCE', 'Insurance', 262],
      ['BANK', 'Bank', 330],
    ];
    for (const [code, label, x] of options) {
      this.drawBox(page, x, 411.5, 8, method === code);
      page.drawText(label, { x: x + 12, y: 413, size: 9, font, color: INK });
    }
    if (method === 'MPESA') {
      // The paybill is fixed, so it is printed from the shared constant rather
      // than asked for: the figure on the agreement can then never drift from
      // the paybill the money is actually sent to.
      page.drawText('M-Pesa Paybill:', { x: 36, y: 397, size: 8, font: bold, color: INK });
      page.drawText(MPESA_PAYBILL, { x: 110, y: 397, size: 8, font, color: INK });
      page.drawText('Quote the account number printed on the invoice.', {
        x: 200,
        y: 397,
        size: 8,
        font,
        color: INK,
      });
    }
    if (method === 'BANK') {
      page.drawText('Bank:', { x: 36, y: 397, size: 8, font: bold, color: INK });
      page.drawText(this.fit(this.value(fields, 'bankName'), font, 8, 190), {
        x: 80,
        y: 397,
        size: 8,
        font,
        color: INK,
      });
      page.drawText('Bank account no:', { x: 290, y: 397, size: 8, font: bold, color: INK });
      page.drawText(this.fit(this.value(fields, 'bankAccountNumber'), font, 8, 170), {
        x: 382,
        y: 397,
        size: 8,
        font,
        color: INK,
      });
    }
    if (method === 'INSURANCE') {
      page.drawText('Insurer:', { x: 36, y: 397, size: 8, font: bold, color: INK });
      page.drawText(this.fit(this.value(fields, 'insurerName'), font, 8, 190), {
        x: 80,
        y: 397,
        size: 8,
        font,
        color: INK,
      });
      page.drawText('Policy / member no:', { x: 290, y: 397, size: 8, font: bold, color: INK });
      page.drawText(this.fit(this.value(fields, 'insurancePolicyNumber'), font, 8, 170), {
        x: 382,
        y: 397,
        size: 8,
        font,
        color: INK,
      });
    }
  }

  /** Ticked acceptance beside the client signature on the rules acknowledgement page. */
  private drawTermsAcceptance(page: PDFPage, font: PDFFont, fields: ProgrammeFormDataDto): void {
    if (fields.termsAccepted !== true) return;
    const iso = this.value(fields, 'termsAcceptedAt');
    const accepted = /^\d{4}-\d{2}-\d{2}$/.test(iso)
      ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : iso || new Date().toLocaleDateString('en-GB');
    this.drawBox(page, 300, 182, 9, true);
    const lines = [
      'I accept the Calyvia Rules and Regulations',
      'and Terms and Conditions (ticked at admission).',
      `Accepted on ${accepted}.`,
    ];
    lines.forEach((line, index) => {
      page.drawText(line, { x: 315, y: 188 - index * 10, size: 7.5, font, color: INK });
    });
  }

  /**
   * Appends a schedule of charges to the Payment Agreement: every service in the
   * package, grouped by period, so the instalments can be traced to the tariff.
   */
  private async drawScheduleOfCharges(
    doc: PDFDocument,
    font: PDFFont,
    bold: PDFFont,
    fields: ProgrammeFormDataDto,
    schedule: PaymentSchedule,
  ): Promise<void> {
    const header = await doc.embedPage(doc.getPage(0), { left: 0, bottom: 708, right: 595.3, top: 841.7 });
    const page = doc.addPage([595.3, 841.7]);
    page.drawPage(header, { x: 0, y: 708, width: 595.3, height: 133.7 });

    const right = (text: string, size: number, f: PDFFont, edge: number) =>
      edge - f.widthOfTextAtSize(text, size);
    const amount = (value: number) => formatKES(value);
    const method = this.value(fields, 'paymentMethod');
    const methodLabel =
      method === 'MPESA'
        ? `M-Pesa (Paybill ${MPESA_PAYBILL})`
        : method === 'BANK'
          ? `Bank (${[this.value(fields, 'bankName'), `account ${this.value(fields, 'bankAccountNumber')}`]
              .filter((part) => !/^account\s*$/.test(part))
              .join(', ')})`
          : method === 'CASH'
            ? 'Cash'
            : method === 'INSURANCE'
              ? `Insurance (${this.value(fields, 'insurerName')})`
              : 'Not recorded';
    const pricing = schedule.discountPercent
      ? `${schedule.discountPercent}% discount applied to every period`
      : 'Standard price';

    let y = 688;
    page.drawText('SCHEDULE OF CHARGES', { x: 36, y, size: 11, font: bold, color: INK });
    y -= 13;
    page.drawText('Attached to the Payment Agreement. These amounts are the basis of the instalments and of the admission invoice.', {
      x: 36,
      y,
      size: 7.5,
      font,
      color: MUTED,
    });
    y -= 18;
    const info: Array<[string, string]> = [
      ['Patient', this.value(fields, 'patientName') || this.value(fields, 'clientName')],
      ['Package', this.clean(schedule.packageName)],
      ['Payment', `${methodLabel} | ${pricing}`],
    ];
    for (const [label, value] of info) {
      page.drawText(`${label}:`, { x: 36, y, size: 8.5, font: bold, color: INK });
      page.drawText(this.fit(value, font, 8.5, 470), { x: 110, y, size: 8.5, font, color: INK });
      y -= 13;
    }

    y -= 8;
    page.drawRectangle({ x: 36, y: y - 4, width: 524, height: 16, color: rgb(0.9, 0.94, 0.92) });
    page.drawText('Service', { x: 42, y, size: 8, font: bold, color: INK });
    page.drawText('Qty', { x: 402, y, size: 8, font: bold, color: INK });
    page.drawText('Unit (KES)', { x: right('Unit (KES)', 8, bold, 512), y, size: 8, font: bold, color: INK });
    page.drawText('Amount (KES)', { x: right('Amount (KES)', 8, bold, 554), y, size: 8, font: bold, color: INK });
    y -= 20;

    for (const period of schedule.periods) {
      page.drawText(this.fit(period.label, bold, 8.5, 524), { x: 36, y, size: 8.5, font: bold, color: INK });
      y -= 13;
      for (const item of period.lines) {
        const unit = item.unitPriceKES;
        page.drawText(this.fit(this.clean(item.description), font, 8, 350), { x: 44, y, size: 8, font, color: INK });
        page.drawText(String(item.quantity), { x: 404, y, size: 8, font, color: INK });
        page.drawText(amount(unit), { x: right(amount(unit), 8, font, 512), y, size: 8, font, color: INK });
        const lineTotal = item.quantity * unit;
        page.drawText(amount(lineTotal), { x: right(amount(lineTotal), 8, font, 554), y, size: 8, font, color: INK });
        y -= 12;
      }
      page.drawLine({ start: { x: 36, y: y + 8 }, end: { x: 560, y: y + 8 }, thickness: 0.5, color: MUTED });
      const label = schedule.discountPercent ? `${period.label.split(' - ')[0]} total after discount` : 'Period total';
      page.drawText(this.fit(label, bold, 8, 350), { x: 44, y, size: 8, font: bold, color: INK });
      page.drawText(amount(period.payableKES), {
        x: right(amount(period.payableKES), 8, bold, 554),
        y,
        size: 8,
        font: bold,
        color: INK,
      });
      y -= 18;
    }

    const summary: Array<[string, string, boolean]> = [
      ['Base total', amount(schedule.baseTotalKES), false],
      ...(schedule.discountKES > 0
        ? [[`Discount (${schedule.discountPercent}%)`, `-${amount(schedule.discountKES)}`, false] as [string, string, boolean]]
        : []),
      ['Total payable', amount(schedule.payableTotalKES), true],
    ];
    for (const [label, value, strong] of summary) {
      const f = strong ? bold : font;
      page.drawText(label, { x: 380, y, size: 9, font: f, color: INK });
      page.drawText(value, { x: right(value, 9, f, 554), y, size: 9, font: f, color: INK });
      y -= 15;
    }

    page.drawText(
      'Charges are billed only as published. Medication, laboratory tests, external specialists and hospital care are billed separately only when required and provided.',
      { x: 36, y: 60, size: 7, font, color: MUTED },
    );
  }

  async generate(data: {
    formType: ProgrammeFormType;
    fields: ProgrammeFormDataDto;
    signatures?: Record<string, ProgrammeSignatureCapture>;
    schedule?: PaymentSchedule;
  }): Promise<{ bytes: Uint8Array; fileName: string }> {
    const { formType, fields, signatures } = data;
    const layout = LAYOUTS[formType];
    const template = this.templateBytes(layout.template);
    const fileName = `Calyvia-Rehab-${PROGRAMME_FORM_NAMES[formType].replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;

    if (!template) {
      const doc = await this.fallbackDocument(formType, fields);
      return { bytes: await doc.save(), fileName };
    }

    const doc = await PDFDocument.load(template);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);

    for (const [key, placement] of Object.entries(layout.fields)) {
      const page = doc.getPage(placement.page ?? 0);
      const content = this.value(fields, key, Boolean(placement.ys?.length));
      this.drawPlacement(page, placement.bold ? bold : font, content, placement);
    }

    if (formType === ProgrammeFormType.CLIENT_SURRENDER_LIST) {
      this.drawSurrenderItems(doc.getPage(0), font, fields);
    }

    if (formType === ProgrammeFormType.PAYMENT_AGREEMENT) {
      this.drawPaymentMethod(doc.getPage(0), font, bold, fields);
      if (data.schedule) {
        await this.drawScheduleOfCharges(doc, font, bold, fields, data.schedule);
      }
    }

    if (formType === ProgrammeFormType.RULES_AND_REGULATIONS && doc.getPageCount() > 4) {
      this.drawTermsAcceptance(doc.getPage(4), font, fields);
    }

    for (const [role, placement] of Object.entries(layout.signatures)) {
      const page = doc.getPage(placement.page ?? 0);
      await this.drawSignature(doc, page, font, signatures?.[role], placement);
    }

    return { bytes: await doc.save(), fileName };
  }
}
