'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Download,
  FileText,
  KeyRound,
  Link2,
  Loader2,
  MinusCircle,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Unlink,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import StaffRegistrationWizard from './StaffRegistrationWizard';

export interface StaffDirectoryProps {
  token: string | null;
  apiUrl: string;
  /** true for SUPER_ADMIN / FACILITY_ADMIN — may manage staff (register + update) */
  canRegister?: boolean;
  /** opens the registration wizard */
  onRegister: () => void;
  /** bump to reload the list */
  refreshKey?: number;
}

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

const EMPLOYMENT_STATUS_OPTIONS = ['Active', 'On Leave', 'Suspended', 'Resigned', 'Terminated'];

/** System access roles (UserRole). Sent to the API as the raw enum string. */
const USER_ROLE_OPTIONS: Array<[string, string]> = [
  ['SUPER_ADMIN', 'Super admin'],
  ['DIRECTOR', 'Director'],
  ['FACILITY_ADMIN', 'Facility admin'],
  ['MEDICAL_DIRECTOR', 'Medical director'],
  ['DOCTOR_PSYCHIATRIST', 'Doctor / Psychiatrist'],
  ['NURSE', 'Nurse'],
  ['COUNSELLOR', 'Counsellor'],
  ['PHARMACIST', 'Pharmacist'],
  ['ADMISSIONS_FRONT_DESK', 'Admissions / Front desk'],
  ['FINANCE_BILLING', 'Finance / Billing'],
  ['INVENTORY_STORE', 'Inventory / Store'],
  ['MANAGEMENT_EXECUTIVE', 'Management executive'],
  ['DIGITAL_MARKETER', 'Digital marketer'],
  ['JANITOR', 'Janitor'],
  ['SECURITY_OFFICER', 'Security officer'],
  ['CHEF', 'Chef'],
];

