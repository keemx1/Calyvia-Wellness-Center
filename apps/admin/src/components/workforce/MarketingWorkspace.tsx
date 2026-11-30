'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  workforceApi,
  type MarketingLead,
  type WorkforceOverview,
  type WorkforceRecord,
  type WorkforceReport,
} from './api';
import { MARKETING, today } from './constants';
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

interface MarketingWorkspaceProps {
  token: string | null;
  apiUrl: string;
  isManagement?: boolean;
}

type FollowUpDraft = {
  status: string;
  date: string;
  owner: string;
  note: string;
};

// Management reviews what staff report; staff carry out the marketing work.
const STAFF_TABS = [
  'Overview',
  'My Tasks',
  'Content',
  'Enquiries',
  'Activities & Spend',
  'Weekly Report',
] as const;

const MANAGEMENT_TABS = ['Overview', 'Management'] as const;

const DAILY_ROUTINE = [
  'Check assigned tasks.',
  'Update work progress.',
  'Record content when created or published.',
  'Record each new enquiry and follow-up.',
  'Submit one weekly report.',
];

const buttonClass =
  'rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButtonClass =
  'rounded-xl border border-border bg-surface px-3 py-2 text-xs font-medium text-foreground transition hover:bg-surface-subtle disabled:cursor-not-allowed disabled:opacity-50';

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function display(value: unknown): React.ReactNode {
  const text = asText(value).trim();
  return text ? text : '—';
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unable to complete the request.';
}

function recordTitle(record: WorkforceRecord): string {
  const dataTitle = asText(record.data?.title).trim();
  return dataTitle || asText(record.title).trim() || record.recordType;
}

function recordStatus(record: WorkforceRecord): string {
  const dataStatus = asText(record.data?.status).trim();
  return dataStatus || asText(record.status).trim() || '—';
}

function timeValue(value?: string | null): number {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : 0;
}

function sortRecords(records: WorkforceRecord[]): WorkforceRecord[] {
  return [...records].sort((a, b) => timeValue(b.occurredAt) - timeValue(a.occurredAt));
}

function sortLeads(leads: MarketingLead[]): MarketingLead[] {
  return [...leads].sort((a, b) => timeValue(b.createdAt) - timeValue(a.createdAt));
}

function sortReports(reports: WorkforceReport[]): WorkforceReport[] {
  return [...reports].sort(
    (a, b) => timeValue(b.periodEnd || b.createdAt) - timeValue(a.periodEnd || a.createdAt),
  );
}

function dateInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function weekEndingStart(weekEnding: string): string {
  const date = new Date(`${weekEnding}T00:00:00`);
  if (Number.isNaN(date.getTime())) return weekEnding;
  date.setDate(date.getDate() - 6);
  return dateInput(date);
}

