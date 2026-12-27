import { randomUUID } from 'crypto';
import type {
  Attachment,
  OAuthTokens,
  OutOfOfficeConfig,
  OutboxMutation,
  RsvpStatus,
  SendMailInput
} from '../../shared/types';
import { classifyFocused } from '../domain/focusedClassifier';
import { parseListUnsubscribeHeader } from '../domain/unsubscribe';
import { runOAuthLoopbackFlow } from './oauthLoopback';
import { ReauthRequiredError, type ProviderAdapter, type ProviderContext, type SyncResult } from './types';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/calendar'
];

interface GmailMimePart {
  mimeType?: string;
  filename?: string;
  headers?: Array<{ name: string; value: string }>;
  body?: { data?: string; attachmentId?: string; size?: number };
  parts?: GmailMimePart[];
}

function extractGmailMimeParts(root?: GmailMimePart): {
  htmlData?: string;
  textData?: string;
  icsData?: string;
  attachments: Array<{
    filename: string;
    mimeType: string;
    sizeBytes: number;
    remotePartId: string | null;
    contentId: string | null;
  }>;
} {
  let htmlData: string | undefined;
  let textData: string | undefined;
  let icsData: string | undefined;
  const attachments: Array<{
    filename: string;
    mimeType: string;
    sizeBytes: number;
    remotePartId: string | null;
    contentId: string | null;
  }> = [];

  const walk = (part?: GmailMimePart): void => {
    if (!part) return;
    const mime = (part.mimeType ?? '').toLowerCase();
    const cidHeader = part.headers?.find((h) => h.name.toLowerCase() === 'content-id')?.value ?? null;
    if ((part.filename && part.filename.trim().length > 0) || (cidHeader && part.body?.attachmentId)) {
      attachments.push({
        filename: part.filename || 'inline-asset',
        mimeType: part.mimeType || 'application/octet-stream',
        sizeBytes: part.body?.size ?? 0,
        remotePartId: part.body?.attachmentId ?? null,
        contentId: cidHeader
      });
    }
    if (mime === 'text/html' && part.body?.data && !htmlData) {
      htmlData = part.body.data;
    } else if (mime === 'text/plain' && part.body?.data && !textData) {
      textData = part.body.data;
    } else if ((mime === 'text/calendar' || mime === 'application/ics') && part.body?.data && !icsData) {
      icsData = part.body.data;
    }
    for (const child of part.parts ?? []) {
      walk(child);
    }
  };

  walk(root);
  return { htmlData, textData, icsData, attachments };
}

