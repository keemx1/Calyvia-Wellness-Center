'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  workforceApi,
  type WorkforceOverview,
  type WorkforceRecord,
  type WorkforceReport,
} from './api';
import { SECURITY, today } from './constants';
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

export interface SecurityWorkspaceProps {
  token: string | null;
  apiUrl: string;
  isManagement?: boolean;
}

type Tab =
  | 'Director Dashboard'
  | 'Shift Report'
  | 'Visitor Register'
  | 'Room Inspection'
  | 'Security Patrols'
  | 'Incident Reports'
  | 'Shift Handover'
  | 'Management Reports';

const RECORD_TYPE = {
  SHIFT: 'SHIFT',
  VISITOR: 'VISITOR',
  ROOM_INSPECTION: 'ROOM_INSPECTION',
  PATROL: 'PATROL',
  INCIDENT: 'INCIDENT',
  HANDOVER: 'HANDOVER',
} as const;

const STATUS = {
  OPEN: 'Open',
  RESOLVED: 'Resolved',
  COMPLETED: 'Completed',
} as const;

const ESCALATION_RULES = [
  'Critical: notify the Director immediately and keep the incident open until it is formally resolved.',
  'Major: notify the Manager on duty within the same shift and record the corrective action.',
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

const daysAgo = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return localDateTime(date).slice(0, 10);
};

const toIso = (value: string): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
};

const errorMessage = (error: unknown): string =>
  error instanceof Error && error.message
    ? error.message
    : 'Something went wrong. Please try again.';

const statusHas = (record: WorkforceRecord, ...needles: string[]): boolean => {
  const status = asText(record.status).toLowerCase();
  return needles.some((needle) => status.includes(needle));
};

const isVerified = (record: WorkforceRecord): boolean =>
  statusHas(record, 'verif', 'complet') ||
  record.data?.verified === true ||
  Boolean(record.data?.verifiedAt);

const isResolved = (record: WorkforceRecord): boolean =>
  statusHas(record, 'resolv', 'clos') || Boolean(record.data?.resolvedAt);

const isCheckedOut = (record: WorkforceRecord): boolean =>
  (statusHas(record, 'check') && statusHas(record, 'out')) || Boolean(record.data?.departure);

const canCheckOut = (record: WorkforceRecord): boolean =>
  record.recordType === RECORD_TYPE.VISITOR &&
  asText(record.data?.authorisation) === 'Approved' &&
  !isCheckedOut(record);

const isOpenDeficiency = (record: WorkforceRecord): boolean =>
  record.recordType === RECORD_TYPE.ROOM_INSPECTION &&
  !isVerified(record) &&
  (asText(record.data?.overallResult) === 'Unsatisfactory' ||
    asText(record.data?.odour) === 'Yes' ||
    asText(record.data?.maintenance) === 'Yes' ||
    asText(record.data?.deficiencies).trim().length > 0);

const needsAction = (record: WorkforceRecord): boolean => {
  if (isVerified(record) || isResolved(record) || isCheckedOut(record)) return false;
  switch (record.recordType) {
    case RECORD_TYPE.INCIDENT:
      return true;
    case RECORD_TYPE.ROOM_INSPECTION:
      return isOpenDeficiency(record);
    case RECORD_TYPE.PATROL:
      return ['Attention required', 'Security concern'].includes(asText(record.data?.condition));
    case RECORD_TYPE.SHIFT:
      return ['Attention required', 'Serious concern'].includes(asText(record.data?.securityStatus));
    case RECORD_TYPE.HANDOVER:
      return (
        asText(record.data?.outgoingAcknowledgement) === 'Pending' ||
        asText(record.data?.incomingAcknowledgement) === 'Pending' ||
        asText(record.data?.outstandingConcerns).trim().length > 0
      );
    case RECORD_TYPE.VISITOR:
      return (
        asText(record.data?.authorisation) === 'Pending' || canCheckOut(record)
      );
    default:
      return false;
  }
};

