/**
 * Calyvia Wellness Center programme tariffs: the single source for what each
 * programme costs. The admin wizards, the payment agreement PDF, the admission
 * invoice and the automatic billing run all read from here, so a client is
 * always charged what the published schedule says.
 *
 * Amounts are KES. A package is made of monthly (or single) periods; each
 * period lists the services that make up its amount. Packages marked
 * ADDITIONAL are one-off services invoiced separately, never in an agreement.
 */

export type ProgrammeMode = 'INPATIENT' | 'OUTPATIENT';
export type ProgrammeId =
  | 'rehabilitation'
  | 'teen-wellness'
  | 'detoxification'
  | 'counselling-psychotherapy'
  | 'recovery-aftercare';
/** Which fee schedule applies: cash-paying clients or insurance clients. */
export type PaymentChannel = 'CASH' | 'INSURANCE';
/**
 * Counselling & Psychotherapy is booked by session type. The charge sheet
 * prices these three differently, so the choice drives the charge.
 */
export type TherapyType = 'INDIVIDUAL' | 'GROUP' | 'FAMILY';
/** The General Counselling table prices sessions delivered in person and online separately. */
export type SessionDelivery = 'IN_PERSON' | 'ONLINE';

export interface ProgrammeLineItem {
  description: string;
  quantity: number;
  unitPriceKES: number;
}

export interface ProgrammePeriod {
  label: string;
  lines: ProgrammeLineItem[];
}

export interface ProgrammePackage {
  id: string;
  programmeId: ProgrammeId;
  name: string;
  detail: string;
  /** INPATIENT and OUTPATIENT schedules are separate; ANY applies to both. */
  mode: ProgrammeMode | 'ANY';
  /** CASH and INSURANCE schedules are separate; ANY applies to every payer. */
  channel: PaymentChannel | 'ANY';
  kind: 'PACKAGE' | 'ADDITIONAL';
  /** Set on counselling packages: which session type this prices. */
  therapyType?: TherapyType;
  /** Set on counselling packages: in person or online. */
  delivery?: SessionDelivery;
  periods: ProgrammePeriod[];
  includes?: string[];
  note?: string;
  source: string;
}

export interface ProgrammeService {
  id: ProgrammeId;
  name: string;
  description: string;
  modes: ProgrammeMode[];
  note?: string;
}

export const PROGRAMME_SERVICES: ProgrammeService[] = [
  {
    id: 'rehabilitation',
    name: 'Rehabilitation',
    description:
      'Three-month residential rehabilitation programme with assessment, counselling, nursing care, psychiatric review and aftercare planning.',
    modes: ['INPATIENT', 'OUTPATIENT'],
    note: 'Outpatient rehabilitation has no published charge sheet yet, so it cannot be invoiced or put on a payment agreement.',
  },
  {
    id: 'teen-wellness',
    name: 'Teen Wellness',
    description:
      'Counselling and guidance for teenagers aged 13-19 covering emotional wellbeing, behaviour, family relationships and substance-use concerns.',
    modes: ['OUTPATIENT'],
    note: 'Published packages are outpatient. The KES 3,000 assessment is charged separately for packages 02-06.',
  },
  {
    id: 'detoxification',
    name: 'Detoxification',
    description:
      'Standalone outpatient and inpatient detoxification with clinical assessment, withdrawal monitoring, counselling and completion recommendations.',
    modes: ['INPATIENT', 'OUTPATIENT'],
    note: 'Medication, laboratory investigations and external specialist or medical services are billed separately, only when required and provided.',
  },
  {
    id: 'counselling-psychotherapy',
    name: 'Counselling & Psychotherapy',
    description: 'Individual, group and family counselling and psychotherapy for inpatients and outpatients.',
    modes: ['INPATIENT', 'OUTPATIENT'],
    note: 'Charged per session by session type - individual, group or family - and separately for sessions attended in person and online. Group counselling is per person. Inpatient counselling days, the initial assessment and couples counselling are billed separately.',
  },
  {
    id: 'recovery-aftercare',
    name: 'Recovery Aftercare',
    description:
      'Structured outpatient recovery support delivered physically, online or through a hybrid arrangement.',
    modes: ['OUTPATIENT'],
    note: 'Monthly fees are payable in advance. Accommodation, meals, medication, laboratory tests and inpatient services are excluded.',
  },
];

