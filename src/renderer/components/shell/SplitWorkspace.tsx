import React from 'react';
import { useAppStore } from '../../store/appStore';
import { ThreadList } from '../mail/ThreadList';
import { ThreadReader } from '../mail/ThreadReader';
import { TimeGrid } from '../calendar/TimeGrid';

export function SplitWorkspace(): React.ReactElement {
  const calendarAnchorDate = useAppStore((s) => s.calendarAnchorDate);
  const events = useAppStore((s) => s.events);
  const openEventEditor = useAppStore((s) => s.openEventEditor);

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
          <span>Live Day Schedule — All Accounts</span>
          <span className="text-slate-400">{calendarAnchorDate}</span>
        </div>
        <TimeGrid
          mode="day"
          anchorDate={calendarAnchorDate}
          events={events}
          onSlotClick={(startAt, endAt) => openEventEditor({ startAt, endAt })}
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
              sourceMessageId: ev.sourceMessageId
            })
          }
        />
      </div>
    </div>
  );
}
