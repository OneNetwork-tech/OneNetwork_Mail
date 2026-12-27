import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { OutboxRepo } from '../../src/main/db/outboxRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { RulesRepo } from '../../src/main/db/rulesRepo';
import { ScheduledSendRepo } from '../../src/main/db/scheduledSendRepo';
import { FollowUpsRepo } from '../../src/main/db/followUpsRepo';
import { GoogleProvider } from '../../src/main/providers/googleProvider';
import { ImapSmtpProvider } from '../../src/main/providers/imapSmtpProvider';
import { SyncManager } from '../../src/main/sync/syncManager';
import { PopoutDraftStore } from '../../src/main/ipc/popoutStore';
import { applyBulkFlagUpdate, dispatchSendMail } from '../../src/main/ipc/handlers';
import { CredentialStore } from '../../src/main/security/credentialStore';

describe('Meridian 2.0 M1 Task 2: Follow-Up Lifecycle, Provider Threading, PopoutDraftStore & Bulk Outbox', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let outboxRepo: OutboxRepo;
  let settingsRepo: SettingsRepo;
  let rulesRepo: RulesRepo;
  let scheduledSendRepo: ScheduledSendRepo;
  let followUpsRepo: FollowUpsRepo;
  let credentialStore: CredentialStore;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    outboxRepo = new OutboxRepo(db);
    settingsRepo = new SettingsRepo(db);
    rulesRepo = new RulesRepo(db);
    scheduledSendRepo = new ScheduledSendRepo(db);
    followUpsRepo = new FollowUpsRepo(db);
    credentialStore = new CredentialStore();
  });

  afterEach(() => {
    db.close();
  });

  it('creates a follow-up ONLY after actual send dispatch — never for cancelled Undo Send items (Review Focus #1)', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-1',
      name: 'Work',
      email: 'alex@acme.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {}
    });

    const mailUpdated = vi.fn();
    const notifications: Array<{ title: string; body: string }> = [];

    const manager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      rulesRepo,
      scheduledSendRepo,
      followUpsRepo,
      resolveAdapter: () => null,
      onSendScheduledMail: async (payload) => {
        await dispatchSendMail(
          {
            accountsRepo,
            messagesRepo,
            calendarsRepo,
            settingsRepo,
            followUpsRepo,
            credentialStore,
            resolveAdapter: () => null,
            notifyMailUpdated: mailUpdated
          },
          payload
        );
      },
      onStatus: () => {},
      onConflict: () => {},
      onNotify: (n) => notifications.push(n),
      onMailUpdated: mailUpdated,
      onCalendarUpdated: () => {}
    });

    const cancelled = scheduledSendRepo.enqueue({
      accountId: acc.id,
      sendAt: '2026-12-27T10:00:10.000Z',
      payload: {
        accountId: acc.id,
        to: [{ email: 'cancel@acme.io' }],
        subject: 'Cancelled Email',
        bodyText: 'Oops',
        bodyHtml: '<p>Oops</p>',
        followUpRemindAt: '2026-12-29T10:00:00.000Z'
      }
    });
    scheduledSendRepo.cancel(cancelled.id);

    scheduledSendRepo.enqueue({
      accountId: acc.id,
      sendAt: '2026-12-27T10:00:10.000Z',
      payload: {
        accountId: acc.id,
        to: [{ email: 'real@acme.io' }],
        subject: 'Contract Sent',
        bodyText: 'Please review',
        bodyHtml: '<p>Please review</p>',
        followUpRemindAt: '2026-12-29T10:00:00.000Z'
      }
    });

    await manager.processScheduledSends('2026-12-27T10:00:12.000Z');

    const active = followUpsRepo.listFollowUps();
    expect(active).toHaveLength(1);
    expect(active[0].subject).toBe('Contract Sent');
    expect(active[0].recipientEmail).toBe('real@acme.io');

    // Tick at due time fires OS notification without flipping Sent is_read
    manager.tickSnoozesAndReminders('2026-12-29T10:05:00.000Z');
    expect(notifications.some((n) => n.title.includes('Follow-up due'))).toBe(true);
    expect(followUpsRepo.listFollowUps('due')).toHaveLength(1);
    expect(messagesRepo.getMessage(active[0].messageId)?.isRead).toBe(true);
  });

  it('passes real SMTP Message-ID / In-Reply-To headers and returns Gmail threadId on send', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-imap',
      name: 'IMAP',
      email: 'alex@fastmail.com',
      providerType: 'imap_smtp',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: { smtp: { host: 'smtp.fastmail.com', port: 465, secure: true, username: 'alex@fastmail.com' } }
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-imap-in',
      accountId: acc.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });
    messagesRepo.upsertMessage({
      id: 'orig-1',
      accountId: acc.id,
      folderId: inbox.id,
      remoteUid: '1',
      messageIdHeader: '<orig-parent@partner.io>',
      threadId: 'thr-1',
      subject: 'Spec',
      fromName: 'Partner',
      fromEmail: 'p@partner.io',
      to: [{ email: 'alex@fastmail.com' }],
      cc: [],
      bcc: [],
      snippet: 'Hi',
      bodyText: 'Hi',
      bodyHtml: '<p>Hi</p>',
      date: '2026-12-26T10:00:00.000Z',
      isRead: true,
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
      createdAt: '2026-12-26T10:00:00.000Z'
    });

    const sentOpts: Array<Record<string, unknown>> = [];
    const imapProvider = new ImapSmtpProvider({
      createTransport: () => ({
        sendMail: async (opts) => {
          sentOpts.push(opts as Record<string, unknown>);
          return { messageId: String(opts.messageId ?? '<generated@fastmail.com>') };
        },
        verify: async () => true,
        close: () => {}
      })
    });

    const smtpRes = await imapProvider.sendMail(
      {
        account: acc,
        secrets: { smtpPassword: 'pw' },
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        updateSecrets: () => {}
      },
      {
        accountId: acc.id,
        to: [{ email: 'p@partner.io' }],
        subject: 'Re: Spec',
        bodyText: 'Sounds good',
        bodyHtml: '<p>Sounds good</p>',
        inReplyToThreadId: 'thr-1'
      }
    );

    expect(sentOpts[0].inReplyTo).toBe('<orig-parent@partner.io>');
    expect(sentOpts[0].messageId).toMatch(/^<.+@meridian\.local>$/);
    expect(smtpRes.messageIdHeader).toBe(sentOpts[0].messageId);

    const gAcc = accountsRepo.upsertAccount({
      id: 'acc-g',
      name: 'Gmail',
      email: 'alex@gmail.com',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: false },
      color: '#10b981',
      config: { oauthProvider: 'google' }
    });
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ id: 'g-msg-9', threadId: 'g-thread-77' }), { status: 200 })
    );
    const gProvider = new GoogleProvider(mockFetch as unknown as typeof fetch);
    const gRes = await gProvider.sendMail(
      {
        account: gAcc,
        secrets: { oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } },
        accountsRepo,
        messagesRepo,
        calendarsRepo,
        settingsRepo,
        updateSecrets: () => {}
      },
      {
        accountId: gAcc.id,
        to: [{ email: 'bob@acme.io' }],
        subject: 'Hello',
        bodyText: 'Hi',
        bodyHtml: '<p>Hi</p>'
      }
    );
    expect(gRes.remoteId).toBe('g-msg-9');
    expect(gRes.threadId).toBe('g-thread-77');
  });

  it('consumes pop-out drafts once and expires stale entries after TTL (Review Focus #4)', () => {
    const store = new PopoutDraftStore(1000);
    const token = store.put({ subject: 'Popout Draft', bodyText: 'Hello' }, 10_000);
    expect(store.consume(token, 10_500)).toEqual({ subject: 'Popout Draft', bodyText: 'Hello' });
    // Second consumption must return null
    expect(store.consume(token, 10_600)).toBeNull();

    // Expired entry returns null
    const expiredToken = store.put({ subject: 'Expired' }, 10_000);
    expect(store.consume(expiredToken, 12_000)).toBeNull();
  });

  it('enqueues outbox flag_update mutations per non-demo thread on bulk triage (Review Focus #5)', () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-real',
      name: 'Work IMAP',
      email: 'alex@corp.io',
      providerType: 'imap_smtp',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-real-in',
      accountId: acc.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });

    for (const n of ['1', '2']) {
      messagesRepo.upsertMessage({
        id: `m-${n}`,
        accountId: acc.id,
        folderId: inbox.id,
        remoteUid: n,
        messageIdHeader: null,
        threadId: `t-${n}`,
        subject: `Subj ${n}`,
        fromName: 'Bob',
        fromEmail: 'bob@corp.io',
        to: [{ email: 'alex@corp.io' }],
        cc: [],
        bcc: [],
        snippet: 'Hi',
        bodyText: 'Hi',
        bodyHtml: '<p>Hi</p>',
        date: '2026-12-27T00:00:00.000Z',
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
        createdAt: '2026-12-27T00:00:00.000Z'
      });
    }

    const res = applyBulkFlagUpdate(
      { accountsRepo, messagesRepo, outboxRepo },
      ['t-1', 't-2'],
      { isRead: true, isArchived: true }
    );
    expect(res.affected).toBe(2);
    expect(outboxRepo.listAll()).toHaveLength(2);
    expect(accountsRepo.getFolder(inbox.id)?.unreadCount).toBe(0);
  });
});