const rehabCashSource = 'REHABILITATION PROGRAMME.pdf - cash schedule';
const rehabInsuranceSource = 'REHABILITATION PROGRAMME.pdf - insurance schedule';
const detoxSource = 'DETOXIFICATION SERVICES.pdf';
const teenSource = 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf';
const aftercareSource = 'RECOVERY AFTERCARE PROGRAMME.pdf';

const line = (description: string, unitPriceKES: number): ProgrammeLineItem => ({
  description,
  quantity: 1,
  unitPriceKES,
});

/**
 * General Counselling Services, taken from the master charge sheets. The sheet
 * prices each session type at its own rate and separates attendance in person
 * from attendance online, so every combination becomes its own entry and the
 * payment agreement quotes exactly the one chosen at registration.
 */
interface CounsellingItem {
  key: string;
  kind: 'PACKAGE' | 'ADDITIONAL';
  label: string;
  duration: string;
  /** Packages only: which of the three session types this prices. */
  therapyType?: TherapyType;
  perPerson?: boolean;
  /** Inpatient days are billed per day and not by session type or delivery. */
  perDay?: boolean;
  cash: { inPerson: number; online: number };
  insurance: { inPerson: number; online: number };
}

const COUNSELLING_ITEMS: CounsellingItem[] = [
  {
    key: 'individual',
    kind: 'PACKAGE',
    label: 'Individual Counselling / Follow-up',
    duration: '60 min',
    therapyType: 'INDIVIDUAL',
    cash: { inPerson: 3000, online: 2500 },
    insurance: { inPerson: 8000, online: 7500 },
  },
  {
    key: 'group',
    kind: 'PACKAGE',
    label: 'Group Counselling',
    duration: '60-90 min',
    therapyType: 'GROUP',
    perPerson: true,
    cash: { inPerson: 1000, online: 800 },
    insurance: { inPerson: 3000, online: 2500 },
  },
  {
    key: 'family',
    kind: 'PACKAGE',
    label: 'Family Counselling',
    duration: '90 min',
    therapyType: 'FAMILY',
    cash: { inPerson: 4500, online: 4000 },
    insurance: { inPerson: 12000, online: 10000 },
  },
  {
    key: 'initial-assessment',
    kind: 'ADDITIONAL',
    label: 'Initial Counselling Assessment',
    duration: '60-75 min',
    cash: { inPerson: 3000, online: 2500 },
    insurance: { inPerson: 8500, online: 8000 },
  },
  {
    key: 'couples',
    kind: 'ADDITIONAL',
    label: 'Couples / Marriage Counselling',
    duration: '90 min',
    cash: { inPerson: 4500, online: 4000 },
    insurance: { inPerson: 12000, online: 10000 },
  },
  {
    key: 'inpatient-day',
    kind: 'ADDITIONAL',
    label: 'Inpatient Counselling',
    duration: 'per day',
    perDay: true,
    cash: { inPerson: 3000, online: 3000 },
    insurance: { inPerson: 6000, online: 6000 },
  },
  {
    key: 'overstay-day',
    kind: 'ADDITIONAL',
    label: 'Additional Inpatient Stay / Overstay',
    duration: 'per day',
    perDay: true,
    cash: { inPerson: 3000, online: 3000 },
    insurance: { inPerson: 6000, online: 6000 },
  },
];

