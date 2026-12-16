import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  Account,
  AccountCapabilities,
  AccountConfig,
  AccountInput,
  Folder,
  FolderRole,
  ProviderType
} from '../../shared/types';

interface AccountRow {
  id: string;
  name: string;
  email: string;
  provider_type: string;
  capabilities_json: string;
  color: string;
  avatar_initials: string;
  config_json: string;
  credential_ref: string | null;
  sync_enabled: number;
  last_synced_at: string | null;
  last_error: string | null;
  created_at: string;
}

interface FolderRow {
  id: string;
  account_id: string;
  remote_id: string;
  name: string;
  role: string;
  unread_count: number;
  total_count: number;
  sync_cursor: string | null;
}

function computeInitials(name: string, email: string): string {
  const source = name.trim() || email.split('@')[0] || 'M';
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function mapAccount(row: AccountRow): Account {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    providerType: row.provider_type as ProviderType,
    capabilities: JSON.parse(row.capabilities_json) as AccountCapabilities,
    color: row.color,
    avatarInitials: row.avatar_initials,
    config: JSON.parse(row.config_json) as AccountConfig,
    credentialRef: row.credential_ref,
    syncEnabled: row.sync_enabled === 1,
    lastSyncedAt: row.last_synced_at,
    lastError: row.last_error,
    createdAt: row.created_at
  };
}

function mapFolder(row: FolderRow): Folder {
  return {
    id: row.id,
    accountId: row.account_id,
    remoteId: row.remote_id,
    name: row.name,
    role: row.role as FolderRole,
    unreadCount: row.unread_count,
    totalCount: row.total_count,
    syncCursor: row.sync_cursor
  };
}

export function redactAccountForIpc(account: Account): Account {
  return {
    ...account,
    credentialRef: null
  };
}

export class AccountsRepo {
  constructor(private readonly db: DatabaseSync) {}

  listAccounts(): Account[] {
    const rows = this.db
      .prepare('SELECT * FROM accounts ORDER BY created_at ASC')
      .all() as unknown as AccountRow[];
    return rows.map(mapAccount);
  }