function parseGoogleDate(dateObj?: { dateTime?: string; date?: string }): string | null {
  if (!dateObj) return null;
  if (dateObj.dateTime) return new Date(dateObj.dateTime).toISOString();
  if (dateObj.date) {
    const [y, m, d] = dateObj.date.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 0, 0, 0, 0).toISOString();
  }
  return null;
}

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
    if (!userRes.ok) {
      throw new Error(`Failed to fetch Google user profile (HTTP ${userRes.status})`);
    }
    const profile = (await userRes.json()) as { email?: string; name?: string };
    if (!profile.email) {
      throw new Error('Google profile response did not include an email address.');
    }
    return {
      tokens,
      email: profile.email,
      name: profile.name || profile.email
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

    let data: { access_token?: string; expires_in?: number; error?: string } = {};
    try {
      data = (await res.json()) as typeof data;
    } catch {
      // Non-JSON response
    }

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

    const delta = ctx.accountsRepo.getSyncDelta(ctx.account.id);
    let messageIdsToFetch: Array<{ id: string; threadId?: string }> = [];

    // Try incremental Gmail historyId delta sync first when cursor exists
    if (delta.gmailHistoryId) {
      const histRes = await this.fetchImpl(
        `https://gmail.googleapis.com/gmail/v1/users/me/history?startHistoryId=${encodeURIComponent(
          delta.gmailHistoryId
        )}&historyTypes=messageAdded`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (histRes.status === 401) throw new ReauthRequiredError();
      if (histRes.ok) {
        const histData = (await histRes.json()) as {
          historyId?: string;
          history?: Array<{ messagesAdded?: Array<{ message: { id: string; threadId?: string } }> }>;
        };
        if (histData.historyId) {
          ctx.accountsRepo.setSyncDelta(ctx.account.id, { gmailHistoryId: String(histData.historyId) });
        }
        for (const h of histData.history ?? []) {
          for (const addedItem of h.messagesAdded ?? []) {
            messageIdsToFetch.push(addedItem.message);
          }
        }
      } else {
        // Expired historyId (404) -> clear and fall back to bounded list
        ctx.accountsRepo.setSyncDelta(ctx.account.id, { gmailHistoryId: undefined });
      }
    }

    if (!delta.gmailHistoryId || !ctx.accountsRepo.getSyncDelta(ctx.account.id).gmailHistoryId) {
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
      messageIdsToFetch = listData.messages ?? [];

      // Record latest historyId for future incremental delta sync
      const profRes = await this.fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/profile', {
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => null);
      if (profRes?.ok) {
        const prof = (await profRes.json()) as { historyId?: string };
        if (prof.historyId) {
          ctx.accountsRepo.setSyncDelta(ctx.account.id, { gmailHistoryId: String(prof.historyId) });
        }
      }
    }

    let added = 0;
    for (const item of messageIdsToFetch) {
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
        payload?: GmailMimePart & { headers?: Array<{ name: string; value: string }> };
      };

      const headers: Record<string, string> = {};
      for (const h of raw.payload?.headers ?? []) {
        headers[h.name.toLowerCase()] = h.value;
      }

      const fromHeader = headers['from'] ?? '';
      const emailMatch = fromHeader.match(/<([^>]+)>/);
      const fromEmail = emailMatch ? emailMatch[1] : fromHeader.trim();
      const fromName = emailMatch ? fromHeader.replace(/<[^>]+>/, '').replace(/"/g, '').trim() : fromEmail;

      const extracted = extractGmailMimeParts(raw.payload);
      const bodyText = extracted.textData
        ? Buffer.from(extracted.textData, 'base64url').toString('utf8')
        : raw.snippet ?? '';
      const bodyHtml = extracted.htmlData
        ? Buffer.from(extracted.htmlData, 'base64url').toString('utf8')
        : `<p>${bodyText}</p>`;
      const icsPayload = extracted.icsData
        ? Buffer.from(extracted.icsData, 'base64url').toString('utf8')
        : null;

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

      const unsub = parseListUnsubscribeHeader(
        headers['list-unsubscribe'],
        headers['list-unsubscribe-post']
      );

      const msgId = randomUUID();
      ctx.messagesRepo.upsertMessage({
        id: msgId,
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
        hasAttachments: extracted.attachments.length > 0,
        icsPayload,
        icsRsvpStatus: icsPayload ? 'needs_action' : null,
        listUnsubscribeUrl: unsub.url,
        listUnsubscribePost: unsub.oneClickPost,
        createdAt: new Date().toISOString()
      });

      for (const att of extracted.attachments) {
        ctx.messagesRepo.upsertAttachment({
          id: randomUUID(),
          messageId: msgId,
          filename: att.filename,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
          localPath: null,
          contentId: att.contentId,
          remotePartId: att.remotePartId,
          isDownloaded: false
        });
      }

      added += 1;
    }

    return { added };
  }

  async downloadAttachment(
    ctx: ProviderContext,
    message: { remoteUid: string | null },
    attachment: Attachment
  ): Promise<Buffer | null> {
    if (!message.remoteUid || !attachment.remotePartId) return null;
    const token = await this.ensureAccessToken(ctx);
    const res = await this.fetchImpl(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
        message.remoteUid
      )}/attachments/${encodeURIComponent(attachment.remotePartId)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) throw new ReauthRequiredError();
    if (!res.ok) return null;
    const data = (await res.json()) as { data?: string };
    return data.data ? Buffer.from(data.data, 'base64url') : null;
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
        const startAt = parseGoogleDate(item.start);
        const endAt = parseGoogleDate(item.end);
        if (!startAt || !endAt) continue;

        ctx.calendarsRepo.upsertEventByRemoteUid(ctx.account.id, cal.id, item.id, {
          etag: item.etag ?? null,
          title: item.summary || '(Untitled)',
          description: item.description ?? '',
          location: item.location ?? '',
          meetingUrl: item.hangoutLink ?? null,
          startAt,
          endAt,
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

  async sendMail(
    ctx: ProviderContext,
    input: SendMailInput
  ): Promise<{ remoteId?: string; threadId?: string; messageIdHeader?: string }> {
    const token = await this.ensureAccessToken(ctx);
    let inReplyToHeader = '';
    if (input.inReplyToThreadId) {
      const msgs = ctx.messagesRepo.getThreadMessages(input.inReplyToThreadId);
      const lastHeader = [...msgs].reverse().find((m) => Boolean(m.messageIdHeader))?.messageIdHeader;
      if (lastHeader) {
        inReplyToHeader = `In-Reply-To: ${lastHeader}`;
      }
    }
    const headerLines = [
      `To: ${input.to.map((a) => a.email).join(', ')}`,
      input.cc?.length ? `Cc: ${input.cc.map((a) => a.email).join(', ')}` : '',
      inReplyToHeader,
      input.autoSubmitted ? 'Auto-Submitted: auto-replied' : '',
      input.autoSubmitted ? 'X-Auto-Response-Suppress: All' : '',
      `Subject: ${input.subject}`,
      'Content-Type: text/html; charset=utf-8'
    ].filter(Boolean);
    const rawMime = [...headerLines, '', input.bodyHtml || input.bodyText].join('\r\n');

    const bodyPayload: Record<string, string> = {
      raw: Buffer.from(rawMime, 'utf8').toString('base64url')
    };
    if (
      input.inReplyToThreadId &&
      !input.inReplyToThreadId.startsWith('thread-') &&
      !input.inReplyToThreadId.startsWith('draft-')
    ) {
      bodyPayload.threadId = input.inReplyToThreadId;
    }

    const res = await this.fetchImpl('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(bodyPayload)
    });
    if (!res.ok) throw new Error(`Gmail send failed (${res.status})`);
    const data = (await res.json()) as { id?: string; threadId?: string };
    return { remoteId: data.id, threadId: data.threadId };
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
    if (!lookup.ok) throw new Error(`Google Calendar RSVP lookup failed (${lookup.status})`);
    const data = (await lookup.json()) as { items?: Array<{ id: string }> };
    const remoteEventId = data.items?.[0]?.id;
    if (!remoteEventId) return;

    const patchRes = await this.fetchImpl(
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
    if (!patchRes.ok) throw new Error(`Google Calendar RSVP patch failed (${patchRes.status})`);
  }

  async applyOutboxMutation(mutation: OutboxMutation, ctx: ProviderContext): Promise<void> {
    const token = await this.ensureAccessToken(ctx);

    if (mutation.entityType === 'mail' && mutation.action === 'flag_update') {
      const threadId = String(mutation.payload.threadId ?? '');
      const addLabelIds: string[] = [];
      const removeLabelIds: string[] = [];
      if (mutation.payload.isRead === true) removeLabelIds.push('UNREAD');
      if (mutation.payload.isRead === false) addLabelIds.push('UNREAD');
      if (mutation.payload.isStarred === true) addLabelIds.push('STARRED');
      if (mutation.payload.isStarred === false) removeLabelIds.push('STARRED');
      if (mutation.payload.isArchived === true) removeLabelIds.push('INBOX');
      if (mutation.payload.isTrashed === true) addLabelIds.push('TRASH');

      if (threadId && (addLabelIds.length > 0 || removeLabelIds.length > 0)) {
        const res = await this.fetchImpl(
          `https://gmail.googleapis.com/gmail/v1/users/me/threads/${encodeURIComponent(threadId)}/modify`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ addLabelIds, removeLabelIds })
          }
        );
        if (res.status === 401) throw new ReauthRequiredError();
        if (!res.ok) throw new Error(`Gmail thread modify failed (${res.status})`);
      }
      return;
    }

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

      const isRemoteExisting = Boolean(event.remoteUid && !event.remoteUid.endsWith('@local'));
      const url = isRemoteExisting
        ? `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.remoteId)}/events/${encodeURIComponent(event.remoteUid!)}`
        : `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(cal.remoteId)}/events`;

      const res = await this.fetchImpl(url, {
        method: isRemoteExisting ? 'PATCH' : 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (res.status === 401) throw new ReauthRequiredError();
      if (!res.ok) throw new Error(`Google Calendar event save failed (${res.status})`);
      const savedRemote = (await res.json()) as { id?: string; etag?: string };
      if (savedRemote.id) {
        ctx.calendarsRepo.upsertEvent({
          ...event,
          remoteUid: savedRemote.id,
          etag: savedRemote.etag ?? event.etag
        });
      }
    } else if (mutation.entityType === 'event' && mutation.action === 'delete_event') {
      const remoteUid = String(mutation.payload.remoteUid ?? '');
      const calendarRemoteId = String(mutation.payload.calendarRemoteId ?? 'primary');
      if (!remoteUid || remoteUid.endsWith('@local')) return;
      const res = await this.fetchImpl(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarRemoteId)}/events/${encodeURIComponent(remoteUid)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.status === 401) throw new ReauthRequiredError();
      if (!res.ok && res.status !== 404 && res.status !== 410) {
        throw new Error(`Google Calendar event delete failed (${res.status})`);
      }
    } else if (mutation.entityType === 'rsvp' && mutation.action === 'rsvp_reply') {
      await this.rsvpInvite(ctx, mutation.payload as Parameters<GoogleProvider['rsvpInvite']>[1]);
    }
  }

  async setOutOfOffice(
    ctx: ProviderContext,
    config: OutOfOfficeConfig
  ): Promise<{ syncedRemote: boolean; remoteNote?: string }> {
    const token = await this.ensureAccessToken(ctx);
    const res = await this.fetchImpl(
      'https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation',
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          enableAutoReply: config.enabled,
          responseSubject: config.subject,
          responseBodyPlainText: config.bodyText,
          restrictToDomain: config.internalOnly,
          startTime: String(new Date(config.startAt).getTime()),
          endTime: String(new Date(config.endAt).getTime())
        })
      }
    );
    if (res.status === 403) {
      return {
        syncedRemote: false,
        remoteNote:
          'Re-authenticate Google account to enable server-side OOO sync; local desktop OOO is active.'
      };
    }
    if (!res.ok) {
      return {
        syncedRemote: false,
        remoteNote: `Gmail vacation sync returned HTTP ${res.status}; local desktop OOO is active.`
      };
    }
    return { syncedRemote: true };
  }
}