const counsellingSource = 'MASTER CHARGE SHEET.pdf - General Counselling Services';
const counsellingInsuranceSource = 'INSURANCE MASTER CHARGE SHEET.pdf - General Counselling Services';

/** Every counselling entry, expanded across payer and delivery. */
const counsellingPackages = (): ProgrammePackage[] =>
  COUNSELLING_ITEMS.flatMap((item) =>
    (
      [
        ['CASH', item.cash, counsellingSource],
        ['INSURANCE', item.insurance, counsellingInsuranceSource],
      ] as const
    ).flatMap(([channel, rates, source]) => {
      const deliveries: Array<[SessionDelivery, string, number]> = item.perDay
        ? [['IN_PERSON', '', rates.inPerson]]
        : [
            ['IN_PERSON', 'in person', rates.inPerson],
            ['ONLINE', 'online', rates.online],
          ];

      return deliveries.map(([delivery, deliveryLabel, amount]): ProgrammePackage => {
        const qualifier = item.perDay ? item.duration : `${item.duration}, ${deliveryLabel}`;
        return {
          id: `counselling-${channel.toLowerCase()}-${item.key}${item.perDay ? '' : `-${delivery.toLowerCase()}`}`,
          programmeId: 'counselling-psychotherapy',
          name: item.perDay ? item.label : `${item.label} - ${deliveryLabel}`,
          detail: qualifier,
          mode: item.perDay ? 'INPATIENT' : 'ANY',
          channel,
          kind: item.kind,
          therapyType: item.therapyType,
          delivery: item.perDay ? undefined : delivery,
          periods: [
            {
              label: `${item.label} (${qualifier})`,
              lines: [line(`${item.label}${item.perPerson ? ' - per person' : ''}`, amount)],
            },
          ],
          note: item.perPerson
            ? 'Charged per person attending.'
            : item.perDay
              ? 'Must not duplicate days already covered by an existing package.'
              : undefined,
          source,
        };
      });
    }),
  );

