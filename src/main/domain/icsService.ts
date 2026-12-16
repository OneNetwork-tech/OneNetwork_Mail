import ICAL from 'ical.js';
import type { CalendarEvent, EventAttendee, ParsedIcsEvent, RsvpStatus } from '../../shared/types';

export interface ItipReplyInput {
  uid: string;
  sequence: number;
  title: string;
  startAt: string;
  endAt: string;
  organizerEmail: string;
  attendeeEmail: string;
  attendeeName?: string;
  status: RsvpStatus;
}

const MEETING_URL_REGEX =
  /https?:\/\/(?:meet\.google\.com|[\w.-]*zoom\.us|teams\.microsoft\.com|meet\.jit\.si|whereby\.com)[^\s<>")']*/i;

function extractMeetingUrl(location: string, description: string): string | null {
  const match = location.match(MEETING_URL_REGEX) ?? description.match(MEETING_URL_REGEX);
  return match ? match[0] : null;
}

function stripMailto(value: string): string {
  return value.replace(/^mailto:/i, '').trim();
}

function mapPartstat(partstat: string | null | undefined): RsvpStatus {
  switch ((partstat ?? '').toUpperCase()) {
    case 'ACCEPTED':
      return 'accepted';
    case 'TENTATIVE':
      return 'tentative';
    case 'DECLINED':
      return 'declined';
    default:
      return 'needs_action';
  }
}

function toPartstat(status: RsvpStatus): string {
  switch (status) {
    case 'accepted':
      return 'ACCEPTED';
    case 'tentative':
      return 'TENTATIVE';
    case 'declined':
      return 'DECLINED';
    default:
      return 'NEEDS-ACTION';
  }
}

function formatIcsUtcDate(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
    d.getUTCHours()
  )}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

export function parseIcsEvents(icsText: string): ParsedIcsEvent[] {
  if (!icsText || !icsText.includes('BEGIN:VCALENDAR')) {
    return [];
  }

  try {
    const jcal = ICAL.parse(icsText);
    const comp = new ICAL.Component(jcal);
    const methodProp = comp.getFirstPropertyValue('method');
    const method = methodProp ? String(methodProp).toUpperCase() : null;
    const vevents = comp.getAllSubcomponents('vevent');

    const parsed: ParsedIcsEvent[] = [];
    for (const vevent of vevents) {
      try {
        const event = new ICAL.Event(vevent);
        if (!event.startDate) continue;

        const startJs = event.startDate.toJSDate();
        if (Number.isNaN(startJs.getTime())) continue;
        const endJs = event.endDate
          ? event.endDate.toJSDate()
          : new Date(startJs.getTime() + 60 * 60 * 1000);
        if (Number.isNaN(endJs.getTime())) continue;

        const organizerProp = vevent.getFirstProperty('organizer');
        const organizerEmail = organizerProp
          ? stripMailto(String(organizerProp.getFirstValue() ?? ''))
          : null;
        const organizerName = organizerProp
          ? (organizerProp.getParameter('cn') as string | undefined) ?? null
          : null;

        const attendees: EventAttendee[] = vevent.getAllProperties('attendee').map((prop) => ({
          email: stripMailto(String(prop.getFirstValue() ?? '')),
          name: (prop.getParameter('cn') as string | undefined) ?? undefined,
          status: mapPartstat(prop.getParameter('partstat') as string | undefined)
        }));

        const rruleProp = vevent.getFirstPropertyValue('rrule');
        const rrule = rruleProp ? String(rruleProp) : null;
        const location = event.location ?? '';
        const description = event.description ?? '';

        parsed.push({
          uid: event.uid || `ics-${startJs.getTime()}`,
          sequence: Number(vevent.getFirstPropertyValue('sequence') ?? 0) || 0,
          title: event.summary || '(Untitled Event)',
          description,
          location,
          meetingUrl: extractMeetingUrl(location, description),
          startAt: startJs.toISOString(),
          endAt: endJs.toISOString(),
          isAllDay: Boolean(event.startDate.isDate),
          rrule,
          organizerEmail,
          organizerName,
          attendees,
          method
        });
      } catch {
        // Skip individual malformed VEVENT without dropping valid siblings
        continue;
      }
    }

    return parsed;
  } catch {
    return [];
  }
}

export function buildItipReplyIcs(input: ItipReplyInput): string {
  const nowStamp = formatIcsUtcDate(new Date().toISOString());
  const cnParam = input.attendeeName ? `;CN=${escapeIcsText(input.attendeeName)}` : '';
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Meridian Desktop//EN',
    'METHOD:REPLY',
    'BEGIN:VEVENT',
    `UID:${input.uid}`,
    `DTSTAMP:${nowStamp}`,
    `SEQUENCE:${input.sequence}`,
    `DTSTART:${formatIcsUtcDate(input.startAt)}`,
    `DTEND:${formatIcsUtcDate(input.endAt)}`,
    `SUMMARY:${escapeIcsText(input.title)}`,
    `ORGANIZER:mailto:${input.organizerEmail}`,
    `ATTENDEE${cnParam};PARTSTAT=${toPartstat(input.status)}:mailto:${input.attendeeEmail}`,
    'END:VEVENT',
    'END:VCALENDAR'
  ];
  return `${lines.join('\r\n')}\r\n`;
}

export function exportEventsToIcs(events: CalendarEvent[]): string {
  const nowStamp = formatIcsUtcDate(new Date().toISOString());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Meridian Desktop//EN',
    'CALSCALE:GREGORIAN'
  ];

  for (const event of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${event.remoteUid ?? `${event.id}@meridian.local`}`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${formatIcsUtcDate(event.startAt)}`);
    lines.push(`DTEND:${formatIcsUtcDate(event.endAt)}`);
    lines.push(`SUMMARY:${escapeIcsText(event.title)}`);
    if (event.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
    }
    if (event.location) {
      lines.push(`LOCATION:${escapeIcsText(event.location)}`);
    }
    if (event.rrule) {
      lines.push(`RRULE:${event.rrule.replace(/^RRULE:/i, '')}`);
    }
    lines.push(`STATUS:${event.status.toUpperCase()}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
