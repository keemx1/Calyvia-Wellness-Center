'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, Loader2, Plus, X } from 'lucide-react';

import {
  CLINICAL_FORM_DEFINITIONS,
  clinicalFormDefinition,
  initialClinicalFormValues,
  type ClinicalFormType,
} from './ClinicalFormCatalogue';

interface ClinicalFormsViewProps {
  token: string | null;
  apiUrl: string;
  patient: any;
  admissions?: any[];
  onCountChange?: (count: number) => void;
}

const formatDate = (value: any) => {
  if (!value) return '—';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime())
    ? String(value)
    : parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const ClinicalFormsView: React.FC<ClinicalFormsViewProps> = ({
  token,
  apiUrl,
  patient,
  admissions = [],
  onCountChange,
}) => {
  const [forms, setForms] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [formType, setFormType] = useState<ClinicalFormType>(
    CLINICAL_FORM_DEFINITIONS[0]?.type,
  );
  const [values, setValues] = useState<Record<string, string>>({});
  const [admissionId, setAdmissionId] = useState('');
  const [saving, setSaving] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const headers = useMemo(() => ({ Authorization: `Bearer ${token || ''}` }), [token]);
  const definition = clinicalFormDefinition(formType);
  const patientId = patient?.id;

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

  const openModal = () => {
    setFormType(CLINICAL_FORM_DEFINITIONS[0]?.type);
    setValues(initialClinicalFormValues(CLINICAL_FORM_DEFINITIONS[0]?.type, patient));
    setAdmissionId('');
    setError(null);
    setSuccess(null);
    setOpen(true);
  };

  const selectType = (type: ClinicalFormType) => {
    setFormType(type);
    setValues((current) => ({ ...initialClinicalFormValues(type, patient), ...current }));
    setError(null);
  };

  const save = async () => {
    if (!patientId) {
      setError('Patient record is not available.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`${apiUrl}/clinical-forms`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId,
          admissionId: admissionId || undefined,
          formType,
          formData: values,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body?.message || `Could not save form (${response.status})`);
      }
      setOpen(false);
      setSuccess(`${definition.title} saved and PDF generated.`);
      await load();
    } catch (err: any) {
      setError(err?.message || 'Could not save the form.');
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

  const allFields = useMemo(
    () => definition.sections.flatMap((section) => section.fields),
    [definition],
  );

  return (
    <div className="space-y-5">
      <div className="bg-card border border-border rounded-2xl shadow-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-base font-bold text-foreground">Clinical Forms</h3>
            <p className="text-[11px] text-muted-foreground mt-1 max-w-2xl">
              Official Calyvia forms are completed here with the patient’s saved details. Each saved
              form produces a filled PDF on the original stationery and stays attached to this
              patient record.
            </p>
          </div>
          <button
            onClick={openModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5" />
            New form
          </button>
        </div>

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
                  <th className="px-4 py-3 text-[9px] uppercase tracking-wider text-muted-foreground">
                    Form
                  </th>
                  <th className="px-4 py-3 text-[9px] uppercase tracking-wider text-muted-foreground">
                    Created
                  </th>
                  <th className="px-4 py-3 text-right text-[9px] uppercase tracking-wider text-muted-foreground">
                    PDF
                  </th>
                </tr>
              </thead>
              <tbody>
                {forms.map((form) => (
                  <tr key={form.id} className="border-b border-border/60 last:border-0">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span className="text-xs font-semibold text-foreground">
                          {form.formName || form.formType}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[11px] text-muted-foreground">
                      {formatDate(form.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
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
                    </td>
                  </tr>
                ))}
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
                <h3 className="font-serif text-lg font-bold text-foreground">New clinical form</h3>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {patient?.firstName} {patient?.lastName} · saved details are pre-filled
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
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground mb-2">
                  Choose a form
                </p>
                <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2">
                  {CLINICAL_FORM_DEFINITIONS.map((item) => (
                    <button
                      key={item.type}
                      onClick={() => selectType(item.type)}
                      className={`text-left p-2.5 rounded-xl border text-[10px] font-semibold leading-snug transition-all ${
                        formType === item.type
                          ? 'border-primary bg-primary-soft text-primary'
                          : 'border-border bg-surface-subtle text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {item.title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface-subtle border border-border">
                <p className="text-xs font-semibold text-foreground">{definition.title}</p>
                <p className="text-[11px] text-muted-foreground mt-1">{definition.description}</p>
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

              {definition.sections.map((section) => (
                <div key={section.title} className="space-y-3">
                  <p className="text-[10px] uppercase tracking-wider text-primary font-bold">
                    {section.title}
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {section.fields.map((field) => {
                      const valueKey = field.key;
                      const commonProps = {
                        value: values[valueKey] || '',
                        onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                          setValues((current) => ({ ...current, [valueKey]: event.target.value })),
                        placeholder: field.hint || field.label,
                        className:
                          'mt-1 w-full rounded-xl border border-border bg-card px-3 py-2 text-xs text-foreground outline-none focus:border-primary',
                      };
                      return (
                        <label
                          key={field.key}
                          className={`text-[10px] uppercase tracking-wider text-muted-foreground ${
                            field.type === 'textarea' ? 'md:col-span-2' : ''
                          }`}
                        >
                          {field.label}
                          {field.type === 'textarea' ? (
                            <textarea
                              {...commonProps}
                              rows={field.rows || 3}
                              className={`${commonProps.className} resize-y normal-case tracking-normal`}
                            />
                          ) : (
                            <input
                              {...commonProps}
                              type={field.type === 'date' ? 'date' : 'text'}
                              className={`${commonProps.className} h-10 normal-case tracking-normal ${
                                field.type === 'signature' ? 'italic' : ''
                              }`}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}

              {error && (
                <p className="text-[11px] text-destructive bg-destructive-soft border border-destructive/20 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-6">
              <p className="text-[10px] text-muted-foreground">
                {allFields.length} fields on this form · signatures captured as typed names.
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
                  {saving ? 'Saving…' : 'Save & generate PDF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