export const TARIFF_PACKAGES: ProgrammePackage[] = [
  // ---- Rehabilitation, cash-paying clients (M-Pesa or cash)
  {
    id: 'rehab-cash-three-months',
    programmeId: 'rehabilitation',
    name: 'Three-month residential programme - cash',
    detail: 'Month 1 KES 100,000 - Month 2 KES 80,000 - Month 3 KES 80,000',
    mode: 'INPATIENT',
    channel: 'CASH',
    kind: 'PACKAGE',
    includes: [
      'Accommodation and meals',
      'Detoxification management where clinically indicated',
      'Individual and group counselling',
      'Nursing care and psychiatric review',
      'Relapse prevention and aftercare planning',
    ],
    periods: [
      {
        label: 'Month 1 - Initial Assessment & Rehabilitation',
        lines: [
          line('Accommodation and meals', 40000),
          line('Detoxification management (where clinically indicated)', 20000),
          line('Individual counselling', 10000),
          line('Group counselling and therapy', 5000),
          line('Nursing care and health monitoring', 10000),
          line('Psychiatric consultation and review', 5000),
          line('Clinical assessment and treatment planning', 10000),
        ],
      },
      {
        label: 'Month 2 - Continued Rehabilitation',
        lines: [
          line('Accommodation and meals', 40000),
          line('Individual counselling', 10000),
          line('Group counselling and therapy', 8000),
          line('Nursing care and health monitoring', 7000),
          line('Psychiatric consultation and review', 5000),
          line('Relapse prevention and aftercare programme', 10000),
        ],
      },
      {
        label: 'Month 3 - Recovery Consolidation',
        lines: [
          line('Accommodation and meals', 40000),
          line('Individual counselling', 8000),
          line('Group counselling and therapy', 8000),
          line('Nursing care and health monitoring', 7000),
          line('Psychiatric consultation and review', 5000),
          line('Relapse prevention and aftercare programme', 10000),
          // The published lines add up to 78,000 but the published month total is 80,000.
          line('Unitemised difference per published schedule (to be confirmed)', 2000),
        ],
      },
    ],
    note: 'Claims and extra services are billed only when required and provided. Medication, laboratory tests, external specialists and hospital care are excluded.',
    source: rehabCashSource,
  },
  // ---- Rehabilitation, insurance clients
  {
    id: 'rehab-insurance-three-months',
    programmeId: 'rehabilitation',
    name: 'Three-month residential programme - insurance',
    detail: 'Month 1 KES 130,000 - Month 2 KES 100,000 - Month 3 KES 100,000',
    mode: 'INPATIENT',
    channel: 'INSURANCE',
    kind: 'PACKAGE',
    includes: [
      'Accommodation and meals',
      'Detoxification management where clinically indicated',
      'Extended individual and group counselling',
      'Nursing care and psychiatric review',
      'Relapse prevention and aftercare planning',
    ],
    periods: [
      {
        label: 'Month 1 - Initial Assessment & Rehabilitation (insurance)',
        lines: [
          line('Accommodation and meals', 40000),
          line('Detoxification management (where clinically indicated)', 20000),
          line('Individual counselling', 15000),
          line('Group counselling and therapy', 10000),
          line('Nursing care and health monitoring', 15000),
          line('Psychiatric consultation and review', 10000),
          line('Clinical assessment and treatment planning', 20000),
        ],
      },
      {
        label: 'Month 2 - Continued Rehabilitation (insurance)',
        lines: [
          line('Accommodation and meals', 40000),
          line('Individual counselling', 15000),
          line('Group counselling and therapy', 10000),
          line('Nursing care and health monitoring', 10000),
          line('Psychiatric consultation and review', 10000),
          line('Relapse prevention and aftercare programme', 15000),
        ],
      },
      {
        label: 'Month 3 - Recovery Consolidation (insurance)',
        lines: [
          line('Accommodation and meals', 40000),
          line('Individual counselling', 15000),
          line('Group counselling and therapy', 10000),
          line('Nursing care and health monitoring', 10000),
          line('Psychiatric consultation and review', 10000),
          line('Relapse prevention and aftercare programme', 15000),
        ],
      },
    ],
    note: 'Claims remain subject to insurer eligibility, limits, pre-authorisation and agreed tariffs. Any co-payment or non-covered amount remains payable by the client or responsible payer.',
    source: rehabInsuranceSource,
  },
  // ---- Detoxification
  {
    id: 'detox-outpatient',
    programmeId: 'detoxification',
    name: 'Outpatient detoxification',
    detail: 'Up to 7 days',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      'Initial clinical assessment and individualised plan',
      'Psychiatric consultation where clinically indicated',
      'Clinical and nursing reviews with withdrawal monitoring',
      'Counselling support',
      'Completion assessment and recommendations',
    ],
    periods: [{ label: 'Outpatient detoxification package (up to 7 days)', lines: [line('Outpatient detoxification package - up to 7 days', 25000)] }],
    source: detoxSource,
  },
  {
    id: 'detox-inpatient',
    programmeId: 'detoxification',
    name: 'Inpatient detoxification',
    detail: 'Up to 7 days, accommodation and meals included',
    mode: 'INPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      'Initial clinical assessment and individualised plan',
      'Psychiatric consultation where clinically indicated',
      'Detoxification management and nursing supervision',
      'Accommodation and meals',
      'Completion assessment and recommendations',
    ],
    periods: [{ label: 'Inpatient detoxification package (up to 7 days)', lines: [line('Inpatient detoxification package - up to 7 days, accommodation and meals included', 35000)] }],
    source: detoxSource,
  },
  {
    id: 'detox-extra-day',
    programmeId: 'detoxification',
    name: 'Additional inpatient detox day',
    detail: 'Accommodation, meals and routine nursing supervision',
    mode: 'INPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Additional inpatient day', lines: [line('Additional inpatient detox day', 3500)] }],
    note: 'Inpatient extensions beyond 7 days require clinical justification and advance approval.',
    source: detoxSource,
  },
  // ---- Teen Wellness (outpatient)
  {
    id: 'teen-assessment',
    programmeId: 'teen-wellness',
    name: '01 - Teen Wellness Assessment',
    detail: 'One appointment, 60-75 minutes',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: ['Psychosocial assessment', 'Initial recommendations', 'Personalised care direction'],
    periods: [{ label: 'Teen Wellness Assessment', lines: [line('Teen Wellness Assessment', 3000)] }],
    source: teenSource,
  },
  {
    id: 'teen-essentials',
    programmeId: 'teen-wellness',
    name: '02 - Teen Wellness Essentials',
    detail: '4 individual sessions',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: ['Emotional awareness', 'Coping skills', 'Behavioural feedback', 'Progress review'],
    periods: [{ label: 'Teen Wellness Essentials - 4 sessions', lines: [line('Teen Wellness Essentials - 4 sessions', 9000)] }],
    source: teenSource,
  },
  {
    id: 'teen-transformation',
    programmeId: 'teen-wellness',
    name: '03 - Teen Transformation',
    detail: '8 individual sessions, approximately 8 weeks',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      'Self-esteem and emotional regulation',
      'Decision-making and peer pressure',
      'One parent consultation where appropriate',
      'Progress review',
    ],
    periods: [{ label: 'Teen Transformation - 8 sessions', lines: [line('Teen Transformation - 8 sessions', 16000)] }],
    source: teenSource,
  },
  {
    id: 'teen-behavioural-change',
    programmeId: 'teen-wellness',
    name: '04 - Behavioural Change',
    detail: '8-week programme',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      'Behavioural assessment',
      'Anger and impulse management',
      'Accountability and decision-making',
      'Two parent guidance sessions',
    ],
    periods: [{ label: 'Behavioural Change - 8-week programme', lines: [line('Behavioural Change - 8-week programme', 20000)] }],
    source: teenSource,
  },
  {
    id: 'teen-substance-use-support',
    programmeId: 'teen-wellness',
    name: '05 - Substance-Use Support',
    detail: '8-session outpatient support plan',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      'Substance-use assessment',
      'Motivational counselling',
      'Triggers and risks',
      'Coping and prevention planning',
      'Family guidance where appropriate',
    ],
    periods: [{ label: 'Substance-Use Support - 8 sessions', lines: [line('Substance-Use Support - 8 sessions', 20000)] }],
    source: teenSource,
  },
  {
    id: 'teen-complete-family',
    programmeId: 'teen-wellness',
    name: '06 - Complete Teen & Family Support',
    detail: '8-week comprehensive programme',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      '8 individual sessions',
      '2 parent consultations',
      '1 family therapy session',
      'Progress review and care recommendations',
    ],
    periods: [{ label: 'Complete Teen & Family Support - 8-week programme', lines: [line('Complete Teen & Family Support - 8-week programme', 23000)] }],
    source: teenSource,
  },
  {
    id: 'teen-individual-session',
    programmeId: 'teen-wellness',
    name: 'Additional - individual session',
    detail: 'Single additional teen counselling session',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Additional teen individual session', lines: [line('Additional teen individual session', 2500)] }],
    source: teenSource,
  },
  {
    id: 'teen-parent-consultation',
    programmeId: 'teen-wellness',
    name: 'Additional - parent consultation',
    detail: 'Single parent consultation',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Parent consultation', lines: [line('Parent consultation', 3500)] }],
    source: teenSource,
  },
  {
    id: 'teen-family-therapy',
    programmeId: 'teen-wellness',
    name: 'Additional - family therapy',
    detail: 'Single family therapy session',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Family therapy session', lines: [line('Family therapy session', 4000)] }],
    source: teenSource,
  },
  {
    id: 'teen-group-counselling',
    programmeId: 'teen-wellness',
    name: 'Additional - group counselling',
    detail: 'Per teen',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Group counselling - per teen', lines: [line('Group counselling - per teen', 1000)] }],
    source: teenSource,
  },
  // ---- Recovery Aftercare (outpatient). Each phase is a three-month agreement with monthly fees.
  {
    id: 'aftercare-phase-1',
    programmeId: 'recovery-aftercare',
    name: 'Phase 1 - Early recovery (months 1-3)',
    detail: 'KES 7,500 per month - phase total KES 22,500',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      '2 individual counselling sessions per month',
      'Weekly group recovery sessions',
      'Monthly recovery progress assessment',
      'Relapse-prevention support',
      'Scheduled telephone follow-ups',
    ],
    periods: [1, 2, 3].map((month) => ({
      label: `Aftercare Phase 1 - month ${month}`,
      lines: [line(`Aftercare Phase 1 monthly programme fee - month ${month}`, 7500)],
    })),
    note: 'Monthly fees are payable in advance.',
    source: aftercareSource,
  },
  {
    id: 'aftercare-phase-2',
    programmeId: 'recovery-aftercare',
    name: 'Phase 2 - Recovery consolidation (months 4-6)',
    detail: 'KES 5,000 per month - phase total KES 15,000',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'PACKAGE',
    includes: [
      '1 individual counselling session per month',
      '2 group recovery sessions per month',
      'Monthly recovery progress review',
      'Relapse-prevention and scheduled follow-up',
    ],
    periods: [4, 5, 6].map((month) => ({
      label: `Aftercare Phase 2 - month ${month}`,
      lines: [line(`Aftercare Phase 2 monthly continuation fee - month ${month}`, 5000)],
    })),
    note: 'Monthly fees are payable in advance.',
    source: aftercareSource,
  },
  {
    id: 'aftercare-individual-session',
    programmeId: 'recovery-aftercare',
    name: 'Additional - individual counselling session',
    detail: 'Single additional session',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Additional aftercare individual session', lines: [line('Additional aftercare individual counselling session', 2500)] }],
    source: aftercareSource,
  },
  {
    id: 'aftercare-family-session',
    programmeId: 'recovery-aftercare',
    name: 'Additional - family counselling session',
    detail: 'Single additional session',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Aftercare family counselling session', lines: [line('Aftercare family counselling session', 3000)] }],
    source: aftercareSource,
  },
  {
    id: 'aftercare-psychiatric-consultation',
    programmeId: 'recovery-aftercare',
    name: 'Additional - psychiatric consultation',
    detail: 'Subject to confirmation at booking',
    mode: 'OUTPATIENT',
    channel: 'ANY',
    kind: 'ADDITIONAL',
    periods: [{ label: 'Aftercare psychiatric consultation', lines: [line('Aftercare psychiatric consultation', 5000)] }],
    note: 'Subject to confirmation at booking.',
    source: aftercareSource,
  },

  // ---- Counselling & Psychotherapy. The session type is chosen at registration
  // and is what decides which of these the payment agreement quotes.
  ...counsellingPackages(),
];

