import { randomUUID } from 'crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type {
  Attachment,
  EmailAddress,
  FollowUpStatus,
  Label,
  Message,
  PersonSummary,
  RsvpStatus,
  SaveDraftInput,
  SenderSummary,
  ThreadListQuery,
  ThreadSummary
} from '../../shared/types';
import type { MessageFlagPatch } from '../../shared/ipc';
import { withTransaction } from './database';
import { sanitizeFtsQuery } from './migrations';
import { parseNaturalSearchQuery } from '../../shared/nlParser';

interface MessageRow {
  id: string;
  account_id: string;
  folder_id: string;
  remote_uid: string | null;
  message_id_header: string | null;
  thread_id: string;
  subject: string;
  from_name: string;
  from_email: string;
  to_json: string;
  cc_json: string;
  bcc_json: string;
  snippet: string;
  body_text: string;
  body_html: string;
  date: string;
  is_read: number;
  is_starred: number;
  is_pinned: number;
  is_focused: number;
  is_archived: number;
  is_trashed: number;
  is_draft: number;
  snoozed_until: string | null;
  woken_at: string | null;
  has_attachments: number;
  ics_payload: string | null;
  ics_rsvp_status: string | null;
  list_unsubscribe_url: string | null;
  list_unsubscribe_post: number;
  created_at: string;
}

interface AttachmentRow {
  id: string;
  message_id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  local_path: string | null;
  content_id: string | null;
  remote_part_id: string | null;
  is_downloaded: number;
}

function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    accountId: row.account_id,
    folderId: row.folder_id,
    remoteUid: row.remote_uid,
    messageIdHeader: row.message_id_header,
    threadId: row.thread_id,
    subject: row.subject,
    fromName: row.from_name,
    fromEmail: row.from_email,
    to: JSON.parse(row.to_json) as EmailAddress[],
    cc: JSON.parse(row.cc_json) as EmailAddress[],
    bcc: JSON.parse(row.bcc_json) as EmailAddress[],
    snippet: row.snippet,
    bodyText: row.body_text,
    bodyHtml: row.body_html,
    date: row.date,
    isRead: row.is_read === 1,
    isStarred: row.is_starred === 1,
    isPinned: row.is_pinned === 1,
    isFocused: row.is_focused === 1,
    isArchived: row.is_archived === 1,
    isTrashed: row.is_trashed === 1,
    isDraft: row.is_draft === 1,
    snoozedUntil: row.snoozed_until,
    hasAttachments: row.has_attachments === 1,
    icsPayload: row.ics_payload,
    icsRsvpStatus: row.ics_rsvp_status as RsvpStatus | null,
    listUnsubscribeUrl: row.list_unsubscribe_url ?? null,
    listUnsubscribePost: row.list_unsubscribe_post === 1,
    createdAt: row.created_at
  };
}

function mapAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    messageId: row.message_id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    localPath: row.local_path,
    contentId: row.content_id,
    remotePartId: row.remote_part_id ?? null,
    isDownloaded: row.is_downloaded === 1
  };
}

export class MessagesRepo {
  constructor(private readonly db: DatabaseSync) {}

  getDb(): DatabaseSync {
    return this.db;
  }

