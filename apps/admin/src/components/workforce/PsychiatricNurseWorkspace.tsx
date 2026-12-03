'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, HeartPulse } from 'lucide-react';
import {
  workforceApi,
  type WorkforceOverview,
  type WorkforceRecord,
  type WorkforceReport,
} from './api';
import { PSYCHIATRIC_NURSE, today } from './constants';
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

export interface PsychiatricNurseWorkspaceProps {
  token: string | null;
  apiUrl: string;
  isManagement?: boolean;
}

type Tab =
  | 'Nursing Dashboard'
  | 'Dashboard'
  | 'Patient List & Kardex'
  | 'Vital Signs'
  | 'Medication Administration'
  | 'PRN Medication'
  | 'Observations & Care Tasks'
  | 'Handover & Alerts'
  | 'Nursing Reports'
  | 'Records Review';

const RECORD_TYPE = {
  KARDEX: 'NURSING_KARDEX',
  VITALS: 'VITAL_SIGNS',
  MAR: 'MEDICATION_ADMIN',
  PRN: 'PRN_ADMIN',
  OBSERVATION: 'OBSERVATION',
  TASK: 'CARE_TASK',
  HANDOVER: 'HANDOVER',
  ALERT: 'CLINICAL_ALERT',
} as const;

/** Accepted API statuses that have no dedicated list in constants.ts. */
const KARDEX_STATUSES = ['Draft', 'Updated', 'Submitted for Review'];
const OBSERVATION_STATUSES = ['Recorded', 'Needs attention', 'Escalated', 'Completed'];
const HANDOVER_STATUSES = ['Submitted', 'Acknowledged', 'Closed'];
const ALERT_STATUSES = ['Open', 'Acknowledged', 'Escalated', 'Resolved', 'Closed'];
const HANDOVER_ACKNOWLEDGEMENTS = [
  'Awaiting incoming nurse acknowledgement',
  'Verbal handover completed and acknowledged',
];
const ALERT_ACKNOWLEDGEMENTS = ['Awaiting acknowledgement', 'Acknowledged', 'Escalated further'];
const REPORT_TYPES = [
  'Daily nursing summary',
  'Weekly nursing review',
  'Incident follow-up',
  'Transfer / discharge nursing summary',
];

const SIGNED_IN_NURSE = 'Signed-in Psychiatric Nurse';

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
  error instanceof Error && error.message
    ? error.message
    : 'Something went wrong. Please try again.';

