import { randomUUID } from 'crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import { basename, join, resolve, sep } from 'path';
import type { DatabaseSync } from 'node:sqlite';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { IPC_CHANNELS, IPC_EVENTS, type MessageFlagPatch } from '../../shared/ipc';
import type {
  Account,
  AccountInput,
  BusyMirrorRuleInput,
  CalendarEvent,
  ContactInput,
  EmailSignatureInput,
  EmailTemplateInput,
  FollowUpStatus,
  LabelInput,
  MailRuleInput,
  Message,
  OutOfOfficeInput,
  OutOfOfficeSaveResult,
  PopoutRequest,
  RsvpStatus,
  SanitizedMessage,
  SaveDraftInput,
  SaveEventInput,
  SendMailInput,
  TaskInput,
  TaskItem,
  ThreadListQuery,
  UndoSendQueuedEvent,
  UpdateSettingsInput
} from '../../shared/types';
import { type AccountsRepo, redactAccountForIpc } from '../db/accountsRepo';
import type { BusyMirrorRepo } from '../db/busyMirrorRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { ContactsRepo } from '../db/contactsRepo';
import type { FollowUpsRepo } from '../db/followUpsRepo';
import type { LabelsRepo } from '../db/labelsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { OooRepo } from '../db/oooRepo';
import type { OutboxRepo } from '../db/outboxRepo';
import type { RulesRepo } from '../db/rulesRepo';
import type { ScheduledSendRepo } from '../db/scheduledSendRepo';
import type { SettingsRepo } from '../db/settingsRepo';
import type { SignaturesTemplatesRepo } from '../db/signaturesTemplatesRepo';
import type { TasksRepo } from '../db/tasksRepo';
import type { PopoutDraftStore } from './popoutStore';
import {
  draftReplyAssistant,
  generateMeetingBrief,
  summarizeThreadAssistant,
  type AiRuntimeConfig
} from '../domain/aiAssistant';
import { deleteFutureMirrorsForRule, reconcileBusyMirrors } from '../domain/busyMirror';
import { detectConflicts } from '../domain/conflictDetector';
import { buildDailyBriefingData } from '../domain/dailyBriefing';
import { planFocusTimeBlocks } from '../domain/focusTime';
import { findFreeSlots, formatFreeSlotsText } from '../domain/freeSlots';
import { exportEventsToIcs, parseIcsEvents } from '../domain/icsService';
import { expandEventsInRange } from '../domain/recurrence';
import { resolveInlineCidImages, sanitizeEmailHtml, type InlineCidAsset } from '../domain/sanitizer';
import { executeOneClickUnsubscribe } from '../domain/unsubscribe';
import { checkForAppUpdates } from '../domain/updateChecker';
import { removeDemoAccounts, resetDemoWorkspace } from '../providers/demoProvider';
import type { CalDavProvider } from '../providers/calDavProvider';
import type { GoogleProvider } from '../providers/googleProvider';
import type { ImapSmtpProvider } from '../providers/imapSmtpProvider';
import type { MicrosoftProvider } from '../providers/microsoftProvider';
import type { ProviderAdapter, ProviderContext } from '../providers/types';
import type { AppLockService } from '../security/appLock';
import { createEncryptedBackup, restoreEncryptedBackup } from '../security/backupService';
import type { CredentialStore } from '../security/credentialStore';
import { generateCompanionToken, type CompanionSyncServer } from '../server/companionServer';
import type { SyncManager } from '../sync/syncManager';

export interface IpcDependencies {
  db: DatabaseSync;
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  calendarsRepo: CalendarsRepo;
  outboxRepo: OutboxRepo;
  rulesRepo: RulesRepo;
  scheduledSendRepo: ScheduledSendRepo;
  signaturesTemplatesRepo: SignaturesTemplatesRepo;
  followUpsRepo: FollowUpsRepo;
  labelsRepo: LabelsRepo;
  contactsRepo: ContactsRepo;
  tasksRepo: TasksRepo;
  mirrorRepo: BusyMirrorRepo;
  oooRepo: OooRepo;
  popoutDraftStore: PopoutDraftStore;
  settingsRepo: SettingsRepo;
  appLockService: AppLockService;
  companionServer?: CompanionSyncServer;
  credentialStore: CredentialStore;
  syncManager: SyncManager;
  imapSmtpProvider: ImapSmtpProvider;
  calDavProvider: CalDavProvider;
  googleProvider: GoogleProvider;
  microsoftProvider: MicrosoftProvider;
  resolveAdapter: (account: Account) => ProviderAdapter | null;
  getWindow: () => BrowserWindow | null;
  openPopoutWindow: (request: PopoutRequest) => void;
  notifyUndoSendQueued: (event: UndoSendQueuedEvent) => void;
  onSettingsChanged: (opts: { closeToTray: boolean; startWithWindows?: boolean }) => void;
  notifyMailUpdated: () => void;
  notifyCalendarUpdated: () => void;
}

export function buildProviderContext(
  deps: Pick<
    IpcDependencies,
    'accountsRepo' | 'messagesRepo' | 'calendarsRepo' | 'settingsRepo' | 'credentialStore'
  >,
  account: Account
): ProviderContext {
  const secrets = account.credentialRef
    ? deps.credentialStore.decryptBundle(account.credentialRef)
    : {};
  const ctx: ProviderContext = {
    account,
    secrets,
    accountsRepo: deps.accountsRepo,
    messagesRepo: deps.messagesRepo,
    calendarsRepo: deps.calendarsRepo,
    settingsRepo: deps.settingsRepo,
    updateSecrets: (bundle) => {
      ctx.secrets = bundle;
      deps.accountsRepo.updateCredentialRef(account.id, deps.credentialStore.encryptBundle(bundle));
    }
  };
  return ctx;
}

export function applyBulkFlagUpdate(
  deps: Pick<IpcDependencies, 'accountsRepo' | 'messagesRepo' | 'outboxRepo'>,
  threadIds: string[],
  patch: MessageFlagPatch
): { affected: number; hasRemoteMutations: boolean } {
  const updated = deps.messagesRepo.bulkUpdateThreadFlags(threadIds, patch);
  const touchedAccounts = new Set<string>();
  let hasRemoteMutations = false;

  for (const item of updated) {
    touchedAccounts.add(item.accountId);
    const acc = deps.accountsRepo.getAccount(item.accountId);
    if (acc && acc.providerType !== 'demo') {
      deps.outboxRepo.enqueue({
        accountId: acc.id,
        entityType: 'mail',
        action: 'flag_update',
        payload: { threadId: item.threadId, ...patch }
      });
      hasRemoteMutations = true;
    }
  }

  for (const accId of touchedAccounts) {
    deps.accountsRepo.recalculateFolderCounts(accId);
  }

  return { affected: updated.length, hasRemoteMutations };
}

export async function dispatchSendMail(
  deps: Pick<
    IpcDependencies,
    | 'accountsRepo'
    | 'messagesRepo'
    | 'calendarsRepo'
    | 'settingsRepo'
    | 'credentialStore'
    | 'resolveAdapter'
    | 'notifyMailUpdated'
  > & { followUpsRepo?: FollowUpsRepo },
  input: SendMailInput
): Promise<{ messageId: string }> {
  const account = deps.accountsRepo.getAccount(input.accountId);
  if (!account) throw new Error('Selected account not found');

  const sentFolder =
    deps.accountsRepo.getFolderByRole(account.id, 'sent') ??
    deps.accountsRepo.upsertFolder({
      id: `${account.id}-sent`,
      accountId: account.id,
      remoteId: 'SENT',
      name: 'Sent',
      role: 'sent',
      unreadCount: 0,
      totalCount: 0,
      syncCursor: null
    });

  let sendResult: { remoteId?: string; threadId?: string; messageIdHeader?: string } | undefined;
  if (account.providerType !== 'demo') {
    const adapter = deps.resolveAdapter(account);
    if (adapter?.sendMail) {
      const ctx = buildProviderContext(deps, account);
      sendResult = await adapter.sendMail(ctx, input);
    }
  }

  if (input.draftId) {
    deps.messagesRepo.deleteDraft(input.draftId);
  }

  const messageId = randomUUID();
  const now = new Date().toISOString();
  const finalThreadId = sendResult?.threadId || input.inReplyToThreadId || `thread-${messageId}`;
  const finalMsgIdHeader = sendResult?.messageIdHeader || `<${messageId}@meridian.local>`;
  const finalSubject = input.subject || '(No Subject)';

  deps.messagesRepo.upsertMessage({
    id: messageId,
    accountId: account.id,
    folderId: sentFolder.id,
    remoteUid: sendResult?.remoteId ?? null,
    messageIdHeader: finalMsgIdHeader,
    threadId: finalThreadId,
    subject: finalSubject,
    fromName: account.name,
    fromEmail: account.email,
    to: input.to,
    cc: input.cc ?? [],
    bcc: input.bcc ?? [],
    snippet: input.bodyText.replace(/\s+/g, ' ').trim().slice(0, 140),
    bodyText: input.bodyText,
    bodyHtml: input.bodyHtml || `<p>${input.bodyText}</p>`,
    date: now,
    isRead: true,
    isStarred: false,
    isPinned: false,
    isFocused: true,
    isArchived: false,
    isTrashed: false,
    isDraft: false,
    snoozedUntil: null,
    hasAttachments: Boolean(input.attachments && input.attachments.length > 0),
    icsPayload: null,
    icsRsvpStatus: null,
    createdAt: now
  });

  if (input.followUpRemindAt && deps.followUpsRepo) {
    deps.followUpsRepo.createFollowUp({
      accountId: account.id,
      threadId: finalThreadId,
      messageId,
      subject: finalSubject,
      recipientEmail: input.to[0]?.email ?? '',
      remindAt: input.followUpRemindAt,
      createdAt: now
    });
  }

  deps.accountsRepo.recalculateFolderCounts(account.id);
  deps.notifyMailUpdated();
  return { messageId };
}

