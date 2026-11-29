export enum ClinicalFormType {
  TREATMENT_DISCHARGE_SUMMARY = 'TREATMENT_DISCHARGE_SUMMARY',
  REFERRAL_LETTER = 'REFERRAL_LETTER',
  INVOLUNTARY_ADMISSION = 'INVOLUNTARY_ADMISSION',
  DISCHARGE_CLEARANCE = 'DISCHARGE_CLEARANCE',
  CLIENT_CONSENT = 'CLIENT_CONSENT',
  AUTHORIZATION_TO_RELEASE_INFORMATION = 'AUTHORIZATION_TO_RELEASE_INFORMATION',
  AFTERCARE_AGREEMENT = 'AFTERCARE_AGREEMENT',
}

export const CLINICAL_FORM_TYPES = Object.values(ClinicalFormType);

export const CLINICAL_FORM_NAMES: Record<ClinicalFormType, string> = {
  [ClinicalFormType.TREATMENT_DISCHARGE_SUMMARY]: 'Treatment Discharge Summary',
  [ClinicalFormType.REFERRAL_LETTER]: 'Referral Letter',
  [ClinicalFormType.INVOLUNTARY_ADMISSION]: 'Involuntary Admission Form',
  [ClinicalFormType.DISCHARGE_CLEARANCE]: 'Client Discharge Clearance Form',
  [ClinicalFormType.CLIENT_CONSENT]: 'Client Consent Form',
  [ClinicalFormType.AUTHORIZATION_TO_RELEASE_INFORMATION]:
    'Authorization to Release Information',
  [ClinicalFormType.AFTERCARE_AGREEMENT]: 'Aftercare Agreement',
};
