export type ClinicalFormType =
  | 'BIO_PSYCHOSOCIAL_INTAKE'
  | 'COUNSELLING_CONSENT'
  | 'SOAP_NOTES'
  | 'COUNSELLING_SESSION_PLAN'
  | 'FAMILY_CONJOINT'
  | 'AFTERCARE_AGREEMENT';

export interface ClinicalFormField {
  key: string;
  label: string;
  type?: 'text' | 'date' | 'textarea' | 'select';
  rows?: number;
  options?: string[];
  hint?: string;
}

export interface ClinicalFormSignatureBlock {
  key: string;
  label: string;
  required?: boolean;
}

export interface ClinicalFormDefinition {
  type: ClinicalFormType;
  title: string;
  description: string;
  sections: Array<{ title: string; fields: ClinicalFormField[] }>;
  signatures: ClinicalFormSignatureBlock[];
}

const text = (key: string, label: string, hint?: string): ClinicalFormField => ({
  key,
  label,
  hint,
});
const area = (key: string, label: string, rows = 3): ClinicalFormField => ({
  key,
  label,
  type: 'textarea',
  rows,
});
const date = (key: string, label: string): ClinicalFormField => ({ key, label, type: 'date' });
const choice = (key: string, label: string, options: string[]): ClinicalFormField => ({
  key,
  label,
  type: 'select',
  options,
});

const drugFields = (n: number): ClinicalFormField[] => [
  text(`drug${n}Drug`, `Substance ${n} — name`),
  text(`drug${n}Mode`, `Substance ${n} — mode of use`),
  text(`drug${n}FirstUsed`, `Substance ${n} — first used`),
  text(`drug${n}Freq`, `Substance ${n} — frequency`),
  text(`drug${n}Qty`, `Substance ${n} — quantity`),
  text(`drug${n}LastUsed`, `Substance ${n} — last used`),
];

const familyFields = (prefix: string, label: string): ClinicalFormField[] => [
  text(`${prefix}Alive`, `${label} — alive?`),
  text(`${prefix}Aod`, `${label} — alcohol / other drugs`),
  text(`${prefix}Comments`, `${label} — comments`),
];

