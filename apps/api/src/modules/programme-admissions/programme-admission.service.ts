import { randomUUID } from 'crypto';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import {
  CreateProgrammeAdmissionDto,
  ProgrammeAdmissionFormDto,
  ProgrammeFormDataDto,
  ProgrammeSignatureCapture,
} from './dto/programme-admission.dto';
import { ProgrammeAdmissionPdfService } from './programme-admission-pdf.service';
import { PROGRAMME_FORM_NAMES, ProgrammeFormType } from './programme-form-type';

const DOCUMENTS_BUCKET = 'patient-documents';
const SIGNED_URL_SECONDS = 3600;

@Injectable()
export class ProgrammeAdmissionService {
  constructor(
    private prisma: PrismaService,
    private pdf: ProgrammeAdmissionPdfService,
  ) {}

  private repository() {
    const repository = (this.prisma as any)?.programmeAdmissionForm;
    if (!repository) {
      throw new BadRequestException(
        'Programme admission storage is unavailable. Apply supabase/sql/18_programme_admission_forms.sql.',
      );
    }
    return repository;
  }

  private ageFrom(dateOfBirth?: string | Date | null): string {
    if (!dateOfBirth) return '';
    const dob = new Date(dateOfBirth);
    if (Number.isNaN(dob.getTime())) return '';
    const now = new Date();
    let age = now.getFullYear() - dob.getFullYear();
    const birthdayPassed =
      now.getMonth() > dob.getMonth() ||
      (now.getMonth() === dob.getMonth() && now.getDate() >= dob.getDate());
    if (!birthdayPassed) age -= 1;
    return age >= 0 ? String(age) : '';
  }

  private today(): string {
    return new Date().toLocaleDateString('en-GB');
  }

