'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  workforceApi,
  type WorkforceOverview,
  type WorkforceRecord,
  type WorkforceReport,
} from './api';
import { CHEF, today } from './constants';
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

export interface ChefWorkspaceProps {
  token: string | null;
  apiUrl: string;
  isManagement?: boolean;
}

type MenuRow = {
  day: string;
  breakfast: string;
  snack10: string;
  lunch: string;
  snack16: string;
  supper: string;
  fruit: string;
};

type MenuFieldKey = Exclude<keyof MenuRow, 'day'>;

type MealPlan = {
  days: Array<Record<string, string>>;
  mealTimes: string[];
  notes: string[];
};

type DraftItem = {
  id: string;
  item: string;
  quantity: string;
  unit: string;
  requiredBy: string;
};

const BASE_TABS = [
  'Overview',
  'Meal Plan',
  'Meal Record',
  'Kitchen Checks',
  'Stock & Requisitions',
];

const MENU_KEYS: Array<'breakfast' | 'snack10' | 'lunch' | 'snack16' | 'supper'> = [
  'breakfast',
  'snack10',
  'lunch',
  'snack16',
  'supper',
];

const MENU_COLUMNS: Array<{ key: MenuFieldKey; label: string }> = [
  { key: 'breakfast', label: '7:00 AM – Breakfast' },
  { key: 'snack10', label: '10:00 AM Snack' },
  { key: 'lunch', label: '1:00 PM – Lunch' },
  { key: 'snack16', label: '4:00 PM Snack' },
  { key: 'supper', label: '7:00 PM – Supper' },
  { key: 'fruit', label: 'Daily Fruit' },
];

const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

const MEAL_TIMES = ['07:00', '10:00', '13:00', '16:00', '19:00'];

const DAILY_ROUTINE_NOTE =
  'Daily routine: Follow the approved weekly menu, record each meal service as it happens, complete the kitchen check once per day, keep stock levels current, and report any serious food safety concern immediately. The approved menu is reference only — approved changes must be recorded in the Meal Record.';

const MENU_CONTROL_TEXT =
  'The weekly menu above is the approved standard and is reference only. Do not edit it here. Any variation must be approved in advance and recorded in Meal Record with Service status “Approved change”.';

const MANAGEMENT_MENU_CONTROL_TEXT =
  'Management: use Edit menu to update the weekly standard and Save menu to record the change. Each saved update is recorded as an approved weekly menu change.';

const REQUISITION_NOTE_TEXT =
  'Plan each requisition from this approved menu and the current stock levels. Submit a complete item list for manager review; the manager approves or declines before purchasing.';

const REQUISITION_SCHEDULE = 'Every Thursday and on the 30th of each month.';

const FOOD_SAFETY_WARNING =
  'If there is a serious food safety concern, select “Urgent issue reported” and describe it in the issue/action note. The issue must be recorded, and the backend notifies the director automatically.';

const EXCEL_UPLOAD_NOTE =
  'Upload a completed Excel sheet to add several items at once, or add each item manually below. Accepted formats: .xls, .xlsx and .csv.';

const EXCEL_TEMPLATE_NOTE =
  'No Excel template file is available in this prototype; add items manually with the fields below.';

const MANAGEMENT_RESPONSIBILITIES_NOTE =
  'Management responsibilities: Review meal records and kitchen checks, act on food safety issues, approve or decline stock requisitions, verify approved meal changes, and submit director review notes.';

const primaryButton =
  'inline-flex items-center justify-center rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50';

const secondaryButton =
  'inline-flex items-center justify-center rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function firstText(source: Record<string, unknown> | undefined, keys: string[]): string {
  if (!source) return '';
  for (const key of keys) {
    const value = source[key];
    if (value === undefined || value === null) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return '';
}

function firstNumber(source: Record<string, unknown> | undefined, keys: string[], fallback = 0): number {
  const text = firstText(source, keys);
  if (!text) return fallback;
  const value = Number(text);
  return Number.isFinite(value) ? value : fallback;
}

