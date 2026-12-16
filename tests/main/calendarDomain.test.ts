import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from '../../src/shared/types';
import { expandEventsInRange } from '../../src/main/domain/recurrence';
import { detectConflicts } from '../../src/main/domain/conflictDetector';

function makeEvent(overrides: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: 'ev-1',
    accountId: 'acc-1',
    calendarId: 'cal-1',
    remoteUid: null,
    etag: null,
    title: 'Meeting',
    description: '',
    location: '',
    meetingUrl: null,
    startAt: '2026-12-16T10:00:00.000Z',
    endAt: '2026-12-16T11:00:00.000Z',
    isAllDay: false,
    timezone: 'UTC',
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [],
    reminderMinutes: 15,
    sourceMessageId: null,
    updatedAt: '2026-12-16T00:00:00.000Z',
    ...overrides
  };
}

const metaLookup = {
  getCalendarMeta: (calendarId: string) => ({
    calendarColor: calendarId === 'cal-2' ? '#10b981' : '#6366f1',
    calendarName: calendarId === 'cal-2' ? 'Personal' : 'Work',
    accountName: calendarId === 'cal-2' ? 'Personal' : 'Work'
  })
};

describe('recurrence expansion and conflict detection (Review Focus #3)', () => {
  it('expands weekly RRULE within range and clamps adversarial unbounded RRULEs', () => {
    const weekly = makeEvent({
      id: 'ev-weekly',
      startAt: '2026-12-14T09:00:00.000Z', // Monday
      endAt: '2026-12-14T09:30:00.000Z',
      rrule: 'FREQ=WEEKLY;BYDAY=MO,WE'
    });

    const occurrences = expandEventsInRange(
      [weekly],
      '2026-12-14T00:00:00.000Z',
      '2026-12-27T23:59:59.000Z',
      metaLookup
    );
    expect(occurrences).toHaveLength(4);
    expect(occurrences[0].isRecurring).toBe(true);

    const adversarial = makeEvent({
      id: 'ev-minutely',
      startAt: '2026-12-16T00:00:00.000Z',
      endAt: '2026-12-16T00:01:00.000Z',
      rrule: 'FREQ=MINUTELY'
    });
    const clamped = expandEventsInRange(
      [adversarial],
      '2026-12-16T00:00:00.000Z',
      '2026-12-30T00:00:00.000Z',
      metaLookup,
      50
    );
    expect(clamped.length).toBeLessThanOrEqual(50);

    const invalidRule = makeEvent({
      id: 'ev-bad-rrule',
      rrule: 'NOT_A_VALID_RRULE_AT_ALL'
    });
    const safe = expandEventsInRange(
      [invalidRule],
      '2026-12-16T00:00:00.000Z',
      '2026-12-17T00:00:00.000Z',
      metaLookup
    );
    expect(safe).toHaveLength(1);
    expect(safe[0].eventId).toBe('ev-bad-rrule');
  });

  it('does not hang on old-dtstart high-frequency or impossible RRULEs', () => {
    const oldMinutely = makeEvent({
      id: 'ev-old-minutely',
      startAt: '2025-01-01T00:00:00.000Z',
      endAt: '2025-01-01T00:01:00.000Z',
      rrule: 'FREQ=MINUTELY'
    });
    const impossible = makeEvent({
      id: 'ev-impossible',
      startAt: '2025-01-01T00:00:00.000Z',
      endAt: '2025-01-01T01:00:00.000Z',
      rrule: 'FREQ=DAILY;BYMONTH=2;BYMONTHDAY=30'
    });

    const t0 = Date.now();
    const res = expandEventsInRange(
      [oldMinutely, impossible],
      '2026-12-16T00:00:00.000Z',
      '2026-12-23T00:00:00.000Z',
      metaLookup,
      50
    );
    const elapsedMs = Date.now() - t0;
    expect(elapsedMs).toBeLessThan(1000);
    expect(res.length).toBeLessThanOrEqual(50);
  });

  it('detects cross-account overlaps while ignoring cancelled and all-day events', () => {
    const events = [
      makeEvent({
        id: 'a',
        accountId: 'acc-1',
        calendarId: 'cal-1',
        startAt: '2026-12-16T10:00:00.000Z',
        endAt: '2026-12-16T11:00:00.000Z'
      }),
      makeEvent({
        id: 'b',
        accountId: 'acc-2',
        calendarId: 'cal-2',
        startAt: '2026-12-16T10:30:00.000Z',
        endAt: '2026-12-16T11:30:00.000Z'
      }),
      makeEvent({
        id: 'c',
        accountId: 'acc-3',
        calendarId: 'cal-1',
        startAt: '2026-12-16T10:45:00.000Z',
        endAt: '2026-12-16T11:15:00.000Z'
      }),
      makeEvent({
        id: 'cancelled',
        startAt: '2026-12-16T10:00:00.000Z',
        endAt: '2026-12-16T11:00:00.000Z',
        status: 'cancelled'
      }),
      makeEvent({
        id: 'allday',
        startAt: '2026-12-16T00:00:00.000Z',
        endAt: '2026-12-17T00:00:00.000Z',
        isAllDay: true
      }),
      makeEvent({
        id: 'clear',
        startAt: '2026-12-16T14:00:00.000Z',
        endAt: '2026-12-16T15:00:00.000Z'
      })
    ];

    const expanded = expandEventsInRange(
      events,
      '2026-12-16T00:00:00.000Z',
      '2026-12-17T00:00:00.000Z',
      metaLookup
    );
    const annotated = detectConflicts(expanded);
    const byId = new Map(annotated.map((o) => [o.eventId, o]));

    expect(byId.get('a')?.conflictCount).toBe(2);
    expect(byId.get('b')?.conflictCount).toBe(2);
    expect(byId.get('c')?.conflictCount).toBe(2);
    expect(byId.get('cancelled')?.conflictCount).toBe(0);
    expect(byId.get('allday')?.conflictCount).toBe(0);
    expect(byId.get('clear')?.conflictCount).toBe(0);
  });
});
