import { randomUUID } from 'crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  Calendar,
  CalendarEvent,
  EventAttendee,
  EventStatus,
  RsvpStatus,
  SaveEventInput
} from '../../shared/types';
import { sanitizeFtsQuery } from './migrations';
import { parseNaturalSearchQuery } from '../../shared/nlParser';
import { expandEventsInRange } from '../domain/recurrence';

interface CalendarRow {
  id: string;
  account_id: string;
  remote_id: string;
  name: string;
  color: string;
  is_visible: number;
  is_primary: number;
  read_only: number;
  ctag: string | null;
}

interface EventRow {
  id: string;
  account_id: string;
  calendar_id: string;
  remote_uid: string | null;
  etag: string | null;
  title: string;
  description: string;
  location: string;
  meeting_url: string | null;
  start_at: string;
  end_at: string;
  is_all_day: number;
  timezone: string;
  rrule: string | null;
  exdates_json: string;
  parent_event_id: string | null;
  recurrence_id: string | null;
  status: string;
  rsvp_status: string;
  attendees_json: string;
  reminder_minutes: number | null;
  source_message_id: string | null;
  mirror_rule_id: string | null;
  mirror_source_event_id: string | null;
  updated_at: string;
}

function mapCalendar(row: CalendarRow): Calendar {
  return {
    id: row.id,
    accountId: row.account_id,
    remoteId: row.remote_id,
    name: row.name,
    color: row.color,
    isVisible: row.is_visible === 1,
    isPrimary: row.is_primary === 1,
    readOnly: row.read_only === 1,
    ctag: row.ctag
  };
}

function mapEvent(row: EventRow): CalendarEvent {
  return {
    id: row.id,
    accountId: row.account_id,
    calendarId: row.calendar_id,
    remoteUid: row.remote_uid,
    etag: row.etag,
    title: row.title,
    description: row.description,
    location: row.location,
    meetingUrl: row.meeting_url,
    startAt: row.start_at,
    endAt: row.end_at,
    isAllDay: row.is_all_day === 1,
    timezone: row.timezone,
    rrule: row.rrule,
    exdates: row.exdates_json ? (JSON.parse(row.exdates_json) as string[]) : [],
    parentEventId: row.parent_event_id ?? null,
    recurrenceId: row.recurrence_id ?? null,
    status: row.status as EventStatus,
    rsvpStatus: row.rsvp_status as RsvpStatus,
    attendees: JSON.parse(row.attendees_json) as EventAttendee[],
    reminderMinutes: row.reminder_minutes,
    sourceMessageId: row.source_message_id,
    mirrorRuleId: row.mirror_rule_id ?? null,
    mirrorSourceEventId: row.mirror_source_event_id ?? null,
    updatedAt: row.updated_at
  };
}

export class CalendarsRepo {
  constructor(private readonly db: DatabaseSync) {}

  listCalendars(accountId?: string): Calendar[] {
    const rows = accountId
      ? (this.db
          .prepare('SELECT * FROM calendars WHERE account_id = ? ORDER BY is_primary DESC, name ASC')
          .all(accountId) as unknown as CalendarRow[])
      : (this.db
          .prepare('SELECT * FROM calendars ORDER BY account_id ASC, is_primary DESC, name ASC')
          .all() as unknown as CalendarRow[]);
    return rows.map(mapCalendar);
  }

  getCalendar(id: string): Calendar | null {
    const row = this.db
      .prepare('SELECT * FROM calendars WHERE id = ?')
      .get(id) as unknown as CalendarRow | undefined;
    return row ? mapCalendar(row) : null;
  }

  getPrimaryCalendar(accountId: string): Calendar | null {
    const row = this.db
      .prepare('SELECT * FROM calendars WHERE account_id = ? ORDER BY is_primary DESC, name ASC LIMIT 1')
      .get(accountId) as unknown as CalendarRow | undefined;
    return row ? mapCalendar(row) : null;
  }

