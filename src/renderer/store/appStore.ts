import { create } from 'zustand';
import type {
  Account,
  AppLockVerifyResult,
  AppSettings,
  AppUpdateCheckResult,
  BusyMirrorRule,
  BusyMirrorRuleInput,
  Calendar,
  ContactInput,
  DailyBriefingData,
  EmailSignature,
  EmailSignatureInput,
  EmailTemplate,
  EmailTemplateInput,
  ExpandedEventOccurrence,
  Folder,
  FollowUp,
  Label,
  LabelInput,
  MailFilterMode,
  MailSmartView,
  OutOfOfficeConfig,
  OutOfOfficeInput,
  OutOfOfficeSaveResult,
  OutboxMutation,
  PersonSummary,
  PopoutRequest,
  SanitizedMessage,
  SaveEventInput,
  ScheduledSend,
  SendMailInput,
  SenderSummary,
  SyncConflictEvent,
  SyncStatusEvent,
  TaskInput,
  TaskItem,
  ThreadSummary,
  UndoSendQueuedEvent,
  UpdateSettingsInput
} from '../../shared/types';
import type { MessageFlagPatch } from '../../shared/ipc';

export type ActiveWorkspaceView =
  | 'briefing'
  | 'mail'
  | 'calendar'
  | 'split'
  | 'senders'
  | 'accounts'
  | 'settings';

export type CalendarViewMode = 'day' | 'work_week' | 'week' | 'month' | 'agenda';

export interface ComposerDraftState {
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
  skipAutoSignature?: boolean;
  mode: 'new' | 'reply' | 'reply_all' | 'forward';
}

export interface EventEditorDraft extends Partial<SaveEventInput> {
  occurrenceOriginalStartAt?: string;
  occurrenceOriginalEndAt?: string;
  mirrorRuleId?: string | null;
}

export interface PendingUndoSend {
  id: string;
  subject: string;
  sendAt: string;
  payload: SendMailInput;
}

export interface ToastNotice {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
}

export interface AppStoreState {
  initialized: boolean;
  activeView: ActiveWorkspaceView;
  sidebarCollapsed: boolean;
  agendaRailOpen: boolean;

  accounts: Account[];
  folders: Folder[];
  calendars: Calendar[];
  senders: SenderSummary[];
  people: PersonSummary[];
  labels: Label[];
  signatures: EmailSignature[];
  templates: EmailTemplate[];
  followUps: FollowUp[];
  scheduledSends: ScheduledSend[];
  outboxMutations: OutboxMutation[];
  tasks: TaskItem[];
  mirrorRules: BusyMirrorRule[];
  tasksPanelOpen: boolean;
  briefing: DailyBriefingData | null;
  briefingLoading: boolean;
  oooConfigs: OutOfOfficeConfig[];
  searchInitialQuery: string;
  isAppLocked: boolean;
  isWindowMaximized: boolean;
  appVersion: string;
  lastUpdateCheck: AppUpdateCheckResult | null;
  settings: AppSettings;

  // Mail state
  smartView: MailSmartView;
  selectedFolderId: string | null;
  selectedLabelId: string | null;
  selectedAccountIds: string[];
  selectedThreadIds: string[];
  lastSelectedThreadId: string | null;
  filterMode: MailFilterMode;
  inlineSearch: string;
  threads: ThreadSummary[];
  activeThreadId: string | null;
  activeMessages: SanitizedMessage[];
  activeThreadLabels: Label[];
  allowRemoteImagesForThread: boolean;

  // Calendar state
  calendarMode: CalendarViewMode;
  calendarAnchorDate: string; // YYYY-MM-DD
  events: ExpandedEventOccurrence[];
  todayEvents: ExpandedEventOccurrence[];

  // Modals & Overlays
  composerDraft: ComposerDraftState | null;
  eventEditorDraft: EventEditorDraft | null;
  pendingUndoSend: PendingUndoSend | null;
  searchOpen: boolean;
  commandPaletteOpen: boolean;

  // Sync & Notifications
  syncStatus: SyncStatusEvent;
  conflicts: SyncConflictEvent[];
  toasts: ToastNotice[];

  // Actions
  resetState: () => void;
  bootstrap: () => Promise<void>;
  setActiveView: (view: ActiveWorkspaceView) => void;
  toggleSidebar: () => void;
  toggleAgendaRail: () => void;

  setSmartView: (view: MailSmartView, folderId?: string | null, labelId?: string | null) => Promise<void>;
  toggleAccountFilter: (accountId: string) => Promise<void>;
  clearAccountFilter: () => Promise<void>;
  setFilterMode: (mode: MailFilterMode) => Promise<void>;
  setInlineSearch: (q: string) => Promise<void>;

  toggleThreadSelection: (threadId: string, shiftKey?: boolean) => void;
  selectAllThreads: () => void;
  clearThreadSelection: () => void;
  bulkUpdateSelectedFlags: (patch: MessageFlagPatch) => Promise<void>;
  bulkApplyLabelToSelected: (labelId: string) => Promise<void>;

  refreshM1Meta: () => Promise<void>;
  saveLabel: (input: LabelInput) => Promise<void>;
  deleteLabel: (labelId: string) => Promise<void>;
  setThreadLabels: (threadId: string, labelIds: string[]) => Promise<void>;
  dismissFollowUp: (followUpId: string) => Promise<void>;
  snoozeFollowUp: (followUpId: string, days?: number) => Promise<void>;
  sendScheduledNow: (scheduledId: string) => Promise<void>;
  rescheduleScheduled: (scheduledId: string, newSendAtIso: string) => Promise<void>;
  cancelScheduledItem: (scheduledId: string) => Promise<void>;
  editScheduledInComposer: (item: ScheduledSend) => Promise<void>;
  retryOutboxItem: (mutationId: string) => Promise<void>;
  discardOutboxItem: (mutationId: string) => Promise<void>;
  saveSignature: (input: EmailSignatureInput) => Promise<void>;
  deleteSignature: (signatureId: string) => Promise<void>;
  saveTemplate: (input: EmailTemplateInput) => Promise<void>;
  deleteTemplate: (templateId: string) => Promise<void>;
  refreshPeople: (query?: string) => Promise<void>;
  saveContact: (input: ContactInput) => Promise<void>;
  deleteContact: (contactId: string) => Promise<void>;
  toggleVip: (email: string, isVip: boolean, fallbackName?: string) => Promise<void>;
  openPopout: (request: PopoutRequest) => Promise<void>;
  receiveUndoSendQueued: (ev: UndoSendQueuedEvent) => void;