  getAccount(id: string): Account | null {
    const row = this.db
      .prepare('SELECT * FROM accounts WHERE id = ?')
      .get(id) as unknown as AccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  findByEmailAndProvider(email: string, providerType: ProviderType): Account | null {
    const row = this.db
      .prepare('SELECT * FROM accounts WHERE LOWER(email) = LOWER(?) AND provider_type = ? LIMIT 1')
      .get(email.trim(), providerType) as unknown as AccountRow | undefined;
    return row ? mapAccount(row) : null;
  }

  upsertAccount(input: AccountInput & { credentialRef?: string | null }): Account {
    const existing = input.id ? this.getAccount(input.id) : null;
    const id = input.id ?? randomUUID();
    const now = existing?.createdAt ?? new Date().toISOString();
    const initials = input.avatarInitials?.trim() || computeInitials(input.name, input.email);
    const credentialRef =
      input.credentialRef !== undefined ? input.credentialRef : (existing?.credentialRef ?? null);
    const syncEnabled = input.syncEnabled ?? existing?.syncEnabled ?? true;

    this.db
      .prepare(
        `INSERT INTO accounts (
          id, name, email, provider_type, capabilities_json, color, avatar_initials,
          config_json, credential_ref, sync_enabled, last_synced_at, last_error, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          email = excluded.email,
          provider_type = excluded.provider_type,
          capabilities_json = excluded.capabilities_json,
          color = excluded.color,
          avatar_initials = excluded.avatar_initials,
          config_json = excluded.config_json,
          credential_ref = excluded.credential_ref,
          sync_enabled = excluded.sync_enabled`
      )
      .run(
        id,
        input.name,
        input.email,
        input.providerType,
        JSON.stringify(input.capabilities),
        input.color,
        initials,
        JSON.stringify(input.config ?? {}),
        credentialRef,
        syncEnabled ? 1 : 0,
        existing?.lastSyncedAt ?? null,
        existing?.lastError ?? null,
        now
      );

    return this.getAccount(id)!;
  }

  updateCredentialRef(accountId: string, credentialRef: string | null): void {
    this.db
      .prepare('UPDATE accounts SET credential_ref = ? WHERE id = ?')
      .run(credentialRef, accountId);
  }

  getSyncDelta(accountId: string): Record<string, string> {
    const row = this.db
      .prepare('SELECT sync_delta_json FROM accounts WHERE id = ?')
      .get(accountId) as unknown as { sync_delta_json?: string } | undefined;
    if (!row?.sync_delta_json) return {};
    try {
      return JSON.parse(row.sync_delta_json) as Record<string, string>;
    } catch {
      return {};
    }
  }

  setSyncDelta(accountId: string, patch: Record<string, string | undefined>): void {
    const current = this.getSyncDelta(accountId);
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined) delete current[k];
      else current[k] = v;
    }
    this.db
      .prepare('UPDATE accounts SET sync_delta_json = ? WHERE id = ?')
      .run(JSON.stringify(current), accountId);
  }

  updateSyncStatus(accountId: string, status: { lastSyncedAt?: string; lastError: string | null }): void {
    if (status.lastSyncedAt) {
      this.db
        .prepare('UPDATE accounts SET last_synced_at = ?, last_error = ? WHERE id = ?')
        .run(status.lastSyncedAt, status.lastError, accountId);
    } else {
      this.db
        .prepare('UPDATE accounts SET last_error = ? WHERE id = ?')
        .run(status.lastError, accountId);
    }
  }

  deleteAccount(accountId: string): void {
    this.db.prepare('DELETE FROM accounts WHERE id = ?').run(accountId);
  }

  deleteByProviderType(providerType: ProviderType): void {
    this.db.prepare('DELETE FROM accounts WHERE provider_type = ?').run(providerType);
  }

  listFolders(accountId?: string): Folder[] {
    const rows = accountId
      ? (this.db
          .prepare('SELECT * FROM folders WHERE account_id = ? ORDER BY name ASC')
          .all(accountId) as unknown as FolderRow[])
      : (this.db
          .prepare('SELECT * FROM folders ORDER BY account_id ASC, name ASC')
          .all() as unknown as FolderRow[]);
    return rows.map(mapFolder);
  }

  getFolder(folderId: string): Folder | null {
    const row = this.db
      .prepare('SELECT * FROM folders WHERE id = ?')
      .get(folderId) as unknown as FolderRow | undefined;
    return row ? mapFolder(row) : null;
  }

  getFolderByRole(accountId: string, role: FolderRole): Folder | null {
    const row = this.db
      .prepare('SELECT * FROM folders WHERE account_id = ? AND role = ? LIMIT 1')
      .get(accountId, role) as unknown as FolderRow | undefined;
    return row ? mapFolder(row) : null;
  }

  upsertFolder(folder: Folder): Folder {
    this.db
      .prepare(
        `INSERT INTO folders (id, account_id, remote_id, name, role, unread_count, total_count, sync_cursor)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(account_id, remote_id) DO UPDATE SET
           name = excluded.name,
           role = excluded.role,
           unread_count = excluded.unread_count,
           total_count = excluded.total_count,
           sync_cursor = COALESCE(excluded.sync_cursor, folders.sync_cursor)`
      )
      .run(
        folder.id,
        folder.accountId,
        folder.remoteId,
        folder.name,
        folder.role,
        folder.unreadCount,
        folder.totalCount,
        folder.syncCursor
      );

    const row = this.db
      .prepare('SELECT * FROM folders WHERE account_id = ? AND remote_id = ?')
      .get(folder.accountId, folder.remoteId) as unknown as FolderRow;
    return mapFolder(row);
  }

  updateFolderCursor(folderId: string, cursor: string | null): void {
    this.db.prepare('UPDATE folders SET sync_cursor = ? WHERE id = ?').run(cursor, folderId);
  }

  recalculateFolderCounts(accountId?: string): void {
    const folders = this.listFolders(accountId);
    const stmt = this.db.prepare(
      `SELECT
        COUNT(*) AS total_count,
        SUM(CASE WHEN is_read = 0 AND is_trashed = 0 AND is_archived = 0 AND snoozed_until IS NULL THEN 1 ELSE 0 END) AS unread_count
       FROM messages WHERE folder_id = ?`
    );
    const update = this.db.prepare('UPDATE folders SET total_count = ?, unread_count = ? WHERE id = ?');
    for (const folder of folders) {
      const counts = stmt.get(folder.id) as unknown as { total_count: number; unread_count: number | null };
      update.run(counts.total_count ?? 0, counts.unread_count ?? 0, folder.id);
    }
  }
}
