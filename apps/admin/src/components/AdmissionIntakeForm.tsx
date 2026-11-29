'use client';

import React from 'react';

export type IntakeFormValues = Record<string, string>;

export const emptyIntakeForm: IntakeFormValues = {
  admissionDate: '',
  admissionTime: '',
  referredBy: '',
  referralPhone: '',
  referralEmail: '',
  causeOfAdmission: '',
  programMode: 'INPATIENT',

  admissionNumber: '',
  clientSurname: '',
  firstName: '',
  lastName: '',
  age: '',
  gender: '',
  nationality: '',
  placeOfBirth: '',
  orderOfBirth: '',
  idPassportNumber: '',
  currentResidence: '',
  postalAddress: '',
  postalCode: '',
  cellPhone: '',
  email: '',
  maritalStatus: '',
  numberOfChildren: '',
  languageSpoken: '',
  educationLevel: '',

  nextOfKinName: '',
  nextOfKinRelationship: '',
  nextOfKinPhone: '',
  nextOfKinAddress: '',
  nextOfKinEmail: '',

  presentingProblems: '',
  drugsOfChoice: '',
  onsetOfUse: '',
  frequencyOfUse: '',
  mentalStatusMood: '',
  sleepPattern: '',
  violentBehavior: '',
  allergies: '',
  currentMedication: '',

  generalHealthHistory: '',
  psychiatricHistory: '',
  previousAdmissions: '',
  significantMedicalProblems: '',
  everSuicidal: '',
  suicideAttemptHistory: '',
  familyMentalIllness: '',
  familyAddictions: '',
  familySuicideHomicide: '',

  everArrested: '',
  arrestDetails: '',
  arrestReason: '',
  currentLegalUndertaking: '',
  legalDetails: '',
  otherObservations: '',

  emergencyContact1Name: '',
  emergencyContact1Phone: '',
  emergencyContact2Name: '',
  emergencyContact2Phone: '',
  emergencyContact3Name: '',
  emergencyContact3Phone: '',

  patientFullName: '',
  sponsorFullName: '',
  patientSignature: '',
  patientSignatureDate: '',
  administratorCounsellor: '',
  administratorSignature: '',
  administratorSignatureDate: '',
};

interface FieldProps {
  label: string;
  field: keyof IntakeFormValues;
  value: IntakeFormValues;
  onChange: (patch: IntakeFormValues) => void;
  placeholder?: string;
  options?: string[];
  textarea?: boolean;
  wide?: boolean;
}