  private patientName(patient: any): string {
    return [patient?.firstName || patient?.first_name, patient?.lastName || patient?.last_name]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  private signatureAudit(
    signatures: Record<string, ProgrammeSignatureCapture> | undefined,
  ): Record<string, Record<string, unknown>> {
    const result: Record<string, Record<string, unknown>> = {};
    for (const [role, capture] of Object.entries(signatures || {})) {
      result[role] = {
        signerName: capture?.signerName || '',
        signedAt: capture?.signedAt || '',
        witnessName: capture?.witnessName || '',
        witnessSignedAt: capture?.witnessSignedAt || '',
        hasDrawnSignature: Boolean(capture?.dataUrl),
        hasDrawnWitnessSignature: Boolean(capture?.witnessDataUrl),
        dataUrl: capture?.dataUrl || '',
        witnessDataUrl: capture?.witnessDataUrl || '',
      };
    }
    return result;
  }

  private prefill(
    dto: CreateProgrammeAdmissionDto,
    form: ProgrammeAdmissionFormDto,
    patient: any,
    admission: any | null,
  ): ProgrammeFormDataDto {
    const name = this.patientName(patient);
    const signatures = form.signatures || {};
    const common: Record<string, string> = {
      clientName: name,
      patientName: name,
      serviceUserName: name,
      recommendedClient: name,
      clientPhone: patient?.phone || patient?.mobile || '',
      clientAge: this.ageFrom(patient?.dateOfBirth || patient?.date_of_birth),
      gender: patient?.gender || '',
      date: this.today(),
      admissionNumber: admission?.admissionNumber || admission?.admission_number || '',
    };

    const byForm: Partial<Record<ProgrammeFormType, Record<string, string>>> = {
      [ProgrammeFormType.VOLUNTARY_ADMISSION]: {
        applicantName: name,
        applicantAddress: patient?.residentialAddress || patient?.residential_address || '',
      },
      [ProgrammeFormType.INVOLUNTARY_ADMISSION]: {
        applicantName: signatures.applicant?.signerName || '',
        clientName: name,
        recommendedClient: name,
      },
      [ProgrammeFormType.EMERGENCY_ADMISSION]: {
        applicantName: signatures.applicant?.signerName || '',
        clientName: name,
        clientAddress: patient?.residentialAddress || patient?.residential_address || '',
      },
      [ProgrammeFormType.CONSENT_TO_TREATMENT]: {
        serviceUserName: name,
        admittingStaffName: signatures.admittingStaff?.signerName || '',
      },
      [ProgrammeFormType.PAYMENT_AGREEMENT]: {
        patientName: name,
        sponsorName: signatures.sponsor?.signerName || patient?.guardianName || '',
        sponsorFullName: signatures.sponsor?.signerName || patient?.guardianName || '',
        witnessName: signatures.witness?.signerName || '',
      },
      [ProgrammeFormType.CLIENT_SURRENDER_LIST]: {
        clientName: name,
      },
      [ProgrammeFormType.RULES_AND_REGULATIONS]: {
        clientName: name,
        date: this.today(),
      },
    };

    const source: Record<string, unknown> = {
      ...common,
      ...(byForm[form.formType] || {}),
      ...(form.formData || {}),
    };
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined || value === null) continue;
      cleaned[key] = value;
    }
    return cleaned as ProgrammeFormDataDto;
  }

  private fileNameFor(formType: ProgrammeFormType): string {
    return `Calyvia-Rehab-${PROGRAMME_FORM_NAMES[formType].replace(/[^A-Za-z0-9]+/g, '-')}.pdf`;
  }

  private async signedUrl(client: any, storagePath: string): Promise<string | null> {
    try {
      const { data } = await client.storage
        .from(DOCUMENTS_BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_SECONDS);
      return data?.signedUrl ?? null;
    } catch {
      return null;
    }
  }

  async create(dto: CreateProgrammeAdmissionDto, context: { userId?: string } = {}) {
    const repository = this.repository();
    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Patient document storage is unavailable.');

    const patient = await this.prisma.patient.findUnique({ where: { id: dto.patientId } });
    if (!patient) throw new NotFoundException(`Patient ${dto.patientId} not found.`);
    const admission = dto.admissionId
      ? await this.prisma.admission.findUnique({ where: { id: dto.admissionId } })
      : null;

    const batchId = dto.batchId || randomUUID();
    const uploadedPaths: string[] = [];
    const results: any[] = [];

    try {
      for (const form of dto.forms) {
        const fields = this.prefill(dto, form, patient, admission);
        const { bytes } = await this.pdf.generate({
          formType: form.formType,
          fields,
          signatures: form.signatures,
        });

        const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const safeType = form.formType.toLowerCase();
        const storagePath = `programmes/${dto.programmeId}/${dto.patientId}/${batchId}/${stamp}-${safeType}.pdf`;
        const { error: uploadError } = await client.storage
          .from(DOCUMENTS_BUCKET)
          .upload(storagePath, bytes, { contentType: 'application/pdf', upsert: false });
        if (uploadError) {
          throw new BadRequestException(`Could not store programme form PDF: ${uploadError.message}`);
        }
        uploadedPaths.push(storagePath);

        const formData = {
          ...fields,
          signatures: this.signatureAudit(form.signatures),
          completedAt: form.completedAt || null,
        };
        const row = await repository.create({
          data: {
            patientId: dto.patientId,
            admissionId: dto.admissionId || admission?.id || null,
            programmeId: dto.programmeId,
            programmeName: dto.programmeName,
            programmeMode: dto.mode,
            admissionType: dto.admissionType,
            emergency: Boolean(dto.emergency),
            batchId,
            formType: form.formType,
            formData,
            pdfStoragePath: storagePath,
            createdBy: context.userId || null,
          },
        });

        results.push({
          id: row?.id,
          batchId,
          patientId: dto.patientId,
          admissionId: dto.admissionId || admission?.id || null,
          programmeId: dto.programmeId,
          programmeName: dto.programmeName,
          mode: dto.mode,
          admissionType: dto.admissionType,
          emergency: Boolean(dto.emergency),
          formType: form.formType,
          formName: PROGRAMME_FORM_NAMES[form.formType],
          fileName: this.fileNameFor(form.formType),
          createdAt: row?.createdAt || row?.created_at || new Date().toISOString(),
          url: await this.signedUrl(client, storagePath),
        });
      }
      return results;
    } catch (error) {
      if (uploadedPaths.length) {
        await client.storage.from(DOCUMENTS_BUCKET).remove(uploadedPaths);
      }
      throw error;
    }
  }

  async listForPatient(patientId: string) {
    const repository = this.repository();
    const rows = await repository.findMany({
      where: { patientId },
      orderBy: { createdAt: 'DESC' },
      take: 200,
    });
    const client = this.prisma?.client;

    return Promise.all(
      rows.map(async (row: any) => {
        const formType = (row.formType || row.form_type) as ProgrammeFormType;
        const storagePath = row.pdfStoragePath || row.pdf_storage_path;
        return {
          id: row.id,
          batchId: row.batchId || row.batch_id,
          patientId: row.patientId || row.patient_id,
          admissionId: row.admissionId || row.admission_id || null,
          programmeId: row.programmeId || row.programme_id,
          programmeName: row.programmeName || row.programme_name,
          mode: row.programmeMode || row.programme_mode,
          admissionType: row.admissionType || row.admission_type,
          emergency: Boolean(row.emergency),
          formType,
          formName: PROGRAMME_FORM_NAMES[formType] || String(formType),
          fileName: this.fileNameFor(formType),
          createdAt: row.createdAt || row.created_at,
          url: client && storagePath ? await this.signedUrl(client, storagePath) : null,
        };
      }),
    );
  }

  async getPdf(id: string) {
    const repository = this.repository();
    const row = await repository.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Programme admission form ${id} not found.`);

    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Patient document storage is unavailable.');
    const storagePath = row.pdfStoragePath || row.pdf_storage_path;
    if (!storagePath) throw new BadRequestException('Programme admission PDF path is missing.');

    const { data, error } = await client.storage.from(DOCUMENTS_BUCKET).download(storagePath);
    if (error || !data) {
      throw new BadRequestException(
        `Could not read programme admission PDF: ${error?.message || 'missing file'}`,
      );
    }
    const buffer = typeof (data as any).arrayBuffer === 'function'
      ? await (data as any).arrayBuffer()
      : data;
    const formType = (row.formType || row.form_type) as ProgrammeFormType;
    return {
      bytes: new Uint8Array(buffer as ArrayBuffer),
      fileName: this.fileNameFor(formType),
    };
  }
}
