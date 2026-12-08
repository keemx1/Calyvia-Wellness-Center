'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';

export interface StaffRegistrationWizardProps {
  token: string | null;
  apiUrl: string;
  /** existing personnel file -> edit mode */
  record?: any;
  onSaved: (record: any) => void;
  onCancel: () => void;
}

/* ------------------------------------------------------------------ */
/* Prototype vocabulary — labels, options and wording match the owner's */
/* staff management prototype (renderForm / saveStaff) exactly.         */
/* ------------------------------------------------------------------ */

const SECTIONS = ['Personal', 'Employment', 'Statutory & financial', 'Contacts', 'Qualifications', 'Documents', 'Verification'];

const GENDER_OPTIONS = ['Female', 'Male', 'Other', 'Prefer not to say'];
const MARITAL_STATUS_OPTIONS = ['Single', 'Married', 'Separated', 'Divorced', 'Widowed', 'Prefer not to say'];
const COUNTY_OPTIONS = ['Nairobi', 'Kiambu', 'Machakos', 'Kitui', 'Kajiado', 'Other'];
const JOB_TITLE_OPTIONS = [
  'Manager',
  'Psychiatric Doctor',
  'Psychiatric Nurse',
  'Counsellor',
  'Addiction Counsellor',
  'Chef',
  'Security Officer',
  'Housekeeper',
  'Administrator',
  'Other',
];
const DEPARTMENT_OPTIONS = [
  'Administration',
  'Clinical Services',
  'Counselling',
  'Nursing',
  'Operations',
  'Kitchen and Catering',
  'Security',
  'Housekeeping',
];
const EMPLOYMENT_TYPE_OPTIONS = ['Permanent', 'Contract', 'Casual', 'Probation'];
const EMPLOYMENT_STATUS_OPTIONS = ['Active', 'On Leave', 'Suspended', 'Resigned', 'Terminated'];
const PAYMENT_METHOD_OPTIONS = ['Bank transfer', 'Other approved method'];
const WORK_STATION_OPTIONS = ['Calyvia Wellness Center — Ruiru Mugutha', 'Other'];
const ACADEMIC_LEVEL_OPTIONS = ['KCSE', 'Certificate', 'Diploma', 'Higher Diploma', 'Degree', 'Masters', 'PhD', 'Other'];
const VERIFICATION_STATUS_OPTIONS = ['Pending', 'Partially verified', 'Verified'];

const DOCUMENT_CATEGORIES = [
  'National ID / Passport copy',
  'Passport-size photograph',
  'Updated CV',
  'Academic certificates',
  'Professional certificates',
  'Professional registration certificate',
  'Current practising licence',
  'KRA PIN certificate',
  'NSSF details',
  'SHA membership details',
  'Bank confirmation document',
  'Certificate of Good Conduct (where required)',
  'Reference letters',
  'Signed employment contract',
  'Confidentiality agreement',
  'Other supporting document',
];

const VERIFICATION_CHECKLIST = [
  'National ID / Passport verified',
  'Academic certificates verified',
  'Professional registration verified (where applicable)',
  'Current practising licence verified (where applicable)',
  'References checked',
  'Employment contract signed',
  'Confidentiality agreement signed',
  'Staff policies acknowledged',
  'Induction completed',
  'System account created separately',
];

const ALLOWED_DOC_MIME = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
];
const ALLOWED_DOC_EXTENSIONS = ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'];
const MAX_DOC_BYTES = 10 * 1024 * 1024;

const EXTENSION_MIME: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

const MANDATORY_MESSAGE =
  'Please complete the mandatory fields in Personal and Employment sections before saving. You can go back to those sections.';

/* ------------------------------------------------------------------ */
/* State shapes                                                        */
/* ------------------------------------------------------------------ */

interface PersonalState {
  photoBase64: string;
  removePhoto: boolean;
  firstName: string;
  middleName: string;
  surname: string;
  preferredName: string;
  dateOfBirth: string;
  gender: string;
  nationality: string;
  idNumber: string;
  phone: string;
  altPhone: string;
  email: string;
  maritalStatus: string;
  address: string;
  county: string;
}

interface EmploymentState {
  employeeNumber: string;
  jobTitle: string;
  department: string;
  employmentType: string;
  startDate: string;
  probationPeriodMonths: string;
  probationEnd: string;
  contractStart: string;
  contractEnd: string;
  reportingManager: string;
  workStation: string;
  employmentStatus: string;
  salary: string;
  allowances: string;
  salaryMethod: string;
}

interface StatutoryState {
  kraPin: string;
  nssf: string;
  sha: string;
  bankName: string;
  bankBranch: string;
  accountName: string;
  accountNumber: string;
  paymentMethod: string;
}

interface ContactState {
  fullName: string;
  relationship: string;
  phone: string;
  altPhone: string;
  address: string;
}

interface QualificationRow {
  academicLevel: string;
  course: string;
  institution: string;
  yearCompleted: string;
  professionalQualification: string;
  professionalBody: string;
  registrationNumber: string;
  licenceNumber: string;
  licenceExpiry: string;
  membership: string;
  experience: string;
  previousEmployer: string;
  previousPosition: string;
}

interface PendingDocument {
  category: string;
  fileName: string;
  mimeType: string;
  dataBase64: string;
  expiryDate: string;
  size: number;
}

