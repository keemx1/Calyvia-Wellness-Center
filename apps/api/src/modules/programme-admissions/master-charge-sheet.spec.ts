import { TARIFF_PACKAGES, packageTotal, tariffPackageById } from '@calyvia/shared';

/**
 * The master charge sheets are what a client is billed: the cash schedule for
 * M-Pesa and cash, the private-insurance schedule for insurance. Choosing one
 * payer must never quote the other's figure, so every rate below is held
 * against the sheet it came from.
 */
describe('master charge sheet rates', () => {
  const total = (id: string) => {
    const pkg = tariffPackageById(id);
    if (!pkg) throw new Error(`No package ${id} on the master charge sheet.`);
    return packageTotal(pkg);
  };

  describe('cash and M-Pesa (MASTER CHARGE SHEET.pdf)', () => {
    it.each<[string, number]>([
      ['rehab-cash-three-months', 260000],
      ['detox-outpatient', 20000],
      ['detox-inpatient', 30000],
      ['detox-extra-day', 3000],
      ['teen-assessment', 3000],
      ['teen-essentials', 9000],
      ['teen-transformation', 16000],
      ['teen-behavioural-change', 20000],
      ['teen-substance-use-support', 20000],
      ['teen-complete-family', 23000],
      ['aftercare-phase-1', 22500],
      ['aftercare-phase-2', 15000],
      ['aftercare-complete', 37500],
      ['aftercare-psychiatric-consultation', 5000],
    ])('charges %s at KES %d', (id, amount) => {
      expect(total(id)).toBe(amount);
    });
  });

  describe('insurance (INSURANCE MASTER CHARGE SHEET.pdf)', () => {
    it.each<[string, number]>([
      ['rehab-insurance-three-months', 480000],
      ['detox-insurance-outpatient', 35000],
      ['detox-insurance-inpatient', 60000],
      ['detox-insurance-extra-day', 6000],
      ['teen-assessment-insurance', 6000],
      ['teen-essentials-insurance', 16000],
      ['teen-transformation-insurance', 35000],
      ['teen-behavioural-change-insurance', 40000],
      ['teen-substance-use-support-insurance', 42000],
      ['teen-complete-family-insurance', 55000],
      ['aftercare-phase-1-insurance', 60000],
      ['aftercare-phase-2-insurance', 45000],
      ['aftercare-complete-insurance', 105000],
      ['aftercare-psychiatric-consultation-insurance', 10000],
    ])('charges %s at KES %d', (id, amount) => {
      expect(total(id)).toBe(amount);
    });
  });

  it('prices every month of the residential programme as published', () => {
    const cash = tariffPackageById('rehab-cash-three-months')!;
    expect(cash.periods.map((period) => packageTotal({ ...cash, periods: [period] }))).toEqual([
      100000, 80000, 80000,
    ]);

    const insurance = tariffPackageById('rehab-insurance-three-months')!;
    expect(insurance.periods.map((period) => packageTotal({ ...insurance, periods: [period] }))).toEqual([
      180000, 150000, 150000,
    ]);
  });

  it('quotes every agreement package from one schedule or the other', () => {
    // A shared rate is the bug this suite exists to prevent: it bills an
    // insurance client the cash figure, or the reverse.
    const shared = TARIFF_PACKAGES.filter((item) => item.kind === 'PACKAGE' && item.channel === 'ANY');
    expect(shared.map((item) => item.id)).toEqual([]);
  });

  it('never quotes an insurance client less than a cash client', () => {
    // Matching on the name with its payer suffix removed, so every insurance
    // package is checked against its own cash counterpart and none is missed.
    const baseName = (name: string) => name.replace(/ - (cash|insurance)$/, '');
    const cashByName = new Map(
      TARIFF_PACKAGES.filter((item) => item.kind === 'PACKAGE' && item.channel === 'CASH').map((item) => [
        baseName(item.name),
        item,
      ]),
    );

    for (const insurance of TARIFF_PACKAGES.filter(
      (item) => item.kind === 'PACKAGE' && item.channel === 'INSURANCE',
    )) {
      const cash = cashByName.get(baseName(insurance.name));
      if (!cash) throw new Error(`No cash counterpart for ${insurance.name}.`);
      expect(packageTotal(insurance)).toBeGreaterThanOrEqual(packageTotal(cash));
    }
  });

  it('has an insurance twin for every cash package', () => {
    const cash = TARIFF_PACKAGES.filter((item) => item.kind === 'PACKAGE' && item.channel === 'CASH');
    const insurance = TARIFF_PACKAGES.filter((item) => item.kind === 'PACKAGE' && item.channel === 'INSURANCE');
    expect(insurance).toHaveLength(cash.length);

    // Every programme offered to a cash payer is offered to an insurer too, so
    // none can fall back to the other schedule.
    for (const programmeId of new Set(cash.map((item) => item.programmeId))) {
      expect(insurance.some((item) => item.programmeId === programmeId)).toBe(true);
    }
  });
});
