import React from 'react';
import { AlertTriangle, Repeat, Video } from 'lucide-react';
import type { ExpandedEventOccurrence } from '../../../shared/types';
import type { CalendarViewMode } from '../../store/appStore';

interface TimeGridProps {
  mode: CalendarViewMode;
  anchorDate: string;
  events: ExpandedEventOccurrence[];
  onSlotClick: (startIso: string, endIso: string) => void;
  onEventClick: (event: ExpandedEventOccurrence) => void;
  onEventReschedule?: (event: ExpandedEventOccurrence, newStartIso: string, newEndIso: string) => void;
  onThreadDropOnSlot?: (
    threadPayload: {
      threadId: string;
      accountId: string;
      subject: string;
      snippet: string;
      fromName: string;
      fromEmail: string;
      latestMessageId: string;
    },
    startIso: string,
    endIso: string
  ) => void;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i); // Full 24h day (00:00 -> 23:00)
const HOUR_HEIGHT = 52;

function parseLocalDate(str: string): Date {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function eventOverlapsLocalDay(startIso: string, endIso: string, day: Date): boolean {
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, 0).getTime();
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 23, 59, 59, 999).getTime();
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  return s <= dayEnd && e >= dayStart;
}

function formatHour(hour: number): string {
  if (hour === 0) return '12 AM';
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return '12 PM';
  return `${hour - 12} PM`;
}