const intakeSections: ClinicalFormDefinition['sections'] = [
  {
    title: 'Identification & contacts',
    fields: [
      text('clientName', 'Client name'),
      date('intakeDate', 'Intake date'),
      date('dateOfBirth', 'Date of birth'),
      text('age', 'Age'),
      text('gender', 'Gender'),
      choice('maritalStatus', 'Marital status', ['Single', 'Married', 'Cohabiting', 'Separated', 'Divorced']),
      text('placeOfResidence', 'Place of residence'),
      text('postalAddress', 'Postal address'),
      text('phone', 'Phone'),
      text('email', 'Email'),
      text('significantOther', 'Significant other'),
      text('relationship', 'Relationship to client'),
      text('soPostal', 'Significant other — postal address'),
      text('soPhone', 'Significant other — phone'),
      text('referralSource', 'Referral source'),
      text('referralPhone', 'Referral — phone'),
      text('referralEmail', 'Referral — email'),
      area('additionalContacts', 'Additional contacts', 2),
    ],
  },
  {
    title: 'Substance use history',
    fields: [
      text('longestSobriety', 'Longest period of sobriety'),
      text('blackouts', 'Blackouts'),
      text('dt', 'Delirium tremens (DTs)'),
      text('convulsions', 'Convulsions'),
      text('hallucinations', 'Hallucinations'),
      text('memoryLoss', 'Memory loss'),
      text('aaNa', 'AA / NA attendance'),
      text('psychotherapy', 'Psychotherapy'),
      text('treatmentCentre', 'Previous treatment centre'),
      text('otherCounselling', 'Other counselling'),
      ...drugFields(1),
      ...drugFields(2),
      ...drugFields(3),
      ...drugFields(4),
    ],
  },
  {
    title: 'Mental & physical health',
    fields: [
      text('mentalHealthTreated', 'Mental health treated before?'),
      area('mentalHealthExpound', 'Mental health — please expound', 2),
      text('onMedications', 'Currently on medications?'),
      text('medicationNames', 'Medication names'),
      text('violenceHistory', 'History of violence'),
      area('presentation', 'Presentation', 2),
      area('clientPerception', 'Client perception of problem', 2),
      text('medicalIllness', 'Medical illness'),
      text('hospRequired', 'Hospitalisation required?'),
      text('hospWhen', 'Hospitalisation — when'),
      text('hospWhere', 'Hospitalisation — where'),
      text('tbIllness', 'TB illness'),
      text('tbTreatment', 'TB treatment'),
      text('allergies', 'Allergies'),
    ],
  },
  {
    title: 'Education & employment',
    fields: [
      text('eduPrimary', 'Education — primary'),
      text('eduSecondary', 'Education — secondary'),
      text('eduCollege', 'Education — college'),
      text('eduDiploma', 'Education — diploma'),
      text('eduDegree', 'Education — degree'),
      text('eduPostGrad', 'Education — postgraduate'),
      text('eduOther', 'Education — other'),
      text('schoolExperience', 'School experience'),
      text('schoolExplain', 'School experience — explain'),
      text('presentEmployment', 'Present employment'),
      text('carerSatisfaction', 'Satisfaction with career'),
      text('carerExplain', 'Career — explain'),
      text('jobsLastFiveYears', 'Jobs in the last five years'),
      text('fired', 'Ever fired?'),
      text('firedCircumstances', 'Fired — circumstances'),
      text('alcoholJobLoss', 'Job loss due to alcohol / drugs?'),
      text('alcoholExplain', 'Job loss — explain'),
    ],
  },
  {
    title: 'Legal history',
    fields: [
      text('arrested', 'Ever arrested?'),
      text('arrestCount', 'Number of arrests'),
      text('arrestReason', 'Reason for arrest'),
      text('drugArrestYes', 'Arrested for drug offence?'),
      text('drugArrestExplain', 'Drug arrest — explain'),
      text('convicted', 'Ever convicted?'),
      text('convictedWhy', 'Conviction — reason'),
    ],
  },
  {
    title: 'Sexual & reproductive health',
    fields: [
      text('sexuallyActive', 'Sexually active?'),
      text('firstSexAge', 'Age at first sexual experience'),
      text('sexualOrientation', 'Sexual orientation'),
      text('riskySex', 'Risky sexual behaviour'),
      text('unprotectedSex', 'Unprotected sex'),
      text('transactionalSex', 'Transactional sex'),
      text('stiYes', 'STI history'),
      text('stiWhen', 'STI — when'),
      text('stiTreatment', 'STI — treatment'),
      text('hivTested', 'HIV tested?'),
      text('hivTestedWhen', 'HIV test — when'),
      text('hivStatus', 'HIV status'),
      text('reproductiveHealth', 'Reproductive health'),
      text('rapeVictim', 'Victim of sexual assault?'),
      text('rapeWhen', 'Sexual assault — when'),
      area('rapeCircumstances', 'Sexual assault — circumstances', 2),
      text('sexualAttitudes', 'Attitudes towards sex'),
    ],
  },
  {
    title: 'Family & social history',
    fields: [
      text('birthOrder', 'Birth order'),
      area('siblingsInfo', 'Siblings', 2),
      text('mentalHealthFamily', 'Mental health in the family'),
      text('domesticViolenceFamily', 'Domestic violence in the family'),
      area('separationDetails', 'Parental separation — details', 2),
      text('boysCount', 'Number of brothers'),
      text('girlsCount', 'Number of sisters'),
      text('domesticViolenceHistory', 'Client domestic violence history'),
      area('pastStressors', 'Past stressors', 2),
    ],
  },
  {
    title: 'Immediate family',
    fields: [
      ...familyFields('father', 'Father'),
      ...familyFields('mother', 'Mother'),
      ...familyFields('brothers', 'Brothers'),
      ...familyFields('sisters', 'Sisters'),
    ],
  },
  {
    title: 'Needs assessment & recommendations',
    fields: [
      area('needsAssessment', 'Needs assessment', 6),
      area('treatmentRecommendations', 'Treatment recommendations and plan', 6),
      text('counsellorName', 'Counsellor name'),
      date('counsellorDate', 'Counsellor date'),
    ],
  },
];

