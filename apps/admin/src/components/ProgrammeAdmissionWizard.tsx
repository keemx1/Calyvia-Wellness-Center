'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FileText,
  Loader2,
  PenLine,
  Plus,
  X,
} from 'lucide-react';

import {
  buildPaymentSchedule,
  channelForPaymentMethod,
  paymentAgreementAmounts,
  tariffPackagesFor,
  type SessionDelivery,
  type TherapyType,
} from '@calyvia/shared';

import { programmeServices, type ProgrammeMode } from './ProgrammeCatalogue';

export type ProgrammeId =
  | 'rehabilitation'
  | 'teen-wellness'
  | 'detoxification'
  | 'counselling-psychotherapy'
  | 'recovery-aftercare';
export type FormType =
  | 'VOLUNTARY_ADMISSION'
  | 'INVOLUNTARY_ADMISSION'
  | 'EMERGENCY_ADMISSION'
  | 'CONSENT_TO_TREATMENT'
  | 'PAYMENT_AGREEMENT'
  | 'CLIENT_SURRENDER_LIST'
  | 'RULES_AND_REGULATIONS';

export type AdmissionType = 'VOLUNTARY' | 'INVOLUNTARY' | 'EMERGENCY';

export interface SignatureValue {
  signerName: string;
  signedAt: string;
  dataUrl: string | null;
}

interface FieldDefinition {
  key: string;
  label: string;
  type?: 'text' | 'textarea' | 'date';
  full?: boolean;
  required?: boolean;
  placeholder?: string;
}

interface SignerDefinition {
  key: string;
  label: string;
}

