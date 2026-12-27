import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { OutboxRepo } from '../../src/main/db/outboxRepo';
import { RulesRepo } from '../../src/main/db/rulesRepo';
import { LabelsRepo } from '../../src/main/db/labelsRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { OooRepo } from '../../src/main/db/oooRepo';
import { processOooAutoReplies } from '../../src/main/domain/oooEngine';
import { GoogleProvider } from '../../src/main/providers/googleProvider';
import { MicrosoftProvider } from '../../src/main/providers/microsoftProvider';
import { SyncManager } from '../../src/main/sync/syncManager';
import { saveOooConfigWithRemoteSync } from '../../src/main/ipc/handlers';
import type { SendMailInput } from '../../src/shared/types';
import type { ProviderAdapter, ProviderContext } from '../../src/main/providers/types';

describe('Meridian 2.0 M3 Task 2: OooEngine Anti-Loop, Native Gmail/MS OOO Sync & Safe Compound Rule Labels', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let outboxRepo: OutboxRepo;
  let rulesRepo: RulesRepo;
  let labelsRepo: LabelsRepo;
  let settingsRepo: SettingsRepo;
  let oooRepo: OooRepo;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    outboxRepo = new OutboxRepo(db);
    rulesRepo = new RulesRepo(db);
    labelsRepo = new LabelsRepo(db);
    settingsRepo = new SettingsRepo(db);
    oooRepo = new OooRepo(db);
  });

  afterEach(() => {
    db.close();
  });

  it('enforces OOO anti-loop filters, internalOnly, enabledAt cutoff, session dedupe, and remoteSyncedAt suppression (Review Focus #1 & #3)', async () => {
    const work = accountsRepo.upsertAccount({
      id: 'acc-work',
      name: 'Work',
      email: 'alex@northstar.io',
      providerType: 'imap_smtp',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {}
    });
    accountsRepo.upsertAccount({
      id: 'acc-personal',
      name: 'Personal',
      email: 'alex@gmail.com',
      providerType: 'demo',
      capabilities: { mail: true, calendar: false },
      color: '#10b981',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-in',
      accountId: work.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });

    const enabledAt = '2026-12-28T09:00:00.000Z';
    const nowIso = '2026-12-28T10:00:00.000Z';

    // Enable OOO with startAt earlier than enabledAt -> messages before enabledAt must be skipped!
    const cfg = oooRepo.upsertConfig(
      {
        accountId: work.id,
        enabled: true,
        startAt: '2026-12-27T00:00:00.000Z',
        endAt: '2026-12-30T23:59:00.000Z',
        subject: 'Out of Office',
        bodyText: 'I am away until Dec 31.',
        internalOnly: true
      },
      enabledAt
    );

    const addMsg = (
      id: string,
      fromEmail: string,
      date: string,
      extra?: { listUnsubscribeUrl?: string | null }
    ): void => {
      messagesRepo.upsertMessage({
        id,
        accountId: work.id,
        folderId: inbox.id,
        remoteUid: id,
        messageIdHeader: `<${id}@test>`,
        threadId: `t-${id}`,
        subject: `Hello ${id}`,
        fromName: fromEmail,
        fromEmail,
        to: [{ email: work.email }],
        cc: [],
        bcc: [],
        snippet: 'hi',
        bodyText: 'hi',
        bodyHtml: '<p>hi</p>',
        date,
        isRead: false,
        isStarred: false,
        isPinned: false,
        isFocused: true,
        isArchived: false,
        isTrashed: false,
        isDraft: false,
        snoozedUntil: null,
        hasAttachments: false,
        icsPayload: null,
        icsRsvpStatus: null,
        listUnsubscribeUrl: extra?.listUnsubscribeUrl ?? null,
        createdAt: date
      });
    };

    // Should SKIP: before enabledAt
    addMsg('m-old', 'colleague@northstar.io', '2026-12-28T08:00:00.000Z');
    // Should SKIP: own connected account
    addMsg('m-own', 'alex@gmail.com', '2026-12-28T09:30:00.000Z');
    // Should SKIP: noreply automated sender
    addMsg('m-noreply', 'noreply@northstar.io', '2026-12-28T09:31:00.000Z');
    // Should SKIP: list-unsubscribe newsletter
    addMsg('m-news', 'digest@northstar.io', '2026-12-28T09:32:00.000Z', {
      listUnsubscribeUrl: 'https://northstar.io/unsub'
    });
    // Should SKIP: external sender while internalOnly = true
    addMsg('m-ext', 'client@external.co', '2026-12-28T09:33:00.000Z');
    // Should REPLY ONCE: internal colleague after enabledAt
    addMsg('m-ok-1', 'elena@northstar.io', '2026-12-28T09:35:00.000Z');
    addMsg('m-ok-2', 'elena@northstar.io', '2026-12-28T09:40:00.000Z');

    const sentReplies: SendMailInput[] = [];
    const res1 = await processOooAutoReplies(
      {
        accountsRepo,
        messagesRepo,
        oooRepo,
        sendAutoReply: async (input) => {
          sentReplies.push(input);
        }
      },
      work.id,
      nowIso
    );

    expect(res1.sent).toBe(1);
    expect(sentReplies).toHaveLength(1);
    expect(sentReplies[0].to[0].email).toBe('elena@northstar.io');
    expect(sentReplies[0].autoSubmitted).toBe(true);

    // Extending endAt preserves sessionId -> elena must NOT be emailed a second time
    oooRepo.upsertConfig(
      {
        accountId: work.id,
        enabled: true,
        startAt: cfg.startAt,
        endAt: '2027-01-02T23:59:00.000Z',
        subject: cfg.subject,
        bodyText: cfg.bodyText,
        internalOnly: true
      },
      nowIso
    );
    const res2 = await processOooAutoReplies(
      {
        accountsRepo,
        messagesRepo,
        oooRepo,
        sendAutoReply: async (input) => {
          sentReplies.push(input);
        }
      },
      work.id,
      nowIso
    );
    expect(res2.sent).toBe(0);

    // When remoteSyncedAt is set (native server OOO active), local OOO must be suppressed
    addMsg('m-marcus', 'marcus@northstar.io', '2026-12-28T09:50:00.000Z');
    oooRepo.setRemoteSyncedAt(work.id, nowIso);
    const resSuppressed = await processOooAutoReplies(
      {
        accountsRepo,
        messagesRepo,
        oooRepo,
        sendAutoReply: async (input) => {
          sentReplies.push(input);
        }
      },
      work.id,
      nowIso
    );
    expect(resSuppressed.sent).toBe(0);
  });

  it('pushes native OOO for Gmail & Microsoft with graceful 403 fallback and preserves legacy MS refresh scope (Review Focus #1 & #2)', async () => {
    const gAcc = accountsRepo.upsertAccount({
      id: 'acc-g',
      name: 'Gmail',
      email: 'alex@gmail.com',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      config: {}
    });
    const msAcc = accountsRepo.upsertAccount({
      id: 'acc-ms',
      name: 'Microsoft',
      email: 'alex@corp.com',
      providerType: 'microsoft_oauth',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: { microsoftTenant: 'common' }
    });
    settingsRepo.updateSettings({ microsoftClientId: 'ms-client-id' });

    // Google 403 -> degrades gracefully without throwing ReauthRequiredError
    const gFetch403 = vi.fn(async () => new Response('Forbidden', { status: 403 })) as unknown as typeof fetch;
    const gProv = new GoogleProvider(gFetch403);
    const gCtx: ProviderContext = {
      account: gAcc,
      secrets: { oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } },
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    };
    const cfgG = oooRepo.upsertConfig({
      accountId: gAcc.id,
      enabled: true,
      startAt: '2026-12-28T00:00:00.000Z',
      endAt: '2026-12-30T00:00:00.000Z',
      subject: 'OOO',
      bodyText: 'Away'
    });
    const gRes = await gProv.setOutOfOffice(gCtx, cfgG);
    expect(gRes.syncedRemote).toBe(false);
    expect(gRes.remoteNote).toMatch(/re-authenticate/i);

    // Microsoft token refresh preserves original granted scope (does NOT inject MailboxSettings.ReadWrite on legacy tokens!)
    let capturedRefreshBody = '';
    const msFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/oauth2/v2.0/token')) {
        capturedRefreshBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({ access_token: 'fresh-tok', expires_in: 3600, scope: 'Mail.ReadWrite Mail.Send' }),
          { status: 200 }
        );
      }
      if (url.includes('/me/mailboxSettings')) {
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    }) as unknown as typeof fetch;

    const msProv = new MicrosoftProvider(msFetch);
    const msCtx: ProviderContext = {
      account: msAcc,
      secrets: {
        oauthTokens: {
          accessToken: 'expired-tok',
          refreshToken: 'ref-1',
          expiresAt: Date.now() - 1000,
          scope: 'openid profile email offline_access User.Read Mail.ReadWrite Mail.Send Calendars.ReadWrite'
        }
      },
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    };
    const cfgMs = oooRepo.upsertConfig({
      accountId: msAcc.id,
      enabled: true,
      startAt: '2026-12-28T00:00:00.000Z',
      endAt: '2026-12-30T00:00:00.000Z',
      subject: 'OOO',
      bodyText: 'Away'
    });
    const msRes = await msProv.setOutOfOffice(msCtx, cfgMs);
    expect(msRes.syncedRemote).toBe(true);
    expect(capturedRefreshBody).not.toContain('MailboxSettings.ReadWrite');

    // saveOooConfigWithRemoteSync sets remoteSyncedAt on success and clears it on later 403 failure
    const saveOk = await saveOooConfigWithRemoteSync(
      {
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        oooRepo,
        credentialStore: {
          decryptBundle: () => ({ oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } }),
          encryptBundle: () => 'enc'
        } as never,
        resolveAdapter: () => ({
          setOutOfOffice: async () => ({ syncedRemote: true })
        })
      },
      {
        accountId: msAcc.id,
        enabled: true,
        startAt: '2026-12-28T00:00:00.000Z',
        endAt: '2026-12-30T00:00:00.000Z',
        subject: 'OOO',
        bodyText: 'Away'
      }
    );
    expect(saveOk.syncedRemote).toBe(true);
    expect(saveOk.config.remoteSyncedAt).not.toBeNull();

    const saveFallback = await saveOooConfigWithRemoteSync(
      {
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        oooRepo,
        credentialStore: {
          decryptBundle: () => ({ oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } }),
          encryptBundle: () => 'enc'
        } as never,
        resolveAdapter: () => ({
          setOutOfOffice: async () => ({ syncedRemote: false, remoteNote: 'Fallback to local OOO' })
        })
      },
      {
        accountId: msAcc.id,
        enabled: true,
        startAt: '2026-12-28T00:00:00.000Z',
        endAt: '2026-12-31T00:00:00.000Z',
        subject: 'OOO',
        bodyText: 'Updated'
      }
    );
    expect(saveFallback.syncedRemote).toBe(false);
    expect(saveFallback.config.remoteSyncedAt).toBeNull();
  });

  it('applies valid rule labels in SyncManager and safely ignores stale deleted labelIds without FK crashes (Review Focus #4)', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-r',
      name: 'Work',
      email: 'alex@northstar.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-r-in',
      accountId: acc.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 1,
      totalCount: 1,
      syncCursor: null
    });
    const lbl = labelsRepo.upsertLabel({ id: 'lbl-ok', name: 'Invoices', color: '#10b981' });

    messagesRepo.upsertMessage({
      id: 'm-r1',
      accountId: acc.id,
      folderId: inbox.id,
      remoteUid: '1',
      messageIdHeader: '<1@r>',
      threadId: 't-r1',
      subject: 'Invoice #99',
      fromName: 'Billing',
      fromEmail: 'billing@vendor.io',
      to: [{ email: acc.email }],
      cc: [],
      bcc: [],
      snippet: 'Attached',
      bodyText: 'Attached',
      bodyHtml: '<p>Attached</p>',
      date: new Date().toISOString(),
      isRead: false,
      isStarred: false,
      isPinned: false,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: true,
      icsPayload: null,
      icsRsvpStatus: null,
      createdAt: new Date().toISOString()
    });

    rulesRepo.upsertRule({
      name: 'Valid Label Rule',
      enabled: true,
      matchField: 'subject',
      matchValue: 'invoice',
      matchMode: 'all',
      conditions: [
        { field: 'subject', operator: 'contains', value: 'invoice' },
        { field: 'has_attachment', operator: 'equals', value: 'true' }
      ],
      actions: { applyLabelId: lbl.id }
    });
    rulesRepo.upsertRule({
      name: 'Deleted Label Rule',
      enabled: true,
      matchField: 'subject',
      matchValue: 'invoice',
      actions: { applyLabelId: 'deleted-label-id' }
    });

    const adapter: ProviderAdapter = {};
    const sm = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      rulesRepo,
      labelsRepo,
      settingsRepo,
      resolveAdapter: () => adapter,
      onStatus: () => {},
      onConflict: () => {},
      onNotify: () => {},
      onMailUpdated: () => {},
      onCalendarUpdated: () => {}
    });

    // Must not throw FK error for deleted-label-id and MUST apply lbl-ok!
    const affected = sm.applyRulesToRecentInbox();
    expect(affected).toBe(1);
    const applied = labelsRepo.getLabelsForThreads(['t-r1']).get('t-r1') ?? [];
    expect(applied.map((l) => l.id)).toEqual(['lbl-ok']);
  });

  it('handles failed remote OOO disable warning, fallback takeover cutoff, per-account inbox scoping, and Gmail/MS auto-submitted headers', async () => {
    const work = accountsRepo.upsertAccount({
      id: 'acc-w2',
      name: 'Work',
      email: 'alex@corp.io',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {}
    });
    const busyOther = accountsRepo.upsertAccount({
      id: 'acc-busy',
      name: 'Busy',
      email: 'busy@other.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: false },
      color: '#10b981',
      config: {}
    });
    const workInbox = accountsRepo.upsertFolder({
      id: 'f-w2-in',
      accountId: work.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });
    const busyInbox = accountsRepo.upsertFolder({
      id: 'f-busy-in',
      accountId: busyOther.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });

    const day1 = '2026-12-28T09:00:00.000Z';
    const day2 = '2026-12-29T09:00:00.000Z';
    const credStub = {
      decryptBundle: () => ({ oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } }),
      encryptBundle: () => 'enc'
    } as never;

    // Day 1: Enable & sync OOO natively on server
    const day1Res = await saveOooConfigWithRemoteSync(
      {
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        oooRepo,
        credentialStore: credStub,
        resolveAdapter: () => ({ setOutOfOffice: async () => ({ syncedRemote: true }) })
      },
      {
        accountId: work.id,
        enabled: true,
        startAt: day1,
        endAt: '2026-12-31T23:59:00.000Z',
        subject: 'OOO',
        bodyText: 'Away'
      },
      day1
    );
    expect(day1Res.syncedRemote).toBe(true);

    // Day 1 email already answered by Gmail server
    messagesRepo.upsertMessage({
      id: 'm-day1',
      accountId: work.id,
      folderId: workInbox.id,
      remoteUid: 'd1',
      messageIdHeader: '<d1@test>',
      threadId: 't-d1',
      subject: 'Day 1 msg',
      fromName: 'Alice',
      fromEmail: 'alice@partner.io',
      to: [{ email: work.email }],
      cc: [],
      bcc: [],
      snippet: 'hi',
      bodyText: 'hi',
      bodyHtml: '<p>hi</p>',
      date: '2026-12-28T12:00:00.000Z',
      isRead: false,
      isStarred: false,
      isPinned: false,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: false,
      icsPayload: null,
      icsRsvpStatus: null,
      createdAt: '2026-12-28T12:00:00.000Z'
    });

    // Day 2: User edits OOO while offline/403 -> remote fallback must advance cutoff to day2 (Important #1)
    await saveOooConfigWithRemoteSync(
      {
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        oooRepo,
        credentialStore: credStub,
        resolveAdapter: () => ({ setOutOfOffice: async () => ({ syncedRemote: false, remoteNote: 'Offline' }) })
      },
      {
        accountId: work.id,
        enabled: true,
        startAt: day1,
        endAt: '2027-01-02T23:59:00.000Z',
        subject: 'OOO',
        bodyText: 'Extended'
      },
      day2
    );

    // Day 2 new email + 105 newer messages on another busy account (Important #3: per-account scoping)
    messagesRepo.upsertMessage({
      id: 'm-day2',
      accountId: work.id,
      folderId: workInbox.id,
      remoteUid: 'd2',
      messageIdHeader: '<d2@test>',
      threadId: 't-d2',
      subject: 'Day 2 msg',
      fromName: 'Bob',
      fromEmail: 'bob@partner.io',
      to: [{ email: work.email }],
      cc: [],
      bcc: [],
      snippet: 'hi',
      bodyText: 'hi',
      bodyHtml: '<p>hi</p>',
      date: '2026-12-29T10:00:00.000Z',
      isRead: false,
      isStarred: false,
      isPinned: false,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: false,
      icsPayload: null,
      icsRsvpStatus: null,
      createdAt: '2026-12-29T10:00:00.000Z'
    });
    for (let i = 0; i < 105; i += 1) {
      messagesRepo.upsertMessage({
        id: `m-busy-${i}`,
        accountId: busyOther.id,
        folderId: busyInbox.id,
        remoteUid: `b-${i}`,
        messageIdHeader: `<b-${i}@other>`,
        threadId: `t-b-${i}`,
        subject: `Noise ${i}`,
        fromName: 'Noise',
        fromEmail: `noise${i}@other.io`,
        to: [{ email: busyOther.email }],
        cc: [],
        bcc: [],
        snippet: 'noise',
        bodyText: 'noise',
        bodyHtml: '<p>noise</p>',
        date: '2026-12-29T11:00:00.000Z',
        isRead: false,
        isStarred: false,
        isPinned: false,
        isFocused: true,
        isArchived: false,
        isTrashed: false,
        isDraft: false,
        snoozedUntil: null,
        hasAttachments: false,
        icsPayload: null,
        icsRsvpStatus: null,
        createdAt: '2026-12-29T11:00:00.000Z'
      });
    }

    const sentTo: string[] = [];
    await processOooAutoReplies(
      {
        accountsRepo,
        messagesRepo,
        oooRepo,
        sendAutoReply: async (input) => {
          sentTo.push(input.to[0].email);
        }
      },
      work.id,
      '2026-12-29T12:00:00.000Z'
    );
    // Day 1 Alice skipped (cutoff advanced to day2); Day 2 Bob replied despite 105 messages on busyOther!
    expect(sentTo).toEqual(['bob@partner.io']);

    // Critical #2: Failed remote disable of a previously remote-synced config reports remoteStillActive = true and preserves remoteSyncedAt
    oooRepo.setRemoteSyncedAt(work.id, day1);
    const failedDisable = await saveOooConfigWithRemoteSync(
      {
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        oooRepo,
        credentialStore: credStub,
        resolveAdapter: () => ({
          setOutOfOffice: async () => ({ syncedRemote: false, remoteNote: 'HTTP 403' })
        })
      },
      {
        accountId: work.id,
        enabled: false,
        startAt: day1,
        endAt: '2027-01-02T23:59:00.000Z',
        subject: 'OOO',
        bodyText: 'Extended'
      },
      '2026-12-29T13:00:00.000Z'
    );
    expect(failedDisable.remoteStillActive).toBe(true);
    expect(failedDisable.config.remoteSyncedAt).toBe(day1);

    // Important #2: GoogleProvider.sendMail preserves \r\n\r\n header/body separator with Auto-Submitted, and MicrosoftProvider sends X-Auto-Response-Suppress
    let capturedGmailRaw = '';
    const gProv = new GoogleProvider(
      vi.fn(async (_u, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { raw?: string };
        capturedGmailRaw = Buffer.from(body.raw ?? '', 'base64url').toString('utf8');
        return new Response(JSON.stringify({ id: 'g-1', threadId: 'gt-1' }), { status: 200 });
      }) as unknown as typeof fetch
    );
    await gProv.sendMail(
      {
        account: work,
        secrets: { oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } },
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        updateSecrets: () => {}
      },
      {
        accountId: work.id,
        to: [{ email: 'bob@partner.io' }],
        subject: 'OOO',
        bodyText: 'Away',
        bodyHtml: '<p>Away</p>',
        autoSubmitted: true
      }
    );
    expect(capturedGmailRaw).toContain('Auto-Submitted: auto-replied');
    expect(capturedGmailRaw).toContain('\r\n\r\n<p>Away</p>');

    let capturedMsBody: Record<string, unknown> = {};
    const msProv = new MicrosoftProvider(
      vi.fn(async (_u, init) => {
        capturedMsBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return new Response('', { status: 202 });
      }) as unknown as typeof fetch
    );
    await msProv.sendMail(
      {
        account: work,
        secrets: { oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } },
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        updateSecrets: () => {}
      },
      {
        accountId: work.id,
        to: [{ email: 'bob@partner.io' }],
        subject: 'OOO',
        bodyText: 'Away',
        bodyHtml: '<p>Away</p>',
        autoSubmitted: true
      }
    );
    const msMsg = capturedMsBody.message as { internetMessageHeaders?: Array<{ name: string; value: string }> };
    expect(msMsg.internetMessageHeaders).toEqual(
      expect.arrayContaining([{ name: 'X-Auto-Response-Suppress', value: 'All' }])
    );
  });
});
