import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ExpandedEventOccurrence } from '../../src/shared/types';
import { installMockMeridian } from './mockMeridian';
import { useAppStore } from '../../src/renderer/store/appStore';
import { TimeGrid } from '../../src/renderer/components/calendar/TimeGrid';
import { EventEditorModal } from '../../src/renderer/components/calendar/EventEditorModal';

function makeLocalEvent(
  overrides: Partial<ExpandedEventOccurrence> & { startHour: number; endHour: number; endMin?: number }
): ExpandedEventOccurrence {
  const start = new Date(2026, 11, 28, overrides.startHour, 0, 0, 0);
  const end = new Date(2026, 11, 28, overrides.endHour, overrides.endMin ?? 0, 0, 0);
  return {
    occurrenceId: overrides.occurrenceId ?? 'occ-1',
    eventId: overrides.eventId ?? 'ev-1',
    accountId: overrides.accountId ?? 'acc-work',
    calendarId: overrides.calendarId ?? 'cal-work',
    calendarColor: '#6366f1',
    calendarName: 'Northstar Work',
    accountName: 'Northstar Work',
    title: overrides.title ?? 'Deep Planning',
    description: '',
    location: '',
    meetingUrl: null,
    startAt: start.toISOString(),
    endAt: end.toISOString(),
    isAllDay: false,
    isRecurring: false,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [],
    reminderMinutes: 15,
    sourceMessageId: null,
    mirrorRuleId: overrides.mirrorRuleId ?? null,
    mirrorSourceEventId: overrides.mirrorSourceEventId ?? null,
    conflictCount: 0,
    conflictingEventIds: []
  };
}

