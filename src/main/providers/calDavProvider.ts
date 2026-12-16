import { DAVClient } from 'tsdav';
import type {
  AccountInput,
  CalendarEvent,
  ConnectionTestResult,
  OutboxMutation
} from '../../shared/types';
import { exportEventsToIcs, parseIcsEvents } from '../domain/icsService';
import { EtagConflictError, type ProviderAdapter, type ProviderContext, type SyncResult } from './types';

export class CalDavProvider implements ProviderAdapter {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async testConnection(input: AccountInput): Promise<ConnectionTestResult> {
    if (input.providerType === 'ics_feed' && input.config.icsFeedUrl) {
      try {
        const res = await this.fetchImpl(input.config.icsFeedUrl);
        if (!res.ok) return { ok: false, calendarOk: false, error: `ICS feed HTTP ${res.status}` };
        const text = await res.text();
        if (!text.includes('BEGIN:VCALENDAR')) {
          return { ok: false, calendarOk: false, error: 'URL did not return a valid VCALENDAR feed' };
        }
        return { ok: true, calendarOk: true };
      } catch (err) {
        return { ok: false, calendarOk: false, error: err instanceof Error ? err.message : String(err) };
      }
    }

    const caldav = input.config.caldav;
    const pass = input.secrets?.caldavPassword || input.secrets?.imapPassword;
    if (!caldav || !pass) {
      return { ok: false, calendarOk: false, error: 'CalDAV URL and password are required' };
    }

    try {
      const client = new DAVClient({
        serverUrl: caldav.serverUrl,
        credentials: { username: caldav.username || input.email, password: pass },
        authMethod: 'Basic',
        defaultAccountType: 'caldav'
      });
      await client.login();
      return { ok: true, calendarOk: true };
    } catch (err) {
      return {
        ok: false,
        calendarOk: false,
        error: `CalDAV: ${err instanceof Error ? err.message : String(err)}`
      };
    }
  }

  async syncCalendar(ctx: ProviderContext): Promise<SyncResult> {
    if (ctx.account.providerType === 'ics_feed' && ctx.account.config.icsFeedUrl) {
      return this.syncIcsFeed(ctx, ctx.account.config.icsFeedUrl);
    }

    const caldav = ctx.account.config.caldav;
    const pass = ctx.secrets.caldavPassword || ctx.secrets.imapPassword;
    if (!caldav || !pass) return { added: 0 };

    const client = new DAVClient({
      serverUrl: caldav.serverUrl,
      credentials: { username: caldav.username || ctx.account.email, password: pass },
      authMethod: 'Basic',
      defaultAccountType: 'caldav'
    });
    await client.login();
    const remoteCalendars = await client.fetchCalendars();
    let added = 0;

    for (let i = 0; i < remoteCalendars.length; i += 1) {
      const rc = remoteCalendars[i];
      const cal = ctx.calendarsRepo.upsertCalendar({
        id: `${ctx.account.id}-cal-${i}`,
        accountId: ctx.account.id,
        remoteId: rc.url,
        name: typeof rc.displayName === 'string' && rc.displayName ? rc.displayName : ctx.account.name,
        color: ctx.account.color,
        isVisible: true,
        isPrimary: i === 0,
        readOnly: false,
        ctag: rc.ctag ?? null
      });

      const objects = await client.fetchCalendarObjects({ calendar: rc });
      for (const obj of objects) {
        if (!obj.data) continue;
        const parsedList = parseIcsEvents(String(obj.data));
        for (const ev of parsedList) {
          ctx.calendarsRepo.upsertEventByRemoteUid(ctx.account.id, cal.id, ev.uid, {
            etag: obj.etag ?? null,
            title: ev.title,
            description: ev.description,
            location: ev.location,
            meetingUrl: ev.meetingUrl,
            startAt: ev.startAt,
            endAt: ev.endAt,
            isAllDay: ev.isAllDay,
            timezone: 'UTC',
            rrule: ev.rrule,
            status: 'confirmed',
            rsvpStatus: 'accepted',
            attendees: ev.attendees,
            reminderMinutes: 15,
            sourceMessageId: null,
            updatedAt: new Date().toISOString()
          });
          added += 1;
        }
      }
    }

    return { added };
  }

