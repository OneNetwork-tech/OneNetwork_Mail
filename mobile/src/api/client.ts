import type {
  Account,
  Calendar,
  DailyBriefingData,
  ExpandedEventOccurrence,
  SanitizedMessage,
  SaveEventInput,
  SendMailInput,
  TaskInput,
  TaskItem,
  ThreadSummary
} from '../../../src/shared/types';

export type MobileMailFilter = 'unified_inbox' | 'starred' | 'sent' | 'archive' | 'trash';

export interface MobileBootstrapData {
  accounts: Account[];
  calendars: Calendar[];
  threads: ThreadSummary[];
  events: ExpandedEventOccurrence[];
  tasks: TaskItem[];
  briefing: DailyBriefingData;
}

export interface PairingConfig {
  serverUrl: string;
  token: string;
}

const PAIRING_STORAGE_KEY = 'onenetwork_mobile_pairing_v2';
const LOCAL_STATE_STORAGE_KEY = 'onenetwork_mobile_local_v2';
const memoryStorage = new Map<string, string>();

export function resetMobileMemoryStorage(): void {
  memoryStorage.clear();
}

function safeStorageGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.getItem === 'function') {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall back to in-memory storage
  }
  return memoryStorage.get(key) ?? null;
}

function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.setItem === 'function') {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fall back to in-memory storage
  }
  memoryStorage.set(key, value);
}

function safeStorageRemove(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage && typeof window.localStorage.removeItem === 'function') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
  memoryStorage.delete(key);
}

interface LocalWorkspaceState {
  accounts: Account[];
  calendars: Calendar[];
  threads: ThreadSummary[];
  messagesByThread: Record<string, SanitizedMessage[]>;
  events: ExpandedEventOccurrence[];
  tasks: TaskItem[];
}