const emptyPersonal = (): PersonalState => ({
  photoBase64: '',
  removePhoto: false,
  firstName: '',
  middleName: '',
  surname: '',
  preferredName: '',
  dateOfBirth: '',
  gender: '',
  nationality: '',
  idNumber: '',
  phone: '',
  altPhone: '',
  email: '',
  maritalStatus: '',
  address: '',
  county: '',
});

const emptyEmployment = (): EmploymentState => ({
  employeeNumber: '',
  jobTitle: '',
  department: '',
  employmentType: '',
  startDate: '',
  probationPeriodMonths: '',
  probationEnd: '',
  contractStart: '',
  contractEnd: '',
  reportingManager: '',
  workStation: '',
  employmentStatus: '',
  salary: '',
  allowances: '',
  salaryMethod: '',
});

const emptyStatutory = (): StatutoryState => ({
  kraPin: '',
  nssf: '',
  sha: '',
  bankName: '',
  bankBranch: '',
  accountName: '',
  accountNumber: '',
  paymentMethod: '',
});

const emptyContact = (): ContactState => ({
  fullName: '',
  relationship: '',
  phone: '',
  altPhone: '',
  address: '',
});

const emptyQualification = (): QualificationRow => ({
  academicLevel: '',
  course: '',
  institution: '',
  yearCompleted: '',
  professionalQualification: '',
  professionalBody: '',
  registrationNumber: '',
  licenceNumber: '',
  licenceExpiry: '',
  membership: '',
  experience: '',
  previousEmployer: '',
  previousPosition: '',
});

/* ------------------------------------------------------------------ */
/* Prefill — edit mode reads an existing personnel file back into state */
/* ------------------------------------------------------------------ */

const str = (value: any): string => (value === undefined || value === null ? '' : String(value).trim());

/** Date inputs need YYYY-MM-DD; stored values may be full ISO timestamps. */
const dateValue = (value: any): string => {
  const raw = str(value);
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
};

const personalFrom = (record: any): PersonalState => {
  const source = record?.personal ?? {};
  return {
    photoBase64: '',
    removePhoto: false,
    firstName: str(source.firstName),
    middleName: str(source.middleName),
    surname: str(source.surname),
    preferredName: str(source.preferredName),
    dateOfBirth: dateValue(source.dateOfBirth),
    gender: str(source.gender),
    nationality: str(source.nationality),
    idNumber: str(source.idNumber),
    phone: str(source.phone),
    altPhone: str(source.altPhone),
    email: str(source.email),
    maritalStatus: str(source.maritalStatus),
    address: str(source.address),
    county: str(source.county),
  };
};

const employmentFrom = (record: any): EmploymentState => {
  const source = record?.employment ?? {};
  return {
    employeeNumber: str(source.employeeNumber),
    jobTitle: str(source.jobTitle),
    department: str(source.department),
    employmentType: str(source.employmentType),
    startDate: dateValue(source.startDate),
    probationPeriodMonths: str(source.probationPeriodMonths),
    probationEnd: dateValue(source.probationEnd),
    contractStart: dateValue(source.contractStart),
    contractEnd: dateValue(source.contractEnd),
    reportingManager: str(source.reportingManager),
    workStation: str(source.workStation),
    employmentStatus: str(source.employmentStatus),
    salary: str(source.salary),
    allowances: str(source.allowances),
    salaryMethod: str(source.salaryMethod),
  };
};

const statutoryFrom = (record: any): StatutoryState => {
  const source = record?.statutory ?? {};
  return {
    kraPin: str(source.kraPin),
    nssf: str(source.nssf),
    sha: str(source.sha),
    bankName: str(source.bankName),
    bankBranch: str(source.bankBranch),
    accountName: str(source.accountName),
    accountNumber: str(source.accountNumber),
    paymentMethod: str(source.paymentMethod),
  };
};

const contactFrom = (source: any): ContactState => ({
  fullName: str(source?.fullName),
  relationship: str(source?.relationship),
  phone: str(source?.phone),
  altPhone: str(source?.altPhone),
  address: str(source?.address),
});

const qualificationFrom = (source: any): QualificationRow => ({
  academicLevel: str(source?.academicLevel),
  course: str(source?.course),
  institution: str(source?.institution),
  yearCompleted: str(source?.yearCompleted),
  professionalQualification: str(source?.professionalQualification),
  professionalBody: str(source?.professionalBody),
  registrationNumber: str(source?.registrationNumber),
  licenceNumber: str(source?.licenceNumber),
  licenceExpiry: dateValue(source?.licenceExpiry),
  membership: str(source?.membership),
  experience: str(source?.experience),
  previousEmployer: str(source?.previousEmployer),
  previousPosition: str(source?.previousPosition),
});

/** Known checklist items keep their order; unknown items from the record survive too. */
const checklistFrom = (record: any): Record<string, boolean> => {
  const source = record?.verification?.checklist ?? {};
  return {
    ...Object.fromEntries(VERIFICATION_CHECKLIST.map((item) => [item, Boolean(source[item])])),
    ...Object.fromEntries(
      Object.entries(source)
        .filter(([item]) => !VERIFICATION_CHECKLIST.includes(item))
        .map(([item, value]) => [item, Boolean(value)]),
    ),
  };
};

/* ------------------------------------------------------------------ */
/* Small building blocks                                               */
/* ------------------------------------------------------------------ */

const inputClass =
  'w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20';

