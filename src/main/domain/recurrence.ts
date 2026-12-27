import ICAL from 'ical.js';
import type { CalendarEvent, ExpandedEventOccurrence } from '../../shared/types';

export interface CalendarMetaLookup {
  getCalendarMeta(calendarId: string): {
    calendarColor: string;
    calendarName: string;
    accountName: string;
  };
}

const DEFAULT_MAX_OCCURRENCES = 200;
const MAX_RAW_ITERATIONS = 5000;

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
    baseStartAt: event.startAt,
    baseEndAt: event.endAt,
    isAllDay: event.isAllDay,
    isRecurring: Boolean(event.rrule),
    rrule: event.rrule,
    exdates: event.exdates ?? [],
    parentEventId: event.parentEventId ?? null,
    recurrenceId: event.recurrenceId ?? null,
    status: event.status,
    rsvpStatus: event.rsvpStatus,
    attendees: event.attendees,
    reminderMinutes: event.reminderMinutes,
    sourceMessageId: event.sourceMessageId,
    mirrorRuleId: event.mirrorRuleId ?? null,
    mirrorSourceEventId: event.mirrorSourceEventId ?? null,
    conflictCount: 0,
    conflictingEventIds: []
  };
}

const DAYS_IN_MONTH_MAX: Record<number, number> = {
  1: 31,
  2: 29,
  3: 31,
  4: 30,
  5: 31,
  6: 30,
  7: 31,
  8: 31,
  9: 30,
  10: 31,
  11: 30,
  12: 31
};

function hasImpossibleMonthDay(recur: ICAL.Recur): boolean {
  const parts = recur.parts as Record<string, number[] | undefined>;
  const months = parts.BYMONTH;
  const monthDays = parts.BYMONTHDAY;
  if (!months?.length || !monthDays?.length) return false;
  // Every combination of BYMONTH and BYMONTHDAY must have at least one valid calendar day
  for (const m of months) {
    const maxDay = DAYS_IN_MONTH_MAX[m];
    if (!maxDay) continue;
    for (const d of monthDays) {
      if (d > 0 && d <= maxDay) return false;
      if (d < 0 && Math.abs(d) <= maxDay) return false;
    }
  }
  return true;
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
      const recur = ICAL.Recur.fromString(normalizedRule);

      if (hasImpossibleMonthDay(recur)) {
        continue;
      }

      // Guard adversarial sub-hourly frequencies (SECONDLY/MINUTELY) when far in the past
      const freq = String(recur.freq || '').toUpperCase();
      if (freq === 'SECONDLY') {
        continue;
      }
      let effectiveStart = evStart;
      if (freq === 'MINUTELY' && !recur.count && evStartMs < rangeStartMs - 86_400_000) {
        effectiveStart = new Date(rangeStartMs - durationMs);
      }

      const dtStart = ICAL.Time.fromJSDate(effectiveStart, true);
      const iterator = recur.iterator(dtStart);
      const excludedMs = new Set(
        (event.exdates ?? [])
          .map((iso) => new Date(iso).getTime())
          .filter((ms) => !Number.isNaN(ms))
      );

      let emitted = 0;
      let rawSteps = 0;

      while (rawSteps < MAX_RAW_ITERATIONS && emitted < maxOccurrencesPerEvent) {
        rawSteps += 1;
        const nextTime = iterator.next();
        if (!nextTime) break;

        const occStart = nextTime.toJSDate();
        const occStartMs = occStart.getTime();
        if (occStartMs > rangeEndMs) break;

        // Skip single-occurrence EXDATE exclusions (within 60s tolerance for timezone rounding)
        let isExcluded = false;
        for (const exMs of excludedMs) {
          if (Math.abs(occStartMs - exMs) < 60_000) {
            isExcluded = true;
            break;
          }
        }
        if (isExcluded) continue;

        const occEndMs = occStartMs + durationMs;
        if (occEndMs >= rangeStartMs && occStartMs <= rangeEndMs) {
          results.push(
            toOccurrence(
              event,
              occStart.toISOString(),
              new Date(occEndMs).toISOString(),
              emitted,
              metaLookup
            )
          );
          emitted += 1;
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
