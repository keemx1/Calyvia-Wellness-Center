import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { CreateIntakeFormDto } from './dto/intake-form.dto';
import { IntakePdfService } from './intake-pdf.service';

const INTAKE_BUCKET = 'patient-documents';
const SIGNED_URL_SECONDS = 3600;

@Injectable()
export class IntakeService {
  constructor(
    private prisma: PrismaService,
    private pdf: IntakePdfService,
  ) {}

  private repository() {
    const repository = (this.prisma as any)?.admissionIntakeForm;
    if (!repository) {
      throw new BadRequestException(
        'Intake form storage is unavailable. Apply supabase/sql/15_admission_intake_forms.sql.',
      );
    }
    return repository;
  }

  private fileNameFor(admissionNumber?: string): string {
    const safe = String(admissionNumber || 'ADMISSION').replace(/[^A-Za-z0-9_-]/g, '-');
    return `Calyvia-Admission-Intake-${safe}.pdf`;
  }

  private async signedUrl(client: any, storagePath: string): Promise<string | null> {
    try {
      const { data } = await client.storage
        .from(INTAKE_BUCKET)
        .createSignedUrl(storagePath, SIGNED_URL_SECONDS);
      return data?.signedUrl ?? null;
    } catch {
      return null;
    }
  }

  async create(
    dto: CreateIntakeFormDto,
    context: { patient?: any; admission?: any; userId?: string } = {},
  ) {
    const repository = this.repository();
    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Patient document storage is unavailable.');

    const admission = context.admission || null;
    const patient =
      context.patient ||
      (await this.prisma.patient.findUnique({ where: { id: dto.patientId } }));
    if (!patient) throw new NotFoundException(`Patient ${dto.patientId} not found.`);

    const sourceDate = admission?.admissionDate ? new Date(admission.admissionDate) : new Date();
    const admissionNumber =
      dto.intakeForm.admissionNumber ||
      admission?.admissionNumber ||
      admission?.admission_number ||
      'ADMISSION';
    const formData = {
      ...dto.intakeForm,
      admissionNumber,
      admissionDate:
        dto.intakeForm.admissionDate ||
        (Number.isNaN(sourceDate.getTime())
          ? ''
          : sourceDate.toLocaleDateString('en-GB')),
      admissionTime:
        dto.intakeForm.admissionTime ||
        (Number.isNaN(sourceDate.getTime())
          ? ''
          : sourceDate.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })),
    };

    const { bytes, fileName } = await this.pdf.generate({
      fields: formData,
      patient,
      admission,
    });

    const safeNumber = String(admissionNumber).replace(/[^A-Za-z0-9_-]/g, '-');
    const storagePath = `intake/${dto.patientId}/${Date.now()}-${safeNumber}.pdf`;
    const { error: uploadError } = await client.storage.from(INTAKE_BUCKET).upload(storagePath, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    });
    if (uploadError) {
      throw new BadRequestException(`Could not store intake form PDF: ${uploadError.message}`);
    }

    let row: any;
    try {
      row = await repository.create({
        data: {
          patientId: dto.patientId,
          admissionId: dto.admissionId || admission?.id || null,
          formData,
          pdfStoragePath: storagePath,
          createdBy: context.userId || null,
        },
      });
    } catch (error) {
      await client.storage.from(INTAKE_BUCKET).remove([storagePath]);
      throw error;
    }

    return {
      id: row?.id,
      patientId: dto.patientId,
      admissionId: dto.admissionId || admission?.id || null,
      admissionNumber,
      fileName,
      storagePath,
      createdAt: row?.createdAt || row?.created_at || new Date().toISOString(),
      url: await this.signedUrl(client, storagePath),
    };
  }

  async listForPatient(patientId: string) {
    const repository = this.repository();
    const rows = await repository.findMany({
      where: { patientId },
      orderBy: { createdAt: 'DESC' },
      take: 50,
    });
    const client = this.prisma?.client;

    return Promise.all(
      rows.map(async (row: any) => {
        const storagePath = row.pdfStoragePath || row.pdf_storage_path;
        const admissionNumber = row.formData?.admissionNumber || row.form_data?.admissionNumber;
        return {
          id: row.id,
          patientId: row.patientId || row.patient_id,
          admissionId: row.admissionId || row.admission_id || null,
          admissionNumber: admissionNumber || 'ADMISSION',
          fileName: this.fileNameFor(admissionNumber),
          createdAt: row.createdAt || row.created_at,
          url: client && storagePath ? await this.signedUrl(client, storagePath) : null,
        };
      }),
    );
  }

  async getPdf(id: string) {
    const repository = this.repository();
    const row = await repository.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Intake form ${id} not found.`);

    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Patient document storage is unavailable.');
    const storagePath = row.pdfStoragePath || row.pdf_storage_path;
    if (!storagePath) throw new BadRequestException('Intake form PDF path is missing.');

    const { data, error } = await client.storage.from(INTAKE_BUCKET).download(storagePath);
    if (error || !data) {
      throw new BadRequestException(`Could not read intake form PDF: ${error?.message || 'missing file'}`);
    }

    const buffer = typeof (data as any).arrayBuffer === 'function'
      ? await (data as any).arrayBuffer()
      : data;
    const admissionNumber = row.formData?.admissionNumber || row.form_data?.admissionNumber;
    return {
      bytes: new Uint8Array(buffer as ArrayBuffer),
      fileName: this.fileNameFor(admissionNumber),
    };
  }
}