  private async syncIcsFeed(ctx: ProviderContext, url: string): Promise<SyncResult> {
    const res = await this.fetchImpl(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch ICS feed (HTTP ${res.status})`);
    }
    const text = await res.text();
    const parsedEvents = parseIcsEvents(text);

    const cal = ctx.calendarsRepo.upsertCalendar({
      id: `${ctx.account.id}-ics-feed`,
      accountId: ctx.account.id,
      remoteId: url,
      name: ctx.account.name,
      color: ctx.account.color,
      isVisible: true,
      isPrimary: true,
      readOnly: true,
      ctag: null
    });

    for (const ev of parsedEvents) {
      ctx.calendarsRepo.upsertEventByRemoteUid(ctx.account.id, cal.id, ev.uid, {
        etag: null,
        title: ev.title,
        description: ev.description,
        location: ev.location,
        meetingUrl: ev.meetingUrl,
        startAt: ev.startAt,
        endAt: ev.endAt,
        isAllDay: ev.isAllDay,
        timezone: 'UTC',
        rrule: ev.rrule,
        status: 'confirmed',
        rsvpStatus: 'accepted',
        attendees: ev.attendees,
        reminderMinutes: 15,
        sourceMessageId: null,
        updatedAt: new Date().toISOString()
      });
    }

    return { added: parsedEvents.length };
  }

  async putCalDavEventWithEtag(
    objectUrl: string,
    icsPayload: string,
    etag: string | null,
    authHeader: string,
    fallbackServerEvent: CalendarEvent
  ): Promise<{ etag: string | null }> {
    const headers: Record<string, string> = {
      'Content-Type': 'text/calendar; charset=utf-8',
      Authorization: authHeader
    };
    if (etag) {
      headers['If-Match'] = etag;
    }

    const res = await this.fetchImpl(objectUrl, {
      method: 'PUT',
      headers,
      body: icsPayload
    });

    if (res.status === 412) {
      let serverEvent = fallbackServerEvent;
      try {
        const getRes = await this.fetchImpl(objectUrl, {
          method: 'GET',
          headers: { Authorization: authHeader }
        });
        if (getRes.ok) {
          const remoteIcs = await getRes.text();
          const parsed = parseIcsEvents(remoteIcs)[0];
          if (parsed) {
            serverEvent = {
              ...fallbackServerEvent,
              etag: getRes.headers.get('etag') ?? fallbackServerEvent.etag,
              title: parsed.title,
              description: parsed.description,
              location: parsed.location,
              meetingUrl: parsed.meetingUrl,
              startAt: parsed.startAt,
              endAt: parsed.endAt,
              isAllDay: parsed.isAllDay,
              rrule: parsed.rrule,
              attendees: parsed.attendees,
              updatedAt: new Date().toISOString()
            };
          }
        }
      } catch {
        // Fallback to last known event if server GET fails
      }

      throw new EtagConflictError(
        'This calendar event was updated on the server while you were editing. Server version restored.',
        serverEvent
      );
    }

    if (!res.ok) {
      throw new Error(`CalDAV PUT failed with HTTP ${res.status}`);
    }

    return { etag: res.headers.get('etag') };
  }

  async applyOutboxMutation(mutation: OutboxMutation, ctx: ProviderContext): Promise<void> {
    if (ctx.account.providerType === 'ics_feed') return;
    const caldav = ctx.account.config.caldav;
    const pass = ctx.secrets.caldavPassword || ctx.secrets.imapPassword;
    if (!caldav || !pass) return;

    const authHeader = `Basic ${Buffer.from(`${caldav.username || ctx.account.email}:${pass}`).toString('base64')}`;

    if (mutation.action === 'upsert_event') {
      const eventId = String(mutation.payload.eventId ?? '');
      const event = ctx.calendarsRepo.getEvent(eventId);
      if (!event) return;
      const cal = ctx.calendarsRepo.getCalendar(event.calendarId);
      if (!cal || cal.readOnly) return;

      const baseUrl = cal.remoteId.endsWith('/') ? cal.remoteId : `${cal.remoteId}/`;
      const uid = event.remoteUid ?? `${event.id}@meridian.local`;
      const objectUrl = `${baseUrl}${encodeURIComponent(uid)}.ics`;
      const ics = exportEventsToIcs([event]);
      const result = await this.putCalDavEventWithEtag(objectUrl, ics, event.etag, authHeader, event);
      if (result.etag) {
        ctx.calendarsRepo.upsertEvent({ ...event, etag: result.etag });
      }
    } else if (mutation.action === 'delete_event') {
      const remoteUid = String(mutation.payload.remoteUid ?? '');
      const calendarRemoteId = String(mutation.payload.calendarRemoteId ?? '');
      if (!remoteUid || !calendarRemoteId) return;
      const baseUrl = calendarRemoteId.endsWith('/') ? calendarRemoteId : `${calendarRemoteId}/`;
      const delRes = await this.fetchImpl(`${baseUrl}${encodeURIComponent(remoteUid)}.ics`, {
        method: 'DELETE',
        headers: { Authorization: authHeader }
      });
      if (!delRes.ok && delRes.status !== 404) {
        throw new Error(`CalDAV DELETE failed with HTTP ${delRes.status}`);
      }
    }
  }
}
