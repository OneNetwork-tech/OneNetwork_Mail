export type ProviderType =
  | 'demo'
  | 'imap_smtp'
  | 'caldav_only'
  | 'ics_feed'
  | 'google_oauth'
  | 'microsoft_oauth';

export interface AccountCapabilities {
  mail: boolean;
  calendar: boolean;
}

export interface ImapConfig {
  host: string;
  port: number;
  secure: boolean;
  username: string;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  username: string;
}

export interface CalDavConfig {
  serverUrl: string;
  username: string;
}

export interface AccountConfig {
  imap?: ImapConfig;
  smtp?: SmtpConfig;
  caldav?: CalDavConfig;
  icsFeedUrl?: string;
  oauthProvider?: 'google' | 'microsoft';
  microsoftTenant?: string;
  presetId?: string;
}

export interface OAuthTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  scope?: string;
}

export interface AccountSecretBundle {
  imapPassword?: string;
  smtpPassword?: string;
  caldavPassword?: string;
  oauthTokens?: OAuthTokens;
}

export interface Account {
  id: string;
  name: string;
  email: string;
  providerType: ProviderType;
  capabilities: AccountCapabilities;
  color: string;
  avatarInitials: string;
  config: AccountConfig;
  credentialRef: string | null;
  syncEnabled: boolean;
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
}

export interface AccountInput {
  id?: string;
  name: string;
  email: string;
  providerType: ProviderType;
  capabilities: AccountCapabilities;
  color: string;
  avatarInitials?: string;
  config: AccountConfig;
  secrets?: AccountSecretBundle;
  syncEnabled?: boolean;
}

export type FolderRole = 'inbox' | 'sent' | 'drafts' | 'archive' | 'trash' | 'spam' | 'custom';

export interface Folder {
  id: string;
  accountId: string;
  remoteId: string;
  name: string;
  role: FolderRole;
  unreadCount: number;
  totalCount: number;
  syncCursor: string | null;
}

export interface EmailAddress {
  name?: string;
  email: string;
}

export type RsvpStatus = 'accepted' | 'tentative' | 'declined' | 'needs_action';

export interface Message {
  id: string;
  accountId: string;
  folderId: string;
  remoteUid: string | null;
  messageIdHeader: string | null;
  threadId: string;
  subject: string;
  fromName: string;
  fromEmail: string;
  to: EmailAddress[];
  cc: EmailAddress[];
  bcc: EmailAddress[];
  snippet: string;
  bodyText: string;
  bodyHtml: string;
  date: string;
  isRead: boolean;
  isStarred: boolean;
  isPinned: boolean;
  isFocused: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  isDraft: boolean;
  snoozedUntil: string | null;
  hasAttachments: boolean;
  icsPayload: string | null;
  icsRsvpStatus: RsvpStatus | null;
  listUnsubscribeUrl?: string | null;
  listUnsubscribePost?: boolean;
  createdAt: string;
}

export interface SanitizedMessage extends Message {
  sanitizedHtml: string;
  blockedRemoteCount: number;
  senderTrusted: boolean;
  attachments: Attachment[];
}

export interface ThreadSummary {
  threadId: string;
  accountId: string;
  accountColor: string;
  accountEmail: string;
  subject: string;
  snippet: string;
  latestDate: string;
  participants: EmailAddress[];
  messageCount: number;
  unreadCount: number;
  isStarred: boolean;
  isPinned: boolean;
  isFocused: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  isDraft: boolean;
  snoozedUntil: string | null;
  hasAttachments: boolean;
  hasInvite: boolean;
  latestMessageId: string;
  labels?: Label[];
  isVip?: boolean;
  followUpId?: string | null;
  followUpStatus?: FollowUpStatus | null;
  followUpRemindAt?: string | null;
}

export interface Attachment {
  id: string;
  messageId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  localPath: string | null;
  contentId: string | null;
  remotePartId?: string | null;
  isDownloaded: boolean;
}

export interface Calendar {
  id: string;
  accountId: string;
  remoteId: string;
  name: string;
  color: string;
  isVisible: boolean;
  isPrimary: boolean;
  readOnly: boolean;
  ctag: string | null;
}

export interface EventAttendee {
  name?: string;
  email: string;
  status: RsvpStatus;
  organizer?: boolean;
}

export type EventStatus = 'confirmed' | 'tentative' | 'cancelled';

