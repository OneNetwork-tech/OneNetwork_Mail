import type {
  Account,
  AccountSecretBundle,
  SendMailInput,
  SyncConflictEvent,
  SyncStatusEvent
} from '../../shared/types';
import type { AccountsRepo } from '../db/accountsRepo';
import type { BusyMirrorRepo } from '../db/busyMirrorRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { LabelsRepo } from '../db/labelsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { OooRepo } from '../db/oooRepo';
import type { OutboxRepo } from '../db/outboxRepo';
import type { RulesRepo } from '../db/rulesRepo';
import type { ScheduledSendRepo } from '../db/scheduledSendRepo';
import type { FollowUpsRepo } from '../db/followUpsRepo';
import type { SettingsRepo } from '../db/settingsRepo';
import { reconcileBusyMirrors } from '../domain/busyMirror';
import { processOooAutoReplies } from '../domain/oooEngine';
import { expandEventsInRange } from '../domain/recurrence';
import { evaluateRulesForMessage } from '../domain/rulesEngine';
import type { CredentialStore } from '../security/credentialStore';
import {
  EtagConflictError,
  ReauthRequiredError,
  type ProviderAdapter,
  type ProviderContext
} from '../providers/types';

export interface SyncManagerDeps {
  accountsRepo: AccountsRepo;
  messagesRepo: MessagesRepo;
  calendarsRepo: CalendarsRepo;
  outboxRepo: OutboxRepo;
  settingsRepo: SettingsRepo;
  rulesRepo?: RulesRepo;
  labelsRepo?: LabelsRepo;
  oooRepo?: OooRepo;
  scheduledSendRepo?: ScheduledSendRepo;
  followUpsRepo?: FollowUpsRepo;
  mirrorRepo?: BusyMirrorRepo;
  credentialStore?: CredentialStore;
  resolveAdapter: (account: Account) => ProviderAdapter | null;
  onSendScheduledMail?: (payload: SendMailInput) => Promise<void>;
  onSendOooReply?: (payload: SendMailInput) => Promise<void>;
  onStatus: (event: SyncStatusEvent) => void;
  onConflict: (event: SyncConflictEvent) => void;
  onNotify: (notification: { title: string; body: string }) => void;
  onMailUpdated: () => void;
  onCalendarUpdated: () => void;
}

export class SyncManager {
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private scheduledTimer: ReturnType<typeof setInterval> | null = null;
  private readonly idleCleanups = new Map<string, () => void>();
  private readonly firedReminders = new Set<string>();
  private readonly syncingAccounts = new Set<string>();
  private processingScheduled = false;
  private processingOutbox = false;
  private outboxRerunRequested = false;

  constructor(private readonly deps: SyncManagerDeps) {}

  start(): void {
    this.stop();
    const intervalMs = Math.max(1, this.deps.settingsRepo.getSettings().syncIntervalMinutes) * 60_000;
    this.syncTimer = setInterval(() => {
      void this.syncAll();
    }, intervalMs);

    this.tickTimer = setInterval(() => {
      this.tickSnoozesAndReminders();
      void this.processOutbox();
    }, 30_000);

    // Fast 2-second loop so 10-second Undo Send and Send Later fire right on time
    this.scheduledTimer = setInterval(() => {
      void this.processScheduledSends();
    }, 2_000);

    this.refreshIdleWatchers();
  }

