'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';

export interface CalendarPanelProps {
  token: string | null;
  apiUrl: string;
  onClose: () => void;
}

interface CalendarEventRecord {
  id: string;
  title: string;
  notes?: string | null;
  eventDate: string;
  startTime?: string | null;
  endTime?: string | null;
  category?: string | null;
}

interface EventForm {
  title: string;
  notes: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  category: string;
}

const CATEGORIES = ['Clinical', 'Operations', 'Maintenance', 'Family', 'Administration', 'Other'];
const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_LABELS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const DAY_LABELS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const inputClass =
  'w-full rounded-xl border border-border bg-surface-subtle px-3 py-2 text-xs text-foreground outline-none transition focus:border-primary';

const pad = (value: number) => String(value).padStart(2, '0');
const toIsoDate = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const emptyForm = (eventDate: string): EventForm => ({
  title: '',
  notes: '',
  eventDate,
  startTime: '',
  endTime: '',
  category: '',
});

/** Normalises raw API rows (camelCase or snake_case) to CalendarEventRecord. */
const toRecord = (row: any): CalendarEventRecord => ({
  id: row.id,
  title: row.title ?? '',
  notes: row.notes ?? null,
  eventDate: row.eventDate ?? row.event_date ?? '',
  startTime: row.startTime ?? row.start_time ?? null,
  endTime: row.endTime ?? row.end_time ?? null,
  category: row.category ?? null,
});

