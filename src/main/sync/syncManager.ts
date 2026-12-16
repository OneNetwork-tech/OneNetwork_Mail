import type {
  Account,
  AccountSecretBundle,
  SyncConflictEvent,
  SyncStatusEvent
} from '../../shared/types';
import type { AccountsRepo } from '../db/accountsRepo';
import type { CalendarsRepo } from '../db/calendarsRepo';
import type { MessagesRepo } from '../db/messagesRepo';
import type { OutboxRepo } from '../db/outboxRepo';
import type { SettingsRepo } from '../db/settingsRepo';
import { expandEventsInRange } from '../domain/recurrence';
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
  credentialStore?: CredentialStore;
  resolveAdapter: (account: Account) => ProviderAdapter | null;
  onStatus: (event: SyncStatusEvent) => void;
  onConflict: (event: SyncConflictEvent) => void;
  onNotify: (notification: { title: string; body: string }) => void;
  onMailUpdated: () => void;
  onCalendarUpdated: () => void;
}

export class SyncManager {
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private readonly firedReminders = new Set<string>();
  private readonly syncingAccounts = new Set<string>();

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
        if (res.added > 0 || (res.updated ?? 0) > 0) mailChanged = true;
      }

      if (account.capabilities.calendar && adapter.syncCalendar) {
        const res = await adapter.syncCalendar(ctx);
        if (res.added > 0 || (res.updated ?? 0) > 0) calChanged = true;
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
    const due = this.deps.outboxRepo.listDue(nowIso);
    const nowMs = new Date(nowIso).getTime();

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
  }

  tickSnoozesAndReminders(nowIso = new Date().toISOString()): {
    wokenThreads: string[];
    firedReminders: number;
  } {
    const wokenThreads = this.deps.messagesRepo.wakeDueSnoozes(nowIso);
    if (wokenThreads.length > 0) {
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

    return { wokenThreads, firedReminders: firedCount };
  }
}
