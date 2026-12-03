'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  workforceApi,
  type WorkforceOverview,
  type WorkforceRecord,
  type WorkforceReport,
} from './api';
import { COUNSELLOR, today } from './constants';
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

export interface CounsellorWorkspaceProps {
  token: string | null;
  apiUrl: string;
  isManagement?: boolean;
}

type Tab =
  | 'Dashboard'
  | 'Assessment'
  | 'Recovery Plan'
  | 'Sessions'
  | 'Family & Referrals'
  | 'Work Report';

const RECORD_TYPE = {
  ASSESSMENT: 'ASSESSMENT',
  RECOVERY_PLAN: 'RECOVERY_PLAN',
  SESSION: 'SESSION',
  APPOINTMENT: 'APPOINTMENT',
  GROUP_SESSION: 'GROUP_SESSION',
  FAMILY_SUPPORT: 'FAMILY_SUPPORT',
  PROGRESS_REPORT: 'PROGRESS_REPORT',
  REFERRAL: 'REFERRAL',
  OVERSIGHT: 'OVERSIGHT',
} as const;

// Statuses accepted by the workforce API for this domain. Only staff-settable
// values are offered here; "Reviewed" sign-off stays with the Director / manager.
const ASSESSMENT_STATUS = 'Submitted for Review';
const PLAN_STATUS = 'Agreed with patient';
const APPOINTMENT_STATUS = 'Scheduled';
const GROUP_STATUS = 'Held';

const CONSENT_STATUSES = ['Consent documented', 'Consent pending', 'Not obtained — reason recorded'];
const SESSION_MODES = ['In person', 'Telephone', 'Video (approved platform)'];
const RISK_CHOICES = ['No concern identified in this session', 'Yes — escalation initiated', 'Requires clinical team discussion'];
const CLINICAL_REFERRAL_CHOICES = ['No referral indicated at this time', 'Refer to Psychiatric Doctor', 'Refer to Psychiatric Nurse', 'Discuss with clinical team'];
const COUNSELLOR_ROLES = ['Primary counsellor', 'Supporting counsellor'];
const APPOINTMENT_TYPES = ['Individual counselling', 'Family support', 'Review', 'Group counselling'];
const REMINDERS = ['Notify counsellor', 'Notify counsellor and authorised care team'];
const FAMILY_CONSENTS = ['Consent confirmed and documented', 'Consent not confirmed', 'Safeguarding exception — document basis'];
const FAMILY_STATUSES = ['Planned', 'Held', 'Follow-up required', 'Completed'];
const REFERRAL_TARGETS = ['Psychiatric Doctor', 'Psychiatric Nurse', 'Clinical team', 'Facility Manager (operational)'];
const REPORT_TYPES = ['Daily Summary', 'Weekly Summary', 'Monthly Summary', 'Case Review Summary', 'Other'];

const primaryButton =
  'inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60';
const secondaryButton =
  'inline-flex items-center justify-center rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface disabled:opacity-60';

const asText = (value: unknown): string => (value === null || value === undefined ? '' : String(value));

const clip = (value: unknown, max = 110): string => {
  const text = asText(value);
  if (!text) return '—';
  return text.length > max ? `${text.slice(0, max)}…` : text;
};

const toIso = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
};

const errorMessage = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.';

