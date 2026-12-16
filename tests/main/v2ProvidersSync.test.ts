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
import { GoogleProvider } from '../../src/main/providers/googleProvider';
import { MicrosoftProvider } from '../../src/main/providers/microsoftProvider';
import { SyncManager } from '../../src/main/sync/syncManager';
import { seedDemoWorkspace } from '../../src/main/providers/demoProvider';
import { resolveInlineCidImages } from '../../src/main/domain/sanitizer';
import { parseListUnsubscribeHeader } from '../../src/main/domain/unsubscribe';

describe('Meridian v2 Task 2: Real Binary Attachments, Delta Sync, Undo/Scheduled Send & Unsubscribe', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let outboxRepo: OutboxRepo;
  let settingsRepo: SettingsRepo;
  let rulesRepo: RulesRepo;
  let scheduledSendRepo: ScheduledSendRepo;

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
  });

  afterEach(() => {
    db.close();
  });

  it('downloads real binary attachment bytes from Gmail API and stores delta historyId', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-g-att',
      name: 'Gmail',
      email: 'me@gmail.com',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: false },
      color: '#10b981',
      config: { oauthProvider: 'google' }
    });

    const rawPdfBytes = Buffer.from('%PDF-1.7 REAL_BINARY_CONTENT', 'utf8');
    const mockFetch = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('/attachments/att-part-99')) {
        return new Response(JSON.stringify({ data: rawPdfBytes.toString('base64url') }), {
          status: 200
        });
      }
      if (u.includes('/users/me/profile')) {
        return new Response(JSON.stringify({ historyId: '998877' }), { status: 200 });
      }
      return new Response(JSON.stringify({ messages: [] }), { status: 200 });
    });

    const provider = new GoogleProvider(mockFetch as unknown as typeof fetch);
    const ctx = {
      account: acc,
      secrets: { oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } },
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    };

    await provider.syncMail(ctx);
    expect(accountsRepo.getSyncDelta(acc.id).gmailHistoryId).toBe('998877');

    const bytes = await provider.downloadAttachment(
      ctx,
      { remoteUid: 'msg-remote-1' },
      {
        id: 'a-1',
        messageId: 'm-1',
        filename: 'invoice.pdf',
        mimeType: 'application/pdf',
        sizeBytes: rawPdfBytes.length,
        localPath: null,
        contentId: null,
        remotePartId: 'att-part-99',
        isDownloaded: false
      }
    );
    expect(bytes?.toString('utf8')).toBe('%PDF-1.7 REAL_BINARY_CONTENT');
  });

  it('uses Microsoft Graph deltaLink for incremental mail sync and downloads Graph binary attachment', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-ms-delta',
      name: 'M365',
      email: 'me@corp.com',
      providerType: 'microsoft_oauth',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: { oauthProvider: 'microsoft' }
    });

    const mockFetch = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('/attachments/ms-att-1/$value')) {
        return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          value: [],
          '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages/delta?$deltatoken=ABC123'
        }),
        { status: 200 }
      );
    });

    const provider = new MicrosoftProvider(mockFetch as unknown as typeof fetch);
    const ctx = {
      account: acc,
      secrets: { oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } },
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    };

    await provider.syncMail(ctx);
    expect(accountsRepo.getSyncDelta(acc.id).graphMailDeltaLink).toContain('deltatoken=ABC123');

    const bytes = await provider.downloadAttachment(
      ctx,
      { remoteUid: 'ms-msg-1' },
      {
        id: 'a-ms',
        messageId: 'm-ms',
        filename: 'deck.bin',
        mimeType: 'application/octet-stream',
        sizeBytes: 4,
        localPath: null,
        contentId: null,
        remotePartId: 'ms-att-1',
        isDownloaded: false
      }
    );
    expect(Array.from(bytes ?? [])).toEqual([1, 2, 3, 4]);
  });

  it('dispatches due scheduled sends via SyncManager and never sends cancelled undo-send items (Review Focus #1)', async () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    const acc = accountsRepo.listAccounts()[0];
    const sentSubjects: string[] = [];

    const manager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      rulesRepo,
      scheduledSendRepo,
      resolveAdapter: () => null,
      onSendScheduledMail: async (payload) => {
        sentSubjects.push(payload.subject);
      },
      onStatus: () => {},
      onConflict: () => {},
      onNotify: () => {},
      onMailUpdated: () => {},
      onCalendarUpdated: () => {}
    });

    const cancelledItem = scheduledSendRepo.enqueue({
      accountId: acc.id,
      sendAt: '2026-12-16T10:00:10.000Z',
      payload: {
        accountId: acc.id,
        to: [{ email: 'a@b.com' }],
        subject: 'MUST NOT SEND',
        bodyText: 'Oops',
        bodyHtml: '<p>Oops</p>'
      }
    });
    scheduledSendRepo.enqueue({
      accountId: acc.id,
      sendAt: '2026-12-16T10:00:10.000Z',
      payload: {
        accountId: acc.id,
        to: [{ email: 'a@b.com' }],
        subject: 'READY TO SEND',
        bodyText: 'Go!',
        bodyHtml: '<p>Go!</p>'
      }
    });

    // User hits Undo before grace window elapses
    scheduledSendRepo.cancel(cancelledItem.id);
    await manager.processScheduledSends('2026-12-16T10:00:11.000Z');

    expect(sentSubjects).toEqual(['READY TO SEND']);
  });

  it('atomically claims scheduled sends so overlapping ticks never double-send or send mid-batch cancelled items (Critical #3)', async () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    const acc = accountsRepo.listAccounts()[0];
    const sentSubjects: string[] = [];

    let releaseFirstSend!: () => void;
    const firstSendBlocked = new Promise<void>((resolve) => {
      releaseFirstSend = resolve;
    });

    const first = scheduledSendRepo.enqueue({
      accountId: acc.id,
      sendAt: '2026-12-16T10:00:10.000Z',
      payload: {
        accountId: acc.id,
        to: [{ email: 'a@b.com' }],
        subject: 'FIRST_SLOW',
        bodyText: '1',
        bodyHtml: '<p>1</p>'
      }
    });
    expect(first.id).toBeTruthy();

    const manager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      rulesRepo,
      scheduledSendRepo,
      resolveAdapter: () => null,
      onSendScheduledMail: async (payload) => {
        if (payload.subject === 'FIRST_SLOW') {
          await firstSendBlocked;
        }
        sentSubjects.push(payload.subject);
      },
      onStatus: () => {},
      onConflict: () => {},
      onNotify: () => {},
      onMailUpdated: () => {},
      onCalendarUpdated: () => {}
    });

    const p1 = manager.processScheduledSends('2026-12-16T10:00:11.000Z');
    // Overlapping second tick while first send is still in flight
    const p2 = manager.processScheduledSends('2026-12-16T10:00:13.000Z');
    releaseFirstSend();
    await Promise.all([p1, p2]);

    // Must be sent EXACTLY once, never twice!
    expect(sentSubjects).toEqual(['FIRST_SLOW']);
  });

  it('recovers Microsoft Graph mail sync when deltaLink expires (HTTP 410) and fetches attachment metadata (Important #6)', async () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-ms-410',
      name: 'M365',
      email: 'me@corp.com',
      providerType: 'microsoft_oauth',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: { oauthProvider: 'microsoft' }
    });
    accountsRepo.setSyncDelta(acc.id, {
      graphMailDeltaLink: 'https://graph.microsoft.com/v1.0/expired-delta'
    });

    const mockFetch = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes('expired-delta')) {
        return new Response('SyncStateNotFound', { status: 410 });
      }
      if (u.includes('/attachments')) {
        return new Response(
          JSON.stringify({
            value: [
              { id: 'att-ms-9', name: 'budget.xlsx', contentType: 'application/vnd.ms-excel', size: 2048 }
            ]
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/fresh-delta',
          value: [
            {
              id: 'ms-m-1',
              conversationId: 'ms-c-1',
              subject: 'Budget attached',
              from: { emailAddress: { name: 'CFO', address: 'cfo@corp.com' } },
              toRecipients: [{ emailAddress: { address: 'me@corp.com' } }],
              ccRecipients: [],
              bodyPreview: 'See attached',
              body: { contentType: 'html', content: '<p>See attached</p>' },
              receivedDateTime: '2026-12-16T08:00:00Z',
              isRead: false,
              flag: { flagStatus: 'notFlagged' },
              hasAttachments: true
            }
          ]
        }),
        { status: 200 }
      );
    });

    const provider = new MicrosoftProvider(mockFetch as unknown as typeof fetch);
    const res = await provider.syncMail({
      account: acc,
      secrets: { oauthTokens: { accessToken: 'tok', expiresAt: Date.now() + 3600_000 } },
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      settingsRepo,
      updateSecrets: () => {}
    });

    expect(res.added).toBe(1);
    expect(accountsRepo.getSyncDelta(acc.id).graphMailDeltaLink).toContain('fresh-delta');
    const msgs = messagesRepo.getThreadMessages('ms-c-1');
    expect(messagesRepo.listAttachments(msgs[0].id)).toHaveLength(1);
    expect(messagesRepo.listAttachments(msgs[0].id)[0].remotePartId).toBe('att-ms-9');
  });

  it('parses RFC 8058 List-Unsubscribe headers and resolves inline cid: images safely', () => {
    const parsed = parseListUnsubscribeHeader(
      '<mailto:unsub@news.dev>, <https://news.dev/unsubscribe?id=42>',
      'List-Unsubscribe=One-Click'
    );
    expect(parsed.url).toBe('https://news.dev/unsubscribe?id=42');
    expect(parsed.oneClickPost).toBe(true);

    const html = '<p>Hi <img src="cid:logo@meridian" /></p>';
    const resolved = resolveInlineCidImages(html, [
      { contentId: '<logo@meridian>', mimeType: 'image/png', dataBase64: 'AAAA' }
    ]);
    expect(resolved).toContain('data:image/png;base64,AAAA');
    expect(resolved).not.toContain('cid:logo@meridian');
  });
});
