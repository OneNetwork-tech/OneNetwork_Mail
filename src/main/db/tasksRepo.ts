import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { TaskInput, TaskItem, TaskPriority, TaskStatus } from '../../shared/types';

interface TaskRow {
  id: string;
  title: string;
  notes: string;
  due_date: string | null;
  priority: string;
  status: string;
  duration_minutes: number;
  source_message_id: string | null;
  scheduled_event_id: string | null;
  created_at: string;
  updated_at: string;
}

function mapTask(row: TaskRow): TaskItem {
  return {
    id: row.id,
    title: row.title,
    notes: row.notes,
    dueDate: row.due_date,
    priority: row.priority as TaskPriority,
    status: row.status as TaskStatus,
    durationMinutes: row.duration_minutes,
    sourceMessageId: row.source_message_id,
    scheduledEventId: row.scheduled_event_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export class TasksRepo {
  constructor(private readonly db: DatabaseSync) {}

  getTask(id: string): TaskItem | null {
    const row = this.db
      .prepare('SELECT * FROM tasks WHERE id = ?')
      .get(id) as unknown as TaskRow | undefined;
    return row ? mapTask(row) : null;
  }

  listTasks(filter?: { status?: 'todo' | 'done' | 'all' }): TaskItem[] {
    const statusFilter = filter?.status ?? 'all';
    const where =
      statusFilter === 'todo'
        ? "WHERE status = 'todo'"
        : statusFilter === 'done'
          ? "WHERE status = 'done'"
          : '';
    const rows = this.db
      .prepare(
        `SELECT * FROM tasks
         ${where}
         ORDER BY
           CASE WHEN status = 'todo' THEN 0 ELSE 1 END,
           CASE priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,
           CASE WHEN due_date IS NULL THEN 1 ELSE 0 END,
           due_date ASC,
           created_at DESC`
      )
      .all() as unknown as TaskRow[];
    return rows.map(mapTask);
  }

  upsertTask(input: TaskInput): TaskItem {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error('Task title cannot be empty');
    }
    const existing = input.id ? this.getTask(input.id) : null;
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const duration = Math.min(480, Math.max(15, Math.round(input.durationMinutes ?? existing?.durationMinutes ?? 30)));
    const priority: TaskPriority = input.priority ?? existing?.priority ?? 'medium';
    const status: TaskStatus = input.status ?? existing?.status ?? 'todo';

    this.db
      .prepare(
        `INSERT INTO tasks (
           id, title, notes, due_date, priority, status, duration_minutes,
           source_message_id, scheduled_event_id, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title,
           notes = excluded.notes,
           due_date = excluded.due_date,
           priority = excluded.priority,
           status = excluded.status,
           duration_minutes = excluded.duration_minutes,
           source_message_id = COALESCE(excluded.source_message_id, tasks.source_message_id),
           scheduled_event_id = COALESCE(excluded.scheduled_event_id, tasks.scheduled_event_id),
           updated_at = excluded.updated_at`
      )
      .run(
        id,
        cleanTitle,
        input.notes ?? existing?.notes ?? '',
        input.dueDate !== undefined ? input.dueDate : (existing?.dueDate ?? null),
        priority,
        status,
        duration,
        input.sourceMessageId ?? existing?.sourceMessageId ?? null,
        input.scheduledEventId !== undefined ? input.scheduledEventId : (existing?.scheduledEventId ?? null),
        existing?.createdAt ?? now,
        now
      );

    return this.getTask(id)!;
  }

  toggleTaskStatus(taskId: string): TaskItem | null {
    const existing = this.getTask(taskId);
    if (!existing) return null;
    const nextStatus: TaskStatus = existing.status === 'todo' ? 'done' : 'todo';
    this.db
      .prepare('UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, new Date().toISOString(), taskId);
    return this.getTask(taskId);
  }

  linkScheduledEvent(taskId: string, eventId: string | null): TaskItem | null {
    this.db
      .prepare('UPDATE tasks SET scheduled_event_id = ?, updated_at = ? WHERE id = ?')
      .run(eventId, new Date().toISOString(), taskId);
    return this.getTask(taskId);
  }

  deleteTask(taskId: string): void {
    this.db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
  }
}
