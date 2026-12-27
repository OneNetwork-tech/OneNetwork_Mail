import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ScheduledSend, SendMailInput } from '../../shared/types';
import { withTransaction } from './database';

interface ScheduledRow {
  id: string;
  account_id: string;
  send_at: string;
  status: string;
  payload_json: string;
  last_error: string | null;
  created_at: string;
}

function mapScheduled(row: ScheduledRow): ScheduledSend {
  return {
    id: row.id,
    accountId: row.account_id,
    sendAt: row.send_at,
    status: row.status as ScheduledSend['status'],
    payload: JSON.parse(row.payload_json) as SendMailInput,
    lastError: row.last_error,
    createdAt: row.created_at
  };
}

export class ScheduledSendRepo {
  constructor(private readonly db: DatabaseSync) {}

  enqueue(input: { accountId: string; sendAt: string; payload: SendMailInput }): ScheduledSend {
    const id = randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO scheduled_sends (id, account_id, send_at, status, payload_json, last_error, created_at)
         VALUES (?, ?, ?, 'pending', ?, NULL, ?)`
      )
      .run(id, input.accountId, input.sendAt, JSON.stringify(input.payload), now);
    const row = this.db
      .prepare('SELECT * FROM scheduled_sends WHERE id = ?')
      .get(id) as unknown as ScheduledRow;
    return mapScheduled(row);
  }

  listPending(): ScheduledSend[] {
    const rows = this.db
      .prepare("SELECT * FROM scheduled_sends WHERE status = 'pending' ORDER BY send_at ASC")
      .all() as unknown as ScheduledRow[];
    return rows.map(mapScheduled);
  }

  listAllVisible(): ScheduledSend[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM scheduled_sends WHERE status IN ('pending', 'failed') ORDER BY send_at ASC"
      )
      .all() as unknown as ScheduledRow[];
    return rows.map(mapScheduled);
  }

  getById(id: string): ScheduledSend | null {
    const row = this.db
      .prepare('SELECT * FROM scheduled_sends WHERE id = ?')
      .get(id) as unknown as ScheduledRow | undefined;
    return row ? mapScheduled(row) : null;
  }

  reschedule(id: string, newSendAtIso: string): boolean {
    const res = this.db
      .prepare(
        "UPDATE scheduled_sends SET send_at = ?, status = 'pending', last_error = NULL WHERE id = ? AND status IN ('pending', 'failed')"
      )
      .run(newSendAtIso, id);
    return Number(res.changes) > 0;
  }

  listDue(nowIso: string): ScheduledSend[] {
    const rows = this.db
      .prepare(
        "SELECT * FROM scheduled_sends WHERE status = 'pending' AND send_at <= ? ORDER BY send_at ASC"
      )
      .all(nowIso) as unknown as ScheduledRow[];
    return rows.map(mapScheduled);
  }

  claimDue(nowIso: string): ScheduledSend[] {
    return withTransaction(this.db, () => {
      const rows = this.db
        .prepare(
          "SELECT * FROM scheduled_sends WHERE status = 'pending' AND send_at <= ? ORDER BY send_at ASC"
        )
        .all(nowIso) as unknown as ScheduledRow[];
      const updateStmt = this.db.prepare(
        "UPDATE scheduled_sends SET status = 'sending' WHERE id = ? AND status = 'pending'"
      );
      const claimed: ScheduledSend[] = [];
      for (const row of rows) {
        const res = updateStmt.run(row.id);
        if (Number(res.changes) > 0) {
          claimed.push(mapScheduled({ ...row, status: 'sending' }));
        }
      }
      return claimed;
    });
  }

  cancel(id: string): boolean {
    const res = this.db
      .prepare(
        "UPDATE scheduled_sends SET status = 'cancelled' WHERE id = ? AND status IN ('pending', 'failed')"
      )
      .run(id);
    return Number(res.changes) > 0;
  }

  markSent(id: string): void {
    this.db
      .prepare("UPDATE scheduled_sends SET status = 'sent', last_error = NULL WHERE id = ?")
      .run(id);
  }

  markFailed(id: string, error: string): void {
    this.db
      .prepare("UPDATE scheduled_sends SET status = 'failed', last_error = ? WHERE id = ?")
      .run(error, id);
  }
}
