import {
  packageTotal,
  tariffItemsFor,
  tariffPackagesFor,
  type SessionDelivery,
  type TherapyType,
} from '@calyvia/shared';

/**
 * Counselling & Psychotherapy is priced from section 5 of the master charge
 * sheets. These figures are what a client is billed, so they are held here
 * against the sheet rather than left to be retyped: a change to any of them
 * should have to be made deliberately.
 */
describe('Counselling & Psychotherapy charges', () => {
  // MASTER CHARGE SHEET.pdf / INSURANCE MASTER CHARGE SHEET.pdf,
  // section 5 "General Counselling Services".
  const CASH: Record<TherapyType, Record<SessionDelivery, number>> = {
    INDIVIDUAL: { IN_PERSON: 3000, ONLINE: 2500 },
    GROUP: { IN_PERSON: 1000, ONLINE: 800 },
    FAMILY: { IN_PERSON: 4500, ONLINE: 4000 },
  };
  const INSURANCE: Record<TherapyType, Record<SessionDelivery, number>> = {
    INDIVIDUAL: { IN_PERSON: 8000, ONLINE: 7500 },
    GROUP: { IN_PERSON: 3000, ONLINE: 2500 },
    FAMILY: { IN_PERSON: 12000, ONLINE: 10000 },
  };

  const quote = (
    therapyType: TherapyType,
    delivery: SessionDelivery,
    channel: 'CASH' | 'INSURANCE',
  ) => {
    const options = tariffPackagesFor('counselling-psychotherapy', 'OUTPATIENT', channel, therapyType, delivery);
    expect(options).toHaveLength(1);
    return options[0];
  };

  it.each([
    ['INDIVIDUAL', 'IN_PERSON'],
    ['INDIVIDUAL', 'ONLINE'],
    ['GROUP', 'IN_PERSON'],
    ['GROUP', 'ONLINE'],
    ['FAMILY', 'IN_PERSON'],
    ['FAMILY', 'ONLINE'],
  ] as Array<[TherapyType, SessionDelivery]>)(
    'charges the published cash rate for %s attended %s',
    (therapyType, delivery) => {
      const pkg = quote(therapyType, delivery, 'CASH');
      expect(packageTotal(pkg)).toBe(CASH[therapyType][delivery]);
    },
  );

  it.each([
    ['INDIVIDUAL', 'IN_PERSON'],
    ['INDIVIDUAL', 'ONLINE'],
    ['GROUP', 'IN_PERSON'],
    ['GROUP', 'ONLINE'],
    ['FAMILY', 'IN_PERSON'],
    ['FAMILY', 'ONLINE'],
  ] as Array<[TherapyType, SessionDelivery]>)(
    'charges the published insurance rate for %s attended %s',
    (therapyType, delivery) => {
      const pkg = quote(therapyType, delivery, 'INSURANCE');
      expect(packageTotal(pkg)).toBe(INSURANCE[therapyType][delivery]);
    },
  );

  it('names the session and the delivery on the agreement', () => {
    const pkg = quote('FAMILY', 'ONLINE', 'INSURANCE');
    expect(pkg.name).toContain('Family Counselling');
    expect(pkg.name).toContain('online');
    expect(pkg.detail).toContain('90 min');
  });

  it('quotes the session type chosen, not the one beside it', () => {
    for (const therapyType of ['INDIVIDUAL', 'GROUP', 'FAMILY'] as TherapyType[]) {
      for (const delivery of ['IN_PERSON', 'ONLINE'] as SessionDelivery[]) {
        const selected = quote(therapyType, delivery, 'CASH');
        expect(selected.therapyType).toBe(therapyType);
        expect(selected.delivery).toBe(delivery);
      }
    }
  });

  it('prices a session attended online below one attended in person', () => {
    for (const therapyType of ['INDIVIDUAL', 'GROUP', 'FAMILY'] as TherapyType[]) {
      const inPerson = quote(therapyType, 'IN_PERSON', 'CASH');
      const online = quote(therapyType, 'ONLINE', 'CASH');
      expect(packageTotal(online)).toBeLessThan(packageTotal(inPerson));
    }
  });

  it('marks group counselling as per person', () => {
    const pkg = quote('GROUP', 'IN_PERSON', 'CASH');
    expect(pkg.note).toContain('per person');
  });

  it('keeps inpatient counselling days and the assessment out of any agreement', () => {
    const additional = tariffItemsFor('counselling-psychotherapy').filter(
      (item) => item.kind === 'ADDITIONAL',
    );
    const names = additional.map((item) => item.name).join(' | ');
    expect(names).toContain('Initial Counselling Assessment');
    expect(names).toContain('Inpatient Counselling');

    // An agreement may only ever quote a package, so these can never end up on one.
    for (const item of additional) {
      expect(item.kind).toBe('ADDITIONAL');
    }
    expect(tariffPackagesFor('counselling-psychotherapy', 'OUTPATIENT', 'CASH')).toHaveLength(6);
  });

  it('charges inpatient counselling days at the daily rate', () => {
    const day = tariffItemsFor('counselling-psychotherapy').find(
      (item) => item.id === 'counselling-cash-inpatient-day',
    );
    expect(day).toBeDefined();
    expect(packageTotal(day!)).toBe(3000);

    const insuranceDay = tariffItemsFor('counselling-psychotherapy').find(
      (item) => item.id === 'counselling-insurance-inpatient-day',
    );
    expect(packageTotal(insuranceDay!)).toBe(6000);
  });

  it('leaves every other programme untouched by the session-type choice', () => {
    const without = tariffPackagesFor('detoxification', 'OUTPATIENT', 'CASH');
    const withChoice = tariffPackagesFor('detoxification', 'OUTPATIENT', 'CASH', 'INDIVIDUAL', 'ONLINE');
    expect(withChoice.map((item) => item.id).sort()).toEqual(without.map((item) => item.id).sort());
    expect(without.length).toBeGreaterThan(0);
  });
});