  upsertCalendar(cal: Calendar): Calendar {
    this.db
      .prepare(
        `INSERT INTO calendars (id, account_id, remote_id, name, color, is_visible, is_primary, read_only, ctag)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(account_id, remote_id) DO UPDATE SET
           name = excluded.name,
           color = excluded.color,
           is_primary = excluded.is_primary,
           read_only = excluded.read_only,
           ctag = COALESCE(excluded.ctag, calendars.ctag)`
      )
      .run(
        cal.id,
        cal.accountId,
        cal.remoteId,
        cal.name,
        cal.color,
        cal.isVisible ? 1 : 0,
        cal.isPrimary ? 1 : 0,
        cal.readOnly ? 1 : 0,
        cal.ctag
      );

    const row = this.db
      .prepare('SELECT * FROM calendars WHERE account_id = ? AND remote_id = ?')
      .get(cal.accountId, cal.remoteId) as unknown as CalendarRow;
    return mapCalendar(row);
  }

  setCalendarVisibility(calendarId: string, isVisible: boolean): void {
    this.db
      .prepare('UPDATE calendars SET is_visible = ? WHERE id = ?')
      .run(isVisible ? 1 : 0, calendarId);
  }

  getEvent(id: string): CalendarEvent | null {
    const row = this.db
      .prepare('SELECT * FROM events WHERE id = ?')
      .get(id) as unknown as EventRow | undefined;
    return row ? mapEvent(row) : null;
  }

  upsertEvent(event: CalendarEvent): CalendarEvent {
    this.db
      .prepare(
        `INSERT INTO events (
          id, account_id, calendar_id, remote_uid, etag, title, description, location,
          meeting_url, start_at, end_at, is_all_day, timezone, rrule, exdates_json, parent_event_id, recurrence_id,
          status, rsvp_status, attendees_json, reminder_minutes, source_message_id, mirror_rule_id, mirror_source_event_id, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          calendar_id = excluded.calendar_id,
          remote_uid = COALESCE(excluded.remote_uid, events.remote_uid),
          etag = COALESCE(excluded.etag, events.etag),
          title = excluded.title,
          description = excluded.description,
          location = excluded.location,
          meeting_url = excluded.meeting_url,
          start_at = excluded.start_at,
          end_at = excluded.end_at,
          is_all_day = excluded.is_all_day,
          timezone = excluded.timezone,
          rrule = excluded.rrule,
          exdates_json = excluded.exdates_json,
          parent_event_id = excluded.parent_event_id,
          recurrence_id = excluded.recurrence_id,
          status = excluded.status,
          rsvp_status = excluded.rsvp_status,
          attendees_json = excluded.attendees_json,
          reminder_minutes = excluded.reminder_minutes,
          source_message_id = COALESCE(excluded.source_message_id, events.source_message_id),
          mirror_rule_id = excluded.mirror_rule_id,
          mirror_source_event_id = excluded.mirror_source_event_id,
          updated_at = excluded.updated_at`
      )
      .run(
        event.id,
        event.accountId,
        event.calendarId,
        event.remoteUid,
        event.etag,
        event.title,
        event.description,
        event.location,
        event.meetingUrl,
        event.startAt,
        event.endAt,
        event.isAllDay ? 1 : 0,
        event.timezone,
        event.rrule,
        JSON.stringify(event.exdates ?? []),
        event.parentEventId ?? null,
        event.recurrenceId ?? null,
        event.status,
        event.rsvpStatus,
        JSON.stringify(event.attendees),
        event.reminderMinutes,
        event.sourceMessageId,
        event.mirrorRuleId ?? null,
        event.mirrorSourceEventId ?? null,
        event.updatedAt
      );

    return this.getEvent(event.id)!;
  }

  saveEventInput(input: SaveEventInput): CalendarEvent {
    const existing = input.id ? this.getEvent(input.id) : null;
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();

    return this.upsertEvent({
      id,
      accountId: input.accountId,
      calendarId: input.calendarId,
      remoteUid: existing?.remoteUid ?? `meridian-${id}@local`,
      etag: existing?.etag ?? null,
      title: input.title,
      description: input.description ?? '',
      location: input.location ?? '',
      meetingUrl: input.meetingUrl ?? null,
      startAt: input.startAt,
      endAt: input.endAt,
      isAllDay: input.isAllDay ?? false,
      timezone: input.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC',
      rrule: input.rrule ?? null,
      exdates: existing?.exdates ?? [],
      parentEventId: existing?.parentEventId ?? null,
      recurrenceId: existing?.recurrenceId ?? null,
      status: input.status ?? 'confirmed',
      rsvpStatus: input.rsvpStatus ?? 'accepted',
      attendees: input.attendees ?? [],
      reminderMinutes: input.reminderMinutes ?? 15,
      sourceMessageId: input.sourceMessageId ?? existing?.sourceMessageId ?? null,
      mirrorRuleId: existing?.mirrorRuleId ?? null,
      mirrorSourceEventId: existing?.mirrorSourceEventId ?? null,
      updatedAt: now
    });
  }

