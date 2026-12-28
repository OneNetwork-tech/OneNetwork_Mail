import { vi } from 'vitest';
import type { MeridianApi } from '../../src/shared/ipc';
import type {
  Account,
  AppSettings,
  BusyMirrorRule,
  Calendar,
  DailyBriefingData,
  EmailSignature,
  EmailTemplate,
  ExpandedEventOccurrence,
  Folder,
  FollowUp,
  Label,
  OutOfOfficeConfig,
  OutboxMutation,
  PersonSummary,
  SanitizedMessage,
  ScheduledSend,
  SenderSummary,
  TaskItem,
  ThreadSummary
} from '../../src/shared/types';

export const SAMPLE_ACCOUNTS: Account[] = [
  {
    id: 'acc-work',
    name: 'Northstar Work',
    email: 'alex@northstar.io',
    providerType: 'demo',
    capabilities: { mail: true, calendar: true },
    color: '#6366f1',
    avatarInitials: 'NW',
    config: {},
    credentialRef: null,
    syncEnabled: true,
    lastSyncedAt: '2026-12-16T09:00:00.000Z',
    lastError: null,
    createdAt: '2026-12-16T08:00:00.000Z'
  },
  {
    id: 'acc-personal',
    name: 'Personal Gmail',
    email: 'alex.rivera@gmail.com',
    providerType: 'demo',
    capabilities: { mail: true, calendar: true },
    color: '#10b981',
    avatarInitials: 'AR',
    config: {},
    credentialRef: null,
    syncEnabled: true,
    lastSyncedAt: '2026-12-16T09:00:00.000Z',
    lastError: null,
    createdAt: '2026-12-16T08:00:00.000Z'
  }
];

export const SAMPLE_FOLDERS: Folder[] = [
  { id: 'f-w-in', accountId: 'acc-work', remoteId: 'INBOX', name: 'Inbox', role: 'inbox', unreadCount: 2, totalCount: 3, syncCursor: null },
  { id: 'f-p-in', accountId: 'acc-personal', remoteId: 'INBOX', name: 'Inbox', role: 'inbox', unreadCount: 1, totalCount: 2, syncCursor: null }
];

export const SAMPLE_THREADS: ThreadSummary[] = [
  {
    threadId: 't-1',
    accountId: 'acc-work',
    accountColor: '#6366f1',
    accountEmail: 'alex@northstar.io',
    subject: 'Q1 Roadmap Kickoff Invite',
    snippet: 'Please RSVP for tomorrow at 2 PM.',
    latestDate: '2026-12-16T09:00:00.000Z',
    participants: [{ name: 'Elena Vance', email: 'elena@northstar.io' }],
    messageCount: 1,
    unreadCount: 1,
    isStarred: false,
    isPinned: true,
    isFocused: true,
    isArchived: false,
    isTrashed: false,
    isDraft: false,
    snoozedUntil: null,
    hasAttachments: false,
    hasInvite: true,
    latestMessageId: 'm-1',
    isVip: true,
    labels: [{ id: 'lbl-vip', name: 'VIP Clients', color: '#f59e0b', createdAt: '2026-12-16T08:00:00.000Z' }],
    followUpId: 'fu-1',
    followUpStatus: 'due',
    followUpRemindAt: '2026-12-16T08:00:00.000Z'
  },
  {
    threadId: 't-2',
    accountId: 'acc-personal',
    accountColor: '#10b981',
    accountEmail: 'alex.rivera@gmail.com',
    subject: 'Systems Weekly Newsletter',
    snippet: 'SQLite WAL and Electron performance.',
    latestDate: '2026-12-15T14:00:00.000Z',
    participants: [{ name: 'Systems Weekly', email: 'news@systemsweekly.dev' }],
    messageCount: 1,
    unreadCount: 0,
    isStarred: false,
    isPinned: false,
    isFocused: false,
    isArchived: false,
    isTrashed: false,
    isDraft: false,
    snoozedUntil: null,
    hasAttachments: false,
    hasInvite: false,
    latestMessageId: 'm-2'
  }
];

