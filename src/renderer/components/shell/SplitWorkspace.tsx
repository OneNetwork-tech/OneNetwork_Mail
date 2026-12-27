import React, { useMemo } from 'react';
import { useAppStore } from '../../store/appStore';
import { ThreadList } from '../mail/ThreadList';
import { ThreadReader } from '../mail/ThreadReader';
import { TimeGrid } from '../calendar/TimeGrid';

export function SplitWorkspace(): React.ReactElement {
  const calendarAnchorDate = useAppStore((s) => s.calendarAnchorDate);
  const events = useAppStore((s) => s.events);
  const calendars = useAppStore((s) => s.calendars);
  const settings = useAppStore((s) => s.settings);
  const openEventEditor = useAppStore((s) => s.openEventEditor);
  const rescheduleEvent = useAppStore((s) => s.rescheduleEvent);
  const readOnlyCalendarIds = useMemo(
    () => new Set(calendars.filter((c) => c.readOnly).map((c) => c.id)),
    [calendars]
  );

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-w-0 flex-[1.35] overflow-hidden border-r">
        <ThreadList />
        <ThreadReader />
      </div>
      <div className="flex min-w-[340px] flex-1 flex-col overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
        <div
          className="flex h-11 shrink-0 items-center justify-between border-b px-4 text-xs font-semibold"
          style={{ backgroundColor: 'var(--bg-panel)' }}
        >
          <span>Live Day Schedule — Drop emails here to time-block</span>
          <span className="text-slate-400">{calendarAnchorDate}</span>
        </div>
        <TimeGrid
          mode="day"
          anchorDate={calendarAnchorDate}
          events={events}
          secondaryTimezone={settings.secondaryTimezone}
          readOnlyCalendarIds={readOnlyCalendarIds}
          onSlotClick={(startAt, endAt) => openEventEditor({ startAt, endAt })}
          onEventReschedule={(ev, newStart, newEnd) => void rescheduleEvent(ev, newStart, newEnd)}
          onThreadDropOnSlot={(thread, startAt, endAt) => {
            const targetCal =
              calendars.find((c) => c.accountId === thread.accountId && !c.readOnly) ??
              calendars.find((c) => !c.readOnly);
            openEventEditor({
              accountId: targetCal?.accountId ?? thread.accountId,
              calendarId: targetCal?.id ?? '',
              title: thread.subject.replace(/^(Re:|Fwd:)\s*/i, ''),
              description: `Time-blocked from email by ${thread.fromName || thread.fromEmail}:\n\n${thread.snippet}`,
              startAt,
              endAt,
              attendees: thread.fromEmail
                ? [{ name: thread.fromName, email: thread.fromEmail, status: 'needs_action' }]
                : [],
              sourceMessageId: thread.latestMessageId
            });
          }}
          onEventClick={(ev) =>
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
        />
      </div>
    </div>
  );
}