const Field: React.FC<FieldProps> = ({
  label,
  field,
  value,
  onChange,
  placeholder,
  options,
  textarea,
  wide,
}) => {
  const current = value[field] ?? '';
  const controlClass =
    'w-full bg-surface-subtle border border-border rounded-lg px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-primary';
  const update = (next: string) => onChange({ [field]: next });

  return (
    <label className={`block ${wide ? 'sm:col-span-2 lg:col-span-3' : ''}`}>
      <span className="block text-[10px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
        {label}
      </span>
      {options ? (
        <select value={current} onChange={(e) => update(e.target.value)} className={controlClass}>
          <option value="">—</option>
          {options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : textarea ? (
        <textarea
          value={current}
          onChange={(e) => update(e.target.value)}
          placeholder={placeholder}
          rows={2}
          className={`${controlClass} resize-y`}
        />
      ) : (
        <input
          type="text"
          value={current}
          onChange={(e) => update(e.target.value)}
          placeholder={placeholder}
          className={controlClass}
        />
      )}
    </label>
  );
};

interface SectionProps {
  title: string;
  children: React.ReactNode;
}

const Section: React.FC<SectionProps> = ({ title, children }) => (
  <section className="space-y-3 pt-4 border-t border-border first:border-t-0 first:pt-0">
    <h4 className="font-serif text-sm font-bold text-foreground">{title}</h4>
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">{children}</div>
  </section>
);

interface AdmissionIntakeFormProps {
  value: IntakeFormValues;
  onChange: (patch: IntakeFormValues) => void;
}

/** Full two-page admission and client intake form, rendered inside the admission modal. */
export const AdmissionIntakeForm: React.FC<AdmissionIntakeFormProps> = ({ value, onChange }) => (
  <div className="space-y-5">
    <Section title="Admission & Referral">
      <Field label="Date of admission" field="admissionDate" value={value} onChange={onChange} placeholder="DD MMM YYYY" />
      <Field label="Time of admission" field="admissionTime" value={value} onChange={onChange} placeholder="09:30" />
      <Field label="Admission number" field="admissionNumber" value={value} onChange={onChange} placeholder="Generated automatically" />
      <Field label="Referred by" field="referredBy" value={value} onChange={onChange} wide />
      <Field label="Referral phone" field="referralPhone" value={value} onChange={onChange} />
      <Field label="Referral email" field="referralEmail" value={value} onChange={onChange} />
      <Field label="Cause of admission" field="causeOfAdmission" value={value} onChange={onChange} wide textarea />
      <Field
        label="Mode of program"
        field="programMode"
        value={value}
        onChange={onChange}
        options={['INPATIENT', 'OUTPATIENT']}
      />
    </Section>

    <Section title="Personal Details">
      <Field label="Client name (surname)" field="clientSurname" value={value} onChange={onChange} />
      <Field label="First name" field="firstName" value={value} onChange={onChange} />
      <Field label="Last name" field="lastName" value={value} onChange={onChange} />
      <Field label="Age" field="age" value={value} onChange={onChange} />
      <Field label="Gender" field="gender" value={value} onChange={onChange} options={['MALE', 'FEMALE', 'OTHER']} />
      <Field label="Nationality" field="nationality" value={value} onChange={onChange} />
      <Field label="Place of birth" field="placeOfBirth" value={value} onChange={onChange} />
      <Field label="Order of birth" field="orderOfBirth" value={value} onChange={onChange} />
      <Field label="ID / Passport no." field="idPassportNumber" value={value} onChange={onChange} />
      <Field label="Current residence" field="currentResidence" value={value} onChange={onChange} />
      <Field label="Postal address" field="postalAddress" value={value} onChange={onChange} />
      <Field label="Postal code" field="postalCode" value={value} onChange={onChange} />
      <Field label="Cell phone" field="cellPhone" value={value} onChange={onChange} />
      <Field label="Email" field="email" value={value} onChange={onChange} />
      <Field label="Marital status" field="maritalStatus" value={value} onChange={onChange} options={['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED']} />
      <Field label="No. of children" field="numberOfChildren" value={value} onChange={onChange} />
      <Field label="Language spoken" field="languageSpoken" value={value} onChange={onChange} />
      <Field label="Level of education" field="educationLevel" value={value} onChange={onChange} />
    </Section>

    <Section title="Next of Kin / Sponsor">
      <Field label="Full name" field="nextOfKinName" value={value} onChange={onChange} wide />
      <Field label="Relationship to client" field="nextOfKinRelationship" value={value} onChange={onChange} />
      <Field label="Cell phone" field="nextOfKinPhone" value={value} onChange={onChange} />
      <Field label="Postal address" field="nextOfKinAddress" value={value} onChange={onChange} />
      <Field label="Email" field="nextOfKinEmail" value={value} onChange={onChange} />
    </Section>

    <Section title="Intake Form">
      <Field label="Presenting problems" field="presentingProblems" value={value} onChange={onChange} wide textarea />
      <Field label="Drug(s) of choice" field="drugsOfChoice" value={value} onChange={onChange} wide />
      <Field label="Onset of use" field="onsetOfUse" value={value} onChange={onChange} />
      <Field label="Frequency of use" field="frequencyOfUse" value={value} onChange={onChange} />
      <Field label="Current mental status and mood" field="mentalStatusMood" value={value} onChange={onChange} wide textarea />
      <Field label="Sleep pattern" field="sleepPattern" value={value} onChange={onChange} />
      <Field label="Violent behaviour" field="violentBehavior" value={value} onChange={onChange} />
      <Field label="Allergies to food and medicine" field="allergies" value={value} onChange={onChange} wide textarea />
      <Field label="Currently under medication" field="currentMedication" value={value} onChange={onChange} wide textarea />
    </Section>

    <Section title="Medical History">
      <Field label="General health history" field="generalHealthHistory" value={value} onChange={onChange} wide textarea />
      <Field label="Medical / psychiatry history" field="psychiatricHistory" value={value} onChange={onChange} wide textarea />
      <Field label="Previous admissions (hospital / rehab)" field="previousAdmissions" value={value} onChange={onChange} wide textarea />
      <Field label="Significant medical problems" field="significantMedicalProblems" value={value} onChange={onChange} wide textarea />
      <Field label="Ever been suicidal?" field="everSuicidal" value={value} onChange={onChange} options={['YES', 'NO']} />
      <Field label="History of suicide attempts" field="suicideAttemptHistory" value={value} onChange={onChange} />
      <Field label="Family history of mental illness" field="familyMentalIllness" value={value} onChange={onChange} wide />
      <Field label="Family history of addictions" field="familyAddictions" value={value} onChange={onChange} wide />
      <Field label="Family history of suicide / homicide" field="familySuicideHomicide" value={value} onChange={onChange} wide />
    </Section>

    <Section title="Legal History">
      <Field label="Ever arrested or held in a police cell?" field="everArrested" value={value} onChange={onChange} options={['YES', 'NO']} />
      <Field label="How many times and when?" field="arrestDetails" value={value} onChange={onChange} wide />
      <Field label="Reason for arrest" field="arrestReason" value={value} onChange={onChange} wide textarea />
      <Field label="Current legal undertaking?" field="currentLegalUndertaking" value={value} onChange={onChange} options={['YES', 'NO']} />
      <Field label="Legal undertaking details" field="legalDetails" value={value} onChange={onChange} wide textarea />
    </Section>

    <Section title="Other Observations & Emergency Contacts">
      <Field label="Other concerns / observations" field="otherObservations" value={value} onChange={onChange} wide textarea />
      <Field label="Contact 1 name" field="emergencyContact1Name" value={value} onChange={onChange} />
      <Field label="Contact 1 telephone" field="emergencyContact1Phone" value={value} onChange={onChange} />
      <Field label="Contact 2 name" field="emergencyContact2Name" value={value} onChange={onChange} />
      <Field label="Contact 2 telephone" field="emergencyContact2Phone" value={value} onChange={onChange} />
      <Field label="Contact 3 name" field="emergencyContact3Name" value={value} onChange={onChange} />
      <Field label="Contact 3 telephone" field="emergencyContact3Phone" value={value} onChange={onChange} />
    </Section>

    <Section title="Certification">
      <Field label="Patient's full names" field="patientFullName" value={value} onChange={onChange} />
      <Field label="Sponsor's full names" field="sponsorFullName" value={value} onChange={onChange} />
      <Field label="Patient typed acknowledgement" field="patientSignature" value={value} onChange={onChange} />
      <Field label="Patient date" field="patientSignatureDate" value={value} onChange={onChange} placeholder="DD MMM YYYY" />
      <Field label="Administrator / Counsellor" field="administratorCounsellor" value={value} onChange={onChange} />
      <Field label="Administrator typed acknowledgement" field="administratorSignature" value={value} onChange={onChange} />
      <Field label="Administrator date" field="administratorSignatureDate" value={value} onChange={onChange} placeholder="DD MMM YYYY" />
    </Section>
  </div>
);
