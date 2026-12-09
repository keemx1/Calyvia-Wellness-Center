import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { KenyaUtils } from '@calyvia/shared';

import { PrismaService } from '../../database/prisma.service';
import { CommunicationService } from '../communication/communication.service';
import { CLINICAL_FORM_NAMES, CLINICAL_FORM_TYPES, ClinicalFormType } from './clinical-form-type';
import { ClinicalFormPdfService } from './clinical-form-pdf.service';
import { CreateClinicalFormDto } from './dto/clinical-form.dto';

const FORMS_BUCKET = 'patient-documents';
const SIGNED_URL_SECONDS = 3600;
const MAX_PLAN_WEEKS = 12;
const FACILITY_NAME = 'Calyvia Wellness Center';

const CONSENT_ONCE =
  'A Counselling Consent Form has already been saved for this patient — counselling consent is signed only once.';

type StoredFormData = Record<string, any>;

@Injectable()
export class ClinicalFormService {
  constructor(
    private prisma: PrismaService,
    private pdf: ClinicalFormPdfService,
    @Optional() private communication?: CommunicationService,
  ) {}

  private repository() {
    const repository = (this.prisma as any)?.clinicalForm;
    if (!repository) {
      throw new BadRequestException(
        'Clinical form storage is unavailable. Apply supabase/sql/16_clinical_forms.sql.',
      );
    }
    return repository;
  }

  private today(): string {
    return new Date().toLocaleDateString('en-GB');
  }

