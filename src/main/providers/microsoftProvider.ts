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
import { runOAuthLoopbackFlow } from './oauthLoopback';
import { ReauthRequiredError, type ProviderAdapter, type ProviderContext, type SyncResult } from './types';

const BASE_MS_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'User.Read',
  'Mail.ReadWrite',
  'Mail.Send',
  'Calendars.ReadWrite'
];

const MS_SCOPES = [...BASE_MS_SCOPES, 'MailboxSettings.ReadWrite'];

export class MicrosoftProvider implements ProviderAdapter {
  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  private endpoints(tenant: string): { auth: string; token: string } {
    const cleanTenant = tenant.trim() || 'common';
    return {
      auth: `https://login.microsoftonline.com/${encodeURIComponent(cleanTenant)}/oauth2/v2.0/authorize`,
      token: `https://login.microsoftonline.com/${encodeURIComponent(cleanTenant)}/oauth2/v2.0/token`
    };
  }

  async authenticate(
    clientId: string,
    tenant: string,
    openBrowser: (url: string) => Promise<void> | void
  ): Promise<{ tokens: OAuthTokens; email: string; name: string }> {
    const { auth, token } = this.endpoints(tenant);
    const tokens = await runOAuthLoopbackFlow({
      authorizationEndpoint: auth,
      tokenEndpoint: token,
      clientId,
      scopes: MS_SCOPES,
      openBrowser,
      fetchImpl: this.fetchImpl
    });

    const meRes = await this.fetchImpl('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokens.accessToken}` }
    });
    if (!meRes.ok) {
      throw new Error(`Failed to fetch Microsoft Graph profile (HTTP ${meRes.status})`);
    }
    const me = (await meRes.json()) as {
      mail?: string;
      userPrincipalName?: string;
      displayName?: string;
    };