function createInitialLocalWorkspace(): LocalWorkspaceState {
  const now = new Date();
  const inTwoHours = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const inThreeHours = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const isoNow = now.toISOString();

  const accounts: Account[] = [
    {
      id: 'local-work',
      name: 'Work Mail',
      email: 'you@onenetwork.mail',
      avatarInitials: 'WM',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#6366f1',
      credentialRef: null,
      config: {},
      syncEnabled: true,
      lastSyncedAt: isoNow,
      lastError: null,
      createdAt: isoNow
    },
    {
      id: 'local-personal',
      name: 'Personal',
      email: 'personal@onenetwork.mail',
      avatarInitials: 'PM',
      providerType: 'demo',
      capabilities: { mail: true, calendar: true },
      color: '#10b981',
      credentialRef: null,
      config: {},
      syncEnabled: true,
      lastSyncedAt: isoNow,
      lastError: null,
      createdAt: isoNow
    }
  ];

  const calendars: Calendar[] = [
    {
      id: 'cal-work',
      accountId: 'local-work',
      remoteId: 'primary',
      name: 'Work Schedule',
      color: '#6366f1',
      isVisible: true,
      isPrimary: true,
      readOnly: false,
      ctag: null
    },
    {
      id: 'cal-personal',
      accountId: 'local-personal',
      remoteId: 'personal',
      name: 'Personal',
      color: '#10b981',
      isVisible: true,
      isPrimary: false,
      readOnly: false,
      ctag: null
    }
  ];

  const threads: ThreadSummary[] = [
    {
      threadId: 'local-t-1',
      accountId: 'local-work',
      accountColor: '#6366f1',
      accountEmail: 'you@onenetwork.mail',
      subject: 'Welcome to OneNetwork Mail Mobile',
      snippet: 'Pair with OneNetwork Mail Desktop in Settings to sync all your Gmail, Outlook, IMAP, and CalDAV accounts.',
      latestDate: isoNow,
      participants: [{ name: 'OneNetwork Team', email: 'hello@onenetwork.mail' }],
      messageCount: 1,
      unreadCount: 1,
      isStarred: true,
      isPinned: true,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: false,
      snoozedUntil: null,
      hasAttachments: false,
      hasInvite: false,
      latestMessageId: 'local-m-1'
    },
    {
      threadId: 'local-t-2',
      accountId: 'local-personal',
      accountColor: '#10b981',
      accountEmail: 'personal@onenetwork.mail',
      subject: 'Weekend Flight & Hotel Confirmation',
      snippet: 'Your boarding pass and hotel check-in details are ready for Saturday.',
      latestDate: new Date(now.getTime() - 3 * 60 * 60 * 1000).toISOString(),
      participants: [{ name: 'Travel Desk', email: 'trips@onenetwork.mail' }],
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
      latestMessageId: 'local-m-2'
    }
  ];

  const messagesByThread: Record<string, SanitizedMessage[]> = {
    'local-t-1': [
      {
        id: 'local-m-1',
        accountId: 'local-work',
        folderId: 'inbox',
        remoteUid: '1',
        messageIdHeader: '<welcome@onenetwork.mail>',
        threadId: 'local-t-1',
        subject: 'Welcome to OneNetwork Mail Mobile',
        fromName: 'OneNetwork Team',
        fromEmail: 'hello@onenetwork.mail',
        to: [{ name: 'You', email: 'you@onenetwork.mail' }],
        cc: [],
        bcc: [],
        snippet: threads[0].snippet,
        bodyText:
          'Welcome to OneNetwork Mail 2.0 for Android & iPhone!\n\nYou can test Mail, Daily Briefing, Calendar, and Tasks right now in Standalone Mode — or open Settings on OneNetwork Mail Desktop (Windows/macOS/Ubuntu), turn on Mobile Companion, and enter your Server URL & Pairing Token in the Settings tab below.',
        bodyHtml:
          '<p><strong>Welcome to OneNetwork Mail 2.0</strong> for Android &amp; iPhone!</p><p>You can explore Mail, Daily Briefing, Calendar, and Tasks immediately in <em>Standalone Mode</em> — or pair with OneNetwork Mail Desktop under <strong>Settings</strong> to sync Gmail, Microsoft 365, IMAP/SMTP, and CalDAV over your local network or VPN.</p>',
        sanitizedHtml:
          '<p><strong>Welcome to OneNetwork Mail 2.0</strong> for Android &amp; iPhone!</p><p>You can explore Mail, Daily Briefing, Calendar, and Tasks immediately in <em>Standalone Mode</em> — or pair with OneNetwork Mail Desktop under <strong>Settings</strong> to sync Gmail, Microsoft 365, IMAP/SMTP, and CalDAV over your local network or VPN.</p>',
        blockedRemoteCount: 0,
        senderTrusted: true,
        attachments: [],
        date: isoNow,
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
        createdAt: isoNow
      }
    ],
    'local-t-2': [
      {
        id: 'local-m-2',
        accountId: 'local-personal',
        folderId: 'inbox',
        remoteUid: '2',
        messageIdHeader: '<flight@onenetwork.mail>',
        threadId: 'local-t-2',
        subject: 'Weekend Flight & Hotel Confirmation',
        fromName: 'Travel Desk',
        fromEmail: 'trips@onenetwork.mail',
        to: [{ name: 'You', email: 'personal@onenetwork.mail' }],
        cc: [],
        bcc: [],
        snippet: threads[1].snippet,
        bodyText: 'Check-in opens 24 hours before departure. Terminal 2, Gate B14.',
        bodyHtml: '<p>Check-in opens 24 hours before departure. Terminal 2, Gate B14.</p>',
        sanitizedHtml: '<p>Check-in opens 24 hours before departure. Terminal 2, Gate B14.</p>',
        blockedRemoteCount: 0,
        senderTrusted: true,
        attachments: [],
        date: threads[1].latestDate,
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
        createdAt: threads[1].latestDate
      }
    ]
  };

  const events: ExpandedEventOccurrence[] = [
    {
      occurrenceId: 'occ-1',
      eventId: 'ev-1',
      accountId: 'local-work',
      calendarId: 'cal-work',
      calendarColor: '#6366f1',
      calendarName: 'Work Schedule',
      accountName: 'Work Mail',
      title: 'Team Standup & Product Sync',
      description: 'Review sprint milestones and mobile rollout.',
      location: 'Video Call',
      meetingUrl: null,
      startAt: inTwoHours.toISOString(),
      endAt: inThreeHours.toISOString(),
      isAllDay: false,
      isRecurring: false,
      rrule: null,
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [{ name: 'Elena', email: 'elena@onenetwork.mail', status: 'accepted' }],
      reminderMinutes: 15,
      sourceMessageId: null,
      conflictCount: 0,
      conflictingEventIds: []
    }
  ];

  const tasks: TaskItem[] = [
    {
      id: 'task-1',
      title: 'Pair OneNetwork Mail Mobile with Desktop',
      notes: 'Open Settings -> Mobile Companion on desktop',
      dueDate: isoNow.slice(0, 10),
      priority: 'high',
      status: 'todo',
      durationMinutes: 15,
      sourceMessageId: null,
      scheduledEventId: null,
      createdAt: isoNow,
      updatedAt: isoNow
    }
  ];

  return { accounts, calendars, threads, messagesByThread, events, tasks };
}

