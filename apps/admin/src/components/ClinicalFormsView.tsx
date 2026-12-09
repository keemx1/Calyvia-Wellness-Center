'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Download, FileText, Loader2, Plus, X } from 'lucide-react';

import {
  CLINICAL_FORM_DEFINITIONS,
  clinicalFormDefinition,
  prefillClinicalFormValues,
  type ClinicalFormDefinition,
  type ClinicalFormField,
  type ClinicalFormType,
} from './ClinicalFormCatalogue';
import { SignatureCapture, type SignatureValue } from './ProgrammeAdmissionWizard';
import { useAuth } from './AuthContext';

interface ClinicalFormsViewProps {
  token: string | null;
  apiUrl: string;
  patient: any;
  admissions?: any[];
  onCountChange?: (count: number) => void;
  /**
   * Opens this form as soon as the view is shown, so a caller can send
   * somebody straight to the paperwork - aftercare after a discharge, say -
   * rather than to the list to find it.
   */
  initialFormType?: ClinicalFormType;
}

type Mark = '' | 'tick' | 'x';
type PlanColumn = 'personal' | 'psychiatric' | 'spiritual' | 'family' | 'others';

interface PlanWeek {
  weekNo?: number;
  dateFrom: string;
  dateTo: string;
  personal: Mark;
  psychiatric: Mark;
  spiritual: Mark;
  family: Mark;
  others: Mark;
}

const PLAN_COLUMNS: Array<{ key: PlanColumn; label: string }> = [
  { key: 'personal', label: 'Personal session' },
  { key: 'psychiatric', label: 'Psychiatric review' },
  { key: 'spiritual', label: 'Spiritual session' },
  { key: 'family', label: 'Family session' },
  { key: 'others', label: 'Others' },
];

const MAX_PLAN_WEEKS = 12;
const DAY_MS = 24 * 3600 * 1000;
const SAVE_LABELS: Partial<Record<ClinicalFormType, string>> = {
  SOAP_NOTES: 'Save session & PDF',
  COUNSELLING_SESSION_PLAN: 'Save plan details & PDF',
  FAMILY_CONJOINT: 'Save session & PDF',
};

const pad = (value: number) => String(value).padStart(2, '0');

const toIsoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const isoToday = () => toIsoDay(new Date());

const parseIsoDay = (value: string) => {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
};

