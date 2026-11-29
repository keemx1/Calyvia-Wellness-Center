export type ClinicalFormType =
  | 'TREATMENT_DISCHARGE_SUMMARY'
  | 'REFERRAL_LETTER'
  | 'INVOLUNTARY_ADMISSION'
  | 'DISCHARGE_CLEARANCE'
  | 'CLIENT_CONSENT'
  | 'AUTHORIZATION_TO_RELEASE_INFORMATION'
  | 'AFTERCARE_AGREEMENT';

export interface ClinicalFormField {
  key: string;
  label: string;
  type?: 'text' | 'date' | 'textarea' | 'signature';
  rows?: number;
  hint?: string;
}

export interface ClinicalFormDefinition {
  type: ClinicalFormType;
  title: string;
  description: string;
  sections: Array<{ title: string; fields: ClinicalFormField[] }>;
}

const clientSection: ClinicalFormField[] = [
  { key: 'clientName', label: 'Client name' },
  { key: 'clientPhone', label: 'Cell phone' },
  { key: 'clientAge', label: 'Age' },
  { key: 'gender', label: 'Gender' },
  { key: 'nationality', label: 'Nationality' },
  { key: 'idPassportNumber', label: 'ID / passport number' },
];

const signatureHint = 'Type the full name exactly as it should appear on the form.';