export const SAMPLE_MESSAGES_BY_THREAD: Record<string, SanitizedMessage[]> = {
  't-1': [
    {
      id: 'm-1',
      accountId: 'acc-work',
      folderId: 'f-w-in',
      remoteUid: '101',
      messageIdHeader: '<m-1@northstar.io>',
      threadId: 't-1',
      subject: 'Q1 Roadmap Kickoff Invite',
      fromName: 'Elena Vance',
      fromEmail: 'elena@northstar.io',
      to: [{ name: 'Alex', email: 'alex@northstar.io' }],
      cc: [],
      bcc: [],
      snippet: 'Please RSVP for tomorrow at 2 PM.',
      bodyText: 'Please RSVP for tomorrow at 2 PM.',
      bodyHtml: '<p>Please RSVP for tomorrow at 2 PM.</p>',
      sanitizedHtml: '<p>Please RSVP for tomorrow at 2 PM.</p>',
      blockedRemoteCount: 1,
      senderTrusted: false,
      attachments: [],
      date: '2026-12-16T09:00:00.000Z',
      isRead: false,
      isStarred: false,
      isPinned: true,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: false,
      icsPayload:
        'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:road-1@northstar.io\r\nDTSTART:20261217T140000Z\r\nDTEND:20261217T150000Z\r\nSUMMARY:Q1 Roadmap Kickoff\r\nEND:VEVENT\r\nEND:VCALENDAR',
      icsRsvpStatus: 'needs_action',
      createdAt: '2026-12-16T09:00:00.000Z'
    }
  ],
  't-2': [
    {
      id: 'm-2',
      accountId: 'acc-personal',
      folderId: 'f-p-in',
      remoteUid: '201',
      messageIdHeader: '<m-2@systemsweekly.dev>',
      threadId: 't-2',
      subject: 'Systems Weekly Newsletter',
      fromName: 'Systems Weekly',
      fromEmail: 'news@systemsweekly.dev',
      to: [{ email: 'alex.rivera@gmail.com' }],
      cc: [],
      bcc: [],
      snippet: 'SQLite WAL and Electron performance.',
      bodyText: 'SQLite WAL and Electron performance.',
      bodyHtml: '<p>SQLite WAL and Electron performance.</p>',
      sanitizedHtml: '<p>SQLite WAL and Electron performance.</p>',
      blockedRemoteCount: 2,
      senderTrusted: false,
      attachments: [],
      date: '2026-12-15T14:00:00.000Z',
      isRead: true,
      isStarred: false,
      isPinned: false,
      isFocused: false,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: false,
      icsPayload: null,
      icsRsvpStatus: null,
      listUnsubscribeUrl: 'https://news.systemsweekly.dev/unsub',
      listUnsubscribePost: true,
      createdAt: '2026-12-15T14:00:00.000Z'
    }
  ]
};

export const SAMPLE_CALENDARS: Calendar[] = [
  { id: 'cal-work', accountId: 'acc-work', remoteId: 'primary', name: 'Northstar Work', color: '#6366f1', isVisible: true, isPrimary: true, readOnly: false, ctag: null },
  { id: 'cal-personal', accountId: 'acc-personal', remoteId: 'primary', name: 'Personal', color: '#10b981', isVisible: true, isPrimary: true, readOnly: false, ctag: null }
];

export const SAMPLE_EVENTS: ExpandedEventOccurrence[] = [
  {
    occurrenceId: 'ev-1',
    eventId: 'ev-1',
    accountId: 'acc-work',
    calendarId: 'cal-work',
    calendarColor: '#6366f1',
    calendarName: 'Northstar Work',
    accountName: 'Northstar Work',
    title: 'Architecture Review',
    description: 'Review sync engine',
    location: 'Room A',
    meetingUrl: 'https://zoom.us/j/123',
    startAt: new Date(new Date().setHours(11, 0, 0, 0)).toISOString(),
    endAt: new Date(new Date().setHours(12, 0, 0, 0)).toISOString(),
    isAllDay: false,
    isRecurring: false,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [],
    reminderMinutes: 15,
    sourceMessageId: null,
    conflictCount: 1,
    conflictingEventIds: ['ev-2']
  },
  {
    occurrenceId: 'ev-2',
    eventId: 'ev-2',
    accountId: 'acc-personal',
    calendarId: 'cal-personal',
    calendarColor: '#10b981',
    calendarName: 'Personal',
    accountName: 'Personal Gmail',
    title: 'Dentist Visit',
    description: 'Downtown Dental',
    location: 'Market St',
    meetingUrl: null,
    startAt: new Date(new Date().setHours(11, 30, 0, 0)).toISOString(),
    endAt: new Date(new Date().setHours(12, 30, 0, 0)).toISOString(),
    isAllDay: false,
    isRecurring: false,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [],
    reminderMinutes: 15,
    sourceMessageId: null,
    conflictCount: 1,
    conflictingEventIds: ['ev-1']
  }
];