  upsertMessage(msg: Message): Message {
    this.db
      .prepare(
        `INSERT INTO messages (
          id, account_id, folder_id, remote_uid, message_id_header, thread_id,
          subject, from_name, from_email, to_json, cc_json, bcc_json,
          snippet, body_text, body_html, date,
          is_read, is_starred, is_pinned, is_focused, is_archived, is_trashed, is_draft,
          snoozed_until, has_attachments, ics_payload, ics_rsvp_status, list_unsubscribe_url, list_unsubscribe_post, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          folder_id = excluded.folder_id,
          subject = excluded.subject,
          snippet = excluded.snippet,
          body_text = excluded.body_text,
          body_html = excluded.body_html,
          is_read = excluded.is_read,
          is_starred = excluded.is_starred,
          is_pinned = excluded.is_pinned,
          is_focused = excluded.is_focused,
          is_archived = excluded.is_archived,
          is_trashed = excluded.is_trashed,
          is_draft = excluded.is_draft,
          snoozed_until = excluded.snoozed_until,
          has_attachments = excluded.has_attachments,
          ics_payload = COALESCE(excluded.ics_payload, messages.ics_payload),
          ics_rsvp_status = COALESCE(excluded.ics_rsvp_status, messages.ics_rsvp_status),
          list_unsubscribe_url = COALESCE(excluded.list_unsubscribe_url, messages.list_unsubscribe_url),
          list_unsubscribe_post = MAX(excluded.list_unsubscribe_post, messages.list_unsubscribe_post)`
      )
      .run(
        msg.id,
        msg.accountId,
        msg.folderId,
        msg.remoteUid,
        msg.messageIdHeader,
        msg.threadId,
        msg.subject,
        msg.fromName,
        msg.fromEmail,
        JSON.stringify(msg.to),
        JSON.stringify(msg.cc),
        JSON.stringify(msg.bcc),
        msg.snippet,
        msg.bodyText,
        msg.bodyHtml,
        msg.date,
        msg.isRead ? 1 : 0,
        msg.isStarred ? 1 : 0,
        msg.isPinned ? 1 : 0,
        msg.isFocused ? 1 : 0,
        msg.isArchived ? 1 : 0,
        msg.isTrashed ? 1 : 0,
        msg.isDraft ? 1 : 0,
        msg.snoozedUntil,
        msg.hasAttachments ? 1 : 0,
        msg.icsPayload,
        msg.icsRsvpStatus,
        msg.listUnsubscribeUrl ?? null,
        msg.listUnsubscribePost ? 1 : 0,
        msg.createdAt
      );

    return this.getMessage(msg.id)!;
  }

  getMessage(id: string): Message | null {
    const row = this.db
      .prepare('SELECT * FROM messages WHERE id = ?')
      .get(id) as unknown as MessageRow | undefined;
    return row ? mapMessage(row) : null;
  }

  getMessageByRemoteUid(accountId: string, folderId: string, remoteUid: string): Message | null {
    const row = this.db
      .prepare('SELECT * FROM messages WHERE account_id = ? AND folder_id = ? AND remote_uid = ?')
      .get(accountId, folderId, remoteUid) as unknown as MessageRow | undefined;
    return row ? mapMessage(row) : null;
  }

  getThreadMessages(threadId: string): Message[] {
    const rows = this.db
      .prepare('SELECT * FROM messages WHERE thread_id = ? ORDER BY date ASC')
      .all(threadId) as unknown as MessageRow[];
    return rows.map(mapMessage);
  }