function formatTimeRange(startIso: string, endIso: string): string {
  const s = new Date(startIso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const e = new Date(endIso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${s} – ${e}`;
}

function buildColumns(anchorDate: string, mode: CalendarViewMode): Date[] {
  const anchor = parseLocalDate(anchorDate);
  if (mode === 'day') return [anchor];
  const dow = (anchor.getDay() + 6) % 7;
  const monday = new Date(anchor);
  monday.setDate(anchor.getDate() - dow);
  const count = mode === 'work_week' ? 5 : 7;
  return Array.from({ length: count }, (_, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    return d;
  });
}

function layoutDayEvents(dayEvents: ExpandedEventOccurrence[]): Array<{
  event: ExpandedEventOccurrence;
  colIndex: number;
  colCount: number;
  topPx: number;
  heightPx: number;
}> {
  const sorted = [...dayEvents]
    .filter((e) => !e.isAllDay)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const lanes: number[] = [];
  const assignments = sorted.map((event) => {
    const start = new Date(event.startAt);
    const end = new Date(event.endAt);
    const startMin = start.getHours() * 60 + start.getMinutes();
    const endMin = Math.max(startMin + 25, end.getHours() * 60 + end.getMinutes());

    let lane = lanes.findIndex((laneEnd) => laneEnd <= startMin);
    if (lane === -1) {
      lane = lanes.length;
      lanes.push(endMin);
    } else {
      lanes[lane] = endMin;
    }

    const topPx = Math.max(0, (startMin / 60) * HOUR_HEIGHT);
    const heightPx = Math.max(26, ((endMin - startMin) / 60) * HOUR_HEIGHT);
    return { event, lane, startMin, endMin, topPx, heightPx };
  });

  return assignments.map((item) => {
    const overlapping = assignments.filter(
      (other) => item.startMin < other.endMin && other.startMin < item.endMin
    );
    const maxLane = Math.max(...overlapping.map((o) => o.lane), 0);
    return {
      event: item.event,
      colIndex: item.lane,
      colCount: maxLane + 1,
      topPx: item.topPx,
      heightPx: item.heightPx
    };
  });
}

export function TimeGrid({
  mode,
  anchorDate,
  events,
  onSlotClick,
  onEventClick,
  onEventReschedule,
  onThreadDropOnSlot
}: TimeGridProps): React.ReactElement {
  const now = new Date();

  if (mode === 'agenda') {
    const sorted = [...events].sort((a, b) => a.startAt.localeCompare(b.startAt));
    return (
      <div className="flex-1 overflow-y-auto p-5">
        {sorted.length === 0 ? (
          <p className="text-center text-sm text-slate-500">No upcoming events in this range.</p>
        ) : (
          <div className="mx-auto max-w-3xl space-y-2">
            {sorted.map((ev) => (
              <button
                key={ev.occurrenceId}
                type="button"
                onClick={() => onEventClick(ev)}
                className="flex w-full items-center justify-between gap-4 rounded-xl border p-3.5 text-left transition hover:border-indigo-500/50"
                style={{
                  backgroundColor: 'var(--bg-panel)',
                  borderLeftWidth: 4,
                  borderLeftColor: ev.calendarColor
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{ev.title}</span>
                    {ev.isRecurring && <Repeat className="h-3.5 w-3.5 text-slate-400" />}
                    {ev.conflictCount > 0 && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
                        <AlertTriangle className="h-3 w-3" />
                        Overlap ({ev.conflictCount})
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {new Date(ev.startAt).toLocaleDateString([], {
                      weekday: 'short',
                      month: 'short',
                      day: 'numeric'
                    })}{' '}
                    · {ev.isAllDay ? 'All day' : formatTimeRange(ev.startAt, ev.endAt)} ·{' '}
                    {ev.calendarName}
                  </div>
                </div>
                {ev.meetingUrl && (
                  <span className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600/15 px-2.5 py-1 text-xs font-medium text-indigo-400">
                    <Video className="h-3.5 w-3.5" />
                    Meeting Link
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (mode === 'month') {
    const anchor = parseLocalDate(anchorDate);
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const gridStart = new Date(first);
    gridStart.setDate(first.getDate() - offset);
    const cells = Array.from({ length: 42 }, (_, idx) => {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + idx);
      return d;
    });

    return (
      <div className="flex flex-1 flex-col overflow-hidden">
        <div className="grid grid-cols-7 border-b text-center text-[11px] font-semibold uppercase text-slate-500">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid flex-1 grid-cols-7 grid-rows-6 divide-x divide-y overflow-hidden">
          {cells.map((day) => {
            const dayEvents = events.filter((e) => eventOverlapsLocalDay(e.startAt, e.endAt, day));
            const isCurrentMonth = day.getMonth() === anchor.getMonth();
            const isToday = day.toDateString() === now.toDateString();

            return (
              <div
                key={day.toISOString()}
                onClick={() => {
                  const s = new Date(day);
                  s.setHours(10, 0, 0, 0);
                  const e = new Date(day);
                  e.setHours(11, 0, 0, 0);
                  onSlotClick(s.toISOString(), e.toISOString());
                }}
                className={`cursor-pointer overflow-hidden p-1.5 transition hover:bg-slate-500/5 ${
                  isCurrentMonth ? '' : 'opacity-45'
                }`}
              >
                <div className="mb-1 flex justify-end">
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                      isToday ? 'bg-indigo-600 font-semibold text-white' : 'text-slate-400'
                    }`}
                  >
                    {day.getDate()}
                  </span>
                </div>
                <div className="space-y-1">
                  {dayEvents.slice(0, 3).map((ev) => (
                    <button
                      key={ev.occurrenceId}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEventClick(ev);
                      }}
                      className="flex w-full items-center justify-between truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium text-white"
                      style={{ backgroundColor: ev.calendarColor }}
                    >
                      <span className="truncate">{ev.title}</span>
                      {ev.conflictCount > 0 && <AlertTriangle className="ml-1 h-2.5 w-2.5 shrink-0" />}
                    </button>
                  ))}
                  {dayEvents.length > 3 && (
                    <div className="px-1 text-[10px] text-slate-400">
                      +{dayEvents.length - 3} more
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Day / Work Week / Week hourly timeline
  const columns = buildColumns(anchorDate, mode);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const nowTopPx = (nowMinutes / 60) * HOUR_HEIGHT;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Column Day Headers */}
      <div className="flex shrink-0 border-b" style={{ backgroundColor: 'var(--bg-sidebar)' }}>
        <div className="w-16 shrink-0 border-r" />
        <div
          className="grid flex-1 divide-x"
          style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
        >
          {columns.map((day) => {
            const isToday = day.toDateString() === now.toDateString();
            const allDay = events.filter((e) => e.isAllDay && eventOverlapsLocalDay(e.startAt, e.endAt, day));
            return (
              <div key={day.toISOString()} className="px-2 py-2 text-center">
                <div className="text-[11px] font-medium uppercase text-slate-400">
                  {day.toLocaleDateString([], { weekday: 'short' })}
                </div>
                <div
                  className={`mx-auto mt-0.5 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
                    isToday ? 'bg-indigo-600 text-white' : ''
                  }`}
                >
                  {day.getDate()}
                </div>
                {allDay.length > 0 && (
                  <div className="mt-1 space-y-0.5">
                    {allDay.map((ev) => (
                      <button
                        key={ev.occurrenceId}
                        type="button"
                        onClick={() => onEventClick(ev)}
                        className="w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium text-white"
                        style={{ backgroundColor: ev.calendarColor }}
                      >
                        {ev.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Scrollable Hourly Grid */}
      <div className="flex-1 overflow-y-auto">
        <div className="relative flex" style={{ height: HOURS.length * HOUR_HEIGHT }}>
          {/* Time Labels */}
          <div className="w-16 shrink-0 border-r text-right">
            {HOURS.map((h) => (
              <div
                key={h}
                className="pr-2 text-[10px] font-medium text-slate-500"
                style={{ height: HOUR_HEIGHT }}
              >
                {formatHour(h)}
              </div>
            ))}
          </div>

          {/* Day Columns */}
          <div
            className="grid flex-1 divide-x"
            style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}
          >
            {columns.map((day) => {
              const isToday = day.toDateString() === now.toDateString();
              const dayEvents = events.filter((e) => eventOverlapsLocalDay(e.startAt, e.endAt, day));
              const positioned = layoutDayEvents(dayEvents);

              return (
                <div key={day.toISOString()} className="relative">
                  {/* Clickable & Droppable Hour Slots */}
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        const s = new Date(day);
                        s.setHours(hour, 0, 0, 0);
                        const defaultEnd = new Date(day);
                        defaultEnd.setHours(hour + 1, 0, 0, 0);

                        const threadJson = e.dataTransfer.getData('application/x-meridian-thread');
                        if (threadJson && onThreadDropOnSlot) {
                          try {
                            onThreadDropOnSlot(JSON.parse(threadJson), s.toISOString(), defaultEnd.toISOString());
                          } catch {
                            // Ignore malformed drag payload
                          }
                          return;
                        }

                        const occId = e.dataTransfer.getData('application/x-meridian-event');
                        if (occId && onEventReschedule) {
                          const dragged = events.find((ev) => ev.occurrenceId === occId);
                          if (dragged) {
                            const origDurationMs = Math.max(
                              30 * 60_000,
                              new Date(dragged.endAt).getTime() - new Date(dragged.startAt).getTime()
                            );
                            const movedEnd = new Date(s.getTime() + origDurationMs);
                            onEventReschedule(dragged, s.toISOString(), movedEnd.toISOString());
                          }
                        }
                      }}
                      onClick={() => {
                        const s = new Date(day);
                        s.setHours(hour, 0, 0, 0);
                        const e = new Date(day);
                        e.setHours(hour + 1, 0, 0, 0);
                        onSlotClick(s.toISOString(), e.toISOString());
                      }}
                      className="cursor-pointer border-b border-dashed border-slate-500/15 transition hover:bg-indigo-500/5"
                      style={{ height: HOUR_HEIGHT }}
                    />
                  ))}

                  {/* Current Time Indicator */}
                  {isToday && nowTopPx >= 0 && nowTopPx <= HOURS.length * HOUR_HEIGHT && (
                    <div
                      className="pointer-events-none absolute left-0 right-0 z-20 flex items-center"
                      style={{ top: nowTopPx }}
                    >
                      <span className="-ml-1 h-2 w-2 rounded-full bg-rose-500" />
                      <div className="h-0.5 flex-1 bg-rose-500" />
                    </div>
                  )}

                  {/* Event Blocks */}
                  {positioned.map(({ event, colIndex, colCount, topPx, heightPx }) => {
                    const widthPct = 100 / colCount;
                    const leftPct = colIndex * widthPct;
                    return (
                      <button
                        key={event.occurrenceId}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-meridian-event', event.occurrenceId);
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onEventClick(event);
                        }}
                        className="group/ev absolute z-10 overflow-hidden rounded-lg border px-2 py-1 text-left shadow-sm transition hover:brightness-110"
                        style={{
                          top: topPx + 1,
                          height: heightPx - 2,
                          left: `calc(${leftPct}% + 2px)`,
                          width: `calc(${widthPct}% - 4px)`,
                          backgroundColor: `${event.calendarColor}28`,
                          borderColor: event.conflictCount > 0 ? '#f59e0b' : `${event.calendarColor}80`,
                          borderLeftWidth: 3,
                          borderLeftColor: event.calendarColor
                        }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-semibold">
                            {event.title}
                          </span>
                          {event.conflictCount > 0 && (
                            <span className="flex shrink-0 items-center gap-0.5 rounded bg-amber-500/20 px-1 text-[9px] font-semibold text-amber-300">
                              <AlertTriangle className="h-2.5 w-2.5" />
                              Overlap
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[10px] text-slate-300">
                          {formatTimeRange(event.startAt, event.endAt)}
                        </div>
                        {onEventReschedule && (
                          <span
                            title="Extend +30 min"
                            onClick={(e) => {
                              e.stopPropagation();
                              const nextEnd = new Date(
                                new Date(event.endAt).getTime() + 30 * 60_000
                              ).toISOString();
                              onEventReschedule(event, event.startAt, nextEnd);
                            }}
                            className="absolute bottom-0 left-0 right-0 hidden h-2 cursor-ns-resize items-center justify-center bg-white/15 text-[8px] font-bold text-white/90 group-hover/ev:flex"
                          >
                            +30m
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