export const tariffPackageById = (id: string | undefined | null): ProgrammePackage | undefined =>
  TARIFF_PACKAGES.find((item) => item.id === id);

/**
 * Agreement packages for a programme and mode that a payer on this channel can
 * use. When a session type or delivery is chosen - as it is for Counselling &
 * Psychotherapy - the list narrows to that one, so the agreement can only quote
 * the service that was actually selected.
 */
export const tariffPackagesFor = (
  programmeId: string,
  mode: ProgrammeMode,
  channel?: PaymentChannel,
  therapyType?: TherapyType,
  delivery?: SessionDelivery,
): ProgrammePackage[] =>
  TARIFF_PACKAGES.filter(
    (item) =>
      item.programmeId === programmeId &&
      (item.mode === 'ANY' || item.mode === mode) &&
      item.kind === 'PACKAGE' &&
      (!channel || item.channel === 'ANY' || item.channel === channel) &&
      (!therapyType || !item.therapyType || item.therapyType === therapyType) &&
      (!delivery || !item.delivery || item.delivery === delivery),
  );

/** Every priced item (packages and additional services) for a programme. */
export const tariffItemsFor = (programmeId: string): ProgrammePackage[] =>
  TARIFF_PACKAGES.filter((item) => item.programmeId === programmeId);

