import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { PDFDocument, PDFFont, PDFImage, PDFPage, StandardFonts, rgb } from 'pdf-lib';

import { FORMS_LAYOUT, LayoutLine } from './clinical-form-layouts';
import { CLINICAL_FORM_NAMES, ClinicalFormType } from './clinical-form-type';

const INK = rgb(0.11, 0.16, 0.17);
const WHITE = rgb(1, 1, 1);
const MUTED = rgb(0.45, 0.47, 0.47);

/**
 * Height of the letterhead header band on `calyvia-letterhead.pdf`. The
 * contact block runs to about 90pt, the services tagline to about 132pt and
 * the divider rule beneath it to about 139pt, so the strip has to reach past
 * that or the composed forms print with the tagline and the rule cut off.
 */
const LETTERHEAD_STRIP = 145;

const TEMPLATES: Record<ClinicalFormType, string> = {
  [ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE]: 'BIO PSHYCHO SCOCIAL INTAKE FORM.pdf',
  [ClinicalFormType.COUNSELLING_CONSENT]: 'COUNSELLING CONSENT FORM.pdf',
  [ClinicalFormType.SOAP_NOTES]: 'SOAP NOTES.pdf',
  [ClinicalFormType.COUNSELLING_SESSION_PLAN]: 'COUNSELLING SESSION PLAN.pdf',
  // Composed on the Calyvia letterhead rather than filled onto an owner template.
  [ClinicalFormType.PSYCHIATRIC_ASSESSMENT]: 'calyvia-letterhead.pdf',
  [ClinicalFormType.FAMILY_CONJOINT]: 'calyvia-letterhead.pdf',
  [ClinicalFormType.AFTERCARE_AGREEMENT]: 'AFTERCARE AGREEMENT.pdf',
};

const PLAN_COLUMNS = ['personal', 'psychiatric', 'spiritual', 'family', 'others'] as const;

const MAX_TEXT_SIZE = 9;
const MIN_TEXT_SIZE = 6;

interface Signature {
  signerName?: string;
  signedAt?: string;
  dataUrl?: string;
}

interface DrawOptions {
  /** White-out the printed dotted/solid fill rule before writing. */
  mask?: boolean;
  size?: number;
}

