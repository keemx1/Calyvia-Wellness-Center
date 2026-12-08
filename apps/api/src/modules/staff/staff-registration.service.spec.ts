import { BadRequestException } from '@nestjs/common';

import { StaffRegistrationService } from './staff-registration.service';
import { CreateStaffRegistrationDto } from './dto/staff-registration.dto';

describe('StaffRegistrationService (digital personnel file)', () => {
  let rows: any[];
  let repository: any;
  let storage: any;
  let prisma: any;
  let crypto: any;
  let service: StaffRegistrationService;

  const personal = {
    firstName: 'Grace',
    middleName: 'Wairimu',
    surname: 'Wanjiku',
    idNumber: '29104567',
    phone: '0712345678',
    email: 'grace@example.co.ke',
    gender: 'Female',
    county: 'Kiambu',
  };

  const employment = {
    jobTitle: 'Counsellor',
    department: 'Counselling',
    employmentType: 'Permanent',
    startDate: '2026-12-01',
    employmentStatus: 'Active',
  };

  const dto: CreateStaffRegistrationDto = {
    personal,
    employment,
  } as CreateStaffRegistrationDto;

  beforeEach(() => {
    rows = [];
    let counter = 0;
    repository = {
      findMany: jest.fn(async () => rows),
      findUnique: jest.fn(async ({ where }: any) => rows.find((row) => row.id === where.id) ?? null),
      create: jest.fn(async ({ data }: any) => {
        const row = { id: `staff-${++counter}`, createdAt: new Date().toISOString(), ...data };
        rows.push(row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const row = rows.find((item) => item.id === where.id);
        Object.assign(row, data);
        return row;
      }),
      delete: jest.fn(async ({ where }: any) => {
        rows = rows.filter((row) => row.id !== where.id);
        return { id: where.id };
      }),
    };
    storage = {
      upload: jest.fn(async () => ({ error: null })),
      remove: jest.fn(async () => ({ error: null })),
      createSignedUrl: jest.fn(async () => ({ data: { signedUrl: 'https://signed.test/file' } })),
    };
    prisma = {
      staffRegistration: repository,
      user: { create: jest.fn(), findMany: jest.fn(async () => []) },
      client: { storage: { from: () => storage } },
    };
    crypto = {
      // Base64 stands in for the real cipher so "stored, not in the clear" is testable.
      encrypt: jest.fn((value: string) => `enc:${Buffer.from(String(value), 'utf8').toString('base64')}`),
      decrypt: jest.fn((value: string) => {
        const text = String(value ?? '');
        return text.startsWith('enc:')
          ? Buffer.from(text.slice(4), 'base64').toString('utf8')
          : text;
      }),
    };
    service = new StaffRegistrationService(prisma as any, crypto as any);
  });

  it('registers a personnel file without creating or activating a system account', async () => {
    const created = await service.create(dto, { userId: 'admin-1' });

    expect(created.staffNumber).toBe('CW-0001');
    expect(created.name).toBe('Grace Wairimu Wanjiku');
    expect(created.userId).toBeNull();
    expect(created.accountLinked).toBe(false);
    // The separation is deliberate: saving a profile must never provision access.
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(repository.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: null, createdBy: 'admin-1' }),
    });
  });

  it('numbers each registration CW-0001, CW-0002 … as in the prototype', async () => {
    await service.create(dto);
    await service.create(dto);

    expect(rows.map((row) => row.staffNumber)).toEqual(['CW-0001', 'CW-0002']);
  });

  it('encrypts the ID number, salary and statutory identifiers instead of storing them plainly', async () => {
    await service.create({
      ...dto,
      employment: { ...employment, salary: '120000', allowances: '8000' },
      statutory: { kraPin: 'A001234567X', accountNumber: '0100 222 333' },
    } as CreateStaffRegistrationDto);

    const stored = rows[0];
    expect(stored.idNumberEncrypted).toMatch(/^enc:/);
    expect(stored.idNumberEncrypted).not.toContain('29104567');
    expect(stored.salaryEncrypted).toMatch(/^enc:/);
    expect(stored.salaryEncrypted).not.toContain('120000');
    expect(stored.allowancesEncrypted).toMatch(/^enc:/);
    expect(stored.statutoryEncrypted).toMatch(/^enc:/);
    expect(stored.statutoryEncrypted).not.toContain('A001234567X');
    expect(JSON.stringify(stored)).not.toContain('0100 222 333');
  });

  it('keeps the emergency contact and next of kin as separate records', async () => {
    await service.create({
      ...dto,
      emergencyContact: { fullName: 'Peter Otieno', relationship: 'Spouse', phone: '0722000111' },
      nextOfKin: { fullName: 'Mary Wanjiku', relationship: 'Mother', phone: '0733000222' },
    } as CreateStaffRegistrationDto);

    expect(JSON.parse(rows[0].emergencyContact).fullName).toBe('Peter Otieno');
    expect(JSON.parse(rows[0].nextOfKin).fullName).toBe('Mary Wanjiku');

    // Written as JSON text, read back as objects: that is what the UI expects.
    const record = await service.getOne(rows[0].id);
    expect(record.emergencyContact.fullName).toBe('Peter Otieno');
    expect(record.nextOfKin.fullName).toBe('Mary Wanjiku');
  });

  it('stores supporting documents in the private staff bucket and records their metadata', async () => {
    const created = await service.create({
      ...dto,
      documents: [
        {
          category: 'National ID / Passport copy',
          fileName: 'id.pdf',
          mimeType: 'application/pdf',
          dataBase64: 'data:application/pdf;base64,JVBERi0xLjQ=',
          expiryDate: '2028-01-01',
        },
      ],
    } as CreateStaffRegistrationDto);

    expect(storage.upload).toHaveBeenCalledWith(
      expect.stringContaining(`staff/${rows[0].id}/documents/`),
      expect.any(Buffer),
      { contentType: 'application/pdf', upsert: false },
    );
    expect(created.documents[0]).toMatchObject({
      category: 'National ID / Passport copy',
      fileName: 'id.pdf',
      expiryDate: '2028-01-01',
    });

    // What actually reached the column is what matters: a list must arrive as
    // JSON text, because node-postgres writes a bare array as a Postgres array
    // literal and the JSONB column rejects it. Asserting only on the response
    // hid that, and a staff member with documents could not be created.
    expect(typeof rows[0].documents).toBe('string');
    expect(JSON.parse(rows[0].documents)[0].fileName).toBe('id.pdf');
  });

  it('rejects a document type the personnel file does not accept', async () => {
    await expect(
      service.create({
        ...dto,
        documents: [
          {
            category: 'Other supporting document',
            fileName: 'run.exe',
            mimeType: 'application/x-msdownload',
            dataBase64: 'AAAA',
          },
        ],
      } as CreateStaffRegistrationDto),
    ).rejects.toThrow(BadRequestException);

    expect(rows).toHaveLength(0);
    expect(repository.delete).toHaveBeenCalled();
  });

  it('rolls the record back when a document upload fails', async () => {
    storage.upload.mockRejectedValueOnce(new Error('bucket unavailable'));

    await expect(
      service.create({
        ...dto,
        documents: [
          {
            category: 'Updated CV',
            fileName: 'cv.pdf',
            mimeType: 'application/pdf',
            dataBase64: 'JVBERi0xLjQ=',
          },
        ],
      } as CreateStaffRegistrationDto),
    ).rejects.toThrow('bucket unavailable');

    expect(rows).toHaveLength(0);
    expect(repository.delete).toHaveBeenCalled();
  });

  it('lists the directory without exposing statutory or banking details', async () => {
    await service.create({
      ...dto,
      statutory: { kraPin: 'A001234567X', accountNumber: '0100 222 333' },
    } as CreateStaffRegistrationDto);

    const directory = await service.list();

    expect(directory).toHaveLength(1);
    expect(directory[0]).toMatchObject({ name: 'Grace Wairimu Wanjiku', staffNumber: 'CW-0001' });
    expect(JSON.stringify(directory)).not.toContain('A001234567X');
    expect(JSON.stringify(directory)).not.toContain('0100 222 333');
  });

  it('returns the decrypted personnel file on the profile view', async () => {
    await service.create({
      ...dto,
      statutory: { kraPin: 'A001234567X' },
    } as CreateStaffRegistrationDto);

    const profile = await service.getOne(rows[0].id);

    expect(profile.personal.idNumber).toBe('29104567');
    expect(profile.statutory.kraPin).toBe('A001234567X');
  });

  it('brings existing staff accounts into the directory so it is never empty', async () => {
    // Staff provisioned as accounts before personnel files existed.
    prisma.user.findMany.mockResolvedValue([
      { id: 'user-1', fullName: 'Anthony Kiragu', email: 'anthony@example.co.ke', phone: '0712000001', role: 'COUNSELLOR', isActive: true, approvalStatus: 'APPROVED' },
      { id: 'user-2', fullName: 'Dr Arthur Mugu', email: 'arthur@example.co.ke', phone: '0712000002', role: 'DOCTOR_PSYCHIATRIST', isActive: true, approvalStatus: 'APPROVED' },
    ]);
    (prisma as any).staffProfile = {
      findUnique: jest.fn(async ({ where }: any) =>
        where.userId === 'user-1'
          ? { jobTitle: 'Addiction Counsellor', department: 'Counselling', dateJoined: '2026-01-05' }
          : null,
      ),
    };

    const directory = await service.list();

    expect(directory).toHaveLength(2);
    expect(directory.map((row: any) => row.staffNumber).sort()).toEqual(['CW-0001', 'CW-0002']);
    // Profile details are used where they exist; the account role otherwise.
    const counsellor = directory.find((row: any) => row.name === 'Anthony Kiragu');
    expect(counsellor).toMatchObject({ accountLinked: true });
    expect(counsellor.employment).toMatchObject({
      jobTitle: 'Addiction Counsellor',
      department: 'Counselling',
    });
    const doctor = directory.find((row: any) => row.name === 'Dr Arthur Mugu');
    expect(doctor).toMatchObject({ accountLinked: true });
    expect(doctor.employment).toMatchObject({
      jobTitle: 'Doctor Psychiatrist',
      department: 'Administration',
    });
  });

  it('does not duplicate accounts that already have a personnel file', async () => {
    prisma.user.findMany.mockResolvedValue([
      { id: 'user-1', fullName: 'Anthony Kiragu', phone: '0712000001', role: 'COUNSELLOR', isActive: true, approvalStatus: 'APPROVED' },
    ]);
    await service.create(dto);
    await repository.update({
      where: { id: rows[0].id },
      data: { userId: 'user-1' },
    });

    const directory = await service.list();

    expect(directory).toHaveLength(1);
    expect(directory[0]).toMatchObject({ staffNumber: 'CW-0001', accountLinked: true });
  });

  it('links and unlinks a system account as a separate administrator action', async () => {
    const created = await service.create(dto);

    const linked = await service.linkAccount(created.id, { userId: 'user-9' } as any);
    expect(linked.userId).toBe('user-9');
    expect(linked.accountLinked).toBe(true);

    const unlinked = await service.linkAccount(created.id, { unlink: true } as any);
    expect(unlinked.userId).toBeNull();
    expect(unlinked.accountLinked).toBe(false);
  });

  it('does not build an empty UPDATE when an edit changes no fields', async () => {
    const created = await service.create(dto);
    repository.update.mockClear();

    await service.update(created.id, {} as any);

    // `UPDATE ... SET  WHERE ...` is a syntax error, so an edit that writes
    // nothing must not reach the database at all.
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('keeps documents already on file when new ones are appended', async () => {
    const created = await service.create(dto);
    // A JSONB column can come back as raw text rather than a parsed array.
    // Reading that as "no documents" would drop what is already stored.
    rows[0].documents = JSON.stringify([
      { category: 'ID', fileName: 'id-front.jpg', mimeType: 'image/jpeg', path: 'a/id-front.jpg' },
    ]);

    await service.update(created.id, {
      documents: [
        {
          category: 'Certificate',
          fileName: 'cert.pdf',
          mimeType: 'application/pdf',
          dataBase64: 'aGVsbG8=',
        },
      ],
    } as any);

    expect(typeof rows[0].documents).toBe('string');
    const stored = JSON.parse(rows[0].documents);
    expect(stored).toHaveLength(2);
    expect(stored[0].fileName).toBe('id-front.jpg');
    expect(stored[1].fileName).toBe('cert.pdf');
  });

  describe('values the database would reject', () => {
    beforeEach(async () => {
      await service.create(dto);
    });

    it('reduces a written-out probation length to the number the INTEGER column takes', async () => {
      await service.update(rows[0].id, {
        employment: { probationPeriodMonths: '3 months' },
      } as any);

      expect(rows[0].probationPeriodMonths).toBe(3);
    });

    it('accepts a day-first date and stores the day the column expects', async () => {
      await service.update(rows[0].id, {
        employment: { startDate: '01/12/2026', contractEnd: '2027-01-31' },
      } as any);

      expect(rows[0].startDate).toBe('2026-12-01');
      expect(rows[0].contractEnd).toBe('2027-01-31');
    });

    it('refuses a date it cannot read, naming the field, instead of failing the save', async () => {
      await expect(
        service.update(rows[0].id, { employment: { startDate: 'sometime in June' } } as any),
      ).rejects.toThrow(/not a date start date accepts/);
    });

    it('refuses a calendar date that does not exist', async () => {
      // JavaScript rolls 31 February over to 3 March silently; the database
      // rejects it and the whole save fails. It has to be caught here.
      await expect(
        service.update(rows[0].id, { employment: { contractEnd: '31/02/2026' } } as any),
      ).rejects.toThrow(/not a real date/);
    });

    it('removes the photograph on request and clears the reference', async () => {
      rows[0].photoPath = 'staff/pt-1/photo/staff-photo.png';

      await service.update(rows[0].id, { personal: { removePhoto: true } } as any);

      expect(rows[0].photoPath).toBeNull();
      expect(storage.remove).toHaveBeenCalledWith(['staff/pt-1/photo/staff-photo.png']);
    });

    it('writes a list to a JSONB column as JSON, not as a Postgres array', async () => {
      // node-postgres turns a JavaScript array into a Postgres array literal.
      // A JSONB column rejects that with "invalid input syntax for type json",
      // which is what stopped this save once qualifications were filled in.
      await service.update(rows[0].id, {
        qualifications: [{ academicLevel: 'Degree', course: 'BSc Nursing' }],
      } as any);

      expect(typeof rows[0].qualifications).toBe('string');
      expect(JSON.parse(rows[0].qualifications)).toEqual([
        { academicLevel: 'Degree', course: 'BSc Nursing' },
      ]);
    });

    it('reports a database type error as something the owner can act on', async () => {
      repository.update.mockRejectedValueOnce(
        new Error('invalid input syntax for type integer: "soon"'),
      );

      await expect(
        service.update(rows[0].id, { employment: { jobTitle: 'Counsellor' } } as any),
      ).rejects.toThrow(/is not in a form the record accepts/);
    });

    it('names the column when the database says which one is wrong', async () => {
      repository.update.mockRejectedValueOnce(
        new Error(
          'null value in column "job_title" of relation "staff_registrations" violates not-null constraint',
        ),
      );

      await expect(
        service.update(rows[0].id, { employment: { department: 'Nursing' } } as any),
      ).rejects.toThrow(/the value for job title is not in a form the record accepts/);
    });
  });
});