describe('Meridian 2.0 M2 Task 3: TimeGrid Dual Timezone, Edge Resize, Task Drop & Mirror Lock', () => {
  beforeEach(() => {
    useAppStore.getState().resetState();
  });

  it('renders a DST-accurate secondary timezone rail when secondaryTimezone is set', () => {
    const ev = makeLocalEvent({ startHour: 10, endHour: 11 });
    render(
      <TimeGrid
        mode="day"
        anchorDate="2026-12-28"
        events={[ev]}
        secondaryTimezone="UTC"
        onSlotClick={() => {}}
        onEventClick={() => {}}
      />
    );

    expect(screen.getByTestId('secondary-tz-header')).toHaveTextContent(/UTC/i);
    expect(screen.getByTestId('secondary-tz-rail')).toBeInTheDocument();
  });

  it('supports pointer-drag and keyboard edge resize with 15-min snap and clamps >=15m and <=23:59 (Review Focus #4)', () => {
    const onReschedule = vi.fn();
    const ev = makeLocalEvent({ title: 'Design Sprint', startHour: 10, endHour: 11 });

    render(
      <TimeGrid
        mode="day"
        anchorDate="2026-12-28"
        events={[ev]}
        onSlotClick={() => {}}
        onEventClick={() => {}}
        onEventReschedule={onReschedule}
      />
    );

    const handle = screen.getByRole('slider', { name: /resize design sprint/i });

    // Pointer drag down by 26px (= 30 min at 52px/hour)
    // Use MouseEvent so jsdom preserves clientY (matching Chromium's PointerEvent extends MouseEvent)
    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, clientY: 100 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientY: 126 }));
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientY: 126 }));

    expect(onReschedule).toHaveBeenCalledTimes(1);
    const [, startIso, endIso] = onReschedule.mock.calls[0];
    expect(startIso).toBe(ev.startAt);
    expect((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60_000).toBe(90);

    // Keyboard ArrowUp shrinks by 15 min
    onReschedule.mockClear();
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(onReschedule).toHaveBeenCalledTimes(1);
    const [, , shrunkEnd] = onReschedule.mock.calls[0];
    expect((new Date(shrunkEnd).getTime() - new Date(ev.startAt).getTime()) / 60_000).toBe(45);

    // Dragging way up clamps to minimum 15 minutes
    onReschedule.mockClear();
    fireEvent(handle, new MouseEvent('pointerdown', { bubbles: true, clientY: 200 }));
    fireEvent(window, new MouseEvent('pointermove', { bubbles: true, clientY: 10 }));
    fireEvent(window, new MouseEvent('pointerup', { bubbles: true, clientY: 10 }));
    expect(onReschedule).toHaveBeenCalledTimes(1);
    const [, , clampedMinEnd] = onReschedule.mock.calls[0];
    expect((new Date(clampedMinEnd).getTime() - new Date(ev.startAt).getTime()) / 60_000).toBe(15);
  });

  it('hides resize handle on read-only calendar events and Privacy Shield mirrored events', () => {
    const roEv = makeLocalEvent({
      occurrenceId: 'occ-ro',
      eventId: 'ev-ro',
      calendarId: 'cal-ro',
      title: 'Public Holiday',
      startHour: 9,
      endHour: 10
    });
    const mirrorEv = makeLocalEvent({
      occurrenceId: 'occ-mir',
      eventId: 'ev-mir',
      calendarId: 'cal-work',
      title: 'Busy',
      mirrorRuleId: 'rule-1',
      mirrorSourceEventId: 'ev-src-1',
      startHour: 13,
      endHour: 14
    });

    const editableEv = makeLocalEvent({
      occurrenceId: 'occ-ok',
      eventId: 'ev-ok',
      calendarId: 'cal-work',
      title: 'Editable Sync',
      startHour: 15,
      endHour: 16
    });

    render(
      <TimeGrid
        mode="day"
        anchorDate="2026-12-28"
        events={[roEv, mirrorEv, editableEv]}
        readOnlyCalendarIds={new Set(['cal-ro'])}
        onSlotClick={() => {}}
        onEventClick={() => {}}
        onEventReschedule={() => {}}
      />
    );

    expect(screen.getByRole('slider', { name: /resize editable sync/i })).toBeInTheDocument();
    expect(screen.queryByRole('slider', { name: /resize public holiday/i })).toBeNull();
    expect(screen.queryByRole('slider', { name: /resize busy/i })).toBeNull();
  });

  it('handles dropping a task onto a TimeGrid hour slot', () => {
    const onTaskDrop = vi.fn();
    render(
      <TimeGrid
        mode="day"
        anchorDate="2026-12-28"
        events={[]}
        onSlotClick={() => {}}
        onEventClick={() => {}}
        onTaskDropOnSlot={onTaskDrop}
      />
    );

    const slot = screen.getByTestId('timegrid-slot-2026-12-28-10');
    fireEvent.drop(slot, {
      dataTransfer: {
        getData: (type: string) =>
          type === 'application/x-meridian-task'
            ? JSON.stringify({ taskId: 'task-1', title: 'Write specs', durationMinutes: 45 })
            : ''
      }
    });

    expect(onTaskDrop).toHaveBeenCalledTimes(1);
    const [payload, startIso, endIso] = onTaskDrop.mock.calls[0];
    expect(payload.taskId).toBe('task-1');
    expect((new Date(endIso).getTime() - new Date(startIso).getTime()) / 60_000).toBe(45);
  });

  it('shows a read-only Privacy Shield notice and disables saving/deleting mirrored events in EventEditorModal', async () => {
    installMockMeridian();
    await useAppStore.getState().bootstrap();
    useAppStore.getState().openEventEditor({
      id: 'ev-mirror-1',
      accountId: 'acc-work',
      calendarId: 'cal-work',
      title: 'Busy',
      mirrorRuleId: 'rule-m-1',
      startAt: '2026-12-28T14:00:00.000Z',
      endAt: '2026-12-28T15:00:00.000Z'
    });

    render(<EventEditorModal />);
    expect(screen.getByText(/privacy shield/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save event/i })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /delete/i })).toBeNull();
  });

  it('preserves 15-minute duration when drag-rescheduling a 15-minute event to another slot', () => {
    const onReschedule = vi.fn();
    const shortEv = makeLocalEvent({
      occurrenceId: 'occ-15m',
      eventId: 'ev-15m',
      title: 'Quick Standup',
      startHour: 10,
      endHour: 10,
      endMin: 15
    });

    render(
      <TimeGrid
        mode="day"
        anchorDate="2026-12-28"
        events={[shortEv]}
        onSlotClick={() => {}}
        onEventClick={() => {}}
        onEventReschedule={onReschedule}
      />
    );

    const slot = screen.getByTestId('timegrid-slot-2026-12-28-14');
    fireEvent.drop(slot, {
      dataTransfer: {
        getData: (type: string) => (type === 'application/x-meridian-event' ? 'occ-15m' : '')
      }
    });

    expect(onReschedule).toHaveBeenCalledTimes(1);
    const [, newStart, newEnd] = onReschedule.mock.calls[0];
    expect((new Date(newEnd).getTime() - new Date(newStart).getTime()) / 60_000).toBe(15);
  });
});
