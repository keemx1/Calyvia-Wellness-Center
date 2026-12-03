import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateStaffRegistrationDto, UpdateStaffRegistrationDto } from './staff-registration.dto';

/**
 * Registration is strict; completing a personnel file must not be. An
 * administrator topping up a backfilled staff member's record sends only the
 * fields being corrected, and the create-mode mandatory fields must not block
 * that save.
 */
const collect = (errors: any[]): string[] =>
  errors.flatMap((error) => [
    ...(Object.values(error.constraints ?? {}) as string[]),
    ...collect(error.children ?? []),
  ]);

describe('staff registration DTOs', () => {
  it('requires the identity and employment fields on a new registration', async () => {
    const dto = plainToInstance(CreateStaffRegistrationDto, {
      personal: { firstName: 'Grace', surname: 'Wanjiku' },
      employment: {},
    });

    const messages = collect(await validate(dto));
    // The prototype's mandatory rule: names, ID, phone, email, job, department,
    // employment type and start date.
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/idNumber/),
        expect.stringMatching(/phone/),
        expect.stringMatching(/email/),
      ]),
    );
  });

  it('accepts a partial update that only corrects an address', async () => {
    const dto = plainToInstance(UpdateStaffRegistrationDto, {
      personal: { address: 'Ruiru, Kiambu' },
    });

    expect(collect(await validate(dto))).toEqual([]);
  });

  it('accepts an update that fills in only the missing statutory details', async () => {
    const dto = plainToInstance(UpdateStaffRegistrationDto, {
      statutory: { kraPin: 'A001234567X' },
    });

    expect(collect(await validate(dto))).toEqual([]);
  });

  it('accepts an update with no identity fields at all, as backfilled records have', async () => {
    // Backfilled accounts arrive without an ID number or email. Topping one up
    // must not be blocked by the create-mode mandatory rule.
    const dto = plainToInstance(UpdateStaffRegistrationDto, {
      personal: { phone: '0712345678' },
    });

    expect(collect(await validate(dto))).toEqual([]);
  });

  it('still rejects an update with an unknown role on account provisioning', async () => {
    const { ProvisionStaffAccountDto } = await import('./staff-registration.dto');
    const dto = plainToInstance(ProvisionStaffAccountDto, {
      role: 'NOT_A_ROLE',
      initialPassword: 'TempPass2026!',
    });

    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });
});
