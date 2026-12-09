'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  PenLine,
  Plus,
  UserPlus,
  X,
} from 'lucide-react';

import { IdDocumentCapture } from './IdDocumentCapture';
import {
  buildPaymentSchedule,
  channelForPaymentMethod,
  paymentAgreementAmounts,
  tariffPackagesFor,
  type SessionDelivery,
  type TherapyType,
} from '@calyvia/shared';

import { programmeServices, type ProgrammeMode } from './ProgrammeCatalogue';
import {
  ProgrammePaymentMethodPicker,
  ProgrammePaymentPricing,
  ProgrammeScheduleBreakdown,
  type PaymentBasis,
} from './ProgrammePaymentPricing';
import { RulesAcceptance } from './RulesAcceptance';
import { useAuth } from './AuthContext';
import {
  FORM_DEFINITIONS,
  FORM_ORDER,
  PROGRAMMES,
  SignatureCapture,
  inMonths,
  inputClass,
  labelClass,
  today,
  type AdmissionType,
  type FormType,
  type ProgrammeId,
  type SignatureValue,
} from './ProgrammeAdmissionWizard';

interface PatientDraft {
  firstName: string;
  lastName: string;
  age: string;
  gender: 'MALE' | 'FEMALE';
  phone: string;
  county: string;
  guardianName: string;
  guardianPhone: string;
  guardianWhatsApp: string;
  guardianEmail: string;
}

interface Step {
  id: string;
  label: string;
  formType?: FormType;
}

/**
 * The three session types of Counselling & Psychotherapy. The choice is what
 * the charge sheet prices, so it decides the payment agreement figure.
 */
const THERAPY_TYPES: Array<{ id: TherapyType; name: string; description: string }> = [
  { id: 'INDIVIDUAL', name: 'Individual', description: 'One-to-one counselling or follow-up, 60 minutes.' },
  { id: 'GROUP', name: 'Group', description: 'Group counselling, 60-90 minutes, charged per person.' },
  { id: 'FAMILY', name: 'Family', description: 'Family counselling, 90 minutes.' },
];

/** The charge sheet prices sessions attended in person and online separately. */
const SESSION_DELIVERIES: Array<{ id: SessionDelivery; name: string; description: string }> = [
  { id: 'IN_PERSON', name: 'In person', description: 'The client attends the facility.' },
  { id: 'ONLINE', name: 'Online', description: 'The session is delivered remotely.' },
];

interface RegisterPatientWizardProps {
  token: string | null;
  apiUrl: string;
  onClose: () => void;
  onRegistered: (patient: any, savedForms: number, welcomeNotifications?: any[]) => void;
}

interface IdImages {
  front: string | null;
  back: string | null;
}

const EMPTY_PATIENT: PatientDraft = {
  firstName: '',
  lastName: '',
  age: '',
  gender: 'MALE',
  phone: '',
  county: 'Kiambu',
  guardianName: '',
  guardianPhone: '',
  guardianWhatsApp: '',
  guardianEmail: '',
};

const money = (amount: number) => amount.toLocaleString('en-KE');