    const email = me.mail || me.userPrincipalName;
    if (!email) {
      throw new Error('Microsoft Graph profile did not return an email address.');
    }
    return {
      tokens,
      email,
      name: me.displayName || email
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
    const tenant = ctx.account.config.microsoftTenant || settings.microsoftTenant || 'common';
    const { token: tokenUrl } = this.endpoints(tenant);

    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: settings.microsoftClientId,
      refresh_token: tokens.refreshToken,
      scope: tokens.scope || BASE_MS_SCOPES.join(' ')
    });

    const res = await this.fetchImpl(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    let data: {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
    } = {};
    try {
      data = (await res.json()) as typeof data;
    } catch {
      // Non-JSON error body
    }

    if (!res.ok || !data.access_token) {
      if (data.error === 'invalid_grant' || res.status === 400 || res.status === 401) {
        throw new ReauthRequiredError();
      }
      throw new Error(`Microsoft token refresh failed: ${data.error || res.status}`);
    }

    const updated: OAuthTokens = {
      ...tokens,
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? tokens.refreshToken,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000
    };
    ctx.updateSecrets({ ...ctx.secrets, oauthTokens: updated });
    return updated.accessToken;
  }

  async syncMail(ctx: ProviderContext): Promise<SyncResult> {
    const token = await this.ensureAccessToken(ctx);
    const settings = ctx.settingsRepo.getSettings();

    const inbox = ctx.accountsRepo.upsertFolder({
      id: `${ctx.account.id}-inbox`,
      accountId: ctx.account.id,
      remoteId: 'inbox',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });

    const top = Math.min(settings.syncMaxMessagesPerFolder, 100);
    const delta = ctx.accountsRepo.getSyncDelta(ctx.account.id);
    const freshUrl = `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?$top=${top}&$orderby=receivedDateTime desc`;
    const url = delta.graphMailDeltaLink || freshUrl;

    let res = await this.fetchImpl(url, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) throw new ReauthRequiredError();
    if (delta.graphMailDeltaLink && (res.status === 410 || res.status === 404)) {
      // Delta token expired — clear it and recover with a fresh delta sync
      ctx.accountsRepo.setSyncDelta(ctx.account.id, { graphMailDeltaLink: undefined });
      res = await this.fetchImpl(freshUrl, { headers: { Authorization: `Bearer ${token}` } });
      if (res.status === 401) throw new ReauthRequiredError();
    }
    if (!res.ok) throw new Error(`Microsoft Graph mail sync failed (${res.status})`);

    const data = (await res.json()) as {
      '@odata.deltaLink'?: string;
      value?: Array<{
        id: string;
        conversationId?: string;
        subject?: string;
        from?: { emailAddress?: { name?: string; address?: string } };
        toRecipients?: Array<{ emailAddress?: { name?: string; address?: string } }>;
        ccRecipients?: Array<{ emailAddress?: { name?: string; address?: string } }>;
        bodyPreview?: string;
        body?: { contentType?: string; content?: string };
        receivedDateTime?: string;
        isRead?: boolean;
        flag?: { flagStatus?: string };
        hasAttachments?: boolean;
        inferenceClassification?: 'focused' | 'other';
      }>;
    };

    let added = 0;
    for (const msg of data.value ?? []) {
      if (ctx.messagesRepo.getMessageByRemoteUid(ctx.account.id, inbox.id, msg.id)) continue;
      const fromEmail = msg.from?.emailAddress?.address ?? '';
      const fromName = msg.from?.emailAddress?.name || fromEmail || 'Unknown';
      const bodyContent = msg.body?.content ?? msg.bodyPreview ?? '';
      const isHtml = (msg.body?.contentType ?? '').toLowerCase() === 'html';
      const localMsgId = randomUUID();

      ctx.messagesRepo.upsertMessage({
        id: localMsgId,
        accountId: ctx.account.id,
        folderId: inbox.id,
        remoteUid: msg.id,
        messageIdHeader: null,
        threadId: msg.conversationId || msg.id,
        subject: msg.subject || '(No Subject)',
        fromName,
        fromEmail,
        to: (msg.toRecipients ?? [])
          .filter((r) => Boolean(r.emailAddress?.address))
          .map((r) => ({ name: r.emailAddress?.name, email: r.emailAddress!.address! })),
        cc: (msg.ccRecipients ?? [])
          .filter((r) => Boolean(r.emailAddress?.address))
          .map((r) => ({ name: r.emailAddress?.name, email: r.emailAddress!.address! })),
        bcc: [],
        snippet: msg.bodyPreview ?? '',
        bodyText: isHtml ? msg.bodyPreview ?? '' : bodyContent,
        bodyHtml: isHtml ? bodyContent : `<pre>${bodyContent}</pre>`,
        date: msg.receivedDateTime ?? new Date().toISOString(),
        isRead: Boolean(msg.isRead),
        isStarred: msg.flag?.flagStatus === 'flagged',
        isPinned: false,
        isFocused: classifyFocused({
          providerSignal: msg.inferenceClassification,
          fromEmail
        }),
        isArchived: false,
        isTrashed: false,
        isDraft: false,
        snoozedUntil: null,
        hasAttachments: Boolean(msg.hasAttachments),
        icsPayload: null,
        icsRsvpStatus: null,
        createdAt: new Date().toISOString()
      });

      if (msg.hasAttachments) {
        try {
          const attRes = await this.fetchImpl(
            `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(
              msg.id
            )}/attachments?$select=id,name,contentType,size,contentId`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (attRes.ok) {
            const attData = (await attRes.json()) as {
              value?: Array<{
                id: string;
                name?: string;
                contentType?: string;
                size?: number;
                contentId?: string | null;
              }>;
            };
            for (const att of attData.value ?? []) {
              ctx.messagesRepo.upsertAttachment({
                id: randomUUID(),
                messageId: localMsgId,
                filename: att.name || 'attachment',
                mimeType: att.contentType || 'application/octet-stream',
                sizeBytes: att.size ?? 0,
                localPath: null,
                contentId: att.contentId ?? null,
                remotePartId: att.id,
                isDownloaded: false
              });
            }
          }
        } catch {
          // Non-fatal: message is still persisted
        }
      }
      added += 1;
    }

    if (data['@odata.deltaLink']) {
      ctx.accountsRepo.setSyncDelta(ctx.account.id, {
        graphMailDeltaLink: data['@odata.deltaLink']
      });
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
      `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(
        message.remoteUid
      )}/attachments/${encodeURIComponent(attachment.remotePartId)}/$value`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) throw new ReauthRequiredError();
    if (!res.ok) return null;
    const arr = await res.arrayBuffer();
    return Buffer.from(arr);
  }

  async syncCalendar(ctx: ProviderContext): Promise<SyncResult> {
    const token = await this.ensureAccessToken(ctx);
    const calRes = await this.fetchImpl('https://graph.microsoft.com/v1.0/me/calendars', {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (calRes.status === 401) throw new ReauthRequiredError();
    if (!calRes.ok) throw new Error(`Microsoft Graph calendars failed (${calRes.status})`);

    const calData = (await calRes.json()) as {
      value?: Array<{ id: string; name?: string; isDefaultCalendar?: boolean; canEdit?: boolean }>;
    };

    let added = 0;
    for (const rc of calData.value ?? []) {
      const cal = ctx.calendarsRepo.upsertCalendar({
        id: `${ctx.account.id}-mscal-${rc.id.slice(0, 16)}`,
        accountId: ctx.account.id,
        remoteId: rc.id,
        name: rc.name || 'Outlook Calendar',
        color: ctx.account.color,
        isVisible: true,
        isPrimary: Boolean(rc.isDefaultCalendar),
        readOnly: rc.canEdit === false,
        ctag: null
      });

      const evRes = await this.fetchImpl(
        `https://graph.microsoft.com/v1.0/me/calendars/${encodeURIComponent(rc.id)}/events?$top=150`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!evRes.ok) continue;

      const evData = (await evRes.json()) as {
        value?: Array<{
          id: string;
          changeKey?: string;
          subject?: string;
          bodyPreview?: string;
          location?: { displayName?: string };
          onlineMeeting?: { joinUrl?: string };
          start?: { dateTime: string; timeZone?: string };
          end?: { dateTime: string; timeZone?: string };
          isAllDay?: boolean;
          isCancelled?: boolean;
          attendees?: Array<{
            emailAddress?: { name?: string; address?: string };
            status?: { response?: string };
          }>;
        }>;
      };

      for (const item of evData.value ?? []) {
        if (!item.start?.dateTime || !item.end?.dateTime) continue;
        ctx.calendarsRepo.upsertEventByRemoteUid(ctx.account.id, cal.id, item.id, {
          etag: item.changeKey ?? null,
          title: item.subject || '(Untitled)',
          description: item.bodyPreview ?? '',
          location: item.location?.displayName ?? '',
          meetingUrl: item.onlineMeeting?.joinUrl ?? null,
          startAt: new Date(item.start.dateTime).toISOString(),
          endAt: new Date(item.end.dateTime).toISOString(),
          isAllDay: Boolean(item.isAllDay),
          timezone: item.start.timeZone ?? 'UTC',
          rrule: null,
          status: item.isCancelled ? 'cancelled' : 'confirmed',
          rsvpStatus: 'accepted',
          attendees: (item.attendees ?? [])
            .filter((a) => Boolean(a.emailAddress?.address))
            .map((a) => ({
              name: a.emailAddress?.name,
              email: a.emailAddress!.address!,
              status:
                a.status?.response === 'accepted'
                  ? 'accepted'
                  : a.status?.response === 'tentativelyAccepted'
                    ? 'tentative'
                    : a.status?.response === 'declined'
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
    const res = await this.fetchImpl('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: {
          subject: input.subject,
          body: { contentType: 'HTML', content: input.bodyHtml || input.bodyText },
          toRecipients: input.to.map((a) => ({ emailAddress: { address: a.email, name: a.name } })),
          ccRecipients: (input.cc ?? []).map((a) => ({ emailAddress: { address: a.email, name: a.name } })),
          ...(input.autoSubmitted
            ? {
                internetMessageHeaders: [{ name: 'X-Auto-Response-Suppress', value: 'All' }]
              }
            : {})
        }
      })
    });
    if (!res.ok) throw new Error(`Microsoft Graph sendMail failed (${res.status})`);
    return {};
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
    const action =
      payload.status === 'accepted'
        ? 'accept'
        : payload.status === 'tentative'
          ? 'tentativelyAccept'
          : 'decline';

    // Resolve Graph event ID by iCalUId first
    const lookupRes = await this.fetchImpl(
      `https://graph.microsoft.com/v1.0/me/events?$filter=${encodeURIComponent(`iCalUId eq '${payload.uid.replace(/'/g, "''")}'`)}&$select=id`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!lookupRes.ok) throw new Error(`Graph RSVP lookup failed (${lookupRes.status})`);
    const lookupData = (await lookupRes.json()) as { value?: Array<{ id: string }> };
    const graphId = lookupData.value?.[0]?.id;
    if (!graphId) return;

    const rsvpRes = await this.fetchImpl(
      `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(graphId)}/${action}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ sendResponse: true })
      }
    );
    if (!rsvpRes.ok) throw new Error(`Graph RSVP action failed (${rsvpRes.status})`);
  }

  async applyOutboxMutation(mutation: OutboxMutation, ctx: ProviderContext): Promise<void> {
    const token = await this.ensureAccessToken(ctx);

    if (mutation.entityType === 'mail' && mutation.action === 'flag_update') {
      const threadId = String(mutation.payload.threadId ?? '');
      const msgs = ctx.messagesRepo.getThreadMessages(threadId).filter((m) => Boolean(m.remoteUid));
      for (const m of msgs) {
        if (mutation.payload.isRead !== undefined || mutation.payload.isStarred !== undefined) {
          const patchBody: Record<string, unknown> = {};
          if (mutation.payload.isRead !== undefined) patchBody.isRead = mutation.payload.isRead;
          if (mutation.payload.isStarred !== undefined) {
            patchBody.flag = { flagStatus: mutation.payload.isStarred ? 'flagged' : 'notFlagged' };
          }
          const res = await this.fetchImpl(
            `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(m.remoteUid!)}`,
            {
              method: 'PATCH',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify(patchBody)
            }
          );
          if (res.status === 401) throw new ReauthRequiredError();
          if (!res.ok) throw new Error(`Graph message patch failed (${res.status})`);
        }
        if (mutation.payload.isArchived === true || mutation.payload.isTrashed === true) {
          const dest = mutation.payload.isTrashed ? 'deleteditems' : 'archive';
          const moveRes = await this.fetchImpl(
            `https://graph.microsoft.com/v1.0/me/messages/${encodeURIComponent(m.remoteUid!)}/move`,
            {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({ destinationId: dest })
            }
          );
          if (moveRes.status === 401) throw new ReauthRequiredError();
          if (!moveRes.ok) throw new Error(`Graph message move failed (${moveRes.status})`);
        }
      }
      return;
    }

    if (mutation.entityType === 'event' && mutation.action === 'upsert_event') {
      const event = ctx.calendarsRepo.getEvent(String(mutation.payload.eventId ?? ''));
      if (!event) return;
      const isRemoteExisting = Boolean(event.remoteUid && !event.remoteUid.endsWith('@local'));
      const url = isRemoteExisting
        ? `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(event.remoteUid!)}`
        : 'https://graph.microsoft.com/v1.0/me/events';

      const res = await this.fetchImpl(url, {
        method: isRemoteExisting ? 'PATCH' : 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: event.title,
          body: { contentType: 'text', content: event.description },
          location: { displayName: event.location },
          start: { dateTime: event.startAt, timeZone: event.timezone || 'UTC' },
          end: { dateTime: event.endAt, timeZone: event.timezone || 'UTC' },
          isAllDay: event.isAllDay
        })
      });
      if (res.status === 401) throw new ReauthRequiredError();
      if (!res.ok) throw new Error(`Graph event save failed (${res.status})`);
      const saved = (await res.json()) as { id?: string; changeKey?: string };
      if (saved.id) {
        ctx.calendarsRepo.upsertEvent({
          ...event,
          remoteUid: saved.id,
          etag: saved.changeKey ?? event.etag
        });
      }
    } else if (mutation.entityType === 'event' && mutation.action === 'delete_event') {
      const remoteUid = String(mutation.payload.remoteUid ?? '');
      if (!remoteUid || remoteUid.endsWith('@local')) return;
      const res = await this.fetchImpl(
        `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(remoteUid)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.status === 401) throw new ReauthRequiredError();
      if (!res.ok && res.status !== 404) throw new Error(`Graph event delete failed (${res.status})`);
    } else if (mutation.entityType === 'rsvp' && mutation.action === 'rsvp_reply') {
      await this.rsvpInvite(ctx, mutation.payload as Parameters<MicrosoftProvider['rsvpInvite']>[1]);
    }
  }

  async setOutOfOffice(
    ctx: ProviderContext,
    config: OutOfOfficeConfig
  ): Promise<{ syncedRemote: boolean; remoteNote?: string }> {
    const token = await this.ensureAccessToken(ctx);
    const res = await this.fetchImpl('https://graph.microsoft.com/v1.0/me/mailboxSettings', {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        automaticRepliesSetting: {
          status: config.enabled ? 'scheduled' : 'disabled',
          externalAudience: config.internalOnly ? 'none' : 'all',
          scheduledStartDateTime: {
            dateTime: config.startAt.replace(/Z$/, ''),
            timeZone: 'UTC'
          },
          scheduledEndDateTime: {
            dateTime: config.endAt.replace(/Z$/, ''),
            timeZone: 'UTC'
          },
          internalReplyMessage: config.bodyText,
          externalReplyMessage: config.internalOnly ? '' : config.bodyText
        }
      })
    });
    if (res.status === 403) {
      return {
        syncedRemote: false,
        remoteNote:
          'Re-authenticate Microsoft account to enable server-side OOO sync; local desktop OOO is active.'
      };
    }
    if (!res.ok) {
      return {
        syncedRemote: false,
        remoteNote: `Microsoft OOO sync returned HTTP ${res.status}; local desktop OOO is active.`
      };
    }
    return { syncedRemote: true };
  }
}
