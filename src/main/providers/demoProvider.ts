import type { AccountsRepo } from '../db/accountsRepo';
import { BusyMirrorRepo } from '../db/busyMirrorRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import { ContactsRepo } from '../db/contactsRepo';
import { FollowUpsRepo } from '../db/followUpsRepo';
import { LabelsRepo } from '../db/labelsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import { SignaturesTemplatesRepo } from '../db/signaturesTemplatesRepo';
import { TasksRepo } from '../db/tasksRepo';

export interface DemoRepos {
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  calendarsRepo: CalendarsRepo;
}

function relativeIso(dayOffset: number, hour: number, minute = 0): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function formatIcsUtc(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
    d.getUTCHours()
  )}${pad(d.getUTCMinutes())}00Z`;
}

export function seedDemoWorkspace(repos: DemoRepos): void {
  const existing = repos.accountsRepo.listAccounts();
  if (existing.some((a) => a.providerType === 'demo')) {
    return;
  }

  const work = repos.accountsRepo.upsertAccount({
    id: 'demo-work',
    name: 'Northstar Work',
    email: 'alex@northstar.io',
    providerType: 'demo',
    capabilities: { mail: true, calendar: true },
    color: '#6366f1',
    avatarInitials: 'NW',
    config: { presetId: 'outlook' }
  });

  const personal = repos.accountsRepo.upsertAccount({
    id: 'demo-personal',
    name: 'Personal Gmail',
    email: 'alex.rivera@gmail.com',
    providerType: 'demo',
    capabilities: { mail: true, calendar: true },
    color: '#10b981',
    avatarInitials: 'AR',
    config: { presetId: 'gmail' }
  });

  const studio = repos.accountsRepo.upsertAccount({
    id: 'demo-studio',
    name: 'Rivera Studio',
    email: 'hello@riverastudio.co',
    providerType: 'demo',
    capabilities: { mail: true, calendar: true },
    color: '#f59e0b',
    avatarInitials: 'RS',
    config: { presetId: 'fastmail' }
  });

  const roles = [
    { role: 'inbox' as const, name: 'Inbox', remote: 'INBOX' },
    { role: 'sent' as const, name: 'Sent', remote: 'SENT' },
    { role: 'drafts' as const, name: 'Drafts', remote: 'DRAFTS' },
    { role: 'archive' as const, name: 'Archive', remote: 'ARCHIVE' },
    { role: 'trash' as const, name: 'Trash', remote: 'TRASH' }
  ];

  const folderMap = new Map<string, string>();
  for (const acc of [work, personal, studio]) {
    for (const r of roles) {
      const f = repos.accountsRepo.upsertFolder({
        id: `${acc.id}-${r.role}`,
        accountId: acc.id,
        remoteId: r.remote,
        name: r.name,
        role: r.role,
        unreadCount: 0,
        totalCount: 0,
        syncCursor: null
      });
      folderMap.set(`${acc.id}:${r.role}`, f.id);
    }
  }

  const nowIso = new Date().toISOString();
  const inviteStart = relativeIso(1, 14, 0);
  const inviteEnd = relativeIso(1, 15, 0);
  const sampleInviteIcs = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Northstar//Calendar//EN',
    'METHOD:REQUEST',
    'BEGIN:VEVENT',
    'UID:q1-roadmap-kickoff-2026@northstar.io',
    'SEQUENCE:1',
    `DTSTART:${formatIcsUtc(inviteStart)}`,
    `DTEND:${formatIcsUtc(inviteEnd)}`,
    'SUMMARY:Q1 Platform Roadmap Kickoff',
    'DESCRIPTION:Finalizing Q1 milestones across mobile, web, and desktop clients. https://meet.google.com/nst-road-map',
    'LOCATION:Boardroom B / Google Meet',
    'ORGANIZER;CN=Elena Vance:mailto:elena.vance@northstar.io',
    'ATTENDEE;CN=Alex Rivera;PARTSTAT=NEEDS-ACTION:mailto:alex@northstar.io',
    'ATTENDEE;CN=Marcus Lin;PARTSTAT=ACCEPTED:mailto:marcus.lin@northstar.io',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  // Work Thread 1: Multi-message thread with attachment + pinned
  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-1a',
    accountId: work.id,
    folderId: folderMap.get(`${work.id}:inbox`)!,
    remoteUid: '1001',
    messageIdHeader: '<1001@northstar.io>',
    threadId: 'demo-thread-1',
    subject: 'Q4 Infrastructure Cost Review & Migration Sign-off',
    fromName: 'Marcus Lin',
    fromEmail: 'marcus.lin@northstar.io',
    to: [{ name: 'Alex Rivera', email: 'alex@northstar.io' }],
    cc: [{ name: 'Elena Vance', email: 'elena.vance@northstar.io' }],
    bcc: [],
    snippet: 'Attached the updated cluster breakdown—moving worker queues cut monthly spend by 28%.',
    bodyText:
      'Hi Alex,\n\nAttached the updated cluster breakdown—moving worker queues cut monthly spend by 28%. Can we review the rollout checklist before Friday?\n\nBest,\nMarcus',
    bodyHtml:
      '<p>Hi Alex,</p><p>Attached the updated cluster breakdown—moving worker queues cut monthly spend by <strong>28%</strong>. Can we review the rollout checklist before Friday?</p><p>Best,<br/>Marcus</p>',
    date: relativeIso(0, 8, 15),
    isRead: true,
    isStarred: true,
    isPinned: true,
    isFocused: true,
    isArchived: false,
    isTrashed: false,
    isDraft: false,
    snoozedUntil: null,
    hasAttachments: true,
    icsPayload: null,
    icsRsvpStatus: null,
    createdAt: nowIso
  });

  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-1b',
    accountId: work.id,
    folderId: folderMap.get(`${work.id}:inbox`)!,
    remoteUid: '1002',
    messageIdHeader: '<1002@northstar.io>',
    threadId: 'demo-thread-1',
    subject: 'Q4 Infrastructure Cost Review & Migration Sign-off',
    fromName: 'Elena Vance',
    fromEmail: 'elena.vance@northstar.io',
    to: [
      { name: 'Alex Rivera', email: 'alex@northstar.io' },
      { name: 'Marcus Lin', email: 'marcus.lin@northstar.io' }
    ],
    cc: [],
    bcc: [],
    snippet: 'Looks solid! Let us lock a 30-min sign-off block on Thursday afternoon.',
    bodyText:
      'Looks solid! Let us lock a 30-min sign-off block on Thursday afternoon so Finance has final numbers.',
    bodyHtml:
      '<p>Looks solid! Let us lock a <strong>30-min sign-off block</strong> on Thursday afternoon so Finance has final numbers.</p>',
    date: relativeIso(0, 9, 5),
    isRead: false,
    isStarred: true,
    isPinned: true,
    isFocused: true,
    isArchived: false,
    isTrashed: false,
    isDraft: false,
    snoozedUntil: null,
    hasAttachments: false,
    icsPayload: null,
    icsRsvpStatus: null,
    createdAt: nowIso
  });

  repos.messagesRepo.upsertAttachment({
    id: 'demo-att-1',
    messageId: 'demo-msg-1a',
    filename: 'Q4-Infra-Cost-Breakdown.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 428_920,
    localPath: null,
    contentId: null,
    isDownloaded: false
  });

  // Work Thread 2: Inline ICS Meeting Invite
  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-2',
    accountId: work.id,
    folderId: folderMap.get(`${work.id}:inbox`)!,
    remoteUid: '1003',
    messageIdHeader: '<1003@northstar.io>',
    threadId: 'demo-thread-2',
    subject: 'Invitation: Q1 Platform Roadmap Kickoff',
    fromName: 'Elena Vance',
    fromEmail: 'elena.vance@northstar.io',
    to: [{ name: 'Alex Rivera', email: 'alex@northstar.io' }],
    cc: [{ name: 'Marcus Lin', email: 'marcus.lin@northstar.io' }],
    bcc: [],
    snippet: 'You have been invited to Q1 Platform Roadmap Kickoff tomorrow at 2:00 PM.',
    bodyText:
      'Hi Alex,\n\nPlease RSVP to tomorrow’s Q1 Platform Roadmap Kickoff. We will finalize desktop + sync milestones.',
    bodyHtml:
      '<p>Hi Alex,</p><p>Please RSVP to tomorrow’s <strong>Q1 Platform Roadmap Kickoff</strong>. We will finalize desktop + sync milestones.</p>',
    date: relativeIso(0, 8, 45),
    isRead: false,
    isStarred: false,
    isPinned: false,
    isFocused: true,
    isArchived: false,
    isTrashed: false,
    isDraft: false,
    snoozedUntil: null,
    hasAttachments: false,
    icsPayload: sampleInviteIcs,
    icsRsvpStatus: 'needs_action',
    createdAt: nowIso
  });

  // Studio Thread 3: Client contract inquiry
  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-3',
    accountId: studio.id,
    folderId: folderMap.get(`${studio.id}:inbox`)!,
    remoteUid: '2001',
    messageIdHeader: '<2001@kestrel.design>',
    threadId: 'demo-thread-3',
    subject: 'Brand System Retainer — Kickoff Availability',
    fromName: 'Priya Nair',
    fromEmail: 'priya@kestrel.design',
    to: [{ name: 'Rivera Studio', email: 'hello@riverastudio.co' }],
    cc: [],
    bcc: [],
    snippet: 'We loved the design direction deck! Are you free for a discovery call this week?',
    bodyText:
      'Hi Alex,\n\nWe loved the design direction deck! Are you free for a 45-minute discovery call this week to confirm timeline and scope?\n\nWarmly,\nPriya',
    bodyHtml:
      '<p>Hi Alex,</p><p>We loved the design direction deck! Are you free for a 45-minute discovery call this week to confirm timeline and scope?</p><p>Warmly,<br/>Priya</p>',
    date: relativeIso(0, 7, 50),
    isRead: false,
    isStarred: true,
    isPinned: false,
    isFocused: true,
    isArchived: false,
    isTrashed: false,
    isDraft: false,
    snoozedUntil: null,
    hasAttachments: true,
    icsPayload: null,
    icsRsvpStatus: null,
    createdAt: nowIso
  });

  repos.messagesRepo.upsertAttachment({
    id: 'demo-att-2',
    messageId: 'demo-msg-3',
    filename: 'Kestrel-Scope-Brief.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    sizeBytes: 184_300,
    localPath: null,
    contentId: null,
    isDownloaded: false
  });

  // Personal Thread 4: Flight & Family Dinner
  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-4',
    accountId: personal.id,
    folderId: folderMap.get(`${personal.id}:inbox`)!,
    remoteUid: '3001',
    messageIdHeader: '<3001@gmail.com>',
    threadId: 'demo-thread-4',
    subject: 'Weekend dinner reservation & airport pickup',
    fromName: 'Samira Rivera',
    fromEmail: 'samira.rivera@gmail.com',
    to: [{ name: 'Alex Rivera', email: 'alex.rivera@gmail.com' }],
    cc: [],
    bcc: [],
    snippet: 'Booked Osteria for 7:30 PM Saturday. Also remind me what time your flight lands!',
    bodyText:
      'Hey! Booked Osteria for 7:30 PM Saturday. Also remind me what time your flight lands so I can grab you from Terminal 2.',
    bodyHtml:
      '<p>Hey!</p><p>Booked <strong>Osteria</strong> for 7:30 PM Saturday. Also remind me what time your flight lands so I can grab you from Terminal 2.</p>',
    date: relativeIso(-1, 19, 20),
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
    createdAt: nowIso
  });

  // Personal Thread 5: Newsletter (Other tab + remote tracking pixel for Privacy Shield demo)
  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-5',
    accountId: personal.id,
    folderId: folderMap.get(`${personal.id}:inbox`)!,
    remoteUid: '3002',
    messageIdHeader: '<3002@systemsweekly.dev>',
    threadId: 'demo-thread-5',
    subject: 'Systems Weekly #214 — Local-First SQLite & Electron Perf',
    fromName: 'Systems Weekly',
    fromEmail: 'newsletter@systemsweekly.dev',
    to: [{ name: 'Alex Rivera', email: 'alex.rivera@gmail.com' }],
    cc: [],
    bcc: [],
    snippet: 'Deep dive into SQLite WAL mode, FTS5 ranking, and zero-jank desktop apps.',
    bodyText:
      'Issue #214: Deep dive into SQLite WAL mode, FTS5 ranking, and zero-jank desktop apps.',
    bodyHtml:
      '<div><h3>Systems Weekly #214</h3><p>Deep dive into SQLite WAL mode, FTS5 ranking, and zero-jank desktop apps.</p><img src="https://tracking.systemsweekly.dev/open-pixel.gif?id=214" width="1" height="1" alt="" /><p><a href="https://systemsweekly.dev/214">Read full issue</a></p></div>',
    date: relativeIso(-1, 14, 10),
    isRead: false,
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
    listUnsubscribeUrl: 'https://systemsweekly.dev/unsubscribe?id=214',
    listUnsubscribePost: true,
    createdAt: nowIso
  });

  // Work Thread 6: Release readiness update
  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-6',
    accountId: work.id,
    folderId: folderMap.get(`${work.id}:inbox`)!,
    remoteUid: '1004',
    messageIdHeader: '<1004@northstar.io>',
    threadId: 'demo-thread-6',
    subject: 'Security Audit Green Light for v2.4 Desktop Release',
    fromName: 'Jordan Park',
    fromEmail: 'jordan.park@northstar.io',
    to: [{ name: 'Alex Rivera', email: 'alex@northstar.io' }],
    cc: [],
    bcc: [],
    snippet: 'Zero high-severity findings on DPAPI token storage and CSP sandboxing. Ready to ship.',
    bodyText:
      'Hi Alex,\n\nZero high-severity findings on DPAPI token storage and CSP sandboxing. We are clear to cut the release tag whenever you are ready.',
    bodyHtml:
      '<p>Hi Alex,</p><p>Zero high-severity findings on <code>DPAPI</code> token storage and CSP sandboxing. We are clear to cut the release tag whenever you are ready.</p>',
    date: relativeIso(-1, 11, 30),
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
    createdAt: nowIso
  });

  // Studio Thread 7: Billing receipt (Other)
  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-7',
    accountId: studio.id,
    folderId: folderMap.get(`${studio.id}:inbox`)!,
    remoteUid: '2002',
    messageIdHeader: '<2002@stripe.com>',
    threadId: 'demo-thread-7',
    subject: 'Invoice #RS-1084 Paid — Kestrel Design ($4,800.00)',
    fromName: 'Stripe Notifications',
    fromEmail: 'notifications@stripe.com',
    to: [{ name: 'Rivera Studio', email: 'hello@riverastudio.co' }],
    cc: [],
    bcc: [],
    snippet: 'Payment of $4,800.00 from Kestrel Design has been settled to your account.',
    bodyText: 'Payment of $4,800.00 from Kestrel Design has been settled to your studio account.',
    bodyHtml:
      '<p>Payment of <strong>$4,800.00</strong> from Kestrel Design has been settled to your studio account.</p>',
    date: relativeIso(-2, 16, 45),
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
    createdAt: nowIso
  });

  // Calendars across all 3 accounts
  const workCal = repos.calendarsRepo.upsertCalendar({
    id: 'demo-cal-work',
    accountId: work.id,
    remoteId: 'primary',
    name: 'Northstar Work',
    color: '#6366f1',
    isVisible: true,
    isPrimary: true,
    readOnly: false,
    ctag: 'v1'
  });

  const personalCal = repos.calendarsRepo.upsertCalendar({
    id: 'demo-cal-personal',
    accountId: personal.id,
    remoteId: 'primary',
    name: 'Personal & Family',
    color: '#10b981',
    isVisible: true,
    isPrimary: true,
    readOnly: false,
    ctag: 'v1'
  });

  const studioCal = repos.calendarsRepo.upsertCalendar({
    id: 'demo-cal-studio',
    accountId: studio.id,
    remoteId: 'primary',
    name: 'Studio Clients',
    color: '#f59e0b',
    isVisible: true,
    isPrimary: true,
    readOnly: false,
    ctag: 'v1'
  });

  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  // Recurring daily standup (Mon-Fri)
  repos.calendarsRepo.upsertEvent({
    id: 'demo-ev-1',
    accountId: work.id,
    calendarId: workCal.id,
    remoteUid: 'standup@northstar.io',
    etag: 'etag-1',
    title: 'Engineering Standup',
    description: 'Daily sync on blockers and release readiness.',
    location: 'Google Meet',
    meetingUrl: 'https://meet.google.com/nst-daily-sync',
    startAt: relativeIso(-3, 9, 30),
    endAt: relativeIso(-3, 10, 0),
    isAllDay: false,
    timezone: tz,
    rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [
      { name: 'Marcus Lin', email: 'marcus.lin@northstar.io', status: 'accepted' },
      { name: 'Elena Vance', email: 'elena.vance@northstar.io', status: 'accepted' }
    ],
    reminderMinutes: 10,
    sourceMessageId: null,
    updatedAt: nowIso
  });

  // Intentional cross-account CONFLICT today (11:00-12:00 Work vs 11:30-12:30 Studio)
  repos.calendarsRepo.upsertEvent({
    id: 'demo-ev-2',
    accountId: work.id,
    calendarId: workCal.id,
    remoteUid: 'arch-review@northstar.io',
    etag: 'etag-2',
    title: 'Architecture & Sync Engine Review',
    description: 'Review SQLite FTS5 indexing and offline outbox strategy.',
    location: 'Room 3A',
    meetingUrl: 'https://zoom.us/j/9876543210',
    startAt: relativeIso(0, 11, 0),
    endAt: relativeIso(0, 12, 0),
    isAllDay: false,
    timezone: tz,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [{ name: 'Marcus Lin', email: 'marcus.lin@northstar.io', status: 'accepted' }],
    reminderMinutes: 15,
    sourceMessageId: 'demo-msg-1a',
    updatedAt: nowIso
  });

  repos.calendarsRepo.upsertEvent({
    id: 'demo-ev-3',
    accountId: studio.id,
    calendarId: studioCal.id,
    remoteUid: 'kestrel-intro@riverastudio.co',
    etag: 'etag-3',
    title: 'Kestrel Design — Retainer Call',
    description: 'Overlaps with Work Architecture Review so Meridian flags the cross-account conflict.',
    location: 'Zoom',
    meetingUrl: 'https://zoom.us/j/1122334455',
    startAt: relativeIso(0, 11, 30),
    endAt: relativeIso(0, 12, 30),
    isAllDay: false,
    timezone: tz,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'tentative',
    attendees: [{ name: 'Priya Nair', email: 'priya@kestrel.design', status: 'accepted' }],
    reminderMinutes: 15,
    sourceMessageId: 'demo-msg-3',
    updatedAt: nowIso
  });

  // Personal appointment today afternoon
  repos.calendarsRepo.upsertEvent({
    id: 'demo-ev-4',
    accountId: personal.id,
    calendarId: personalCal.id,
    remoteUid: 'dentist@gmail.com',
    etag: 'etag-4',
    title: 'Dentist Checkup',
    description: 'Downtown Dental — bring insurance card.',
    location: '420 Market St, Suite 210',
    meetingUrl: null,
    startAt: relativeIso(0, 15, 0),
    endAt: relativeIso(0, 16, 0),
    isAllDay: false,
    timezone: tz,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [],
    reminderMinutes: 30,
    sourceMessageId: null,
    updatedAt: nowIso
  });

  // Evening personal workout
  repos.calendarsRepo.upsertEvent({
    id: 'demo-ev-5',
    accountId: personal.id,
    calendarId: personalCal.id,
    remoteUid: 'run-club@gmail.com',
    etag: 'etag-5',
    title: 'Waterfront Run Club',
    description: '5K tempo loop along the pier.',
    location: 'Ferry Building Plaza',
    meetingUrl: null,
    startAt: relativeIso(0, 18, 0),
    endAt: relativeIso(0, 19, 0),
    isAllDay: false,
    timezone: tz,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [{ name: 'Samira Rivera', email: 'samira.rivera@gmail.com', status: 'accepted' }],
    reminderMinutes: 15,
    sourceMessageId: null,
    updatedAt: nowIso
  });

  // Tomorrow work deep-work block
  repos.calendarsRepo.upsertEvent({
    id: 'demo-ev-6',
    accountId: work.id,
    calendarId: workCal.id,
    remoteUid: 'focus-block@northstar.io',
    etag: 'etag-6',
    title: 'Deep Work: v2.4 Release Prep',
    description: 'No meetings — finalize release notes & smoke tests.',
    location: 'Focus Block',
    meetingUrl: null,
    startAt: relativeIso(1, 10, 30),
    endAt: relativeIso(1, 12, 30),
    isAllDay: false,
    timezone: tz,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [],
    reminderMinutes: 10,
    sourceMessageId: 'demo-msg-6',
    updatedAt: nowIso
  });

  // Day +2 Studio design critique
  repos.calendarsRepo.upsertEvent({
    id: 'demo-ev-7',
    accountId: studio.id,
    calendarId: studioCal.id,
    remoteUid: 'critique@riverastudio.co',
    etag: 'etag-7',
    title: 'Brand Typography Critique',
    description: 'Walk through type scale and dark/light tokens.',
    location: 'Figma Huddle',
    meetingUrl: 'https://whereby.com/riverastudio',
    startAt: relativeIso(2, 13, 0),
    endAt: relativeIso(2, 14, 0),
    isAllDay: false,
    timezone: tz,
    rrule: null,
    status: 'confirmed',
    rsvpStatus: 'accepted',
    attendees: [],
    reminderMinutes: 15,
    sourceMessageId: null,
    updatedAt: nowIso
  });

  // Milestone 1 sample Labels, Signatures, Slash Templates, VIP Contact & Follow-Up
  const db = repos.messagesRepo.getDb();
  const labelsRepo = new LabelsRepo(db);
  const sigTplRepo = new SignaturesTemplatesRepo(db);
  const contactsRepo = new ContactsRepo(db);
  const followUpsRepo = new FollowUpsRepo(db);

  const vipLabel = labelsRepo.upsertLabel({ id: 'demo-label-vip', name: 'VIP Clients', color: '#f59e0b' });
  const finLabel = labelsRepo.upsertLabel({ id: 'demo-label-fin', name: 'Finance', color: '#10b981' });
  labelsRepo.addLabelToThreads(['demo-thread-3'], vipLabel.id);
  labelsRepo.addLabelToThreads(['demo-thread-1', 'demo-thread-7'], finLabel.id);

  sigTplRepo.upsertSignature({
    id: 'demo-sig-work',
    accountId: work.id,
    name: 'Northstar Default',
    html: '<p><strong>Alex Rivera</strong><br/>Staff Engineering Lead · Northstar<br/><span style="color:#64748b">alex@northstar.io</span></p>',
    isDefault: true
  });

  sigTplRepo.upsertTemplate({
    id: 'demo-tpl-followup',
    name: 'Friendly Follow-Up',
    shortcut: 'followup',
    subject: 'Quick follow-up',
    bodyText: 'Hi there,\n\nJust floating this back to the top of your inbox in case it got buried. Let me know what works best on your end!\n\nBest,\nAlex',
    bodyHtml: '<p>Hi there,</p><p>Just floating this back to the top of your inbox in case it got buried. Let me know what works best on your end!</p><p>Best,<br/>Alex</p>'
  });
  sigTplRepo.upsertTemplate({
    id: 'demo-tpl-intro',
    name: 'Warm Intro / Scheduling',
    shortcut: 'intro',
    subject: 'Great connecting!',
    bodyText: 'Hi!\n\nGreat connecting earlier. Happy to grab 30 minutes later this week to walk through next steps.\n\nWarmly,\nAlex',
    bodyHtml: '<p>Hi!</p><p>Great connecting earlier. Happy to grab 30 minutes later this week to walk through next steps.</p><p>Warmly,<br/>Alex</p>'
  });

  contactsRepo.upsertContact({
    id: 'demo-contact-elena',
    email: 'elena.vance@northstar.io',
    name: 'Elena Vance',
    company: 'Northstar',
    phone: '+1 (415) 555-0192',
    notes: 'VP of Product — Q1 roadmap sponsor',
    isVip: true
  });

  repos.messagesRepo.upsertMessage({
    id: 'demo-msg-sent-fu',
    accountId: studio.id,
    folderId: folderMap.get(`${studio.id}:sent`)!,
    remoteUid: null,
    messageIdHeader: '<demo-fu-1@riverastudio.co>',
    threadId: 'demo-thread-followup-1',
    subject: 'Updated Retainer SOW — Kestrel Design',
    fromName: 'Rivera Studio',
    fromEmail: 'hello@riverastudio.co',
    to: [{ name: 'Priya Nair', email: 'priya@kestrel.design' }],
    cc: [],
    bcc: [],
    snippet: 'Sharing the revised Q1 retainer SOW for your signature.',
    bodyText: 'Hi Priya,\n\nSharing the revised Q1 retainer SOW for your signature. Let me know if any milestones need tweaking.',
    bodyHtml: '<p>Hi Priya,</p><p>Sharing the revised Q1 retainer SOW for your signature. Let me know if any milestones need tweaking.</p>',
    date: relativeIso(-1, 15, 0),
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
    createdAt: relativeIso(-1, 15, 0)
  });

  followUpsRepo.createFollowUp({
    id: 'demo-fu-1',
    accountId: studio.id,
    threadId: 'demo-thread-followup-1',
    messageId: 'demo-msg-sent-fu',
    subject: 'Updated Retainer SOW — Kestrel Design',
    recipientEmail: 'priya@kestrel.design',
    remindAt: relativeIso(2, 9, 0),
    createdAt: relativeIso(-1, 15, 0)
  });

  // Milestone 2 sample Tasks & Busy Mirror rule
  const tasksRepo = new TasksRepo(db);
  const mirrorRepo = new BusyMirrorRepo(db);

  tasksRepo.upsertTask({
    id: 'demo-task-1',
    title: 'Sign off Q4 infrastructure migration checklist',
    notes: 'Verify worker queue budget savings with Finance before Friday.',
    dueDate: relativeIso(1, 17, 0).slice(0, 10),
    durationMinutes: 45,
    priority: 'high',
    sourceMessageId: 'demo-msg-1a',
    sourceAccountId: work.id
  });
  tasksRepo.upsertTask({
    id: 'demo-task-2',
    title: 'Draft Kestrel Design discovery agenda',
    notes: 'Include typography exploration and retainer timeline.',
    dueDate: relativeIso(2, 12, 0).slice(0, 10),
    durationMinutes: 30,
    priority: 'medium',
    sourceMessageId: 'demo-msg-3',
    sourceAccountId: studio.id
  });
  tasksRepo.upsertTask({
    id: 'demo-task-3',
    title: 'Confirm airport pickup time with Samira',
    notes: 'Share Terminal 2 landing details.',
    dueDate: relativeIso(0, 18, 0).slice(0, 10),
    durationMinutes: 15,
    priority: 'low',
    sourceAccountId: personal.id
  });

  mirrorRepo.upsertRule({
    id: 'demo-mirror-1',
    sourceCalendarId: personalCal.id,
    targetCalendarId: workCal.id,
    label: 'Busy',
    enabled: true
  });

  repos.accountsRepo.recalculateFolderCounts();
}

export function resetDemoWorkspace(repos: DemoRepos): void {
  removeDemoAccounts(repos.accountsRepo);
  seedDemoWorkspace(repos);
}

export function removeDemoAccounts(accountsRepo: AccountsRepo): void {
  accountsRepo.deleteByProviderType('demo');
}