  private summarizeMessagesToThreads(rows: Array<MessageRow & { account_color: string; account_email: string }>): ThreadSummary[] {
    const grouped = new Map<string, Array<MessageRow & { account_color: string; account_email: string }>>();
    for (const row of rows) {
      const list = grouped.get(row.thread_id) ?? [];
      list.push(row);
      grouped.set(row.thread_id, list);
    }

    const threadIds = Array.from(grouped.keys());
    const labelsByThread = new Map<string, Label[]>();
    const followUpByThread = new Map<
      string,
      { id: string; status: FollowUpStatus; remindAt: string }
    >();
    const vipEmails = new Set<string>();

    if (threadIds.length > 0) {
      const placeholders = threadIds.map(() => '?').join(', ');
      const labelRows = this.db
        .prepare(
          `SELECT tl.thread_id, l.id, l.name, l.color, l.created_at
           FROM thread_labels tl
           JOIN labels l ON l.id = tl.label_id
           WHERE tl.thread_id IN (${placeholders})
           ORDER BY l.name ASC`
        )
        .all(...threadIds) as unknown as Array<{
        thread_id: string;
        id: string;
        name: string;
        color: string;
        created_at: string;
      }>;
      for (const lr of labelRows) {
        const list = labelsByThread.get(lr.thread_id) ?? [];
        list.push({ id: lr.id, name: lr.name, color: lr.color, createdAt: lr.created_at });
        labelsByThread.set(lr.thread_id, list);
      }

      const fuRows = this.db
        .prepare(
          `SELECT id, thread_id, status, remind_at
           FROM follow_ups
           WHERE thread_id IN (${placeholders}) AND status IN ('pending', 'due')
           ORDER BY CASE WHEN status = 'due' THEN 0 ELSE 1 END, remind_at ASC`
        )
        .all(...threadIds) as unknown as Array<{
        id: string;
        thread_id: string;
        status: string;
        remind_at: string;
      }>;
      for (const fu of fuRows) {
        if (!followUpByThread.has(fu.thread_id)) {
          followUpByThread.set(fu.thread_id, {
            id: fu.id,
            status: fu.status as FollowUpStatus,
            remindAt: fu.remind_at
          });
        }
      }

      const vRows = this.db
        .prepare('SELECT email FROM contacts WHERE is_vip = 1')
        .all() as unknown as Array<{ email: string }>;
      for (const vr of vRows) {
        vipEmails.add(vr.email.toLowerCase());
      }
    }

    const summaries: Array<ThreadSummary & { _sortKey: string }> = [];
    for (const [threadId, msgs] of grouped.entries()) {
      msgs.sort((a, b) => a.date.localeCompare(b.date));
      const latest = msgs[msgs.length - 1];
      const fu = followUpByThread.get(threadId) ?? null;
      const sortKey = msgs.reduce(
        (max, m) => {
          const candidate = m.woken_at && m.woken_at > m.date ? m.woken_at : m.date;
          return candidate > max ? candidate : max;
        },
        fu && fu.status === 'due' && fu.remindAt > latest.date ? fu.remindAt : latest.date
      );
      const seenEmails = new Set<string>();
      const participants: EmailAddress[] = [];
      let isVip = false;
      const selfEmail = latest.account_email.toLowerCase();
      for (const m of msgs) {
        const key = m.from_email.toLowerCase();
        if (key && key !== selfEmail && vipEmails.has(key)) {
          isVip = true;
        }
        if (!seenEmails.has(key)) {
          seenEmails.add(key);
          participants.push({ name: m.from_name, email: m.from_email });
        }
      }

      summaries.push({
        threadId,
        accountId: latest.account_id,
        accountColor: latest.account_color,
        accountEmail: latest.account_email,
        subject: latest.subject,
        snippet: latest.snippet,
        latestDate: latest.date,
        participants,
        messageCount: msgs.length,
        unreadCount: msgs.filter((m) => m.is_read === 0).length,
        isStarred: msgs.some((m) => m.is_starred === 1),
        isPinned: msgs.some((m) => m.is_pinned === 1),
        isFocused: latest.is_focused === 1,
        isArchived: msgs.every((m) => m.is_archived === 1),
        isTrashed: msgs.every((m) => m.is_trashed === 1),
        isDraft: msgs.some((m) => m.is_draft === 1),
        snoozedUntil: latest.snoozed_until,
        hasAttachments: msgs.some((m) => m.has_attachments === 1),
        hasInvite: msgs.some((m) => Boolean(m.ics_payload)),
        latestMessageId: latest.id,
        labels: labelsByThread.get(threadId) ?? [],
        isVip,
        followUpId: fu?.id ?? null,
        followUpStatus: fu?.status ?? null,
        followUpRemindAt: fu?.remindAt ?? null,
        _sortKey: sortKey
      });
    }

    summaries.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const aDue = a.followUpStatus === 'due';
      const bDue = b.followUpStatus === 'due';
      if (aDue !== bDue) return aDue ? -1 : 1;
      return b._sortKey.localeCompare(a._sortKey);
    });
    return summaries.map(({ _sortKey: _ignored, ...rest }) => rest);
  }

  listThreads(query: ThreadListQuery): ThreadSummary[] {
    const conditions: string[] = [];
    const params: SQLInputValue[] = [];

    switch (query.smartView) {
      case 'unified_inbox':
        conditions.push(
          `((f.role = 'inbox' AND m.is_archived = 0 AND m.is_trashed = 0 AND m.is_draft = 0 AND m.snoozed_until IS NULL)
            OR (m.is_trashed = 0 AND m.is_draft = 0 AND EXISTS (
              SELECT 1 FROM follow_ups fu WHERE fu.thread_id = m.thread_id AND fu.status = 'due'
            )))`
        );
        break;
      case 'pinned':
        conditions.push('m.is_pinned = 1 AND m.is_trashed = 0');
        break;
      case 'snoozed':
        conditions.push('m.snoozed_until IS NOT NULL AND m.is_trashed = 0');
        break;
      case 'follow_ups':
        conditions.push(
          `m.is_trashed = 0 AND EXISTS (
            SELECT 1 FROM follow_ups fu WHERE fu.thread_id = m.thread_id AND fu.status IN ('pending', 'due')
          )`
        );
        break;
      case 'scheduled':
        return [];
      case 'sent':
        conditions.push("f.role = 'sent' AND m.is_trashed = 0");
        break;
      case 'drafts':
        conditions.push('m.is_draft = 1 AND m.is_trashed = 0');
        break;
      case 'archive':
        conditions.push('m.is_archived = 1 AND m.is_trashed = 0');
        break;
      case 'trash':
        conditions.push('m.is_trashed = 1');
        break;
      case 'folder':
        if (query.folderId) {
          conditions.push('m.folder_id = ?');
          params.push(query.folderId);
        }
        break;
      case 'label':
        if (!query.labelId) return [];
        conditions.push(
          'm.is_trashed = 0 AND EXISTS (SELECT 1 FROM thread_labels tl WHERE tl.thread_id = m.thread_id AND tl.label_id = ?)'
        );
        params.push(query.labelId);
        break;
    }

    if (query.accountIds && query.accountIds.length > 0) {
      const placeholders = query.accountIds.map(() => '?').join(', ');
      conditions.push(`m.account_id IN (${placeholders})`);
      params.push(...query.accountIds);
    }

    if (query.filterMode === 'focused') {
      conditions.push('m.is_focused = 1');
    } else if (query.filterMode === 'other') {
      conditions.push('m.is_focused = 0');
    } else if (query.filterMode === 'unread') {
      conditions.push('m.is_read = 0');
    } else if (query.filterMode === 'attachments') {
      conditions.push('m.has_attachments = 1');
    }

    if (query.search && query.search.trim().length > 0) {
      const fts = sanitizeFtsQuery(query.search);
      if (!fts) return [];
      conditions.push('m.rowid IN (SELECT rowid FROM messages_fts WHERE messages_fts MATCH ?)');
      params.push(fts);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sql = `
      SELECT m.*, a.color AS account_color, a.email AS account_email
      FROM messages m
      JOIN accounts a ON a.id = m.account_id
      JOIN folders f ON f.id = m.folder_id
      ${whereClause}
      ORDER BY m.date DESC
    `;

    const rows = this.db.prepare(sql).all(...params) as unknown as Array<
      MessageRow & { account_color: string; account_email: string }
    >;

    const threads = this.summarizeMessagesToThreads(rows);
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 200;
    return threads.slice(offset, offset + limit);
  }

  searchMessages(
    rawQuery: string,
    filters?: { accountIds?: string[]; limit?: number; now?: Date }
  ): ThreadSummary[] {
    const parsed = parseNaturalSearchQuery(rawQuery, filters?.now);
    const fts = parsed.freeText ? sanitizeFtsQuery(parsed.freeText) : '';
    const hasStructuredFilters = Boolean(
      parsed.fromFilter ||
        parsed.toFilter ||
        parsed.labelName ||
        parsed.hasAttachment ||
        parsed.isUnread ||
        parsed.isStarred ||
        parsed.isVip ||
        parsed.dateFromIso ||
        parsed.dateToIso
    );

    if (!fts && !hasStructuredFilters) return [];

    const conditions = ['m.is_trashed = 0'];
    const params: SQLInputValue[] = [];

    if (fts) {
      conditions.push('m.rowid IN (SELECT rowid FROM messages_fts WHERE messages_fts MATCH ?)');
      params.push(fts);
    }
    if (parsed.fromFilter) {
      const like = `%${parsed.fromFilter.toLowerCase()}%`;
      conditions.push('(LOWER(m.from_email) LIKE ? OR LOWER(m.from_name) LIKE ?)');
      params.push(like, like);
    }
    if (parsed.toFilter) {
      const like = `%${parsed.toFilter.toLowerCase()}%`;
      conditions.push('LOWER(m.to_json) LIKE ?');
      params.push(like);
    }
    if (parsed.hasAttachment) {
      conditions.push('m.has_attachments = 1');
    }
    if (parsed.isUnread) {
      conditions.push('m.is_read = 0');
    }
    if (parsed.isStarred) {
      conditions.push('m.is_starred = 1');
    }
    if (parsed.isVip) {
      conditions.push(
        'EXISTS (SELECT 1 FROM contacts c WHERE LOWER(c.email) = LOWER(m.from_email) AND c.is_vip = 1)'
      );
    }
    if (parsed.labelName) {
      const like = `%${parsed.labelName.toLowerCase()}%`;
      conditions.push(
        `EXISTS (
          SELECT 1 FROM thread_labels tl
          JOIN labels l ON l.id = tl.label_id
          WHERE tl.thread_id = m.thread_id AND LOWER(l.name) LIKE ?
        )`
      );
      params.push(like);
    }
    if (parsed.dateFromIso) {
      conditions.push('m.date >= ?');
      params.push(parsed.dateFromIso);
    }
    if (parsed.dateToIso) {
      conditions.push('m.date <= ?');
      params.push(parsed.dateToIso);
    }

    if (filters?.accountIds && filters.accountIds.length > 0) {
      const placeholders = filters.accountIds.map(() => '?').join(', ');
      conditions.push(`m.account_id IN (${placeholders})`);
      params.push(...filters.accountIds);
    }

    const rows = this.db
      .prepare(
        `SELECT m.*, a.color AS account_color, a.email AS account_email
         FROM messages m
         JOIN accounts a ON a.id = m.account_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY m.date DESC
         LIMIT ?`
      )
      .all(...params, filters?.limit ?? 50) as unknown as Array<
      MessageRow & { account_color: string; account_email: string }
    >;

    return this.summarizeMessagesToThreads(rows);
  }

  updateThreadFlags(threadId: string, patch: MessageFlagPatch): void {
    const sets: string[] = [];
    const params: SQLInputValue[] = [];

    if (patch.isRead !== undefined) {
      sets.push('is_read = ?');
      params.push(patch.isRead ? 1 : 0);
    }
    if (patch.isStarred !== undefined) {
      sets.push('is_starred = ?');
      params.push(patch.isStarred ? 1 : 0);
    }
    if (patch.isPinned !== undefined) {
      sets.push('is_pinned = ?');
      params.push(patch.isPinned ? 1 : 0);
    }
    if (patch.isFocused !== undefined) {
      sets.push('is_focused = ?');
      params.push(patch.isFocused ? 1 : 0);
    }
    if (patch.isArchived !== undefined) {
      sets.push('is_archived = ?');
      params.push(patch.isArchived ? 1 : 0);
    }
    if (patch.isTrashed !== undefined) {
      sets.push('is_trashed = ?');
      params.push(patch.isTrashed ? 1 : 0);
    }

    if (sets.length === 0) return;
    params.push(threadId);
    this.db.prepare(`UPDATE messages SET ${sets.join(', ')} WHERE thread_id = ?`).run(...params);
  }

  bulkUpdateThreadFlags(
    threadIds: string[],
    patch: MessageFlagPatch
  ): Array<{ threadId: string; accountId: string }> {
    const uniqueIds = Array.from(new Set(threadIds.filter(Boolean)));
    if (uniqueIds.length === 0) return [];
    return withTransaction(this.db, () => {
      const affected: Array<{ threadId: string; accountId: string }> = [];
      for (const tid of uniqueIds) {
        const row = this.db
          .prepare('SELECT account_id FROM messages WHERE thread_id = ? LIMIT 1')
          .get(tid) as unknown as { account_id: string } | undefined;
        if (!row) continue;
        this.updateThreadFlags(tid, patch);
        affected.push({ threadId: tid, accountId: row.account_id });
      }
      return affected;
    });
  }

  updateMessageRsvp(messageId: string, status: RsvpStatus): void {
    this.db
      .prepare('UPDATE messages SET ics_rsvp_status = ? WHERE id = ?')
      .run(status, messageId);
  }

  snoozeThread(threadId: string, untilIso: string | null): void {
    this.db
      .prepare('UPDATE messages SET snoozed_until = ?, is_archived = 0 WHERE thread_id = ?')
      .run(untilIso, threadId);
  }

  wakeDueSnoozes(nowIso: string): string[] {
    const due = this.db
      .prepare(
        'SELECT DISTINCT thread_id FROM messages WHERE snoozed_until IS NOT NULL AND snoozed_until <= ?'
      )
      .all(nowIso) as unknown as Array<{ thread_id: string }>;

    if (due.length === 0) return [];

    this.db
      .prepare(
        'UPDATE messages SET snoozed_until = NULL, is_read = 0, woken_at = ? WHERE snoozed_until IS NOT NULL AND snoozed_until <= ?'
      )
      .run(nowIso, nowIso);

    return due.map((d) => d.thread_id);
  }

  saveDraft(input: SaveDraftInput, draftsFolderId: string, accountEmail: string, accountName: string): string {
    const draftId = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const snippet = input.bodyText.replace(/\s+/g, ' ').trim().slice(0, 140);

    this.upsertMessage({
      id: draftId,
      accountId: input.accountId,
      folderId: draftsFolderId,
      remoteUid: null,
      messageIdHeader: null,
      threadId: input.threadId ?? `draft-${draftId}`,
      subject: input.subject || '(No Subject)',
      fromName: accountName,
      fromEmail: accountEmail,
      to: input.to,
      cc: input.cc ?? [],
      bcc: input.bcc ?? [],
      snippet,
      bodyText: input.bodyText,
      bodyHtml: input.bodyHtml,
      date: now,
      isRead: true,
      isStarred: false,
      isPinned: false,
      isFocused: true,
      isArchived: false,
      isTrashed: false,
      isDraft: true,
      snoozedUntil: null,
      hasAttachments: false,
      icsPayload: null,
      icsRsvpStatus: null,
      createdAt: now
    });

    return draftId;
  }

  deleteDraft(draftId: string): void {
    this.db.prepare('DELETE FROM messages WHERE id = ? AND is_draft = 1').run(draftId);
  }

  upsertAttachment(att: Attachment): void {
    this.db
      .prepare(
        `INSERT INTO attachments (id, message_id, filename, mime_type, size_bytes, local_path, content_id, remote_part_id, is_downloaded)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           local_path = COALESCE(excluded.local_path, attachments.local_path),
           remote_part_id = COALESCE(excluded.remote_part_id, attachments.remote_part_id),
           is_downloaded = excluded.is_downloaded`
      )
      .run(
        att.id,
        att.messageId,
        att.filename,
        att.mimeType,
        att.sizeBytes,
        att.localPath,
        att.contentId,
        att.remotePartId ?? null,
        att.isDownloaded ? 1 : 0
      );
  }

  listMessagesForAttendees(attendeeEmails: string[], limit = 12): Message[] {
    const normalized = attendeeEmails.map((e) => e.trim().toLowerCase()).filter(Boolean);
    if (normalized.length === 0) return [];
    const placeholders = normalized.map(() => '?').join(', ');
    const rows = this.db
      .prepare(
        `SELECT * FROM messages
         WHERE is_trashed = 0 AND LOWER(from_email) IN (${placeholders})
         ORDER BY date DESC
         LIMIT ?`
      )
      .all(...normalized, limit) as unknown as MessageRow[];
    return rows.map(mapMessage);
  }

  listRecentInboxMessages(limit = 300, accountId?: string): Message[] {
    const rows = accountId
      ? (this.db
          .prepare(
            `SELECT m.* FROM messages m
             JOIN folders f ON f.id = m.folder_id
             WHERE f.role = 'inbox' AND m.is_trashed = 0 AND m.is_draft = 0 AND m.account_id = ?
             ORDER BY m.date DESC
             LIMIT ?`
          )
          .all(accountId, limit) as unknown as MessageRow[])
      : (this.db
          .prepare(
            `SELECT m.* FROM messages m
             JOIN folders f ON f.id = m.folder_id
             WHERE f.role = 'inbox' AND m.is_trashed = 0 AND m.is_draft = 0
             ORDER BY m.date DESC
             LIMIT ?`
          )
          .all(limit) as unknown as MessageRow[]);
    return rows.map(mapMessage);
  }

  listAttachments(messageId: string): Attachment[] {
    const rows = this.db
      .prepare('SELECT * FROM attachments WHERE message_id = ? ORDER BY filename ASC')
      .all(messageId) as unknown as AttachmentRow[];
    return rows.map(mapAttachment);
  }

  getAttachment(attachmentId: string): Attachment | null {
    const row = this.db
      .prepare('SELECT * FROM attachments WHERE id = ?')
      .get(attachmentId) as unknown as AttachmentRow | undefined;
    return row ? mapAttachment(row) : null;
  }

  markAttachmentDownloaded(attachmentId: string, localPath: string): Attachment | null {
    this.db
      .prepare('UPDATE attachments SET local_path = ?, is_downloaded = 1 WHERE id = ?')
      .run(localPath, attachmentId);
    return this.getAttachment(attachmentId);
  }

  isSenderTrusted(email: string): boolean {
    const row = this.db
      .prepare('SELECT email FROM trusted_senders WHERE LOWER(email) = LOWER(?)')
      .get(email.trim());
    return Boolean(row);
  }

  setSenderTrusted(email: string, trusted: boolean): void {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return;
    if (trusted) {
      this.db
        .prepare('INSERT OR IGNORE INTO trusted_senders (email, created_at) VALUES (?, ?)')
        .run(normalized, new Date().toISOString());
    } else {
      this.db.prepare('DELETE FROM trusted_senders WHERE email = ?').run(normalized);
    }
  }

  listDerivedSenders(query?: string): SenderSummary[] {
    const filter = query?.trim().toLowerCase() ?? '';
    const rows = this.db
      .prepare(
        `SELECT
          LOWER(m.from_email) AS email,
          MAX(m.from_name) AS name,
          COUNT(*) AS message_count,
          MAX(m.date) AS last_interaction_at,
          GROUP_CONCAT(DISTINCT m.account_id) AS account_ids,
          CASE WHEN ts.email IS NOT NULL THEN 1 ELSE 0 END AS is_trusted
         FROM messages m
         LEFT JOIN trusted_senders ts ON ts.email = LOWER(m.from_email)
         WHERE m.is_trashed = 0 AND m.from_email != ''
         GROUP BY LOWER(m.from_email)
         ORDER BY last_interaction_at DESC`
      )
      .all() as unknown as Array<{
      email: string;
      name: string;
      message_count: number;
      last_interaction_at: string;
      account_ids: string;
      is_trusted: number;
    }>;

    return rows
      .filter(
        (r) =>
          !filter || r.email.includes(filter) || (r.name ?? '').toLowerCase().includes(filter)
      )
      .map((r) => ({
        email: r.email,
        name: r.name || r.email,
        messageCount: r.message_count,
        lastInteractionAt: r.last_interaction_at,
        accountIds: r.account_ids ? r.account_ids.split(',') : [],
        isTrusted: r.is_trusted === 1
      }));
  }

  listPeople(query?: string): PersonSummary[] {
    const filter = query?.trim().toLowerCase() ?? '';
    const senders = this.listDerivedSenders();
    const byEmail = new Map<string, PersonSummary>();

    for (const s of senders) {
      byEmail.set(s.email.toLowerCase(), {
        ...s,
        contactId: null,
        company: '',
        phone: '',
        notes: '',
        isVip: false
      });
    }

    const contacts = this.db
      .prepare('SELECT * FROM contacts')
      .all() as unknown as Array<{
      id: string;
      email: string;
      name: string;
      company: string;
      phone: string;
      notes: string;
      is_vip: number;
      updated_at: string;
    }>;

    const trustedSet = new Set(
      (
        this.db.prepare('SELECT email FROM trusted_senders').all() as unknown as Array<{
          email: string;
        }>
      ).map((r) => r.email.toLowerCase())
    );

    for (const c of contacts) {
      const key = c.email.toLowerCase();
      const existing = byEmail.get(key);
      if (existing) {
        byEmail.set(key, {
          ...existing,
          contactId: c.id,
          name: c.name || existing.name,
          company: c.company,
          phone: c.phone,
          notes: c.notes,
          isVip: c.is_vip === 1
        });
      } else {
        byEmail.set(key, {
          email: key,
          name: c.name || key,
          messageCount: 0,
          lastInteractionAt: c.updated_at,
          accountIds: [],
          isTrusted: trustedSet.has(key),
          contactId: c.id,
          company: c.company,
          phone: c.phone,
          notes: c.notes,
          isVip: c.is_vip === 1
        });
      }
    }

    return Array.from(byEmail.values())
      .filter(
        (p) =>
          !filter ||
          p.email.includes(filter) ||
          p.name.toLowerCase().includes(filter) ||
          p.company.toLowerCase().includes(filter) ||
          p.notes.toLowerCase().includes(filter)
      )
      .sort((a, b) => {
        if (a.isVip !== b.isVip) return a.isVip ? -1 : 1;
        return b.lastInteractionAt.localeCompare(a.lastInteractionAt);
      });
  }
}
