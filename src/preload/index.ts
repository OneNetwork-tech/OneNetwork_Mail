import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, IPC_EVENTS, type MeridianApi } from '../shared/ipc';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: MeridianApi = {
  listAccounts: () => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_LIST),
  saveAccount: (input) => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_SAVE, input),
  deleteAccount: (accountId) => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_DELETE, accountId),
  testAccountConnection: (input) => ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_TEST, input),
  startOAuthLogin: (provider, options) =>
    ipcRenderer.invoke(IPC_CHANNELS.ACCOUNTS_OAUTH_START, provider, options),
  listFolders: (accountId) => ipcRenderer.invoke(IPC_CHANNELS.FOLDERS_LIST, accountId),

  listThreads: (query) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_LIST_THREADS, query),
  getThread: (threadId, options) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_GET_THREAD, threadId, options),
  updateThreadFlags: (threadId, patch) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_UPDATE_FLAGS, threadId, patch),
  snoozeThread: (threadId, untilIso) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_SNOOZE, threadId, untilIso),
  sendMail: (input) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_SEND, input),
  scheduleSend: (input, sendAtIso) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_SCHEDULE_SEND, input, sendAtIso),
  cancelScheduledSend: (scheduledId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_CANCEL_SCHEDULED, scheduledId),
  listScheduledSends: () => ipcRenderer.invoke(IPC_CHANNELS.MAIL_LIST_SCHEDULED),
  unsubscribeMessage: (messageId) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_UNSUBSCRIBE, messageId),
  saveDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_SAVE_DRAFT, input),
  deleteDraft: (draftId) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_DELETE_DRAFT, draftId),
  rsvpInvite: (messageId, status) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_RSVP_INVITE, messageId, status),
  loadOlderMessages: (accountId, folderId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_LOAD_OLDER, accountId, folderId),
  downloadAttachment: (attachmentId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_DOWNLOAD_ATTACHMENT, attachmentId),
  openAttachment: (attachmentId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_OPEN_ATTACHMENT, attachmentId),
  revealAttachment: (attachmentId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_REVEAL_ATTACHMENT, attachmentId),
  pickAttachments: () => ipcRenderer.invoke(IPC_CHANNELS.MAIL_PICK_ATTACHMENTS),

  listRules: () => ipcRenderer.invoke(IPC_CHANNELS.RULES_LIST),
  saveRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.RULES_SAVE, input),
  deleteRule: (ruleId) => ipcRenderer.invoke(IPC_CHANNELS.RULES_DELETE, ruleId),
  runRulesOnInbox: () => ipcRenderer.invoke(IPC_CHANNELS.RULES_RUN_ALL),

  listCalendars: (accountId) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_LIST, accountId),
  setCalendarVisibility: (calendarId, isVisible) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_SET_VISIBILITY, calendarId, isVisible),
  listEventsInRange: (rangeStartIso, rangeEndIso, accountIds) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_LIST_EVENTS, rangeStartIso, rangeEndIso, accountIds),
  saveEvent: (input) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_SAVE_EVENT, input),
  deleteEvent: (eventId) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_DELETE_EVENT, eventId),
  saveOccurrenceException: (masterEventId, originalStartIso, override) =>
    ipcRenderer.invoke(
      IPC_CHANNELS.CALENDAR_SAVE_OCCURRENCE_EXCEPTION,
      masterEventId,
      originalStartIso,
      override
    ),
  deleteOccurrence: (masterEventId, occurrenceStartIso) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_DELETE_OCCURRENCE, masterEventId, occurrenceStartIso),
  findFreeSlots: (options) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_FREE_SLOTS, options),
  getMeetingPrep: (attendeeEmails) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_MEETING_PREP, attendeeEmails),
  importIcs: (accountId, calendarId, icsText) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_IMPORT_ICS, accountId, calendarId, icsText),
  exportIcs: (calendarId) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_EXPORT_ICS, calendarId),

  summarizeThread: (threadId) => ipcRenderer.invoke(IPC_CHANNELS.AI_SUMMARIZE_THREAD, threadId),
  draftReply: (threadId, tone) => ipcRenderer.invoke(IPC_CHANNELS.AI_DRAFT_REPLY, threadId, tone),
  generateMeetingBrief: (eventTitle, attendeeEmails) =>
    ipcRenderer.invoke(IPC_CHANNELS.AI_MEETING_BRIEF, eventTitle, attendeeEmails),

  windowMinimize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
  windowToggleMaximize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE),
  windowClose: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
  windowIsMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),

  unifiedSearch: (query, filters) => ipcRenderer.invoke(IPC_CHANNELS.SEARCH_UNIFIED, query, filters),
  listSenders: (query) => ipcRenderer.invoke(IPC_CHANNELS.SENDERS_LIST, query),
  setSenderTrusted: (email, trusted) =>
    ipcRenderer.invoke(IPC_CHANNELS.SENDERS_SET_TRUSTED, email, trusted),

  getSettings: () => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_GET),
  updateSettings: (patch) => ipcRenderer.invoke(IPC_CHANNELS.SETTINGS_UPDATE, patch),

  syncNow: (accountId) => ipcRenderer.invoke(IPC_CHANNELS.SYNC_NOW, accountId),
  resetDemoWorkspace: () => ipcRenderer.invoke(IPC_CHANNELS.DEMO_RESET),
  removeDemoAccounts: () => ipcRenderer.invoke(IPC_CHANNELS.DEMO_REMOVE),
  openExternalUrl: (url) => ipcRenderer.invoke(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, url),

  onSyncStatus: (cb) => subscribe(IPC_EVENTS.SYNC_STATUS, cb),
  onSyncConflict: (cb) => subscribe(IPC_EVENTS.SYNC_CONFLICT, cb),
  onMailUpdated: (cb) => subscribe(IPC_EVENTS.MAIL_UPDATED, () => cb()),
  onCalendarUpdated: (cb) => subscribe(IPC_EVENTS.CALENDAR_UPDATED, () => cb()),
  onTrayAction: (cb) => subscribe(IPC_EVENTS.TRAY_ACTION, cb)
};

contextBridge.exposeInMainWorld('meridian', api);
