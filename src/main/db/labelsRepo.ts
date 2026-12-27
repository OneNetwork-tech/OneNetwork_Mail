import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Label, LabelInput } from '../../shared/types';
import { withTransaction } from './database';

interface LabelRow {
  id: string;
  name: string;
  color: string;
  created_at: string;
  thread_count?: number;
}

function mapLabel(row: LabelRow): Label {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    threadCount: row.thread_count ?? 0,
    createdAt: row.created_at
  };
}

export class LabelsRepo {
  constructor(private readonly db: DatabaseSync) {}

  listLabels(): Label[] {
    const rows = this.db
      .prepare(
        `SELECT l.*, COUNT(DISTINCT tl.thread_id) AS thread_count
         FROM labels l
         LEFT JOIN thread_labels tl ON tl.label_id = l.id
         GROUP BY l.id
         ORDER BY l.name ASC`
      )
      .all() as unknown as LabelRow[];
    return rows.map(mapLabel);
  }

  upsertLabel(input: LabelInput): Label {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('Label name cannot be empty');
    }
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO labels (id, name, color, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           color = excluded.color`
      )
      .run(id, cleanName, input.color || '#6366f1', now);

    const row = this.db
      .prepare(
        `SELECT l.*, COUNT(DISTINCT tl.thread_id) AS thread_count
         FROM labels l
         LEFT JOIN thread_labels tl ON tl.label_id = l.id
         WHERE l.id = ?
         GROUP BY l.id`
      )
      .get(id) as unknown as LabelRow;
    return mapLabel(row);
  }

  deleteLabel(labelId: string): void {
    this.db.prepare('DELETE FROM labels WHERE id = ?').run(labelId);
  }

  setThreadLabels(threadId: string, labelIds: string[]): void {
    const now = new Date().toISOString();
    withTransaction(this.db, () => {
      this.db.prepare('DELETE FROM thread_labels WHERE thread_id = ?').run(threadId);
      const insertStmt = this.db.prepare(
        'INSERT OR IGNORE INTO thread_labels (thread_id, label_id, created_at) VALUES (?, ?, ?)'
      );
      for (const labelId of labelIds) {
        insertStmt.run(threadId, labelId, now);
      }
    });
  }

  addLabelToThreads(threadIds: string[], labelId: string): void {
    if (threadIds.length === 0) return;
    const now = new Date().toISOString();
    withTransaction(this.db, () => {
      const stmt = this.db.prepare(
        'INSERT OR IGNORE INTO thread_labels (thread_id, label_id, created_at) VALUES (?, ?, ?)'
      );
      for (const threadId of threadIds) {
        stmt.run(threadId, labelId, now);
      }
    });
  }

  removeLabelFromThreads(threadIds: string[], labelId: string): void {
    if (threadIds.length === 0) return;
    withTransaction(this.db, () => {
      const stmt = this.db.prepare(
        'DELETE FROM thread_labels WHERE thread_id = ? AND label_id = ?'
      );
      for (const threadId of threadIds) {
        stmt.run(threadId, labelId);
      }
    });
  }

  getLabelsForThreads(threadIds: string[]): Map<string, Label[]> {
    const result = new Map<string, Label[]>();
    if (threadIds.length === 0) return result;
    const placeholders = threadIds.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT tl.thread_id, l.id, l.name, l.color, l.created_at
         FROM thread_labels tl
         JOIN labels l ON l.id = tl.label_id
         WHERE tl.thread_id IN (${placeholders})
         ORDER BY l.name ASC`
      )
      .all(...threadIds) as unknown as Array<LabelRow & { thread_id: string }>;

    for (const row of rows) {
      const list = result.get(row.thread_id) ?? [];
      list.push(mapLabel(row));
      result.set(row.thread_id, list);
    }
    return result;
  }
}