interface FormDefinition {
  type: FormType;
  name: string;
  description: string;
  fields: FieldDefinition[];
  signers: SignerDefinition[];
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

interface ProgrammeAdmissionWizardProps {
  token: string | null;
  apiUrl: string;
  patient: any;
  admissions?: any[];
  onCountChange?: (count: number) => void;
}

export const today = () => new Date().toISOString().slice(0, 10);

export const inMonths = (months: number) => {
  const date = new Date();
  date.setMonth(date.getMonth() + months);
  return date.toISOString().slice(0, 10);
};

export const PROGRAMMES: Array<{
  id: ProgrammeId;
  name: string;
  description: string;
  enabled: boolean;
}> = [
  {
    id: 'rehabilitation',
    name: 'Rehab',
    description: 'Residential rehabilitation with consent, payment, surrender and rules documents.',
    enabled: true,
  },
  {
    id: 'teen-wellness',
    name: 'Teen Wellness',
    description: 'Outpatient teen packages priced from the published schedule.',
    enabled: true,
  },
  {
    id: 'detoxification',
    name: 'Detox',
    description: 'Outpatient or inpatient detox packages priced from the published schedule.',
    enabled: true,
  },
  {
    id: 'counselling-psychotherapy',
    name: 'Counselling & Psychotherapy',
    description: 'Charge sheet pending, so no admission can be priced yet.',
    enabled: false,
  },
  {
    id: 'recovery-aftercare',
    name: 'Aftercare',
    description: 'Outpatient aftercare phases priced from the published schedule.',
    enabled: true,
  },
];

export const FORM_DEFINITIONS: Record<FormType, FormDefinition> = {
  VOLUNTARY_ADMISSION: {
    type: 'VOLUNTARY_ADMISSION',
    name: 'Voluntary Admission',
    description: 'Application for voluntary admission under the Mental Health Act.',
    fields: [
      { key: 'applicantName', label: 'Full name of applicant', full: true, required: true },
      { key: 'applicantAddress', label: 'Address', full: true, required: true },
    ],
    signers: [
      { key: 'applicant', label: 'Client / applicant' },
      { key: 'admittingOfficer', label: 'Admitting officer' },
    ],
  },
  INVOLUNTARY_ADMISSION: {
    type: 'INVOLUNTARY_ADMISSION',
    name: 'Involuntary Admission',
    description: 'Application for involuntary admission by a relative or authorised applicant.',
    fields: [
      { key: 'applicantName', label: 'Full name of applicant', required: true },
      { key: 'applicantAddress', label: 'Applicant address', required: true },
      { key: 'clientName', label: 'Full name of sick person', required: true },
      { key: 'relationship', label: 'Relationship to client', full: true, required: true },
      { key: 'noRelativeName', label: 'If no husband, wife or relative, state name', full: true },
      {
        key: 'circumstances',
        label: 'Circumstances and reason application is not made by a relative',
        type: 'textarea',
        full: true,
        required: true,
      },
      {
        key: 'recommendedClient',
        label: 'Client recommended for involuntary treatment',
        required: true,
      },
      { key: 'referringDoctor', label: 'Medical practitioner / referring doctor' },
      { key: 'decision', label: 'Decision (admitted / rejected)', required: true },
    ],
    signers: [
      { key: 'applicant', label: 'Applicant' },
      { key: 'admittingOfficer', label: 'Admitting officer' },
    ],
  },
  EMERGENCY_ADMISSION: {
    type: 'EMERGENCY_ADMISSION',
    name: 'Emergency Admission',
    description: 'Extra document added when the Emergency box is ticked.',
    fields: [
      { key: 'applicantName', label: 'Full name of applicant', required: true },
      {
        key: 'applicantRole',
        label: 'Police officer / administrative officer / chief',
        required: true,
      },
      { key: 'applicantAddress', label: 'Address' },
      { key: 'stationName', label: 'Station or institution', full: true, required: true },
      { key: 'clientName', label: 'Name of sick person', required: true },
      { key: 'clientAddress', label: 'Address of sick person' },
      {
        key: 'grounds',
        label: 'Grounds for emergency request',
        type: 'textarea',
        full: true,
        required: true,
      },
      {
        key: 'custodyPeriod',
        label: 'Jurisdiction and period in custody',
        type: 'textarea',
        full: true,
        required: true,
      },
      { key: 'decision', label: 'Decision (admitted / rejected)', required: true },
    ],
    signers: [
      { key: 'applicant', label: 'Applicant' },
      { key: 'admittingOfficer', label: 'Admitting officer' },
    ],
  },
  CONSENT_TO_TREATMENT: {
    type: 'CONSENT_TO_TREATMENT',
    name: 'Consent to Treatment',
    description: 'Service user acknowledgement of treatment information and billing policy.',
    fields: [
      { key: 'serviceUserName', label: 'Service user name', full: true, required: true },
      { key: 'admittingStaffName', label: 'Admitting staff name', full: true, required: true },
    ],
    signers: [
      { key: 'serviceUser', label: 'Service user' },
      { key: 'admittingStaff', label: 'Admitting staff' },
    ],
  },
  PAYMENT_AGREEMENT: {
    type: 'PAYMENT_AGREEMENT',
    name: 'Payment Agreement',
    description: 'Monthly instalment plan prefilled from the Rehabilitation fee schedule.',
    fields: [
      { key: 'patientName', label: 'Patient / service user name', full: true, required: true },
      { key: 'sponsorName', label: 'Parent / guardian / sponsor', required: true },
      { key: 'totalAmount', label: 'Total amount (KES)', required: true },
      { key: 'firstInstalment', label: 'First instalment — on admission (KES)', required: true },
      { key: 'secondInstalment', label: 'Second instalment (KES)', required: true },
      { key: 'secondDate', label: 'Second instalment date', type: 'date', required: true },
      { key: 'thirdInstalment', label: 'Third instalment (KES)', required: true },
      { key: 'thirdDate', label: 'Third instalment date', type: 'date', required: true },
    ],
    signers: [
      { key: 'sponsor', label: 'Parent / guardian / sponsor' },
      { key: 'witness', label: 'Calyvia staff witness' },
    ],
  },
  CLIENT_SURRENDER_LIST: {
    type: 'CLIENT_SURRENDER_LIST',
    name: "Client's Surrender List",
    description: 'Record of items surrendered by the client on admission.',
    fields: [{ key: 'comments', label: 'Comments / notes / special arrangements', type: 'textarea', full: true }],
    signers: [
      { key: 'client', label: 'Client' },
      { key: 'staff', label: 'Calyvia staff' },
    ],
  },
  RULES_AND_REGULATIONS: {
    type: 'RULES_AND_REGULATIONS',
    name: 'Rules and Regulations',
    description: 'Client acknowledgement of the residential programme rules.',
    fields: [{ key: 'clientName', label: 'Client full name', full: true, required: true }],
    signers: [
      { key: 'client', label: 'Client' },
      { key: 'staff', label: 'Calyvia staff witness' },
    ],
  },
};

export const FORM_ORDER: FormType[] = [
  'VOLUNTARY_ADMISSION',
  'INVOLUNTARY_ADMISSION',
  'EMERGENCY_ADMISSION',
  'CONSENT_TO_TREATMENT',
  'PAYMENT_AGREEMENT',
  'CLIENT_SURRENDER_LIST',
  'RULES_AND_REGULATIONS',
];

import { inputClass, labelClass } from './ProgrammeFormStyles';
import {
  ProgrammePaymentMethodPicker,
  ProgrammePaymentPricing,
  ProgrammeScheduleBreakdown,
  type PaymentBasis,
} from './ProgrammePaymentPricing';
import { RulesAcceptance } from './RulesAcceptance';
import { useAuth } from './AuthContext';
import { IdDocumentCapture } from './IdDocumentCapture';

export { inputClass, labelClass } from './ProgrammeFormStyles';
export type { PaymentBasis } from './ProgrammePaymentPricing';

export const SignatureCapture: React.FC<{
  label: string;
  value: SignatureValue;
  onChange: (value: SignatureValue) => void;
}> = ({ label, value, onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const hasStroke = useRef(false);

  const point = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * (canvas.width / Math.max(rect.width, 1)),
      y: (event.clientY - rect.top) * (canvas.height / Math.max(rect.height, 1)),
    };
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const { x, y } = point(event);
    context.strokeStyle = '#2C4A3E';
    context.lineWidth = 2;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(x, y);
    drawing.current = true;
    hasStroke.current = true;
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const context = canvasRef.current?.getContext('2d');
    if (!context) return;
    const { x, y } = point(event);
    context.lineTo(x, y);
    context.stroke();
  };