export const DEFAULT_TEST_SETTINGS: AppSettings = {
  theme: 'dark',
  density: 'comfortable',
  syncIntervalMinutes: 5,
  syncWindowDays: 60,
  syncMaxMessagesPerFolder: 200,
  closeToTray: true,
  blockRemoteImagesByDefault: true,
  googleClientId: '',
  googleClientSecretConfigured: false,
  microsoftClientId: '',
  microsoftTenant: 'common',
  startWithWindows: false,
  undoSendSeconds: 10,
  aiProvider: 'local',
  aiModel: 'gemini-2.5-flash',
  aiBaseUrl: '',
  aiApiKeyConfigured: false,
  secondaryTimezone: '',
  focusTimeCalendarId: '',
  focusTimeDailyMinutes: 120,
  focusTimeStartHour: 9,
  focusTimeEndHour: 12,
  openBriefingOnStartup: false,
  appLockEnabled: false,
  appLockIdleMinutes: 15,
  updateFeedUrl: ''
};

export const SAMPLE_TASKS: TaskItem[] = [
  {
    id: 'task-1',
    title: 'Finalize Q1 launch checklist',
    notes: 'Confirm sign-off with Elena',
    dueDate: '2026-12-28',
    priority: 'high',
    status: 'todo',
    durationMinutes: 45,
    sourceMessageId: 'm-1',
    scheduledEventId: null,
    createdAt: '2026-12-27T08:00:00.000Z',
    updatedAt: '2026-12-27T08:00:00.000Z'
  },
  {
    id: 'task-2',
    title: 'Book flight check-in',
    notes: '',
    dueDate: null,
    priority: 'low',
    status: 'done',
    durationMinutes: 15,
    sourceMessageId: null,
    scheduledEventId: null,
    createdAt: '2026-12-26T08:00:00.000Z',
    updatedAt: '2026-12-26T09:00:00.000Z'
  }
];

export const SAMPLE_MIRROR_RULES: BusyMirrorRule[] = [
  {
    id: 'rule-m-1',
    sourceCalendarId: 'cal-personal',
    targetCalendarId: 'cal-work',
    label: 'Busy',
    enabled: true,
    createdAt: '2026-12-27T08:00:00.000Z'
  }
];

export const SAMPLE_LABELS: Label[] = [
  { id: 'lbl-vip', name: 'VIP Clients', color: '#f59e0b', threadCount: 1, createdAt: '2026-12-16T08:00:00.000Z' },
  { id: 'lbl-fin', name: 'Finance', color: '#10b981', threadCount: 0, createdAt: '2026-12-16T08:00:00.000Z' }
];

export const SAMPLE_SIGNATURES: EmailSignature[] = [
  {
    id: 'sig-work',
    accountId: 'acc-work',
    name: 'Northstar Default',
    html: '<p><strong>Alex Rivera</strong><br/>Northstar</p>',
    isDefault: true,
    updatedAt: '2026-12-16T08:00:00.000Z'
  },
  {
    id: 'sig-personal',
    accountId: 'acc-personal',
    name: 'Personal Sig',
    html: '<p>Best,<br/>Alex R.</p>',
    isDefault: true,
    updatedAt: '2026-12-16T08:00:00.000Z'
  }
];

export const SAMPLE_TEMPLATES: EmailTemplate[] = [
  {
    id: 'tpl-followup',
    name: 'Friendly Follow-Up',
    shortcut: 'followup',
    subject: 'Quick follow-up',
    bodyText: 'Just floating this back to the top of your inbox.',
    bodyHtml: '<p>Just floating this back to the top of your inbox.</p>',
    updatedAt: '2026-12-16T08:00:00.000Z'
  }
];

export const SAMPLE_FOLLOWUPS: FollowUp[] = [
  {
    id: 'fu-1',
    accountId: 'acc-work',
    threadId: 't-1',
    messageId: 'm-1',
    subject: 'Q1 Roadmap Kickoff Invite',
    recipientEmail: 'elena@northstar.io',
    remindAt: '2026-12-16T08:00:00.000Z',
    status: 'due',
    createdAt: '2026-12-14T08:00:00.000Z'
  }
];