function pickMetric(metrics: Record<string, number> | undefined, keys: string[], fallback: number): number {
  if (!metrics) return fallback;
  for (const key of keys) {
    const value = metrics[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return fallback;
}

function typeOf(record: WorkforceRecord): string {
  return String(record.recordType || '').toUpperCase();
}

function noteOf(record: WorkforceRecord): string {
  return firstText(record.data, ['note', 'issueActionNote', 'issue_action_note', 'notes', 'description']);
}

function mealServiceOf(record: WorkforceRecord): string {
  return firstText(record.data, ['mealService', 'meal_service', 'meal', 'service']) || record.title || '—';
}

function serviceStatusOf(record: WorkforceRecord): string {
  return firstText(record.data, ['serviceStatus', 'service_status']) || record.status || '—';
}

function portionsOf(record: WorkforceRecord): string {
  const value = firstText(record.data, ['portionsServed', 'portions_served', 'portions']);
  return value || '—';
}

function timeServedOf(record: WorkforceRecord): string {
  const value = firstText(record.data, ['timeServed', 'time_served', 'servedAt', 'time']);
  return value || '—';
}

function stockItemOf(record: WorkforceRecord): string {
  return firstText(record.data, ['item', 'itemName', 'item_name', 'name']) || record.title || '—';
}

function unitOf(record: WorkforceRecord): string {
  return firstText(record.data, ['unit', 'unitOfMeasure', 'unit_of_measure']) || '—';
}

function quantityOnHandOf(record: WorkforceRecord): number {
  return firstNumber(record.data, [
    'quantityOnHand',
    'quantity_on_hand',
    'quantity',
    'qty',
    'onHand',
  ]);
}

function minimumLevelOf(record: WorkforceRecord): number {
  return firstNumber(record.data, ['minimumLevel', 'minimum_level', 'minimum', 'min', 'minLevel']);
}

function activityTitleOf(record: WorkforceRecord): string {
  return record.title || mealServiceOf(record) || stockItemOf(record) || typeOf(record) || 'Record';
}

function isTodayRecord(record: WorkforceRecord, date: string): boolean {
  return (
    String(record.occurredAt || '').slice(0, 10) === date ||
    String(record.createdAt || '').slice(0, 10) === date
  );
}

function isPendingRequisition(record: WorkforceRecord): boolean {
  if (typeOf(record) !== 'REQUISITION') return false;
  const status = String(record.status || '').toLowerCase();
  return status.includes('awaiting') || status.includes('pending') || status.includes('open');
}

function isFoodSafetyIssue(record: WorkforceRecord): boolean {
  return typeOf(record) === 'KITCHEN_CHECK' && /issue|urgent/i.test(String(record.status || ''));
}

function isApprovedChange(record: WorkforceRecord): boolean {
  return typeOf(record) === 'MEAL' && /approved change/i.test(serviceStatusOf(record));
}

function normalizeMenu(plan: MealPlan | null): MenuRow[] {
  const source = Array.isArray(plan?.days) ? plan.days : [];
  if (source.length === 0) return CHEF.weeklyMenu;

  return source.map((row, index) => ({
    day: firstText(row, ['day', 'Day', 'weekday']) || CHEF.weeklyMenu[index]?.day || `Day ${index + 1}`,
    breakfast:
      firstText(row, ['breakfast', '7:00 AM – Breakfast', '7:00 AM - Breakfast']) || '—',
    snack10: firstText(row, ['snack10', '10:00 AM Snack']) || '—',
    lunch: firstText(row, ['lunch', '1:00 PM – Lunch', '1:00 PM - Lunch']) || '—',
    snack16: firstText(row, ['snack16', '4:00 PM Snack']) || '—',
    supper: firstText(row, ['supper', '7:00 PM – Supper', '7:00 PM - Supper']) || '—',
    fruit: firstText(row, ['fruit', 'Daily Fruit']) || '—',
  }));
}

function menuForDay(rows: MenuRow[], date: Date): MenuRow {
  const name = DAY_NAMES[date.getDay()] || 'Monday';
  return rows.find((row) => row.day.toLowerCase() === name.toLowerCase()) || rows[0];
}

function mealOccurredAt(date: string, service: string): string {
  const index = CHEF.mealServices.indexOf(service);
  const time = MEAL_TIMES[index] || '12:00';
  return `${date}T${time}:00`;
}

function nthDayOfMonth(year: number, month: number, day: number): Date {
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(day, lastDay));
}

function nextRequisitionDate(base = new Date()): Date {
  const baseDate = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const thursday = new Date(baseDate);
  thursday.setDate(thursday.getDate() + ((4 - thursday.getDay() + 7) % 7));

  let monthEnd = nthDayOfMonth(base.getFullYear(), base.getMonth(), 30);
  if (monthEnd < baseDate) monthEnd = nthDayOfMonth(base.getFullYear(), base.getMonth() + 1, 30);

  return thursday <= monthEnd ? thursday : monthEnd;
}

function requiredByLabel(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

function requisitionSummary(record: WorkforceRecord): string {
  const raw = record.data?.items;
  const entries = Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : [];
  if (entries.length === 0) return noteOf(record) || '—';
  return entries
    .map((entry) => {
      const item = firstText(entry, ['item', 'name']) || 'Item';
      const quantity = firstText(entry, ['quantity']) || '—';
      const unit = firstText(entry, ['unit']) || '';
      return `${item} · ${quantity}${unit ? ` ${unit}` : ''}`;
    })
    .join('; ');
}

function csvCell(value: unknown): string {
  return `"${String(value === undefined || value === null ? '' : value).replace(/"/g, '""')}"`;
}

function InlineNotice({
  children,
  kind = 'error',
}: {
  children: React.ReactNode;
  kind?: 'error' | 'success' | 'info';
}) {
  const tone =
    kind === 'success'
      ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : kind === 'info'
        ? 'border-border bg-surface-subtle text-muted-foreground'
        : 'border-destructive/20 bg-destructive/10 text-destructive';
  return <div className={`rounded-xl border px-3 py-2 text-xs leading-relaxed ${tone}`}>{children}</div>;
}

export default function ChefWorkspace({
  token,
  apiUrl,
  isManagement = false,
}: ChefWorkspaceProps) {
  const [activeTab, setActiveTab] = useState('Overview');
  const [loading, setLoading] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [overview, setOverview] = useState<WorkforceOverview | null>(null);
  const [records, setRecords] = useState<WorkforceRecord[]>([]);
  const [plan, setPlan] = useState<MealPlan | null>(null);
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [overviewError, setOverviewError] = useState('');
  const [recordsError, setRecordsError] = useState('');
  const [planError, setPlanError] = useState('');
  const [editingMenu, setEditingMenu] = useState(false);
  const [menuDraft, setMenuDraft] = useState<MenuRow[]>([]);
  const [savingMenu, setSavingMenu] = useState(false);
  const [menuError, setMenuError] = useState('');
  const [menuNotice, setMenuNotice] = useState('');
  const [reportsError, setReportsError] = useState('');

  const [mealDate, setMealDate] = useState(today());
  const [mealService, setMealService] = useState(CHEF.mealServices[0] || '');
  const [serviceStatus, setServiceStatus] = useState(CHEF.mealStatuses[0] || '');
  const [portionsServed, setPortionsServed] = useState('');
  const [timeServed, setTimeServed] = useState('');
  const [mealNote, setMealNote] = useState('');
  const [savingMeal, setSavingMeal] = useState(false);
  const [mealError, setMealError] = useState('');
  const [mealNotice, setMealNotice] = useState('');

  const [checkDate, setCheckDate] = useState(today());
  const [overallCheck, setOverallCheck] = useState(CHEF.kitchenResults[0] || '');
  const [issueNote, setIssueNote] = useState('');
  const [checklist, setChecklist] = useState<Record<string, boolean>>(() =>
    CHEF.checklist.reduce<Record<string, boolean>>((acc, item) => {
      acc[item] = false;
      return acc;
    }, {}),
  );
  const [savingCheck, setSavingCheck] = useState(false);
  const [checkError, setCheckError] = useState('');
  const [checkNotice, setCheckNotice] = useState('');

  const [stockItem, setStockItem] = useState('');
  const [stockUnit, setStockUnit] = useState('');
  const [quantityOnHand, setQuantityOnHand] = useState('');
  const [minimumLevel, setMinimumLevel] = useState('');
  const [savingStock, setSavingStock] = useState(false);
  const [stockError, setStockError] = useState('');
  const [stockNotice, setStockNotice] = useState('');

  const [draftItem, setDraftItem] = useState('');
  const [draftQuantity, setDraftQuantity] = useState('');
  const [draftUnit, setDraftUnit] = useState('');
  const [draftItems, setDraftItems] = useState<DraftItem[]>([]);
  const [uploadedFile, setUploadedFile] = useState('');
  const [submittingRequisition, setSubmittingRequisition] = useState(false);
  const [draftError, setDraftError] = useState('');
  const [draftNotice, setDraftNotice] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  const [reviewNote, setReviewNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewNotice, setReviewNotice] = useState('');

  const [sendingReminder, setSendingReminder] = useState(false);
  const [reminderError, setReminderError] = useState('');
  const [reminderNotice, setReminderNotice] = useState('');

  const tabs = useMemo(
    () => (isManagement ? [...BASE_TABS, 'Management'] : BASE_TABS),
    [isManagement],
  );

  useEffect(() => {
    if (!isManagement && activeTab === 'Management') setActiveTab('Overview');
  }, [activeTab, isManagement]);

  const refresh = useCallback(async () => {
    if (!token) {
      setSessionError('Your session has expired. Please sign in again.');
      setLoading(false);
      return;
    }

    setSessionError('');
    setLoading(true);

    const [overviewResult, recordsResult, planResult, reportsResult] = await Promise.allSettled([
      workforceApi.overview(apiUrl, token, 'CHEF'),
      workforceApi.records(apiUrl, token, { domain: 'CHEF' }),
      workforceApi.mealPlan(apiUrl, token),
      isManagement
        ? workforceApi.reports(apiUrl, token, 'CHEF')
        : Promise.resolve([] as WorkforceReport[]),
    ]);

    if (overviewResult.status === 'fulfilled') {
      setOverview(overviewResult.value);
      setOverviewError('');
    } else {
      setOverviewError(errorMessage(overviewResult.reason, 'Could not load the kitchen overview.'));
    }

    if (recordsResult.status === 'fulfilled') {
      setRecords(recordsResult.value || []);
      setRecordsError('');
    } else {
      setRecordsError(errorMessage(recordsResult.reason, 'Could not load kitchen records.'));
    }

    if (planResult.status === 'fulfilled') {
      setPlan(planResult.value);
      setPlanError('');
    } else {
      setPlanError(errorMessage(planResult.reason, 'Could not load the approved meal plan.'));
    }

    if (reportsResult.status === 'fulfilled') {
      setReports(reportsResult.value || []);
      setReportsError('');
    } else {
      setReportsError(errorMessage(reportsResult.reason, 'Could not load director review notes.'));
    }

    setLoading(false);
  }, [apiUrl, isManagement, token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const menuRows = useMemo(() => normalizeMenu(plan), [plan]);
  const todayMenu = useMemo(() => menuForDay(menuRows, new Date()), [menuRows]);

  const mealRecords = useMemo(
    () => records.filter((record) => typeOf(record) === 'MEAL'),
    [records],
  );
  const kitchenRecords = useMemo(
    () => records.filter((record) => typeOf(record) === 'KITCHEN_CHECK'),
    [records],
  );
  const stockRecords = useMemo(
    () => records.filter((record) => typeOf(record) === 'STOCK'),
    [records],
  );
  const requisitionRecords = useMemo(
    () => records.filter((record) => typeOf(record) === 'REQUISITION'),
    [records],
  );

  const mealsToday = pickMetric(
    overview?.metrics,
    ['mealsRecordedToday', 'mealsToday', 'mealRecordsToday', 'meals'],
    mealRecords.filter((record) => isTodayRecord(record, today())).length,
  );
  const checksToday = pickMetric(
    overview?.metrics,
    ['kitchenChecksToday', 'checksToday', 'kitchenChecks'],
    kitchenRecords.filter((record) => isTodayRecord(record, today())).length,
  );
  const openRequisitions = pickMetric(
    overview?.metrics,
    ['openRequisitions', 'pendingRequisitions', 'requisitionsPending'],
    requisitionRecords.filter(isPendingRequisition).length,
  );
  const stockFlagged = pickMetric(
    overview?.metrics,
    ['stockItemsFlagged', 'flaggedStock', 'stockFlagged', 'lowStock'],
    stockRecords.filter((record) => quantityOnHandOf(record) <= minimumLevelOf(record)).length,
  );

  const totalMealServices = pickMetric(
    overview?.metrics,
    ['mealServicesRecorded', 'mealsRecorded', 'mealRecords'],
    mealRecords.length,
  );
  const foodSafetyIssues = kitchenRecords.filter(isFoodSafetyIssue).length;
  const pendingRequisitions = requisitionRecords.filter(isPendingRequisition).length;
  const approvedChanges = mealRecords.filter(isApprovedChange).length;

  const recentActivity = useMemo(
    () =>
      [...records]
        .sort((a, b) => String(b.occurredAt || '').localeCompare(String(a.occurredAt || '')))
        .slice(0, 8),
    [records],
  );

  const attentionRows = useMemo(() => {
    const rows: Array<[React.ReactNode, React.ReactNode, React.ReactNode]> = [];
    (overview?.alerts || []).forEach((alert) => {
      rows.push([
        'Kitchen alert',
        alert,
        <StatusPill key={`alert-${alert}`} status="Attention required" />,
      ]);
    });
    kitchenRecords.filter(isFoodSafetyIssue).forEach((record) => {
      rows.push([
        formatDate(record.occurredAt),
        <span key={record.id}>{noteOf(record) || 'Food safety issue flagged in kitchen check'}</span>,
        <StatusPill key={record.id} status={record.status} />,
      ]);
    });
    requisitionRecords.filter(isPendingRequisition).forEach((record) => {
      rows.push([
        formatDate(record.occurredAt),
        <span key={record.id}>Requisition: {requisitionSummary(record)}</span>,
        <StatusPill key={record.id} status={record.status} />,
      ]);
    });
    mealRecords.filter(isApprovedChange).forEach((record) => {
      rows.push([
        formatDate(record.occurredAt),
        <span key={record.id}>{mealServiceOf(record)} — approved meal change</span>,
        <StatusPill key={record.id} status={serviceStatusOf(record)} />,
      ]);
    });
    return rows.slice(0, 20);
  }, [overview?.alerts, kitchenRecords, requisitionRecords, mealRecords]);

  const saveMealRecord = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMealError('');
    setMealNotice('');
    if (!token) {
      setMealError('Your session has expired. Please sign in again.');
      return;
    }
    if (!mealDate || !mealService || !serviceStatus) {
      setMealError('Date, Meal service and Service status are required.');
      return;
    }

    setSavingMeal(true);
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'CHEF',
        recordType: 'MEAL',
        title: `${mealService} · ${mealDate}`,
        status: serviceStatus,
        occurredAt: mealOccurredAt(mealDate, mealService),
        data: {
          date: mealDate,
          mealService,
          serviceStatus,
          portionsServed: portionsServed === '' ? 0 : Number(portionsServed),
          timeServed: timeServed.trim(),
          note: mealNote.trim(),
        },
      });
      setMealNotice('Meal record saved.');
      setPortionsServed('');
      setTimeServed('');
      setMealNote('');
      setServiceStatus(CHEF.mealStatuses[0] || '');
      await refresh();
    } catch (error) {
      setMealError(errorMessage(error, 'Could not save the meal record.'));
    } finally {
      setSavingMeal(false);
    }
  };

  const saveKitchenCheck = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCheckError('');
    setCheckNotice('');
    if (!token) {
      setCheckError('Your session has expired. Please sign in again.');
      return;
    }
    if (!checkDate || !overallCheck) {
      setCheckError('Date and Overall check are required.');
      return;
    }
    if (overallCheck === 'Urgent issue reported' && !issueNote.trim()) {
      setCheckError('An urgent issue must be recorded in the issue/action note.');
      return;
    }

    setSavingCheck(true);
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'CHEF',
        recordType: 'KITCHEN_CHECK',
        title: `Kitchen check · ${checkDate}`,
        status: overallCheck,
        occurredAt: `${checkDate}T12:00:00`,
        data: {
          date: checkDate,
          overallCheck,
          issueActionNote: issueNote.trim(),
          checklist: CHEF.checklist.filter((item) => checklist[item]),
        },
      });
      setCheckNotice('Kitchen check saved.');
      setIssueNote('');
      setOverallCheck(CHEF.kitchenResults[0] || '');
      setChecklist(
        CHEF.checklist.reduce<Record<string, boolean>>((acc, item) => {
          acc[item] = false;
          return acc;
        }, {}),
      );
      await refresh();
    } catch (error) {
      setCheckError(errorMessage(error, 'Could not save the kitchen check.'));
    } finally {
      setSavingCheck(false);
    }
  };

  const saveStockLevel = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStockError('');
    setStockNotice('');
    if (!token) {
      setStockError('Your session has expired. Please sign in again.');
      return;
    }
    if (
      !stockItem.trim() ||
      !stockUnit.trim() ||
      quantityOnHand === '' ||
      minimumLevel === ''
    ) {
      setStockError('Item, Unit, Quantity on hand and Minimum level are required.');
      return;
    }
    const quantity = Number(quantityOnHand);
    const minimum = Number(minimumLevel);
    if (!Number.isFinite(quantity) || !Number.isFinite(minimum)) {
      setStockError('Enter valid numbers for quantity on hand and minimum level.');
      return;
    }

    setSavingStock(true);
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'CHEF',
        recordType: 'STOCK',
        title: stockItem.trim(),
        status: 'Recorded',
        occurredAt: `${today()}T12:00:00`,
        data: {
          item: stockItem.trim(),
          unit: stockUnit.trim(),
          quantityOnHand: quantity,
          minimumLevel: minimum,
        },
      });
      setStockNotice('Stock level saved.');
      setStockItem('');
      setQuantityOnHand('');
      setMinimumLevel('');
      await refresh();
    } catch (error) {
      setStockError(errorMessage(error, 'Could not save the stock level.'));
    } finally {
      setSavingStock(false);
    }
  };

  const addDraftItem = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDraftError('');
    setDraftNotice('');
    if (!draftItem.trim() || !draftQuantity.trim() || !draftUnit.trim()) {
      setDraftError('Item, Quantity and Unit are required.');
      return;
    }
    const quantity = Number(draftQuantity);
    if (!Number.isFinite(quantity)) {
      setDraftError('Enter a valid quantity.');
      return;
    }

    setDraftItems((current) => [
      ...current,
      {
        id: `${Date.now()}-${Math.random()}`,
        item: draftItem.trim(),
        quantity: draftQuantity.trim(),
        unit: draftUnit.trim(),
        requiredBy: requiredByLabel(nextRequisitionDate()),
      },
    ]);
    setDraftItem('');
    setDraftQuantity('');
  };

  const submitRequisition = async () => {
    setDraftError('');
    setDraftNotice('');
    if (!token) {
      setDraftError('Your session has expired. Please sign in again.');
      return;
    }
    if (draftItems.length === 0) {
      setDraftError('Add at least one item to the list before submitting.');
      return;
    }

    const dueDate = nextRequisitionDate();
    setSubmittingRequisition(true);
    try {
      await workforceApi.createRecord(apiUrl, token, {
        domain: 'CHEF',
        recordType: 'REQUISITION',
        title: 'Complete kitchen requisition',
        status: 'Awaiting Manager Review',
        occurredAt: `${today()}T12:00:00`,
        dueAt: `${dueDate.toISOString().slice(0, 10)}T17:00:00`,
        data: {
          items: draftItems.map(({ id: _id, ...item }) => item),
          schedule: REQUISITION_SCHEDULE,
          requiredBy: requiredByLabel(dueDate),
        },
      });
      setDraftItems([]);
      setDraftNotice('Complete requisition submitted for manager review.');
      await refresh();
    } catch (error) {
      setDraftError(errorMessage(error, 'Could not submit the requisition.'));
    } finally {
      setSubmittingRequisition(false);
    }
  };

  const reviewRequisition = async (
    record: WorkforceRecord,
    action: 'review-approve' | 'review-decline',
  ) => {
    setActionError('');
    setActionNotice('');
    if (!token) {
      setActionError('Your session has expired. Please sign in again.');
      return;
    }

    setActionBusyId(record.id);
    try {
      await workforceApi.action(apiUrl, token, record.id, { action });
      setActionNotice(
        action === 'review-approve' ? 'Requisition approved.' : 'Requisition declined.',
      );
      await refresh();
    } catch (error) {
      setActionError(errorMessage(error, 'Could not review the requisition.'));
    } finally {
      setActionBusyId(null);
    }
  };

  const submitReviewNote = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setReviewError('');
    setReviewNotice('');
    if (!token) {
      setReviewError('Your session has expired. Please sign in again.');
      return;
    }
    if (!reviewNote.trim()) {
      setReviewError('Enter a summary before submitting for director review.');
      return;
    }

    setSavingReview(true);
    try {
      await workforceApi.submitReport(apiUrl, token, {
        domain: 'CHEF',
        reportType: 'Director review note',
        periodStart: today(),
        periodEnd: today(),
        summary: reviewNote.trim(),
        notes: 'Submitted from the Chef Management workspace for director review.',
      });
      setReviewNote('');
      setReviewNotice('Review note submitted for director review.');
      await refresh();
    } catch (error) {
      setReviewError(errorMessage(error, 'Could not submit the review note.'));
    } finally {
      setSavingReview(false);
    }
  };

  const startEditingMenu = () => {
    setMenuError('');
    setMenuNotice('');
    setMenuDraft(menuRows.map((row) => ({ ...row })));
    setEditingMenu(true);
  };

  const cancelEditingMenu = () => {
    setEditingMenu(false);
    setMenuDraft([]);
    setMenuError('');
    setMenuNotice('');
  };

  const updateMenuDraft = (index: number, key: MenuFieldKey, value: string) => {
    setMenuDraft((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, [key]: value } : row)),
    );
  };

  const saveMenu = async () => {
    setMenuError('');
    setMenuNotice('');
    if (!token) {
      setMenuError('Your session has expired. Please sign in again.');
      return;
    }

    const days = menuDraft.map((row) => ({ ...row }));
    const mealTimes =
      plan && Array.isArray(plan.mealTimes) && plan.mealTimes.length > 0
        ? plan.mealTimes
        : MEAL_TIMES;
    const notes = plan && Array.isArray(plan.notes) ? plan.notes : [];

    setSavingMenu(true);
    try {
      try {
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'CHEF',
          recordType: 'MEAL_PLAN_UPDATE',
          title: 'Weekly menu updated',
          status: 'Approved',
          data: { days, mealTimes, notes },
        });
      } catch (primaryError) {
        try {
          await workforceApi.createRecord(apiUrl, token, {
            domain: 'CHEF',
            recordType: 'MEAL',
            title: 'Weekly menu updated',
            status: 'Approved change',
            data: { menu: days, mealTimes, notes },
          });
        } catch (fallbackError) {
          const primaryMessage = errorMessage(primaryError, 'Could not save the weekly menu.');
          const fallbackMessage = errorMessage(fallbackError, 'Could not save the weekly menu.');
          setMenuError(
            fallbackMessage === primaryMessage
              ? fallbackMessage
              : `${primaryMessage} ${fallbackMessage}`,
          );
          return;
        }
      }
      setMenuNotice('Weekly menu updated.');
      setEditingMenu(false);
      setMenuDraft([]);
      await refresh();
      setPlan({ days, mealTimes, notes });
    } finally {
      setSavingMenu(false);
    }
  };

  const sendRequisitionReminder = async () => {
    setReminderError('');
    setReminderNotice('');
    if (!token) {
      setReminderError('Your session has expired. Please sign in again.');
      return;
    }

    setSendingReminder(true);
    try {
      const response = await fetch(
        `${apiUrl.replace(/\/$/, '')}/workforce/reminders/procurement/trigger`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.message || `Request failed (${response.status})`);
      }
      setReminderNotice('Weekly requisition reminder sent to the chef.');
    } catch (error) {
      setReminderError(errorMessage(error, 'Could not send the requisition reminder.'));
    } finally {
      setSendingReminder(false);
    }
  };

  const exportRecordsCsv = () => {
    const header = ['Date', 'Record type', 'Title', 'Status', 'Details'];
    const rows = records.map((record) => [
      formatDate(record.occurredAt),
      typeOf(record),
      record.title || '',
      record.status,
      JSON.stringify(record.data || {}),
    ]);
    const csv = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `calyvia-chef-records-${today()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const renderRequisitionReminder = () => (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={primaryButton}
          onClick={() => void sendRequisitionReminder()}
          disabled={sendingReminder}
        >
          {sendingReminder ? 'Sending…' : 'Send requisition reminder'}
        </button>
        <span className="text-[11px] text-muted-foreground">
          Next requisition: {requiredByLabel(nextRequisitionDate())}
        </span>
      </div>
      {reminderError && <InlineNotice>{reminderError}</InlineNotice>}
      {reminderNotice && <InlineNotice kind="success">{reminderNotice}</InlineNotice>}
    </div>
  );

  const renderOverview = () => (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Meals recorded today" value={mealsToday} />
        <StatCard label="Kitchen checks today" value={checksToday} />
        <StatCard label="Open requisitions" value={openRequisitions} />
        <StatCard label="Stock items flagged" value={stockFlagged} />
      </div>

      {loading && <p className="text-xs text-muted-foreground">Loading kitchen overview…</p>}
      {overviewError && <InlineNotice>{overviewError}</InlineNotice>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Panel title="Today's meal plan" subtitle={`Approved menu · ${todayMenu.day}`}>
          <div className="space-y-2">
            {CHEF.mealServices.map((service, index) => {
              const key = MENU_KEYS[index] || 'breakfast';
              return (
                <div
                  key={service}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-subtle px-3 py-2"
                >
                  <span className="text-xs font-semibold text-foreground">{service}</span>
                  <span className="text-xs text-muted-foreground">{todayMenu[key] || '—'}</span>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-subtle px-3 py-2">
              <span className="text-xs font-semibold text-foreground">Daily Fruit</span>
              <span className="text-xs text-muted-foreground">{todayMenu.fruit}</span>
            </div>
          </div>
        </Panel>

        <Panel
          title="Recent kitchen activity"
          subtitle="Latest meal services, kitchen checks and requisitions"
        >
          {recordsError && (
            <div className="mb-3">
              <InlineNotice>{recordsError}</InlineNotice>
            </div>
          )}
          <RecordsTable
            headers={['Date', 'Activity', 'Status']}
            rows={recentActivity.map((record) => [
              formatDate(record.occurredAt),
              <div key={record.id}>
                <div className="font-medium text-foreground">{activityTitleOf(record)}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {noteOf(record) || typeOf(record)}
                </div>
              </div>,
              <StatusPill key={record.id} status={record.status} />,
            ])}
            empty="No kitchen activity recorded yet."
          />
        </Panel>
      </div>

      <Panel title="Daily routine">
        <p className="text-xs leading-relaxed text-muted-foreground">{DAILY_ROUTINE_NOTE}</p>
      </Panel>
    </div>
  );

  const renderMealPlan = () => (
    <div className="space-y-5">
      <Panel
        title="Approved Standard Weekly Menu"
        subtitle={
          isManagement
            ? 'Management — use Edit menu to update the approved weekly standard.'
            : 'Reference only — do not edit.'
        }
        actions={
          isManagement ? (
            <div className="flex flex-wrap items-center gap-2">
              {editingMenu ? (
                <>
                  <button
                    type="button"
                    className={secondaryButton}
                    onClick={cancelEditingMenu}
                    disabled={savingMenu}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className={primaryButton}
                    onClick={() => void saveMenu()}
                    disabled={savingMenu}
                  >
                    {savingMenu ? 'Saving…' : 'Save menu'}
                  </button>
                </>
              ) : (
                <button type="button" className={secondaryButton} onClick={startEditingMenu}>
                  Edit menu
                </button>
              )}
            </div>
          ) : undefined
        }
      >
        {planError && (
          <div className="mb-3">
            <InlineNotice>{planError}</InlineNotice>
          </div>
        )}
        <RecordsTable
          headers={['Day', ...MENU_COLUMNS.map((column) => column.label)]}
          rows={(editingMenu ? menuDraft : menuRows).map((row, rowIndex) => [
            <span key={row.day} className="font-semibold text-foreground">
              {row.day}
            </span>,
            ...MENU_COLUMNS.map((column) =>
              editingMenu ? (
                <input
                  key={column.key}
                  className={inputClass}
                  value={row[column.key]}
                  aria-label={`${row.day} · ${column.label}`}
                  onChange={(event) => updateMenuDraft(rowIndex, column.key, event.target.value)}
                />
              ) : (
                row[column.key]
              ),
            ),
          ])}
          empty="No approved weekly menu is available."
        />
        {(menuError || menuNotice) && (
          <div className="mt-3 space-y-2">
            {menuError && <InlineNotice>{menuError}</InlineNotice>}
            {menuNotice && <InlineNotice kind="success">{menuNotice}</InlineNotice>}
          </div>
        )}
        <div className="mt-4 space-y-2">
          <p className="text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Menu control:</span>{' '}
            {isManagement ? MANAGEMENT_MENU_CONTROL_TEXT : MENU_CONTROL_TEXT}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Requisition notes:</span>{' '}
            {REQUISITION_NOTE_TEXT}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Requisition schedule: {REQUISITION_SCHEDULE}
          </p>
          {isManagement && <div className="pt-1">{renderRequisitionReminder()}</div>}
          {(plan?.notes || []).map((note, index) => (
            <p key={`${note}-${index}`} className="text-xs leading-relaxed text-muted-foreground">
              {note}
            </p>
          ))}
        </div>
      </Panel>
    </div>
  );

  const renderMealRecord = () => (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,360px),minmax(0,1fr)]">
      <Panel title="New meal record" subtitle="Record each service as it happens.">
        <form onSubmit={saveMealRecord} className="grid gap-3 md:grid-cols-2">
          <Field label="Date" required>
            <input
              type="date"
              className={inputClass}
              value={mealDate}
              onChange={(event) => setMealDate(event.target.value)}
            />
          </Field>
          <Field label="Meal service" required>
            <select
              className={inputClass}
              value={mealService}
              onChange={(event) => setMealService(event.target.value)}
            >
              {CHEF.mealServices.map((service) => (
                <option key={service} value={service}>
                  {service}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Service status" required full>
            <select
              className={inputClass}
              value={serviceStatus}
              onChange={(event) => setServiceStatus(event.target.value)}
            >
              {CHEF.mealStatuses.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Portions served">
            <input
              type="number"
              min="0"
              className={inputClass}
              value={portionsServed}
              onChange={(event) => setPortionsServed(event.target.value)}
            />
          </Field>
          <Field label="Time served">
            <input
              type="time"
              className={inputClass}
              value={timeServed}
              onChange={(event) => setTimeServed(event.target.value)}
            />
          </Field>
          <Field label="Note" full>
            <textarea
              rows={3}
              className={inputClass}
              value={mealNote}
              onChange={(event) => setMealNote(event.target.value)}
            />
          </Field>
          <div className="md:col-span-2">
            <button type="submit" className={primaryButton} disabled={savingMeal}>
              {savingMeal ? 'Saving…' : 'Save Meal Record'}
            </button>
          </div>
          {mealError && (
            <div className="md:col-span-2">
              <InlineNotice>{mealError}</InlineNotice>
            </div>
          )}
          {mealNotice && (
            <div className="md:col-span-2">
              <InlineNotice kind="success">{mealNotice}</InlineNotice>
            </div>
          )}
        </form>
      </Panel>

      <Panel title="Meal record history" subtitle="All recorded meal services and statuses">
        {recordsError && (
          <div className="mb-3">
            <InlineNotice>{recordsError}</InlineNotice>
          </div>
        )}
        <RecordsTable
          headers={['Date', 'Meal service', 'Service status', 'Portions served', 'Time served', 'Note']}
          rows={mealRecords
            .slice()
            .sort((a, b) => String(b.occurredAt || '').localeCompare(String(a.occurredAt || '')))
            .map((record) => [
              formatDate(record.occurredAt),
              mealServiceOf(record),
              <StatusPill key={record.id} status={serviceStatusOf(record)} />,
              portionsOf(record),
              timeServedOf(record),
              <span key={record.id} className="text-muted-foreground">
                Note: {noteOf(record) || '—'}
              </span>,
            ])}
          empty="No meal records have been saved yet."
        />
      </Panel>
    </div>
  );

  const renderKitchenChecks = () => (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,360px),minmax(0,1fr)]">
      <Panel title="New kitchen check" subtitle="Complete one check each day.">
        <form onSubmit={saveKitchenCheck} className="grid gap-3 md:grid-cols-2">
          <Field label="Date" required>
            <input
              type="date"
              className={inputClass}
              value={checkDate}
              onChange={(event) => setCheckDate(event.target.value)}
            />
          </Field>
          <Field label="Overall check" required>
            <select
              className={inputClass}
              value={overallCheck}
              onChange={(event) => setOverallCheck(event.target.value)}
            >
              {CHEF.kitchenResults.map((result) => (
                <option key={result} value={result}>
                  {result}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Issue / action note" full>
            <textarea
              rows={4}
              className={inputClass}
              value={issueNote}
              onChange={(event) => setIssueNote(event.target.value)}
            />
          </Field>
          <div className="md:col-span-2">
            <InlineNotice kind="info">{FOOD_SAFETY_WARNING}</InlineNotice>
          </div>
          <div className="md:col-span-2">
            <button type="submit" className={primaryButton} disabled={savingCheck}>
              {savingCheck ? 'Saving…' : 'Save Kitchen Check'}
            </button>
          </div>
          {checkError && (
            <div className="md:col-span-2">
              <InlineNotice>{checkError}</InlineNotice>
            </div>
          )}
          {checkNotice && (
            <div className="md:col-span-2">
              <InlineNotice kind="success">{checkNotice}</InlineNotice>
            </div>
          )}
        </form>
      </Panel>

      <div className="space-y-5">
        <Panel title="Quick checklist" subtitle="Tick each item as you check it.">
          <div className="grid gap-2 sm:grid-cols-2">
            {CHEF.checklist.map((item) => (
              <label
                key={item}
                className="flex items-start gap-2 rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground"
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-3.5 w-3.5 accent-primary"
                  checked={Boolean(checklist[item])}
                  onChange={(event) =>
                    setChecklist((current) => ({ ...current, [item]: event.target.checked }))
                  }
                />
                <span>{item}</span>
              </label>
            ))}
          </div>
        </Panel>

        <Panel title="Kitchen check history" subtitle="Daily results and reported issues">
          {recordsError && (
            <div className="mb-3">
              <InlineNotice>{recordsError}</InlineNotice>
            </div>
          )}
          <RecordsTable
            headers={['Date', 'Overall check', 'Issue / action note']}
            rows={kitchenRecords
              .slice()
              .sort((a, b) => String(b.occurredAt || '').localeCompare(String(a.occurredAt || '')))
              .map((record) => [
                formatDate(record.occurredAt),
                <StatusPill key={record.id} status={record.status} />,
                <span key={record.id} className="text-muted-foreground">
                  Note: {noteOf(record) || '—'}
                </span>,
              ])}
            empty="No kitchen checks have been saved yet."
          />
        </Panel>
      </div>
    </div>
  );

  const renderStockAndRequisitions = () => (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,360px),minmax(0,1fr)]">
        <Panel title="Stock level" subtitle="Keep the kitchen stock register current.">
          <form onSubmit={saveStockLevel} className="grid gap-3 md:grid-cols-2">
            <Field label="Item" required full>
              <input
                className={inputClass}
                value={stockItem}
                onChange={(event) => setStockItem(event.target.value)}
                placeholder="e.g. Rice"
              />
            </Field>
            <Field label="Unit" required>
              <input
                className={inputClass}
                value={stockUnit}
                onChange={(event) => setStockUnit(event.target.value)}
                placeholder="e.g. kg"
              />
            </Field>
            <Field label="Quantity on hand" required>
              <input
                type="number"
                min="0"
                className={inputClass}
                value={quantityOnHand}
                onChange={(event) => setQuantityOnHand(event.target.value)}
              />
            </Field>
            <Field label="Minimum level" required full>
              <input
                type="number"
                min="0"
                className={inputClass}
                value={minimumLevel}
                onChange={(event) => setMinimumLevel(event.target.value)}
              />
            </Field>
            <div className="md:col-span-2">
              <button type="submit" className={primaryButton} disabled={savingStock}>
                {savingStock ? 'Saving…' : 'Save Stock Level'}
              </button>
            </div>
            {stockError && (
              <div className="md:col-span-2">
                <InlineNotice>{stockError}</InlineNotice>
              </div>
            )}
            {stockNotice && (
              <div className="md:col-span-2">
                <InlineNotice kind="success">{stockNotice}</InlineNotice>
              </div>
            )}
          </form>
        </Panel>

        <Panel title="Stock register" subtitle="Items at or below the minimum level need attention.">
          {recordsError && (
            <div className="mb-3">
              <InlineNotice>{recordsError}</InlineNotice>
            </div>
          )}
          <RecordsTable
            headers={['Item', 'Unit', 'Quantity on hand', 'Minimum level', 'Updated', 'Attention']}
            rows={stockRecords
              .slice()
              .sort((a, b) => {
                const aItem = stockItemOf(a).toLowerCase();
                const bItem = stockItemOf(b).toLowerCase();
                return aItem.localeCompare(bItem);
              })
              .map((record) => {
                const quantity = quantityOnHandOf(record);
                const minimum = minimumLevelOf(record);
                return [
                  <span key={record.id} className="font-medium text-foreground">
                    {stockItemOf(record)}
                  </span>,
                  unitOf(record),
                  String(quantity),
                  String(minimum),
                  formatDate(record.updatedAt || record.occurredAt),
                  quantity <= minimum ? (
                    <span
                      key={record.id}
                      className="inline-flex rounded-full bg-amber-500/10 px-2.5 py-1 text-[10px] font-semibold text-amber-700 dark:text-amber-300"
                    >
                      Reorder attention
                    </span>
                  ) : (
                    <span key={record.id} className="text-[11px] text-muted-foreground">
                      —
                    </span>
                  ),
                ];
              })}
            empty="No stock levels have been saved yet."
          />
        </Panel>
      </div>

      <Panel
        title="Requisition draft builder"
        subtitle={`Submission schedule: ${REQUISITION_SCHEDULE}`}
      >
        {isManagement && <div className="mb-4">{renderRequisitionReminder()}</div>}
        <form onSubmit={addDraftItem} className="grid gap-3 md:grid-cols-3">
          <Field label="Item" required>
            <input
              className={inputClass}
              value={draftItem}
              onChange={(event) => setDraftItem(event.target.value)}
              placeholder="e.g. Beans"
            />
          </Field>
          <Field label="Quantity" required>
            <input
              className={inputClass}
              value={draftQuantity}
              onChange={(event) => setDraftQuantity(event.target.value)}
              placeholder="e.g. 20"
            />
          </Field>
          <Field label="Unit" required>
            <input
              className={inputClass}
              value={draftUnit}
              onChange={(event) => setDraftUnit(event.target.value)}
              placeholder="e.g. kg"
            />
          </Field>
          <div className="md:col-span-3">
            <button type="submit" className={secondaryButton}>
              Add Item to List
            </button>
          </div>
        </form>

        <div className="mt-4 rounded-xl border border-border bg-surface-subtle p-4">
          <p className="text-xs leading-relaxed text-muted-foreground">{EXCEL_UPLOAD_NOTE}</p>
          <input
            type="file"
            accept=".xls,.xlsx,.csv"
            className="mt-3 block w-full text-xs text-muted-foreground file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-2 file:text-xs file:font-semibold file:text-foreground"
            onChange={(event) => setUploadedFile(event.target.files?.[0]?.name || '')}
          />
          {uploadedFile && (
            <p className="mt-2 text-[11px] text-muted-foreground">Selected file: {uploadedFile}</p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" className={secondaryButton} disabled title={EXCEL_TEMPLATE_NOTE}>
              Download Excel Template
            </button>
            <span className="text-[11px] text-muted-foreground">{EXCEL_TEMPLATE_NOTE}</span>
          </div>
        </div>

        <div className="mt-4">
          {draftItems.length === 0 ? (
            <EmptyState>No items yet. Add items above to build the requisition list.</EmptyState>
          ) : (
            <div className="space-y-2">
              {draftItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-subtle px-3 py-2"
                >
                  <div>
                    <div className="text-xs font-semibold text-foreground">{item.item}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      Required by {item.requiredBy} · {item.quantity} {item.unit}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="text-[11px] font-semibold text-destructive hover:underline"
                    onClick={() =>
                      setDraftItems((current) => current.filter((entry) => entry.id !== item.id))
                    }
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={secondaryButton}
            onClick={() => {
              setDraftItems([]);
              setDraftError('');
              setDraftNotice('Requisition list cleared.');
            }}
            disabled={draftItems.length === 0}
          >
            Clear List
          </button>
          <button
            type="button"
            className={primaryButton}
            onClick={() => void submitRequisition()}
            disabled={draftItems.length === 0 || submittingRequisition}
          >
            {submittingRequisition ? 'Submitting…' : 'Submit Complete Requisition'}
          </button>
        </div>
        {draftError && (
          <div className="mt-3">
            <InlineNotice>{draftError}</InlineNotice>
          </div>
        )}
        {draftNotice && (
          <div className="mt-3">
            <InlineNotice kind="success">{draftNotice}</InlineNotice>
          </div>
        )}
      </Panel>

      <Panel title="Submitted requisitions" subtitle={REQUISITION_SCHEDULE}>
        {recordsError && (
          <div className="mb-3">
            <InlineNotice>{recordsError}</InlineNotice>
          </div>
        )}
        {actionError && (
          <div className="mb-3">
            <InlineNotice>{actionError}</InlineNotice>
          </div>
        )}
        {actionNotice && (
          <div className="mb-3">
            <InlineNotice kind="success">{actionNotice}</InlineNotice>
          </div>
        )}
        <RecordsTable
          headers={['Submitted', 'Item list', 'Required by', 'Status', 'Review']}
          rows={requisitionRecords
            .slice()
            .sort((a, b) => String(b.occurredAt || '').localeCompare(String(a.occurredAt || '')))
            .map((record) => [
              formatDate(record.occurredAt),
              requisitionSummary(record),
              firstText(record.data, ['requiredBy']) || requiredByLabel(nextRequisitionDate()),
              <StatusPill key={record.id} status={record.status} />,
              isPendingRequisition(record) && isManagement ? (
                <div key={record.id} className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={actionBusyId === record.id}
                    onClick={() => void reviewRequisition(record, 'review-approve')}
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={actionBusyId === record.id}
                    onClick={() => void reviewRequisition(record, 'review-decline')}
                  >
                    Decline
                  </button>
                </div>
              ) : (
                <span key={record.id} className="text-[11px] text-muted-foreground">
                  —
                </span>
              ),
            ])}
          empty="No requisitions have been submitted yet."
        />
      </Panel>
    </div>
  );

  const renderManagement = () => (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Meal services recorded" value={totalMealServices} />
        <StatCard label="Food safety issues flagged" value={foodSafetyIssues} />
        <StatCard label="Pending requisitions" value={pendingRequisitions} />
        <StatCard label="Approved meal changes" value={approvedChanges} />
      </div>

      {overviewError && <InlineNotice>{overviewError}</InlineNotice>}

      <Panel title="Management attention" subtitle="Items needing management review">
        <RecordsTable
          headers={['Date', 'Item', 'Status']}
          rows={attentionRows}
          empty="Nothing is currently waiting for management attention."
        />
      </Panel>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="Director review notes" subtitle="Submit a chef summary for director review.">
          <form onSubmit={submitReviewNote} className="grid gap-3">
            <Field label="Review summary" required full>
              <textarea
                rows={4}
                className={inputClass}
                value={reviewNote}
                onChange={(event) => setReviewNote(event.target.value)}
                placeholder="Summarise kitchen performance, issues and follow-up actions."
              />
            </Field>
            <div>
              <button type="submit" className={primaryButton} disabled={savingReview}>
                {savingReview ? 'Submitting…' : 'Submit for Director Review'}
              </button>
            </div>
            {reviewError && <InlineNotice>{reviewError}</InlineNotice>}
            {reviewNotice && <InlineNotice kind="success">{reviewNotice}</InlineNotice>}
            {reportsError && <InlineNotice>{reportsError}</InlineNotice>}
          </form>

          <div className="mt-4 space-y-2">
            {reports.length === 0 ? (
              <EmptyState>No director review notes have been submitted yet.</EmptyState>
            ) : (
              reports
                .slice()
                .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
                .map((report) => (
                  <div
                    key={report.id}
                    className="rounded-xl border border-border bg-surface-subtle px-3 py-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-foreground">
                        {report.reportType}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {formatDate(report.createdAt)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                      {report.summary}
                    </p>
                  </div>
                ))
            )}
          </div>
        </Panel>

        <div className="space-y-5">
          <Panel title="Records & reports" subtitle="Export or print the chef operations summary.">
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryButton} onClick={exportRecordsCsv}>
                Export records (CSV)
              </button>
              <button type="button" className={secondaryButton} onClick={() => window.print()}>
                Print summary
              </button>
            </div>
          </Panel>

          <Panel title="Management responsibilities">
            <p className="text-xs leading-relaxed text-muted-foreground">
              {MANAGEMENT_RESPONSIBILITIES_NOTE}
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-bold text-foreground">Chef Management</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Meal services, kitchen checks, stock levels and requisitions in one private register
          </p>
        </div>
        {loading && (
          <span className="rounded-full bg-surface-subtle px-3 py-1 text-[11px] text-muted-foreground">
            Refreshing…
          </span>
        )}
      </div>

      {sessionError && <InlineNotice>{sessionError}</InlineNotice>}

      <Tabs tabs={tabs} active={activeTab} onChange={setActiveTab} />

      {activeTab === 'Overview' && renderOverview()}
      {activeTab === 'Meal Plan' && renderMealPlan()}
      {activeTab === 'Meal Record' && renderMealRecord()}
      {activeTab === 'Kitchen Checks' && renderKitchenChecks()}
      {activeTab === 'Stock & Requisitions' && renderStockAndRequisitions()}
      {activeTab === 'Management' && isManagement && renderManagement()}
    </div>
  );
}