  const finish = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (hasStroke.current && canvasRef.current) {
      onChange({ ...value, dataUrl: canvasRef.current.toDataURL('image/png') });
    }
  };

  const clear = () => {
    const canvas = canvasRef.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    hasStroke.current = false;
    onChange({ ...value, dataUrl: null });
  };

  return (
    <div className="rounded-xl border border-border bg-surface p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-foreground">{label}</span>
        <button
          type="button"
          onClick={clear}
          className="inline-flex items-center gap-1 text-[10px] text-muted-foreground hover:text-primary"
        >
          <Eraser className="w-3 h-3" /> Clear
        </button>
      </div>
      <canvas
        ref={canvasRef}
        width={600}
        height={110}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={finish}
        onPointerCancel={finish}
        className="w-full h-24 rounded-lg border border-dashed border-border bg-white touch-none"
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div>
          <label className={labelClass}>Typed full name</label>
          <input
            className={inputClass}
            value={value.signerName}
            placeholder="Full name exactly as it should appear"
            onChange={(event) => onChange({ ...value, signerName: event.target.value })}
          />
        </div>
        <div>
          <label className={labelClass}>Date signed</label>
          <input
            type="date"
            className={inputClass}
            value={value.signedAt}
            onChange={(event) => onChange({ ...value, signedAt: event.target.value })}
          />
        </div>
      </div>
      <p className="text-[10px] text-muted-foreground">
        Draw the signature above, then type the full name and date. The authenticated staff account is recorded as the witness.
      </p>
    </div>
  );
};

