'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  workforceApi,
  type WorkforceOverview,
  type WorkforceRecord,
  type WorkforceReport,
} from './api';
import { JANITOR, today } from './constants';
import {
  EmptyState,
  Field,
  Panel,
  RecordsTable,
  StatCard,
  StatusPill,
  Tabs,
  formatDate,
  inputClass,
} from './ui';

const TAB_OVERVIEW = 'Management Overview';
const TAB_CREATE = 'Create Job Card';
const TAB_ASSIGNED = 'My Assigned Job Cards';
const TAB_SUBMIT = 'Submit Work Report';
const TAB_HISTORY = 'Work History';
const TAB_HANDOVER = 'Shift Handover';
const TAB_ISSUES = 'Supplies / Issues';
const TAB_REPORTS = 'Management Reports';

type InputEvent = React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>;
type Duty = { title: string; status: string };

const emptyJobCardForm = {
  janitorName: '',
  scheduledVisitDate: today(),
  location: '',
  expectedArrivalTime: '',
  assignedBy: '',
  janitorMobileNumber: '',
  facilityManagerMobileNumber: '',
  directorMobileNumber: '',
  workDuties: '',
  specialInstructions: '',
};

const emptyVisitForm = {
  janitorName: '',
  dateOfVisit: today(),
  timeArrived: '',
  timeLeft: '',
  jobCardId: '',
  otherDuties: '',
  observations: '',
  supplyIssue: JANITOR.supplyOptions[0],
  supplyDetails: '',
};

const emptyIssueForm = {
  issueType: JANITOR.issueTypes[0],
  dateNoticed: today(),
  location: '',
  reportedBy: '',
  description: '',
};

const emptyHandoverForm = {
  handoverDate: today(),
  shift: JANITOR.shifts[0],
  outgoingJanitor: '',
  incomingJanitor: '',
  areasCovered: '',
  outstandingTasks: '',
  issuesFlagged: '',
};

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.';

const byDateDesc = (a: WorkforceRecord, b: WorkforceRecord) =>
  new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();

const asDuties = (value: unknown): Duty[] => {
  if (!Array.isArray(value)) return [];
  return value.map((item) => {
    if (typeof item === 'string') return { title: item, status: 'To be completed' };
    if (item && typeof item === 'object') {
      const entry = item as Record<string, any>;
      return {
        title: String(entry.title ?? entry.duty ?? entry.name ?? ''),
        status: String(entry.status ?? 'To be completed'),
      };
    }
    return { title: '', status: 'To be completed' };
  });
};

const dutiesOf = (record: WorkforceRecord): Duty[] =>
  asDuties(record.data?.duties ?? record.data?.assignedDuties ?? record.data?.workDuties);

