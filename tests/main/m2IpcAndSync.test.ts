import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { OutboxRepo } from '../../src/main/db/outboxRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';
import { TasksRepo } from '../../src/main/db/tasksRepo';
import { BusyMirrorRepo } from '../../src/main/db/busyMirrorRepo';
import { SyncManager } from '../../src/main/sync/syncManager';
import {
  deleteAccountWithMirrorCleanup,
  deleteMirrorRuleWithCleanup,
  scheduleFocusTimeBlocks,
  scheduleTaskOnCalendarSlot
} from '../../src/main/ipc/handlers';
import type { ProviderAdapter } from '../../src/main/providers/types';

describe('Meridian 2.0 M2 Task 2: Task Scheduling, Focus Time, Mirror Cleanup & SyncManager Integration', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let outboxRepo: OutboxRepo;
  let settingsRepo: SettingsRepo;
  let tasksRepo: TasksRepo;
  let mirrorRepo: BusyMirrorRepo;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    outboxRepo = new OutboxRepo(db);
    settingsRepo = new SettingsRepo(db);
    tasksRepo = new TasksRepo(db);
    mirrorRepo = new BusyMirrorRepo(db);
  });

  afterEach(() => {
    db.close();
  });

  it('schedules a task onto a chosen writable calendar and re-schedules in place without duplicates (Review Focus #3)', () => {
    const work = accountsRepo.upsertAccount({
      id: 'acc-work',
      name: 'Work',
      email: 'alex@work.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const wCal = calendarsRepo.upsertCalendar({
      id: 'cal-work',
      accountId: work.id,
      remoteId: 'primary',
      name: 'Work',
      color: '#6366f1',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    });
    const roCal = calendarsRepo.upsertCalendar({
      id: 'cal-ro',
      accountId: work.id,
      remoteId: 'ro',
      name: 'Holidays',
      color: '#94a3b8',
      isVisible: true,
      isPrimary: false,
      readOnly: true,
      ctag: null
    });

    const task = tasksRepo.upsertTask({
      title: 'Write release notes',
      durationMinutes: 45,
      priority: 'high'
    });

    // Reject read-only target calendar
    expect(() =>
      scheduleTaskOnCalendarSlot(
        { accountsRepo, calendarsRepo, tasksRepo, mirrorRepo, outboxRepo },
        task.id,
        roCal.id,
        '2026-12-28T10:00:00.000Z'
      )
    ).toThrow(/read-only/i);

    // First drop creates event + links scheduledEventId
    const first = scheduleTaskOnCalendarSlot(
      { accountsRepo, calendarsRepo, tasksRepo, mirrorRepo, outboxRepo },
      task.id,
      wCal.id,
      '2026-12-28T10:00:00.000Z'
    );
    expect(first.task.scheduledEventId).toBe(first.event.id);
    expect(first.event.startAt).toBe('2026-12-28T10:00:00.000Z');
    expect(first.event.endAt).toBe('2026-12-28T10:45:00.000Z');
    expect(calendarsRepo.listAllEvents(wCal.id)).toHaveLength(1);

    // Re-dragging the same task moves the existing event instead of duplicating it
    const second = scheduleTaskOnCalendarSlot(
      { accountsRepo, calendarsRepo, tasksRepo, mirrorRepo, outboxRepo },
      task.id,
      wCal.id,
      '2026-12-28T14:00:00.000Z'
    );
    expect(second.event.id).toBe(first.event.id);
    expect(second.event.startAt).toBe('2026-12-28T14:00:00.000Z');
    expect(second.event.endAt).toBe('2026-12-28T14:45:00.000Z');
    expect(calendarsRepo.listAllEvents(wCal.id)).toHaveLength(1);
  });

  it('schedules Focus Time blocks on the configured writable calendar and skips existing Focus Time days', () => {
    const work = accountsRepo.upsertAccount({
      id: 'acc-work',
      name: 'Work',
      email: 'alex@work.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const wCal = calendarsRepo.upsertCalendar({
      id: 'cal-work',
      accountId: work.id,
      remoteId: 'primary',
      name: 'Work',
      color: '#6366f1',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    });
    settingsRepo.updateSettings({
      focusTimeCalendarId: wCal.id,
      focusTimeDailyMinutes: 90,
      focusTimeStartHour: 9,
      focusTimeEndHour: 12
    });

    const mondayMorning = new Date(2026, 11, 28, 8, 30, 0, 0).toISOString();
    const res1 = scheduleFocusTimeBlocks(
      { accountsRepo, calendarsRepo, settingsRepo, mirrorRepo, outboxRepo },
      { days: 2, nowIso: mondayMorning }
    );
    expect(res1.scheduled).toBe(2);
    expect(calendarsRepo.listAllEvents(wCal.id).filter((e) => e.title === 'Focus Time')).toHaveLength(2);

    // Running again on the same days creates 0 duplicate Focus Time blocks
    const res2 = scheduleFocusTimeBlocks(
      { accountsRepo, calendarsRepo, settingsRepo, mirrorRepo, outboxRepo },
      { days: 2, nowIso: mondayMorning }
    );
    expect(res2.scheduled).toBe(0);
  });

  it('automatically reconciles Busy Mirrors during SyncManager.syncAccount and cleans up mirrors on rule/account delete', async () => {
    const personal = accountsRepo.upsertAccount({
      id: 'acc-p',
      name: 'Personal',
      email: 'me@gmail.com',
      providerType: 'google_oauth',
      capabilities: { mail: false, calendar: true },
      color: '#10b981',
      config: {}
    });
    const work = accountsRepo.upsertAccount({
      id: 'acc-w',
      name: 'Work',
      email: 'me@corp.io',
      providerType: 'google_oauth',
      capabilities: { mail: false, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const pCal = calendarsRepo.upsertCalendar({
      id: 'cal-p',
      accountId: personal.id,
      remoteId: 'primary',
      name: 'Personal',
      color: '#10b981',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    });
    const wCal = calendarsRepo.upsertCalendar({
      id: 'cal-w',
      accountId: work.id,
      remoteId: 'primary',
      name: 'Work',
      color: '#6366f1',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    });

    const rule = mirrorRepo.upsertRule({
      sourceCalendarId: pCal.id,
      targetCalendarId: wCal.id,
      label: 'Busy',
      enabled: true
    });

    const tomorrowStart = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const tomorrowEnd = new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString();

    const appliedMutations: string[] = [];
    const adapter: ProviderAdapter = {
      syncCalendar: vi.fn(async (ctx) => {
        if (ctx.account.id === personal.id) {
          ctx.calendarsRepo.saveEventInput({
            accountId: personal.id,
            calendarId: pCal.id,
            title: 'Doctor Visit',
            startAt: tomorrowStart,
            endAt: tomorrowEnd
          });
          return { added: 1 };
        }
        return { added: 0 };
      }),
      applyOutboxMutation: vi.fn(async (mut, ctx) => {
        appliedMutations.push(`${mut.accountId}:${mut.action}`);
        if (mut.action === 'upsert_event') {
          const ev = ctx.calendarsRepo.getEvent(String(mut.payload.eventId));
          if (ev) {
            ctx.calendarsRepo.upsertEvent({ ...ev, remoteUid: 'remote-mirror-1' });
          }
        }
      })
    };

    const onCalendarUpdated = vi.fn();
    const syncManager = new SyncManager({
      accountsRepo,
      messagesRepo,
      calendarsRepo,
      outboxRepo,
      settingsRepo,
      mirrorRepo,
      resolveAdapter: () => adapter,
      onStatus: () => {},
      onConflict: () => {},
      onNotify: () => {},
      onMailUpdated: () => {},
      onCalendarUpdated
    });

    await syncManager.syncAccount(personal.id);

    // Syncing Personal calendar auto-created Busy mirror on Work and flushed upsert_event outbox!
    const workMirrors = calendarsRepo.listAllEvents(wCal.id).filter((e) => e.mirrorRuleId === rule.id);
    expect(workMirrors).toHaveLength(1);
    expect(workMirrors[0].title).toBe('Busy');
    expect(appliedMutations).toContain('acc-w:upsert_event');
    expect(onCalendarUpdated).toHaveBeenCalled();

    // Deleting the rule cleans up the future mirror AND queues remote delete_event on Work
    const ruleCleanup = deleteMirrorRuleWithCleanup(
      { accountsRepo, calendarsRepo, mirrorRepo, outboxRepo },
      rule.id
    );
    expect(ruleCleanup.deleted).toBe(1);
    expect(calendarsRepo.listAllEvents(wCal.id)).toHaveLength(0);
    expect(outboxRepo.listAll().some((m) => m.action === 'delete_event' && m.accountId === work.id)).toBe(true);

    // Re-create rule + mirror, then verify deleting source account cleans up Work mirrors before cascade
    const rule2 = mirrorRepo.upsertRule({
      sourceCalendarId: pCal.id,
      targetCalendarId: wCal.id,
      label: 'Busy',
      enabled: true
    });
    await syncManager.syncAccount(personal.id);
    expect(calendarsRepo.listAllEvents(wCal.id).some((e) => e.mirrorRuleId === rule2.id)).toBe(true);

    deleteAccountWithMirrorCleanup(
      { accountsRepo, calendarsRepo, mirrorRepo, outboxRepo },
      personal.id
    );
    expect(accountsRepo.getAccount(personal.id)).toBeNull();
    expect(calendarsRepo.listAllEvents(wCal.id)).toHaveLength(0);
  });
});