export const channelForPaymentMethod = (method: string | undefined | null): PaymentChannel =>
  method === 'INSURANCE' ? 'INSURANCE' : 'CASH';

export const periodTotal = (period: ProgrammePeriod): number =>
  period.lines.reduce((sum, item) => sum + item.quantity * item.unitPriceKES, 0);

export const packageTotal = (pkg: ProgrammePackage): number =>
  pkg.periods.reduce((sum, period) => sum + periodTotal(period), 0);

/** Flat invoice lines for a package, each described with its period. */
export const packageItems = (pkg: ProgrammePackage): ProgrammeLineItem[] =>
  pkg.periods.flatMap((period) =>
    period.lines.map((item) => ({
      description: `${period.label}: ${item.description}`,
      quantity: item.quantity,
      unitPriceKES: item.unitPriceKES,
    })),
  );

export interface PaymentSchedule {
  packageId: string;
  packageName: string;
  periods: Array<{ label: string; lines: ProgrammeLineItem[]; baseKES: number; payableKES: number }>;
  baseTotalKES: number;
  discountPercent: number;
  discountKES: number;
  payableTotalKES: number;
}

/**
 * The amounts a client is charged. Discounts apply equally to every period and
 * are rounded to whole shillings, so the agreement, the schedule page and the
 * invoice always agree.
 */
