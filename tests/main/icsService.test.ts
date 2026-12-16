import { describe, expect, it } from 'vitest';
import { buildItipReplyIcs, exportEventsToIcs, parseIcsEvents } from '../../src/main/domain/icsService';

const SAMPLE_INVITE = [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Meridian//Test//EN',
  'METHOD:REQUEST',
  'BEGIN:VEVENT',
  'UID:design-review-2026@acme.io',
  'SEQUENCE:2',
  'DTSTART:20261217T150000Z',
  'DTEND:20261217T160000Z',
  'SUMMARY:Q1 Architecture Design Review',
  'DESCRIPTION:Walk through unified sync architecture https://meet.google.com/abc-defg-hij',
  'LOCATION:Zoom Room 4',
  'ORGANIZER;CN=Elena Vance:mailto:elena@acme.io',
  'ATTENDEE;CN=Alex;PARTSTAT=NEEDS-ACTION:mailto:alex@acme.io',
  'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n');

describe('icsService', () => {
  it('parses VEVENT invite metadata and degrades safely on malformed text', () => {
    const events = parseIcsEvents(SAMPLE_INVITE);
    expect(events).toHaveLength(1);
    expect(events[0].uid).toBe('design-review-2026@acme.io');
    expect(events[0].sequence).toBe(2);
    expect(events[0].title).toBe('Q1 Architecture Design Review');
    expect(events[0].organizerEmail).toBe('elena@acme.io');
    expect(events[0].meetingUrl).toBe('https://meet.google.com/abc-defg-hij');

    expect(parseIcsEvents('this is not valid ics data at all')).toEqual([]);
  });

  it('preserves valid sibling VEVENTs when one VEVENT in the feed is malformed', () => {
    const mixedFeed = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:bad-event',
      'DTSTART:INVALID_DATE_VALUE',
      'SUMMARY:Broken Event',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:good-event',
      'DTSTART:20261218T100000Z',
      'DTEND:20261218T110000Z',
      'SUMMARY:Valid Sibling Event',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const parsed = parseIcsEvents(mixedFeed);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].uid).toBe('good-event');
    expect(parsed[0].title).toBe('Valid Sibling Event');
  });

  it('builds a valid RFC 5546 iTIP METHOD:REPLY and exports round-trippable ICS', () => {
    const reply = buildItipReplyIcs({
      uid: 'design-review-2026@acme.io',
      sequence: 2,
      title: 'Q1 Architecture Design Review',
      startAt: '2026-12-17T15:00:00.000Z',
      endAt: '2026-12-17T16:00:00.000Z',
      organizerEmail: 'elena@acme.io',
      attendeeEmail: 'alex@acme.io',
      attendeeName: 'Alex Rivera',
      status: 'accepted'
    });

    expect(reply).toContain('METHOD:REPLY');
    expect(reply).toContain('UID:design-review-2026@acme.io');
    expect(reply).toContain('PARTSTAT=ACCEPTED');

    const exported = exportEventsToIcs([
      {
        id: 'e-1',
        accountId: 'a-1',
        calendarId: 'c-1',
        remoteUid: 'exp-1@meridian',
        etag: null,
        title: 'Exported Sync',
        description: 'Notes',
        location: 'Desk',
        meetingUrl: null,
        startAt: '2026-12-18T10:00:00.000Z',
        endAt: '2026-12-18T10:30:00.000Z',
        isAllDay: false,
        timezone: 'UTC',
        rrule: null,
        status: 'confirmed',
        rsvpStatus: 'accepted',
        attendees: [],
        reminderMinutes: 15,
        sourceMessageId: null,
        updatedAt: '2026-12-16T09:00:00.000Z'
      }
    ]);
    const parsedBack = parseIcsEvents(exported);
    expect(parsedBack).toHaveLength(1);
    expect(parsedBack[0].title).toBe('Exported Sync');
  });
});