const formatDate = (value: any) => {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? String(value)
    : parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

const emptySignature = (): SignatureValue => ({ signerName: '', signedAt: isoToday(), dataUrl: null });

const signatureFrom = (raw: any): SignatureValue => ({
  signerName: String(raw?.signerName || ''),
  signedAt: /^\d{4}-\d{2}-\d{2}/.test(String(raw?.signedAt || ''))
    ? String(raw.signedAt).slice(0, 10)
    : isoToday(),
  dataUrl: raw?.dataUrl || null,
});

const isSigned = (raw: any) => Boolean(raw && (raw.signerName || raw.dataUrl));

const stringsOnly = (source: Record<string, any> | undefined): Record<string, string> =>
  Object.fromEntries(
    Object.entries(source || {})
      .filter(([, value]) => typeof value === 'string')
      .map(([key, value]) => [key, String(value)]),
  );

const nextMark = (mark: Mark): Mark => (mark === '' ? 'tick' : mark === 'tick' ? 'x' : '');

const markGlyph = (mark: Mark) =>
  mark === 'tick' ? <Check className="w-3.5 h-3.5 mx-auto" /> : mark === 'x' ? <X className="w-3.5 h-3.5 mx-auto" /> : null;

export const ClinicalFormsView: React.FC<ClinicalFormsViewProps> = ({
  token,
  apiUrl,
  patient,
  admissions = [],
  onCountChange,
  initialFormType,
}) => {
  const [forms, setForms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [formType, setFormType] = useState<ClinicalFormType>(CLINICAL_FORM_DEFINITIONS[0].type);
  const [values, setValues] = useState<Record<string, string>>({});
  const [signatures, setSignatures] = useState<Record<string, SignatureValue>>({});
  const [draftWeeks, setDraftWeeks] = useState<PlanWeek[]>([]);
  const [planFrom, setPlanFrom] = useState('');
  const [planTo, setPlanTo] = useState('');
  const [admissionId, setAdmissionId] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [planDetailsEditable, setPlanDetailsEditable] = useState(false);

  const { user } = useAuth();
  const headers = useMemo(() => ({ Authorization: `Bearer ${token || ''}` }), [token]);
  const definition: ClinicalFormDefinition = clinicalFormDefinition(formType);
  const patientId = patient?.id;
  // The therapist's name is prefilled from the signed-in clinician and can be
  // corrected if someone else ran the session.
  const therapistName = user?.fullName || '';

  const savedRow = useCallback(
    (type: ClinicalFormType) => forms.find((form) => form.formType === type) || null,
    [forms],
  );

  const consentRow = savedRow('COUNSELLING_CONSENT');
  const soapRow = savedRow('SOAP_NOTES');
  const planRow = savedRow('COUNSELLING_SESSION_PLAN');

  const savedSessions: any[] = useMemo(
    () => (Array.isArray(soapRow?.formData?.sessions) ? soapRow.formData.sessions : []),
    [soapRow],
  );
  const savedWeeks: PlanWeek[] = useMemo(
    () => (Array.isArray(planRow?.formData?.weeks) ? planRow.formData.weeks : []),
    [planRow],
  );
  const planSigned = isSigned(planRow?.formData?.clientSignature);
  const totalWeeks = savedWeeks.length + draftWeeks.length;

  const load = useCallback(async () => {
    if (!patientId) return;
    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/patients/${patientId}/clinical-forms`, { headers });
      if (!response.ok) throw new Error(`Could not load clinical forms (${response.status})`);
      const rows = await response.json();
      const list = Array.isArray(rows) ? rows : [];
      setForms(list);
      onCountChange?.(list.length);
    } catch (err: any) {
      setError(err?.message || 'Could not load clinical forms.');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, headers, onCountChange, patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const prepare = (type: ClinicalFormType) => {
    const row = savedRow(type);
    const stored = row?.formData || {};
    const prefill = prefillClinicalFormValues(type, patient, admissions[0], therapistName);

    let next: Record<string, string> = { ...prefill };
    if (type === 'BIO_PSYCHOSOCIAL_INTAKE' && row) {
      next = { ...prefill, ...stringsOnly(stored) };
    }
    if (type === 'SOAP_NOTES') {
      next = {
        ...prefill,
        serviceUserCode: String(stored.serviceUserCode || ''),
        sessionNo: String(savedSessions.length + 1),
      };
    }
    if (type === 'COUNSELLING_SESSION_PLAN' && row) {
      next = {
        ...prefill,
        clientName: stored.clientName || prefill.clientName || '',
        admissionDate: stored.admissionDate || prefill.admissionDate || '',
        counsellorName: stored.counsellorName || '',
        notes: stored.notes || '',
      };
    }
    setValues(next);

    const counsellor =
      type === 'BIO_PSYCHOSOCIAL_INTAKE' && isSigned(stored.counsellorSignature)
        ? signatureFrom(stored.counsellorSignature)
        : emptySignature();
    setSignatures({
      counsellorSignature: counsellor,
      clientSignature: emptySignature(),
    });
    setDraftWeeks([]);
    setPlanFrom('');
    setPlanTo('');
    // A plan that already exists opens with its details locked until Edit is pressed.
    setPlanDetailsEditable(type !== 'COUNSELLING_SESSION_PLAN' || !row);
  };

  const openModal = (type?: ClinicalFormType) => {
    const target = type || CLINICAL_FORM_DEFINITIONS[0].type;
    setFormType(target);
    prepare(target);
    setAdmissionId('');
    setError(null);
    setSuccess(null);
    setNotice(null);
    setOpen(true);
  };

  // Somebody can be sent here to fill one particular form - aftercare after a
  // discharge - so it is open before they have to go and find it.
  useEffect(() => {
    if (initialFormType) openModal(initialFormType);
    // Only on arrival: re-opening on every render would interrupt editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFormType]);

  const selectType = (type: ClinicalFormType) => {
    if (type === 'COUNSELLING_CONSENT' && consentRow) return;
    setFormType(type);
    prepare(type);
    setError(null);
  };

  const setField = (key: string, value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const setSignature = (key: string, value: SignatureValue) =>
    setSignatures((current) => ({ ...current, [key]: value }));

  const addWeeks = () => {
    setError(null);
    if (!planFrom || !planTo) {
      setError('Choose the from and to dates for the weeks.');
      return;
    }
    const start = parseIsoDay(planFrom);
    const end = parseIsoDay(planTo);
    const days = Math.round((end.getTime() - start.getTime()) / DAY_MS) + 1;
    if (days <= 0) {
      setError('The to date must be on or after the from date.');
      return;
    }
    const capacity = MAX_PLAN_WEEKS - totalWeeks;
    if (capacity <= 0) {
      setError(`A Counselling Session Plan holds a maximum of ${MAX_PLAN_WEEKS} weeks.`);
      return;
    }
    const count = Math.min(Math.ceil(days / 7), capacity);
    const created: PlanWeek[] = [];
    for (let index = 0; index < count; index += 1) {
      const weekStart = new Date(start.getTime() + index * 7 * DAY_MS);
      const weekEnd = new Date(Math.min(weekStart.getTime() + 6 * DAY_MS, end.getTime()));
      created.push({
        dateFrom: toIsoDay(weekStart),
        dateTo: toIsoDay(weekEnd),
        personal: '',
        psychiatric: '',
        spiritual: '',
        family: '',
        others: '',
      });
    }
    setDraftWeeks((current) => [...current, ...created]);
    setPlanFrom('');
    setPlanTo('');
  };

  const updateDraft = (index: number, patch: Partial<PlanWeek>) =>
    setDraftWeeks((current) =>
      current.map((week, position) => (position === index ? { ...week, ...patch } : week)),
    );

  const cycleMark = (index: number, column: PlanColumn) =>
    setDraftWeeks((current) =>
      current.map((week, position) =>
        position === index ? { ...week, [column]: nextMark(week[column]) } : week,
      ),
    );

  const removeDraft = (index: number) =>
    setDraftWeeks((current) => current.filter((_, position) => position !== index));

  const signatureOut = (sig: SignatureValue, label: string, required: boolean) => {
    const name = sig.signerName.trim();
    const drawn = Boolean(sig.dataUrl);
    if (!name && !drawn) {
      if (required) throw new Error(`${label} is required.`);
      return undefined;
    }
    if (!drawn) throw new Error(`Draw the ${label.toLowerCase()} before saving.`);
    if (!name) throw new Error(`Type the full name for the ${label.toLowerCase()}.`);
    return { signerName: name, signedAt: sig.signedAt || isoToday(), dataUrl: sig.dataUrl };
  };

  const compact = (source: Record<string, string>, keys: string[]) =>
    Object.fromEntries(
      keys
        .filter((key) => source[key] !== undefined && String(source[key]).trim() !== '')
        .map((key) => [key, String(source[key])]),
    );

  const buildFormData = (extraWeek?: PlanWeek): Record<string, any> => {
    if (formType === 'BIO_PSYCHOSOCIAL_INTAKE') {
      const formData: Record<string, any> = compact(values, Object.keys(values));
      const counsellor = signatureOut(signatures.counsellorSignature, 'Counsellor signature', false);
      if (counsellor) formData.counsellorSignature = counsellor;
      return formData;
    }

    if (formType === 'COUNSELLING_CONSENT') {
      const client = signatureOut(signatures.clientSignature, 'Client signature', true);
      const counsellor = signatureOut(signatures.counsellorSignature, 'Counsellor signature', false);
      const formData: Record<string, any> = compact(values, Object.keys(values));
      if (client) {
        formData.clientSignature = client;
        formData.clientSignDate = client.signedAt;
      }
      if (counsellor) {
        formData.counsellorSignature = counsellor;
        formData.counsellorSignDate = counsellor.signedAt;
      }
      return formData;
    }

    if (formType === 'SOAP_NOTES') {
      const entry: Record<string, any> = compact(values, [
        'sessionNo',
        'date',
        'time',
        'duration',
        'subjective',
        'objective',
        'assessment',
        'plan',
        'counsellorName',
        'nextSession',
        'nextSessionTime',
      ]);
      entry.sessionNo = entry.sessionNo || String(savedSessions.length + 1);
      if (!entry.date) throw new Error('Session date is required.');
      if (!['subjective', 'objective', 'assessment', 'plan'].some((key) => entry[key])) {
        throw new Error('Complete at least one SOAP section before saving.');
      }
      const counsellor = signatureOut(signatures.counsellorSignature, 'Counsellor signature', true);
      if (counsellor) entry.counsellorSignature = counsellor;
      return {
        ...compact(values, ['serviceUserCode']),
        sessions: [...savedSessions, entry],
      };
    }

    if (formType === 'FAMILY_CONJOINT') {
      // A family session is its own record. Deliberately handled before the
      // session-plan fall-through below, which would otherwise submit this form
      // as a plan. Each save is a new entry, so nothing is carried in from the
      // previous session and nothing is merged into it.
      const formData = compact(values, [
        'familyMember1',
        'familyMember2',
        'familyMember3',
        'familyMember4',
        'familyMember5',
        'issuesRaised',
        'conclusion',
        'therapistName',
      ]);
      const hasContent = [
        'familyMember1',
        'familyMember2',
        'familyMember3',
        'familyMember4',
        'familyMember5',
        'issuesRaised',
        'conclusion',
      ].some((key) => formData[key]);
      if (!hasContent) {
        throw new Error(
          'Record who was present, an issue raised, or the conclusion before saving the family session.',
        );
      }
      return formData;
    }

    if (formType === 'AFTERCARE_AGREEMENT') {
      // One agreement per discharge, signed once and standing. Deliberately
      // handled before the session-plan fall-through below, which would
      // otherwise submit this form as a plan.
      return compact(values, [
        'clientName',
        'dischargeDate',
        'sponsorName',
        'coordinatorName',
        'counsellorName',
        'clientSignDate',
        'sponsorSignDate',
        'coordinatorSignDate',
        'counsellorSignDate',
      ]);
    }

    // Counselling Session Plan: the saved weeks, plus the one week being saved now.
    const weekList = [...savedWeeks, ...(extraWeek ? [extraWeek] : [])];
    if (!weekList.length) {
      throw new Error('Save the first week with “Save week” before saving the plan details.');
    }
    const weeks = weekList.map((week, index) => ({
      weekNo: index + 1,
      dateFrom: week.dateFrom || '',
      dateTo: week.dateTo || '',
      personal: week.personal,
      psychiatric: week.psychiatric,
      spiritual: week.spiritual,
      family: week.family,
      others: week.others,
    }));
    const formData: Record<string, any> = {
      ...compact(values, ['clientName', 'admissionDate', 'counsellorName', 'notes']),
      weeks,
    };
    if (!planSigned) {
      const client = signatureOut(signatures.clientSignature, 'Client signature', false);
      if (client) formData.clientSignature = client;
    }
    return formData;
  };

  const send = async (formData: Record<string, any>) => {
    const response = await fetch(`${apiUrl}/clinical-forms`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        patientId,
        admissionId: admissionId || undefined,
        formType,
        formData,
      }),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      const message = Array.isArray(body?.message) ? body.message.join(', ') : body?.message;
      throw new Error(message || `Could not save form (${response.status})`);
    }
  };

  const save = async () => {
    if (!patientId) {
      setError('Patient record is not available.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await send(buildFormData());
      setOpen(false);
      setSuccess(`${definition.title} saved and PDF generated.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not save the form.');
    } finally {
      setSaving(false);
    }
  };

  /** Saves only the first unsaved week; it locks on save and the next week becomes saveable. */
  const saveWeek = async () => {
    const week = draftWeeks[0];
    if (!patientId || !week) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (!week.dateFrom) throw new Error('Set the dates for this week before saving it.');
      const weekNo = savedWeeks.length + 1;
      await send(buildFormData(week));
      setDraftWeeks((current) => current.slice(1));
      setNotice(`Week ${weekNo} saved and locked.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not save the week.');
    } finally {
      setSaving(false);
    }
  };

  const download = async (form: any) => {
    setDownloadingId(form.id);
    setError(null);
    try {
      const response = await fetch(`${apiUrl}/clinical-forms/${form.id}/pdf`, { headers });
      if (!response.ok) throw new Error(`Could not download PDF (${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = form.fileName || `${form.formName}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.message || 'Could not download the PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const inputClass =
    'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-primary';

  const planDetailsLocked =
    formType === 'COUNSELLING_SESSION_PLAN' && Boolean(planRow) && !planDetailsEditable;

  const renderField = (field: ClinicalFormField) => {
    const current = values[field.key] || '';
    const label = (
      <span className="block text-[10px] uppercase tracking-wider text-muted-foreground">
        {field.label}
      </span>
    );

    if (field.type === 'select') {
      return (
        <label key={field.key} className="block">
          {label}
          <select
            value={current}
            onChange={(event) => setField(field.key, event.target.value)}
            className={`${inputClass} h-10`}
          >
            <option value="">Select…</option>
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </label>
      );
    }

    if (field.type === 'textarea') {
      return (
        <label key={field.key} className="block md:col-span-2 xl:col-span-3">
          {label}
          <textarea
            value={current}
            rows={field.rows || 3}
            placeholder={field.hint || field.label}
            onChange={(event) => setField(field.key, event.target.value)}
            className={`${inputClass} resize-y`}
          />
        </label>
      );
    }

    return (
      <label key={field.key} className="block">
        {label}
        <input
          type={field.type === 'date' ? 'date' : 'text'}
          value={current}
          placeholder={field.hint || field.label}
          onChange={(event) => setField(field.key, event.target.value)}
          className={`${inputClass} h-10`}
        />
      </label>
    );
  };

  const renderSoapHistory = () => {
    if (formType !== 'SOAP_NOTES' || !savedSessions.length) return null;
    return (
      <div className="rounded-xl border border-border overflow-hidden">
        <div className="px-3 py-2 bg-surface-subtle text-[10px] uppercase tracking-wider text-muted-foreground">
          Saved sessions · locked
        </div>
        <table className="w-full text-left text-[11px]">
          <tbody>
            {savedSessions.map((session: any, index: number) => (
              <tr key={`${session.sessionNo || index}-${index}`} className="border-t border-border/60">
                <td className="px-3 py-2 font-semibold text-foreground">Session {session.sessionNo || index + 1}</td>
                <td className="px-3 py-2 text-muted-foreground">{formatDate(session.date)}</td>
                <td className="px-3 py-2 text-muted-foreground">{session.counsellorName || '—'}</td>
                <td className="px-3 py-2 text-right">
                  <Check className="w-3.5 h-3.5 inline text-success" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  const renderPlanWeeks = () => (
    <div className="space-y-3">
      <div>
        <p className="text-[10px] uppercase tracking-wider text-primary font-bold">
          Weekly sessions (up to {MAX_PLAN_WEEKS})
        </p>
        <p className="text-[11px] text-muted-foreground mt-1">
          Choose the period, then add its weeks. Tap a session cell to cycle blank → tick → x, then press Save week.
          Each week locks when it is saved; the next week can be saved after it.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          From
          <input
            type="date"
            value={planFrom}
            onChange={(event) => setPlanFrom(event.target.value)}
            className={`${inputClass} h-10 w-44 mt-1`}
          />
        </label>
        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">
          To
          <input
            type="date"
            value={planTo}
            onChange={(event) => setPlanTo(event.target.value)}
            className={`${inputClass} h-10 w-44 mt-1`}
          />
        </label>
        {planRow && (
          <button
            type="button"
            onClick={() => setPlanDetailsEditable((current) => !current)}
            className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border border-border text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            {planDetailsEditable ? 'Done editing' : 'Edit details'}
          </button>
        )}
        <button
          type="button"
          onClick={addWeeks}
          disabled={totalWeeks >= MAX_PLAN_WEEKS}
          className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border border-primary/40 text-primary text-xs font-bold hover:bg-primary-soft disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" />
          Add weeks
        </button>
        <span className="text-[11px] text-muted-foreground pb-2">{totalWeeks} of {MAX_PLAN_WEEKS} weeks</span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full min-w-[760px] text-left text-[11px]">
          <thead>
            <tr className="bg-surface-subtle text-[9px] uppercase tracking-wider text-muted-foreground">
              <th className="px-3 py-2">Week</th>
              <th className="px-3 py-2">From</th>
              <th className="px-3 py-2">To</th>
              {PLAN_COLUMNS.map((column) => (
                <th key={column.key} className="px-2 py-2 text-center">
                  {column.label}
                </th>
              ))}
              <th className="px-3 py-2 text-right">Status</th>
            </tr>
          </thead>
          <tbody>
            {savedWeeks.map((week, index) => (
              <tr key={`saved-${index}`} className="border-t border-border/60 bg-surface-subtle/60 text-muted-foreground">
                <td className="px-3 py-2 font-semibold">Week {week.weekNo || index + 1}</td>
                <td className="px-3 py-2">{formatDate(week.dateFrom)}</td>
                <td className="px-3 py-2">{formatDate(week.dateTo)}</td>
                {PLAN_COLUMNS.map((column) => (
                  <td key={column.key} className="px-2 py-2 text-center">
                    {markGlyph(week[column.key] || '')}
                  </td>
                ))}
                <td className="px-3 py-2 text-right text-[10px] uppercase tracking-wider">Locked</td>
              </tr>
            ))}
            {draftWeeks.map((week, index) => (
              <tr key={`draft-${index}`} className="border-t border-border/60">
                <td className="px-3 py-2 font-semibold text-foreground">Week {savedWeeks.length + index + 1}</td>
                <td className="px-3 py-2">
                  <input
                    type="date"
                    value={week.dateFrom}
                    onChange={(event) => updateDraft(index, { dateFrom: event.target.value })}
                    className="h-8 rounded-lg border border-border bg-card px-2 text-[11px]"
                  />
                </td>
                <td className="px-3 py-2">
                  <input
                    type="date"
                    value={week.dateTo}
                    onChange={(event) => updateDraft(index, { dateTo: event.target.value })}
                    className="h-8 rounded-lg border border-border bg-card px-2 text-[11px]"
                  />
                </td>
                {PLAN_COLUMNS.map((column) => (
                  <td key={column.key} className="px-2 py-2 text-center">
                    <button
                      type="button"
                      onClick={() => cycleMark(index, column.key)}
                      className="w-8 h-8 rounded-lg border border-border hover:border-primary/50 text-foreground"
                      aria-label={`${column.label} week ${savedWeeks.length + index + 1}`}
                    >
                      {markGlyph(week[column.key])}
                    </button>
                  </td>
                ))}
                <td className="px-3 py-2 text-right whitespace-nowrap">
                  {index === 0 ? (
                    <button
                      type="button"
                      onClick={() => void saveWeek()}
                      disabled={saving}
                      className="mr-2 inline-flex items-center gap-1.5 px-3 h-8 rounded-lg bg-primary text-primary-foreground text-[11px] font-bold disabled:opacity-50"
                    >
                      {saving && <Loader2 className="w-3 h-3 animate-spin" />}
                      Save week {savedWeeks.length + 1}
                    </button>
                  ) : (
                    <span className="mr-2 text-[10px] text-muted-foreground">
                      Save week {savedWeeks.length + index} first
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeDraft(index)}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive"
                    aria-label="Remove new week"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {totalWeeks === 0 && (
              <tr>
                <td colSpan={PLAN_COLUMNS.length + 4} className="px-3 py-6 text-center text-muted-foreground">
                  No weeks yet. Choose a period above and add weeks.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderSignatures = () => (
    <div className="space-y-3">
      <p className="text-[10px] uppercase tracking-wider text-primary font-bold">Signatures</p>
      {definition.signatures.map((block) => {
        if (block.key === 'clientSignature' && formType === 'COUNSELLING_SESSION_PLAN' && planSigned) {
          const saved = planRow?.formData?.clientSignature;
          return (
            <div key={block.key} className="rounded-xl border border-success/30 bg-success-soft px-3 py-2 text-[11px] text-success">
              Client signed by {saved?.signerName} on {formatDate(saved?.signedAt)}. The plan is complete and locked for signature.
            </div>
          );
        }
        return (
          <SignatureCapture
            key={`${formType}-${block.key}`}
            label={`${block.label}${block.required ? ' (required)' : ''}`}
            value={signatures[block.key] || emptySignature()}
            onChange={(value) => setSignature(block.key, value)}
          />
        );
      })}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="bg-card border border-border rounded-2xl shadow-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Clinical Forms</h3>
            <p className="text-[11px] text-muted-foreground mt-1 max-w-2xl">
              Calyvia forms are completed with the patient’s saved details pre-filled. Each save produces a PDF on the
              original stationery that stays attached to this patient record, with the signing staff member recorded.
            </p>
          </div>
          <button
            onClick={() => openModal()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            New form
          </button>
        </div>

        {consentRow && (
          <p className="mt-3 text-[11px] text-muted-foreground bg-surface-subtle border border-border rounded-lg px-3 py-2">
            Counselling consent is signed once and is already recorded for this patient.
          </p>
        )}
        {error && !open && (
          <p className="mt-3 text-[11px] text-destructive bg-destructive-soft border border-destructive/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
        {success && !open && (
          <p className="mt-3 text-[11px] text-success bg-success-soft border border-success/20 rounded-lg px-3 py-2">
            {success}
          </p>
        )}
      </div>

      <div className="bg-card border border-border rounded-2xl shadow-card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading forms…
          </div>
        ) : forms.length === 0 ? (
          <div className="py-12 text-center">
            <FileText className="w-8 h-8 mx-auto text-muted-foreground/40" />
            <p className="text-xs text-muted-foreground mt-2">No clinical forms saved yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-border bg-surface-subtle">
                  <th className="px-4 py-3 text-[9px] uppercase tracking-wider text-muted-foreground">Form</th>
                  <th className="px-4 py-3 text-[9px] uppercase tracking-wider text-muted-foreground">Last saved</th>
                  <th className="px-4 py-3 text-right text-[9px] uppercase tracking-wider text-muted-foreground">Actions</th>
                </tr>
              </thead>
              <tbody>
                {forms.map((form) => {
                  const canAdd = form.formType !== 'COUNSELLING_CONSENT';
                  const addLabel =
                    form.formType === 'SOAP_NOTES'
                      ? 'Add session'
                      : form.formType === 'COUNSELLING_SESSION_PLAN'
                        ? 'Add weeks'
                        : form.formType === 'FAMILY_CONJOINT'
                          ? 'New session'
                          : 'Edit';
                  return (
                    <tr key={form.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="text-xs font-semibold text-foreground">{form.formName || form.formType}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-[11px] text-muted-foreground">{formatDate(form.createdAt)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canAdd && (
                            <button
                              onClick={() => openModal(form.formType)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-[11px] font-semibold text-muted-foreground hover:text-primary hover:border-primary/40"
                            >
                              {addLabel}
                            </button>
                          )}
                          <button
                            onClick={() => void download(form)}
                            disabled={downloadingId === form.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-[11px] font-semibold text-muted-foreground hover:text-primary hover:border-primary/40 disabled:opacity-50"
                          >
                            {downloadingId === form.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            Download
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-4 sm:p-6">
          <div className="w-full max-w-6xl bg-card border border-border rounded-2xl shadow-elevated my-4">
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4 sm:px-6">
              <div>
                <h3 className="font-serif text-lg font-bold text-foreground">{definition.title}</h3>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {patient?.firstName} {patient?.lastName} · saved patient details are pre-filled
                </p>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="p-2 rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-subtle"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-4 sm:px-6 space-y-5">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">Choose a form</p>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                  {CLINICAL_FORM_DEFINITIONS.map((item) => {
                    const locked = item.type === 'COUNSELLING_CONSENT' && Boolean(consentRow);
                    return (
                      <button
                        key={item.type}
                        onClick={() => selectType(item.type)}
                        disabled={locked}
                        className={`text-left p-2.5 rounded-xl border text-[11px] font-semibold leading-snug transition-all disabled:opacity-50 ${
                          formType === item.type
                            ? 'border-primary bg-primary-soft text-primary'
                            : 'border-border bg-surface-subtle text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {item.title}
                        {locked && <span className="block text-[9px] font-normal mt-1">Already signed</span>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface-subtle border border-border">
                <p className="text-[11px] text-muted-foreground">{definition.description}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="md:col-span-2 text-[10px] uppercase tracking-wider text-muted-foreground">
                  Admission (optional)
                  <select
                    value={admissionId}
                    onChange={(event) => setAdmissionId(event.target.value)}
                    className="mt-1 w-full h-10 px-3 rounded-xl border border-border bg-card text-xs font-normal normal-case tracking-normal text-foreground"
                  >
                    <option value="">No linked admission</option>
                    {admissions.map((admission) => (
                      <option key={admission.id} value={admission.id}>
                        {admission.admissionNumber || admission.admission_number || 'Admission'} ·{' '}
                        {formatDate(admission.admissionDate || admission.admission_date)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {renderSoapHistory()}

              {definition.sections.map((section) => (
                <React.Fragment key={section.title}>
                  {formType === 'COUNSELLING_SESSION_PLAN' && section.title === 'Notes' && renderPlanWeeks()}
                  <div className="space-y-3">
                    <p className="text-[10px] uppercase tracking-wider text-primary font-bold">{section.title}</p>
                    <fieldset
                      disabled={planDetailsLocked}
                      className="contents"
                    >
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                        {section.fields.map((field) => renderField(field))}
                      </div>
                    </fieldset>
                  </div>
                </React.Fragment>
              ))}

              {renderSignatures()}

              {notice && (
                <p className="text-[11px] text-success bg-success-soft border border-success/20 rounded-lg px-3 py-2">
                  {notice}
                </p>
              )}
              {error && (
                <p className="text-[11px] text-destructive bg-destructive-soft border border-destructive/20 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
              <p className="text-[10px] text-muted-foreground">
                {formType === 'SOAP_NOTES'
                  ? 'Earlier sessions stay locked; each save adds one session page.'
                  : formType === 'COUNSELLING_SESSION_PLAN'
                    ? 'Saved weeks stay locked. The client signs once, at the end.'
                    : formType === 'COUNSELLING_CONSENT'
                      ? 'Consent is recorded once per patient.'
                      : formType === 'FAMILY_CONJOINT'
                        ? 'Each save records a separate family session, dated the day it was saved. Earlier sessions are kept as they were recorded.'
                        : 'Signatures are drawn, typed full name, and recorded with your staff account.'}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-muted-foreground hover:text-foreground"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void save()}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold disabled:opacity-50"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {saving ? 'Saving…' : SAVE_LABELS[formType] || 'Save & generate PDF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