export interface CalendarEvent {
  id: string;
  accountId: string;
  calendarId: string;
  remoteUid: string | null;
  etag: string | null;
  title: string;
  description: string;
  location: string;
  meetingUrl: string | null;
  startAt: string;
  endAt: string;
  baseStartAt?: string;
  baseEndAt?: string;
  isAllDay: boolean;
  timezone: string;
  rrule: string | null;
  exdates?: string[];
  parentEventId?: string | null;
  recurrenceId?: string | null;
  mirrorRuleId?: string | null;
  mirrorSourceEventId?: string | null;
  status: EventStatus;
  rsvpStatus: RsvpStatus;
  attendees: EventAttendee[];
  reminderMinutes: number | null;
  sourceMessageId: string | null;
  updatedAt: string;
}

export interface ExpandedEventOccurrence {
  occurrenceId: string;
  eventId: string;
  accountId: string;
  calendarId: string;
  calendarColor: string;
  calendarName: string;
  accountName: string;
  title: string;
  description: string;
  location: string;
  meetingUrl: string | null;
  startAt: string;
  endAt: string;
  baseStartAt?: string;
  baseEndAt?: string;
  isAllDay: boolean;
  isRecurring: boolean;
  rrule: string | null;
  exdates?: string[];
  parentEventId?: string | null;
  recurrenceId?: string | null;
  mirrorRuleId?: string | null;
  mirrorSourceEventId?: string | null;
  status: EventStatus;
  rsvpStatus: RsvpStatus;
  attendees: EventAttendee[];
  reminderMinutes: number | null;
  sourceMessageId: string | null;
  conflictCount: number;
  conflictingEventIds: string[];
}

export type OutboxEntityType = 'mail' | 'event' | 'rsvp';

export interface OutboxMutation {
  id: string;
  accountId: string;
  entityType: OutboxEntityType;
  action: string;
  payload: Record<string, unknown>;
  attempts: number;
  lastError: string | null;
  nextRetryAt: string;
  createdAt: string;
}

export interface SenderSummary {
  email: string;
  name: string;
  messageCount: number;
  lastInteractionAt: string;
  accountIds: string[];
  isTrusted: boolean;
}

export type MailSmartView =
  | 'unified_inbox'
  | 'pinned'
  | 'snoozed'
  | 'follow_ups'
  | 'scheduled'
  | 'sent'
  | 'drafts'
  | 'archive'
  | 'trash'
  | 'folder'
  | 'label';

export type MailFilterMode = 'all' | 'focused' | 'other' | 'unread' | 'attachments';