  stop(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = null;
    }
    if (this.scheduledTimer) {
      clearInterval(this.scheduledTimer);
      this.scheduledTimer = null;
    }
    for (const stopFn of this.idleCleanups.values()) {
      stopFn();
    }
    this.idleCleanups.clear();
  }

  refreshIdleWatchers(): void {
    const accounts = this.deps.accountsRepo
      .listAccounts()
      .filter((a) => a.syncEnabled && a.capabilities.mail);
    const activeIds = new Set(accounts.map((a) => a.id));

    for (const [accId, stopFn] of this.idleCleanups.entries()) {
      if (!activeIds.has(accId)) {
        stopFn();
        this.idleCleanups.delete(accId);
      }
    }

    for (const acc of accounts) {
      if (this.idleCleanups.has(acc.id)) continue;
      const adapter = this.deps.resolveAdapter(acc);
      if (adapter?.startIdleWatcher) {
        const stopFn = adapter.startIdleWatcher(this.buildContext(acc), () => {
          void this.syncAccount(acc.id);
        });
        this.idleCleanups.set(acc.id, stopFn);
      }
    }
  }

  async processScheduledSends(nowIso = new Date().toISOString()): Promise<number> {
    if (this.processingScheduled) return 0;
    if (!this.deps.scheduledSendRepo || !this.deps.onSendScheduledMail) return 0;
    this.processingScheduled = true;
    try {
      const due = this.deps.scheduledSendRepo.claimDue(nowIso);
      let sent = 0;
      for (const item of due) {
        try {
          await this.deps.onSendScheduledMail(item.payload);
          this.deps.scheduledSendRepo.markSent(item.id);
          sent += 1;
        } catch (err) {
          this.deps.scheduledSendRepo.markFailed(
            item.id,
            err instanceof Error ? err.message : String(err)
          );
        }
      }
      if (sent > 0) this.deps.onMailUpdated();
      return sent;
    } finally {
      this.processingScheduled = false;
    }
  }

  applyRulesToRecentInbox(): number {
    if (!this.deps.rulesRepo) return 0;
    const rules = this.deps.rulesRepo.listRules().filter((r) => r.enabled);
    if (rules.length === 0) return 0;

    const msgs = this.deps.messagesRepo.listRecentInboxMessages(200);
    const accountsById = new Map(this.deps.accountsRepo.listAccounts().map((a) => [a.id, a]));
    const existingLabelIds = this.deps.labelsRepo
      ? new Set(this.deps.labelsRepo.listLabels().map((l) => l.id))
      : new Set<string>();
    let affected = 0;
    let enqueuedRemote = false;

    for (const msg of msgs) {
      const actions = evaluateRulesForMessage(
        {
          fromEmail: msg.fromEmail,
          fromName: msg.fromName,
          subject: msg.subject,
          hasAttachments: msg.hasAttachments,
          accountId: msg.accountId
        },
        rules
      );
      if (Object.keys(actions).length === 0) continue;
      const patch: Record<string, boolean> = {};
      if (actions.isArchived !== undefined && msg.isArchived !== actions.isArchived) {
        patch.isArchived = actions.isArchived;
      }
      if (actions.isStarred !== undefined && msg.isStarred !== actions.isStarred) {
        patch.isStarred = actions.isStarred;
      }
      if (actions.isPinned !== undefined && msg.isPinned !== actions.isPinned) {
        patch.isPinned = actions.isPinned;
      }
      if (actions.isFocused !== undefined && msg.isFocused !== actions.isFocused) {
        patch.isFocused = actions.isFocused;
      }
      if (actions.isRead !== undefined && msg.isRead !== actions.isRead) {
        patch.isRead = actions.isRead;
      }
      if (actions.isTrashed !== undefined && msg.isTrashed !== actions.isTrashed) {
        patch.isTrashed = actions.isTrashed;
      }

      let threadTouched = false;
      if (Object.keys(patch).length > 0) {
        this.deps.messagesRepo.updateThreadFlags(msg.threadId, patch);
        threadTouched = true;
        const acc = accountsById.get(msg.accountId);
        if (
          acc &&
          acc.providerType !== 'demo' &&
          (patch.isRead !== undefined ||
            patch.isStarred !== undefined ||
            patch.isArchived !== undefined ||
            patch.isTrashed !== undefined)
        ) {
          this.deps.outboxRepo.enqueue({
            accountId: acc.id,
            entityType: 'mail',
            action: 'flag_update',
            payload: { threadId: msg.threadId, ...patch }
          });
          enqueuedRemote = true;
        }
      }

      if (this.deps.labelsRepo && actions.applyLabelIds && actions.applyLabelIds.length > 0) {
        const currentLabels = new Set(
          (this.deps.labelsRepo.getLabelsForThreads([msg.threadId]).get(msg.threadId) ?? []).map(
            (l) => l.id
          )
        );
        for (const lid of actions.applyLabelIds) {
          if (existingLabelIds.has(lid) && !currentLabels.has(lid)) {
            this.deps.labelsRepo.addLabelToThreads([msg.threadId], lid);
            threadTouched = true;
          }
        }
      }

      if (threadTouched) {
        affected += 1;
      }
    }
    if (affected > 0) {
      this.deps.accountsRepo.recalculateFolderCounts();
      this.deps.onMailUpdated();
    }
    if (enqueuedRemote) {
      void this.processOutbox();
    }
    return affected;
  }

  private buildContext(account: Account): ProviderContext {
    let secrets: AccountSecretBundle = {};
    if (account.credentialRef && this.deps.credentialStore) {
      try {
        secrets = this.deps.credentialStore.decryptBundle(account.credentialRef);
      } catch {
        secrets = {};
      }
    }

    const ctx: ProviderContext = {
      account,
      secrets,
      accountsRepo: this.deps.accountsRepo,
      messagesRepo: this.deps.messagesRepo,
      calendarsRepo: this.deps.calendarsRepo,
      settingsRepo: this.deps.settingsRepo,
      updateSecrets: (updatedBundle) => {
        ctx.secrets = updatedBundle;
        if (!this.deps.credentialStore) return;
        const encrypted = this.deps.credentialStore.encryptBundle(updatedBundle);
        this.deps.accountsRepo.updateCredentialRef(account.id, encrypted);
      }
    };
    return ctx;
  }

  async syncAll(): Promise<void> {
    await this.processOutbox();
    const accounts = this.deps.accountsRepo.listAccounts().filter((a) => a.syncEnabled);
    this.deps.onStatus({ accountId: 'all', state: 'syncing' });
    for (const account of accounts) {
      await this.syncAccount(account.id);
    }
    const refreshed = this.deps.accountsRepo.listAccounts();
    const hasReauth = refreshed.some((a) => a.lastError === 'REAUTH_REQUIRED');
    const firstError = refreshed.find((a) => a.lastError)?.lastError;
    this.deps.onStatus({
      accountId: 'all',
      state: hasReauth ? 'reauth_required' : firstError ? 'error' : 'idle',
      message: firstError ?? undefined,
      lastSyncedAt: new Date().toISOString()
    });
  }

  async syncAccount(accountId: string): Promise<void> {
    if (this.syncingAccounts.has(accountId)) return;
    const account = this.deps.accountsRepo.getAccount(accountId);
    if (!account || !account.syncEnabled) return;

    const adapter = this.deps.resolveAdapter(account);
    if (!adapter) return;

    this.syncingAccounts.add(accountId);
    this.deps.onStatus({ accountId, state: 'syncing' });

    try {
      const ctx = this.buildContext(account);
      let mailChanged = false;
      let calChanged = false;

      if (account.capabilities.mail && adapter.syncMail) {
        const res = await adapter.syncMail(ctx);
        if (res.added > 0 || (res.updated ?? 0) > 0) {
          mailChanged = true;
          this.applyRulesToRecentInbox();
          this.deps.followUpsRepo?.reconcileReplies();
          if (this.deps.oooRepo && this.deps.onSendOooReply) {
            await processOooAutoReplies(
              {
                accountsRepo: this.deps.accountsRepo,
                messagesRepo: this.deps.messagesRepo,
                oooRepo: this.deps.oooRepo,
                sendAutoReply: this.deps.onSendOooReply
              },
              accountId
            );
          }
        }
      }

      if (account.capabilities.calendar && adapter.syncCalendar) {
        const res = await adapter.syncCalendar(ctx);
        if (res.added > 0 || (res.updated ?? 0) > 0) calChanged = true;
        if (this.deps.mirrorRepo) {
          const mirrorRes = reconcileBusyMirrors({
            calendarsRepo: this.deps.calendarsRepo,
            mirrorRepo: this.deps.mirrorRepo,
            accountsRepo: this.deps.accountsRepo,
            outboxRepo: this.deps.outboxRepo
          });
          if (mirrorRes.created > 0 || mirrorRes.updated > 0 || mirrorRes.deleted > 0) {
            calChanged = true;
          }
          if (mirrorRes.hasRemoteMutations) {
            await this.processOutbox();
          }
        }
      }

      const now = new Date().toISOString();
      this.deps.accountsRepo.recalculateFolderCounts(accountId);
      this.deps.accountsRepo.updateSyncStatus(accountId, {
        lastSyncedAt: now,
        lastError: null
      });
      this.deps.onStatus({ accountId, state: 'idle', lastSyncedAt: now });

      if (mailChanged) this.deps.onMailUpdated();
      if (calChanged) this.deps.onCalendarUpdated();
    } catch (err) {
      if (err instanceof ReauthRequiredError) {
        this.deps.accountsRepo.updateSyncStatus(accountId, { lastError: 'REAUTH_REQUIRED' });
        this.deps.onStatus({
          accountId,
          state: 'reauth_required',
          message: 'Session expired — sign in again to resume syncing.'
        });
      } else {
        const msg = err instanceof Error ? err.message : String(err);
        this.deps.accountsRepo.updateSyncStatus(accountId, { lastError: msg });
        this.deps.onStatus({ accountId, state: 'error', message: msg });
      }
    } finally {
      this.syncingAccounts.delete(accountId);
    }
  }

  async loadOlderMessages(accountId: string, folderId: string): Promise<{ added: number }> {
    const account = this.deps.accountsRepo.getAccount(accountId);
    if (!account) return { added: 0 };
    const adapter = this.deps.resolveAdapter(account);
    if (!adapter?.loadOlderMail) return { added: 0 };
    const ctx = this.buildContext(account);
    const result = await adapter.loadOlderMail(ctx, folderId);
    if (result.added > 0) {
      this.deps.accountsRepo.recalculateFolderCounts(accountId);
      this.deps.onMailUpdated();
    }
    return { added: result.added };
  }

  async processOutbox(nowIso = new Date().toISOString()): Promise<void> {
    if (this.processingOutbox) {
      this.outboxRerunRequested = true;
      return;
    }
    this.processingOutbox = true;
    try {
      let currentNowIso = nowIso;
      do {
        this.outboxRerunRequested = false;
        const due = this.deps.outboxRepo.listDue(currentNowIso);
        const nowMs = new Date(currentNowIso).getTime();

        for (const mutation of due) {
          const account = this.deps.accountsRepo.getAccount(mutation.accountId);
          if (!account) {
            this.deps.outboxRepo.markSucceeded(mutation.id);
            continue;
          }
          const adapter = this.deps.resolveAdapter(account);
          if (!adapter?.applyOutboxMutation) {
            this.deps.outboxRepo.markSucceeded(mutation.id);
            continue;
          }

          try {
            const ctx = this.buildContext(account);
            await adapter.applyOutboxMutation(mutation, ctx);
            this.deps.outboxRepo.markSucceeded(mutation.id);
          } catch (err) {
            if (err instanceof EtagConflictError) {
              // Server-wins resolution with non-destructive conflict notification
              this.deps.calendarsRepo.upsertEvent(err.serverEvent);
              this.deps.outboxRepo.markSucceeded(mutation.id);
              this.deps.onConflict({
                accountId: account.id,
                entityType: 'event',
                entityId: err.serverEvent.id,
                title: err.serverEvent.title,
                message: err.message,
                localCopy: mutation.payload
              });
              this.deps.onCalendarUpdated();
            } else if (err instanceof ReauthRequiredError) {
              this.deps.accountsRepo.updateSyncStatus(account.id, { lastError: 'REAUTH_REQUIRED' });
              const nextRetry = new Date(nowMs + 15 * 60_000).toISOString();
              this.deps.outboxRepo.markFailed(mutation.id, 'REAUTH_REQUIRED', nextRetry);
              this.deps.onStatus({
                accountId: account.id,
                state: 'reauth_required',
                message: 'Re-authentication required to flush pending changes.'
              });
            } else {
              const backoffSeconds = Math.min(3600, 30 * Math.pow(2, mutation.attempts));
              const nextRetry = new Date(nowMs + backoffSeconds * 1000).toISOString();
              const message = err instanceof Error ? err.message : String(err);
              this.deps.outboxRepo.markFailed(mutation.id, message, nextRetry);
            }
          }
        }
        currentNowIso = new Date().toISOString();
      } while (this.outboxRerunRequested);
    } finally {
      this.processingOutbox = false;
    }
  }

  tickSnoozesAndReminders(nowIso = new Date().toISOString()): {
    wokenThreads: string[];
    firedReminders: number;
    dueFollowUps: number;
  } {
    const wokenThreads = this.deps.messagesRepo.wakeDueSnoozes(nowIso);
    const reconciledReplies = this.deps.followUpsRepo?.reconcileReplies() ?? 0;
    const dueFollowUps = this.deps.followUpsRepo?.processDueFollowUps(nowIso) ?? [];

    for (const fu of dueFollowUps) {
      this.deps.onNotify({
        title: `Follow-up due: ${fu.subject}`,
        body: `No reply yet from ${fu.recipientEmail}`
      });
    }

    if (wokenThreads.length > 0 || reconciledReplies > 0 || dueFollowUps.length > 0) {
      this.deps.accountsRepo.recalculateFolderCounts();
      this.deps.onMailUpdated();
    }

    const nowMs = new Date(nowIso).getTime();
    const horizonIso = new Date(nowMs + 2 * 60 * 60 * 1000).toISOString();
    const candidates = this.deps.calendarsRepo.listCandidateEventsForWindow(nowIso, horizonIso, {
      visibleOnly: true
    });

    const accountsById = new Map(this.deps.accountsRepo.listAccounts().map((a) => [a.id, a]));
    const calendarsById = new Map(this.deps.calendarsRepo.listCalendars().map((c) => [c.id, c]));

    const occurrences = expandEventsInRange(candidates, nowIso, horizonIso, {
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

    let firedCount = 0;
    for (const occ of occurrences) {
      if (occ.isAllDay || occ.status === 'cancelled' || occ.reminderMinutes === null) continue;
      const startMs = new Date(occ.startAt).getTime();
      const minutesUntil = (startMs - nowMs) / 60_000;
      if (minutesUntil >= 0 && minutesUntil <= occ.reminderMinutes) {
        const key = `${occ.eventId}::${occ.startAt}`;
        if (!this.firedReminders.has(key)) {
          this.firedReminders.add(key);
          firedCount += 1;
          const rounded = Math.max(1, Math.round(minutesUntil));
          this.deps.onNotify({
            title: `Upcoming: ${occ.title}`,
            body: `Starts in ${rounded} min${occ.location ? ` · ${occ.location}` : ''}`
          });
        }
      }
    }

    return { wokenThreads, firedReminders: firedCount, dueFollowUps: dueFollowUps.length };
  }
}
