import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { OutboxRepo } from '../../src/main/db/outboxRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { seedDemoWorkspace, removeDemoAccounts } from '../../src/main/providers/demoProvider';
import { EtagConflictError, type ProviderAdapter } from '../../src/main/providers/types';
import { SyncManager } from '../../src/main/sync/syncManager';

describe('Demo workspace seeder and SyncManager', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let outboxRepo: OutboxRepo;
  let settingsRepo: SettingsRepo;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    outboxRepo = new OutboxRepo(db);
    settingsRepo = new SettingsRepo(db);
  });

  afterEach(() => {
    db.close();
  });

  it('seeds a realistic 3-account Demo Workspace idempotently and can remove it cleanly', () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    const firstAccounts = accountsRepo.listAccounts();
    expect(firstAccounts).toHaveLength(3);

    const threads = messagesRepo.listThreads({ smartView: 'unified_inbox' });
    expect(threads.length).toBeGreaterThanOrEqual(6);
    expect(threads.some((t) => t.hasInvite)).toBe(true);
    expect(threads.some((t) => !t.isFocused)).toBe(true);
    expect(threads.some((t) => t.hasAttachments)).toBe(true);

    const calendars = calendarsRepo.listCalendars();
    expect(calendars.length).toBeGreaterThanOrEqual(3);

    // Calling seedDemoWorkspace a second time does not duplicate data
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    expect(accountsRepo.listAccounts()).toHaveLength(3);

    removeDemoAccounts(accountsRepo);
    expect(accountsRepo.listAccounts()).toHaveLength(0);
  });

  it('processes outbox mutations, retries failures with backoff, and handles ETag conflicts server-wins', async () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    const workAccount = accountsRepo.listAccounts()[0];
    const workCal = calendarsRepo.getPrimaryCalendar(workAccount.id)!;
    const ev = calendarsRepo.saveEventInput({
      accountId: workAccount.id,
      calendarId: workCal.id,
      title: 'Local Edited Title',
      startAt: '2026-12-16T12:00:00.000Z',
      endAt: '2026-12-16T13:00:00.000Z'
    });

    const conflicts: unknown[] = [];
    let attempt = 0;

    const fakeAdapter: ProviderAdapter = {
      syncMail: vi.fn(async () => ({ added: 0 })),
      syncCalendar: vi.fn(async () => ({ added: 0 })),
      applyOutboxMutation: vi.fn(async (mutation) => {
        if (mutation.action === 'transient_fail') {
          attempt += 1;
          if (attempt === 1) throw new Error('Network temporarily unreachable');
          return;
        }
        if (mutation.action === 'update_event') {
          throw new EtagConflictError('Remote event modified on server', {
            ...ev,
            title: 'Server Winning Title',
            etag: 'etag-v2'
          });
        }
      })
    };

    const manager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      resolveAdapter: () => fakeAdapter,
      onConflict: (c) => conflicts.push(c),
      onNotify: () => {},
      onStatus: () => {},
      onMailUpdated: () => {},
      onCalendarUpdated: () => {}
    });

    const retryMut = outboxRepo.enqueue({
      accountId: workAccount.id,
      entityType: 'mail',
      action: 'transient_fail',
      payload: { threadId: 't-1' },
      nowIso: '2026-12-16T10:00:00.000Z'
    });
    outboxRepo.enqueue({
      accountId: workAccount.id,
      entityType: 'event',
      action: 'update_event',
      payload: { eventId: ev.id, title: 'Local Edited Title' },
      nowIso: '2026-12-16T10:00:00.000Z'
    });

    await manager.processOutbox('2026-12-16T10:00:00.000Z');

    // Conflict item resolved server-wins and emitted conflict notice
    expect(conflicts).toHaveLength(1);
    expect(calendarsRepo.getEvent(ev.id)?.title).toBe('Server Winning Title');

    // Transient failure scheduled for retry (attempts = 1)
    const remainingBeforeRetry = outboxRepo.listDue('2026-12-16T10:00:10.000Z');
    expect(remainingBeforeRetry).toHaveLength(0);
    const remainingLater = outboxRepo.listDue('2026-12-16T10:05:00.000Z');
    expect(remainingLater.map((m) => m.id)).toEqual([retryMut.id]);

    // Second run succeeds and drains outbox
    await manager.processOutbox('2026-12-16T10:05:00.000Z');
    expect(outboxRepo.listDue('2099-01-01T00:00:00.000Z')).toHaveLength(0);
  });

  it('wakes due snoozed threads and fires upcoming calendar reminders once without duplicates', () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    const account = accountsRepo.listAccounts()[0];
    const cal = calendarsRepo.getPrimaryCalendar(account.id)!;
    const thread = messagesRepo.listThreads({ smartView: 'unified_inbox' })[0];

    messagesRepo.snoozeThread(thread.threadId, '2026-12-16T09:30:00.000Z');

    calendarsRepo.saveEventInput({
      accountId: account.id,
      calendarId: cal.id,
      title: 'Board Sync Reminder Test',
      startAt: '2026-12-16T09:45:00.000Z',
      endAt: '2026-12-16T10:15:00.000Z',
      reminderMinutes: 15
    });

    const notifications: Array<{ title: string; body: string }> = [];
    const manager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      resolveAdapter: () => null,
      onConflict: () => {},
      onNotify: (n) => notifications.push(n),
      onStatus: () => {},
      onMailUpdated: () => {},
      onCalendarUpdated: () => {}
    });

    const first = manager.tickSnoozesAndReminders('2026-12-16T09:32:00.000Z');
    expect(first.wokenThreads).toContain(thread.threadId);
    expect(notifications.some((n) => n.title.includes('Board Sync Reminder Test'))).toBe(true);

    const countAfterFirst = notifications.length;
    manager.tickSnoozesAndReminders('2026-12-16T09:33:00.000Z');
    expect(notifications.length).toBe(countAfterFirst);
  });

  it('propagates in-memory refreshed secrets from syncMail to syncCalendar in the same syncAccount run', async () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    const account = accountsRepo.listAccounts()[0];
    let calendarSawToken: string | undefined;

    const adapter: ProviderAdapter = {
      syncMail: async (ctx) => {
        ctx.updateSecrets({
          oauthTokens: { accessToken: 'fresh-access-token', expiresAt: Date.now() + 3600_000 }
        });
        return { added: 0 };
      },
      syncCalendar: async (ctx) => {
        calendarSawToken = ctx.secrets.oauthTokens?.accessToken;
        return { added: 0 };
      }
    };

    const manager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      resolveAdapter: () => adapter,
      onConflict: () => {},
      onNotify: () => {},
      onStatus: () => {},
      onMailUpdated: () => {},
      onCalendarUpdated: () => {}
    });

    await manager.syncAccount(account.id);
    expect(calendarSawToken).toBe('fresh-access-token');
  });
});