export const buildPaymentSchedule = (
  pkg: ProgrammePackage,
  pricingBasis: 'CASH' | 'DISCOUNT',
  discountPercentInput: number | string | undefined,
): PaymentSchedule => {
  const percent =
    pricingBasis === 'DISCOUNT'
      ? Math.min(100, Math.max(0, Number(discountPercentInput) || 0))
      : 0;
  const periods = pkg.periods.map((period) => {
    const base = periodTotal(period);
    return {
      label: period.label,
      lines: period.lines,
      baseKES: base,
      payableKES: Math.round(base * (1 - percent / 100)),
    };
  });
  const baseTotalKES = periods.reduce((sum, period) => sum + period.baseKES, 0);
  const payableTotalKES = periods.reduce((sum, period) => sum + period.payableKES, 0);
  return {
    packageId: pkg.id,
    packageName: pkg.name,
    periods,
    baseTotalKES,
    discountPercent: percent,
    discountKES: baseTotalKES - payableTotalKES,
    payableTotalKES,
  };
};

export const formatKES = (amount: number): string => amount.toLocaleString('en-US');

/** Payment Agreement fields derived from the schedule (three monthly instalment rows). */
export const paymentAgreementAmounts = (schedule: PaymentSchedule): Record<string, string> => ({
  totalAmount: schedule.payableTotalKES ? formatKES(schedule.payableTotalKES) : '',
  firstInstalment: schedule.periods[0] ? formatKES(schedule.periods[0].payableKES) : '',
  secondInstalment: schedule.periods[1] ? formatKES(schedule.periods[1].payableKES) : '',
  thirdInstalment: schedule.periods[2] ? formatKES(schedule.periods[2].payableKES) : '',
  pricingBasis: schedule.discountPercent > 0 ? 'DISCOUNT' : 'CASH',
  discountPercent: schedule.discountPercent > 0 ? String(schedule.discountPercent) : '',
  discountAmount: schedule.discountKES > 0 ? formatKES(schedule.discountKES) : '',
});
