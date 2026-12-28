import { contextBridge, ipcRenderer } from 'electron';
import { IPC_CHANNELS, IPC_EVENTS, type MeridianApi } from '../shared/ipc';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const api: MeridianApi = {
  platform: process.platform,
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
  bulkUpdateThreadFlags: (threadIds, patch) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_BULK_UPDATE_FLAGS, threadIds, patch),
  snoozeThread: (threadId, untilIso) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_SNOOZE, threadId, untilIso),
  sendMail: (input) => ipcRenderer.invoke(IPC_CHANNELS.MAIL_SEND, input),
  scheduleSend: (input, sendAtIso, opts) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_SCHEDULE_SEND, input, sendAtIso, opts),
  cancelScheduledSend: (scheduledId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_CANCEL_SCHEDULED, scheduledId),
  listScheduledSends: () => ipcRenderer.invoke(IPC_CHANNELS.MAIL_LIST_SCHEDULED),
  rescheduleScheduledSend: (scheduledId, newSendAtIso) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_RESCHEDULE_SEND, scheduledId, newSendAtIso),
  sendScheduledNow: (scheduledId) =>
    ipcRenderer.invoke(IPC_CHANNELS.MAIL_SEND_SCHEDULED_NOW, scheduledId),
  listOutboxMutations: () => ipcRenderer.invoke(IPC_CHANNELS.OUTBOX_LIST),
  retryOutboxMutation: (mutationId) => ipcRenderer.invoke(IPC_CHANNELS.OUTBOX_RETRY, mutationId),
  discardOutboxMutation: (mutationId) =>
    ipcRenderer.invoke(IPC_CHANNELS.OUTBOX_DISCARD, mutationId),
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

  listSignatures: (accountId) => ipcRenderer.invoke(IPC_CHANNELS.SIGNATURES_LIST, accountId),
  saveSignature: (input) => ipcRenderer.invoke(IPC_CHANNELS.SIGNATURES_SAVE, input),
  deleteSignature: (signatureId) => ipcRenderer.invoke(IPC_CHANNELS.SIGNATURES_DELETE, signatureId),
  listTemplates: () => ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_LIST),
  saveTemplate: (input) => ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_SAVE, input),
  deleteTemplate: (templateId) => ipcRenderer.invoke(IPC_CHANNELS.TEMPLATES_DELETE, templateId),

  listFollowUps: (status) => ipcRenderer.invoke(IPC_CHANNELS.FOLLOWUPS_LIST, status),
  dismissFollowUp: (followUpId) => ipcRenderer.invoke(IPC_CHANNELS.FOLLOWUPS_DISMISS, followUpId),
  snoozeFollowUp: (followUpId, newRemindAtIso) =>
    ipcRenderer.invoke(IPC_CHANNELS.FOLLOWUPS_SNOOZE, followUpId, newRemindAtIso),

  listLabels: () => ipcRenderer.invoke(IPC_CHANNELS.LABELS_LIST),
  saveLabel: (input) => ipcRenderer.invoke(IPC_CHANNELS.LABELS_SAVE, input),
  deleteLabel: (labelId) => ipcRenderer.invoke(IPC_CHANNELS.LABELS_DELETE, labelId),
  getThreadLabels: (threadId) => ipcRenderer.invoke(IPC_CHANNELS.LABELS_GET_THREAD, threadId),
  setThreadLabels: (threadId, labelIds) =>
    ipcRenderer.invoke(IPC_CHANNELS.LABELS_SET_THREAD, threadId, labelIds),
  addLabelToThreads: (threadIds, labelId) =>
    ipcRenderer.invoke(IPC_CHANNELS.LABELS_ADD_THREADS, threadIds, labelId),
  removeLabelFromThreads: (threadIds, labelId) =>
    ipcRenderer.invoke(IPC_CHANNELS.LABELS_REMOVE_THREADS, threadIds, labelId),

  listPeople: (query) => ipcRenderer.invoke(IPC_CHANNELS.CONTACTS_LIST_PEOPLE, query),
  saveContact: (input) => ipcRenderer.invoke(IPC_CHANNELS.CONTACTS_SAVE, input),
  deleteContact: (contactId) => ipcRenderer.invoke(IPC_CHANNELS.CONTACTS_DELETE, contactId),
  toggleVip: (email, isVip, fallbackName) =>
    ipcRenderer.invoke(IPC_CHANNELS.CONTACTS_TOGGLE_VIP, email, isVip, fallbackName),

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
  scheduleFocusTime: (options) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_SCHEDULE_FOCUS_TIME, options),
  importIcs: (accountId, calendarId, icsText) =>
    ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_IMPORT_ICS, accountId, calendarId, icsText),
  exportIcs: (calendarId) => ipcRenderer.invoke(IPC_CHANNELS.CALENDAR_EXPORT_ICS, calendarId),

  listTasks: (filter) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_LIST, filter),
  saveTask: (input) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_SAVE, input),
  toggleTask: (taskId) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_TOGGLE, taskId),
  deleteTask: (taskId) => ipcRenderer.invoke(IPC_CHANNELS.TASKS_DELETE, taskId),
  scheduleTaskOnSlot: (taskId, calendarId, startIso) =>
    ipcRenderer.invoke(IPC_CHANNELS.TASKS_SCHEDULE_ON_SLOT, taskId, calendarId, startIso),

  listMirrorRules: () => ipcRenderer.invoke(IPC_CHANNELS.MIRROR_RULES_LIST),
  saveMirrorRule: (input) => ipcRenderer.invoke(IPC_CHANNELS.MIRROR_RULES_SAVE, input),
  deleteMirrorRule: (ruleId) => ipcRenderer.invoke(IPC_CHANNELS.MIRROR_RULES_DELETE, ruleId),
  syncBusyMirrors: () => ipcRenderer.invoke(IPC_CHANNELS.MIRROR_SYNC_NOW),

  getDailyBriefing: (options) => ipcRenderer.invoke(IPC_CHANNELS.BRIEFING_GET, options),
  listOooConfigs: () => ipcRenderer.invoke(IPC_CHANNELS.OOO_LIST),
  saveOooConfig: (input) => ipcRenderer.invoke(IPC_CHANNELS.OOO_SAVE, input),

  setAppLockPin: (pin, idleMinutes, currentPin) =>
    ipcRenderer.invoke(IPC_CHANNELS.SECURITY_SET_PIN, pin, idleMinutes, currentPin),
  disableAppLockPin: (currentPin) =>
    ipcRenderer.invoke(IPC_CHANNELS.SECURITY_DISABLE_PIN, currentPin),
  verifyAppLockPin: (pin) => ipcRenderer.invoke(IPC_CHANNELS.SECURITY_VERIFY_PIN, pin),
  lockApp: () => ipcRenderer.invoke(IPC_CHANNELS.SECURITY_LOCK),
  getAppLockStatus: () => ipcRenderer.invoke(IPC_CHANNELS.SECURITY_STATUS),
  exportEncryptedBackup: (password) => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_EXPORT, password),
  restoreEncryptedBackup: (password) => ipcRenderer.invoke(IPC_CHANNELS.BACKUP_RESTORE, password),
  getAppVersion: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_VERSION),
  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.APP_CHECK_UPDATES),
  getCompanionStatus: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_STATUS),
  startCompanionServer: (port) => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_START, port),
  stopCompanionServer: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_STOP),
  rotateCompanionToken: () => ipcRenderer.invoke(IPC_CHANNELS.COMPANION_ROTATE_TOKEN),

  summarizeThread: (threadId) => ipcRenderer.invoke(IPC_CHANNELS.AI_SUMMARIZE_THREAD, threadId),
  draftReply: (threadId, tone) => ipcRenderer.invoke(IPC_CHANNELS.AI_DRAFT_REPLY, threadId, tone),
  generateMeetingBrief: (eventTitle, attendeeEmails) =>
    ipcRenderer.invoke(IPC_CHANNELS.AI_MEETING_BRIEF, eventTitle, attendeeEmails),

  windowMinimize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_MINIMIZE),
  windowToggleMaximize: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE),
  windowClose: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CLOSE),
  windowIsMaximized: () => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_IS_MAXIMIZED),
  openPopout: (request) => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_OPEN_POPOUT, request),
  consumePopoutDraft: (token) => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CONSUME_POPOUT_DRAFT, token),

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
  onTrayAction: (cb) => subscribe(IPC_EVENTS.TRAY_ACTION, cb),
  onUndoSendQueued: (cb) => subscribe(IPC_EVENTS.UNDO_SEND_QUEUED, cb),
  onWindowMaximized: (cb) => subscribe(IPC_EVENTS.WINDOW_MAXIMIZED, cb),
  onAppLockChanged: (cb) => subscribe(IPC_EVENTS.APP_LOCK_CHANGED, cb)
};

contextBridge.exposeInMainWorld('meridian', api);