function Field({
  label,
  required,
  full,
  children,
}: {
  label: string;
  required?: boolean;
  full?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className={`block min-w-0 ${full ? 'sm:col-span-full' : ''}`}>
      <span className="mb-1.5 block text-xs font-semibold text-foreground">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </span>
      {children}
    </label>
  );
}

function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  required,
  full,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  required?: boolean;
  full?: boolean;
}) {
  return (
    <Field label={label} required={required} full={full}>
      <input
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </Field>
  );
}

function SelectField({
  label,
  value,
  onChange,
  options,
  required,
  full,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: string[];
  required?: boolean;
  full?: boolean;
}) {
  return (
    <Field label={label} required={required} full={full}>
      <select value={value} onChange={(event) => onChange(event.target.value)} className={inputClass}>
        <option value="">Select {label.toLowerCase()}</option>
        {(value && !options.includes(value) ? [value, ...options] : options).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </Field>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <Field label={label} full>
      <textarea
        value={value}
        placeholder={placeholder}
        rows={3}
        onChange={(event) => onChange(event.target.value)}
        className={`${inputClass} resize-y`}
      />
    </Field>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary-soft/60 p-3 text-xs text-foreground/80">
      <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
      <div>{children}</div>
    </div>
  );
}

/** Drop empty strings so optional API fields stay undefined. */
function compact(values: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  Object.entries(values).forEach(([key, value]) => {
    const clean = String(value ?? '').trim();
    if (clean) out[key] = clean;
  });
  return out;
}

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });

/* ------------------------------------------------------------------ */
/* Wizard                                                              */
/* ------------------------------------------------------------------ */

