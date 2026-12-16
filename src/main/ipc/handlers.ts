import { randomUUID } from 'crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'fs';
import { basename, join } from 'path';
import { app, dialog, ipcMain, shell } from 'electron';
import { IPC_CHANNELS, type MessageFlagPatch } from '../../shared/ipc';
import type {
  Account,
  AccountInput,
  RsvpStatus,
  SanitizedMessage,
  SaveDraftInput,
  SaveEventInput,
  SendMailInput,
  ThreadListQuery,
  UpdateSettingsInput
} from '../../shared/types';
import type { AccountsRepo } from '../db/accountsRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { OutboxRepo } from '../db/outboxRepo';
import type { SettingsRepo } from '../db/settingsRepo';
import { detectConflicts } from '../domain/conflictDetector';
import { exportEventsToIcs, parseIcsEvents } from '../domain/icsService';
import { expandEventsInRange } from '../domain/recurrence';
import { sanitizeEmailHtml } from '../domain/sanitizer';
import { removeDemoAccounts, resetDemoWorkspace } from '../providers/demoProvider';
import type { CalDavProvider } from '../providers/calDavProvider';
import type { GoogleProvider } from '../providers/googleProvider';
import type { ImapSmtpProvider } from '../providers/imapSmtpProvider';
import type { MicrosoftProvider } from '../providers/microsoftProvider';
import type { ProviderAdapter } from '../providers/types';
import type { CredentialStore } from '../security/credentialStore';
import type { SyncManager } from '../sync/syncManager';

export interface IpcDependencies {
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  calendarsRepo: CalendarsRepo;
  outboxRepo: OutboxRepo;
  settingsRepo: SettingsRepo;
  credentialStore: CredentialStore;
  syncManager: SyncManager;
  imapSmtpProvider: ImapSmtpProvider;
  calDavProvider: CalDavProvider;
  googleProvider: GoogleProvider;
  microsoftProvider: MicrosoftProvider;
  resolveAdapter: (account: Account) => ProviderAdapter | null;
  onSettingsChanged: (closeToTray: boolean) => void;
  notifyMailUpdated: () => void;
  notifyCalendarUpdated: () => void;
}