export default function CalendarPanel({ token, apiUrl, onClose }: CalendarPanelProps) {
  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [events, setEvents] = useState<CalendarEventRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EventForm>(() => emptyForm(todayIso));

  // Grid geometry: Monday-first weeks, six rows covering the visible month.
  const grid = useMemo(() => {
    const firstOfMonth = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const startOffset = (firstOfMonth.getDay() + 6) % 7;
    const gridStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1 - startOffset);
    const days: Date[] = [];
    for (let i = 0; i < 42; i += 1) {
      days.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
    }
    return {
      days,
      from: toIsoDate(gridStart),
      to: toIsoDate(days[days.length - 1]),
    };
  }, [cursor]);

  const loadEvents = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/calendar/events?from=${grid.from}&to=${grid.to}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Could not load the calendar (${res.status}).`);
      }
      const body = await res.json();
      const list = Array.isArray(body) ? body : body?.events ?? [];
      setEvents(list.map(toRecord));
    } catch (err: any) {
      setError(err?.message || 'Could not load the calendar.');
    } finally {
      setLoading(false);
    }
  }, [token, apiUrl, grid.from, grid.to]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  const eventsByDate = useMemo(() => {
    const byDate = new Map<string, CalendarEventRecord[]>();
    for (const event of events) {
      const list = byDate.get(event.eventDate) ?? [];
      list.push(event);
      byDate.set(event.eventDate, list);
    }
    for (const key of Array.from(byDate.keys())) {
      const list = byDate.get(key) ?? [];
      list.sort((a, b) => {
        const aTime = a.startTime ?? '99:99';
        const bTime = b.startTime ?? '99:99';
        return aTime === bTime ? a.title.localeCompare(b.title) : aTime.localeCompare(bTime);
      });
      byDate.set(key, list);
    }
    return byDate;
  }, [events]);

  const dayEvents = eventsByDate.get(selectedDate) ?? [];

  const shiftMonth = (delta: number) => {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
    setCursor(next);
    const [year, month] = selectedDate.split('-').map(Number);
    if (year !== next.getFullYear() || month !== next.getMonth() + 1) {
      setSelectedDate(toIsoDate(next));
    }
  };

  const goToday = () => {
    const now = new Date();
    setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDate(todayIso);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm(selectedDate));
    setFormOpen(true);
    setError(null);
  };

  const openEdit = (event: CalendarEventRecord) => {
    setEditingId(event.id);
    setForm({
      title: event.title,
      notes: event.notes ?? '',
      eventDate: event.eventDate,
      startTime: event.startTime ?? '',
      endTime: event.endTime ?? '',
      category: event.category ?? '',
    });
    setFormOpen(true);
    setError(null);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setForm(emptyForm(selectedDate));
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!form.title.trim()) {
      setError('A title is required.');
      return;
    }
    if (form.startTime && form.endTime && form.endTime < form.startTime) {
      setError('The end time must not be before the start time.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        eventDate: form.eventDate,
        notes: form.notes.trim() || null,
        startTime: form.startTime || null,
        endTime: form.endTime || null,
        category: form.category || null,
      };
      const res = await fetch(
        editingId ? `${apiUrl}/calendar/events/${editingId}` : `${apiUrl}/calendar/events`,
        {
          method: editingId ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Could not save the event (${res.status}).`);
      }
      closeForm();
      await loadEvents();
    } catch (err: any) {
      setError(err?.message || 'Could not save the event.');
    } finally {
      setSaving(false);
    }
  };

  const deleteEvent = async (event: CalendarEventRecord) => {
    if (!token) return;
    if (!window.confirm(`Remove "${event.title}" from the shared calendar?`)) return;
    setError(null);
    try {
      const res = await fetch(`${apiUrl}/calendar/events/${event.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || `Could not remove the event (${res.status}).`);
      }
      await loadEvents();
    } catch (err: any) {
      setError(err?.message || 'Could not remove the event.');
    }
  };

  const [selectedYear, selectedMonth, selectedDay] = selectedDate.split('-').map(Number);
  const selectedDayDate = new Date(selectedYear, selectedMonth - 1, selectedDay);
  const selectedLabel = `${DAY_LABELS[selectedDayDate.getDay()]}, ${selectedDay} ${
    MONTH_LABELS[selectedMonth - 1]
  } ${selectedYear}`;

  return (
    <div className="fixed right-3 top-[72px] z-[60] w-[min(94vw,760px)] max-h-[calc(100vh-96px)] overflow-y-auto rounded-2xl border border-border bg-card shadow-card">
      {/* Panel header: title, month navigation, close */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Calendar of Events</h2>
          <p className="text-xs text-muted-foreground">Shared day planner for the facility</p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            title="Previous month"
            aria-label="Previous month"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goToday}
            className="rounded-xl border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            title="Next month"
            aria-label="Next month"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Close calendar"
            aria-label="Close calendar"
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-border text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-3 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11px] text-destructive">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-4 p-4 md:grid-cols-2">
        {/* Month grid */}
        <div>
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-foreground">
              {MONTH_LABELS[cursor.getMonth()]} {cursor.getFullYear()}
            </span>
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map((label) => (
              <div
                key={label}
                className="py-1 text-center text-[9px] font-semibold uppercase tracking-wide text-muted-foreground"
              >
                {label}
              </div>
            ))}
            {grid.days.map((day) => {
              const iso = toIsoDate(day);
              const dayEventsList = eventsByDate.get(iso) ?? [];
              const isOutside = day.getMonth() !== cursor.getMonth();
              const isSelected = iso === selectedDate;
              const isToday = iso === todayIso;
              return (
                <button
                  key={iso}
                  type="button"
                  onClick={() => setSelectedDate(iso)}
                  className={`flex min-h-[58px] w-full flex-col gap-0.5 rounded-xl border p-1 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-primary bg-primary-soft'
                      : isToday
                        ? 'border-primary/50 bg-surface-subtle'
                        : 'border-border/60 hover:bg-surface-subtle'
                  }`}
                >
                  <span className="flex items-center justify-between">
                    <span
                      className={`text-[10px] font-semibold ${
                        isSelected || isToday
                          ? 'text-primary'
                          : isOutside
                            ? 'text-muted-foreground/50'
                            : 'text-foreground'
                      }`}
                    >
                      {pad(day.getDate())}
                    </span>
                    {dayEventsList.length > 0 && (
                      <span className="rounded-full bg-surface-subtle px-1 text-[9px] text-muted-foreground">
                        {dayEventsList.length}
                      </span>
                    )}
                  </span>
                  {dayEventsList.slice(0, 2).map((event) => (
                    <span
                      key={event.id}
                      className="truncate rounded-md bg-surface-subtle px-1 py-0.5 text-[9px] text-muted-foreground"
                    >
                      {event.startTime ? `${event.startTime} ` : ''}
                      {event.title}
                    </span>
                  ))}
                  {dayEventsList.length > 2 && (
                    <span className="text-[9px] font-medium text-primary">
                      +{dayEventsList.length - 2} more
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected day: events + add / edit form */}
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-foreground">{selectedLabel}</p>
              <p className="text-[10px] text-muted-foreground">
                {dayEventsListLabel(dayEvents.length)}
              </p>
            </div>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition-all hover:bg-primary-hover active:scale-[0.98] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add event
            </button>
          </div>

          {formOpen && (
            <form onSubmit={submitForm} className="space-y-2.5 rounded-2xl border border-border bg-surface-subtle p-3">
              <p className="text-xs font-semibold text-foreground">
                {editingId ? 'Edit event' : 'New event'}
              </p>
              <div>
                <span className="mb-1 block text-[10px] font-medium text-muted-foreground">
                  Title <span className="text-destructive">*</span>
                </span>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Family session in Room 2"
                  className={inputClass}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Date</span>
                  <input
                    type="date"
                    value={form.eventDate}
                    onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                    className={inputClass}
                    required
                  />
                </div>
                <div>
                  <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Category</span>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">None</option>
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Start time</span>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <span className="mb-1 block text-[10px] font-medium text-muted-foreground">End time</span>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm({ ...form, endTime: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Notes</span>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional detail, room, who is involved..."
                  rows={2}
                  className={`${inputClass} resize-none`}
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-all hover:bg-primary-hover active:scale-[0.98] cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editingId ? 'Save changes' : 'Add event'}
                </button>
                <button
                  type="button"
                  onClick={closeForm}
                  className="rounded-xl border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="space-y-2">
            {dayEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-5 text-center text-xs text-muted-foreground">
                Nothing planned for this day. Use &ldquo;Add event&rdquo; to record what is to be done.
              </div>
            ) : (
              dayEvents.map((event) => (
                <div key={event.id} className="rounded-2xl border border-border bg-surface-subtle p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-foreground">{event.title}</p>
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {event.startTime
                          ? `${event.startTime}${event.endTime ? ` - ${event.endTime}` : ''}`
                          : 'All day'}
                        {event.category ? `  ·  ${event.category}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEdit(event)}
                        title={`Edit "${event.title}"`}
                        aria-label={`Edit "${event.title}"`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteEvent(event)}
                        title={`Remove "${event.title}"`}
                        aria-label={`Remove "${event.title}"`}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:text-destructive cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  {event.notes && (
                    <p className="mt-1.5 whitespace-pre-wrap text-[11px] leading-relaxed text-muted-foreground">
                      {event.notes}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function dayEventsListLabel(count: number): string {
  if (count === 0) return 'No events planned';
  return `${count} event${count === 1 ? '' : 's'} planned`;
}