export const SAMPLE_SCHEDULED: ScheduledSend[] = [
  {
    id: 'sched-queued-1',
    accountId: 'acc-work',
    sendAt: '2026-12-28T09:00:00.000Z',
    status: 'pending',
    payload: {
      accountId: 'acc-work',
      to: [{ email: 'elena@northstar.io' }],
      subject: 'Board Update Draft',
      bodyText: 'See attached numbers.',
      bodyHtml: '<p>See attached numbers.</p>'
    },
    lastError: null,
    createdAt: '2026-12-27T01:00:00.000Z'
  }
];

export const SAMPLE_OUTBOX: OutboxMutation[] = [
  {
    id: 'out-1',
    accountId: 'acc-work',
    entityType: 'mail',
    action: 'flag_update',
    payload: { threadId: 't-1', isStarred: true },
    attempts: 2,
    lastError: 'Temporary network timeout',
    nextRetryAt: '2026-12-27T02:00:00.000Z',
    createdAt: '2026-12-27T01:00:00.000Z'
  }
];

export const SAMPLE_PEOPLE: PersonSummary[] = [
  {
    email: 'elena@northstar.io',
    name: 'Elena Vance',
    messageCount: 4,
    lastInteractionAt: '2026-12-16T09:00:00.000Z',
    accountIds: ['acc-work'],
    isTrusted: false,
    contactId: 'c-elena',
    company: 'Northstar',
    phone: '+1-415-555-0192',
    notes: 'VP Product',
    isVip: true
  },
  {
    email: 'news@systemsweekly.dev',
    name: 'Systems Weekly',
    messageCount: 1,
    lastInteractionAt: '2026-12-15T14:00:00.000Z',
    accountIds: ['acc-personal'],
    isTrusted: false,
    contactId: null,
    company: '',
    phone: '',
    notes: '',
    isVip: false
  }
];

export const SAMPLE_SENDERS: SenderSummary[] = [
  {
    email: 'elena@northstar.io',
    name: 'Elena Vance',
    messageCount: 4,
    lastInteractionAt: '2026-12-16T09:00:00.000Z',
    accountIds: ['acc-work'],
    isTrusted: false
  }
];

export const SAMPLE_BRIEFING: DailyBriefingData = {
  generatedAt: '2026-12-27T08:00:00.000Z',
  greeting: 'Good morning',
  summary: 'You have 2 meetings today including 1 overlap. Focus items: 1 unread VIP email, 1 due follow-up, 1 open task.',
  usedLocalFallback: true,
  stats: {
    meetingsToday: 2,
    conflictCount: 1,
    unreadVipCount: 1,
    dueFollowUpCount: 1,
    openTasksCount: 1,
    highPriorityTasksCount: 1
  },
  meetings: SAMPLE_EVENTS,
  vipUnreadThreads: [SAMPLE_THREADS[0]],
  dueFollowUps: SAMPLE_FOLLOWUPS,
  priorityTasks: [SAMPLE_TASKS[0]]
};

export const SAMPLE_OOO_CONFIGS: OutOfOfficeConfig[] = [];