export const CLINICAL_FORM_DEFINITIONS: ClinicalFormDefinition[] = [
  {
    type: 'TREATMENT_DISCHARGE_SUMMARY',
    title: 'Treatment Discharge Summary',
    description: 'Final clinical summary, services provided and discharge sign-off.',
    sections: [
      {
        title: 'Client & discharge details',
        fields: [
          ...clientSection,
          { key: 'reportDate', label: 'Date of report', type: 'date' },
          { key: 'dischargeDate', label: 'Discharge date', type: 'date' },
          { key: 'referralSource', label: 'Referral source' },
          { key: 'levelOfCare', label: 'Type / level of care' },
          { key: 'lengthOfTreatment', label: 'Length of treatment' },
        ],
      },
      {
        title: 'Clinical narrative',
        fields: [
          { key: 'initialReason', label: 'Initial reason for treatment', type: 'textarea', rows: 2 },
          { key: 'reasonsForDischarge', label: 'Reasons for discharge', type: 'textarea', rows: 2 },
          { key: 'servicesProvided', label: 'Services provided', type: 'textarea', rows: 2 },
          { key: 'dischargeSummary', label: 'Discharge summary', type: 'textarea', rows: 6 },
        ],
      },
      {
        title: 'Sign-off',
        fields: [
          { key: 'clinicianName', label: 'Clinician name / title' },
          { key: 'clinicianSignature', label: 'Clinician signature', type: 'signature', hint: signatureHint },
          { key: 'clinicianSignatureDate', label: 'Signature date', type: 'date' },
          { key: 'clientNameConfirmation', label: "Client's name" },
        ],
      },
    ],
  },
  {
    type: 'REFERRAL_LETTER',
    title: 'Referral Letter',
    description: 'Two-page referral report with history, progress, prognosis and plan.',
    sections: [
      {
        title: 'Referral & client details',
        fields: [
          { key: 'referralDate', label: 'Date of referral', type: 'date' },
          { key: 'referralSource', label: 'Source of referral' },
          { key: 'referralReason', label: 'Reasons for referral' },
          { key: 'escortName', label: 'Name of escort' },
          { key: 'escortPhone', label: 'Escort cell phone' },
          ...clientSection.filter((field) => field.key !== 'gender'),
          { key: 'clientGender', label: 'Gender' },
        ],
      },
      {
        title: 'Next of kin & contacts',
        fields: [
          { key: 'nextOfKinName', label: "Client's next of kin" },
          { key: 'nextOfKinAge', label: 'Next of kin age' },
          { key: 'nextOfKinGender', label: 'Next of kin gender' },
          { key: 'nextOfKinPhone', label: 'Next of kin cell phone' },
          { key: 'contactPerson', label: 'Contact person' },
          { key: 'relationship', label: 'Relationship' },
        ],
      },
      {
        title: 'Clinical report',
        fields: [
          { key: 'briefHistory', label: 'Brief history', type: 'textarea', rows: 3 },
          { key: 'problemAreas', label: 'Problem areas', type: 'textarea', rows: 3 },
          { key: 'progressMade', label: 'Progress made' },
          { key: 'stuckPoints', label: 'Stuck points' },
          { key: 'prognosis', label: 'Prognosis' },
          { key: 'familyInvolvement', label: 'Family and significant other involvement' },
          { key: 'plan', label: 'Plan', type: 'textarea', rows: 3 },
        ],
      },
      {
        title: 'Reported by',
        fields: [
          { key: 'reporterName', label: 'Name of reporter' },
          { key: 'reporterDesignation', label: 'Designation' },
        ],
      },
    ],
  },
  {
    type: 'INVOLUNTARY_ADMISSION',
    title: 'Involuntary Admission Form',
    description: 'Mental Health Act application and official treatment plan tables.',
    sections: [
      {
        title: 'Application',
        fields: [
          { key: 'applicantName', label: 'Full names of applicant' },
          { key: 'applicantAddress', label: 'Address of applicant' },
          { key: 'clientName', label: 'Full name of client' },
          { key: 'relatedPerson', label: 'Husband / wife / related person' },
          { key: 'relationshipDetails', label: 'Relationship details', type: 'textarea', rows: 2 },
          { key: 'noRelativeName', label: 'Client name (if no husband, wife or relative)' },
          { key: 'circumstances', label: 'Connection and circumstances', type: 'textarea', rows: 3 },
          { key: 'recommendedClient', label: 'Recommendation for: (client name)' },
          { key: 'referringDoctor', label: 'Signed by' },
          { key: 'applicantSignature', label: 'Applicant signature', type: 'signature', hint: signatureHint },
        ],
      },
      {
        title: 'For official use only',
        fields: [
          { key: 'decision', label: 'Admitted / rejected' },
          { key: 'admittingOfficer', label: 'Signature of admitting officer', type: 'signature', hint: signatureHint },
        ],
      },
      {
        title: "Client's objectives",
        fields: [
          {
            key: 'objectives',
            label: 'Objectives (one per row)',
            type: 'textarea',
            rows: 5,
            hint: 'Each line is placed in its own numbered table row.',
          },
          { key: 'resourcesRequired', label: 'Resources required (one per row)', type: 'textarea', rows: 5 },
          { key: 'objectivesWhen', label: 'When: start date, days, time, duration (one per row)', type: 'textarea', rows: 5 },
          { key: 'objectivesWhere', label: 'Where (one per row)', type: 'textarea', rows: 5 },
          { key: 'objectivesClientComments', label: "Client's comments" },
          {
            key: 'objectivesClientSignature',
            label: "Client's signature",
            type: 'signature',
            hint: signatureHint,
          },
        ],
      },
      {
        title: 'Clinical interventions',
        fields: [
          {
            key: 'clinicalInterventions',
            label: 'Clinical interventions (one per row)',
            type: 'textarea',
            rows: 5,
            hint: 'Each line is placed in its own numbered table row.',
          },
          { key: 'interventionResources', label: 'Resources required (one per row)', type: 'textarea', rows: 5 },
          { key: 'interventionWhen', label: 'When: start date, days, time, duration (one per row)', type: 'textarea', rows: 5 },
          { key: 'interventionWhere', label: 'Where (one per row)', type: 'textarea', rows: 5 },
          { key: 'interventionClientComments', label: "Client's comments" },
          {
            key: 'interventionClientSignature',
            label: "Client's signature",
            type: 'signature',
            hint: signatureHint,
          },
        ],
      },
    ],
  },
  {
    type: 'DISCHARGE_CLEARANCE',
    title: 'Client Discharge Clearance Form',
    description: 'Office confirmation that the outstanding balance is cleared before discharge.',
    sections: [
      {
        title: 'Client & sponsor',
        fields: [
          { key: 'sponsorName', label: "Sponsor's name" },
          { key: 'clientName', label: "Client's name" },
          { key: 'clearanceDate', label: 'Date', type: 'date' },
        ],
      },
      {
        title: 'Outstanding balances',
        fields: [
          { key: 'treatmentBalance', label: 'Treatment fee (KSh)' },
          { key: 'medicationBalance', label: 'Medication fee (KSh)' },
          { key: 'doctorBalance', label: "Doctor's fee (KSh)" },
          { key: 'otherBalance', label: 'Any other balance (KSh)' },
        ],
      },
      {
        title: 'By management',
        fields: [
          { key: 'receiverName', label: 'Name of receiver' },
          { key: 'receiverSignature', label: 'Signature', type: 'signature', hint: signatureHint },
          { key: 'companySeal', label: 'Company seal / stamp reference' },
        ],
      },
    ],
  },
  {
    type: 'CLIENT_CONSENT',
    title: 'Client Consent Form',
    description: 'Client, sponsor and counsellor consent with typed signature names and dates.',
    sections: [
      {
        title: 'Consent',
        fields: [
          { key: 'clientName', label: 'Client name' },
          { key: 'clientSignature', label: 'Client signature', type: 'signature', hint: signatureHint },
          { key: 'clientSignatureDate', label: 'Client date', type: 'date' },
          { key: 'sponsorSignature', label: 'Sponsor / parent signature', type: 'signature', hint: signatureHint },
          { key: 'sponsorSignatureDate', label: 'Sponsor / parent date', type: 'date' },
          { key: 'counsellorSignature', label: 'Counsellor signature', type: 'signature', hint: signatureHint },
          { key: 'counsellorSignatureDate', label: 'Counsellor date', type: 'date' },
        ],
      },
    ],
  },
  {
    type: 'AUTHORIZATION_TO_RELEASE_INFORMATION',
    title: 'Authorization to Release Information',
    description: 'Client authorization for disclosure, expiry conditions and witnesses.',
    sections: [
      {
        title: 'Authorization',
        fields: [
          { key: 'clientName', label: 'Client name' },
          {
            key: 'recipients',
            label: 'Person(s) or organization to receive information',
            type: 'textarea',
            rows: 3,
          },
          {
            key: 'informationTypes',
            label: 'Specific type of information to disclose',
            type: 'textarea',
            rows: 3,
          },
          { key: 'disclosurePurpose', label: 'Purpose and need for disclosure', type: 'textarea', rows: 3 },
        ],
      },
      {
        title: 'Expiry',
        fields: [
          { key: 'expiryDate', label: 'Expiry date', type: 'date' },
          { key: 'expiryEvent', label: 'Event' },
          { key: 'expiryCondition', label: 'Condition' },
        ],
      },
      {
        title: 'Signatures',
        fields: [
          { key: 'witnessName', label: 'Witnessed by' },
          { key: 'witnessDate', label: 'Witness date', type: 'date' },
          { key: 'clientSignature', label: "Client's signature", type: 'signature', hint: signatureHint },
          { key: 'clientSignatureDate', label: "Client's date", type: 'date' },
        ],
      },
    ],
  },
  {
    type: 'AFTERCARE_AGREEMENT',
    title: 'Aftercare Agreement',
    description: 'One-year aftercare commitment, sponsor involvement and staff sign-off.',
    sections: [
      {
        title: 'Agreement',
        fields: [
          { key: 'clientName', label: 'Client name' },
          { key: 'aftercareDischargeDate', label: 'Being discharged on', type: 'date' },
          {
            key: 'aftercareClientSignature',
            label: 'Client signature',
            type: 'signature',
            hint: signatureHint,
          },
          { key: 'aftercareClientSignatureDate', label: 'Client date', type: 'date' },
        ],
      },
      {
        title: 'Sponsor',
        fields: [
          { key: 'aftercareSponsorName', label: 'Witnessed by sponsor name' },
          {
            key: 'aftercareSponsorSignature',
            label: 'Sponsor signature',
            type: 'signature',
            hint: signatureHint,
          },
          { key: 'aftercareSponsorSignatureDate', label: 'Sponsor date', type: 'date' },
        ],
      },
      {
        title: 'Centre sign-off',
        fields: [
          { key: 'coordinatorName', label: 'Clinical coordinator name' },
          {
            key: 'coordinatorSignature',
            label: 'Clinical coordinator signature',
            type: 'signature',
            hint: signatureHint,
          },
          { key: 'coordinatorSignatureDate', label: 'Clinical coordinator date', type: 'date' },
          { key: 'counsellorName', label: "Counsellor's name" },
          {
            key: 'aftercareCounsellorSignature',
            label: "Counsellor's signature",
            type: 'signature',
            hint: signatureHint,
          },
          { key: 'aftercareCounsellorSignatureDate', label: "Counsellor's date", type: 'date' },
        ],
      },
    ],
  },
];

