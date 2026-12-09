import { randomUUID } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import {
  CommunicationChannel,
  KenyaUtils,
  PaymentSchedule,
  buildPaymentSchedule,
  channelForPaymentMethod,
  paymentAgreementAmounts,
  tariffPackagesFor,
} from '@calyvia/shared';

import { termsAndConditionsUrl } from '../../common/terms-and-conditions';
import { PrismaService } from '../../database/prisma.service';
import { BillingService } from '../billing/billing.service';
import { CommunicationService } from '../communication/communication.service';
import { missingIdCategories } from '../patients/patient-photo-category';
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
const FACILITY_NAME = 'Calyvia Wellness Center';
const FACILITY_PHONE = '+254700534306';

@Injectable()
export class ProgrammeAdmissionService {
  private readonly logger = new Logger(ProgrammeAdmissionService.name);

  constructor(
    private prisma: PrismaService,
    private pdf: ProgrammeAdmissionPdfService,
    @Optional() private communication?: CommunicationService,
    @Optional() private billing?: BillingService,
  ) {}

  /**
   * The payment agreement is charged at the published package the staff member
   * chose, on the fee schedule for the client's payment method. The browser's
   * amounts are never trusted: every figure is recomputed from the tariff.
   */
  private resolveSchedule(dto: CreateProgrammeAdmissionDto, form: ProgrammeAdmissionFormDto): PaymentSchedule {
    const data = form.formData || ({} as ProgrammeFormDataDto);
    if (!data.tariffPackageId) {
      throw new BadRequestException('Choose the programme package to charge on the Payment Agreement.');
    }
    const channel = channelForPaymentMethod(data.paymentMethod);
    const pkg = tariffPackagesFor(dto.programmeId, dto.mode, channel).find(
      (item) => item.id === data.tariffPackageId,
    );
    if (!pkg) {
      throw new BadRequestException(
        `The selected package is not priced for ${dto.programmeName} (${dto.mode === 'INPATIENT' ? 'in patient' : 'out patient'}) on this payment method.`,
      );
    }
    return buildPaymentSchedule(pkg, data.pricingBasis === 'DISCOUNT' ? 'DISCOUNT' : 'CASH', data.discountPercent);
  }

  /** One invoice per admission batch, with a line for every service in the schedule. */
  private async raiseAdmissionInvoice(
    dto: CreateProgrammeAdmissionDto,
    patient: any,
    admission: any | null,
    schedule: PaymentSchedule,
    batchId: string,
    paymentData?: ProgrammeFormDataDto,
  ) {
    if (!this.billing) {
      throw new BadRequestException('Billing is unavailable, so the admission invoice could not be raised.');
    }
    const marker = `Batch: ${batchId}`;
    const existing = this.prisma.invoice?.findMany
      ? await this.prisma.invoice.findMany({ where: { patientId: dto.patientId } })
      : [];
    const already = (existing ?? []).find((invoice: any) => String(invoice.notes ?? '').includes(marker));
    if (already) return already;

    const items = schedule.periods.flatMap((period) =>
      period.lines.map((item) => ({
        description: `${period.label}: ${item.description}`,
        quantity: item.quantity,
        unitPriceKES: item.unitPriceKES,
      })),
    );
    const name = this.patientName(patient);
    // A payer who chose bank typed the details to pay into and they belong on
    // the bill. The M-Pesa paybill needs no carrying: it is fixed and printed
    // on every M-Pesa bill from the shared constant.
    const bankName = String(paymentData?.bankName ?? '').trim();
    const bankAccountNumber = String(paymentData?.bankAccountNumber ?? '').trim();
    return this.billing.createInvoice({
      patientId: dto.patientId,
      admissionId: dto.admissionId || admission?.id || undefined,
      items,
      discount: schedule.discountKES,
      billToName: name || undefined,
      billToPhone: patient?.phone || undefined,
      paymentMethod: paymentData?.paymentMethod === 'BANK' ? 'BANK' : 'MPESA',
      bankName: bankName || undefined,
      bankAccountNumber: bankAccountNumber || undefined,
      notes: `Programme: ${dto.programmeName} | Package: ${schedule.packageName} | ${marker}`,
    });
  }