export function scheduleTaskOnCalendarSlot(
  deps: Pick<
    IpcDependencies,
    'accountsRepo' | 'calendarsRepo' | 'tasksRepo' | 'mirrorRepo' | 'outboxRepo'
  >,
  taskId: string,
  calendarId: string,
  startIso: string
): { task: TaskItem; event: CalendarEvent; hasRemoteMutations: boolean } {
  const task = deps.tasksRepo.getTask(taskId);
  if (!task) throw new Error('Task not found');

  const allCals = deps.calendarsRepo.listCalendars();
  const targetCal =
    (calendarId ? deps.calendarsRepo.getCalendar(calendarId) : null) ??
    allCals.find((c) => !c.readOnly && c.isPrimary) ??
    allCals.find((c) => !c.readOnly) ??
    null;

  if (!targetCal) {
    throw new Error('No writable calendar available to schedule task');
  }
  if (targetCal.readOnly) {
    throw new Error('Cannot schedule a task on a read-only calendar');
  }

  const startMs = new Date(startIso).getTime();
  if (Number.isNaN(startMs)) {
    throw new Error('Invalid start time');
  }
  const endIso = new Date(startMs + Math.max(15, task.durationMinutes) * 60_000).toISOString();

  let hasRemoteMutations = false;
  let savedEvent: CalendarEvent;

  const existingLinked = task.scheduledEventId
    ? deps.calendarsRepo.getEvent(task.scheduledEventId)
    : null;

  if (existingLinked && !existingLinked.mirrorRuleId && existingLinked.calendarId === targetCal.id) {
    savedEvent = deps.calendarsRepo.saveEventInput({
      id: existingLinked.id,
      accountId: targetCal.accountId,
      calendarId: targetCal.id,
      title: existingLinked.title || task.title,
      description: existingLinked.description || task.notes,
      location: existingLinked.location,
      meetingUrl: existingLinked.meetingUrl,
      startAt: startIso,
      endAt: endIso,
      isAllDay: false,
      timezone: existingLinked.timezone,
      rrule: existingLinked.rrule,
      status: existingLinked.status,
      rsvpStatus: existingLinked.rsvpStatus,
      attendees: existingLinked.attendees,
      reminderMinutes: existingLinked.reminderMinutes,
      sourceMessageId: existingLinked.sourceMessageId ?? task.sourceMessageId
    });
  } else {
    if (existingLinked && !existingLinked.mirrorRuleId) {
      const oldCal = deps.calendarsRepo.getCalendar(existingLinked.calendarId);
      const oldAcc = deps.accountsRepo.getAccount(existingLinked.accountId);
      deps.calendarsRepo.deleteEvent(existingLinked.id);
      if (
        oldAcc &&
        oldAcc.providerType !== 'demo' &&
        oldAcc.providerType !== 'ics_feed' &&
        existingLinked.remoteUid &&
        !existingLinked.remoteUid.endsWith('@local')
      ) {
        deps.outboxRepo.enqueue({
          accountId: oldAcc.id,
          entityType: 'event',
          action: 'delete_event',
          payload: {
            remoteUid: existingLinked.remoteUid,
            calendarRemoteId: oldCal?.remoteId ?? ''
          }
        });
        hasRemoteMutations = true;
      }
    }

    savedEvent = deps.calendarsRepo.saveEventInput({
      accountId: targetCal.accountId,
      calendarId: targetCal.id,
      title: task.title,
      description: task.notes,
      startAt: startIso,
      endAt: endIso,
      isAllDay: false,
      reminderMinutes: 10,
      sourceMessageId: task.sourceMessageId
    });
  }

  const targetAcc = deps.accountsRepo.getAccount(targetCal.accountId);
  if (targetAcc && targetAcc.providerType !== 'demo' && targetAcc.providerType !== 'ics_feed') {
    deps.outboxRepo.enqueue({
      accountId: targetAcc.id,
      entityType: 'event',
      action: 'upsert_event',
      payload: {
        eventId: savedEvent.id,
        title: savedEvent.title,
        startAt: savedEvent.startAt,
        endAt: savedEvent.endAt
      }
    });
    hasRemoteMutations = true;
  }

  const updatedTask = deps.tasksRepo.linkScheduledEvent(task.id, savedEvent.id) ?? task;

  const mirrorRes = reconcileBusyMirrors({
    calendarsRepo: deps.calendarsRepo,
    mirrorRepo: deps.mirrorRepo,
    accountsRepo: deps.accountsRepo,
    outboxRepo: deps.outboxRepo
  });
  if (mirrorRes.hasRemoteMutations) hasRemoteMutations = true;

  return { task: updatedTask, event: savedEvent, hasRemoteMutations };
}

export function scheduleFocusTimeBlocks(
  deps: Pick<
    IpcDependencies,
    'accountsRepo' | 'calendarsRepo' | 'settingsRepo' | 'mirrorRepo' | 'outboxRepo'
  >,
  options?: { days?: number; nowIso?: string }
): { scheduled: number; hasRemoteMutations: boolean } {
  const settings = deps.settingsRepo.getSettings();
  const allCals = deps.calendarsRepo.listCalendars();
  const configuredCal = settings.focusTimeCalendarId
    ? deps.calendarsRepo.getCalendar(settings.focusTimeCalendarId)
    : null;
  const targetCal =
    (configuredCal && !configuredCal.readOnly ? configuredCal : null) ??
    allCals.find((c) => !c.readOnly && c.isPrimary) ??
    allCals.find((c) => !c.readOnly) ??
    null;

  if (!targetCal) {
    return { scheduled: 0, hasRemoteMutations: false };
  }

  const nowIso = options?.nowIso ?? new Date().toISOString();
  const nowDate = new Date(nowIso);
  const start = new Date(nowDate);
  start.setHours(0, 0, 0, 0);
  const days = options?.days ?? 7;
  const end = new Date(start);
  end.setDate(start.getDate() + days + 2);
  end.setHours(23, 59, 59, 999);

  const candidates = deps.calendarsRepo.listCandidateEventsForWindow(
    start.toISOString(),
    end.toISOString(),
    { visibleOnly: true }
  );
  const expanded = expandEventsInRange(candidates, start.toISOString(), end.toISOString(), {
    getCalendarMeta: () => ({ calendarColor: targetCal.color, calendarName: targetCal.name, accountName: '' })
  });

  const blocks = planFocusTimeBlocks(expanded, {
    startDate: start,
    nowIso,
    days,
    dailyMinutes: settings.focusTimeDailyMinutes ?? 120,
    workStartHour: settings.focusTimeStartHour ?? 9,
    workEndHour: settings.focusTimeEndHour ?? 12
  });

  const targetAcc = deps.accountsRepo.getAccount(targetCal.accountId);
  let hasRemoteMutations = false;

  for (const block of blocks) {
    const saved = deps.calendarsRepo.saveEventInput({
      accountId: targetCal.accountId,
      calendarId: targetCal.id,
      title: 'Focus Time',
      description: 'Protected deep-work block scheduled by Meridian.',
      location: 'Focus Block',
      startAt: block.startAt,
      endAt: block.endAt,
      isAllDay: false,
      reminderMinutes: 5
    });
    if (targetAcc && targetAcc.providerType !== 'demo' && targetAcc.providerType !== 'ics_feed') {
      deps.outboxRepo.enqueue({
        accountId: targetAcc.id,
        entityType: 'event',
        action: 'upsert_event',
        payload: {
          eventId: saved.id,
          title: saved.title,
          startAt: saved.startAt,
          endAt: saved.endAt
        }
      });
      hasRemoteMutations = true;
    }
  }

  if (blocks.length > 0) {
    const mirrorRes = reconcileBusyMirrors({
      calendarsRepo: deps.calendarsRepo,
      mirrorRepo: deps.mirrorRepo,
      accountsRepo: deps.accountsRepo,
      outboxRepo: deps.outboxRepo
    });
    if (mirrorRes.hasRemoteMutations) hasRemoteMutations = true;
  }

  return { scheduled: blocks.length, hasRemoteMutations };
}

export function deleteMirrorRuleWithCleanup(
  deps: Pick<IpcDependencies, 'accountsRepo' | 'calendarsRepo' | 'mirrorRepo' | 'outboxRepo'>,
  ruleId: string,
  nowIso = new Date().toISOString()
): { deleted: number; hasRemoteMutations: boolean } {
  const cleanup = deleteFutureMirrorsForRule(
    {
      calendarsRepo: deps.calendarsRepo,
      mirrorRepo: deps.mirrorRepo,
      accountsRepo: deps.accountsRepo,
      outboxRepo: deps.outboxRepo
    },
    ruleId,
    nowIso
  );
  deps.mirrorRepo.deleteRule(ruleId);
  return cleanup;
}