const CHECKLIST_ORDER = [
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

const QUALIFICATION_LABELS: Array<[keyof QualificationValues, string]> = [
  ['academicLevel', 'Highest academic qualification'],
  ['course', 'Course / qualification'],
  ['institution', 'Institution'],
  ['yearCompleted', 'Year completed'],
  ['professionalQualification', 'Professional qualification'],
  ['professionalBody', 'Professional body'],
  ['registrationNumber', 'Registration number'],
  ['licenceNumber', 'Practising licence number'],
  ['licenceExpiry', 'Licence expiry date'],
  ['membership', 'Professional membership'],
  ['experience', 'Years of experience'],
  ['previousEmployer', 'Previous employer'],
  ['previousPosition', 'Previous position'],
];

interface QualificationValues {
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

type ProfileModalState = {
  summary: any;
  record: any | null;
  loading: boolean;
  error: string | null;
};

/**
 * A one-time password for a staff account. Unambiguous characters only - no
 * O/0, I/l/1 - so it can be read off a message and typed without guessing
 * which glyph is meant. Random, so an administrator never picks something
 * short or reused.
 */
const generatePassword = (length = 14): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const values = new Uint32Array(length);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join('');
};

const text = (value: any): string =>
  value === undefined || value === null ? '' : String(value).trim();

const pick = (row: any, ...keys: string[]): string => {
  for (const key of keys) {
    const value = text(row?.[key]);
    if (value) return value;
  }
  return '';
};

const formatDate = (value: any): string => {
  const raw = text(value);
  if (!raw) return '';
  const date = new Date(raw);
  return Number.isNaN(date.getTime())
    ? raw
    : date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const money = (value: any): string => {
  const raw = text(value);
  if (!raw) return '';
  const amount = Number(raw);
  return Number.isNaN(amount)
    ? raw
    : `KES ${amount.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const statusTone = (status: string): string => {
  const value = text(status).toLowerCase();
  if (value === 'active' || value === 'verified') return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
  if (value === 'on leave' || value === 'suspended' || value === 'pending' || value === 'partially verified')
    return 'bg-amber-500/10 text-amber-700 dark:text-amber-300';
  return 'bg-surface-subtle text-muted-foreground';
};

/** Licence / document alerts: anything expiring within 90 days (or already expired). */
const isExpiringSoon = (value: any): boolean => {
  const raw = text(value);
  if (!raw) return false;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return false;
  const days = Math.floor((date.getTime() - Date.now()) / 86400000);
  return days <= 90;
};

async function errorMessage(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  return body?.message || fallback;
}

const accountInputClass =
  'w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20';

/* ------------------------------------------------------------------ */
/* Profile building blocks                                             */
/* ------------------------------------------------------------------ */

function DetailRow({ label, value }: { label: string; value: any }) {
  const raw = text(value);
  if (!raw) return null;
  const display = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? formatDate(raw) : raw;
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/60 py-2 last:border-0">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span className="text-right text-xs font-medium text-foreground">{display}</span>
    </div>
  );
}

function ProfileGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-card">
      <h3 className="mb-2 font-serif text-sm font-bold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

function EmptyLine({ children }: { children: React.ReactNode }) {
  return <p className="py-1 text-[11px] text-muted-foreground">{children}</p>;
}

/* ------------------------------------------------------------------ */
/* Directory                                                           */
/* ------------------------------------------------------------------ */

export default function StaffDirectory({
  token,
  apiUrl,
  canRegister = false,
  onRegister,
  refreshKey = 0,
}: StaffDirectoryProps) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [status, setStatus] = useState('');
  const [profile, setProfile] = useState<ProfileModalState | null>(null);
  const [editing, setEditing] = useState(false);

  const authHeaders = useMemo(() => ({ Authorization: `Bearer ${token || ''}` }), [token]);

  const fetchList = useCallback(async () => {
    if (!token) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (department) params.set('department', department);
      if (status) params.set('status', status);
      const query = params.toString();
      const res = await fetch(`${apiUrl}/staff-registrations${query ? `?${query}` : ''}`, {
        headers: authHeaders,
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'Could not load the staff directory.'));
      const data = await res.json();
      setRows(Array.isArray(data) ? data : []);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load the staff directory.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, authHeaders, department, search, status, token]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchList();
    }, search ? 350 : 0);
    return () => clearTimeout(timer);
  }, [fetchList, refreshKey]);

  const counts = useMemo(() => {
    const active = rows.filter((row) => text(row?.employment?.employmentStatus) === 'Active').length;
    const pending = rows.filter((row) => {
      const verificationStatus = text(row?.verification?.status);
      return !verificationStatus || verificationStatus === 'Pending';
    }).length;
    const expiring = rows.filter((row) =>
      (Array.isArray(row?.documents) ? row.documents : []).some((doc: any) => isExpiringSoon(doc?.expiryDate)),
    ).length;
    return { total: rows.length, active, pending, expiring };
  }, [rows]);

  const openProfile = useCallback(
    async (row: any) => {
      const id = text(row?.id);
      setProfile({ summary: row, record: null, loading: true, error: null });
      if (!token || !id) {
        setProfile({ summary: row, record: null, loading: false, error: 'Could not load the personnel file.' });
        return;
      }
      try {
        const res = await fetch(`${apiUrl}/staff-registrations/${id}`, { headers: authHeaders });
        if (!res.ok) throw new Error(await errorMessage(res, 'Could not load the personnel file.'));
        const record = await res.json();
        setProfile({ summary: row, record, loading: false, error: null });
      } catch (err: any) {
        setProfile({
          summary: row,
          record: null,
          loading: false,
          error: err?.message || 'Could not load the personnel file.',
        });
      }
    },
    [apiUrl, authHeaders, token],
  );

  /**
   * Reloads the open personnel file without the loading flash, so panels that
   * just acted (wizard save, system account) stay mounted and their success
   * messages remain visible.
   */
  const refreshProfile = useCallback(
    async (id: string) => {
      if (!token || !id) return;
      try {
        const res = await fetch(`${apiUrl}/staff-registrations/${id}`, { headers: authHeaders });
        if (!res.ok) return;
        const record = await res.json();
        setProfile((current) => (current ? { ...current, record, error: null } : current));
      } catch {
        /* keep the record currently on screen */
      }
    },
    [apiUrl, authHeaders, token],
  );

  const statCard = (label: string, value: number, caption: string) => (
    <div className="rounded-2xl border border-border bg-surface-subtle p-4">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold text-foreground">{Number(value) || 0}</p>
      <p className="mt-0.5 text-[10px] text-primary">{caption}</p>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Human resources</p>
            <h1 className="mt-1 font-serif text-2xl font-bold text-foreground">Staff Management</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              Manage employee records, qualifications, documents and employment status.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchList()}
              disabled={loading}
              className="flex items-center gap-1.5 rounded-xl border border-border px-3 py-2.5 text-xs font-semibold text-muted-foreground transition hover:bg-surface-subtle hover:text-foreground disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canRegister && (
              <button
                type="button"
                onClick={onRegister}
                className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground shadow-xs transition hover:bg-primary-hover"
              >
                <UserPlus className="h-4 w-4" />
                Register new staff member
              </button>
            )}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {statCard('Total staff records', counts.total, 'All employee profiles')}
          {statCard('Active employees', counts.active, 'Currently active')}
          {statCard('Pending verification', counts.pending, 'Require administrator review')}
          {statCard('Documents expiring', counts.expiring, 'Licence / document alerts')}
        </div>
      </div>

      {/* Directory */}
      <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-serif text-base font-bold text-foreground">Employee directory</h2>
            <p className="mt-1 text-xs text-muted-foreground">Search and view employee profiles</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search name, staff ID or role..."
                className="w-full rounded-xl border border-border bg-surface-subtle py-2 pl-9 pr-3 text-xs text-foreground outline-none transition focus:border-primary sm:w-72"
              />
            </div>
            <select
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              className="rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground outline-none transition focus:border-primary"
            >
              <option value="">All departments</option>
              {DEPARTMENT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground outline-none transition focus:border-primary"
            >
              <option value="">All statuses</option>
              {EMPLOYMENT_STATUS_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-xs text-destructive">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-4 overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead className="border-b border-border bg-surface-subtle text-[10px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Employee</th>
                <th className="px-4 py-3 font-semibold">Staff ID</th>
                <th className="px-4 py-3 font-semibold">Department / Role</th>
                <th className="px-4 py-3 font-semibold">Employment type</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Profile</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => {
                const personal = row?.personal ?? {};
                const employment = row?.employment ?? {};
                const subLine = [text(personal.email), text(personal.phone)].filter(Boolean).join(' · ');
                const employmentStatus = text(employment.employmentStatus);
                return (
                  <tr key={text(row?.id) || text(row?.staffNumber)} className="hover:bg-surface-subtle/60">
                    <td className="px-4 py-3">
                      <p className="font-bold text-foreground">{text(row?.name) || '—'}</p>
                      <p className="text-[11px] text-muted-foreground">{subLine || 'Employee record'}</p>
                    </td>
                    <td className="px-4 py-3 text-foreground">{text(row?.staffNumber) || '—'}</td>
                    <td className="px-4 py-3">
                      <p className="text-foreground">{text(employment.jobTitle) || '—'}</p>
                      <p className="text-[11px] text-muted-foreground">{text(employment.department) || '—'}</p>
                    </td>
                    <td className="px-4 py-3 text-foreground">{text(employment.employmentType) || '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                          employmentStatus ? statusTone(employmentStatus) : 'bg-surface-subtle text-muted-foreground'
                        }`}
                      >
                        {employmentStatus || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void openProfile(row)}
                        className="rounded-xl border border-border bg-surface px-3 py-1.5 text-[11px] font-semibold text-primary transition hover:bg-primary-soft"
                      >
                        View profile
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    {loading
                      ? 'Loading staff records…'
                      : counts.total > 0
                        ? 'No staff records match your search or filters.'
                        : 'No staff registered yet. Use "Register new staff member" to add someone.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Personnel file */}
      {profile && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
          <div className="my-6 w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-card shadow-card">
            <div className="flex items-start justify-between gap-4 border-b border-border bg-surface p-5">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">Personnel file</p>
                <h2 className="mt-1 font-serif text-xl font-bold text-foreground">
                  {text(profile.record?.name) || text(profile.summary?.name) || 'Staff profile'}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Digital personnel file ·{' '}
                  {text(profile.record?.staffNumber) || text(profile.summary?.staffNumber) || '—'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canRegister && profile.record && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-primary transition hover:bg-primary-soft"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Update details
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProfile(null)}
                  title="Close"
                  className="rounded-xl border border-border bg-card p-2 text-muted-foreground transition hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5">
              {profile.loading && (
                <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  Loading personnel file…
                </div>
              )}

              {!profile.loading && profile.error && (
                <div className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-xs text-destructive">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{profile.error}</span>
                </div>
              )}

              {!profile.loading && !profile.error && profile.record && (
                <ProfileBody
                  record={profile.record}
                  token={token}
                  apiUrl={apiUrl}
                  onChanged={() => {
                    void refreshProfile(text(profile.record?.id));
                    void fetchList();
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Update details — the registration wizard in edit mode */}
      {profile && editing && profile.record && (
        <StaffRegistrationWizard
          token={token}
          apiUrl={apiUrl}
          record={profile.record}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            void refreshProfile(text(saved?.id) || text(profile.record?.id));
            void fetchList();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Personnel file body                                                 */
/* ------------------------------------------------------------------ */

function ProfileBody({
  record,
  token,
  apiUrl,
  onChanged,
}: {
  record: any;
  token: string | null;
  apiUrl: string;
  onChanged: () => void;
}) {
  const personal = record?.personal ?? {};
  const employment = record?.employment ?? {};
  const statutory = record?.statutory ?? {};
  const emergency = record?.emergencyContact ?? {};
  const kin = record?.nextOfKin ?? {};
  const qualifications: any[] = Array.isArray(record?.qualifications) ? record.qualifications : [];
  const documents: any[] = Array.isArray(record?.documentUrls) ? record.documentUrls : [];
  const verification = record?.verification ?? null;
  const checklist: Record<string, boolean> = verification?.checklist ?? {};
  const accountLinked = Boolean(record?.accountLinked ?? record?.userId);
  const checklistKeys = [
    ...CHECKLIST_ORDER.filter((item) => item in checklist),
    ...Object.keys(checklist).filter((item) => !CHECKLIST_ORDER.includes(item)),
  ];

  return (
    <>
      {/* Photo + account state */}
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-surface-subtle p-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-primary-soft text-primary">
          {text(record?.photoUrl) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={record.photoUrl} alt="Staff photograph" className="h-full w-full object-cover" />
          ) : (
            <Users className="h-7 w-7" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-foreground">{text(record?.name) || '—'}</p>
          <p className="text-[11px] text-muted-foreground">
            {[text(employment.jobTitle), text(employment.department)].filter(Boolean).join(' · ') || 'Employee record'}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                accountLinked
                  ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
              }`}
            >
              <Link2 className="h-3 w-3" />
              {accountLinked ? 'System account linked' : 'System account not linked'}
            </span>
            {text(employment.employmentStatus) && (
              <span
                className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${statusTone(
                  employment.employmentStatus,
                )}`}
              >
                {employment.employmentStatus}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-xl border border-primary/20 bg-primary-soft/60 p-3 text-xs text-foreground/80">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <div>
          System login: not activated by profile creation. Saving a profile does not create a login — access is granted
          separately through the System account panel below.
        </div>
      </div>

      <SystemAccountPanel record={record} token={token} apiUrl={apiUrl} onChanged={onChanged} />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ProfileGroup title="Personal information">
          <DetailRow label="First name" value={personal.firstName} />
          <DetailRow label="Middle name" value={personal.middleName} />
          <DetailRow label="Surname" value={personal.surname} />
          <DetailRow label="Preferred name" value={personal.preferredName} />
          <DetailRow label="Date of birth" value={personal.dateOfBirth} />
          <DetailRow label="Gender" value={personal.gender} />
          <DetailRow label="Nationality" value={personal.nationality} />
          <DetailRow label="National ID / Passport number" value={personal.idNumber} />
          <DetailRow label="Phone number" value={personal.phone} />
          <DetailRow label="Alternative phone" value={personal.altPhone} />
          <DetailRow label="Email address" value={personal.email} />
          <DetailRow label="Marital status" value={personal.maritalStatus} />
          <DetailRow label="Residential address" value={personal.address} />
          <DetailRow label="County" value={personal.county} />
        </ProfileGroup>

        <ProfileGroup title="Employment information">
          <DetailRow label="Employee number" value={employment.employeeNumber} />
          <DetailRow label="Job title" value={employment.jobTitle} />
          <DetailRow label="Department" value={employment.department} />
          <DetailRow label="Employment type" value={employment.employmentType} />
          <DetailRow label="Employment start date" value={employment.startDate} />
          <DetailRow label="Probation period (months)" value={employment.probationPeriodMonths} />
          <DetailRow label="Probation end date" value={employment.probationEnd} />
          <DetailRow label="Contract start date" value={employment.contractStart} />
          <DetailRow label="Contract expiry date" value={employment.contractEnd} />
          <DetailRow label="Reporting manager" value={employment.reportingManager} />
          <DetailRow label="Work station" value={employment.workStation} />
          <DetailRow label="Employment status" value={employment.employmentStatus} />
          <DetailRow label="Basic salary (KES)" value={money(employment.salary)} />
          <DetailRow label="Allowances (KES)" value={money(employment.allowances)} />
          <DetailRow label="Salary payment method" value={employment.salaryMethod} />
        </ProfileGroup>

        <ProfileGroup title="Statutory and financial information">
          <DetailRow label="KRA PIN" value={statutory.kraPin} />
          <DetailRow label="NSSF number" value={statutory.nssf} />
          <DetailRow label="SHA membership number" value={statutory.sha} />
          <DetailRow label="Bank name" value={statutory.bankName} />
          <DetailRow label="Bank branch" value={statutory.bankBranch} />
          <DetailRow label="Account name" value={statutory.accountName} />
          <DetailRow label="Account number" value={statutory.accountNumber} />
          <DetailRow label="Payment method" value={statutory.paymentMethod} />
          {!compactValues(statutory) && <EmptyLine>No statutory or financial details recorded.</EmptyLine>}
        </ProfileGroup>

        <ProfileGroup title="Emergency contact and next of kin">
          <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-primary">Emergency contact</h4>
          <DetailRow label="Full name" value={emergency.fullName} />
          <DetailRow label="Relationship" value={emergency.relationship} />
          <DetailRow label="Primary phone" value={emergency.phone} />
          <DetailRow label="Alternative phone" value={emergency.altPhone} />
          <DetailRow label="Residential address" value={emergency.address} />
          {!compactValues(emergency) && <EmptyLine>No emergency contact recorded.</EmptyLine>}
          <h4 className="mb-1 mt-4 text-[11px] font-semibold uppercase tracking-wider text-primary">Next of kin</h4>
          <DetailRow label="Full name" value={kin.fullName} />
          <DetailRow label="Relationship" value={kin.relationship} />
          <DetailRow label="Phone number" value={kin.phone} />
          <DetailRow label="Alternative phone" value={kin.altPhone} />
          <DetailRow label="Address" value={kin.address} />
          {!compactValues(kin) && <EmptyLine>No next of kin recorded.</EmptyLine>}
        </ProfileGroup>
      </div>

      <ProfileGroup title="Academic and professional qualifications">
        {qualifications.length ? (
          <div className="space-y-4">
            {qualifications.map((qualification, index) => (
              <div key={index} className="rounded-xl border border-border bg-surface-subtle p-4">
                <h4 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
                  Qualification {index + 1}
                </h4>
                {QUALIFICATION_LABELS.map(([key, label]) => (
                  <DetailRow key={key} label={label} value={qualification?.[key]} />
                ))}
              </div>
            ))}
          </div>
        ) : (
          <EmptyLine>No qualifications recorded.</EmptyLine>
        )}
      </ProfileGroup>

      <ProfileGroup title="Supporting documents">
        {documents.length ? (
          <div className="space-y-2">
            {documents.map((doc, index) => {
              const url = text(doc?.url);
              return (
                <div
                  key={`${text(doc?.fileName)}-${index}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <FileText className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {text(doc?.fileName) || 'Document'}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {[text(doc?.category), formatDate(doc?.uploadedAt) && `Uploaded ${formatDate(doc?.uploadedAt)}`]
                          .filter(Boolean)
                          .join(' · ')}
                        {text(doc?.expiryDate) ? ` · Expires ${formatDate(doc?.expiryDate)}` : ''}
                      </p>
                    </div>
                  </div>
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="flex shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-1.5 text-[11px] font-semibold text-primary transition hover:bg-primary-soft"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyLine>No documents attached.</EmptyLine>
        )}
      </ProfileGroup>

      <ProfileGroup title="Administrative verification & onboarding">
        {checklistKeys.length ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {checklistKeys.map((item) => (
              <div
                key={item}
                className="flex items-start gap-2 rounded-xl border border-border bg-surface-subtle p-2.5"
              >
                {checklist[item] ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <MinusCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                )}
                <span className="text-[11px] text-foreground">{item}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyLine>No verification checklist recorded.</EmptyLine>
        )}
        <div className="mt-3">
          <DetailRow label="Verified by" value={verification?.verifiedBy} />
          <DetailRow label="Verification date" value={verification?.verificationDate} />
          <DetailRow label="Overall verification status" value={verification?.status} />
          <DetailRow label="Verification remarks" value={verification?.remarks} />
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary-soft/60 p-3 text-xs text-foreground/80">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          <div>
            <span className="font-semibold text-foreground">Account security:</span> Do not automatically create or
            activate a login when a staff profile is saved. An authorised administrator must assign a role, permissions
            and activate access separately.
          </div>
        </div>
      </ProfileGroup>
    </>
  );
}

function compactValues(values: Record<string, any>): boolean {
  return Object.values(values ?? {}).some((value) => text(value));
}

/* ------------------------------------------------------------------ */
/* System account — the separate access-activation step                */
/* ------------------------------------------------------------------ */

function SystemAccountPanel({
  record,
  token,
  apiUrl,
  onChanged,
}: {
  record: any;
  token: string | null;
  apiUrl: string;
  onChanged: () => void;
}) {
  const registrationId = text(record?.id);
  const userId = text(record?.userId);
  const accountLinked = Boolean(record?.accountLinked ?? userId);
  const displayName =
    text(record?.name) ||
    [text(record?.personal?.firstName), text(record?.personal?.surname)].filter(Boolean).join(' ') ||
    'this staff member';

  const [accountRow, setAccountRow] = useState<any | null>(null);
  const [roleChoice, setRoleChoice] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** The account list carries the current role; a miss just leaves the picker blank. */
  const loadAccounts = useCallback(async () => {
    if (!accountLinked || !userId) {
      setAccountRow(null);
      return;
    }
    try {
      const res = await fetch(`${apiUrl}/staff/accounts`, {
        headers: { Authorization: `Bearer ${token || ''}` },
      });
      if (!res.ok) return;
      const data = await res.json();
      const rows: any[] = Array.isArray(data) ? data : [];
      setAccountRow(rows.find((row) => text(row?.id) === userId) ?? null);
    } catch {
      setAccountRow(null);
    }
  }, [accountLinked, apiUrl, token, userId]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    const currentRole = text(accountRow?.role);
    if (currentRole) setRoleChoice(currentRole);
  }, [accountRow]);

  /** Keep a role coming from elsewhere visible in the picker. */
  const roleOptions: Array<[string, string]> =
    roleChoice && !USER_ROLE_OPTIONS.some(([value]) => value === roleChoice)
      ? [[roleChoice, roleChoice], ...USER_ROLE_OPTIONS]
      : USER_ROLE_OPTIONS;

  const run = async (
    path: string,
    method: 'POST' | 'PATCH',
    body: Record<string, any>,
    success: string,
    after?: (result: any) => void,
  ) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch(`${apiUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token || ''}` },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(await errorMessage(res, 'The system account could not be updated.'));
      const result = await res.json().catch(() => null);
      setNotice(success);
      setInitialPassword('');
      setNewPassword('');
      void loadAccounts();
      onChanged();
      // The caller cares about what came back - whether credentials reached
      // the staff member, for instance - so it is handed on rather than dropped.
      after?.(result);
    } catch (err: any) {
      setError(err?.message || 'The system account could not be updated.');
    } finally {
      setBusy(false);
    }
  };

  /**
   * A reset that succeeds but is never delivered leaves somebody locked out
   * with no way in, so what the administrator needs to know is whether the
   * credentials arrived and by which channel. A delivery that did not happen
   * is reported as a caution, not as success.
   */
  const reportCredentialDelivery = (result: any, done: string) => {
    const delivery = result?.credentialDelivery;
    if (!delivery) {
      setNotice(done);
      return;
    }
    const delivered: string[] = delivery.delivered ?? [];
    const failed: string[] = delivery.failed ?? [];
    const name = displayName || 'the staff member';

    if (delivered.length && !failed.length) {
      setNotice(`${done} Login details sent to ${name} by ${delivered.join(' and ')}.`);
      return;
    }
    if (delivered.length) {
      setNotice(
        `${done} Login details sent to ${name} by ${delivered.join(' and ')}, but ${failed.join(' and ')} failed.`,
      );
      return;
    }
    setNotice(null);
    setError(
      `The password was changed, but the login details could not be delivered to ${name} by any channel. ` +
        `Pass them to ${name} another way, or try again once their phone number is confirmed.`,
    );
  };

  const createAccount = () => {
    const password = initialPassword.trim();
    if (!roleChoice) {
      setError('Select the system role before creating the account.');
      return;
    }
    if (password.length < 8) {
      setError('The temporary password must be at least 8 characters.');
      return;
    }
    void run(
      `/staff-registrations/${registrationId}/account`,
      'POST',
      { role: roleChoice, initialPassword: password },
      'System account created and linked to this personnel file.',
      (result) =>
        reportCredentialDelivery(result, 'System account created and linked to this personnel file.'),
    );
  };

  const changeRole = () => {
    const role = roleChoice.trim();
    if (!role) {
      setError('Select the system role to apply.');
      return;
    }
    if (
      !window.confirm(
        `Change system role for ${displayName} to ${role}? This changes what they can access immediately.`,
      )
    ) {
      return;
    }
    void run(`/staff/${userId}`, 'PATCH', { role }, `System role changed to ${role}.`);
  };

  const resetPassword = () => {
    const password = newPassword.trim();
    if (password.length < 8) {
      setError('The new temporary password must be at least 8 characters.');
      return;
    }
    void run(
      `/staff/${userId}/reset-password`,
      'POST',
      { newPassword: password },
      'Temporary password reset.',
      (result) => reportCredentialDelivery(result, 'Temporary password reset.'),
    );
  };

  const setStatus = (status: 'ACTIVE' | 'SUSPENDED') => {
    const message =
      status === 'SUSPENDED'
        ? `Suspend the system account for ${displayName}? They will not be able to sign in until the account is reactivated.`
        : `Reactivate the system account for ${displayName}? They will be able to sign in again.`;
    if (!window.confirm(message)) return;
    void run(
      `/staff/${userId}/status`,
      'PATCH',
      { status },
      status === 'SUSPENDED' ? 'System account suspended.' : 'System account reactivated.',
    );
  };

  const unlinkAccount = () => {
    if (
      !window.confirm(
        `Unlink the system account from ${displayName}'s personnel file? The login stays in the user list but is no longer connected to this staff record.`,
      )
    ) {
      return;
    }
    void run(
      `/staff-registrations/${registrationId}/account`,
      'PATCH',
      { unlink: true },
      'System account unlinked from the personnel file.',
    );
  };

  /** null when the account row could not be loaded — both actions stay available then. */
  const activeNow =
    accountRow && typeof accountRow.isActive === 'boolean' ? Boolean(accountRow.isActive) : null;

  return (
    <ProfileGroup title="System account">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold ${
          accountLinked
            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
        }`}
      >
        <Link2 className="h-3 w-3" />
        {accountLinked ? 'System account linked' : 'System account not linked'}
      </span>

      {accountLinked ? (
        <>
          <div className="mt-2">
            <DetailRow label="Linked user ID" value={userId} />
            <DetailRow label="Current role" value={text(accountRow?.role)} />
            <DetailRow label="Account status" value={accountRow ? (accountRow.isActive ? 'Active' : 'Inactive') : ''} />
            {!accountRow && <EmptyLine>Role and status could not be loaded — use the controls below.</EmptyLine>}
          </div>

          {/* Role */}
          <div className="mt-4 rounded-xl border border-border bg-surface-subtle p-4">
            <h4 className="text-xs font-semibold text-foreground">System role</h4>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Changing the role changes what the staff member can access immediately.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block min-w-0">
                <span className="mb-1.5 block text-xs font-semibold text-foreground">Role</span>
                <select
                  value={roleChoice}
                  onChange={(event) => setRoleChoice(event.target.value)}
                  className={accountInputClass}
                >
                  <option value="">Select role</option>
                  {roleOptions.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={changeRole}
                  disabled={busy || !roleChoice || roleChoice === text(accountRow?.role)}
                  className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pencil className="h-3.5 w-3.5" />}
                  Change role
                </button>
              </div>
            </div>
          </div>

          {/* Reset password */}
          <div className="mt-3 rounded-xl border border-border bg-surface-subtle p-4">
            <h4 className="text-xs font-semibold text-foreground">Reset password</h4>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Sets a new temporary password (minimum 8 characters) and texts it to the staff member by SMS and
              WhatsApp. They are asked to change it at their first sign-in.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block min-w-0">
                <span className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">New temporary password</span>
                  <button
                    type="button"
                    onClick={() => setNewPassword(generatePassword())}
                    className="text-[11px] font-semibold text-primary underline transition hover:text-primary-hover"
                  >
                    Generate
                  </button>
                </span>
                <input
                  type="password"
                  value={newPassword}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  onChange={(event) => setNewPassword(event.target.value)}
                  className={accountInputClass}
                />
              </label>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={resetPassword}
                  disabled={busy}
                  className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-surface-subtle hover:text-foreground disabled:opacity-60"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Reset password
                </button>
              </div>
            </div>
          </div>

          {/* Suspend / reactivate / unlink */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {activeNow !== false && (
              <button
                type="button"
                onClick={() => setStatus('SUSPENDED')}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs font-semibold text-destructive transition hover:border-destructive/60 disabled:opacity-60"
              >
                <Ban className="h-3.5 w-3.5" />
                Suspend account
              </button>
            )}
            {activeNow !== true && (
              <button
                type="button"
                onClick={() => setStatus('ACTIVE')}
                disabled={busy}
                className="flex items-center gap-1.5 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-surface-subtle hover:text-foreground disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reactivate account
              </button>
            )}
            <button
              type="button"
              onClick={unlinkAccount}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-xl border border-destructive/30 bg-destructive-soft px-3 py-2 text-xs font-semibold text-destructive transition hover:border-destructive/60 disabled:opacity-60"
            >
              <Unlink className="h-3.5 w-3.5" />
              Unlink account
            </button>
          </div>
        </>
      ) : (
        <div className="mt-3 rounded-xl border border-border bg-surface-subtle p-4">
          <h4 className="text-xs font-semibold text-foreground">Create system account</h4>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            This is the separate access-activation step: saving a profile never creates a login. Assign the role and a
            temporary password here to grant access.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block min-w-0">
              <span className="mb-1.5 block text-xs font-semibold text-foreground">
                Role<span className="text-destructive"> *</span>
              </span>
              <select
                value={roleChoice}
                onChange={(event) => setRoleChoice(event.target.value)}
                className={accountInputClass}
              >
                <option value="">Select role</option>
                {roleOptions.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block min-w-0">
              <span className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">
                  Temporary password<span className="text-destructive"> *</span>
                </span>
                <button
                  type="button"
                  onClick={() => setInitialPassword(generatePassword())}
                  className="text-[11px] font-semibold text-primary underline transition hover:text-primary-hover"
                >
                  Generate
                </button>
              </span>
              <input
                type="password"
                value={initialPassword}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                onChange={(event) => setInitialPassword(event.target.value)}
                className={accountInputClass}
              />
            </label>
          </div>
          <button
            type="button"
            onClick={createAccount}
            disabled={busy}
            className="mt-3 flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary-hover disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UserPlus className="h-3.5 w-3.5" />}
            Create system account
          </button>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive-soft p-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      <div className="mt-3 flex items-start gap-2 rounded-xl border border-primary/20 bg-primary-soft/60 p-3 text-xs text-foreground/80">
        <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <div>
          <span className="font-semibold text-foreground">Account security:</span> Saving a profile does not create a
          login. Access is granted separately here — assign a role and a temporary password, and hand the credentials
          over securely.
        </div>
      </div>
    </ProfileGroup>
  );
}
