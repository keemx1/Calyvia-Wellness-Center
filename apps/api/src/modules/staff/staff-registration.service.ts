import { randomUUID } from 'crypto';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { CryptoService } from '../../common/crypto/crypto.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateStaffRegistrationDto,
  LinkStaffAccountDto,
  StaffRegistrationQueryDto,
  UpdateStaffRegistrationDto,
} from './dto/staff-registration.dto';

const STAFF_BUCKET = 'staff-documents';
const SIGNED_URL_SECONDS = 3600;
const MAX_FILE_BYTES = 10 * 1024 * 1024;

const ALLOWED_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
};

/**
 * Staff registration: the digital personnel file from the owner's staff
 * management prototype.
 *
 * Deliberately does NOT create or activate a system account. Per the prototype,
 * saving a staff profile and granting system access are separate actions, so an
 * administrator must assign a role and activate access afterwards via
 * `linkAccount`.
 */
@Injectable()
export class StaffRegistrationService {
  private readonly logger = new Logger(StaffRegistrationService.name);

  constructor(
    private prisma: PrismaService,
    private crypto: CryptoService,
  ) {}

  private repository() {
    const repository = (this.prisma as any)?.staffRegistration;
    if (!repository) {
      throw new BadRequestException(
        'Staff registration storage is unavailable. Apply supabase/sql/20_staff_registrations.sql.',
      );
    }
    return repository;
  }

  private today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private str(value: unknown): string {
    return value === undefined || value === null ? '' : String(value).trim();
  }

  /**
   * `probation_period_months` is an INTEGER column. A client that types
   * "3 months" rather than "3" makes Postgres reject the whole write with a
   * type error, which reaches the portal as an unexplained 500. Anything with
   * digits in it is reduced to them; something with none is not a number.
   */
  private months(value: unknown): string | number | null {
    const text = this.str(value);
    if (!text) return null;
    const digits = text.replace(/[^\d]/g, '');
    return digits ? Number(digits) : null;
  }

  /**
   * Date columns are TIMESTAMPTZ, so a value Postgres cannot parse fails the
   * entire write. Accepts an ISO date, a full timestamp or a day/month/year,
   * and stores the day. The result is round-tripped through a real date first
   * so that 31 February cannot reach the database - the first version of this
   * passed it straight through and the database refused the whole save.
   */
  private asDate(value: unknown, label: string): string | null {
    const text = this.str(value);
    if (!text) return null;

    const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
    const dmy = /^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/.exec(text);

    let year: number;
    let month: number;
    let day: number;
    if (iso) {
      year = Number(iso[1]);
      month = Number(iso[2]);
      day = Number(iso[3]);
    } else if (dmy) {
      day = Number(dmy[1]);
      month = Number(dmy[2]);
      year = Number(dmy[3]);
    } else {
      const parsed = new Date(text);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException(
          `"${text}" is not a date ${label} accepts. Please pick one from the calendar.`,
        );
      }
      year = parsed.getFullYear();
      month = parsed.getMonth() + 1;
      day = parsed.getDate();
    }

