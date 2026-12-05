'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MapPin,
} from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

type Duty = { title: string; status: string };

type JobCardInfo = {
  id: string;
  title: string | null;
  scheduledDate: string | null;
  location: string | null;
  duties: Duty[];
  dutiesSummary: string | null;
  notes: string | null;
};

type LinkView = {
  status: 'ACTIVE' | 'ACKNOWLEDGED' | 'COMPLETED' | 'REVOKED';
  casualName: string | null;
  expiresAt: string | null;
  acknowledgedAt: string | null;
  card: JobCardInfo;
};

type Recorded = { name: string; dutyStatuses: Duty[]; notes: string };

type Phase = 'loading' | 'load-error' | 'ready' | 'finished' | 'dead';

const messageOf = (error: unknown): string =>
  error instanceof Error && error.message ? error.message : 'Something went wrong. Please try again.';

/** NestJS errors carry the human message the worker should see, so surface it. */
const readErrorMessage = async (res: Response, fallback: string): Promise<string> => {
  const body = await res.json().catch(() => null);
  const message = Array.isArray(body?.message) ? body.message.join(' ') : body?.message;
  return typeof message === 'string' && message.trim() ? message.trim() : fallback;
};

const formatDate = (value: string | null | undefined, fallback = '—'): string => {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

const toTickedDuties = (duties: Duty[]): Duty[] =>
  (duties ?? []).map((duty) => ({
    title: duty.title,
    status: duty.status === 'Completed' ? 'Completed' : 'Not completed',
  }));

/**
 * The casual worker's view of one job card, reached from an SMS magic link.
 * There is no login, no session and no navigation: the token is the only
 * credential and it can never reach another card.
 */
export function JobCardLinkClient({ token }: { token: string }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [reloadKey, setReloadKey] = useState(0);
  const [link, setLink] = useState<LinkView | null>(null);
  const [recorded, setRecorded] = useState<Recorded | null>(null);
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  const [deadMessage, setDeadMessage] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [duties, setDuties] = useState<Duty[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const res = await fetch(`${API_URL}/job-card-links/${encodeURIComponent(token)}`);
        if (!res.ok) {
          const message = await readErrorMessage(res, 'This job card link could not be opened.');
          if (cancelled) return;
          // Completed links are closed by the API, so a finished card arrives
          // as this message rather than as a payload.
          if (/marked done|submitted for review/i.test(message)) {
            setClosedMessage(message);
            setPhase('finished');
          } else {
            setDeadMessage(message);
            setPhase('dead');
          }
          return;
        }
        const data = (await res.json()) as LinkView;
        if (cancelled) return;
        if (data.status === 'COMPLETED') {
          setRecorded({
            name: data.casualName ?? '',
            dutyStatuses: toTickedDuties(data.card?.duties ?? []),
            notes: data.card?.notes ?? '',
          });
          setPhase('finished');
          return;
        }
        if (data.status === 'REVOKED') {
          setDeadMessage('This link has been withdrawn by the facility.');
          setPhase('dead');
          return;
        }
        setLink(data);
        setDuties(toTickedDuties(data.card?.duties ?? []));
        if (data.casualName) setName(data.casualName);
        setPhase('ready');
      } catch (err) {
        if (!cancelled) {
          setDeadMessage(messageOf(err));
          setPhase('load-error');
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [token, reloadKey]);

  const postAction = async (path: string, body: Record<string, unknown>, fallback: string) => {
    const res = await fetch(`${API_URL}/job-card-links/${encodeURIComponent(token)}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(await readErrorMessage(res, fallback));
    return res.json() as Promise<any>;
  };

  const requireName = (): string | null => {
    const clean = name.trim();
    if (!clean) {
      setError('Enter your full name before continuing.');
      setSavedNotice(null);
      return null;
    }
    return clean;
  };

  const acknowledge = async () => {
    const clean = requireName();
    if (!clean) return;
    setBusy('acknowledge');
    setError(null);
    setSavedNotice(null);
    try {
      const result = await postAction(
        '/acknowledge',
        { name: clean },
        'Your acceptance could not be saved. Please try again.',
      );
      setLink((previous) =>
        previous
          ? { ...previous, status: 'ACKNOWLEDGED', casualName: String(result?.casualName ?? clean) }
          : previous,
      );
      setSavedNotice('Job card accepted. Tick your duties below, then mark the work done when you finish.');
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  };

  const saveProgress = async () => {
    const clean = requireName();
    if (!clean) return;
    setBusy('progress');
    setError(null);
    setSavedNotice(null);
    try {
      await postAction(
        '/progress',
        { name: clean, dutyStatuses: duties, notes: notes.trim() },
        'Your progress could not be saved. Please try again.',
      );
      setSavedNotice('Progress saved. You can come back and finish later.');
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setBusy(null);
    }
  };

  const markDone = async () => {
    const clean = requireName();
    if (!clean) return;
    setBusy('complete');
    setError(null);
    setSavedNotice(null);
    try {
      const result = await postAction(
        '/complete',
        { name: clean, dutyStatuses: duties, notes: notes.trim() },
        'Your work could not be submitted. Please try again.',
      );
      setRecorded({ name: clean, dutyStatuses: duties, notes: notes.trim() });
      setClosedMessage(
        typeof result?.message === 'string' && result.message.trim()
          ? result.message
          : 'The job card has been submitted for review. This link is now closed.',
      );
      setPhase('finished');
    } catch (err) {
      setError(messageOf(err));
      setConfirming(false);
    } finally {
      setBusy(null);
    }
  };

  const handleMarkDoneClick = () => {
    if (!requireName()) return;
    setError(null);
    setConfirming(true);
  };

  const toggleDuty = (index: number) => {
    setDuties((previous) =>
      previous.map((duty, i) =>
        i === index
          ? { ...duty, status: duty.status === 'Completed' ? 'Not completed' : 'Completed' }
          : duty,
      ),
    );
  };

  const doneCount = duties.filter((duty) => duty.status === 'Completed').length;

  return (
    <main className="mx-auto w-full max-w-xl px-5 py-8 sm:py-12">
      <header className="border-b border-border pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-primary">
          Calyvia Wellness Center
        </p>
        <h1 className="mt-2 font-serif text-3xl font-bold text-foreground">Your job card</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          No sign-in needed. Review the work below, tick what you have done and mark the job done when
          you finish.
        </p>
      </header>

      {phase === 'loading' && (
        <div className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          Loading your job card…
        </div>
      )}

      {phase === 'load-error' && (
        <div className="mt-8 rounded-2xl border border-destructive/30 bg-destructive-soft p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-destructive">
                We could not load your job card.
              </h2>
              <p className="mt-2 text-sm text-destructive">{deadMessage}</p>
              <button
                type="button"
                onClick={() => {
                  setPhase('loading');
                  setReloadKey((key) => key + 1);
                }}
                className="mt-4 min-h-[44px] rounded-xl border border-destructive/40 bg-card px-4 py-2 text-sm font-semibold text-destructive transition hover:opacity-90"
              >
                Try again
              </button>
            </div>
          </div>
        </div>
      )}

      {phase === 'ready' && link && (
        <div className="mt-6 space-y-5">
          {/* What this card is, in one line. */}
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {link.card.location || 'Location to be confirmed'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {formatDate(link.card.scheduledDate, 'Date to be confirmed')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <ClipboardList className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {link.card.dutiesSummary || 'Duties listed below'}
              </span>
            </div>
          </div>

          {/* Their name — every action is recorded against it. */}
          <div className="rounded-2xl border border-border bg-card p-5">
            <label htmlFor="job-card-name" className="block text-sm font-semibold text-foreground">
              Your full name <span className="text-destructive">*</span>
            </label>
            <p className="mt-1 text-xs text-muted-foreground">
              Required — your name is recorded on the job card.
            </p>
            <input
              id="job-card-name"
              type="text"
              autoComplete="name"
              inputMode="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Jane Wanjiku"
              className="mt-2 min-h-[48px] w-full rounded-xl border border-border bg-surface-subtle px-3 py-3 text-base text-foreground outline-none transition focus:border-primary"
            />
          </div>

          {/* Duties — tap to toggle. */}
          <div className="rounded-2xl border border-border bg-card p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-foreground">Duties</h2>
              <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                {doneCount} of {duties.length} done
              </span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Tap a duty to mark it completed.</p>
            {duties.length === 0 ? (
              <p className="mt-3 rounded-xl border border-dashed border-border bg-surface-subtle p-4 text-center text-xs text-muted-foreground">
                No duties were recorded on this job card.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {duties.map((duty, index) => {
                  const done = duty.status === 'Completed';
                  return (
                    <button
                      key={`${duty.title}-${index}`}
                      type="button"
                      role="checkbox"
                      aria-checked={done}
                      onClick={() => toggleDuty(index)}
                      className={`flex min-h-[56px] w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition ${
                        done ? 'border-primary/40 bg-primary/5' : 'border-border bg-surface-subtle'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 ${
                          done
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border-strong bg-card'
                        }`}
                        aria-hidden="true"
                      >
                        {done && <Check className="h-4 w-4" />}
                      </span>
                      <span className="flex-1 text-sm leading-snug text-foreground">{duty.title}</span>
                      <span
                        className={`text-[11px] font-semibold ${done ? 'text-primary' : 'text-destructive'}`}
                      >
                        {done ? 'Completed' : 'Not completed'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Notes — optional. */}
          <div className="rounded-2xl border border-border bg-card p-5">
            <label htmlFor="job-card-notes" className="block text-sm font-semibold text-foreground">
              Notes
            </label>
            <p className="mt-1 text-xs text-muted-foreground">
              Optional — anything management should know.
            </p>
            <textarea
              id="job-card-notes"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="e.g. Store room 2 was locked, so the floors there were not mopped."
              className="mt-2 w-full rounded-xl border border-border bg-surface-subtle px-3 py-3 text-sm text-foreground outline-none transition focus:border-primary"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive"
            >
              {error}
            </div>
          )}
          {savedNotice && !error && (
            <div
              role="status"
              className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
            >
              {savedNotice}
            </div>
          )}

          {/* Actions */}
          {link.status === 'ACTIVE' ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void acknowledge()}
                disabled={busy !== null}
                className="min-h-[52px] w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
              >
                {busy === 'acknowledge' ? 'Accepting…' : 'Accept job card'}
              </button>
              <p className="text-center text-[11px] text-muted-foreground">
                Accept the card first, then you can tick your duties and mark the work done.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void saveProgress()}
                disabled={busy !== null}
                className="min-h-[52px] w-full rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold text-foreground transition hover:bg-surface-subtle disabled:opacity-60"
              >
                {busy === 'progress' ? 'Saving…' : 'Save progress'}
              </button>

              {!confirming ? (
                <button
                  type="button"
                  onClick={handleMarkDoneClick}
                  disabled={busy !== null}
                  className="min-h-[52px] w-full rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-60"
                >
                  Mark done
                </button>
              ) : (
                <div className="rounded-2xl border border-destructive/30 bg-destructive-soft p-4">
                  <p className="text-sm font-semibold text-destructive">
                    Mark this work done and submit it for review? This link will stop working
                    afterwards.
                  </p>
                  <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => void markDone()}
                      disabled={busy !== null}
                      className="min-h-[48px] flex-1 rounded-xl bg-destructive px-4 py-3 text-sm font-semibold text-destructive-foreground transition hover:opacity-90 disabled:opacity-60"
                    >
                      {busy === 'complete' ? 'Submitting…' : 'Yes, mark done'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirming(false)}
                      disabled={busy !== null}
                      className="min-h-[48px] flex-1 rounded-xl border border-destructive/40 bg-card px-4 py-3 text-sm font-semibold text-destructive transition hover:opacity-90 disabled:opacity-60"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {link.expiresAt && (
            <p className="text-center text-[11px] text-muted-foreground">
              This link works until {formatDate(link.expiresAt)}.
            </p>
          )}
        </div>
      )}

      {phase === 'finished' && (
        <div className="mt-8 space-y-5">
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600 dark:text-emerald-300"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-semibold text-emerald-700 dark:text-emerald-300">
                  Work submitted for review.
                </h2>
                <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">
                  This link is now closed.
                </p>
              </div>
            </div>
            {closedMessage && (
              <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-300">{closedMessage}</p>
            )}
          </div>

          {recorded && (
            <div className="rounded-2xl border border-border bg-card p-5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Recorded details
              </p>
              <div className="mt-3 flex items-start justify-between gap-3 text-sm">
                <span className="text-muted-foreground">Name</span>
                <span className="text-right font-medium text-foreground">
                  {recorded.name || 'Not recorded'}
                </span>
              </div>
              <div className="mt-1.5 flex items-start justify-between gap-3 text-sm">
                <span className="text-muted-foreground">Duties</span>
                <span className="text-right font-medium text-foreground">
                  {recorded.dutyStatuses.filter((duty) => duty.status === 'Completed').length} of{' '}
                  {recorded.dutyStatuses.length} marked completed
                </span>
              </div>
              {recorded.dutyStatuses.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {recorded.dutyStatuses.map((duty, index) => {
                    const done = duty.status === 'Completed';
                    return (
                      <li key={`${duty.title}-${index}`} className="flex items-center gap-2 text-xs">
                        {done ? (
                          <Check
                            className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-300"
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                        )}
                        <span className="flex-1 text-foreground">{duty.title}</span>
                        <span
                          className={`font-semibold ${
                            done ? 'text-emerald-700 dark:text-emerald-300' : 'text-destructive'
                          }`}
                        >
                          {duty.status}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Notes
                </p>
                <p className="mt-1 text-sm text-foreground">{recorded.notes || 'No notes recorded.'}</p>
              </div>
            </div>
          )}
        </div>
      )}

      {phase === 'dead' && (
        <div className="mt-8 rounded-2xl border border-destructive/30 bg-destructive-soft p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-destructive">
                This link can no longer be used.
              </h2>
              <p className="mt-2 text-sm text-destructive">{deadMessage}</p>
              <p className="mt-3 text-xs text-destructive">
                If you still need this job card, ask the facility to send you a new link.
              </p>
            </div>
          </div>
        </div>
      )}

      <footer className="mt-12 border-t border-border pt-6 text-[11px] text-muted-foreground">
        <p className="font-semibold text-foreground">Calyvia Wellness Center</p>
        <p className="mt-1">
          Ruiru, Mugutha · +254 700 534 306 · calyviawellness@gmail.com · calyviawellness.co.ke
        </p>
      </footer>
    </main>
  );
}