  refreshThreads: () => Promise<void>;
  selectThread: (
    threadId: string | null,
    opts?: { allowRemoteImages?: boolean; markRead?: boolean }
  ) => Promise<void>;
  resumeDraftInComposer: (threadId: string) => Promise<void>;
  loadRemoteImagesForActiveThread: () => Promise<void>;
  trustSender: (email: string, trusted: boolean) => Promise<void>;
  updateThreadFlags: (threadId: string, patch: MessageFlagPatch) => Promise<void>;
  snoozeThread: (threadId: string, untilIso: string | null) => Promise<void>;
  rsvpInvite: (messageId: string, status: 'accepted' | 'tentative' | 'declined') => Promise<void>;

  // Calendar actions
  setCalendarMode: (mode: CalendarViewMode) => Promise<void>;
  setCalendarAnchorDate: (dateStr: string) => Promise<void>;
  shiftCalendarDate: (deltaDays: number) => Promise<void>;
  shiftCalendarMonth: (deltaMonths: number) => Promise<void>;
  refreshEvents: () => Promise<void>;
  refreshTodayEvents: () => Promise<void>;
  toggleCalendarVisibility: (calendarId: string, visible: boolean) => Promise<void>;
  saveEvent: (input: SaveEventInput) => Promise<void>;
  deleteEvent: (eventId: string) => Promise<void>;
  saveOccurrenceException: (
    masterEventId: string,
    originalStartIso: string,
    override: SaveEventInput
  ) => Promise<void>;
  deleteOccurrence: (masterEventId: string, occurrenceStartIso: string) => Promise<void>;
  rescheduleEvent: (
    ev: ExpandedEventOccurrence,
    newStartIso: string,
    newEndIso: string
  ) => Promise<void>;
  toggleTasksPanel: () => void;
  refreshM2Meta: () => Promise<void>;
  saveTask: (input: TaskInput) => Promise<void>;
  toggleTask: (taskId: string) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  scheduleTaskOnSlot: (taskId: string, calendarId: string, startIso: string) => Promise<void>;
  saveMirrorRule: (input: BusyMirrorRuleInput) => Promise<void>;
  deleteMirrorRule: (ruleId: string) => Promise<void>;
  syncBusyMirrors: () => Promise<void>;
  scheduleFocusTime: (days?: number) => Promise<void>;
  refreshBriefing: (enhanceWithAi?: boolean) => Promise<void>;
  refreshOooConfigs: () => Promise<void>;
  saveOooConfig: (input: OutOfOfficeInput) => Promise<OutOfOfficeSaveResult | null>;
  openSearchWithQuery: (query: string) => void;
  lockApp: () => void;
  unlockApp: (pin: string) => Promise<AppLockVerifyResult>;
  setAppLockPin: (pin: string, idleMinutes?: number) => Promise<void>;
  disableAppLockPin: (currentPin: string) => Promise<void>;
  checkForUpdates: () => Promise<AppUpdateCheckResult | null>;
  setWindowMaximized: (maximized: boolean) => void;