    // Building the date and reading it back is what catches 31 February and
    // month 13: JavaScript rolls them over silently, the database does not.
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
      throw new BadRequestException(
        `"${text}" is not a real date. Please pick one from the calendar.`,
      );
    }

    const pad = (part: number) => String(part).padStart(2, '0');
    return `${year}-${pad(month)}-${pad(day)}`;
  }

  /**
   * Turns a database type error into something the person filling in the form
   * can act on. A500 that says only "Internal Server Error" leaves them with
   * nothing to correct.
   */
  private async writeRecord<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error: any) {
      const detail = String(error?.message || error);
      this.logger.warn(`Staff registration write failed: ${detail}`);
      if (/invalid input syntax|null value in column .* violates not-null/i.test(detail)) {
        const column = /column "([^"]+)"/i.exec(detail)?.[1]?.replace(/_/g, ' ');
        // The database's own words, trimmed: without them this message says a
        // value is wrong but not which one, and the fix is guesswork.
        const reason = detail.split('\n')[0].slice(0, 160);
        throw new BadRequestException(
          `${column ? `the value for ${column}` : 'a value'} is not in a form the record accepts. ` +
            `The database said: ${reason}`,
        );
      }
      throw error;
    }
  }

  private encryptOptional(value: unknown): string | null {
    const text = this.str(value);
    return text ? this.crypto.encrypt(text) : null;
  }

  /**
   * A JSONB column is written as text. node-postgres turns a JavaScript array
   * into a Postgres array literal rather than JSON, which the column rejects
   * with `invalid input syntax for type json` - the error that stopped a
   * personnel file saving as soon as qualifications were added. Objects are
   * stringified here too, so both shapes travel the same way.
   */
  private asJson(value: unknown): string | null {
    if (value === undefined || value === null) return null;
    return JSON.stringify(value);
  }

  private decryptOptional(value: unknown): string {
    const text = this.str(value);
    if (!text) return '';
    try {
      return this.crypto.decrypt(text) || '';
    } catch {
      return '';
    }
  }

  private fullName(person: any): string {
    return [person?.firstName, person?.middleName, person?.surname]
      .map((part) => this.str(part))
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  /** CW-0001 style numbers, matching the owner's prototype. */
  private async nextStaffNumber(): Promise<string> {
    return `CW-${String(await this.nextStaffNumberValue()).padStart(4, '0')}`;
  }

  private async signedUrl(client: any, path: string | null | undefined): Promise<string | null> {
    if (!path) return null;
    try {
      const { data } = await client.storage.from(STAFF_BUCKET).createSignedUrl(path, SIGNED_URL_SECONDS);
      return data?.signedUrl ?? null;
    } catch {
      return null;
    }
  }

  private async uploadFile(
    client: any,
    staffId: string,
    folder: string,
    fileName: string,
    mimeType: string,
    dataBase64: string,
  ): Promise<string> {
    const extension = ALLOWED_MIME[String(mimeType || '').toLowerCase()];
    if (!extension) {
      throw new BadRequestException(`Unsupported document type: ${mimeType || 'unknown'}.`);
    }
    const raw = dataBase64.includes(',') ? dataBase64.split(',')[1] : dataBase64;
    const bytes = Buffer.from(raw || '', 'base64');
    if (!bytes.length) throw new BadRequestException(`The file "${fileName}" is empty.`);
    if (bytes.length > MAX_FILE_BYTES) {
      throw new BadRequestException(`"${fileName}" must be 10 MB or smaller.`);
    }
    const safeName = String(fileName || `document.${extension}`)
      .replace(/[^A-Za-z0-9._-]/g, '_')
      .slice(-80);
    const path = `staff/${staffId}/${folder}/${Date.now()}-${randomUUID().slice(0, 8)}-${safeName}`;
    const { error } = await client.storage.from(STAFF_BUCKET).upload(path, bytes, {
      contentType: mimeType,
      upsert: false,
    });
    if (error) throw new BadRequestException(`Could not store "${fileName}": ${error.message}`);
    return path;
  }

  private mapRecord(row: any, client: any) {
    return {
      id: row.id,
      name: this.fullName(row),
      staffNumber: row.staffNumber ?? row.staff_number,
      photoUrl: null as string | null,
      documentUrls: [] as Array<Record<string, any>>,
      personal: {
        firstName: row.firstName ?? row.first_name,
        middleName: row.middleName ?? row.middle_name ?? '',
        surname: row.surname,
        preferredName: row.preferredName ?? row.preferred_name ?? '',
        dateOfBirth: row.dateOfBirth ?? row.date_of_birth ?? '',
        gender: row.gender ?? '',
        nationality: row.nationality ?? '',
        idNumber: this.decryptOptional(row.idNumberEncrypted ?? row.id_number_encrypted),
        phone: row.phone,
        altPhone: row.altPhone ?? row.alt_phone ?? '',
        email: row.email ?? '',
        maritalStatus: row.maritalStatus ?? row.marital_status ?? '',
        address: row.address ?? row.residentialAddress ?? '',
        county: row.county ?? '',
      },
      employment: {
        employeeNumber: row.employeeNumber ?? row.employee_number ?? '',
        jobTitle: row.jobTitle ?? row.job_title,
        department: row.department,
        employmentType: row.employmentType ?? row.employment_type,
        startDate: row.startDate ?? row.start_date ?? '',
        probationPeriodMonths: row.probationPeriodMonths ?? row.probation_period_months ?? '',
        probationEnd: row.probationEnd ?? row.probation_end ?? '',
        contractStart: row.contractStart ?? row.contract_start ?? '',
        contractEnd: row.contractEnd ?? row.contract_end ?? '',
        reportingManager: row.reportingManager ?? row.reporting_manager ?? '',
        workStation: row.workStation ?? row.work_station ?? '',
        employmentStatus: row.employmentStatus ?? row.employment_status,
        salary: this.decryptOptional(row.salaryEncrypted ?? row.salary_encrypted),
        allowances: this.decryptOptional(row.allowancesEncrypted ?? row.allowances_encrypted),
        salaryMethod: row.salaryMethod ?? row.salary_method ?? '',
      },
      statutory: this.readStatutory(row.statutoryEncrypted ?? row.statutory_encrypted),
      emergencyContact: this.asRecord(row.emergencyContact ?? row.emergency_contact),
      nextOfKin: this.asRecord(row.nextOfKin ?? row.next_of_kin),
      qualifications: this.asList(row.qualifications),
      documents: this.asList(row.documents),
      verification: this.asRecord(row.verification),
      userId: row.userId ?? row.user_id ?? null,
      accountLinked: Boolean(row.userId ?? row.user_id),
      createdBy: row.createdBy ?? row.created_by ?? null,
      createdAt: row.createdAt ?? row.created_at,
      updatedAt: row.updatedAt ?? row.updated_at,
    };
  }

  private readStatutory(encrypted: unknown) {
    const json = this.decryptOptional(encrypted);
    if (!json) return null;
    try {
      return JSON.parse(json);
    } catch {
      return null;
    }
  }

  /**
   * A JSONB column can come back as a parsed array or as its raw text depending
   * on the driver path. Treating the text form as "not an array" would replace
   * what is stored with an empty list, so it is parsed before it is judged.
   */
  private asList(value: unknown): any[] {
    if (Array.isArray(value)) return [...value];
    if (typeof value === 'string' && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? [...parsed] : [];
      } catch {
        return [];
      }
    }
    return [];
  }

  /** The same for a JSONB object: a driver that hands back text is parsed. */
  private asRecord(value: unknown): any {
    if (value && typeof value === 'object') return value;
    if (typeof value === 'string' && value.trim()) {
      try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? parsed : null;
      } catch {
        return null;
      }
    }
    return null;
  }

  private async withUrls(record: any, client: any) {
    if (!client) return record;
    return {
      ...record,
      photoUrl: await this.signedUrl(client, (record as any).photoPath),
      documentUrls: await Promise.all(
        (record.documents ?? []).map(async (doc: any) => ({
          ...doc,
          url: await this.signedUrl(client, doc.path),
        })),
      ),
    };
  }

  /**
   * Registers a staff member as a personnel file. No user account is created or
   * activated: that is a separate administrator action (`linkAccount`).
   */
  async create(dto: CreateStaffRegistrationDto, context: { userId?: string } = {}) {
    const repository = this.repository();
    const client = this.prisma?.client;
    if (!client) throw new BadRequestException('Staff document storage is unavailable.');

    const personal = dto.personal;
    const employment = dto.employment;
    const staffNumber = this.str(employment.employeeNumber) || (await this.nextStaffNumber());

    const documents: Array<Record<string, any>> = [];
    const uploaded: string[] = [];
    let row: any = null;

    try {
      // The row is created first so every file lands under the real staff id.
      row = await repository.create({
        data: {
          staffNumber,
          firstName: this.str(personal.firstName),
          middleName: this.str(personal.middleName) || null,
          surname: this.str(personal.surname),
          preferredName: this.str(personal.preferredName) || null,
          dateOfBirth: this.asDate(personal.dateOfBirth, 'date of birth'),
          gender: this.str(personal.gender) || null,
          nationality: this.str(personal.nationality) || null,
          idNumberEncrypted: this.encryptOptional(personal.idNumber),
          phone: this.str(personal.phone),
          altPhone: this.str(personal.altPhone) || null,
          email: this.str(personal.email) || null,
          maritalStatus: this.str(personal.maritalStatus) || null,
          address: this.str(personal.address) || null,
          county: this.str(personal.county) || null,
          photoPath: null,
          employeeNumber: this.str(employment.employeeNumber) || staffNumber,
          jobTitle: this.str(employment.jobTitle),
          department: this.str(employment.department),
          employmentType: this.str(employment.employmentType),
          startDate: this.asDate(employment.startDate, 'start date'),
          probationPeriodMonths: this.months(employment.probationPeriodMonths),
          probationEnd: this.asDate(employment.probationEnd, 'probation end date'),
          contractStart: this.asDate(employment.contractStart, 'contract start date'),
          contractEnd: this.asDate(employment.contractEnd, 'contract end date'),
          reportingManager: this.str(employment.reportingManager) || null,
          workStation: this.str(employment.workStation) || null,
          employmentStatus: this.str(employment.employmentStatus) || 'Active',
          salaryEncrypted: this.encryptOptional(employment.salary),
          allowancesEncrypted: this.encryptOptional(employment.allowances),
          salaryMethod: this.str(employment.salaryMethod) || null,
          statutoryEncrypted: dto.statutory
            ? this.crypto.encrypt(JSON.stringify(dto.statutory))
            : null,
          emergencyContact: dto.emergencyContact ? this.asJson(dto.emergencyContact) : null,
          nextOfKin: dto.nextOfKin ? this.asJson(dto.nextOfKin) : null,
          qualifications: dto.qualifications?.length ? this.asJson(dto.qualifications) : null,
          documents: null,
          verification: dto.verification ? this.asJson(dto.verification) : null,
          userId: null,
          createdBy: context.userId || null,
        },
      });

      let photoPath: string | null = null;
      if (personal.photoBase64) {
        photoPath = await this.uploadFile(
          client,
          row.id,
          'photo',
          'staff-photo.png',
          'image/png',
          personal.photoBase64,
        );
        uploaded.push(photoPath);
      }

      for (const doc of dto.documents ?? []) {
        const path = await this.uploadFile(
          client,
          row.id,
          'documents',
          doc.fileName,
          doc.mimeType,
          doc.dataBase64,
        );
        uploaded.push(path);
        documents.push({
          category: this.str(doc.category),
          fileName: this.str(doc.fileName),
          mimeType: this.str(doc.mimeType),
          expiryDate: this.str(doc.expiryDate),
          path,
          uploadedAt: this.today(),
          verificationStatus: 'Pending',
        });
      }

      // Written as JSON text: node-postgres turns a JavaScript array into a
      // Postgres array literal, which a JSONB column rejects outright. This is
      // the second place documents are written, and the one that was still
      // failing after the update path was fixed.
      const updated = photoPath || documents.length
        ? await repository.update({
            where: { id: row.id },
            data: { photoPath, documents: documents.length ? this.asJson(documents) : null },
          })
        : row;

      return this.withUrls(
        { ...this.mapRecord(updated ?? row, client), photoPath, documents },
        client,
      );
    } catch (error) {
      if (uploaded.length) {
        try {
          await client.storage.from(STAFF_BUCKET).remove(uploaded);
        } catch {
          /* best effort */
        }
      }
      if (row?.id) {
        try {
          await repository.delete({ where: { id: row.id } });
        } catch {
          /* best effort */
        }
      }
      throw error;
    }
  }

  /**
   * Brings existing user accounts into the directory.
   *
   * Staff created before personnel files existed, or through account
   * provisioning alone, would otherwise be invisible. This reconciles on read
   * and is idempotent, so the directory is never empty while staff exist —
   * including before the one-off SQL backfill has been applied.
   */
  private async reconcileAccounts(): Promise<void> {
    try {
      const repository = this.repository();
      if (!this.prisma?.user?.findMany) return;

      const users = (await this.prisma.user.findMany({ take: 500 })) ?? [];
      if (!users.length) return;

      const registered = new Set(
        ((await repository.findMany({ take: 500 })) ?? [])
          .map((row: any) => String(row.userId ?? row.user_id ?? ''))
          .filter(Boolean),
      );
      const missing = users.filter(
        (user: any) => user?.id && !registered.has(String(user.id)),
      );
      if (!missing.length) return;

      let sequence = await this.nextStaffNumberValue();
      for (const user of missing) {
        const profile = this.prisma.staffProfile?.findUnique
          ? await this.prisma.staffProfile.findUnique({ where: { userId: user.id } })
          : null;

        const fullName = String(user.fullName ?? user.full_name ?? '').trim();
        const firstSpace = fullName.indexOf(' ');
        const firstName = firstSpace > 0 ? fullName.slice(0, firstSpace) : fullName || 'Staff';
        const surname = firstSpace > 0 ? fullName.slice(firstSpace + 1).trim() : '';
        const active = user.isActive !== false && user.approvalStatus === 'APPROVED';

        await repository.create({
          data: {
            staffNumber: `CW-${String(sequence++).padStart(4, '0')}`,
            firstName,
            middleName: null,
            surname: surname || firstName,
            phone: String(user.phone ?? '') || 'Not provided',
            email: user.email ? String(user.email) : null,
            jobTitle: profile?.jobTitle || this.titleFromRole(user.role),
            department: profile?.department ?? 'Administration',
            employmentType: 'Permanent',
            employmentStatus: active ? 'Active' : 'Suspended',
            startDate: this.asDate(profile?.dateJoined ?? user.createdAt, 'start date'),
            idNumberEncrypted: profile?.nationalIdEncrypted ?? null,
            // Written as JSON text: a bare list becomes a Postgres array
            // literal, which a JSONB column rejects.
            qualifications: profile?.qualifications ? this.asJson(profile.qualifications) : null,
            emergencyContact: profile?.emergencyContact ? this.asJson(profile.emergencyContact) : null,
            userId: user.id,
            createdBy: null,
          },
        });
      }
    } catch (err: any) {
      // Reconciliation is best effort: an unreadable account list must not stop
      // the directory from showing the personnel files that do exist.
      this.logger.warn(`Staff account reconciliation skipped: ${err?.message || err}`);
    }
  }

  /** e.g. DOCTOR_PSYCHIATRIST -> "Doctor Psychiatrist". */
  private titleFromRole(role: unknown): string {
    const text = this.str(role).replace(/_/g, ' ').toLowerCase();
    return text ? text.replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'Other';
  }

  /** Next free CW-#### number, without allocating one. */
  private async nextStaffNumberValue(): Promise<number> {
    const repository = this.repository();
    const rows = (await repository.findMany({ take: 500 })) ?? [];
    return rows.reduce((max: number, row: any) => {
      const match = /^CW-(\d+)$/.exec(String(row.staffNumber ?? row.staff_number ?? ''));
      return match ? Math.max(max, Number(match[1])) : max;
    }, 0) + 1;
  }

  async list(query?: StaffRegistrationQueryDto) {
    await this.reconcileAccounts();
    const repository = this.repository();
    const client = this.prisma?.client;
    const rows = (await repository.findMany({ orderBy: { createdAt: 'DESC' }, take: 500 })) ?? [];

    const needle = (query?.search ?? '').trim().toLowerCase();
    const filtered = rows.filter((row: any) => {
      const department = this.str(row.department);
      const status = this.str(row.employmentStatus ?? row.employment_status);
      if (query?.department && department !== query.department) return false;
      if (query?.status && status !== query.status) return false;
      if (!needle) return true;
      return [
        this.fullName(row),
        row.staffNumber ?? row.staff_number,
        row.jobTitle ?? row.job_title,
        department,
        row.email,
        row.phone,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });

    return Promise.all(
      filtered.map(async (row: any) => {
        const record = this.mapRecord(row, client);
        return {
          ...record,
          name: this.fullName(row),
          photoUrl: await this.signedUrl(client, row.photoPath ?? row.photo_path),
          statutory: undefined,
          documents: (record.documents ?? []).map((doc: any) => ({
            category: doc.category,
            fileName: doc.fileName,
            expiryDate: doc.expiryDate ?? '',
            uploadedAt: doc.uploadedAt ?? '',
          })),
        };
      }),
    );
  }

  async getOne(id: string) {
    const repository = this.repository();
    const client = this.prisma?.client;
    const row = await repository.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Staff registration ${id} not found.`);

    const record = this.mapRecord(row, client);
    const photoPath = row.photoPath ?? row.photo_path ?? null;
    return {
      ...record,
      name: this.fullName(row),
      photoUrl: await this.signedUrl(client, photoPath),
      documentUrls: await Promise.all(
        (record.documents ?? []).map(async (doc: any) => ({
          ...doc,
          url: await this.signedUrl(client, doc.path),
        })),
      ),
    };
  }

  /**
   * Completes or corrects a personnel file. Sections that are not sent are left
   * alone, so an administrator can fill in only what is missing on an existing
   * staff member's profile.
   */
  async update(id: string, dto: UpdateStaffRegistrationDto) {
    const repository = this.repository();
    const client = this.prisma?.client;
    const existing = await repository.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException(`Staff registration ${id} not found.`);

    const patch: Record<string, any> = {};
    const personal = dto.personal;
    const employment = dto.employment;

    if (personal) {
      const field = (key: string, current: any) =>
        personal[key as keyof typeof personal] !== undefined
          ? this.str(personal[key as keyof typeof personal]) || null
          : current;
      patch.firstName = field('firstName', existing.firstName ?? existing.first_name);
      patch.middleName = field('middleName', existing.middleName ?? existing.middle_name);
      patch.surname = field('surname', existing.surname);
      patch.preferredName = field('preferredName', existing.preferredName ?? existing.preferred_name);
      // Stored as TIMESTAMPTZ, so a value Postgres cannot read fails the write.
      patch.dateOfBirth =
        personal.dateOfBirth !== undefined
          ? this.asDate(personal.dateOfBirth, 'date of birth')
          : existing.dateOfBirth ?? existing.date_of_birth;
      patch.gender = field('gender', existing.gender);
      patch.nationality = field('nationality', existing.nationality);
      patch.phone = field('phone', existing.phone);
      patch.altPhone = field('altPhone', existing.altPhone ?? existing.alt_phone);
      patch.email = field('email', existing.email);
      patch.maritalStatus = field('maritalStatus', existing.maritalStatus ?? existing.marital_status);
      patch.address = field('address', existing.address ?? existing.residentialAddress);
      patch.county = field('county', existing.county);
      if (personal.idNumber !== undefined) {
        patch.idNumberEncrypted = this.encryptOptional(personal.idNumber);
      }
    }

    if (employment) {
      const field = (key: string, current: any) =>
        employment[key as keyof typeof employment] !== undefined
          ? this.str(employment[key as keyof typeof employment]) || null
          : current;
      patch.employeeNumber = field('employeeNumber', existing.employeeNumber ?? existing.employee_number);
      patch.jobTitle = field('jobTitle', existing.jobTitle ?? existing.job_title);
      patch.department = field('department', existing.department);
      patch.employmentType = field('employmentType', existing.employmentType ?? existing.employment_type);
      // The date columns are TIMESTAMPTZ and the probation length is an
      // INTEGER; a value Postgres cannot read fails the whole write with a
      // type error, so each is normalised or refused by name before it is sent.
      const dateField = (key: string, current: any, label: string) =>
        employment[key as keyof typeof employment] !== undefined
          ? this.asDate(employment[key as keyof typeof employment], label)
          : current;
      patch.startDate = dateField('startDate', existing.startDate ?? existing.start_date, 'start date');
      patch.probationPeriodMonths =
        employment.probationPeriodMonths !== undefined
          ? this.months(employment.probationPeriodMonths)
          : existing.probationPeriodMonths ?? existing.probation_period_months;
      patch.probationEnd = dateField(
        'probationEnd',
        existing.probationEnd ?? existing.probation_end,
        'probation end date',
      );
      patch.contractStart = dateField(
        'contractStart',
        existing.contractStart ?? existing.contract_start,
        'contract start date',
      );
      patch.contractEnd = dateField('contractEnd', existing.contractEnd ?? existing.contract_end, 'contract end date');
      patch.reportingManager = field('reportingManager', existing.reportingManager ?? existing.reporting_manager);
      patch.workStation = field('workStation', existing.workStation ?? existing.work_station);
      patch.employmentStatus = field(
        'employmentStatus',
        existing.employmentStatus ?? existing.employment_status,
      );
      patch.salaryMethod = field('salaryMethod', existing.salaryMethod ?? existing.salary_method);
      if (employment.salary !== undefined) {
        patch.salaryEncrypted = this.encryptOptional(employment.salary);
      }
      if (employment.allowances !== undefined) {
        patch.allowancesEncrypted = this.encryptOptional(employment.allowances);
      }
    }

    if (dto.statutory) patch.statutoryEncrypted = this.crypto.encrypt(JSON.stringify(dto.statutory));
    if (dto.emergencyContact) patch.emergencyContact = this.asJson(dto.emergencyContact);
    if (dto.nextOfKin) patch.nextOfKin = this.asJson(dto.nextOfKin);
    if (dto.qualifications) {
      patch.qualifications = dto.qualifications.length ? this.asJson(dto.qualifications) : null;
    }
    if (dto.verification) patch.verification = this.asJson(dto.verification);

    // Photographs and documents are appended, never silently discarded.
    const uploaded: string[] = [];
    try {
      if (personal?.removePhoto) {
        // Clearing the photograph is a write like any other: the file goes and
        // the reference with it, so the record stops pointing at storage that
        // no longer exists.
        const previous = existing.photoPath ?? existing.photo_path ?? null;
        patch.photoPath = null;
        if (previous && client) {
          try {
            await client.storage.from(STAFF_BUCKET).remove([previous]);
          } catch {
            /* best effort */
          }
        }
      } else if (personal?.photoBase64) {
        patch.photoPath = await this.uploadFile(
          client,
          id,
          'photo',
          'staff-photo.png',
          'image/png',
          personal.photoBase64,
        );
        uploaded.push(patch.photoPath);
      }

      if (dto.documents?.length) {
        const stored = this.asList(existing.documents);
        for (const doc of dto.documents) {
          const path = await this.uploadFile(client, id, 'documents', doc.fileName, doc.mimeType, doc.dataBase64);
          uploaded.push(path);
          stored.push({
            category: this.str(doc.category),
            fileName: this.str(doc.fileName),
            mimeType: this.str(doc.mimeType),
            expiryDate: this.str(doc.expiryDate),
            path,
            uploadedAt: this.today(),
            verificationStatus: 'Pending',
          });
        }
        patch.documents = this.asJson(stored);
      }

      // Nothing to write would build `UPDATE ... SET  WHERE ...`, which is a
      // syntax error and surfaces as a 500. An edit that only reads is fine.
      const updated = Object.keys(patch).length
        ? await this.writeRecord(() => repository.update({ where: { id }, data: patch }))
        : existing;
      return this.getOne(id).then((record) => record ?? this.mapRecord(updated, client));
    } catch (error) {
      if (uploaded.length) {
        try {
          await client.storage.from(STAFF_BUCKET).remove(uploaded);
        } catch {
          /* best effort */
        }
      }
      throw error;
    }
  }

  /**
   * Links (or unlinks) a system account to a registered staff member. This is
   * the separate "activate access" step an authorised administrator performs.
   */
  async linkAccount(id: string, dto: LinkStaffAccountDto) {
    const repository = this.repository();
    const row = await repository.findUnique({ where: { id } });
    if (!row) throw new NotFoundException(`Staff registration ${id} not found.`);

    const userId = dto.unlink ? null : dto.userId || null;
    if (!dto.unlink && !userId) {
      throw new BadRequestException('Provide the user id to link, or mark the request as an unlink.');
    }
    const updated = await repository.update({ where: { id }, data: { userId } });
    return this.mapRecord(updated, this.prisma?.client);
  }
}
