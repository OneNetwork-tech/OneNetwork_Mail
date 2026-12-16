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

const MS_SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'User.Read',
  'Mail.ReadWrite',
  'Mail.Send',
  'Calendars.ReadWrite'
];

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
    const me = (await meRes.json()) as {
      mail?: string;
      userPrincipalName?: string;
      displayName?: string;
    };

    const email = me.mail || me.userPrincipalName || 'user@outlook.com';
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
      scope: MS_SCOPES.join(' ')
    });

    const res = await this.fetchImpl(tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString()
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
    };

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
    const res = await this.fetchImpl(
      `https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=${top}&$orderby=receivedDateTime desc`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (res.status === 401) throw new ReauthRequiredError();
    if (!res.ok) throw new Error(`Microsoft Graph mail sync failed (${res.status})`);

    const data = (await res.json()) as {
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

      ctx.messagesRepo.upsertMessage({
        id: randomUUID(),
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
      added += 1;
    }

    return { added };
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
          ccRecipients: (input.cc ?? []).map((a) => ({ emailAddress: { address: a.email, name: a.name } }))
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

    await this.fetchImpl(
      `https://graph.microsoft.com/v1.0/me/events/${encodeURIComponent(payload.uid)}/${action}`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ sendResponse: true })
      }
    );
  }

  async applyOutboxMutation(mutation: OutboxMutation, ctx: ProviderContext): Promise<void> {
    const token = await this.ensureAccessToken(ctx);
    if (mutation.entityType === 'event' && mutation.action === 'upsert_event') {
      const event = ctx.calendarsRepo.getEvent(String(mutation.payload.eventId ?? ''));
      if (!event) return;
      await this.fetchImpl('https://graph.microsoft.com/v1.0/me/events', {
        method: 'POST',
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
    } else if (mutation.entityType === 'rsvp' && mutation.action === 'rsvp_reply') {
      await this.rsvpInvite(ctx, mutation.payload as Parameters<MicrosoftProvider['rsvpInvite']>[1]);
    }
  }
}
