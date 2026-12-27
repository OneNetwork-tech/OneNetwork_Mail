import type { DatabaseSync } from 'node:sqlite';

export function sanitizeFtsQuery(raw: string): string {
  const cleaned = raw
    .replace(/[^\p{L}\p{N}@._]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';

  const tokens = cleaned
    .split(' ')
    .map((t) => t.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim())
    .filter((t) => t.length > 0 && /[\p{L}\p{N}]/u.test(t));

  if (tokens.length === 0) return '';

  return tokens.map((token) => `"${token.replace(/"/g, '""')}"*`).join(' AND ');
}

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      provider_type TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      color TEXT NOT NULL,
      avatar_initials TEXT NOT NULL,
      config_json TEXT NOT NULL,
      credential_ref TEXT,
      sync_enabled INTEGER NOT NULL DEFAULT 1,
      last_synced_at TEXT,
      last_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      remote_id TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      unread_count INTEGER NOT NULL DEFAULT 0,
      total_count INTEGER NOT NULL DEFAULT 0,
      sync_cursor TEXT,
      UNIQUE(account_id, remote_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      folder_id TEXT NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      remote_uid TEXT,
      message_id_header TEXT,
      thread_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      from_name TEXT NOT NULL,
      from_email TEXT NOT NULL,
      to_json TEXT NOT NULL,
      cc_json TEXT NOT NULL,
      bcc_json TEXT NOT NULL,
      snippet TEXT NOT NULL,
      body_text TEXT NOT NULL,
      body_html TEXT NOT NULL,
      date TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_starred INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      is_focused INTEGER NOT NULL DEFAULT 1,
      is_archived INTEGER NOT NULL DEFAULT 0,
      is_trashed INTEGER NOT NULL DEFAULT 0,
      is_draft INTEGER NOT NULL DEFAULT 0,
      snoozed_until TEXT,
      woken_at TEXT,
      has_attachments INTEGER NOT NULL DEFAULT 0,
      ics_payload TEXT,
      ics_rsvp_status TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(thread_id);
    CREATE INDEX IF NOT EXISTS idx_messages_account_date ON messages(account_id, date DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_snooze ON messages(snoozed_until) WHERE snoozed_until IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_remote_uid ON messages(account_id, folder_id, remote_uid) WHERE remote_uid IS NOT NULL;

    CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
      subject,
      from_name,
      from_email,
      to_json,
      body_text,
      content='messages',
      content_rowid='rowid'
    );

    CREATE TRIGGER IF NOT EXISTS messages_ai AFTER INSERT ON messages BEGIN
      INSERT INTO messages_fts(rowid, subject, from_name, from_email, to_json, body_text)
      VALUES (new.rowid, new.subject, new.from_name, new.from_email, new.to_json, new.body_text);
    END;

    CREATE TRIGGER IF NOT EXISTS messages_ad AFTER DELETE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, subject, from_name, from_email, to_json, body_text)
      VALUES ('delete', old.rowid, old.subject, old.from_name, old.from_email, old.to_json, old.body_text);
    END;

    CREATE TRIGGER IF NOT EXISTS messages_au AFTER UPDATE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, subject, from_name, from_email, to_json, body_text)
      VALUES ('delete', old.rowid, old.subject, old.from_name, old.from_email, old.to_json, old.body_text);
      INSERT INTO messages_fts(rowid, subject, from_name, from_email, to_json, body_text)
      VALUES (new.rowid, new.subject, new.from_name, new.from_email, new.to_json, new.body_text);
    END;

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL DEFAULT 0,
      local_path TEXT,
      content_id TEXT,
      is_downloaded INTEGER NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_attachments_message ON attachments(message_id);

    CREATE TABLE IF NOT EXISTS calendars (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      remote_id TEXT NOT NULL,
      name TEXT NOT NULL,
      color TEXT NOT NULL,
      is_visible INTEGER NOT NULL DEFAULT 1,
      is_primary INTEGER NOT NULL DEFAULT 0,
      read_only INTEGER NOT NULL DEFAULT 0,
      ctag TEXT,
      UNIQUE(account_id, remote_id)
    );

    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      remote_uid TEXT,
      etag TEXT,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      location TEXT NOT NULL DEFAULT '',
      meeting_url TEXT,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      is_all_day INTEGER NOT NULL DEFAULT 0,
      timezone TEXT NOT NULL DEFAULT 'UTC',
      rrule TEXT,
      status TEXT NOT NULL DEFAULT 'confirmed',
      rsvp_status TEXT NOT NULL DEFAULT 'accepted',
      attendees_json TEXT NOT NULL DEFAULT '[]',
      reminder_minutes INTEGER,
      source_message_id TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_events_window ON events(start_at, end_at);
    CREATE INDEX IF NOT EXISTS idx_events_calendar ON events(calendar_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_events_remote_uid ON events(account_id, calendar_id, remote_uid) WHERE remote_uid IS NOT NULL;

    CREATE VIRTUAL TABLE IF NOT EXISTS events_fts USING fts5(
      title,
      location,
      description,
      attendees_json,
      content='events',
      content_rowid='rowid'
    );

    CREATE TRIGGER IF NOT EXISTS events_ai AFTER INSERT ON events BEGIN
      INSERT INTO events_fts(rowid, title, location, description, attendees_json)
      VALUES (new.rowid, new.title, new.location, new.description, new.attendees_json);
    END;

    CREATE TRIGGER IF NOT EXISTS events_ad AFTER DELETE ON events BEGIN
      INSERT INTO events_fts(events_fts, rowid, title, location, description, attendees_json)
      VALUES ('delete', old.rowid, old.title, old.location, old.description, old.attendees_json);
    END;

    CREATE TRIGGER IF NOT EXISTS events_au AFTER UPDATE ON events BEGIN
      INSERT INTO events_fts(events_fts, rowid, title, location, description, attendees_json)
      VALUES ('delete', old.rowid, old.title, old.location, old.description, old.attendees_json);
      INSERT INTO events_fts(rowid, title, location, description, attendees_json)
      VALUES (new.rowid, new.title, new.location, new.description, new.attendees_json);
    END;

    CREATE TABLE IF NOT EXISTS outbox_mutations (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      entity_type TEXT NOT NULL,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      next_retry_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trusted_senders (
      email TEXT PRIMARY KEY,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS mail_rules (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      match_field TEXT NOT NULL,
      match_value TEXT NOT NULL,
      actions_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scheduled_sends (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      send_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      payload_json TEXT NOT NULL,
      last_error TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_scheduled_sends_due ON scheduled_sends(status, send_at);

    CREATE TABLE IF NOT EXISTS email_signatures (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      html TEXT NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_signatures_account ON email_signatures(account_id);

    CREATE TABLE IF NOT EXISTS email_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      shortcut TEXT NOT NULL UNIQUE,
      subject TEXT NOT NULL DEFAULT '',
      body_html TEXT NOT NULL,
      body_text TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS follow_ups (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      thread_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      subject TEXT NOT NULL,
      recipient_email TEXT NOT NULL,
      remind_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_follow_ups_status_remind ON follow_ups(status, remind_at);
    CREATE INDEX IF NOT EXISTS idx_follow_ups_thread ON follow_ups(thread_id);

    CREATE TABLE IF NOT EXISTS labels (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      color TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS thread_labels (
      thread_id TEXT NOT NULL,
      label_id TEXT NOT NULL REFERENCES labels(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (thread_id, label_id)
    );

    CREATE INDEX IF NOT EXISTS idx_thread_labels_label ON thread_labels(label_id);

    CREATE TABLE IF NOT EXISTS contacts (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      company TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      is_vip INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      due_date TEXT,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'todo',
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      source_message_id TEXT,
      scheduled_event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status_due ON tasks(status, due_date);

    CREATE TABLE IF NOT EXISTS busy_mirror_rules (
      id TEXT PRIMARY KEY,
      source_calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      target_calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'Busy',
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      UNIQUE(source_calendar_id, target_calendar_id)
    );

    CREATE TABLE IF NOT EXISTS out_of_office_configs (
      account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
      enabled INTEGER NOT NULL DEFAULT 0,
      session_id TEXT NOT NULL,
      enabled_at TEXT NOT NULL,
      start_at TEXT NOT NULL,
      end_at TEXT NOT NULL,
      subject TEXT NOT NULL DEFAULT 'Out of Office',
      body_text TEXT NOT NULL DEFAULT '',
      internal_only INTEGER NOT NULL DEFAULT 0,
      remote_synced_at TEXT,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ooo_sent_log (
      account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      sender_email TEXT NOT NULL,
      window_key TEXT NOT NULL,
      sent_at TEXT NOT NULL,
      PRIMARY KEY (account_id, sender_email, window_key)
    );
  `);

  const ensureColumn = (table: string, col: string, definition: string): void => {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
    if (!cols.some((c) => c.name === col)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${definition}`);
    }
  };

  ensureColumn('messages', 'woken_at', 'TEXT');
  ensureColumn('messages', 'list_unsubscribe_url', 'TEXT');
  ensureColumn('messages', 'list_unsubscribe_post', 'INTEGER NOT NULL DEFAULT 0');
  ensureColumn('attachments', 'remote_part_id', 'TEXT');
  ensureColumn('events', 'exdates_json', "TEXT NOT NULL DEFAULT '[]'");
  ensureColumn('events', 'parent_event_id', 'TEXT');
  ensureColumn('events', 'recurrence_id', 'TEXT');
  ensureColumn('events', 'mirror_rule_id', 'TEXT');
  ensureColumn('events', 'mirror_source_event_id', 'TEXT');
  ensureColumn('accounts', 'sync_delta_json', "TEXT NOT NULL DEFAULT '{}'");
  ensureColumn('mail_rules', 'match_mode', "TEXT NOT NULL DEFAULT 'all'");
  ensureColumn('mail_rules', 'conditions_json', 'TEXT');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_events_mirror_rule ON events(mirror_rule_id);
    CREATE INDEX IF NOT EXISTS idx_events_mirror_source ON events(mirror_source_event_id);
  `);
}