export interface ThreadListQuery {
  smartView: MailSmartView;
  folderId?: string;
  labelId?: string;
  accountIds?: string[];
  filterMode?: MailFilterMode;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface SendMailInput {
  accountId: string;
  to: EmailAddress[];
  cc?: EmailAddress[];
  bcc?: EmailAddress[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  inReplyToThreadId?: string;
  draftId?: string;
  attachments?: Array<{ filename: string; path: string; mimeType?: string }>;
  followUpRemindAt?: string | null;
  autoSubmitted?: boolean;
}

export interface SaveDraftInput {
  id?: string;
  accountId: string;
  to: EmailAddress[];
  cc?: EmailAddress[];
  bcc?: EmailAddress[];
  subject: string;
  bodyHtml: string;
  bodyText: string;
  threadId?: string;
}

export interface SaveEventInput {
  id?: string;
  accountId: string;
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  meetingUrl?: string | null;
  startAt: string;
  endAt: string;
  isAllDay?: boolean;
  timezone?: string;
  rrule?: string | null;
  status?: EventStatus;
  rsvpStatus?: RsvpStatus;
  attendees?: EventAttendee[];
  reminderMinutes?: number | null;
  sourceMessageId?: string | null;
}

export interface AppSettings {
  theme: 'dark' | 'light';
  density: 'comfortable' | 'compact';
  syncIntervalMinutes: number;
  syncWindowDays: number;
  syncMaxMessagesPerFolder: number;
  closeToTray: boolean;
  blockRemoteImagesByDefault: boolean;
  googleClientId: string;
  googleClientSecretConfigured: boolean;
  microsoftClientId: string;
  microsoftTenant: string;
  startWithWindows?: boolean;
  undoSendSeconds?: number;
  aiProvider?: AiProvider;
  aiModel?: string;
  aiBaseUrl?: string;
  aiApiKeyConfigured?: boolean;
  secondaryTimezone?: string;
  focusTimeCalendarId?: string;
  focusTimeDailyMinutes?: number;
  focusTimeStartHour?: number;
  focusTimeEndHour?: number;
  openBriefingOnStartup?: boolean;
  appLockEnabled?: boolean;
  appLockIdleMinutes?: number;
  updateFeedUrl?: string;
  mobileCompanionEnabled?: boolean;
  mobileCompanionPort?: number;
}

export interface UpdateSettingsInput
  extends Partial<
    Omit<
      AppSettings,
      'googleClientSecretConfigured' | 'aiApiKeyConfigured' | 'appLockEnabled'
    >
  > {
  googleClientSecret?: string;
  aiApiKey?: string;
}

export type MailRuleMatchField =
  | 'from_email'
  | 'from_domain'
  | 'subject'
  | 'from_name'
  | 'has_attachment'
  | 'account_id';

export type MailRuleOperator = 'contains' | 'not_contains' | 'equals';
export type MailRuleMatchMode = 'all' | 'any';

export interface MailRuleCondition {
  field: MailRuleMatchField;
  operator: MailRuleOperator;
  value: string;
}

export interface MailRuleAction {
  isArchived?: boolean;
  isStarred?: boolean;
  isPinned?: boolean;
  isRead?: boolean;
  isFocused?: boolean;
  isTrashed?: boolean;
  applyLabelId?: string;
  applyLabelIds?: string[];
}

export interface MailRule {
  id: string;
  name: string;
  enabled: boolean;
  matchField: MailRuleMatchField;
  matchValue: string;
  matchMode?: MailRuleMatchMode;
  conditions?: MailRuleCondition[];
  actions: MailRuleAction;
  createdAt: string;
}

export interface MailRuleInput {
  id?: string;
  name: string;
  enabled: boolean;
  matchField: MailRuleMatchField;
  matchValue: string;
  matchMode?: MailRuleMatchMode;
  conditions?: MailRuleCondition[];
  actions: MailRuleAction;
}

export interface ScheduledSend {
  id: string;
  accountId: string;
  sendAt: string;
  status: 'pending' | 'sending' | 'sent' | 'cancelled' | 'failed';
  payload: SendMailInput;
  lastError: string | null;
  createdAt: string;
}

export interface FreeSlot {
  startAt: string;
  endAt: string;
  durationMinutes: number;
}

export type AiProvider = 'local' | 'gemini' | 'openai';

export interface AiSummaryResult {
  summary: string;
  actionItems: string[];
  usedLocalFallback: boolean;
}

export interface AiDraftResult {
  bodyText: string;
  usedLocalFallback: boolean;
}

export interface MeetingBriefResult {
  summary: string;
  highlights: string[];
  usedLocalFallback: boolean;
}

export interface MeetingPrepContext {
  recentEmails: Array<{
    id: string;
    threadId: string;
    subject: string;
    fromName: string;
    fromEmail: string;
    date: string;
    snippet: string;
  }>;
}

export interface SyncStatusEvent {
  accountId: string | 'all';
  state: 'idle' | 'syncing' | 'error' | 'reauth_required';
  message?: string;
  lastSyncedAt?: string;
}

export interface SyncConflictEvent {
  accountId: string;
  entityType: 'event';
  entityId: string;
  title: string;
  message: string;
  localCopy: Record<string, unknown>;
}

export interface UnifiedSearchResults {
  messages: ThreadSummary[];
  events: CalendarEvent[];
}

export interface ConnectionTestResult {
  ok: boolean;
  mailOk?: boolean;
  calendarOk?: boolean;
  error?: string;
}

export interface ParsedIcsEvent {
  uid: string;
  sequence: number;
  title: string;
  description: string;
  location: string;
  meetingUrl: string | null;
  startAt: string;
  endAt: string;
  baseStartAt?: string;
  baseEndAt?: string;
  isAllDay: boolean;
  rrule: string | null;
  organizerEmail: string | null;
  organizerName: string | null;
  attendees: EventAttendee[];
  method: string | null;
}

// Milestone 1 (Meridian 2.0.0) Mail Power Types
export interface EmailSignature {
  id: string;
  accountId: string;
  name: string;
  html: string;
  isDefault: boolean;
  updatedAt: string;
}

export interface EmailSignatureInput {
  id?: string;
  accountId: string;
  name: string;
  html: string;
  isDefault?: boolean;
}

export interface EmailTemplate {
  id: string;
  name: string;
  shortcut: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  updatedAt: string;
}

export interface EmailTemplateInput {
  id?: string;
  name: string;
  shortcut: string;
  subject?: string;
  bodyHtml: string;
  bodyText: string;
}

export type FollowUpStatus = 'pending' | 'due' | 'replied' | 'dismissed';

export interface FollowUp {
  id: string;
  accountId: string;
  threadId: string;
  messageId: string;
  subject: string;
  recipientEmail: string;
  remindAt: string;
  status: FollowUpStatus;
  createdAt: string;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  threadCount?: number;
  createdAt: string;
}

export interface LabelInput {
  id?: string;
  name: string;
  color: string;
}

export interface Contact {
  id: string;
  email: string;
  name: string;
  company: string;
  phone: string;
  notes: string;
  isVip: boolean;
  updatedAt: string;
}

export interface ContactInput {
  id?: string;
  email: string;
  name: string;
  company?: string;
  phone?: string;
  notes?: string;
  isVip?: boolean;
}

export interface PersonSummary extends SenderSummary {
  contactId: string | null;
  company: string;
  phone: string;
  notes: string;
  isVip: boolean;
}

export interface PopoutComposerPayload {
  accountId: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  bodyText: string;
  bodyHtml: string;
  inReplyToThreadId?: string;
  draftId?: string;
  attachments?: Array<{ filename: string; path: string; sizeBytes?: number }>;
  followUpDays?: number;
  activeSignatureId?: string | null;
  mode: 'new' | 'reply' | 'reply_all' | 'forward';
}

export type PopoutRequest =
  | { kind: 'composer'; draft?: Partial<PopoutComposerPayload> }
  | { kind: 'thread'; threadId: string };

export interface UndoSendQueuedEvent {
  id: string;
  subject: string;
  sendAt: string;
  payload: SendMailInput;
}

// Milestone 2 (Meridian 2.0.0) Calendar & Time Mastery Types
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'done';

export interface TaskItem {
  id: string;
  title: string;
  notes: string;
  dueDate: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  durationMinutes: number;
  sourceMessageId: string | null;
  scheduledEventId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskInput {
  id?: string;
  title: string;
  notes?: string;
  dueDate?: string | null;
  priority?: TaskPriority;
  status?: TaskStatus;
  durationMinutes?: number;
  sourceMessageId?: string | null;
  scheduledEventId?: string | null;
}

export interface BusyMirrorRule {
  id: string;
  sourceCalendarId: string;
  targetCalendarId: string;
  label: string;
  enabled: boolean;
  createdAt: string;
}

export interface BusyMirrorRuleInput {
  id?: string;
  sourceCalendarId: string;
  targetCalendarId: string;
  label?: string;
  enabled?: boolean;
}

// Milestone 3 (Meridian 2.0.0) Proactive AI & Automation Types
export interface OutOfOfficeConfig {
  accountId: string;
  enabled: boolean;
  sessionId: string;
  enabledAt: string;
  startAt: string;
  endAt: string;
  subject: string;
  bodyText: string;
  internalOnly: boolean;
  remoteSyncedAt: string | null;
  updatedAt: string;
}

export interface OutOfOfficeInput {
  accountId: string;
  enabled: boolean;
  startAt: string;
  endAt: string;
  subject: string;
  bodyText: string;
  internalOnly?: boolean;
}

export interface OutOfOfficeSaveResult {
  config: OutOfOfficeConfig;
  syncedRemote: boolean;
  remoteStillActive?: boolean;
  remoteNote?: string;
}

export interface DailyBriefingData {
  generatedAt: string;
  greeting: string;
  summary: string;
  usedLocalFallback: boolean;
  stats: {
    meetingsToday: number;
    conflictCount: number;
    unreadVipCount: number;
    dueFollowUpCount: number;
    openTasksCount: number;
    highPriorityTasksCount: number;
  };
  meetings: ExpandedEventOccurrence[];
  vipUnreadThreads: ThreadSummary[];
  dueFollowUps: FollowUp[];
  priorityTasks: TaskItem[];
}

// Milestone 4 (Meridian 2.0.0) Security, Backup & Release Types
export interface AppLockVerifyResult {
  ok: boolean;
  remainingAttempts?: number;
  lockedUntilMs?: number;
  error?: string;
}

export interface BackupRestoreResult {
  ok: boolean;
  restoredCounts: {
    settings: number;
    labels: number;
    contacts: number;
    signatures: number;
    templates: number;
    rules: number;
    tasks: number;
    mirrorRules: number;
    oooConfigs: number;
    trustedSenders: number;
  };
}

export interface AppUpdateCheckResult {
  currentVersion: string;
  latestVersion: string | null;
  updateAvailable: boolean;
  releaseUrl: string | null;
  releaseNotes: string | null;
  checkedAt: string;
  error?: string;
}

export interface MobileCompanionStatus {
  running: boolean;
  port: number;
  urls: string[];
  primaryUrl: string | null;
  token: string | null;
}