export const clinicalFormDefinition = (type: ClinicalFormType) =>
  CLINICAL_FORM_DEFINITIONS.find((definition) => definition.type === type) ||
  CLINICAL_FORM_DEFINITIONS[0];

const todayInput = () => new Date().toISOString().slice(0, 10);

export const initialClinicalFormValues = (
  type: ClinicalFormType,
  patient: any,
): Record<string, string> => {
  const name = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim();
  const guardian = patient?.guardianName || patient?.emergencyContactName || '';
  const base: Record<string, string> = {
    clientName: name,
    clientPhone: patient?.phone || '',
    clientAge: patient?.age ? String(patient.age) : '',
    gender: patient?.gender || '',
    nationality: patient?.nationality || '',
    idPassportNumber: patient?.nationalIdNumber || '',
  };

  switch (type) {
    case 'TREATMENT_DISCHARGE_SUMMARY':
      return {
        ...base,
        reportDate: todayInput(),
        clientNameConfirmation: name,
        clinicianSignatureDate: todayInput(),
      };
    case 'REFERRAL_LETTER':
      return {
        ...base,
        referralDate: todayInput(),
        clientGender: patient?.gender || '',
        nextOfKinName: guardian,
        nextOfKinPhone: patient?.guardianPhone || '',
      };
    case 'INVOLUNTARY_ADMISSION':
      return { ...base, recommendedClient: name };
    case 'DISCHARGE_CLEARANCE':
      return { ...base, sponsorName: guardian, clearanceDate: todayInput() };
    case 'CLIENT_CONSENT':
      return { ...base, clientSignature: name, clientSignatureDate: todayInput() };
    case 'AUTHORIZATION_TO_RELEASE_INFORMATION':
      return { ...base, clientSignature: name, clientSignatureDate: todayInput() };
    case 'AFTERCARE_AGREEMENT':
      return {
        ...base,
        aftercareDischargeDate: todayInput(),
        aftercareClientSignature: name,
        aftercareClientSignatureDate: todayInput(),
      };
    default:
      return base;
  }
};