export const ProgrammeAdmissionWizard: React.FC<ProgrammeAdmissionWizardProps> = ({
  token,
  apiUrl,
  patient,
  admissions = [],
  onCountChange,
}) => {
  const [forms, setForms] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
  const [admissionId, setAdmissionId] = useState('');
  const [values, setValues] = useState<Record<string, Record<string, string>>>({});
  const [signatures, setSignatures] = useState<Record<string, Record<string, SignatureValue>>>({});
  const [surrenderItems, setSurrenderItems] = useState<Array<{ item: string; date: string }>>([]);

  const headers = useMemo(() => ({ Authorization: `Bearer ${token || ''}` }), [token]);
  const patientName = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim();
  const patientId = patient?.id;

  const load = useCallback(async () => {
    if (!patientId) return;
    try {
      const response = await fetch(`${apiUrl}/patients/${patientId}/programme-admissions`, { headers });
      if (!response.ok) throw new Error(`Could not load programme admissions (${response.status})`);
      const rows = await response.json();
      const list = Array.isArray(rows) ? rows : [];
      setForms(list);
      onCountChange?.(list.length);
    } catch (err: any) {
      setError(err?.message || 'Could not load programme admission forms.');
    }
  }, [apiUrl, headers, onCountChange, patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  // The charges follow the programme, mode and payment method chosen earlier.
  const serviceModes = programmeServices.find((item) => item.id === programme)?.modes ?? [];
  const paymentMethodValue = values.PAYMENT_AGREEMENT?.paymentMethod || '';
  const packageOptions = useMemo(
    () =>
      tariffPackagesFor(
        programme,
        mode,
        channelForPaymentMethod(paymentMethodValue),
        therapyType,
        delivery,
      ),
    [programme, mode, paymentMethodValue, therapyType, delivery],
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
    // schedule is derived from these inputs; `open` re-applies the charges when the wizard opens.
  }, [selectedPackage?.id, paymentBasis, discountPercent, programme, mode, paymentMethodValue, open]);

  useEffect(() => {
    if (serviceModes.length && !serviceModes.includes(mode)) setMode(serviceModes[0]);
    // keyed on the programme so switching programme moves the mode to one it offers.
  }, [programme]);

  const steps = useMemo<Step[]>(() => {
    const result: Step[] = [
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
    const selected = admissionType === 'INVOLUNTARY' ? 'INVOLUNTARY_ADMISSION' : 'VOLUNTARY_ADMISSION';
    result.push({ id: selected, label: FORM_DEFINITIONS[selected].name, formType: selected });
    // Emergency is an extra form after the chosen voluntary/involuntary route.
    if (emergency) {
      result.push({
        id: FORM_DEFINITIONS.EMERGENCY_ADMISSION.type,
        label: 'Emergency form',
        formType: 'EMERGENCY_ADMISSION',
      });
    }
    (['CONSENT_TO_TREATMENT', 'PAYMENT_AGREEMENT', 'CLIENT_SURRENDER_LIST', 'RULES_AND_REGULATIONS'] as FormType[])
      .forEach((formType) => result.push({ id: formType, label: FORM_DEFINITIONS[formType].name, formType }));
    result.push({ id: 'review', label: 'Review & save' });
    return result;
  }, [admissionType, emergency, programme]);

  useEffect(() => {
    if (stepIndex >= steps.length) setStepIndex(steps.length - 1);
  }, [steps.length, stepIndex]);

  const startWizard = () => {
    // The officer running the admission is named on the forms; filled once
    // here so every step that asks for it starts with the answer.
    const officer = user?.fullName || '';
    const initialValues: Record<string, Record<string, string>> = {};
    FORM_ORDER.forEach((type) => {
      initialValues[type] = {
        clientName: patientName,
        patientName,
        applicantName: type === 'VOLUNTARY_ADMISSION' ? patientName : '',
        recommendedClient: patientName,
        serviceUserName: patientName,
        sponsorName: patient?.guardianName || '',
        witnessName: '',
        admittingOfficer: officer,
        admittingStaffName: officer,
        admittingStaff: officer,
        date: today(),
      };
    });
    initialValues.PAYMENT_AGREEMENT = {
      ...initialValues.PAYMENT_AGREEMENT,
      patientName,
      sponsorName: patient?.guardianName || '',
      secondDate: inMonths(1),
      thirdDate: inMonths(2),
    };
    const initialSignatures: Record<string, Record<string, SignatureValue>> = {};
    Object.values(FORM_DEFINITIONS).forEach((definition) => {
      initialSignatures[definition.type] = {};
      definition.signers.forEach((signer) => {
        initialSignatures[definition.type][signer.key] = {
          signerName: signer.key === 'applicant' && definition.type === 'VOLUNTARY_ADMISSION' ? patientName : '',
          signedAt: today(),
          dataUrl: null,
        };
      });
    });

    setValues(initialValues);
    setSignatures(initialSignatures);
    setSurrenderItems(Array.from({ length: 15 }, () => ({ item: '', date: '' })));
    setProgramme('rehabilitation');
    setMode('INPATIENT');
    setPaymentBasis('CASH');
    setDiscountPercent('');
    setAdmissionType('VOLUNTARY');
    setEmergency(false);
    const active = admissions.find((item: any) => item?.isActive === true || item?.is_active === true);
    setAdmissionId(active?.id || '');
    setStepIndex(0);
    setError(null);
    setNotice(null);
    setOpen(true);
  };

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

  const validateStep = (): string | null => {
    const step = steps[stepIndex];
    if (!step?.formType) return null;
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
    setError(null);
    setStepIndex((index) => Math.min(index + 1, steps.length - 1));
  };

  const submit = async () => {
    if (!patientId) {
      setError('Patient record is not available.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const formTypes = steps
        .map((step) => step.formType)
        .filter((value): value is FormType => Boolean(value));
      const body = {
        patientId,
        ...(admissionId ? { admissionId } : {}),
        programmeId: programme,
        programmeName: PROGRAMMES.find((item) => item.id === programme)?.name || 'Rehabilitation',
        mode,
        admissionType,
        emergency,
        batchId: typeof crypto !== 'undefined' && 'randomUUID' in crypto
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
                  termsAcceptedAt: today(),
                }
              : {}),
          },
          signatures: signatures[type] || {},
          completedAt: new Date().toISOString(),
        })),
      };
      const response = await fetch(`${apiUrl}/programme-admissions`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        throw new Error(payload.message || `Could not save forms (${response.status})`);
      }
      await load();
      setOpen(false);
      setNotice(`${formTypes.length} Rehabilitation admission form(s) saved as PDFs.`);
    } catch (err: any) {
      setError(err?.message || 'Could not save programme admission forms.');
    } finally {
      setSaving(false);
    }
  };

  const download = async (form: any) => {
    try {
      const response = await fetch(`${apiUrl}/programme-admissions/${form.id}/pdf`, { headers });
      if (!response.ok) throw new Error(`PDF download failed (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = form.fileName || 'Calyvia-Programme-Form.pdf';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Could not download the form PDF.');
    }
  };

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
                    </td>
                    <td className="px-3 py-2">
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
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
              value={signatures[formType]?.[signer.key] || { signerName: '', signedAt: today(), dataUrl: null }}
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

    if (step.id === 'programme') {
      return (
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
      );
    }

    if (step.id === 'mode') {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(['INPATIENT', 'OUTPATIENT'] as ProgrammeMode[]).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setMode(item)}
              disabled={!serviceModes.includes(item)}
              className={`text-left rounded-2xl border p-4 transition disabled:opacity-40 disabled:cursor-not-allowed ${
                mode === item ? 'border-primary bg-primary/5 shadow-xs' : 'border-border hover:border-primary/40'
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
            <h3 className="font-serif text-base font-bold text-foreground">Review and save</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {steps.filter((item) => item.formType).length} owner forms will be generated as separate PDFs.
            </p>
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
          <div>
            <label className={labelClass}>Link to admission (optional)</label>
            <select className={inputClass} value={admissionId} onChange={(event) => setAdmissionId(event.target.value)}>
              <option value="">No admission record</option>
              {admissions.map((item: any) => (
                <option key={item.id} value={item.id}>
                  {item.admissionNumber || item.admission_number || item.id}
                </option>
              ))}
            </select>
          </div>
        </div>
      );
    }

    return renderFormStep(step.formType!);
  };

  return (
    <div className="space-y-4">
      <div className="bg-card border border-border rounded-2xl shadow-card overflow-hidden">
        <div className="p-5 border-b border-border flex items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Programme Admission</h3>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Owner-controlled admission documents, generated as signed PDFs.
            </p>
          </div>
          <button
            type="button"
            onClick={startWizard}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-primary text-primary-foreground text-xs font-semibold rounded-xl hover:bg-primary-hover shadow-xs"
          >
            <Plus className="w-3.5 h-3.5" /> Start admission
          </button>
        </div>
        {notice && <p className="px-5 py-2 text-[11px] text-primary bg-primary/5">{notice}</p>}
        {error && !open && (
          <div className="flex items-center gap-2 px-5 py-2.5 text-[11px] font-semibold text-destructive bg-destructive-soft border-y border-destructive/20">
            <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {forms.length === 0 ? (
          <p className="p-10 text-center text-xs text-muted-foreground">
            No programme admission forms saved for this patient yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-surface-elevated text-[10px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-2">Document</th>
                  <th className="px-4 py-2">Programme</th>
                  <th className="px-4 py-2">Mode</th>
                  <th className="px-4 py-2">Saved</th>
                  <th className="px-4 py-2 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {forms.map((form) => (
                  <tr key={form.id} className="hover:bg-surface-subtle">
                    <td className="px-4 py-2 font-semibold text-foreground">{form.formName}</td>
                    <td className="px-4 py-2 text-muted-foreground">
                      {form.programmeName || form.programmeId}
                      {form.emergency ? ' · Emergency' : ''}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{form.mode}</td>
                    <td className="px-4 py-2 text-muted-foreground">
                      {form.createdAt ? new Date(form.createdAt).toLocaleDateString('en-GB') : '—'}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => download(form)}
                        className="p-2 rounded-lg border border-border text-muted-foreground hover:text-primary hover:border-primary/40"
                        title="Download signed PDF"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-surface border border-border rounded-2xl shadow-2xl">
            <div className="sticky top-0 z-10 bg-surface border-b border-border px-5 py-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-serif text-lg font-bold text-foreground">Rehabilitation Admission</h3>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {programme === 'rehabilitation' ? patientName : 'Select a programme'} · {mode === 'INPATIENT' ? 'In patient' : 'Out patient'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="p-2 rounded-lg text-muted-foreground hover:bg-surface-elevated"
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
                    {saving ? 'Saving…' : 'Save all forms'}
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
      )}
    </div>
  );
};
