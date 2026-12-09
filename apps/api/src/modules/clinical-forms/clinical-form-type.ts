export enum ClinicalFormType {
  BIO_PSYCHOSOCIAL_INTAKE = 'BIO_PSYCHOSOCIAL_INTAKE',
  COUNSELLING_CONSENT = 'COUNSELLING_CONSENT',
  SOAP_NOTES = 'SOAP_NOTES',
  COUNSELLING_SESSION_PLAN = 'COUNSELLING_SESSION_PLAN',
  PSYCHIATRIC_ASSESSMENT = 'PSYCHIATRIC_ASSESSMENT',
  /**
   * One per family session. Unlike the other types a family conjoint form is
   * never merged into a previous one: every session keeps its own row, its own
   * PDF and its own saved date.
   */
  FAMILY_CONJOINT = 'FAMILY_CONJOINT',
  /**
   * The agreement a client and their family sign when they leave and agree to
   * follow-up. One per discharge that agrees to aftercare.
   */
  AFTERCARE_AGREEMENT = 'AFTERCARE_AGREEMENT',
}

/** Only these types may be created going forward. */
export const CLINICAL_FORM_TYPES = Object.values(ClinicalFormType);

/**
 * Names for every form type ever stored, including the legacy seven that can no
 * longer be created but still appear on historical rows for display/PDF download.
 */
export const CLINICAL_FORM_NAMES: Record<string, string> = {
  [ClinicalFormType.BIO_PSYCHOSOCIAL_INTAKE]: 'Bio Psychosocial Intake Form',
  [ClinicalFormType.COUNSELLING_CONSENT]: 'Counselling Consent Form',
  [ClinicalFormType.SOAP_NOTES]: 'SOAP Notes',
  [ClinicalFormType.COUNSELLING_SESSION_PLAN]: 'Counselling Session Plan',
  [ClinicalFormType.PSYCHIATRIC_ASSESSMENT]: 'Psychiatric Assessment',
  [ClinicalFormType.FAMILY_CONJOINT]: 'Family Conjoint Form',

  // Legacy types retained for historical rows only.
  TREATMENT_DISCHARGE_SUMMARY: 'Treatment Discharge Summary',
  REFERRAL_LETTER: 'Referral Letter',
  INVOLUNTARY_ADMISSION: 'Involuntary Admission Form',
  DISCHARGE_CLEARANCE: 'Client Discharge Clearance Form',
  CLIENT_CONSENT: 'Client Consent Form',
  AUTHORIZATION_TO_RELEASE_INFORMATION: 'Authorization to Release Information',
  AFTERCARE_AGREEMENT: 'Aftercare Agreement',
};
