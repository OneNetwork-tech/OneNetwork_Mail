import type {
  Account,
  AccountInput,
  AiDraftResult,
  AiSummaryResult,
  AppLockVerifyResult,
  AppSettings,
  AppUpdateCheckResult,
  Attachment,
  BackupRestoreResult,
  BusyMirrorRule,
  BusyMirrorRuleInput,
  Calendar,
  CalendarEvent,
  ConnectionTestResult,
  Contact,
  ContactInput,
  DailyBriefingData,
  EmailSignature,
  EmailSignatureInput,
  EmailTemplate,
  EmailTemplateInput,
  ExpandedEventOccurrence,
  Folder,
  FollowUp,
  FollowUpStatus,
  FreeSlot,
  Label,
  LabelInput,
  MailRule,
  MailRuleInput,
  MeetingBriefResult,
  MeetingPrepContext,
  MobileCompanionStatus,
  OutOfOfficeConfig,
  OutOfOfficeInput,
  OutOfOfficeSaveResult,
  OutboxMutation,
  PersonSummary,
  PopoutComposerPayload,
  PopoutRequest,
  RsvpStatus,
  SanitizedMessage,
  SaveDraftInput,
  SaveEventInput,
  ScheduledSend,
  SenderSummary,
  SendMailInput,
  SyncConflictEvent,
  SyncStatusEvent,
  TaskInput,
  TaskItem,
  ThreadListQuery,
  ThreadSummary,
  UndoSendQueuedEvent,
  UnifiedSearchResults,
  UpdateSettingsInput
} from './types';