/** Local calendar day (YYYY-MM-DD), so a morning admission is not dated yesterday. */
const localDay = () => {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

/** The API stores a date of birth; derive it from the entered age, keeping today's month and day. */
const birthDateFromAge = (age: number): string => {
  const date = new Date();
  date.setFullYear(date.getFullYear() - age);
  return date.toISOString().slice(0, 10);
};



/**
 * The full reception admission flow: patient identity, programme choice,
 * care mode, voluntary/involuntary route, optional emergency form, the four
 * Rehab documents and finally registration + signed PDF generation.
 */
export const RegisterPatientWizard: React.FC<RegisterPatientWizardProps> = ({
  token,
  apiUrl,
  onClose,
  onRegistered,
}) => {
  const [patient, setPatient] = useState<PatientDraft>(EMPTY_PATIENT);
  const { user } = useAuth();
  const [stepIndex, setStepIndex] = useState(0);
  const [programme, setProgramme] = useState<ProgrammeId>('rehabilitation');
  const [mode, setMode] = useState<ProgrammeMode>('INPATIENT');
  // Counselling & Psychotherapy is charged by session type and by how the
  // client attends, so both are chosen before the agreement is priced.
  const [therapyType, setTherapyType] = useState<TherapyType>('INDIVIDUAL');
  const [delivery, setDelivery] = useState<SessionDelivery>('IN_PERSON');
  const [paymentBasis, setPaymentBasis] = useState<PaymentBasis>('CASH');
  const [discountPercent, setDiscountPercent] = useState('');
  const [admissionType, setAdmissionType] = useState<AdmissionType>('VOLUNTARY');
  const [emergency, setEmergency] = useState(false);
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [signatures, setSignatures] = useState<Record<string, Record<string, SignatureValue>>>({});
  // The surrender list is a record of what a client handed over: what is
  // already written down stands, and later visits add to it. Nothing already
  // listed is editable or removable.
  const [surrenderItems, setSurrenderItems] = useState<Array<{ item: string; date: string; locked?: boolean }>>(
    Array.from({ length: 15 }, () => ({ item: '', date: '' })),
  );
  const [createdPatient, setCreatedPatient] = useState<any | null>(null);
  const [idImages, setIdImages] = useState<IdImages>({ front: null, back: null });
  const [idUploaded, setIdUploaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patientName = useMemo(
    () => [patient.firstName, patient.lastName].filter(Boolean).join(' ').trim(),
    [patient.firstName, patient.lastName],
  );

  // The charges follow the programme, mode and payment method chosen earlier.
  const serviceModes = programmeServices.find((item) => item.id === programme)?.modes ?? [];
  useEffect(() => {
    if (serviceModes.length && !serviceModes.includes(mode)) setMode(serviceModes[0]);
    // serviceModes is derived from programme; keyed on it to avoid resetting on every render.
  }, [programme]);

  const paymentMethod = values.PAYMENT_AGREEMENT?.paymentMethod || '';
  const packageOptions = useMemo(
    () =>
      tariffPackagesFor(
        programme,
        mode,
        channelForPaymentMethod(paymentMethod),
        therapyType,
        delivery,
      ),
    [programme, mode, paymentMethod, therapyType, delivery],
  );
  const selectedPackageId = values.PAYMENT_AGREEMENT?.tariffPackageId || '';
  const selectedPackage = useMemo(
    () => packageOptions.find((item) => item.id === selectedPackageId) ?? packageOptions[0] ?? null,
    [packageOptions, selectedPackageId],
  );
  const schedule = useMemo(
    () => (selectedPackage ? buildPaymentSchedule(selectedPackage, paymentBasis, discountPercent) : null),
    [selectedPackage, paymentBasis, discountPercent],
  );
  const baseTotal = schedule?.baseTotalKES ?? 0;
  const payableTotal = schedule?.payableTotalKES ?? 0;

  useEffect(() => {
    setValues((current) => ({
      ...current,
      PAYMENT_AGREEMENT: {
        ...(current.PAYMENT_AGREEMENT || {}),
        tariffPackageId: selectedPackage?.id || '',
        ...(schedule
          ? paymentAgreementAmounts(schedule)
          : { totalAmount: '', firstInstalment: '', secondInstalment: '', thirdInstalment: '', discountAmount: '' }),
      },
    }));
    // schedule is derived from these inputs; depending on them avoids re-running on every render.
  }, [selectedPackage?.id, paymentBasis, discountPercent, programme, mode, paymentMethod]);

  const steps = useMemo<Step[]>(() => {
    const result: Step[] = [
      { id: 'patient', label: 'Patient details' },
      { id: 'programme', label: 'Programme' },
      { id: 'mode', label: 'Care mode' },
    ];
    // Counselling & Psychotherapy is charged by session type, so the type has
    // to be chosen before the payment agreement can quote a figure. Every other
    // programme is unchanged.
    if (programme === 'counselling-psychotherapy') {
      result.push({ id: 'therapy', label: 'Session type' });
    }
    result.push({ id: 'route', label: 'Admission route' });
    const selected =
      admissionType === 'INVOLUNTARY' ? 'INVOLUNTARY_ADMISSION' : 'VOLUNTARY_ADMISSION';
    result.push({
      id: selected,
      label: FORM_DEFINITIONS[selected].name,
      formType: selected,
    });
    // Emergency is added as an extra step after the chosen route form.
    if (emergency) {
      result.push({
        id: FORM_DEFINITIONS.EMERGENCY_ADMISSION.type,
        label: 'Emergency form',
        formType: 'EMERGENCY_ADMISSION',
      });
    }
    (['CONSENT_TO_TREATMENT', 'PAYMENT_AGREEMENT', 'CLIENT_SURRENDER_LIST', 'RULES_AND_REGULATIONS'] as FormType[])
      .forEach((formType) =>
        result.push({ id: formType, label: FORM_DEFINITIONS[formType].name, formType }),
      );
    result.push({ id: 'review', label: 'Register & save' });
    return result;
  }, [admissionType, emergency, programme]);

  const patchPatient = (patch: Partial<PatientDraft>) =>
    setPatient((current) => ({ ...current, ...patch }));

  const patchValue = (formType: FormType, key: string, value: string) => {
    setValues((current) => ({
      ...current,
      [formType]: { ...(current[formType] || {}), [key]: value },
    }));
  };

  const patchSignature = (formType: FormType, role: string, value: SignatureValue) => {
    setSignatures((current) => ({
      ...current,
      [formType]: { ...(current[formType] || {}), [role]: value },
    }));
  };

  const defaultValues = (formType: FormType): Record<string, string> => {
    // The officer running the registration is named on the forms. Filled once
    // here so every step that asks for it starts with the answer.
    const officer = user?.fullName || '';
    const common: Record<string, string> = {
      clientName: patientName,
      patientName,
      serviceUserName: patientName,
      recommendedClient: patientName,
      admittingOfficer: officer,
      admittingStaffName: officer,
      admittingStaff: officer,
      date: today(),
    };
    if (formType === 'VOLUNTARY_ADMISSION') {
      return { ...common, applicantName: patientName, applicantAddress: patient.county };
    }
    if (formType === 'INVOLUNTARY_ADMISSION') {
      return { ...common, clientName: patientName, recommendedClient: patientName };
    }
    if (formType === 'EMERGENCY_ADMISSION') {
      return { ...common, clientName: patientName, clientAddress: patient.county };
    }
    if (formType === 'CONSENT_TO_TREATMENT') {
      return { ...common, serviceUserName: patientName };
    }
    if (formType === 'PAYMENT_AGREEMENT') {
      return {
        ...common,
        patientName,
        sponsorName: patient.guardianName,
        sponsorFullName: patient.guardianName,
        secondDate: inMonths(1),
        thirdDate: inMonths(2),
      };
    }
    if (formType === 'CLIENT_SURRENDER_LIST') {
      return { ...common, clientName: patientName };
    }
    return { ...common, clientName: patientName };
  };

  /**
   * Prefill is computed from what is known at the time, which at the very start
   * of a registration is very little: the patient's name is typed on the first
   * step, after the form values already exist. So a value the operator has
   * actually given wins, and a blank one is filled from the prefill - a name
   * typed in step 1 then reaches every form that asks for it, and the same
   * name shown on the review.
   */
  const mergePrefill = (
    defaults: Record<string, string>,
    current: Record<string, string> | undefined,
  ): Record<string, string> => {
    const merged: Record<string, string> = { ...defaults };
    for (const [key, value] of Object.entries(current ?? {})) {
      if (String(value ?? '').trim()) merged[key] = value;
    }
    return merged;
  };

  const ensureDefaults = () => {
    setValues((current) => {
      const next = { ...current };
      FORM_ORDER.forEach((formType) => {
        next[formType] = mergePrefill(defaultValues(formType), current[formType]);
      });
      return next;
    });
    setSignatures((current) => {
      const next = { ...current };
      Object.values(FORM_DEFINITIONS).forEach((definition) => {
        next[definition.type] = { ...(current[definition.type] || {}) };
        definition.signers.forEach((signer) => {
          if (!next[definition.type][signer.key]) {
            next[definition.type][signer.key] = {
              signerName: '',
              signedAt: today(),
              dataUrl: null,
            };
          }
        });
      });
      return next;
    });
  };

  const validateStep = (): string | null => {
    const step = steps[stepIndex];
    if (!step) return null;
    if (step.id === 'patient') {
      if (!patient.firstName.trim()) return 'Enter the patient first name.';
      if (!patient.lastName.trim()) return 'Enter the patient last name.';
      const age = Number(patient.age);
      if (!patient.age.trim() || !Number.isInteger(age) || age < 0 || age > 120) {
        return 'Enter the patient age (0–120 years).';
      }
      if (!patient.phone.trim()) return 'Enter the patient phone number.';
      if (patient.phone.replace(/\D/g, '').length < 9) {
        return 'Enter a valid patient phone number.';
      }
      if (!patient.county.trim()) return 'Enter the patient county or residence.';
      if (!idImages.front) return 'Take or choose a photo of the FRONT of the patient’s ID.';
      if (!idImages.back) return 'Take or choose a photo of the BACK of the patient’s ID.';
      return null;
    }
    if (!step.formType) return null;
    if (step.formType === 'RULES_AND_REGULATIONS' && values.RULES_AND_REGULATIONS?.termsAccepted !== 'true') {
      return 'Tick to confirm the client accepts the Rules and Regulations and Terms and Conditions.';
    }
    if (step.formType === 'PAYMENT_AGREEMENT') {
      const payment = values.PAYMENT_AGREEMENT || {};
      if (!payment.paymentMethod) return 'Choose how the client will pay: M-Pesa, bank, cash or insurance.';
      if (!schedule) {
        return 'No published tariff exists for this programme, mode and payment method, so the agreement cannot be issued.';
      }
      if (payment.paymentMethod === 'INSURANCE') {
        if (!payment.insurerName?.trim()) return 'Enter the insurer for the insurance payment.';
        if (!payment.insurancePolicyNumber?.trim()) return 'Enter the insurance policy or member number.';
      }
      if (payment.paymentMethod === 'BANK') {
        if (!payment.bankName?.trim()) return 'Enter the bank the client will pay into.';
        if (!payment.bankAccountNumber?.trim()) return 'Enter the bank account number to pay into.';
      }
    }
    const definition = FORM_DEFINITIONS[step.formType];
    for (const field of definition.fields) {
      if (field.required && !String(values[step.formType]?.[field.key] ?? '').trim()) {
        return `${field.label} is required.`;
      }
    }
    for (const signer of definition.signers) {
      const capture = signatures[step.formType]?.[signer.key];
      if (!capture?.signerName?.trim()) return `${signer.label}: type the full name.`;
      if (!capture?.dataUrl) return `${signer.label}: draw the signature.`;
      if (!capture.signedAt) return `${signer.label}: select the date signed.`;
    }
    return null;
  };

  const next = () => {
    const issue = validateStep();
    if (issue) {
      setError(issue);
      return;
    }
    // Prefilled answers are refreshed on every forward step, not only when the
    // patient step is left: the name and the admitting officer are known by
    // then, and each form should carry them.
    ensureDefaults();
    setError(null);
    setStepIndex((index) => Math.min(index + 1, steps.length - 1));
  };

  const registerPatient = async () => {
    const response = await fetch(`${apiUrl}/patients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        firstName: patient.firstName.trim(),
        lastName: patient.lastName.trim(),
        gender: patient.gender,
        phone: patient.phone.trim(),
        county: patient.county.trim() || 'Kiambu',
        residentialAddress: patient.county.trim() || 'Ruiru, Kiambu',
        dateOfBirth: birthDateFromAge(Number(patient.age)),
        guardianName: patient.guardianName.trim() || undefined,
        guardianPhone: patient.guardianPhone.trim() || undefined,
        guardianWhatsApp: patient.guardianWhatsApp.trim() || undefined,
        guardianEmail: patient.guardianEmail.trim() || undefined,
        deferGuardianWelcome: true,
      }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.message || `Patient registration failed (${response.status}).`);
    }
    if (!payload?.id) throw new Error('Patient registration did not return a patient id.');
    return payload;
  };

  const uploadIdDocuments = async (patientId: string) => {
    const sides: Array<{ category: 'ID_FRONT' | 'ID_BACK'; side: string; dataUrl: string | null }> = [
      { category: 'ID_FRONT', side: 'front', dataUrl: idImages.front },
      { category: 'ID_BACK', side: 'back', dataUrl: idImages.back },
    ];
    for (const item of sides) {
      if (!item.dataUrl) throw new Error(`The ${item.side} of the patient’s ID is missing.`);
      const response = await fetch(`${apiUrl}/patients/${patientId}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          fileName: `id-${item.side}.jpg`,
          mimeType: 'image/jpeg',
          dataBase64: item.dataUrl,
          category: item.category,
        }),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || `Could not save the ${item.side} of the ID (${response.status}).`);
      }
    }
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    let patientRecord = createdPatient;
    try {
      if (!patientRecord) {
        patientRecord = await registerPatient();
        setCreatedPatient(patientRecord);
      }
      if (!idUploaded) {
        await uploadIdDocuments(patientRecord.id);
        setIdUploaded(true);
      }

      const formTypes = steps
        .map((step) => step.formType)
        .filter((value): value is FormType => Boolean(value));
      const body = {
        patientId: patientRecord.id,
        programmeId: programme,
        programmeName: PROGRAMMES.find((item) => item.id === programme)?.name || 'Rehab',
        mode,
        admissionType,
        emergency,
        batchId:
          typeof crypto !== 'undefined' && 'randomUUID' in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        forms: formTypes.map((type) => ({
          formType: type,
          formData: {
            ...(values[type] || {}),
            ...(type === 'CLIENT_SURRENDER_LIST' ? { surrenderItems } : {}),
            ...(type === 'RULES_AND_REGULATIONS'
              ? {
                  termsAccepted: values[type]?.termsAccepted === 'true',
                  termsAcceptedAt: localDay(),
                }
              : {}),
          },
          signatures: signatures[type] || {},
          completedAt: new Date().toISOString(),
        })),
      };
      const response = await fetch(`${apiUrl}/programme-admissions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || `Could not save admission forms (${response.status}).`);
      }
      const saved = await response.json().catch(() => ({}));
      onRegistered(patientRecord, formTypes.length, saved?.welcomeNotifications || []);
    } catch (err: any) {
      const message = err?.message || 'Could not complete the admission.';
      setError(
        createdPatient
          ? `Patient ${patientName} was registered, but the signed forms could not be saved: ${message} Press the save button to retry the forms.`
          : message,
      );
    } finally {
      setSaving(false);
    }
  };

  const renderPatientStep = () => (
    <div className="space-y-4">
      <div>
        <h3 className="font-serif text-base font-bold text-foreground">Patient details</h3>
        <p className="text-[11px] text-muted-foreground mt-0.5">
          The patient record is created when the admission is saved at the end.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelClass}>
            First name <span className="text-destructive">*</span>
          </label>
          <input
            className={inputClass}
            value={patient.firstName}
            onChange={(event) => patchPatient({ firstName: event.target.value })}
          />
        </div>
        <div>
          <label className={labelClass}>
            Last name <span className="text-destructive">*</span>
          </label>
          <input
            className={inputClass}
            value={patient.lastName}
            onChange={(event) => patchPatient({ lastName: event.target.value })}
          />
        </div>
        <div>
          <label className={labelClass}>
            Age (years) <span className="text-destructive">*</span>
          </label>
          <input
            type="number"
            min={0}
            max={120}
            inputMode="numeric"
            className={`${inputClass} font-mono`}
            placeholder="e.g. 24"
            value={patient.age}
            onChange={(event) => patchPatient({ age: event.target.value })}
          />
        </div>
        <div>
          <label className={labelClass}>
            Phone number <span className="text-destructive">*</span>
          </label>
          <input
            className={`${inputClass} font-mono`}
            placeholder="+2547XXXXXXXX"
            value={patient.phone}
            onChange={(event) => patchPatient({ phone: event.target.value })}
          />
        </div>
        <div>
          <label className={labelClass}>Gender</label>
          <select
            className={inputClass}
            value={patient.gender}
            onChange={(event) => patchPatient({ gender: event.target.value as 'MALE' | 'FEMALE' })}
          >
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass}>
            County / residence <span className="text-destructive">*</span>
          </label>
          <input
            className={inputClass}
            value={patient.county}
            onChange={(event) => patchPatient({ county: event.target.value })}
          />
        </div>
      </div>

      <div className="pt-3 border-t border-border space-y-3">
        <div>
          <p className="text-foreground font-semibold text-sm">Identification document</p>
          <p className="text-[11px] text-muted-foreground">
            Take a clear photo, or choose a file, of the front and back of the patient’s ID. Both sides
            are required and are saved to the patient’s record and the Photos section.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <IdDocumentCapture
            label="ID — front"
            value={idImages.front}
            onChange={(dataUrl) => setIdImages((current) => ({ ...current, front: dataUrl }))}
            disabled={saving || idUploaded}
          />
          <IdDocumentCapture
            label="ID — back"
            value={idImages.back}
            onChange={(dataUrl) => setIdImages((current) => ({ ...current, back: dataUrl }))}
            disabled={saving || idUploaded}
          />
        </div>
      </div>

      <div className="pt-3 border-t border-border space-y-3">
        <div className="flex items-center gap-2 text-foreground font-semibold">
          <UserPlus className="w-4 h-4 text-primary" />
          <span>Parent / Guardian</span>
        </div>
        <p className="text-[11px] text-muted-foreground -mt-2">
          A welcome message is sent to the guardian on SMS and WhatsApp using the numbers below.
        </p>
        <div>
          <label className={labelClass}>Guardian full name</label>
          <input
            className={inputClass}
            placeholder="e.g. Mary Wanjiku"
            value={patient.guardianName}
            onChange={(event) => patchPatient({ guardianName: event.target.value })}
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Phone (welcome SMS)</label>
            <input
              className={`${inputClass} font-mono`}
              placeholder="+2547XXXXXXXX"
              value={patient.guardianPhone}
              onChange={(event) => patchPatient({ guardianPhone: event.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>WhatsApp number</label>
            <input
              className={`${inputClass} font-mono`}
              placeholder="+2547XXXXXXXX"
              value={patient.guardianWhatsApp}
              onChange={(event) => patchPatient({ guardianWhatsApp: event.target.value })}
            />
          </div>
        </div>
        <div>
          <label className={labelClass}>Guardian email (optional)</label>
          <input
            type="email"
            className={inputClass}
            placeholder="guardian@example.co.ke"
            value={patient.guardianEmail}
            onChange={(event) => patchPatient({ guardianEmail: event.target.value })}
          />
        </div>
      </div>
    </div>
  );

  const renderFormStep = (formType: FormType) => {
    const definition = FORM_DEFINITIONS[formType];
    return (
      <div className="space-y-4">
        <div>
          <h3 className="font-serif text-base font-bold text-foreground">{definition.name}</h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">{definition.description}</p>
        </div>
        {formType === 'PAYMENT_AGREEMENT' && (
          <ProgrammePaymentMethodPicker
            method={values.PAYMENT_AGREEMENT?.paymentMethod || ''}
            insurerName={values.PAYMENT_AGREEMENT?.insurerName || ''}
            insurancePolicyNumber={values.PAYMENT_AGREEMENT?.insurancePolicyNumber || ''}
            bankName={values.PAYMENT_AGREEMENT?.bankName || ''}
            bankAccountNumber={values.PAYMENT_AGREEMENT?.bankAccountNumber || ''}
            onMethodChange={(method) => patchValue('PAYMENT_AGREEMENT', 'paymentMethod', method)}
            onInsurerChange={(value) => patchValue('PAYMENT_AGREEMENT', 'insurerName', value)}
            onPolicyChange={(value) => patchValue('PAYMENT_AGREEMENT', 'insurancePolicyNumber', value)}
            onBankNameChange={(value) => patchValue('PAYMENT_AGREEMENT', 'bankName', value)}
            onBankAccountChange={(value) => patchValue('PAYMENT_AGREEMENT', 'bankAccountNumber', value)}
          />
        )}
        {formType === 'PAYMENT_AGREEMENT' && (
          <ProgrammeScheduleBreakdown
            packages={packageOptions}
            selectedId={selectedPackage?.id || ''}
            schedule={schedule}
            onSelect={(packageId) => patchValue('PAYMENT_AGREEMENT', 'tariffPackageId', packageId)}
          />
        )}
        {formType === 'PAYMENT_AGREEMENT' && (
          <ProgrammePaymentPricing
            basis={paymentBasis}
            discountPercent={discountPercent}
            baseTotal={baseTotal}
            payableTotal={payableTotal}
            unpriced={!schedule}
            onBasisChange={(basis) => setPaymentBasis(basis)}
            onDiscountChange={(percent) => setDiscountPercent(percent)}
          />
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {definition.fields.map((field) => (
            <div key={field.key} className={field.full ? 'sm:col-span-2' : ''}>
              <label className={labelClass}>
                {field.label}
                {field.required && <span className="text-destructive"> *</span>}
              </label>
              {field.type === 'textarea' ? (
                <textarea
                  rows={3}
                  className={inputClass}
                  value={values[formType]?.[field.key] || ''}
                  placeholder={field.placeholder}
                  onChange={(event) => patchValue(formType, field.key, event.target.value)}
                />
              ) : (
                <input
                  type={field.type === 'date' ? 'date' : 'text'}
                  className={inputClass}
                  value={values[formType]?.[field.key] || ''}
                  placeholder={field.placeholder}
                  onChange={(event) => patchValue(formType, field.key, event.target.value)}
                />
              )}
            </div>
          ))}
        </div>
        {formType === 'INVOLUNTARY_ADMISSION' && (
          <div className="space-y-3 rounded-xl border border-border bg-surface-subtle p-4">
            <div>
              <h4 className="text-xs font-semibold text-foreground">Applicant&apos;s identity document</h4>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                The person applying for the involuntary admission. Front and back are both needed.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <IdDocumentCapture
                label="Applicant ID - front"
                value={values[formType]?.applicantIdFront || null}
                onChange={(dataUrl) => patchValue(formType, 'applicantIdFront', dataUrl || '')}
              />
              <IdDocumentCapture
                label="Applicant ID - back"
                value={values[formType]?.applicantIdBack || null}
                onChange={(dataUrl) => patchValue(formType, 'applicantIdBack', dataUrl || '')}
              />
            </div>
          </div>
        )}
        {formType === 'CLIENT_SURRENDER_LIST' && (
          <div className="overflow-hidden rounded-xl border border-border">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-elevated text-[10px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 w-12">#</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2 w-40">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {surrenderItems.map((item, index) => (
                  <tr key={index}>
                    <td className="px-3 py-2 text-muted-foreground">{index + 1}</td>
                    <td className="px-3 py-2">
                      {item.locked ? (
                        <span className="block px-1 py-1.5 text-foreground">{item.item}</span>
                      ) : (
                        <input
                          className={inputClass}
                          value={item.item}
                          placeholder="Item description"
                          onChange={(event) => {
                            const nextItems = [...surrenderItems];
                            nextItems[index] = { ...item, item: event.target.value };
                            setSurrenderItems(nextItems);
                          }}
                        />
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {item.locked ? (
                        <span className="block px-1 py-1.5 text-foreground">{item.date}</span>
                      ) : (
                        <input
                          type="date"
                          className={inputClass}
                          value={item.date}
                          onChange={(event) => {
                            const nextItems = [...surrenderItems];
                            nextItems[index] = { ...item, date: event.target.value };
                            setSurrenderItems(nextItems);
                          }}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="border-t border-border px-3 py-2">
              <button
                type="button"
                onClick={() =>
                  setSurrenderItems((current) => [...current, { item: '', date: '' }])
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:text-foreground"
              >
                <Plus className="h-3.5 w-3.5" />
                Add item
              </button>
              <p className="mt-1.5 text-[10px] text-muted-foreground">
                Items already listed are kept as they were recorded. New items are added to the list.
              </p>
            </div>
          </div>
        )}
        {formType === 'RULES_AND_REGULATIONS' && (
          <RulesAcceptance
            checked={values.RULES_AND_REGULATIONS?.termsAccepted === 'true'}
            onChange={(checked) =>
              patchValue('RULES_AND_REGULATIONS', 'termsAccepted', checked ? 'true' : '')
            }
          />
        )}
        <div className="space-y-3 pt-3 border-t border-border">
          {definition.signers.map((signer) => (
            <SignatureCapture
              key={signer.key}
              label={signer.label}
              value={
                signatures[formType]?.[signer.key] || {
                  signerName: '',
                  signedAt: today(),
                  dataUrl: null,
                }
              }
              onChange={(value) => patchSignature(formType, signer.key, value)}
            />
          ))}
        </div>
      </div>
    );
  };

  const renderStep = () => {
    const step = steps[stepIndex];
    if (!step) return null;

    if (step.id === 'patient') return renderPatientStep();

    if (step.id === 'programme') {
      return (
        <div className="space-y-4">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Programme</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Choose the programme the client is being admitted to.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {PROGRAMMES.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={!item.enabled}
                onClick={() => setProgramme(item.id)}
                className={`text-left rounded-2xl border p-4 transition ${
                  programme === item.id
                    ? 'border-primary bg-primary/5 shadow-xs'
                    : 'border-border hover:border-primary/40'
                } ${item.enabled ? '' : 'opacity-50 cursor-not-allowed'}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-sm font-bold text-foreground">{item.name}</span>
                  {programme === item.id ? <Check className="w-4 h-4 text-primary" /> : null}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">{item.description}</p>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (step.id === 'mode') {
      return (
        <div className="space-y-4">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Care mode</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              In patient or out patient.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['INPATIENT', 'OUTPATIENT'] as ProgrammeMode[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setMode(item)}
                disabled={!serviceModes.includes(item)}
                className={`text-left rounded-2xl border p-4 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                  mode === item
                    ? 'border-primary bg-primary/5 shadow-xs'
                    : 'border-border hover:border-primary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-sm font-bold text-foreground">
                    {item === 'INPATIENT' ? 'In patient' : 'Out patient'}
                  </span>
                  {mode === item ? <Check className="w-4 h-4 text-primary" /> : null}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {item === 'INPATIENT'
                    ? 'Residential admission and bed management.'
                    : 'Treatment while living outside the facility.'}
                </p>
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (step.id === 'therapy') {
      return (
        <div className="space-y-5">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Session type</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Counselling is charged by session type and by how the client attends. This sets the fee
              on the payment agreement.
            </p>
          </div>
          <div>
            <p className={labelClass}>Session type</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {THERAPY_TYPES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTherapyType(item.id)}
                  className={`text-left rounded-2xl border p-4 transition ${
                    therapyType === item.id
                      ? 'border-primary bg-primary/5 shadow-xs'
                      : 'border-border hover:border-primary/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif text-sm font-bold text-foreground">{item.name}</span>
                    {therapyType === item.id ? <Check className="w-4 h-4 text-primary" /> : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">{item.description}</p>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className={labelClass}>How the client attends</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SESSION_DELIVERIES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDelivery(item.id)}
                  className={`text-left rounded-2xl border p-4 transition ${
                    delivery === item.id
                      ? 'border-primary bg-primary/5 shadow-xs'
                      : 'border-border hover:border-primary/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-serif text-sm font-bold text-foreground">{item.name}</span>
                    {delivery === item.id ? <Check className="w-4 h-4 text-primary" /> : null}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">{item.description}</p>
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground">
            Group counselling is charged per person attending. The initial assessment, couples
            counselling and inpatient counselling days are billed separately.
          </p>
        </div>
      );
    }

    if (step.id === 'route') {
      return (
        <div className="space-y-4">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Admission route</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Choose voluntary or involuntary admission. Emergency adds a further document.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['VOLUNTARY', 'INVOLUNTARY'] as AdmissionType[]).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setAdmissionType(item)}
                className={`text-left rounded-2xl border p-4 transition ${
                  admissionType === item
                    ? 'border-primary bg-primary/5 shadow-xs'
                    : 'border-border hover:border-primary/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-sm font-bold text-foreground">
                    {item === 'VOLUNTARY' ? 'Voluntary admission' : 'Involuntary admission'}
                  </span>
                  {admissionType === item ? <Check className="w-4 h-4 text-primary" /> : null}
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {item === 'VOLUNTARY'
                    ? 'Client requests treatment at their own request.'
                    : 'Application made by a relative or authorised person.'}
                </p>
              </button>
            ))}
          </div>
          <label className="flex items-start gap-3 rounded-2xl border border-border bg-surface-subtle p-4 cursor-pointer">
            <input
              type="checkbox"
              checked={emergency}
              onChange={(event) => setEmergency(event.target.checked)}
              className="mt-0.5 w-4 h-4 accent-primary"
            />
            <span>
              <span className="block text-xs font-semibold text-foreground">Emergency</span>
              <span className="block text-[11px] text-muted-foreground mt-0.5">
                Tick to add the APPLICATION FOR EMERGENCY ADMISSION as an extra step after this form.
              </span>
            </span>
          </label>
        </div>
      );
    }

    if (step.id === 'review') {
      return (
        <div className="space-y-4">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Register and save</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {patientName} will be registered and the signed owner forms generated as separate PDFs.
            </p>
          </div>
          <div className="rounded-xl border border-border divide-y divide-border text-xs">
            <div className="flex justify-between gap-3 px-3 py-2">
              <span className="text-muted-foreground">Patient</span>
              <span className="font-semibold text-foreground">{patientName || '—'}</span>
            </div>
            <div className="flex justify-between gap-3 px-3 py-2">
              <span className="text-muted-foreground">Phone</span>
              <span className="font-mono text-foreground">{patient.phone || '—'}</span>
            </div>
            <div className="flex justify-between gap-3 px-3 py-2">
              <span className="text-muted-foreground">Programme</span>
              <span className="text-foreground">
                {PROGRAMMES.find((item) => item.id === programme)?.name || programme} ·{' '}
                {mode === 'INPATIENT' ? 'In patient' : 'Out patient'}
              </span>
            </div>
            <div className="flex justify-between gap-3 px-3 py-2">
              <span className="text-muted-foreground">Route</span>
              <span className="text-foreground">
                {admissionType === 'VOLUNTARY' ? 'Voluntary' : 'Involuntary'}
                {emergency ? ' · Emergency' : ''}
              </span>
            </div>
            <div className="flex justify-between gap-3 px-3 py-2">
              <span className="text-muted-foreground">ID document</span>
              <span className="text-foreground">
                {idImages.front && idImages.back ? 'Front and back on file' : 'Missing'}
              </span>
            </div>
          </div>
          <div className="rounded-xl border border-border divide-y divide-border">
            {steps.filter((item) => item.formType).map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                <span className="text-foreground">{FORM_DEFINITIONS[item.formType!].name}</span>
                <span className="inline-flex items-center gap-1 text-[10px] text-primary">
                  <Check className="w-3 h-3" /> signed
                </span>
              </div>
            ))}
          </div>
          {createdPatient && (
            <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-[11px] text-foreground">
              The patient record has already been created. Use the save button to retry the signed
              forms.
            </p>
          )}
        </div>
      );
    }

    return renderFormStep(step.formType!);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-surface border border-border rounded-2xl shadow-2xl">
        <div className="sticky top-0 z-10 bg-surface border-b border-border px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-serif text-lg font-bold text-foreground">
                Register Patient &amp; Admission
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {patientName || 'New patient'} · Rehabilitation
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="p-2 rounded-lg text-muted-foreground hover:bg-surface-elevated disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="mt-3">
            <div className="flex items-center justify-between gap-3 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              <span>
                Step {stepIndex + 1} of {steps.length}
              </span>
              <span className="truncate text-primary">{steps[stepIndex]?.label}</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-elevated">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${((stepIndex + 1) / steps.length) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6">{renderStep()}</div>

        <div className="sticky bottom-0 bg-surface border-t border-border px-5 py-3 space-y-2">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive-soft px-3 py-2 text-[11px] font-semibold text-destructive">
              <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStepIndex((index) => Math.max(index - 1, 0));
              }}
              disabled={stepIndex === 0 || saving}
              className="inline-flex items-center gap-1 px-3 py-2 border border-border rounded-xl text-xs font-semibold text-muted-foreground hover:bg-surface-elevated disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Back
            </button>
            {stepIndex === steps.length - 1 ? (
              <button
                type="button"
                onClick={submit}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary-hover disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                {saving
                  ? 'Registering…'
                  : createdPatient
                    ? 'Retry signed forms'
                    : 'Register & save all forms'}
              </button>
            ) : (
              <button
                type="button"
                onClick={next}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary-hover"
              >
                <PenLine className="w-3.5 h-3.5" /> Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
