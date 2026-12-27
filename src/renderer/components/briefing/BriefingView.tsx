import React, { useEffect } from 'react';
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CheckCircle2,
  Circle,
  Crown,
  RefreshCw,
  Sparkles,
  Sunrise,
  Video
} from 'lucide-react';
import { useAppStore } from '../../store/appStore';

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

export function BriefingView(): React.ReactElement {
  const briefing = useAppStore((s) => s.briefing);
  const briefingLoading = useAppStore((s) => s.briefingLoading);
  const refreshBriefing = useAppStore((s) => s.refreshBriefing);
  const scheduleFocusTime = useAppStore((s) => s.scheduleFocusTime);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const selectThread = useAppStore((s) => s.selectThread);
  const toggleTask = useAppStore((s) => s.toggleTask);
  const dismissFollowUp = useAppStore((s) => s.dismissFollowUp);
  const snoozeFollowUp = useAppStore((s) => s.snoozeFollowUp);

  useEffect(() => {
    if (!briefing) {
      void refreshBriefing(false);
    }
  }, [briefing, refreshBriefing]);

  const data = briefing;
  const todayLabel = new Date().toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric'
  });

  return (
    <div
      className="flex-1 overflow-y-auto p-6"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Hero Greeting & AI Summary */}
        <section
          className="rounded-2xl border p-5"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
                <Sunrise className="h-4 w-4" />
                <span>Daily Briefing · {todayLabel}</span>
              </div>
              <h1 className="mt-1 text-2xl font-bold">{data?.greeting ?? 'Good morning'}</h1>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={briefingLoading}
                onClick={() => void refreshBriefing(false)}
                className="flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium hover:border-indigo-500/50 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${briefingLoading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
              <button
                type="button"
                disabled={briefingLoading}
                onClick={() => void refreshBriefing(true)}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600/20 px-3 py-1.5 text-xs font-semibold text-indigo-300 transition hover:bg-indigo-600 hover:text-white disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                AI Enhance
              </button>
              <button
                type="button"
                onClick={() => void scheduleFocusTime(7)}
                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
              >
                <Calendar className="h-3.5 w-3.5" />
                Protect Focus Time
              </button>
            </div>
          </div>

          <div
            className="mt-4 rounded-xl border border-indigo-500/25 bg-indigo-500/10 p-3.5 text-sm leading-relaxed text-slate-200"
          >
            <div className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              <span>
                Executive Overview {data?.usedLocalFallback ? '(Instant Offline)' : '(AI Enhanced)'}
              </span>
            </div>
            <p>{data?.summary ?? 'Loading your daily briefing...'}</p>
          </div>

          {/* KPI Strip */}
          {data && (
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border p-3" style={{ backgroundColor: 'var(--bg-app)' }}>
                <div className="text-[11px] text-slate-400">Meetings Today</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-bold">{data.stats.meetingsToday}</span>
                  {data.stats.conflictCount > 0 && (
                    <span className="text-[11px] font-semibold text-amber-400">
                      {data.stats.conflictCount} overlap
                    </span>
                  )}
                </div>
              </div>
              <div className="rounded-xl border p-3" style={{ backgroundColor: 'var(--bg-app)' }}>
                <div className="text-[11px] text-slate-400">Unread VIPs</div>
                <div className="mt-1 text-xl font-bold text-amber-400">
                  {data.stats.unreadVipCount}
                </div>
              </div>
              <div className="rounded-xl border p-3" style={{ backgroundColor: 'var(--bg-app)' }}>
                <div className="text-[11px] text-slate-400">Due Follow-Ups</div>
                <div className="mt-1 text-xl font-bold text-rose-400">
                  {data.stats.dueFollowUpCount}
                </div>
              </div>
              <div className="rounded-xl border p-3" style={{ backgroundColor: 'var(--bg-app)' }}>
                <div className="text-[11px] text-slate-400">Open Tasks</div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="text-xl font-bold text-emerald-400">
                    {data.stats.openTasksCount}
                  </span>
                  {data.stats.highPriorityTasksCount > 0 && (
                    <span className="text-[11px] text-rose-400">
                      {data.stats.highPriorityTasksCount} high
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Two-Column Action Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Schedule + Open Tasks */}
          <div className="space-y-6">
            <section
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-panel)' }}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Today&apos;s Schedule</h2>
                <button
                  type="button"
                  onClick={() => setActiveView('calendar')}
                  className="text-xs font-medium text-indigo-400 hover:underline"
                >
                  Open Calendar
                </button>
              </div>
              {!data || data.meetings.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No meetings scheduled today.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.meetings.map((ev) => (
                    <div
                      key={ev.occurrenceId}
                      className="flex items-center justify-between gap-3 rounded-xl border p-3"
                      style={{
                        backgroundColor: 'var(--bg-app)',
                        borderLeftWidth: 3,
                        borderLeftColor: ev.calendarColor
                      }}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold">{ev.title}</span>
                          {ev.conflictCount > 0 && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              Overlap
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {ev.isAllDay
                            ? 'All day'
                            : `${formatTime(ev.startAt)} – ${formatTime(ev.endAt)}`}{' '}
                          · {ev.calendarName}
                        </div>
                      </div>
                      {ev.meetingUrl && (
                        <button
                          type="button"
                          onClick={() => void window.meridian.openExternalUrl(ev.meetingUrl!)}
                          className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600/20 px-2.5 py-1 text-[11px] font-medium text-indigo-300 hover:bg-indigo-600 hover:text-white"
                        >
                          <Video className="h-3 w-3" />
                          Join
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-panel)' }}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold">Priority Tasks</h2>
                <button
                  type="button"
                  onClick={() => setActiveView('calendar')}
                  className="text-xs font-medium text-indigo-400 hover:underline"
                >
                  Time-block in Calendar
                </button>
              </div>
              {!data || data.priorityTasks.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">All tasks completed!</p>
              ) : (
                <div className="space-y-1.5">
                  {data.priorityTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
                      style={{ backgroundColor: 'var(--bg-app)' }}
                    >
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleTask(task.id);
                          await refreshBriefing(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        {task.status === 'done' ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-slate-400 hover:text-emerald-400" />
                        )}
                        <span className="truncate font-medium">{task.title}</span>
                      </button>
                      <span className="shrink-0 text-[10px] uppercase text-slate-400">
                        {task.priority} · {task.durationMinutes}m
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right Column: Unread VIPs + Due Follow-Ups */}
          <div className="space-y-6">
            <section
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-panel)' }}
            >
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Crown className="h-4 w-4 text-amber-400" />
                  Unread VIP Emails
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveView('mail')}
                  className="text-xs font-medium text-indigo-400 hover:underline"
                >
                  Open Inbox
                </button>
              </div>
              {!data || data.vipUnreadThreads.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  Zero unread VIP emails waiting.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.vipUnreadThreads.map((t) => (
                    <button
                      key={t.threadId}
                      type="button"
                      onClick={() => {
                        setActiveView('mail');
                        void selectThread(t.threadId);
                      }}
                      className="w-full rounded-xl border p-3 text-left transition hover:border-indigo-500/50"
                      style={{ backgroundColor: 'var(--bg-app)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold">{t.subject}</span>
                        <span className="shrink-0 text-[10px] text-slate-400">
                          {t.participants[0]?.name || t.participants[0]?.email}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-[11px] text-slate-400">{t.snippet}</p>
                    </button>
                  ))}
                </div>
              )}
            </section>

            <section
              className="rounded-2xl border p-4"
              style={{ backgroundColor: 'var(--bg-panel)' }}
            >
              <h2 className="mb-3 flex items-center gap-1.5 text-sm font-semibold">
                <BellRing className="h-4 w-4 text-rose-400" />
                Due Follow-Ups
              </h2>
              {!data || data.dueFollowUps.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No overdue follow-up reminders.
                </p>
              ) : (
                <div className="space-y-2">
                  {data.dueFollowUps.map((fu) => (
                    <div
                      key={fu.id}
                      className="flex items-center justify-between gap-2 rounded-xl border p-3 text-xs"
                      style={{ backgroundColor: 'var(--bg-app)' }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActiveView('mail');
                          void selectThread(fu.threadId);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="truncate font-semibold">{fu.subject}</div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">
                          Waiting on {fu.recipientEmail}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await snoozeFollowUp(fu.id, 2);
                            await refreshBriefing(false);
                          }}
                          className="rounded-md border px-2 py-1 text-[10px] font-medium hover:border-indigo-500/50"
                        >
                          +2d
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await dismissFollowUp(fu.id);
                            await refreshBriefing(false);
                          }}
                          className="rounded-md bg-rose-500/15 px-2 py-1 text-[10px] font-medium text-rose-300 hover:bg-rose-500/25"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
