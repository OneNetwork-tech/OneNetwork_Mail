import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { OutboxEntityType, OutboxMutation } from '../../shared/types';

interface OutboxRow {
  id: string;
  account_id: string;
  entity_type: string;
  action: string;
  payload_json: string;
  attempts: number;
  last_error: string | null;
  next_retry_at: string;
  created_at: string;
}

function mapOutbox(row: OutboxRow): OutboxMutation {
  return {
    id: row.id,
    accountId: row.account_id,
    entityType: row.entity_type as OutboxEntityType,
    action: row.action,
    payload: JSON.parse(row.payload_json) as Record<string, unknown>,
    attempts: row.attempts,
    lastError: row.last_error,
    nextRetryAt: row.next_retry_at,
    createdAt: row.created_at
  };
}

export class OutboxRepo {
  constructor(private readonly db: DatabaseSync) {}

  enqueue(input: {
    accountId: string;
    entityType: OutboxEntityType;
    action: string;
    payload: Record<string, unknown>;
    nowIso?: string;
  }): OutboxMutation {
    const id = randomUUID();
    const now = input.nowIso ?? new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO outbox_mutations (id, account_id, entity_type, action, payload_json, attempts, last_error, next_retry_at, created_at)
         VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?)`
      )
      .run(id, input.accountId, input.entityType, input.action, JSON.stringify(input.payload), now, now);

    const row = this.db
      .prepare('SELECT * FROM outbox_mutations WHERE id = ?')
      .get(id) as unknown as OutboxRow;
    return mapOutbox(row);
  }

  listDue(nowIso: string): OutboxMutation[] {
    const rows = this.db
      .prepare(
        'SELECT * FROM outbox_mutations WHERE next_retry_at <= ? ORDER BY created_at ASC'
      )
      .all(nowIso) as unknown as OutboxRow[];
    return rows.map(mapOutbox);
  }

  listAll(): OutboxMutation[] {
    const rows = this.db
      .prepare('SELECT * FROM outbox_mutations ORDER BY created_at DESC')
      .all() as unknown as OutboxRow[];
    return rows.map(mapOutbox);
  }

  retryNow(id: string, nowIso = new Date().toISOString()): void {
    this.db
      .prepare('UPDATE outbox_mutations SET next_retry_at = ? WHERE id = ?')
      .run(nowIso, id);
  }

  deleteMutation(id: string): void {
    this.db.prepare('DELETE FROM outbox_mutations WHERE id = ?').run(id);
  }

  markSucceeded(id: string): void {
    this.db.prepare('DELETE FROM outbox_mutations WHERE id = ?').run(id);
  }

  markFailed(id: string, error: string, nextRetryIso: string): void {
    this.db
      .prepare(
        'UPDATE outbox_mutations SET attempts = attempts + 1, last_error = ?, next_retry_at = ? WHERE id = ?'
      )
      .run(error, nextRetryIso, id);
  }
}