export default function StaffRegistrationWizard({
  token,
  apiUrl,
  record,
  onSaved,
  onCancel,
}: StaffRegistrationWizardProps) {
  const isEdit = Boolean(record);
  const [step, setStep] = useState(0);
  const [personal, setPersonal] = useState<PersonalState>(() => (record ? personalFrom(record) : emptyPersonal()));
  const [employment, setEmployment] = useState<EmploymentState>(() =>
    record ? employmentFrom(record) : emptyEmployment(),
  );
  const [statutory, setStatutory] = useState<StatutoryState>(() =>
    record ? statutoryFrom(record) : emptyStatutory(),
  );
  const [emergencyContact, setEmergencyContact] = useState<ContactState>(() =>
    record ? contactFrom(record?.emergencyContact) : emptyContact(),
  );
  const [nextOfKin, setNextOfKin] = useState<ContactState>(() =>
    record ? contactFrom(record?.nextOfKin) : emptyContact(),
  );
  const [qualifications, setQualifications] = useState<QualificationRow[]>(() => {
    const saved = Array.isArray(record?.qualifications) ? record.qualifications : [];
    return saved.length ? saved.map(qualificationFrom) : [emptyQualification()];
  });
  const [documents, setDocuments] = useState<PendingDocument[]>([]);
  const [docCategory, setDocCategory] = useState<string>(DOCUMENT_CATEGORIES[0]);
  const [docExpiryDate, setDocExpiryDate] = useState('');
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() =>
    record
      ? checklistFrom(record)
      : Object.fromEntries(VERIFICATION_CHECKLIST.map((item) => [item, false])),
  );
  const [verifiedBy, setVerifiedBy] = useState(() => str(record?.verification?.verifiedBy));
  const [verificationDate, setVerificationDate] = useState(() => dateValue(record?.verification?.verificationDate));
  const [verificationStatus, setVerificationStatus] = useState(() => str(record?.verification?.status));
  const [verificationRemarks, setVerificationRemarks] = useState(() => str(record?.verification?.remarks));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);

  /** Documents already stored on the personnel file (edit mode) — new uploads are appended. */
  const savedDocuments = useMemo<any[]>(
    () => (Array.isArray(record?.documents) ? record.documents : []),
    [record],
  );

  const patchPersonal = useCallback(
    (patch: Partial<PersonalState>) => setPersonal((current) => ({ ...current, ...patch })),
    [],
  );
  const patchEmployment = useCallback(
    (patch: Partial<EmploymentState>) => setEmployment((current) => ({ ...current, ...patch })),
    [],
  );
  const patchStatutory = useCallback(
    (patch: Partial<StatutoryState>) => setStatutory((current) => ({ ...current, ...patch })),
    [],
  );

  const patchContact = useCallback(
    (setter: React.Dispatch<React.SetStateAction<ContactState>>, patch: Partial<ContactState>) =>
      setter((current) => ({ ...current, ...patch })),
    [],
  );

  const patchQualification = useCallback((index: number, patch: Partial<QualificationRow>) => {
    setQualifications((current) =>
      current.map((row, position) => (position === index ? { ...row, ...patch } : row)),
    );
  }, []);

  /* ---------------- photo ---------------- */

  const handlePhoto = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    void readAsDataUrl(file).then((dataUrl) => patchPersonal({ photoBase64: dataUrl, removePhoto: false }));
  };

  /* ---------------- documents ---------------- */

  const handleDocuments = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!files.length) return;

    const accepted: PendingDocument[] = [];
    let rejected = 0;

    for (const file of files) {
      const extension = (file.name.split('.').pop() || '').toLowerCase();
      const mime = (file.type || '').toLowerCase();
      const typeOk = ALLOWED_DOC_MIME.includes(mime) || ALLOWED_DOC_EXTENSIONS.includes(extension);
      if (!typeOk || file.size <= 0 || file.size > MAX_DOC_BYTES) {
        rejected += 1;
        continue;
      }
      try {
        accepted.push({
          category: docCategory,
          fileName: file.name,
          mimeType: mime || EXTENSION_MIME[extension] || 'application/pdf',
          dataBase64: await readAsDataUrl(file),
          expiryDate: docExpiryDate,
          size: file.size,
        });
      } catch {
        rejected += 1;
      }
    }

    if (accepted.length) setDocuments((current) => [...current, ...accepted]);
    setError(
      rejected > 0
        ? `${rejected} file(s) were not added. Documents must be PDF, DOC, DOCX, JPG or PNG and 10 MB or smaller.`
        : null,
    );
    if (docInputRef.current) docInputRef.current.value = '';
  };

  const removeDocument = (index: number) => {
    setDocuments((current) => current.filter((_, position) => position !== index));
  };

  /* ---------------- save ---------------- */

  const missingMandatory = useMemo(() => {
    const checks: Array<[number, boolean]> = [
      [0, !personal.firstName.trim()],
      [0, !personal.surname.trim()],
      [0, !personal.idNumber.trim()],
      [0, !personal.phone.trim()],
      [0, !personal.email.trim()],
      [1, !employment.jobTitle],
      [1, !employment.department],
      [1, !employment.employmentType],
      [1, !employment.startDate],
    ];
    return checks.filter(([, missing]) => missing).map(([section]) => section);
  }, [personal, employment]);

  const saveStaff = async () => {
    // Create mode keeps the mandatory-field rule; edit mode saves whatever is
    // filled in so missing details can be completed over time.
    if (!isEdit && missingMandatory.length) {
      setError(MANDATORY_MESSAGE);
      setStep(Math.min(...missingMandatory));
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const statutoryValues = compact(statutory as unknown as Record<string, string>);
      const emergencyValues = compact(emergencyContact as unknown as Record<string, string>);
      const kinValues = compact(nextOfKin as unknown as Record<string, string>);
      const qualificationValues = qualifications
        .map((row) => compact(row as unknown as Record<string, string>))
        .filter((row) => Object.keys(row).length > 0);

      const checklistTicked = Object.values(checklist).some(Boolean);
      const verificationTouched =
        checklistTicked || verifiedBy.trim() || verificationDate || verificationStatus || verificationRemarks.trim();

      const personalValues: Record<string, any> = {
        firstName: personal.firstName.trim(),
        middleName: personal.middleName.trim() || undefined,
        surname: personal.surname.trim(),
        preferredName: personal.preferredName.trim() || undefined,
        dateOfBirth: personal.dateOfBirth || undefined,
        gender: personal.gender || undefined,
        nationality: personal.nationality.trim() || undefined,
        idNumber: personal.idNumber.trim(),
        phone: personal.phone.trim(),
        altPhone: personal.altPhone.trim() || undefined,
        email: personal.email.trim(),
        maritalStatus: personal.maritalStatus || undefined,
        address: personal.address.trim() || undefined,
        county: personal.county || undefined,
        photoBase64: personal.photoBase64 || undefined,
        removePhoto: personal.removePhoto || undefined,
      };
      const employmentValues: Record<string, any> = {
        employeeNumber: employment.employeeNumber.trim() || undefined,
        jobTitle: employment.jobTitle || undefined,
        department: employment.department || undefined,
        employmentType: employment.employmentType || undefined,
        startDate: employment.startDate || undefined,
        probationPeriodMonths: employment.probationPeriodMonths.trim() || undefined,
        probationEnd: employment.probationEnd || undefined,
        contractStart: employment.contractStart || undefined,
        contractEnd: employment.contractEnd || undefined,
        reportingManager: employment.reportingManager.trim() || undefined,
        workStation: employment.workStation || undefined,
        employmentStatus: employment.employmentStatus || undefined,
        salary: employment.salary.trim() || undefined,
        allowances: employment.allowances.trim() || undefined,
        salaryMethod: employment.salaryMethod || undefined,
      };

      const payload: Record<string, any> = {
        // Edit mode sends only filled-in fields — the API keeps anything omitted,
        // so blank fields never wipe stored values and photoBase64 only travels
        // when the user picked a new photo.
        personal: isEdit ? compact(personalValues) : personalValues,
        employment: isEdit ? compact(employmentValues) : employmentValues,
      };

      if (Object.keys(statutoryValues).length) payload.statutory = statutoryValues;
      if (Object.keys(emergencyValues).length) payload.emergencyContact = emergencyValues;
      if (Object.keys(kinValues).length) payload.nextOfKin = kinValues;
      if (qualificationValues.length) payload.qualifications = qualificationValues;
      if (documents.length) {
        payload.documents = documents.map((doc) => ({
          category: doc.category,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          dataBase64: doc.dataBase64,
          expiryDate: doc.expiryDate || undefined,
        }));
      }
      if (verificationTouched) {
        payload.verification = {
          checklist: { ...checklist },
          verifiedBy: verifiedBy.trim() || undefined,
          verificationDate: verificationDate || undefined,
          status: verificationStatus || undefined,
          remarks: verificationRemarks.trim() || undefined,
        };
      }

      // The submission is built in one go so it can be weighed before it is
      // sent. Base64 inflates documents by about a third, and a file that is
      // too big to carry is better reported here than as a failed request.
      const body = JSON.stringify(payload);
      const maxBodyBytes = 45 * 1024 * 1024;
      if (body.length > maxBodyBytes) {
        setError(
          `This staff file is ${(body.length / 1024 / 1024).toFixed(1)} MB, over the ${Math.round(
            maxBodyBytes / 1024 / 1024,
          )} MB limit. Remove or compress some documents and save again - nothing has been sent.`,
        );
        return;
      }

      const res = await fetch(
        isEdit ? `${apiUrl}/staff-registrations/${record?.id}` : `${apiUrl}/staff-registrations`,
        {
          method: isEdit ? 'PATCH' : 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token || ''}`,
          },
          body,
        },
      );
      if (!res.ok) {
        const bodyJson = await res.json().catch(() => null);
        const message = Array.isArray(bodyJson?.message)
          ? bodyJson.message.join(' ')
          : bodyJson?.message;
        throw new Error(message || `Could not save the staff profile (the server returned ${res.status}).`);
      }
      const saved = await res.json();
      onSaved(saved);
    } catch (err: any) {
      const raw = err?.message || '';
      // A request that never reached the server reports "Failed to fetch",
      // which tells the user nothing. Say what is worth acting on instead.
      setError(
        /failed to fetch|networkerror|load failed/i.test(raw)
          ? 'Could not reach the server to save this staff file. The connection dropped or the upload was too large - try again, or attach fewer or smaller documents.'
          : raw || 'Could not save the staff profile.',
      );
    } finally {
      setSaving(false);
    }
  };

  const move = (direction: number) => {
    if (direction > 0 && step === SECTIONS.length - 1) {
      void saveStaff();
      return;
    }
    setError(null);
    setStep((current) => Math.max(0, Math.min(SECTIONS.length - 1, current + direction)));
  };

  /* ---------------- step content ---------------- */

  const renderStep = () => {
    if (step === 0) {
      return (
        <>
          <h3 className="font-serif text-lg font-bold text-foreground">Personal information</h3>
          <p className="mb-5 text-xs text-muted-foreground">Capture the employee's identity and contact details.</p>
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-border bg-surface-subtle p-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-primary-soft text-primary">
              {(personal.photoBase64 || (isEdit && !personal.removePhoto && str(record?.photoUrl))) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={personal.photoBase64 || str(record?.photoUrl)}
                  alt="Staff photograph"
                  className="h-full w-full object-cover"
                />
              ) : (
                <UserPlus className="h-7 w-7" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">Staff photograph</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                {isEdit
                  ? 'A newly chosen photo replaces the stored one. Leaving it unchanged keeps the current photograph.'
                  : 'Upload an existing photo or take one using the device camera.'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-primary-soft px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary/15">
                  <Upload className="h-3.5 w-3.5" />
                  Upload photo
                  <input type="file" accept="image/*" className="hidden" onChange={handlePhoto} />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:text-foreground">
                  <Camera className="h-3.5 w-3.5" />
                  Take photo
                  <input type="file" accept="image/*" capture="user" className="hidden" onChange={handlePhoto} />
                </label>
                {(personal.photoBase64 || (isEdit && str(record?.photoUrl))) && (
                  <button
                    type="button"
                    onClick={() => patchPersonal({ removePhoto: true, photoBase64: '' })}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs font-semibold text-destructive transition hover:bg-destructive/15"
                  >
                    <X className="h-3.5 w-3.5" />
                    {personal.removePhoto ? 'Photo will be removed' : 'Remove photo'}
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label="First name" required value={personal.firstName} placeholder="First name" onChange={(v) => patchPersonal({ firstName: v })} />
            <TextField label="Middle name" value={personal.middleName} placeholder="Middle name" onChange={(v) => patchPersonal({ middleName: v })} />
            <TextField label="Surname" required value={personal.surname} placeholder="Surname" onChange={(v) => patchPersonal({ surname: v })} />
            <TextField label="Preferred name" value={personal.preferredName} placeholder="Preferred name" onChange={(v) => patchPersonal({ preferredName: v })} />
            <TextField label="Date of birth" required type="date" value={personal.dateOfBirth} onChange={(v) => patchPersonal({ dateOfBirth: v })} />
            <SelectField label="Gender" required value={personal.gender} options={GENDER_OPTIONS} onChange={(v) => patchPersonal({ gender: v })} />
            <TextField label="Nationality" value={personal.nationality} placeholder="e.g. Kenyan" onChange={(v) => patchPersonal({ nationality: v })} />
            <TextField label="National ID / Passport number" required value={personal.idNumber} placeholder="ID or passport number" onChange={(v) => patchPersonal({ idNumber: v })} />
            <TextField label="Phone number" required type="tel" value={personal.phone} placeholder="07XX XXX XXX" onChange={(v) => patchPersonal({ phone: v })} />
            <TextField label="Alternative phone" type="tel" value={personal.altPhone} placeholder="Alternative phone" onChange={(v) => patchPersonal({ altPhone: v })} />
            <TextField label="Email address" required type="email" value={personal.email} placeholder="name@example.com" onChange={(v) => patchPersonal({ email: v })} />
            <SelectField label="Marital status" value={personal.maritalStatus} options={MARITAL_STATUS_OPTIONS} onChange={(v) => patchPersonal({ maritalStatus: v })} />
            <TextField label="Residential address" value={personal.address} placeholder="Estate / street" onChange={(v) => patchPersonal({ address: v })} />
            <SelectField label="County" value={personal.county} options={COUNTY_OPTIONS} onChange={(v) => patchPersonal({ county: v })} />
          </div>
        </>
      );
    }

    if (step === 1) {
      return (
        <>
          <h3 className="font-serif text-lg font-bold text-foreground">Employment information</h3>
          <p className="mb-5 text-xs text-muted-foreground">
            Define the employee's position, reporting line and employment terms.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label="Employee number" value={employment.employeeNumber} placeholder="Auto-generated if blank" onChange={(v) => patchEmployment({ employeeNumber: v })} />
            <SelectField label="Job title" required value={employment.jobTitle} options={JOB_TITLE_OPTIONS} onChange={(v) => patchEmployment({ jobTitle: v })} />
            <SelectField label="Department" required value={employment.department} options={DEPARTMENT_OPTIONS} onChange={(v) => patchEmployment({ department: v })} />
            <SelectField label="Employment type" required value={employment.employmentType} options={EMPLOYMENT_TYPE_OPTIONS} onChange={(v) => patchEmployment({ employmentType: v })} />
            <TextField label="Employment start date" required type="date" value={employment.startDate} onChange={(v) => patchEmployment({ startDate: v })} />
            <TextField label="Probation period (months)" type="number" value={employment.probationPeriodMonths} placeholder="e.g. 3" onChange={(v) => patchEmployment({ probationPeriodMonths: v })} />
            <TextField label="Probation end date" type="date" value={employment.probationEnd} onChange={(v) => patchEmployment({ probationEnd: v })} />
            <TextField label="Contract start date" type="date" value={employment.contractStart} onChange={(v) => patchEmployment({ contractStart: v })} />
            <TextField label="Contract expiry date" type="date" value={employment.contractEnd} onChange={(v) => patchEmployment({ contractEnd: v })} />
            <TextField label="Reporting manager" value={employment.reportingManager} placeholder="Name / select employee" onChange={(v) => patchEmployment({ reportingManager: v })} />
            <SelectField label="Work station" value={employment.workStation} options={WORK_STATION_OPTIONS} onChange={(v) => patchEmployment({ workStation: v })} />
            <SelectField label="Employment status" required value={employment.employmentStatus} options={EMPLOYMENT_STATUS_OPTIONS} onChange={(v) => patchEmployment({ employmentStatus: v })} />
            <TextField label="Basic salary (KES)" type="number" value={employment.salary} placeholder="Restricted HR field" onChange={(v) => patchEmployment({ salary: v })} />
            <TextField label="Allowances (KES)" type="number" value={employment.allowances} placeholder="If applicable" onChange={(v) => patchEmployment({ allowances: v })} />
            <SelectField label="Salary payment method" value={employment.salaryMethod} options={PAYMENT_METHOD_OPTIONS} onChange={(v) => patchEmployment({ salaryMethod: v })} />
          </div>
          <Notice>Salary and employment terms should be visible only to authorised HR / finance users.</Notice>
        </>
      );
    }

    if (step === 2) {
      return (
        <>
          <h3 className="font-serif text-lg font-bold text-foreground">Statutory and financial information</h3>
          <p className="mb-5 text-xs text-muted-foreground">
            Kenyan statutory identifiers and payroll payment details. Capture only what is applicable and required.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <TextField label="KRA PIN" value={statutory.kraPin} placeholder="KRA PIN" onChange={(v) => patchStatutory({ kraPin: v })} />
            <TextField label="NSSF number" value={statutory.nssf} placeholder="NSSF membership number" onChange={(v) => patchStatutory({ nssf: v })} />
            <TextField label="SHA membership number" value={statutory.sha} placeholder="SHA number" onChange={(v) => patchStatutory({ sha: v })} />
            <TextField label="Bank name" value={statutory.bankName} placeholder="Bank name" onChange={(v) => patchStatutory({ bankName: v })} />
            <TextField label="Bank branch" value={statutory.bankBranch} placeholder="Branch" onChange={(v) => patchStatutory({ bankBranch: v })} />
            <TextField label="Account name" value={statutory.accountName} placeholder="Name on account" onChange={(v) => patchStatutory({ accountName: v })} />
            <TextField label="Account number" value={statutory.accountNumber} placeholder="Bank account number" onChange={(v) => patchStatutory({ accountNumber: v })} />
            <SelectField label="Payment method" value={statutory.paymentMethod} options={PAYMENT_METHOD_OPTIONS} onChange={(v) => patchStatutory({ paymentMethod: v })} />
          </div>
          <Notice>
            Financial details are confidential. Access should be limited to designated HR and finance personnel. Do not
            store PINs, passwords or banking login credentials.
          </Notice>
        </>
      );
    }

    if (step === 3) {
      return (
        <>
          <h3 className="font-serif text-lg font-bold text-foreground">Emergency contact and next of kin</h3>
          <p className="mb-5 text-xs text-muted-foreground">
            These are separate records because an emergency contact and next of kin may be different people.
          </p>
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-primary">Emergency contact</h4>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="Full name" value={emergencyContact.fullName} placeholder="Full name" onChange={(v) => patchContact(setEmergencyContact, { fullName: v })} />
            <TextField label="Relationship" value={emergencyContact.relationship} placeholder="e.g. Spouse" onChange={(v) => patchContact(setEmergencyContact, { relationship: v })} />
            <TextField label="Primary phone" type="tel" value={emergencyContact.phone} placeholder="Phone number" onChange={(v) => patchContact(setEmergencyContact, { phone: v })} />
            <TextField label="Alternative phone" type="tel" value={emergencyContact.altPhone} placeholder="Alternative phone" onChange={(v) => patchContact(setEmergencyContact, { altPhone: v })} />
            <TextField label="Residential address" value={emergencyContact.address} placeholder="Address" onChange={(v) => patchContact(setEmergencyContact, { address: v })} />
          </div>
          <h4 className="mb-3 mt-6 text-xs font-semibold uppercase tracking-wider text-primary">Next of kin</h4>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextField label="Full name" value={nextOfKin.fullName} placeholder="Full name" onChange={(v) => patchContact(setNextOfKin, { fullName: v })} />
            <TextField label="Relationship" value={nextOfKin.relationship} placeholder="Relationship" onChange={(v) => patchContact(setNextOfKin, { relationship: v })} />
            <TextField label="Phone number" type="tel" value={nextOfKin.phone} placeholder="Phone number" onChange={(v) => patchContact(setNextOfKin, { phone: v })} />
            <TextField label="Alternative phone" type="tel" value={nextOfKin.altPhone} placeholder="Alternative phone" onChange={(v) => patchContact(setNextOfKin, { altPhone: v })} />
            <TextField label="Address" value={nextOfKin.address} placeholder="Address" onChange={(v) => patchContact(setNextOfKin, { address: v })} />
          </div>
        </>
      );
    }

    if (step === 4) {
      return (
        <>
          <h3 className="font-serif text-lg font-bold text-foreground">Academic and professional qualifications</h3>
          <p className="mb-5 text-xs text-muted-foreground">
            Record qualifications relevant to the employee's role. Professional registration fields apply where
            required.
          </p>
          <div className="space-y-4">
            {qualifications.map((row, index) => (
              <div key={index} className="rounded-2xl border border-border bg-surface-subtle p-4">
                <div className="mb-3 flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-foreground">Qualification {index + 1}</h4>
                  {qualifications.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setQualifications((current) => current.filter((_, position) => position !== index))}
                      className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-muted-foreground transition hover:text-foreground"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <SelectField label="Highest academic qualification" value={row.academicLevel} options={ACADEMIC_LEVEL_OPTIONS} onChange={(v) => patchQualification(index, { academicLevel: v })} />
                  <TextField label="Course / qualification" value={row.course} placeholder="Course or qualification" onChange={(v) => patchQualification(index, { course: v })} />
                  <TextField label="Institution" value={row.institution} placeholder="Institution name" onChange={(v) => patchQualification(index, { institution: v })} />
                  <TextField label="Year completed" type="number" value={row.yearCompleted} placeholder="YYYY" onChange={(v) => patchQualification(index, { yearCompleted: v })} />
                  <TextField label="Professional qualification" value={row.professionalQualification} placeholder="Qualification" onChange={(v) => patchQualification(index, { professionalQualification: v })} />
                  <TextField label="Professional body" value={row.professionalBody} placeholder="e.g. KMPDC, NCK" onChange={(v) => patchQualification(index, { professionalBody: v })} />
                  <TextField label="Registration number" value={row.registrationNumber} placeholder="Registration number" onChange={(v) => patchQualification(index, { registrationNumber: v })} />
                  <TextField label="Practising licence number" value={row.licenceNumber} placeholder="Licence number" onChange={(v) => patchQualification(index, { licenceNumber: v })} />
                  <TextField label="Licence expiry date" type="date" value={row.licenceExpiry} onChange={(v) => patchQualification(index, { licenceExpiry: v })} />
                  <TextField label="Professional membership" value={row.membership} placeholder="Membership details" onChange={(v) => patchQualification(index, { membership: v })} />
                  <TextField label="Years of experience" type="number" value={row.experience} placeholder="Years" onChange={(v) => patchQualification(index, { experience: v })} />
                  <TextField label="Previous employer" value={row.previousEmployer} placeholder="Employer" onChange={(v) => patchQualification(index, { previousEmployer: v })} />
                  <TextField label="Previous position" value={row.previousPosition} placeholder="Position" onChange={(v) => patchQualification(index, { previousPosition: v })} />
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={() => setQualifications((current) => [...current, emptyQualification()])}
              className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-primary transition hover:bg-surface-subtle"
            >
              <Plus className="h-3.5 w-3.5" />
              Add qualification
            </button>
          </div>
          <Notice>
            The system should support multiple qualifications and multiple professional licences per employee, each with
            its own document and expiry date.
          </Notice>
        </>
      );
    }

    if (step === 5) {
      return (
        <>
          <h3 className="font-serif text-lg font-bold text-foreground">Supporting documents</h3>
          <p className="mb-5 text-xs text-muted-foreground">
            Upload copies to the employee's secure digital personnel file. Multiple files may be added.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <SelectField
              label="Document category"
              value={docCategory}
              options={DOCUMENT_CATEGORIES}
              onChange={setDocCategory}
            />
            <TextField label="Expiry date (if applicable)" type="date" value={docExpiryDate} onChange={setDocExpiryDate} />
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-dashed border-border bg-surface-subtle p-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-primary-soft text-primary">
              <FileText className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">Upload documents</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">
                PDF, DOC, DOCX, JPG or PNG. Add a separate file for each document.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Choose files
                </button>
                <input
                  ref={docInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={handleDocuments}
                />
              </div>
            </div>
          </div>
          {isEdit && savedDocuments.length > 0 && (
            <div className="mt-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Already on file</p>
              {savedDocuments.map((doc: any, index: number) => (
                <div
                  key={`${str(doc?.fileName)}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">{str(doc?.fileName) || 'Document'}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {[str(doc?.category), str(doc?.uploadedAt) && `Uploaded ${str(doc?.uploadedAt)}`]
                          .filter(Boolean)
                          .join(' · ')}
                        {str(doc?.expiryDate) ? ` · Expires ${str(doc?.expiryDate)}` : ''}
                      </p>
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-surface-subtle px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
                    On file
                  </span>
                </div>
              ))}
            </div>
          )}
          {isEdit && documents.length > 0 && (
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              New uploads
            </p>
          )}
          <div className="mt-3 space-y-2">
            {documents.length ? (
              documents.map((doc, index) => (
                <div key={`${doc.fileName}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">{doc.fileName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {doc.category} · {(doc.size / 1024).toFixed(0)} KB
                        {doc.expiryDate ? ` · Expires ${doc.expiryDate}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeDocument(index)}
                    className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-muted-foreground transition hover:text-foreground"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Remove
                  </button>
                </div>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-5 text-center text-xs text-muted-foreground">
                No documents added yet.
              </div>
            )}
          </div>
          <Notice>
            For every document, the live system should record category, file, upload date, expiry date (if applicable),
            uploaded by, verification status and version history.
          </Notice>
        </>
      );
    }

    return (
      <>
        <h3 className="font-serif text-lg font-bold text-foreground">Administrative verification & onboarding</h3>
        <p className="mb-5 text-xs text-muted-foreground">
          The administrator completes this section. Staff profile creation and system login activation are separate
          actions.
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {VERIFICATION_CHECKLIST.map((item) => (
            <label
              key={item}
              className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface p-3"
            >
              <input
                type="checkbox"
                checked={checklist[item] ?? false}
                onChange={(event) => setChecklist((current) => ({ ...current, [item]: event.target.checked }))}
                className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
              />
              <span className="text-xs text-foreground">{item}</span>
            </label>
          ))}
        </div>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label="Verified by" value={verifiedBy} placeholder="Administrator name" onChange={setVerifiedBy} />
          <TextField label="Verification date" type="date" value={verificationDate} onChange={setVerificationDate} />
          <SelectField
            label="Overall verification status"
            value={verificationStatus}
            options={VERIFICATION_STATUS_OPTIONS}
            onChange={setVerificationStatus}
          />
          <div className="sm:col-span-full">
            <TextAreaField
              label="Verification remarks"
              value={verificationRemarks}
              placeholder="Enter any outstanding items or notes"
              onChange={setVerificationRemarks}
            />
          </div>
        </div>
        <Notice>
          <span className="font-semibold text-foreground">Account security:</span> Do not automatically create or
          activate a login when a staff profile is saved. An authorised administrator must assign a role, permissions and
          activate access separately.
        </Notice>
      </>
    );
  };

  /* ---------------- shell ---------------- */

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
      <div className="my-6 w-full max-w-5xl overflow-hidden rounded-2xl border border-border bg-card shadow-card">
        <div className="flex items-start justify-between gap-4 border-b border-border bg-surface p-5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
              {isEdit ? 'Personnel file' : 'Employee onboarding'}
            </p>
            <h2 className="mt-1 font-serif text-xl font-bold text-foreground">
              {isEdit ? 'Update staff profile' : 'Register new staff member'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            title="Close"
            className="rounded-xl border border-border bg-card p-2 text-muted-foreground transition hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto border-b border-border bg-surface-subtle p-3">
          {SECTIONS.map((section, index) => (
            <button
              key={section}
              type="button"
              onClick={() => {
                setError(null);
                setStep(index);
              }}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition ${
                index === step
                  ? 'bg-primary-soft text-primary'
                  : index < step
                    ? 'text-primary/80 hover:bg-surface'
                    : 'text-muted-foreground hover:bg-surface hover:text-foreground'
              }`}
            >
              {index + 1}. {section}
            </button>
          ))}
        </div>

        <div className="min-h-[380px] p-5 sm:p-6">
          {isEdit && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary-soft/60 p-3 text-xs text-foreground/80">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <div>
                Fill in whatever is missing and save. Blank fields keep their current values, a chosen photo replaces
                the stored one and new documents are added to the personnel file. Saving profile details never creates a
                system login — access is granted separately.
              </div>
            </div>
          )}
          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-xs text-destructive">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {renderStep()}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-surface p-4">
          <p className="text-xs text-muted-foreground">
            Step {step + 1} of {SECTIONS.length} · {SECTIONS[step]}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => move(-1)}
              disabled={step === 0 || saving}
              className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-surface-subtle hover:text-foreground disabled:opacity-50"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            {isEdit && step < SECTIONS.length - 1 && (
              <button
                type="button"
                onClick={() => move(1)}
                disabled={saving}
                className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-surface-subtle hover:text-foreground disabled:opacity-50"
              >
                Next section
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => (isEdit ? void saveStaff() : move(1))}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : isEdit || step === SECTIONS.length - 1 ? (
                <Save className="h-3.5 w-3.5" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" />
              )}
              {isEdit
                ? 'Save changes'
                : step === SECTIONS.length - 1
                  ? 'Save staff profile'
                  : 'Next section'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
