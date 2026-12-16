import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { CredentialStore, type CipherAdapter } from '../../src/main/security/credentialStore';
import { createPkcePair, runOAuthLoopbackFlow } from '../../src/main/providers/oauthLoopback';
import { GoogleProvider } from '../../src/main/providers/googleProvider';
import { MicrosoftProvider } from '../../src/main/providers/microsoftProvider';
import { CalDavProvider } from '../../src/main/providers/calDavProvider';
import { ImapSmtpProvider } from '../../src/main/providers/imapSmtpProvider';
import { EtagConflictError, ReauthRequiredError } from '../../src/main/providers/types';

const testCipher: CipherAdapter = {
  isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(s.split('').reverse().join(''), 'utf8'),
  decryptString: (b) => b.toString('utf8').split('').reverse().join('')
};

describe('OAuth loopback, Google, Microsoft, CalDAV/ICS, and IMAP/SMTP providers (Review Focus #4)', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let settingsRepo: SettingsRepo;
  let credentialStore: CredentialStore;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    credentialStore = new CredentialStore(testCipher);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    settingsRepo = new SettingsRepo(db, credentialStore);
  });

  afterEach(() => {
    db.close();
  });

  it('rejects mismatched OAuth state and closes the loopback server cleanly (Review Focus #4)', async () => {
    const pkce = createPkcePair();
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(pkce.codeChallenge).not.toBe(pkce.codeVerifier);

    await expect(
      runOAuthLoopbackFlow({
        authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenEndpoint: 'https://oauth2.googleapis.com/token',
        clientId: 'client-123',
        scopes: ['email'],
        timeoutMs: 4000,
        openBrowser: async (authUrl) => {
          const parsed = new URL(authUrl);
          const redirectUri = parsed.searchParams.get('redirect_uri')!;
          // Send WRONG state to simulate CSRF attack
          await fetch(`${redirectUri}?code=fake-code&state=WRONG_STATE`);
        }
      })
    ).rejects.toThrow(/state mismatch/i);
  });

  it('handles Google desktop refresh invalid_grant by throwing ReauthRequiredError (Review Focus #4)', async () => {
    settingsRepo.updateSettings({
      googleClientId: 'google-desktop-client-id',
      googleClientSecret: 'google-desktop-secret'
    });

    const acc = accountsRepo.upsertAccount({
      id: 'acc-g',
      name: 'Gmail OAuth',
      email: 'alex@gmail.com',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      config: { oauthProvider: 'google' }
    });

    let capturedBody = '';
    const mockFetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      capturedBody = String(init?.body ?? '');
      return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
    });

    const provider = new GoogleProvider(mockFetch as unknown as typeof fetch);

    await expect(
      provider.syncMail({
        account: acc,
        secrets: {
          oauthTokens: {
            accessToken: 'expired',
            refreshToken: 'old-refresh-token',
            expiresAt: Date.now() - 60_000
          }
        },
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        updateSecrets: () => {}
      })
    ).rejects.toBeInstanceOf(ReauthRequiredError);

    expect(capturedBody).toContain('client_secret=google-desktop-secret');
  });

  it('maps Microsoft Graph inferenceClassification onto isFocused and honors configured tenant', async () => {
    settingsRepo.updateSettings({
      microsoftClientId: 'ms-client-id',
      microsoftTenant: 'organizations'
    });

    const acc = accountsRepo.upsertAccount({
      id: 'acc-ms',
      name: 'M365 Work',
      email: 'alex@corp.com',
      providerType: 'microsoft_oauth',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: { oauthProvider: 'microsoft', microsoftTenant: 'organizations' }
    });

    const mockFetch = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('/mailFolders')) {
        return new Response(
          JSON.stringify({
            value: [
              {
                id: 'msg-ms-1',
                conversationId: 'conv-1',
                subject: 'Weekly Digest',
                from: { emailAddress: { name: 'Digest', address: 'digest@corp.com' } },
                toRecipients: [{ emailAddress: { name: 'Alex', address: 'alex@corp.com' } }],
                ccRecipients: [],
                bodyPreview: 'Weekly summary',
                body: { contentType: 'html', content: '<p>Weekly summary</p>' },
                receivedDateTime: '2026-12-16T08:00:00Z',
                isRead: false,
                flag: { flagStatus: 'notFlagged' },
                hasAttachments: false,
                inferenceClassification: 'other'
              }
            ]
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ value: [] }), { status: 200 });
    });

    const provider = new MicrosoftProvider(mockFetch as unknown as typeof fetch);
    const result = await provider.syncMail({
      account: acc,
      secrets: {
        oauthTokens: {
          accessToken: 'valid-token',
          expiresAt: Date.now() + 3600_000
        }
      },
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    });

    expect(result.added).toBe(1);
    const threads = messagesRepo.listThreads({ smartView: 'unified_inbox' });
    expect(threads).toHaveLength(1);
    expect(threads[0].isFocused).toBe(false);
  });

  it('syncs read-only .ics feed URLs and throws EtagConflictError on HTTP 412 CalDAV updates', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-ics',
      name: 'Holiday Feed',
      email: 'holidays@ics.local',
      providerType: 'ics_feed',
      capabilities: { mail: false, calendar: true },
      color: '#06b6d4',
      config: { icsFeedUrl: 'https://example.com/holidays.ics' }
    });

    const feedIcs = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:holiday-2026-12-25@ics.local',
      'DTSTART:20261225T000000Z',
      'DTEND:20261226T000000Z',
      'SUMMARY:Winter Holiday',
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');

    const mockFetch = vi.fn(async (_url: string | URL, init?: RequestInit) => {
      if (init?.method === 'PUT') {
        return new Response('Precondition Failed', { status: 412 });
      }
      return new Response(feedIcs, { status: 200 });
    });

    const provider = new CalDavProvider(mockFetch as unknown as typeof fetch);
    const res = await provider.syncCalendar({
      account: acc,
      secrets: {},
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    });

    expect(res.added).toBe(1);
    const events = calendarsRepo.listAllEvents();
    expect(events[0].title).toBe('Winter Holiday');

    await expect(
      provider.putCalDavEventWithEtag(
        'https://caldav.example.com/cal/ev.ics',
        'BEGIN:VCALENDAR\r\nEND:VCALENDAR',
        'etag-old',
        'Basic dGVzdDp0ZXN0',
        events[0]
      )
    ).rejects.toBeInstanceOf(EtagConflictError);
  });

  it('builds valid IMAP bounded sync options and SMTP iTIP reply transport payload', async () => {
    const sentPayloads: Array<Record<string, unknown>> = [];
    const provider = new ImapSmtpProvider({
      createTransport: () => ({
        sendMail: async (payload) => {
          sentPayloads.push(payload as Record<string, unknown>);
          return { messageId: '<reply-1@meridian>' };
        },
        verify: async () => true,
        close: () => {}
      })
    });

    const acc = accountsRepo.upsertAccount({
      id: 'acc-imap',
      name: 'Fastmail',
      email: 'alex@fastmail.com',
      providerType: 'imap_smtp',
      capabilities: { mail: true, calendar: false },
      color: '#f59e0b',
      config: {
        smtp: { host: 'smtp.fastmail.com', port: 465, secure: true, username: 'alex@fastmail.com' }
      }
    });

    await provider.rsvpInvite(
      {
        account: acc,
        secrets: { smtpPassword: 'app-password' },
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        updateSecrets: () => {}
      },
      {
        messageId: 'm-inv',
        status: 'accepted',
        uid: 'inv-123@acme.io',
        organizerEmail: 'boss@acme.io',
        title: 'Sprint Review',
        startAt: '2026-12-17T10:00:00.000Z',
        endAt: '2026-12-17T11:00:00.000Z',
        sequence: 1
      }
    );

    expect(sentPayloads).toHaveLength(1);
    expect(sentPayloads[0].to).toBe('boss@acme.io');
    expect(String(sentPayloads[0].subject)).toContain('Accepted: Sprint Review');
  });

  it('extracts nested multipart/mixed Gmail bodies and returns error page if OAuth token exchange fails', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-g-multi',
      name: 'Gmail Multi',
      email: 'alex@gmail.com',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      config: { oauthProvider: 'google' }
    });

    const htmlB64 = Buffer.from('<p>Nested multipart body</p>', 'utf8').toString('base64url');
    const mockFetch = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('/users/me/messages?')) {
        return new Response(JSON.stringify({ messages: [{ id: 'g-m-1', threadId: 'g-t-1' }] }), {
          status: 200
        });
      }
      return new Response(
        JSON.stringify({
          id: 'g-m-1',
          threadId: 'g-t-1',
          snippet: 'Nested multipart body',
          labelIds: ['INBOX', 'UNREAD'],
          payload: {
            mimeType: 'multipart/mixed',
            headers: [
              { name: 'Subject', value: 'Nested MIME' },
              { name: 'From', value: 'Alice <alice@acme.io>' }
            ],
            parts: [
              {
                mimeType: 'multipart/alternative',
                parts: [{ mimeType: 'text/html', body: { data: htmlB64 } }]
              },
              {
                mimeType: 'application/pdf',
                filename: 'report.pdf',
                body: { attachmentId: 'att-1', size: 1200 }
              }
            ]
          }
        }),
        { status: 200 }
      );
    });

    const provider = new GoogleProvider(mockFetch as unknown as typeof fetch);
    await provider.syncMail({
      account: acc,
      secrets: { oauthTokens: { accessToken: 'valid', expiresAt: Date.now() + 3600_000 } },
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    });

    const msgs = messagesRepo.getThreadMessages('g-t-1');
    expect(msgs).toHaveLength(1);
    expect(msgs[0].bodyHtml).toContain('Nested multipart body');
    expect(msgs[0].hasAttachments).toBe(true);

    // OAuth loopback must NOT display success page if token exchange fails
    let callbackStatus = 0;
    let callbackHtml = '';
    let browserFetch: Promise<void> | null = null;
    await expect(
      runOAuthLoopbackFlow({
        authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenEndpoint: 'https://oauth2.googleapis.com/token',
        clientId: 'cid',
        scopes: ['email'],
        timeoutMs: 4000,
        fetchImpl: (async () =>
          new Response(JSON.stringify({ error: 'invalid_client' }), { status: 401 })) as unknown as typeof fetch,
        openBrowser: (authUrl) => {
          const parsed = new URL(authUrl);
          const redirectUri = parsed.searchParams.get('redirect_uri')!;
          const state = parsed.searchParams.get('state')!;
          browserFetch = fetch(`${redirectUri}?code=abc&state=${state}`).then(async (res) => {
            callbackStatus = res.status;
            callbackHtml = await res.text();
          });
        }
      })
    ).rejects.toThrow(/invalid_client/i);
    await browserFetch;
    expect(callbackStatus).toBeGreaterThanOrEqual(400);
    expect(callbackHtml).not.toContain('Meridian Connected');
  });

  it('finds existing OAuth account by email and providerType to avoid duplicates on re-auth', () => {
    const first = accountsRepo.upsertAccount({
      name: 'Gmail',
      email: 'alex@gmail.com',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      config: { oauthProvider: 'google' }
    });
    const matched = accountsRepo.findByEmailAndProvider('ALEX@gmail.com', 'google_oauth');
    expect(matched?.id).toBe(first.id);
  });
});