export const IPC_CHANNELS = Object.freeze({
  ACCOUNTS_LIST: 'accounts:list',
  ACCOUNTS_SAVE: 'accounts:save',
  ACCOUNTS_DELETE: 'accounts:delete',
  ACCOUNTS_TEST: 'accounts:test',
  ACCOUNTS_OAUTH_START: 'accounts:oauthStart',
  FOLDERS_LIST: 'folders:list',

  MAIL_LIST_THREADS: 'mail:listThreads',
  MAIL_GET_THREAD: 'mail:getThread',
  MAIL_UPDATE_FLAGS: 'mail:updateFlags',
  MAIL_BULK_UPDATE_FLAGS: 'mail:bulkUpdateFlags',
  MAIL_SNOOZE: 'mail:snooze',
  MAIL_SEND: 'mail:send',
  MAIL_SCHEDULE_SEND: 'mail:scheduleSend',
  MAIL_CANCEL_SCHEDULED: 'mail:cancelScheduled',
  MAIL_LIST_SCHEDULED: 'mail:listScheduled',
  MAIL_RESCHEDULE_SEND: 'mail:rescheduleSend',
  MAIL_SEND_SCHEDULED_NOW: 'mail:sendScheduledNow',
  OUTBOX_LIST: 'outbox:list',
  OUTBOX_RETRY: 'outbox:retry',
  OUTBOX_DISCARD: 'outbox:discard',
  MAIL_UNSUBSCRIBE: 'mail:unsubscribe',
  MAIL_SAVE_DRAFT: 'mail:saveDraft',
  MAIL_DELETE_DRAFT: 'mail:deleteDraft',
  MAIL_RSVP_INVITE: 'mail:rsvpInvite',
  MAIL_LOAD_OLDER: 'mail:loadOlder',
  MAIL_DOWNLOAD_ATTACHMENT: 'mail:downloadAttachment',
  MAIL_OPEN_ATTACHMENT: 'mail:openAttachment',
  MAIL_REVEAL_ATTACHMENT: 'mail:revealAttachment',
  MAIL_PICK_ATTACHMENTS: 'mail:pickAttachments',

  SIGNATURES_LIST: 'signatures:list',
  SIGNATURES_SAVE: 'signatures:save',
  SIGNATURES_DELETE: 'signatures:delete',
  TEMPLATES_LIST: 'templates:list',
  TEMPLATES_SAVE: 'templates:save',
  TEMPLATES_DELETE: 'templates:delete',

  FOLLOWUPS_LIST: 'followups:list',
  FOLLOWUPS_DISMISS: 'followups:dismiss',
  FOLLOWUPS_SNOOZE: 'followups:snooze',

  LABELS_LIST: 'labels:list',
  LABELS_SAVE: 'labels:save',
  LABELS_DELETE: 'labels:delete',
  LABELS_GET_THREAD: 'labels:getThread',
  LABELS_SET_THREAD: 'labels:setThread',
  LABELS_ADD_THREADS: 'labels:addThreads',
  LABELS_REMOVE_THREADS: 'labels:removeThreads',

  CONTACTS_LIST_PEOPLE: 'contacts:listPeople',
  CONTACTS_SAVE: 'contacts:save',
  CONTACTS_DELETE: 'contacts:delete',
  CONTACTS_TOGGLE_VIP: 'contacts:toggleVip',

  RULES_LIST: 'rules:list',
  RULES_SAVE: 'rules:save',
  RULES_DELETE: 'rules:delete',
  RULES_RUN_ALL: 'rules:runAll',

  CALENDAR_LIST: 'calendar:list',
  CALENDAR_SET_VISIBILITY: 'calendar:setVisibility',
  CALENDAR_LIST_EVENTS: 'calendar:listEvents',
  CALENDAR_SAVE_EVENT: 'calendar:saveEvent',
  CALENDAR_DELETE_EVENT: 'calendar:deleteEvent',
  CALENDAR_SAVE_OCCURRENCE_EXCEPTION: 'calendar:saveOccurrenceException',
  CALENDAR_DELETE_OCCURRENCE: 'calendar:deleteOccurrence',
  CALENDAR_FREE_SLOTS: 'calendar:freeSlots',
  CALENDAR_MEETING_PREP: 'calendar:meetingPrep',
  CALENDAR_SCHEDULE_FOCUS_TIME: 'calendar:scheduleFocusTime',
  CALENDAR_IMPORT_ICS: 'calendar:importIcs',
  CALENDAR_EXPORT_ICS: 'calendar:exportIcs',

  TASKS_LIST: 'tasks:list',
  TASKS_SAVE: 'tasks:save',
  TASKS_TOGGLE: 'tasks:toggle',
  TASKS_DELETE: 'tasks:delete',
  TASKS_SCHEDULE_ON_SLOT: 'tasks:scheduleOnSlot',

  MIRROR_RULES_LIST: 'mirror:listRules',
  MIRROR_RULES_SAVE: 'mirror:saveRule',
  MIRROR_RULES_DELETE: 'mirror:deleteRule',
  MIRROR_SYNC_NOW: 'mirror:syncNow',

  BRIEFING_GET: 'briefing:get',
  OOO_LIST: 'ooo:list',
  OOO_SAVE: 'ooo:save',

  SECURITY_SET_PIN: 'security:setPin',
  SECURITY_DISABLE_PIN: 'security:disablePin',
  SECURITY_VERIFY_PIN: 'security:verifyPin',
  SECURITY_LOCK: 'security:lock',
  SECURITY_STATUS: 'security:status',
  BACKUP_EXPORT: 'backup:export',
  BACKUP_RESTORE: 'backup:restore',
  APP_GET_VERSION: 'app:getVersion',
  APP_CHECK_UPDATES: 'app:checkUpdates',
  COMPANION_STATUS: 'companion:status',
  COMPANION_START: 'companion:start',
  COMPANION_STOP: 'companion:stop',
  COMPANION_ROTATE_TOKEN: 'companion:rotateToken',

  AI_SUMMARIZE_THREAD: 'ai:summarizeThread',
  AI_DRAFT_REPLY: 'ai:draftReply',
  AI_MEETING_BRIEF: 'ai:meetingBrief',

  WINDOW_MINIMIZE: 'window:minimize',
  WINDOW_TOGGLE_MAXIMIZE: 'window:toggleMaximize',
  WINDOW_CLOSE: 'window:close',
  WINDOW_IS_MAXIMIZED: 'window:isMaximized',
  WINDOW_OPEN_POPOUT: 'window:openPopout',
  WINDOW_CONSUME_POPOUT_DRAFT: 'window:consumePopoutDraft',

  SEARCH_UNIFIED: 'search:unified',
  SENDERS_LIST: 'senders:list',
  SENDERS_SET_TRUSTED: 'senders:setTrusted',

  SETTINGS_GET: 'settings:get',
  SETTINGS_UPDATE: 'settings:update',

  SYNC_NOW: 'sync:now',
  DEMO_RESET: 'demo:reset',
  DEMO_REMOVE: 'demo:remove',
  SHELL_OPEN_EXTERNAL: 'shell:openExternal'
});

export const IPC_EVENTS = Object.freeze({
  SYNC_STATUS: 'sync:status',
  SYNC_CONFLICT: 'sync:conflict',
  MAIL_UPDATED: 'mail:updated',
  CALENDAR_UPDATED: 'calendar:updated',
  TRAY_ACTION: 'tray:action',
  UNDO_SEND_QUEUED: 'mail:undoSendQueued',
  WINDOW_MAXIMIZED: 'window:maximized',
  APP_LOCK_CHANGED: 'security:lockChanged'
});

export type TrayAction = 'compose' | 'new_event' | 'sync';

export interface MessageFlagPatch {
  isRead?: boolean;
  isStarred?: boolean;
  isPinned?: boolean;
  isFocused?: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
}