  private normalizePhone(value?: string | null): string {
    const raw = String(value || '').trim();
    if (!raw) return '';
    try {
      return KenyaUtils.normalizePhoneNumber(raw);
    } catch {
      return '';
    }
  }

  /**
   * The Rules and Regulations as filed at the facility. Sent as a document
   * rather than linked: the guardian gets the actual rules in hand instead of
   * an address that can move, expire or be blocked.
   */
  private rulesDocument(): Buffer | null {
    const fileName = 'Rules and regulations.pdf';
    const roots = [
      path.join(process.cwd(), 'apps', 'api', 'assets'),
      path.join(process.cwd(), 'assets'),
      path.join(__dirname, '..', '..', '..', 'assets'),
      path.join(__dirname, '..', '..', 'assets'),
    ];
    for (const root of roots) {
      const found = this.findAsset(root, fileName);
      if (found) return fs.readFileSync(found);
    }
    this.logger.warn(`"${fileName}" is not on disk; the admission welcome goes out without the rules document.`);
    return null;
  }

  /**
   * Owner documents are grouped by programme under assets, so the file is
   * found by name rather than by a path that would break when one is moved.
   */
  private findAsset(root: string, fileName: string): string | null {
    if (!fs.existsSync(root)) return null;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      const full = path.join(root, entry.name);
      if (entry.isDirectory()) {
        const nested = this.findAsset(full, fileName);
        if (nested) return nested;
      } else if (entry.name === fileName) {
        return full;
      }
    }
    return null;
  }

  /** Guardian contacts saved at registration; they receive the admission welcome. */
  private async guardianRecipients(patientId: string) {
    const contacts = (await this.prisma.emergencyContact?.findMany?.({ where: { patientId } })) ?? [];
    const seen = new Set<string>();
    const calls: Array<{ name: string; channel: CommunicationChannel; recipient: string }> = [];
    for (const contact of contacts) {
      if (String(contact.relationship || '').toUpperCase() !== 'GUARDIAN') continue;
      const name = String(contact.fullName || '').trim() || 'Guardian';
      const sms = this.normalizePhone(contact.phone);
      const whatsapp = this.normalizePhone(contact.alternativePhone);
      if (sms && !seen.has(`SMS:${sms}`)) {
        seen.add(`SMS:${sms}`);
        calls.push({ name, channel: CommunicationChannel.SMS, recipient: sms });
      }
      if (whatsapp && !seen.has(`WHATSAPP:${whatsapp}`)) {
        seen.add(`WHATSAPP:${whatsapp}`);
        calls.push({ name, channel: CommunicationChannel.WHATSAPP, recipient: whatsapp });
      }
    }
    return calls;
  }

  /**
   * Tells the guardian the client was admitted and accepted the Rules and Terms,
   * with the link to read them. Failures are reported back, never thrown: the
   * admission itself has already been saved.
   */
  private async sendAdmissionWelcome(
    patient: any,
    dto: CreateProgrammeAdmissionDto,
    acceptedAt?: string,
  ) {
    if (!this.communication?.sendMessage) return [];
    const recipients = await this.guardianRecipients(dto.patientId);
    if (!recipients.length) return [];

    const accepted = new Date(acceptedAt || Date.now());
    const date = Number.isNaN(accepted.getTime())
      ? new Date().toLocaleDateString('en-GB')
      : accepted.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const results: any[] = [];
    for (const call of recipients) {
      const variables = {
        caregiver_name: call.name,
        patient_name: patient.firstName || 'your client',
        facility: FACILITY_NAME,
        program: dto.programmeName,
        date,
        phone: FACILITY_PHONE,
      };
      try {
        const sent = await this.communication.sendMessage({
          recipient: call.recipient,
          channel: call.channel,
          recipientType: 'FAMILY',
          templateKey: 'GUARDIAN_ADMISSION_WELCOME',
          variables,
        });
        results.push({
          audience: 'GUARDIAN',
          channel: call.channel,
          recipient: call.recipient,
          status: sent?.status || 'SENT',
          provider: sent?.provider || null,
        });
      } catch (err: any) {
        const message = err?.message || 'Gateway error';
        this.logger.warn(`Admission welcome ${call.channel} failed for ${call.recipient}: ${message}`);
        results.push({
          audience: 'GUARDIAN',
          channel: call.channel,
          recipient: call.recipient,
          status: 'FAILED',
          error: message,
        });
      }
    }

    // The rules go out as the document itself rather than a link to a page.
    // WhatsApp carries the file; a number that cannot receive one is logged
    // and the guardian can ask reception for a copy.
    const document = this.communication ? this.rulesDocument() : null;
    if (document) {
      const numbers = [...new Set(recipients.map((call) => call.recipient))];
      for (const recipient of numbers) {
        try {
          await this.communication!.sendWhatsAppDocument({
            recipient,
            buffer: document,
            fileName: 'Calyvia Rules and Regulations.pdf',
            caption: 'Rules and Regulations',
            recipientType: 'FAMILY',
          });
          results.push({
            audience: 'GUARDIAN',
            channel: CommunicationChannel.WHATSAPP,
            recipient,
            status: 'SENT',
            document: 'Rules and Regulations',
          });
        } catch (err: any) {
          this.logger.warn(
            `Rules and Regulations document to ${recipient} failed: ${err?.message || 'unknown error'}`,
          );
        }
      }
    }
    return results;
  }

  /** The front and back of the patient's ID must be on file before any admission document is made. */
  private async assertIdDocuments(client: any, patientId: string): Promise<void> {
    const { data, error } = await client.storage
      .from(DOCUMENTS_BUCKET)
      .list(patientId, { limit: 100 });
    if (error) {
      throw new BadRequestException(`Could not check the patient ID documents: ${error.message}`);
    }
    const missing = missingIdCategories((data || []).map((object: any) => object.name));
    if (missing.length) {
      const sides = missing.map((category) => (category === 'ID_FRONT' ? 'front' : 'back'));
      throw new BadRequestException(
        `Upload a photo of the ${sides.join(' and ')} of the patient's ID before admission.`,
      );
    }
  }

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

    const rules = dto.forms.find((form) => form.formType === ProgrammeFormType.RULES_AND_REGULATIONS);
    if (rules && rules.formData?.termsAccepted !== true) {
      throw new BadRequestException(
        'The client must tick acceptance of the Rules and Regulations and Terms and Conditions before admission.',
      );
    }
    await this.assertIdDocuments(client, dto.patientId);

    const payment = dto.forms.find((form) => form.formType === ProgrammeFormType.PAYMENT_AGREEMENT);
    const schedule = payment ? this.resolveSchedule(dto, payment) : null;

    const batchId = dto.batchId || randomUUID();
    const uploadedPaths: string[] = [];
    const results: any[] = [];

    try {
      for (const form of dto.forms) {
        const isPayment = form.formType === ProgrammeFormType.PAYMENT_AGREEMENT;
        const base = this.prefill(dto, form, patient, admission);
        const fields = isPayment && schedule
          ? ({
              ...base,
              ...paymentAgreementAmounts(schedule),
              tariffPackageId: schedule.packageId,
            } as ProgrammeFormDataDto)
          : base;
        const { bytes } = await this.pdf.generate({
          formType: form.formType,
          fields,
          signatures: form.signatures,
          schedule: isPayment ? schedule ?? undefined : undefined,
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
      const invoice = schedule
        ? await this.raiseAdmissionInvoice(
            dto,
            patient,
            admission,
            schedule,
            batchId,
            payment?.formData,
          )
        : null;
      const welcomeNotifications = rules
        ? await this.sendAdmissionWelcome(patient, dto, rules.formData?.termsAcceptedAt)
        : [];
      return {
        forms: results,
        welcomeNotifications,
        invoice: invoice
          ? {
              id: invoice.id,
              invoiceNumber: invoice.invoiceNumber ?? invoice.invoice_number ?? null,
              totalAmountKES: schedule?.payableTotalKES ?? null,
            }
          : null,
      };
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
