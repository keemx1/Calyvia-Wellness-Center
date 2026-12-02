export enum ProgrammeFormType {
  VOLUNTARY_ADMISSION = 'VOLUNTARY_ADMISSION',
  INVOLUNTARY_ADMISSION = 'INVOLUNTARY_ADMISSION',
  EMERGENCY_ADMISSION = 'EMERGENCY_ADMISSION',
  CONSENT_TO_TREATMENT = 'CONSENT_TO_TREATMENT',
  PAYMENT_AGREEMENT = 'PAYMENT_AGREEMENT',
  CLIENT_SURRENDER_LIST = 'CLIENT_SURRENDER_LIST',
  RULES_AND_REGULATIONS = 'RULES_AND_REGULATIONS',
}

export const PROGRAMME_FORM_TYPES = Object.values(ProgrammeFormType);

export const PROGRAMME_FORM_NAMES: Record<ProgrammeFormType, string> = {
  [ProgrammeFormType.VOLUNTARY_ADMISSION]: 'Application for Voluntary Admission',
  [ProgrammeFormType.INVOLUNTARY_ADMISSION]: 'Application for Involuntary Admission',
  [ProgrammeFormType.EMERGENCY_ADMISSION]: 'Application for Emergency Admission',
  [ProgrammeFormType.CONSENT_TO_TREATMENT]: 'Consent to Treatment',
  [ProgrammeFormType.PAYMENT_AGREEMENT]: 'Payment Agreement',
  [ProgrammeFormType.CLIENT_SURRENDER_LIST]: "Client's Surrender List Form",
  [ProgrammeFormType.RULES_AND_REGULATIONS]: 'Rules and Regulations',
};

export const REHABILITATION_PROGRAMME_ID = 'rehabilitation';

/** Only Rehabilitation is enabled in the wizard today; the others are reserved. */
export const PROGRAMME_IDS = [
  REHABILITATION_PROGRAMME_ID,
  'teen-wellness',
  'detoxification',
  'counselling-psychotherapy',
  'recovery-aftercare',
] as const;

export type ProgrammeId = (typeof PROGRAMME_IDS)[number];