export function installMockMeridian(overrides?: Partial<MeridianApi>): MeridianApi {
  let mockAppLocked: boolean | null = null;
  const api: MeridianApi = {
    platform: 'win32',
    listAccounts: vi.fn(async () => SAMPLE_ACCOUNTS),
    saveAccount: vi.fn(async (input) => ({
      ...SAMPLE_ACCOUNTS[0],
      id: input.id ?? 'acc-new',
      name: input.name,
      email: input.email,
      providerType: input.providerType,
      capabilities: input.capabilities,
      color: input.color,
      config: input.config
    })),
    deleteAccount: vi.fn(async () => {}),
    testAccountConnection: vi.fn(async () => ({ ok: true, mailOk: true, calendarOk: true })),
    startOAuthLogin: vi.fn(async () => SAMPLE_ACCOUNTS[0]),
    listFolders: vi.fn(async () => SAMPLE_FOLDERS),

    listThreads: vi.fn(async (query) => {
      let rows = [...SAMPLE_THREADS];
      if (query.accountIds && query.accountIds.length > 0) {
        rows = rows.filter((t) => query.accountIds!.includes(t.accountId));
      }
      if (query.filterMode === 'focused') rows = rows.filter((t) => t.isFocused);
      if (query.filterMode === 'other') rows = rows.filter((t) => !t.isFocused);
      if (query.filterMode === 'unread') rows = rows.filter((t) => t.unreadCount > 0);
      return rows;
    }),
    getThread: vi.fn(async (threadId, opts) => {
      const msgs = SAMPLE_MESSAGES_BY_THREAD[threadId] ?? [];
      if (opts?.allowRemoteImages) {
        return msgs.map((m) => ({ ...m, blockedRemoteCount: 0 }));
      }
      return msgs;
    }),
    updateThreadFlags: vi.fn(async () => {}),
    bulkUpdateThreadFlags: vi.fn(async (ids) => ({ affected: ids.length })),
    snoozeThread: vi.fn(async () => {}),
    sendMail: vi.fn(async () => ({ messageId: 'sent-1' })),
    scheduleSend: vi.fn(async (input, sendAtIso) => ({
      id: 'sched-1',
      accountId: input.accountId,
      sendAt: sendAtIso,
      status: 'pending' as const,
      payload: input,
      lastError: null,
      createdAt: new Date().toISOString()
    })),
    cancelScheduledSend: vi.fn(async () => ({ cancelled: true })),
    listScheduledSends: vi.fn(async () => SAMPLE_SCHEDULED),
    rescheduleScheduledSend: vi.fn(async () => ({ updated: true })),
    sendScheduledNow: vi.fn(async () => ({ sent: true })),
    listOutboxMutations: vi.fn(async () => SAMPLE_OUTBOX),
    retryOutboxMutation: vi.fn(async () => {}),
    discardOutboxMutation: vi.fn(async () => {}),
    listSignatures: vi.fn(async () => SAMPLE_SIGNATURES),
    saveSignature: vi.fn(async (input) => ({
      id: input.id ?? 'sig-new',
      accountId: input.accountId,
      name: input.name,
      html: input.html,
      isDefault: Boolean(input.isDefault),
      updatedAt: new Date().toISOString()
    })),
    deleteSignature: vi.fn(async () => {}),
    listTemplates: vi.fn(async () => SAMPLE_TEMPLATES),
    saveTemplate: vi.fn(async (input) => ({
      id: input.id ?? 'tpl-new',
      name: input.name,
      shortcut: input.shortcut.replace(/^\/+/, '').toLowerCase(),
      subject: input.subject ?? '',
      bodyHtml: input.bodyHtml,
      bodyText: input.bodyText,
      updatedAt: new Date().toISOString()
    })),
    deleteTemplate: vi.fn(async () => {}),
    listFollowUps: vi.fn(async () => SAMPLE_FOLLOWUPS),
    dismissFollowUp: vi.fn(async () => {}),
    snoozeFollowUp: vi.fn(async () => {}),
    listLabels: vi.fn(async () => SAMPLE_LABELS),
    saveLabel: vi.fn(async (input) => ({
      id: input.id ?? 'lbl-new',
      name: input.name,
      color: input.color,
      threadCount: 0,
      createdAt: new Date().toISOString()
    })),
    deleteLabel: vi.fn(async () => {}),
    getThreadLabels: vi.fn(
      async (threadId) => SAMPLE_THREADS.find((t) => t.threadId === threadId)?.labels ?? []
    ),
    setThreadLabels: vi.fn(async () => {}),
    addLabelToThreads: vi.fn(async () => {}),
    removeLabelFromThreads: vi.fn(async () => {}),
    listPeople: vi.fn(async () => SAMPLE_PEOPLE),
    saveContact: vi.fn(async (input) => ({
      id: input.id ?? 'c-new',
      email: input.email.toLowerCase(),
      name: input.name,
      company: input.company ?? '',
      phone: input.phone ?? '',
      notes: input.notes ?? '',
      isVip: Boolean(input.isVip),
      updatedAt: new Date().toISOString()
    })),
    deleteContact: vi.fn(async () => {}),
    toggleVip: vi.fn(async (email, isVip, fallbackName) => ({
      id: 'c-vip',
      email: email.toLowerCase(),
      name: fallbackName ?? email,
      company: '',
      phone: '',
      notes: '',
      isVip,
      updatedAt: new Date().toISOString()
    })),
    unsubscribeMessage: vi.fn(async () => ({
      ok: true,
      method: 'post' as const,
      message: 'Unsubscribed via RFC 8058 One-Click POST.'
    })),
    saveDraft: vi.fn(async () => ({ draftId: 'draft-1' })),
    deleteDraft: vi.fn(async () => {}),
    rsvpInvite: vi.fn(async () => ({ eventId: 'ev-rsvp-1' })),
    loadOlderMessages: vi.fn(async () => ({ added: 5 })),
    downloadAttachment: vi.fn(async (id) => ({
      id,
      messageId: 'm-1',
      filename: 'file.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 1000,
      localPath: '/tmp/file.pdf',
      contentId: null,
      isDownloaded: true
    })),
    openAttachment: vi.fn(async () => {}),
    revealAttachment: vi.fn(async () => {}),
    pickAttachments: vi.fn(async () => []),

    listRules: vi.fn(async () => []),
    saveRule: vi.fn(async (input) => ({
      id: 'rule-1',
      name: input.name,
      enabled: input.enabled,
      matchField: input.matchField,
      matchValue: input.matchValue,
      actions: input.actions,
      createdAt: new Date().toISOString()
    })),
    deleteRule: vi.fn(async () => {}),
    runRulesOnInbox: vi.fn(async () => ({ affected: 2 })),

    listCalendars: vi.fn(async () => SAMPLE_CALENDARS),
    setCalendarVisibility: vi.fn(async () => {}),
    listEventsInRange: vi.fn(async () => SAMPLE_EVENTS),
    saveEvent: vi.fn(async (input) => ({
      id: input.id ?? 'ev-new',
      accountId: input.accountId,
      calendarId: input.calendarId,
      remoteUid: 'uid-new',
      etag: null,
      title: input.title,
      description: input.description ?? '',
      location: input.location ?? '',
      meetingUrl: input.meetingUrl ?? null,
      startAt: input.startAt,
      endAt: input.endAt,
      isAllDay: Boolean(input.isAllDay),
      timezone: 'UTC',
      rrule: input.rrule ?? null,
      status: 'confirmed' as const,
      rsvpStatus: 'accepted' as const,
      attendees: input.attendees ?? [],
      reminderMinutes: input.reminderMinutes ?? 15,
      sourceMessageId: input.sourceMessageId ?? null,
      updatedAt: new Date().toISOString()
    })),
    deleteEvent: vi.fn(async () => {}),
    saveOccurrenceException: vi.fn(async (_masterId, _orig, override) => ({
      id: 'ev-ex-1',
      accountId: override.accountId,
      calendarId: override.calendarId,
      remoteUid: 'uid-ex',
      etag: null,
      title: override.title,
      description: override.description ?? '',
      location: override.location ?? '',
      meetingUrl: override.meetingUrl ?? null,
      startAt: override.startAt,
      endAt: override.endAt,
      isAllDay: Boolean(override.isAllDay),
      timezone: 'UTC',
      rrule: null,
      status: 'confirmed' as const,
      rsvpStatus: 'accepted' as const,
      attendees: override.attendees ?? [],
      reminderMinutes: override.reminderMinutes ?? 15,
      sourceMessageId: override.sourceMessageId ?? null,
      updatedAt: new Date().toISOString()
    })),
    deleteOccurrence: vi.fn(async () => {}),
    findFreeSlots: vi.fn(async () => ({
      slots: [
        {
          startAt: '2026-12-17T10:00:00.000Z',
          endAt: '2026-12-17T12:00:00.000Z',
          durationMinutes: 120
        }
      ],
      formattedText: 'Here is my availability across all calendars:\n• Thu, Dec 17: 10:00 AM – 12:00 PM'
    })),
    getMeetingPrep: vi.fn(async () => ({
      recentEmails: [
        {
          id: 'm-1',
          threadId: 't-1',
          subject: 'Q1 Roadmap Kickoff Invite',
          fromName: 'Elena Vance',
          fromEmail: 'elena@northstar.io',
          date: '2026-12-16T09:00:00.000Z',
          snippet: 'Please RSVP for tomorrow at 2 PM.'
        }
      ]
    })),
    scheduleFocusTime: vi.fn(async () => ({ scheduled: 3 })),
    listTasks: vi.fn(async () => SAMPLE_TASKS),
    saveTask: vi.fn(async (input) => ({
      id: input.id ?? 'task-new',
      title: input.title,
      notes: input.notes ?? '',
      dueDate: input.dueDate ?? null,
      priority: input.priority ?? 'medium',
      status: input.status ?? 'todo',
      durationMinutes: input.durationMinutes ?? 30,
      sourceMessageId: input.sourceMessageId ?? null,
      scheduledEventId: input.scheduledEventId ?? null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    })),
    toggleTask: vi.fn(async (taskId) => ({
      ...(SAMPLE_TASKS.find((t) => t.id === taskId) ?? SAMPLE_TASKS[0]),
      status: 'done' as const
    })),
    deleteTask: vi.fn(async () => {}),
    scheduleTaskOnSlot: vi.fn(async (taskId, calendarId, startIso) => ({
      task: {
        ...(SAMPLE_TASKS.find((t) => t.id === taskId) ?? SAMPLE_TASKS[0]),
        scheduledEventId: 'ev-task-1'
      },
      event: {
        id: 'ev-task-1',
        accountId: 'acc-work',
        calendarId,
        remoteUid: 'uid-task-1',
        etag: null,
        title: 'Finalize Q1 launch checklist',
        description: '',
        location: '',
        meetingUrl: null,
        startAt: startIso,
        endAt: new Date(new Date(startIso).getTime() + 45 * 60_000).toISOString(),
        isAllDay: false,
        timezone: 'UTC',
        rrule: null,
        status: 'confirmed' as const,
        rsvpStatus: 'accepted' as const,
        attendees: [],
        reminderMinutes: 10,
        sourceMessageId: 'm-1',
        updatedAt: new Date().toISOString()
      }
    })),
    listMirrorRules: vi.fn(async () => SAMPLE_MIRROR_RULES),
    saveMirrorRule: vi.fn(async (input) => ({
      id: input.id ?? 'rule-m-new',
      sourceCalendarId: input.sourceCalendarId,
      targetCalendarId: input.targetCalendarId,
      label: input.label ?? 'Busy',
      enabled: input.enabled ?? true,
      createdAt: new Date().toISOString()
    })),
    deleteMirrorRule: vi.fn(async () => {}),
    syncBusyMirrors: vi.fn(async () => ({ created: 1, updated: 0, deleted: 0 })),
    getDailyBriefing: vi.fn(async (opts) => ({
      ...SAMPLE_BRIEFING,
      usedLocalFallback: !opts?.enhanceWithAi,
      summary: opts?.enhanceWithAi
        ? 'AI Executive Brief: Prioritize Architecture Review and reply to Elena Vance.'
        : SAMPLE_BRIEFING.summary
    })),
    listOooConfigs: vi.fn(async () => SAMPLE_OOO_CONFIGS),
    saveOooConfig: vi.fn(async (input) => ({
      config: {
        accountId: input.accountId,
        enabled: input.enabled,
        sessionId: 'sess-1',
        enabledAt: new Date().toISOString(),
        startAt: input.startAt,
        endAt: input.endAt,
        subject: input.subject,
        bodyText: input.bodyText,
        internalOnly: Boolean(input.internalOnly),
        remoteSyncedAt: null,
        updatedAt: new Date().toISOString()
      },
      syncedRemote: false,
      remoteNote: 'Desktop OOO auto-responder is active.'
    })),
    setAppLockPin: vi.fn(async () => ({ enabled: true })),
    disableAppLockPin: vi.fn(async () => ({ enabled: false })),
    verifyAppLockPin: vi.fn(async (pin) => {
      if (pin === '1234') {
        mockAppLocked = false;
        return { ok: true };
      }
      return { ok: false, remainingAttempts: 4, error: 'Incorrect PIN (4 attempt(s) remaining).' };
    }),
    lockApp: vi.fn(async () => {
      mockAppLocked = true;
      return { locked: true };
    }),
    getAppLockStatus: vi.fn(async () => {
      const s = await api.getSettings();
      const enabled = Boolean(s.appLockEnabled);
      return { enabled, locked: enabled && (mockAppLocked ?? true) };
    }),
    exportEncryptedBackup: vi.fn(async () => ({ savedPath: 'C:\\Backups\\meridian.meridian-backup' })),
    restoreEncryptedBackup: vi.fn(async () => ({
      ok: true,
      restoredCounts: {
        settings: 5,
        labels: 2,
        contacts: 3,
        signatures: 1,
        templates: 2,
        rules: 1,
        tasks: 3,
        mirrorRules: 1,
        oooConfigs: 0,
        trustedSenders: 1
      }
    })),
    getAppVersion: vi.fn(async () => '2.0.0'),
    checkForUpdates: vi.fn(async () => ({
      currentVersion: '2.0.0',
      latestVersion: '2.0.0',
      updateAvailable: false,
      releaseUrl: null,
      releaseNotes: 'You are running the latest installed build.',
      checkedAt: new Date().toISOString()
    })),
    getCompanionStatus: vi.fn(async () => ({
      running: false,
      port: 3847,
      urls: [],
      primaryUrl: null,
      token: null
    })),
    startCompanionServer: vi.fn(async (port = 3847) => ({
      running: true,
      port,
      urls: [`http://192.168.1.20:${port}`],
      primaryUrl: `http://192.168.1.20:${port}`,
      token: 'mock-pair-token-xyz'
    })),
    stopCompanionServer: vi.fn(async () => ({
      running: false,
      port: 3847,
      urls: [],
      primaryUrl: null,
      token: null
    })),
    rotateCompanionToken: vi.fn(async () => ({
      running: true,
      port: 3847,
      urls: ['http://192.168.1.20:3847'],
      primaryUrl: 'http://192.168.1.20:3847',
      token: 'mock-pair-token-rotated'
    })),
    summarizeThread: vi.fn(async () => ({
      summary: 'Elena invited Alex to Q1 Roadmap Kickoff.',
      actionItems: ['RSVP for tomorrow at 2 PM'],
      usedLocalFallback: true
    })),
    draftReply: vi.fn(async () => ({
      bodyText: 'Hi Elena, count me in for tomorrow at 2 PM!',
      usedLocalFallback: true
    })),
    generateMeetingBrief: vi.fn(async () => ({
      summary: 'Prep for Architecture Review: 1 recent thread with Elena.',
      highlights: ['Q1 Roadmap Kickoff Invite'],
      usedLocalFallback: true
    })),
    windowMinimize: vi.fn(async () => {}),
    windowToggleMaximize: vi.fn(async () => true),
    windowClose: vi.fn(async () => {}),
    windowIsMaximized: vi.fn(async () => false),
    openPopout: vi.fn(async () => {}),
    consumePopoutDraft: vi.fn(async () => null),
    importIcs: vi.fn(async () => ({ imported: 1 })),
    exportIcs: vi.fn(async () => ({ icsText: 'BEGIN:VCALENDAR\r\nEND:VCALENDAR' })),

    unifiedSearch: vi.fn(async () => ({
      messages: [SAMPLE_THREADS[0]],
      events: [
        {
          id: 'ev-1',
          accountId: 'acc-work',
          calendarId: 'cal-work',
          remoteUid: null,
          etag: null,
          title: 'Architecture Review',
          description: 'Review sync engine',
          location: 'Room A',
          meetingUrl: null,
          startAt: SAMPLE_EVENTS[0].startAt,
          endAt: SAMPLE_EVENTS[0].endAt,
          isAllDay: false,
          timezone: 'UTC',
          rrule: null,
          status: 'confirmed' as const,
          rsvpStatus: 'accepted' as const,
          attendees: [],
          reminderMinutes: 15,
          sourceMessageId: null,
          updatedAt: '2026-12-16T09:00:00.000Z'
        }
      ]
    })),
    listSenders: vi.fn(async () => SAMPLE_SENDERS),
    setSenderTrusted: vi.fn(async () => {}),

    getSettings: vi.fn(async () => DEFAULT_TEST_SETTINGS),
    updateSettings: vi.fn(async (patch) => ({ ...DEFAULT_TEST_SETTINGS, ...patch })),

    syncNow: vi.fn(async () => {}),
    resetDemoWorkspace: vi.fn(async () => {}),
    removeDemoAccounts: vi.fn(async () => {}),
    openExternalUrl: vi.fn(async () => {}),

    onSyncStatus: vi.fn(() => () => {}),
    onSyncConflict: vi.fn(() => () => {}),
    onMailUpdated: vi.fn(() => () => {}),
    onCalendarUpdated: vi.fn(() => () => {}),
    onTrayAction: vi.fn(() => () => {}),
    onUndoSendQueued: vi.fn(() => () => {}),
    onWindowMaximized: vi.fn(() => () => {}),
    onAppLockChanged: vi.fn(() => () => {}),
    ...overrides
  };

  Object.defineProperty(window, 'meridian', {
    value: api,
    writable: true,
    configurable: true
  });

  return api;
}
