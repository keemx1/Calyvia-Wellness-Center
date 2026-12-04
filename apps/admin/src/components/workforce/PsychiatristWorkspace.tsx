'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import PatientPicker from '../PatientPicker';
import {
  workforceApi,
  type WorkforceOverview,
  type WorkforceRecord,
  type WorkforceReport,
} from './api';
import { PSYCHIATRIST, today } from './constants';
import {
  EmptyState,
  Field,
  formatDate,
  inputClass,
  Panel,
  RecordsTable,
  StatCard,
  StatusPill,
  Tabs,
} from './ui';

export interface PsychiatristWorkspaceProps {
  token: string | null;
  apiUrl: string;
  isManagement?: boolean;
}

type Tab =
  | 'Dashboard'
  | 'Psychiatric Assessment'
  | 'Diagnosis & Formulation'
  | 'Treatment Plan'
  | 'Prescriptions & Medication Review'
  | 'Risk & Safety'
  | 'Reviews & Referrals & Discharge'
  | 'Governance & Work Report';

const RECORD_TYPE = {
  ASSESSMENT: 'ASSESSMENT',
  DIAGNOSIS: 'DIAGNOSIS',
  TREATMENT_PLAN: 'TREATMENT_PLAN',
  PRESCRIPTION: 'PRESCRIPTION',
  MEDICATION_REVIEW: 'MEDICATION_REVIEW',
  CLINICAL_REVIEW: 'CLINICAL_REVIEW',
  RISK_ASSESSMENT: 'RISK_ASSESSMENT',
  REFERRAL: 'REFERRAL',
  DISCHARGE_PLAN: 'DISCHARGE_PLAN',
  GOVERNANCE: 'GOVERNANCE',
} as const;

// Statuses accepted by the workforce API per record type. "Confirmed" (diagnosis) and
// "Reviewed" (treatment plan) are applied during management review, so the consultant
// workflow only offers the statuses a clinician may set.
const STATUS: Record<string, string[]> = {
  ASSESSMENT: ['Draft', 'Submitted for Review', 'Reviewed', 'Completed'],
  DIAGNOSIS: ['Provisional', 'Reviewed'],
  TREATMENT_PLAN: ['Draft', 'Active', 'Submitted for Review', 'Completed'],
  PRESCRIPTION: PSYCHIATRIST.prescriptionStatuses,
  MEDICATION_REVIEW: ['Due', 'Reviewed', 'Changes Required', 'Completed'],
  CLINICAL_REVIEW: ['Scheduled', 'Held', 'Completed'],
  RISK: [...PSYCHIATRIST.riskLevels, 'Mitigated', 'Closed'],
  REFERRAL: ['Open', 'Sent', 'Accepted', 'Declined', 'Closed'],
  DISCHARGE_PLAN: ['Draft', 'Agreed', 'Completed'],
  GOVERNANCE: ['Planned', 'In Progress', 'Submitted for Review', 'Completed'],
};

const ASSESSMENT_TYPES = ['Initial psychiatric assessment', 'Follow-up review', 'Urgent assessment', 'Second opinion', 'Discharge assessment'];
const MEDICATION_RECORD_STATES = ['Reviewed and documented', 'Allergy information incomplete — do not finalise'];
const DIAGNOSIS_CONFIDENCE = ['High', 'Moderate', 'Low'];
const PLAN_INVOLVEMENT = ['Discussed with patient', 'Discussed with authorised guardian / representative', 'Discussion deferred — document reason'];
const REVIEW_TYPES = ['Consultant follow-up', 'Multidisciplinary case conference', 'Medication review', 'Urgent clinical review'];
const REFERRAL_URGENCY = ['Routine', 'Priority', 'Urgent — direct coordination required'];
const APPOINTMENT_STATUSES = ['Pending', 'Booked', 'Seen — report awaited', 'Completed'];
const RISK_URGENCY = ['Routine monitoring', 'Prompt review', 'Urgent — immediate direct escalation'];
const REPORT_TYPES = ['Weekly clinical work report', 'Monthly clinical services report', 'Clinical governance update', 'Incident / escalation summary'];

const CLINICAL_TEAM = [
  { role: 'Psychiatric Nurse', detail: 'Nursing assessments, physical observations, MAR and handovers.' },
  { role: 'Primary / supporting counsellors', detail: 'Psychosocial assessments, counselling notes and recovery plans.' },
  { role: 'Consultant Psychiatrist', detail: 'Medical assessment, diagnosis, treatment decisions and clinical oversight.' },
];

const GOVERNANCE_WORKSTREAM_NOTES = [
  { title: 'Clinical record audits', detail: 'Completeness, signatures, consent, care plans and review dates.' },
  { title: 'Incident review', detail: 'Document facts, immediate actions, notifications, review and learning.' },
  { title: 'Medication safety', detail: 'Prescription authorisation, MAR completion, discrepancies and adverse events.' },
  { title: 'Clinical supervision', detail: 'Professional support, scope of practice and escalation pathways.' },
  { title: 'Quality improvement', detail: 'Track corrective actions, owners, deadlines and effectiveness.' },
];

const primaryButton =
  'inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60';
const secondaryButton =
  'inline-flex items-center justify-center rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface disabled:opacity-60';

const asText = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

const pad = (value: number): string => String(value).padStart(2, '0');

const localDateTime = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const nowLocal = (): string => localDateTime(new Date());

const toIso = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
};

const errorMessage = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.';

// Mirrors the name shown in PatientPicker so records display the picked patient consistently.
const patientDisplayName = (patient: { firstName?: string | null; lastName?: string | null } | null | undefined): string => {
  if (!patient) return '';
  const name = [patient.firstName, patient.lastName].filter(Boolean).join(' ').trim();
  return name || 'Unnamed patient';
};

// Extracts the API's own message from a failed response (e.g. validation errors from /clinical-forms).
const responseError = async (response: Response): Promise<string> => {
  const body = await response.json().catch(() => null);
  const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
  return asText(message) || `Could not complete the request (${response.status}).`;
};

const metricValue = (overview: WorkforceOverview | null, ...keys: string[]): number | undefined => {
  if (!overview?.metrics) return undefined;
  for (const key of keys) {
    const value = overview.metrics[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return undefined;
};

// Management receives reports and reviews records; clinical documentation is completed by the consultant.
const tabsFor = (isManagement: boolean): Tab[] =>
  isManagement
    ? ['Dashboard', 'Governance & Work Report']
    : [
        'Dashboard',
        'Psychiatric Assessment',
        'Diagnosis & Formulation',
        'Treatment Plan',
        'Prescriptions & Medication Review',
        'Risk & Safety',
        'Reviews & Referrals & Discharge',
        'Governance & Work Report',
      ];

// Binds a string-valued form control to one property of a form state object.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const bind = (setter: React.Dispatch<React.SetStateAction<any>>, key: string) => (value: string) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  setter((prev: any) => ({ ...prev, [key]: value }));

type FieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  full?: boolean;
};

function SelectField({
  label,
  value,
  options,
  onChange,
  required,
  full,
  empty,
}: FieldProps & { options: string[]; empty?: string }) {
  return (
    <Field label={label} required={required} full={full}>
      <select className={inputClass} value={value} required={required} onChange={(event) => onChange(event.target.value)}>
        {empty && <option value="">{empty}</option>}
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </Field>
  );
}

function InputField({
  label,
  value,
  onChange,
  required,
  full,
  type = 'text',
  placeholder,
}: FieldProps & { type?: string; placeholder?: string }) {
  return (
    <Field label={label} required={required} full={full}>
      <input type={type} className={inputClass} value={value} required={required} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  required,
  full,
  rows = 3,
  placeholder,
}: FieldProps & { rows?: number; placeholder?: string }) {
  return (
    <Field label={label} required={required} full={full}>
      <textarea className={inputClass} rows={rows} value={value} required={required} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} />
    </Field>
  );
}

