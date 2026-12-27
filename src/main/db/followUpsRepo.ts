import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { FollowUp, FollowUpStatus } from '../../shared/types';
import { withTransaction } from './database';

interface FollowUpRow {
  id: string;
  account_id: string;
  thread_id: string;
  message_id: string;
  subject: string;
  recipient_email: string;
  remind_at: string;
  status: string;
  created_at: string;
}

function mapFollowUp(row: FollowUpRow): FollowUp {
  return {
    id: row.id,
    accountId: row.account_id,
    threadId: row.thread_id,
    messageId: row.message_id,
    subject: row.subject,
    recipientEmail: row.recipient_email,
    remindAt: row.remind_at,
    status: row.status as FollowUpStatus,
    createdAt: row.created_at
  };
}

export function normalizeSubjectForFollowUp(subject: string): string {
  return subject
    .trim()
    .replace(/^(?:(?:re|fwd|fw)\s*:\s*)+/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export class FollowUpsRepo {
  constructor(private readonly db: DatabaseSync) {}

  createFollowUp(input: {
    id?: string;
    accountId: string;
    threadId: string;
    messageId: string;
    subject: string;
    recipientEmail: string;
    remindAt: string;
    createdAt?: string;
  }): FollowUp {
    const id = input.id ?? randomUUID();
    const createdAt = input.createdAt ?? new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO follow_ups (id, account_id, thread_id, message_id, subject, recipient_email, remind_at, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
         ON CONFLICT(id) DO UPDATE SET
           remind_at = excluded.remind_at,
           status = excluded.status`
      )
      .run(
        id,
        input.accountId,
        input.threadId,
        input.messageId,
        input.subject,
        input.recipientEmail.trim().toLowerCase(),
        input.remindAt,
        createdAt
      );
    const row = this.db
      .prepare('SELECT * FROM follow_ups WHERE id = ?')
      .get(id) as unknown as FollowUpRow;
    return mapFollowUp(row);
  }

  listFollowUps(status?: FollowUpStatus): FollowUp[] {
    const rows = status
      ? (this.db
          .prepare('SELECT * FROM follow_ups WHERE status = ? ORDER BY remind_at ASC')
          .all(status) as unknown as FollowUpRow[])
      : (this.db
          .prepare(
            `SELECT * FROM follow_ups
             WHERE status IN ('pending', 'due')
             ORDER BY CASE WHEN status = 'due' THEN 0 ELSE 1 END, remind_at ASC`
          )
          .all() as unknown as FollowUpRow[]);
    return rows.map(mapFollowUp);
  }

  getActiveForThread(threadId: string): FollowUp | null {
    const row = this.db
      .prepare(
        `SELECT * FROM follow_ups
         WHERE thread_id = ? AND status IN ('pending', 'due')
         ORDER BY CASE WHEN status = 'due' THEN 0 ELSE 1 END, remind_at ASC
         LIMIT 1`
      )
      .get(threadId) as unknown as FollowUpRow | undefined;
    return row ? mapFollowUp(row) : null;
  }

  dismissFollowUp(id: string): void {
    this.db.prepare("UPDATE follow_ups SET status = 'dismissed' WHERE id = ?").run(id);
  }

  snoozeFollowUp(id: string, newRemindAtIso: string): void {
    this.db
      .prepare("UPDATE follow_ups SET status = 'pending', remind_at = ? WHERE id = ?")
      .run(newRemindAtIso, id);
  }

  processDueFollowUps(nowIso = new Date().toISOString()): FollowUp[] {
    return withTransaction(this.db, () => {
      const rows = this.db
        .prepare(
          "SELECT * FROM follow_ups WHERE status = 'pending' AND remind_at <= ? ORDER BY remind_at ASC"
        )
        .all(nowIso) as unknown as FollowUpRow[];

      const updateStmt = this.db.prepare(
        "UPDATE follow_ups SET status = 'due' WHERE id = ? AND status = 'pending'"
      );

      const becameDue: FollowUp[] = [];
      for (const row of rows) {
        const res = updateStmt.run(row.id);
        if (Number(res.changes) > 0) {
          becameDue.push(mapFollowUp({ ...row, status: 'due' }));
        }
      }
      return becameDue;
    });
  }

  reconcileReplies(): number {
    const activeRows = this.db
      .prepare(
        `SELECT fu.*, a.email AS account_email
         FROM follow_ups fu
         JOIN accounts a ON a.id = fu.account_id
         WHERE fu.status IN ('pending', 'due')`
      )
      .all() as unknown as Array<FollowUpRow & { account_email: string }>;

    if (activeRows.length === 0) return 0;

    let reconciled = 0;
    const markRepliedStmt = this.db.prepare(
      "UPDATE follow_ups SET status = 'replied' WHERE id = ? AND status IN ('pending', 'due')"
    );

    for (const fu of activeRows) {
      const selfEmail = fu.account_email.trim().toLowerCase();
      // 1) Exact thread_id match from another sender after follow-up creation
      const exactReply = this.db
        .prepare(
          `SELECT id FROM messages
           WHERE thread_id = ?
             AND is_draft = 0
             AND is_trashed = 0
             AND LOWER(from_email) != ?
             AND date > ?
           LIMIT 1`
        )
        .get(fu.thread_id, selfEmail, fu.created_at) as unknown as { id: string } | undefined;

      if (exactReply) {
        if (Number(markRepliedStmt.run(fu.id).changes) > 0) reconciled += 1;
        continue;
      }

      // 2) Provider-agnostic fallback: same account, from recipient_email, normalized subject match, newer date
      const normalizedFuSubject = normalizeSubjectForFollowUp(fu.subject);
      if (!normalizedFuSubject || !fu.recipient_email) continue;

      const candidateReplies = this.db
        .prepare(
          `SELECT subject FROM messages
           WHERE account_id = ?
             AND is_draft = 0
             AND is_trashed = 0
             AND LOWER(from_email) = ?
             AND date > ?`
        )
        .all(fu.account_id, fu.recipient_email.toLowerCase(), fu.created_at) as unknown as Array<{
        subject: string;
      }>;

      const matched = candidateReplies.some(
        (m) => normalizeSubjectForFollowUp(m.subject) === normalizedFuSubject
      );
      if (matched) {
        if (Number(markRepliedStmt.run(fu.id).changes) > 0) reconciled += 1;
      }
    }

    return reconciled;
  }
}