export interface MeridianApi {
  platform?: NodeJS.Platform;
  listAccounts(): Promise<Account[]>;
  saveAccount(input: AccountInput): Promise<Account>;
  deleteAccount(accountId: string): Promise<void>;
  testAccountConnection(input: AccountInput): Promise<ConnectionTestResult>;
  startOAuthLogin(provider: 'google' | 'microsoft', options?: { color?: string; name?: string }): Promise<Account>;
  listFolders(accountId?: string): Promise<Folder[]>;

  listThreads(query: ThreadListQuery): Promise<ThreadSummary[]>;
  getThread(threadId: string, options?: { allowRemoteImages?: boolean }): Promise<SanitizedMessage[]>;
  updateThreadFlags(threadId: string, patch: MessageFlagPatch): Promise<void>;
  bulkUpdateThreadFlags?(threadIds: string[], patch: MessageFlagPatch): Promise<{ affected: number }>;
  snoozeThread(threadId: string, untilIso: string | null): Promise<void>;
  sendMail(input: SendMailInput): Promise<{ messageId: string }>;
  scheduleSend?(
    input: SendMailInput,
    sendAtIso: string,
    opts?: { isUndoGrace?: boolean }
  ): Promise<ScheduledSend>;
  cancelScheduledSend?(scheduledId: string): Promise<{ cancelled: boolean }>;
  listScheduledSends?(): Promise<ScheduledSend[]>;
  rescheduleScheduledSend?(scheduledId: string, newSendAtIso: string): Promise<{ updated: boolean }>;
  sendScheduledNow?(scheduledId: string): Promise<{ sent: boolean }>;
  listOutboxMutations?(): Promise<OutboxMutation[]>;
  retryOutboxMutation?(mutationId: string): Promise<void>;
  discardOutboxMutation?(mutationId: string): Promise<void>;
  unsubscribeMessage?(messageId: string): Promise<{ ok: boolean; method: 'post' | 'browser'; message: string }>;
  saveDraft(input: SaveDraftInput): Promise<{ draftId: string }>;
  deleteDraft(draftId: string): Promise<void>;
  rsvpInvite(messageId: string, status: RsvpStatus): Promise<{ eventId: string | null }>;
  loadOlderMessages(accountId: string, folderId: string): Promise<{ added: number }>;
  downloadAttachment(attachmentId: string): Promise<Attachment>;
  openAttachment?(attachmentId: string): Promise<void>;
  revealAttachment?(attachmentId: string): Promise<void>;
  pickAttachments(): Promise<Array<{ filename: string; path: string; sizeBytes: number }>>;

  listSignatures?(accountId?: string): Promise<EmailSignature[]>;
  saveSignature?(input: EmailSignatureInput): Promise<EmailSignature>;
  deleteSignature?(signatureId: string): Promise<void>;
  listTemplates?(): Promise<EmailTemplate[]>;
  saveTemplate?(input: EmailTemplateInput): Promise<EmailTemplate>;
  deleteTemplate?(templateId: string): Promise<void>;

  listFollowUps?(status?: FollowUpStatus): Promise<FollowUp[]>;
  dismissFollowUp?(followUpId: string): Promise<void>;
  snoozeFollowUp?(followUpId: string, newRemindAtIso: string): Promise<void>;

  listLabels?(): Promise<Label[]>;
  saveLabel?(input: LabelInput): Promise<Label>;
  deleteLabel?(labelId: string): Promise<void>;
  getThreadLabels?(threadId: string): Promise<Label[]>;
  setThreadLabels?(threadId: string, labelIds: string[]): Promise<void>;
  addLabelToThreads?(threadIds: string[], labelId: string): Promise<void>;
  removeLabelFromThreads?(threadIds: string[], labelId: string): Promise<void>;

  listPeople?(query?: string): Promise<PersonSummary[]>;
  saveContact?(input: ContactInput): Promise<Contact>;
  deleteContact?(contactId: string): Promise<void>;
  toggleVip?(email: string, isVip: boolean, fallbackName?: string): Promise<Contact>;

  listRules?(): Promise<MailRule[]>;
  saveRule?(input: MailRuleInput): Promise<MailRule>;
  deleteRule?(ruleId: string): Promise<void>;
  runRulesOnInbox?(): Promise<{ affected: number }>;