function Feedback({ error, notice, warning }: { error?: string; notice?: string; warning?: string }) {
  return (
    <>
      {error && (
        <p aria-live="polite" className="mt-3 rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </p>
      )}
      {warning && (
        <p aria-live="polite" className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
          {warning}
        </p>
      )}
      {notice && (
        <p aria-live="polite" className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </p>
      )}
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs leading-relaxed font-medium text-destructive">
      {children}
    </div>
  );
}

type PlanAction = { role: string; action: string; dueDate: string; reviewDate: string };

const initialAssessment = () => ({
  patientId: '',
  patient: '',
  assessedAt: nowLocal(),
  assessmentType: ASSESSMENT_TYPES[0],
  referralSource: PSYCHIATRIST.referralSources[0],
  presentingComplaint: '',
  history: '',
  medicationAllergies: '',
  medicationVerified: MEDICATION_RECORD_STATES[0],
  substanceUse: '',
  physicalFindings: '',
  riskSummary: '',
  capacity: '',
  formulation: '',
  plan: '',
  signature: '',
  status: STATUS.ASSESSMENT[1],
});

const initialMse = (): Record<string, string> =>
  PSYCHIATRIST.examinationAreas.reduce<Record<string, string>>((acc, area) => ({ ...acc, [area]: '' }), {});

const initialDiagnosis = () => ({
  patientId: '',
  patient: '',
  dateEstablished: today(),
  primaryDiagnosis: '',
  classification: '',
  differential: '',
  formulation: '',
  comorbidities: '',
  confidence: DIAGNOSIS_CONFIDENCE[1],
  status: STATUS.DIAGNOSIS[0],
  reviewDate: '',
});

const initialTreatment = () => ({
  patientId: '',
  patient: '',
  planDate: today(),
  leadClinician: 'Consultant Psychiatrist',
  nextReview: '',
  goals: '',
  medical: '',
  psychological: '',
  nursing: '',
  family: '',
  involvement: PLAN_INVOLVEMENT[0],
  status: STATUS.TREATMENT_PLAN[0],
});

const initialPlanActions = (): PlanAction[] => [
  { role: PSYCHIATRIST.planRoles[0], action: '', dueDate: '', reviewDate: '' },
];

const initialPrescription = () => ({
  patientId: '',
  patient: '',
  orderDate: nowLocal(),
  medication: '',
  strength: '',
  dose: '',
  frequency: '',
  route: '',
  duration: '',
  quantity: '',
  allergyCheck: MEDICATION_RECORD_STATES[0],
  status: STATUS.PRESCRIPTION[0],
  instructions: '',
  prescriber: '',
});

const initialMedReview = () => ({
  patientId: '',
  patient: '',
  reviewDate: nowLocal(),
  medication: '',
  findings: '',
  changes: '',
  status: STATUS.MEDICATION_REVIEW[1],
});

const initialChecklist = (): Record<string, boolean> =>
  PSYCHIATRIST.reviewChecklist.reduce<Record<string, boolean>>((acc, item) => ({ ...acc, [item]: false }), {});

const initialRisk = () => ({
  patientId: '',
  patient: '',
  assessedAt: nowLocal(),
  urgency: RISK_URGENCY[0],
  level: PSYCHIATRIST.riskLevels[0],
  formulation: '',
  mitigation: '',
  observation: '',
  responsible: '',
  nextReview: '',
  escalation: '',
});

const initialReview = () => ({
  patientId: '',
  patient: '',
  reviewDate: nowLocal(),
  reviewType: REVIEW_TYPES[0],
  participants: '',
  progress: '',
  response: '',
  decisions: '',
  actions: '',
  status: STATUS.CLINICAL_REVIEW[0],
});

const initialReferral = () => ({
  patientId: '',
  patient: '',
  referralDate: today(),
  destination: '',
  referralType: PSYCHIATRIST.referralTypes[1],
  urgency: REFERRAL_URGENCY[0],
  reason: '',
  informationShared: '',
  appointmentStatus: APPOINTMENT_STATUSES[0],
  owner: '',
  dueDate: '',
  status: STATUS.REFERRAL[0],
});

const initialDischarge = () => ({
  patientId: '',
  patient: '',
  dischargeDate: '',
  destination: PSYCHIATRIST.dischargeDestinations[0],
  provider: '',
  rationale: '',
  medication: '',
  followUp: '',
  crisisPlan: '',
  family: '',
  handover: '',
  status: STATUS.DISCHARGE_PLAN[0],
});

const initialGovernance = () => ({
  workstream: PSYCHIATRIST.governanceWorkstreams[0],
  date: today(),
  finding: '',
  action: '',
  owner: '',
  dueDate: '',
  status: STATUS.GOVERNANCE[0],
});

const initialReport = () => ({
  reportType: REPORT_TYPES[0],
  periodStart: '',
  periodEnd: today(),
  summary: '',
  challenges: '',
  nextSteps: '',
  notes: '',
});