  upsertEventByRemoteUid(
    accountId: string,
    calendarId: string,
    remoteUid: string,
    data: Omit<CalendarEvent, 'id' | 'accountId' | 'calendarId' | 'remoteUid'>
  ): CalendarEvent {
    const existingRow = this.db
      .prepare('SELECT * FROM events WHERE account_id = ? AND calendar_id = ? AND remote_uid = ?')
      .get(accountId, calendarId, remoteUid) as unknown as EventRow | undefined;
    const existing = existingRow ? mapEvent(existingRow) : null;

    return this.upsertEvent({
      ...data,
      exdates: data.exdates ?? existing?.exdates ?? [],
      parentEventId:
        data.parentEventId !== undefined ? data.parentEventId : (existing?.parentEventId ?? null),
      recurrenceId:
        data.recurrenceId !== undefined ? data.recurrenceId : (existing?.recurrenceId ?? null),
      mirrorRuleId:
        data.mirrorRuleId !== undefined ? data.mirrorRuleId : (existing?.mirrorRuleId ?? null),
      mirrorSourceEventId:
        data.mirrorSourceEventId !== undefined
          ? data.mirrorSourceEventId
          : (existing?.mirrorSourceEventId ?? null),
      id: existing?.id ?? randomUUID(),
      accountId,
      calendarId,
      remoteUid
    });
  }

  deleteEvent(eventId: string): void {
    this.db.prepare('DELETE FROM events WHERE id = ? OR parent_event_id = ?').run(eventId, eventId);
  }

  addExdate(masterEventId: string, occurrenceStartIso: string): CalendarEvent | null {
    const master = this.getEvent(masterEventId);
    if (!master) return null;
    const set = new Set(master.exdates ?? []);
    set.add(occurrenceStartIso);
    return this.upsertEvent({
      ...master,
      exdates: Array.from(set),
      updatedAt: new Date().toISOString()
    });
  }

  saveOccurrenceException(
    masterEventId: string,
    originalStartIso: string,
    override: SaveEventInput
  ): CalendarEvent {
    const master = this.getEvent(masterEventId);
    if (!master) {
      throw new Error('Master recurring event not found');
    }
    this.addExdate(masterEventId, originalStartIso);
    const id = randomUUID();
    const now = new Date().toISOString();
    return this.upsertEvent({
      id,
      accountId: override.accountId || master.accountId,
      calendarId: override.calendarId || master.calendarId,
      remoteUid: `${master.remoteUid ?? master.id}-ex-${Date.now()}`,
      etag: null,
      title: override.title,
      description: override.description ?? master.description,
      location: override.location ?? master.location,
      meetingUrl: override.meetingUrl ?? master.meetingUrl,
      startAt: override.startAt,
      endAt: override.endAt,
      isAllDay: override.isAllDay ?? master.isAllDay,
      timezone: override.timezone ?? master.timezone,
      rrule: null,
      exdates: [],
      parentEventId: master.id,
      recurrenceId: originalStartIso,
      status: override.status ?? 'confirmed',
      rsvpStatus: override.rsvpStatus ?? 'accepted',
      attendees: override.attendees ?? master.attendees,
      reminderMinutes: override.reminderMinutes ?? master.reminderMinutes,
      sourceMessageId: override.sourceMessageId ?? master.sourceMessageId,
      mirrorRuleId: null,
      mirrorSourceEventId: null,
      updatedAt: now
    });
  }