  listCalendars(accountId?: string): Promise<Calendar[]>;
  setCalendarVisibility(calendarId: string, isVisible: boolean): Promise<void>;
  listEventsInRange(rangeStartIso: string, rangeEndIso: string, accountIds?: string[]): Promise<ExpandedEventOccurrence[]>;
  saveEvent(input: SaveEventInput): Promise<CalendarEvent>;
  deleteEvent(eventId: string): Promise<void>;
  saveOccurrenceException?(
    masterEventId: string,
    originalStartIso: string,
    override: SaveEventInput
  ): Promise<CalendarEvent>;
  deleteOccurrence?(masterEventId: string, occurrenceStartIso: string): Promise<void>;
  findFreeSlots?(options?: { days?: number; minDurationMinutes?: number }): Promise<{
    slots: FreeSlot[];
    formattedText: string;
  }>;
  getMeetingPrep?(attendeeEmails: string[]): Promise<MeetingPrepContext>;
  scheduleFocusTime?(options?: { days?: number }): Promise<{ scheduled: number }>;
  importIcs(accountId: string, calendarId: string, icsText?: string): Promise<{ imported: number }>;
  exportIcs(calendarId?: string): Promise<{ icsText: string; savedPath?: string }>;

  listTasks?(filter?: { status?: 'todo' | 'done' | 'all' }): Promise<TaskItem[]>;
  saveTask?(input: TaskInput): Promise<TaskItem>;
  toggleTask?(taskId: string): Promise<TaskItem | null>;
  deleteTask?(taskId: string): Promise<void>;
  scheduleTaskOnSlot?(
    taskId: string,
    calendarId: string,
    startIso: string
  ): Promise<{ task: TaskItem; event: CalendarEvent }>;

  listMirrorRules?(): Promise<BusyMirrorRule[]>;
  saveMirrorRule?(input: BusyMirrorRuleInput): Promise<BusyMirrorRule>;
  deleteMirrorRule?(ruleId: string): Promise<void>;
  syncBusyMirrors?(): Promise<{ created: number; updated: number; deleted: number }>;

  getDailyBriefing?(options?: { enhanceWithAi?: boolean }): Promise<DailyBriefingData>;
  listOooConfigs?(): Promise<OutOfOfficeConfig[]>;
  saveOooConfig?(input: OutOfOfficeInput): Promise<OutOfOfficeSaveResult>;

  setAppLockPin?(pin: string, idleMinutes?: number, currentPin?: string): Promise<{ enabled: boolean }>;
  disableAppLockPin?(currentPin: string): Promise<{ enabled: boolean }>;
  verifyAppLockPin?(pin: string): Promise<AppLockVerifyResult>;
  lockApp?(): Promise<{ locked: boolean }>;
  getAppLockStatus?(): Promise<{ enabled: boolean; locked: boolean }>;
  exportEncryptedBackup?(password: string): Promise<{ savedPath?: string; cancelled?: boolean }>;
  restoreEncryptedBackup?(password: string): Promise<BackupRestoreResult & { cancelled?: boolean }>;
  getAppVersion?(): Promise<string>;
  checkForUpdates?(): Promise<AppUpdateCheckResult>;
  getCompanionStatus?(): Promise<MobileCompanionStatus>;
  startCompanionServer?(port?: number): Promise<MobileCompanionStatus>;
  stopCompanionServer?(): Promise<MobileCompanionStatus>;
  rotateCompanionToken?(): Promise<MobileCompanionStatus>;

  summarizeThread?(threadId: string): Promise<AiSummaryResult>;
  draftReply?(threadId: string, tone?: 'concise' | 'friendly' | 'formal'): Promise<AiDraftResult>;
  generateMeetingBrief?(eventTitle: string, attendeeEmails: string[]): Promise<MeetingBriefResult>;

  windowMinimize?(): Promise<void>;
  windowToggleMaximize?(): Promise<boolean>;
  windowClose?(): Promise<void>;
  windowIsMaximized?(): Promise<boolean>;
  openPopout?(request: PopoutRequest): Promise<void>;
  consumePopoutDraft?(token: string): Promise<Partial<PopoutComposerPayload> | null>;

  unifiedSearch(query: string, filters?: { accountIds?: string[] }): Promise<UnifiedSearchResults>;
  listSenders(query?: string): Promise<SenderSummary[]>;
  setSenderTrusted(email: string, trusted: boolean): Promise<void>;

  getSettings(): Promise<AppSettings>;
  updateSettings(patch: UpdateSettingsInput): Promise<AppSettings>;

  syncNow(accountId?: string): Promise<void>;
  resetDemoWorkspace(): Promise<void>;
  removeDemoAccounts(): Promise<void>;
  openExternalUrl(url: string): Promise<void>;

  onSyncStatus(cb: (event: SyncStatusEvent) => void): () => void;
  onSyncConflict(cb: (event: SyncConflictEvent) => void): () => void;
  onMailUpdated(cb: () => void): () => void;
  onCalendarUpdated(cb: () => void): () => void;
  onTrayAction(cb: (action: TrayAction) => void): () => void;
  onUndoSendQueued?(cb: (event: UndoSendQueuedEvent) => void): () => void;
  onWindowMaximized?(cb: (isMaximized: boolean) => void): () => void;
  onAppLockChanged?(cb: (locked: boolean) => void): () => void;
}
