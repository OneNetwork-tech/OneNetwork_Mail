import { randomUUID } from 'crypto';
import type {
  OAuthTokens,
  OutboxMutation,
  RsvpStatus,
  SendMailInput
} from '../../shared/types';
import { classifyFocused } from '../domain/focusedClassifier';
import { runOAuthLoopbackFlow } from './oauthLoopback';
import { ReauthRequiredError, type ProviderAdapter, type ProviderContext, type SyncResult } from './types';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/calendar'
];

export class GoogleProvider implements ProviderAdapter {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async authenticate(
    clientId: string,
    clientSecret: string | null,
    openBrowser: (url: string) => Promise<void> | void
  ): Promise<{ tokens: OAuthTokens; email: string; name: string }> {
    const tokens = await runOAuthLoopbackFlow({
      authorizationEndpoint: GOOGLE_AUTH_URL,
      tokenEndpoint: GOOGLE_TOKEN_URL,
      clientId,
      clientSecret,
      scopes: GOOGLE_SCOPES,
      extraAuthParams: { access_type: 'offline', prompt: 'consent' },
      openBrowser,
      fetchImpl: this.fetchImpl
    });

    const userRes = await this.fetchImpl('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` }
    });
    const profile = (await userRes.json()) as { email?: string; name?: string };
    return {
      tokens,
      email: profile.email || 'gmail-user@gmail.com',
      name: profile.name || profile.email || 'Google Account'
    };
  }

  private async ensureAccessToken(ctx: ProviderContext): Promise<string> {
    const tokens = ctx.secrets.oauthTokens;
    if (!tokens) throw new ReauthRequiredError();

    if (tokens.expiresAt > Date.now() + 60_000) {
      return tokens.accessToken;
    }

    if (!tokens.refreshToken) {
      throw new ReauthRequiredError();
    }

    const settings = ctx.settingsRepo.getSettings();
    const clientSecret = ctx.settingsRepo.getGoogleClientSecret();
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: settings.googleClientId,
      refresh_token: tokens.refreshToken
    });
    if (clientSecret) {
      body.set('client_secret', clientSecret);
    }

    const res = await this.fetchImpl(GOOGLE_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });

    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };

    if (!res.ok || !data.access_token) {
      if (data.error === 'invalid_grant' || res.status === 400 || res.status === 401) {
        throw new ReauthRequiredError();
      }
      throw new Error(`Google token refresh failed: ${data.error || res.status}`);
    }

    const updatedTokens: OAuthTokens = {
      ...tokens,
      accessToken: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000
    };
    ctx.updateSecrets({ ...ctx.secrets, oauthTokens: updatedTokens });
    return updatedTokens.accessToken;
  }

  async syncMail(ctx: ProviderContext): Promise<SyncResult> {
    const token = await this.ensureAccessToken(ctx);
    const settings = ctx.settingsRepo.getSettings();
    const inbox = ctx.accountsRepo.upsertFolder({
      id: `${ctx.account.id}-inbox`,
      accountId: ctx.account.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });

    const listUrl = `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${Math.min(
      settings.syncMaxMessagesPerFolder,
      100
    )}&q=${encodeURIComponent(`newer_than:${settings.syncWindowDays}d`)}`;

    const listRes = await this.fetchImpl(listUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (listRes.status === 401) throw new ReauthRequiredError();
    if (!listRes.ok) throw new Error(`Gmail list failed (${listRes.status})`);

    const listData = (await listRes.json()) as {
      messages?: Array<{ id: string; threadId: string }>;
      nextPageToken?: string;
    };
    if (listData.nextPageToken) {
      ctx.accountsRepo.updateFolderCursor(inbox.id, listData.nextPageToken);
    }

    let added = 0;
    for (const item of listData.messages ?? []) {
      if (ctx.messagesRepo.getMessageByRemoteUid(ctx.account.id, inbox.id, item.id)) continue;

      const msgRes = await this.fetchImpl(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${item.id}?format=full`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!msgRes.ok) continue;

      const raw = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        labelIds?: string[];
        internalDate?: string;
        payload?: {
          headers?: Array<{ name: string; value: string }>;
          body?: { data?: string };
          parts?: Array<{ mimeType?: string; body?: { data?: string } }>;
        };
      };

      const headers: Record<string, string> = {};
      for (const h of raw.payload?.headers ?? []) {
        headers[h.name.toLowerCase()] = h.value;
      }

      const fromHeader = headers['from'] ?? '';
      const emailMatch = fromHeader.match(/<([^>]+)>/);
      const fromEmail = emailMatch ? emailMatch[1] : fromHeader.trim();
      const fromName = emailMatch ? fromHeader.replace(/<[^>]+>/, '').replace(/"/g, '').trim() : fromEmail;

      const htmlPart = raw.payload?.parts?.find((p) => p.mimeType === 'text/html')?.body?.data;
      const textPart =
        raw.payload?.parts?.find((p) => p.mimeType === 'text/plain')?.body?.data ??
        raw.payload?.body?.data;
      const bodyText = textPart ? Buffer.from(textPart, 'base64url').toString('utf8') : raw.snippet ?? '';
      const bodyHtml = htmlPart
        ? Buffer.from(htmlPart, 'base64url').toString('utf8')
        : `<p>${bodyText}</p>`;

      const labels = new Set(raw.labelIds ?? []);
      const isFocused = classifyFocused({
        providerSignal: labels.has('CATEGORY_PERSONAL')
          ? 'focused'
          : labels.has('CATEGORY_PROMOTIONS') || labels.has('CATEGORY_UPDATES')
            ? 'other'
            : undefined,
        headers,
        fromEmail
      });

      ctx.messagesRepo.upsertMessage({
        id: randomUUID(),
        accountId: ctx.account.id,
        folderId: inbox.id,
        remoteUid: raw.id,
        messageIdHeader: headers['message-id'] ?? null,
        threadId: raw.threadId,
        subject: headers['subject'] || '(No Subject)',
        fromName: fromName || fromEmail,
        fromEmail,
        to: headers['to'] ? [{ email: headers['to'] }] : [],
        cc: [],
        bcc: [],
        snippet: raw.snippet ?? bodyText.slice(0, 140),
        bodyText,
        bodyHtml,
        date: raw.internalDate ? new Date(Number(raw.internalDate)).toISOString() : new Date().toISOString(),
        isRead: !labels.has('UNREAD'),
        isStarred: labels.has('STARRED'),
        isPinned: false,
        isFocused,
        isArchived: !labels.has('INBOX'),
        isTrashed: labels.has('TRASH'),
        isDraft: labels.has('DRAFT'),
        snoozedUntil: null,
        hasAttachments: false,
        icsPayload: null,
        icsRsvpStatus: null,
        createdAt: new Date().toISOString()
      });
      added += 1;
    }

    return { added };
  }

  async syncCalendar(ctx: ProviderContext): Promise<SyncResult> {
    const token = await this.ensureAccessToken(ctx);
    const calListRes = await this.fetchImpl(
      'https://www.googleapis.com/calendar/v3/users/me/calendarList',
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (calListRes.status === 401) throw new ReauthRequiredError();
    if (!calListRes.ok) throw new Error(`Google Calendar list failed (${calListRes.status})`);

    const calList = (await calListRes.json()) as {
      items?: Array<{ id: string; summary?: string; primary?: boolean; backgroundColor?: string; accessRole?: string }>;
    };

    const timeMin = new Date(Date.now() - 30 * 86_400_000).toISOString();
    let added = 0;

    for (const rc of calList.items ?? []) {
      const cal = ctx.calendarsRepo.upsertCalendar({
        id: `${ctx.account.id}-gcal-${rc.id.replace(/[^a-zA-Z0-9]/g, '_')}`,
        accountId: ctx.account.id,
        remoteId: rc.id,
        name: rc.summary || 'Google Calendar',
        color: rc.backgroundColor || ctx.account.color,
        isVisible: true,
        isPrimary: Boolean(rc.primary),
        readOnly: rc.accessRole === 'reader' || rc.accessRole === 'freeBusyReader',
        ctag: null
      });

      const evRes = await this.fetchImpl(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(rc.id)}/events?timeMin=${encodeURIComponent(
          timeMin
        )}&maxResults=250`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!evRes.ok) continue;

      const evData = (await evRes.json()) as {
        items?: Array<{
          id: string;
          etag?: string;
          summary?: string;
          description?: string;
          location?: string;
          hangoutLink?: string;
          start?: { dateTime?: string; date?: string; timeZone?: string };
          end?: { dateTime?: string; date?: string };
          recurrence?: string[];
          status?: string;
          attendees?: Array<{ email: string; displayName?: string; responseStatus?: string }>;
        }>;
      };

      for (const item of evData.items ?? []) {
        const startAt = item.start?.dateTime ?? (item.start?.date ? `${item.start.date}T00:00:00.000Z` : null);
        const endAt = item.end?.dateTime ?? (item.end?.date ? `${item.end.date}T00:00:00.000Z` : null);
        if (!startAt || !endAt) continue;

        ctx.calendarsRepo.upsertEventByRemoteUid(ctx.account.id, cal.id, item.id, {
          etag: item.etag ?? null,
          title: item.summary || '(Untitled)',
          description: item.description ?? '',
          location: item.location ?? '',
          meetingUrl: item.hangoutLink ?? null,
          startAt: new Date(startAt).toISOString(),
          endAt: new Date(endAt).toISOString(),
          isAllDay: Boolean(item.start?.date && !item.start?.dateTime),
          timezone: item.start?.timeZone ?? 'UTC',
          rrule: item.recurrence?.find((r) => r.startsWith('RRULE:')) ?? null,
          status: item.status === 'cancelled' ? 'cancelled' : item.status === 'tentative' ? 'tentative' : 'confirmed',
          rsvpStatus: 'accepted',
          attendees: (item.attendees ?? []).map((a) => ({
            email: a.email,
            name: a.displayName,
            status:
              a.responseStatus === 'accepted'
                ? 'accepted'
                : a.responseStatus === 'tentative'
                  ? 'tentative'
                  : a.responseStatus === 'declined'
                    ? 'declined'
                    : 'needs_action'
          })),
          reminderMinutes: 15,
          sourceMessageId: null,
          updatedAt: new Date().toISOString()
        });
        added += 1;
      }
    }

    return { added };
  }

  async sendMail(ctx: ProviderContext, input: SendMailInput): Promise<{ remoteId?: string }> {
    const token = await this.ensureAccessToken(ctx);
    const rawMime = [
      `To: ${input.to.map((a) => a.email).join(', ')}`,
      input.cc?.length ? `Cc: ${input.cc.map((a) => a.email).join(', ')}` : '',
      `Subject: ${input.subject}`,
      'Content-Type: text/html; charset=utf-8',
      '',
      input.bodyHtml || input.bodyText
    ]
      .filter(Boolean)
      .join('\r\n');

    const res = await this.fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ raw: Buffer.from(rawMime, 'utf8').toString('base64url') })
    });
    if (!res.ok) throw new Error(`Gmail send failed (${res.status})`);
    const data = (await res.json()) as { id?: string };
    return { remoteId: data.id };
  }

  async rsvpInvite(
    ctx: ProviderContext,
    payload: {
      messageId: string;
      status: RsvpStatus;
      uid: string;
      organizerEmail: string;
      title: string;
      startAt: string;
      endAt: string;
      sequence: number;
    }
  ): Promise<void> {
    const token = await this.ensureAccessToken(ctx);
    const responseStatus =
      payload.status === 'accepted'
        ? 'accepted'
        : payload.status === 'tentative'
          ? 'tentative'
          : 'declined';

    const lookup = await this.fetchImpl(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?iCalUID=${encodeURIComponent(payload.uid)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!lookup.ok) return;
    const data = (await lookup.json()) as { items?: Array<{ id: string }> };
    const remoteEventId = data.items?.[0]?.id;
    if (!remoteEventId) return;

    await this.fetchImpl(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(remoteEventId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          attendees: [{ email: ctx.account.email, responseStatus }]
        })
      }
    );
  }

  async applyOutboxMutation(mutation: OutboxMutation, ctx: ProviderContext): Promise<void> {
    const token = await this.ensureAccessToken(ctx);
    if (mutation.entityType === 'event' && mutation.action === 'upsert_event') {
      const event = ctx.calendarsRepo.getEvent(String(mutation.payload.eventId ?? ''));
      const cal = event ? ctx.calendarsRepo.getCalendar(event.calendarId) : null;
      if (!event || !cal || cal.readOnly) return;

      const body = {
        summary: event.title,
        description: event.description,
        location: event.location,
        start: event.isAllDay ? { date: event.startAt.slice(0, 10) } : { dateTime: event.startAt },
        end: event.isAllDay ? { date: event.endAt.slice(0, 10) } : { dateTime: event.endAt }
      };
      await this.fetchImpl(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.remoteId)}/events`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      );
    } else if (mutation.entityType === 'rsvp' && mutation.action === 'rsvp_reply') {
      await this.rsvpInvite(ctx, mutation.payload as Parameters<GoogleProvider['rsvpInvite']>[1]);
    }
  }
}
