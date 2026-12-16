import { create } from 'zustand';
import type {
  Account,
  AppSettings,
  Calendar,
  ExpandedEventOccurrence,
  Folder,
  MailFilterMode,
  MailSmartView,
  SanitizedMessage,
  SaveEventInput,
  SendMailInput,
  SenderSummary,
  SyncConflictEvent,
  SyncStatusEvent,
  ThreadSummary,
  UpdateSettingsInput
} from '../../shared/types';
import type { MessageFlagPatch } from '../../shared/ipc';

export type ActiveWorkspaceView =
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
  mode: 'new' | 'reply' | 'reply_all' | 'forward';
}

export interface EventEditorDraft extends Partial<SaveEventInput> {
  occurrenceOriginalStartAt?: string;
  occurrenceOriginalEndAt?: string;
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
  settings: AppSettings;

  // Mail state
  smartView: MailSmartView;
  selectedFolderId: string | null;
  selectedAccountIds: string[];
  filterMode: MailFilterMode;
  inlineSearch: string;
  threads: ThreadSummary[];
  activeThreadId: string | null;
  activeMessages: SanitizedMessage[];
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

  setSmartView: (view: MailSmartView, folderId?: string | null) => Promise<void>;
  toggleAccountFilter: (accountId: string) => Promise<void>;
  clearAccountFilter: () => Promise<void>;
  setFilterMode: (mode: MailFilterMode) => Promise<void>;
  setInlineSearch: (q: string) => Promise<void>;

  refreshThreads: () => Promise<void>;
  selectThread: (threadId: string | null, opts?: { allowRemoteImages?: boolean }) => Promise<void>;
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
  aiApiKeyConfigured: false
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
  settings: DEFAULT_SETTINGS,
  smartView: 'unified_inbox' as MailSmartView,
  selectedFolderId: null as string | null,
  selectedAccountIds: [] as string[],
  filterMode: 'all' as MailFilterMode,
  inlineSearch: '',
  threads: [] as ThreadSummary[],
  activeThreadId: null as string | null,
  activeMessages: [] as SanitizedMessage[],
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

    const [accounts, folders, calendars, settings, senders] = await Promise.all([
      api.listAccounts(),
      api.listFolders(),
      api.listCalendars(),
      api.getSettings(),
      api.listSenders()
    ]);

    applyThemeClass(settings.theme);
    set({ accounts, folders, calendars, settings, senders, initialized: true });

    await Promise.all([get().refreshThreads(), get().refreshEvents(), get().refreshTodayEvents()]);

    const firstThread = get().threads[0];
    if (firstThread && !get().activeThreadId) {
      await get().selectThread(firstThread.threadId);
    }
  },

  setActiveView: (view) => {
    set({ activeView: view });
    if (view === 'senders') void get().refreshSenders();
    if (view === 'calendar' || view === 'split') void get().refreshEvents();
  },

  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleAgendaRail: () => set((s) => ({ agendaRailOpen: !s.agendaRailOpen })),

  setSmartView: async (smartView, folderId = null) => {
    set({ smartView, selectedFolderId: folderId, activeView: get().activeView === 'split' ? 'split' : 'mail' });
    await get().refreshThreads();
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
      accountIds: s.selectedAccountIds.length > 0 ? s.selectedAccountIds : undefined,
      filterMode: s.filterMode,
      search: s.inlineSearch || undefined
    });
    set({ threads });
  },

  selectThread: async (threadId, opts) => {
    if (!threadId) {
      set({ activeThreadId: null, activeMessages: [], allowRemoteImagesForThread: false });
      return;
    }
    const allowRemote = Boolean(opts?.allowRemoteImages);
    const msgs = await window.meridian.getThread(threadId, { allowRemoteImages: allowRemote });
    set({
      activeThreadId: threadId,
      activeMessages: msgs,
      allowRemoteImagesForThread: allowRemote
    });

    if (msgs.some((m) => !m.isRead)) {
      await window.meridian.updateThreadFlags(threadId, { isRead: true });
      await get().refreshThreads();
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
      await get().refreshSenders();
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
    await Promise.all([get().refreshEvents(), get().refreshTodayEvents()]);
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
        mode: draft?.mode ?? 'new'
      }
    });
  },

  closeComposer: () => set({ composerDraft: null }),

  sendComposedMail: async (input, opts) => {
    const delaySec = get().settings.undoSendSeconds ?? 0;

    if (opts?.sendAtIso && window.meridian.scheduleSend) {
      await window.meridian.scheduleSend(input, opts.sendAtIso);
      set({ composerDraft: null });
      get().pushToast({
        tone: 'success',
        title: 'Email scheduled',
        detail: `Will send at ${new Date(opts.sendAtIso).toLocaleString()}`
      });
      return;
    }

    if (!opts?.immediate && delaySec > 0 && window.meridian.scheduleSend) {
      const sendAt = new Date(Date.now() + delaySec * 1000).toISOString();
      const queued = await window.meridian.scheduleSend(input, sendAt);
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
    await get().refreshThreads();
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
        occurrenceOriginalEndAt: draft?.occurrenceOriginalEndAt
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
    await Promise.all([get().refreshThreads(), get().refreshEvents(), get().refreshTodayEvents()]);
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
