import type {
  Account,
  AccountInput,
  AppSettings,
  Attachment,
  Calendar,
  CalendarEvent,
  ConnectionTestResult,
  ExpandedEventOccurrence,
  Folder,
  RsvpStatus,
  SanitizedMessage,
  SaveDraftInput,
  SaveEventInput,
  SenderSummary,
  SendMailInput,
  SyncConflictEvent,
  SyncStatusEvent,
  ThreadListQuery,
  ThreadSummary,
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
  MAIL_SNOOZE: 'mail:snooze',
  MAIL_SEND: 'mail:send',
  MAIL_SAVE_DRAFT: 'mail:saveDraft',
  MAIL_DELETE_DRAFT: 'mail:deleteDraft',
  MAIL_RSVP_INVITE: 'mail:rsvpInvite',
  MAIL_LOAD_OLDER: 'mail:loadOlder',
  MAIL_DOWNLOAD_ATTACHMENT: 'mail:downloadAttachment',
  MAIL_PICK_ATTACHMENTS: 'mail:pickAttachments',

  CALENDAR_LIST: 'calendar:list',
  CALENDAR_SET_VISIBILITY: 'calendar:setVisibility',
  CALENDAR_LIST_EVENTS: 'calendar:listEvents',
  CALENDAR_SAVE_EVENT: 'calendar:saveEvent',
  CALENDAR_DELETE_EVENT: 'calendar:deleteEvent',
  CALENDAR_IMPORT_ICS: 'calendar:importIcs',
  CALENDAR_EXPORT_ICS: 'calendar:exportIcs',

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
  TRAY_ACTION: 'tray:action'
});

export type TrayAction = 'compose' | 'new_event' | 'sync';

export interface MessageFlagPatch {
  isRead?: boolean;
  isStarred?: boolean;
  isPinned?: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
}

export interface MeridianApi {
  listAccounts(): Promise<Account[]>;
  saveAccount(input: AccountInput): Promise<Account>;
  deleteAccount(accountId: string): Promise<void>;
  testAccountConnection(input: AccountInput): Promise<ConnectionTestResult>;
  startOAuthLogin(provider: 'google' | 'microsoft', options?: { color?: string; name?: string }): Promise<Account>;
  listFolders(accountId?: string): Promise<Folder[]>;

  listThreads(query: ThreadListQuery): Promise<ThreadSummary[]>;
  getThread(threadId: string, options?: { allowRemoteImages?: boolean }): Promise<SanitizedMessage[]>;
  updateThreadFlags(threadId: string, patch: MessageFlagPatch): Promise<void>;
  snoozeThread(threadId: string, untilIso: string | null): Promise<void>;
  sendMail(input: SendMailInput): Promise<{ messageId: string }>;
  saveDraft(input: SaveDraftInput): Promise<{ draftId: string }>;
  deleteDraft(draftId: string): Promise<void>;
  rsvpInvite(messageId: string, status: RsvpStatus): Promise<{ eventId: string | null }>;
  loadOlderMessages(accountId: string, folderId: string): Promise<{ added: number }>;
  downloadAttachment(attachmentId: string): Promise<Attachment>;
  pickAttachments(): Promise<Array<{ filename: string; path: string; sizeBytes: number }>>;

  listCalendars(accountId?: string): Promise<Calendar[]>;
  setCalendarVisibility(calendarId: string, isVisible: boolean): Promise<void>;
  listEventsInRange(rangeStartIso: string, rangeEndIso: string, accountIds?: string[]): Promise<ExpandedEventOccurrence[]>;
  saveEvent(input: SaveEventInput): Promise<CalendarEvent>;
  deleteEvent(eventId: string): Promise<void>;
  importIcs(accountId: string, calendarId: string, icsText?: string): Promise<{ imported: number }>;
  exportIcs(calendarId?: string): Promise<{ icsText: string; savedPath?: string }>;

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
}