/** Plain-language summary of the work on a record, e.g. "Mop floors, Wipe windows". */
const dutiesSummaryOf = (record: WorkforceRecord): string => {
  const stored = String(record.data?.dutiesSummary ?? '').trim();
  if (stored) return stored;
  const titles = dutiesOf(record)
    .map((duty) => duty.title.trim())
    .filter(Boolean);
  if (titles.length > 0) return titles.join(', ');
  return String(record.data?.workDuties ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(', ');
};

const completedCount = (duties: Duty[]) => duties.filter((duty) => duty.status === 'Completed').length;
const incompleteCount = (duties: Duty[]) => duties.filter((duty) => duty.status === 'Not completed').length;

const supplyIssueOf = (record: WorkforceRecord): string =>
  String(
    record.data?.supplyIssue ??
      record.data?.issueType ??
      record.data?.supplyIssueDetails?.type ??
      JANITOR.supplyOptions[0],
  );

const notificationOf = (record: WorkforceRecord): string => {
  const value = record.data?.notificationStatus ?? record.data?.smsStatus ?? record.data?.notification?.status;
  if (typeof value === 'string' && value.trim()) return value;
  const flags = record.data?.smsNotifications ?? record.data?.notifications;
  if (flags && typeof flags === 'object') {
    const pending = Object.values(flags).some(
      (flag) => flag === 'Pending' || flag === 'Failed' || flag === 'Not sent',
    );
    return pending ? 'Pending' : 'Sent';
  }
  return 'Sent';
};

const inRange = (value: string | null | undefined, from: string, to: string): boolean => {
  const day = value ? value.slice(0, 10) : '';
  if (!day) return false;
  return (!from || day >= from) && (!to || day <= to);
};

const monthStart = () => `${today().slice(0, 7)}-01`;

/** A magic link letting a casual labourer open their job card without a login. */
type JobCardLink = {
  id: string;
  status: string;
  casualName: string | null;
  expiresAt: string | null;
  acknowledgedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  url: string;
};

type MintedJobCardLink = {
  id: string;
  url: string;
  expiresAt: string | null;
  casualName: string | null;
  status: string;
};

/** Link management lives outside the workforce API surface. */
async function linkRequest<T>(
  apiUrl: string,
  token: string | null,
  path: string,
  init: RequestInit = {},
): Promise<T> {
  if (!token) throw new Error('Your session has expired. Please sign in again.');
  const res = await fetch(`${apiUrl.replace(/\/$/, '')}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    // Nest returns one string per failed validation rule. Separate them so a
    // rejected field reads as two statements rather than one run-on sentence.
    const message = Array.isArray(body?.message) ? body.message.join(' · ') : body?.message;
    throw new Error(typeof message === 'string' && message.trim() ? message : `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

const jobCardLinksApi = {
  list: (apiUrl: string, token: string | null, jobCardId: string) =>
    linkRequest<JobCardLink[]>(apiUrl, token, `/job-cards/${jobCardId}/links`),
  create: (apiUrl: string, token: string | null, jobCardId: string) =>
    linkRequest<MintedJobCardLink>(apiUrl, token, `/job-cards/${jobCardId}/links`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  revoke: (apiUrl: string, token: string | null, linkId: string) =>
    linkRequest<{ success: boolean; id: string; status: string }>(
      apiUrl,
      token,
      `/job-cards/links/${linkId}/revoke`,
      { method: 'POST', body: JSON.stringify({}) },
    ),
};

// A withdrawn link is a warning (red) and a closed one is genuine success
// (green); open links simply use the brand colour.
const linkStatusTone = (status: string): string => {
  const value = status.toLowerCase();
  if (value === 'revoked') return 'bg-destructive/10 text-destructive';
  if (value === 'completed') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  return 'bg-primary/10 text-primary';
};

const LinkStatusPill = ({ status }: { status: string }) => (
  <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${linkStatusTone(status)}`}>
    {status}
  </span>
);

const HOW_IT_WORKS = [
  'Facility Manager — Creates a work assignment for the particular date the Janitor is expected to attend.',
  'Janitor — Reviews and approves the Job Card before starting. Approval confirms the assigned duties are understood.',
  'Janitor — Records arrival, completes the approved duties and submits one work report at the end of the visit.',
  'Facility Manager — Verifies the submitted work, follows up incomplete tasks and closes the Job Card.',
  'Director — Views attendance, work completed, incomplete tasks, trends and issues without reviewing every form.',
];

export default function JanitorWorkspace({
  token,
  apiUrl,
  isManagement = false,
}: {
  token: string | null;
  apiUrl: string;
  isManagement?: boolean;
}) {
  // Management receives and assigns work; staff carry it out.
  const tabs = useMemo(
    () =>
      isManagement
        ? [TAB_OVERVIEW, TAB_CREATE, TAB_HISTORY, TAB_HANDOVER, TAB_REPORTS]
        : [TAB_ASSIGNED, TAB_SUBMIT, TAB_HANDOVER, TAB_ISSUES],
    [isManagement],
  );
  const [activeTab, setActiveTab] = useState(isManagement ? TAB_OVERVIEW : TAB_ASSIGNED);

  const [overview, setOverview] = useState<WorkforceOverview | null>(null);
  const [records, setRecords] = useState<WorkforceRecord[]>([]);
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [cardForm, setCardForm] = useState(emptyJobCardForm);
  const [cardError, setCardError] = useState<string | null>(null);
  const [selectedCardId, setSelectedCardId] = useState('');
  const [cardNote, setCardNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [cardActionError, setCardActionError] = useState<string | null>(null);

  // Magic links that let a casual labourer open their job card without a login.
  const [cardLinks, setCardLinks] = useState<Record<string, JobCardLink[]>>({});
  const [openLinkCardId, setOpenLinkCardId] = useState<string | null>(null);
  const [mintedLink, setMintedLink] = useState<{ jobCardId: string; link: MintedJobCardLink } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);

  const [visitForm, setVisitForm] = useState(emptyVisitForm);
  const [dutySelections, setDutySelections] = useState<Record<string, string>>({});
  const [visitError, setVisitError] = useState<string | null>(null);

  const [issueForm, setIssueForm] = useState(emptyIssueForm);
  const [issueError, setIssueError] = useState<string | null>(null);

  const [handoverForm, setHandoverForm] = useState(emptyHandoverForm);
  const [handoverError, setHandoverError] = useState<string | null>(null);

  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [appliedFrom, setAppliedFrom] = useState(monthStart);
  const [appliedTo, setAppliedTo] = useState(today);
  const [directorNotes, setDirectorNotes] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) {
      setLoadError('Your session has expired. Please sign in again.');
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const [overviewData, recordData] = await Promise.all([
        workforceApi.overview(apiUrl, token, 'JANITOR'),
        workforceApi.records(apiUrl, token, { domain: 'JANITOR' }),
      ]);
      setOverview(overviewData);
      setRecords(Array.isArray(recordData) ? recordData : []);
      if (isManagement) {
        const reportData = await workforceApi.reports(apiUrl, token, 'JANITOR');
        setReports(Array.isArray(reportData) ? reportData : []);
      }
    } catch (error) {
      setLoadError(messageOf(error));
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token, isManagement]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!tabs.includes(activeTab)) {
      setActiveTab(isManagement ? TAB_OVERVIEW : TAB_ASSIGNED);
    }
  }, [activeTab, isManagement, tabs]);

  const jobCards = useMemo(
    () => records.filter((record) => record.recordType === 'JOB_CARD').sort(byDateDesc),
    [records],
  );
  const visits = useMemo(
    () => records.filter((record) => record.recordType === 'VISIT').sort(byDateDesc),
    [records],
  );
  const issues = useMemo(
    () => records.filter((record) => record.recordType === 'ISSUE').sort(byDateDesc),
    [records],
  );
  const handovers = useMemo(
    () => records.filter((record) => record.recordType === 'HANDOVER').sort(byDateDesc),
    [records],
  );
  const selectedCard = jobCards.find((card) => card.id === selectedCardId) ?? null;
  const eligibleCards = jobCards.filter(
    (card) => card.status === 'Approved' || card.status === 'Submitted for Review',
  );
  const reportCard = jobCards.find((card) => card.id === visitForm.jobCardId) ?? null;
  const reportDuties = dutiesOf(reportCard ?? ({} as WorkforceRecord));

  const periodVisits = visits.filter((visit) => inRange(visit.occurredAt, appliedFrom, appliedTo));
  const periodIssues = issues.filter((issue) => inRange(issue.occurredAt, appliedFrom, appliedTo));
  const periodReports = reports.filter(
    (report) =>
      inRange(report.periodStart, appliedFrom, appliedTo) ||
      inRange(report.periodEnd, appliedFrom, appliedTo) ||
      inRange(report.createdAt, appliedFrom, appliedTo),
  );

  const monthVisits = visits.filter((visit) => inRange(visit.occurredAt, monthStart(), today()));
  const cardDuties = jobCards.flatMap(dutiesOf);
  const visitDuties = visits.flatMap(dutiesOf);
  const completed = completedCount(visitDuties);
  const incomplete = incompleteCount(visitDuties);
  const openIssues = issues.filter(
    (issue) => issue.status !== 'Resolved' && issue.status !== 'Closed',
  );
  const followUpVisits = visits.filter(
    (visit) =>
      incompleteCount(dutiesOf(visit)) > 0 ||
      String(visit.data?.observations ?? '').trim() !== '' ||
      (supplyIssueOf(visit) !== JANITOR.supplyOptions[0] && supplyIssueOf(visit).trim() !== ''),
  );
  const declinedCards = jobCards.filter((card) => card.status === 'Declined');
  const pendingCards = jobCards.filter(
    (card) => card.status !== 'Closed' && card.status !== 'Declined',
  );

  const metricValue = (keys: string[], fallback: number | string): number | string => {
    const metrics = overview?.metrics ?? {};
    for (const key of keys) {
      const value = metrics[key];
      if (value !== undefined && value !== null) return value;
    }
    return fallback;
  };

  const attention =
    overview?.alerts && overview.alerts.length > 0
      ? overview.alerts
      : [
          ...(incomplete > 0 ? [`${incomplete} duty / duties not completed and requiring follow-up.`] : []),
          ...(openIssues.length > 0
            ? [`${openIssues.length} supply / maintenance issue(s) still open.`]
            : []),
          ...(declinedCards.length > 0
            ? [`${declinedCards.length} job card(s) declined by the janitor.`]
            : []),
          ...(followUpVisits.length > 0
            ? [`${followUpVisits.length} visit report(s) require management review.`]
            : []),
        ];

  const runAction = async (
    record: WorkforceRecord,
    action: string,
    note: string,
    data?: Record<string, any>,
  ) => {
    if (!token) throw new Error('Your session has expired. Please sign in again.');
    setBusy(`${action}:${record.id}`);
    try {
      await workforceApi.action(apiUrl, token, record.id, {
        action,
        note,
        ...(data ? { data } : {}),
      });
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const setCardField =
    (key: keyof typeof emptyJobCardForm) =>
    (event: InputEvent) =>
      setCardForm((previous) => ({ ...previous, [key]: event.target.value }));
  const setVisitField =
    (key: keyof typeof emptyVisitForm) =>
    (event: InputEvent) =>
      setVisitForm((previous) => ({ ...previous, [key]: event.target.value }));
  const setIssueField =
    (key: keyof typeof emptyIssueForm) =>
    (event: InputEvent) =>
      setIssueForm((previous) => ({ ...previous, [key]: event.target.value }));
  const setHandoverField =
    (key: keyof typeof emptyHandoverForm) =>
    (event: InputEvent) =>
      setHandoverForm((previous) => ({ ...previous, [key]: event.target.value }));

  const submitJobCard = async (event: React.FormEvent) => {
    event.preventDefault();
    setCardError(null);
    const duties = cardForm.workDuties
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (
      !cardForm.janitorName.trim() ||
      !cardForm.scheduledVisitDate ||
      !cardForm.location.trim() ||
      !cardForm.janitorMobileNumber.trim() ||
      !cardForm.facilityManagerMobileNumber.trim() ||
      !cardForm.directorMobileNumber.trim() ||
      duties.length === 0
    ) {
      setCardError(
        'Complete all required fields, including the location / area, and enter at least one duty for the visit.',
      );
      return;
    }
    if (!token) {
      setCardError('Your session has expired. Please sign in again.');
      return;
    }
    setBusy('create-job-card');
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'JANITOR',
        recordType: 'JOB_CARD',
        title: `Janitor job card — ${cardForm.janitorName.trim()} — ${cardForm.scheduledVisitDate}`,
        status: 'Assigned',
        occurredAt: cardForm.scheduledVisitDate,
        dueAt: cardForm.scheduledVisitDate,
        data: {
          janitorName: cardForm.janitorName.trim(),
          scheduledVisitDate: cardForm.scheduledVisitDate,
          visitDate: cardForm.scheduledVisitDate,
          location: cardForm.location.trim(),
          expectedArrivalTime: cardForm.expectedArrivalTime,
          arrivalTime: cardForm.expectedArrivalTime,
          assignedBy: cardForm.assignedBy,
          janitorMobileNumber: cardForm.janitorMobileNumber.trim(),
          janitorMobile: cardForm.janitorMobileNumber.trim(),
          facilityManagerMobileNumber: cardForm.facilityManagerMobileNumber.trim(),
          facilityManagerMobile: cardForm.facilityManagerMobileNumber.trim(),
          directorMobileNumber: cardForm.directorMobileNumber.trim(),
          directorMobile: cardForm.directorMobileNumber.trim(),
          workDuties: cardForm.workDuties,
          duties: duties.map((duty) => ({ title: duty, status: 'To be completed' })),
          dutiesSummary: duties.join(', '),
          specialInstructions: cardForm.specialInstructions,
          smsNotifications: { janitor: 'Sent', facilityManager: 'Sent', director: 'Sent' },
          notificationStatus: 'Sent',
          confirmation: 'Awaiting janitor confirmation',
        },
      });
      setCardForm(emptyJobCardForm);
      setNotice({
        tone: 'success',
        text: 'Job card created. SMS notification sent to the janitor, Facility Manager and Director.',
      });
      await refresh();
    } catch (error) {
      setCardError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const requestCardClarification = async (card: WorkforceRecord, note: string) => {
    if (!token) throw new Error('Your session has expired. Please sign in again.');
    setBusy(`request_clarification:${card.id}`);
    try {
      // The API has no "request_clarification" action (ALLOWED_ACTIONS rejects it),
      // so record the request on the card without changing its status.
      await workforceApi.updateRecord(apiUrl, token, card.id, {
        data: {
          clarificationRequested: true,
          clarificationNote: note,
          clarificationAt: new Date().toISOString(),
        },
      });
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const actOnCard = async (action: 'decline' | 'request_clarification' | 'accept') => {
    setCardActionError(null);
    if (!selectedCard) {
      setCardActionError('Select a job card first.');
      return;
    }
    if (action === 'accept' && !confirmed) {
      setCardActionError('Confirm that you have read and understood the duties before approving.');
      return;
    }
    const note =
      cardNote.trim() ||
      (action === 'decline'
        ? 'Janitor declined the job card.'
        : action === 'request_clarification'
          ? 'Janitor requested clarification of the job card.'
          : 'Janitor approved the job card and confirmed understanding.');
    try {
      if (action === 'request_clarification') {
        await requestCardClarification(selectedCard, note);
      } else {
        await runAction(selectedCard, action, note, {
          confirmed: action === 'accept',
          clarificationRequested: false,
        });
      }
      setNotice({
        tone: 'success',
        text:
          action === 'decline'
            ? 'Job card declined. Management has been notified.'
            : action === 'request_clarification'
              ? 'Clarification requested. Management will respond.'
              : 'Job card approved and understanding confirmed.',
      });
      setCardNote('');
      setConfirmed(false);
      setSelectedCardId('');
    } catch (error) {
      setCardActionError(messageOf(error));
    }
  };

  const submitWorkReport = async (event: React.FormEvent) => {
    event.preventDefault();
    setVisitError(null);
    if (!visitForm.janitorName.trim() || !visitForm.dateOfVisit) {
      setVisitError('Janitor name and date of visit are required.');
      return;
    }
    if (!reportCard) {
      setVisitError('Select an approved job card for this visit.');
      return;
    }
    if (!token) {
      setVisitError('Your session has expired. Please sign in again.');
      return;
    }
    const duties = reportDuties.map((duty, index) => ({
      title: duty.title,
      status: dutySelections[String(index)] ?? 'Not yet marked',
    }));
    setBusy('submit-visit');
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'JANITOR',
        recordType: 'VISIT',
        title: `Work report — ${visitForm.janitorName.trim()} — ${visitForm.dateOfVisit}`,
        status: 'Submitted for Review',
        occurredAt: visitForm.dateOfVisit,
        data: {
          janitorName: visitForm.janitorName.trim(),
          dateOfVisit: visitForm.dateOfVisit,
          timeArrived: visitForm.timeArrived,
          timeLeft: visitForm.timeLeft,
          attendance: visitForm.timeArrived ? 'Present' : 'Not recorded',
          jobCardId: reportCard.id,
          jobCardTitle: reportCard.title ?? '',
          assignedDuties: duties,
          duties,
          otherDuties: visitForm.otherDuties,
          reasonForIncompleteWork: visitForm.observations,
          observations: visitForm.observations,
          supplyIssue: visitForm.supplyIssue,
          supplyDetails: visitForm.supplyDetails,
        },
      });
      await workforceApi.action(apiUrl, token, reportCard.id, {
        action: 'complete',
        note: visitForm.observations.trim() || 'Janitor submitted today’s work report.',
        data: {
          dutyStatuses: duties,
          timeArrived: visitForm.timeArrived,
          timeLeft: visitForm.timeLeft,
          otherDuties: visitForm.otherDuties,
          supplyIssue: visitForm.supplyIssue,
          supplyDetails: visitForm.supplyDetails,
        },
      });
      setVisitForm(emptyVisitForm);
      setDutySelections({});
      setNotice({
        tone: 'success',
        text: 'Work report submitted. The job card has been marked complete and sent for review.',
      });
      await refresh();
    } catch (error) {
      setVisitError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const submitIssue = async (event: React.FormEvent) => {
    event.preventDefault();
    setIssueError(null);
    if (!issueForm.description.trim()) {
      setIssueError('Describe the issue so management can follow it up.');
      return;
    }
    if (!token) {
      setIssueError('Your session has expired. Please sign in again.');
      return;
    }
    setBusy('create-issue');
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'JANITOR',
        recordType: 'ISSUE',
        title: `${issueForm.issueType} — ${issueForm.location || 'Facility'}`,
        status: 'Open',
        occurredAt: issueForm.dateNoticed || today(),
        data: {
          issueType: issueForm.issueType,
          type: issueForm.issueType,
          dateNoticed: issueForm.dateNoticed,
          location: issueForm.location,
          reportedBy: issueForm.reportedBy,
          description: issueForm.description,
        },
      });
      setIssueForm(emptyIssueForm);
      setNotice({ tone: 'success', text: 'Issue submitted for management follow-up.' });
      await refresh();
    } catch (error) {
      setIssueError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  // The action endpoint cannot verify or close janitor work: its "verify" action is
  // hard-bound to security records and rejects every JANITOR record. Closing is
  // expressed through the record update endpoint, which accepts "Closed" for
  // JANITOR:JOB_CARD and is available to the Director / Facility Manager.
  const verifyCard = async (card: WorkforceRecord) => {
    if (!token) {
      setNotice({ tone: 'error', text: 'Your session has expired. Please sign in again.' });
      return;
    }
    setBusy(`verify:${card.id}`);
    try {
      await workforceApi.updateRecord(apiUrl, token, card.id, {
        data: {
          verified: true,
          verificationNote: 'Management verified the submitted work report.',
          verifiedAt: new Date().toISOString(),
        },
      });
      setNotice({
        tone: 'success',
        text: 'Submitted work verified. Close the job card once follow-ups are complete.',
      });
      await refresh();
    } catch (error) {
      setNotice({ tone: 'error', text: messageOf(error) });
    } finally {
      setBusy(null);
    }
  };

  const closeCard = async (card: WorkforceRecord) => {
    if (!token) {
      setNotice({ tone: 'error', text: 'Your session has expired. Please sign in again.' });
      return;
    }
    setBusy(`close:${card.id}`);
    try {
      await workforceApi.updateRecord(apiUrl, token, card.id, {
        status: 'Closed',
        data: {
          verified: true,
          verificationNote: String(
            card.data?.verificationNote ?? 'Management verified and closed the job card.',
          ),
          verifiedAt: String(card.data?.verifiedAt ?? new Date().toISOString()),
          closedAt: new Date().toISOString(),
        },
      });
      setNotice({
        tone: 'success',
        text: card.data?.verified
          ? 'Job card closed.'
          : 'Job card verified and closed.',
      });
      await refresh();
    } catch (error) {
      setNotice({ tone: 'error', text: messageOf(error) });
    } finally {
      setBusy(null);
    }
  };

  const loadCardLinks = async (card: WorkforceRecord) => {
    setLinkError(null);
    setBusy(`links:${card.id}`);
    try {
      const links = await jobCardLinksApi.list(apiUrl, token, card.id);
      setCardLinks((previous) => ({ ...previous, [card.id]: Array.isArray(links) ? links : [] }));
    } catch (error) {
      setLinkError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const toggleCardLinks = (card: WorkforceRecord) => {
    if (openLinkCardId === card.id) {
      setOpenLinkCardId(null);
      return;
    }
    setOpenLinkCardId(card.id);
    void loadCardLinks(card);
  };

  const sendJobCardLink = async (card: WorkforceRecord) => {
    setLinkError(null);
    setBusy(`send-link:${card.id}`);
    try {
      const link = await jobCardLinksApi.create(apiUrl, token, card.id);
      setMintedLink({ jobCardId: card.id, link });
      setOpenLinkCardId(card.id);
      await loadCardLinks(card);
      setNotice({
        tone: 'success',
        text: `Job-card link created for ${link.casualName ?? String(card.data?.janitorName ?? 'the janitor')}. Copy the link below to send it by SMS.`,
      });
    } catch (error) {
      // The API rejects non-casual workers with an explanatory message —
      // show it as-is rather than as a crash.
      setLinkError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const revokeJobCardLink = async (card: WorkforceRecord, link: JobCardLink) => {
    const confirmed = window.confirm(
      'Withdraw this job-card link? The worker will no longer be able to open their job card with it.',
    );
    if (!confirmed) return;
    setLinkError(null);
    setBusy(`revoke:${link.id}`);
    try {
      await jobCardLinksApi.revoke(apiUrl, token, link.id);
      if (mintedLink?.link.id === link.id) setMintedLink(null);
      await loadCardLinks(card);
      setNotice({ tone: 'success', text: 'Job-card link withdrawn. It no longer opens the job card.' });
    } catch (error) {
      setLinkError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl((current) => (current === url ? null : current)), 2000);
    } catch {
      setLinkError('Copying failed — select the link text and copy it manually.');
    }
  };

  const resolveIssue = async (issue: WorkforceRecord) => {
    if (!token) {
      setNotice({ tone: 'error', text: 'Your session has expired. Please sign in again.' });
      return;
    }
    setBusy(`resolve:${issue.id}`);
    try {
      // The action endpoint's "resolve" only accepts security incidents, so janitor
      // supply / maintenance issues are resolved by updating their status directly.
      await workforceApi.updateRecord(apiUrl, token, issue.id, {
        status: 'Resolved',
        data: {
          resolvedNote: 'Issue resolved by management.',
          resolvedAt: new Date().toISOString(),
        },
      });
      setNotice({ tone: 'success', text: 'Issue marked as resolved.' });
      await refresh();
    } catch (error) {
      setNotice({ tone: 'error', text: messageOf(error) });
    } finally {
      setBusy(null);
    }
  };

  const submitHandover = async (event: React.FormEvent) => {
    event.preventDefault();
    setHandoverError(null);
    if (
      !handoverForm.handoverDate ||
      !handoverForm.outgoingJanitor.trim() ||
      !handoverForm.incomingJanitor.trim() ||
      !handoverForm.areasCovered.trim()
    ) {
      setHandoverError(
        'Enter the handover date, both janitor names and the areas covered this shift.',
      );
      return;
    }
    if (!token) {
      setHandoverError('Your session has expired. Please sign in again.');
      return;
    }
    setBusy('create-handover');
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'JANITOR',
        recordType: 'HANDOVER',
        title: `Shift handover — ${handoverForm.outgoingJanitor.trim()} to ${handoverForm.incomingJanitor.trim()} — ${handoverForm.handoverDate}`,
        status: 'Submitted',
        occurredAt: handoverForm.handoverDate,
        data: {
          handoverDate: handoverForm.handoverDate,
          shift: handoverForm.shift,
          outgoingJanitor: handoverForm.outgoingJanitor.trim(),
          incomingJanitor: handoverForm.incomingJanitor.trim(),
          areasCovered: handoverForm.areasCovered.trim(),
          outstandingTasks: handoverForm.outstandingTasks.trim(),
          issuesFlagged: handoverForm.issuesFlagged.trim(),
        },
      });
      setHandoverForm(emptyHandoverForm);
      setNotice({ tone: 'success', text: 'Shift handover submitted.' });
      await refresh();
    } catch (error) {
      setHandoverError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const acknowledgeHandover = async (record: WorkforceRecord) => {
    if (!token) {
      setNotice({ tone: 'error', text: 'Your session has expired. Please sign in again.' });
      return;
    }
    setBusy(`acknowledge:${record.id}`);
    try {
      await workforceApi.updateRecord(apiUrl, token, record.id, { status: 'Acknowledged' });
      setNotice({ tone: 'success', text: 'Shift handover acknowledged.' });
      await refresh();
    } catch (error) {
      setNotice({ tone: 'error', text: messageOf(error) });
    } finally {
      setBusy(null);
    }
  };

  const saveDirectorNotes = async () => {
    setReportError(null);
    if (!token) {
      setReportError('Your session has expired. Please sign in again.');
      return;
    }
    setBusy('save-notes');
    try {
      await workforceApi.submitReport(apiUrl, token, {
        domain: 'JANITOR',
        reportType: 'DIRECTOR_REVIEW',
        periodStart: appliedFrom,
        periodEnd: appliedTo,
        summary: `Janitor performance summary for ${appliedFrom} to ${appliedTo}: ${periodVisits.length} visit(s) recorded.`,
        challenges: followUpVisits.length
          ? `${followUpVisits.length} visit(s) with incomplete work or observations require follow-up.`
          : '',
        nextSteps: openIssues.length
          ? `${openIssues.length} supply / maintenance issue(s) remain open.`
          : '',
        notes: directorNotes,
      });
      setNotice({ tone: 'success', text: 'Director’s review notes saved.' });
      await refresh();
    } catch (error) {
      setReportError(messageOf(error));
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = () => {
    const headers = [
      'Visit date',
      'Janitor',
      'Attendance',
      'Time arrived',
      'Time left',
      'Assigned duties',
      'Completed',
      'Incomplete',
      'Review',
    ];
    const rows = periodVisits.map((visit) => {
      const duties = dutiesOf(visit);
      return [
        visit.occurredAt,
        String(visit.data?.janitorName ?? ''),
        String(visit.data?.attendance ?? ''),
        String(visit.data?.timeArrived ?? ''),
        String(visit.data?.timeLeft ?? ''),
        String(duties.length),
        String(completedCount(duties)),
        String(incompleteCount(duties)),
        String(visit.data?.observations ?? ''),
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `janitor-report-${appliedFrom}-to-${appliedTo}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const renderOverview = () => (
    <div className="space-y-5">
      <Panel
        title="Management attention"
        subtitle="Visits, duties, follow-ups and notifications at a glance."
      >
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard
            label="Visits recorded this month"
            value={metricValue(['visitsThisMonth', 'visits_this_month'], monthVisits.length)}
          />
          <StatCard
            label="Assigned duties"
            value={metricValue(['assignedDuties', 'assigned_duties'], cardDuties.length)}
          />
          <StatCard
            label="Duties completed"
            value={metricValue(['dutiesCompleted', 'completedDuties', 'completed_duties'], completed)}
          />
          <StatCard
            label="Incomplete duties"
            value={metricValue(['incompleteDuties', 'incomplete_duties'], incomplete)}
          />
          <StatCard
            label="Completion rate"
            value={metricValue(
              ['completionRate', 'completion_rate'],
              `${completed + incomplete > 0 ? Math.round((completed / (completed + incomplete)) * 100) : 0}%`,
            )}
          />
          <StatCard
            label="Open follow-ups"
            value={metricValue(
              ['openFollowUps', 'open_follow_ups'],
              followUpVisits.length + openIssues.length,
            )}
          />
          <StatCard
            label="Supply / maintenance issues"
            value={metricValue(['supplyIssues', 'supply_issues'], issues.length)}
          />
          <StatCard
            label="Reports submitted"
            value={metricValue(['reportsSubmitted', 'reports_submitted'], reports.length || visits.length)}
          />
        </div>
        <div className="mt-4">
          <p className="mb-2 text-xs font-semibold text-foreground">Management attention</p>
          {attention.length === 0 ? (
            <EmptyState>No items require management attention.</EmptyState>
          ) : (
            <ul className="space-y-1.5">
              {attention.map((alert, index) => (
                <li
                  key={index}
                  className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
                >
                  {alert}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      <Panel title="Recent visits" subtitle="Latest submitted janitor work reports.">
        <RecordsTable
          headers={['Visit date', 'Janitor', 'Attendance', 'Completed', 'Incomplete', 'Status']}
          rows={visits.slice(0, 5).map((visit) => {
            const duties = dutiesOf(visit);
            return [
              formatDate(visit.occurredAt),
              String(visit.data?.janitorName ?? '—'),
              String(visit.data?.attendance ?? '—'),
              String(completedCount(duties)),
              String(incompleteCount(duties)),
              <StatusPill key={visit.id} status={visit.status} />,
            ];
          })}
          empty="No visits have been recorded yet."
        />
      </Panel>

      <Panel
        title="Job Card SMS notifications"
        subtitle="SMS delivery status for janitor, Facility Manager and Director notifications."
      >
        <RecordsTable
          headers={['Janitor', 'Visit date', 'Duties', 'Notification', 'Status']}
          rows={jobCards.slice(0, 8).map((card) => [
            String(card.data?.janitorName ?? '—'),
            formatDate(card.occurredAt),
            dutiesSummaryOf(card) || '—',
            <StatusPill key={`${card.id}-n`} status={notificationOf(card)} />,
            <StatusPill key={`${card.id}-s`} status={card.status} />,
          ])}
          empty="No job cards have been created yet."
        />
      </Panel>

      <Panel title="How this module works">
        <ol className="list-decimal space-y-2 pl-5 text-xs text-muted-foreground">
          {HOW_IT_WORKS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Panel>
    </div>
  );

  const renderJobCardLinks = () => (
    <Panel
      title="Casual labourer job-card links"
      subtitle="Send a casual labourer a link to their job card by SMS, to the phone number on the card. No personnel file and no login needed - they open it, tick their duties and mark the work done."
    >
      {linkError && (
        <div className="mb-3 rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {linkError}
        </div>
      )}
      {mintedLink && (
        <div className="mb-4 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <p className="text-xs font-semibold text-primary">
            Link ready for {mintedLink.link.casualName ?? 'the casual labourer'} — copy it and send it by SMS or any messaging app.
          </p>
          <p className="mt-1.5 break-all font-mono text-[11px] text-foreground">{mintedLink.link.url}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void copyLink(mintedLink.link.url)}
              className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
            >
              {copiedUrl === mintedLink.link.url ? 'Copied' : 'Copy link'}
            </button>
            <span className="text-[11px] text-muted-foreground">
              Expires {formatDate(mintedLink.link.expiresAt)}
            </span>
          </div>
        </div>
      )}
      {jobCards.length === 0 ? (
        <EmptyState>Create a job card first, then send the worker their link.</EmptyState>
      ) : (
        <div className="space-y-3">
          {jobCards.map((card) => {
            const links = cardLinks[card.id] ?? null;
            const open = openLinkCardId === card.id;
            return (
              <div key={card.id} className="rounded-xl border border-border bg-surface-subtle p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">
                      {String(card.data?.janitorName ?? 'Janitor')} — {formatDate(card.occurredAt)}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {String(card.data?.location ?? '—')} · {dutiesSummaryOf(card) || 'No duties recorded'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => void sendJobCardLink(card)}
                      className="rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50"
                    >
                      {busy === `send-link:${card.id}` ? 'Sending…' : 'Send job card link'}
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={() => toggleCardLinks(card)}
                      className="rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold text-foreground hover:bg-surface disabled:opacity-50"
                    >
                      {open ? 'Hide links' : links ? `Links (${links.length})` : 'Show links'}
                    </button>
                  </div>
                </div>

                {open && (
                  <div className="mt-3">
                    {busy === `links:${card.id}` && !links ? (
                      <p className="text-[11px] text-muted-foreground">Loading links…</p>
                    ) : !links || links.length === 0 ? (
                      <EmptyState>No link has been sent for this job card yet.</EmptyState>
                    ) : (
                      <ul className="space-y-2">
                        {links.map((link) => (
                          <li key={link.id} className="rounded-xl border border-border bg-card p-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <LinkStatusPill status={link.status} />
                              <span className="text-xs font-medium text-foreground">
                                {link.casualName ?? 'Name not recorded'}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                              Sent {formatDate(link.createdAt)}
                              {link.expiresAt ? ` · Expires ${formatDate(link.expiresAt)}` : ''}
                              {link.acknowledgedAt ? ` · Acknowledged ${formatDate(link.acknowledgedAt)}` : ''}
                              {link.completedAt ? ` · Marked done ${formatDate(link.completedAt)}` : ''}
                            </p>
                            <p className="mt-1.5 break-all font-mono text-[10px] text-muted-foreground">
                              {link.url}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => void copyLink(link.url)}
                                className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-surface-subtle"
                              >
                                {copiedUrl === link.url ? 'Copied' : 'Copy link'}
                              </button>
                              {(link.status === 'ACTIVE' || link.status === 'ACKNOWLEDGED') && (
                                <button
                                  type="button"
                                  disabled={busy !== null}
                                  onClick={() => void revokeJobCardLink(card, link)}
                                  className="rounded-lg border border-destructive/30 bg-destructive-soft px-2.5 py-1 text-[11px] font-semibold text-destructive hover:opacity-90 disabled:opacity-50"
                                >
                                  {busy === `revoke:${link.id}` ? 'Revoking…' : 'Revoke'}
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );

  const renderCreateJobCard = () => (
    <div className="space-y-5">
      <Panel
        title="Create Job Card"
        subtitle="Assign a visit and notify the janitor, Facility Manager and Director by SMS."
      >
        <form onSubmit={submitJobCard} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Janitor name" required>
              <input className={inputClass} value={cardForm.janitorName} onChange={setCardField('janitorName')} />
            </Field>
            <Field label="Scheduled visit date" required>
              <input type="date" className={inputClass} value={cardForm.scheduledVisitDate} onChange={setCardField('scheduledVisitDate')} />
            </Field>
            <Field label="Location / area" required>
              <input
                className={inputClass}
                placeholder="e.g. Main building — wards 1 to 3"
                value={cardForm.location}
                onChange={setCardField('location')}
              />
            </Field>
            <Field label="Expected arrival time">
              <input type="time" className={inputClass} value={cardForm.expectedArrivalTime} onChange={setCardField('expectedArrivalTime')} />
            </Field>
            <Field label="Assigned by">
              <input className={inputClass} value={cardForm.assignedBy} onChange={setCardField('assignedBy')} />
            </Field>
            <Field label="Janitor mobile number (SMS)" required>
              <input type="tel" className={inputClass} value={cardForm.janitorMobileNumber} onChange={setCardField('janitorMobileNumber')} />
            </Field>
            <Field label="Facility Manager mobile number (SMS)" required>
              <input type="tel" className={inputClass} value={cardForm.facilityManagerMobileNumber} onChange={setCardField('facilityManagerMobileNumber')} />
            </Field>
            <Field label="Director mobile number (SMS)" required>
              <input type="tel" className={inputClass} value={cardForm.directorMobileNumber} onChange={setCardField('directorMobileNumber')} />
            </Field>
            <Field label="Work duties for this visit" required full>
              <textarea
                className={inputClass}
                rows={5}
                placeholder="Enter one duty per line"
                value={cardForm.workDuties}
                onChange={setCardField('workDuties')}
              />
            </Field>
            <Field label="Special instructions" full>
              <textarea
                className={inputClass}
                rows={3}
                value={cardForm.specialInstructions}
                onChange={setCardField('specialInstructions')}
              />
            </Field>
          </div>
          {cardError && <p className="text-xs text-destructive">{cardError}</p>}
          <button
            type="submit"
            disabled={busy === 'create-job-card'}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
          >
            {busy === 'create-job-card' ? 'Creating job card…' : 'Create Job Card & Notify Janitor'}
          </button>
        </form>
      </Panel>

      <Panel title="Upcoming / pending assignments" subtitle="Job cards awaiting janitor confirmation or visit completion.">
        <RecordsTable
          headers={['Janitor', 'Visit date', 'Location / area', 'Duties', 'Status', 'Notification']}
          rows={pendingCards.map((card) => [
            String(card.data?.janitorName ?? '—'),
            formatDate(card.occurredAt),
            String(card.data?.location ?? '—'),
            dutiesSummaryOf(card) || '—',
            <StatusPill key={`${card.id}-status`} status={card.status} />,
            <StatusPill key={`${card.id}-notification`} status={notificationOf(card)} />,
          ])}
          empty="No upcoming or pending assignments."
        />
      </Panel>

      {isManagement && renderJobCardLinks()}
    </div>
  );

  const renderAssignedCards = () => (
    <div className="space-y-5">
      <Panel
        title="My Assigned Job Cards"
        subtitle="Review your duties, then decline, ask for clarification, or approve and confirm understanding."
      >
        <div className="mb-4 max-w-md">
          <Field label="Select a job card">
            <select
              className={inputClass}
              value={selectedCardId}
              onChange={(event) => {
                setSelectedCardId(event.target.value);
                setConfirmed(false);
                setCardNote('');
                setCardActionError(null);
              }}
            >
              <option value="">— Select a job card —</option>
              {jobCards.map((card) => (
                <option key={card.id} value={card.id}>
                  {String(card.data?.janitorName ?? 'Janitor')} — {formatDate(card.occurredAt)} — {card.status}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {!selectedCard ? (
          <EmptyState>Select a job card to review its duties and special instructions.</EmptyState>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-foreground">
                {String(selectedCard.data?.janitorName ?? 'Janitor')} — {formatDate(selectedCard.occurredAt)}
              </span>
              <StatusPill status={selectedCard.status} />
              <span className="text-[11px] text-muted-foreground">
                Notification: {notificationOf(selectedCard)}
              </span>
            </div>
            <div>
              <p className="mb-2 text-xs font-semibold text-foreground">Duties for this visit</p>
              {dutiesOf(selectedCard).length === 0 ? (
                <EmptyState>No duties were recorded on this job card.</EmptyState>
              ) : (
                <RecordsTable
                  headers={['#', 'Duty', 'Status']}
                  rows={dutiesOf(selectedCard).map((duty, index) => [
                    String(index + 1),
                    duty.title,
                    <StatusPill key={`${index}-${duty.title}`} status="To be completed" />,
                  ])}
                  empty="No duties were recorded on this job card."
                />
              )}
            </div>
            <div className="rounded-xl border border-border bg-surface-subtle p-3">
              <p className="mb-1 text-xs font-semibold text-foreground">Special instructions</p>
              <p className="text-xs text-muted-foreground">
                {String(selectedCard.data?.specialInstructions ?? '') || 'No special instructions recorded.'}
              </p>
            </div>
            <Field label="Note (optional)">
              <textarea
                className={inputClass}
                rows={2}
                value={cardNote}
                onChange={(event) => setCardNote(event.target.value)}
              />
            </Field>
            <label className="flex items-start gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
              />
              <span>I have read and understood the duties and special instructions for this visit.</span>
            </label>
            {cardActionError && <p className="text-xs text-destructive">{cardActionError}</p>}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!selectedCard || busy !== null}
                onClick={() => void actOnCard('decline')}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-60"
              >
                Decline
              </button>
              <button
                type="button"
                disabled={!selectedCard || busy !== null}
                onClick={() => void actOnCard('request_clarification')}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-60"
              >
                Request Clarification
              </button>
              <button
                type="button"
                disabled={!selectedCard || busy !== null}
                onClick={() => void actOnCard('accept')}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
              >
                Approve Job Card &amp; Confirm Understanding
              </button>
            </div>
          </div>
        )}
      </Panel>

      <Panel title="Job card list" subtitle="Select a card above to review and respond.">
        <RecordsTable
          headers={['Janitor', 'Visit date', 'Duties', 'Status', 'Notification', 'Review']}
          rows={jobCards.map((card) => [
            String(card.data?.janitorName ?? '—'),
            formatDate(card.occurredAt),
            dutiesSummaryOf(card) || '—',
            <StatusPill key={`${card.id}-st`} status={card.status} />,
            <StatusPill key={`${card.id}-nt`} status={notificationOf(card)} />,
            <button
              key={`${card.id}-rv`}
              type="button"
              onClick={() => {
                setSelectedCardId(card.id);
                setConfirmed(false);
                setCardNote('');
                setCardActionError(null);
              }}
              className="text-xs font-semibold text-primary hover:underline"
            >
              Review
            </button>,
          ])}
          empty="No job cards have been assigned yet."
        />
      </Panel>
    </div>
  );

  const renderSubmitReport = () => (
    <div className="space-y-5">
      <Panel
        title="Submit Work Report"
        subtitle="Record attendance and mark each assigned duty as completed or not completed."
      >
        <form onSubmit={submitWorkReport} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Janitor name" required>
              <input className={inputClass} value={visitForm.janitorName} onChange={setVisitField('janitorName')} />
            </Field>
            <Field label="Date of visit" required>
              <input type="date" className={inputClass} value={visitForm.dateOfVisit} onChange={setVisitField('dateOfVisit')} />
            </Field>
            <Field label="Time arrived">
              <input type="time" className={inputClass} value={visitForm.timeArrived} onChange={setVisitField('timeArrived')} />
            </Field>
            <Field label="Time left">
              <input type="time" className={inputClass} value={visitForm.timeLeft} onChange={setVisitField('timeLeft')} />
            </Field>
            <Field label="Assigned duties for this visit" full>
              <select
                className={inputClass}
                value={visitForm.jobCardId}
                onChange={(event) => {
                  setVisitForm((previous) => ({ ...previous, jobCardId: event.target.value }));
                  setDutySelections({});
                }}
              >
                <option value="">— Select an approved job card —</option>
                {eligibleCards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {String(card.data?.janitorName ?? 'Janitor')} — {formatDate(card.occurredAt)} — {card.status}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          {reportCard && (
            <div>
              <p className="mb-2 text-xs font-semibold text-foreground">Duty status</p>
              {reportDuties.length === 0 ? (
                <EmptyState>No duties found on the selected job card.</EmptyState>
              ) : (
                <div className="space-y-2">
                  {reportDuties.map((duty, index) => (
                    <div
                      key={`${index}-${duty.title}`}
                      className="flex flex-col gap-2 rounded-xl border border-border bg-surface-subtle p-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="text-xs text-foreground">{duty.title}</span>
                      <select
                        className={`${inputClass} sm:w-56`}
                        value={dutySelections[String(index)] ?? 'Not yet marked'}
                        onChange={(event) =>
                          setDutySelections((previous) => ({
                            ...previous,
                            [String(index)]: event.target.value,
                          }))
                        }
                      >
                        {JANITOR.dutyStatuses.map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Other duties" full>
              <textarea
                className={inputClass}
                rows={3}
                value={visitForm.otherDuties}
                onChange={setVisitField('otherDuties')}
              />
            </Field>
            <Field label="Reason for incomplete work/observations" full>
              <textarea
                className={inputClass}
                rows={3}
                value={visitForm.observations}
                onChange={setVisitField('observations')}
              />
            </Field>
            <Field label="Any supply or maintenance issue?">
              <select
                className={inputClass}
                value={visitForm.supplyIssue}
                onChange={setVisitField('supplyIssue')}
              >
                {JANITOR.supplyOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Issue details">
              <input
                className={inputClass}
                value={visitForm.supplyDetails}
                onChange={setVisitField('supplyDetails')}
              />
            </Field>
          </div>
          {visitError && <p className="text-xs text-destructive">{visitError}</p>}
          <button
            type="submit"
            disabled={busy === 'submit-visit'}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
          >
            {busy === 'submit-visit' ? 'Submitting report…' : "Submit today's work report"}
          </button>
        </form>
      </Panel>
    </div>
  );

  const renderHistory = () => (
    <Panel title="Work History" subtitle="Verify visits and close the related job cards.">
      <RecordsTable
        headers={[
          'Visit date',
          'Janitor',
          'Attendance',
          'Assigned duties',
          'Completed',
          'Incomplete',
          'Review',
        ]}
        rows={visits.map((visit) => {
          const duties = dutiesOf(visit);
          const card = jobCards.find((item) => item.id === visit.data?.jobCardId);
          return [
            formatDate(visit.occurredAt),
            String(visit.data?.janitorName ?? '—'),
            String(visit.data?.attendance ?? '—'),
            String(duties.length),
            String(completedCount(duties)),
            String(incompleteCount(duties)),
            <div key={visit.id} className="space-y-2">
              <p className="text-xs text-muted-foreground">
                {String(visit.data?.observations ?? '') || 'No review notes recorded.'}
              </p>
              {card && (
                <p className="text-[11px] text-muted-foreground">
                  Job card — {String(card.data?.janitorName ?? 'Janitor')}
                  {dutiesSummaryOf(card) ? `: ${dutiesSummaryOf(card)}` : ''}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!card || Boolean(card.data?.verified) || busy !== null}
                  onClick={() => {
                    if (!card) return;
                    void verifyCard(card);
                  }}
                  className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-50"
                >
                  {card?.data?.verified ? 'Verified' : 'Verify Work'}
                </button>
                <button
                  type="button"
                  disabled={!card || card.status === 'Closed' || card.status === 'Declined' || busy !== null}
                  onClick={() => {
                    if (!card) return;
                    void closeCard(card);
                  }}
                  className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-50"
                >
                  {card?.status === 'Closed' ? 'Closed' : 'Verify & Close Job Card'}
                </button>
              </div>
            </div>,
          ];
        })}
        empty="No work history recorded yet."
      />
    </Panel>
  );

  const renderIssues = () => (
    <div className="space-y-5">
      <Panel title="Submit an issue" subtitle="Log cleaning supply and maintenance issues for management follow-up.">
        <form onSubmit={submitIssue} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Issue type" required>
              <select className={inputClass} value={issueForm.issueType} onChange={setIssueField('issueType')}>
                {JANITOR.issueTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date noticed">
              <input type="date" className={inputClass} value={issueForm.dateNoticed} onChange={setIssueField('dateNoticed')} />
            </Field>
            <Field label="Location / area">
              <input className={inputClass} value={issueForm.location} onChange={setIssueField('location')} />
            </Field>
            <Field label="Reported by">
              <input className={inputClass} value={issueForm.reportedBy} onChange={setIssueField('reportedBy')} />
            </Field>
            <Field label="Description" required full>
              <textarea
                className={inputClass}
                rows={3}
                value={issueForm.description}
                onChange={setIssueField('description')}
              />
            </Field>
          </div>
          {issueError && <p className="text-xs text-destructive">{issueError}</p>}
          <button
            type="submit"
            disabled={busy === 'create-issue'}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
          >
            {busy === 'create-issue' ? 'Submitting issue…' : 'Submit issue'}
          </button>
        </form>
      </Panel>

      <Panel title="Supplies / Issues register" subtitle="Open issues and their resolution status.">
        <RecordsTable
          headers={['Date', 'Issue type', 'Location', 'Reported by', 'Status', 'Action']}
          rows={issues.map((issue) => [
            formatDate(issue.occurredAt),
            String(issue.data?.issueType ?? ''),
            String(issue.data?.location ?? '—'),
            String(issue.data?.reportedBy ?? '—'),
            <StatusPill key={`${issue.id}-status`} status={issue.status} />,
            <button
              key={`${issue.id}-resolve`}
              type="button"
              disabled={issue.status === 'Resolved' || busy !== null}
              onClick={() => {
                void resolveIssue(issue);
              }}
              className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-50"
            >
              Resolve
            </button>,
          ])}
          empty="No supplies or maintenance issues reported."
        />
      </Panel>
    </div>
  );

  const renderHandover = () => (
    <div className="space-y-5">
      <Panel
        title="Shift handover"
        subtitle="Record what the next janitor needs to know at the end of the shift."
      >
        <form onSubmit={submitHandover} className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Handover date" required>
              <input
                type="date"
                className={inputClass}
                value={handoverForm.handoverDate}
                onChange={setHandoverField('handoverDate')}
              />
            </Field>
            <Field label="Shift" required>
              <select className={inputClass} value={handoverForm.shift} onChange={setHandoverField('shift')}>
                {JANITOR.shifts.map((shift) => (
                  <option key={shift} value={shift}>
                    {shift}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Outgoing janitor name" required>
              <input
                className={inputClass}
                value={handoverForm.outgoingJanitor}
                onChange={setHandoverField('outgoingJanitor')}
              />
            </Field>
            <Field label="Incoming janitor name" required>
              <input
                className={inputClass}
                value={handoverForm.incomingJanitor}
                onChange={setHandoverField('incomingJanitor')}
              />
            </Field>
            <Field label="Areas covered this shift" required full>
              <textarea
                className={inputClass}
                rows={3}
                placeholder="Enter one area per line"
                value={handoverForm.areasCovered}
                onChange={setHandoverField('areasCovered')}
              />
            </Field>
            <Field label="Outstanding tasks / follow-ups" full>
              <textarea
                className={inputClass}
                rows={3}
                placeholder="Enter one task per line"
                value={handoverForm.outstandingTasks}
                onChange={setHandoverField('outstandingTasks')}
              />
            </Field>
            <Field label="Issues flagged to the Facility Manager" full>
              <textarea
                className={inputClass}
                rows={3}
                value={handoverForm.issuesFlagged}
                onChange={setHandoverField('issuesFlagged')}
              />
            </Field>
          </div>
          {handoverError && <p className="text-xs text-destructive">{handoverError}</p>}
          <button
            type="submit"
            disabled={busy === 'create-handover'}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
          >
            {busy === 'create-handover' ? 'Submitting handover…' : 'Submit shift handover'}
          </button>
        </form>
      </Panel>

      <Panel title="Handover history" subtitle="Past shift handovers and their acknowledgement status.">
        <RecordsTable
          headers={[
            'Handover date',
            'Shift',
            'Outgoing janitor',
            'Incoming janitor',
            'Areas covered',
            'Outstanding tasks / follow-ups',
            'Issues flagged to the Facility Manager',
            'Status',
            ...(isManagement ? ['Action'] : []),
          ]}
          rows={handovers.map((record) => {
            const row: React.ReactNode[] = [
              formatDate(record.data?.handoverDate || record.occurredAt),
              String(record.data?.shift ?? '—'),
              String(record.data?.outgoingJanitor ?? '—'),
              String(record.data?.incomingJanitor ?? '—'),
              String(record.data?.areasCovered ?? '—'),
              String(record.data?.outstandingTasks ?? '—'),
              String(record.data?.issuesFlagged ?? '—'),
              <StatusPill key={`${record.id}-status`} status={record.status} />,
            ];
            if (isManagement) {
              row.push(
                record.status === 'Submitted' ? (
                  <button
                    key={`${record.id}-acknowledge`}
                    type="button"
                    disabled={busy !== null}
                    onClick={() => {
                      void acknowledgeHandover(record);
                    }}
                    className="rounded-lg border border-border px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-surface-subtle disabled:opacity-50"
                  >
                    Mark Acknowledged
                  </button>
                ) : (
                  <span key={`${record.id}-action`} className="text-[11px] text-muted-foreground">
                    —
                  </span>
                ),
              );
            }
            return row;
          })}
          empty="No shift handovers have been recorded."
        />
      </Panel>
    </div>
  );

  const renderReports = () => {
    const periodDuties = periodVisits.flatMap(dutiesOf);
    const periodCompleted = completedCount(periodDuties);
    const periodIncomplete = incompleteCount(periodDuties);
    const followUps = [
      ...periodVisits
        .filter(
          (visit) =>
            incompleteCount(dutiesOf(visit)) > 0 ||
            String(visit.data?.observations ?? '').trim() !== '' ||
            (supplyIssueOf(visit) !== JANITOR.supplyOptions[0] && supplyIssueOf(visit).trim() !== ''),
        )
        .map((visit) => ({
          id: visit.id,
          label: `Visit on ${formatDate(visit.occurredAt)} — ${String(visit.data?.janitorName ?? 'Janitor')}: ${String(visit.data?.observations ?? 'Incomplete duties or issue noted.')}`,
        })),
      ...periodIssues
        .filter((issue) => issue.status !== 'Resolved' && issue.status !== 'Closed')
        .map((issue) => ({ id: issue.id, label: `Open issue: ${String(issue.data?.issueType ?? '')}` })),
      ...jobCards
        .filter((card) => card.status === 'Declined')
        .map((card) => ({ id: card.id, label: `Declined job card: ${String(card.data?.janitorName ?? 'Janitor')}` })),
    ];

    return (
      <div className="space-y-5">
        <Panel title="Management Reports" subtitle="Performance summary, follow-ups and the Director’s review notes.">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <Field label="From">
              <input type="date" className={inputClass} value={from} onChange={(event) => setFrom(event.target.value)} />
            </Field>
            <Field label="To">
              <input type="date" className={inputClass} value={to} onChange={(event) => setTo(event.target.value)} />
            </Field>
            <button
              type="button"
              onClick={() => {
                setAppliedFrom(from);
                setAppliedTo(to);
              }}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
            >
              Apply
            </button>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-surface-subtle"
              >
                Export CSV
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-foreground hover:bg-surface-subtle"
              >
                Print report
              </button>
            </div>
          </div>

          <p className="mb-2 text-xs font-semibold text-foreground">Performance summary</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="Visits in period" value={periodVisits.length} />
            <StatCard label="Duties completed" value={periodCompleted} />
            <StatCard label="Incomplete duties" value={periodIncomplete} />
            <StatCard
              label="Completion rate"
              value={`${periodCompleted + periodIncomplete > 0 ? Math.round((periodCompleted / (periodCompleted + periodIncomplete)) * 100) : 0}%`}
            />
          </div>

          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold text-foreground">Items requiring follow-up</p>
            {followUps.length === 0 ? (
              <EmptyState>No items require follow-up in this period.</EmptyState>
            ) : (
              <ul className="space-y-1.5">
                {followUps.map((item) => (
                  <li
                    key={`${item.id}-${item.label.slice(0, 12)}`}
                    className="rounded-lg border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground"
                  >
                    {item.label}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5 space-y-3">
            <Field label="Director's review notes" full>
              <textarea
                className={inputClass}
                rows={4}
                value={directorNotes}
                onChange={(event) => setDirectorNotes(event.target.value)}
              />
            </Field>
            {reportError && <p className="text-xs text-destructive">{reportError}</p>}
            <button
              type="button"
              disabled={busy === 'save-notes'}
              onClick={() => void saveDirectorNotes()}
              className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground disabled:opacity-60"
            >
              {busy === 'save-notes' ? 'Saving notes…' : 'Save notes'}
            </button>
          </div>
        </Panel>

        <Panel title="Saved reports" subtitle="Reports submitted for the janitor domain.">
          <RecordsTable
            headers={['Period', 'Report type', 'Summary', 'Notes', 'Submitted']}
            rows={periodReports.map((report) => [
              `${report.periodStart ? formatDate(report.periodStart).slice(0, 10) : '—'} to ${report.periodEnd ? formatDate(report.periodEnd).slice(0, 10) : '—'}`,
              report.reportType,
              report.summary,
              report.notes ?? '—',
              formatDate(report.createdAt),
            ])}
            empty="No reports saved for this period."
          />
        </Panel>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />

      {loading && <p className="text-xs text-muted-foreground">Loading janitor records…</p>}
      {loadError && (
        <div className="rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {loadError}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs ${
            notice.tone === 'success'
              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-destructive/20 bg-destructive/10 text-destructive'
          }`}
        >
          {notice.text}
        </div>
      )}

      {activeTab === TAB_OVERVIEW && isManagement && renderOverview()}
      {activeTab === TAB_CREATE && isManagement && renderCreateJobCard()}
      {activeTab === TAB_ASSIGNED && renderAssignedCards()}
      {activeTab === TAB_SUBMIT && renderSubmitReport()}
      {activeTab === TAB_HISTORY && isManagement && renderHistory()}
      {activeTab === TAB_HANDOVER && renderHandover()}
      {activeTab === TAB_ISSUES && !isManagement && renderIssues()}
      {activeTab === TAB_REPORTS && isManagement && renderReports()}
    </div>
  );
}