const metricValue = (overview: WorkforceOverview | null, ...keys: string[]): number | undefined => {
  if (!overview?.metrics) return undefined;
  for (const key of keys) {
    const value = overview.metrics[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return undefined;
};

const pad = (value: number): string => String(value).padStart(2, '0');

const localDateTime = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const nowLocal = (): string => localDateTime(new Date());

const patientOf = (record: WorkforceRecord): string =>
  asText(record.data?.patient || record.data?.patientId || record.data?.patientName || record.data?.patientRef);

// Management reviews the caseload and work reports; staff record the day-to-day work.
const tabsFor = (isManagement: boolean): Tab[] =>
  isManagement
    ? ['Dashboard', 'Work Report']
    : ['Dashboard', 'Assessment', 'Recovery Plan', 'Sessions', 'Family & Referrals', 'Work Report'];

function Feedback({ error, notice }: { error?: string; notice?: string }) {
  return (
    <>
      {error && (
        <p aria-live="polite" className="mt-3 rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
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
    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-300">
      {children}
    </div>
  );
}

export default function CounsellorWorkspace({ token, apiUrl, isManagement = false }: CounsellorWorkspaceProps) {
  const [active, setActive] = useState<Tab>('Dashboard');
  const [overview, setOverview] = useState<WorkforceOverview | null>(null);
  const [records, setRecords] = useState<WorkforceRecord[]>([]);
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const [assessment, setAssessment] = useState({
    patient: '', assessmentType: COUNSELLOR.assessmentTypes[0], date: today(), consent: '',
    referralContext: COUNSELLOR.referralContexts[0], supportSystem: COUNSELLOR.supportSystems[0],
    source: COUNSELLOR.sourceOfInformation[0], presentation: COUNSELLOR.presentationStatus[0],
    concerns: '', history: '', substanceHistory: '', strengths: '', risk: '',
    clinicalReferral: CLINICAL_REFERRAL_CHOICES[0], summary: '',
  });
  const [plan, setPlan] = useState({
    patient: '', reviewDate: '', goals: '', objectives: '', interventions: '', responsible: '', reviewOutcome: '',
  });
  const [session, setSession] = useState({
    patient: '', sessionType: COUNSELLOR.sessionTypes[0], date: today(), time: '', duration: '',
    mode: SESSION_MODES[0], attendance: COUNSELLOR.attendance[0], riskChoice: RISK_CHOICES[0],
    focus: '', interventions: '', response: '', actions: '',
  });
  const [appointment, setAppointment] = useState({
    patient: '', counsellor: COUNSELLOR_ROLES[0], date: today(), time: '',
    type: APPOINTMENT_TYPES[0], reminder: REMINDERS[0], notes: '',
  });
  const [group, setGroup] = useState({
    date: today(), facilitator: '', topic: '', objectives: '', attendance: '', summary: '',
  });
  const [family, setFamily] = useState({
    patient: '', date: today(), participant: '', consent: FAMILY_CONSENTS[0], status: FAMILY_STATUSES[1],
    purpose: '', informationShared: '', actions: '',
  });
  const [referral, setReferral] = useState({
    patient: '', referredTo: REFERRAL_TARGETS[0], priority: COUNSELLOR.referralPriorities[0],
    reason: COUNSELLOR.escalationReasons[0], dateTime: nowLocal(), concern: '', actionsTaken: '', nextAction: '',
  });
  const [report, setReport] = useState({
    reportType: REPORT_TYPES[1], periodStart: '', periodEnd: '', summary: '', challenges: '', nextSteps: '', notes: '',
  });
  const [reviewNotes, setReviewNotes] = useState('');

  useEffect(() => {
    const allowed = tabsFor(isManagement);
    if (!allowed.includes(active)) setActive(allowed[0]);
  }, [active, isManagement]);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [overviewResult, recordsResult, reportsResult] = await Promise.allSettled([
      workforceApi.overview(apiUrl, token, 'COUNSELLOR'),
      workforceApi.records(apiUrl, token, { domain: 'COUNSELLOR' }),
      workforceApi.reports(apiUrl, token, 'COUNSELLOR'),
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

  const withBusy = async (key: string, work: () => Promise<void>, success: string): Promise<void> => {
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

  const stats = useMemo(() => {
    const byType = (type: string) => sortedRecords.filter((record) => record.recordType === type);
    const todayCount = (type: string) =>
      byType(type).filter((record) => asText(record.occurredAt).slice(0, 10) === today()).length;
    const patients = new Set(sortedRecords.map(patientOf).filter(Boolean));
    const documentationPending = sortedRecords.filter((record) => {
      const status = asText(record.status).toLowerCase();
      return status === 'draft' || status === 'submitted for review';
    }).length;
    const followUpsDue = sortedRecords.filter((record) => {
      const status = asText(record.status);
      return status === 'Follow-up required' || (record.recordType === RECORD_TYPE.REFERRAL && status !== 'Resolved' && status !== 'Closed');
    }).length;
    const openReferrals = byType(RECORD_TYPE.REFERRAL).filter(
      (record) => asText(record.status) !== 'Resolved' && asText(record.status) !== 'Closed',
    ).length;
    return {
      patientsUnderCare: metricValue(overview, 'patientsUnderCare', 'patients_under_care') ?? patients.size,
      appointmentsToday: metricValue(overview, 'appointmentsToday', 'appointments_today') ?? todayCount(RECORD_TYPE.APPOINTMENT),
      documentationPending: metricValue(overview, 'documentationPending', 'documentation_pending') ?? documentationPending,
      followUpsDue: metricValue(overview, 'followUpsDue', 'follow_ups_due') ?? followUpsDue,
      assessmentsRecorded: metricValue(overview, 'assessmentsRecorded', 'assessments_recorded') ?? byType(RECORD_TYPE.ASSESSMENT).length,
      sessionsRecorded: metricValue(overview, 'sessionsRecorded', 'sessions_recorded') ?? byType(RECORD_TYPE.SESSION).length,
      groupSessions: metricValue(overview, 'groupSessions', 'group_sessions') ?? byType(RECORD_TYPE.GROUP_SESSION).length,
      openReferrals: metricValue(overview, 'openReferrals', 'open_referrals') ?? openReferrals,
      reportsSubmitted: metricValue(overview, 'reportsSubmitted', 'reports_submitted') ?? reports.length,
    };
  }, [overview, reports, sortedRecords]);

  const alerts = useMemo(() => {
    if (overview?.alerts?.length) return overview.alerts;
    const derived: string[] = [];
    if (stats.openReferrals > 0) derived.push(`${stats.openReferrals} referral(s) / escalation(s) still open — track acknowledgement and action.`);
    if (stats.followUpsDue > 0) derived.push(`Contact assigned patient(s): ${stats.followUpsDue} follow-up(s) due.`);
    if (stats.documentationPending > 0) derived.push(`Complete documentation: ${stats.documentationPending} record(s) pending completion or review.`);
    return derived.length ? derived : ['No open care alerts at this time.'];
  }, [overview?.alerts, stats]);

  const recent = overview?.recent?.length ? overview.recent : sortedRecords.slice(0, 8);

  const todaysSchedule = useMemo(
    () =>
      sortedRecords.filter(
        (record) =>
          (record.recordType === RECORD_TYPE.APPOINTMENT || record.recordType === RECORD_TYPE.GROUP_SESSION) &&
          asText(record.occurredAt).slice(0, 10) === today(),
      ),
    [sortedRecords],
  );

  const submitAssessment = () =>
    withBusy(
      'assessment',
      async () => {
        if (!assessment.patient.trim()) throw new Error('Patient is required.');
        if (!assessment.date) throw new Error('Assessment date is required.');
        if (!assessment.consent) throw new Error('Consent status is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'COUNSELLOR',
          recordType: RECORD_TYPE.ASSESSMENT,
          title: `${assessment.assessmentType} — ${assessment.patient.trim()}`,
          status: ASSESSMENT_STATUS,
          occurredAt: toIso(assessment.date),
          data: {
            patient: assessment.patient.trim(), assessmentType: assessment.assessmentType, assessmentDate: assessment.date,
            consentStatus: assessment.consent, referralContext: assessment.referralContext, supportSystem: assessment.supportSystem,
            sourceOfInformation: assessment.source, presentation: assessment.presentation,
            presentingConcerns: assessment.concerns.trim(), psychosocialHistory: assessment.history.trim(),
            substanceBehaviourHistory: assessment.substanceHistory.trim(), strengthsNeeds: assessment.strengths.trim(),
            riskSafeguarding: assessment.risk.trim(), clinicalReferral: assessment.clinicalReferral,
            summaryNextSteps: assessment.summary.trim(),
          },
        });
        setAssessment((prev) => ({
          ...prev, patient: '', date: today(), consent: '', concerns: '', history: '',
          substanceHistory: '', strengths: '', risk: '', summary: '',
        }));
        await reload();
      },
      'Assessment saved and submitted for review.',
    );

  const submitPlan = () =>
    withBusy(
      'plan',
      async () => {
        if (!plan.patient.trim()) throw new Error('Patient is required.');
        if (!plan.goals.trim()) throw new Error("The patient's stated goals are required.");
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'COUNSELLOR',
          recordType: RECORD_TYPE.RECOVERY_PLAN,
          title: `Recovery plan — ${plan.patient.trim()}`,
          status: PLAN_STATUS,
          dueAt: plan.reviewDate ? toIso(plan.reviewDate) : undefined,
          data: {
            patient: plan.patient.trim(), planReviewDate: plan.reviewDate, goals: plan.goals.trim(),
            measurableObjectives: plan.objectives.trim(), interventions: plan.interventions.trim(),
            responsiblePersons: plan.responsible.trim(), reviewOutcome: plan.reviewOutcome.trim(),
          },
        });
        setPlan({ patient: '', reviewDate: '', goals: '', objectives: '', interventions: '', responsible: '', reviewOutcome: '' });
        await reload();
      },
      'Recovery plan saved.',
    );

  const submitSession = () =>
    withBusy(
      'session',
      async () => {
        if (!session.patient.trim()) throw new Error('Patient is required.');
        if (!session.date) throw new Error('Session date is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'COUNSELLOR',
          recordType: RECORD_TYPE.SESSION,
          title: `${session.sessionType} session — ${session.patient.trim()}`,
          status: session.attendance,
          occurredAt: toIso(session.time ? `${session.date}T${session.time}` : session.date),
          data: {
            patient: session.patient.trim(), sessionType: session.sessionType, sessionDate: session.date,
            sessionTime: session.time, durationMinutes: session.duration.trim(), mode: session.mode,
            attendance: session.attendance, focus: session.focus.trim(), interventions: session.interventions.trim(),
            patientResponse: session.response.trim(), agreedActions: session.actions.trim(), escalation: session.riskChoice,
          },
        });
        setSession((prev) => ({
          ...prev, patient: '', date: today(), time: '', duration: '', focus: '', interventions: '', response: '', actions: '',
        }));
        await reload();
      },
      'Session note saved.',
    );

  const submitAppointment = () =>
    withBusy(
      'appointment',
      async () => {
        if (!appointment.patient.trim()) throw new Error('Patient is required.');
        if (!appointment.date || !appointment.time) throw new Error('Appointment date and time are required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'COUNSELLOR',
          recordType: RECORD_TYPE.APPOINTMENT,
          title: `${appointment.type} — ${appointment.patient.trim()}`,
          status: APPOINTMENT_STATUS,
          occurredAt: toIso(`${appointment.date}T${appointment.time}`),
          data: {
            patient: appointment.patient.trim(), assignedCounsellor: appointment.counsellor,
            appointmentDate: appointment.date, appointmentTime: appointment.time, appointmentType: appointment.type,
            reminder: appointment.reminder, notes: appointment.notes.trim(),
          },
        });
        setAppointment((prev) => ({ ...prev, patient: '', date: today(), time: '', notes: '' }));
        await reload();
      },
      'Appointment scheduled.',
    );

  const submitGroup = () =>
    withBusy(
      'group',
      async () => {
        if (!group.topic.trim()) throw new Error('Group / topic is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'COUNSELLOR',
          recordType: RECORD_TYPE.GROUP_SESSION,
          title: group.topic.trim(),
          status: GROUP_STATUS,
          occurredAt: toIso(group.date),
          data: {
            groupTopic: group.topic.trim(), sessionDate: group.date, facilitator: group.facilitator.trim(),
            topicObjectives: group.objectives.trim(), attendance: group.attendance.trim(),
            participantIds: group.attendance.split('\n').map((line) => line.trim()).filter(Boolean),
            summary: group.summary.trim(),
          },
        });
        setGroup({ date: today(), facilitator: '', topic: '', objectives: '', attendance: '', summary: '' });
        await reload();
      },
      'Group session record saved.',
    );

  const submitFamily = () =>
    withBusy(
      'family',
      async () => {
        if (!family.patient.trim()) throw new Error('Patient is required.');
        if (!family.date) throw new Error('Meeting date is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'COUNSELLOR',
          recordType: RECORD_TYPE.FAMILY_SUPPORT,
          title: `Family support — ${family.patient.trim()}`,
          status: family.status,
          occurredAt: toIso(family.date),
          data: {
            patient: family.patient.trim(), meetingDate: family.date, familyParticipant: family.participant.trim(),
            consent: family.consent, purpose: family.purpose.trim(), informationShared: family.informationShared.trim(),
            followUpActions: family.actions.trim(),
          },
        });
        setFamily((prev) => ({
          ...prev, patient: '', date: today(), participant: '', purpose: '', informationShared: '', actions: '',
        }));
        await reload();
      },
      'Family support record saved.',
    );

  const submitReferral = () =>
    withBusy(
      'referral',
      async () => {
        if (!referral.patient.trim()) throw new Error('Patient is required.');
        if (!referral.concern.trim()) throw new Error('Reason for referral / concern is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'COUNSELLOR',
          recordType: RECORD_TYPE.REFERRAL,
          title: `${referral.priority} referral to ${referral.referredTo} — ${referral.patient.trim()}`,
          status: referral.priority === 'Emergency' ? 'Escalated' : 'Open',
          occurredAt: toIso(referral.dateTime || nowLocal()),
          data: {
            patient: referral.patient.trim(), referredTo: referral.referredTo, priority: referral.priority,
            escalationReason: referral.reason, reason: referral.concern.trim(),
            actionsTaken: referral.actionsTaken.trim(), nextAction: referral.nextAction.trim(),
          },
        });
        setReferral((prev) => ({ ...prev, patient: '', dateTime: nowLocal(), concern: '', actionsTaken: '', nextAction: '' }));
        await reload();
      },
      'Referral submitted for acknowledgement.',
    );

  const updateReferralStatus = (record: WorkforceRecord, status: string, key: string) =>
    withBusy(
      key,
      async () => {
        const updated = await workforceApi.updateRecord(apiUrl, token, record.id, { status });
        setRecords((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
      },
      `Referral marked ${status.toLowerCase()}.`,
    );

  const submitWorkReport = () =>
    withBusy(
      'report',
      async () => {
        if (!report.summary.trim()) throw new Error('A work summary is required.');
        await workforceApi.submitReport(apiUrl, token, {
          domain: 'COUNSELLOR',
          reportType: report.reportType,
          periodStart: report.periodStart || undefined,
          periodEnd: report.periodEnd || undefined,
          summary: report.summary.trim(),
          challenges: report.challenges.trim(),
          nextSteps: report.nextSteps.trim(),
          notes: report.notes.trim(),
        });
        setReport({ reportType: REPORT_TYPES[1], periodStart: '', periodEnd: '', summary: '', challenges: '', nextSteps: '', notes: '' });
        const refreshed = await workforceApi.reports(apiUrl, token, 'COUNSELLOR');
        setReports(refreshed || []);
      },
      'Work report submitted to the Director.',
    );

  const saveReviewNotes = () =>
    withBusy(
      'review',
      async () => {
        if (!reviewNotes.trim()) throw new Error("Enter the Director's review notes before saving.");
        await workforceApi.submitReport(apiUrl, token, {
          domain: 'COUNSELLOR',
          reportType: 'DIRECTOR_REVIEW',
          summary: 'Counsellor management review',
          notes: reviewNotes.trim(),
        });
        const refreshed = await workforceApi.reports(apiUrl, token, 'COUNSELLOR');
        setReports(refreshed || []);
      },
      "Director's review notes saved.",
    );

  const appointmentHistory = recordsOf(RECORD_TYPE.APPOINTMENT);
  const groupHistory = recordsOf(RECORD_TYPE.GROUP_SESSION);
  const referralHistory = recordsOf(RECORD_TYPE.REFERRAL);

  const reportRows = reports.map((item) => [
    item.reportType,
    `${item.periodStart || '—'} to ${item.periodEnd || '—'}`,
    clip(item.summary, 140),
    clip(item.challenges, 90),
    clip(item.nextSteps, 90),
    formatDate(item.createdAt),
  ]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-foreground">Counsellor Management</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Patient care · documentation · follow-up. Assessments, recovery plans, sessions, appointments,
            group work, family support, referrals and work reports.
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
          <Panel
            title="My Care Dashboard"
            subtitle={
              isManagement
                ? 'Read-only management review of the counsellor caseload, documentation and reports.'
                : 'A focused view of your assigned caseload, appointments and documentation.'
            }
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Patients under my care" value={stats.patientsUnderCare} />
              <StatCard label="Today's appointments" value={stats.appointmentsToday} />
              <StatCard label="Documentation pending" value={stats.documentationPending} />
              <StatCard label="Follow-ups due" value={stats.followUpsDue} />
              <StatCard label="Assessments recorded" value={stats.assessmentsRecorded} />
              <StatCard label="Sessions recorded" value={stats.sessionsRecorded} />
              <StatCard label="Group sessions" value={stats.groupSessions} />
              <StatCard label="Open referrals / escalations" value={stats.openReferrals} />
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Today's schedule" subtitle="Appointments and group sessions scheduled for today.">
              {todaysSchedule.length === 0 ? (
                <EmptyState>No appointments or group sessions are scheduled today.</EmptyState>
              ) : (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {todaysSchedule.map((record, index) => (
                    <li key={`${record.id || index}-${record.recordType}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-foreground">
                          {asText(record.data?.appointmentTime || record.data?.sessionTime)
                            ? `${asText(record.data?.appointmentTime || record.data?.sessionTime)} · `
                            : ''}
                          {asText(record.data?.appointmentType || record.data?.groupTopic || record.title) || record.recordType}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {patientOf(record) ? `Patient ${patientOf(record)}` : asText(record.data?.facilitator) || '—'}
                          {asText(record.data?.assignedCounsellor) ? ` · ${asText(record.data?.assignedCounsellor)}` : ''}
                        </p>
                      </div>
                      <StatusPill status={record.status || '—'} />
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Action required" subtitle="Follow-ups, open referrals and documentation to complete.">
              <ul className="space-y-2">
                {alerts.map((alert, index) => (
                  <li key={`${alert}-${index}`} className="rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground">
                    {alert}
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <Panel title="Recent records" subtitle="Newest counsellor records across the caseload.">
            <RecordsTable
              headers={['Date', 'Record', 'Title', 'Patient', 'Status']}
              empty="No counsellor records have been recorded yet."
              rows={recent.map((record) => [
                formatDate(record.occurredAt),
                record.recordType,
                clip(record.title, 70),
                patientOf(record) || '—',
                <StatusPill key="status" status={record.status || '—'} />,
              ])}
            />
          </Panel>

          {isManagement && (
            <Panel
              title="Caseload & documentation register"
              subtitle="Read-only review of counsellor records. Recording stays with the assigned counsellor."
            >
              <RecordsTable
                headers={['Date', 'Record', 'Title', 'Patient', 'Status', 'Recorded by']}
                empty="No counsellor records have been recorded yet."
                rows={sortedRecords.map((record) => [
                  formatDate(record.occurredAt),
                  record.recordType,
                  clip(record.title, 70),
                  patientOf(record) || '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                  asText(record.performedBy || record.assignedTo) || '—',
                ])}
              />
            </Panel>
          )}

          <Notice>
            Confidentiality reminder: access only records required for your role and assigned
            responsibilities. Use the escalation workflow for urgent clinical concerns; this prototype
            is not an emergency response system.
          </Notice>
        </div>
      )}

      {active === 'Assessment' && !isManagement && (
        <div className="space-y-5">
          <Notice>
            Record factual information, distinguish patient-reported information from professional
            observations, and document consent. This form is a workflow prototype, not a diagnostic
            instrument.
          </Notice>

          <Panel
            title="Initial & Review Assessment"
            subtitle="Structured documentation completed by the counsellor following the appropriate assessment process."
          >
            <form onSubmit={(event) => { event.preventDefault(); void submitAssessment(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input className={inputClass} value={assessment.patient} required placeholder="e.g. CW-104 · Patient name"
                    onChange={(event) => setAssessment({ ...assessment, patient: event.target.value })} />
                </Field>
                <Field label="Assessment type" required>
                  <select className={inputClass} value={assessment.assessmentType}
                    onChange={(event) => setAssessment({ ...assessment, assessmentType: event.target.value })}>
                    {COUNSELLOR.assessmentTypes.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Assessment date" required>
                  <input type="date" className={inputClass} value={assessment.date} required
                    onChange={(event) => setAssessment({ ...assessment, date: event.target.value })} />
                </Field>
                <Field label="Consent status" required>
                  <select className={inputClass} value={assessment.consent} required
                    onChange={(event) => setAssessment({ ...assessment, consent: event.target.value })}>
                    <option value="">Select consent status</option>
                    {CONSENT_STATUSES.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Referral context">
                  <select className={inputClass} value={assessment.referralContext}
                    onChange={(event) => setAssessment({ ...assessment, referralContext: event.target.value })}>
                    {COUNSELLOR.referralContexts.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Support systems">
                  <select className={inputClass} value={assessment.supportSystem}
                    onChange={(event) => setAssessment({ ...assessment, supportSystem: event.target.value })}>
                    {COUNSELLOR.supportSystems.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Source of information">
                  <select className={inputClass} value={assessment.source}
                    onChange={(event) => setAssessment({ ...assessment, source: event.target.value })}>
                    {COUNSELLOR.sourceOfInformation.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Presentation">
                  <select className={inputClass} value={assessment.presentation}
                    onChange={(event) => setAssessment({ ...assessment, presentation: event.target.value })}>
                    {COUNSELLOR.presentationStatus.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Presenting concerns / reason for referral" full>
                  <textarea className={inputClass} rows={3} value={assessment.concerns} placeholder="Record the patient's stated concerns and referral context."
                    onChange={(event) => setAssessment({ ...assessment, concerns: event.target.value })} />
                </Field>
                <Field label="Relevant psychosocial and family history" full>
                  <textarea className={inputClass} rows={3} value={assessment.history} placeholder="Relevant background, support systems and contextual factors."
                    onChange={(event) => setAssessment({ ...assessment, history: event.target.value })} />
                </Field>
                <Field label="Substance-use / behavioural history (where relevant)" full>
                  <textarea className={inputClass} rows={3} value={assessment.substanceHistory} placeholder="Document reported history, pattern, impact and source of information."
                    onChange={(event) => setAssessment({ ...assessment, substanceHistory: event.target.value })} />
                </Field>
                <Field label="Strengths, needs and protective factors" full>
                  <textarea className={inputClass} rows={3} value={assessment.strengths}
                    onChange={(event) => setAssessment({ ...assessment, strengths: event.target.value })} />
                </Field>
                <Field label="Risk or safeguarding concerns and action taken" full>
                  <textarea className={inputClass} rows={3} value={assessment.risk} placeholder="Document concerns, immediate action and escalation where applicable."
                    onChange={(event) => setAssessment({ ...assessment, risk: event.target.value })} />
                </Field>
                <Field label="Clinical / multidisciplinary referral required?" full>
                  <select className={inputClass} value={assessment.clinicalReferral}
                    onChange={(event) => setAssessment({ ...assessment, clinicalReferral: event.target.value })}>
                    {CLINICAL_REFERRAL_CHOICES.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Assessment summary and next steps" full>
                  <textarea className={inputClass} rows={3} value={assessment.summary}
                    onChange={(event) => setAssessment({ ...assessment, summary: event.target.value })} />
                </Field>
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button type="button" className={secondaryButton}
                  onClick={() => setAssessment((prev) => ({
                    ...prev, patient: '', date: today(), consent: '', concerns: '', history: '',
                    substanceHistory: '', strengths: '', risk: '', summary: '',
                  }))}>
                  Clear
                </button>
                <button type="submit" className={primaryButton} disabled={Boolean(busy.assessment)}>
                  {busy.assessment ? 'Saving…' : 'Save assessment'}
                </button>
              </div>
              <Feedback error={errors.assessment} notice={notices.assessment} />
            </form>
          </Panel>
        </div>
      )}

      {active === 'Recovery Plan' && !isManagement && (
        <div className="space-y-5">
          <Panel
            title="Individual Recovery Plan"
            subtitle="Goals and interventions agreed with the patient, reviewed over time and linked to session records."
          >
            <form onSubmit={(event) => { event.preventDefault(); void submitPlan(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input className={inputClass} value={plan.patient} required placeholder="e.g. CW-104 · Patient name"
                    onChange={(event) => setPlan({ ...plan, patient: event.target.value })} />
                </Field>
                <Field label="Plan review date">
                  <input type="date" className={inputClass} value={plan.reviewDate}
                    onChange={(event) => setPlan({ ...plan, reviewDate: event.target.value })} />
                </Field>
                <Field label="Patient's stated goals" full>
                  <textarea className={inputClass} rows={3} value={plan.goals} required placeholder="Goals agreed with the patient."
                    onChange={(event) => setPlan({ ...plan, goals: event.target.value })} />
                </Field>
                <Field label="Measurable objectives" full>
                  <textarea className={inputClass} rows={3} value={plan.objectives} placeholder="Define practical, observable objectives and target dates."
                    onChange={(event) => setPlan({ ...plan, objectives: event.target.value })} />
                </Field>
                <Field label="Counselling interventions / support actions" full>
                  <textarea className={inputClass} rows={3} value={plan.interventions}
                    onChange={(event) => setPlan({ ...plan, interventions: event.target.value })} />
                </Field>
                <Field label="Responsible persons and support network" full>
                  <textarea className={inputClass} rows={3} value={plan.responsible} placeholder="Primary counsellor, supporting counsellor, family involvement where consented, and other team members."
                    onChange={(event) => setPlan({ ...plan, responsible: event.target.value })} />
                </Field>
                <Field label="Review outcome / changes" full>
                  <textarea className={inputClass} rows={3} value={plan.reviewOutcome}
                    onChange={(event) => setPlan({ ...plan, reviewOutcome: event.target.value })} />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.plan)}>
                  {busy.plan ? 'Saving…' : 'Save recovery plan'}
                </button>
              </div>
              <Feedback error={errors.plan} notice={notices.plan} />
            </form>
          </Panel>
        </div>
      )}

      {active === 'Sessions' && !isManagement && (
        <div className="space-y-5">
          <Panel
            title="Counselling Session Record"
            subtitle="Record each individual session and link it to the patient's care plan."
          >
            <form onSubmit={(event) => { event.preventDefault(); void submitSession(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input className={inputClass} value={session.patient} required placeholder="e.g. CW-104 · Patient name"
                    onChange={(event) => setSession({ ...session, patient: event.target.value })} />
                </Field>
                <Field label="Session type" required>
                  <select className={inputClass} value={session.sessionType}
                    onChange={(event) => setSession({ ...session, sessionType: event.target.value })}>
                    {COUNSELLOR.sessionTypes.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Date" required>
                  <input type="date" className={inputClass} value={session.date} required
                    onChange={(event) => setSession({ ...session, date: event.target.value })} />
                </Field>
                <Field label="Time">
                  <input type="time" className={inputClass} value={session.time}
                    onChange={(event) => setSession({ ...session, time: event.target.value })} />
                </Field>
                <Field label="Duration (minutes)">
                  <input type="number" min={1} className={inputClass} value={session.duration} placeholder="e.g. 50"
                    onChange={(event) => setSession({ ...session, duration: event.target.value })} />
                </Field>
                <Field label="Mode">
                  <select className={inputClass} value={session.mode}
                    onChange={(event) => setSession({ ...session, mode: event.target.value })}>
                    {SESSION_MODES.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Attendance">
                  <select className={inputClass} value={session.attendance}
                    onChange={(event) => setSession({ ...session, attendance: event.target.value })}>
                    {COUNSELLOR.attendance.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Risk / safeguarding concern requiring escalation?">
                  <select className={inputClass} value={session.riskChoice}
                    onChange={(event) => setSession({ ...session, riskChoice: event.target.value })}>
                    {RISK_CHOICES.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Session focus / agenda" full>
                  <textarea className={inputClass} rows={3} value={session.focus}
                    onChange={(event) => setSession({ ...session, focus: event.target.value })} />
                </Field>
                <Field label="Interventions and counselling approaches used" full>
                  <textarea className={inputClass} rows={3} value={session.interventions}
                    onChange={(event) => setSession({ ...session, interventions: event.target.value })} />
                </Field>
                <Field label="Patient response / progress observed" full>
                  <textarea className={inputClass} rows={3} value={session.response}
                    onChange={(event) => setSession({ ...session, response: event.target.value })} />
                </Field>
                <Field label="Agreed actions and next session plan" full>
                  <textarea className={inputClass} rows={3} value={session.actions}
                    onChange={(event) => setSession({ ...session, actions: event.target.value })} />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.session)}>
                  {busy.session ? 'Saving…' : 'Save session note'}
                </button>
              </div>
              <Feedback error={errors.session} notice={notices.session} />
            </form>
          </Panel>

          <Panel title="Upcoming appointments" subtitle="Appointments are linked to the assigned counsellor and patient record.">
            <RecordsTable
              headers={['Date / time', 'Patient', 'Appointment', 'Responsible counsellor', 'Status']}
              empty="No appointments have been scheduled yet."
              rows={appointmentHistory.map((record) => [
                `${asText(record.data?.appointmentDate) || formatDate(record.occurredAt).slice(0, 10)}${
                  asText(record.data?.appointmentTime) ? ` · ${asText(record.data?.appointmentTime)}` : ''
                }`,
                patientOf(record) || '—',
                asText(record.data?.appointmentType) || clip(record.title, 60),
                asText(record.data?.assignedCounsellor) || '—',
                <StatusPill key="status" status={record.status || '—'} />,
              ])}
            />
          </Panel>

          <Panel title="Schedule new appointment" subtitle="Scheduling.">
            <form onSubmit={(event) => { event.preventDefault(); void submitAppointment(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input className={inputClass} value={appointment.patient} required placeholder="e.g. CW-104 · Patient name"
                    onChange={(event) => setAppointment({ ...appointment, patient: event.target.value })} />
                </Field>
                <Field label="Assigned counsellor" required>
                  <select className={inputClass} value={appointment.counsellor}
                    onChange={(event) => setAppointment({ ...appointment, counsellor: event.target.value })}>
                    {COUNSELLOR_ROLES.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Date" required>
                  <input type="date" className={inputClass} value={appointment.date} required
                    onChange={(event) => setAppointment({ ...appointment, date: event.target.value })} />
                </Field>
                <Field label="Time" required>
                  <input type="time" className={inputClass} value={appointment.time} required
                    onChange={(event) => setAppointment({ ...appointment, time: event.target.value })} />
                </Field>
                <Field label="Appointment type">
                  <select className={inputClass} value={appointment.type}
                    onChange={(event) => setAppointment({ ...appointment, type: event.target.value })}>
                    {APPOINTMENT_TYPES.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Reminder">
                  <select className={inputClass} value={appointment.reminder}
                    onChange={(event) => setAppointment({ ...appointment, reminder: event.target.value })}>
                    {REMINDERS.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Notes" full>
                  <textarea className={inputClass} rows={3} value={appointment.notes}
                    onChange={(event) => setAppointment({ ...appointment, notes: event.target.value })} />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.appointment)}>
                  {busy.appointment ? 'Saving…' : 'Save appointment'}
                </button>
              </div>
              <Feedback error={errors.appointment} notice={notices.appointment} />
            </form>
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              Live system rule: appointment creation, reassignment or cancellation should trigger an
              in-app notification and a reminder to the responsible counsellor. Patient/family
              reminders require separately recorded consent and approved contact details.
            </p>
          </Panel>

          <Panel title="Group session register" subtitle="Group-level outcomes without exposing one participant's private details to others.">
            <RecordsTable
              headers={['Date', 'Group / topic', 'Facilitator', 'Attendance', 'Record']}
              empty="No group sessions have been recorded yet."
              rows={groupHistory.map((record) => {
                const participants = asText(record.data?.attendance).split('\n').map((line) => line.trim()).filter(Boolean).length;
                return [
                  formatDate(record.occurredAt),
                  clip(record.data?.groupTopic || record.title, 70),
                  asText(record.data?.facilitator) || '—',
                  participants > 0 ? `${participants} participant(s)` : '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                ];
              })}
            />
          </Panel>

          <Panel title="Record a group session" subtitle="Group counselling.">
            <form onSubmit={(event) => { event.preventDefault(); void submitGroup(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Session date">
                  <input type="date" className={inputClass} value={group.date}
                    onChange={(event) => setGroup({ ...group, date: event.target.value })} />
                </Field>
                <Field label="Facilitator">
                  <input className={inputClass} value={group.facilitator} placeholder="Signed-in counsellor"
                    onChange={(event) => setGroup({ ...group, facilitator: event.target.value })} />
                </Field>
                <Field label="Group / topic" required>
                  <input className={inputClass} value={group.topic} required
                    onChange={(event) => setGroup({ ...group, topic: event.target.value })} />
                </Field>
                <Field label="Topic and objectives" full>
                  <textarea className={inputClass} rows={3} value={group.objectives}
                    onChange={(event) => setGroup({ ...group, objectives: event.target.value })} />
                </Field>
                <Field label="Attendance (record against patient IDs)" full>
                  <textarea className={inputClass} rows={3} value={group.attendance} placeholder="Enter participant IDs and attendance status."
                    onChange={(event) => setGroup({ ...group, attendance: event.target.value })} />
                </Field>
                <Field label="Group summary and follow-up actions" full>
                  <textarea className={inputClass} rows={3} value={group.summary}
                    onChange={(event) => setGroup({ ...group, summary: event.target.value })} />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.group)}>
                  {busy.group ? 'Saving…' : 'Save group record'}
                </button>
              </div>
              <Feedback error={errors.group} notice={notices.group} />
            </form>
          </Panel>
        </div>
      )}

      {active === 'Family & Referrals' && !isManagement && (
        <div className="space-y-5">
          <Notice>
            Family involvement must be guided by the patient&rsquo;s consent, applicable safeguarding
            requirements and professional judgement. Record the scope of information authorised for sharing.
          </Notice>

          <Panel
            title="Family Support & Engagement"
            subtitle="Document family meetings, education and agreed support actions."
          >
            <form onSubmit={(event) => { event.preventDefault(); void submitFamily(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input className={inputClass} value={family.patient} required placeholder="e.g. CW-104 · Patient name"
                    onChange={(event) => setFamily({ ...family, patient: event.target.value })} />
                </Field>
                <Field label="Meeting date" required>
                  <input type="date" className={inputClass} value={family.date} required
                    onChange={(event) => setFamily({ ...family, date: event.target.value })} />
                </Field>
                <Field label="Family participant / relationship">
                  <input className={inputClass} value={family.participant} placeholder="Record minimum necessary details"
                    onChange={(event) => setFamily({ ...family, participant: event.target.value })} />
                </Field>
                <Field label="Consent to involve family">
                  <select className={inputClass} value={family.consent}
                    onChange={(event) => setFamily({ ...family, consent: event.target.value })}>
                    {FAMILY_CONSENTS.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Status">
                  <select className={inputClass} value={family.status}
                    onChange={(event) => setFamily({ ...family, status: event.target.value })}>
                    {FAMILY_STATUSES.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Purpose and topics discussed" full>
                  <textarea className={inputClass} rows={3} value={family.purpose}
                    onChange={(event) => setFamily({ ...family, purpose: event.target.value })} />
                </Field>
                <Field label="Information authorised for sharing" full>
                  <textarea className={inputClass} rows={3} value={family.informationShared}
                    onChange={(event) => setFamily({ ...family, informationShared: event.target.value })} />
                </Field>
                <Field label="Agreed support actions and follow-up" full>
                  <textarea className={inputClass} rows={3} value={family.actions}
                    onChange={(event) => setFamily({ ...family, actions: event.target.value })} />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.family)}>
                  {busy.family ? 'Saving…' : 'Save family support record'}
                </button>
              </div>
              <Feedback error={errors.family} notice={notices.family} />
            </form>
          </Panel>

          <Notice>
            Urgent safety concerns must be acted on immediately through Calyvia&rsquo;s approved
            emergency and clinical escalation procedures. A portal entry alone is not an emergency notification.
          </Notice>

          <Panel
            title="New referral / escalation"
            subtitle="Route clinical concerns to the appropriate professional and track acknowledgement and action."
          >
            <form onSubmit={(event) => { event.preventDefault(); void submitReferral(); }}>
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Patient" required>
                  <input className={inputClass} value={referral.patient} required placeholder="e.g. CW-108 · Patient name"
                    onChange={(event) => setReferral({ ...referral, patient: event.target.value })} />
                </Field>
                <Field label="Refer to">
                  <select className={inputClass} value={referral.referredTo}
                    onChange={(event) => setReferral({ ...referral, referredTo: event.target.value })}>
                    {REFERRAL_TARGETS.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Priority">
                  <select className={inputClass} value={referral.priority}
                    onChange={(event) => setReferral({ ...referral, priority: event.target.value })}>
                    {COUNSELLOR.referralPriorities.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Escalation reason">
                  <select className={inputClass} value={referral.reason}
                    onChange={(event) => setReferral({ ...referral, reason: event.target.value })}>
                    {COUNSELLOR.escalationReasons.map((option) => (<option key={option}>{option}</option>))}
                  </select>
                </Field>
                <Field label="Date and time">
                  <input type="datetime-local" className={inputClass} value={referral.dateTime}
                    onChange={(event) => setReferral({ ...referral, dateTime: event.target.value })} />
                </Field>
                <Field label="Next action">
                  <input className={inputClass} value={referral.nextAction} placeholder="e.g. Follow up with receiving clinician"
                    onChange={(event) => setReferral({ ...referral, nextAction: event.target.value })} />
                </Field>
                <Field label="Reason for referral / concern" full>
                  <textarea className={inputClass} rows={3} value={referral.concern} required
                    onChange={(event) => setReferral({ ...referral, concern: event.target.value })} />
                </Field>
                <Field label="Actions already taken and handover details" full>
                  <textarea className={inputClass} rows={3} value={referral.actionsTaken}
                    onChange={(event) => setReferral({ ...referral, actionsTaken: event.target.value })} />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.referral)}>
                  {busy.referral ? 'Submitting…' : 'Submit referral'}
                </button>
              </div>
              <Feedback error={errors.referral} notice={notices.referral} />
            </form>
          </Panel>

          <Panel title="Referral tracking" subtitle="Track acknowledgement and action on every referral.">
            <RecordsTable
              headers={['Patient', 'Referred to', 'Priority', 'Status', 'Next action', 'Action']}
              empty="No referrals or escalations have been recorded yet."
              rows={referralHistory.map((record) => {
                const key = `referral-${record.id}`;
                const status = asText(record.status);
                const action =
                  status === 'Resolved' || status === 'Closed' ? (
                    '—'
                  ) : status === 'Open' ? (
                    <button key="progress" type="button" className={secondaryButton} disabled={Boolean(busy[key])}
                      onClick={() => void updateReferralStatus(record, 'In Progress', key)}>
                      {busy[key] ? 'Updating…' : 'Mark in progress'}
                    </button>
                  ) : (
                    <button key="resolve" type="button" className={secondaryButton} disabled={Boolean(busy[key])}
                      onClick={() => void updateReferralStatus(record, 'Resolved', key)}>
                      {busy[key] ? 'Updating…' : 'Mark resolved'}
                    </button>
                  );
                return [
                  patientOf(record) || '—',
                  asText(record.data?.referredTo) || '—',
                  asText(record.data?.priority) || '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                  clip(record.data?.nextAction, 70),
                  action,
                ];
              })}
            />
            <Feedback
              error={referralHistory.map((record) => errors[`referral-${record.id}`]).find((message) => Boolean(message))}
              notice={referralHistory.map((record) => notices[`referral-${record.id}`]).find((message) => Boolean(message))}
            />
          </Panel>
        </div>
      )}

      {active === 'Work Report' && (
        <div className="space-y-5">
          {!isManagement ? (
            <>
              <Panel
                title="Submit work report"
                subtitle="Summarise your caseload, documentation and follow-up work for the reporting period. This is how your work reaches the Director."
              >
                <form onSubmit={(event) => { event.preventDefault(); void submitWorkReport(); }}>
                  <div className="grid gap-4 md:grid-cols-2">
                    <Field label="Report type" required>
                      <select className={inputClass} value={report.reportType}
                        onChange={(event) => setReport({ ...report, reportType: event.target.value })}>
                        {REPORT_TYPES.map((option) => (<option key={option}>{option}</option>))}
                      </select>
                    </Field>
                    <Field label="Period from">
                      <input type="date" className={inputClass} value={report.periodStart}
                        onChange={(event) => setReport({ ...report, periodStart: event.target.value })} />
                    </Field>
                    <Field label="Period to">
                      <input type="date" className={inputClass} value={report.periodEnd}
                        onChange={(event) => setReport({ ...report, periodEnd: event.target.value })} />
                    </Field>
                    <Field label="Summary" full>
                      <textarea className={inputClass} rows={4} value={report.summary} required placeholder="Summarise the counselling work completed in this period."
                        onChange={(event) => setReport({ ...report, summary: event.target.value })} />
                    </Field>
                    <Field label="Challenges" full>
                      <textarea className={inputClass} rows={3} value={report.challenges}
                        onChange={(event) => setReport({ ...report, challenges: event.target.value })} />
                    </Field>
                    <Field label="Next steps" full>
                      <textarea className={inputClass} rows={3} value={report.nextSteps}
                        onChange={(event) => setReport({ ...report, nextSteps: event.target.value })} />
                    </Field>
                    <Field label="Notes" full>
                      <textarea className={inputClass} rows={3} value={report.notes}
                        onChange={(event) => setReport({ ...report, notes: event.target.value })} />
                    </Field>
                  </div>
                  <div className="mt-4 flex justify-end">
                    <button type="submit" className={primaryButton} disabled={Boolean(busy.report)}>
                      {busy.report ? 'Submitting…' : 'Submit work report'}
                    </button>
                  </div>
                  <Feedback error={errors.report} notice={notices.report} />
                </form>
              </Panel>

              <Panel
                title="My submitted reports"
                subtitle="Work reports you have submitted to the Director / Facility Manager."
              >
                <RecordsTable
                  headers={['Report type', 'Period', 'Summary', 'Challenges', 'Next steps', 'Submitted']}
                  empty="No work reports have been submitted yet."
                  rows={reportRows}
                />
              </Panel>
            </>
          ) : (
            <>
              <Panel
                title="Counsellor work reports"
                subtitle="Read-only review of work reports submitted by counsellors."
              >
                <RecordsTable
                  headers={['Report type', 'Period', 'Summary', 'Challenges', 'Next steps', 'Submitted']}
                  empty="No counsellor work reports have been submitted."
                  rows={reportRows}
                />
              </Panel>

              <Panel title="Director's review notes" subtitle="Saved with the counsellor management review.">
                <textarea
                  className={inputClass}
                  rows={6}
                  placeholder="Record the Director's review, decisions and required follow-up."
                  value={reviewNotes}
                  onChange={(event) => setReviewNotes(event.target.value)}
                />
                <div className="mt-3 flex justify-end">
                  <button type="button" className={primaryButton} disabled={Boolean(busy.review)} onClick={() => void saveReviewNotes()}>
                    {busy.review ? 'Saving…' : 'Save review notes'}
                  </button>
                </div>
                <Feedback error={errors.review} notice={notices.review} />
              </Panel>
            </>
          )}
        </div>
      )}
    </div>
  );
}
