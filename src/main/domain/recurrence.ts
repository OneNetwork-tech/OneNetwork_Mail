import { rrulestr } from 'rrule';
import type { CalendarEvent, ExpandedEventOccurrence } from '../../shared/types';

export interface CalendarMetaLookup {
  getCalendarMeta(calendarId: string): {
    calendarColor: string;
    calendarName: string;
    accountName: string;
  };
}

const DEFAULT_MAX_OCCURRENCES = 200;

function toOccurrence(
  event: CalendarEvent,
  startIso: string,
  endIso: string,
  occurrenceIndex: number,
  metaLookup: CalendarMetaLookup
): ExpandedEventOccurrence {
  const meta = metaLookup.getCalendarMeta(event.calendarId);
  return {
    occurrenceId: event.rrule ? `${event.id}::${startIso}::${occurrenceIndex}` : event.id,
    eventId: event.id,
    accountId: event.accountId,
    calendarId: event.calendarId,
    calendarColor: meta.calendarColor,
    calendarName: meta.calendarName,
    accountName: meta.accountName,
    title: event.title,
    description: event.description,
    location: event.location,
    meetingUrl: event.meetingUrl,
    startAt: startIso,
    endAt: endIso,
    isAllDay: event.isAllDay,
    isRecurring: Boolean(event.rrule),
    rrule: event.rrule,
    status: event.status,
    rsvpStatus: event.rsvpStatus,
    attendees: event.attendees,
    reminderMinutes: event.reminderMinutes,
    sourceMessageId: event.sourceMessageId,
    conflictCount: 0,
    conflictingEventIds: []
  };
}

export function expandEventsInRange(
  events: CalendarEvent[],
  rangeStartIso: string,
  rangeEndIso: string,
  metaLookup: CalendarMetaLookup,
  maxOccurrencesPerEvent = DEFAULT_MAX_OCCURRENCES
): ExpandedEventOccurrence[] {
  const rangeStart = new Date(rangeStartIso);
  const rangeEnd = new Date(rangeEndIso);
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  if (Number.isNaN(rangeStartMs) || Number.isNaN(rangeEndMs) || rangeEndMs < rangeStartMs) {
    return [];
  }

  const results: ExpandedEventOccurrence[] = [];

  for (const event of events) {
    const evStart = new Date(event.startAt);
    const evEnd = new Date(event.endAt);
    const evStartMs = evStart.getTime();
    const evEndMs = evEnd.getTime();

    if (Number.isNaN(evStartMs) || Number.isNaN(evEndMs)) {
      continue;
    }

    const durationMs = Math.max(0, evEndMs - evStartMs);

    if (!event.rrule) {
      if (evStartMs <= rangeEndMs && evEndMs >= rangeStartMs) {
        results.push(toOccurrence(event, event.startAt, event.endAt, 0, metaLookup));
      }
      continue;
    }

    try {
      const normalizedRule = event.rrule.replace(/^RRULE:/i, '').trim();
      const rule = rrulestr(normalizedRule, { dtstart: evStart });
      const searchStart = new Date(rangeStartMs - durationMs);
      let count = 0;

      const dates = rule.between(searchStart, rangeEnd, true, () => {
        count += 1;
        return count <= maxOccurrencesPerEvent;
      });

      const capped = dates.slice(0, maxOccurrencesPerEvent);
      for (let i = 0; i < capped.length; i += 1) {
        const occStart = capped[i];
        const occEnd = new Date(occStart.getTime() + durationMs);
        if (occStart.getTime() <= rangeEndMs && occEnd.getTime() >= rangeStartMs) {
          results.push(
            toOccurrence(event, occStart.toISOString(), occEnd.toISOString(), i, metaLookup)
          );
        }
      }
    } catch {
      // Degrade safely on malformed RRULE: include base event if within range
      if (evStartMs <= rangeEndMs && evEndMs >= rangeStartMs) {
        results.push(toOccurrence(event, event.startAt, event.endAt, 0, metaLookup));
      }
    }
  }

  results.sort((a, b) => a.startAt.localeCompare(b.startAt));
  return results;
}
