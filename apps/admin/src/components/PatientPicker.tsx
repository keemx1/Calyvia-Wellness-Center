'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2, Search, X } from 'lucide-react';

interface PatientOption {
  id: string;
  name: string;
  detail: string;
}

export interface PatientPickerProps {
  token: string | null;
  apiUrl: string;
  /** Currently selected patient id. */
  value: string;
  /** Called with the chosen id and its row (null when cleared). */
  onChange: (patientId: string, patient: any | null) => void;
  label?: string;
  placeholder?: string;
  /** Allow choosing no patient at all (for optional fields). */
  allowEmpty?: boolean;
  emptyLabel?: string;
  className?: string;
}

const optionFor = (patient: any): PatientOption => {
  const name = [patient?.firstName, patient?.lastName].filter(Boolean).join(' ').trim();
  const reg = patient?.registrationNumber ?? patient?.upi ?? '';
  const phone = patient?.phone ?? '';
  return {
    id: String(patient?.id ?? ''),
    name: name || 'Unnamed patient',
    detail: [reg, phone].filter(Boolean).join(' · '),
  };
};

/**
 * Searchable patient selector.
 *
 * Every screen that used to ask staff to type a patient name or id now picks a
 * real patient record, so a typo can never attach clinical or billing work to
 * the wrong person.
 */
export const PatientPicker: React.FC<PatientPickerProps> = ({
  token,
  apiUrl,
  value,
  onChange,
  label,
  placeholder = 'Search name, ID or phone…',
  allowEmpty = false,
  emptyLabel = 'No patient selected',
  className = '',
}) => {
  const [patients, setPatients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`${apiUrl}/patients`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error(`Could not load patients (${res.status})`);
        const rows = await res.json();
        if (!cancelled) setPatients(Array.isArray(rows) ? rows : []);
      } catch {
        if (!cancelled) setPatients([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [apiUrl, token]);

  // Close on outside click so the dropdown never traps the form.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const options = useMemo(() => patients.map(optionFor), [patients]);

  const filtered = useMemo(() => {
    const needle = term.trim().toLowerCase();
    if (!needle) return options;
    return options.filter(
      (option) =>
        option.name.toLowerCase().includes(needle) || option.detail.toLowerCase().includes(needle),
    );
  }, [options, term]);

  const selected = useMemo(
    () => options.find((option) => option.id === value) ?? null,
    [options, value],
  );

  const pick = useCallback(
    (option: PatientOption | null) => {
      const row = option ? patients.find((patient) => String(patient?.id) === option.id) ?? null : null;
      onChange(option?.id ?? '', row);
      setOpen(false);
      setTerm('');
    },
    [onChange, patients],
  );

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {label && (
        <span className="block text-foreground font-semibold mb-1">{label}</span>
      )}

      <button
        type="button"
        onClick={() => {
          setOpen((current) => !current);
          setTimeout(() => inputRef.current?.focus(), 0);
        }}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-border bg-card px-3 py-2 text-left text-xs text-foreground hover:border-primary/40 transition"
      >
        <span className="truncate">
          {selected ? (
            <>
              <span className="font-semibold">{selected.name}</span>
              {selected.detail && (
                <span className="ml-2 text-muted-foreground font-mono text-[10px]">{selected.detail}</span>
              )}
            </>
          ) : (
            <span className="text-muted-foreground">{emptyLabel}</span>
          )}
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-muted-foreground shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute z-40 mt-1 w-full rounded-xl border border-border bg-card shadow-elevated overflow-hidden">
          <div className="flex items-center gap-2 px-3 py-2 border-b border-border">
            <Search className="w-3.5 h-3.5 text-muted-foreground" />
            <input
              ref={inputRef}
              value={term}
              onChange={(event) => setTerm(event.target.value)}
              placeholder={placeholder}
              className="flex-1 bg-transparent text-xs text-foreground outline-none"
            />
            {term && (
              <button type="button" onClick={() => setTerm('')} title="Clear search">
                <X className="w-3.5 h-3.5 text-muted-foreground" />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-[11px] text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading patients…
              </div>
            ) : (
              <>
                {allowEmpty && (
                  <button
                    type="button"
                    onClick={() => pick(null)}
                    className="w-full text-left px-3 py-2 text-xs text-muted-foreground hover:bg-surface-subtle"
                  >
                    {emptyLabel}
                  </button>
                )}
                {!filtered.length && (
                  <div className="px-3 py-6 text-center text-[11px] text-muted-foreground">
                    No patient matches “{term}”.
                  </div>
                )}
                {filtered.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => pick(option)}
                    className={`w-full text-left px-3 py-2 text-xs hover:bg-surface-subtle flex items-center justify-between gap-2 ${
                      option.id === value ? 'bg-primary-soft text-primary' : 'text-foreground'
                    }`}
                  >
                    <span className="truncate">
                      <span className="font-semibold">{option.name}</span>
                      {option.detail && (
                        <span className="ml-2 text-muted-foreground font-mono text-[10px]">{option.detail}</span>
                      )}
                    </span>
                    {option.id === value && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PatientPicker;