export const CLINICAL_FORM_DEFINITIONS: ClinicalFormDefinition[] = [
  {
    type: 'BIO_PSYCHOSOCIAL_INTAKE',
    title: 'Bio Psychosocial Intake Form',
    description:
      'Full intake history. Saved once per patient; re-saving updates the answers and regenerates the PDF.',
    sections: intakeSections,
    signatures: [{ key: 'counsellorSignature', label: 'Counsellor signature' }],
  },
  {
    type: 'COUNSELLING_CONSENT',
    title: 'Counselling Consent Form',
    description:
      'Signed once by the client. Only one consent record is allowed per patient.',
    sections: [
      {
        title: 'Consent details',
        fields: [
          text('clientName', 'Client name'),
          text('institution', 'Institution / facility'),
          text('counsellorName', 'Name of counsellor / therapist'),
          date('consentDate', 'Date'),
        ],
      },
    ],
    signatures: [
      { key: 'clientSignature', label: 'Client signature', required: true },
      { key: 'counsellorSignature', label: 'Counsellor signature' },
    ],
  },
  {
    type: 'SOAP_NOTES',
    title: 'SOAP Notes',
    description:
      'Weekly session notes. Each saved entry is locked; add a new entry for each session. One PDF page per session.',
    sections: [
      {
        title: 'Service user',
        fields: [text('serviceUserCode', 'Service user code')],
      },
      {
        title: 'This session',
        fields: [
          text('sessionNo', 'Session number'),
          date('date', 'Date'),
          text('time', 'Time'),
          text('duration', 'Duration'),
          text('counsellorName', 'Counsellor name'),
        ],
      },
      {
        title: 'SOAP',
        fields: [
          area('subjective', 'Subjective', 3),
          area('objective', 'Objective', 3),
          area('assessment', 'Assessment', 3),
          area('plan', 'Plan', 3),
        ],
      },
      {
        title: 'Next session',
        fields: [
          text('nextSession', 'Next session date'),
          text('nextSessionTime', 'Next session time'),
        ],
      },
    ],
    signatures: [{ key: 'counsellorSignature', label: 'Counsellor signature', required: true }],
  },
  {
    type: 'COUNSELLING_SESSION_PLAN',
    title: 'Counselling Session Plan',
    description:
      'Weekly plan for up to 12 weeks, marked with a tick or x per session type. Saved weeks are locked; the client signs once.',
    sections: [
      {
        title: 'Client',
        fields: [
          text('clientName', 'Client name'),
          text('admissionDate', 'Admission date'),
          text('counsellorName', 'Counsellor name'),
        ],
      },
      {
        title: 'Notes',
        fields: [area('notes', 'Notes', 4)],
      },
    ],
    signatures: [{ key: 'clientSignature', label: 'Client signature (once, at the end)', required: true }],
  },
  {
    type: 'FAMILY_CONJOINT',
    title: 'Family Conjoint Form',
    description:
      'One form per family session: who was present, the issues raised, and the conclusion. Every session is saved as its own document, dated the day it was recorded.',
    sections: [
      {
        title: 'Family members present',
        fields: [
          text('familyMember1', 'Family member 1'),
          text('familyMember2', 'Family member 2'),
          text('familyMember3', 'Family member 3'),
          text('familyMember4', 'Family member 4'),
          text('familyMember5', 'Family member 5'),
        ],
      },
      {
        title: 'Issues raised',
        fields: [area('issuesRaised', 'Issues raised', 8)],
      },
      {
        title: 'Conclusion',
        fields: [area('conclusion', 'Conclusion', 4)],
      },
      {
        title: 'Therapist',
        fields: [text('therapistName', 'Therapist’s name')],
      },
    ],
    signatures: [],
  },
  {
    type: 'AFTERCARE_AGREEMENT',
    title: 'Aftercare Agreement',
    description:
      'The agreement a client and their family sign on discharge when they agree to follow-up. Each discharge is its own signed copy.',
    sections: [
      {
        title: 'Agreement',
        fields: [
          date('dischargeDate', 'Discharge date'),
          text('sponsorName', 'Sponsor / guardian name'),
          text('coordinatorName', 'Clinical coordinator name'),
          text('counsellorName', 'Counsellor’s name'),
        ],
      },
    ],
    signatures: [
      { key: 'clientSignature', label: 'Client signature', required: true },
      { key: 'sponsorSignature', label: 'Sponsor / guardian signature', required: true },
      { key: 'coordinatorSignature', label: 'Clinical coordinator signature' },
      { key: 'counsellorSignature', label: 'Counsellor signature' },
    ],
  },
];

