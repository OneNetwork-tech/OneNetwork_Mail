import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations, sanitizeFtsQuery } from '../../src/main/db/migrations';
import { AccountsRepo, redactAccountForIpc } from '../../src/main/db/accountsRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { RulesRepo } from '../../src/main/db/rulesRepo';
import { ScheduledSendRepo } from '../../src/main/db/scheduledSendRepo';
import { expandEventsInRange } from '../../src/main/domain/recurrence';
import { findFreeSlots, formatFreeSlotsText } from '../../src/main/domain/freeSlots';
import { evaluateRulesForMessage } from '../../src/main/domain/rulesEngine';
import {
  draftReplyAssistant,
  generateMeetingBrief,
  summarizeThreadAssistant
} from '../../src/main/domain/aiAssistant';
import type { CalendarEvent, MailRule } from '../../src/shared/types';

describe('Meridian v2 Task 1: Schema, Security Hardening, Recurrence EXDATE, Free Slots, Rules & AI', () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
  });

  afterEach(() => {
    db.close();
  });

  it('fixes FTS5 mixed-punctuation queries and preserves literal words like "near"', () => {
    expect(sanitizeFtsQuery('hello ???')).toBe('"hello"*');
    expect(sanitizeFtsQuery('coffee near station')).toContain('"near"*');
    expect(sanitizeFtsQuery('!!! ??? ...')).toBe('');
  });

  it('strips credentialRef when redacting accounts for IPC (Review Focus #5)', () => {
    const accountsRepo = new AccountsRepo(db);
    const saved = accountsRepo.upsertAccount({
      name: 'Secret Mail',
      email: 'me@secret.io',
      providerType: 'imap_smtp',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {},
      credentialRef: 'ENCRYPTED_BLOB_BASE64_XYZ'
    });
    const safe = redactAccountForIpc(saved);
    expect(safe.credentialRef).toBeNull();
    expect(saved.credentialRef).toBe('ENCRYPTED_BLOB_BASE64_XYZ');
  });

  it('skips EXDATE occurrences cleanly in recurring event expansion (Review Focus #2)', () => {
    const master: CalendarEvent = {
      id: 'ev-standup',
      accountId: 'acc-1',
      calendarId: 'cal-1',
      remoteUid: 'standup@acme',
      etag: null,
      title: 'Daily Standup',
      description: '',
      location: '',
      meetingUrl: null,
      startAt: '2026-12-14T09:00:00.000Z',
      endAt: '2026-12-14T09:30:00.000Z',
      isAllDay: false,
      timezone: 'UTC',
      rrule: 'FREQ=DAILY;COUNT=4',
      exdates: ['2026-12-15T09:00:00.000Z'],
      parentEventId: null,
      recurrenceId: null,
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [],
      reminderMinutes: 10,
      sourceMessageId: null,
      updatedAt: '2026-12-14T00:00:00.000Z'
    };

    const meta = {
      getCalendarMeta: () => ({
        calendarColor: '#6366f1',
        calendarName: 'Work',
        accountName: 'Work'
      })
    };

    const expanded = expandEventsInRange(
      [master],
      '2026-12-14T00:00:00.000Z',
      '2026-12-18T23:59:59.000Z',
      meta
    );
    expect(expanded).toHaveLength(3);
    expect(expanded.map((o) => o.startAt)).not.toContain('2026-12-15T09:00:00.000Z');
  });

  it('computes cross-account free slots inside working hours and formats clean copyable text', () => {
    const dayStart = new Date(2026, 11, 17, 0, 0, 0, 0);
    const busy = [
      {
        startAt: new Date(2026, 11, 17, 9, 0, 0, 0).toISOString(),
        endAt: new Date(2026, 11, 17, 10, 30, 0, 0).toISOString(),
        isAllDay: false,
        status: 'confirmed' as const
      },
      {
        startAt: new Date(2026, 11, 17, 12, 0, 0, 0).toISOString(),
        endAt: new Date(2026, 11, 17, 15, 0, 0, 0).toISOString(),
        isAllDay: false,
        status: 'confirmed' as const
      }
    ];

    const slots = findFreeSlots(busy, {
      startDate: dayStart,
      days: 1,
      workStartHour: 9,
      workEndHour: 17,
      minDurationMinutes: 60
    });

    expect(slots).toHaveLength(2);
    expect(new Date(slots[0].startAt).getHours()).toBe(10);
    expect(new Date(slots[0].startAt).getMinutes()).toBe(30);
    expect(new Date(slots[0].endAt).getHours()).toBe(12);
    expect(new Date(slots[1].startAt).getHours()).toBe(15);
    expect(new Date(slots[1].endAt).getHours()).toBe(17);

    const text = formatFreeSlotsText(slots);
    expect(text).toContain('Dec 17');
  });

  it('evaluates inbox rules safely and ignores empty patterns (Review Focus #3)', () => {
    const rulesRepo = new RulesRepo(db);
    const saved = rulesRepo.upsertRule({
      name: 'Auto-archive Stripe receipts',
      enabled: true,
      matchField: 'from_email',
      matchValue: '@stripe.com',
      actions: { isArchived: true, isRead: true, isFocused: false }
    });
    expect(rulesRepo.listRules()).toHaveLength(1);

    const emptyRule: MailRule = {
      id: 'bad-empty',
      name: 'Broken empty rule',
      enabled: true,
      matchField: 'subject',
      matchValue: '   ',
      actions: { isTrashed: true },
      createdAt: new Date().toISOString()
    };

    const patch = evaluateRulesForMessage(
      {
        fromEmail: 'notifications@stripe.com',
        fromName: 'Stripe',
        subject: 'Invoice Paid'
      },
      [saved, emptyRule]
    );

    expect(patch).toEqual({ isArchived: true, isRead: true, isFocused: false });
    expect(patch.isTrashed).toBeUndefined();

    // Critical #7: from_domain '@' must NOT match empty-domain addresses
    const atOnlyRule: MailRule = {
      id: 'at-only',
      name: 'At only',
      enabled: true,
      matchField: 'from_domain',
      matchValue: '@',
      actions: { isTrashed: true },
      createdAt: new Date().toISOString()
    };
    const emptyDomainPatch = evaluateRulesForMessage(
      { fromEmail: 'localuser', fromName: 'Local', subject: 'Hello' },
      [atOnlyRule]
    );
    expect(emptyDomainPatch.isTrashed).toBeUndefined();
  });

  it('preserves master exdates_json when editing series or re-syncing by remoteUid (Critical #2)', () => {
    const accountsRepo = new AccountsRepo(db);
    const acc = accountsRepo.upsertAccount({
      name: 'Work',
      email: 'alex@acme.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const calendarsRepo = new CalendarsRepo(db);
    const cal = calendarsRepo.upsertCalendar({
      id: 'cal-ex',
      accountId: acc.id,
      remoteId: 'primary',
      name: 'Work',
      color: '#6366f1',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    });

    const master = calendarsRepo.saveEventInput({
      accountId: acc.id,
      calendarId: cal.id,
      title: 'Standup',
      startAt: '2026-12-14T09:00:00.000Z',
      endAt: '2026-12-14T09:30:00.000Z',
      rrule: 'FREQ=DAILY'
    });
    calendarsRepo.addExdate(master.id, '2026-12-15T09:00:00.000Z');

    // Editing series title must preserve exdates
    const edited = calendarsRepo.saveEventInput({
      id: master.id,
      accountId: acc.id,
      calendarId: cal.id,
      title: 'Standup Renamed',
      startAt: '2026-12-14T09:00:00.000Z',
      endAt: '2026-12-14T09:30:00.000Z',
      rrule: 'FREQ=DAILY'
    });
    expect(edited.exdates).toContain('2026-12-15T09:00:00.000Z');

    // Provider re-sync by remoteUid must also preserve local exdates
    const resynced = calendarsRepo.upsertEventByRemoteUid(acc.id, cal.id, edited.remoteUid!, {
      etag: 'etag-2',
      title: 'Standup Renamed',
      description: '',
      location: '',
      meetingUrl: null,
      startAt: '2026-12-14T09:00:00.000Z',
      endAt: '2026-12-14T09:30:00.000Z',
      isAllDay: false,
      timezone: 'UTC',
      rrule: 'FREQ=DAILY',
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [],
      reminderMinutes: 10,
      sourceMessageId: null,
      updatedAt: new Date().toISOString()
    });
    expect(resynced.exdates).toContain('2026-12-15T09:00:00.000Z');
  });

  it('persists and cancels scheduled/undo sends cleanly in ScheduledSendRepo (Review Focus #1)', () => {
    const accountsRepo = new AccountsRepo(db);
    const acc = accountsRepo.upsertAccount({
      name: 'Work',
      email: 'alex@acme.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });

    const schedRepo = new ScheduledSendRepo(db);
    const queued = schedRepo.enqueue({
      accountId: acc.id,
      sendAt: '2026-12-16T10:00:10.000Z',
      payload: {
        accountId: acc.id,
        to: [{ email: 'bob@acme.io' }],
        subject: 'Undo Test',
        bodyText: 'Hello',
        bodyHtml: '<p>Hello</p>'
      }
    });

    expect(schedRepo.listDue('2026-12-16T10:00:05.000Z')).toHaveLength(0);
    expect(schedRepo.cancel(queued.id)).toBe(true);
    expect(schedRepo.listDue('2026-12-16T10:01:00.000Z')).toHaveLength(0);
  });

  it('generates offline AI summaries/replies/briefs and degrades cleanly on API failure (Review Focus #4)', async () => {
    const failingFetch = vi.fn(async () => new Response('Server error', { status: 500 }));
    const summary = await summarizeThreadAssistant(
      {
        subject: 'Q4 Infra Migration',
        messages: [
          {
            fromName: 'Marcus',
            fromEmail: 'marcus@acme.io',
            date: '2026-12-16T08:00:00Z',
            bodyText: 'We reduced monthly spend by 28%. Please approve the rollout checklist before Friday.'
          }
        ]
      },
      { provider: 'openai', apiKey: 'sk-test', model: 'gpt-4o-mini' },
      failingFetch as unknown as typeof fetch
    );

    expect(summary.usedLocalFallback).toBe(true);
    expect(summary.summary).toContain('28%');
    expect(summary.actionItems.length).toBeGreaterThan(0);

    const draft = await draftReplyAssistant(
      {
        subject: 'Q4 Infra Migration',
        fromName: 'Marcus',
        latestBodyText: 'Can we review the checklist on Thursday?',
        tone: 'concise'
      },
      { provider: 'local' }
    );
    expect(draft.bodyText).toContain('Marcus');

    const brief = await generateMeetingBrief(
      {
        eventTitle: 'Kestrel Retainer Call',
        attendees: ['priya@kestrel.design'],
        recentEmails: [
          {
            subject: 'Brand System Retainer',
            fromName: 'Priya Nair',
            date: '2026-12-16T07:50:00Z',
            snippet: 'Loved the design deck! Looking to confirm timeline and scope.'
          }
        ]
      },
      { provider: 'local' }
    );
    expect(brief.summary).toContain('Kestrel Retainer Call');
    expect(brief.highlights[0]).toContain('Brand System Retainer');
  });
});
