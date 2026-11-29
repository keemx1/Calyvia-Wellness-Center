import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { CLINICAL_FORM_NAMES, ClinicalFormType } from './clinical-form-type';
import { ClinicalFormPdfService } from './clinical-form-pdf.service';
import { ClinicalFormDataDto, CreateClinicalFormDto } from './dto/clinical-form.dto';

const FORMS_BUCKET = 'patient-documents';
const SIGNED_URL_SECONDS = 3600;

@Injectable()
export class ClinicalFormService {
  constructor(
    private prisma: PrismaService,
    private pdf: ClinicalFormPdfService,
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

  private prefill(
    dto: CreateClinicalFormDto,
    patient: any,
    admission: any | null,
  ): ClinicalFormDataDto {
    const today = this.today();
    const patientName = this.patientName(patient);
    const phone = patient?.phone || '';
    const common: Record<string, string> = {
      clientName: patientName,
      clientPhone: phone,
      clientAge: this.ageFromDob(patient?.dateOfBirth || patient?.date_of_birth),
      gender: patient?.gender || '',
      nationality: patient?.nationality || '',
      idPassportNumber:
        patient?.nationalIdNumber || patient?.national_id_number || patient?.idNumber || '',
    };

    const byType: Partial<Record<ClinicalFormType, Record<string, string>>> = {
      [ClinicalFormType.TREATMENT_DISCHARGE_SUMMARY]: {
        reportDate: today,
        dischargeDate: admission?.dischargeDate ? String(admission.dischargeDate).slice(0, 10) : '',
        clientNameConfirmation: patientName,
      },
      [ClinicalFormType.REFERRAL_LETTER]: {
        referralDate: today,
        clientGender: patient?.gender || '',
        nextOfKinName: patient?.guardianName || patient?.guardian_name || '',
        nextOfKinPhone: patient?.guardianPhone || patient?.guardian_phone || '',
      },
      [ClinicalFormType.INVOLUNTARY_ADMISSION]: {
        clientName: patientName,
        recommendedClient: patientName,
      },
      [ClinicalFormType.DISCHARGE_CLEARANCE]: {
        sponsorName: patient?.guardianName || patient?.guardian_name || '',
        clearanceDate: today,
      },
      [ClinicalFormType.CLIENT_CONSENT]: {
        clientSignature: patientName,
      },
      [ClinicalFormType.AUTHORIZATION_TO_RELEASE_INFORMATION]: {
        clientSignature: patientName,
      },
      [ClinicalFormType.AFTERCARE_AGREEMENT]: {
        aftercareDischargeDate: admission?.dischargeDate
          ? String(admission.dischargeDate).slice(0, 10)
          : '',
        aftercareClientSignature: patientName,
      },
    };

    const source: Record<string, any> = {
      ...common,
      ...(byType[dto.formType] || {}),
      ...(dto.formData || {}),
    };
    const cleaned: Record<string, string> = {};
    for (const [key, value] of Object.entries(source)) {
      if (value === undefined || value === null) continue;
      cleaned[key] = typeof value === 'string' ? value : String(value);
    }
    return cleaned as ClinicalFormDataDto;
  }

  private fileNameFor(formType: ClinicalFormType, createdAt: string): string {
    const safe = CLINICAL_FORM_NAMES[formType].replace(/[^A-Za-z0-9]+/g, '-');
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
    const repository = this.repository();
    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Patient document storage is unavailable.');

    const patient = await this.prisma.patient.findUnique({ where: { id: dto.patientId } });
    if (!patient) throw new NotFoundException(`Patient ${dto.patientId} not found.`);

    const admission = dto.admissionId
      ? await this.prisma.admission.findUnique({ where: { id: dto.admissionId } })
      : null;
    const formData = this.prefill(dto, patient, admission);
    const { bytes } = await this.pdf.generate({ formType: dto.formType, fields: formData });

    const safeType = dto.formType.toLowerCase();
    const storagePath = `forms/${dto.patientId}/${Date.now()}-${safeType}.pdf`;
    const { error: uploadError } = await client.storage.from(FORMS_BUCKET).upload(storagePath, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    });
    if (uploadError) {
      throw new BadRequestException(`Could not store clinical form PDF: ${uploadError.message}`);
    }

    let row: any;
    try {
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
    } catch (error) {
      await client.storage.from(FORMS_BUCKET).remove([storagePath]);
      throw error;
    }

    const createdAt = row?.createdAt || row?.created_at || new Date().toISOString();
    return {
      id: row?.id,
      patientId: dto.patientId,
      admissionId: dto.admissionId || admission?.id || null,
      formType: dto.formType,
      formName: CLINICAL_FORM_NAMES[dto.formType],
      fileName: this.fileNameFor(dto.formType, createdAt),
      createdAt,
      url: await this.signedUrl(client, storagePath),
    };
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