export const clinicalFormDefinition = (type: ClinicalFormType) =>
  CLINICAL_FORM_DEFINITIONS.find((item) => item.type === type) || CLINICAL_FORM_DEFINITIONS[0];

const isoDate = (value?: unknown): string => {
  if (!value) return '';
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
};

const ageFrom = (dob?: unknown): string => {
  if (!dob) return '';
  const parsed = new Date(String(dob));
  if (Number.isNaN(parsed.getTime())) return '';
  const years = Math.floor((Date.now() - parsed.getTime()) / (365.25 * 24 * 3600 * 1000));
  return years > 0 && years < 120 ? String(years) : '';
};

const patientName = (patient: any) =>
  [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim();

/**
 * Values the operator starts from. Everything here already exists on the
 * patient record, so staff only type what is new for this form.
 */
export const prefillClinicalFormValues = (
  type: ClinicalFormType,
  patient: any,
  admission?: any,
  therapist?: string,
): Record<string, string> => {
  const today = isoDate(new Date());
  const name = patientName(patient);
  const guardian = patient?.guardianName || '';
  const residence = [patient?.county, patient?.residentialAddress].filter(Boolean).join(', ');
  const admitted = isoDate(admission?.admissionDate || admission?.admission_date);
  const common: Record<string, string> = {
    clientName: name,
    counsellorName: '',
  };

  switch (type) {
    case 'BIO_PSYCHOSOCIAL_INTAKE':
      return {
        ...common,
        intakeDate: today,
        dateOfBirth: isoDate(patient?.dateOfBirth),
        age: ageFrom(patient?.dateOfBirth),
        gender: patient?.gender || '',
        placeOfResidence: residence,
        phone: patient?.phone || '',
        email: patient?.email || '',
        significantOther: guardian,
        relationship: guardian ? 'Guardian' : '',
        soPhone: patient?.guardianPhone || '',
        counsellorDate: today,
      };
    case 'COUNSELLING_CONSENT':
      return {
        clientName: name,
        institution: 'Calyvia Wellness Center',
        counsellorName: '',
        consentDate: today,
      };
    case 'SOAP_NOTES':
      return { serviceUserCode: '', sessionNo: '', date: today, time: '', duration: '', counsellorName: '' };
    case 'COUNSELLING_SESSION_PLAN':
      return {
        clientName: name,
        admissionDate: admitted,
        counsellorName: '',
        notes: '',
      };
    case 'FAMILY_CONJOINT':
      // Every session starts blank: a new family session must not inherit the
      // answers of the last one. Only the therapist is carried in, and that can
      // be corrected if someone else ran the session.
      return {
        familyMember1: '',
        familyMember2: '',
        familyMember3: '',
        familyMember4: '',
        familyMember5: '',
        issuesRaised: '',
        conclusion: '',
        therapistName: therapist || '',
      };
    case 'AFTERCARE_AGREEMENT':
      // One agreement per discharge. The discharge date defaults to today and
      // can be corrected to the day the client actually left.
      return {
        clientName: name,
        dischargeDate: today,
        counsellorName: therapist || '',
      };
    default:
      return common;
  }
};