  /**
   * Today as `YYYY-MM-DD` in local time. The stored form date is kept in this
   * shape so the PDF can print it as a long date rather than as raw digits.
   */
  private isoToday(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  private dateOnly(value?: unknown): string {
    if (!value) return '';
    const text = String(value);
    return text.length >= 10 ? text.slice(0, 10) : text;
  }

  private str(value: unknown): string {
    if (value === undefined || value === null) return '';
    return String(value).trim();
  }

  private ageFromDob(value?: string): string {
    if (!value) return '';
    const dob = new Date(value);
    if (Number.isNaN(dob.getTime())) return '';
    const years = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 3600 * 1000));
    return years > 0 && years < 120 ? String(years) : '';
  }

  private patientName(patient: any): string {
    return [patient?.firstName || patient?.first_name, patient?.lastName || patient?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  /** Copies `patch` over `base`, ignoring undefined/null so stored values survive. */
  private mergeDefined(base: StoredFormData, patch?: StoredFormData): StoredFormData {
    const out: StoredFormData = { ...base };
    for (const [key, value] of Object.entries(patch || {})) {
      if (value === undefined || value === null) continue;
      out[key] = value;
    }
    return out;
  }

  private signature(value: any): { signerName: string; signedAt: string; dataUrl?: string } | undefined {
    const signerName = this.str(value?.signerName);
    if (!signerName) return undefined;
    const dataUrl = this.str(value?.dataUrl);
    return {
      signerName,
      signedAt: this.str(value?.signedAt) || this.today(),
      ...(dataUrl ? { dataUrl } : {}),
    };
  }

  private mark(value: unknown): string {
    const text = this.str(value);
    return text === 'tick' || text === 'x' ? text : '';
  }

  private normalizeWeek(input: any, index: number): StoredFormData {
    const parsedWeek = Number(input?.weekNo);
    return {
      weekNo: Number.isInteger(parsedWeek) && parsedWeek >= 1 ? parsedWeek : index + 1,
      dateFrom: this.str(input?.dateFrom),
      dateTo: this.str(input?.dateTo),
      personal: this.mark(input?.personal),
      psychiatric: this.mark(input?.psychiatric),
      spiritual: this.mark(input?.spiritual),
      family: this.mark(input?.family),
      others: this.mark(input?.others),
    };
  }

  private normalizeSession(input: any): StoredFormData {
    const session: StoredFormData = {
      sessionNo: this.str(input?.sessionNo),
      date: this.str(input?.date) || this.today(),
      time: this.str(input?.time),
      duration: this.str(input?.duration),
      subjective: this.str(input?.subjective),
      objective: this.str(input?.objective),
      assessment: this.str(input?.assessment),
      plan: this.str(input?.plan),
      counsellorName: this.str(input?.counsellorName),
      nextSession: this.str(input?.nextSession),
      nextSessionTime: this.str(input?.nextSessionTime),
    };
    const signature = this.signature(input?.counsellorSignature);
    if (signature) session.counsellorSignature = signature;
    return session;
  }

  private storedWeeks(existing: any): StoredFormData[] {
    const weeks = existing?.formData?.weeks ?? existing?.form_data?.weeks;
    if (!Array.isArray(weeks)) return [];
    return weeks.map((week: any, index: number) => this.normalizeWeek(week, index));
  }

  private storedSessions(existing: any): StoredFormData[] {
    const sessions = existing?.formData?.sessions ?? existing?.form_data?.sessions;
    if (!Array.isArray(sessions)) return [];
    return sessions.map((session: any) => this.normalizeSession(session));
  }

  /** Order-insensitive structural comparison used by the lock checks. */
  private same(left: unknown, right: unknown): boolean {
    return JSON.stringify(this.stable(left)) === JSON.stringify(this.stable(right));
  }

  private stable(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((item) => this.stable(item));
    if (value && typeof value === 'object') {
      const out: StoredFormData = {};
      for (const key of Object.keys(value as StoredFormData).sort()) {
        const item = (value as StoredFormData)[key];
        if (item === undefined) continue;
        out[key] = this.stable(item) as any;
      }
      return out;
    }
    return value === undefined ? null : value;
  }

  /**
   * Patient details are pre-filled into every form so staff never retype them.
   * `incoming` always wins so an operator can correct a value before saving.
   */
  private baseFields(patient: any, admission: any | null): StoredFormData {
    return {
      clientName: this.patientName(patient),
      clientPhone: this.str(patient?.phone),
      clientAge: this.ageFromDob(patient?.dateOfBirth || patient?.date_of_birth),
      gender: this.str(patient?.gender),
      nationality: this.str(patient?.nationality),
      idPassportNumber: this.str(
        patient?.nationalIdNumber || patient?.national_id_number || patient?.idNumber,
      ),
      admissionDate: this.dateOnly(
        admission?.admittedAt ||
          admission?.admitted_at ||
          admission?.startDate ||
          admission?.start_date,
      ),
    };
  }

  private buildFormData(
    dto: CreateClinicalFormDto,
    patient: any,
    admission: any | null,
    existing: any | null,
  ): StoredFormData {
    const incoming = (dto.formData || {}) as StoredFormData;
    const base = this.baseFields(patient, admission);

    switch (dto.formType) {
      case ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE: {
        // The intake is a single record: a re-save replaces the answers (no lock)
        // and regenerates the PDF from scratch.
        const formData = this.mergeDefined(this.mergeDefined(base, { intakeDate: this.today() }), incoming);
        delete formData.weeks;
        delete formData.sessions;
        return formData;
      }

      case ClinicalFormType.COUNSELLING_CONSENT: {
        if (existing) throw new BadRequestException(CONSENT_ONCE);

        const clientSignature = this.signature(incoming.clientSignature);
        if (!clientSignature) {
          throw new BadRequestException(
            'The client must sign the Counselling Consent Form before it can be saved.',
          );
        }

        const formData = this.mergeDefined(base, incoming);
        formData.institution = this.str(formData.institution) || 'Calyvia Wellness Center';
        formData.consentDate = this.str(formData.consentDate) || this.today();
        formData.clientSignDate = this.str(formData.clientSignDate) || this.today();
        formData.clientSignature = clientSignature;

        const counsellorSignature = this.signature(incoming.counsellorSignature);
        if (counsellorSignature) formData.counsellorSignature = counsellorSignature;
        else delete formData.counsellorSignature;

        delete formData.weeks;
        delete formData.sessions;
        return formData;
      }

      case ClinicalFormType.SOAP_NOTES: {
        const sessions = (Array.isArray(incoming.sessions) ? incoming.sessions : []).map((session) =>
          this.normalizeSession(session),
        );
        const formData = this.mergeDefined(base, incoming);
        delete formData.sessions;

        const counsellorSignature = this.signature(incoming.counsellorSignature);
        if (counsellorSignature) formData.counsellorSignature = counsellorSignature;
        else delete formData.counsellorSignature;

        if (!existing) {
          if (!sessions.length) {
            throw new BadRequestException('Add at least one session before saving SOAP Notes.');
          }
          formData.sessions = sessions;
          return formData;
        }

        const previous = this.storedSessions(existing);
        for (let index = 0; index < previous.length; index += 1) {
          if (!this.same(previous[index], sessions[index])) {
            throw new BadRequestException(
              `SOAP session ${index + 1} was already saved and is locked. Add a new session instead of editing it.`,
            );
          }
        }
        formData.sessions = [...previous, ...sessions.slice(previous.length)];
        return formData;
      }

      case ClinicalFormType.COUNSELLING_SESSION_PLAN: {
        const incomingWeeks = (Array.isArray(incoming.weeks) ? incoming.weeks : []).map((week, index) =>
          this.normalizeWeek(week, index),
        );
        if (incomingWeeks.length > MAX_PLAN_WEEKS) {
          throw new BadRequestException(
            `A Counselling Session Plan holds a maximum of ${MAX_PLAN_WEEKS} weeks.`,
          );
        }

        const formData = this.mergeDefined(base, incoming);
        delete formData.weeks;

        if (!existing) {
          if (!incomingWeeks.length) {
            throw new BadRequestException(
              'Add at least one week before saving the Counselling Session Plan.',
            );
          }
          const clientSignature = this.signature(incoming.clientSignature);
          if (clientSignature) formData.clientSignature = clientSignature;
          else delete formData.clientSignature;
          formData.weeks = incomingWeeks;
          return formData;
        }

        const previous = this.storedWeeks(existing);
        for (let index = 0; index < previous.length; index += 1) {
          if (!this.same(previous[index], incomingWeeks[index])) {
            throw new BadRequestException(
              `Week ${index + 1} of the Counselling Session Plan was already saved and is locked. Add a new week instead of editing it.`,
            );
          }
        }
        formData.weeks = [...previous, ...incomingWeeks.slice(previous.length)];

        // The client signature is captured once and never rewritten.
        const kept = this.signature(existing?.formData?.clientSignature ?? existing?.form_data?.clientSignature);
        const clientSignature = kept || this.signature(incoming.clientSignature);
        if (clientSignature) formData.clientSignature = clientSignature;
        else delete formData.clientSignature;
        return formData;
      }

      case ClinicalFormType.FAMILY_CONJOINT: {
        // One form per family session. Each save is its own record with its own
        // PDF and its own date, so nothing merges into a previous session and
        // nothing is locked — sessions are independent of one another.
        const members = [1, 2, 3, 4, 5]
          .map((slot) => this.str((incoming as StoredFormData)[`familyMember${slot}`]))
          .filter(Boolean);
        const issuesRaised = this.str(incoming.issuesRaised);
        const conclusion = this.str(incoming.conclusion);
        if (!members.length && !issuesRaised && !conclusion) {
          throw new BadRequestException(
            'Record who was present, an issue raised, or the conclusion before saving the family session.',
          );
        }

        const formData = this.mergeDefined(base, incoming);
        delete formData.weeks;
        delete formData.sessions;
        // The date on the form is the date it was recorded. It is set here
        // rather than accepted from the client so that every saved form carries
        // the true date it was filed, and cannot be backdated.
        formData.savedDate = this.isoToday();
        return formData;
      }

      case ClinicalFormType.AFTERCARE_AGREEMENT: {
        // One agreement per discharge. It is signed once and stands, so it is
        // never merged into an earlier one and nothing on it is locked.
        const formData = this.mergeDefined(base, incoming);
        delete formData.weeks;
        delete formData.sessions;
        if (!this.str(formData.dischargeDate)) formData.dischargeDate = this.isoToday();
        if (!this.str(formData.clientSignDate)) formData.clientSignDate = formData.dischargeDate;
        return formData;
      }

      default:
        throw new BadRequestException(`Unsupported clinical form type: ${dto.formType}`);
    }
  }

  private async existingFor(patientId: string, formType: ClinicalFormType): Promise<any | null> {
    const repository = this.repository();
    const rows = await repository.findMany({
      where: { patientId, formType },
      orderBy: { createdAt: 'DESC' },
      take: 1,
    });
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  }

  private fileNameFor(formType: ClinicalFormType, createdAt: string): string {
    const safe = (CLINICAL_FORM_NAMES[formType] || String(formType)).replace(/[^A-Za-z0-9]+/g, '-');
    const stamp = new Date(createdAt);
    const date = Number.isNaN(stamp.getTime())
      ? new Date().toISOString().slice(0, 10)
      : stamp.toISOString().slice(0, 10);
    return `Calyvia-${safe}-${date}.pdf`;
  }

  private async signedUrl(client: any, storagePath: string): Promise<string | null> {
    try {
      const { data } = await client.storage
        .from(FORMS_BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_SECONDS);
      return data?.signedUrl ?? null;
    } catch {
      return null;
    }
  }

  async create(dto: CreateClinicalFormDto, context: { userId?: string } = {}) {
    if (!CLINICAL_FORM_TYPES.includes(dto.formType)) {
      throw new BadRequestException(`Unsupported clinical form type: ${dto.formType}`);
    }

    const repository = this.repository();
    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Patient document storage is unavailable.');

    const patient = await this.prisma.patient.findUnique({ where: { id: dto.patientId } });
    if (!patient) throw new NotFoundException(`Patient ${dto.patientId} not found.`);

    const admission = dto.admissionId
      ? await this.prisma.admission.findUnique({ where: { id: dto.admissionId } })
      : null;

    // A family conjoint form is one record per family session, each keeping its
    // own PDF and its own date. The same is true of the aftercare agreement:
    // one per discharge that agrees to follow-up. Looking up a previous record
    // here would merge the new one into it and delete the earlier PDF, so it is
    // deliberately never looked up: every save writes a fresh row.
    const perSession =
      dto.formType === ClinicalFormType.FAMILY_CONJOINT ||
      dto.formType === ClinicalFormType.AFTERCARE_AGREEMENT;
    const existing = perSession ? null : await this.existingFor(dto.patientId, dto.formType);
    const formData = this.buildFormData(dto, patient, admission, existing);

    const { bytes } = await this.pdf.generate({
      formType: dto.formType,
      fields: formData,
      audit: { userId: context.userId, patientId: dto.patientId },
    });

    const safeType = dto.formType.toLowerCase();
    const storagePath = `forms/${dto.patientId}/${Date.now()}-${randomUUID().slice(0, 8)}-${safeType}.pdf`;
    const { error: uploadError } = await client.storage.from(FORMS_BUCKET).upload(storagePath, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    });
    if (uploadError) {
      throw new BadRequestException(`Could not store clinical form PDF: ${uploadError.message}`);
    }

    const previousPath = existing
      ? existing.pdfStoragePath || existing.pdf_storage_path || null
      : null;

    let row: any;
    try {
      if (existing) {
        row = await repository.update({
          where: { id: existing.id },
          data: {
            formData,
            pdfStoragePath: storagePath,
            createdBy: context.userId || null,
          },
        });
      } else {
        row = await repository.create({
          data: {
            patientId: dto.patientId,
            admissionId: dto.admissionId || admission?.id || null,
            formType: dto.formType,
            formData,
            pdfStoragePath: storagePath,
            createdBy: context.userId || null,
          },
        });
      }
    } catch (error) {
      await client.storage.from(FORMS_BUCKET).remove([storagePath]);
      throw error;
    }

    // The freshly generated PDF supersedes the previous revision.
    if (previousPath && previousPath !== storagePath) {
      try {
        await client.storage.from(FORMS_BUCKET).remove([previousPath]);
      } catch {
        /* best effort — stale revisions are harmless */
      }
    }

    const createdAt = row?.createdAt || row?.created_at || new Date().toISOString();

    if (dto.formType === ClinicalFormType.PSYCHIATRIC_ASSESSMENT) {
      await this.notifyDirectorOfAssessment(patient, formData);
    }

    return {
      id: row?.id,
      patientId: dto.patientId,
      admissionId: row?.admissionId || row?.admission_id || dto.admissionId || admission?.id || null,
      formType: dto.formType,
      formName: CLINICAL_FORM_NAMES[dto.formType],
      fileName: this.fileNameFor(dto.formType, createdAt),
      createdAt,
      formData,
      url: await this.signedUrl(client, storagePath),
    };
  }

  /**
   * Tells the Director a psychiatric assessment has been filed. Fire-and-forget:
   * the assessment is already saved and its PDF generated, so a gateway problem
   * is reported rather than raised.
   */
  private async notifyDirectorOfAssessment(patient: any, formData?: Record<string, any>) {
    if (!this.communication?.notifyQuietly || !this.prisma?.user?.findMany) return;

    const patientName = this.patientName(patient) || 'a client';
    const staffName =
      this.str(formData?.signature) || this.str(formData?.counsellorName) || 'the psychiatrist';
    const date = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });

    const directors =
      (await this.prisma.user.findMany({
        where: { role: { in: ['SUPER_ADMIN', 'DIRECTOR'] }, isActive: true },
      })) ?? [];
    for (const user of directors) {
      const raw = String(user?.phone ?? '').trim();
      if (!raw) continue;
      let phone = raw;
      try {
        phone = KenyaUtils.normalizePhoneNumber(raw);
      } catch {
        /* notifyQuietly validates and reports the number */
      }
      await this.communication.notifyQuietly({
        recipient: phone,
        templateKey: 'PSYCHIATRIC_ASSESSMENT_SUBMITTED',
        recipientType: 'STAFF',
        variables: {
          patient_name: patientName,
          staff_name: staffName,
          facility: FACILITY_NAME,
          date,
        },
      });
    }
  }

  async listForPatient(patientId: string) {
    const repository = this.repository();
    const rows = await repository.findMany({
      where: { patientId },
      orderBy: { createdAt: 'DESC' },
      take: 100,
    });
    const client = this.prisma?.client;

    return Promise.all(
      rows.map(async (row: any) => {
        const formType = (row.formType || row.form_type) as ClinicalFormType;
        const storagePath = row.pdfStoragePath || row.pdf_storage_path;
        const createdAt = row.createdAt || row.created_at;
        return {
          id: row.id,
          patientId: row.patientId || row.patient_id,
          admissionId: row.admissionId || row.admission_id || null,
          formType,
          formName: CLINICAL_FORM_NAMES[formType] || String(formType),
          fileName: this.fileNameFor(formType, createdAt),
          createdAt,
          // The UI needs the stored answers to render locked weeks/sessions.
          formData: row.formData || row.form_data || null,
          url: client && storagePath ? await this.signedUrl(client, storagePath) : null,
        };
      }),
    );
  }

  async getPdf(id: string) {
    const repository = this.repository();
    const row = await repository.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Clinical form ${id} not found.`);

    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Patient document storage is unavailable.');
    const storagePath = row.pdfStoragePath || row.pdf_storage_path;
    if (!storagePath) throw new BadRequestException('Clinical form PDF path is missing.');

    const { data, error } = await client.storage.from(FORMS_BUCKET).download(storagePath);
    if (error || !data) {
      throw new BadRequestException(`Could not read clinical form PDF: ${error?.message || 'missing file'}`);
    }

    const buffer = typeof (data as any).arrayBuffer === 'function'
      ? await (data as any).arrayBuffer()
      : data;
    return {
      bytes: new Uint8Array(buffer as ArrayBuffer),
      fileName: this.fileNameFor(
        (row.formType || row.form_type) as ClinicalFormType,
        row.createdAt || row.created_at,
      ),
    };
  }
}
