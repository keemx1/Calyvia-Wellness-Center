'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MessageSquare, RefreshCw, Search, Send, Users } from 'lucide-react';
import { ROLE_DISPLAY_NAMES, UserRole } from '@calyvia/shared';

export interface MessagesViewProps {
  token: string | null;
  apiUrl: string;
}

interface Contact {
  id: string;
  fullName: string;
  email: string | null;
  role: string | null;
}

interface MessageView {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  readAt: string | null;
  createdAt: string | null;
  mine: boolean;
}

interface UnreadSummary {
  total: number;
  bySender: Record<string, number>;
}

const POLL_MS = 15000;

const roleLabel = (role: string | null): string => {
  const value = String(role ?? '').trim();
  if (!value) return '';
  return ROLE_DISPLAY_NAMES[value as UserRole] ?? value.replace(/_/g, ' ').toLowerCase();
};

const timeLabel = (value: string | null): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

async function errorMessage(res: Response, fallback: string) {
  const body = await res.json().catch(() => null);
  return body?.message || fallback;
}

export default function MessagesView({ token, apiUrl }: MessagesViewProps) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [unread, setUnread] = useState<UnreadSummary>({ total: 0, bySender: {} });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [thread, setThread] = useState<MessageView[]>([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const authHeaders = useMemo(
    () => ({ Authorization: `Bearer ${token || ''}` }),
    [token],
  );

  const loadUnread = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${apiUrl}/messages/unread`, { headers: authHeaders });
      if (!res.ok) return;
      const data = await res.json();
      setUnread({ total: Number(data?.total ?? 0), bySender: data?.bySender ?? {} });
    } catch {
      /* a missed badge refresh must not disturb the conversation */
    }
  }, [apiUrl, authHeaders, token]);

  const loadThread = useCallback(async () => {
    if (!token || !selectedId) return;
    setLoadingThread(true);
    try {
      const res = await fetch(`${apiUrl}/messages/thread/${encodeURIComponent(selectedId)}`, {
        headers: authHeaders,
      });
      if (!res.ok) {
        setError(await errorMessage(res, 'The conversation could not be loaded.'));
        return;
      }
      const data = await res.json();
      setThread(Array.isArray(data) ? data : []);
      setError(null);
      void loadUnread();
    } catch {
      setError('The conversation could not be loaded.');
    } finally {
      setLoadingThread(false);
    }
  }, [apiUrl, authHeaders, loadUnread, selectedId, token]);

  // Contacts + unread badge, with the badge polled every 15 seconds.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${apiUrl}/messages/contacts`, { headers: authHeaders });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        setContacts(Array.isArray(data) ? data : []);
      } catch {
        /* contacts load again on the next poll */
      }
    })();
    void loadUnread();
    const interval = setInterval(() => void loadUnread(), POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [apiUrl, authHeaders, loadUnread, token]);

  // The open conversation is polled every 15 seconds while a colleague is selected.
  useEffect(() => {
    if (!token || !selectedId) return;
    void loadThread();
    const interval = setInterval(() => void loadThread(), POLL_MS);
    return () => clearInterval(interval);
  }, [loadThread, selectedId, token]);

  // Keep the newest message in view whenever the thread changes.
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ block: 'end' });
  }, [thread]);

  const visibleContacts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return contacts;
    return contacts.filter(
      (contact) =>
        contact.fullName.toLowerCase().includes(needle) ||
        String(contact.email ?? '').toLowerCase().includes(needle),
    );
  }, [contacts, search]);

  const selected = contacts.find((contact) => contact.id === selectedId) ?? null;

  const send = async () => {
    const body = draft.trim();
    if (!token || !selectedId || !body || sending) return;
    setSending(true);
    try {
      const res = await fetch(`${apiUrl}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ recipientId: selectedId, body }),
      });
      if (!res.ok) {
        setError(await errorMessage(res, 'The message could not be sent.'));
        return;
      }
      setDraft('');
      setError(null);
      await loadThread();
    } catch {
      setError('The message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6 rounded-2xl border border-border bg-card p-6 shadow-card sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <MessageSquare className="h-4 w-4 text-primary" />
            Staff Messages
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Internal chat between staff members of {`Calyvia Wellness Center`}. Colleagues are
            notified by SMS when you write to them.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-subtle px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">
            <MessageSquare className="h-3 w-3" />
            {unread.total > 0 ? `${unread.total} unread` : 'No unread messages'}
          </span>
          <button
            type="button"
            onClick={() => {
              void loadUnread();
              if (selectedId) void loadThread();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border px-2.5 py-1.5 text-xs text-muted-foreground transition hover:text-foreground"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingThread ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
        {/* Left: contact list */}
        <aside className="flex max-h-[70vh] flex-col rounded-2xl border border-border bg-surface">
          <div className="border-b border-border p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search colleagues..."
                className="w-full rounded-xl border border-border bg-surface-subtle py-2 pl-9 pr-3 text-xs text-foreground outline-none transition focus:border-primary"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto p-2">
            {visibleContacts.length === 0 && (
              <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-5 text-center text-xs text-muted-foreground">
                <Users className="mx-auto mb-2 h-5 w-5" />
                {contacts.length === 0
                  ? 'No colleagues are available to message.'
                  : 'No colleague matches your search.'}
              </div>
            )}
            {visibleContacts.map((contact) => {
              const count = unread.bySender[contact.id] ?? 0;
              const active = contact.id === selectedId;
              return (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => setSelectedId(contact.id)}
                  className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'text-foreground hover:bg-surface-subtle'
                  }`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      active ? 'bg-primary-foreground/15 text-primary-foreground' : 'bg-surface-subtle text-muted-foreground'
                    }`}
                  >
                    {contact.fullName.trim().charAt(0).toUpperCase() || '?'}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{contact.fullName}</span>
                    <span
                      className={`block truncate text-[10px] ${active ? 'text-primary-foreground/80' : 'text-muted-foreground'}`}
                    >
                      {roleLabel(contact.role)}
                    </span>
                  </span>
                  {count > 0 && (
                    <span
                      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[10px] font-semibold ${
                        active ? 'bg-primary-foreground text-primary' : 'bg-primary text-primary-foreground'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: conversation */}
        <section className="flex max-h-[70vh] flex-col rounded-2xl border border-border bg-surface">
          {!selected ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-8 text-center text-xs text-muted-foreground">
                <MessageSquare className="mx-auto mb-2 h-6 w-6 text-primary" />
                Select a colleague to start a conversation.
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-3 border-b border-border px-4 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-xs font-semibold text-muted-foreground">
                  {selected.fullName.trim().charAt(0).toUpperCase() || '?'}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-foreground">
                    {selected.fullName}
                  </div>
                  <div className="truncate text-[10px] text-muted-foreground">
                    {[roleLabel(selected.role), selected.email].filter(Boolean).join(' · ')}
                  </div>
                </div>
                {loadingThread && (
                  <Loader2 className="ml-auto h-3.5 w-3.5 animate-spin text-muted-foreground" />
                )}
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {thread.length === 0 && (
                  <div className="rounded-xl border border-dashed border-border bg-surface-subtle p-5 text-center text-xs text-muted-foreground">
                    No messages yet. Say hello to {selected.fullName.split(' ')[0]}.
                  </div>
                )}
                {thread.map((message) => (
                  <div
                    key={message.id}
                    className={`flex ${message.mine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-xs ${
                        message.mine
                          ? 'bg-primary text-primary-foreground'
                          : 'border border-border bg-surface-subtle text-foreground'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{message.body}</p>
                      <p
                        className={`mt-1 text-[10px] ${
                          message.mine ? 'text-primary-foreground/70' : 'text-muted-foreground'
                        }`}
                      >
                        {timeLabel(message.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
                <div ref={threadEndRef} />
              </div>

              <div className="border-t border-border p-3">
                <div className="flex items-end gap-2">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    rows={2}
                    placeholder={`Message ${selected.fullName}...`}
                    className="w-full resize-none rounded-xl border border-border bg-surface-subtle px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => void send()}
                    disabled={sending || !draft.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
                  >
                    {sending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Send
                  </button>
                </div>
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  Press Enter to send · Shift+Enter for a new line
                </p>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