  // Modals
  openComposer: (draft?: Partial<ComposerDraftState>) => void;
  closeComposer: () => void;
  sendComposedMail: (input: SendMailInput, opts?: { sendAtIso?: string; immediate?: boolean }) => Promise<void>;
  cancelPendingUndoSend: () => Promise<void>;
  openEventEditor: (draft?: EventEditorDraft) => void;
  closeEventEditor: () => void;
  openEventFromMessage: (msg: SanitizedMessage, slot?: { startAt: string; endAt: string }) => void;
  setSearchOpen: (open: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;

  // Accounts, Senders, Settings, Sync
  refreshAccountsAndMeta: () => Promise<void>;
  refreshSenders: (query?: string) => Promise<void>;
  updateSettings: (patch: UpdateSettingsInput) => Promise<void>;
  triggerSync: (accountId?: string) => Promise<void>;
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: (id: string) => void;
  dismissConflict: (entityId: string) => void;
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function computeCalendarWindow(anchorDateStr: string, mode: CalendarViewMode): {
  startIso: string;
  endIso: string;
} {
  const [y, m, d] = anchorDateStr.split('-').map(Number);
  const anchor = new Date(y, (m || 1) - 1, d || 1);
  anchor.setHours(0, 0, 0, 0);

  if (mode === 'day') {
    const end = new Date(anchor);
    end.setHours(23, 59, 59, 999);
    return { startIso: anchor.toISOString(), endIso: end.toISOString() };
  }
  if (mode === 'week' || mode === 'work_week') {
    const start = new Date(anchor);
    const dayOfWeek = start.getDay();
    const diffToMon = (dayOfWeek + 6) % 7;
    start.setDate(start.getDate() - diffToMon);
    const end = new Date(start);
    end.setDate(start.getDate() + (mode === 'work_week' ? 4 : 6));
    end.setHours(23, 59, 59, 999);
    return { startIso: start.toISOString(), endIso: end.toISOString() };
  }
  if (mode === 'month') {
    const start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    start.setDate(start.getDate() - 7);
    const end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 7, 23, 59, 59, 999);
    return { startIso: start.toISOString(), endIso: end.toISOString() };
  }
  const end = new Date(anchor);
  end.setDate(end.getDate() + 14);
  end.setHours(23, 59, 59, 999);
  return { startIso: anchor.toISOString(), endIso: end.toISOString() };
}

const DEFAULT_SETTINGS: AppSettings = {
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

const initialBaseState = {
  initialized: false,
  activeView: 'mail' as ActiveWorkspaceView,
  sidebarCollapsed: false,
  agendaRailOpen: true,
  accounts: [] as Account[],
  folders: [] as Folder[],
  calendars: [] as Calendar[],
  senders: [] as SenderSummary[],
  people: [] as PersonSummary[],
  labels: [] as Label[],
  signatures: [] as EmailSignature[],
  templates: [] as EmailTemplate[],
  followUps: [] as FollowUp[],
  scheduledSends: [] as ScheduledSend[],
  outboxMutations: [] as OutboxMutation[],
  tasks: [] as TaskItem[],
  mirrorRules: [] as BusyMirrorRule[],
  tasksPanelOpen: true,
  briefing: null as DailyBriefingData | null,
  briefingLoading: false,
  oooConfigs: [] as OutOfOfficeConfig[],
  searchInitialQuery: '',
  isAppLocked: false,
  isWindowMaximized: false,
  appVersion: '2.0.0',
  lastUpdateCheck: null as AppUpdateCheckResult | null,
  settings: DEFAULT_SETTINGS,
  smartView: 'unified_inbox' as MailSmartView,
  selectedFolderId: null as string | null,
  selectedLabelId: null as string | null,
  selectedAccountIds: [] as string[],
  selectedThreadIds: [] as string[],
  lastSelectedThreadId: null as string | null,
  filterMode: 'all' as MailFilterMode,
  inlineSearch: '',
  threads: [] as ThreadSummary[],
  activeThreadId: null as string | null,
  activeMessages: [] as SanitizedMessage[],
  activeThreadLabels: [] as Label[],
  allowRemoteImagesForThread: false,
  calendarMode: 'week' as CalendarViewMode,
  calendarAnchorDate: toDateKey(new Date()),
  events: [] as ExpandedEventOccurrence[],
  todayEvents: [] as ExpandedEventOccurrence[],
  composerDraft: null as ComposerDraftState | null,
  eventEditorDraft: null as EventEditorDraft | null,
  pendingUndoSend: null as PendingUndoSend | null,
  searchOpen: false,
  commandPaletteOpen: false,
  syncStatus: { accountId: 'all', state: 'idle' } as SyncStatusEvent,
  conflicts: [] as SyncConflictEvent[],
  toasts: [] as ToastNotice[]
};

function applyThemeClass(theme: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

let undoDismissTimer: ReturnType<typeof setTimeout> | null = null;

export const useAppStore = create<AppStoreState>((set, get) => ({
  ...initialBaseState,

  resetState: () => {
    if (undoDismissTimer) clearTimeout(undoDismissTimer);
    set({ ...initialBaseState, calendarAnchorDate: toDateKey(new Date()) });
  },

  bootstrap: async () => {
    const api = window.meridian;
    if (!api) return;

    const [settings, appVersion, isWindowMaximized, lockStatus] = await Promise.all([
      api.getSettings(),
      api.getAppVersion?.() ?? Promise.resolve('2.0.0'),
      api.windowIsMaximized?.() ?? Promise.resolve(false),
      api.getAppLockStatus?.() ?? Promise.resolve(null)
    ]);

    applyThemeClass(settings.theme);
    const shouldLock = lockStatus
      ? lockStatus.locked
      : Boolean(settings.appLockEnabled) && !get().initialized;

    if (shouldLock) {
      set({
        settings,
        appVersion,
        isWindowMaximized,
        isAppLocked: true,
        initialized: true
      });
      return;
    }

    const [
      accounts,
      folders,
      calendars,
      senders,
      labels,
      signatures,
      templates,
      followUps,
      scheduledSends,
      outboxMutations,
      people,
      tasks,
      mirrorRules,
      briefing,
      oooConfigs
    ] = await Promise.all([
      api.listAccounts(),
      api.listFolders(),
      api.listCalendars(),
      api.listSenders(),
      api.listLabels?.() ?? Promise.resolve([]),
      api.listSignatures?.() ?? Promise.resolve([]),
      api.listTemplates?.() ?? Promise.resolve([]),
      api.listFollowUps?.() ?? Promise.resolve([]),
      api.listScheduledSends?.() ?? Promise.resolve([]),
      api.listOutboxMutations?.() ?? Promise.resolve([]),
      api.listPeople?.() ?? Promise.resolve([]),
      api.listTasks?.() ?? Promise.resolve([]),
      api.listMirrorRules?.() ?? Promise.resolve([]),
      api.getDailyBriefing?.({ enhanceWithAi: false }) ?? Promise.resolve(null),
      api.listOooConfigs?.() ?? Promise.resolve([])
    ]);

    set({
      accounts,
      folders,
      calendars,
      settings,
      senders,
      labels,
      signatures,
      templates,
      followUps,
      scheduledSends,
      outboxMutations,
      people,
      tasks,
      mirrorRules,
      briefing,
      oooConfigs,
      appVersion,
      isWindowMaximized,
      isAppLocked: false,
      activeView: settings.openBriefingOnStartup ? 'briefing' : get().activeView,
      initialized: true
    });

    await Promise.all([get().refreshThreads(), get().refreshEvents(), get().refreshTodayEvents()]);

    const firstThread = get().threads[0];
    if (firstThread && !get().activeThreadId) {
      await get().selectThread(firstThread.threadId);
    }
  },

  setActiveView: (view) => {
    set({ activeView: view });
    if (view === 'briefing') {
      void get().refreshBriefing(false);
    }
    if (view === 'senders') {
      void get().refreshSenders();
      void get().refreshPeople();
    }
    if (view === 'calendar' || view === 'split') void get().refreshEvents();
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleAgendaRail: () => set((s) => ({ agendaRailOpen: !s.agendaRailOpen })),

  setSmartView: async (smartView, folderId = null, labelId = null) => {
    set({
      smartView,
      selectedFolderId: folderId,
      selectedLabelId: labelId,
      selectedThreadIds: [],
      lastSelectedThreadId: null,
      activeView: get().activeView === 'split' ? 'split' : 'mail'
    });
    if (smartView === 'scheduled') {
      await get().refreshM1Meta();
      return;
    }
    await get().refreshThreads();
  },

  toggleThreadSelection: (threadId, shiftKey = false) => {
    const { threads, selectedThreadIds, lastSelectedThreadId } = get();
    if (shiftKey && lastSelectedThreadId) {
      const idxA = threads.findIndex((t) => t.threadId === lastSelectedThreadId);
      const idxB = threads.findIndex((t) => t.threadId === threadId);
      if (idxA !== -1 && idxB !== -1) {
        const [start, end] = idxA < idxB ? [idxA, idxB] : [idxB, idxA];
        const rangeIds = threads.slice(start, end + 1).map((t) => t.threadId);
        const merged = Array.from(new Set([...selectedThreadIds, ...rangeIds]));
        set({ selectedThreadIds: merged, lastSelectedThreadId: threadId });
        return;
      }
    }
    const exists = selectedThreadIds.includes(threadId);
    const next = exists
      ? selectedThreadIds.filter((id) => id !== threadId)
      : [...selectedThreadIds, threadId];
    set({ selectedThreadIds: next, lastSelectedThreadId: threadId });
  },

  selectAllThreads: () =>
    set((s) => ({
      selectedThreadIds: s.threads.map((t) => t.threadId),
      lastSelectedThreadId: s.threads[s.threads.length - 1]?.threadId ?? null
    })),

  clearThreadSelection: () => set({ selectedThreadIds: [], lastSelectedThreadId: null }),

  bulkUpdateSelectedFlags: async (patch) => {
    const ids = get().selectedThreadIds;
    if (ids.length === 0) return;
    if (window.meridian.bulkUpdateThreadFlags) {
      await window.meridian.bulkUpdateThreadFlags(ids, patch);
    } else {
      for (const id of ids) {
        await window.meridian.updateThreadFlags(id, patch);
      }
    }
    set({ selectedThreadIds: [], lastSelectedThreadId: null });
    await Promise.all([get().refreshThreads(), get().refreshM1Meta()]);
    get().pushToast({ tone: 'success', title: `Updated ${ids.length} conversation(s)` });
  },

  bulkApplyLabelToSelected: async (labelId) => {
    const ids = get().selectedThreadIds;
    if (ids.length === 0 || !window.meridian.addLabelToThreads) return;
    await window.meridian.addLabelToThreads(ids, labelId);
    set({ selectedThreadIds: [], lastSelectedThreadId: null });
    await Promise.all([get().refreshThreads(), get().refreshM1Meta()]);
    get().pushToast({ tone: 'success', title: `Labeled ${ids.length} conversation(s)` });
  },

  refreshM1Meta: async () => {
    const api = window.meridian;
    if (!api) return;
    const [folders, labels, signatures, templates, followUps, scheduledSends, outboxMutations] =
      await Promise.all([
        api.listFolders(),
        api.listLabels?.() ?? Promise.resolve(get().labels),
        api.listSignatures?.() ?? Promise.resolve(get().signatures),
        api.listTemplates?.() ?? Promise.resolve(get().templates),
        api.listFollowUps?.() ?? Promise.resolve(get().followUps),
        api.listScheduledSends?.() ?? Promise.resolve(get().scheduledSends),
        api.listOutboxMutations?.() ?? Promise.resolve(get().outboxMutations)
      ]);
    set({ folders, labels, signatures, templates, followUps, scheduledSends, outboxMutations });
  },

  saveLabel: async (input) => {
    if (!window.meridian.saveLabel) return;
    await window.meridian.saveLabel(input);
    await get().refreshM1Meta();
    get().pushToast({ tone: 'success', title: `Saved label "${input.name}"` });
  },

  deleteLabel: async (labelId) => {
    if (!window.meridian.deleteLabel) return;
    await window.meridian.deleteLabel(labelId);
    if (get().selectedLabelId === labelId) {
      set({ smartView: 'unified_inbox', selectedLabelId: null });
    }
    await Promise.all([get().refreshM1Meta(), get().refreshThreads()]);
  },

  setThreadLabels: async (threadId, labelIds) => {
    if (!window.meridian.setThreadLabels) return;
    await window.meridian.setThreadLabels(threadId, labelIds);
    const updatedLabels =
      get().activeThreadId === threadId
        ? get().labels.filter((l) => labelIds.includes(l.id))
        : get().activeThreadLabels;
    set({ activeThreadLabels: updatedLabels });
    await Promise.all([get().refreshM1Meta(), get().refreshThreads()]);
  },

  dismissFollowUp: async (followUpId) => {
    if (!window.meridian.dismissFollowUp) return;
    await window.meridian.dismissFollowUp(followUpId);
    await Promise.all([get().refreshM1Meta(), get().refreshThreads()]);
    get().pushToast({ tone: 'info', title: 'Follow-up dismissed' });
  },

  snoozeFollowUp: async (followUpId, days = 2) => {
    if (!window.meridian.snoozeFollowUp) return;
    const nextIso = new Date(Date.now() + days * 86_400_000).toISOString();
    await window.meridian.snoozeFollowUp(followUpId, nextIso);
    await Promise.all([get().refreshM1Meta(), get().refreshThreads()]);
    get().pushToast({ tone: 'info', title: `Follow-up snoozed ${days} days` });
  },

  sendScheduledNow: async (scheduledId) => {
    if (!window.meridian.sendScheduledNow) return;
    await window.meridian.sendScheduledNow(scheduledId);
    await Promise.all([get().refreshM1Meta(), get().refreshThreads()]);
    get().pushToast({ tone: 'success', title: 'Scheduled email sent now' });
  },

  rescheduleScheduled: async (scheduledId, newSendAtIso) => {
    if (!window.meridian.rescheduleScheduledSend) return;
    await window.meridian.rescheduleScheduledSend(scheduledId, newSendAtIso);
    await get().refreshM1Meta();
    get().pushToast({ tone: 'success', title: 'Scheduled send updated' });
  },

  cancelScheduledItem: async (scheduledId) => {
    if (!window.meridian.cancelScheduledSend) return;
    const res = await window.meridian.cancelScheduledSend(scheduledId);
    await get().refreshM1Meta();
    get().pushToast({
      tone: res.cancelled ? 'info' : 'warning',
      title: res.cancelled ? 'Scheduled send cancelled' : 'Email was already sent'
    });
  },

  editScheduledInComposer: async (item) => {
    const res = await window.meridian.cancelScheduledSend?.(item.id);
    await get().refreshM1Meta();
    if (res && !res.cancelled) {
      get().pushToast({ tone: 'warning', title: 'Email was already sent' });
      return;
    }
    get().openComposer({
      accountId: item.payload.accountId,
      to: item.payload.to.map((r) => r.email).join(', '),
      cc: (item.payload.cc ?? []).map((r) => r.email).join(', '),
      bcc: (item.payload.bcc ?? []).map((r) => r.email).join(', '),
      subject: item.payload.subject,
      bodyText: item.payload.bodyText,
      bodyHtml: item.payload.bodyHtml,
      inReplyToThreadId: item.payload.inReplyToThreadId,
      draftId: item.payload.draftId,
      attachments: item.payload.attachments?.map((a) => ({
        filename: a.filename,
        path: a.path,
        sizeBytes: 0
      })),
      skipAutoSignature: true,
      mode: 'new'
    });
  },

  retryOutboxItem: async (mutationId) => {
    if (!window.meridian.retryOutboxMutation) return;
    await window.meridian.retryOutboxMutation(mutationId);
    await get().refreshM1Meta();
    get().pushToast({ tone: 'info', title: 'Retried sync mutation' });
  },

  discardOutboxItem: async (mutationId) => {
    if (!window.meridian.discardOutboxMutation) return;
    await window.meridian.discardOutboxMutation(mutationId);
    await get().refreshM1Meta();
    get().pushToast({ tone: 'info', title: 'Sync mutation discarded' });
  },

  saveSignature: async (input) => {
    if (!window.meridian.saveSignature) return;
    await window.meridian.saveSignature(input);
    await get().refreshM1Meta();
    get().pushToast({ tone: 'success', title: 'Signature saved' });
  },

  deleteSignature: async (signatureId) => {
    if (!window.meridian.deleteSignature) return;
    await window.meridian.deleteSignature(signatureId);
    await get().refreshM1Meta();
  },

  saveTemplate: async (input) => {
    if (!window.meridian.saveTemplate) return;
    await window.meridian.saveTemplate(input);
    await get().refreshM1Meta();
    get().pushToast({ tone: 'success', title: 'Template saved' });
  },

  deleteTemplate: async (templateId) => {
    if (!window.meridian.deleteTemplate) return;
    await window.meridian.deleteTemplate(templateId);
    await get().refreshM1Meta();
  },

  refreshPeople: async (query) => {
    if (!window.meridian.listPeople) return;
    const people = await window.meridian.listPeople(query);
    set({ people });
  },

  saveContact: async (input) => {
    if (!window.meridian.saveContact) return;
    await window.meridian.saveContact(input);
    await Promise.all([get().refreshPeople(), get().refreshThreads()]);
    get().pushToast({ tone: 'success', title: `Saved contact ${input.name}` });
  },

  deleteContact: async (contactId) => {
    if (!window.meridian.deleteContact) return;
    await window.meridian.deleteContact(contactId);
    await Promise.all([get().refreshPeople(), get().refreshThreads()]);
  },

  toggleVip: async (email, isVip, fallbackName) => {
    if (!window.meridian.toggleVip) return;
    await window.meridian.toggleVip(email, isVip, fallbackName);
    await Promise.all([get().refreshPeople(), get().refreshThreads()]);
    get().pushToast({
      tone: 'success',
      title: isVip ? `Marked ${fallbackName || email} as VIP` : `Removed VIP for ${fallbackName || email}`
    });
  },

  openPopout: async (request) => {
    await window.meridian.openPopout?.(request);
  },

  receiveUndoSendQueued: (ev) => {
    const delayMs = Math.max(1000, new Date(ev.sendAt).getTime() - Date.now());
    set({ pendingUndoSend: ev });
    if (undoDismissTimer) clearTimeout(undoDismissTimer);
    undoDismissTimer = setTimeout(() => {
      if (get().pendingUndoSend?.id === ev.id) {
        set({ pendingUndoSend: null });
      }
    }, delayMs);
  },

  toggleAccountFilter: async (accountId) => {
    const current = get().selectedAccountIds;
    const next = current.includes(accountId)
      ? current.filter((id) => id !== accountId)
      : [...current, accountId];
    set({ selectedAccountIds: next });
    await get().refreshThreads();
  },

  clearAccountFilter: async () => {
    set({ selectedAccountIds: [] });
    await get().refreshThreads();
  },

  setFilterMode: async (filterMode) => {
    set({ filterMode });
    await get().refreshThreads();
  },

  setInlineSearch: async (inlineSearch) => {
    set({ inlineSearch });
    await get().refreshThreads();
  },

  refreshThreads: async () => {
    const s = get();
    const threads = await window.meridian.listThreads({
      smartView: s.smartView,
      folderId: s.selectedFolderId ?? undefined,
      labelId: s.selectedLabelId ?? undefined,
      accountIds: s.selectedAccountIds.length > 0 ? s.selectedAccountIds : undefined,
      filterMode: s.filterMode,
      search: s.inlineSearch || undefined
    });
    set({ threads });
  },

  selectThread: async (threadId, opts) => {
    if (!threadId) {
      set({
        activeThreadId: null,
        activeMessages: [],
        activeThreadLabels: [],
        allowRemoteImagesForThread: false
      });
      return;
    }
    const allowRemote = Boolean(opts?.allowRemoteImages);
    const shouldMarkRead = opts?.markRead !== false;
    const [msgs, fetchedLabels] = await Promise.all([
      window.meridian.getThread(threadId, { allowRemoteImages: allowRemote }),
      window.meridian.getThreadLabels
        ? window.meridian.getThreadLabels(threadId)
        : Promise.resolve(get().threads.find((t) => t.threadId === threadId)?.labels ?? [])
    ]);
    set({
      activeThreadId: threadId,
      activeMessages: msgs,
      activeThreadLabels: fetchedLabels,
      allowRemoteImagesForThread: allowRemote
    });

    if (shouldMarkRead && msgs.some((m) => !m.isRead)) {
      await window.meridian.updateThreadFlags(threadId, { isRead: true });
      await Promise.all([get().refreshThreads(), get().refreshM1Meta()]);
    }
  },

  resumeDraftInComposer: async (threadId) => {
    const msgs = await window.meridian.getThread(threadId);
    const draftMsg = msgs.find((m) => m.isDraft) ?? msgs[msgs.length - 1];
    if (!draftMsg) return;
    get().openComposer({
      accountId: draftMsg.accountId,
      to: draftMsg.to.map((r) => r.email).join(', '),
      cc: draftMsg.cc.map((r) => r.email).join(', '),
      bcc: draftMsg.bcc.map((r) => r.email).join(', '),
      subject: draftMsg.subject === '(No Subject)' ? '' : draftMsg.subject,
      bodyText: draftMsg.bodyText,
      bodyHtml: draftMsg.bodyHtml,
      draftId: draftMsg.id,
      inReplyToThreadId: draftMsg.threadId.startsWith('draft-') ? undefined : draftMsg.threadId,
      skipAutoSignature: true,
      mode: 'new'
    });
  },

  loadRemoteImagesForActiveThread: async () => {
    const id = get().activeThreadId;
    if (!id) return;
    await get().selectThread(id, { allowRemoteImages: true });
  },

  trustSender: async (email, trusted) => {
    await window.meridian.setSenderTrusted(email, trusted);
    const activeId = get().activeThreadId;
    if (activeId) {
      await get().selectThread(activeId, { allowRemoteImages: trusted });
    }
    if (get().activeView === 'senders') {
      await Promise.all([get().refreshSenders(), get().refreshPeople()]);
    }
    get().pushToast({
      tone: 'success',
      title: trusted ? `Trusted ${email}` : `Removed trust for ${email}`
    });
  },

  updateThreadFlags: async (threadId, patch) => {
    await window.meridian.updateThreadFlags(threadId, patch);
    await get().refreshThreads();
    if (get().activeThreadId === threadId && (patch.isArchived || patch.isTrashed)) {
      const nextThread = get().threads[0]?.threadId ?? null;
      await get().selectThread(nextThread);
    }
  },

  snoozeThread: async (threadId, untilIso) => {
    await window.meridian.snoozeThread(threadId, untilIso);
    await get().refreshThreads();
    if (get().activeThreadId === threadId) {
      const nextThread = get().threads[0]?.threadId ?? null;
      await get().selectThread(nextThread);
    }
    get().pushToast({
      tone: 'info',
      title: untilIso ? 'Thread snoozed' : 'Thread unsnoozed'
    });
  },

  rsvpInvite: async (messageId, status) => {
    await window.meridian.rsvpInvite(messageId, status);
    const activeId = get().activeThreadId;
    if (activeId) {
      await get().selectThread(activeId, { allowRemoteImages: get().allowRemoteImagesForThread });
    }
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({
      tone: 'success',
      title: `RSVP updated: ${status.charAt(0).toUpperCase() + status.slice(1)}`
    });
  },

  setCalendarMode: async (calendarMode) => {
    set({ calendarMode });
    await get().refreshEvents();
  },

  setCalendarAnchorDate: async (calendarAnchorDate) => {
    set({ calendarAnchorDate });
    await get().refreshEvents();
  },

  shiftCalendarDate: async (deltaDays) => {
    const [y, m, d] = get().calendarAnchorDate.split('-').map(Number);
    const next = new Date(y, (m || 1) - 1, (d || 1) + deltaDays);
    set({ calendarAnchorDate: toDateKey(next) });
    await get().refreshEvents();
  },

  shiftCalendarMonth: async (deltaMonths) => {
    const [y, m] = get().calendarAnchorDate.split('-').map(Number);
    const next = new Date(y, (m || 1) - 1 + deltaMonths, 1);
    set({ calendarAnchorDate: toDateKey(next) });
    await get().refreshEvents();
  },

  refreshEvents: async () => {
    const { startIso, endIso } = computeCalendarWindow(
      get().calendarAnchorDate,
      get().calendarMode
    );
    const events = await window.meridian.listEventsInRange(startIso, endIso);
    set({ events });
  },

  refreshTodayEvents: async () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    end.setHours(23, 59, 59, 999);
    const todayEvents = await window.meridian.listEventsInRange(
      start.toISOString(),
      end.toISOString()
    );
    set({ todayEvents });
  },

  toggleCalendarVisibility: async (calendarId, isVisible) => {
    await window.meridian.setCalendarVisibility(calendarId, isVisible);
    const calendars = await window.meridian.listCalendars();
    set({ calendars });
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
  },

  saveEvent: async (input) => {
    await window.meridian.saveEvent(input);
    set({ eventEditorDraft: null });
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({ tone: 'success', title: input.id ? 'Event updated' : 'Event created' });
  },

  deleteEvent: async (eventId) => {
    await window.meridian.deleteEvent(eventId);
    set({ eventEditorDraft: null });
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents(), get().refreshM2Meta()]);
    get().pushToast({ tone: 'info', title: 'Event deleted' });
  },

  saveOccurrenceException: async (masterEventId, originalStartIso, override) => {
    if (!window.meridian.saveOccurrenceException) return;
    await window.meridian.saveOccurrenceException(masterEventId, originalStartIso, override);
    set({ eventEditorDraft: null });
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({ tone: 'success', title: 'Updated this occurrence only' });
  },

  deleteOccurrence: async (masterEventId, occurrenceStartIso) => {
    if (!window.meridian.deleteOccurrence) return;
    await window.meridian.deleteOccurrence(masterEventId, occurrenceStartIso);
    set({ eventEditorDraft: null });
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({ tone: 'info', title: 'Removed this occurrence from series' });
  },

  rescheduleEvent: async (ev, newStartIso, newEndIso) => {
    if (ev.mirrorRuleId) {
      get().pushToast({
        tone: 'warning',
        title: 'Mirrored Busy events are managed by Privacy Shield'
      });
      return;
    }
    const cal = get().calendars.find((c) => c.id === ev.calendarId);
    if (cal?.readOnly) {
      get().pushToast({ tone: 'warning', title: 'Read-only calendar cannot be rescheduled' });
      return;
    }
    const startMs = new Date(newStartIso).getTime();
    const endMs = new Date(newEndIso).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) return;

    const payload: SaveEventInput = {
      id: ev.eventId,
      accountId: ev.accountId,
      calendarId: ev.calendarId,
      title: ev.title,
      description: ev.description,
      location: ev.location,
      meetingUrl: ev.meetingUrl,
      startAt: newStartIso,
      endAt: newEndIso,
      isAllDay: ev.isAllDay,
      rrule: ev.isRecurring ? null : ev.rrule,
      attendees: ev.attendees,
      reminderMinutes: ev.reminderMinutes,
      sourceMessageId: ev.sourceMessageId
    };

    if (ev.isRecurring && window.meridian.saveOccurrenceException) {
      await get().saveOccurrenceException(ev.eventId, ev.startAt, payload);
    } else {
      await get().saveEvent(payload);
    }
  },

  toggleTasksPanel: () => set((s) => ({ tasksPanelOpen: !s.tasksPanelOpen })),

  refreshM2Meta: async () => {
    const api = window.meridian;
    if (!api) return;
    const [tasks, mirrorRules] = await Promise.all([
      api.listTasks?.() ?? Promise.resolve(get().tasks),
      api.listMirrorRules?.() ?? Promise.resolve(get().mirrorRules)
    ]);
    set({ tasks, mirrorRules });
  },

  saveTask: async (input) => {
    if (!window.meridian.saveTask) return;
    await window.meridian.saveTask(input);
    await get().refreshM2Meta();
    get().pushToast({ tone: 'success', title: input.id ? 'Task updated' : 'Task added' });
  },

  toggleTask: async (taskId) => {
    if (!window.meridian.toggleTask) return;
    await window.meridian.toggleTask(taskId);
    await get().refreshM2Meta();
  },

  deleteTask: async (taskId) => {
    if (!window.meridian.deleteTask) return;
    await window.meridian.deleteTask(taskId);
    await get().refreshM2Meta();
    get().pushToast({ tone: 'info', title: 'Task removed' });
  },

  scheduleTaskOnSlot: async (taskId, calendarId, startIso) => {
    if (!window.meridian.scheduleTaskOnSlot) return;
    const res = await window.meridian.scheduleTaskOnSlot(taskId, calendarId, startIso);
    await Promise.all([get().refreshM2Meta(), get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({
      tone: 'success',
      title: `Time-blocked "${res.task.title}"`,
      detail: new Date(res.event.startAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    });
  },

  saveMirrorRule: async (input) => {
    if (!window.meridian.saveMirrorRule) return;
    await window.meridian.saveMirrorRule(input);
    await Promise.all([get().refreshM2Meta(), get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({ tone: 'success', title: 'Busy Mirror rule saved & synced' });
  },

  deleteMirrorRule: async (ruleId) => {
    if (!window.meridian.deleteMirrorRule) return;
    await window.meridian.deleteMirrorRule(ruleId);
    await Promise.all([get().refreshM2Meta(), get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({ tone: 'info', title: 'Busy Mirror rule removed' });
  },

  syncBusyMirrors: async () => {
    if (!window.meridian.syncBusyMirrors) return;
    const res = await window.meridian.syncBusyMirrors();
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({
      tone: 'success',
      title: 'Busy mirrors synced',
      detail: `${res.created} created, ${res.updated} updated, ${res.deleted} removed`
    });
  },

  scheduleFocusTime: async (days = 7) => {
    if (!window.meridian.scheduleFocusTime) return;
    const res = await window.meridian.scheduleFocusTime({ days });
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
    get().pushToast({
      tone: res.scheduled > 0 ? 'success' : 'info',
      title:
        res.scheduled > 0
          ? `Protected ${res.scheduled} Focus Time block${res.scheduled === 1 ? '' : 's'}`
          : 'Focus Time already protected or no open slots found'
    });
  },

  refreshBriefing: async (enhanceWithAi = false) => {
    if (!window.meridian.getDailyBriefing) return;
    set({ briefingLoading: true });
    try {
      const briefing = await window.meridian.getDailyBriefing({ enhanceWithAi });
      set({ briefing });
    } finally {
      set({ briefingLoading: false });
    }
  },

  refreshOooConfigs: async () => {
    if (!window.meridian.listOooConfigs) return;
    const oooConfigs = await window.meridian.listOooConfigs();
    set({ oooConfigs });
  },

  saveOooConfig: async (input) => {
    if (!window.meridian.saveOooConfig) return null;
    const result = await window.meridian.saveOooConfig(input);
    await get().refreshOooConfigs();
    if (result.remoteStillActive) {
      get().pushToast({
        tone: 'warning',
        title: 'Server-side Out-of-Office still active',
        detail:
          result.remoteNote ||
          'Could not turn off server-side OOO. Re-authenticate or disable it on your mail server.'
      });
    } else {
      get().pushToast({
        tone: result.syncedRemote ? 'success' : 'info',
        title: input.enabled ? 'Out-of-Office saved' : 'Out-of-Office disabled',
        detail: result.syncedRemote
          ? 'Synced natively to your mail server.'
          : result.remoteNote || 'Local desktop auto-responder saved.'
      });
    }
    return result;
  },

  openSearchWithQuery: (query) => {
    set({ searchInitialQuery: query, searchOpen: true });
  },

  lockApp: () => {
    if (get().settings.appLockEnabled) {
      set({ isAppLocked: true });
      void window.meridian?.lockApp?.();
    }
  },

  unlockApp: async (pin) => {
    if (!window.meridian.verifyAppLockPin) {
      set({ isAppLocked: false });
      return { ok: true };
    }
    const res = await window.meridian.verifyAppLockPin(pin);
    if (res.ok) {
      set({ isAppLocked: false });
      if (get().accounts.length === 0) {
        await get().bootstrap();
      }
    }
    return res;
  },

  setAppLockPin: async (pin, idleMinutes) => {
    if (!window.meridian.setAppLockPin) return;
    await window.meridian.setAppLockPin(pin, idleMinutes);
    const settings = await window.meridian.getSettings();
    set({ settings });
    get().pushToast({ tone: 'success', title: 'App Lock PIN enabled' });
  },

  disableAppLockPin: async (currentPin) => {
    if (!window.meridian.disableAppLockPin) return;
    await window.meridian.disableAppLockPin(currentPin);
    const settings = await window.meridian.getSettings();
    set({ settings, isAppLocked: false });
    get().pushToast({ tone: 'info', title: 'App Lock disabled' });
  },

  checkForUpdates: async () => {
    if (!window.meridian.checkForUpdates) return null;
    const res = await window.meridian.checkForUpdates();
    set({ lastUpdateCheck: res });
    return res;
  },

  setWindowMaximized: (isWindowMaximized) => set({ isWindowMaximized }),

  openComposer: (draft) => {
    const defaultAcc =
      get().accounts.find((a) => a.capabilities.mail)?.id ?? get().accounts[0]?.id ?? '';
    set({
      composerDraft: {
        accountId: draft?.accountId || defaultAcc,
        to: draft?.to ?? '',
        cc: draft?.cc ?? '',
        bcc: draft?.bcc ?? '',
        subject: draft?.subject ?? '',
        bodyText: draft?.bodyText ?? '',
        bodyHtml: draft?.bodyHtml ?? '',
        inReplyToThreadId: draft?.inReplyToThreadId,
        draftId: draft?.draftId,
        attachments: draft?.attachments,
        followUpDays: draft?.followUpDays,
        activeSignatureId: draft?.activeSignatureId,
        skipAutoSignature: draft?.skipAutoSignature,
        mode: draft?.mode ?? 'new'
      }
    });
  },

  closeComposer: () => set({ composerDraft: null }),

  sendComposedMail: async (input, opts) => {
    const delaySec = get().settings.undoSendSeconds ?? 0;

    if (opts?.sendAtIso && window.meridian.scheduleSend) {
      await window.meridian.scheduleSend(input, opts.sendAtIso, { isUndoGrace: false });
      set({ composerDraft: null });
      await get().refreshM1Meta();
      get().pushToast({
        tone: 'success',
        title: 'Email scheduled',
        detail: `Will send at ${new Date(opts.sendAtIso).toLocaleString()}`
      });
      return;
    }

    if (!opts?.immediate && delaySec > 0 && window.meridian.scheduleSend) {
      const sendAt = new Date(Date.now() + delaySec * 1000).toISOString();
      const queued = await window.meridian.scheduleSend(input, sendAt, { isUndoGrace: true });
      set({
        composerDraft: null,
        pendingUndoSend: {
          id: queued.id,
          subject: input.subject || '(No Subject)',
          sendAt,
          payload: input
        }
      });
      if (undoDismissTimer) clearTimeout(undoDismissTimer);
      undoDismissTimer = setTimeout(() => {
        if (get().pendingUndoSend?.id === queued.id) {
          set({ pendingUndoSend: null });
        }
      }, delaySec * 1000);
      return;
    }

    await window.meridian.sendMail(input);
    set({ composerDraft: null });
    await Promise.all([get().refreshThreads(), get().refreshM1Meta()]);
    get().pushToast({ tone: 'success', title: 'Email sent' });
  },

  cancelPendingUndoSend: async () => {
    const pending = get().pendingUndoSend;
    if (!pending) return;
    if (undoDismissTimer) clearTimeout(undoDismissTimer);
    const res = await window.meridian.cancelScheduledSend?.(pending.id);
    set({ pendingUndoSend: null });
    if (res?.cancelled) {
      get().openComposer({
        accountId: pending.payload.accountId,
        to: pending.payload.to.map((r) => r.email).join(', '),
        cc: (pending.payload.cc ?? []).map((r) => r.email).join(', '),
        bcc: (pending.payload.bcc ?? []).map((r) => r.email).join(', '),
        subject: pending.payload.subject,
        bodyText: pending.payload.bodyText,
        bodyHtml: pending.payload.bodyHtml,
        inReplyToThreadId: pending.payload.inReplyToThreadId,
        draftId: pending.payload.draftId,
        attachments: pending.payload.attachments?.map((a) => ({
          filename: a.filename,
          path: a.path,
          sizeBytes: 0
        })),
        skipAutoSignature: true,
        mode: 'new'
      });
      get().pushToast({ tone: 'info', title: 'Send cancelled — returned to composer' });
    } else {
      get().pushToast({ tone: 'warning', title: 'Email was already sent' });
    }
  },

  openEventEditor: (draft) => {
    const writableCal =
      get().calendars.find((c) => !c.readOnly && c.isPrimary) ??
      get().calendars.find((c) => !c.readOnly) ??
      get().calendars[0];
    const start = new Date();
    start.setMinutes(0, 0, 0);
    start.setHours(start.getHours() + 1);
    const end = new Date(start.getTime() + 60 * 60 * 1000);

    set({
      eventEditorDraft: {
        accountId: draft?.accountId ?? writableCal?.accountId ?? '',
        calendarId: draft?.calendarId ?? writableCal?.id ?? '',
        title: draft?.title ?? '',
        description: draft?.description ?? '',
        location: draft?.location ?? '',
        meetingUrl: draft?.meetingUrl ?? null,
        startAt: draft?.startAt ?? start.toISOString(),
        endAt: draft?.endAt ?? end.toISOString(),
        isAllDay: draft?.isAllDay ?? false,
        rrule: draft?.rrule ?? null,
        attendees: draft?.attendees ?? [],
        reminderMinutes: draft?.reminderMinutes ?? 15,
        sourceMessageId: draft?.sourceMessageId ?? null,
        id: draft?.id,
        occurrenceOriginalStartAt: draft?.occurrenceOriginalStartAt,
        occurrenceOriginalEndAt: draft?.occurrenceOriginalEndAt,
        mirrorRuleId: draft?.mirrorRuleId ?? null
      }
    });
  },

  closeEventEditor: () => set({ eventEditorDraft: null }),

  openEventFromMessage: (msg, slot) => {
    const accountCal =
      get().calendars.find((c) => c.accountId === msg.accountId && !c.readOnly) ??
      get().calendars.find((c) => !c.readOnly);

    const attendees = [
      { name: msg.fromName, email: msg.fromEmail, status: 'needs_action' as const },
      ...msg.to
        .filter((a) => a.email !== msg.fromEmail)
        .map((a) => ({ name: a.name, email: a.email, status: 'needs_action' as const }))
    ];

    get().openEventEditor({
      accountId: accountCal?.accountId ?? msg.accountId,
      calendarId: accountCal?.id ?? '',
      title: msg.subject.replace(/^(Re:|Fwd:)\s*/i, ''),
      description: `Scheduled from email by ${msg.fromName} (${msg.fromEmail}):\n\n${msg.snippet}`,
      startAt: slot?.startAt,
      endAt: slot?.endAt,
      attendees,
      sourceMessageId: msg.id
    });
  },

  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  refreshAccountsAndMeta: async () => {
    const [accounts, folders, calendars] = await Promise.all([
      window.meridian.listAccounts(),
      window.meridian.listFolders(),
      window.meridian.listCalendars()
    ]);
    set({ accounts, folders, calendars });
    await Promise.all([
      get().refreshThreads(),
      get().refreshEvents(),
      get().refreshTodayEvents(),
      get().refreshM2Meta()
    ]);
  },

  refreshSenders: async (query) => {
    const senders = await window.meridian.listSenders(query);
    set({ senders });
  },

  updateSettings: async (patch) => {
    const settings = await window.meridian.updateSettings(patch);
    applyThemeClass(settings.theme);
    set({ settings });
  },

  triggerSync: async (accountId) => {
    set({ syncStatus: { accountId: accountId ?? 'all', state: 'syncing' } });
    try {
      await window.meridian.syncNow(accountId);
      await get().refreshAccountsAndMeta();
    } finally {
      set({
        syncStatus: {
          accountId: accountId ?? 'all',
          state: 'idle',
          lastSyncedAt: new Date().toISOString()
        }
      });
    }
  },

  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  dismissConflict: (entityId) =>
    set((s) => ({ conflicts: s.conflicts.filter((c) => c.entityId !== entityId) }))
}));
