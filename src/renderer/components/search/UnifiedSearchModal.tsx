import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Mail, Search, Sparkles, X } from 'lucide-react';
import type { UnifiedSearchResults } from '../../../shared/types';
import { parseNaturalSearchQuery } from '../../../shared/nlParser';
import { useAppStore } from '../../store/appStore';

export function UnifiedSearchModal(): React.ReactElement | null {
  const searchOpen = useAppStore((s) => s.searchOpen);
  const searchInitialQuery = useAppStore((s) => s.searchInitialQuery);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const accounts = useAppStore((s) => s.accounts);
  const selectThread = useAppStore((s) => s.selectThread);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const setCalendarAnchorDate = useAppStore((s) => s.setCalendarAnchorDate);
  const openEventEditor = useAppStore((s) => s.openEventEditor);

  const [query, setQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState<string>('');
  const [results, setResults] = useState<UnifiedSearchResults>({ messages: [], events: [] });

  useEffect(() => {
    if (searchOpen && searchInitialQuery) {
      setQuery(searchInitialQuery);
      useAppStore.setState({ searchInitialQuery: '' });
    }
  }, [searchOpen, searchInitialQuery]);

  const parsedQuery = useMemo(() => parseNaturalSearchQuery(query), [query]);

  useEffect(() => {
    if (!searchOpen) return;
    if (!query.trim()) {
      setResults({ messages: [], events: [] });
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      const data = await window.meridian.unifiedSearch(query.trim(), {
        accountIds: accountFilter ? [accountFilter] : undefined
      });
      if (!cancelled) setResults(data);
    }, 100);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchOpen, query, accountFilter]);

  if (!searchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 pt-16 backdrop-blur-xs"
      onClick={() => setSearchOpen(false)}
    >
      <div
        role="dialog"
        aria-label="Unified Search"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border shadow-2xl"
        style={{ backgroundColor: 'var(--bg-panel)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <Search className="h-4 w-4 text-indigo-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search emails and calendar events (e.g. from:elena is:unread last week)..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <select
            aria-label="Filter search by account"
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            className="rounded-lg border px-2 py-1 text-xs outline-none"
            style={{ backgroundColor: 'var(--bg-app)' }}
          >
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSearchOpen(false)}
            aria-label="Close search"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-500/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {parsedQuery.activeChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b px-4 py-2 text-[11px]">
            <Sparkles className="h-3 w-3 text-indigo-400" />
            {parsedQuery.activeChips.map((chip) => (
              <span
                key={chip}
                className="rounded-full bg-indigo-500/15 px-2 py-0.5 font-medium text-indigo-300"
              >
                {chip}
              </span>
            ))}
          </div>
        )}

        <div className="max-h-[460px] overflow-y-auto p-3 text-xs">
          {!query.trim() ? (
            <div className="space-y-2 py-8 text-center text-slate-500">
              <p>Instant SQLite FTS5 &amp; natural-language search across every inbox and calendar.</p>
              <p className="text-[11px] text-slate-400">
                Try: <code className="rounded bg-slate-500/15 px-1.5 py-0.5">from:elena is:unread</code>{' '}
                · <code className="rounded bg-slate-500/15 px-1.5 py-0.5">has:attachment last week</code>{' '}
                · <code className="rounded bg-slate-500/15 px-1.5 py-0.5">is:vip today</code>
              </p>
            </div>
          ) : results.messages.length === 0 && results.events.length === 0 ? (
            <p className="py-10 text-center text-slate-500">No matches for &ldquo;{query}&rdquo;.</p>
          ) : (
            <div className="space-y-4">
              {results.messages.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <Mail className="h-3.5 w-3.5" />
                    Emails ({results.messages.length})
                  </p>
                  <div className="space-y-1">
                    {results.messages.map((t) => (
                      <button
                        key={t.threadId}
                        type="button"
                        onClick={() => {
                          setActiveView('mail');
                          void selectThread(t.threadId);
                          setSearchOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-indigo-600/15"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: t.accountColor }}
                            />
                            <span className="truncate font-semibold">{t.subject}</span>
                          </div>
                          <p className="mt-0.5 truncate text-slate-400">{t.snippet}</p>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {new Date(t.latestDate).toLocaleDateString()}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {results.events.length > 0 && (
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <Calendar className="h-3.5 w-3.5" />
                    Calendar Events ({results.events.length})
                  </p>
                  <div className="space-y-1">
                    {results.events.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => {
                          setActiveView('calendar');
                          void setCalendarAnchorDate(ev.startAt.slice(0, 10));
                          openEventEditor({
                            id: ev.id,
                            accountId: ev.accountId,
                            calendarId: ev.calendarId,
                            title: ev.title,
                            description: ev.description,
                            location: ev.location,
                            meetingUrl: ev.meetingUrl,
                            startAt: ev.baseStartAt ?? ev.startAt,
                            endAt: ev.baseEndAt ?? ev.endAt,
                            isAllDay: ev.isAllDay,
                            rrule: ev.rrule,
                            attendees: ev.attendees,
                            reminderMinutes: ev.reminderMinutes,
                            sourceMessageId: ev.sourceMessageId,
                            mirrorRuleId: ev.mirrorRuleId ?? null,
                            occurrenceOriginalStartAt: ev.rrule ? ev.startAt : undefined,
                            occurrenceOriginalEndAt: ev.rrule ? ev.endAt : undefined
                          });
                          setSearchOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left hover:bg-indigo-600/15"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-semibold">{ev.title}</div>
                          <p className="mt-0.5 truncate text-slate-400">
                            {ev.location || ev.description || 'Calendar event'}
                          </p>
                        </div>
                        <span className="shrink-0 text-[11px] text-slate-500">
                          {new Date(ev.startAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit'
                          })}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
