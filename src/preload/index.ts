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
  saveDraft: (input) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_SAVE_DRAFT, input),
  deleteDraft: (draftId) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_DELETE_DRAFT, draftId),
  rsvpInvite: (messageId, status) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_RSVP_INVITE, messageId, status),
  loadOlderMessages: (accountId, folderId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_LOAD_OLDER, accountId, folderId),
  downloadAttachment: (attachmentId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_DOWNLOAD_ATTACHMENT, attachmentId),
  pickAttachments: () => ipcRenderer.invoke(IPC_CHANNELS.MAIL_PICK_ATTACHMENTS),

  listCalendars: (accountId) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_LIST, accountId),
  setCalendarVisibility: (calendarId, isVisible) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_SET_VISIBILITY, calendarId, isVisible),
  listEventsInRange: (rangeStartIso, rangeEndIso, accountIds) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_LIST_EVENTS, rangeStartIso, rangeEndIso, accountIds),
  saveEvent: (input) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_SAVE_EVENT, input),
  deleteEvent: (eventId) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_DELETE_EVENT, eventId),
  importIcs: (accountId, calendarId, icsText) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_IMPORT_ICS, accountId, calendarId, icsText),
  exportIcs: (calendarId) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_EXPORT_ICS, calendarId),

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
