import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  Archive,
  ArrowLeft,
  Calendar as CalendarIcon,
  CheckCircle2,
  CheckSquare,
  Circle,
  Link2,
  Mail,
  Moon,
  PenSquare,
  Plus,
  RefreshCw,
  Reply,
  Search,
  Send,
  Settings,
  Star,
  Sun,
  Sunrise,
  Trash2,
  Unlink,
  Wifi,
  WifiOff,
  X
} from 'lucide-react';
import type {
  SanitizedMessage,
  ThreadSummary
} from '../../src/shared/types';
import {
  escapeHtml,
  MobileClient,
  type MobileBootstrapData,
  type MobileMailFilter
} from './api/client';

function formatLocalDateTimeInput(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function sanitizeMobileHtml(rawHtml?: string | null, fallbackText?: string | null): string {
  const source = rawHtml?.trim()
    ? rawHtml
    : `<p>${escapeHtml(fallbackText || '').replace(/\r?\n/g, '<br/>')}</p>`;
  const clean = DOMPurify.sanitize(source, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['style', 'form', 'iframe', 'object', 'embed', 'video', 'audio'],
    ADD_ATTR: ['target', 'rel']
  });
  return clean.replace(/<a\s+/gi, '<a target="_blank" rel="noopener noreferrer" ');
}

type MobileTab = 'briefing' | 'mail' | 'calendar' | 'tasks' | 'settings';