function monthKey(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(key: string): string {
  const date = new Date(`${key}-01T00:00:00`);
  if (Number.isNaN(date.getTime())) return key;
  return date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

function numberValue(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(asText(value));
  return Number.isFinite(number) ? number : 0;
}

function approvalTrail(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object',
  );
}

function trailText(value: unknown): React.ReactNode {
  const entries = approvalTrail(value);
  if (entries.length === 0) return '—';
  return entries
    .map((entry) => {
      const status = asText(entry.status) || 'Updated';
      const note = asText(entry.note);
      return note ? `${status} (${note})` : status;
    })
    .join(' → ');
}

function metricFromOverview(
  overview: WorkforceOverview | null,
  keys: string[],
  fallback: number,
): number {
  for (const key of keys) {
    const value = overview?.metrics?.[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return fallback;
}

function safeLink(value: unknown): string | undefined {
  const link = asText(value).trim();
  return /^https?:\/\//i.test(link) ? link : undefined;
}

function csvCell(value: unknown): string {
  let raw = '';
  if (value !== null && value !== undefined) {
    raw = typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  return `"${raw.replace(/"/g, '""')}"`;
}

function maskPhone(value: unknown): string {
  const phone = asText(value).trim();
  if (!phone) return '—';
  return phone.length <= 4 ? '••••' : `•••• ${phone.slice(-4)}`;
}

function leadDateReceived(lead: MarketingLead): string {
  const extended = lead as MarketingLead & {
    data?: Record<string, unknown>;
    dateReceived?: string;
  };
  return asText(extended.data?.dateReceived ?? extended.dateReceived ?? lead.createdAt);
}

export default function MarketingWorkspace({
  token,
  apiUrl,
  isManagement = false,
}: MarketingWorkspaceProps) {
  const tabs = useMemo<string[]>(
    () => (isManagement ? [...MANAGEMENT_TABS] : [...STAFF_TABS]),
    [isManagement],
  );

  const [activeTab, setActiveTab] = useState<string>('Overview');
  const [overview, setOverview] = useState<WorkforceOverview | null>(null);
  const [records, setRecords] = useState<WorkforceRecord[]>([]);
  const [leads, setLeads] = useState<MarketingLead[]>([]);
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [contentFilter, setContentFilter] = useState('All');

  const [taskForm, setTaskForm] = useState({ taskId: '', status: MARKETING.taskStatuses[0], note: '' });
  const [assignForm, setAssignForm] = useState({
    title: '',
    dueDate: '',
    instructions: '',
    assignedTo: '',
  });
  const [contentForm, setContentForm] = useState({
    title: '',
    platform: MARKETING.platforms[0],
    format: MARKETING.formats[0],
    date: today(),
    status: MARKETING.contentStatuses[0],
    link: '',
    caption: '',
    consent: false,
  });
  const [leadForm, setLeadForm] = useState({
    fullName: '',
    phone: '',
    dateReceived: today(),
    source: MARKETING.sources[0],
    serviceInterest: MARKETING.interests[0],
    followUpStatus: MARKETING.followUpStatuses[0],
    nextFollowUpDate: '',
    followUpOwner: '',
    followUpNote: '',
  });
  const [followUpDrafts, setFollowUpDrafts] = useState<Record<string, FollowUpDraft>>({});
  const [activityForm, setActivityForm] = useState({
    type: MARKETING.activityTypes[0],
    date: today(),
    outcome: '',
    evidenceLink: '',
    deliverables: '',
  });
  const [expenseForm, setExpenseForm] = useState({
    date: today(),
    type: MARKETING.expenseTypes[0],
    amount: '',
    approvedBy: '',
    purpose: '',
  });
  const [reportForm, setReportForm] = useState({
    weekEnding: today(),
    mainWork: '',
    challenges: '',
    priorities: '',
  });

  useEffect(() => {
    if (!tabs.includes(activeTab)) setActiveTab('Overview');
  }, [tabs, activeTab]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const failures: string[] = [];

    const [overviewResult, recordsResult, leadsResult, reportsResult] = await Promise.allSettled([
      workforceApi.overview(apiUrl, token, 'MARKETING'),
      workforceApi.records(apiUrl, token, { domain: 'MARKETING' }),
      workforceApi.leads(apiUrl, token),
      workforceApi.reports(apiUrl, token, 'MARKETING'),
    ]);

    if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value);
    else failures.push(errorMessage(overviewResult.reason));

    if (recordsResult.status === 'fulfilled') setRecords(sortRecords(recordsResult.value));
    else failures.push(errorMessage(recordsResult.reason));

    if (leadsResult.status === 'fulfilled') setLeads(sortLeads(leadsResult.value));
    else failures.push(errorMessage(leadsResult.reason));

    if (reportsResult.status === 'fulfilled') setReports(sortReports(reportsResult.value));
    else failures.push(errorMessage(reportsResult.reason));

    if (failures.length > 0) setError(failures[0]);
    setLoading(false);
  }, [apiUrl, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const tasks = useMemo(() => records.filter((record) => record.recordType === 'TASK'), [records]);
  const content = useMemo(
    () => records.filter((record) => record.recordType === 'CONTENT'),
    [records],
  );
  const activities = useMemo(
    () => records.filter((record) => record.recordType === 'ACTIVITY'),
    [records],
  );
  const expenses = useMemo(
    () => records.filter((record) => record.recordType === 'EXPENSE'),
    [records],
  );

  const filteredContent = useMemo(
    () =>
      contentFilter === 'All'
        ? content
        : content.filter((record) => recordStatus(record) === contentFilter),
    [content, contentFilter],
  );

  const isOverdue = useCallback((record: WorkforceRecord): boolean => {
    const status = recordStatus(record).toLowerCase();
    if (status === 'completed' || status === 'published') return false;
    if (!record.dueAt) return false;
    const due = timeValue(record.dueAt);
    return due > 0 && due < Date.now();
  }, []);

  const dashboard = useMemo(() => {
    const assigned = tasks.length;
    const outstanding = tasks.filter((task) => recordStatus(task).toLowerCase() !== 'completed').length;
    const awaiting = content.filter(
      (item) => recordStatus(item) === 'Awaiting Approval',
    ).length;
    const enquiries = leads.length;

    return {
      assigned: metricFromOverview(overview, ['tasksAssigned', 'tasks_assigned', 'Tasks assigned'], assigned),
      outstanding: metricFromOverview(
        overview,
        ['tasksOutstanding', 'tasks_outstanding', 'Tasks outstanding'],
        outstanding,
      ),
      awaiting: metricFromOverview(
        overview,
        [
          'contentAwaitingApproval',
          'content_awaiting_approval',
          'Content awaiting approval',
        ],
        awaiting,
      ),
      enquiries: metricFromOverview(
        overview,
        ['enquiriesRecorded', 'enquiries_recorded', 'Enquiries recorded'],
        enquiries,
      ),
    };
  }, [content, leads.length, overview, tasks]);

  const attentionItems = useMemo(() => {
    const items: string[] = [];
    if (overview?.alerts?.length) items.push(...overview.alerts.filter(Boolean));

    const blocked = tasks.filter((task) => {
      const status = recordStatus(task).toLowerCase();
      return status === 'blocked' || isOverdue(task);
    });
    if (blocked.length > 0) items.push(`${blocked.length} task(s) blocked or overdue.`);

    const awaiting = content.filter((item) => recordStatus(item) === 'Awaiting Approval').length;
    if (awaiting > 0) items.push(`${awaiting} content item(s) awaiting approval.`);

    const changes = content.filter((item) => recordStatus(item) === 'Changes Required').length;
    if (changes > 0) items.push(`${changes} content item(s) need changes.`);

    const followUps = leads.filter((lead) => {
      const status = asText(lead.followUpStatus);
      const due = timeValue(lead.nextFollowUpDate);
      return status === 'Follow-up required' || (due > 0 && due < Date.now() && status !== 'Closed');
    });
    if (followUps.length > 0) items.push(`${followUps.length} enquiry follow-up(s) outstanding.`);

    return Array.from(new Set(items)).slice(0, 8);
  }, [content, isOverdue, leads, overview, tasks]);

  const recentActivity = useMemo(() => {
    if (overview?.recent?.length) return sortRecords(overview.recent).slice(0, 6);
    return sortRecords(records).slice(0, 6);
  }, [overview, records]);

  const followUpFor = useCallback(
    (lead: MarketingLead): FollowUpDraft =>
      followUpDrafts[lead.id] ?? {
        status: asText(lead.followUpStatus) || MARKETING.followUpStatuses[0],
        date: asText(lead.nextFollowUpDate),
        owner: asText(lead.followUpOwner),
        note: '',
      },
    [followUpDrafts],
  );

  const setFollowUpField = useCallback(
    (id: string, field: keyof FollowUpDraft, value: string) => {
      setFollowUpDrafts((previous) => ({
        ...previous,
        [id]: {
          status: previous[id]?.status ?? MARKETING.followUpStatuses[0],
          date: previous[id]?.date ?? '',
          owner: previous[id]?.owner ?? '',
          note: previous[id]?.note ?? '',
          [field]: value,
        },
      }));
    },
    [],
  );

  const runAction = useCallback(async (key: string, action: () => Promise<void>) => {
    setError('');
    setSuccess('');
    setBusy(key);
    try {
      await action();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(null);
    }
  }, []);

  const saveTaskProgress = (event: React.FormEvent) => {
    event.preventDefault();
    void runAction('task', async () => {
      if (!taskForm.taskId) throw new Error('Select a task to update.');
      const task = tasks.find((item) => item.id === taskForm.taskId);
      if (!task) throw new Error('The selected task is no longer available.');

      const note = taskForm.note.trim();
      const updated = await workforceApi.updateRecord(apiUrl, token, task.id, {
        status: taskForm.status,
        data: {
          ...task.data,
          status: taskForm.status,
          progressNote: note,
          updatedAt: new Date().toISOString(),
        },
      });
      setRecords((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
      setTaskForm({ taskId: '', status: MARKETING.taskStatuses[0], note: '' });
      setSuccess('Task progress saved.');
    });
  };

  const assignTask = (event: React.FormEvent) => {
    event.preventDefault();
    void runAction('assign', async () => {
      const title = assignForm.title.trim();
      const instructions = assignForm.instructions.trim();
      if (!title) throw new Error('Task title is required.');
      if (!assignForm.dueDate) throw new Error('Due date is required.');
      if (!instructions) throw new Error('Instructions / expected result are required.');

      const assignedTo = assignForm.assignedTo.trim();
      const created = await workforceApi.createRecord(apiUrl, token, {
        domain: 'MARKETING',
        recordType: 'TASK',
        title,
        status: 'Assigned',
        occurredAt: today(),
        dueAt: assignForm.dueDate,
        ...(assignedTo ? { assignedTo } : {}),
        data: {
          title,
          dueDate: assignForm.dueDate,
          instructions,
          assignedTo,
          status: 'Assigned',
        },
      });
      setRecords((previous) => sortRecords([...previous, created]));
      setAssignForm({ title: '', dueDate: '', instructions: '', assignedTo: '' });
      setSuccess('Task assigned.');
    });
  };

  const saveContent = (event: React.FormEvent) => {
    event.preventDefault();
    void runAction('content', async () => {
      const title = contentForm.title.trim();
      if (!title) throw new Error('Content title is required.');

      const created = await workforceApi.createRecord(apiUrl, token, {
        domain: 'MARKETING',
        recordType: 'CONTENT',
        title,
        status: contentForm.status,
        occurredAt: contentForm.date || today(),
        data: {
          title,
          platform: contentForm.platform,
          format: contentForm.format,
          date: contentForm.date,
          status: contentForm.status,
          link: contentForm.link.trim(),
          caption: contentForm.caption.trim(),
          consent: contentForm.consent ? 'Confirmed' : 'Not confirmed',
          consentConfirmed: contentForm.consent,
          approvalTrail: [
            {
              status: contentForm.status,
              note: 'Content saved',
              at: new Date().toISOString(),
            },
          ],
        },
      });
      setRecords((previous) => sortRecords([...previous, created]));
      setContentForm({
        title: '',
        platform: MARKETING.platforms[0],
        format: MARKETING.formats[0],
        date: today(),
        status: MARKETING.contentStatuses[0],
        link: '',
        caption: '',
        consent: false,
      });
      setContentFilter('All');
      setSuccess('Content saved.');
    });
  };

  const reviewContent = (record: WorkforceRecord, decision: 'approve' | 'changes') => {
    const status = decision === 'approve' ? 'Approved' : 'Changes Required';
    const note = decision === 'approve' ? 'Approved by manager' : 'Changes requested by manager';
    void runAction('review', async () => {
      const result = await workforceApi.action(apiUrl, token, record.id, {
        action: decision,
        note,
        data: { status },
      });
      const existing = approvalTrail(result.data?.approvalTrail ?? record.data?.approvalTrail);
      const alreadyRecorded = existing.some(
        (entry) => asText(entry.status) === status && asText(entry.note) === note,
      );
      const trail = alreadyRecorded
        ? existing
        : [...existing, { status, note, by: 'Manager', at: new Date().toISOString() }];
      const updated: WorkforceRecord = {
        ...result,
        data: { ...result.data, ...record.data, status, approvalTrail: trail },
      };
      setRecords((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
      setSuccess(status === 'Approved' ? 'Content approved.' : 'Change request recorded.');
    });
  };

  const recordEnquiry = (event: React.FormEvent) => {
    event.preventDefault();
    void runAction('lead', async () => {
      const fullName = leadForm.fullName.trim();
      const phone = leadForm.phone.trim();
      if (!fullName) throw new Error('Name is required.');
      if (!phone) throw new Error('Contact number is required.');
      if (!leadForm.dateReceived) throw new Error('Date received is required.');
      if (!leadForm.source) throw new Error('Source is required.');
      if (!leadForm.followUpStatus) throw new Error('Follow-up status is required.');

      const created = await workforceApi.createLead(apiUrl, token, {
        fullName,
        phone,
        dateReceived: leadForm.dateReceived,
        source: leadForm.source,
        serviceInterest: leadForm.serviceInterest,
        followUpStatus: leadForm.followUpStatus,
        nextFollowUpDate: leadForm.nextFollowUpDate,
        followUpOwner: leadForm.followUpOwner.trim(),
        followUpNote: leadForm.followUpNote.trim(),
        status: leadForm.followUpStatus,
      });
      setLeads((previous) => sortLeads([...previous, created]));
      setLeadForm({
        fullName: '',
        phone: '',
        dateReceived: today(),
        source: MARKETING.sources[0],
        serviceInterest: MARKETING.interests[0],
        followUpStatus: MARKETING.followUpStatuses[0],
        nextFollowUpDate: '',
        followUpOwner: '',
        followUpNote: '',
      });
      setSuccess('Enquiry recorded.');
    });
  };

  const updateFollowUp = (lead: MarketingLead) => {
    const draft = followUpFor(lead);
    void runAction('followUp', async () => {
      if (!draft.status) throw new Error('Follow-up status is required.');
      const updated = await workforceApi.followUpLead(apiUrl, token, lead.id, {
        fullName: lead.fullName,
        phone: lead.phone,
        source: lead.source,
        serviceInterest: lead.serviceInterest,
        followUpStatus: draft.status,
        nextFollowUpDate: draft.date,
        followUpOwner: draft.owner.trim(),
        followUpNote: draft.note.trim() || lead.followUpNote,
        status: draft.status,
      });
      setLeads((previous) => previous.map((item) => (item.id === updated.id ? updated : item)));
      setFollowUpDrafts((previous) => ({ ...previous, [lead.id]: { ...draft, note: '' } }));
      setSuccess('Follow-up updated.');
    });
  };

  const recordActivity = (event: React.FormEvent) => {
    event.preventDefault();
    void runAction('activity', async () => {
      const outcome = activityForm.outcome.trim();
      if (!outcome) throw new Error('Outcome is required.');

      const created = await workforceApi.createRecord(apiUrl, token, {
        domain: 'MARKETING',
        recordType: 'ACTIVITY',
        title: activityForm.type,
        status: 'Completed',
        occurredAt: activityForm.date || today(),
        data: {
          title: activityForm.type,
          type: activityForm.type,
          date: activityForm.date,
          outcome,
          evidenceLink: activityForm.evidenceLink.trim(),
          deliverables: activityForm.deliverables.trim(),
          status: 'Completed',
        },
      });
      setRecords((previous) => sortRecords([...previous, created]));
      setActivityForm({
        type: MARKETING.activityTypes[0],
        date: today(),
        outcome: '',
        evidenceLink: '',
        deliverables: '',
      });
      setSuccess('Activity recorded.');
    });
  };

  const recordExpense = (event: React.FormEvent) => {
    event.preventDefault();
    void runAction('expense', async () => {
      const amount = Number(expenseForm.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid amount in KES.');
      if (!expenseForm.purpose.trim()) throw new Error('Purpose is required.');

      const created = await workforceApi.createRecord(apiUrl, token, {
        domain: 'MARKETING',
        recordType: 'EXPENSE',
        title: expenseForm.type,
        status: 'Recorded',
        occurredAt: expenseForm.date || today(),
        data: {
          title: expenseForm.type,
          date: expenseForm.date,
          type: expenseForm.type,
          amountKes: amount,
          amount,
          approvedBy: expenseForm.approvedBy.trim(),
          purpose: expenseForm.purpose.trim(),
          status: 'Recorded',
        },
      });
      setRecords((previous) => sortRecords([...previous, created]));
      setExpenseForm({
        date: today(),
        type: MARKETING.expenseTypes[0],
        amount: '',
        approvedBy: '',
        purpose: '',
      });
      setSuccess('Expense recorded.');
    });
  };

  const submitWeeklyReport = (event: React.FormEvent) => {
    event.preventDefault();
    void runAction('report', async () => {
      if (!reportForm.weekEnding) throw new Error('Week ending is required.');
      const summary = reportForm.mainWork.trim();
      if (!summary) throw new Error('Main work completed is required.');

      const created = await workforceApi.submitReport(apiUrl, token, {
        domain: 'MARKETING',
        reportType: 'Weekly Summary',
        periodStart: weekEndingStart(reportForm.weekEnding),
        periodEnd: reportForm.weekEnding,
        summary,
        challenges: reportForm.challenges.trim(),
        nextSteps: reportForm.priorities.trim(),
      });
      setReports((previous) => sortReports([...previous, created]));
      setReportForm({ weekEnding: today(), mainWork: '', challenges: '', priorities: '' });
      setSuccess('Weekly summary submitted.');
    });
  };

  const management = useMemo(() => {
    const currentMonth = monthKey(today());
    const monthRecords = records.filter((record) => monthKey(record.occurredAt) === currentMonth);
    const monthLeads = leads.filter((lead) => monthKey(lead.createdAt) === currentMonth);

    const published = monthRecords.filter(
      (record) =>
        record.recordType === 'CONTENT' && recordStatus(record) === 'Published',
    ).length;
    const newEnquiries = monthLeads.length;
    const outstandingFollowUps = monthLeads.filter((lead) => {
      const status = asText(lead.followUpStatus);
      const due = timeValue(lead.nextFollowUpDate);
      return (
        status === 'Follow-up required' ||
        status === 'Contacted' ||
        (due > 0 && due < Date.now() && status !== 'Closed' && status !== 'Converted (confirmed)')
      );
    }).length;
    const blockedTasks = monthRecords.filter((record) => {
      if (record.recordType !== 'TASK') return false;
      const status = recordStatus(record).toLowerCase();
      return status === 'blocked' || isOverdue(record);
    }).length;
    const conversions = monthLeads.filter(
      (lead) => asText(lead.followUpStatus) === 'Converted (confirmed)',
    ).length;
    const spend = monthRecords
      .filter((record) => record.recordType === 'EXPENSE')
      .reduce((total, record) => total + numberValue(record.data?.amountKes ?? record.data?.amount), 0);
    const costPerEnquiry = newEnquiries > 0 ? Math.round(spend / newEnquiries) : 0;

    return {
      published: metricFromOverview(
        overview,
        ['contentPublished', 'content_published', 'Content published'],
        published,
      ),
      newEnquiries: metricFromOverview(
        overview,
        ['newEnquiries', 'new_enquiries', 'New enquiries'],
        newEnquiries,
      ),
      outstandingFollowUps: metricFromOverview(
        overview,
        [
          'followUpsOutstanding',
          'follow_ups_outstanding',
          'Follow-ups outstanding',
        ],
        outstandingFollowUps,
      ),
      blockedTasks: metricFromOverview(
        overview,
        ['tasksBlockedOverdue', 'tasks_blocked_overdue', 'Tasks blocked / overdue'],
        blockedTasks,
      ),
      conversions: metricFromOverview(
        overview,
        ['confirmedConversions', 'confirmed_conversions', 'Confirmed conversions'],
        conversions,
      ),
      spend: metricFromOverview(
        overview,
        ['marketingSpendKes', 'marketing_spend_kes', 'Marketing spend (KES)'],
        spend,
      ),
      costPerEnquiry: metricFromOverview(
        overview,
        ['costPerEnquiryKes', 'cost_per_enquiry_kes', 'Cost per enquiry (KES)'],
        costPerEnquiry,
      ),
    };
  }, [isOverdue, leads, overview, records]);

  const monthlySnapshot = useMemo(() => {
    const months = Array.from(
      new Set([
        ...records.map((record) => monthKey(record.occurredAt)),
        ...leads.map((lead) => monthKey(lead.createdAt)),
      ].filter(Boolean)),
    ).sort().reverse();

    return months.map((month) => {
      const monthRecords = records.filter((record) => monthKey(record.occurredAt) === month);
      const monthLeads = leads.filter((lead) => monthKey(lead.createdAt) === month);
      const published = monthRecords.filter(
        (record) => record.recordType === 'CONTENT' && recordStatus(record) === 'Published',
      ).length;
      const enquiries = monthLeads.length;
      const conversions = monthLeads.filter(
        (lead) => asText(lead.followUpStatus) === 'Converted (confirmed)',
      ).length;
      const spend = monthRecords
        .filter((record) => record.recordType === 'EXPENSE')
        .reduce((total, record) => total + numberValue(record.data?.amountKes ?? record.data?.amount), 0);
      return {
        month,
        published,
        enquiries,
        conversions,
        spend,
        costPerEnquiry: enquiries > 0 ? Math.round(spend / enquiries) : 0,
      };
    });
  }, [leads, records]);

  const exportCsv = () => {
    const lines: string[] = [];

    lines.push(csvCell('Marketing records'));
    lines.push(
      ['Record type', 'Title', 'Status', 'Date', 'Assigned to', 'Details']
        .map(csvCell)
        .join(','),
    );
    records.forEach((record) => {
      lines.push(
        [
          record.recordType,
          recordTitle(record),
          recordStatus(record),
          formatDate(record.occurredAt),
          asText(record.assignedTo),
          JSON.stringify(record.data),
        ]
          .map(csvCell)
          .join(','),
      );
    });

    lines.push('');
    lines.push(csvCell('Enquiries'));
    lines.push(
      [
        'Enquiry number',
        'Name',
        'Contact number',
        'Date received',
        'Source',
        'Follow-up status',
        'Next follow-up',
        'Responsible',
        'Note',
      ]
        .map(csvCell)
        .join(','),
    );
    leads.forEach((lead) => {
      lines.push(
        [
          asText(lead.enquiryNumber),
          lead.fullName,
          lead.phone,
          leadDateReceived(lead),
          asText(lead.source),
          asText(lead.followUpStatus),
          formatDate(lead.nextFollowUpDate),
          asText(lead.followUpOwner),
          asText(lead.followUpNote),
        ]
          .map(csvCell)
          .join(','),
      );
    });

    lines.push('');
    lines.push(csvCell('Weekly reports'));
    lines.push(
      ['Week ending', 'Main work completed', 'Challenges / support needed', 'Priorities next week', 'Submitted']
        .map(csvCell)
        .join(','),
    );
    reports.forEach((report) => {
      lines.push(
        [
          formatDate(report.periodEnd),
          report.summary,
          asText(report.challenges),
          asText(report.nextSteps),
          formatDate(report.createdAt),
        ]
          .map(csvCell)
          .join(','),
      );
    });

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `marketing-records-${today()}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setSuccess('Records exported.');
  };

  const printSummary = () => {
    if (typeof window !== 'undefined') window.print();
  };

  const renderOverview = () => (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Tasks assigned" value={dashboard.assigned} />
        <StatCard label="Tasks outstanding" value={dashboard.outstanding} />
        <StatCard label="Content awaiting approval" value={dashboard.awaiting} />
        <StatCard label="Enquiries recorded" value={dashboard.enquiries} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Needs attention" subtitle="Items that need a follow-up today">
          {attentionItems.length === 0 ? (
            <EmptyState>No items need attention.</EmptyState>
          ) : (
            <ul className="space-y-2">
              {attentionItems.map((item) => (
                <li
                  key={item}
                  className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-foreground"
                >
                  {item}
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Recent activity" subtitle="Latest marketing records and updates">
          {recentActivity.length === 0 ? (
            <EmptyState>No recent activity recorded yet.</EmptyState>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {recentActivity.map((record) => (
                <li key={record.id} className="flex items-start justify-between gap-3 px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-foreground">
                      {recordTitle(record)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {record.recordType} · {formatDate(record.occurredAt)}
                    </p>
                  </div>
                  <StatusPill status={recordStatus(record)} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Simple daily routine" subtitle="The core marketing routine for each working day">
        <ol className="list-decimal space-y-2 pl-5 text-xs text-muted-foreground">
          {DAILY_ROUTINE.map((step) => (
            <li key={step} className="pl-1">
              {step}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );

  const renderTasks = () => (
    <div className="space-y-5">
      <Panel title="Assigned tasks" subtitle="Update progress on marketing tasks">
        <RecordsTable
          headers={['Task', 'Status', 'Due', 'Assigned to', 'Latest note']}
          empty="No tasks assigned yet."
          rows={tasks.map((task) => [
            <span key="title" className="font-medium text-foreground">
              {recordTitle(task)}
            </span>,
            <StatusPill key="status" status={recordStatus(task)} />,
            formatDate(task.dueAt),
            display(asText(task.assignedTo) || task.data?.assignedTo),
            display(task.data?.progressNote),
          ])}
        />
      </Panel>

      <Panel title="Update task progress" subtitle="Choose a task, set its status and add a note">
        <form onSubmit={saveTaskProgress} className="grid gap-4 md:grid-cols-2">
          <Field label="Task" required>
            <select
              className={inputClass}
              value={taskForm.taskId}
              onChange={(event) => setTaskForm((previous) => ({ ...previous, taskId: event.target.value }))}
            >
              <option value="">Select a task</option>
              {tasks.map((task) => (
                <option key={task.id} value={task.id}>
                  {recordTitle(task)} — {recordStatus(task)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status" required>
            <select
              className={inputClass}
              value={taskForm.status}
              onChange={(event) => setTaskForm((previous) => ({ ...previous, status: event.target.value }))}
            >
              {MARKETING.taskStatuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Note (optional)" full>
            <textarea
              className={`${inputClass} min-h-[90px]`}
              value={taskForm.note}
              placeholder="Add a short progress note"
              onChange={(event) => setTaskForm((previous) => ({ ...previous, note: event.target.value }))}
            />
          </Field>
          <div className="md:col-span-2">
            <button type="submit" className={buttonClass} disabled={busy !== null}>
              Save Update
            </button>
          </div>
        </form>
      </Panel>

      {isManagement && (
        <Panel
          title="Manager workspace — assign a task"
          subtitle="Create a task for a marketing officer"
        >
          <form onSubmit={assignTask} className="grid gap-4 md:grid-cols-2">
            <Field label="Task title" required>
              <input
                className={inputClass}
                value={assignForm.title}
                onChange={(event) => setAssignForm((previous) => ({ ...previous, title: event.target.value }))}
              />
            </Field>
            <Field label="Due date" required>
              <input
                type="date"
                className={inputClass}
                value={assignForm.dueDate}
                onChange={(event) => setAssignForm((previous) => ({ ...previous, dueDate: event.target.value }))}
              />
            </Field>
            <Field label="Instructions / expected result" required full>
              <textarea
                className={`${inputClass} min-h-[100px]`}
                value={assignForm.instructions}
                onChange={(event) =>
                  setAssignForm((previous) => ({ ...previous, instructions: event.target.value }))
                }
              />
            </Field>
            <Field label="Assigned to (user id, optional)">
              <input
                className={inputClass}
                value={assignForm.assignedTo}
                placeholder="Optional user id"
                onChange={(event) => setAssignForm((previous) => ({ ...previous, assignedTo: event.target.value }))}
              />
            </Field>
            <div className="md:col-span-2">
              <button type="submit" className={buttonClass} disabled={busy !== null}>
                Assign Task
              </button>
            </div>
          </form>
        </Panel>
      )}
    </div>
  );

  const renderContent = () => (
    <div className="space-y-5">
      <Panel title="Content Register" subtitle="Draft, approval and publication record">
        <div className="mb-4 flex flex-wrap gap-2">
          {['All', ...MARKETING.contentStatuses].map((filter) => (
            <button
              key={filter}
              type="button"
              aria-pressed={contentFilter === filter}
              onClick={() => setContentFilter(filter)}
              className={
                contentFilter === filter
                  ? 'rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-foreground'
                  : 'rounded-full border border-border bg-surface-subtle px-3 py-1.5 text-[11px] font-medium text-muted-foreground transition hover:text-foreground'
              }
            >
              {filter}
            </button>
          ))}
        </div>
        <RecordsTable
          headers={[
            'Title',
            'Platform',
            'Format',
            'Date',
            'Status',
            'Approval trail',
            'Consent confirmation',
            'Link / caption',
            ...(isManagement ? ['Actions'] : []),
          ]}
          empty="No content in this filter."
          rows={filteredContent.map((item) => {
            const link = safeLink(item.data?.link);
            return [
              <span key="title" className="font-medium text-foreground">
                {recordTitle(item)}
              </span>,
              display(item.data?.platform),
              display(item.data?.format),
              formatDate(asText(item.data?.date) || item.occurredAt),
              <StatusPill key="status" status={recordStatus(item)} />,
              <span key="trail" className="text-muted-foreground">
                {trailText(item.data?.approvalTrail)}
              </span>,
              item.data?.consentConfirmed === true || asText(item.data?.consent) === 'Confirmed' ? (
                <span key="consent" className="font-medium text-emerald-700 dark:text-emerald-300">
                  Consent confirmed
                </span>
              ) : (
                <span key="consent" className="text-amber-700 dark:text-amber-300">
                  Not confirmed
                </span>
              ),
              <div key="media" className="space-y-1">
                {link ? (
                  <a className="text-primary underline" href={link} target="_blank" rel="noreferrer">
                    Open link
                  </a>
                ) : (
                  <span className="text-muted-foreground">No link</span>
                )}
                {asText(item.data?.caption) && (
                  <p className="max-w-[240px] truncate text-muted-foreground" title={asText(item.data?.caption)}>
                    {asText(item.data?.caption)}
                  </p>
                )}
              </div>,
              ...(isManagement
                ? [
                    <div key="actions" className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={busy !== null}
                        onClick={() => reviewContent(item, 'approve')}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        className={secondaryButtonClass}
                        disabled={busy !== null}
                        onClick={() => reviewContent(item, 'changes')}
                      >
                        Request changes
                      </button>
                    </div>,
                  ]
                : []),
            ];
          })}
        />
      </Panel>

      <Panel title="Add content" subtitle="Save a draft or submit it for approval">
        <form onSubmit={saveContent} className="grid gap-4 md:grid-cols-2">
          <Field label="Title" required>
            <input
              className={inputClass}
              value={contentForm.title}
              onChange={(event) => setContentForm((previous) => ({ ...previous, title: event.target.value }))}
            />
          </Field>
          <Field label="Platform" required>
            <select
              className={inputClass}
              value={contentForm.platform}
              onChange={(event) => setContentForm((previous) => ({ ...previous, platform: event.target.value }))}
            >
              {MARKETING.platforms.map((platform) => (
                <option key={platform} value={platform}>
                  {platform}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Format" required>
            <select
              className={inputClass}
              value={contentForm.format}
              onChange={(event) => setContentForm((previous) => ({ ...previous, format: event.target.value }))}
            >
              {MARKETING.formats.map((format) => (
                <option key={format} value={format}>
                  {format}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date" required>
            <input
              type="date"
              className={inputClass}
              value={contentForm.date}
              onChange={(event) => setContentForm((previous) => ({ ...previous, date: event.target.value }))}
            />
          </Field>
          <Field label="Status" required>
            <select
              className={inputClass}
              value={contentForm.status}
              onChange={(event) => setContentForm((previous) => ({ ...previous, status: event.target.value }))}
            >
              {MARKETING.contentStatuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Link">
            <input
              className={inputClass}
              value={contentForm.link}
              placeholder="https://"
              onChange={(event) => setContentForm((previous) => ({ ...previous, link: event.target.value }))}
            />
          </Field>
          <Field label="Caption" full>
            <textarea
              className={`${inputClass} min-h-[90px]`}
              value={contentForm.caption}
              onChange={(event) => setContentForm((previous) => ({ ...previous, caption: event.target.value }))}
            />
          </Field>
          <label className="md:col-span-2 flex items-start gap-2 text-xs text-foreground">
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 rounded border-border"
              checked={contentForm.consent}
              onChange={(event) => setContentForm((previous) => ({ ...previous, consent: event.target.checked }))}
            />
            <span>Consent confirmation received for use of name, images or video</span>
          </label>
          <div className="md:col-span-2">
            <button type="submit" className={buttonClass} disabled={busy !== null}>
              Save Content
            </button>
          </div>
        </form>
      </Panel>
    </div>
  );

  const renderEnquiries = () => (
    <div className="space-y-5">
      <Panel title="Record a new enquiry" subtitle="Marketing enquiries only — no clinical details">
        <form onSubmit={recordEnquiry} className="grid gap-4 md:grid-cols-2">
          <Field label="Name" required>
            <input
              className={inputClass}
              value={leadForm.fullName}
              onChange={(event) => setLeadForm((previous) => ({ ...previous, fullName: event.target.value }))}
            />
          </Field>
          <Field label="Contact number" required>
            <input
              className={inputClass}
              value={leadForm.phone}
              onChange={(event) => setLeadForm((previous) => ({ ...previous, phone: event.target.value }))}
            />
          </Field>
          <Field label="Date received" required>
            <input
              type="date"
              className={inputClass}
              value={leadForm.dateReceived}
              onChange={(event) => setLeadForm((previous) => ({ ...previous, dateReceived: event.target.value }))}
            />
          </Field>
          <Field label="Source" required>
            <select
              className={inputClass}
              value={leadForm.source}
              onChange={(event) => setLeadForm((previous) => ({ ...previous, source: event.target.value }))}
            >
              {MARKETING.sources.map((source) => (
                <option key={source} value={source}>
                  {source}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Service of interest">
            <select
              className={inputClass}
              value={leadForm.serviceInterest}
              onChange={(event) =>
                setLeadForm((previous) => ({ ...previous, serviceInterest: event.target.value }))
              }
            >
              {MARKETING.interests.map((interest) => (
                <option key={interest} value={interest}>
                  {interest}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Follow-up status" required>
            <select
              className={inputClass}
              value={leadForm.followUpStatus}
              onChange={(event) =>
                setLeadForm((previous) => ({ ...previous, followUpStatus: event.target.value }))
              }
            >
              {MARKETING.followUpStatuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Next follow-up date">
            <input
              type="date"
              className={inputClass}
              value={leadForm.nextFollowUpDate}
              onChange={(event) =>
                setLeadForm((previous) => ({ ...previous, nextFollowUpDate: event.target.value }))
              }
            />
          </Field>
          <Field label="Person following up">
            <input
              className={inputClass}
              value={leadForm.followUpOwner}
              onChange={(event) =>
                setLeadForm((previous) => ({ ...previous, followUpOwner: event.target.value }))
              }
            />
          </Field>
          <Field label="Short note" full>
            <textarea
              className={`${inputClass} min-h-[90px]`}
              value={leadForm.followUpNote}
              onChange={(event) =>
                setLeadForm((previous) => ({ ...previous, followUpNote: event.target.value }))
              }
            />
          </Field>
          <div className="md:col-span-2">
            <button type="submit" className={buttonClass} disabled={busy !== null}>
              Record enquiry
            </button>
          </div>
        </form>
      </Panel>

      <Panel title="Enquiry register" subtitle="Follow-up status, next date and responsible person">
        <RecordsTable
          headers={[
            'Name',
            'Contact number',
            'Date received',
            'Source',
            'Service of interest',
            'Follow-up status',
            'Next follow-up',
            'Responsible',
            'Note',
            'Update follow-up',
          ]}
          empty="No enquiries recorded yet."
          rows={leads.map((lead) => {
            const draft = followUpFor(lead);
            return [
              <span key="name" className="font-medium text-foreground">
                {lead.fullName}
              </span>,
              maskPhone(lead.phone),
              formatDate(leadDateReceived(lead)),
              display(lead.source),
              display(lead.serviceInterest),
              <StatusPill key="status" status={asText(lead.followUpStatus) || 'New'} />,
              formatDate(lead.nextFollowUpDate),
              display(lead.followUpOwner),
              display(lead.followUpNote),
              <div key="followUp" className="min-w-[260px] space-y-2">
                <select
                  className={inputClass}
                  aria-label={`Follow-up status for ${lead.fullName}`}
                  value={draft.status}
                  onChange={(event) => setFollowUpField(lead.id, 'status', event.target.value)}
                >
                  {MARKETING.followUpStatuses.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  className={inputClass}
                  aria-label={`Next follow-up date for ${lead.fullName}`}
                  value={draft.date}
                  onChange={(event) => setFollowUpField(lead.id, 'date', event.target.value)}
                />
                <input
                  className={inputClass}
                  aria-label={`Responsible person for ${lead.fullName}`}
                  placeholder="Responsible"
                  value={draft.owner}
                  onChange={(event) => setFollowUpField(lead.id, 'owner', event.target.value)}
                />
                <input
                  className={inputClass}
                  aria-label={`Follow-up note for ${lead.fullName}`}
                  placeholder="Update note"
                  value={draft.note}
                  onChange={(event) => setFollowUpField(lead.id, 'note', event.target.value)}
                />
                <button
                  type="button"
                  className={secondaryButtonClass}
                  disabled={busy !== null}
                  onClick={() => updateFollowUp(lead)}
                >
                  Update follow-up
                </button>
              </div>,
            ];
          })}
        />
        <p className="mt-3 text-[11px] text-muted-foreground">
          Note: Record enquiries only — no clinical or confidential patient details.
        </p>
      </Panel>
    </div>
  );

  const renderActivities = () => (
    <div className="space-y-5">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Record an activity" subtitle="Campaigns, outreach and partner engagement">
          <form onSubmit={recordActivity} className="grid gap-4 md:grid-cols-2">
            <Field label="Type" required>
              <select
                className={inputClass}
                value={activityForm.type}
                onChange={(event) => setActivityForm((previous) => ({ ...previous, type: event.target.value }))}
              >
                {MARKETING.activityTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Date" required>
              <input
                type="date"
                className={inputClass}
                value={activityForm.date}
                onChange={(event) => setActivityForm((previous) => ({ ...previous, date: event.target.value }))}
              />
            </Field>
            <Field label="Outcome" required full>
              <textarea
                className={`${inputClass} min-h-[90px]`}
                value={activityForm.outcome}
                onChange={(event) =>
                  setActivityForm((previous) => ({ ...previous, outcome: event.target.value }))
                }
              />
            </Field>
            <Field label="Evidence link">
              <input
                className={inputClass}
                value={activityForm.evidenceLink}
                placeholder="https://"
                onChange={(event) =>
                  setActivityForm((previous) => ({ ...previous, evidenceLink: event.target.value }))
                }
              />
            </Field>
            <Field label="Deliverables">
              <input
                className={inputClass}
                value={activityForm.deliverables}
                onChange={(event) =>
                  setActivityForm((previous) => ({ ...previous, deliverables: event.target.value }))
                }
              />
            </Field>
            <div className="md:col-span-2">
              <button type="submit" className={buttonClass} disabled={busy !== null}>
                Save Activity
              </button>
            </div>
          </form>
        </Panel>

        <Panel title="Record an expense" subtitle="Marketing spend with approval and purpose">
          <form onSubmit={recordExpense} className="grid gap-4 md:grid-cols-2">
            <Field label="Date" required>
              <input
                type="date"
                className={inputClass}
                value={expenseForm.date}
                onChange={(event) => setExpenseForm((previous) => ({ ...previous, date: event.target.value }))}
              />
            </Field>
            <Field label="Type" required>
              <select
                className={inputClass}
                value={expenseForm.type}
                onChange={(event) => setExpenseForm((previous) => ({ ...previous, type: event.target.value }))}
              >
                {MARKETING.expenseTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Amount (KES)" required>
              <input
                type="number"
                min="0"
                step="0.01"
                className={inputClass}
                value={expenseForm.amount}
                onChange={(event) => setExpenseForm((previous) => ({ ...previous, amount: event.target.value }))}
              />
            </Field>
            <Field label="Approved by">
              <input
                className={inputClass}
                value={expenseForm.approvedBy}
                onChange={(event) =>
                  setExpenseForm((previous) => ({ ...previous, approvedBy: event.target.value }))
                }
              />
            </Field>
            <Field label="Purpose" required full>
              <textarea
                className={`${inputClass} min-h-[90px]`}
                value={expenseForm.purpose}
                onChange={(event) => setExpenseForm((previous) => ({ ...previous, purpose: event.target.value }))}
              />
            </Field>
            <div className="md:col-span-2">
              <button type="submit" className={buttonClass} disabled={busy !== null}>
                Save Expense
              </button>
            </div>
          </form>
        </Panel>
      </div>

      <Panel title="Activity register" subtitle="Completed marketing activity and evidence">
        <RecordsTable
          headers={['Type', 'Date', 'Outcome', 'Deliverables', 'Evidence', 'Status']}
          empty="No activities recorded yet."
          rows={activities.map((activity) => {
            const link = safeLink(activity.data?.evidenceLink);
            return [
              <span key="type" className="font-medium text-foreground">
                {display(activity.data?.type || activity.title)}
              </span>,
              formatDate(asText(activity.data?.date) || activity.occurredAt),
              display(activity.data?.outcome),
              display(activity.data?.deliverables),
              link ? (
                <a key="evidence" className="text-primary underline" href={link} target="_blank" rel="noreferrer">
                  Open evidence
                </a>
              ) : (
                '—'
              ),
              <StatusPill key="status" status={recordStatus(activity)} />,
            ];
          })}
        />
      </Panel>

      <Panel title="Expense register" subtitle="Approved marketing spend">
        <RecordsTable
          headers={['Date', 'Type', 'Amount (KES)', 'Approved by', 'Purpose', 'Status']}
          empty="No expenses recorded yet."
          rows={expenses.map((expense) => [
            formatDate(asText(expense.data?.date) || expense.occurredAt),
            display(expense.data?.type || expense.title),
            numberValue(expense.data?.amountKes ?? expense.data?.amount).toLocaleString(),
            display(expense.data?.approvedBy),
            display(expense.data?.purpose),
            <StatusPill key="status" status={recordStatus(expense)} />,
          ])}
        />
      </Panel>
    </div>
  );

  const renderWeeklyReport = () => (
    <div className="space-y-5">
      <Panel title="Submit weekly summary" subtitle="Record the week's work, support needs and next priorities">
        <form onSubmit={submitWeeklyReport} className="grid gap-4 md:grid-cols-2">
          <Field label="Week ending" required>
            <input
              type="date"
              className={inputClass}
              value={reportForm.weekEnding}
              onChange={(event) => setReportForm((previous) => ({ ...previous, weekEnding: event.target.value }))}
            />
          </Field>
          <Field label="Main work completed" required full>
            <textarea
              className={`${inputClass} min-h-[110px]`}
              value={reportForm.mainWork}
              onChange={(event) => setReportForm((previous) => ({ ...previous, mainWork: event.target.value }))}
            />
          </Field>
          <Field label="Challenges / support needed">
            <textarea
              className={`${inputClass} min-h-[110px]`}
              value={reportForm.challenges}
              onChange={(event) => setReportForm((previous) => ({ ...previous, challenges: event.target.value }))}
            />
          </Field>
          <Field label="Priorities next week">
            <textarea
              className={`${inputClass} min-h-[110px]`}
              value={reportForm.priorities}
              onChange={(event) => setReportForm((previous) => ({ ...previous, priorities: event.target.value }))}
            />
          </Field>
          <div className="md:col-span-2">
            <button type="submit" className={buttonClass} disabled={busy !== null}>
              Submit Report
            </button>
          </div>
        </form>
      </Panel>

      <Panel title="Previous weekly reports" subtitle="Submitted summaries for this domain">
        <RecordsTable
          headers={[
            'Week ending',
            'Main work completed',
            'Challenges / support needed',
            'Priorities next week',
            'Submitted',
          ]}
          empty="No weekly reports submitted yet."
          rows={reports.map((report) => [
            formatDate(report.periodEnd),
            display(report.summary),
            display(report.challenges),
            display(report.nextSteps),
            formatDate(report.createdAt),
          ])}
        />
      </Panel>
    </div>
  );

  const renderManagement = () => (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Content published" value={management.published} />
        <StatCard label="New enquiries" value={management.newEnquiries} />
        <StatCard label="Follow-ups outstanding" value={management.outstandingFollowUps} />
        <StatCard label="Tasks blocked / overdue" value={management.blockedTasks} />
        <StatCard label="Confirmed conversions" value={management.conversions} />
        <StatCard label="Marketing spend (KES)" value={management.spend.toLocaleString()} />
        <StatCard label="Cost per enquiry (KES)" value={management.costPerEnquiry.toLocaleString()} />
      </div>

      <Panel title="Monthly performance snapshot" subtitle="Content, enquiries, conversions and spend by month">
        <RecordsTable
          headers={[
            'Month',
            'Content published',
            'New enquiries',
            'Confirmed conversions',
            'Marketing spend (KES)',
            'Cost per enquiry (KES)',
          ]}
          empty="No monthly performance data yet."
          rows={monthlySnapshot.map((row) => [
            <span key="month" className="font-medium text-foreground">
              {monthLabel(row.month)}
            </span>,
            row.published,
            row.enquiries,
            row.conversions,
            row.spend.toLocaleString(),
            row.costPerEnquiry.toLocaleString(),
          ])}
        />
      </Panel>

      <Panel title="Management controls" subtitle="What managers can do in this workspace">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Management can assign tasks, approve content, request changes and review all marketing
          records. Officers can update assigned tasks, save content, record enquiries, log activities
          and spend, and submit weekly reports. Entries remain in the private marketing register and
          enquiries must never include clinical or confidential patient details.
        </p>
      </Panel>

      <Panel title="Management export" subtitle="Download records or print the current summary">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass} onClick={exportCsv}>
            Export records (CSV)
          </button>
          <button type="button" className={secondaryButtonClass} onClick={printSummary}>
            Print summary
          </button>
        </div>
      </Panel>
    </div>
  );

  return (
    <>
      <div className="space-y-5 print:hidden">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-lg font-semibold text-foreground">Digital Marketing Officer</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Tasks, content, enquiries, activities, spend and weekly reporting in one workspace.
            </p>
          </div>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => void load()}
            disabled={loading || busy !== null}
          >
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </div>

        <Tabs tabs={[...tabs]} active={activeTab} onChange={setActiveTab} />

        {error && (
          <p role="alert" className="rounded-xl border border-destructive/20 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
            {success}
          </p>
        )}
        {loading && <p className="text-xs text-muted-foreground">Loading workspace…</p>}

        {activeTab === 'Overview' && renderOverview()}
        {activeTab === 'My Tasks' && renderTasks()}
        {activeTab === 'Content' && renderContent()}
        {activeTab === 'Enquiries' && renderEnquiries()}
        {activeTab === 'Activities & Spend' && renderActivities()}
        {activeTab === 'Weekly Report' && renderWeeklyReport()}
        {activeTab === 'Management' && isManagement && renderManagement()}
      </div>

      <section className="hidden print:block print:p-8">
        <h1 className="text-xl font-semibold">Marketing management summary</h1>
        <p className="mt-1 text-xs text-muted-foreground">Generated {formatDate(new Date().toISOString())}</p>
        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <p>Content published: {management.published}</p>
          <p>New enquiries: {management.newEnquiries}</p>
          <p>Follow-ups outstanding: {management.outstandingFollowUps}</p>
          <p>Tasks blocked / overdue: {management.blockedTasks}</p>
          <p>Confirmed conversions: {management.conversions}</p>
          <p>Marketing spend (KES): {management.spend.toLocaleString()}</p>
          <p>Cost per enquiry (KES): {management.costPerEnquiry.toLocaleString()}</p>
        </div>
        <h2 className="mt-6 text-base font-semibold">Monthly performance snapshot</h2>
        <table className="mt-2 w-full border-collapse text-left text-xs">
          <thead>
            <tr>
              <th className="border border-border px-2 py-1">Month</th>
              <th className="border border-border px-2 py-1">Content published</th>
              <th className="border border-border px-2 py-1">New enquiries</th>
              <th className="border border-border px-2 py-1">Confirmed conversions</th>
              <th className="border border-border px-2 py-1">Marketing spend (KES)</th>
              <th className="border border-border px-2 py-1">Cost per enquiry (KES)</th>
            </tr>
          </thead>
          <tbody>
            {monthlySnapshot.map((row) => (
              <tr key={row.month}>
                <td className="border border-border px-2 py-1">{monthLabel(row.month)}</td>
                <td className="border border-border px-2 py-1">{row.published}</td>
                <td className="border border-border px-2 py-1">{row.enquiries}</td>
                <td className="border border-border px-2 py-1">{row.conversions}</td>
                <td className="border border-border px-2 py-1">{row.spend.toLocaleString()}</td>
                <td className="border border-border px-2 py-1">{row.costPerEnquiry.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