/**
 * Fills the four owner-controlled PDF templates.
 *
 * Geometry (label/underline runs, table grids, signature boxes) is captured
 * from the originals by the pdf-extract-tool and frozen into
 * `clinical-form-layouts.ts`, so every placement below is a measured
 * bottom-left coordinate in the template's own points.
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

  /** Assets that live directly in `assets/` rather than `assets/forms/`. */
  private assetBytes(name: string): Uint8Array | null {
    const candidates = [
      path.join(process.cwd(), 'apps', 'api', 'assets', name),
      path.join(process.cwd(), 'assets', name),
      path.join(__dirname, '..', '..', '..', 'assets', name),
      path.join(__dirname, '..', '..', 'assets', name),
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) return fs.readFileSync(file);
    }
    return null;
  }

  private str(value: unknown): string {
    if (value === undefined || value === null) return '';
    return String(value).trim();
  }

  private clean(input?: unknown, preserveLines = false): string {
    const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(input ?? '').trim());
    if (iso) {
      const date = new Date(Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])));
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          timeZone: 'UTC',
        });
      }
    }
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
        .map((line) => line.replace(/[ \t]+/g, ' ').trim())
        .filter(Boolean)
        .join('\n');
    } else {
      value = value.replace(/\s+/g, ' ').trim();
    }
    return value;
  }

  private value(source: Record<string, any> | undefined, key: string, preserveLines = false): string {
    return this.clean(source?.[key], preserveLines);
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

  private wrapLines(content: string, font: PDFFont, size: number, widths: number[]): string[] {
    const widthFor = (index: number) => widths[Math.min(index, widths.length - 1)];
    const result: string[] = [];

    for (const paragraph of content.split('\n')) {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      let index = result.length;
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && font.widthOfTextAtSize(candidate, size) > widthFor(index)) {
          result.push(line);
          index += 1;
          line = word;
        } else {
          line = candidate;
        }
      }
      if (line) result.push(line);
    }
    return result;
  }

  /**
   * Writes `content` across the measured fill rules of a field, shrinking the
   * font when the answer needs more lines than the template provides. The
   * white-out rectangle is only as wide as the text actually drawn, so an
   * empty field keeps its printed dotted/underlined rule intact.
   */
  private drawLines(
    page: PDFPage,
    font: PDFFont,
    lines: LayoutLine[],
    content: string,
    options: DrawOptions = {},
  ): void {
    const text = this.clean(content, lines.length > 1);
    if (!text || !lines.length) return;

    const widths = lines.map((line) => line.w);
    let size = options.size ?? MAX_TEXT_SIZE;
    let wrapped = this.wrapLines(text, font, size, widths);
    while (wrapped.length > lines.length && size > MIN_TEXT_SIZE) {
      size -= 0.5;
      wrapped = this.wrapLines(text, font, size, widths);
    }

    const mask = options.mask !== false;
    wrapped.slice(0, lines.length).forEach((raw, index) => {
      const line = lines[index];
      const value = this.fit(raw, font, size, line.w);
      if (!value) return;
      const drawn = font.widthOfTextAtSize(value, size);
      if (mask) {
        page.drawRectangle({
          x: line.x - 1.2,
          y: line.y - 1.5,
          width: Math.min(drawn + 2.4, line.w + 2.4),
          height: Math.max(7, size * 0.82 + 2),
          color: WHITE,
        });
      }
      page.drawText(value, { x: line.x, y: line.y, size, font, color: INK });
    });
  }

  /** Vector ticks: Helvetica has no ✓ glyph, so marks are drawn as strokes. */
  private drawMark(page: PDFPage, cx: number, cy: number, kind: string, size = 8): void {
    const half = size / 2;
    if (kind === 'x') {
      page.drawLine({
        start: { x: cx - half, y: cy - half },
        end: { x: cx + half, y: cy + half },
        thickness: 1.1,
        color: INK,
      });
      page.drawLine({
        start: { x: cx - half, y: cy + half },
        end: { x: cx + half, y: cy - half },
        thickness: 1.1,
        color: INK,
      });
      return;
    }
    page.drawLine({
      start: { x: cx - half * 0.95, y: cy - half * 0.1 },
      end: { x: cx - half * 0.3, y: cy - half * 0.65 },
      thickness: 1.2,
      color: INK,
    });
    page.drawLine({
      start: { x: cx - half * 0.3, y: cy - half * 0.65 },
      end: { x: cx + half * 0.95, y: cy + half * 0.75 },
      thickness: 1.2,
      color: INK,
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

  /**
   * Draws the signature image on its measured rule, whites the rule out under
   * it, and prints the typed full name directly beneath as the witness block.
   */
  private async drawSignature(
    doc: PDFDocument,
    page: PDFPage,
    font: PDFFont,
    line: LayoutLine,
    capture: Signature | undefined,
    options: DrawOptions & { namePlacement?: 'below' | 'right' | 'none' } = {},
  ): Promise<void> {
    const height = line.h ?? 16;
    const signerName = this.clean(capture?.signerName);
    const image = await this.signatureImage(doc, capture?.dataUrl);
    const mask = options.mask !== false;
    const namePlacement = options.namePlacement ?? 'below';

    if (image) {
      const scaled = image.scaleToFit(line.w, height);
      if (mask) {
        // Only the inked area is whited out so the printed rule keeps running
        // to the right of the signature, exactly as on a paper form.
        page.drawRectangle({
          x: line.x,
          y: line.y - 1,
          width: scaled.width,
          height: height + 1,
          color: WHITE,
        });
      }
      page.drawImage(image, {
        x: line.x,
        y: line.y,
        width: scaled.width,
        height: scaled.height,
      });

      if (signerName && namePlacement === 'below') {
        page.drawText(this.fit(signerName, font, 6.5, line.w), {
          x: line.x,
          y: line.y - 8.5,
          size: 6.5,
          font,
          color: INK,
        });
      } else if (signerName && namePlacement === 'right') {
        const room = line.w - scaled.width - 5;
        if (room >= 30) {
          page.drawText(this.fit(signerName, font, 5.5, room), {
            x: line.x + scaled.width + 4,
            y: line.y + 3,
            size: 5.5,
            font,
            color: INK,
          });
        }
      }
      return;
    }

    if (!signerName) return;
    this.drawLines(page, font, [line], signerName, { ...options, size: 9 });
  }

  private signatureOf(value: any): Signature | undefined {
    const signerName = this.str(value?.signerName);
    if (!signerName) return undefined;
    return {
      signerName,
      signedAt: this.str(value?.signedAt),
      dataUrl: this.str(value?.dataUrl) || undefined,
    };
  }

  private markOf(value: unknown): string {
    const text = this.str(value);
    return text === 'tick' || text === 'x' ? text : '';
  }

  private auditFooter(page: PDFPage, font: PDFFont, audit?: { userId?: string; patientId?: string }): void {
    if (!audit?.userId && !audit?.patientId) return;
    const parts = ['Recorded electronically'];
    if (audit.patientId) parts.push(`patient ${audit.patientId}`);
    if (audit.userId) parts.push(`staff ${audit.userId}`);
    parts.push(new Date().toISOString());
    const text = parts.join(' | ');
    page.drawText(this.fit(text, font, 5.5, page.getWidth() - 72), {
      x: 36,
      y: 34,
      size: 5.5,
      font,
      color: MUTED,
    });
  }

  // ---------------------------------------------------------------- intake

  private async fillIntake(doc: PDFDocument, font: PDFFont, fields: Record<string, any>) {
    const layout = FORMS_LAYOUT.intake;

    for (const field of layout.fields) {
      const page = doc.getPage(field.page - 1);
      if (field.type === 'signature') {
        await this.drawSignature(
          doc,
          page,
          font,
          field.lines[0],
          this.signatureOf(fields.counsellorSignature),
        );
        continue;
      }
      const fallback =
        field.key === 'counsellorDate'
          ? this.str(this.signatureOf(fields.counsellorSignature)?.signedAt)
          : '';
      const content = this.value(fields, field.key, field.lines.length > 1) || fallback;
      this.drawLines(page, font, field.lines, content);
    }

    // Immediate-family marital status is a tick-the-option block on page 4.
    const choice = layout.maritalStatusImmediate;
    const selected = this.clean(fields?.maritalStatus).toLowerCase();
    const index = choice.options.findIndex((option) => option.toLowerCase() === selected);
    if (index >= 0 && choice.slots[index]) {
      const slot = choice.slots[index];
      this.drawMark(
        doc.getPage(choice.page - 1),
        slot.x + slot.w / 2,
        choice.y + 3.4,
        'tick',
        8,
      );
    }
  }

  // -------------------------------------------------------------- consent

  private async fillConsent(doc: PDFDocument, font: PDFFont, fields: Record<string, any>) {
    const layout = FORMS_LAYOUT.consent;

    for (const field of layout.fields) {
      const page = doc.getPage(field.page - 1);
      if (field.key === 'clientSignature') {
        await this.drawSignature(doc, page, font, field.lines[0], this.signatureOf(fields.clientSignature));
        continue;
      }
      if (field.key === 'counsellorSignature') {
        await this.drawSignature(
          doc,
          page,
          font,
          field.lines[0],
          this.signatureOf(fields.counsellorSignature),
        );
        continue;
      }

      const fallback =
        field.key === 'clientSignDate'
          ? this.str(this.signatureOf(fields.clientSignature)?.signedAt)
          : field.key === 'counsellorSignDate'
            ? this.str(this.signatureOf(fields.counsellorSignature)?.signedAt)
            : '';
      const content = this.value(fields, field.key) || fallback;
      this.drawLines(page, font, field.lines, content);
    }
  }

  // ----------------------------------------------------------- aftercare

  /** Signature each date line answers to, so a date defaults to when it was signed. */
  private static readonly AFTERCARE_SIGNATURE_FOR: Record<string, string> = {
    clientSignDate: 'clientSignature',
    sponsorSignDate: 'sponsorSignature',
    coordinatorSignDate: 'coordinatorSignature',
    counsellorSignDate: 'counsellorSignature',
  };

  /**
   * The Aftercare Agreement. Filled onto the owner's own template: the printed
   * terms stay exactly as they are and the answers go on its blanks and
   * signature rules, so a signed copy is the form the client agreed to.
   */
  private async fillAftercare(doc: PDFDocument, font: PDFFont, fields: Record<string, any>) {
    for (const field of FORMS_LAYOUT.aftercare.fields) {
      const page = doc.getPage(field.page - 1);
      if (field.type === 'signature') {
        await this.drawSignature(doc, page, font, field.lines[0], this.signatureOf(fields[field.key]));
        continue;
      }

      const signerKey = ClinicalFormPdfService.AFTERCARE_SIGNATURE_FOR[field.key];
      const signedAt = signerKey ? this.str(this.signatureOf(fields[signerKey])?.signedAt) : '';
      this.drawLines(page, font, field.lines, this.value(fields, field.key) || signedAt);
    }
  }

  // ----------------------------------------------------------------- soap

  private async fillSoap(doc: PDFDocument, font: PDFFont, fields: Record<string, any>) {
    const layout = FORMS_LAYOUT.soap;
    const sessions: Record<string, any>[] = Array.isArray(fields?.sessions) && fields.sessions.length
      ? fields.sessions
      : [fields || {}];

    // One page per weekly session, cloned from the single-page template.
    for (let index = 1; index < sessions.length; index += 1) {
      const [copy] = await doc.copyPages(doc, [0]);
      doc.addPage(copy);
    }

    for (let index = 0; index < sessions.length; index += 1) {
      const session = sessions[index] || {};
      const page = doc.getPage(index);

      for (const field of layout.fields) {
        if (field.type === 'signature') {
          await this.drawSignature(
            doc,
            page,
            font,
            field.lines[0],
            this.signatureOf(session.counsellorSignature || fields.counsellorSignature),
          );
          continue;
        }
        const content = this.str(session[field.key]) || this.str(fields[field.key]);
        this.drawLines(page, font, field.lines, content, {
          size: field.lines.length > 1 ? 8.5 : 9,
        });
      }
    }
  }

  // ----------------------------------------------------------------- plan

  private async fillPlan(doc: PDFDocument, font: PDFFont, fields: Record<string, any>) {
    const layout = FORMS_LAYOUT.plan;
    const page = doc.getPage(0);

    // Header cells sit inside a drawn box, so nothing needs whiting out.
    for (const [key, line] of Object.entries(layout.header)) {
      this.drawLines(
        page,
        font,
        [{ ...line, x: line.x + 4, w: line.w - 8 }],
        this.value(fields, key),
        { mask: false },
      );
    }

    const weeks: Record<string, any>[] = Array.isArray(fields?.weeks) ? fields.weeks : [];
    weeks.slice(0, layout.rowBottoms.length).forEach((week, index) => {
      const y = layout.rowBottoms[index] + layout.rowH / 2;

      const dateFrom = this.str(week?.dateFrom);
      const dateTo = this.str(week?.dateTo);
      const dateText =
        dateFrom && dateTo && dateFrom !== dateTo ? `${dateFrom} - ${dateTo}` : dateFrom || dateTo;
      if (dateText) {
        page.drawText(this.fit(dateText, font, layout.dateText.size, layout.dateText.w), {
          x: layout.dateText.x,
          y,
          size: layout.dateText.size,
          font,
          color: INK,
        });
      }

      for (const column of PLAN_COLUMNS) {
        const mark = this.markOf(week?.[column]);
        if (mark) this.drawMark(page, layout.tickCenters[column], y, mark, 8);
      }
    });

    // The client signs once, in the last week that has been filled in.
    const signature = this.signatureOf(fields?.clientSignature);
    if (signature && weeks.length) {
      const index = Math.min(weeks.length, layout.rowBottoms.length) - 1;
      const cell = layout.sigCell;
      await this.drawSignature(
        doc,
        page,
        font,
        { x: cell.x, y: layout.rowBottoms[index] + cell.dy, w: cell.w, h: cell.h },
        signature,
        { mask: false, namePlacement: 'right' },
      );
    }

    this.drawLines(
      page,
      font,
      layout.notes.ys.map((y) => ({ x: layout.notes.x, y, w: layout.notes.w })),
      this.value(fields, 'notes', true),
      { mask: false, size: layout.notes.size },
    );
  }

  // ------------------------------------------------------------- generate

  /** Used only when the template asset is missing, so answers are never lost. */
  private async fallbackDocument(formType: ClinicalFormType, fields: Record<string, any>) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const page = doc.addPage([595.4, 841.6]);

    page.drawText(`Calyvia - ${CLINICAL_FORM_NAMES[formType] || formType}`, {
      x: 36,
      y: 782,
      size: 12,
      font: bold,
      color: INK,
    });

    const entries = Object.entries(fields || {}).filter(([, value]) => {
      if (value === undefined || value === null) return false;
      if (typeof value === 'object') return Array.isArray(value) ? value.length > 0 : true;
      return String(value).length > 0;
    });
    entries.forEach(([key, value], index) => {
      const y = 756 - index * 24;
      if (y < 48) return;
      const text = typeof value === 'string' ? value : JSON.stringify(value);
      page.drawText(this.fit(`${key}:`, bold, 8, 150), { x: 36, y, size: 8, font: bold, color: INK });
      page.drawText(this.fit(text.replace(/\s+/g, ' '), font, 8, 330), {
        x: 190,
        y,
        size: 8,
        font,
        color: INK,
      });
    });
    return doc;
  }

  /**
   * A psychiatric assessment has no pre-printed owner template, so it is
   * composed on the Calyvia letterhead: heading, the assessment sections the
   * psychiatrist fills, the mental state examination and the signature block.
   */
  private async generatePsychiatricAssessment(data: {
    fields: Record<string, any>;
    audit?: { userId?: string; patientId?: string };
  }): Promise<{ bytes: Uint8Array; fileName: string }> {
    const fields = data.fields || {};
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);

    const letterhead = this.assetBytes('calyvia-letterhead.pdf');
    const width = 595.4;
    const height = 841.6;
    const margin = 42;
    const headerStrip = LETTERHEAD_STRIP;
    const topY = height - headerStrip - 26;
    const bottomY = margin + 30;

    let page: PDFPage | null = null;
    let y = topY;

    const addPage = async (): Promise<void> => {
      page = doc.addPage([width, height]);
      y = topY;
      if (!letterhead) return;
      try {
        const source = await PDFDocument.load(letterhead);
        const strip = await doc.embedPage(source.getPage(0), {
          left: 0,
          bottom: height - headerStrip,
          right: width,
          top: height,
        });
        page.drawPage(strip, { x: 0, y: height - headerStrip, width, height: headerStrip });
      } catch {
        /* a missing or unreadable letterhead must not lose the assessment */
      }
    };

    const ensure = async (needed: number): Promise<PDFPage> => {
      if (!page || y < needed) await addPage();
      return page as unknown as PDFPage;
    };

    const heading = async (text: string) => {
      y -= 4;
      const target = await ensure(bottomY + 46);
      target.drawText(this.clean(text).toUpperCase(), { x: margin, y, size: 9, font: bold, color: INK });
      y -= 14;
    };

    const line = async (text: string, size: number, f: PDFFont, indent = 0) => {
      const wrapped = this.wrapLines(this.clean(text, true), f, size, [width - margin * 2 - indent]);
      for (const chunk of wrapped) {
        const target = await ensure(bottomY);
        target.drawText(chunk, { x: margin + indent, y, size, font: f, color: INK });
        y -= size + 3.2;
      }
    };

    const first = await ensure(topY);
    first.drawText('PSYCHIATRIC ASSESSMENT', { x: margin, y, size: 15, font: bold, color: INK });
    y -= 22;

    const meta: Array<[string, string]> = [
      ['Patient', this.clean(fields.patient)],
      ['Assessment date', this.clean(fields.assessedAt)],
      ['Assessment type', this.clean(fields.assessmentType)],
      ['Referral source', this.clean(fields.referralSource)],
    ];
    for (const [label, value] of meta) {
      if (!value) continue;
      const target = await ensure(bottomY);
      target.drawText(`${label}:`, { x: margin, y, size: 9, font: bold, color: INK });
      target.drawText(this.fit(value, font, 9, width - margin * 2 - 120), {
        x: margin + 110,
        y,
        size: 9,
        font,
        color: INK,
      });
      y -= 13;
    }
    y -= 6;

    const sections: Array<[string, unknown]> = [
      ['Presenting complaint', fields.presentingComplaint],
      ['History', fields.history],
      ['Medication and allergies', fields.medicationAllergies],
      ['Medication record verified', fields.medicationVerified],
      ['Substance use', fields.substanceUse],
      ['Physical findings', fields.physicalFindings],
    ];
    for (const [title, value] of sections) {
      const text = this.clean(value, true);
      if (!text) continue;
      await heading(title);
      await line(text, 9, font);
    }

    const mse = fields.mentalState ?? fields.mse;
    if (mse && typeof mse === 'object') {
      const rows = Object.entries(mse).filter(([, value]) => this.clean(value, true));
      if (rows.length) {
        await heading('Mental state examination');
        for (const [area, value] of rows) {
          const target = await ensure(bottomY + 20);
          target.drawText(this.clean(area), { x: margin, y, size: 8.5, font: bold, color: INK });
          y -= 11;
          await line(String(value), 9, font, 10);
          y -= 2;
        }
      }
    }

    for (const [title, value] of [
      ['Risk', fields.riskSummary],
      ['Capacity', fields.capacity],
      ['Formulation', fields.formulation],
      ['Plan', fields.plan],
    ] as Array<[string, unknown]>) {
      const text = this.clean(value, true);
      if (!text) continue;
      await heading(title);
      await line(text, 9, font);
    }

    y -= 10;
    const sign = await ensure(bottomY + 60);
    sign.drawText('Clinician signature', { x: margin, y, size: 8.5, font: bold, color: INK });
    y -= 12;
    const signature = this.clean(fields.signature);
    if (signature) {
      sign.drawText(this.fit(signature, font, 9, 240), { x: margin, y: y + 2, size: 9, font, color: INK });
    }
    sign.drawLine({ start: { x: margin, y }, end: { x: margin + 240, y }, thickness: 0.7, color: INK });
    y -= 14;
    sign.drawText(this.fit(this.clean(fields.assessedAt), font, 8, 240), {
      x: margin,
      y,
      size: 8,
      font,
      color: MUTED,
    });

    const fileName = `Calyvia-${(CLINICAL_FORM_NAMES[ClinicalFormType.PSYCHIATRIC_ASSESSMENT] || 'Psychiatric-Assessment').replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;
    return { bytes: await doc.save(), fileName };
  }

  /**
   * The Family Conjoint Form.
   *
   * There is no owner template for this one — the clinic's copy is a photocopy —
   * so the form is composed on the letterhead, following the paper's own layout:
   * five numbered family members, ruled space for the issues raised and the
   * conclusion, then the therapist's name and the date it was recorded.
   */
  private async generateFamilyConjoint(data: {
    fields: Record<string, any>;
    audit?: { userId?: string; patientId?: string };
  }): Promise<{ bytes: Uint8Array; fileName: string }> {
    const fields = data.fields || {};
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);

    const letterhead = this.assetBytes('calyvia-letterhead.pdf');
    const width = 595.4;
    const height = 841.6;
    const margin = 56;
    const headerStrip = LETTERHEAD_STRIP;
    const topY = height - headerStrip - 24;
    const bottomY = margin + 46;

    let page: PDFPage | null = null;
    let y = topY;

    const addPage = async (): Promise<void> => {
      page = doc.addPage([width, height]);
      y = topY;
      if (!letterhead) return;
      try {
        const source = await PDFDocument.load(letterhead);
        const strip = await doc.embedPage(source.getPage(0), {
          left: 0,
          bottom: height - headerStrip,
          right: width,
          top: height,
        });
        page.drawPage(strip, { x: 0, y: height - headerStrip, width, height: headerStrip });
      } catch {
        /* a missing or unreadable letterhead must not lose the session record */
      }
    };

    const ensure = async (needed: number): Promise<PDFPage> => {
      if (!page || y < needed) await addPage();
      return page as unknown as PDFPage;
    };

    /** The dotted fill rule printed on the paper form. */
    const rule = (target: PDFPage, x: number, at: number, w: number) =>
      target.drawLine({
        start: { x, y: at },
        end: { x: x + w, y: at },
        thickness: 0.7,
        color: MUTED,
        dashArray: [1, 2],
      });

    const heading = async (text: string) => {
      y -= 6;
      const target = await ensure(bottomY + 34);
      const label = this.clean(text).toUpperCase();
      target.drawText(label, { x: margin, y, size: 10, font: bold, color: INK });
      target.drawLine({
        start: { x: margin, y: y - 3 },
        end: { x: margin + bold.widthOfTextAtSize(label, 10), y: y - 3 },
        thickness: 0.8,
        color: INK,
      });
      y -= 28;
    };

    /** Wraps an answer over the ruled lines, printing one rule per line. */
    const ruled = async (text: string, minimumLines: number) => {
      const wrapped = this.wrapLines(this.clean(text, true), font, 10, [width - margin * 2]);
      const count = Math.max(minimumLines, wrapped.length);
      for (let index = 0; index < count; index += 1) {
        const target = await ensure(bottomY + 26);
        const chunk = wrapped[index] ?? '';
        if (chunk) target.drawText(chunk, { x: margin, y: y + 3, size: 10, font, color: INK });
        rule(target, margin, y, width - margin * 2);
        y -= 20;
      }
    };

    // Title, as printed on the form, with the patient named beneath it: this
    // document gets printed and filed outside the system, where the audit
    // footer is not visible.
    {
      const target = await ensure(topY);
      const title = 'FAMILY CONJOINT FORM';
      const titleWidth = bold.widthOfTextAtSize(title, 14);
      const titleX = (width - titleWidth) / 2;
      target.drawText(title, { x: titleX, y, size: 14, font: bold, color: INK });
      target.drawLine({
        start: { x: titleX, y: y - 3 },
        end: { x: titleX + titleWidth, y: y - 3 },
        thickness: 0.8,
        color: INK,
      });
      y -= 22;

      const patient = this.clean(fields.clientName);
      if (patient) {
        target.drawText(`Patient: ${patient}`, { x: margin, y, size: 9, font, color: MUTED });
        y -= 6;
      }
      y -= 12;
    }

    // Family members present — the five numbered slots of the paper form.
    await heading('Family members present');
    for (let slot = 1; slot <= 5; slot += 1) {
      const target = await ensure(bottomY + 22);
      target.drawText(`${slot}.`, { x: margin, y, size: 10, font: bold, color: INK });
      const name = this.clean(fields[`familyMember${slot}`]);
      if (name) {
        target.drawText(this.fit(name, font, 10, width - margin * 2 - 30), {
          x: margin + 30,
          y,
          size: 10,
          font,
          color: INK,
        });
      }
      y -= 22;
    }
    y -= 6;

    await heading('Issues raised');
    await ruled(fields.issuesRaised, 8);

    y -= 6;
    await heading('Conclusion');
    await ruled(fields.conclusion, 4);

    // Therapist's name and the date it was recorded.
    y -= 10;
    const sign = await ensure(bottomY + 30);
    const nameLabel = 'THERAPIST\u2019S NAME';
    sign.drawText(nameLabel, { x: margin, y, size: 9, font: bold, color: INK });
    const nameX = margin + bold.widthOfTextAtSize(nameLabel, 9) + 8;
    const nameWidth = 190;
    const therapist = this.clean(fields.therapistName);
    if (therapist) {
      sign.drawText(this.fit(therapist, font, 9, nameWidth), {
        x: nameX,
        y,
        size: 9,
        font,
        color: INK,
      });
    }
    rule(sign, nameX, y - 3, nameWidth);

    const dateLabel = 'DATE';
    const dateX = nameX + nameWidth + 26;
    sign.drawText(dateLabel, { x: dateX, y, size: 9, font: bold, color: INK });
    const dateValueX = dateX + bold.widthOfTextAtSize(dateLabel, 9) + 8;
    const savedDate = this.clean(fields.savedDate);
    if (savedDate) {
      sign.drawText(savedDate, { x: dateValueX, y, size: 9, font, color: INK });
    }
    rule(sign, dateValueX, y - 3, Math.max(60, width - margin - dateValueX));

    const fileName = `Calyvia-${(CLINICAL_FORM_NAMES[ClinicalFormType.FAMILY_CONJOINT] || 'Family-Conjoint-Form').replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;
    this.stampDocument(doc, font, ClinicalFormType.FAMILY_CONJOINT, data.audit);
    return { bytes: await doc.save(), fileName };
  }

  async generate(data: {
    formType: ClinicalFormType;
    fields: Record<string, any>;
    audit?: { userId?: string; patientId?: string };
  }): Promise<{ bytes: Uint8Array; fileName: string }> {
    const { formType } = data;
    if (formType === ClinicalFormType.PSYCHIATRIC_ASSESSMENT) {
      return this.generatePsychiatricAssessment(data);
    }
    if (formType === ClinicalFormType.FAMILY_CONJOINT) {
      return this.generateFamilyConjoint(data);
    }
    const template = this.templateBytes(TEMPLATES[formType]);
    const fileName = `Calyvia-${(CLINICAL_FORM_NAMES[formType] || formType).replace(
      /[^A-Za-z0-9]+/g,
      '-',
    )}.pdf`;

    if (!template) {
      const doc = await this.fallbackDocument(formType, data.fields);
      return { bytes: await doc.save(), fileName };
    }

    const doc = await PDFDocument.load(template);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const fields = data.fields || {};

    switch (formType) {
      case ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE:
        await this.fillIntake(doc, font, fields);
        break;
      case ClinicalFormType.COUNSELLING_CONSENT:
        await this.fillConsent(doc, font, fields);
        break;
      case ClinicalFormType.SOAP_NOTES:
        await this.fillSoap(doc, font, fields);
        break;
      case ClinicalFormType.COUNSELLING_SESSION_PLAN:
        await this.fillPlan(doc, font, fields);
        break;
      case ClinicalFormType.AFTERCARE_AGREEMENT:
        await this.fillAftercare(doc, font, fields);
        break;
      default:
        throw new BadRequestException(`Unsupported clinical form type: ${formType}`);
    }

    const recordedAt = new Date();
    this.stampDocument(doc, font, formType, data.audit, recordedAt);

    return { bytes: await doc.save(), fileName };
  }

  /**
   * Records who the document belongs to in its metadata and footers the audit
   * line. Every generated form gets this whichever drawing path produced it.
   */
  private stampDocument(
    doc: PDFDocument,
    font: PDFFont,
    formType: ClinicalFormType,
    audit?: { userId?: string; patientId?: string },
    recordedAt: Date = new Date(),
  ): void {
    doc.setTitle(`Calyvia - ${CLINICAL_FORM_NAMES[formType] || formType}`);
    doc.setSubject(
      [
        'Calyvia Wellness Center clinical form',
        audit?.patientId ? `patient ${audit.patientId}` : '',
        audit?.userId ? `recorded by ${audit.userId}` : '',
        recordedAt.toISOString(),
      ]
        .filter(Boolean)
        .join(' | '),
    );
    doc.setKeywords(
      ['calyvia', 'clinical-form', formType, audit?.patientId, audit?.userId].filter(
        Boolean,
      ) as string[],
    );
    doc.setProducer('Calyvia Wellness Center HMIS');
    doc.setCreator('Calyvia Wellness Center HMIS');
    doc.setCreationDate(recordedAt);
    doc.setModificationDate(recordedAt);

    this.auditFooter(doc.getPage(doc.getPageCount() - 1), font, audit);
  }
}