const metricValue = (overview: WorkforceOverview | null, ...keys: string[]): number | undefined => {
  if (!overview?.metrics) return undefined;
  for (const key of keys) {
    const value = overview.metrics[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return undefined;
};

const deriveVitalStatus = (context: string, escalation: string): string => {
  if (escalation === 'Emergency pathway activated') return PSYCHIATRIC_NURSE.vitalStatuses[2];
  if (
    escalation !== 'Not indicated' ||
    context === 'Patient reported symptoms' ||
    context === 'Clinical review requested'
  ) {
    return PSYCHIATRIC_NURSE.vitalStatuses[1];
  }
  return PSYCHIATRIC_NURSE.vitalStatuses[0];
};

const deriveObservationStatus = (escalatedTo: string, concerns: string): string => {
  if (escalatedTo.trim()) return OBSERVATION_STATUSES[2];
  if (concerns.trim()) return OBSERVATION_STATUSES[1];
  return OBSERVATION_STATUSES[0];
};

const deriveAlertStatus = (acknowledgement: string): string => {
  if (acknowledgement === ALERT_ACKNOWLEDGEMENTS[2]) return ALERT_STATUSES[2];
  if (acknowledgement === ALERT_ACKNOWLEDGEMENTS[1]) return ALERT_STATUSES[1];
  return ALERT_STATUSES[0];
};

const isClosedAlert = (record: WorkforceRecord): boolean =>
  ['Resolved', 'Closed'].includes(asText(record.status));

const csvCell = (value: unknown): string => `"${asText(value).replace(/"/g, '""')}"`;

// Management receives reports and reviews records; day-to-day entries are made by nursing staff.
const tabsFor = (isManagement: boolean): Tab[] =>
  isManagement
    ? ['Nursing Dashboard', 'Records Review', 'Nursing Reports']
    : [
        'Dashboard',
        'Patient List & Kardex',
        'Vital Signs',
        'Medication Administration',
        'PRN Medication',
        'Observations & Care Tasks',
        'Handover & Alerts',
        'Nursing Reports',
      ];

function Feedback({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error && (
        <p
          aria-live="polite"
          className="mt-3 rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          {error}
        </p>
      )}
      {notice && (
        <p
          aria-live="polite"
          className="mt-3 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300"
        >
          {notice}
        </p>
      )}
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

interface PatientCard {
  key: string;
  fileNumber: string;
  name: string;
  ward: string;
  diagnosis: string;
  latestType: string;
  latestAt: string;
  observation: boolean;
  reviewDue: boolean;
}

export default function PsychiatricNurseWorkspace({
  token,
  apiUrl,
  isManagement = false,
}: PsychiatricNurseWorkspaceProps) {
  const [active, setActive] = useState<Tab>(isManagement ? 'Nursing Dashboard' : 'Dashboard');
  const [overview, setOverview] = useState<WorkforceOverview | null>(null);
  const [records, setRecords] = useState<WorkforceRecord[]>([]);
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const [kardex, setKardex] = useState({
    patientName: '',
    fileNumber: '',
    age: '',
    gender: '',
    wardArea: PSYCHIATRIC_NURSE.wardAreas[0],
    date: today(),
    diagnosis: '',
    nursingNotes: '',
    entryDateTime: nowLocal(),
    informedPerson: '',
    informedRole: '',
    informedTime: '',
    adviceGiven: '',
    actionTaken: '',
    status: KARDEX_STATUSES[1],
  });

  const [vitals, setVitals] = useState({
    patient: '',
    dateTime: nowLocal(),
    bloodPressure: '',
    pulse: '',
    temperature: '',
    respiratoryRate: '',
    spo2: '',
    bloodGlucose: '',
    weight: '',
    context: 'Routine monitoring',
    symptomsActions: '',
    escalation: 'Not indicated',
    informed: '',
  });

  const [mar, setMar] = useState({
    patientName: '',
    ageGender: '',
    diagnosis: '',
    wardArea: PSYCHIATRIC_NURSE.wardAreas[0],
    attendingClinician: '',
    admissionDate: '',
    date: today(),
    time: '',
    medication: '',
    dose: '',
    route: PSYCHIATRIC_NURSE.medicationRoutes[0],
    frequency: '',
    indication: '',
    givenBy: SIGNED_IN_NURSE,
    remarks: '',
    outcome: PSYCHIATRIC_NURSE.administrationOutcomes[0],
  });

  const [prn, setPrn] = useState({
    date: today(),
    time: '',
    medication: '',
    dose: '',
    reasonGiven: PSYCHIATRIC_NURSE.prnReasons[0],
    reasonDetail: '',
    effectAfter1hr: PSYCHIATRIC_NURSE.prnEffects[0],
    effectNotes: '',
    givenBy: SIGNED_IN_NURSE,
    orderReference: '',
  });

  const [observation, setObservation] = useState({
    patient: '',
    dateTime: nowLocal(),
    observationType: PSYCHIATRIC_NURSE.observationTypes[0],
    level: 'As per authorised care plan',
    locationActivity: '',
    presentation: '',
    engagement: '',
    concerns: '',
    actionTaken: '',
    escalatedTo: '',
    recordedBy: '',
  });

  const [task, setTask] = useState({
    task: '',
    timing: '',
    patientArea: '',
    assignedTo: '',
    status: PSYCHIATRIC_NURSE.careTaskStatuses[0],
  });

  const [handover, setHandover] = useState({
    date: today(),
    shift: 'Day shift',
    outgoingNurse: '',
    incomingNurse: '',
    patientsReviewed: '',
    incidentsRisks: '',
    outstandingActions: '',
    operationalIssues: '',
    acknowledgement: HANDOVER_ACKNOWLEDGEMENTS[0],
  });

  const [alert, setAlert] = useState({
    patient: '',
    dateTime: nowLocal(),
    category: PSYCHIATRIC_NURSE.alertCategories[0],
    severity: PSYCHIATRIC_NURSE.alertSeverities[0],
    escalateTo: 'Psychiatric Doctor',
    concern: '',
    immediateActions: '',
    personContacted: '',
    raisedBy: '',
    acknowledgement: ALERT_ACKNOWLEDGEMENTS[0],
  });

  const [reportForm, setReportForm] = useState({
    patient: '',
    reportType: REPORT_TYPES[0],
    periodStart: '',
    periodEnd: '',
    summary: '',
    challenges: '',
    nextSteps: '',
    notes: '',
  });

  const [reviewNotes, setReviewNotes] = useState('');
  const [patientQuery, setPatientQuery] = useState('');
  const [patientStatusFilter, setPatientStatusFilter] = useState('');
  const [from, setFrom] = useState(() => today());
  const [to, setTo] = useState(() => today());
  const [applied, setApplied] = useState(() => ({ from: today(), to: today() }));

  useEffect(() => {
    if (!isManagement && (active === 'Nursing Dashboard' || active === 'Records Review')) {
      setActive('Dashboard');
    }
    if (isManagement && active !== 'Nursing Dashboard' && active !== 'Records Review' && active !== 'Nursing Reports') {
      setActive('Nursing Dashboard');
    }
  }, [active, isManagement]);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [overviewResult, recordsResult, reportsResult] = await Promise.allSettled([
      workforceApi.overview(apiUrl, token, 'PSYCHIATRIC_NURSE'),
      workforceApi.records(apiUrl, token, { domain: 'PSYCHIATRIC_NURSE' }),
      workforceApi.reports(apiUrl, token, 'PSYCHIATRIC_NURSE'),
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
  };

  const withBusy = async (
    key: string,
    work: () => Promise<void>,
    success: string,
  ): Promise<void> => {
    clearFeedback(key);
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      await work();
      setNotices((prev) => ({ ...prev, [key]: success }));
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

  const todayRecords = useMemo(
    () => sortedRecords.filter((record) => asText(record.occurredAt).slice(0, 10) === today()),
    [sortedRecords],
  );

  const stats = useMemo(() => {
    const countAll = (type: string) => sortedRecords.filter((r) => r.recordType === type).length;
    const countToday = (type: string) => todayRecords.filter((r) => r.recordType === type).length;
    const patients = new Set(
      sortedRecords
        .map((r) => asText(r.data?.fileNumber || r.data?.patientName || r.data?.patient).trim())
        .filter(Boolean),
    ).size;
    const openAlerts = recordsOf(RECORD_TYPE.ALERT).filter((r) => !isClosedAlert(r)).length;
    const openTasks = recordsOf(RECORD_TYPE.TASK).filter(
      (r) => !['Completed', 'Not completed'].includes(asText(r.status)),
    ).length;
    const vitalsAttention = recordsOf(RECORD_TYPE.VITALS).filter((r) =>
      [PSYCHIATRIC_NURSE.vitalStatuses[1], PSYCHIATRIC_NURSE.vitalStatuses[2]].includes(
        asText(r.status),
      ),
    ).length;
    return {
      patients: metricValue(overview, 'patientsAdmitted', 'patients_admitted', 'patientsUnderCare') ?? patients,
      observationsToday:
        metricValue(overview, 'observationsDue', 'observations_due', 'observationsToday') ??
        countToday(RECORD_TYPE.OBSERVATION),
      medicationEntriesToday:
        metricValue(overview, 'medicationRoundsDue', 'medication_rounds_due') ??
        countToday(RECORD_TYPE.MAR) + countToday(RECORD_TYPE.PRN),
      openAlerts: metricValue(overview, 'openClinicalAlerts', 'open_clinical_alerts') ?? openAlerts,
      openTasks: metricValue(overview, 'careTasksOpen', 'care_tasks_open') ?? openTasks,
      vitalsAttention:
        metricValue(overview, 'vitalsNeedingAttention', 'vitals_needing_attention') ?? vitalsAttention,
      kardexEntries: metricValue(overview, 'kardexEntries', 'kardex_entries') ?? countAll(RECORD_TYPE.KARDEX),
      reportsSubmitted:
        metricValue(overview, 'reportsSubmitted', 'reports_submitted') ?? reports.length,
    };
  }, [overview, recordsOf, reports.length, sortedRecords, todayRecords]);

  const priorities = useMemo(() => {
    const items: Array<{ title: string; detail: string; status: string }> = [];
    recordsOf(RECORD_TYPE.TASK)
      .filter((r) => !['Completed', 'Not completed'].includes(asText(r.status)))
      .slice(0, 4)
      .forEach((r) =>
        items.push({
          title: `${asText(r.data?.task) || 'Nursing task'} · ${asText(r.data?.timing) || 'As scheduled'}`,
          detail: `${asText(r.data?.patientArea) || 'Assigned patients'} · ${asText(r.data?.assignedTo) || 'On-duty nurse'}`,
          status: r.status,
        }),
      );
    recordsOf(RECORD_TYPE.ALERT)
      .filter((r) => !isClosedAlert(r))
      .slice(0, 3)
      .forEach((r) =>
        items.push({
          title: `${asText(r.data?.category) || 'Clinical alert'} · ${asText(r.data?.patient) || 'Patient'}`,
          detail: asText(r.data?.concern).slice(0, 140) || asText(r.title),
          status: r.status,
        }),
      );
    return items.slice(0, 6);
  }, [recordsOf]);

  const attentionItems = useMemo(() => {
    const items: Array<{ label: string; text: string; note?: string }> = [];
    const openAlerts = recordsOf(RECORD_TYPE.ALERT).filter((r) => !isClosedAlert(r));
    const escalatedAlerts = openAlerts.filter((r) =>
      [PSYCHIATRIC_NURSE.alertSeverities[1], PSYCHIATRIC_NURSE.alertSeverities[2]].includes(
        asText(r.data?.severity),
      ),
    );
    if (escalatedAlerts.length > 0) {
      items.push({
        label: 'Prompt review',
        text: `${escalatedAlerts.length} urgent or critical clinical alert(s) are open.`,
        note: 'Confirm direct handover; do not rely on dashboard alerts alone.',
      });
    }
    const vitalsAttention = recordsOf(RECORD_TYPE.VITALS).filter((r) =>
      [PSYCHIATRIC_NURSE.vitalStatuses[1], PSYCHIATRIC_NURSE.vitalStatuses[2]].includes(
        asText(r.status),
      ),
    );
    if (vitalsAttention.length > 0) {
      items.push({
        label: 'Physical health',
        text: `${vitalsAttention.length} vital sign record(s) need attention or were escalated.`,
      });
    }
    const awaitingReview = recordsOf(RECORD_TYPE.KARDEX).filter(
      (r) => asText(r.status) === 'Submitted for Review',
    );
    if (awaitingReview.length > 0) {
      items.push({
        label: 'Documentation',
        text: `${awaitingReview.length} nursing kardex entr${awaitingReview.length === 1 ? 'y is' : 'ies are'} awaiting clinical review.`,
      });
    }
    const observationConcerns = recordsOf(RECORD_TYPE.OBSERVATION).filter((r) =>
      [OBSERVATION_STATUSES[1], OBSERVATION_STATUSES[2]].includes(asText(r.status)),
    );
    if (observationConcerns.length > 0) {
      items.push({
        label: 'Observation',
        text: `${observationConcerns.length} observation record(s) flagged concerns or escalation.`,
      });
    }
    return items;
  }, [recordsOf]);

  const alerts = useMemo(() => {
    if (overview?.alerts?.length) return overview.alerts;
    const derived: string[] = [];
    const openAlerts = recordsOf(RECORD_TYPE.ALERT).filter((r) => !isClosedAlert(r)).length;
    if (openAlerts > 0) derived.push(`${openAlerts} open clinical alert(s) awaiting acknowledgement or resolution.`);
    if (stats.openTasks > 0) derived.push(`${stats.openTasks} nursing care task(s) still open on the shift checklist.`);
    if (stats.vitalsAttention > 0) derived.push(`${stats.vitalsAttention} vital sign record(s) flagged for follow-up.`);
    return derived.length ? derived : ['No nursing alerts at this time.'];
  }, [overview?.alerts, recordsOf, stats.openTasks, stats.vitalsAttention]);

  const recent = overview?.recent?.length ? overview.recent : sortedRecords.slice(0, 8);

  const patientCards = useMemo(() => {
    const map = new Map<string, PatientCard>();
    sortedRecords.forEach((record) => {
      const data = record.data || {};
      const name = asText(data.patientName || data.patient);
      const fileNumber = asText(data.fileNumber);
      const key = (fileNumber || name).trim().toLowerCase();
      if (!key) return;
      const entry: PatientCard =
        map.get(key) ??
        ({
          key,
          fileNumber: fileNumber || '—',
          name: name || '—',
          ward: asText(data.wardArea),
          diagnosis: asText(data.diagnosis),
          latestType: record.recordType,
          latestAt: record.occurredAt,
          observation: false,
          reviewDue: false,
        } as PatientCard);
      if (!entry.ward) entry.ward = asText(data.wardArea);
      if (!entry.diagnosis) entry.diagnosis = asText(data.diagnosis);
      if (Date.parse(asText(record.occurredAt)) >= Date.parse(asText(entry.latestAt))) {
        entry.latestType = record.recordType;
        entry.latestAt = record.occurredAt;
      }
      if (record.recordType === RECORD_TYPE.OBSERVATION) entry.observation = true;
      if (record.recordType === RECORD_TYPE.ALERT && !isClosedAlert(record)) entry.reviewDue = true;
      if (record.recordType === RECORD_TYPE.KARDEX && asText(record.status) === 'Submitted for Review') {
        entry.reviewDue = true;
      }
      map.set(key, entry);
    });
    return Array.from(map.values()).map((entry) => ({
      ...entry,
      careStatus: entry.reviewDue ? 'Review due' : entry.observation ? 'Observation' : 'Admitted',
    }));
  }, [sortedRecords]);

  const visiblePatients = patientCards.filter((patient) => {
    const matchesQuery = `${patient.fileNumber} ${patient.name}`
      .toLowerCase()
      .includes(patientQuery.trim().toLowerCase());
    const matchesStatus = !patientStatusFilter || patient.careStatus === patientStatusFilter;
    return matchesQuery && matchesStatus;
  });

  const filteredRecords = useMemo(
    () =>
      sortedRecords.filter((record) => {
        const day = asText(record.occurredAt).slice(0, 10);
        return (!applied.from || day >= applied.from) && (!applied.to || day <= applied.to);
      }),
    [sortedRecords, applied],
  );

  // ---------------------------------------------------------------------------
  // Submissions
  // ---------------------------------------------------------------------------

  const submitKardex = () =>
    withBusy(
      'kardex',
      async () => {
        if (!kardex.patientName.trim()) throw new Error('Patient name is required.');
        if (!kardex.fileNumber.trim()) throw new Error('Calyvia patient file number is required.');
        if (!kardex.nursingNotes.trim()) throw new Error('Nursing notes / care plan / updates are required.');
        if (!kardex.entryDateTime) throw new Error('Entry date and time are required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.KARDEX,
          title: `${kardex.patientName.trim()} — Nursing kardex entry`,
          status: kardex.status,
          occurredAt: toIso(kardex.entryDateTime),
          data: {
            ...kardex,
            patientName: kardex.patientName.trim(),
            fileNumber: kardex.fileNumber.trim(),
            nursingNotes: kardex.nursingNotes.trim(),
            recordedBy: SIGNED_IN_NURSE,
          },
        });
        setKardex((prev) => ({
          ...prev,
          patientName: '',
          fileNumber: '',
          age: '',
          gender: '',
          diagnosis: '',
          nursingNotes: '',
          entryDateTime: nowLocal(),
          informedPerson: '',
          informedRole: '',
          informedTime: '',
          adviceGiven: '',
          actionTaken: '',
        }));
        await reload();
      },
      'Kardex entry saved to the nursing record.',
    );

  const submitVitals = () =>
    withBusy(
      'vitals',
      async () => {
        if (!vitals.patient.trim()) throw new Error('Select or enter a patient.');
        if (!vitals.dateTime) throw new Error('Date and time are required.');
        const status = deriveVitalStatus(vitals.context, vitals.escalation);
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.VITALS,
          title: `${vitals.patient.trim()} — Vital signs`,
          status,
          occurredAt: toIso(vitals.dateTime),
          data: {
            ...vitals,
            patient: vitals.patient.trim(),
            vitalStatus: status,
            recordedBy: SIGNED_IN_NURSE,
          },
        });
        setVitals((prev) => ({
          ...prev,
          patient: '',
          dateTime: nowLocal(),
          bloodPressure: '',
          pulse: '',
          temperature: '',
          respiratoryRate: '',
          spo2: '',
          bloodGlucose: '',
          weight: '',
          symptomsActions: '',
          escalation: 'Not indicated',
          informed: '',
        }));
        await reload();
      },
      'Vital signs recorded.',
    );

  const submitMar = () =>
    withBusy(
      'mar',
      async () => {
        if (!mar.patientName.trim()) throw new Error('Patient name is required.');
        if (!mar.date || !mar.time) throw new Error('Administration date and time are required.');
        if (!mar.medication.trim()) throw new Error('Medication is required.');
        if (!mar.dose.trim()) throw new Error('Prescribed dose is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.MAR,
          title: `${mar.medication.trim()} — ${mar.outcome}`,
          status: mar.outcome,
          occurredAt: toIso(`${mar.date}T${mar.time || '00:00'}`),
          data: {
            ...mar,
            patientName: mar.patientName.trim(),
            medication: mar.medication.trim(),
            dose: mar.dose.trim(),
            givenBy: SIGNED_IN_NURSE,
          },
        });
        setMar((prev) => ({
          ...prev,
          date: today(),
          time: '',
          medication: '',
          dose: '',
          frequency: '',
          indication: '',
          remarks: '',
          outcome: PSYCHIATRIC_NURSE.administrationOutcomes[0],
        }));
        await reload();
      },
      'MAR entry added.',
    );

  const submitPrn = () =>
    withBusy(
      'prn',
      async () => {
        if (!prn.date || !prn.time) throw new Error('Administration date and time are required.');
        if (!prn.medication.trim()) throw new Error('PRN medication is required.');
        if (!prn.dose.trim()) throw new Error('Prescribed dose is required.');
        if (!prn.reasonDetail.trim()) throw new Error('Reason given is required.');
        if (!prn.effectNotes.trim()) throw new Error('Effect after 1 hour is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.PRN,
          title: `${prn.medication.trim()} PRN — ${prn.effectAfter1hr}`,
          status: prn.effectAfter1hr,
          occurredAt: toIso(`${prn.date}T${prn.time || '00:00'}`),
          data: {
            ...prn,
            medication: prn.medication.trim(),
            dose: prn.dose.trim(),
            reasonDetail: prn.reasonDetail.trim(),
            effectNotes: prn.effectNotes.trim(),
            givenBy: SIGNED_IN_NURSE,
          },
        });
        setPrn((prev) => ({
          ...prev,
          date: today(),
          time: '',
          medication: '',
          dose: '',
          reasonDetail: '',
          effectAfter1hr: PSYCHIATRIC_NURSE.prnEffects[0],
          effectNotes: '',
          orderReference: '',
        }));
        await reload();
      },
      'PRN administration recorded.',
    );

  const submitObservation = () =>
    withBusy(
      'observation',
      async () => {
        if (!observation.patient.trim()) throw new Error('Select or enter a patient.');
        if (!observation.dateTime) throw new Error('Date and time are required.');
        if (!observation.presentation.trim()) {
          throw new Error('Presentation and behaviour observed is required.');
        }
        const status = deriveObservationStatus(observation.escalatedTo, observation.concerns);
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.OBSERVATION,
          title: `${observation.patient.trim()} — ${observation.observationType}`,
          status,
          occurredAt: toIso(observation.dateTime),
          data: {
            ...observation,
            patient: observation.patient.trim(),
            presentation: observation.presentation.trim(),
            observationStatus: status,
          },
        });
        setObservation((prev) => ({
          ...prev,
          patient: '',
          dateTime: nowLocal(),
          locationActivity: '',
          presentation: '',
          engagement: '',
          concerns: '',
          actionTaken: '',
          escalatedTo: '',
        }));
        await reload();
      },
      'Observation saved.',
    );

  const submitTask = () =>
    withBusy(
      'task',
      async () => {
        if (!task.task.trim()) throw new Error('Task is required.');
        const created = await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.TASK,
          title: task.task.trim(),
          status: task.status,
          data: {
            ...task,
            task: task.task.trim(),
          },
        });
        setRecords((prev) => [created, ...prev]);
        setTask({
          task: '',
          timing: '',
          patientArea: '',
          assignedTo: '',
          status: PSYCHIATRIC_NURSE.careTaskStatuses[0],
        });
      },
      'Care task added to the shift checklist.',
    );

  const completeTask = (record: WorkforceRecord) =>
    withBusy(
      `task-${record.id}`,
      async () => {
        const updated = await workforceApi.updateRecord(apiUrl, token, record.id, {
          status: PSYCHIATRIC_NURSE.careTaskStatuses[2],
          data: { completedAt: new Date().toISOString() },
        });
        setRecords((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
      },
      'Task marked complete.',
    );

  const submitHandover = () =>
    withBusy(
      'handover',
      async () => {
        if (!handover.outgoingNurse.trim()) throw new Error('Outgoing nurse is required.');
        if (!handover.incomingNurse.trim()) throw new Error('Incoming nurse is required.');
        if (!handover.patientsReviewed.trim()) {
          throw new Error('Patient-by-patient clinical summary is required.');
        }
        if (!handover.outstandingActions.trim()) {
          throw new Error('Outstanding tasks / actions are required.');
        }
        const status =
          handover.acknowledgement === HANDOVER_ACKNOWLEDGEMENTS[1]
            ? HANDOVER_STATUSES[1]
            : HANDOVER_STATUSES[0];
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.HANDOVER,
          title: `Handover — ${handover.outgoingNurse.trim()} to ${handover.incomingNurse.trim()}`,
          status,
          occurredAt: toIso(handover.date),
          data: {
            ...handover,
            outgoingNurse: handover.outgoingNurse.trim(),
            incomingNurse: handover.incomingNurse.trim(),
            patientsReviewed: handover.patientsReviewed.trim(),
            outstandingActions: handover.outstandingActions.trim(),
            handoverStatus: status,
          },
        });
        setHandover((prev) => ({
          ...prev,
          outgoingNurse: '',
          incomingNurse: '',
          patientsReviewed: '',
          incidentsRisks: '',
          outstandingActions: '',
          operationalIssues: '',
          acknowledgement: HANDOVER_ACKNOWLEDGEMENTS[0],
        }));
        await reload();
      },
      'Shift handover submitted.',
    );

  const submitAlert = () =>
    withBusy(
      'alert',
      async () => {
        if (!alert.patient.trim()) throw new Error('Select or enter a patient.');
        if (!alert.concern.trim()) throw new Error('Concern / reason for escalation is required.');
        if (!alert.immediateActions.trim()) throw new Error('Immediate actions already taken are required.');
        const status = deriveAlertStatus(alert.acknowledgement);
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          recordType: RECORD_TYPE.ALERT,
          title: `${alert.severity} — ${alert.category}`,
          status,
          occurredAt: toIso(alert.dateTime),
          data: {
            ...alert,
            patient: alert.patient.trim(),
            concern: alert.concern.trim(),
            immediateActions: alert.immediateActions.trim(),
            alertStatus: status,
          },
        });
        setAlert((prev) => ({
          ...prev,
          patient: '',
          dateTime: nowLocal(),
          concern: '',
          immediateActions: '',
          personContacted: '',
          raisedBy: '',
          acknowledgement: ALERT_ACKNOWLEDGEMENTS[0],
        }));
        await reload();
      },
      'Clinical alert recorded. Escalate directly where clinically required.',
    );

  const submitReport = () =>
    withBusy(
      'report',
      async () => {
        const summary = reportForm.summary.trim();
        if (!summary) throw new Error('Nursing summary is required.');
        const created = await workforceApi.submitReport(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          reportType: reportForm.reportType,
          periodStart: reportForm.periodStart || undefined,
          periodEnd: reportForm.periodEnd || undefined,
          summary: reportForm.patient.trim()
            ? `Patient ${reportForm.patient.trim()}: ${summary}`
            : summary,
          challenges: reportForm.challenges.trim() || undefined,
          nextSteps: reportForm.nextSteps.trim() || undefined,
          notes: reportForm.notes.trim() || undefined,
        });
        setReports((prev) => [created, ...prev]);
        setReportForm((prev) => ({
          ...prev,
          patient: '',
          summary: '',
          challenges: '',
          nextSteps: '',
          notes: '',
        }));
      },
      'Nursing report submitted for review.',
    );

  const saveReviewNotes = () =>
    withBusy(
      'review',
      async () => {
        if (!reviewNotes.trim()) throw new Error("Enter the Director's review notes before saving.");
        const created = await workforceApi.submitReport(apiUrl, token, {
          domain: 'PSYCHIATRIC_NURSE',
          reportType: 'DIRECTOR_REVIEW',
          periodStart: applied.from || undefined,
          periodEnd: applied.to || undefined,
          summary: 'Psychiatric nursing management review',
          notes: reviewNotes.trim(),
        });
        setReports((prev) => [created, ...prev]);
        setReviewNotes('');
      },
      "Director's review notes saved.",
    );

  const reviewRecord = (record: WorkforceRecord, status: string, key: string, success: string) =>
    withBusy(
      key,
      async () => {
        const updated = await workforceApi.updateRecord(apiUrl, token, record.id, {
          status,
          data: { reviewedAt: new Date().toISOString() },
        });
        setRecords((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
      },
      success,
    );

  const exportCsv = () => {
    const header = ['Date', 'Type', 'Title', 'Patient', 'Status', 'Details'];
    const lines = [header.map(csvCell).join(',')];
    filteredRecords.forEach((record) => {
      lines.push(
        [
          record.occurredAt,
          record.recordType,
          record.title || '',
          asText(record.data?.patientName || record.data?.patient),
          record.status,
          JSON.stringify(record.data || {}),
        ]
          .map(csvCell)
          .join(','),
      );
    });
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `psychiatric-nursing-records-${applied.from || 'all'}-to-${applied.to || 'all'}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const kardexHistory = recordsOf(RECORD_TYPE.KARDEX);
  const vitalsHistory = recordsOf(RECORD_TYPE.VITALS);
  const marHistory = recordsOf(RECORD_TYPE.MAR);
  const prnHistory = recordsOf(RECORD_TYPE.PRN);
  const observationHistory = recordsOf(RECORD_TYPE.OBSERVATION);
  const taskHistory = recordsOf(RECORD_TYPE.TASK);
  const handoverHistory = recordsOf(RECORD_TYPE.HANDOVER);
  const alertHistory = recordsOf(RECORD_TYPE.ALERT);

  const display = (value: unknown): string => asText(value).trim() || '—';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-serif text-2xl font-bold text-foreground">
            <HeartPulse className="h-5 w-5 text-primary" aria-hidden="true" />
            Psychiatric Nurse Workspace
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Clinical monitoring · Nursing documentation · Patient safety.
            {isManagement
              ? ' Management reviews nursing records and reports; day-to-day entries are made by nursing staff.'
              : ''}
          </p>
        </div>
        <button type="button" onClick={() => void reload()} disabled={loading} className={secondaryButton}>
          {loading ? 'Loading…' : 'Refresh records'}
        </button>
      </div>

      <Feedback error={loadError} />

      <Tabs tabs={tabsFor(isManagement)} active={active} onChange={(value) => setActive(value as Tab)} />

      {(active === 'Dashboard' || active === 'Nursing Dashboard') && (
        <div className="space-y-5">
          <Panel
            title={isManagement ? 'Nursing overview' : "Today's nursing overview"}
            subtitle="A daily view of patient monitoring, nursing duties and clinical follow-up."
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Patients under nursing care" value={stats.patients} />
              <StatCard label="Observations recorded today" value={stats.observationsToday} />
              <StatCard label="Medication entries today" value={stats.medicationEntriesToday} />
              <StatCard label="Open clinical alerts" value={stats.openAlerts} />
              <StatCard label="Care tasks open" value={stats.openTasks} />
              <StatCard label="Vitals needing attention" value={stats.vitalsAttention} />
              <StatCard label="Kardex entries" value={stats.kardexEntries} />
              <StatCard label="Nursing reports submitted" value={stats.reportsSubmitted} />
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Today's nursing priorities" subtitle="Scheduled rounds, monitoring and follow-up.">
              {priorities.length === 0 ? (
                <EmptyState>
                  No open nursing priorities recorded for today. Create care tasks and clinical alerts
                  to see them tracked here.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {priorities.map((item, index) => (
                    <li
                      key={`${item.title}-${index}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">{item.title}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{item.detail}</p>
                      </div>
                      <StatusPill status={item.status || '—'} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Clinical attention" subtitle="Items that may need direct clinical follow-up.">
              {attentionItems.length === 0 ? (
                <EmptyState>No records are currently flagged for clinical attention.</EmptyState>
              ) : (
                <ul className="space-y-2">
                  {attentionItems.map((item, index) => (
                    <li
                      key={`${item.label}-${index}`}
                      className="rounded-xl border border-border bg-surface-subtle px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill status={item.label} />
                        <p className="text-xs text-foreground">{item.text}</p>
                      </div>
                      {item.note && (
                        <p className="mt-1 text-[10px] text-muted-foreground">{item.note}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <Panel title={isManagement ? 'Management alerts' : 'Nursing alerts'} subtitle="Overview alerts for this workspace.">
            <ul className="space-y-2">
              {alerts.map((alertText, index) => (
                <li
                  key={`${alertText}-${index}`}
                  className="rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground"
                >
                  {alertText}
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Recent nursing activity" subtitle="Newest records across all nursing registers.">
            {recent.length === 0 ? (
              <EmptyState>No nursing activity has been recorded yet.</EmptyState>
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border">
                {recent.map((record, index) => (
                  <li
                    key={`${record.id || index}-${record.recordType}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-foreground">
                        {asText(record.title) || record.recordType}
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatDate(record.occurredAt)}
                        {record.data?.patientName || record.data?.patient
                          ? ` · ${asText(record.data?.patientName || record.data?.patient)}`
                          : ''}
                      </p>
                    </div>
                    <StatusPill status={record.status || '—'} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Notice>
            This portal supports nursing documentation and coordination. It does not replace direct
            clinical assessment, prescribed observation protocols, emergency procedures or
            professional judgement.
          </Notice>
        </div>
      )}

      {active === 'Patient List & Kardex' && (
        <div className="space-y-5">
          <Panel title="Patient list" subtitle="Patients appearing in your nursing records.">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Search patient ID / name">
                <input
                  className={inputClass}
                  placeholder="Search nursing patients"
                  value={patientQuery}
                  onChange={(event) => setPatientQuery(event.target.value)}
                />
              </Field>
              <Field label="Care status">
                <select
                  className={inputClass}
                  value={patientStatusFilter}
                  onChange={(event) => setPatientStatusFilter(event.target.value)}
                >
                  <option value="">All statuses</option>
                  <option>Admitted</option>
                  <option>Observation</option>
                  <option>Review due</option>
                </select>
              </Field>
            </div>
            {visiblePatients.length === 0 ? (
              <div className="mt-4">
                <EmptyState>No matching patients in your nursing records.</EmptyState>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                {visiblePatients.map((patient) => (
                  <div key={patient.key} className="rounded-xl border border-border bg-surface-subtle p-4">
                    <p className="text-xs font-semibold text-foreground">
                      {patient.fileNumber} · {patient.name}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <StatusPill status={patient.careStatus} />
                      <span className="text-[10px] text-muted-foreground">
                        {display(patient.ward)} · latest: {patient.latestType.replace(/_/g, ' ').toLowerCase()}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {display(patient.diagnosis)}
                    </p>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-3 text-[11px] text-muted-foreground">
              Nursing access should be based on assigned nursing responsibilities and clinical need.
              Access to all facility patients is not automatically unrestricted.
            </p>
          </Panel>

          <Panel
            title="Nursing Kardex — patient particulars"
            subtitle="The nurse's working record for patient particulars and ongoing nursing notes, care plans and updates."
          >
            <Notice>
              Enter factual nursing information. The diagnosis should be drawn from the authorised
              clinical record; the nurse should not independently create or amend a medical diagnosis.
            </Notice>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitKardex();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient name" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Full patient name"
                    value={kardex.patientName}
                    onChange={(event) => setKardex((prev) => ({ ...prev, patientName: event.target.value }))}
                  />
                </Field>
                <Field label="File number" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Calyvia patient file number"
                    value={kardex.fileNumber}
                    onChange={(event) => setKardex((prev) => ({ ...prev, fileNumber: event.target.value }))}
                  />
                </Field>
                <Field label="Age">
                  <input
                    type="number"
                    min={0}
                    className={inputClass}
                    value={kardex.age}
                    onChange={(event) => setKardex((prev) => ({ ...prev, age: event.target.value }))}
                  />
                </Field>
                <Field label="Gender">
                  <select
                    className={inputClass}
                    value={kardex.gender}
                    onChange={(event) => setKardex((prev) => ({ ...prev, gender: event.target.value }))}
                  >
                    <option value="">Select</option>
                    <option>Female</option>
                    <option>Male</option>
                    <option>Other / as recorded</option>
                  </select>
                </Field>
                <Field label="Ward / room allocation">
                  <select
                    className={inputClass}
                    value={kardex.wardArea}
                    onChange={(event) => setKardex((prev) => ({ ...prev, wardArea: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.wardAreas.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Date">
                  <input
                    type="date"
                    className={inputClass}
                    value={kardex.date}
                    onChange={(event) => setKardex((prev) => ({ ...prev, date: event.target.value }))}
                  />
                </Field>
                <Field label="Diagnosis (as documented by authorised clinician)" full>
                  <input
                    className={inputClass}
                    placeholder="Reference authorised diagnosis from the clinical record"
                    value={kardex.diagnosis}
                    onChange={(event) => setKardex((prev) => ({ ...prev, diagnosis: event.target.value }))}
                  />
                </Field>
                <Field label="Nursing Notes / Care Plan / Updates" required full>
                  <textarea
                    className={`${inputClass} min-h-[120px]`}
                    required
                    placeholder="Date and time each entry; nursing observations, care provided, response, changes, follow-up and handover. Add a separate dated entry for each update."
                    value={kardex.nursingNotes}
                    onChange={(event) => setKardex((prev) => ({ ...prev, nursingNotes: event.target.value }))}
                  />
                </Field>
                <Field label="Entry date & time" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    required
                    value={kardex.entryDateTime}
                    onChange={(event) => setKardex((prev) => ({ ...prev, entryDateTime: event.target.value }))}
                  />
                </Field>
                <Field label="Recorded by">
                  <input className={inputClass} value={SIGNED_IN_NURSE} readOnly />
                </Field>
                <Field label="Person informed">
                  <input
                    className={inputClass}
                    placeholder="Name of person informed"
                    value={kardex.informedPerson}
                    onChange={(event) => setKardex((prev) => ({ ...prev, informedPerson: event.target.value }))}
                  />
                </Field>
                <Field label="Role of person informed">
                  <input
                    className={inputClass}
                    placeholder="Role / designation"
                    value={kardex.informedRole}
                    onChange={(event) => setKardex((prev) => ({ ...prev, informedRole: event.target.value }))}
                  />
                </Field>
                <Field label="Time informed">
                  <input
                    className={inputClass}
                    placeholder="Time of communication"
                    value={kardex.informedTime}
                    onChange={(event) => setKardex((prev) => ({ ...prev, informedTime: event.target.value }))}
                  />
                </Field>
                <Field label="Record status">
                  <select
                    className={inputClass}
                    value={kardex.status}
                    onChange={(event) => setKardex((prev) => ({ ...prev, status: event.target.value }))}
                  >
                    {KARDEX_STATUSES.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Advice given" full>
                  <textarea
                    className={inputClass}
                    rows={2}
                    placeholder="Advice received from the clinician and given to the patient / family"
                    value={kardex.adviceGiven}
                    onChange={(event) => setKardex((prev) => ({ ...prev, adviceGiven: event.target.value }))}
                  />
                </Field>
                <Field label="Action taken" full>
                  <textarea
                    className={inputClass}
                    rows={2}
                    placeholder="Action taken following the escalation / advice"
                    value={kardex.actionTaken}
                    onChange={(event) => setKardex((prev) => ({ ...prev, actionTaken: event.target.value }))}
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.kardex)}>
                  {busy.kardex ? 'Saving…' : 'Save kardex entry'}
                </button>
              </div>
              <Feedback error={errors.kardex} notice={notices.kardex} />
            </form>
          </Panel>

          <Panel
            title="Kardex history"
            subtitle="Every dated entry is appended to the patient's record; corrections must retain the original entry and an audit trail."
          >
            <RecordsTable
              headers={[
                'Entry date & time',
                'Patient',
                'File number',
                'Ward / room',
                'Diagnosis',
                'Nursing notes',
                'Clinician informed',
                'Status',
              ]}
              empty="No kardex entries have been recorded."
              rows={kardexHistory.map((record) => [
                formatDate(record.occurredAt),
                display(record.data?.patientName),
                display(record.data?.fileNumber),
                display(record.data?.wardArea),
                display(record.data?.diagnosis),
                display(record.data?.nursingNotes),
                display(
                  [record.data?.informedPerson, record.data?.informedRole, record.data?.informedTime]
                    .filter((part) => asText(part).trim())
                    .join(' · '),
                ),
                <StatusPill key="status" status={record.status || '—'} />,
              ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Vital Signs' && (
        <div className="space-y-5">
          <Panel
            title="Record vital signs"
            subtitle="Record measurements, identify concerning changes and document escalation."
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitVitals();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Patient ID / name"
                    value={vitals.patient}
                    onChange={(event) => setVitals((prev) => ({ ...prev, patient: event.target.value }))}
                  />
                </Field>
                <Field label="Date & time" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    required
                    value={vitals.dateTime}
                    onChange={(event) => setVitals((prev) => ({ ...prev, dateTime: event.target.value }))}
                  />
                </Field>
                <Field label="Blood pressure (mmHg)">
                  <input
                    className={inputClass}
                    placeholder="e.g. 120/80"
                    value={vitals.bloodPressure}
                    onChange={(event) => setVitals((prev) => ({ ...prev, bloodPressure: event.target.value }))}
                  />
                </Field>
                <Field label="Pulse (bpm)">
                  <input
                    type="number"
                    min={0}
                    className={inputClass}
                    value={vitals.pulse}
                    onChange={(event) => setVitals((prev) => ({ ...prev, pulse: event.target.value }))}
                  />
                </Field>
                <Field label="Temperature (°C)">
                  <input
                    type="number"
                    step="0.1"
                    className={inputClass}
                    value={vitals.temperature}
                    onChange={(event) => setVitals((prev) => ({ ...prev, temperature: event.target.value }))}
                  />
                </Field>
                <Field label="Respiratory rate (/min)">
                  <input
                    type="number"
                    min={0}
                    className={inputClass}
                    value={vitals.respiratoryRate}
                    onChange={(event) => setVitals((prev) => ({ ...prev, respiratoryRate: event.target.value }))}
                  />
                </Field>
                <Field label="Oxygen saturation (%)">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    className={inputClass}
                    value={vitals.spo2}
                    onChange={(event) => setVitals((prev) => ({ ...prev, spo2: event.target.value }))}
                  />
                </Field>
                <Field label="Blood glucose (mmol/L) — if indicated">
                  <input
                    type="number"
                    step="0.1"
                    className={inputClass}
                    value={vitals.bloodGlucose}
                    onChange={(event) => setVitals((prev) => ({ ...prev, bloodGlucose: event.target.value }))}
                  />
                </Field>
                <Field label="Weight (kg) — if indicated">
                  <input
                    type="number"
                    step="0.1"
                    className={inputClass}
                    value={vitals.weight}
                    onChange={(event) => setVitals((prev) => ({ ...prev, weight: event.target.value }))}
                  />
                </Field>
                <Field label="Measurement context">
                  <select
                    className={inputClass}
                    value={vitals.context}
                    onChange={(event) => setVitals((prev) => ({ ...prev, context: event.target.value }))}
                  >
                    <option>Routine monitoring</option>
                    <option>Patient reported symptoms</option>
                    <option>Post-medication monitoring</option>
                    <option>Clinical review requested</option>
                  </select>
                </Field>
                <Field label="Symptoms, observations and actions taken" full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={vitals.symptomsActions}
                    onChange={(event) => setVitals((prev) => ({ ...prev, symptomsActions: event.target.value }))}
                  />
                </Field>
                <Field label="Escalation">
                  <select
                    className={inputClass}
                    value={vitals.escalation}
                    onChange={(event) => setVitals((prev) => ({ ...prev, escalation: event.target.value }))}
                  >
                    <option>Not indicated</option>
                    <option>Psychiatric Doctor informed</option>
                    <option>Emergency pathway activated</option>
                    <option>Other clinician informed</option>
                  </select>
                </Field>
                <Field label="Person informed and time">
                  <input
                    className={inputClass}
                    placeholder="Name / role and time"
                    value={vitals.informed}
                    onChange={(event) => setVitals((prev) => ({ ...prev, informed: event.target.value }))}
                  />
                </Field>
                <Field label="Recorded by (name / role)">
                  <input className={inputClass} value={SIGNED_IN_NURSE} readOnly />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.vitals)}>
                  {busy.vitals ? 'Saving…' : 'Save vital signs'}
                </button>
              </div>
              <Feedback error={errors.vitals} notice={notices.vitals} />
            </form>
          </Panel>

          <Panel title="Recent observations" subtitle="Latest recorded vital signs across your patients.">
            <RecordsTable
              headers={[
                'Date / time',
                'Patient',
                'BP',
                'Pulse',
                'Temp',
                'SpO₂',
                'Context',
                'Recorded by',
                'Status',
              ]}
              empty="No vital signs recorded yet."
              rows={vitalsHistory.map((record) => [
                formatDate(record.occurredAt),
                display(record.data?.patient),
                display(record.data?.bloodPressure),
                display(record.data?.pulse),
                display(record.data?.temperature),
                record.data?.spo2 ? `${asText(record.data.spo2)}%` : '—',
                display(record.data?.context),
                display(record.data?.recordedBy),
                <StatusPill key="status" status={record.status || '—'} />,
              ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Medication Administration' && (
        <div className="space-y-5">
          <Notice>
            The nurse records what was administered, not what should be prescribed. Verify the current
            signed order, patient identity, allergies, dose, route, timing and required monitoring. Do
            not administer from an incomplete or unclear order; clarify with the authorised prescriber.
          </Notice>

          <Panel
            title="Patient / medication chart details"
            subtitle="Chart details are saved with each MAR entry for the medication record."
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Field label="Patient name" required>
                <input
                  className={inputClass}
                  placeholder="Full patient name"
                  value={mar.patientName}
                  onChange={(event) => setMar((prev) => ({ ...prev, patientName: event.target.value }))}
                />
              </Field>
              <Field label="Age / gender">
                <input
                  className={inputClass}
                  placeholder="As recorded"
                  value={mar.ageGender}
                  onChange={(event) => setMar((prev) => ({ ...prev, ageGender: event.target.value }))}
                />
              </Field>
              <Field label="Diagnosis (from clinical record)">
                <input
                  className={inputClass}
                  placeholder="Authorised diagnosis"
                  value={mar.diagnosis}
                  onChange={(event) => setMar((prev) => ({ ...prev, diagnosis: event.target.value }))}
                />
              </Field>
              <Field label="Ward / clinic">
                <select
                  className={inputClass}
                  value={mar.wardArea}
                  onChange={(event) => setMar((prev) => ({ ...prev, wardArea: event.target.value }))}
                >
                  {PSYCHIATRIC_NURSE.wardAreas.map((option) => (
                    <option key={option}>{option}</option>
                  ))}
                </select>
              </Field>
              <Field label="Attending clinician / prescriber">
                <input
                  className={inputClass}
                  placeholder="Responsible clinician / prescriber"
                  value={mar.attendingClinician}
                  onChange={(event) => setMar((prev) => ({ ...prev, attendingClinician: event.target.value }))}
                />
              </Field>
              <Field label="Admission date">
                <input
                  type="date"
                  className={inputClass}
                  value={mar.admissionDate}
                  onChange={(event) => setMar((prev) => ({ ...prev, admissionDate: event.target.value }))}
                />
              </Field>
            </div>
          </Panel>

          <Panel title="Medication Administration Log" subtitle="Record each scheduled administration separately, following a valid authorised medication order.">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitMar();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Date" required>
                  <input
                    type="date"
                    className={inputClass}
                    required
                    value={mar.date}
                    onChange={(event) => setMar((prev) => ({ ...prev, date: event.target.value }))}
                  />
                </Field>
                <Field label="Time" required>
                  <input
                    type="time"
                    className={inputClass}
                    required
                    value={mar.time}
                    onChange={(event) => setMar((prev) => ({ ...prev, time: event.target.value }))}
                  />
                </Field>
                <Field label="Medication" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="As written on authorised order"
                    value={mar.medication}
                    onChange={(event) => setMar((prev) => ({ ...prev, medication: event.target.value }))}
                  />
                </Field>
                <Field label="Dose" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Prescribed dose"
                    value={mar.dose}
                    onChange={(event) => setMar((prev) => ({ ...prev, dose: event.target.value }))}
                  />
                </Field>
                <Field label="Route" required>
                  <select
                    className={inputClass}
                    value={mar.route}
                    onChange={(event) => setMar((prev) => ({ ...prev, route: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.medicationRoutes.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Frequency">
                  <input
                    className={inputClass}
                    placeholder="As prescribed"
                    value={mar.frequency}
                    onChange={(event) => setMar((prev) => ({ ...prev, frequency: event.target.value }))}
                  />
                </Field>
                <Field label="Indication">
                  <input
                    className={inputClass}
                    placeholder="As documented on order"
                    value={mar.indication}
                    onChange={(event) => setMar((prev) => ({ ...prev, indication: event.target.value }))}
                  />
                </Field>
                <Field label="Given by">
                  <input className={inputClass} value={SIGNED_IN_NURSE} readOnly />
                </Field>
                <Field label="Outcome" required>
                  <select
                    className={inputClass}
                    value={mar.outcome}
                    onChange={(event) => setMar((prev) => ({ ...prev, outcome: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.administrationOutcomes.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Remarks" full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    placeholder="Administration outcome, refusal, omission, withheld dose, reason and action / escalation"
                    value={mar.remarks}
                    onChange={(event) => setMar((prev) => ({ ...prev, remarks: event.target.value }))}
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.mar)}>
                  {busy.mar ? 'Saving…' : 'Add MAR entry'}
                </button>
              </div>
              <Feedback error={errors.mar} notice={notices.mar} />
            </form>

            <div className="mt-5">
              <RecordsTable
                headers={[
                  'Date',
                  'Time',
                  'Medication',
                  'Dose',
                  'Route',
                  'Frequency',
                  'Indication',
                  'Given by',
                  'Outcome',
                  'Remarks',
                ]}
                empty="No MAR entries have been recorded."
                rows={marHistory.map((record) => [
                  display(record.data?.date),
                  display(record.data?.time),
                  display(record.data?.medication),
                  display(record.data?.dose),
                  display(record.data?.route),
                  display(record.data?.frequency),
                  display(record.data?.indication),
                  display(record.data?.givenBy),
                  <StatusPill key="status" status={record.status || '—'} />,
                  display(record.data?.remarks),
                ])}
              />
            </div>
          </Panel>
        </div>
      )}

      {active === 'PRN Medication' && (
        <div className="space-y-5">
          <Panel
            title="PRN Medication Record"
            subtitle="Complete this section whenever a PRN medicine is administered. Record the reason, reassessment and effect after one hour, as shown on Calyvia's paper form."
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitPrn();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Date" required>
                  <input
                    type="date"
                    className={inputClass}
                    required
                    value={prn.date}
                    onChange={(event) => setPrn((prev) => ({ ...prev, date: event.target.value }))}
                  />
                </Field>
                <Field label="Time" required>
                  <input
                    type="time"
                    className={inputClass}
                    required
                    value={prn.time}
                    onChange={(event) => setPrn((prev) => ({ ...prev, time: event.target.value }))}
                  />
                </Field>
                <Field label="PRN medication" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="As prescribed on PRN order"
                    value={prn.medication}
                    onChange={(event) => setPrn((prev) => ({ ...prev, medication: event.target.value }))}
                  />
                </Field>
                <Field label="Dose" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Prescribed dose"
                    value={prn.dose}
                    onChange={(event) => setPrn((prev) => ({ ...prev, dose: event.target.value }))}
                  />
                </Field>
                <Field label="Reason given" required>
                  <select
                    className={inputClass}
                    value={prn.reasonGiven}
                    onChange={(event) => setPrn((prev) => ({ ...prev, reasonGiven: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.prnReasons.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Effect after 1 hour" required>
                  <select
                    className={inputClass}
                    value={prn.effectAfter1hr}
                    onChange={(event) => setPrn((prev) => ({ ...prev, effectAfter1hr: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.prnEffects.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Reason detail (patient symptoms / indication)" required full>
                  <textarea
                    className={inputClass}
                    rows={2}
                    required
                    placeholder="Patient symptoms / indication and reason for administration"
                    value={prn.reasonDetail}
                    onChange={(event) => setPrn((prev) => ({ ...prev, reasonDetail: event.target.value }))}
                  />
                </Field>
                <Field label="Reassessment after 1 hour" required full>
                  <textarea
                    className={inputClass}
                    rows={2}
                    required
                    placeholder="Reassess and document response; if not effective or concerns arise, escalate as clinically appropriate"
                    value={prn.effectNotes}
                    onChange={(event) => setPrn((prev) => ({ ...prev, effectNotes: event.target.value }))}
                  />
                </Field>
                <Field label="Given by">
                  <input className={inputClass} value={SIGNED_IN_NURSE} readOnly />
                </Field>
                <Field label="Prescriber / PRN order reference">
                  <input
                    className={inputClass}
                    placeholder="Reference current authorised PRN order"
                    value={prn.orderReference}
                    onChange={(event) => setPrn((prev) => ({ ...prev, orderReference: event.target.value }))}
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.prn)}>
                  {busy.prn ? 'Saving…' : 'Add PRN record'}
                </button>
              </div>
              <Feedback error={errors.prn} notice={notices.prn} />
            </form>

            <div className="mt-5">
              <RecordsTable
                headers={[
                  'Date',
                  'Time',
                  'PRN medication',
                  'Dose',
                  'Reason given',
                  'Effect after 1hr',
                  'Given by',
                  'Order reference',
                ]}
                empty="No PRN records have been added."
                rows={prnHistory.map((record) => [
                  display(record.data?.date),
                  display(record.data?.time),
                  display(record.data?.medication),
                  display(record.data?.dose),
                  display(
                    [record.data?.reasonGiven, record.data?.reasonDetail]
                      .filter((part) => asText(part).trim())
                      .join(' — '),
                  ),
                  display(
                    [record.data?.effectAfter1hr, record.data?.effectNotes]
                      .filter((part) => asText(part).trim())
                      .join(' — '),
                  ),
                  display(record.data?.givenBy),
                  display(record.data?.orderReference),
                ])}
              />
            </div>
          </Panel>
        </div>
      )}

      {active === 'Observations & Care Tasks' && (
        <div className="space-y-5">
          <Panel
            title="Observation Records"
            subtitle="Record scheduled and event-based observations according to an authorised care plan."
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitObservation();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Patient ID / name"
                    value={observation.patient}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, patient: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Date & time" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    required
                    value={observation.dateTime}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, dateTime: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Observation type" required>
                  <select
                    className={inputClass}
                    value={observation.observationType}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, observationType: event.target.value }))
                    }
                  >
                    {PSYCHIATRIC_NURSE.observationTypes.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Observation level / frequency">
                  <select
                    className={inputClass}
                    value={observation.level}
                    onChange={(event) => setObservation((prev) => ({ ...prev, level: event.target.value }))}
                  >
                    <option>As per authorised care plan</option>
                    <option>Routine</option>
                    <option>Enhanced — authorised plan required</option>
                    <option>Other documented plan</option>
                  </select>
                </Field>
                <Field label="Patient location / activity">
                  <input
                    className={inputClass}
                    placeholder="Record factual location/activity"
                    value={observation.locationActivity}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, locationActivity: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Recorded by (name / role / time)">
                  <input
                    className={inputClass}
                    placeholder="Name / role and time"
                    value={observation.recordedBy}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, recordedBy: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Presentation and behaviour observed" required full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    required
                    value={observation.presentation}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, presentation: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Engagement / interaction">
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={observation.engagement}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, engagement: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Concerns identified">
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={observation.concerns}
                    onChange={(event) => setObservation((prev) => ({ ...prev, concerns: event.target.value }))}
                  />
                </Field>
                <Field label="Action taken">
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={observation.actionTaken}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, actionTaken: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Escalated to / time">
                  <input
                    className={inputClass}
                    placeholder="Name, role and time"
                    value={observation.escalatedTo}
                    onChange={(event) =>
                      setObservation((prev) => ({ ...prev, escalatedTo: event.target.value }))
                    }
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.observation)}>
                  {busy.observation ? 'Saving…' : 'Save observation'}
                </button>
              </div>
              <Feedback error={errors.observation} notice={notices.observation} />
            </form>

            <div className="mt-5">
              <RecordsTable
                headers={[
                  'Date / time',
                  'Patient',
                  'Type',
                  'Level / frequency',
                  'Location / activity',
                  'Presentation',
                  'Escalated to',
                  'Status',
                ]}
                empty="No observations recorded yet."
                rows={observationHistory.map((record) => [
                  formatDate(record.occurredAt),
                  display(record.data?.patient),
                  display(record.data?.observationType),
                  display(record.data?.level),
                  display(record.data?.locationActivity),
                  display(record.data?.presentation),
                  display(record.data?.escalatedTo),
                  <StatusPill key="status" status={record.status || '—'} />,
                ])}
              />
            </div>
          </Panel>

          <Panel
            title="Nursing Care Tasks — shift task checklist"
            subtitle="Track routine nursing duties and patient-specific actions from the care plan."
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitTask();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Task" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="e.g. Morning vital signs"
                    value={task.task}
                    onChange={(event) => setTask((prev) => ({ ...prev, task: event.target.value }))}
                  />
                </Field>
                <Field label="Timing">
                  <input
                    className={inputClass}
                    placeholder="e.g. 07:00–09:00 or As prescribed"
                    value={task.timing}
                    onChange={(event) => setTask((prev) => ({ ...prev, timing: event.target.value }))}
                  />
                </Field>
                <Field label="Patient / area">
                  <input
                    className={inputClass}
                    placeholder="Patients due / ward area"
                    value={task.patientArea}
                    onChange={(event) => setTask((prev) => ({ ...prev, patientArea: event.target.value }))}
                  />
                </Field>
                <Field label="Assigned to">
                  <input
                    className={inputClass}
                    placeholder="On-duty nurse"
                    value={task.assignedTo}
                    onChange={(event) => setTask((prev) => ({ ...prev, assignedTo: event.target.value }))}
                  />
                </Field>
                <Field label="Status">
                  <select
                    className={inputClass}
                    value={task.status}
                    onChange={(event) => setTask((prev) => ({ ...prev, status: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.careTaskStatuses.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.task)}>
                  {busy.task ? 'Saving…' : 'Add care task'}
                </button>
              </div>
              <Feedback error={errors.task} notice={notices.task} />
            </form>

            <div className="mt-5">
              <RecordsTable
                headers={['Task', 'Timing', 'Patient / area', 'Assigned to', 'Status', 'Mark complete']}
                empty="No nursing care tasks on the checklist yet."
                rows={taskHistory.map((record) => {
                  const key = `task-${record.id}`;
                  const done = ['Completed', 'Not completed'].includes(asText(record.status));
                  return [
                    display(record.data?.task || record.title),
                    display(record.data?.timing),
                    display(record.data?.patientArea),
                    display(record.data?.assignedTo),
                    <StatusPill key="status" status={record.status || '—'} />,
                    done ? (
                      '—'
                    ) : (
                      <input
                        key="check"
                        type="checkbox"
                        aria-label={`Mark ${asText(record.data?.task || record.title)} complete`}
                        className="h-4 w-4 accent-primary"
                        disabled={Boolean(busy[key])}
                        onChange={() => void completeTask(record)}
                      />
                    ),
                  ];
                })}
              />
              <Feedback
                error={taskHistory.map((record) => errors[`task-${record.id}`]).find(Boolean)}
                notice={taskHistory.map((record) => notices[`task-${record.id}`]).find(Boolean)}
              />
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">
              The live system should generate patient-specific tasks from approved orders and care
              plans, with due times and escalation for overdue tasks.
            </p>
          </Panel>
        </div>
      )}

      {active === 'Handover & Alerts' && (
        <div className="space-y-5">
          <Panel
            title="Shift Handover"
            subtitle="Structured handover between outgoing and incoming nursing staff."
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitHandover();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Handover date" required>
                  <input
                    type="date"
                    className={inputClass}
                    required
                    value={handover.date}
                    onChange={(event) => setHandover((prev) => ({ ...prev, date: event.target.value }))}
                  />
                </Field>
                <Field label="Shift" required>
                  <select
                    className={inputClass}
                    value={handover.shift}
                    onChange={(event) => setHandover((prev) => ({ ...prev, shift: event.target.value }))}
                  >
                    <option>Day shift</option>
                    <option>Night shift</option>
                    <option>Other</option>
                  </select>
                </Field>
                <Field label="Outgoing nurse (nurse handing over)" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Name"
                    value={handover.outgoingNurse}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, outgoingNurse: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Incoming nurse" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Name"
                    value={handover.incomingNurse}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, incomingNurse: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Patient-by-patient clinical summary (patients reviewed)" required full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    required
                    placeholder="Use patient ID; current presentation, monitoring, medication due, changes and pending actions."
                    value={handover.patientsReviewed}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, patientsReviewed: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Incidents, risks or escalations">
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={handover.incidentsRisks}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, incidentsRisks: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Outstanding tasks / actions / reviews" required>
                  <textarea
                    className={inputClass}
                    rows={2}
                    required
                    value={handover.outstandingActions}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, outstandingActions: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Equipment, stock or operational issues">
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={handover.operationalIssues}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, operationalIssues: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Handover acknowledgement / verbal handover confirmation">
                  <select
                    className={inputClass}
                    value={handover.acknowledgement}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, acknowledgement: event.target.value }))
                    }
                  >
                    {HANDOVER_ACKNOWLEDGEMENTS.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.handover)}>
                  {busy.handover ? 'Saving…' : 'Save handover'}
                </button>
              </div>
              <Feedback error={errors.handover} notice={notices.handover} />
            </form>

            <div className="mt-5">
              <RecordsTable
                headers={[
                  'Date',
                  'Shift',
                  'Outgoing nurse',
                  'Incoming nurse',
                  'Patients reviewed',
                  'Outstanding actions',
                  'Status',
                ]}
                empty="No shift handovers recorded."
                rows={handoverHistory.map((record) => [
                  display(record.data?.date),
                  display(record.data?.shift),
                  display(record.data?.outgoingNurse),
                  display(record.data?.incomingNurse),
                  display(record.data?.patientsReviewed),
                  display(record.data?.outstandingActions),
                  <StatusPill key="status" status={record.status || '—'} />,
                ])}
              />
            </div>
          </Panel>

          <Panel
            title="Clinical Alerts & Escalations"
            subtitle="Document concerns, direct communication and acknowledgement by the receiving clinician."
          >
            <Notice>
              Urgent or emergency concerns require immediate direct action using the facility's
              approved escalation and emergency procedures. Submitting a portal alert is not a
              substitute for calling or physically contacting the responsible clinician.
            </Notice>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitAlert();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input
                    className={inputClass}
                    required
                    placeholder="Patient ID / name"
                    value={alert.patient}
                    onChange={(event) => setAlert((prev) => ({ ...prev, patient: event.target.value }))}
                  />
                </Field>
                <Field label="Date & time" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    required
                    value={alert.dateTime}
                    onChange={(event) => setAlert((prev) => ({ ...prev, dateTime: event.target.value }))}
                  />
                </Field>
                <Field label="Category" required>
                  <select
                    className={inputClass}
                    value={alert.category}
                    onChange={(event) => setAlert((prev) => ({ ...prev, category: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.alertCategories.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Severity / priority" required>
                  <select
                    className={inputClass}
                    value={alert.severity}
                    onChange={(event) => setAlert((prev) => ({ ...prev, severity: event.target.value }))}
                  >
                    {PSYCHIATRIC_NURSE.alertSeverities.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Escalate to" required>
                  <select
                    className={inputClass}
                    value={alert.escalateTo}
                    onChange={(event) => setAlert((prev) => ({ ...prev, escalateTo: event.target.value }))}
                  >
                    <option>Psychiatric Doctor</option>
                    <option>On-call / responsible clinician</option>
                    <option>Emergency response pathway</option>
                    <option>Clinical team</option>
                  </select>
                </Field>
                <Field label="Person contacted and time">
                  <input
                    className={inputClass}
                    placeholder="Name / role / time"
                    value={alert.personContacted}
                    onChange={(event) => setAlert((prev) => ({ ...prev, personContacted: event.target.value }))}
                  />
                </Field>
                <Field label="Concern / reason for escalation" required full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    required
                    value={alert.concern}
                    onChange={(event) => setAlert((prev) => ({ ...prev, concern: event.target.value }))}
                  />
                </Field>
                <Field label="Immediate actions already taken" required full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    required
                    value={alert.immediateActions}
                    onChange={(event) => setAlert((prev) => ({ ...prev, immediateActions: event.target.value }))}
                  />
                </Field>
                <Field label="Raised by (name / role / time)">
                  <input
                    className={inputClass}
                    placeholder="Name / role / time"
                    value={alert.raisedBy}
                    onChange={(event) => setAlert((prev) => ({ ...prev, raisedBy: event.target.value }))}
                  />
                </Field>
                <Field label="Acknowledgement status">
                  <select
                    className={inputClass}
                    value={alert.acknowledgement}
                    onChange={(event) => setAlert((prev) => ({ ...prev, acknowledgement: event.target.value }))}
                  >
                    {ALERT_ACKNOWLEDGEMENTS.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.alert)}>
                  {busy.alert ? 'Saving…' : 'Record alert'}
                </button>
              </div>
              <Feedback error={errors.alert} notice={notices.alert} />
            </form>

            <div className="mt-5">
              <RecordsTable
                headers={[
                  'Date / time',
                  'Patient',
                  'Category',
                  'Severity',
                  'Escalated to',
                  'Concern',
                  'Raised by',
                  'Status',
                ]}
                empty="No clinical alerts recorded."
                rows={alertHistory.map((record) => [
                  formatDate(record.occurredAt),
                  display(record.data?.patient),
                  display(record.data?.category),
                  display(record.data?.severity),
                  display(record.data?.escalateTo),
                  display(record.data?.concern),
                  display(record.data?.raisedBy),
                  <StatusPill key="status" status={record.status || '—'} />,
                ])}
              />
            </div>
          </Panel>
        </div>
      )}

      {active === 'Nursing Reports' && (
        <div className="space-y-5">
          {!isManagement && (
            <Panel
              title="Nursing Reports"
              subtitle="Prepare nursing summaries for authorised clinical review and continuity of care. Submitted reports reach the Director."
            >
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitReport();
                }}
              >
                <div className="grid gap-4 md:grid-cols-2">
                  <Field label="Patient">
                    <input
                      className={inputClass}
                      placeholder="Patient ID / name"
                      value={reportForm.patient}
                      onChange={(event) =>
                        setReportForm((prev) => ({ ...prev, patient: event.target.value }))
                      }
                    />
                  </Field>
                  <Field label="Report type">
                    <select
                      className={inputClass}
                      value={reportForm.reportType}
                      onChange={(event) =>
                        setReportForm((prev) => ({ ...prev, reportType: event.target.value }))
                      }
                    >
                      {REPORT_TYPES.map((option) => (
                        <option key={option}>{option}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Period from">
                    <input
                      type="date"
                      className={inputClass}
                      value={reportForm.periodStart}
                      onChange={(event) =>
                        setReportForm((prev) => ({ ...prev, periodStart: event.target.value }))
                      }
                    />
                  </Field>
                  <Field label="Period to">
                    <input
                      type="date"
                      className={inputClass}
                      value={reportForm.periodEnd}
                      onChange={(event) =>
                        setReportForm((prev) => ({ ...prev, periodEnd: event.target.value }))
                      }
                    />
                  </Field>
                  <Field
                    label="Physical health and monitoring summary / nursing interventions and patient response"
                    required
                    full
                  >
                    <textarea
                      className={`${inputClass} min-h-[110px]`}
                      required
                      value={reportForm.summary}
                      onChange={(event) =>
                        setReportForm((prev) => ({ ...prev, summary: event.target.value }))
                      }
                    />
                  </Field>
                  <Field label="Medication administration issues / adverse effects (challenges)">
                    <textarea
                      className={`${inputClass} min-h-[110px]`}
                      value={reportForm.challenges}
                      onChange={(event) =>
                        setReportForm((prev) => ({ ...prev, challenges: event.target.value }))
                      }
                    />
                  </Field>
                  <Field label="Outstanding concerns, referrals and recommendations (next steps)">
                    <textarea
                      className={`${inputClass} min-h-[110px]`}
                      value={reportForm.nextSteps}
                      onChange={(event) =>
                        setReportForm((prev) => ({ ...prev, nextSteps: event.target.value }))
                      }
                    />
                  </Field>
                  <Field label="Notes" full>
                    <textarea
                      className={inputClass}
                      rows={3}
                      value={reportForm.notes}
                      onChange={(event) => setReportForm((prev) => ({ ...prev, notes: event.target.value }))}
                    />
                  </Field>
                </div>
                <div className="mt-4 flex justify-end gap-2">
                  <button type="button" className={secondaryButton} onClick={() => window.print()}>
                    Print current view
                  </button>
                  <button type="submit" className={primaryButton} disabled={Boolean(busy.report)}>
                    {busy.report ? 'Submitting…' : 'Submit nursing report'}
                  </button>
                </div>
                <Feedback error={errors.report} notice={notices.report} />
              </form>
            </Panel>
          )}

          {isManagement && (
            <Panel
              title="Director's review notes"
              subtitle="Saved against the selected review period for the psychiatric nursing function."
            >
              <div className="grid gap-4 md:grid-cols-3">
                <Field label="From">
                  <input
                    type="date"
                    className={inputClass}
                    value={from}
                    onChange={(event) => setFrom(event.target.value)}
                  />
                </Field>
                <Field label="To">
                  <input
                    type="date"
                    className={inputClass}
                    value={to}
                    onChange={(event) => setTo(event.target.value)}
                  />
                </Field>
                <div className="flex items-end">
                  <button type="button" className={primaryButton} onClick={() => setApplied({ from, to })}>
                    Apply
                  </button>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Reporting period: {applied.from || 'start'} to {applied.to || 'today'}.
              </p>
              <textarea
                className={`${inputClass} mt-3 min-h-[110px]`}
                placeholder="Record the Director's review, decisions and required follow-up."
                value={reviewNotes}
                onChange={(event) => setReviewNotes(event.target.value)}
              />
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  className={primaryButton}
                  disabled={Boolean(busy.review)}
                  onClick={() => void saveReviewNotes()}
                >
                  {busy.review ? 'Saving…' : 'Save review notes'}
                </button>
              </div>
              <Feedback error={errors.review} notice={notices.review} />
            </Panel>
          )}

          <Panel
            title="Submitted nursing reports"
            subtitle="Work reports submitted for this domain and visible to the Director."
          >
            <RecordsTable
              headers={[
                'Report type',
                'Period',
                'Summary',
                'Challenges',
                'Next steps',
                'Notes',
                'Submitted',
              ]}
              empty="No nursing reports have been submitted."
              rows={reports.map((report) => [
                display(report.reportType),
                `${report.periodStart || '—'} to ${report.periodEnd || '—'}`,
                display(report.summary),
                display(report.challenges),
                display(report.nextSteps),
                display(report.notes),
                formatDate(report.createdAt),
              ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Records Review' && isManagement && (
        <div className="space-y-5">
          <Panel
            title="Nursing records review"
            subtitle="Review every nursing record in the selected period and sign off entries submitted for review."
            actions={
              <div className="flex flex-wrap gap-2">
                <button type="button" className={secondaryButton} onClick={exportCsv}>
                  Export CSV
                </button>
                <button type="button" className={secondaryButton} onClick={() => window.print()}>
                  Print report
                </button>
              </div>
            }
          >
            <div className="grid gap-4 md:grid-cols-3">
              <Field label="From">
                <input
                  type="date"
                  className={inputClass}
                  value={from}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </Field>
              <Field label="To">
                <input
                  type="date"
                  className={inputClass}
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                />
              </Field>
              <div className="flex items-end">
                <button type="button" className={primaryButton} onClick={() => setApplied({ from, to })}>
                  Apply
                </button>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Reporting period: {applied.from || 'start'} to {applied.to || 'today'}. Review posture:
              the Director / Facility Manager confirms or resolves entries; nursing staff record the
              day-to-day work.
            </p>
          </Panel>

          <Panel title="Records in period" subtitle="All psychiatric nursing records, newest first.">
            <RecordsTable
              headers={['Date', 'Type', 'Title', 'Patient', 'Status', 'Review action']}
              empty="No nursing records in the selected period."
              rows={filteredRecords.map((record) => {
                const key = `review-${record.id}`;
                const canReviewKardex =
                  record.recordType === RECORD_TYPE.KARDEX && asText(record.status) === 'Submitted for Review';
                const canResolveAlert =
                  record.recordType === RECORD_TYPE.ALERT && !isClosedAlert(record);
                const actionNode = canReviewKardex ? (
                  <button
                    key="review"
                    type="button"
                    className={secondaryButton}
                    disabled={Boolean(busy[key])}
                    onClick={() =>
                      void reviewRecord(record, 'Reviewed', key, 'Kardex entry marked reviewed.')
                    }
                  >
                    {busy[key] ? 'Saving…' : 'Mark reviewed'}
                  </button>
                ) : canResolveAlert ? (
                  <button
                    key="resolve"
                    type="button"
                    className={secondaryButton}
                    disabled={Boolean(busy[key])}
                    onClick={() =>
                      void reviewRecord(record, 'Resolved', key, 'Clinical alert resolved.')
                    }
                  >
                    {busy[key] ? 'Saving…' : 'Resolve'}
                  </button>
                ) : (
                  '—'
                );
                return [
                  formatDate(record.occurredAt),
                  record.recordType.replace(/_/g, ' '),
                  display(record.title),
                  display(record.data?.patientName || record.data?.patient),
                  <StatusPill key="status" status={record.status || '—'} />,
                  actionNode,
                ];
              })}
            />
            {filteredRecords.some((record) => errors[`review-${record.id}`]) && (
              <Feedback
                error={filteredRecords
                  .map((record) => errors[`review-${record.id}`])
                  .find((message) => Boolean(message))}
              />
            )}
          </Panel>
        </div>
      )}
    </div>
  );
}
