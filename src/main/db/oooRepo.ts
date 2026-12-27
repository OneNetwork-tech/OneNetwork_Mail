import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { OutOfOfficeConfig, OutOfOfficeInput } from '../../shared/types';

interface OooRow {
  account_id: string;
  enabled: number;
  session_id: string;
  enabled_at: string;
  start_at: string;
  end_at: string;
  subject: string;
  body_text: string;
  internal_only: number;
  remote_synced_at: string | null;
  updated_at: string;
}

function mapOoo(row: OooRow): OutOfOfficeConfig {
  return {
    accountId: row.account_id,
    enabled: row.enabled === 1,
    sessionId: row.session_id,
    enabledAt: row.enabled_at,
    startAt: row.start_at,
    endAt: row.end_at,
    subject: row.subject,
    bodyText: row.body_text,
    internalOnly: row.internal_only === 1,
    remoteSyncedAt: row.remote_synced_at,
    updatedAt: row.updated_at
  };
}

export class OooRepo {
  constructor(private readonly db: DatabaseSync) {}

  listConfigs(): OutOfOfficeConfig[] {
    const rows = this.db
      .prepare('SELECT * FROM out_of_office_configs ORDER BY account_id ASC')
      .all() as unknown as OooRow[];
    return rows.map(mapOoo);
  }

  getConfig(accountId: string): OutOfOfficeConfig | null {
    const row = this.db
      .prepare('SELECT * FROM out_of_office_configs WHERE account_id = ?')
      .get(accountId) as unknown as OooRow | undefined;
    return row ? mapOoo(row) : null;
  }

  upsertConfig(input: OutOfOfficeInput, nowIso = new Date().toISOString()): OutOfOfficeConfig {
    const startMs = new Date(input.startAt).getTime();
    const endMs = new Date(input.endAt).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) {
      throw new Error('Out-of-Office end time must be after start time');
    }

    const existing = this.getConfig(input.accountId);
    const turnedOnFresh = input.enabled && (!existing || !existing.enabled);
    const sessionId = turnedOnFresh
      ? randomUUID()
      : existing?.sessionId || randomUUID();
    const enabledAt = turnedOnFresh
      ? nowIso
      : existing?.enabledAt || nowIso;

    this.db
      .prepare(
        `INSERT INTO out_of_office_configs (
          account_id, enabled, session_id, enabled_at, start_at, end_at,
          subject, body_text, internal_only, remote_synced_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
        ON CONFLICT(account_id) DO UPDATE SET
          enabled = excluded.enabled,
          session_id = excluded.session_id,
          enabled_at = excluded.enabled_at,
          start_at = excluded.start_at,
          end_at = excluded.end_at,
          subject = excluded.subject,
          body_text = excluded.body_text,
          internal_only = excluded.internal_only,
          remote_synced_at = NULL,
          updated_at = excluded.updated_at`
      )
      .run(
        input.accountId,
        input.enabled ? 1 : 0,
        sessionId,
        enabledAt,
        input.startAt,
        input.endAt,
        input.subject.trim() || 'Out of Office',
        input.bodyText,
        input.internalOnly ? 1 : 0,
        nowIso
      );

    return this.getConfig(input.accountId)!;
  }

  setRemoteSyncedAt(accountId: string, syncedAtIso: string | null): OutOfOfficeConfig | null {
    this.db
      .prepare('UPDATE out_of_office_configs SET remote_synced_at = ? WHERE account_id = ?')
      .run(syncedAtIso, accountId);
    return this.getConfig(accountId);
  }

  markLocalFallbackTakeover(accountId: string, takeoverIso: string): OutOfOfficeConfig | null {
    this.db
      .prepare(
        'UPDATE out_of_office_configs SET remote_synced_at = NULL, enabled_at = ? WHERE account_id = ?'
      )
      .run(takeoverIso, accountId);
    return this.getConfig(accountId);
  }

  hasSentInWindow(accountId: string, senderEmail: string, windowKey: string): boolean {
    const row = this.db
      .prepare(
        'SELECT 1 FROM ooo_sent_log WHERE account_id = ? AND sender_email = ? AND window_key = ?'
      )
      .get(accountId, senderEmail.trim().toLowerCase(), windowKey);
    return Boolean(row);
  }

  recordSent(
    accountId: string,
    senderEmail: string,
    windowKey: string,
    sentAtIso = new Date().toISOString()
  ): void {
    this.db
      .prepare(
        `INSERT OR IGNORE INTO ooo_sent_log (account_id, sender_email, window_key, sent_at)
         VALUES (?, ?, ?, ?)`
      )
      .run(accountId, senderEmail.trim().toLowerCase(), windowKey, sentAtIso);
  }
}