export function deleteAccountWithMirrorCleanup(
  deps: Pick<IpcDependencies, 'accountsRepo' | 'calendarsRepo' | 'mirrorRepo' | 'outboxRepo'>,
  accountId: string,
  nowIso = new Date().toISOString()
): { hasRemoteMutations: boolean } {
  const accountCals = new Set(deps.calendarsRepo.listCalendars(accountId).map((c) => c.id));
  const rules = deps.mirrorRepo.listRules();
  let hasRemoteMutations = false;

  for (const rule of rules) {
    if (accountCals.has(rule.sourceCalendarId) && !accountCals.has(rule.targetCalendarId)) {
      const cleanup = deleteFutureMirrorsForRule(
        {
          calendarsRepo: deps.calendarsRepo,
          mirrorRepo: deps.mirrorRepo,
          accountsRepo: deps.accountsRepo,
          outboxRepo: deps.outboxRepo
        },
        rule.id,
        nowIso
      );
      if (cleanup.hasRemoteMutations) hasRemoteMutations = true;
    }
  }

  deps.accountsRepo.deleteAccount(accountId);
  return { hasRemoteMutations };
}

export function deleteEventSafely(
  deps: Pick<IpcDependencies, 'accountsRepo' | 'calendarsRepo' | 'mirrorRepo' | 'outboxRepo'>,
  eventId: string
): { deleted: boolean; hasRemoteMutations: boolean } {
  const existing = deps.calendarsRepo.getEvent(eventId);
  if (!existing) return { deleted: false, hasRemoteMutations: false };

  if (existing.mirrorRuleId) {
    throw new Error('Mirrored Busy events are managed automatically by Privacy Shield.');
  }
  const cal = deps.calendarsRepo.getCalendar(existing.calendarId);
  if (cal?.readOnly) {
    throw new Error('Cannot delete an event on a read-only calendar.');
  }

  const acc = deps.accountsRepo.getAccount(existing.accountId);
  deps.calendarsRepo.deleteEvent(eventId);
  let hasRemoteMutations = false;
  if (acc && acc.providerType !== 'demo' && acc.providerType !== 'ics_feed' && existing.remoteUid) {
    deps.outboxRepo.enqueue({
      accountId: acc.id,
      entityType: 'event',
      action: 'delete_event',
      payload: {
        remoteUid: existing.remoteUid,
        calendarRemoteId: cal?.remoteId ?? ''
      }
    });
    hasRemoteMutations = true;
  }
  const mirrorRes = reconcileBusyMirrors({
    calendarsRepo: deps.calendarsRepo,
    mirrorRepo: deps.mirrorRepo,
    accountsRepo: deps.accountsRepo,
    outboxRepo: deps.outboxRepo
  });
  if (mirrorRes.hasRemoteMutations) hasRemoteMutations = true;
  return { deleted: true, hasRemoteMutations };
}

export function removeDemoWithMirrorCleanup(
  deps: Pick<IpcDependencies, 'accountsRepo' | 'calendarsRepo' | 'mirrorRepo' | 'outboxRepo'>,
  nowIso = new Date().toISOString()
): { hasRemoteMutations: boolean } {
  const demoAccounts = deps.accountsRepo
    .listAccounts()
    .filter((a) => a.providerType === 'demo');
  let hasRemoteMutations = false;
  for (const acc of demoAccounts) {
    const res = deleteAccountWithMirrorCleanup(deps, acc.id, nowIso);
    if (res.hasRemoteMutations) hasRemoteMutations = true;
  }
  removeDemoAccounts(deps.accountsRepo);
  return { hasRemoteMutations };
}

const MAX_INLINE_CID_BYTES = 5 * 1024 * 1024;
const INLINE_CID_TIMEOUT_MS = 5_000;

const LOCKED_ALLOWED_CHANNELS = new Set<string>([
  IPC_CHANNELS.SECURITY_VERIFY_PIN,
  IPC_CHANNELS.SECURITY_LOCK,
  IPC_CHANNELS.SECURITY_STATUS,
  IPC_CHANNELS.SETTINGS_GET,
  IPC_CHANNELS.APP_GET_VERSION,
  IPC_CHANNELS.WINDOW_MINIMIZE,
  IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE,
  IPC_CHANNELS.WINDOW_CLOSE,
  IPC_CHANNELS.WINDOW_IS_MAXIMIZED
]);

export function isChannelAllowedWhileLocked(channel: string): boolean {
  return LOCKED_ALLOWED_CHANNELS.has(channel);
}

function createLockGatedIpcMain(appLockService: AppLockService): Pick<typeof ipcMain, 'handle'> {
  return {
    handle: (channel, listener) =>
      ipcMain.handle(channel, (event, ...args) => {
        if (appLockService.isLocked() && !isChannelAllowedWhileLocked(channel)) {
          throw new Error('Workspace is locked');
        }
        return listener(event, ...args);
      })
  };
}

function broadcastAppLockChanged(locked: boolean): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) {
      win.webContents.send(IPC_EVENTS.APP_LOCK_CHANGED, locked);
    }
  }
}

export async function autoCacheInlineCidAttachments(
  deps: Pick<
    IpcDependencies,
    | 'accountsRepo'
    | 'messagesRepo'
    | 'calendarsRepo'
    | 'settingsRepo'
    | 'credentialStore'
    | 'resolveAdapter'
  >,
  msg: Message,
  cacheDir: string
): Promise<InlineCidAsset[]> {
  const attachments = deps.messagesRepo.listAttachments(msg.id);
  const inlineAssets: InlineCidAsset[] = [];
  const acc = deps.accountsRepo.getAccount(msg.accountId);
  const adapter = acc && acc.providerType !== 'demo' ? deps.resolveAdapter(acc) : null;
  const resolvedCacheRoot = resolve(cacheDir);

  for (const att of attachments) {
    if (!att.contentId) continue;
    const isImageMime = att.mimeType.toLowerCase().startsWith('image/');
    if (!isImageMime) continue;

    if (att.isDownloaded && att.localPath && existsSync(att.localPath)) {
      try {
        const resolvedPath = resolve(att.localPath);
        const insideCache =
          resolvedPath.toLowerCase().startsWith((resolvedCacheRoot + sep).toLowerCase());
        if (insideCache && statSync(resolvedPath).size <= MAX_INLINE_CID_BYTES) {
          inlineAssets.push({
            contentId: att.contentId,
            mimeType: att.mimeType,
            dataBase64: readFileSync(resolvedPath).toString('base64')
          });
        }
      } catch {
        // Ignore unreadable cached asset
      }
      continue;
    }

    const sizeBytes = att.sizeBytes || 0;
    // For IMAP, downloadAttachment fetches the full raw message; skip when size is unknown (0) or > 5MB
    const sizeAllowed =
      acc?.providerType === 'imap_smtp'
        ? sizeBytes > 0 && sizeBytes <= MAX_INLINE_CID_BYTES
        : sizeBytes <= MAX_INLINE_CID_BYTES;
    if (!sizeAllowed || !acc || !adapter?.downloadAttachment) continue;

    try {
      const ctx = buildProviderContext(deps, acc);
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const binaryData = await Promise.race([
        adapter.downloadAttachment(ctx, msg, att),
        new Promise<null>((resolveTimeout) => {
          timeoutHandle = setTimeout(() => resolveTimeout(null), INLINE_CID_TIMEOUT_MS);
        })
      ]);
      if (timeoutHandle) clearTimeout(timeoutHandle);
      if (!binaryData || binaryData.length === 0 || binaryData.length > MAX_INLINE_CID_BYTES) {
        continue;
      }
      mkdirSync(cacheDir, { recursive: true });
      const safeName = basename(att.filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'inline.img';
      const targetPath = join(cacheDir, `${att.id}-${safeName}`);
      writeFileSync(targetPath, binaryData);
      deps.messagesRepo.markAttachmentDownloaded(att.id, targetPath);
      inlineAssets.push({
        contentId: att.contentId,
        mimeType: att.mimeType,
        dataBase64: binaryData.toString('base64')
      });
    } catch {
      // Never block reading a thread if an inline image fails to fetch
    }
  }

  return inlineAssets;
}

export async function saveOooConfigWithRemoteSync(
  deps: Pick<
    IpcDependencies,
    | 'accountsRepo'
    | 'messagesRepo'
    | 'calendarsRepo'
    | 'settingsRepo'
    | 'oooRepo'
    | 'credentialStore'
    | 'resolveAdapter'
  >,
  input: OutOfOfficeInput,
  nowIso = new Date().toISOString()
): Promise<OutOfOfficeSaveResult> {
  const prev = deps.oooRepo.getConfig(input.accountId);
  let saved = deps.oooRepo.upsertConfig(input, nowIso);
  const account = deps.accountsRepo.getAccount(input.accountId);
  if (!account) {
    return { config: saved, syncedRemote: false };
  }

  const adapter = deps.resolveAdapter(account);
  const shouldPushRemote = Boolean(
    adapter?.setOutOfOffice && (saved.enabled || prev?.remoteSyncedAt)
  );
  if (!shouldPushRemote || !adapter?.setOutOfOffice) {
    return { config: saved, syncedRemote: false };
  }

  try {
    const ctx = buildProviderContext(deps, account);
    const remoteRes = await adapter.setOutOfOffice(ctx, saved);
    if (remoteRes.syncedRemote) {
      // Clear remoteSyncedAt when disabling succeeds; record timestamp when enabling succeeds
      saved = deps.oooRepo.setRemoteSyncedAt(account.id, saved.enabled ? nowIso : null) ?? saved;
      return { config: saved, syncedRemote: true };
    }
    if (!saved.enabled && prev?.remoteSyncedAt) {
      // Disabling server-side OOO failed: keep prev.remoteSyncedAt so UI warns that server OOO is still ON!
      saved = deps.oooRepo.setRemoteSyncedAt(account.id, prev.remoteSyncedAt) ?? saved;
      return {
        config: saved,
        syncedRemote: false,
        remoteStillActive: true,
        remoteNote:
          remoteRes.remoteNote ||
          'Warning: Failed to disable server-side Out-of-Office; server may still send auto-replies.'
      };
    }
    if (saved.enabled && prev?.remoteSyncedAt) {
      // Fallback from server-synced -> local desktop OOO: advance cutoff to nowIso to prevent double-replying Day 1 senders!
      saved = deps.oooRepo.markLocalFallbackTakeover(account.id, nowIso) ?? saved;
    } else {
      saved = deps.oooRepo.setRemoteSyncedAt(account.id, null) ?? saved;
    }
    return { config: saved, syncedRemote: false, remoteNote: remoteRes.remoteNote };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!saved.enabled && prev?.remoteSyncedAt) {
      saved = deps.oooRepo.setRemoteSyncedAt(account.id, prev.remoteSyncedAt) ?? saved;
      return {
        config: saved,
        syncedRemote: false,
        remoteStillActive: true,
        remoteNote: `Warning: Failed to disable server-side Out-of-Office (${msg}).`
      };
    }
    if (saved.enabled && prev?.remoteSyncedAt) {
      saved = deps.oooRepo.markLocalFallbackTakeover(account.id, nowIso) ?? saved;
    } else {
      saved = deps.oooRepo.setRemoteSyncedAt(account.id, null) ?? saved;
    }
    return {
      config: saved,
      syncedRemote: false,
      remoteNote: msg
    };
  }
}

