import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations, sanitizeFtsQuery } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { OutboxRepo } from '../../src/main/db/outboxRepo';
import { SettingsRepo } from '../../src/main/db/settingsRepo';

describe('SQLite database, FTS5 search, snooze, and repositories', () => {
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

  it('runs migrations idempotently and manages accounts with decoupled capabilities', () => {
    expect(() => runMigrations(db)).not.toThrow();

    const account = accountsRepo.upsertAccount({
      id: 'acc-1',
      name: 'Work Mail',
      email: 'alex@acme.io',
      providerType: 'imap_smtp',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: { imap: { host: 'imap.acme.io', port: 993, secure: true, username: 'alex@acme.io' } }
    });

    expect(account.capabilities).toEqual({ mail: true, calendar: false });
    expect(accountsRepo.listAccounts()).toHaveLength(1);
  });

  it('safely handles FTS5 search queries with special punctuation without throwing (Review Focus #1)', () => {
    const account = accountsRepo.upsertAccount({
      id: 'acc-work',
      name: 'Work',
      email: 'me@work.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-inbox',
      accountId: account.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 1,
      totalCount: 1,
      syncCursor: null
    });

    messagesRepo.upsertMessage({
      id: 'm-1',
      accountId: account.id,
      folderId: inbox.id,
      remoteUid: '101',
      messageIdHeader: '<m-1@acme.io>',
      threadId: 't-1',
      subject: 'Re: Invoice (2026) "Urgent"',
      fromName: 'Alice Billing',
      fromEmail: 'alice@acme.com',
      to: [{ email: 'me@work.io' }],
      cc: [],
      bcc: [],
      snippet: 'Please approve the Q4 invoice',
      bodyText: 'Please approve the Q4 2026 urgent invoice from alice@acme.com.',
      bodyHtml: '<p>Please approve the Q4 2026 urgent invoice.</p>',
      date: '2026-12-15T10:00:00.000Z',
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
      createdAt: '2026-12-15T10:00:00.000Z'
    });

    const cal = calendarsRepo.upsertCalendar({
      id: 'cal-1',
      accountId: account.id,
      remoteId: 'primary',
      name: 'Work',
      color: '#6366f1',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    });

    calendarsRepo.upsertEvent({
      id: 'ev-1',
      accountId: account.id,
      calendarId: cal.id,
      remoteUid: 'uid-1',
      etag: 'etag-1',
      title: 'Invoice (2026) Review',
      description: 'Review urgent billing items with alice@acme.com',
      location: 'Room A',
      meetingUrl: null,
      startAt: '2026-12-16T14:00:00.000Z',
      endAt: '2026-12-16T15:00:00.000Z',
      isAllDay: false,
      timezone: 'UTC',
      rrule: null,
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [],
      reminderMinutes: 15,
      sourceMessageId: 'm-1',
      updatedAt: '2026-12-16T08:00:00.000Z'
    });

    expect(sanitizeFtsQuery('--- """ () :::')).toBe('');
    expect(messagesRepo.searchMessages('--- """ () :::')).toEqual([]);

    const msgHits = messagesRepo.searchMessages('re: invoice (2026) "urgent');
    expect(msgHits).toHaveLength(1);
    expect(msgHits[0].threadId).toBe('t-1');

    const emailHits = messagesRepo.searchMessages('alice@acme.com');
    expect(emailHits).toHaveLength(1);

    const eventHits = calendarsRepo.searchEvents('invoice (2026)');
    expect(eventHits).toHaveLength(1);
    expect(eventHits[0].id).toBe('ev-1');
  });

  it('snoozes threads out of Unified Inbox and wakes them unread when due', () => {
    const account = accountsRepo.upsertAccount({
      id: 'acc-1',
      name: 'Personal',
      email: 'me@gmail.com',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-1',
      accountId: account.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 1,
      syncCursor: null
    });

    messagesRepo.upsertMessage({
      id: 'm-snooze',
      accountId: account.id,
      folderId: inbox.id,
      remoteUid: null,
      messageIdHeader: null,
      threadId: 't-snooze',
      subject: 'Flight Check-in',
      fromName: 'Airline',
      fromEmail: 'checkin@air.com',
      to: [{ email: 'me@gmail.com' }],
      cc: [],
      bcc: [],
      snippet: 'Check in opens tomorrow',
      bodyText: 'Check in opens tomorrow',
      bodyHtml: '<p>Check in opens tomorrow</p>',
      date: '2026-12-15T10:00:00.000Z',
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
      createdAt: '2026-12-15T10:00:00.000Z'
    });

    messagesRepo.snoozeThread('t-snooze', '2026-12-16T09:00:00.000Z');
    expect(messagesRepo.listThreads({ smartView: 'unified_inbox' })).toHaveLength(0);
    expect(messagesRepo.listThreads({ smartView: 'snoozed' })).toHaveLength(1);

    const woken = messagesRepo.wakeDueSnoozes('2026-12-16T09:05:00.000Z');
    expect(woken).toEqual(['t-snooze']);
    const inboxThreads = messagesRepo.listThreads({ smartView: 'unified_inbox' });
    expect(inboxThreads).toHaveLength(1);
    expect(inboxThreads[0].unreadCount).toBe(1);
    // Original message date must NOT be permanently overwritten on wake
    expect(messagesRepo.getMessage('m-snooze')?.date).toBe('2026-12-15T10:00:00.000Z');
  });

  it('aggregates derived senders with trust flags, outbox queue, and settings', () => {
    const account = accountsRepo.upsertAccount({
      id: 'acc-1',
      name: 'Work',
      email: 'me@work.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-1',
      accountId: account.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 1,
      totalCount: 1,
      syncCursor: null
    });

    messagesRepo.upsertMessage({
      id: 'm-sender',
      accountId: account.id,
      folderId: inbox.id,
      remoteUid: null,
      messageIdHeader: null,
      threadId: 't-sender',
      subject: 'Hello',
      fromName: 'Maya Chen',
      fromEmail: 'maya@studio.dev',
      to: [{ email: 'me@work.io' }],
      cc: [],
      bcc: [],
      snippet: 'Hi there',
      bodyText: 'Hi there',
      bodyHtml: '<p>Hi there</p>',
      date: '2026-12-16T08:00:00.000Z',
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
      createdAt: '2026-12-16T08:00:00.000Z'
    });

    messagesRepo.setSenderTrusted('maya@studio.dev', true);
    const senders = messagesRepo.listDerivedSenders('maya');
    expect(senders).toHaveLength(1);
    expect(senders[0].isTrusted).toBe(true);
    expect(senders[0].messageCount).toBe(1);

    const mut = outboxRepo.enqueue({
      accountId: account.id,
      entityType: 'mail',
      action: 'flag_update',
      payload: { threadId: 't-sender', isRead: true }
    });
    expect(outboxRepo.listDue('2099-01-01T00:00:00.000Z')).toHaveLength(1);
    outboxRepo.markSucceeded(mut.id);
    expect(outboxRepo.listDue('2099-01-01T00:00:00.000Z')).toHaveLength(0);

    const updated = settingsRepo.updateSettings({ theme: 'light', syncWindowDays: 90 });
    expect(updated.theme).toBe('light');
    expect(updated.syncWindowDays).toBe(90);
    expect(updated.closeToTray).toBe(true);
  });
});
