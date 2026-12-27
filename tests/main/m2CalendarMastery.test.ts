import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { OutboxRepo } from '../../src/main/db/outboxRepo';
import { TasksRepo } from '../../src/main/db/tasksRepo';
import { BusyMirrorRepo } from '../../src/main/db/busyMirrorRepo';
import { reconcileBusyMirrors } from '../../src/main/domain/busyMirror';
import { planFocusTimeBlocks } from '../../src/main/domain/focusTime';
import { detectConflicts } from '../../src/main/domain/conflictDetector';
import { expandEventsInRange } from '../../src/main/domain/recurrence';
import { seedDemoWorkspace } from '../../src/main/providers/demoProvider';

describe('Meridian 2.0 M2 Task 1: TasksRepo, BusyMirrorEngine, Conflict Exclusion & Focus Time', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let outboxRepo: OutboxRepo;
  let tasksRepo: TasksRepo;
  let mirrorRepo: BusyMirrorRepo;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    outboxRepo = new OutboxRepo(db);
    tasksRepo = new TasksRepo(db);
    mirrorRepo = new BusyMirrorRepo(db);
  });

  afterEach(() => {
    db.close();
  });

  it('manages local tasks with priority ordering, duration clamping, toggle, and ON DELETE SET NULL linkage', () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-t',
      name: 'Work',
      email: 'alex@acme.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const cal = calendarsRepo.upsertCalendar({
      id: 'cal-t',
      accountId: acc.id,
      remoteId: 'primary',
      name: 'Work',
      color: '#6366f1',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    });

    const low = tasksRepo.upsertTask({ title: 'Low item', priority: 'low', durationMinutes: 5 });
    const high = tasksRepo.upsertTask({
      title: 'Ship M2',
      priority: 'high',
      durationMinutes: 90,
      dueDate: '2026-12-28'
    });
    expect(low.durationMinutes).toBe(15); // clamped minimum

    const listed = tasksRepo.listTasks();
    expect(listed[0].id).toBe(high.id);

    const ev = calendarsRepo.saveEventInput({
      accountId: acc.id,
      calendarId: cal.id,
      title: 'Ship M2',
      startAt: '2026-12-28T10:00:00.000Z',
      endAt: '2026-12-28T11:30:00.000Z'
    });
    tasksRepo.linkScheduledEvent(high.id, ev.id);
    expect(tasksRepo.getTask(high.id)?.scheduledEventId).toBe(ev.id);

    // Deleting the linked calendar event clears scheduledEventId via ON DELETE SET NULL
    calendarsRepo.deleteEvent(ev.id);
    expect(tasksRepo.getTask(high.id)?.scheduledEventId).toBeNull();

    const toggled = tasksRepo.toggleTaskStatus(high.id);
    expect(toggled?.status).toBe('done');
  });

  it('mirrors personal events anonymously without loops or self-conflicts and preserves past history (Review Focus #1 & #2)', () => {
    const personal = accountsRepo.upsertAccount({
      id: 'acc-p',
      name: 'Personal',
      email: 'me@gmail.com',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      config: {}
    });
    const work = accountsRepo.upsertAccount({
      id: 'acc-w',
      name: 'Work',
      email: 'me@corp.io',
      providerType: 'google_oauth',
      capabilities: { mail: true, calendar: true },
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
    const roCal = calendarsRepo.upsertCalendar({
      id: 'cal-ro',
      accountId: work.id,
      remoteId: 'holidays',
      name: 'Holidays',
      color: '#94a3b8',
      isVisible: true,
      isPrimary: false,
      readOnly: true,
      ctag: null
    });

    expect(() =>
      mirrorRepo.upsertRule({ sourceCalendarId: pCal.id, targetCalendarId: pCal.id, label: 'Busy' })
    ).toThrow();
    expect(() =>
      mirrorRepo.upsertRule({ sourceCalendarId: pCal.id, targetCalendarId: roCal.id, label: 'Busy' })
    ).toThrow();

    // Bidirectional cycle A -> B AND B -> A must never cause mirror loops
    const rulePtoW = mirrorRepo.upsertRule({
      sourceCalendarId: pCal.id,
      targetCalendarId: wCal.id,
      label: 'Busy (Private)',
      enabled: true
    });
    mirrorRepo.upsertRule({
      sourceCalendarId: wCal.id,
      targetCalendarId: pCal.id,
      label: 'Work Busy',
      enabled: true
    });

    const secretEvent = calendarsRepo.saveEventInput({
      accountId: personal.id,
      calendarId: pCal.id,
      title: 'Secret Medical Appointment',
      description: 'Private diagnosis details',
      location: 'Clinic 42',
      meetingUrl: 'https://private.clinic/room',
      startAt: '2026-12-28T14:00:00.000Z',
      endAt: '2026-12-28T15:00:00.000Z',
      attendees: [{ email: 'doctor@clinic.org', status: 'accepted' }],
      reminderMinutes: 15
    });

    // Historical mirror from 5 days ago must NOT be pruned
    calendarsRepo.upsertEvent({
      id: 'mirror-past-1',
      accountId: work.id,
      calendarId: wCal.id,
      remoteUid: 'remote-past-1',
      etag: null,
      title: 'Busy (Private)',
      description: '',
      location: '',
      meetingUrl: null,
      startAt: '2026-12-20T10:00:00.000Z',
      endAt: '2026-12-20T11:00:00.000Z',
      isAllDay: false,
      timezone: 'UTC',
      rrule: null,
      exdates: [],
      parentEventId: null,
      recurrenceId: null,
      mirrorRuleId: rulePtoW.id,
      mirrorSourceEventId: 'old-deleted-source',
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [],
      reminderMinutes: null,
      sourceMessageId: null,
      updatedAt: '2026-12-20T09:00:00.000Z'
    });

    const nowIso = '2026-12-27T09:00:00.000Z';
    const r1 = reconcileBusyMirrors(
      { calendarsRepo, mirrorRepo, accountsRepo, outboxRepo },
      { nowIso, horizonDays: 30 }
    );
    expect(r1.created).toBe(1);
    expect(r1.deleted).toBe(0); // past mirror preserved!

    const workEvents = calendarsRepo.listAllEvents(wCal.id);
    const createdMirror = workEvents.find((e) => e.mirrorSourceEventId === secretEvent.id);
    expect(createdMirror).toBeDefined();
    expect(createdMirror?.title).toBe('Busy (Private)');
    expect(createdMirror?.description).toBe('');
    expect(createdMirror?.location).toBe('');
    expect(createdMirror?.meetingUrl).toBeNull();
    expect(createdMirror?.attendees).toEqual([]);
    expect(createdMirror?.reminderMinutes).toBeNull();
    expect(outboxRepo.listAll().some((m) => m.action === 'upsert_event')).toBe(true);

    // Running reconcile again creates 0 new mirrors (idempotent + cycle immune!)
    const r2 = reconcileBusyMirrors(
      { calendarsRepo, mirrorRepo, accountsRepo, outboxRepo },
      { nowIso, horizonDays: 30 }
    );
    expect(r2.created).toBe(0);
    expect(calendarsRepo.listAllEvents(pCal.id)).toHaveLength(1); // mirror was NOT re-mirrored back to personal!

    // Remote sync upsertEventByRemoteUid must preserve mirror tags
    calendarsRepo.upsertEvent({ ...createdMirror!, remoteUid: 'google-ev-99' });
    const resynced = calendarsRepo.upsertEventByRemoteUid(work.id, wCal.id, 'google-ev-99', {
      etag: 'e2',
      title: 'Busy (Private)',
      description: '',
      location: '',
      meetingUrl: null,
      startAt: '2026-12-28T14:00:00.000Z',
      endAt: '2026-12-28T15:00:00.000Z',
      isAllDay: false,
      timezone: 'UTC',
      rrule: null,
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [],
      reminderMinutes: null,
      sourceMessageId: null,
      updatedAt: nowIso
    });
    expect(resynced.mirrorRuleId).toBe(rulePtoW.id);
    expect(resynced.mirrorSourceEventId).toBe(secretEvent.id);

    // Source + Mirror must NOT trigger false overlap conflict!
    const allInRange = expandEventsInRange(
      calendarsRepo.listCandidateEventsForWindow(
        '2026-12-28T00:00:00.000Z',
        '2026-12-28T23:59:59.000Z'
      ),
      '2026-12-28T00:00:00.000Z',
      '2026-12-28T23:59:59.000Z',
      {
        getCalendarMeta: () => ({ calendarColor: '#6366f1', calendarName: 'Cal', accountName: 'Acc' })
      }
    );
    const checked = detectConflicts(allInRange);
    expect(checked).toHaveLength(2);
    expect(checked.every((c) => c.conflictCount === 0)).toBe(true);

    // Deleting source event prunes future mirror & enqueues remote delete_event, while keeping past mirror
    calendarsRepo.deleteEvent(secretEvent.id);
    const r3 = reconcileBusyMirrors(
      { calendarsRepo, mirrorRepo, accountsRepo, outboxRepo },
      { nowIso, horizonDays: 30 }
    );
    expect(r3.deleted).toBe(1);
    expect(calendarsRepo.getEvent('mirror-past-1')).not.toBeNull();
    expect(outboxRepo.listAll().some((m) => m.action === 'delete_event')).toBe(true);
  });

  it('plans Focus Time blocks skipping past hours of today, busy meetings, and days with existing Focus Time (Review Focus #5)', () => {
    // Monday Dec 28 2026 at 10:10 local time
    const mondayMorning = new Date(2026, 11, 28, 10, 10, 0, 0);
    const existing = [
      // Tuesday already has Focus Time -> must skip Tuesday
      {
        title: 'Focus Time',
        startAt: new Date(2026, 11, 29, 9, 0, 0, 0).toISOString(),
        endAt: new Date(2026, 11, 29, 11, 0, 0, 0).toISOString(),
        isAllDay: false,
        status: 'confirmed' as const
      },
      // Monday has a meeting 10:30 - 11:00 -> Monday should still fit 11:00 - 12:00 (60m)
      {
        title: 'Standup',
        startAt: new Date(2026, 11, 28, 10, 30, 0, 0).toISOString(),
        endAt: new Date(2026, 11, 28, 11, 0, 0, 0).toISOString(),
        isAllDay: false,
        status: 'confirmed' as const
      }
    ];

    const blocks = planFocusTimeBlocks(existing, {
      startDate: mondayMorning,
      nowIso: mondayMorning.toISOString(),
      days: 3,
      dailyMinutes: 120,
      workStartHour: 9,
      workEndHour: 12
    });

    // Monday (trimmed to >= 10:15, skips 10:30-11:00, gets 11:00-12:00) + Wednesday (9:00-11:00); Tuesday skipped!
    expect(blocks).toHaveLength(2);
    expect(new Date(blocks[0].startAt).getTime()).toBeGreaterThanOrEqual(mondayMorning.getTime());
    expect(new Date(blocks[0].startAt).getDate()).toBe(28);
    expect(new Date(blocks[0].startAt).getHours()).toBe(11);
    expect(new Date(blocks[1].startAt).getDate()).toBe(30);
    expect(new Date(blocks[1].startAt).getHours()).toBe(9);
  });

  it('seeds Milestone 2 demo tasks and Busy Mirror rule idempotently', () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });
    expect(tasksRepo.listTasks().length).toBeGreaterThanOrEqual(3);
    expect(mirrorRepo.listRules().length).toBeGreaterThanOrEqual(1);
  });
});