  listCandidateEventsForWindow(
    rangeStartIso: string,
    rangeEndIso: string,
    options?: { accountIds?: string[]; visibleOnly?: boolean }
  ): CalendarEvent[] {
    const conditions: string[] = [
      '(e.rrule IS NOT NULL OR (e.start_at <= ? AND e.end_at >= ?))'
    ];
    const params: SQLInputValue[] = [rangeEndIso, rangeStartIso];

    if (options?.visibleOnly !== false) {
      conditions.push('c.is_visible = 1');
    }

    if (options?.accountIds && options.accountIds.length > 0) {
      const placeholders = options.accountIds.map(() => '?').join(', ');
      conditions.push(`e.account_id IN (${placeholders})`);
      params.push(...options.accountIds);
    }

    const rows = this.db
      .prepare(
        `SELECT e.*
         FROM events e
         JOIN calendars c ON c.id = e.calendar_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY e.start_at ASC`
      )
      .all(...params) as unknown as EventRow[];

    return rows.map(mapEvent);
  }

  listAllEvents(calendarId?: string): CalendarEvent[] {
    const rows = calendarId
      ? (this.db
          .prepare('SELECT * FROM events WHERE calendar_id = ? ORDER BY start_at ASC')
          .all(calendarId) as unknown as EventRow[])
      : (this.db
          .prepare('SELECT * FROM events ORDER BY start_at ASC')
          .all() as unknown as EventRow[]);
    return rows.map(mapEvent);
  }

  searchEvents(
    rawQuery: string,
    filters?: { accountIds?: string[]; limit?: number; now?: Date }
  ): CalendarEvent[] {
    const parsed = parseNaturalSearchQuery(rawQuery, filters?.now);
    if (parsed.hasMailOnlyDirectives) {
      return [];
    }

    const fts = parsed.freeText ? sanitizeFtsQuery(parsed.freeText) : '';
    const hasDateRange = Boolean(parsed.dateFromIso && parsed.dateToIso);
    const attendeeFilter = (parsed.fromFilter || parsed.toFilter)?.toLowerCase();

    if (!fts && !hasDateRange && !attendeeFilter) return [];

    const conditions: string[] = [];
    const params: SQLInputValue[] = [];

    if (fts) {
      conditions.push('e.rowid IN (SELECT rowid FROM events_fts WHERE events_fts MATCH ?)');
      params.push(fts);
    }
    if (attendeeFilter) {
      const like = `%${attendeeFilter}%`;
      conditions.push(
        '(LOWER(e.attendees_json) LIKE ? OR LOWER(e.title) LIKE ? OR LOWER(e.description) LIKE ?)'
      );
      params.push(like, like, like);
    }
    if (hasDateRange) {
      conditions.push('(e.rrule IS NOT NULL OR (e.start_at <= ? AND e.end_at >= ?))');
      params.push(parsed.dateToIso!, parsed.dateFromIso!);
    }
    if (filters?.accountIds && filters.accountIds.length > 0) {
      const placeholders = filters.accountIds.map(() => '?').join(', ');
      conditions.push(`e.account_id IN (${placeholders})`);
      params.push(...filters.accountIds);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.db
      .prepare(
        `SELECT e.*
         FROM events e
         ${whereClause}
         ORDER BY e.start_at DESC
         LIMIT ?`
      )
      .all(...params, hasDateRange ? 200 : (filters?.limit ?? 40)) as unknown as EventRow[];

    const mapped = rows.map(mapEvent);
    if (!hasDateRange) {
      return mapped;
    }

    // Expand recurring masters inside the requested date range so daily/weekly standups match accurately
    const expanded = expandEventsInRange(mapped, parsed.dateFromIso!, parsed.dateToIso!, {
      getCalendarMeta: () => ({ calendarColor: '#6366f1', calendarName: '', accountName: '' })
    });
    const byId = new Map(mapped.map((ev) => [ev.id, ev]));
    const matchedEvents: CalendarEvent[] = [];
    const seen = new Set<string>();
    for (const occ of expanded) {
      if (seen.has(occ.eventId)) continue;
      seen.add(occ.eventId);
      const base = byId.get(occ.eventId);
      if (base) {
        matchedEvents.push({
          ...base,
          baseStartAt: base.startAt,
          baseEndAt: base.endAt,
          startAt: occ.startAt,
          endAt: occ.endAt
        });
      }
      if (matchedEvents.length >= (filters?.limit ?? 40)) break;
    }
    return matchedEvents;
  }
}