function loadLocalWorkspace(): LocalWorkspaceState {
  try {
    const raw = safeStorageGet(LOCAL_STATE_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as LocalWorkspaceState;
  } catch {
    // Fall back to fresh workspace
  }
  const initial = createInitialLocalWorkspace();
  saveLocalWorkspace(initial);
  return initial;
}

function saveLocalWorkspace(state: LocalWorkspaceState): void {
  safeStorageSet(LOCAL_STATE_STORAGE_KEY, JSON.stringify(state));
}

export function loadSavedPairing(): PairingConfig | null {
  try {
    const raw = safeStorageGet(PAIRING_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PairingConfig>;
    if (parsed.serverUrl && parsed.token) {
      return { serverUrl: parsed.serverUrl, token: parsed.token };
    }
  } catch {
    // Ignore malformed saved pairing
  }
  return null;
}

export function savePairing(config: PairingConfig | null): void {
  if (!config) {
    safeStorageRemove(PAIRING_STORAGE_KEY);
  } else {
    safeStorageSet(PAIRING_STORAGE_KEY, JSON.stringify(config));
  }
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class MobileApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = 'MobileApiError';
  }
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Enter a valid Server URL (e.g. http://192.168.1.20:3847)');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Server URL must start with http:// or https://');
  }
  return trimmed;
}

function buildLocalBriefing(state: LocalWorkspaceState): DailyBriefingData {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const openTasks = state.tasks.filter((t) => t.status === 'todo');
  const unreadThreads = state.threads.filter((t) => !t.isArchived && !t.isTrashed && t.unreadCount > 0);
  return {
    generatedAt: new Date().toISOString(),
    greeting,
    summary: `You have ${state.events.length} upcoming event(s), ${unreadThreads.length} unread thread(s), and ${openTasks.length} open task(s).`,
    usedLocalFallback: true,
    stats: {
      meetingsToday: state.events.length,
      conflictCount: 0,
      unreadVipCount: unreadThreads.length,
      dueFollowUpCount: 0,
      openTasksCount: openTasks.length,
      highPriorityTasksCount: openTasks.filter((t) => t.priority === 'high').length
    },
    meetings: state.events,
    vipUnreadThreads: unreadThreads,
    dueFollowUps: [],
    priorityTasks: openTasks
  };
}

export class MobileClient {
  private pairing: PairingConfig | null;
  private readonly fetchFn: typeof fetch;

  constructor(fetchImpl?: typeof fetch) {
    this.pairing = loadSavedPairing();
    this.fetchFn = fetchImpl ?? ((...args) => fetch(...args));
  }

  getPairing(): PairingConfig | null {
    return this.pairing;
  }

  isPaired(): boolean {
    return Boolean(this.pairing?.serverUrl && this.pairing?.token);
  }

  private async remoteFetch<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.pairing) {
      throw new Error('Not paired with Companion Server');
    }
    let res: Response;
    try {
      res = await this.fetchFn(`${this.pairing.serverUrl}${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${this.pairing.token}`,
          ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init?.headers as Record<string, string> | undefined)
        }
      });
    } catch {
      throw new MobileApiError(
        'Cannot reach OneNetwork Mail Desktop. Check Wi-Fi/VPN and ensure Mobile Companion is running.',
        0
      );
    }
    if (!res.ok) {
      let errText =
        res.status === 401
          ? 'Pairing token expired or invalid — re-pair in Settings.'
          : res.status === 423
            ? 'OneNetwork Mail Desktop is locked — unlock it on desktop first.'
            : res.status === 429
              ? 'Too many failed attempts — wait 30 seconds and try again.'
              : `HTTP ${res.status}`;
      try {
        const errBody = (await res.json()) as { error?: string };
        if (errBody.error) errText = errBody.error;
      } catch {
        // Ignore non-JSON error
      }
      throw new MobileApiError(errText, res.status);
    }
    return (await res.json()) as T;
  }

  async pair(serverUrl: string, token: string): Promise<MobileBootstrapData> {
    const cleanUrl = normalizeServerUrl(serverUrl);
    const cleanToken = token.trim();
    if (!cleanToken) {
      throw new Error('Pairing token is required');
    }
    const prev = this.pairing;
    this.pairing = { serverUrl: cleanUrl, token: cleanToken };
    try {
      await this.remoteFetch<{ ok: boolean }>('/api/pair', { method: 'POST' });
      const data = await this.bootstrap();
      savePairing(this.pairing);
      return data;
    } catch (err) {
      this.pairing = prev;
      throw err;
    }
  }

  disconnect(): void {
    this.pairing = null;
    savePairing(null);
  }

  async bootstrap(): Promise<MobileBootstrapData> {
    if (this.isPaired()) {
      return this.remoteFetch<MobileBootstrapData>('/api/bootstrap');
    }
    const local = loadLocalWorkspace();
    return {
      accounts: local.accounts,
      calendars: local.calendars,
      threads: local.threads.filter((t) => !t.isArchived && !t.isTrashed),
      events: local.events,
      tasks: local.tasks,
      briefing: buildLocalBriefing(local)
    };
  }

  async listThreads(opts: { view?: MobileMailFilter; search?: string } = {}): Promise<ThreadSummary[]> {
    if (this.isPaired()) {
      const qs = new URLSearchParams();
      if (opts.view) qs.set('view', opts.view);
      if (opts.search) qs.set('search', opts.search);
      const q = qs.toString();
      return this.remoteFetch<ThreadSummary[]>(`/api/threads${q ? `?${q}` : ''}`);
    }
    const local = loadLocalWorkspace();
    const searchLower = (opts.search ?? '').trim().toLowerCase();
    return local.threads.filter((t) => {
      if (searchLower) {
        return (
          t.subject.toLowerCase().includes(searchLower) ||
          t.snippet.toLowerCase().includes(searchLower) ||
          t.participants.some((p) => p.email.toLowerCase().includes(searchLower))
        );
      }
      if (opts.view === 'starred') return t.isStarred && !t.isTrashed;
      if (opts.view === 'archive') return t.isArchived && !t.isTrashed;
      if (opts.view === 'trash') return t.isTrashed;
      if (opts.view === 'sent') {
        return (
          t.threadId.startsWith('local-sent-') ||
          (local.messagesByThread[t.threadId] ?? []).some((m) => m.folderId === 'sent')
        );
      }
      return !t.isArchived && !t.isTrashed;
    });
  }

  async getThread(threadId: string): Promise<SanitizedMessage[]> {
    if (this.isPaired()) {
      return this.remoteFetch<SanitizedMessage[]>(`/api/threads/${encodeURIComponent(threadId)}`);
    }
    const local = loadLocalWorkspace();
    return local.messagesByThread[threadId] ?? [];
  }

  async updateThreadFlags(
    threadId: string,
    patch: { isRead?: boolean; isStarred?: boolean; isArchived?: boolean; isTrashed?: boolean }
  ): Promise<void> {
    if (this.isPaired()) {
      await this.remoteFetch(`/api/threads/${encodeURIComponent(threadId)}/flags`, {
        method: 'POST',
        body: JSON.stringify(patch)
      });
      return;
    }
    const local = loadLocalWorkspace();
    local.threads = local.threads.map((t) =>
      t.threadId === threadId
        ? {
            ...t,
            unreadCount: patch.isRead === true ? 0 : patch.isRead === false ? 1 : t.unreadCount,
            isStarred: patch.isStarred ?? t.isStarred,
            isArchived: patch.isArchived ?? t.isArchived,
            isTrashed: patch.isTrashed ?? t.isTrashed
          }
        : t
    );
    saveLocalWorkspace(local);
  }

  async sendMail(input: SendMailInput): Promise<{ messageId: string }> {
    if (this.isPaired()) {
      return this.remoteFetch<{ messageId: string }>('/api/mail/send', {
        method: 'POST',
        body: JSON.stringify(input)
      });
    }
    const local = loadLocalWorkspace();
    const id = `local-sent-${Date.now()}`;
    const now = new Date().toISOString();
    const acc = local.accounts.find((a) => a.id === input.accountId) ?? local.accounts[0];
    const safeHtml = input.bodyHtml || `<p>${escapeHtml(input.bodyText).replace(/\r?\n/g, '<br/>')}</p>`;
    const msg: SanitizedMessage = {
      id,
      accountId: acc.id,
      folderId: 'sent',
      remoteUid: id,
      messageIdHeader: `<${id}@onenetwork.mail>`,
      threadId: input.inReplyToThreadId || id,
      subject: input.subject || '(No Subject)',
      fromName: acc.name,
      fromEmail: acc.email,
      to: input.to,
      cc: input.cc ?? [],
      bcc: input.bcc ?? [],
      snippet: input.bodyText.slice(0, 120),
      bodyText: input.bodyText,
      bodyHtml: safeHtml,
      sanitizedHtml: safeHtml,
      blockedRemoteCount: 0,
      senderTrusted: true,
      attachments: [],
      date: now,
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
      createdAt: now
    };
    const tid = msg.threadId;
    local.messagesByThread[tid] = [...(local.messagesByThread[tid] ?? []), msg];
    const existingIdx = local.threads.findIndex((t) => t.threadId === tid);
    if (existingIdx >= 0) {
      const existing = local.threads[existingIdx];
      local.threads[existingIdx] = {
        ...existing,
        snippet: msg.snippet,
        latestDate: now,
        messageCount: local.messagesByThread[tid].length,
        latestMessageId: id
      };
    } else {
      local.threads.unshift({
        threadId: tid,
        accountId: acc.id,
        accountColor: acc.color,
        accountEmail: acc.email,
        subject: msg.subject,
        snippet: msg.snippet,
        latestDate: now,
        participants: input.to,
        messageCount: 1,
        unreadCount: 0,
        isStarred: false,
        isPinned: false,
        isFocused: true,
        isArchived: false,
        isTrashed: false,
        isDraft: false,
        snoozedUntil: null,
        hasAttachments: false,
        hasInvite: false,
        latestMessageId: id
      });
    }
    saveLocalWorkspace(local);
    return { messageId: id };
  }

  async saveEvent(input: SaveEventInput): Promise<void> {
    if (this.isPaired()) {
      await this.remoteFetch('/api/events', {
        method: 'POST',
        body: JSON.stringify(input)
      });
      return;
    }
    const local = loadLocalWorkspace();
    const cal = local.calendars.find((c) => c.id === input.calendarId) ?? local.calendars[0];
    const evId = `local-ev-${Date.now()}`;
    local.events.push({
      occurrenceId: `${evId}-occ`,
      eventId: evId,
      accountId: cal.accountId,
      calendarId: cal.id,
      calendarColor: cal.color,
      calendarName: cal.name,
      accountName: local.accounts.find((a) => a.id === cal.accountId)?.name ?? 'Account',
      title: input.title,
      description: input.description ?? '',
      location: input.location ?? '',
      meetingUrl: input.meetingUrl ?? null,
      startAt: input.startAt,
      endAt: input.endAt,
      isAllDay: Boolean(input.isAllDay),
      isRecurring: false,
      rrule: null,
      status: 'confirmed',
      rsvpStatus: 'accepted',
      attendees: [],
      reminderMinutes: 15,
      sourceMessageId: null,
      conflictCount: 0,
      conflictingEventIds: []
    });
    saveLocalWorkspace(local);
  }

  async saveTask(input: TaskInput): Promise<TaskItem> {
    if (this.isPaired()) {
      return this.remoteFetch<TaskItem>('/api/tasks', {
        method: 'POST',
        body: JSON.stringify(input)
      });
    }
    const local = loadLocalWorkspace();
    const now = new Date().toISOString();
    const item: TaskItem = {
      id: input.id ?? `local-task-${Date.now()}`,
      title: input.title.trim(),
      notes: input.notes ?? '',
      dueDate: input.dueDate ?? null,
      priority: input.priority ?? 'medium',
      status: input.status ?? 'todo',
      durationMinutes: input.durationMinutes ?? 30,
      sourceMessageId: null,
      scheduledEventId: null,
      createdAt: now,
      updatedAt: now
    };
    local.tasks.unshift(item);
    saveLocalWorkspace(local);
    return item;
  }

  async toggleTask(taskId: string): Promise<void> {
    if (this.isPaired()) {
      await this.remoteFetch(`/api/tasks/${encodeURIComponent(taskId)}/toggle`, { method: 'POST' });
      return;
    }
    const local = loadLocalWorkspace();
    local.tasks = local.tasks.map((t) =>
      t.id === taskId ? { ...t, status: t.status === 'done' ? 'todo' : 'done' } : t
    );
    saveLocalWorkspace(local);
  }

  async deleteTask(taskId: string): Promise<void> {
    if (this.isPaired()) {
      await this.remoteFetch(`/api/tasks/${encodeURIComponent(taskId)}`, { method: 'DELETE' });
      return;
    }
    const local = loadLocalWorkspace();
    local.tasks = local.tasks.filter((t) => t.id !== taskId);
    saveLocalWorkspace(local);
  }

  async syncNow(): Promise<void> {
    if (this.isPaired()) {
      await this.remoteFetch('/api/sync', { method: 'POST' });
    }
  }
}