export default function PsychiatristWorkspace({ token, apiUrl, isManagement = false }: PsychiatristWorkspaceProps) {
  const [active, setActive] = useState<Tab>('Dashboard');
  const [overview, setOverview] = useState<WorkforceOverview | null>(null);
  const [records, setRecords] = useState<WorkforceRecord[]>([]);
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [warnings, setWarnings] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const [assessment, setAssessment] = useState(initialAssessment);
  const [filedNote, setFiledNote] = useState('');
  const [mse, setMse] = useState<Record<string, string>>(initialMse);
  const [diagnosis, setDiagnosis] = useState(initialDiagnosis);
  const [treatment, setTreatment] = useState(initialTreatment);
  const [planActions, setPlanActions] = useState<PlanAction[]>(initialPlanActions);
  const [prescription, setPrescription] = useState(initialPrescription);
  const [medReview, setMedReview] = useState(initialMedReview);
  const [checklist, setChecklist] = useState<Record<string, boolean>>(initialChecklist);
  const [risk, setRisk] = useState(initialRisk);
  const [riskDomains, setRiskDomains] = useState<string[]>([PSYCHIATRIST.riskDomains[0]]);
  const [review, setReview] = useState(initialReview);
  const [referral, setReferral] = useState(initialReferral);
  const [discharge, setDischarge] = useState(initialDischarge);
  const [governance, setGovernance] = useState(initialGovernance);
  const [report, setReport] = useState(initialReport);

  useEffect(() => {
    const allowed = tabsFor(isManagement);
    if (!allowed.includes(active)) setActive(allowed[0]);
  }, [active, isManagement]);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [overviewResult, recordsResult, reportsResult] = await Promise.allSettled([
      workforceApi.overview(apiUrl, token, 'PSYCHIATRIST'),
      workforceApi.records(apiUrl, token, { domain: 'PSYCHIATRIST' }),
      workforceApi.reports(apiUrl, token, 'PSYCHIATRIST'),
    ]);
    const failures: string[] = [];
    if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value);
    else failures.push(errorMessage(overviewResult.reason));
    if (recordsResult.status === 'fulfilled') setRecords(recordsResult.value || []);
    else failures.push(errorMessage(recordsResult.reason));
    if (reportsResult.status === 'fulfilled') setReports(reportsResult.value || []);
    else failures.push(errorMessage(reportsResult.reason));
    if (failures.length) setLoadError(failures.join(' '));
    setLoading(false);
  }, [apiUrl, token]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const clearFeedback = (key: string) => {
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setNotices((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setWarnings((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  // Work may return a string to override the default success notice (e.g. when the outcome
  // depends on a follow-up request). Returning '' suppresses the notice entirely.
  const withBusy = async (key: string, work: () => Promise<void | string>, success: string): Promise<void> => {
    clearFeedback(key);
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      const outcome = await work();
      setNotices((prev) => ({ ...prev, [key]: typeof outcome === 'string' ? outcome : success }));
    } catch (error) {
      setErrors((prev) => ({ ...prev, [key]: errorMessage(error) }));
    } finally {
      setBusy((prev) => ({ ...prev, [key]: false }));
    }
  };

  const sortedRecords = useMemo(
    () =>
      [...records].sort((a, b) => {
        const left = Date.parse(a.occurredAt);
        const right = Date.parse(b.occurredAt);
        return (Number.isNaN(right) ? 0 : right) - (Number.isNaN(left) ? 0 : left);
      }),
    [records],
  );

  const recordsOf = useCallback(
    (type: string) => sortedRecords.filter((record) => record.recordType === type),
    [sortedRecords],
  );

  const stats = useMemo(() => {
    const byType = (type: string) => sortedRecords.filter((row) => row.recordType === type);
    const distinctPatients = new Set(sortedRecords.map((row) => asText(row.data?.patient)).filter(Boolean)).size;
    return {
      activePatients: sortedRecords.length > 0 ? distinctPatients : (metricValue(overview, 'activePatients', 'active_patients') ?? 0),
      assessmentsRecorded: sortedRecords.length > 0 ? byType(RECORD_TYPE.ASSESSMENT).length : (metricValue(overview, 'assessmentsRecorded', 'assessments') ?? 0),
      reviewsDue: sortedRecords.length > 0 ? byType(RECORD_TYPE.CLINICAL_REVIEW).filter((row) => row.status === 'Scheduled').length : (metricValue(overview, 'clinicalReviewsDue', 'clinical_reviews_due') ?? 0),
      plansDueForReview: sortedRecords.length > 0 ? byType(RECORD_TYPE.TREATMENT_PLAN).filter((row) => row.status !== 'Completed' && row.status !== 'Reviewed').length : (metricValue(overview, 'plansDueForReview', 'plans_due_for_review') ?? 0),
      openEscalations: sortedRecords.length > 0 ? byType(RECORD_TYPE.RISK_ASSESSMENT).filter((row) => row.status === 'High' || row.status === 'Severe').length : (metricValue(overview, 'openEscalations', 'open_escalations') ?? 0),
      medicationReviewsDue: sortedRecords.length > 0 ? byType(RECORD_TYPE.MEDICATION_REVIEW).filter((row) => row.status === 'Due').length : (metricValue(overview, 'medicationReviewsDue', 'medication_reviews_due') ?? 0),
      openReferrals: sortedRecords.length > 0 ? byType(RECORD_TYPE.REFERRAL).filter((row) => row.status !== 'Closed').length : (metricValue(overview, 'openReferrals', 'open_referrals') ?? 0),
      reportsSubmitted: reports.length > 0 ? reports.length : (metricValue(overview, 'reportsSubmitted', 'reports_submitted') ?? 0),
    };
  }, [overview, reports, sortedRecords]);

  const alerts = useMemo(() => {
    if (overview?.alerts?.length) return overview.alerts;
    const derived: string[] = [];
    if (stats.openEscalations > 0) derived.push(`${stats.openEscalations} high / severe risk record(s) requiring direct review.`);
    if (stats.reviewsDue > 0) derived.push(`${stats.reviewsDue} clinical review(s) scheduled and due.`);
    if (stats.medicationReviewsDue > 0) derived.push(`${stats.medicationReviewsDue} medication review(s) due.`);
    if (stats.plansDueForReview > 0) derived.push(`${stats.plansDueForReview} treatment plan(s) due for review.`);
    return derived.length ? derived : ['No clinical escalations at this time.'];
  }, [overview?.alerts, stats]);

  const recent = overview?.recent?.length ? overview.recent : sortedRecords.slice(0, 8);

  const historyRows = (type: string) =>
    recordsOf(type).map((record) => [
      formatDate(record.occurredAt),
      asText(record.data?.patient) || '—',
      asText(record.title) || record.recordType,
      <StatusPill key="status" status={record.status || '—'} />,
    ]);

  const submitAssessment = () =>
    withBusy('assessment', async () => {
      if (!assessment.patientId) throw new Error('Select the patient this assessment belongs to before saving.');
      if (!assessment.assessedAt) throw new Error('Assessment date and time are required.');
      if (!assessment.presentingComplaint.trim()) throw new Error('Presenting complaint and history is required.');
      if (!assessment.plan.trim()) throw new Error('Plan, advice and follow-up is required.');
      setFiledNote('');
      const formData = {
        patient: assessment.patient,
        assessedAt: toIso(assessment.assessedAt),
        assessmentType: assessment.assessmentType,
        referralSource: assessment.referralSource,
        presentingComplaint: assessment.presentingComplaint,
        history: assessment.history,
        medicationAllergies: assessment.medicationAllergies,
        medicationVerified: assessment.medicationVerified,
        substanceUse: assessment.substanceUse,
        physicalFindings: assessment.physicalFindings,
        riskSummary: assessment.riskSummary,
        capacity: assessment.capacity,
        formulation: assessment.formulation,
        plan: assessment.plan,
        signature: assessment.signature,
        mentalState: { ...mse },
      };
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.ASSESSMENT,
        title: `${assessment.assessmentType} — ${assessment.patient}`,
        status: assessment.status,
        occurredAt: toIso(assessment.assessedAt),
        data: { ...assessment, mentalStateExamination: mse },
      });
      // Also file the assessment as a clinical form so it appears under Forms in the
      // patient dashboard. A failure here must not lose the workforce record above.
      let filingWarning = '';
      try {
        const response = await fetch(`${apiUrl}/clinical-forms`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ patientId: assessment.patientId, formType: 'PSYCHIATRIC_ASSESSMENT', formData }),
        });
        if (!response.ok) throw new Error(await responseError(response));
        setFiledNote('Filed to the patient record — visible under Forms in the patient dashboard.');
      } catch (error) {
        filingWarning = `The assessment was recorded in the clinical record, but it could not be filed to the patient record: ${errorMessage(error)}`;
      }
      setAssessment(initialAssessment());
      setMse(initialMse());
      await reload();
      if (filingWarning) {
        setWarnings((prev) => ({ ...prev, assessment: filingWarning }));
        return '';
      }
      return 'Assessment saved and filed to the patient record.';
    }, 'Psychiatric assessment saved to the clinical record.');

  const submitDiagnosis = () =>
    withBusy('diagnosis', async () => {
      if (!diagnosis.patient) throw new Error('Patient is required.');
      if (!diagnosis.dateEstablished) throw new Error('Date established / reviewed is required.');
      if (!diagnosis.primaryDiagnosis.trim()) throw new Error('Primary diagnosis / clinical impression is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.DIAGNOSIS,
        title: `${diagnosis.primaryDiagnosis.trim()} — ${diagnosis.patient}`,
        status: diagnosis.status,
        occurredAt: toIso(diagnosis.dateEstablished),
        dueAt: diagnosis.reviewDate ? toIso(diagnosis.reviewDate) : undefined,
        data: { ...diagnosis },
      });
      setDiagnosis(initialDiagnosis());
      await reload();
    }, 'Diagnosis and formulation record saved.');

  const submitTreatment = () =>
    withBusy('treatment', async () => {
      if (!treatment.patient) throw new Error('Patient is required.');
      if (!treatment.planDate) throw new Error('Plan date is required.');
      if (!treatment.goals.trim()) throw new Error('Clinical goals and intended outcomes are required.');
      const allocated = planActions.filter((row) => row.action.trim().length > 0);
      if (allocated.length === 0) throw new Error('Allocate at least one action with a role, action, due date and review.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.TREATMENT_PLAN,
        title: `Treatment plan — ${treatment.patient}`,
        status: treatment.status,
        occurredAt: toIso(treatment.planDate),
        dueAt: treatment.nextReview ? toIso(treatment.nextReview) : undefined,
        data: { ...treatment, allocatedActions: allocated },
      });
      setTreatment(initialTreatment());
      setPlanActions(initialPlanActions());
      await reload();
    }, 'Clinical treatment plan saved.');

  const submitPrescription = () =>
    withBusy('prescription', async () => {
      if (!prescription.patient) throw new Error('Patient is required.');
      if (!prescription.orderDate) throw new Error('Order date is required.');
      if (!prescription.medication.trim()) throw new Error('Medication name is required.');
      if (!prescription.dose.trim()) throw new Error('Dose is required.');
      if (!prescription.frequency.trim()) throw new Error('Frequency is required.');
      if (!prescription.route) throw new Error('Route is required.');
      if (!prescription.prescriber.trim()) throw new Error('Prescriber authentication is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.PRESCRIPTION,
        title: `${prescription.medication.trim()} — ${prescription.dose.trim()} ${prescription.frequency.trim()}`,
        status: prescription.status,
        occurredAt: toIso(prescription.orderDate),
        data: { ...prescription },
      });
      setPrescription(initialPrescription());
      await reload();
    }, 'Prescription record saved as an authorised order.');

  const submitMedReview = () =>
    withBusy('medReview', async () => {
      if (!medReview.patient) throw new Error('Patient is required.');
      if (!medReview.reviewDate) throw new Error('Review date and time is required.');
      if (!medReview.medication.trim()) throw new Error('Medication reviewed is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.MEDICATION_REVIEW,
        title: `Medication review — ${medReview.medication.trim()}`,
        status: medReview.status,
        occurredAt: toIso(medReview.reviewDate),
        data: { ...medReview, checklist: { ...checklist } },
      });
      setMedReview(initialMedReview());
      setChecklist(initialChecklist());
      await reload();
    }, 'Medication review saved.');

  const submitRisk = () =>
    withBusy('risk', async () => {
      if (!risk.patient) throw new Error('Patient is required.');
      if (!risk.assessedAt) throw new Error('Assessment date and time is required.');
      if (riskDomains.length === 0) throw new Error('Select at least one risk domain considered.');
      if (!risk.mitigation.trim()) throw new Error('Current mitigation and safety plan is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.RISK_ASSESSMENT,
        title: `Risk assessment (${risk.level}) — ${risk.patient}`,
        status: risk.level,
        occurredAt: toIso(risk.assessedAt),
        dueAt: risk.nextReview ? toIso(risk.nextReview) : undefined,
        data: { ...risk, domains: [...riskDomains] },
      });
      setRisk(initialRisk());
      setRiskDomains([PSYCHIATRIST.riskDomains[0]]);
      await reload();
    }, 'Risk and safety record saved.');

  const submitReview = () =>
    withBusy('review', async () => {
      if (!review.patient) throw new Error('Patient is required.');
      if (!review.reviewDate) throw new Error('Review date and time is required.');
      if (!review.participants.trim()) throw new Error('Participants / who attends is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.CLINICAL_REVIEW,
        title: `${review.reviewType} — ${review.patient}`,
        status: review.status,
        occurredAt: toIso(review.reviewDate),
        data: { ...review },
      });
      setReview(initialReview());
      await reload();
    }, 'Clinical review saved.');

  const submitReferral = () =>
    withBusy('referral', async () => {
      if (!referral.patient) throw new Error('Patient is required.');
      if (!referral.referralDate) throw new Error('Referral date is required.');
      if (!referral.destination.trim()) throw new Error('Referral destination is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.REFERRAL,
        title: `${referral.referralType} — ${referral.destination.trim()}`,
        status: referral.status,
        occurredAt: toIso(referral.referralDate),
        dueAt: referral.dueDate ? toIso(referral.dueDate) : undefined,
        data: { ...referral },
      });
      setReferral(initialReferral());
      await reload();
    }, 'Referral / consultation saved.');

  const submitDischarge = () =>
    withBusy('discharge', async () => {
      if (!discharge.patient) throw new Error('Patient is required.');
      if (!discharge.rationale.trim()) throw new Error('Clinical status and discharge rationale is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.DISCHARGE_PLAN,
        title: `Discharge & aftercare — ${discharge.patient}`,
        status: discharge.status,
        occurredAt: discharge.dischargeDate ? toIso(discharge.dischargeDate) : new Date().toISOString(),
        data: { ...discharge },
      });
      setDischarge(initialDischarge());
      await reload();
    }, 'Discharge and aftercare plan saved.');

  const submitGovernance = () =>
    withBusy('governance', async () => {
      if (!governance.date) throw new Error('Date is required.');
      if (!governance.finding.trim()) throw new Error('Finding / issue identified is required.');
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        recordType: RECORD_TYPE.GOVERNANCE,
        title: `${governance.workstream} — ${governance.finding.trim().slice(0, 60)}`,
        status: governance.status,
        occurredAt: toIso(governance.date),
        dueAt: governance.dueDate ? toIso(governance.dueDate) : undefined,
        data: { ...governance },
      });
      setGovernance(initialGovernance());
      await reload();
    }, 'Governance action saved.');

  const submitWorkReport = () =>
    withBusy('report', async () => {
      if (!report.summary.trim()) throw new Error('Work summary is required.');
      await workforceApi.submitReport(apiUrl, token, {
        domain: 'PSYCHIATRIST',
        reportType: report.reportType,
        periodStart: report.periodStart || undefined,
        periodEnd: report.periodEnd || undefined,
        summary: report.summary.trim(),
        challenges: report.challenges.trim() || undefined,
        nextSteps: report.nextSteps.trim() || undefined,
        notes: report.notes.trim() || undefined,
      });
      setReport(initialReport());
      const refreshed = await workforceApi.reports(apiUrl, token, 'PSYCHIATRIST');
      setReports(refreshed || []);
    }, 'Work report submitted to the Director / Facility Manager.');

  const toggleRiskDomain = (domain: string) =>
    setRiskDomains((prev) => (prev.includes(domain) ? prev.filter((item) => item !== domain) : [...prev, domain]));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-foreground">Consultant Psychiatrist & Clinical Services</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            {isManagement
              ? 'Director / Facility Manager review posture — clinical oversight, records and submitted work reports.'
              : 'Psychiatric assessment, diagnosis, treatment planning, prescribing records, risk management and clinical governance.'}
          </p>
        </div>
        <button type="button" onClick={() => void reload()} disabled={loading} className={secondaryButton}>
          {loading ? 'Loading…' : 'Refresh records'}
        </button>
      </div>

      <Feedback error={loadError} />

      <Tabs tabs={tabsFor(isManagement)} active={active} onChange={(value) => setActive(value as Tab)} />

      {active === 'Dashboard' && (
        <div className="space-y-5">
          <Panel title="Clinical Services Dashboard" subtitle="A consolidated view of clinical activity, reviews, escalations and service quality.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Active patients" value={stats.activePatients} />
              <StatCard label="Assessments recorded" value={stats.assessmentsRecorded} />
              <StatCard label="Clinical reviews due" value={stats.reviewsDue} />
              <StatCard label="Open escalations" value={stats.openEscalations} />
              <StatCard label="Plans due for review" value={stats.plansDueForReview} />
              <StatCard label="Medication reviews due" value={stats.medicationReviewsDue} />
              <StatCard label="Open referrals" value={stats.openReferrals} />
              <StatCard label="Work reports submitted" value={stats.reportsSubmitted} />
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Clinical priorities" subtitle="Escalations and items needing consultant attention.">
              <ul className="divide-y divide-border rounded-xl border border-border">
                {alerts.map((alert, index) => (
                  <li key={`${alert}-${index}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <p className="min-w-0 text-xs text-foreground">{alert}</p>
                    <StatusPill status="Prompt attention" />
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Clinical team overview" subtitle="Multidisciplinary responsibilities across the clinical service.">
              <ul className="divide-y divide-border rounded-xl border border-border">
                {CLINICAL_TEAM.map((member) => (
                  <li key={member.role} className="px-3 py-2">
                    <p className="text-xs font-semibold text-foreground">{member.role}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{member.detail}</p>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <Panel title="Recent clinical records" subtitle="Newest activity across assessments, reviews, prescriptions and governance.">
            {recent.length === 0 ? (
              <EmptyState>No clinical activity has been recorded yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {recent.map((record, index) => (
                  <li key={`${record.id || index}-${record.recordType}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">{asText(record.title) || record.recordType}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {record.recordType} · {formatDate(record.occurredAt)}
                        {record.data?.patient ? ` · ${asText(record.data.patient)}` : ''}
                      </p>
                    </div>
                    <StatusPill status={record.status || '—'} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {isManagement && (
            <Panel title="Clinical records review" subtitle="All consultant psychiatrist records, read-only for management review.">
              <RecordsTable
                headers={['Date', 'Type', 'Patient', 'Record', 'Status']}
                empty="No clinical records have been recorded yet."
                rows={sortedRecords.map((record) => [
                  formatDate(record.occurredAt),
                  record.recordType,
                  asText(record.data?.patient) || '—',
                  asText(record.title) || '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                ])}
              />
            </Panel>
          )}

          <Notice>
            This is a management and clinical documentation prototype. Urgent clinical situations must be managed through direct
            assessment and Calyvia&rsquo;s approved emergency procedures, not by relying on a dashboard alert.
          </Notice>
        </div>
      )}

      {active === 'Psychiatric Assessment' && !isManagement && (
        <div className="space-y-5">
          <Panel title="Psychiatric Assessment" subtitle="Structured assessment and documentation by the authorised consultant psychiatrist.">
            <form onSubmit={(event) => { event.preventDefault(); void submitAssessment(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={assessment.patientId}
                  onChange={(patientId, patient) => setAssessment((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Assessment date & time" required type="datetime-local" value={assessment.assessedAt} onChange={bind(setAssessment, 'assessedAt')} />
                <SelectField label="Assessment type" value={assessment.assessmentType} options={ASSESSMENT_TYPES} onChange={bind(setAssessment, 'assessmentType')} />
                <SelectField label="History / referral source (self / family / clinician / facility)" value={assessment.referralSource} options={PSYCHIATRIST.referralSources} onChange={bind(setAssessment, 'referralSource')} />
                <TextAreaField label="Presenting complaint and history" required value={assessment.presentingComplaint} onChange={bind(setAssessment, 'presentingComplaint')} />
                <TextAreaField label="Relevant psychiatric and medical history" value={assessment.history} onChange={bind(setAssessment, 'history')} />
                <TextAreaField label="Medication history and allergies" placeholder="Verify current medication and allergy record" value={assessment.medicationAllergies} onChange={bind(setAssessment, 'medicationAllergies')} />
                <SelectField label="Current medication & allergy record" value={assessment.medicationVerified} options={MEDICATION_RECORD_STATES} onChange={bind(setAssessment, 'medicationVerified')} />
                <TextAreaField label="Substance use / behavioural history" value={assessment.substanceUse} onChange={bind(setAssessment, 'substanceUse')} />
                <TextAreaField label="Physical health findings / investigations (objective findings)" value={assessment.physicalFindings} onChange={bind(setAssessment, 'physicalFindings')} />
                <Field label="Mental state examination" full>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {PSYCHIATRIST.examinationAreas.map((area) => (
                      <label key={area} className="block">
                        <span className="mb-1 block text-[11px] text-muted-foreground">{area}</span>
                        <input className={inputClass} placeholder="Document relevant objective findings" value={mse[area]} onChange={(event) => setMse((prev) => ({ ...prev, [area]: event.target.value }))} />
                      </label>
                    ))}
                  </div>
                </Field>
                <TextAreaField label="Risk assessment summary" value={assessment.riskSummary} onChange={bind(setAssessment, 'riskSummary')} />
                <TextAreaField label="Capacity, consent and safeguarding considerations" value={assessment.capacity} onChange={bind(setAssessment, 'capacity')} />
                <TextAreaField label="Clinical impression and reasoning (formulation)" full value={assessment.formulation} onChange={bind(setAssessment, 'formulation')} />
                <TextAreaField label="Plan, advice and follow-up" required full value={assessment.plan} onChange={bind(setAssessment, 'plan')} />
                <InputField label="Consultant authentication / signature reference" full placeholder="Authenticated clinician account / digital signature" value={assessment.signature} onChange={bind(setAssessment, 'signature')} />
                <SelectField label="Assessment status" value={assessment.status} options={STATUS.ASSESSMENT} onChange={bind(setAssessment, 'status')} />
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.assessment)}>
                  {busy.assessment ? 'Saving…' : 'Save psychiatric assessment'}
                </button>
              </div>
              <Feedback error={errors.assessment} notice={notices.assessment} warning={warnings.assessment} />
              {filedNote && (
                <p aria-live="polite" className="mt-2 text-[11px] text-muted-foreground">{filedNote}</p>
              )}
            </form>
          </Panel>

          <Panel title="Assessment history" subtitle="All psychiatric assessments recorded by the consultant.">
            <RecordsTable headers={['Date', 'Patient', 'Record', 'Status']} empty="No psychiatric assessments have been recorded." rows={historyRows(RECORD_TYPE.ASSESSMENT)} />
          </Panel>
        </div>
      )}

      {active === 'Diagnosis & Formulation' && !isManagement && (
        <div className="space-y-5">
          <Panel title="Diagnosis & Formulation" subtitle="Maintain a clinician-authored diagnostic record, differential considerations and review history.">
            <form onSubmit={(event) => { event.preventDefault(); void submitDiagnosis(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={diagnosis.patientId}
                  onChange={(patientId, patient) => setDiagnosis((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Date established / reviewed" required type="date" value={diagnosis.dateEstablished} onChange={bind(setDiagnosis, 'dateEstablished')} />
                <InputField label="Primary diagnosis / clinical impression" required placeholder="Clinician-entered diagnosis" value={diagnosis.primaryDiagnosis} onChange={bind(setDiagnosis, 'primaryDiagnosis')} />
                <InputField label="Classification system / code (ICD-10 / ICD-11)" placeholder="e.g. ICD-10 / ICD-11 code, if applicable" value={diagnosis.classification} onChange={bind(setDiagnosis, 'classification')} />
                <TextAreaField label="Differential diagnoses / diagnostic considerations" full value={diagnosis.differential} onChange={bind(setDiagnosis, 'differential')} />
                <TextAreaField label="Clinical formulation and supporting evidence" full value={diagnosis.formulation} onChange={bind(setDiagnosis, 'formulation')} />
                <TextAreaField label="Comorbidities / relevant conditions" full value={diagnosis.comorbidities} onChange={bind(setDiagnosis, 'comorbidities')} />
                <SelectField label="Diagnostic confidence" value={diagnosis.confidence} options={DIAGNOSIS_CONFIDENCE} onChange={bind(setDiagnosis, 'confidence')} />
                <SelectField label="Status" value={diagnosis.status} options={STATUS.DIAGNOSIS} onChange={bind(setDiagnosis, 'status')} />
                <InputField label="Review date" type="date" value={diagnosis.reviewDate} onChange={bind(setDiagnosis, 'reviewDate')} />
              </div>
              <p className="mt-3 text-[11px] text-muted-foreground">
                Diagnosis status &ldquo;Confirmed&rdquo; is applied by the Director / Facility Manager during management review.
              </p>
              <div className="mt-2 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.diagnosis)}>
                  {busy.diagnosis ? 'Saving…' : 'Save diagnosis record'}
                </button>
              </div>
              <Feedback error={errors.diagnosis} notice={notices.diagnosis} />
            </form>
          </Panel>

          <Panel title="Diagnosis history" subtitle="Clinician-authored diagnostic records and review dates.">
            <RecordsTable headers={['Date', 'Patient', 'Record', 'Status']} empty="No diagnosis records have been recorded." rows={historyRows(RECORD_TYPE.DIAGNOSIS)} />
          </Panel>
        </div>
      )}

      {active === 'Treatment Plan' && !isManagement && (
        <div className="space-y-5">
          <Panel title="Clinical Treatment Plan" subtitle="Set clinical goals, interventions, responsibilities and review dates.">
            <form onSubmit={(event) => { event.preventDefault(); void submitTreatment(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={treatment.patientId}
                  onChange={(patientId, patient) => setTreatment((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Plan date" required type="date" value={treatment.planDate} onChange={bind(setTreatment, 'planDate')} />
                <Field label="Lead clinician">
                  <input className={inputClass} value={treatment.leadClinician} readOnly />
                </Field>
                <InputField label="Next multidisciplinary review" type="date" value={treatment.nextReview} onChange={bind(setTreatment, 'nextReview')} />
                <TextAreaField label="Clinical goals and intended outcomes" required full value={treatment.goals} onChange={bind(setTreatment, 'goals')} />
                <TextAreaField label="Medical / psychiatric interventions and monitoring" full value={treatment.medical} onChange={bind(setTreatment, 'medical')} />
                <TextAreaField label="Psychological / counselling interventions" full value={treatment.psychological} onChange={bind(setTreatment, 'psychological')} />
                <TextAreaField label="Nursing interventions and observation requirements" full value={treatment.nursing} onChange={bind(setTreatment, 'nursing')} />
                <TextAreaField label="Family involvement, consent and support plan" full value={treatment.family} onChange={bind(setTreatment, 'family')} />
                <SelectField label="Patient / guardian involvement" value={treatment.involvement} options={PLAN_INVOLVEMENT} onChange={bind(setTreatment, 'involvement')} />
                <SelectField label="Plan status" value={treatment.status} options={STATUS.TREATMENT_PLAN} onChange={bind(setTreatment, 'status')} />
              </div>

              <div className="mt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-foreground">Responsible team members and allocated actions</h3>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">Specify role, action, due date and review.</p>
                  </div>
                  <button type="button" className={secondaryButton} onClick={() => setPlanActions((prev) => [...prev, { role: PSYCHIATRIST.planRoles[0], action: '', dueDate: '', reviewDate: '' }])}>
                    Add action
                  </button>
                </div>
                <div className="space-y-2">
                  {planActions.map((row, index) => (
                    <div key={index} className="grid gap-2 md:grid-cols-[1fr_2fr_1fr_1fr_auto]">
                      <select className={inputClass} value={row.role} onChange={(event) => setPlanActions((prev) => prev.map((item, i) => (i === index ? { ...item, role: event.target.value } : item)))}>
                        {PSYCHIATRIST.planRoles.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                      <input className={inputClass} placeholder="Action" value={row.action} onChange={(event) => setPlanActions((prev) => prev.map((item, i) => (i === index ? { ...item, action: event.target.value } : item)))} />
                      <input type="date" className={inputClass} value={row.dueDate} onChange={(event) => setPlanActions((prev) => prev.map((item, i) => (i === index ? { ...item, dueDate: event.target.value } : item)))} />
                      <input type="date" className={inputClass} value={row.reviewDate} onChange={(event) => setPlanActions((prev) => prev.map((item, i) => (i === index ? { ...item, reviewDate: event.target.value } : item)))} />
                      <button type="button" className={secondaryButton} disabled={planActions.length <= 1} onClick={() => setPlanActions((prev) => prev.filter((_, i) => i !== index))}>
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.treatment)}>
                  {busy.treatment ? 'Saving…' : 'Save clinical treatment plan'}
                </button>
              </div>
              <Feedback error={errors.treatment} notice={notices.treatment} />
            </form>
          </Panel>

          <Panel title="Treatment plan history" subtitle="Clinical plans, allocated actions and review dates.">
            <RecordsTable headers={['Date', 'Patient', 'Record', 'Status']} empty="No treatment plans have been recorded." rows={historyRows(RECORD_TYPE.TREATMENT_PLAN)} />
          </Panel>
        </div>
      )}

      {active === 'Prescriptions & Medication Review' && !isManagement && (
        <div className="space-y-5">
          <Notice>
            This prototype does not provide medication recommendations or validate doses. In production, prescribing must be
            restricted to appropriately licensed and authorised prescribers, with allergy checks, interaction checks, order
            status, amendment history and pharmacy / nursing visibility.
          </Notice>

          <Panel title="Prescriptions & Medication Review" subtitle="Create or review medication orders through an authenticated prescriber workflow.">
            <form onSubmit={(event) => { event.preventDefault(); void submitPrescription(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={prescription.patientId}
                  onChange={(patientId, patient) => setPrescription((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Order date" required type="datetime-local" value={prescription.orderDate} onChange={bind(setPrescription, 'orderDate')} />
                <InputField label="Medication name" required placeholder="Prescriber enters medication" value={prescription.medication} onChange={bind(setPrescription, 'medication')} />
                <InputField label="Strength / formulation" placeholder="As clinically prescribed" value={prescription.strength} onChange={bind(setPrescription, 'strength')} />
                <InputField label="Dose" required placeholder="Prescriber-entered instruction" value={prescription.dose} onChange={bind(setPrescription, 'dose')} />
                <InputField label="Frequency" required placeholder="Prescriber-entered instruction" value={prescription.frequency} onChange={bind(setPrescription, 'frequency')} />
                <SelectField label="Route" required value={prescription.route} options={PSYCHIATRIST.medicationRoutes} empty="Select route" onChange={bind(setPrescription, 'route')} />
                <InputField label="Duration / review date" placeholder="As prescribed" value={prescription.duration} onChange={bind(setPrescription, 'duration')} />
                <InputField label="Quantity / repeats" placeholder="As authorised" value={prescription.quantity} onChange={bind(setPrescription, 'quantity')} />
                <SelectField label="Allergy check" value={prescription.allergyCheck} options={MEDICATION_RECORD_STATES} onChange={bind(setPrescription, 'allergyCheck')} />
                <SelectField label="Order status" value={prescription.status} options={STATUS.PRESCRIPTION} onChange={bind(setPrescription, 'status')} />
                <TextAreaField label="Indication, monitoring and special instructions" full value={prescription.instructions} onChange={bind(setPrescription, 'instructions')} />
                <InputField label="Prescriber authentication" required full placeholder="Authenticated prescriber identity / signature" value={prescription.prescriber} onChange={bind(setPrescription, 'prescriber')} />
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.prescription)}>
                  {busy.prescription ? 'Saving…' : 'Save prescription record'}
                </button>
              </div>
              <Feedback error={errors.prescription} notice={notices.prescription} />
            </form>
          </Panel>

          <Panel title="Medication review checklist" subtitle="Confirm current list, indication, effectiveness, adverse effects, adherence, allergies, interactions, monitoring needs and patient understanding. Record any changes as a new authorised order with full history.">
            <form onSubmit={(event) => { event.preventDefault(); void submitMedReview(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={medReview.patientId}
                  onChange={(patientId, patient) => setMedReview((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Review date & time" required type="datetime-local" value={medReview.reviewDate} onChange={bind(setMedReview, 'reviewDate')} />
                <InputField label="Medication reviewed" required placeholder="Medication name / list reviewed" value={medReview.medication} onChange={bind(setMedReview, 'medication')} />
                <SelectField label="Review status" value={medReview.status} options={STATUS.MEDICATION_REVIEW} onChange={bind(setMedReview, 'status')} />
              </div>
              <div className="mt-4">
                <p className="mb-2 text-xs font-medium text-foreground">Review checklist</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {PSYCHIATRIST.reviewChecklist.map((item) => (
                    <label key={item} className="flex items-center gap-2 rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground">
                      <input type="checkbox" checked={Boolean(checklist[item])} onChange={(event) => setChecklist((prev) => ({ ...prev, [item]: event.target.checked }))} />
                      {item}
                    </label>
                  ))}
                </div>
              </div>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <TextAreaField label="Effectiveness, adverse effects and adherence findings" value={medReview.findings} onChange={bind(setMedReview, 'findings')} />
                <TextAreaField label="Changes made (record as a new authorised order)" value={medReview.changes} onChange={bind(setMedReview, 'changes')} />
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.medReview)}>
                  {busy.medReview ? 'Saving…' : 'Save medication review'}
                </button>
              </div>
              <Feedback error={errors.medReview} notice={notices.medReview} />
            </form>
          </Panel>

          <Panel title="Prescribing history" subtitle="Authorised medication orders and medication reviews.">
            <RecordsTable
              headers={['Date', 'Patient', 'Record', 'Status']}
              empty="No prescriptions or medication reviews have been recorded."
              rows={[...recordsOf(RECORD_TYPE.PRESCRIPTION), ...recordsOf(RECORD_TYPE.MEDICATION_REVIEW)]
                .sort((a, b) => (Date.parse(b.occurredAt) || 0) - (Date.parse(a.occurredAt) || 0))
                .map((record) => [
                  formatDate(record.occurredAt),
                  asText(record.data?.patient) || '—',
                  asText(record.title) || record.recordType,
                  <StatusPill key="status" status={record.status || '—'} />,
                ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Risk & Safety' && !isManagement && (
        <div className="space-y-5">
          <Notice>
            Risk assessment is an ongoing clinical process. Do not use a simple score or this form alone to determine
            observation levels, leave, discharge or restrictions. Follow applicable law, professional standards and facility policy.
          </Notice>

          <Panel title="Risk & Safety Management" subtitle="Document clinical risk formulation, safety measures and review responsibility.">
            <form onSubmit={(event) => { event.preventDefault(); void submitRisk(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={risk.patientId}
                  onChange={(patientId, patient) => setRisk((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Assessment date & time" required type="datetime-local" value={risk.assessedAt} onChange={bind(setRisk, 'assessedAt')} />
                <SelectField label="Clinical urgency" value={risk.urgency} options={RISK_URGENCY} onChange={bind(setRisk, 'urgency')} />
                <SelectField label="Risk level" value={risk.level} options={PSYCHIATRIST.riskLevels} onChange={bind(setRisk, 'level')} />
                <Field label="Risk domains considered" full>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {PSYCHIATRIST.riskDomains.map((domain) => (
                      <label key={domain} className="flex items-center gap-2 rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground">
                        <input type="checkbox" checked={riskDomains.includes(domain)} onChange={() => toggleRiskDomain(domain)} />
                        {domain}
                      </label>
                    ))}
                  </div>
                </Field>
                <TextAreaField label="Risk formulation, context and protective factors" full value={risk.formulation} onChange={bind(setRisk, 'formulation')} />
                <TextAreaField label="Current mitigation and individualised safety plan" required full placeholder="Document the authorised plan, rationale, start / review times and responsible team" value={risk.mitigation} onChange={bind(setRisk, 'mitigation')} />
                <TextAreaField label="Observation / monitoring direction (reference authorised order)" full value={risk.observation} onChange={bind(setRisk, 'observation')} />
                <InputField label="Responsible clinician" placeholder="Name / role" value={risk.responsible} onChange={bind(setRisk, 'responsible')} />
                <InputField label="Next review date & time" type="datetime-local" value={risk.nextReview} onChange={bind(setRisk, 'nextReview')} />
                <TextAreaField label="Escalation and communication record" full value={risk.escalation} onChange={bind(setRisk, 'escalation')} />
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.risk)}>
                  {busy.risk ? 'Saving…' : 'Save risk record'}
                </button>
              </div>
              <Feedback error={errors.risk} notice={notices.risk} />
            </form>
          </Panel>

          <Panel title="Risk record history" subtitle="Risk formulations, mitigation and review dates.">
            <RecordsTable headers={['Date', 'Patient', 'Record', 'Status']} empty="No risk assessments have been recorded." rows={historyRows(RECORD_TYPE.RISK_ASSESSMENT)} />
          </Panel>
        </div>
      )}

      {active === 'Reviews & Referrals & Discharge' && !isManagement && (
        <div className="space-y-5">
          <Panel title="Clinical Reviews" subtitle="Schedule and document consultant reviews and multidisciplinary case conferences.">
            <form onSubmit={(event) => { event.preventDefault(); void submitReview(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={review.patientId}
                  onChange={(patientId, patient) => setReview((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Review date & time" required type="datetime-local" value={review.reviewDate} onChange={bind(setReview, 'reviewDate')} />
                <SelectField label="Review type" value={review.reviewType} options={REVIEW_TYPES} onChange={bind(setReview, 'reviewType')} />
                <InputField label="Participants / who attends" required placeholder="Doctor, nurse, counsellor, patient / family as appropriate" value={review.participants} onChange={bind(setReview, 'participants')} />
                <TextAreaField label="Clinical progress since last review" full value={review.progress} onChange={bind(setReview, 'progress')} />
                <TextAreaField label="Response to treatment / concerns" full value={review.response} onChange={bind(setReview, 'response')} />
                <TextAreaField label="Decisions and updated clinical direction" full value={review.decisions} onChange={bind(setReview, 'decisions')} />
                <TextAreaField label="Actions, responsible persons and due dates" full value={review.actions} onChange={bind(setReview, 'actions')} />
                <SelectField label="Review status" value={review.status} options={STATUS.CLINICAL_REVIEW} onChange={bind(setReview, 'status')} />
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.review)}>
                  {busy.review ? 'Saving…' : 'Save clinical review'}
                </button>
              </div>
              <Feedback error={errors.review} notice={notices.review} />
            </form>
          </Panel>

          <Panel title="Referrals & Consultations" subtitle="Record specialist referrals, investigations and communication with external providers.">
            <form onSubmit={(event) => { event.preventDefault(); void submitReferral(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={referral.patientId}
                  onChange={(patientId, patient) => setReferral((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Referral date" required type="date" value={referral.referralDate} onChange={bind(setReferral, 'referralDate')} />
                <InputField label="Referral destination" required placeholder="Hospital / specialist / service" value={referral.destination} onChange={bind(setReferral, 'destination')} />
                <SelectField label="Referral type" value={referral.referralType} options={PSYCHIATRIST.referralTypes} onChange={bind(setReferral, 'referralType')} />
                <SelectField label="Referral urgency" value={referral.urgency} options={REFERRAL_URGENCY} onChange={bind(setReferral, 'urgency')} />
                <SelectField label="Referral status" value={referral.status} options={STATUS.REFERRAL} onChange={bind(setReferral, 'status')} />
                <TextAreaField label="Clinical reason and relevant summary" full value={referral.reason} onChange={bind(setReferral, 'reason')} />
                <TextAreaField label="Information shared / consent or lawful basis" full value={referral.informationShared} onChange={bind(setReferral, 'informationShared')} />
                <SelectField label="Appointment / response status" value={referral.appointmentStatus} options={APPOINTMENT_STATUSES} onChange={bind(setReferral, 'appointmentStatus')} />
                <Field label="Follow-up owner (responsible person) and due date">
                  <div className="grid grid-cols-2 gap-2">
                    <input className={inputClass} placeholder="Responsible person" value={referral.owner} onChange={(event) => setReferral((prev) => ({ ...prev, owner: event.target.value }))} />
                    <input type="date" className={inputClass} value={referral.dueDate} onChange={(event) => setReferral((prev) => ({ ...prev, dueDate: event.target.value }))} />
                  </div>
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.referral)}>
                  {busy.referral ? 'Saving…' : 'Save referral / consultation'}
                </button>
              </div>
              <Feedback error={errors.referral} notice={notices.referral} />
            </form>
          </Panel>

          <Notice>
            Discharge decisions must follow an individual clinical assessment, applicable legal requirements, patient rights
            and Calyvia&rsquo;s approved discharge policy. This form does not determine clinical suitability for discharge.
          </Notice>

          <Panel title="Discharge & Aftercare" subtitle="Consultant-led clinical discharge decision and coordinated continuity plan.">
            <form onSubmit={(event) => { event.preventDefault(); void submitDischarge(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <PatientPicker
                  token={token}
                  apiUrl={apiUrl}
                  value={discharge.patientId}
                  onChange={(patientId, patient) => setDischarge((prev) => ({ ...prev, patientId, patient: patientDisplayName(patient) }))}
                  label="Patient"
                  placeholder="Search name, ID or phone…"
                  emptyLabel="Select the patient"
                />
                <InputField label="Proposed / actual discharge date" type="date" value={discharge.dischargeDate} onChange={bind(setDischarge, 'dischargeDate')} />
                <SelectField label="Discharge status" value={discharge.status} options={STATUS.DISCHARGE_PLAN} onChange={bind(setDischarge, 'status')} />
                <SelectField label="Destination / onward care provider" value={discharge.destination} options={PSYCHIATRIST.dischargeDestinations} onChange={bind(setDischarge, 'destination')} />
                <InputField label="Onward care provider / notes" placeholder="Home / referral facility / other" value={discharge.provider} onChange={bind(setDischarge, 'provider')} />
                <TextAreaField label="Clinical status and discharge rationale" required full value={discharge.rationale} onChange={bind(setDischarge, 'rationale')} />
                <TextAreaField label="Medication reconciliation and authorised discharge medication instructions" full value={discharge.medication} onChange={bind(setDischarge, 'medication')} />
                <TextAreaField label="Follow-up appointments and referrals" full value={discharge.followUp} onChange={bind(setDischarge, 'followUp')} />
                <TextAreaField label="Relapse prevention, safety and crisis plan" full value={discharge.crisisPlan} onChange={bind(setDischarge, 'crisisPlan')} />
                <TextAreaField label="Family / caregiver involvement and consent" full value={discharge.family} onChange={bind(setDischarge, 'family')} />
                <TextAreaField label="Handover to community / aftercare team" full value={discharge.handover} onChange={bind(setDischarge, 'handover')} />
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.discharge)}>
                  {busy.discharge ? 'Saving…' : 'Save discharge & aftercare plan'}
                </button>
              </div>
              <Feedback error={errors.discharge} notice={notices.discharge} />
            </form>
          </Panel>

          <Panel title="Review, referral and discharge history" subtitle="Continuity of care records across reviews, referrals and discharge plans.">
            <RecordsTable
              headers={['Date', 'Type', 'Patient', 'Record', 'Status']}
              empty="No reviews, referrals or discharge plans have been recorded."
              rows={[...recordsOf(RECORD_TYPE.CLINICAL_REVIEW), ...recordsOf(RECORD_TYPE.REFERRAL), ...recordsOf(RECORD_TYPE.DISCHARGE_PLAN)]
                .sort((a, b) => (Date.parse(b.occurredAt) || 0) - (Date.parse(a.occurredAt) || 0))
                .map((record) => [
                  formatDate(record.occurredAt),
                  record.recordType,
                  asText(record.data?.patient) || '—',
                  asText(record.title) || '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Governance & Work Report' && (
        <div className="space-y-5">
          {!isManagement && (
            <>
              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title="Governance workstreams" subtitle="Standards, incidents, documentation quality and service improvement.">
                  <ul className="divide-y divide-border rounded-xl border border-border">
                    {GOVERNANCE_WORKSTREAM_NOTES.map((item) => (
                      <li key={item.title} className="px-3 py-2">
                        <p className="text-xs font-semibold text-foreground">{item.title}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{item.detail}</p>
                      </li>
                    ))}
                  </ul>
                </Panel>

                <Panel title="Record a governance action" subtitle="Capture a finding, corrective action, owner and due date.">
                  <form onSubmit={(event) => { event.preventDefault(); void submitGovernance(); }}>
                    <div className="grid gap-4 md:grid-cols-2">
                      <SelectField label="Workstream" value={governance.workstream} options={PSYCHIATRIST.governanceWorkstreams} onChange={bind(setGovernance, 'workstream')} />
                      <InputField label="Date" required type="date" value={governance.date} onChange={bind(setGovernance, 'date')} />
                      <TextAreaField label="Finding / issue identified" required full value={governance.finding} onChange={bind(setGovernance, 'finding')} />
                      <TextAreaField label="Corrective action" full value={governance.action} onChange={bind(setGovernance, 'action')} />
                      <InputField label="Action owner" value={governance.owner} onChange={bind(setGovernance, 'owner')} />
                      <InputField label="Due date" type="date" value={governance.dueDate} onChange={bind(setGovernance, 'dueDate')} />
                      <SelectField label="Status" value={governance.status} options={STATUS.GOVERNANCE} onChange={bind(setGovernance, 'status')} />
                    </div>
                    <div className="mt-4 flex justify-end">
                      <button type="submit" className={primaryButton} disabled={Boolean(busy.governance)}>
                        {busy.governance ? 'Saving…' : 'Save governance action'}
                      </button>
                    </div>
                    <Feedback error={errors.governance} notice={notices.governance} />
                  </form>
                </Panel>
              </div>

              <Panel title="Submit work report" subtitle="This is how clinical work reaches the Director / Facility Manager.">
                <form onSubmit={(event) => { event.preventDefault(); void submitWorkReport(); }}>
                  <div className="grid gap-4 md:grid-cols-2">
                    <SelectField label="Report type" value={report.reportType} options={REPORT_TYPES} onChange={bind(setReport, 'reportType')} />
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Period start">
                        <input type="date" className={inputClass} value={report.periodStart} onChange={(event) => setReport((prev) => ({ ...prev, periodStart: event.target.value }))} />
                      </Field>
                      <Field label="Period end">
                        <input type="date" className={inputClass} value={report.periodEnd} onChange={(event) => setReport((prev) => ({ ...prev, periodEnd: event.target.value }))} />
                      </Field>
                    </div>
                    <TextAreaField label="Work summary" required full rows={4} placeholder="Clinical work completed during the reporting period" value={report.summary} onChange={bind(setReport, 'summary')} />
                    <TextAreaField label="Challenges" value={report.challenges} onChange={bind(setReport, 'challenges')} />
                    <TextAreaField label="Next steps" value={report.nextSteps} onChange={bind(setReport, 'nextSteps')} />
                    <TextAreaField label="Notes" full value={report.notes} onChange={bind(setReport, 'notes')} />
                  </div>
                  <div className="mt-4 flex justify-end">
                    <button type="submit" className={primaryButton} disabled={Boolean(busy.report)}>
                      {busy.report ? 'Submitting…' : 'Submit work report'}
                    </button>
                  </div>
                  <Feedback error={errors.report} notice={notices.report} />
                </form>
              </Panel>
            </>
          )}

          <Panel
            title="Submitted work reports"
            subtitle={
              isManagement
                ? 'Clinical work reports submitted by the Consultant Psychiatrist for management review.'
                : 'Reports submitted to the Director / Facility Manager.'
            }
          >
            {reports.length === 0 ? (
              <EmptyState>No work reports have been submitted.</EmptyState>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {reports.map((item) => (
                  <li key={item.id} className="px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-medium text-foreground">
                        {item.reportType} · {formatDate(item.createdAt)}
                      </p>
                      {item.submittedBy && <p className="text-[10px] text-muted-foreground">{item.submittedBy}</p>}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      Period: {item.periodStart || '—'} to {item.periodEnd || '—'}
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-foreground">{item.summary}</p>
                    {asText(item.challenges) && (
                      <p className="mt-1 whitespace-pre-wrap text-[11px] text-muted-foreground">Challenges: {asText(item.challenges)}</p>
                    )}
                    {asText(item.nextSteps) && (
                      <p className="mt-1 whitespace-pre-wrap text-[11px] text-muted-foreground">Next steps: {asText(item.nextSteps)}</p>
                    )}
                    {asText(item.notes) && (
                      <p className="mt-1 whitespace-pre-wrap text-[11px] text-muted-foreground">Notes: {asText(item.notes)}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Governance record history" subtitle="Governance actions, corrective work and effectiveness review.">
            <RecordsTable
              headers={['Date', 'Owner / workstream', 'Record', 'Status']}
              empty="No governance actions have been recorded."
              rows={recordsOf(RECORD_TYPE.GOVERNANCE).map((record) => [
                formatDate(record.occurredAt),
                asText(record.data?.owner) || asText(record.data?.workstream) || '—',
                asText(record.title) || '—',
                <StatusPill key="status" status={record.status || '—'} />,
              ])}
            />
          </Panel>
        </div>
      )}
    </div>
  );
}
