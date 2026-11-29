export type ProgrammeMode = 'INPATIENT' | 'OUTPATIENT';

export interface ProgrammeLineItem {
  description: string;
  quantity: number;
  unitPriceKES: number;
}

export interface ProgrammePackage {
  id: string;
  name: string;
  detail: string;
  includes?: string[];
  itemsByMode: Partial<Record<ProgrammeMode, ProgrammeLineItem[]>>;
  note?: string;
  source?: string;
}

export interface ProgrammeService {
  id: string;
  name: string;
  description: string;
  modes: ProgrammeMode[];
  packages: ProgrammePackage[];
  note?: string;
}

const REHAB_EXCLUSIONS =
  'Medication, laboratory tests, external specialists, hospital care, ambulance, personal effects and special diets are billed separately only when required and actually provided.';

const DETOX_EXCLUSIONS =
  'Medication, prescriptions, laboratory investigations and external specialist or medical services are billed separately when required.';

export const programmeServices: ProgrammeService[] = [
  {
    id: 'rehabilitation',
    name: 'Rehabilitation',
    description:
      'Three-month residential rehabilitation programme with assessment, counselling, nursing care, psychiatric review and aftercare planning.',
    modes: ['INPATIENT', 'OUTPATIENT'],
    note: 'Inpatient charges are available below. Outpatient rehabilitation pricing is to be added when the separate charge sheet is shared.',
    packages: [
      {
        id: 'rehab-cash-three-months',
        name: 'Three-month residential programme — cash',
        detail: 'Month 1 KES 100,000 · Month 2 KES 80,000 · Month 3 KES 80,000',
        includes: [
          'Accommodation and meals',
          'Detoxification management where clinically indicated',
          'Individual and group counselling',
          'Nursing care and psychiatric review',
          'Relapse prevention and aftercare planning',
        ],
        itemsByMode: {
          INPATIENT: [
            {
              description: 'Month 1 — Initial Assessment & Rehabilitation',
              quantity: 1,
              unitPriceKES: 100000,
            },
            {
              description: 'Month 2 — Continued Rehabilitation',
              quantity: 1,
              unitPriceKES: 80000,
            },
            {
              description: 'Month 3 — Recovery Consolidation',
              quantity: 1,
              unitPriceKES: 80000,
            },
          ],
        },
        note: REHAB_EXCLUSIONS,
        source: 'REHABILITATION PROGRAMME.pdf — cash schedule',
      },
      {
        id: 'rehab-insurance-three-months',
        name: 'Three-month residential programme — insurance',
        detail: 'Month 1 KES 130,000 · Month 2 KES 100,000 · Month 3 KES 100,000',
        includes: [
          'Accommodation and meals',
          'Detoxification management where clinically indicated',
          'Extended individual and group counselling',
          'Nursing care and psychiatric review',
          'Relapse prevention and aftercare planning',
        ],
        itemsByMode: {
          INPATIENT: [
            {
              description: 'Month 1 — Initial Assessment & Rehabilitation (insurance)',
              quantity: 1,
              unitPriceKES: 130000,
            },
            {
              description: 'Month 2 — Continued Rehabilitation (insurance)',
              quantity: 1,
              unitPriceKES: 100000,
            },
            {
              description: 'Month 3 — Recovery Consolidation (insurance)',
              quantity: 1,
              unitPriceKES: 100000,
            },
          ],
        },
        note: `${REHAB_EXCLUSIONS} Claims remain subject to insurer eligibility, limits, pre-authorisation and agreed tariffs.`,
        source: 'REHABILITATION PROGRAMME.pdf — insurance schedule',
      },
      {
        id: 'rehab-outpatient',
        name: 'Outpatient rehabilitation',
        detail: 'Pricing to be added from the separate outpatient rehabilitation charge sheet.',
        itemsByMode: {},
        note: 'Select this package after the outpatient charges are shared. Use the New invoice form in the meantime if a quote must be issued.',
      },
    ],
  },
  {
    id: 'teen-wellness',
    name: 'Teen Wellness',
    description:
      'Professional counselling and guidance for teenagers aged 13–19 covering emotional wellbeing, behaviour, family relationships and substance-use concerns.',
    modes: ['INPATIENT', 'OUTPATIENT'],
    note: 'The published packages are outpatient packages. Inpatient Teen Wellness pricing is to be added when the separate charge sheet is shared.',
    packages: [
      {
        id: 'teen-assessment',
        name: '01 · Teen Wellness Assessment',
        detail: 'One appointment · 60–75 minutes',
        includes: ['Psychosocial assessment', 'Initial recommendations', 'Personalised care direction'],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Teen Wellness Assessment', quantity: 1, unitPriceKES: 3000 },
          ],
        },
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf',
      },
      {
        id: 'teen-essentials',
        name: '02 · Teen Wellness Essentials',
        detail: '4 individual sessions',
        includes: ['Emotional awareness', 'Coping skills', 'Behavioural feedback', 'Progress review'],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Teen Wellness Essentials — 4 sessions', quantity: 1, unitPriceKES: 9000 },
          ],
        },
        note: 'The KES 3,000 assessment is charged separately for packages 02–06.',
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf',
      },
      {
        id: 'teen-transformation',
        name: '03 · Teen Transformation',
        detail: '8 individual sessions · approximately 8 weeks',
        includes: [
          'Self-esteem and emotional regulation',
          'Decision-making and peer pressure',
          'One parent consultation where appropriate',
          'Progress review',
        ],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Teen Transformation — 8 sessions', quantity: 1, unitPriceKES: 16000 },
          ],
        },
        note: 'The KES 3,000 assessment is charged separately for packages 02–06.',
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf',
      },
      {
        id: 'teen-behavioural-change',
        name: '04 · Behavioural Change',
        detail: '8-week programme',
        includes: [
          'Behavioural assessment',
          'Anger and impulse management',
          'Accountability and decision-making',
          'Two parent guidance sessions',
        ],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Behavioural Change — 8-week programme', quantity: 1, unitPriceKES: 20000 },
          ],
        },
        note: 'The KES 3,000 assessment is charged separately for packages 02–06.',
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf',
      },
      {
        id: 'teen-substance-use-support',
        name: '05 · Substance-Use Support',
        detail: '8-session outpatient support plan',
        includes: [
          'Substance-use assessment',
          'Motivational counselling',
          'Triggers and risks',
          'Coping and prevention planning',
          'Family guidance where appropriate',
        ],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Substance-Use Support — 8 sessions', quantity: 1, unitPriceKES: 20000 },
          ],
        },
        note: 'The KES 3,000 assessment is charged separately for packages 02–06.',
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf',
      },
      {
        id: 'teen-complete-family',
        name: '06 · Complete Teen & Family Support',
        detail: '8-week comprehensive programme',
        includes: [
          '8 individual sessions',
          '2 parent consultations',
          '1 family therapy session',
          'Progress review and care recommendations',
        ],
        itemsByMode: {
          OUTPATIENT: [
            {
              description: 'Complete Teen & Family Support — 8-week programme',
              quantity: 1,
              unitPriceKES: 23000,
            },
          ],
        },
        note: 'The KES 3,000 assessment is charged separately for packages 02–06.',
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf',
      },
      {
        id: 'teen-individual-session',
        name: 'Additional · Individual session',
        detail: 'Single additional teen counselling session',
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Additional teen individual session', quantity: 1, unitPriceKES: 2500 },
          ],
        },
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf — additional services',
      },
      {
        id: 'teen-parent-consultation',
        name: 'Additional · Parent consultation',
        detail: 'Single parent/guidance consultation',
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Parent consultation', quantity: 1, unitPriceKES: 3500 },
          ],
        },
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf — additional services',
      },
      {
        id: 'teen-family-therapy',
        name: 'Additional · Family therapy',
        detail: 'Single family therapy session',
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Family therapy session', quantity: 1, unitPriceKES: 4000 },
          ],
        },
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf — additional services',
      },
      {
        id: 'teen-group-counselling',
        name: 'Additional · Group counselling',
        detail: 'Per teen',
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Group counselling — per teen', quantity: 1, unitPriceKES: 1000 },
          ],
        },
        source: 'PROFESSIONAL SUPPORT FOR TEENAGERS.pdf — additional services',
      },
      {
        id: 'teen-psychiatric-consultation',
        name: 'Additional · Psychiatric consultation',
        detail: 'Quoted separately at booking.',
        itemsByMode: {},
        note: 'Psychiatric care, medication, medical detox, emergency treatment and inpatient care are not included in package prices.',
      },
    ],
  },
  {
    id: 'detoxification',
    name: 'Detoxification',
    description:
      'Standalone outpatient and inpatient detoxification with clinical assessment, withdrawal monitoring, counselling and completion recommendations.',
    modes: ['INPATIENT', 'OUTPATIENT'],
    note: DETOX_EXCLUSIONS,
    packages: [
      {
        id: 'detox-outpatient',
        name: 'Outpatient detoxification',
        detail: 'Up to 7 days',
        includes: [
          'Initial clinical assessment and individualised plan',
          'Psychiatric consultation where clinically indicated',
          'Clinical and nursing reviews with withdrawal monitoring',
          'Counselling support',
          'Completion assessment and recommendations',
        ],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Outpatient detoxification — up to 7 days', quantity: 1, unitPriceKES: 25000 },
          ],
        },
        note: DETOX_EXCLUSIONS,
        source: 'DETOXIFICATION SERVICES.pdf',
      },
      {
        id: 'detox-inpatient',
        name: 'Inpatient detoxification',
        detail: 'Up to 7 days · accommodation and meals included',
        includes: [
          'Initial clinical assessment and individualised plan',
          'Psychiatric consultation where clinically indicated',
          'Detoxification management and nursing supervision',
          'Accommodation and meals',
          'Completion assessment and recommendations',
        ],
        itemsByMode: {
          INPATIENT: [
            {
              description: 'Inpatient detoxification — up to 7 days',
              quantity: 1,
              unitPriceKES: 35000,
            },
          ],
        },
        note: DETOX_EXCLUSIONS,
        source: 'DETOXIFICATION SERVICES.pdf',
      },
      {
        id: 'detox-extra-day',
        name: 'Additional inpatient day',
        detail: 'Accommodation, meals and routine nursing supervision',
        itemsByMode: {
          INPATIENT: [
            {
              description: 'Additional inpatient detox day',
              quantity: 1,
              unitPriceKES: 3500,
            },
          ],
        },
        note: 'Inpatient extensions beyond 7 days require clinical justification and advance approval.',
        source: 'DETOXIFICATION SERVICES.pdf',
      },
    ],
  },
  {
    id: 'counselling-psychotherapy',
    name: 'Counselling & Psychotherapy',
    description:
      'Individual, group and family counselling and psychotherapy for inpatients and outpatients.',
    modes: ['INPATIENT', 'OUTPATIENT'],
    note: 'Charge sheet pending. The official counselling and psychotherapy PDF has not been shared yet, so no invoice can be generated from this service until charges are added.',
    packages: [
      {
        id: 'counselling-pending-charges',
        name: 'Awaiting charge sheet',
        detail: 'Service structure ready · charges to be added',
        itemsByMode: {},
        note: 'Use the Billing tab to raise a manual invoice if a quote is needed before the charge sheet is added.',
      },
    ],
  },
  {
    id: 'recovery-aftercare',
    name: 'Recovery Aftercare',
    description:
      'Structured outpatient recovery support delivered physically, online or through a hybrid arrangement.',
    modes: ['OUTPATIENT'],
    note: 'This is an outpatient programme. Accommodation, meals, medication, laboratory tests, emergency care and inpatient services are excluded.',
    packages: [
      {
        id: 'aftercare-phase-1',
        name: 'Phase 1 · Early recovery (months 1–3)',
        detail: 'KES 7,500 per month · Phase total KES 22,500',
        includes: [
          '2 individual counselling sessions per month',
          'Weekly group recovery sessions',
          'Monthly recovery progress assessment',
          'Relapse-prevention support',
          'Scheduled telephone follow-ups',
        ],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Aftercare Phase 1 — month 1', quantity: 1, unitPriceKES: 7500 },
            { description: 'Aftercare Phase 1 — month 2', quantity: 1, unitPriceKES: 7500 },
            { description: 'Aftercare Phase 1 — month 3', quantity: 1, unitPriceKES: 7500 },
          ],
        },
        note: 'Monthly fees are payable in advance.',
        source: 'RECOVERY AFTERCARE PROGRAMME.pdf',
      },
      {
        id: 'aftercare-phase-2',
        name: 'Phase 2 · Recovery consolidation (months 4–6)',
        detail: 'KES 5,000 per month · Phase total KES 15,000',
        includes: [
          '1 individual counselling session per month',
          '2 group recovery sessions per month',
          'Monthly recovery progress review',
          'Relapse-prevention and scheduled follow-up',
        ],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Aftercare Phase 2 — month 4', quantity: 1, unitPriceKES: 5000 },
            { description: 'Aftercare Phase 2 — month 5', quantity: 1, unitPriceKES: 5000 },
            { description: 'Aftercare Phase 2 — month 6', quantity: 1, unitPriceKES: 5000 },
          ],
        },
        note: 'Monthly fees are payable in advance.',
        source: 'RECOVERY AFTERCARE PROGRAMME.pdf',
      },
      {
        id: 'aftercare-six-months',
        name: 'Complete six-month pathway',
        detail: 'Phase 1 + Phase 2 · KES 37,500',
        includes: [
          'All Phase 1 early recovery services',
          'All Phase 2 consolidation services',
        ],
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Aftercare Phase 1 — 3 months', quantity: 3, unitPriceKES: 7500 },
            { description: 'Aftercare Phase 2 — 3 months', quantity: 3, unitPriceKES: 5000 },
          ],
        },
        note: 'Phase 3 (months 7–12) is optional and agreed individually after clinical review.',
        source: 'RECOVERY AFTERCARE PROGRAMME.pdf',
      },
      {
        id: 'aftercare-individual-session',
        name: 'Additional · Individual counselling session',
        detail: 'Single additional session',
        itemsByMode: {
          OUTPATIENT: [
            {
              description: 'Additional aftercare individual counselling session',
              quantity: 1,
              unitPriceKES: 2500,
            },
          ],
        },
        source: 'RECOVERY AFTERCARE PROGRAMME.pdf — additional services',
      },
      {
        id: 'aftercare-family-session',
        name: 'Additional · Family counselling session',
        detail: 'Single additional session',
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Aftercare family counselling session', quantity: 1, unitPriceKES: 3000 },
          ],
        },
        source: 'RECOVERY AFTERCARE PROGRAMME.pdf — additional services',
      },
      {
        id: 'aftercare-psychiatric-consultation',
        name: 'Additional · Psychiatric consultation',
        detail: 'Subject to confirmation at booking',
        itemsByMode: {
          OUTPATIENT: [
            { description: 'Aftercare psychiatric consultation', quantity: 1, unitPriceKES: 5000 },
          ],
        },
        note: 'Confirmation at booking is required.',
        source: 'RECOVERY AFTERCARE PROGRAMME.pdf — additional services',
      },
      {
        id: 'aftercare-medication-labs',
        name: 'Additional · Medication and laboratory investigations',
        detail: 'As prescribed / actual cost',
        itemsByMode: {},
        note: 'Use the Billing tab to invoice the actual cost once known.',
      },
    ],
  },
];

export const packageItems = (pkg: ProgrammePackage, mode: ProgrammeMode) =>
  pkg.itemsByMode[mode] || [];

export const packageTotal = (pkg: ProgrammePackage, mode: ProgrammeMode) =>
  packageItems(pkg, mode).reduce(
    (sum, item) => sum + item.quantity * item.unitPriceKES,
    0,
  );