const metricValue = (overview: WorkforceOverview | null, ...keys: string[]): number | undefined => {
  if (!overview?.metrics) return undefined;
  for (const key of keys) {
    const value = overview.metrics[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
  }
  return undefined;
};

const csvCell = (value: unknown): string => `"${asText(value).replace(/"/g, '""')}"`;

// Room options come from the live rooms database (roomNumber / roomName + roomType).
const roomOptionLabel = (room: Record<string, any>): string => {
  const name = asText(
    room?.roomNumber ?? room?.room_number ?? room?.roomName ?? room?.name,
  ).trim();
  const type = asText(room?.roomType ?? room?.room_type ?? room?.type).trim();
  if (!name) return '';
  return type && !name.toLowerCase().includes(type.toLowerCase()) ? `${name} (${type})` : name;
};

const initialInspection = (room: string = SECURITY.rooms[0]) => ({
  room,
  overall: SECURITY.inspectionResults[0],
  checklist: SECURITY.inspectionItems.reduce<Record<string, string>>(
    (acc, item) => ({ ...acc, [item]: SECURITY.inspectionResults[0] }),
    {},
  ),
  odour: 'No',
  maintenance: 'No',
  deficiencies: '',
  photoNote: '',
});

// Management receives reports; the operational logs are completed by staff.
const tabsFor = (isManagement: boolean): Tab[] =>
  isManagement
    ? ['Director Dashboard', 'Management Reports']
    : [
        'Shift Report',
        'Visitor Register',
        'Room Inspection',
        'Security Patrols',
        'Incident Reports',
        'Shift Handover',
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

export default function SecurityWorkspace({
  token,
  apiUrl,
  isManagement = false,
}: SecurityWorkspaceProps) {
  const [active, setActive] = useState<Tab>(isManagement ? 'Director Dashboard' : 'Shift Report');
  const [overview, setOverview] = useState<WorkforceOverview | null>(null);
  const [records, setRecords] = useState<WorkforceRecord[]>([]);
  const [reports, setReports] = useState<WorkforceReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notices, setNotices] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const [shift, setShift] = useState({
    officer: '',
    shift: SECURITY.shifts[0],
    shiftStart: '',
    shiftEnd: '',
    handover: '',
    securityStatus: SECURITY.securityStatuses[0],
    observations: '',
  });
  const [visitor, setVisitor] = useState({
    fullName: '',
    phone: '',
    idNumber: '',
    visiting: '',
    purpose: SECURITY.visitorPurposes[0],
    authorisation: SECURITY.authorisations[2],
    authorisedBy: '',
    arrival: nowLocal(),
    remarks: '',
  });
  const [departurePrompt, setDeparturePrompt] = useState<{ id: string; value: string } | null>(null);
  const [inspection, setInspection] = useState(initialInspection);
  const [roomOptions, setRoomOptions] = useState<string[]>(SECURITY.rooms);
  const [patrol, setPatrol] = useState({
    officer: '',
    location: SECURITY.patrolLocations[0],
    dateTime: nowLocal(),
    condition: SECURITY.patrolConditions[0],
    observations: '',
  });
  const [incident, setIncident] = useState({
    officer: '',
    dateTime: nowLocal(),
    category: SECURITY.incidentCategories[0],
    severity: SECURITY.incidentSeverities[0],
    location: '',
    people: '',
    description: '',
    immediateAction: '',
    notified: '',
    timeReported: '',
    furtherAction: '',
  });
  const [handover, setHandover] = useState({
    outgoing: '',
    incoming: '',
    dateTime: nowLocal(),
    visitors: '',
    concerns: '',
    outgoingAcknowledgement: SECURITY.acknowledgements[1],
    incomingAcknowledgement: SECURITY.acknowledgements[1],
  });

  const [from, setFrom] = useState(() => daysAgo(30));
  const [to, setTo] = useState(() => today());
  const [applied, setApplied] = useState(() => ({ from: daysAgo(30), to: today() }));
  const [reviewNotes, setReviewNotes] = useState('');

  useEffect(() => {
    if (!isManagement && (active === 'Director Dashboard' || active === 'Management Reports')) {
      setActive('Shift Report');
    }
  }, [active, isManagement]);

  const reload = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const [overviewResult, recordsResult, reportsResult] = await Promise.allSettled([
      workforceApi.overview(apiUrl, token, 'SECURITY'),
      workforceApi.records(apiUrl, token, { domain: 'SECURITY' }),
      workforceApi.reports(apiUrl, token, 'SECURITY'),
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

  // Room inspection uses the real rooms from the database; SECURITY.rooms is the
  // fallback so the form is never unusable when the fetch fails or returns nothing.
  useEffect(() => {
    let cancelled = false;
    const loadRooms = async () => {
      if (!token) return;
      try {
        const res = await fetch(`${apiUrl.replace(/\/$/, '')}/rooms`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const body = await res.json();
        const list: Record<string, any>[] = Array.isArray(body)
          ? body
          : Array.isArray(body?.rooms)
            ? body.rooms
            : Array.isArray(body?.data)
              ? body.data
              : [];
        const options = Array.from(new Set(list.map(roomOptionLabel).filter(Boolean)));
        if (cancelled || options.length === 0) return;
        setRoomOptions(options);
        setInspection((prev) => (options.includes(prev.room) ? prev : { ...prev, room: options[0] }));
      } catch {
        // Keep the SECURITY.rooms fallback in place.
      }
    };
    void loadRooms();
    return () => {
      cancelled = true;
    };
  }, [apiUrl, token]);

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

  const runAction = (
    record: WorkforceRecord,
    action: string,
    key: string,
    success: string,
  ): Promise<void> =>
    withBusy(
      key,
      async () => {
        const updated = await workforceApi.action(apiUrl, token, record.id, { action });
        setRecords((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
      },
      success,
    );

  // Departure is recorded after the visit and then locked: isCheckedOut() guards
  // against any further departure editing.
  const recordDeparture = (record: WorkforceRecord, value: string): Promise<void> =>
    withBusy(
      `departure-${record.id}`,
      async () => {
        if (!value.trim()) throw new Error('Departure time is required.');
        if (isCheckedOut(record)) throw new Error('Departure is already recorded for this visitor.');
        const updated = await workforceApi.updateRecord(apiUrl, token, record.id, {
          data: { ...(record.data || {}), departure: toIso(value) },
        });
        setRecords((prev) => prev.map((item) => (item.id === record.id ? updated : item)));
        setDeparturePrompt(null);
      },
      'Departure recorded and locked.',
    );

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

  const distinctRoomsToday = useMemo(
    () =>
      new Set(
        todayRecords
          .filter(
            (record) =>
              record.recordType === RECORD_TYPE.ROOM_INSPECTION &&
              // Counted against the rooms that actually exist, not the
              // placeholder names the form falls back to.
              roomOptions.includes(asText(record.data?.room)),
          )
          .map((record) => asText(record.data?.room)),
      ).size,
    [todayRecords, roomOptions],
  );

  const stats = useMemo(() => {
    const countToday = (type: string) => todayRecords.filter((r) => r.recordType === type).length;
    return {
      roomsInspectedToday:
        distinctRoomsToday > 0
          ? Math.min(roomOptions.length, distinctRoomsToday)
          : (metricValue(overview, 'roomsInspectedToday', 'rooms_inspected_today', 'roomsInspected') ?? 0),
      openRoomDeficiencies:
        records.length > 0
          ? records.filter(isOpenDeficiency).length
          : (metricValue(overview, 'openRoomDeficiencies', 'open_room_deficiencies') ?? 0),
      visitorsToday:
        metricValue(overview, 'visitorsToday', 'visitors_today') ?? countToday(RECORD_TYPE.VISITOR),
      patrolsToday:
        metricValue(overview, 'patrolsToday', 'patrols_today') ?? countToday(RECORD_TYPE.PATROL),
      incidentsToday:
        metricValue(overview, 'incidentsToday', 'incidents_today') ?? countToday(RECORD_TYPE.INCIDENT),
      criticalIncidentsOpen:
        metricValue(overview, 'criticalIncidentsOpen', 'critical_incidents_open') ??
        records.filter(
          (record) =>
            record.recordType === RECORD_TYPE.INCIDENT &&
            asText(record.data?.severity) === 'Critical' &&
            !isResolved(record),
        ).length,
      openActions:
        records.length > 0
          ? records.filter(needsAction).length
          : (metricValue(overview, 'openActions', 'open_actions') ?? 0),
      shiftReportsToday:
        metricValue(overview, 'shiftReportsToday', 'shift_reports_today') ?? countToday(RECORD_TYPE.SHIFT),
    };
  }, [distinctRoomsToday, overview, records, todayRecords]);

  const visitorsAwaitingCheckout = records.filter(canCheckOut).length;

  const alerts = useMemo(() => {
    if (overview?.alerts?.length) return overview.alerts;
    const derived: string[] = [];
    if (stats.criticalIncidentsOpen > 0) {
      derived.push(`${stats.criticalIncidentsOpen} critical incident(s) open — escalate immediately.`);
    }
    if (stats.openRoomDeficiencies > 0) {
      derived.push(`${stats.openRoomDeficiencies} room deficiency(ies) awaiting verification.`);
    }
    if (visitorsAwaitingCheckout > 0) {
      derived.push(`${visitorsAwaitingCheckout} approved visitor(s) still on site without a departure time.`);
    }
    if (stats.openActions > 0) derived.push(`${stats.openActions} open action(s) on the management register.`);
    return derived.length ? derived : ['No management alerts at this time.'];
  }, [overview?.alerts, stats, visitorsAwaitingCheckout]);

  const recent = overview?.recent?.length ? overview.recent : sortedRecords.slice(0, 8);

  const filteredRecords = useMemo(
    () =>
      sortedRecords.filter((record) => {
        const day = asText(record.occurredAt).slice(0, 10);
        return (!applied.from || day >= applied.from) && (!applied.to || day <= applied.to);
      }),
    [sortedRecords, applied],
  );

  const periodStats = useMemo(() => {
    const rooms = new Set(
      filteredRecords
        .filter((record) => record.recordType === RECORD_TYPE.ROOM_INSPECTION)
        .map((record) => asText(record.data?.room))
        .filter(Boolean),
    );
    const count = (type: string) => filteredRecords.filter((record) => record.recordType === type).length;
    return {
      rooms: rooms.size,
      deficiencies: filteredRecords.filter(isOpenDeficiency).length,
      visitors: count(RECORD_TYPE.VISITOR),
      patrols: count(RECORD_TYPE.PATROL),
      incidents: count(RECORD_TYPE.INCIDENT),
      criticalOpen: filteredRecords.filter(
        (record) =>
          record.recordType === RECORD_TYPE.INCIDENT &&
          asText(record.data?.severity) === 'Critical' &&
          !isResolved(record),
      ).length,
      actions: filteredRecords.filter(needsAction).length,
      shifts: count(RECORD_TYPE.SHIFT),
    };
  }, [filteredRecords]);

  const failedItems = SECURITY.inspectionItems.filter(
    (item) => asText(inspection.checklist[item]) !== 'Satisfactory',
  );
  const inspectionForced =
    failedItems.length > 0 || inspection.odour === 'Yes' || inspection.maintenance === 'Yes';
  const inspectionResult = inspectionForced ? 'Unsatisfactory' : inspection.overall;

  const submitShift = () =>
    withBusy(
      'shift',
      async () => {
        if (!shift.officer.trim()) throw new Error('Officer full name is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'SECURITY',
          recordType: RECORD_TYPE.SHIFT,
          title: `${shift.shift} shift — ${shift.officer.trim()}`,
          status: shift.securityStatus,
          data: { ...shift, officer: shift.officer.trim() },
        });
        setShift({
          officer: '',
          shift: SECURITY.shifts[0],
          shiftStart: '',
          shiftEnd: '',
          handover: '',
          securityStatus: SECURITY.securityStatuses[0],
          observations: '',
        });
        await reload();
      },
      'Shift report submitted.',
    );

  const submitVisitor = () =>
    withBusy(
      'visitor',
      async () => {
        if (!visitor.fullName.trim()) throw new Error('Visitor full name is required.');
        if (!visitor.idNumber.trim()) throw new Error('ID / Passport number is required.');
        if (!visitor.arrival) throw new Error('Arrival is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'SECURITY',
          recordType: RECORD_TYPE.VISITOR,
          title: visitor.fullName.trim(),
          status: visitor.authorisation,
          occurredAt: toIso(visitor.arrival),
          data: {
            ...visitor,
            fullName: visitor.fullName.trim(),
            idNumber: visitor.idNumber.trim(),
          },
        });
        setVisitor({
          fullName: '',
          phone: '',
          idNumber: '',
          visiting: '',
          purpose: SECURITY.visitorPurposes[0],
          authorisation: SECURITY.authorisations[2],
          authorisedBy: '',
          arrival: nowLocal(),
          remarks: '',
        });
        await reload();
      },
      'Visitor registered. A welcome SMS has been sent to them.',
    );

  const submitInspection = () =>
    withBusy(
      'inspection',
      async () => {
        if (!roomOptions.includes(inspection.room)) throw new Error('Select a room.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'SECURITY',
          recordType: RECORD_TYPE.ROOM_INSPECTION,
          title: `${inspection.room} — ${inspectionResult}`,
          status: inspectionResult,
          data: {
            room: inspection.room,
            overallResult: inspectionResult,
            result: inspectionResult,
            inspectionResult,
            checklist: SECURITY.inspectionItems.map((item) => ({
              item,
              title: item,
              status: asText(inspection.checklist[item]),
            })),
            failedItems,
            odour: inspection.odour,
            maintenance: inspection.maintenance,
            deficiencies: inspection.deficiencies.trim(),
            photoEvidenceNote: inspection.photoNote.trim(),
          },
        });
        setInspection(initialInspection(roomOptions[0] || SECURITY.rooms[0]));
        await reload();
      },
      'Room inspection saved.',
    );

  const submitPatrol = () =>
    withBusy(
      'patrol',
      async () => {
        if (!patrol.officer.trim()) throw new Error('Officer is required.');
        if (!patrol.dateTime) throw new Error('Date and time are required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'SECURITY',
          recordType: RECORD_TYPE.PATROL,
          title: `${patrol.location} — ${patrol.condition}`,
          status: patrol.condition,
          occurredAt: toIso(patrol.dateTime),
          data: { ...patrol, officer: patrol.officer.trim() },
        });
        setPatrol({
          officer: '',
          location: SECURITY.patrolLocations[0],
          dateTime: nowLocal(),
          condition: SECURITY.patrolConditions[0],
          observations: '',
        });
        await reload();
      },
      'Security patrol logged.',
    );

  const submitIncident = () =>
    withBusy(
      'incident',
      async () => {
        if (!incident.officer.trim()) throw new Error('Reporting officer is required.');
        if (!incident.dateTime) throw new Error('Date and time are required.');
        if (!incident.description.trim()) throw new Error('Description is required.');
        if (!incident.immediateAction.trim()) throw new Error('Immediate action is required.');
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'SECURITY',
          recordType: RECORD_TYPE.INCIDENT,
          title: `${incident.severity} — ${incident.category}`,
          status: STATUS.OPEN,
          occurredAt: toIso(incident.dateTime),
          data: {
            ...incident,
            officer: incident.officer.trim(),
            description: incident.description.trim(),
            immediateAction: incident.immediateAction.trim(),
            timeReported: incident.timeReported ? toIso(incident.timeReported) : '',
          },
        });
        setIncident({
          officer: '',
          dateTime: nowLocal(),
          category: SECURITY.incidentCategories[0],
          severity: SECURITY.incidentSeverities[0],
          location: '',
          people: '',
          description: '',
          immediateAction: '',
          notified: '',
          timeReported: '',
          furtherAction: '',
        });
        await reload();
      },
      'Incident report submitted.',
    );

  const submitHandover = () =>
    withBusy(
      'handover',
      async () => {
        if (!handover.outgoing.trim()) throw new Error('Outgoing officer is required.');
        if (!handover.incoming.trim()) throw new Error('Incoming officer is required.');
        if (!handover.dateTime) throw new Error('Date and time are required.');
        if (!handover.concerns.trim()) {
          throw new Error('Outstanding incidents, concerns or maintenance details are required.');
        }
        await workforceApi.createRecord(apiUrl, token, {
          domain: 'SECURITY',
          recordType: RECORD_TYPE.HANDOVER,
          title: `Handover — ${handover.outgoing.trim()} to ${handover.incoming.trim()}`,
          status: handover.incomingAcknowledgement,
          occurredAt: toIso(handover.dateTime),
          data: {
            ...handover,
            outgoing: handover.outgoing.trim(),
            incoming: handover.incoming.trim(),
            concerns: handover.concerns.trim(),
          },
        });
        setHandover({
          outgoing: '',
          incoming: '',
          dateTime: nowLocal(),
          visitors: '',
          concerns: '',
          outgoingAcknowledgement: SECURITY.acknowledgements[1],
          incomingAcknowledgement: SECURITY.acknowledgements[1],
        });
        await reload();
      },
      'Shift handover submitted.',
    );

  const saveReviewNotes = () =>
    withBusy(
      'review',
      async () => {
        if (!reviewNotes.trim()) throw new Error("Enter the Director's review notes before saving.");
        await workforceApi.submitReport(apiUrl, token, {
          domain: 'SECURITY',
          reportType: 'DIRECTOR_REVIEW',
          periodStart: applied.from || undefined,
          periodEnd: applied.to || undefined,
          summary: 'Security management review',
          notes: reviewNotes.trim(),
        });
        const refreshed = await workforceApi.reports(apiUrl, token, 'SECURITY');
        setReports(refreshed || []);
      },
      "Director's review notes saved.",
    );

  const exportCsv = () => {
    const header = ['Date', 'Type', 'Title', 'Officer', 'Status', 'Details'];
    const officerOf = (record: WorkforceRecord) =>
      asText(
        record.data?.officer ||
          record.data?.fullName ||
          record.data?.outgoing ||
          record.performedBy ||
          record.assignedTo,
      );
    const lines = [header.map(csvCell).join(',')];
    filteredRecords.forEach((record) => {
      lines.push(
        [
          record.occurredAt,
          record.recordType,
          record.title || '',
          officerOf(record),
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
    link.download = `security-report-${applied.from || 'all'}-to-${applied.to || 'all'}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const shiftHistory = recordsOf(RECORD_TYPE.SHIFT);
  const visitorHistory = recordsOf(RECORD_TYPE.VISITOR);
  const inspectionHistory = recordsOf(RECORD_TYPE.ROOM_INSPECTION);
  const patrolHistory = recordsOf(RECORD_TYPE.PATROL);
  const incidentHistory = recordsOf(RECORD_TYPE.INCIDENT);
  const handoverHistory = recordsOf(RECORD_TYPE.HANDOVER);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-bold text-foreground">Security Management</h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Shift reports, visitor control, room inspections, patrols, incidents and handovers.
          </p>
        </div>
        <button type="button" onClick={() => void reload()} disabled={loading} className={secondaryButton}>
          {loading ? 'Loading…' : 'Refresh records'}
        </button>
      </div>

      <Feedback error={loadError} />

      <Tabs tabs={tabsFor(isManagement)} active={active} onChange={(value) => setActive(value as Tab)} />

      {active === 'Director Dashboard' && isManagement && (
        <div className="space-y-5">
          <Panel title="Director Dashboard" subtitle="Today’s security position at a glance.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label="Rooms inspected today"
                value={`${stats.roomsInspectedToday} / ${SECURITY.rooms.length}`}
              />
              <StatCard label="Open room deficiencies" value={stats.openRoomDeficiencies} />
              <StatCard label="Visitors today" value={stats.visitorsToday} />
              <StatCard label="Patrols today" value={stats.patrolsToday} />
              <StatCard label="Incidents today" value={stats.incidentsToday} />
              <StatCard label="Critical incidents open" value={stats.criticalIncidentsOpen} />
              <StatCard label="Open actions" value={stats.openActions} />
              <StatCard label="Shift reports today" value={stats.shiftReportsToday} />
            </div>
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Management alerts" subtitle="Items requiring director attention.">
              <ul className="space-y-2">
                {alerts.map((alert, index) => (
                  <li
                    key={`${alert}-${index}`}
                    className="rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground"
                  >
                    {alert}
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Room inspection completion" subtitle="Distinct rooms covered today.">
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                <div
                  className="h-full rounded-full bg-primary transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      (stats.roomsInspectedToday / SECURITY.rooms.length) * 100,
                    )}%`,
                  }}
                />
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                {stats.roomsInspectedToday} of {SECURITY.rooms.length} distinct rooms inspected today.
              </p>
            </Panel>
          </div>

          <Panel title="Recent activity" subtitle="Newest security records across all registers.">
            {recent.length === 0 ? (
              <EmptyState>No security activity has been recorded yet.</EmptyState>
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
                        {record.performedBy ? ` · ${record.performedBy}` : ''}
                      </p>
                    </div>
                    <StatusPill status={record.status || '—'} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Management controls" subtitle="Standing controls for the security function.">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-border bg-surface-subtle p-4">
                <h3 className="text-xs font-semibold text-foreground">Traceability</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Every shift report, visit, inspection, patrol, incident and handover is stored with
                  its officer, timestamp and record ID for audit review.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface-subtle p-4">
                <h3 className="text-xs font-semibold text-foreground">Corrective action</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Unsatisfactory inspections and open incidents stay on the management action
                  register until management verifies or resolves them.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface-subtle p-4">
                <h3 className="text-xs font-semibold text-foreground">Escalation</h3>
                <ul className="mt-1 space-y-1 text-xs leading-relaxed text-muted-foreground">
                  {ESCALATION_RULES.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Panel>
        </div>
      )}

      {active === 'Shift Report' && (
        <div className="space-y-5">
          <Panel
            title="New shift report"
            subtitle="Note: submit one report per shift; record serious incidents separately."
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitShift();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Officer full name" required>
                  <input
                    className={inputClass}
                    value={shift.officer}
                    required
                    onChange={(event) => setShift((prev) => ({ ...prev, officer: event.target.value }))}
                  />
                </Field>
                <Field label="Shift">
                  <select
                    className={inputClass}
                    value={shift.shift}
                    onChange={(event) => setShift((prev) => ({ ...prev, shift: event.target.value }))}
                  >
                    {SECURITY.shifts.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Shift start">
                  <input
                    type="time"
                    className={inputClass}
                    value={shift.shiftStart}
                    onChange={(event) => setShift((prev) => ({ ...prev, shiftStart: event.target.value }))}
                  />
                </Field>
                <Field label="Shift end">
                  <input
                    type="time"
                    className={inputClass}
                    value={shift.shiftEnd}
                    onChange={(event) => setShift((prev) => ({ ...prev, shiftEnd: event.target.value }))}
                  />
                </Field>
                <Field label="Other officer / handover">
                  <input
                    className={inputClass}
                    value={shift.handover}
                    onChange={(event) => setShift((prev) => ({ ...prev, handover: event.target.value }))}
                  />
                </Field>
                <Field label="Security status">
                  <select
                    className={inputClass}
                    value={shift.securityStatus}
                    onChange={(event) =>
                      setShift((prev) => ({ ...prev, securityStatus: event.target.value }))
                    }
                  >
                    {SECURITY.securityStatuses.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Observations" full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={shift.observations}
                    onChange={(event) =>
                      setShift((prev) => ({ ...prev, observations: event.target.value }))
                    }
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.shift)}>
                  {busy.shift ? 'Submitting…' : 'Submit shift report'}
                </button>
              </div>
              <Feedback error={errors.shift} notice={notices.shift} />
            </form>
          </Panel>

          <Panel title="Shift report history" subtitle="All submitted shift reports.">
            <RecordsTable
              headers={[
                'Officer',
                'Shift',
                'Start',
                'End',
                'Other officer / handover',
                'Security status',
                'Observations',
                'Submitted',
              ]}
              empty="No shift reports have been submitted."
              rows={shiftHistory.map((record) => [
                asText(record.data?.officer) || '—',
                asText(record.data?.shift) || '—',
                asText(record.data?.shiftStart) || '—',
                asText(record.data?.shiftEnd) || '—',
                asText(record.data?.handover) || '—',
                <StatusPill key="status" status={asText(record.data?.securityStatus) || '—'} />,
                asText(record.data?.observations) || '—',
                formatDate(record.occurredAt),
              ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Visitor Register' && (
        <div className="space-y-5">
          <Panel title="Visitor register" subtitle="Record every visitor on arrival; record their departure when they leave.">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitVisitor();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Visitor full name" required>
                  <input
                    className={inputClass}
                    value={visitor.fullName}
                    required
                    onChange={(event) => setVisitor((prev) => ({ ...prev, fullName: event.target.value }))}
                  />
                </Field>
                <Field label="Phone">
                  <input
                    type="tel"
                    className={inputClass}
                    value={visitor.phone}
                    onChange={(event) => setVisitor((prev) => ({ ...prev, phone: event.target.value }))}
                  />
                </Field>
                <Field label="ID / Passport number" required>
                  <input
                    className={inputClass}
                    value={visitor.idNumber}
                    required
                    onChange={(event) => setVisitor((prev) => ({ ...prev, idNumber: event.target.value }))}
                  />
                </Field>
                <Field label="Person being visited">
                  <input
                    className={inputClass}
                    value={visitor.visiting}
                    onChange={(event) => setVisitor((prev) => ({ ...prev, visiting: event.target.value }))}
                  />
                </Field>
                <Field label="Purpose">
                  <select
                    className={inputClass}
                    value={visitor.purpose}
                    onChange={(event) => setVisitor((prev) => ({ ...prev, purpose: event.target.value }))}
                  >
                    {SECURITY.visitorPurposes.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Authorisation">
                  <select
                    className={inputClass}
                    value={visitor.authorisation}
                    onChange={(event) =>
                      setVisitor((prev) => ({ ...prev, authorisation: event.target.value }))
                    }
                  >
                    {SECURITY.authorisations.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Authorised by">
                  <input
                    className={inputClass}
                    value={visitor.authorisedBy}
                    onChange={(event) =>
                      setVisitor((prev) => ({ ...prev, authorisedBy: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Arrival" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={visitor.arrival}
                    required
                    onChange={(event) => setVisitor((prev) => ({ ...prev, arrival: event.target.value }))}
                  />
                </Field>
                <Field label="Items brought in / remarks" full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={visitor.remarks}
                    onChange={(event) => setVisitor((prev) => ({ ...prev, remarks: event.target.value }))}
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.visitor)}>
                  {busy.visitor ? 'Adding…' : 'Add visitor'}
                </button>
              </div>
              <Feedback error={errors.visitor} notice={notices.visitor} />
            </form>
          </Panel>

          <Panel title="Visitor history" subtitle="Record a visitor's departure here; once a departure is recorded it is locked.">
            <RecordsTable
              headers={[
                'Visitor',
                'ID / Passport number',
                'Phone',
                'Visiting',
                'Purpose',
                'Authorisation',
                'Authorised by',
                'Arrival',
                'Departure',
                'Items brought in / remarks',
                'Status',
                'Action',
              ]}
              empty="No visitors have been registered."
              rows={visitorHistory.map((record) => {
                const departureKey = `departure-${record.id}`;
                const prompt =
                  departurePrompt && departurePrompt.id === record.id ? departurePrompt : null;
                return [
                  asText(record.data?.fullName) || record.title || '—',
                  asText(record.data?.idNumber) || '—',
                  asText(record.data?.phone) || '—',
                  asText(record.data?.visiting) || '—',
                  asText(record.data?.purpose) || '—',
                  <StatusPill key="auth" status={asText(record.data?.authorisation) || '—'} />,
                  asText(record.data?.authorisedBy) || '—',
                  formatDate(record.data?.arrival || record.occurredAt),
                  record.data?.departure ? formatDate(record.data.departure) : '—',
                  asText(record.data?.remarks) || '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                  isCheckedOut(record) ? (
                    <span key="departed" className="text-xs font-medium text-muted-foreground">
                      Departure recorded
                    </span>
                  ) : prompt ? (
                    <form
                      key="departure-form"
                      className="space-y-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void recordDeparture(record, prompt.value);
                      }}
                    >
                      <input
                        type="datetime-local"
                        aria-label="Departure time"
                        className={inputClass}
                        value={prompt.value}
                        required
                        onChange={(event) =>
                          setDeparturePrompt({ id: record.id, value: event.target.value })
                        }
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="submit"
                          className={primaryButton}
                          disabled={Boolean(busy[departureKey])}
                        >
                          {busy[departureKey] ? 'Saving…' : 'Save departure'}
                        </button>
                        <button
                          type="button"
                          className={secondaryButton}
                          onClick={() => setDeparturePrompt(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      key="departure"
                      type="button"
                      className={secondaryButton}
                      disabled={Boolean(busy[departureKey])}
                      onClick={() => setDeparturePrompt({ id: record.id, value: nowLocal() })}
                    >
                      {busy[departureKey] ? 'Saving…' : 'Record departure'}
                    </button>
                  ),
                ];
              })}
            />
            {visitorHistory.some((record) => busy[`visitor-${record.id}`] && errors[`visitor-${record.id}`]) && (
              <Feedback
                error={visitorHistory
                  .map((record) => errors[`visitor-${record.id}`])
                  .find((message) => Boolean(message))}
              />
            )}
            {visitorHistory.some(
              (record) => errors[`departure-${record.id}`] || notices[`departure-${record.id}`],
            ) && (
              <Feedback
                error={visitorHistory
                  .map((record) => errors[`departure-${record.id}`])
                  .find((message) => Boolean(message))}
                notice={visitorHistory
                  .map((record) => notices[`departure-${record.id}`])
                  .find((message) => Boolean(message))}
              />
            )}
          </Panel>
        </div>
      )}

      {active === 'Room Inspection' && (
        <div className="space-y-5">
          <Panel
            title="Room inspection"
            subtitle="Inspect each room against the full checklist."
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitInspection();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Room">
                  <select
                    className={inputClass}
                    value={inspection.room}
                    onChange={(event) => setInspection((prev) => ({ ...prev, room: event.target.value }))}
                  >
                    {roomOptions.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Overall result">
                  <select
                    className={inputClass}
                    value={inspectionResult}
                    disabled={inspectionForced}
                    onChange={(event) =>
                      setInspection((prev) => ({ ...prev, overall: event.target.value }))
                    }
                  >
                    {SECURITY.inspectionResults.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="mt-4 rounded-xl border border-border">
                <p className="border-b border-border bg-surface-subtle px-3 py-2 text-xs font-semibold text-foreground">
                  Checklist
                </p>
                <div className="divide-y divide-border">
                  {SECURITY.inspectionItems.map((item) => (
                    <div
                      key={item}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                    >
                      <span className="text-xs text-foreground">{item}</span>
                      <select
                        aria-label={item}
                        className={`${inputClass} w-auto min-w-40`}
                        value={asText(inspection.checklist[item])}
                        onChange={(event) =>
                          setInspection((prev) => ({
                            ...prev,
                            checklist: { ...prev.checklist, [item]: event.target.value },
                          }))
                        }
                      >
                        {SECURITY.inspectionResults.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field label="Unpleasant odour?">
                  <select
                    className={inputClass}
                    value={inspection.odour}
                    onChange={(event) => setInspection((prev) => ({ ...prev, odour: event.target.value }))}
                  >
                    <option>No</option>
                    <option>Yes</option>
                  </select>
                </Field>
                <Field label="Maintenance issue?">
                  <select
                    className={inputClass}
                    value={inspection.maintenance}
                    onChange={(event) =>
                      setInspection((prev) => ({ ...prev, maintenance: event.target.value }))
                    }
                  >
                    <option>No</option>
                    <option>Yes</option>
                  </select>
                </Field>
                <Field label="Deficiencies" full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={inspection.deficiencies}
                    onChange={(event) =>
                      setInspection((prev) => ({ ...prev, deficiencies: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Photo evidence note (optional)">
                  <textarea
                    className={inputClass}
                    rows={2}
                    placeholder="Where photo evidence is stored, if available."
                    value={inspection.photoNote}
                    onChange={(event) =>
                      setInspection((prev) => ({ ...prev, photoNote: event.target.value }))
                    }
                  />
                </Field>
              </div>

              {inspectionForced && (
                <p className="mt-3 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
                  Overall result is forced to Unsatisfactory because a checklist item failed or
                  odour / maintenance was marked Yes.
                </p>
              )}

              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.inspection)}>
                  {busy.inspection ? 'Saving…' : 'Save inspection'}
                </button>
              </div>
              <Feedback error={errors.inspection} notice={notices.inspection} />
            </form>
          </Panel>

          <Panel
            title="Room inspection history"
            subtitle="Separation of duties: the inspecting officer cannot verify their own inspection. Only management may mark it completed and verified."
          >
            <RecordsTable
              headers={[
                'Room',
                'Inspected',
                'Overall result',
                'Deficiencies',
                'Odour',
                'Maintenance',
                'Status',
                'Action',
              ]}
              empty="No room inspections have been recorded."
              rows={inspectionHistory.map((record) => {
                const key = `verify-${record.id}`;
                return [
                  asText(record.data?.room) || '—',
                  formatDate(record.occurredAt),
                  <StatusPill
                    key="result"
                    status={asText(record.data?.overallResult) || '—'}
                  />,
                  asText(record.data?.deficiencies) || '—',
                  asText(record.data?.odour) || '—',
                  asText(record.data?.maintenance) || '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                  isVerified(record) ? (
                    'Verified'
                  ) : isManagement ? (
                    <button
                      key="verify"
                      type="button"
                      className={secondaryButton}
                      disabled={Boolean(busy[key])}
                      onClick={() =>
                        void runAction(record, 'verify', key, 'Inspection marked completed & verified.')
                      }
                    >
                      {busy[key] ? 'Verifying…' : 'Mark completed & verify'}
                    </button>
                  ) : (
                    'Management only'
                  ),
                ];
              })}
            />
            {inspectionHistory.some((record) => errors[`verify-${record.id}`]) && (
              <Feedback
                error={inspectionHistory
                  .map((record) => errors[`verify-${record.id}`])
                  .find((message) => Boolean(message))}
              />
            )}
          </Panel>
        </div>
      )}

      {active === 'Security Patrols' && (
        <div className="space-y-5">
          <Panel title="Security patrol" subtitle="Log each patrol with its location and condition.">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitPatrol();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Officer">
                  <input
                    className={inputClass}
                    value={patrol.officer}
                    onChange={(event) => setPatrol((prev) => ({ ...prev, officer: event.target.value }))}
                  />
                </Field>
                <Field label="Location">
                  <select
                    className={inputClass}
                    value={patrol.location}
                    onChange={(event) => setPatrol((prev) => ({ ...prev, location: event.target.value }))}
                  >
                    {SECURITY.patrolLocations.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Date and time" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={patrol.dateTime}
                    required
                    onChange={(event) => setPatrol((prev) => ({ ...prev, dateTime: event.target.value }))}
                  />
                </Field>
                <Field label="Condition">
                  <select
                    className={inputClass}
                    value={patrol.condition}
                    onChange={(event) => setPatrol((prev) => ({ ...prev, condition: event.target.value }))}
                  >
                    {SECURITY.patrolConditions.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Observations" full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={patrol.observations}
                    onChange={(event) =>
                      setPatrol((prev) => ({ ...prev, observations: event.target.value }))
                    }
                  />
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.patrol)}>
                  {busy.patrol ? 'Logging…' : 'Log patrol'}
                </button>
              </div>
              <Feedback error={errors.patrol} notice={notices.patrol} />
            </form>
          </Panel>

          <Panel title="Patrol history" subtitle="All recorded security patrols.">
            <RecordsTable
              headers={['Officer', 'Location', 'Date and time', 'Condition', 'Observations', 'Status']}
              empty="No patrols have been logged."
              rows={patrolHistory.map((record) => [
                asText(record.data?.officer) || '—',
                asText(record.data?.location) || '—',
                formatDate(record.data?.dateTime || record.occurredAt),
                <StatusPill key="condition" status={asText(record.data?.condition) || '—'} />,
                asText(record.data?.observations) || '—',
                <StatusPill key="status" status={record.status || '—'} />,
              ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Incident Reports' && (
        <div className="space-y-5">
          <Panel title="Incident report" subtitle="Record incidents separately from shift reports.">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitIncident();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Reporting officer" required>
                  <input
                    className={inputClass}
                    value={incident.officer}
                    required
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, officer: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Date and time" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={incident.dateTime}
                    required
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, dateTime: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Category">
                  <select
                    className={inputClass}
                    value={incident.category}
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, category: event.target.value }))
                    }
                  >
                    {SECURITY.incidentCategories.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Severity">
                  <select
                    className={inputClass}
                    value={incident.severity}
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, severity: event.target.value }))
                    }
                  >
                    {SECURITY.incidentSeverities.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Location">
                  <input
                    className={inputClass}
                    value={incident.location}
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, location: event.target.value }))
                    }
                  />
                </Field>
                <Field label="People involved">
                  <input
                    className={inputClass}
                    value={incident.people}
                    onChange={(event) => setIncident((prev) => ({ ...prev, people: event.target.value }))}
                  />
                </Field>
                <Field label="Description" required full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={incident.description}
                    required
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, description: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Immediate action" required full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={incident.immediateAction}
                    required
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, immediateAction: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Person notified">
                  <input
                    className={inputClass}
                    value={incident.notified}
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, notified: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Time reported">
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={incident.timeReported}
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, timeReported: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Further action" full>
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={incident.furtherAction}
                    onChange={(event) =>
                      setIncident((prev) => ({ ...prev, furtherAction: event.target.value }))
                    }
                  />
                </Field>
              </div>

              <div className="mt-4 rounded-xl border border-destructive/20 bg-destructive/5 p-3">
                <p className="text-xs font-semibold text-foreground">Escalation rules</p>
                <ul className="mt-1 space-y-1 text-xs leading-relaxed text-muted-foreground">
                  {ESCALATION_RULES.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </div>

              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.incident)}>
                  {busy.incident ? 'Submitting…' : 'Submit incident report'}
                </button>
              </div>
              <Feedback error={errors.incident} notice={notices.incident} />
            </form>
          </Panel>

          <Panel title="Incident history" subtitle="Open incidents remain on the action register until resolved.">
            <RecordsTable
              headers={[
                'Reported',
                'Officer',
                'Category',
                'Severity',
                'Location',
                'Description',
                'Immediate action',
                'Person notified',
                'Time reported',
                'Further action',
                'Status',
                'Action',
              ]}
              empty="No incidents have been reported."
              rows={incidentHistory.map((record) => {
                const key = `resolve-${record.id}`;
                return [
                  formatDate(record.data?.dateTime || record.occurredAt),
                  asText(record.data?.officer) || '—',
                  asText(record.data?.category) || '—',
                  <StatusPill key="severity" status={asText(record.data?.severity) || '—'} />,
                  asText(record.data?.location) || '—',
                  asText(record.data?.description) || '—',
                  asText(record.data?.immediateAction) || '—',
                  asText(record.data?.notified) || '—',
                  record.data?.timeReported ? formatDate(record.data.timeReported) : '—',
                  asText(record.data?.furtherAction) || '—',
                  <StatusPill key="status" status={record.status || '—'} />,
                  isResolved(record) ? (
                    'Resolved'
                  ) : (
                    <button
                      key="resolve"
                      type="button"
                      className={secondaryButton}
                      disabled={Boolean(busy[key])}
                      onClick={() => void runAction(record, 'resolve', key, 'Incident resolved.')}
                    >
                      {busy[key] ? 'Resolving…' : 'Resolve'}
                    </button>
                  ),
                ];
              })}
            />
            {incidentHistory.some((record) => errors[`resolve-${record.id}`]) && (
              <Feedback
                error={incidentHistory
                  .map((record) => errors[`resolve-${record.id}`])
                  .find((message) => Boolean(message))}
              />
            )}
          </Panel>
        </div>
      )}

      {active === 'Shift Handover' && (
        <div className="space-y-5">
          <Panel title="Shift handover" subtitle="Record outstanding visitors, incidents, concerns and maintenance.">
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void submitHandover();
              }}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Outgoing officer" required>
                  <input
                    className={inputClass}
                    value={handover.outgoing}
                    required
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, outgoing: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Incoming officer" required>
                  <input
                    className={inputClass}
                    value={handover.incoming}
                    required
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, incoming: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Date and time" required>
                  <input
                    type="datetime-local"
                    className={inputClass}
                    value={handover.dateTime}
                    required
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, dateTime: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Outstanding visitors">
                  <textarea
                    className={inputClass}
                    rows={2}
                    value={handover.visitors}
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, visitors: event.target.value }))
                    }
                  />
                </Field>
                <Field
                  label="Outstanding incidents / concerns / maintenance"
                  required
                  full
                >
                  <textarea
                    className={inputClass}
                    rows={3}
                    value={handover.concerns}
                    required
                    onChange={(event) =>
                      setHandover((prev) => ({ ...prev, concerns: event.target.value }))
                    }
                  />
                </Field>
                <Field label="Outgoing acknowledgement">
                  <select
                    className={inputClass}
                    value={handover.outgoingAcknowledgement}
                    onChange={(event) =>
                      setHandover((prev) => ({
                        ...prev,
                        outgoingAcknowledgement: event.target.value,
                      }))
                    }
                  >
                    {SECURITY.acknowledgements.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Incoming acknowledgement">
                  <select
                    className={inputClass}
                    value={handover.incomingAcknowledgement}
                    onChange={(event) =>
                      setHandover((prev) => ({
                        ...prev,
                        incomingAcknowledgement: event.target.value,
                      }))
                    }
                  >
                    {SECURITY.acknowledgements.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button type="submit" className={primaryButton} disabled={Boolean(busy.handover)}>
                  {busy.handover ? 'Submitting…' : 'Submit handover'}
                </button>
              </div>
              <Feedback error={errors.handover} notice={notices.handover} />
            </form>
          </Panel>

          <Panel title="Handover history" subtitle="All recorded shift handovers.">
            <RecordsTable
              headers={[
                'Date and time',
                'Outgoing',
                'Incoming',
                'Outstanding visitors',
                'Outstanding incidents / concerns / maintenance',
                'Outgoing acknowledgement',
                'Incoming acknowledgement',
                'Status',
              ]}
              empty="No shift handovers have been recorded."
              rows={handoverHistory.map((record) => [
                formatDate(record.data?.dateTime || record.occurredAt),
                asText(record.data?.outgoing) || '—',
                asText(record.data?.incoming) || '—',
                asText(record.data?.visitors) || '—',
                asText(record.data?.concerns) || '—',
                <StatusPill
                  key="outgoing"
                  status={asText(record.data?.outgoingAcknowledgement) || '—'}
                />,
                <StatusPill
                  key="incoming"
                  status={asText(record.data?.incomingAcknowledgement) || '—'}
                />,
                <StatusPill key="status" status={record.status || '—'} />,
              ])}
            />
          </Panel>
        </div>
      )}

      {active === 'Management Reports' && isManagement && (
        <div className="space-y-5">
          <Panel
            title="Management Reports"
            subtitle="Select a reporting period, review indicators and capture the Director's conclusions."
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
                <button
                  type="button"
                  className={primaryButton}
                  onClick={() => setApplied({ from, to })}
                >
                  Apply
                </button>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Reporting period: {applied.from || 'start'} to {applied.to || 'today'}.
            </p>
          </Panel>

          <Panel title="Performance indicators" subtitle="Calculated from records in the selected period.">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label="Rooms inspected" value={periodStats.rooms} />
              <StatCard label="Open room deficiencies" value={periodStats.deficiencies} />
              <StatCard label="Visitors" value={periodStats.visitors} />
              <StatCard label="Patrols" value={periodStats.patrols} />
              <StatCard label="Incidents" value={periodStats.incidents} />
              <StatCard label="Critical incidents open" value={periodStats.criticalOpen} />
              <StatCard label="Open actions" value={periodStats.actions} />
              <StatCard label="Shift reports" value={periodStats.shifts} />
            </div>
          </Panel>

          <Panel title="Management action register" subtitle="Records still requiring management attention.">
            <RecordsTable
              headers={['Date', 'Record', 'Title', 'Detail', 'Status', 'Action']}
              empty="No open actions in the selected period."
              rows={filteredRecords
                .filter(needsAction)
                .map((record) => {
                  const key = `register-${record.id}`;
                  const detail =
                    asText(record.data?.deficiencies) ||
                    asText(record.data?.description) ||
                    asText(record.data?.observations) ||
                    asText(record.data?.concerns) ||
                    asText(record.data?.securityStatus) ||
                    asText(record.data?.condition) ||
                    asText(record.data?.authorisation) ||
                    '—';
                  const actionNode = (() => {
                    if (record.recordType === RECORD_TYPE.ROOM_INSPECTION && !isVerified(record)) {
                      return (
                        <button
                          key="verify"
                          type="button"
                          className={secondaryButton}
                          disabled={Boolean(busy[key])}
                          onClick={() =>
                            void runAction(
                              record,
                              'verify',
                              key,
                              'Inspection marked completed & verified.',
                            )
                          }
                        >
                          {busy[key] ? 'Verifying…' : 'Mark completed & verify'}
                        </button>
                      );
                    }
                    if (record.recordType === RECORD_TYPE.INCIDENT && !isResolved(record)) {
                      return (
                        <button
                          key="resolve"
                          type="button"
                          className={secondaryButton}
                          disabled={Boolean(busy[key])}
                          onClick={() =>
                            void runAction(record, 'resolve', key, 'Incident resolved.')
                          }
                        >
                          {busy[key] ? 'Resolving…' : 'Resolve'}
                        </button>
                      );
                    }
                    if (canCheckOut(record)) {
                      return (
                        <button
                          key="checkout"
                          type="button"
                          className={secondaryButton}
                          disabled={Boolean(busy[key])}
                          onClick={() =>
                            void runAction(record, 'check-out', key, 'Visitor checked out.')
                          }
                        >
                          {busy[key] ? 'Checking out…' : 'Check out'}
                        </button>
                      );
                    }
                    return '—';
                  })();
                  return [
                    formatDate(record.occurredAt),
                    record.recordType,
                    record.title || '—',
                    detail,
                    <StatusPill key="status" status={record.status || '—'} />,
                    actionNode,
                  ];
                })}
            />
            {filteredRecords.some((record) => errors[`register-${record.id}`]) && (
              <Feedback
                error={filteredRecords
                  .map((record) => errors[`register-${record.id}`])
                  .find((message) => Boolean(message))}
              />
            )}
          </Panel>

          <div className="grid gap-5 lg:grid-cols-2">
            <Panel title="Director's review notes" subtitle="Saved with the selected review period.">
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

            <Panel title="Saved management reports" subtitle="Reports submitted for the security domain.">
              {reports.length === 0 ? (
                <EmptyState>No management reports have been saved.</EmptyState>
              ) : (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {reports.slice(0, 8).map((report) => (
                    <li key={report.id} className="px-3 py-2">
                      <p className="text-xs font-medium text-foreground">
                        {report.reportType} · {formatDate(report.createdAt)}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {report.periodStart || '—'} to {report.periodEnd || '—'}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-xs text-foreground">
                        {asText(report.notes) || report.summary}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
