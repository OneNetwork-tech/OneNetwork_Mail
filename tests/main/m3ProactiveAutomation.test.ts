import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { LabelsRepo } from '../../src/main/db/labelsRepo';
import { ContactsRepo } from '../../src/main/db/contactsRepo';
import { FollowUpsRepo } from '../../src/main/db/followUpsRepo';
import { TasksRepo } from '../../src/main/db/tasksRepo';
import { RulesRepo } from '../../src/main/db/rulesRepo';
import { OooRepo } from '../../src/main/db/oooRepo';
import { evaluateRulesForMessage } from '../../src/main/domain/rulesEngine';
import { buildDailyBriefingData } from '../../src/main/domain/dailyBriefing';
import { parseCommandPaletteAction, parseNaturalSearchQuery } from '../../src/shared/nlParser';
import { seedDemoWorkspace } from '../../src/main/providers/demoProvider';

describe('Meridian 2.0 M3 Task 1: NL Parser, Compound Rules, NL Search, OooRepo & Daily Briefing', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let labelsRepo: LabelsRepo;
  let contactsRepo: ContactsRepo;
  let followUpsRepo: FollowUpsRepo;
  let tasksRepo: TasksRepo;
  let rulesRepo: RulesRepo;
  let oooRepo: OooRepo;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    labelsRepo = new LabelsRepo(db);
    contactsRepo = new ContactsRepo(db);
    followUpsRepo = new FollowUpsRepo(db);
    tasksRepo = new TasksRepo(db);
    rulesRepo = new RulesRepo(db);
    oooRepo = new OooRepo(db);
  });

  afterEach(() => {
    db.close();
  });

  it('parses natural-language search queries and command palette actions deterministically (Review Focus #5)', () => {
    const now = new Date(2026, 11, 28, 9, 0, 0, 0);
    const parsed = parseNaturalSearchQuery(
      'from:"Elena Vance" has:attachment is:unread label:"VIP Clients" last week budget',
      now
    );

    expect(parsed.fromFilter).toBe('Elena Vance');
    expect(parsed.hasAttachment).toBe(true);
    expect(parsed.isUnread).toBe(true);
    expect(parsed.labelName).toBe('VIP Clients');
    expect(parsed.dateFromIso).toBeDefined();
    expect(parsed.dateToIso).toBeDefined();
    expect(parsed.freeText).toBe('budget');
    expect(parsed.activeChips.length).toBeGreaterThanOrEqual(4);

    // Malformed directives never throw and degrade cleanly
    const malformed = parseNaturalSearchQuery('from: label:"" !!!', now);
    expect(malformed.fromFilter).toBeUndefined();
    expect(malformed.labelName).toBeUndefined();

    // Command palette actions
    const taskCmd = parseCommandPaletteAction('add task Review Q1 budget 45m', now);
    expect(taskCmd).toEqual({
      kind: 'create_task',
      title: 'Review Q1 budget',
      durationMinutes: 45
    });

    const evCmd = parseCommandPaletteAction('new event Design Sync tomorrow at 2pm', now);
    expect(evCmd?.kind).toBe('create_event');
    if (evCmd?.kind === 'create_event') {
      expect(evCmd.title).toBe('Design Sync');
      const s = new Date(evCmd.startAt);
      const e = new Date(evCmd.endAt);
      expect(s.getDate()).toBe(29);
      expect(s.getHours()).toBe(14);
      expect((e.getTime() - s.getTime()) / 60_000).toBe(60);
    }

    expect(parseCommandPaletteAction('focus time', now)?.kind).toBe('protect_focus');
    expect(parseCommandPaletteAction('sync mirrors', now)?.kind).toBe('sync_mirrors');
    expect(parseCommandPaletteAction('daily briefing', now)?.kind).toBe('open_briefing');
    expect(parseCommandPaletteAction('search from:elena unread', now)).toEqual({
      kind: 'search',
      query: 'from:elena unread'
    });
  });

  it('evaluates legacy single-condition rules identically and supports compound AND/OR rules with applyLabelId (Review Focus #4)', () => {
    // Legacy single-condition rule persisted directly (conditions_json NULL)
    const legacy = rulesRepo.upsertRule({
      name: 'Newsletters',
      enabled: true,
      matchField: 'from_domain',
      matchValue: 'substack.com',
      actions: { isArchived: true, isRead: true }
    });
    expect(legacy.conditions).toHaveLength(1);
    expect(
      evaluateRulesForMessage(
        { fromEmail: 'writer@substack.com', fromName: 'Writer', subject: 'Issue 1' },
        [legacy]
      )
    ).toEqual({ isArchived: true, isRead: true }); // exact shape preserved, no empty applyLabelIds

    // Compound AND rule: from_domain + has_attachment + not_contains subject + applyLabelId
    const compoundAnd = rulesRepo.upsertRule({
      name: 'Client Invoices',
      enabled: true,
      matchField: 'from_domain',
      matchValue: 'kestrel.design',
      matchMode: 'all',
      conditions: [
        { field: 'from_domain', operator: 'contains', value: 'kestrel.design' },
        { field: 'has_attachment', operator: 'equals', value: 'true' },
        { field: 'subject', operator: 'not_contains', value: 'draft' }
      ],
      actions: { isStarred: true, applyLabelId: 'lbl-fin' }
    });

    // Misses when draft is in subject
    expect(
      evaluateRulesForMessage(
        {
          fromEmail: 'billing@kestrel.design',
          fromName: 'Kestrel',
          subject: 'Draft invoice',
          hasAttachments: true
        },
        [compoundAnd]
      )
    ).toEqual({});

    // Matches when all conditions pass
    expect(
      evaluateRulesForMessage(
        {
          fromEmail: 'billing@kestrel.design',
          fromName: 'Kestrel',
          subject: 'Final invoice #42',
          hasAttachments: true
        },
        [compoundAnd]
      )
    ).toEqual({ isStarred: true, applyLabelIds: ['lbl-fin'] });

    // Compound OR rule
    const compoundOr = rulesRepo.upsertRule({
      name: 'Urgent or Account',
      enabled: true,
      matchField: 'subject',
      matchValue: 'urgent',
      matchMode: 'any',
      conditions: [
        { field: 'subject', operator: 'contains', value: 'urgent' },
        { field: 'account_id', operator: 'equals', value: 'acc-studio' }
      ],
      actions: { isPinned: true }
    });

    expect(
      evaluateRulesForMessage(
        {
          fromEmail: 'someone@other.com',
          fromName: 'Someone',
          subject: 'Hello',
          accountId: 'acc-studio'
        },
        [compoundOr]
      )
    ).toEqual({ isPinned: true });
  });

  it('executes NL filters in MessagesRepo.searchMessages and expands recurring events in CalendarsRepo.searchEvents (Review Focus #5)', async () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });

    // Mail-only filter queries work even with no FTS freeText
    const vipUnread = messagesRepo.searchMessages('is:vip is:unread');
    expect(vipUnread.length).toBeGreaterThanOrEqual(1);
    expect(vipUnread.every((t) => t.isVip && t.unreadCount > 0)).toBe(true);

    const labeled = messagesRepo.searchMessages('label:"VIP Clients"');
    expect(labeled.some((t) => t.threadId === 'demo-thread-3')).toBe(true);

    const withAttachment = messagesRepo.searchMessages('from:marcus has:attachment');
    expect(withAttachment.some((t) => t.threadId === 'demo-thread-1')).toBe(true);

    // Mail-only directives suppress calendar results
    expect(calendarsRepo.searchEvents('is:unread today')).toEqual([]);

    // Date-based calendar search expands recurring events (Engineering Standup is Mon-Fri)
    const monday = new Date(2026, 11, 28, 9, 0, 0, 0);
    // Ensure a recurring weekday event starting 3 days earlier is found for "today" on Monday
    calendarsRepo.upsertEvent({
      id: 'rec-standup-test',
      accountId: 'demo-work',
      calendarId: 'demo-cal-work',
      remoteUid: 'rec-standup-test',
      etag: null,
      title: 'Morning Standup Sync',
      description: '',
      location: '',
      meetingUrl: null,
      startAt: new Date(2026, 11, 21, 9, 30, 0, 0).toISOString(),
      endAt: new Date(2026, 11, 21, 10, 0, 0, 0).toISOString(),
      isAllDay: false,
      timezone: 'UTC',
      rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [],
      reminderMinutes: 10,
      sourceMessageId: null,
      updatedAt: monday.toISOString()
    });
    const todayEvents = calendarsRepo.searchEvents('today', { now: monday });
    const matchedStandup = todayEvents.find((e) => e.title === 'Morning Standup Sync');
    expect(matchedStandup).toBeDefined();
    // Critical #1: recurring date search preserves master baseStartAt/baseEndAt separately from occurrence startAt
    expect(matchedStandup?.baseStartAt).toBe(new Date(2026, 11, 21, 9, 30, 0, 0).toISOString());
    expect(new Date(matchedStandup!.startAt).getDate()).toBe(28);

    // Important #4: Daily Briefing counts ALL unread VIPs (not capped at displayed 6)
    const workInbox = accountsRepo.getFolderByRole('demo-work', 'inbox')!;
    for (let i = 0; i < 8; i += 1) {
      messagesRepo.upsertMessage({
        id: `vip-extra-${i}`,
        accountId: 'demo-work',
        folderId: workInbox.id,
        remoteUid: `vip-${i}`,
        messageIdHeader: `<vip-${i}@northstar.io>`,
        threadId: `vip-thread-extra-${i}`,
        subject: `VIP Update #${i}`,
        fromName: 'Elena Vance',
        fromEmail: 'elena.vance@northstar.io',
        to: [{ email: 'alex@northstar.io' }],
        cc: [],
        bcc: [],
        snippet: 'Important update',
        bodyText: 'Important update',
        bodyHtml: '<p>Important update</p>',
        date: monday.toISOString(),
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
        createdAt: monday.toISOString()
      });
    }
    const briefingManyVips = await buildDailyBriefingData(
      { accountsRepo, messagesRepo, calendarsRepo, followUpsRepo, tasksRepo },
      { nowIso: monday.toISOString(), aiConfig: { provider: 'local' }, enhanceWithAi: false }
    );
    expect(briefingManyVips.vipUnreadThreads).toHaveLength(6);
    expect(briefingManyVips.stats.unreadVipCount).toBeGreaterThanOrEqual(8);
  });

  it('tracks OooRepo session_id across date edits and assembles offline Daily Briefing data', async () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });

    const c1 = oooRepo.upsertConfig({
      accountId: 'demo-work',
      enabled: true,
      startAt: '2026-12-28T00:00:00.000Z',
      endAt: '2026-12-30T23:59:00.000Z',
      subject: 'Away for holidays',
      bodyText: 'Back soon!',
      internalOnly: false
    });
    expect(c1.enabled).toBe(true);
    expect(c1.sessionId).toBeTruthy();

    // Extending endAt while remaining enabled preserves sessionId so sent log isn't reset
    const c2 = oooRepo.upsertConfig({
      accountId: 'demo-work',
      enabled: true,
      startAt: '2026-12-28T00:00:00.000Z',
      endAt: '2026-12-31T23:59:00.000Z',
      subject: 'Away for holidays',
      bodyText: 'Back Jan 1!',
      internalOnly: false
    });
    expect(c2.sessionId).toBe(c1.sessionId);

    // Toggling off then back on generates a brand-new sessionId
    oooRepo.upsertConfig({
      accountId: 'demo-work',
      enabled: false,
      startAt: c2.startAt,
      endAt: c2.endAt,
      subject: c2.subject,
      bodyText: c2.bodyText,
      internalOnly: false
    });
    const c3 = oooRepo.upsertConfig({
      accountId: 'demo-work',
      enabled: true,
      startAt: c2.startAt,
      endAt: c2.endAt,
      subject: c2.subject,
      bodyText: c2.bodyText,
      internalOnly: false
    });
    expect(c3.sessionId).not.toBe(c1.sessionId);

    // Build offline Daily Briefing combining M1 + M2 data
    const briefing = await buildDailyBriefingData(
      { accountsRepo, messagesRepo, calendarsRepo, followUpsRepo, tasksRepo },
      { aiConfig: { provider: 'local' }, enhanceWithAi: false }
    );

    expect(briefing.usedLocalFallback).toBe(true);
    expect(briefing.stats.meetingsToday).toBeGreaterThanOrEqual(2);
    expect(briefing.stats.conflictCount).toBeGreaterThanOrEqual(1);
    expect(briefing.stats.unreadVipCount).toBeGreaterThanOrEqual(1);
    expect(briefing.stats.openTasksCount).toBeGreaterThanOrEqual(3);
    expect(briefing.summary.length).toBeGreaterThan(20);
  });
});
