import React from 'react';
import { AlertTriangle, Calendar, Clock, Plus, Video } from 'lucide-react';
import { useAppStore } from '../../store/appStore';

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function isSameDay(iso: string, ref: Date): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

export function AgendaRail(): React.ReactElement {
  const todayEvents = useAppStore((s) => s.todayEvents);
  const openEventEditor = useAppStore((s) => s.openEventEditor);
  const setActiveView = useAppStore((s) => s.setActiveView);

  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);

  const todaysList = todayEvents.filter((e) => isSameDay(e.startAt, now));
  const tomorrowsList = todayEvents.filter((e) => isSameDay(e.startAt, tomorrow));
  const nextUpcoming = todaysList.find((e) => new Date(e.endAt).getTime() > now.getTime());

  const minutesUntilNext = nextUpcoming
    ? Math.round((new Date(nextUpcoming.startAt).getTime() - now.getTime()) / 60_000)
    : null;

  return (
    <aside
      aria-label="Today and Agenda"
      className="flex h-full w-72 shrink-0 flex-col border-l p-3"
      style={{ backgroundColor: 'var(--bg-sidebar)' }}
    >
      <div className="flex items-center justify-between pb-3">
        <div>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Today &amp; Agenda
          </h2>
          <p className="text-sm font-medium">
            {now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEventEditor()}
          title="Quick add event"
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600/15 text-indigo-400 hover:bg-indigo-600 hover:text-white"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {nextUpcoming && (
        <div
          className="mb-3 rounded-xl border p-3"
          style={{
            backgroundColor: 'var(--bg-panel)',
            borderLeftWidth: 3,
            borderLeftColor: nextUpcoming.calendarColor
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-medium text-indigo-400">
            <span className="flex items-center gap-1">
              <Clock className="h-3 w-3" />
              {minutesUntilNext !== null && minutesUntilNext <= 0
                ? 'Happening now'
                : minutesUntilNext !== null && minutesUntilNext < 180
                  ? `Up next in ${minutesUntilNext}m`
                  : 'Next today'}
            </span>
            <span>{formatTime(nextUpcoming.startAt)}</span>
          </div>
          <div className="mt-1 text-sm font-semibold">{nextUpcoming.title}</div>
          <div className="mt-0.5 text-xs text-slate-400">{nextUpcoming.calendarName}</div>
          {nextUpcoming.meetingUrl && (
            <button
              type="button"
              onClick={() => void window.meridian.openExternalUrl(nextUpcoming.meetingUrl!)}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Video className="h-3.5 w-3.5" />
              Join Meeting
            </button>
          )}
        </div>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Today ({todaysList.length})
          </p>
          {todaysList.length === 0 ? (
            <p className="rounded-lg border border-dashed p-3 text-center text-xs text-slate-500">
              Clear schedule today.
            </p>
          ) : (
            <div className="space-y-1.5">
              {todaysList.map((ev) => (
                <button
                  key={ev.occurrenceId}
                  type="button"
                  onClick={() =>
                    openEventEditor({
                      id: ev.eventId,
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
                      occurrenceOriginalStartAt: ev.isRecurring ? ev.startAt : undefined,
                      occurrenceOriginalEndAt: ev.isRecurring ? ev.endAt : undefined
                    })
                  }
                  className="w-full rounded-lg border p-2 text-left transition hover:border-indigo-500/40"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderLeftWidth: 3,
                    borderLeftColor: ev.calendarColor
                  }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-medium">{ev.title}</span>
                    {ev.conflictCount > 0 && (
                      <span
                        title="Schedule conflict with another calendar"
                        className="flex shrink-0 items-center gap-0.5 rounded bg-amber-500/15 px-1 py-0.5 text-[10px] font-semibold text-amber-400"
                      >
                        <AlertTriangle className="h-2.5 w-2.5" />
                        Overlap
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {ev.isAllDay ? 'All day' : `${formatTime(ev.startAt)} – ${formatTime(ev.endAt)}`}
                    </span>
                    <span className="truncate">{ev.accountName}</span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {tomorrowsList.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Tomorrow ({tomorrowsList.length})
            </p>
            <div className="space-y-1.5">
              {tomorrowsList.map((ev) => (
                <div
                  key={ev.occurrenceId}
                  className="rounded-lg border p-2 text-xs"
                  style={{
                    backgroundColor: 'var(--bg-panel)',
                    borderLeftWidth: 3,
                    borderLeftColor: ev.calendarColor
                  }}
                >
                  <div className="truncate font-medium">{ev.title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {ev.isAllDay ? 'All day' : `${formatTime(ev.startAt)} – ${formatTime(ev.endAt)}`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setActiveView('calendar')}
        className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium text-slate-300 transition hover:border-indigo-500/50 hover:text-indigo-400"
        style={{ backgroundColor: 'var(--bg-panel)' }}
      >
        <Calendar className="h-3.5 w-3.5" />
        Open Full Unified Calendar
      </button>
    </aside>
  );
}