export function updateThreadFlagsWithSync(
  deps: Pick<
    IpcDependencies,
    'messagesRepo' | 'accountsRepo' | 'outboxRepo' | 'syncManager' | 'notifyMailUpdated'
  >,
  threadId: string,
  patch: MessageFlagPatch
): void {
  deps.messagesRepo.updateThreadFlags(threadId, patch);
  const msgs = deps.messagesRepo.getThreadMessages(threadId);
  const accountId = msgs[0]?.accountId;
  if (accountId) {
    deps.accountsRepo.recalculateFolderCounts(accountId);
    const acc = deps.accountsRepo.getAccount(accountId);
    if (acc && acc.providerType !== 'demo') {
      deps.outboxRepo.enqueue({
        accountId,
        entityType: 'mail',
        action: 'flag_update',
        payload: { threadId, ...patch }
      });
      void deps.syncManager.processOutbox();
    }
  }
  deps.notifyMailUpdated();
}

export function saveCalendarEventWithSync(
  deps: Pick<
    IpcDependencies,
    | 'calendarsRepo'
    | 'accountsRepo'
    | 'outboxRepo'
    | 'mirrorRepo'
    | 'syncManager'
    | 'notifyCalendarUpdated'
  >,
  input: SaveEventInput
): CalendarEvent {
  if (input.id) {
    const existing = deps.calendarsRepo.getEvent(input.id);
    if (existing?.mirrorRuleId) {
      throw new Error('Mirrored Busy events are managed automatically by Privacy Shield.');
    }
  }
  const targetCal = deps.calendarsRepo.getCalendar(input.calendarId);
  if (targetCal?.readOnly) {
    throw new Error('Cannot save an event on a read-only calendar.');
  }
  const saved = deps.calendarsRepo.saveEventInput(input);
  const acc = deps.accountsRepo.getAccount(saved.accountId);
  let shouldFlush = false;
  if (acc && acc.providerType !== 'demo' && acc.providerType !== 'ics_feed') {
    deps.outboxRepo.enqueue({
      accountId: acc.id,
      entityType: 'event',
      action: 'upsert_event',
      payload: { eventId: saved.id, title: saved.title, startAt: saved.startAt, endAt: saved.endAt }
    });
    shouldFlush = true;
  }
  const mirrorRes = reconcileBusyMirrors({
    calendarsRepo: deps.calendarsRepo,
    mirrorRepo: deps.mirrorRepo,
    accountsRepo: deps.accountsRepo,
    outboxRepo: deps.outboxRepo
  });
  if (shouldFlush || mirrorRes.hasRemoteMutations) {
    void deps.syncManager.processOutbox();
  }
  deps.notifyCalendarUpdated();
  return saved;
}

