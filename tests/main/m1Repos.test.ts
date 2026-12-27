import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../../src/main/db/database';
import { runMigrations } from '../../src/main/db/migrations';
import { AccountsRepo } from '../../src/main/db/accountsRepo';
import { MessagesRepo } from '../../src/main/db/messagesRepo';
import { CalendarsRepo } from '../../src/main/db/calendarsRepo';
import { OutboxRepo } from '../../src/main/db/outboxRepo';
import { ScheduledSendRepo } from '../../src/main/db/scheduledSendRepo';
import { SignaturesTemplatesRepo } from '../../src/main/db/signaturesTemplatesRepo';
import { FollowUpsRepo } from '../../src/main/db/followUpsRepo';
import { LabelsRepo } from '../../src/main/db/labelsRepo';
import { ContactsRepo } from '../../src/main/db/contactsRepo';
import { seedDemoWorkspace } from '../../src/main/providers/demoProvider';

describe('Meridian 2.0 M1 Task 1: Signatures, Templates, Follow-Ups, Labels, Contacts & Bulk Triage', () => {
  let db: DatabaseSync;
  let accountsRepo: AccountsRepo;
  let messagesRepo: MessagesRepo;
  let calendarsRepo: CalendarsRepo;
  let outboxRepo: OutboxRepo;
  let scheduledSendRepo: ScheduledSendRepo;
  let sigTplRepo: SignaturesTemplatesRepo;
  let followUpsRepo: FollowUpsRepo;
  let labelsRepo: LabelsRepo;
  let contactsRepo: ContactsRepo;

  beforeEach(() => {
    db = openDatabase(':memory:');
    runMigrations(db);
    accountsRepo = new AccountsRepo(db);
    messagesRepo = new MessagesRepo(db);
    calendarsRepo = new CalendarsRepo(db);
    outboxRepo = new OutboxRepo(db);
    scheduledSendRepo = new ScheduledSendRepo(db);
    sigTplRepo = new SignaturesTemplatesRepo(db);
    followUpsRepo = new FollowUpsRepo(db);
    labelsRepo = new LabelsRepo(db);
    contactsRepo = new ContactsRepo(db);
  });

  afterEach(() => {
    db.close();
  });

  it('enforces single default signature per account and normalizes /slash template shortcuts', () => {
    const acc1 = accountsRepo.upsertAccount({
      id: 'acc-1',
      name: 'Work',
      email: 'alex@acme.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      config: {}
    });
    const acc2 = accountsRepo.upsertAccount({
      id: 'acc-2',
      name: 'Personal',
      email: 'alex@gmail.com',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      config: {}
    });

    const sigA = sigTplRepo.upsertSignature({
      accountId: acc1.id,
      name: 'Formal',
      html: '<p>Best,<br/>Alex</p>',
      isDefault: true
    });
    const sigB = sigTplRepo.upsertSignature({
      accountId: acc1.id,
      name: 'Casual',
      html: '<p>Cheers, Alex</p>',
      isDefault: true
    });
    const sigOther = sigTplRepo.upsertSignature({
      accountId: acc2.id,
      name: 'Personal Sig',
      html: '<p>— Alex</p>',
      isDefault: true
    });

    expect(sigTplRepo.getDefaultSignature(acc1.id)?.id).toBe(sigB.id);
    expect(sigTplRepo.listSignatures(acc1.id).find((s) => s.id === sigA.id)?.isDefault).toBe(false);
    expect(sigTplRepo.getDefaultSignature(acc2.id)?.id).toBe(sigOther.id);

    const tpl = sigTplRepo.upsertTemplate({
      name: 'Follow Up',
      shortcut: ' /Follow-Up ',
      subject: 'Quick check-in',
      bodyHtml: '<p>Just checking in on this.</p>',
      bodyText: 'Just checking in on this.'
    });
    expect(tpl.shortcut).toBe('follow-up');
    expect(() =>
      sigTplRepo.upsertTemplate({
        name: 'Bad',
        shortcut: '///',
        subject: '',
        bodyHtml: '',
        bodyText: 'x'
      })
    ).toThrow();
  });

  it('resurfaces due follow-ups in Unified Inbox without mutating Sent is_read and cancels on reply (Review Focus #3)', () => {
    const acc = accountsRepo.upsertAccount({
      id: 'acc-fu',
      name: 'Work',
      email: 'alex@acme.io',
      providerType: 'demo',
      capabilities: { mail: true, calendar: false },
      color: '#6366f1',
      config: {}
    });
    const inbox = accountsRepo.upsertFolder({
      id: 'f-inbox',
      accountId: acc.id,
      remoteId: 'INBOX',
      name: 'Inbox',
      role: 'inbox',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });
    const sent = accountsRepo.upsertFolder({
      id: 'f-sent',
      accountId: acc.id,
      remoteId: 'SENT',
      name: 'Sent',
      role: 'sent',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });

    // Outgoing sent message with follow-up
    messagesRepo.upsertMessage({
      id: 'msg-sent-1',
      accountId: acc.id,
      folderId: sent.id,
      remoteUid: null,
      messageIdHeader: '<sent-1@meridian.local>',
      threadId: 'thread-sent-1',
      subject: 'Proposal Review',
      fromName: 'Alex',
      fromEmail: 'alex@acme.io',
      to: [{ email: 'elena@northstar.io' }],
      cc: [],
      bcc: [],
      snippet: 'Sending proposal',
      bodyText: 'Sending proposal',
      bodyHtml: '<p>Sending proposal</p>',
      date: '2026-12-20T10:00:00.000Z',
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
      createdAt: '2026-12-20T10:00:00.000Z'
    });

    const fu = followUpsRepo.createFollowUp({
      accountId: acc.id,
      threadId: 'thread-sent-1',
      messageId: 'msg-sent-1',
      subject: 'Proposal Review',
      recipientEmail: 'elena@northstar.io',
      remindAt: '2026-12-22T10:00:00.000Z',
      createdAt: '2026-12-20T10:00:00.000Z'
    });

    // Before due time: not in unified inbox
    expect(messagesRepo.listThreads({ smartView: 'unified_inbox' })).toHaveLength(0);
    expect(messagesRepo.listThreads({ smartView: 'follow_ups' })).toHaveLength(1);

    // At due time: transitions to 'due', resurfaces in unified_inbox, Sent stays is_read = true
    const due = followUpsRepo.processDueFollowUps('2026-12-22T10:01:00.000Z');
    expect(due).toHaveLength(1);
    expect(due[0].id).toBe(fu.id);
    expect(messagesRepo.getMessage('msg-sent-1')?.isRead).toBe(true);

    const unified = messagesRepo.listThreads({ smartView: 'unified_inbox' });
    expect(unified).toHaveLength(1);
    expect(unified[0].threadId).toBe('thread-sent-1');
    expect(unified[0].followUpStatus).toBe('due');

    // Incoming reply on a DIFFERENT provider threadId but matching recipient + Re: subject
    messagesRepo.upsertMessage({
      id: 'msg-reply-1',
      accountId: acc.id,
      folderId: inbox.id,
      remoteUid: 'remote-99',
      messageIdHeader: '<reply-99@northstar.io>',
      threadId: 'provider-conv-99',
      subject: 'Re: Proposal Review',
      fromName: 'Elena',
      fromEmail: 'elena@northstar.io',
      to: [{ email: 'alex@acme.io' }],
      cc: [],
      bcc: [],
      snippet: 'Looks great!',
      bodyText: 'Looks great!',
      bodyHtml: '<p>Looks great!</p>',
      date: '2026-12-22T12:00:00.000Z',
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
      createdAt: '2026-12-22T12:00:00.000Z'
    });

    const reconciled = followUpsRepo.reconcileReplies();
    expect(reconciled).toBe(1);
    expect(followUpsRepo.listFollowUps('due')).toHaveLength(0);
    expect(followUpsRepo.listFollowUps('replied')).toHaveLength(1);
  });

  it('manages custom labels, VIP contacts, merged people directory, bulk flags, and queue/outbox helpers', () => {
    seedDemoWorkspace({ accountsRepo, messagesRepo, calendarsRepo });

    // Demo seed includes M1 data idempotently
    expect(labelsRepo.listLabels().length).toBeGreaterThanOrEqual(2);
    expect(sigTplRepo.listTemplates().length).toBeGreaterThanOrEqual(2);
    expect(sigTplRepo.listSignatures().length).toBeGreaterThanOrEqual(1);
    expect(contactsRepo.listContacts().some((c) => c.isVip)).toBe(true);

    // Custom label CRUD + thread filtering
    const urgent = labelsRepo.upsertLabel({ name: 'Q1 Priority', color: '#f59e0b' });
    const inboxThreads = messagesRepo.listThreads({ smartView: 'unified_inbox' });
    expect(inboxThreads.length).toBeGreaterThanOrEqual(2);
    const targetIds = inboxThreads.slice(0, 2).map((t) => t.threadId);

    labelsRepo.addLabelToThreads(targetIds, urgent.id);
    const labeledThreads = messagesRepo.listThreads({ smartView: 'label', labelId: urgent.id });
    expect(labeledThreads).toHaveLength(2);
    expect(labeledThreads[0].labels?.some((l) => l.id === urgent.id)).toBe(true);

    // Manual contact with 0 synced emails appears in merged people directory + VIP badge
    const manual = contactsRepo.upsertContact({
      name: 'Zara Khan',
      email: 'Zara@Venture.io',
      company: 'Venture Labs',
      phone: '+1-555-0100',
      notes: 'Board advisor',
      isVip: true
    });
    expect(manual.email).toBe('zara@venture.io');
    const people = messagesRepo.listPeople();
    expect(people.some((p) => p.email === 'zara@venture.io' && p.isVip && p.company === 'Venture Labs')).toBe(true);
    expect(inboxThreads.some((t) => t.isVip)).toBe(true);

    // Bulk flag update (Review Focus #5)
    const affected = messagesRepo.bulkUpdateThreadFlags(targetIds, { isStarred: true, isRead: true });
    expect(affected).toHaveLength(2);
    for (const id of targetIds) {
      expect(messagesRepo.getThreadMessages(id).every((m) => m.isStarred && m.isRead)).toBe(true);
    }

    // Queue & Outbox management
    const acc = accountsRepo.listAccounts()[0];
    const sched = scheduledSendRepo.enqueue({
      accountId: acc.id,
      sendAt: '2026-12-28T09:00:00.000Z',
      payload: {
        accountId: acc.id,
        to: [{ email: 'bob@acme.io' }],
        subject: 'Later',
        bodyText: 'Hi',
        bodyHtml: '<p>Hi</p>'
      }
    });
    expect(scheduledSendRepo.listAllVisible()).toHaveLength(1);
    expect(scheduledSendRepo.reschedule(sched.id, '2026-12-29T11:00:00.000Z')).toBe(true);
    expect(scheduledSendRepo.listAllVisible()[0].sendAt).toBe('2026-12-29T11:00:00.000Z');

    // Important #3: failed scheduled sends must be cancellable (for Cancel & Edit in Composer)
    scheduledSendRepo.markFailed(sched.id, 'SMTP 550');
    expect(scheduledSendRepo.cancel(sched.id)).toBe(true);
    expect(scheduledSendRepo.listAllVisible()).toHaveLength(0);

    // Important #7: smartView 'label' without labelId must return empty array, not all messages
    expect(messagesRepo.listThreads({ smartView: 'label' })).toEqual([]);

    const mut = outboxRepo.enqueue({
      accountId: acc.id,
      entityType: 'mail',
      action: 'flag_update',
      payload: { threadId: targetIds[0], isStarred: true },
      nowIso: '2026-12-27T00:00:00.000Z'
    });
    outboxRepo.markFailed(mut.id, 'Network down', '2026-12-27T05:00:00.000Z');
    expect(outboxRepo.listAll()).toHaveLength(1);
    outboxRepo.retryNow(mut.id, '2026-12-27T00:01:00.000Z');
    expect(outboxRepo.listDue('2026-12-27T00:02:00.000Z')).toHaveLength(1);
    outboxRepo.deleteMutation(mut.id);
    expect(outboxRepo.listAll()).toHaveLength(0);
  });
});