export function registerIpcHandlers(deps: IpcDependencies): void {
  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_LIST, () => deps.accountsRepo.listAccounts());

  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_SAVE, (_e, input: AccountInput) => {
    const credentialRef = input.secrets ? deps.credentialStore.encryptBundle(input.secrets) : undefined;
    const saved = deps.accountsRepo.upsertAccount({ ...input, credentialRef });

    // Ensure baseline folders / primary calendar exist for immediate local usability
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

    void deps.syncManager.syncAccount(saved.id);
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
    return saved;
  });

  ipcMain.handle(IPC_CHANNELS.ACCOUNTS_DELETE, (_e, accountId: string) => {
    deps.accountsRepo.deleteAccount(accountId);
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
        return acc;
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
      return acc;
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
    (_e, threadId: string, options?: { allowRemoteImages?: boolean }): SanitizedMessage[] => {
      const settings = deps.settingsRepo.getSettings();
      const msgs = deps.messagesRepo.getThreadMessages(threadId);
      return msgs.map((m) => {
        const senderTrusted = deps.messagesRepo.isSenderTrusted(m.fromEmail);
        const allowRemote =
          Boolean(options?.allowRemoteImages) ||
          senderTrusted ||
          !settings.blockRemoteImagesByDefault;
        const sanitized = sanitizeEmailHtml(m.bodyHtml, { allowRemoteImages: allowRemote });
        return {
          ...m,
          sanitizedHtml: sanitized.html,
          blockedRemoteCount: sanitized.blockedRemoteCount,
          senderTrusted,
          attachments: deps.messagesRepo.listAttachments(m.id)
        };
      });
    }
  );

  ipcMain.handle(
    IPC_CHANNELS.MAIL_UPDATE_FLAGS,
    (_e, threadId: string, patch: MessageFlagPatch) => {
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
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_SNOOZE, (_e, threadId: string, untilIso: string | null) => {
    deps.messagesRepo.snoozeThread(threadId, untilIso);
    deps.accountsRepo.recalculateFolderCounts();
    deps.notifyMailUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_SEND, async (_e, input: SendMailInput) => {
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

    if (account.providerType !== 'demo') {
      const adapter = deps.resolveAdapter(account);
      if (adapter?.sendMail) {
        const secrets = account.credentialRef
          ? deps.credentialStore.decryptBundle(account.credentialRef)
          : {};
        const sendCtx = {
          account,
          secrets,
          accountsRepo: deps.accountsRepo,
          messagesRepo: deps.messagesRepo,
          calendarsRepo: deps.calendarsRepo,
          settingsRepo: deps.settingsRepo,
          updateSecrets: (bundle: typeof secrets) => {
            sendCtx.secrets = bundle;
            deps.accountsRepo.updateCredentialRef(
              account.id,
              deps.credentialStore.encryptBundle(bundle)
            );
          }
        };
        await adapter.sendMail(sendCtx, input);
      }
    }

    if (input.draftId) {
      deps.messagesRepo.deleteDraft(input.draftId);
    }

    const messageId = randomUUID();
    const now = new Date().toISOString();
    deps.messagesRepo.upsertMessage({
      id: messageId,
      accountId: account.id,
      folderId: sentFolder.id,
      remoteUid: null,
      messageIdHeader: `<${messageId}@meridian.local>`,
      threadId: input.inReplyToThreadId ?? `thread-${messageId}`,
      subject: input.subject || '(No Subject)',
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

    deps.accountsRepo.recalculateFolderCounts(account.id);
    deps.notifyMailUpdated();
    return { messageId };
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

    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
    return { eventId };
  });

  ipcMain.handle(IPC_CHANNELS.MAIL_LOAD_OLDER, (_e, accountId: string, folderId: string) =>
    deps.syncManager.loadOlderMessages(accountId, folderId)
  );

  ipcMain.handle(IPC_CHANNELS.MAIL_DOWNLOAD_ATTACHMENT, (_e, attachmentId: string) => {
    const att = deps.messagesRepo.getAttachment(attachmentId);
    if (!att) throw new Error('Attachment not found');
    const dir = join(app.getPath('userData'), 'attachments');
    mkdirSync(dir, { recursive: true });
    const safeFilename = basename(att.filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'attachment.bin';
    const targetPath = att.localPath || join(dir, `${att.id}-${safeFilename}`);
    if (!att.isDownloaded) {
      writeFileSync(
        targetPath,
        `Meridian cached attachment metadata for ${safeFilename} (${att.mimeType}, ${att.sizeBytes} bytes)`,
        'utf8'
      );
    }
    return deps.messagesRepo.markAttachmentDownloaded(att.id, targetPath)!;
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

  ipcMain.handle(IPC_CHANNELS.CALENDAR_SAVE_EVENT, (_e, input: SaveEventInput) => {
    const saved = deps.calendarsRepo.saveEventInput(input);
    const acc = deps.accountsRepo.getAccount(saved.accountId);
    if (acc && acc.providerType !== 'demo' && acc.providerType !== 'ics_feed') {
      deps.outboxRepo.enqueue({
        accountId: acc.id,
        entityType: 'event',
        action: 'upsert_event',
        payload: { eventId: saved.id, title: saved.title, startAt: saved.startAt, endAt: saved.endAt }
      });
      void deps.syncManager.processOutbox();
    }
    deps.notifyCalendarUpdated();
    return saved;
  });

  ipcMain.handle(IPC_CHANNELS.CALENDAR_DELETE_EVENT, (_e, eventId: string) => {
    const existing = deps.calendarsRepo.getEvent(eventId);
    if (existing) {
      const cal = deps.calendarsRepo.getCalendar(existing.calendarId);
      const acc = deps.accountsRepo.getAccount(existing.accountId);
      deps.calendarsRepo.deleteEvent(eventId);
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
        void deps.syncManager.processOutbox();
      }
      deps.notifyCalendarUpdated();
    }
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
        void deps.syncManager.processOutbox();
        deps.notifyCalendarUpdated();
      }
      return { imported: parsed.length };
    }
  );

  ipcMain.handle(IPC_CHANNELS.CALENDAR_EXPORT_ICS, async (_e, calendarId?: string) => {
    const events = deps.calendarsRepo.listAllEvents(calendarId);
    const icsText = exportEventsToIcs(events);
    const saveRes = await dialog.showSaveDialog({
      defaultPath: 'meridian-calendar.ics',
      filters: [{ name: 'iCalendar', extensions: ['ics'] }]
    });
    if (!saveRes.canceled && saveRes.filePath) {
      writeFileSync(saveRes.filePath, icsText, 'utf8');
      return { icsText, savedPath: saveRes.filePath };
    }
    return { icsText };
  });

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
    deps.onSettingsChanged(updated.closeToTray);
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
    resetDemoWorkspace({
      accountsRepo: deps.accountsRepo,
      messagesRepo: deps.messagesRepo,
      calendarsRepo: deps.calendarsRepo
    });
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.DEMO_REMOVE, () => {
    removeDemoAccounts(deps.accountsRepo);
    deps.notifyMailUpdated();
    deps.notifyCalendarUpdated();
  });

  ipcMain.handle(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, async (_e, url: string) => {
    if (url.startsWith('https://') || url.startsWith('http://') || url.startsWith('mailto:')) {
      await shell.openExternal(url);
    }
  });
}