export function registerIpcHandlers(deps: IpcDependencies): void {
  const ipcMain = createLockGatedIpcMain(deps.appLockService);

  const getAiConfig = (): AiRuntimeConfig => {
    const settings = deps.settingsRepo.getSettings();
    return {
      provider: settings.aiProvider ?? 'local',
      apiKey: deps.settingsRepo.getAiApiKey(),
      model: settings.aiModel,
      baseUrl: settings.aiBaseUrl
    };
  };

  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_LIST, () =>
    deps.accountsRepo.listAccounts().map(redactAccountForIpc)
  );

  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_SAVE, (_e, input: AccountInput) => {
    const credentialRef = input.secrets ? deps.credentialStore.encryptBundle(input.secrets) : undefined;
    const saved = deps.accountsRepo.upsertAccount({ ...input, credentialRef });

    if (saved.capabilities.mail && deps.accountsRepo.listFolders(saved.id).length === 0) {
      const roles = [
        { role: 'inbox' as const, name: 'Inbox', remoteId: 'INBOX' },
        { role: 'sent' as const, name: 'Sent', remoteId: 'SENT' },
        { role: 'drafts' as const, name: 'Drafts', remoteId: 'DRAFTS' },
        { role: 'archive' as const, name: 'Archive', remoteId: 'ARCHIVE' },
        { role: 'trash' as const, name: 'Trash', remoteId: 'TRASH' }
      ];
      for (const r of roles) {
        deps.accountsRepo.upsertFolder({
          id: `${saved.id}-${r.role}`,
          accountId: saved.id,
          remoteId: r.remoteId,
          name: r.name,
          role: r.role,
          unreadCount: 0,
          totalCount: 0,
          syncCursor: null
        });
      }
    }

    if (saved.capabilities.calendar && deps.calendarsRepo.listCalendars(saved.id).length === 0) {
      deps.calendarsRepo.upsertCalendar({
        id: `${saved.id}-primary`,
        accountId: saved.id,
        remoteId: 'primary',
        name: saved.name,
        color: saved.color,
        isVisible: true,
        isPrimary: true,
        readOnly: saved.providerType === 'ics_feed',
        ctag: null
      });
    }

    deps.syncManager.refreshIdleWatchers();
    void deps.syncManager.syncAccount(saved.id);
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
    return redactAccountForIpc(saved);
  });

  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_DELETE, (_e, accountId: string) => {
    const res = deleteAccountWithMirrorCleanup(deps, accountId);
    if (res.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    deps.syncManager.refreshIdleWatchers();
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_TEST, async (_e, input: AccountInput) => {
    const errors: string[] = [];
    let mailOk: boolean | undefined;
    let calendarOk: boolean | undefined;

    if (input.capabilities.mail && input.providerType === 'imap_smtp') {
      const res = await deps.imapSmtpProvider.testConnection(input);
      mailOk = res.mailOk;
      if (!res.ok && res.error) errors.push(res.error);
    }

    if (
      input.capabilities.calendar &&
      (input.providerType === 'caldav_only' || input.providerType === 'ics_feed' || Boolean(input.config.caldav?.serverUrl))
    ) {
      const res = await deps.calDavProvider.testConnection(input);
      calendarOk = res.calendarOk;
      if (!res.ok && res.error) errors.push(res.error);
    }

    return {
      ok: errors.length === 0,
      mailOk,
      calendarOk,
      error: errors.length > 0 ? errors.join(' | ') : undefined
    };
  });

  ipcMain.handle(
    IPC_CHANNELS.ACCOUNTS_OAUTH_START,
    async (_e, provider: 'google' | 'microsoft', options?: { color?: string; name?: string }) => {
      const settings = deps.settingsRepo.getSettings();
      if (provider === 'google') {
        if (!settings.googleClientId) {
          throw new Error('Configure your Google OAuth Client ID in Settings first.');
        }
        const secret = deps.settingsRepo.getGoogleClientSecret();
        const result = await deps.googleProvider.authenticate(
          settings.googleClientId,
          secret,
          (url) => shell.openExternal(url)
        );
        const credRef = deps.credentialStore.encryptBundle({ oauthTokens: result.tokens });
        const existing = deps.accountsRepo.findByEmailAndProvider(result.email, 'google_oauth');
        const acc = deps.accountsRepo.upsertAccount({
          id: existing?.id,
          name: options?.name || existing?.name || result.name,
          email: result.email,
          providerType: 'google_oauth',
          capabilities: { mail: true, calendar: true },
          color: options?.color || existing?.color || '#10b981',
          config: { oauthProvider: 'google' },
          credentialRef: credRef
        });
        deps.accountsRepo.updateSyncStatus(acc.id, { lastError: null });
        void deps.syncManager.syncAccount(acc.id);
        return redactAccountForIpc(acc);
      }

      if (!settings.microsoftClientId) {
        throw new Error('Configure your Microsoft Azure AD Client ID in Settings first.');
      }
      const tenant = settings.microsoftTenant || 'common';
      const result = await deps.microsoftProvider.authenticate(
        settings.microsoftClientId,
        tenant,
        (url) => shell.openExternal(url)
      );
      const credRef = deps.credentialStore.encryptBundle({ oauthTokens: result.tokens });
      const existing = deps.accountsRepo.findByEmailAndProvider(result.email, 'microsoft_oauth');
      const acc = deps.accountsRepo.upsertAccount({
        id: existing?.id,
        name: options?.name || existing?.name || result.name,
        email: result.email,
        providerType: 'microsoft_oauth',
        capabilities: { mail: true, calendar: true },
        color: options?.color || existing?.color || '#6366f1',
        config: { oauthProvider: 'microsoft', microsoftTenant: tenant },
        credentialRef: credRef
      });
      deps.accountsRepo.updateSyncStatus(acc.id, { lastError: null });
      void deps.syncManager.syncAccount(acc.id);
      return redactAccountForIpc(acc);
    }
  );

  ipcMain.handle(IPC_CHANNELS.FOLDERS_LIST, (_e, accountId?: string) =>
    deps.accountsRepo.listFolders(accountId)
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_LIST_THREADS, (_e, query: ThreadListQuery) =>
    deps.messagesRepo.listThreads(query)
  );

  ipcMain.handle(
    IPC_CHANNELS.MAIL_GET_THREAD,
    async (_e, threadId: string, options?: { allowRemoteImages?: boolean }): Promise<SanitizedMessage[]> => {
      const settings = deps.settingsRepo.getSettings();
      const msgs = deps.messagesRepo.getThreadMessages(threadId);
      const cacheDir = join(app.getPath('userData'), 'attachments');
      const results: SanitizedMessage[] = [];

      for (const m of msgs) {
        const senderTrusted = deps.messagesRepo.isSenderTrusted(m.fromEmail);
        const allowRemote =
          Boolean(options?.allowRemoteImages) ||
          senderTrusted ||
          !settings.blockRemoteImagesByDefault;
        const sanitized = sanitizeEmailHtml(m.bodyHtml, { allowRemoteImages: allowRemote });
        const inlineAssets = await autoCacheInlineCidAttachments(deps, m, cacheDir);
        const attachments = deps.messagesRepo.listAttachments(m.id);

        results.push({
          ...m,
          sanitizedHtml: resolveInlineCidImages(sanitized.html, inlineAssets),
          blockedRemoteCount: sanitized.blockedRemoteCount,
          senderTrusted,
          attachments
        });
      }
      return results;
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.MAIL_UPDATE_FLAGS,
    (_e, threadId: string, patch: MessageFlagPatch) => {
      updateThreadFlagsWithSync(deps, threadId, patch);
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.MAIL_BULK_UPDATE_FLAGS,
    (_e, threadIds: string[], patch: MessageFlagPatch) => {
      const res = applyBulkFlagUpdate(deps, threadIds, patch);
      if (res.hasRemoteMutations) {
        void deps.syncManager.processOutbox();
      }
      deps.notifyMailUpdated();
      return { affected: res.affected };
    }
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_SNOOZE, (_e, threadId: string, untilIso: string | null) => {
    deps.messagesRepo.snoozeThread(threadId, untilIso);
    deps.accountsRepo.recalculateFolderCounts();
    deps.notifyMailUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_SEND, async (_e, input: SendMailInput) =>
    dispatchSendMail(deps, input)
  );

  ipcMain.handle(
    IPC_CHANNELS.MAIL_SCHEDULE_SEND,
    (_e, input: SendMailInput, sendAtIso: string, opts?: { isUndoGrace?: boolean }) => {
      const queued = deps.scheduledSendRepo.enqueue({
        accountId: input.accountId,
        sendAt: sendAtIso,
        payload: input
      });
      if (opts?.isUndoGrace) {
        deps.notifyUndoSendQueued({
          id: queued.id,
          subject: input.subject || '(No Subject)',
          sendAt: sendAtIso,
          payload: input
        });
      }
      deps.notifyMailUpdated();
      return queued;
    }
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_CANCEL_SCHEDULED, (_e, scheduledId: string) => {
    const cancelled = deps.scheduledSendRepo.cancel(scheduledId);
    if (cancelled) deps.notifyMailUpdated();
    return { cancelled };
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_LIST_SCHEDULED, () => deps.scheduledSendRepo.listAllVisible());

  ipcMain.handle(
    IPC_CHANNELS.MAIL_RESCHEDULE_SEND,
    (_e, scheduledId: string, newSendAtIso: string) => {
      const updated = deps.scheduledSendRepo.reschedule(scheduledId, newSendAtIso);
      if (updated) deps.notifyMailUpdated();
      return { updated };
    }
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_SEND_SCHEDULED_NOW, async (_e, scheduledId: string) => {
    const nowIso = new Date().toISOString();
    const updated = deps.scheduledSendRepo.reschedule(scheduledId, nowIso);
    if (!updated) return { sent: false };
    const count = await deps.syncManager.processScheduledSends(nowIso);
    deps.notifyMailUpdated();
    return { sent: count > 0 };
  });

  ipcMain.handle(IPC_CHANNELS.OUTBOX_LIST, () => deps.outboxRepo.listAll());

  ipcMain.handle(IPC_CHANNELS.OUTBOX_RETRY, async (_e, mutationId: string) => {
    deps.outboxRepo.retryNow(mutationId);
    await deps.syncManager.processOutbox();
    deps.notifyMailUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.OUTBOX_DISCARD, (_e, mutationId: string) => {
    deps.outboxRepo.deleteMutation(mutationId);
    deps.notifyMailUpdated();
  });

  // Signatures & Slash Templates
  ipcMain.handle(IPC_CHANNELS.SIGNATURES_LIST, (_e, accountId?: string) =>
    deps.signaturesTemplatesRepo.listSignatures(accountId)
  );
  ipcMain.handle(IPC_CHANNELS.SIGNATURES_SAVE, (_e, input: EmailSignatureInput) =>
    deps.signaturesTemplatesRepo.upsertSignature(input)
  );
  ipcMain.handle(IPC_CHANNELS.SIGNATURES_DELETE, (_e, signatureId: string) =>
    deps.signaturesTemplatesRepo.deleteSignature(signatureId)
  );
  ipcMain.handle(IPC_CHANNELS.TEMPLATES_LIST, () => deps.signaturesTemplatesRepo.listTemplates());
  ipcMain.handle(IPC_CHANNELS.TEMPLATES_SAVE, (_e, input: EmailTemplateInput) =>
    deps.signaturesTemplatesRepo.upsertTemplate(input)
  );
  ipcMain.handle(IPC_CHANNELS.TEMPLATES_DELETE, (_e, templateId: string) =>
    deps.signaturesTemplatesRepo.deleteTemplate(templateId)
  );

  // Follow-Ups
  ipcMain.handle(IPC_CHANNELS.FOLLOWUPS_LIST, (_e, status?: FollowUpStatus) =>
    deps.followUpsRepo.listFollowUps(status)
  );
  ipcMain.handle(IPC_CHANNELS.FOLLOWUPS_DISMISS, (_e, followUpId: string) => {
    deps.followUpsRepo.dismissFollowUp(followUpId);
    deps.notifyMailUpdated();
  });
  ipcMain.handle(IPC_CHANNELS.FOLLOWUPS_SNOOZE, (_e, followUpId: string, newRemindAtIso: string) => {
    deps.followUpsRepo.snoozeFollowUp(followUpId, newRemindAtIso);
    deps.notifyMailUpdated();
  });

  // Labels
  ipcMain.handle(IPC_CHANNELS.LABELS_LIST, () => deps.labelsRepo.listLabels());
  ipcMain.handle(IPC_CHANNELS.LABELS_SAVE, (_e, input: LabelInput) => {
    const saved = deps.labelsRepo.upsertLabel(input);
    deps.notifyMailUpdated();
    return saved;
  });
  ipcMain.handle(IPC_CHANNELS.LABELS_DELETE, (_e, labelId: string) => {
    deps.labelsRepo.deleteLabel(labelId);
    deps.notifyMailUpdated();
  });
  ipcMain.handle(IPC_CHANNELS.LABELS_GET_THREAD, (_e, threadId: string) =>
    deps.labelsRepo.getLabelsForThreads([threadId]).get(threadId) ?? []
  );
  ipcMain.handle(IPC_CHANNELS.LABELS_SET_THREAD, (_e, threadId: string, labelIds: string[]) => {
    deps.labelsRepo.setThreadLabels(threadId, labelIds);
    deps.notifyMailUpdated();
  });
  ipcMain.handle(IPC_CHANNELS.LABELS_ADD_THREADS, (_e, threadIds: string[], labelId: string) => {
    deps.labelsRepo.addLabelToThreads(threadIds, labelId);
    deps.notifyMailUpdated();
  });
  ipcMain.handle(IPC_CHANNELS.LABELS_REMOVE_THREADS, (_e, threadIds: string[], labelId: string) => {
    deps.labelsRepo.removeLabelFromThreads(threadIds, labelId);
    deps.notifyMailUpdated();
  });

  // Contacts & VIP People
  ipcMain.handle(IPC_CHANNELS.CONTACTS_LIST_PEOPLE, (_e, query?: string) =>
    deps.messagesRepo.listPeople(query)
  );
  ipcMain.handle(IPC_CHANNELS.CONTACTS_SAVE, (_e, input: ContactInput) => {
    const saved = deps.contactsRepo.upsertContact(input);
    deps.notifyMailUpdated();
    return saved;
  });
  ipcMain.handle(IPC_CHANNELS.CONTACTS_DELETE, (_e, contactId: string) => {
    deps.contactsRepo.deleteContact(contactId);
    deps.notifyMailUpdated();
  });
  ipcMain.handle(
    IPC_CHANNELS.CONTACTS_TOGGLE_VIP,
    (_e, email: string, isVip: boolean, fallbackName?: string) => {
      const saved = deps.contactsRepo.toggleVip(email, isVip, fallbackName);
      deps.notifyMailUpdated();
      return saved;
    }
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_UNSUBSCRIBE, async (_e, messageId: string) => {
    const msg = deps.messagesRepo.getMessage(messageId);
    if (!msg?.listUnsubscribeUrl) {
      return { ok: false, method: 'browser' as const, message: 'No unsubscribe link available.' };
    }
    const acc = deps.accountsRepo.getAccount(msg.accountId);
    if (acc?.providerType === 'demo') {
      return {
        ok: true,
        method: 'post' as const,
        message: `Unsubscribed from ${msg.fromName} (Demo RFC 8058 One-Click).`
      };
    }
    return executeOneClickUnsubscribe(
      msg.listUnsubscribeUrl,
      Boolean(msg.listUnsubscribePost),
      (url) => shell.openExternal(url)
    );
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_SAVE_DRAFT, (_e, input: SaveDraftInput) => {
    const account = deps.accountsRepo.getAccount(input.accountId);
    if (!account) throw new Error('Account not found');
    const draftsFolder =
      deps.accountsRepo.getFolderByRole(account.id, 'drafts') ??
      deps.accountsRepo.upsertFolder({
        id: `${account.id}-drafts`,
        accountId: account.id,
        remoteId: 'DRAFTS',
        name: 'Drafts',
        role: 'drafts',
        unreadCount: 0,
        totalCount: 0,
        syncCursor: null
      });
    const draftId = deps.messagesRepo.saveDraft(input, draftsFolder.id, account.email, account.name);
    deps.notifyMailUpdated();
    return { draftId };
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_DELETE_DRAFT, (_e, draftId: string) => {
    deps.messagesRepo.deleteDraft(draftId);
    deps.notifyMailUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_RSVP_INVITE, (_e, messageId: string, status: RsvpStatus) => {
    const msg = deps.messagesRepo.getMessage(messageId);
    if (!msg) return { eventId: null };

    deps.messagesRepo.updateMessageRsvp(messageId, status);
    let eventId: string | null = null;

    if (msg.icsPayload) {
      const parsed = parseIcsEvents(msg.icsPayload)[0];
      if (parsed) {
        const primaryCal = deps.calendarsRepo.getPrimaryCalendar(msg.accountId);
        if (primaryCal) {
          const savedEvent = deps.calendarsRepo.upsertEventByRemoteUid(
            msg.accountId,
            primaryCal.id,
            parsed.uid,
            {
              etag: null,
              title: parsed.title,
              description: parsed.description,
              location: parsed.location,
              meetingUrl: parsed.meetingUrl,
              startAt: parsed.startAt,
              endAt: parsed.endAt,
              isAllDay: parsed.isAllDay,
              timezone: 'UTC',
              rrule: parsed.rrule,
              status: status === 'declined' ? 'cancelled' : status === 'tentative' ? 'tentative' : 'confirmed',
              rsvpStatus: status,
              attendees: parsed.attendees,
              reminderMinutes: 15,
              sourceMessageId: msg.id,
              updatedAt: new Date().toISOString()
            }
          );
          eventId = savedEvent.id;
        }

        const acc = deps.accountsRepo.getAccount(msg.accountId);
        if (acc && acc.providerType !== 'demo' && parsed.organizerEmail) {
          deps.outboxRepo.enqueue({
            accountId: acc.id,
            entityType: 'rsvp',
            action: 'rsvp_reply',
            payload: {
              messageId: msg.id,
              status,
              uid: parsed.uid,
              organizerEmail: parsed.organizerEmail,
              title: parsed.title,
              startAt: parsed.startAt,
              endAt: parsed.endAt,
              sequence: parsed.sequence
            }
          });
          void deps.syncManager.processOutbox();
        }
      }
    }

    const mirrorRes = reconcileBusyMirrors({
      calendarsRepo: deps.calendarsRepo,
      mirrorRepo: deps.mirrorRepo,
      accountsRepo: deps.accountsRepo,
      outboxRepo: deps.outboxRepo
    });
    if (mirrorRes.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }

    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
    return { eventId };
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_LOAD_OLDER, (_e, accountId: string, folderId: string) =>
    deps.syncManager.loadOlderMessages(accountId, folderId)
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_DOWNLOAD_ATTACHMENT, async (_e, attachmentId: string) => {
    const att = deps.messagesRepo.getAttachment(attachmentId);
    if (!att) throw new Error('Attachment not found');
    const dir = join(app.getPath('userData'), 'attachments');
    mkdirSync(dir, { recursive: true });
    const safeFilename = basename(att.filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment.bin';
    const targetPath = att.localPath || join(dir, `${att.id}-${safeFilename}`);

    if (!att.isDownloaded || !existsSync(targetPath)) {
      let binaryData: Buffer | null = null;
      const msg = deps.messagesRepo.getMessage(att.messageId);
      const acc = msg ? deps.accountsRepo.getAccount(msg.accountId) : null;
      if (msg && acc && acc.providerType !== 'demo') {
        const adapter = deps.resolveAdapter(acc);
        if (adapter?.downloadAttachment) {
          const ctx = buildProviderContext(deps, acc);
          binaryData = await adapter.downloadAttachment(ctx, msg, att);
        }
      }

      if (binaryData) {
        writeFileSync(targetPath, binaryData);
      } else if (acc?.providerType === 'demo') {
        writeFileSync(
          targetPath,
          `Meridian demo attachment file: ${safeFilename} (${att.mimeType}, ${att.sizeBytes} bytes)`,
          'utf8'
        );
      } else {
        throw new Error(`Failed to download attachment "${safeFilename}" from provider.`);
      }
    }

    return deps.messagesRepo.markAttachmentDownloaded(att.id, targetPath)!;
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_OPEN_ATTACHMENT, async (_e, attachmentId: string) => {
    const att = deps.messagesRepo.getAttachment(attachmentId);
    if (att?.localPath && existsSync(att.localPath)) {
      await shell.openPath(att.localPath);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_REVEAL_ATTACHMENT, (_e, attachmentId: string) => {
    const att = deps.messagesRepo.getAttachment(attachmentId);
    if (att?.localPath && existsSync(att.localPath)) {
      shell.showItemInFolder(att.localPath);
    }
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_PICK_ATTACHMENTS, async () => {
    const res = await dialog.showOpenDialog({ properties: ['openFile', 'multiSelections'] });
    if (res.canceled) return [];
    return res.filePaths.map((p) => ({
      filename: basename(p),
      path: p,
      sizeBytes: statSync(p).size
    }));
  });

  // Inbox Rules
  ipcMain.handle(IPC_CHANNELS.RULES_LIST, () => deps.rulesRepo.listRules());
  ipcMain.handle(IPC_CHANNELS.RULES_SAVE, (_e, input: MailRuleInput) =>
    deps.rulesRepo.upsertRule(input)
  );
  ipcMain.handle(IPC_CHANNELS.RULES_DELETE, (_e, ruleId: string) =>
    deps.rulesRepo.deleteRule(ruleId)
  );
  ipcMain.handle(IPC_CHANNELS.RULES_RUN_ALL, () => ({
    affected: deps.syncManager.applyRulesToRecentInbox()
  }));

  // Calendar
  ipcMain.handle(IPC_CHANNELS.CALENDAR_LIST, (_e, accountId?: string) =>
    deps.calendarsRepo.listCalendars(accountId)
  );

  ipcMain.handle(
    IPC_CHANNELS.CALENDAR_SET_VISIBILITY,
    (_e, calendarId: string, isVisible: boolean) => {
      deps.calendarsRepo.setCalendarVisibility(calendarId, isVisible);
      deps.notifyCalendarUpdated();
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.CALENDAR_LIST_EVENTS,
    (_e, rangeStartIso: string, rangeEndIso: string, accountIds?: string[]) => {
      const candidates = deps.calendarsRepo.listCandidateEventsForWindow(
        rangeStartIso,
        rangeEndIso,
        { accountIds, visibleOnly: true }
      );
      const accountsById = new Map(deps.accountsRepo.listAccounts().map((a) => [a.id, a]));
      const calendarsById = new Map(deps.calendarsRepo.listCalendars().map((c) => [c.id, c]));

      const expanded = expandEventsInRange(candidates, rangeStartIso, rangeEndIso, {
        getCalendarMeta: (calendarId) => {
          const cal = calendarsById.get(calendarId);
          const acc = cal ? accountsById.get(cal.accountId) : undefined;
          return {
            calendarColor: cal?.color ?? '#6366f1',
            calendarName: cal?.name ?? 'Calendar',
            accountName: acc?.name ?? 'Account'
          };
        }
      });

      return detectConflicts(expanded);
    }
  );

  ipcMain.handle(IPC_CHANNELS.CALENDAR_SAVE_EVENT, (_e, input: SaveEventInput) =>
    saveCalendarEventWithSync(deps, input)
  );

  ipcMain.handle(IPC_CHANNELS.CALENDAR_DELETE_EVENT, (_e, eventId: string) => {
    const res = deleteEventSafely(deps, eventId);
    if (res.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    if (res.deleted) {
      deps.notifyCalendarUpdated();
    }
  });

  ipcMain.handle(
    IPC_CHANNELS.CALENDAR_SAVE_OCCURRENCE_EXCEPTION,
    (_e, masterEventId: string, originalStartIso: string, override: SaveEventInput) => {
      const saved = deps.calendarsRepo.saveOccurrenceException(
        masterEventId,
        originalStartIso,
        override
      );
      const mirrorRes = reconcileBusyMirrors({
        calendarsRepo: deps.calendarsRepo,
        mirrorRepo: deps.mirrorRepo,
        accountsRepo: deps.accountsRepo,
        outboxRepo: deps.outboxRepo
      });
      if (mirrorRes.hasRemoteMutations) void deps.syncManager.processOutbox();
      deps.notifyCalendarUpdated();
      return saved;
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.CALENDAR_DELETE_OCCURRENCE,
    (_e, masterEventId: string, occurrenceStartIso: string) => {
      deps.calendarsRepo.addExdate(masterEventId, occurrenceStartIso);
      const mirrorRes = reconcileBusyMirrors({
        calendarsRepo: deps.calendarsRepo,
        mirrorRepo: deps.mirrorRepo,
        accountsRepo: deps.accountsRepo,
        outboxRepo: deps.outboxRepo
      });
      if (mirrorRes.hasRemoteMutations) void deps.syncManager.processOutbox();
      deps.notifyCalendarUpdated();
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.CALENDAR_FREE_SLOTS,
    (_e, options?: { days?: number; minDurationMinutes?: number }) => {
      const days = options?.days ?? 5;
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      const end = new Date(start);
      end.setDate(start.getDate() + days + 2);
      end.setHours(23, 59, 59, 999);

      const candidates = deps.calendarsRepo.listCandidateEventsForWindow(
        start.toISOString(),
        end.toISOString(),
        { visibleOnly: true }
      );
      const expanded = expandEventsInRange(candidates, start.toISOString(), end.toISOString(), {
        getCalendarMeta: () => ({ calendarColor: '#6366f1', calendarName: '', accountName: '' })
      });
      const slots = findFreeSlots(expanded, {
        startDate: start,
        days,
        minDurationMinutes: options?.minDurationMinutes ?? 30
      });
      return { slots, formattedText: formatFreeSlotsText(slots) };
    }
  );

  ipcMain.handle(IPC_CHANNELS.CALENDAR_MEETING_PREP, (_e, attendeeEmails: string[]) => {
    const msgs = deps.messagesRepo.listMessagesForAttendees(attendeeEmails, 10);
    return {
      recentEmails: msgs.map((m) => ({
        id: m.id,
        threadId: m.threadId,
        subject: m.subject,
        fromName: m.fromName,
        fromEmail: m.fromEmail,
        date: m.date,
        snippet: m.snippet
      }))
    };
  });

  ipcMain.handle(
    IPC_CHANNELS.CALENDAR_IMPORT_ICS,
    async (_e, accountId: string, calendarId: string, icsText?: string) => {
      let content = icsText;
      if (!content) {
        const picked = await dialog.showOpenDialog({
          filters: [{ name: 'iCalendar Files', extensions: ['ics'] }],
          properties: ['openFile']
        });
        if (picked.canceled || !picked.filePaths[0]) return { imported: 0 };
        content = readFileSync(picked.filePaths[0], 'utf8');
      }

      const parsed = parseIcsEvents(content);
      const acc = deps.accountsRepo.getAccount(accountId);
      const cal = deps.calendarsRepo.getCalendar(calendarId);
      for (const ev of parsed) {
        const saved = deps.calendarsRepo.upsertEventByRemoteUid(accountId, calendarId, ev.uid, {
          etag: null,
          title: ev.title,
          description: ev.description,
          location: ev.location,
          meetingUrl: ev.meetingUrl,
          startAt: ev.startAt,
          endAt: ev.endAt,
          isAllDay: ev.isAllDay,
          timezone: 'UTC',
          rrule: ev.rrule,
          status: 'confirmed',
          rsvpStatus: 'accepted',
          attendees: ev.attendees,
          reminderMinutes: 15,
          sourceMessageId: null,
          updatedAt: new Date().toISOString()
        });
        if (acc && cal && !cal.readOnly && acc.providerType !== 'demo' && acc.providerType !== 'ics_feed') {
          deps.outboxRepo.enqueue({
            accountId: acc.id,
            entityType: 'event',
            action: 'upsert_event',
            payload: { eventId: saved.id, title: saved.title, startAt: saved.startAt, endAt: saved.endAt }
          });
        }
      }
      if (parsed.length > 0) {
        reconcileBusyMirrors({
          calendarsRepo: deps.calendarsRepo,
          mirrorRepo: deps.mirrorRepo,
          accountsRepo: deps.accountsRepo,
          outboxRepo: deps.outboxRepo
        });
        void deps.syncManager.processOutbox();
        deps.notifyCalendarUpdated();
      }
      return { imported: parsed.length };
    }
  );

  ipcMain.handle(IPC_CHANNELS.CALENDAR_SCHEDULE_FOCUS_TIME, (_e, options?: { days?: number }) => {
    const res = scheduleFocusTimeBlocks(deps, options);
    if (res.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    if (res.scheduled > 0) {
      deps.notifyCalendarUpdated();
    }
    return { scheduled: res.scheduled };
  });

  // Tasks
  ipcMain.handle(IPC_CHANNELS.TASKS_LIST, (_e, filter?: { status?: 'todo' | 'done' | 'all' }) =>
    deps.tasksRepo.listTasks(filter)
  );
  ipcMain.handle(IPC_CHANNELS.TASKS_SAVE, (_e, input: TaskInput) => {
    const saved = deps.tasksRepo.upsertTask(input);
    deps.notifyCalendarUpdated();
    return saved;
  });
  ipcMain.handle(IPC_CHANNELS.TASKS_TOGGLE, (_e, taskId: string) => {
    const toggled = deps.tasksRepo.toggleTaskStatus(taskId);
    deps.notifyCalendarUpdated();
    return toggled;
  });
  ipcMain.handle(IPC_CHANNELS.TASKS_DELETE, (_e, taskId: string) => {
    deps.tasksRepo.deleteTask(taskId);
    deps.notifyCalendarUpdated();
  });
  ipcMain.handle(
    IPC_CHANNELS.TASKS_SCHEDULE_ON_SLOT,
    (_e, taskId: string, calendarId: string, startIso: string) => {
      const res = scheduleTaskOnCalendarSlot(deps, taskId, calendarId, startIso);
      if (res.hasRemoteMutations) {
        void deps.syncManager.processOutbox();
      }
      deps.notifyCalendarUpdated();
      return { task: res.task, event: res.event };
    }
  );

  // Busy Mirror Rules (Privacy Shield)
  ipcMain.handle(IPC_CHANNELS.MIRROR_RULES_LIST, () => deps.mirrorRepo.listRules());
  ipcMain.handle(IPC_CHANNELS.MIRROR_RULES_SAVE, (_e, input: BusyMirrorRuleInput) => {
    const saved = deps.mirrorRepo.upsertRule(input);
    const mirrorRes = reconcileBusyMirrors({
      calendarsRepo: deps.calendarsRepo,
      mirrorRepo: deps.mirrorRepo,
      accountsRepo: deps.accountsRepo,
      outboxRepo: deps.outboxRepo
    });
    if (mirrorRes.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    deps.notifyCalendarUpdated();
    return saved;
  });
  ipcMain.handle(IPC_CHANNELS.MIRROR_RULES_DELETE, (_e, ruleId: string) => {
    const cleanup = deleteMirrorRuleWithCleanup(deps, ruleId);
    if (cleanup.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    deps.notifyCalendarUpdated();
  });
  ipcMain.handle(IPC_CHANNELS.MIRROR_SYNC_NOW, () => {
    const res = reconcileBusyMirrors({
      calendarsRepo: deps.calendarsRepo,
      mirrorRepo: deps.mirrorRepo,
      accountsRepo: deps.accountsRepo,
      outboxRepo: deps.outboxRepo
    });
    if (res.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    if (res.created > 0 || res.updated > 0 || res.deleted > 0) {
      deps.notifyCalendarUpdated();
    }
    return { created: res.created, updated: res.updated, deleted: res.deleted };
  });

  // Morning Daily Briefing & Out-of-Office Auto-Responders
  ipcMain.handle(IPC_CHANNELS.BRIEFING_GET, async (_e, options?: { enhanceWithAi?: boolean }) =>
    buildDailyBriefingData(
      {
        accountsRepo: deps.accountsRepo,
        messagesRepo: deps.messagesRepo,
        calendarsRepo: deps.calendarsRepo,
        followUpsRepo: deps.followUpsRepo,
        tasksRepo: deps.tasksRepo
      },
      {
        aiConfig: getAiConfig(),
        enhanceWithAi: Boolean(options?.enhanceWithAi)
      }
    )
  );

  ipcMain.handle(IPC_CHANNELS.OOO_LIST, () => deps.oooRepo.listConfigs());
  ipcMain.handle(IPC_CHANNELS.OOO_SAVE, async (_e, input: OutOfOfficeInput) =>
    saveOooConfigWithRemoteSync(deps, input)
  );

  // App Lock, Encrypted Backup & Update Checker (Milestone 4)
  ipcMain.handle(
    IPC_CHANNELS.SECURITY_SET_PIN,
    (_e, pin: string, idleMinutes?: number, currentPin?: string) =>
      deps.appLockService.setPin(pin, idleMinutes, currentPin)
  );
  ipcMain.handle(IPC_CHANNELS.SECURITY_DISABLE_PIN, (_e, currentPin: string) => {
    const res = deps.appLockService.disablePin(currentPin);
    broadcastAppLockChanged(false);
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.SECURITY_VERIFY_PIN, (_e, pin: string) => {
    const res = deps.appLockService.verify(pin);
    if (res.ok) {
      broadcastAppLockChanged(false);
    }
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.SECURITY_LOCK, () => {
    const res = deps.appLockService.lock();
    broadcastAppLockChanged(res.locked);
    return res;
  });
  ipcMain.handle(IPC_CHANNELS.SECURITY_STATUS, () => ({
    enabled: deps.appLockService.isEnabled(),
    locked: deps.appLockService.isLocked()
  }));

  ipcMain.handle(IPC_CHANNELS.BACKUP_EXPORT, async (_e, password: string) => {
    const encrypted = createEncryptedBackup(deps.db, password);
    const saveRes = await dialog.showSaveDialog({
      defaultPath: `onenetwork-mail-backup-${new Date().toISOString().slice(0, 10)}.onenetwork-backup`,
      filters: [
        {
          name: 'OneNetwork Mail Encrypted Backup',
          extensions: ['onenetwork-backup', 'meridian-backup', 'json']
        }
      ]
    });
    if (saveRes.canceled || !saveRes.filePath) {
      return { cancelled: true };
    }
    writeFileSync(saveRes.filePath, encrypted, 'utf8');
    return { savedPath: saveRes.filePath };
  });

  ipcMain.handle(IPC_CHANNELS.BACKUP_RESTORE, async (_e, password: string) => {
    const openRes = await dialog.showOpenDialog({
      filters: [
        {
          name: 'OneNetwork Mail Encrypted Backup',
          extensions: ['onenetwork-backup', 'meridian-backup', 'json']
        }
      ],
      properties: ['openFile']
    });
    if (openRes.canceled || !openRes.filePaths[0]) {
      return {
        ok: false,
        cancelled: true,
        restoredCounts: {
          settings: 0,
          labels: 0,
          contacts: 0,
          signatures: 0,
          templates: 0,
          rules: 0,
          tasks: 0,
          mirrorRules: 0,
          oooConfigs: 0,
          trustedSenders: 0
        }
      };
    }
    const content = readFileSync(openRes.filePaths[0], 'utf8');
    const result = restoreEncryptedBackup(deps.db, content, password);
    const updatedSettings = deps.settingsRepo.getSettings();
    deps.onSettingsChanged({
      closeToTray: updatedSettings.closeToTray,
      startWithWindows: updatedSettings.startWithWindows
    });
    deps.syncManager.start();
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
    return result;
  });

  ipcMain.handle(IPC_CHANNELS.APP_GET_VERSION, () => app.getVersion());
  ipcMain.handle(IPC_CHANNELS.APP_CHECK_UPDATES, async () =>
    checkForAppUpdates({
      currentVersion: app.getVersion(),
      feedUrl: deps.settingsRepo.getSettings().updateFeedUrl
    })
  );

  // Mobile Companion Server (Android & iPhone pairing bridge)
  ipcMain.handle(IPC_CHANNELS.COMPANION_STATUS, () => {
    if (!deps.companionServer) {
      return { running: false, port: 3847, urls: [], primaryUrl: null, token: null };
    }
    return deps.companionServer.getStatus();
  });
  ipcMain.handle(IPC_CHANNELS.COMPANION_START, async (_e, requestedPort?: number) => {
    if (!deps.companionServer) {
      throw new Error('Mobile Companion Server unavailable');
    }
    const settings = deps.settingsRepo.getSettings();
    const port =
      typeof requestedPort === 'number' && requestedPort >= 1024 && requestedPort <= 65535
        ? Math.floor(requestedPort)
        : settings.mobileCompanionPort ?? 3847;
    let token = deps.settingsRepo.getCompanionToken();
    if (!token) {
      token = generateCompanionToken();
      deps.settingsRepo.setCompanionToken(token);
    }
    const status = await deps.companionServer.start({ host: '0.0.0.0', port, token });
    deps.settingsRepo.updateSettings({
      mobileCompanionEnabled: true,
      mobileCompanionPort: status.port
    });
    return status;
  });
  ipcMain.handle(IPC_CHANNELS.COMPANION_STOP, async () => {
    if (!deps.companionServer) {
      return { running: false, port: 3847, urls: [], primaryUrl: null, token: null };
    }
    const status = await deps.companionServer.stop();
    deps.settingsRepo.updateSettings({ mobileCompanionEnabled: false });
    return status;
  });
  ipcMain.handle(IPC_CHANNELS.COMPANION_ROTATE_TOKEN, () => {
    if (!deps.companionServer) {
      throw new Error('Mobile Companion Server unavailable');
    }
    const status = deps.companionServer.rotateToken();
    if (status.token) {
      deps.settingsRepo.setCompanionToken(status.token);
    }
    return status;
  });

  ipcMain.handle(IPC_CHANNELS.CALENDAR_EXPORT_ICS, async (_e, calendarId?: string) => {
    const events = deps.calendarsRepo.listAllEvents(calendarId);
    const icsText = exportEventsToIcs(events);
    const saveRes = await dialog.showSaveDialog({
      defaultPath: 'onenetwork-mail-calendar.ics',
      filters: [{ name: 'iCalendar', extensions: ['ics'] }]
    });
    if (!saveRes.canceled && saveRes.filePath) {
      writeFileSync(saveRes.filePath, icsText, 'utf8');
      return { icsText, savedPath: saveRes.filePath };
    }
    return { icsText };
  });

  // AI Assistant
  ipcMain.handle(IPC_CHANNELS.AI_SUMMARIZE_THREAD, async (_e, threadId: string) => {
    const msgs = deps.messagesRepo.getThreadMessages(threadId);
    if (msgs.length === 0) {
      return { summary: 'No messages in thread.', actionItems: [], usedLocalFallback: true };
    }
    return summarizeThreadAssistant(
      {
        subject: msgs[msgs.length - 1].subject,
        messages: msgs.map((m) => ({
          fromName: m.fromName,
          fromEmail: m.fromEmail,
          date: m.date,
          bodyText: m.bodyText
        }))
      },
      getAiConfig()
    );
  });

  ipcMain.handle(
    IPC_CHANNELS.AI_DRAFT_REPLY,
    async (_e, threadId: string, tone: 'concise' | 'friendly' | 'formal' = 'concise') => {
      const msgs = deps.messagesRepo.getThreadMessages(threadId);
      const latest = msgs[msgs.length - 1];
      if (!latest) return { bodyText: '', usedLocalFallback: true };
      return draftReplyAssistant(
        {
          subject: latest.subject,
          fromName: latest.fromName,
          latestBodyText: latest.bodyText,
          tone
        },
        getAiConfig()
      );
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.AI_MEETING_BRIEF,
    async (_e, eventTitle: string, attendeeEmails: string[]) => {
      const msgs = deps.messagesRepo.listMessagesForAttendees(attendeeEmails, 8);
      return generateMeetingBrief(
        {
          eventTitle,
          attendees: attendeeEmails,
          recentEmails: msgs.map((m) => ({
            subject: m.subject,
            fromName: m.fromName,
            date: m.date,
            snippet: m.snippet
          }))
        },
        getAiConfig()
      );
    }
  );

  // Frameless Window Controls (target caller window so pop-outs close/minimize independently)
  ipcMain.handle(IPC_CHANNELS.WINDOW_MINIMIZE, (event) => {
    const target = BrowserWindow.fromWebContents(event.sender) ?? deps.getWindow();
    target?.minimize();
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_TOGGLE_MAXIMIZE, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? deps.getWindow();
    if (!win) return false;
    if (win.isMaximized()) {
      win.unmaximize();
      return false;
    }
    win.maximize();
    return true;
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_CLOSE, (event) => {
    const target = BrowserWindow.fromWebContents(event.sender) ?? deps.getWindow();
    target?.close();
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_IS_MAXIMIZED, (event) => {
    const win = BrowserWindow.fromWebContents(event.sender) ?? deps.getWindow();
    return Boolean(win?.isMaximized());
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_OPEN_POPOUT, (_e, request: PopoutRequest) => {
    deps.openPopoutWindow(request);
  });
  ipcMain.handle(IPC_CHANNELS.WINDOW_CONSUME_POPOUT_DRAFT, (_e, token: string) =>
    deps.popoutDraftStore.consume(token)
  );

  ipcMain.handle(
    IPC_CHANNELS.SEARCH_UNIFIED,
    (_e, query: string, filters?: { accountIds?: string[] }) => ({
      messages: deps.messagesRepo.searchMessages(query, filters),
      events: deps.calendarsRepo.searchEvents(query, filters)
    })
  );

  ipcMain.handle(IPC_CHANNELS.SENDERS_LIST, (_e, query?: string) =>
    deps.messagesRepo.listDerivedSenders(query)
  );

  ipcMain.handle(IPC_CHANNELS.SENDERS_SET_TRUSTED, (_e, email: string, trusted: boolean) => {
    deps.messagesRepo.setSenderTrusted(email, trusted);
    deps.notifyMailUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.SETTINGS_GET, () => deps.settingsRepo.getSettings());

  ipcMain.handle(IPC_CHANNELS.SETTINGS_UPDATE, (_e, patch: UpdateSettingsInput) => {
    const updated = deps.settingsRepo.updateSettings(patch);
    deps.onSettingsChanged({
      closeToTray: updated.closeToTray,
      startWithWindows: patch.startWithWindows
    });
    if (patch.syncIntervalMinutes !== undefined) {
      deps.syncManager.start();
    }
    return updated;
  });

  ipcMain.handle(IPC_CHANNELS.SYNC_NOW, async (_e, accountId?: string) => {
    if (accountId) {
      await deps.syncManager.syncAccount(accountId);
    } else {
      await deps.syncManager.syncAll();
    }
  });

  ipcMain.handle(IPC_CHANNELS.DEMO_RESET, () => {
    const cleanup = removeDemoWithMirrorCleanup(deps);
    resetDemoWorkspace({
      accountsRepo: deps.accountsRepo,
      messagesRepo: deps.messagesRepo,
      calendarsRepo: deps.calendarsRepo
    });
    if (cleanup.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.DEMO_REMOVE, () => {
    const cleanup = removeDemoWithMirrorCleanup(deps);
    if (cleanup.hasRemoteMutations) {
      void deps.syncManager.processOutbox();
    }
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, async (_e, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')) {
      await shell.openExternal(url);
    }
  });
}