export interface MobileAppProps {
  fetchImpl?: typeof fetch;
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  return sameDay
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function MobileApp({ fetchImpl }: MobileAppProps = {}): React.ReactElement {
  const client = useMemo(() => new MobileClient(fetchImpl), [fetchImpl]);

  const [activeTab, setActiveTab] = useState<MobileTab>('mail');
  const [data, setData] = useState<MobileBootstrapData | null>(null);
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [mailView, setMailView] = useState<MobileMailFilter>('unified_inbox');
  const [searchText, setSearchText] = useState('');
  const [activeThread, setActiveThread] = useState<ThreadSummary | null>(null);
  const [activeMessages, setActiveMessages] = useState<SanitizedMessage[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Composer sheet
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeAccountId, setComposeAccountId] = useState<string>('');
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [composeReplyThreadId, setComposeReplyThreadId] = useState<string | undefined>(undefined);

  // Event creation sheet
  const [eventOpen, setEventOpen] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [eventStart, setEventStart] = useState(() => {
    const d = new Date();
    d.setMinutes(0, 0, 0);
    d.setHours(d.getHours() + 1);
    return formatLocalDateTimeInput(d);
  });

  // Tasks quick-add
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'medium' | 'high'>('medium');

  // Pairing settings
  const savedPair = client.getPairing();
  const [serverUrl, setServerUrl] = useState(savedPair?.serverUrl ?? '');
  const [pairingToken, setPairingToken] = useState(savedPair?.token ?? '');
  const [pairStatus, setPairStatus] = useState<string | null>(null);
  const [pairError, setPairError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [paired, setPaired] = useState(client.isPaired());
  const threadRequestSeq = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const refreshThreadsOnly = useCallback(
    async (view: MobileMailFilter, query: string) => {
      const seq = ++threadRequestSeq.current;
      try {
        const list = await client.listThreads({ view, search: query.trim() || undefined });
        if (seq === threadRequestSeq.current) {
          setThreads(list);
          setApiError(null);
        }
      } catch (err) {
        if (seq === threadRequestSeq.current) {
          setApiError(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [client]
  );

  const refreshAll = useCallback(async () => {
    setSyncing(true);
    try {
      const boot = await client.bootstrap();
      setData(boot);
      setPaired(client.isPaired());
      setApiError(null);
      await refreshThreadsOnly(mailView, searchText);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setApiError(msg);
      setPairError(msg);
    } finally {
      setSyncing(false);
    }
  }, [client, mailView, searchText, refreshThreadsOnly]);

  // Initial bootstrap once
  useEffect(() => {
    void (async () => {
      setSyncing(true);
      try {
        const boot = await client.bootstrap();
        setData(boot);
        setThreads(boot.threads);
        setPaired(client.isPaired());
        setApiError(null);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : String(err));
      } finally {
        setSyncing(false);
      }
    })();
  }, [client]);

  // Debounced thread list refresh on filter/search changes without re-running full bootstrap
  useEffect(() => {
    const timer = setTimeout(() => {
      void refreshThreadsOnly(mailView, searchText);
    }, searchText ? 220 : 0);
    return () => clearTimeout(timer);
  }, [mailView, searchText, refreshThreadsOnly]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const openThread = async (thread: ThreadSummary): Promise<void> => {
    setActiveThread(thread);
    try {
      const msgs = await client.getThread(thread.threadId);
      setActiveMessages(msgs);
      if (thread.unreadCount > 0) {
        await client.updateThreadFlags(thread.threadId, { isRead: true });
        setThreads((prev) =>
          prev.map((t) => (t.threadId === thread.threadId ? { ...t, unreadCount: 0 } : t))
        );
      }
      setApiError(null);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to open thread');
    }
  };

  const handleArchiveActive = async (): Promise<void> => {
    if (!activeThread) return;
    try {
      await client.updateThreadFlags(activeThread.threadId, { isArchived: true });
      setActiveThread(null);
      setActiveMessages([]);
      await refreshAll();
      showToast('Thread archived');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to archive thread');
    }
  };

  const handleTrashActive = async (): Promise<void> => {
    if (!activeThread) return;
    try {
      await client.updateThreadFlags(activeThread.threadId, { isTrashed: true });
      setActiveThread(null);
      setActiveMessages([]);
      await refreshAll();
      showToast('Moved to Trash');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to move to trash');
    }
  };

  const handleToggleStar = async (thread: ThreadSummary): Promise<void> => {
    const next = !thread.isStarred;
    try {
      await client.updateThreadFlags(thread.threadId, { isStarred: next });
      setThreads((prev) =>
        prev.map((t) => (t.threadId === thread.threadId ? { ...t, isStarred: next } : t))
      );
      if (activeThread?.threadId === thread.threadId) {
        setActiveThread({ ...activeThread, isStarred: next });
      }
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to update star');
    }
  };

  const handleSendMail = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const toList = composeTo
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((email) => ({ email }));
    if (toList.length === 0) return;
    const defaultAccId = composeAccountId || data?.accounts[0]?.id || 'local-work';
    try {
      await client.sendMail({
        accountId: defaultAccId,
        to: toList,
        subject: composeSubject.trim() || '(No Subject)',
        bodyText: composeBody,
        bodyHtml: `<p>${escapeHtml(composeBody).replace(/\r?\n/g, '<br/>')}</p>`,
        inReplyToThreadId: composeReplyThreadId
      });
      setComposeOpen(false);
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setComposeAccountId('');
      setComposeReplyThreadId(undefined);
      await refreshAll();
      showToast('Email sent');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to send email');
    }
  };

  const handleCreateEvent = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    const cal = data?.calendars.find((c) => !c.readOnly) ?? data?.calendars[0];
    if (!cal) return;
    const startDate = new Date(eventStart);
    if (Number.isNaN(startDate.getTime())) {
      setApiError('Please choose a valid event date and time.');
      return;
    }
    const endDate = new Date(startDate.getTime() + 60 * 60 * 1000);
    try {
      await client.saveEvent({
        accountId: cal.accountId,
        calendarId: cal.id,
        title: eventTitle.trim(),
        location: eventLocation.trim(),
        startAt: startDate.toISOString(),
        endAt: endDate.toISOString(),
        isAllDay: false
      });
      setEventOpen(false);
      setEventTitle('');
      setEventLocation('');
      await refreshAll();
      showToast('Event added');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to create event');
    }
  };

  const handleAddTask = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      await client.saveTask({ title: newTaskTitle.trim(), priority: newTaskPriority });
      setNewTaskTitle('');
      await refreshAll();
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Failed to save task');
    }
  };

  const handlePairConnect = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    setPairError(null);
    setPairStatus(null);
    try {
      const boot = await client.pair(serverUrl, pairingToken);
      setActiveThread(null);
      setActiveMessages([]);
      setMailView('unified_inbox');
      setSearchText('');
      setData(boot);
      setThreads(boot.threads);
      setPaired(true);
      setApiError(null);
      setPairStatus('Connected to Desktop Companion Server!');
      showToast('Paired with OneNetwork Mail Desktop');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to connect';
      setPairError(msg);
      setApiError(msg);
    }
  };

  const handleDisconnect = async (): Promise<void> => {
    client.disconnect();
    setPaired(false);
    setActiveThread(null);
    setActiveMessages([]);
    setApiError(null);
    setPairStatus('Switched to Standalone Local Mode.');
    await refreshAll();
  };

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ backgroundColor: 'var(--m-bg)', color: 'var(--m-text)' }}
    >
      {/* Mobile Header */}
      <header
        className="safe-top flex shrink-0 items-center justify-between border-b px-4 pb-3"
        style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-xs font-bold text-white shadow">
            ON
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight">OneNetwork Mail</div>
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              {paired ? (
                <>
                  <Wifi className="h-3 w-3 text-emerald-400" />
                  <span>Connected to Desktop</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3 text-amber-400" />
                  <span>Standalone Mode</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          aria-label="Sync now"
          onClick={async () => {
            try {
              await client.syncNow();
              await refreshAll();
              showToast('Synced');
            } catch (err) {
              setApiError(err instanceof Error ? err.message : 'Sync failed');
            }
          }}
          className="flex h-9 w-9 items-center justify-center rounded-xl border text-slate-400 active:scale-95"
          style={{ borderColor: 'var(--m-border)' }}
        >
          <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin text-indigo-400' : ''}`} />
        </button>
      </header>

      {apiError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 border-b border-rose-500/30 bg-rose-500/15 px-4 py-2 text-xs text-rose-200"
        >
          <span className="truncate">{apiError}</span>
          <div className="flex shrink-0 items-center gap-2">
            {activeTab !== 'settings' && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="rounded bg-rose-500/30 px-2 py-0.5 font-semibold text-white"
              >
                Settings
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setApiError(null)}
              className="text-rose-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Main Scrollable Content */}
      <main className="relative flex-1 overflow-y-auto px-4 py-3">
        {activeTab === 'briefing' && data && (
          <div className="space-y-4">
            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
            >
              <div className="text-xs font-medium uppercase tracking-wide text-indigo-400">
                Daily Briefing
              </div>
              <h1 className="mt-1 text-lg font-bold">{data.briefing.greeting}</h1>
              <p className="mt-1.5 text-sm text-slate-400">{data.briefing.summary}</p>

              <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-xl bg-indigo-500/10 p-2.5">
                  <div className="text-lg font-bold text-indigo-400">
                    {data.briefing.stats.meetingsToday}
                  </div>
                  <div className="text-[11px] text-slate-400">Meetings</div>
                </div>
                <div className="rounded-xl bg-emerald-500/10 p-2.5">
                  <div className="text-lg font-bold text-emerald-400">
                    {data.briefing.stats.unreadVipCount}
                  </div>
                  <div className="text-[11px] text-slate-400">Unread</div>
                </div>
                <div className="rounded-xl bg-amber-500/10 p-2.5">
                  <div className="text-lg font-bold text-amber-400">
                    {data.briefing.stats.openTasksCount}
                  </div>
                  <div className="text-[11px] text-slate-400">Open Tasks</div>
                </div>
              </div>
            </div>

            {data.briefing.meetings.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  Today&apos;s Meetings
                </h2>
                {data.briefing.meetings.map((ev) => (
                  <div
                    key={ev.occurrenceId}
                    className="rounded-xl border p-3"
                    style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{ev.title}</span>
                      <span className="text-xs text-indigo-400">{formatShortTime(ev.startAt)}</span>
                    </div>
                    {ev.location && <div className="mt-0.5 text-xs text-slate-400">{ev.location}</div>}
                  </div>
                ))}
              </section>
            )}
          </div>
        )}

        {activeTab === 'mail' && !activeThread && (
          <div className="space-y-3 pb-16">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                aria-label="Search mail"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search across all accounts..."
                className="h-10 w-full rounded-xl border pl-9 pr-3 text-sm outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
              />
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {(
                [
                  ['unified_inbox', 'Inbox'],
                  ['starred', 'Starred'],
                  ['sent', 'Sent'],
                  ['archive', 'Archive']
                ] as Array<[MobileMailFilter, string]>
              ).map(([view, label]) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => setMailView(view)}
                  className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    mailView === view
                      ? 'bg-indigo-600 text-white'
                      : 'border text-slate-400'
                  }`}
                  style={mailView === view ? undefined : { borderColor: 'var(--m-border)' }}
                >
                  {label}
                </button>
              ))}
            </div>

            {threads.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No messages in this view.
              </div>
            ) : (
              <div className="space-y-2">
                {threads.map((t) => (
                  <div
                    key={t.threadId}
                    onClick={() => void openThread(t)}
                    className="cursor-pointer rounded-2xl border p-3.5 active:scale-[0.99]"
                    style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: t.accountColor || '#6366f1' }}
                        />
                        <span
                          className={`truncate text-sm ${
                            t.unreadCount > 0 ? 'font-bold' : 'font-medium text-slate-300'
                          }`}
                        >
                          {t.participants[0]?.name || t.participants[0]?.email || t.accountEmail}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-[11px] text-slate-400">
                          {formatShortTime(t.latestDate)}
                        </span>
                        <button
                          type="button"
                          aria-label={t.isStarred ? 'Unstar thread' : 'Star thread'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleStar(t);
                          }}
                          className="text-slate-400"
                        >
                          <Star
                            className={`h-4 w-4 ${t.isStarred ? 'fill-amber-400 text-amber-400' : ''}`}
                          />
                        </button>
                      </div>
                    </div>
                    <div
                      className={`mt-1 truncate text-sm ${
                        t.unreadCount > 0 ? 'font-semibold' : 'text-slate-300'
                      }`}
                    >
                      {t.subject}
                    </div>
                    <div className="mt-0.5 line-clamp-2 text-xs text-slate-400">{t.snippet}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Floating Compose Button */}
            <button
              type="button"
              aria-label="Compose email"
              onClick={() => {
                setComposeTo('');
                setComposeSubject('');
                setComposeBody('');
                setComposeReplyThreadId(undefined);
                setComposeOpen(true);
              }}
              className="fixed bottom-20 right-5 z-20 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-xl shadow-indigo-600/30 active:scale-95"
            >
              <PenSquare className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Thread Reader View */}
        {activeTab === 'mail' && activeThread && (
          <div className="space-y-3 pb-6">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Back to inbox"
                onClick={() => {
                  setActiveThread(null);
                  setActiveMessages([]);
                }}
                className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--m-border)' }}
              >
                <ArrowLeft className="h-4 w-4" />
                Back
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Reply"
                  onClick={() => {
                    const last = activeMessages[activeMessages.length - 1];
                    setComposeAccountId(activeThread.accountId);
                    setComposeTo(last?.fromEmail || '');
                    setComposeSubject(
                      activeThread.subject.startsWith('Re:')
                        ? activeThread.subject
                        : `Re: ${activeThread.subject}`
                    );
                    setComposeBody('');
                    setComposeReplyThreadId(activeThread.threadId);
                    setComposeOpen(true);
                  }}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border text-indigo-400"
                  style={{ borderColor: 'var(--m-border)' }}
                >
                  <Reply className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Archive thread"
                  onClick={() => void handleArchiveActive()}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border text-slate-300"
                  style={{ borderColor: 'var(--m-border)' }}
                >
                  <Archive className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Trash thread"
                  onClick={() => void handleTrashActive()}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border text-rose-400"
                  style={{ borderColor: 'var(--m-border)' }}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            <h1 className="text-base font-bold">{activeThread.subject}</h1>

            {activeMessages.map((m) => (
              <article
                key={m.id}
                className="rounded-2xl border p-4"
                style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold">{m.fromName || m.fromEmail}</span>
                  <span className="text-slate-400">{formatShortTime(m.date)}</span>
                </div>
                <div className="text-[11px] text-slate-400">{m.fromEmail}</div>
                <div
                  className="prose prose-invert mt-3 max-w-none text-sm leading-relaxed"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeMobileHtml(m.sanitizedHtml, m.bodyText)
                  }}
                />
              </article>
            ))}
          </div>
        )}

        {activeTab === 'calendar' && (
          <div className="space-y-3 pb-16">
            <div className="flex items-center justify-between">
              <h1 className="text-base font-bold">Upcoming Schedule</h1>
              <button
                type="button"
                onClick={() => setEventOpen(true)}
                className="flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                New Event
              </button>
            </div>

            {!data || data.events.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No upcoming events scheduled.
              </div>
            ) : (
              data.events.map((ev) => (
                <div
                  key={ev.occurrenceId}
                  className="rounded-2xl border p-3.5"
                  style={{
                    backgroundColor: 'var(--m-panel)',
                    borderColor: 'var(--m-border)',
                    borderLeftWidth: 4,
                    borderLeftColor: ev.calendarColor || '#6366f1'
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold">{ev.title}</div>
                    <div className="shrink-0 text-xs font-medium text-indigo-400">
                      {formatShortTime(ev.startAt)}
                    </div>
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {ev.calendarName} {ev.location ? `· ${ev.location}` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'tasks' && (
          <div className="space-y-3 pb-6">
            <h1 className="text-base font-bold">Tasks</h1>
            <form onSubmit={(e) => void handleAddTask(e)} className="flex gap-2">
              <input
                type="text"
                aria-label="New task"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Add a task..."
                className="h-10 flex-1 rounded-xl border px-3 text-sm outline-none focus:border-indigo-500"
                style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
              />
              <select
                aria-label="Task priority"
                value={newTaskPriority}
                onChange={(e) => setNewTaskPriority(e.target.value as 'low' | 'medium' | 'high')}
                className="h-10 rounded-xl border px-2 text-xs"
                style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
              >
                <option value="low">Low</option>
                <option value="medium">Med</option>
                <option value="high">High</option>
              </select>
              <button
                type="submit"
                aria-label="Add task"
                className="flex h-10 items-center justify-center rounded-xl bg-indigo-600 px-3.5 text-xs font-semibold text-white"
              >
                Add
              </button>
            </form>

            <div className="space-y-2">
              {(data?.tasks ?? []).map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border p-3"
                  style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
                >
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await client.toggleTask(task.id);
                        await refreshAll();
                      } catch (err) {
                        setApiError(err instanceof Error ? err.message : 'Failed to update task');
                      }
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    {task.status === 'done' ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                    ) : (
                      <Circle className="h-5 w-5 shrink-0 text-slate-400" />
                    )}
                    <span
                      className={`truncate text-sm ${
                        task.status === 'done' ? 'text-slate-500 line-through' : 'font-medium'
                      }`}
                    >
                      {task.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete task ${task.title}`}
                    onClick={async () => {
                      try {
                        await client.deleteTask(task.id);
                        await refreshAll();
                      } catch (err) {
                        setApiError(err instanceof Error ? err.message : 'Failed to delete task');
                      }
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-4 pb-6">
            <div
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
            >
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-indigo-400" />
                <h2 className="text-sm font-semibold">Pair with OneNetwork Mail Desktop</h2>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Open <strong>Settings → Mobile Companion</strong> on your Windows, MacBook, or Ubuntu
                desktop app and paste the URL &amp; Pairing Token below.
              </p>

              <form onSubmit={(e) => void handlePairConnect(e)} className="mt-3 space-y-3">
                <div>
                  <label htmlFor="m-server-url" className="mb-1 block text-xs text-slate-400">
                    Companion Server URL
                  </label>
                  <input
                    id="m-server-url"
                    aria-label="Companion Server URL"
                    type="url"
                    value={serverUrl}
                    onChange={(e) => setServerUrl(e.target.value)}
                    placeholder="http://192.168.1.20:3847"
                    className="h-10 w-full rounded-xl border px-3 text-sm"
                    style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
                  />
                </div>
                <div>
                  <label htmlFor="m-pair-token" className="mb-1 block text-xs text-slate-400">
                    Pairing Token
                  </label>
                  <input
                    id="m-pair-token"
                    aria-label="Pairing Token"
                    type="password"
                    value={pairingToken}
                    onChange={(e) => setPairingToken(e.target.value)}
                    placeholder="Paste pairing token..."
                    className="h-10 w-full rounded-xl border px-3 text-sm"
                    style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-xs font-semibold text-white"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Connect to Desktop
                  </button>
                  {paired && (
                    <button
                      type="button"
                      onClick={() => void handleDisconnect()}
                      className="flex h-10 items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold text-rose-400"
                      style={{ borderColor: 'var(--m-border)' }}
                    >
                      <Unlink className="h-3.5 w-3.5" />
                      Disconnect
                    </button>
                  )}
                </div>

                {pairStatus && (
                  <div className="rounded-xl bg-emerald-500/15 px-3 py-2 text-xs text-emerald-300">
                    {pairStatus}
                  </div>
                )}
                {pairError && (
                  <div className="rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-300">
                    {pairError}
                  </div>
                )}
              </form>
            </div>

            <div
              className="flex items-center justify-between rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
            >
              <div>
                <div className="text-sm font-semibold">Appearance</div>
                <div className="text-xs text-slate-400">
                  {darkMode ? 'Dark Slate theme' : 'Clean Light theme'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDarkMode((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium"
                style={{ borderColor: 'var(--m-border)' }}
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                Toggle
              </button>
            </div>

            <div
              className="rounded-2xl border p-4 text-xs text-slate-400"
              style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
            >
              <div className="font-semibold text-slate-200">OneNetwork Mail Mobile v2.0.0</div>
              <p className="mt-1">
                Published by <strong>Salman Yahya · OneNetwork Tech (Sweden)</strong> · Free &amp; Open
                Source (MIT License). On iPhone Safari, tap Share → <strong>Add to Home Screen</strong>{' '}
                for a full-screen native app experience.
              </p>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Tab Navigation */}
      <nav
        role="tablist"
        aria-label="Mobile Navigation"
        className="safe-bottom grid shrink-0 grid-cols-5 border-t pt-2"
        style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
      >
        {(
          [
            ['briefing', 'Briefing', Sunrise],
            ['mail', 'Mail', Mail],
            ['calendar', 'Calendar', CalendarIcon],
            ['tasks', 'Tasks', CheckSquare],
            ['settings', 'Settings', Settings]
          ] as Array<[MobileTab, string, React.ComponentType<{ className?: string }>]>
        ).map(([id, label, Icon]) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={active}
              type="button"
              onClick={() => {
                setActiveTab(id);
                if (id !== 'mail') setActiveThread(null);
              }}
              className={`flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium ${
                active ? 'text-indigo-400' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Compose Sheet */}
      {composeOpen && (
        <div className="fixed inset-0 z-40 flex items-end bg-slate-950/75 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleSendMail(e)}
            className="safe-bottom w-full rounded-t-3xl border-t p-4 shadow-2xl"
            style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
          >
            <div className="flex items-center justify-between pb-3">
              <span className="text-sm font-semibold">New Email</span>
              <button
                type="button"
                aria-label="Close composer"
                onClick={() => setComposeOpen(false)}
                className="p-1 text-slate-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2.5">
              <input
                aria-label="To"
                type="text"
                required
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="To (comma-separated emails)"
                className="h-10 w-full rounded-xl border px-3 text-sm"
                style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
              />
              <input
                aria-label="Subject"
                type="text"
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Subject"
                className="h-10 w-full rounded-xl border px-3 text-sm"
                style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
              />
              <textarea
                aria-label="Message"
                rows={5}
                value={composeBody}
                onChange={(e) => setComposeBody(e.target.value)}
                placeholder="Write your message..."
                className="w-full rounded-xl border p-3 text-sm"
                style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
              />
              <button
                type="submit"
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 text-sm font-semibold text-white"
              >
                <Send className="h-4 w-4" />
                Send
              </button>
            </div>
          </form>
        </div>
      )}

      {/* New Event Sheet */}
      {eventOpen && (
        <div className="fixed inset-0 z-40 flex items-end bg-slate-950/75 backdrop-blur-sm">
          <form
            onSubmit={(e) => void handleCreateEvent(e)}
            className="safe-bottom w-full rounded-t-3xl border-t p-4 shadow-2xl"
            style={{ backgroundColor: 'var(--m-panel)', borderColor: 'var(--m-border)' }}
          >
            <div className="flex items-center justify-between pb-3">
              <span className="text-sm font-semibold">New Calendar Event</span>
              <button
                type="button"
                aria-label="Close event sheet"
                onClick={() => setEventOpen(false)}
                className="p-1 text-slate-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2.5">
              <input
                aria-label="Event title"
                type="text"
                required
                value={eventTitle}
                onChange={(e) => setEventTitle(e.target.value)}
                placeholder="Event title"
                className="h-10 w-full rounded-xl border px-3 text-sm"
                style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
              />
              <input
                aria-label="Event start"
                type="datetime-local"
                value={eventStart}
                onChange={(e) => setEventStart(e.target.value)}
                className="h-10 w-full rounded-xl border px-3 text-sm"
                style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
              />
              <input
                aria-label="Event location"
                type="text"
                value={eventLocation}
                onChange={(e) => setEventLocation(e.target.value)}
                placeholder="Location or video link (optional)"
                className="h-10 w-full rounded-xl border px-3 text-sm"
                style={{ backgroundColor: 'var(--m-bg)', borderColor: 'var(--m-border)' }}
              />
              <button
                type="submit"
                className="flex h-11 w-full items-center justify-center rounded-xl bg-indigo-600 text-sm font-semibold text-white"
              >
                Save Event
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast Banner */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
