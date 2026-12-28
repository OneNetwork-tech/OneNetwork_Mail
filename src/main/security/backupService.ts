import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { BackupRestoreResult } from '../../shared/types';
import { withTransaction } from '../db/database';
import { ALLOWED_RESTORE_SETTING_KEYS } from '../db/settingsRepo';

const BACKUP_FORMAT = 'onenetwork-backup-v2';
const SUPPORTED_BACKUP_FORMATS = new Set(['onenetwork-backup-v2', 'meridian-backup-v2']);
const EXCLUDED_SETTING_KEYS = new Set([
  'googleClientSecretRef',
  'aiApiKeyRef',
  'appLockPinHash',
  'appLockFailedAttempts',
  'appLockLockedUntilMs',
  'companionTokenRef'
]);

interface BackupPayload {
  format: string;
  exportedAt: string;
  settings: Array<{ key: string; value_json: string }>;
  labels: Array<Record<string, SQLInputValue>>;
  thread_labels: Array<Record<string, SQLInputValue>>;
  contacts: Array<Record<string, SQLInputValue>>;
  signatures: Array<Record<string, SQLInputValue>>;
  templates: Array<Record<string, SQLInputValue>>;
  mail_rules: Array<Record<string, SQLInputValue>>;
  tasks: Array<Record<string, SQLInputValue>>;
  busy_mirror_rules: Array<Record<string, SQLInputValue>>;
  out_of_office_configs: Array<Record<string, SQLInputValue>>;
  trusted_senders: Array<Record<string, SQLInputValue>>;
}

interface EncryptedEnvelope {
  format: string;
  kdf: 'scrypt';
  cipher: 'aes-256-gcm';
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

export function createEncryptedBackup(db: DatabaseSync, password: string): string {
  const cleanPass = password.trim();
  if (cleanPass.length < 6) {
    throw new Error('Backup password must be at least 6 characters');
  }

  const allSettings = db
    .prepare('SELECT key, value_json FROM settings')
    .all() as unknown as Array<{ key: string; value_json: string }>;
  const safeSettings = allSettings.filter((row) => !EXCLUDED_SETTING_KEYS.has(row.key));

  const queryAll = (sql: string): Array<Record<string, SQLInputValue>> =>
    db.prepare(sql).all() as unknown as Array<Record<string, SQLInputValue>>;

  const payload: BackupPayload = {
    format: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    labels: queryAll('SELECT * FROM labels'),
    thread_labels: queryAll('SELECT * FROM thread_labels'),
    contacts: queryAll('SELECT * FROM contacts'),
    signatures: queryAll('SELECT * FROM email_signatures'),
    templates: queryAll('SELECT * FROM email_templates'),
    mail_rules: queryAll('SELECT * FROM mail_rules'),
    tasks: queryAll('SELECT * FROM tasks'),
    busy_mirror_rules: queryAll('SELECT * FROM busy_mirror_rules'),
    out_of_office_configs: queryAll('SELECT * FROM out_of_office_configs'),
    trusted_senders: queryAll('SELECT * FROM trusted_senders')
  };

  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = scryptSync(cleanPass, salt, 32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const envelope: EncryptedEnvelope = {
    format: BACKUP_FORMAT,
    kdf: 'scrypt',
    cipher: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64')
  };

  return JSON.stringify(envelope, null, 2);
}

export function restoreEncryptedBackup(
  db: DatabaseSync,
  envelopeJson: string,
  password: string
): BackupRestoreResult {
  const cleanPass = password.trim();
  if (!cleanPass) {
    throw new Error('Backup password is required');
  }

  let env: EncryptedEnvelope;
  try {
    env = JSON.parse(envelopeJson) as EncryptedEnvelope;
  } catch {
    throw new Error('Invalid backup file format');
  }

  if (
    !SUPPORTED_BACKUP_FORMATS.has(env.format) ||
    env.cipher !== 'aes-256-gcm' ||
    !env.salt ||
    !env.iv ||
    !env.authTag ||
    !env.ciphertext
  ) {
    throw new Error('Unsupported or corrupted OneNetwork Mail backup file');
  }

  let payload: BackupPayload;
  try {
    const salt = Buffer.from(env.salt, 'base64');
    const iv = Buffer.from(env.iv, 'base64');
    const authTag = Buffer.from(env.authTag, 'base64');
    const ciphertext = Buffer.from(env.ciphertext, 'base64');
    const key = scryptSync(cleanPass, salt, 32);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    payload = JSON.parse(decrypted) as BackupPayload;
  } catch {
    throw new Error('Incorrect backup password or corrupted backup data (decrypt failed)');
  }

  if (!SUPPORTED_BACKUP_FORMATS.has(payload.format)) {
    throw new Error('Backup payload version mismatch');
  }

  const existingAccounts = new Set(
    (db.prepare('SELECT id FROM accounts').all() as unknown as Array<{ id: string }>).map((r) => r.id)
  );
  const existingCalendars = new Set(
    (db.prepare('SELECT id FROM calendars').all() as unknown as Array<{ id: string }>).map((r) => r.id)
  );
  const existingEvents = new Set(
    (db.prepare('SELECT id FROM events').all() as unknown as Array<{ id: string }>).map((r) => r.id)
  );

  const restoredCounts: BackupRestoreResult['restoredCounts'] = {
    settings: 0,
    labels: 0,
    contacts: 0,
    signatures: 0,
    templates: 0,
    rules: 0,
    tasks: 0,
    mirrorRules: 0,
    oooConfigs: 0,
    trustedSenders: 0
  };

  withTransaction(db, () => {
    for (const row of payload.settings ?? []) {
      if (
        !row.key ||
        EXCLUDED_SETTING_KEYS.has(row.key) ||
        !ALLOWED_RESTORE_SETTING_KEYS.has(row.key)
      ) {
        continue;
      }
      try {
        JSON.parse(row.value_json);
      } catch {
        continue;
      }
      db.prepare(
        `INSERT INTO settings (key, value_json) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`
      ).run(row.key, row.value_json);
      restoredCounts.settings += 1;
    }

    const labelIdMap = new Map<string, string>();
    const existingLabels = db
      .prepare('SELECT id, name FROM labels')
      .all() as unknown as Array<{ id: string; name: string }>;
    const existingLabelByName = new Map(existingLabels.map((l) => [l.name.toLowerCase(), l.id]));
    const existingLabelIds = new Set(existingLabels.map((l) => l.id));

    for (const row of payload.labels ?? []) {
      const backupId = String(row.id ?? '');
      const name = String(row.name ?? '').trim();
      if (!backupId || !name) continue;
      const existingByNameId = existingLabelByName.get(name.toLowerCase());
      if (existingByNameId && existingByNameId !== backupId) {
        db.prepare('UPDATE labels SET color = ? WHERE id = ?').run(row.color, existingByNameId);
        labelIdMap.set(backupId, existingByNameId);
        restoredCounts.labels += 1;
        continue;
      }
      db.prepare(
        `INSERT INTO labels (id, name, color, created_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, color = excluded.color`
      ).run(backupId, name, row.color, row.created_at);
      labelIdMap.set(backupId, backupId);
      existingLabelByName.set(name.toLowerCase(), backupId);
      existingLabelIds.add(backupId);
      restoredCounts.labels += 1;
    }

    for (const row of payload.thread_labels ?? []) {
      const rawLabelId = String(row.label_id ?? '');
      const resolvedLabelId = labelIdMap.get(rawLabelId) ?? rawLabelId;
      if (!existingLabelIds.has(resolvedLabelId)) continue;
      db.prepare(
        `INSERT OR IGNORE INTO thread_labels (thread_id, label_id, created_at) VALUES (?, ?, ?)`
      ).run(row.thread_id, resolvedLabelId, row.created_at);
    }

    for (const row of payload.contacts ?? []) {
      db.prepare(
        `INSERT INTO contacts (id, email, name, company, phone, notes, is_vip, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(email) DO UPDATE SET
           name = excluded.name,
           company = excluded.company,
           phone = excluded.phone,
           notes = excluded.notes,
           is_vip = excluded.is_vip,
           updated_at = excluded.updated_at`
      ).run(row.id, row.email, row.name, row.company, row.phone, row.notes, row.is_vip, row.updated_at);
      restoredCounts.contacts += 1;
    }

    for (const row of payload.signatures ?? []) {
      if (!existingAccounts.has(String(row.account_id))) continue;
      db.prepare(
        `INSERT INTO email_signatures (id, account_id, name, html, is_default, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name, html = excluded.html, is_default = excluded.is_default, updated_at = excluded.updated_at`
      ).run(row.id, row.account_id, row.name, row.html, row.is_default, row.updated_at);
      restoredCounts.signatures += 1;
    }

    for (const row of payload.templates ?? []) {
      db.prepare(
        `INSERT INTO email_templates (id, name, shortcut, subject, body_html, body_text, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(shortcut) DO UPDATE SET
           name = excluded.name, subject = excluded.subject, body_html = excluded.body_html, body_text = excluded.body_text, updated_at = excluded.updated_at`
      ).run(row.id, row.name, row.shortcut, row.subject, row.body_html, row.body_text, row.updated_at);
      restoredCounts.templates += 1;
    }

    for (const row of payload.mail_rules ?? []) {
      db.prepare(
        `INSERT INTO mail_rules (id, name, enabled, match_field, match_value, match_mode, conditions_json, actions_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name, enabled = excluded.enabled, match_field = excluded.match_field,
           match_value = excluded.match_value, match_mode = excluded.match_mode,
           conditions_json = excluded.conditions_json, actions_json = excluded.actions_json`
      ).run(
        row.id,
        row.name,
        row.enabled,
        row.match_field,
        row.match_value,
        row.match_mode ?? 'all',
        row.conditions_json ?? null,
        row.actions_json,
        row.created_at
      );
      restoredCounts.rules += 1;
    }

    for (const row of payload.tasks ?? []) {
      const linkedEvId =
        row.scheduled_event_id && existingEvents.has(String(row.scheduled_event_id))
          ? row.scheduled_event_id
          : null;
      db.prepare(
        `INSERT INTO tasks (id, title, notes, due_date, priority, status, duration_minutes, source_message_id, scheduled_event_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = excluded.title, notes = excluded.notes, due_date = excluded.due_date,
           priority = excluded.priority, status = excluded.status, duration_minutes = excluded.duration_minutes,
           updated_at = excluded.updated_at`
      ).run(
        row.id,
        row.title,
        row.notes,
        row.due_date,
        row.priority,
        row.status,
        row.duration_minutes,
        row.source_message_id,
        linkedEvId,
        row.created_at,
        row.updated_at
      );
      restoredCounts.tasks += 1;
    }

    for (const row of payload.busy_mirror_rules ?? []) {
      if (
        !existingCalendars.has(String(row.source_calendar_id)) ||
        !existingCalendars.has(String(row.target_calendar_id))
      ) {
        continue;
      }
      db.prepare(
        `INSERT INTO busy_mirror_rules (id, source_calendar_id, target_calendar_id, label, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(source_calendar_id, target_calendar_id) DO UPDATE SET
           label = excluded.label, enabled = excluded.enabled`
      ).run(
        row.id,
        row.source_calendar_id,
        row.target_calendar_id,
        row.label,
        row.enabled,
        row.created_at
      );
      restoredCounts.mirrorRules += 1;
    }

    for (const row of payload.out_of_office_configs ?? []) {
      if (!existingAccounts.has(String(row.account_id))) continue;
      db.prepare(
        `INSERT INTO out_of_office_configs (account_id, enabled, session_id, enabled_at, start_at, end_at, subject, body_text, internal_only, remote_synced_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT(account_id) DO UPDATE SET
           enabled = excluded.enabled, start_at = excluded.start_at, end_at = excluded.end_at,
           subject = excluded.subject, body_text = excluded.body_text, internal_only = excluded.internal_only,
           remote_synced_at = NULL, updated_at = excluded.updated_at`
      ).run(
        row.account_id,
        row.enabled,
        row.session_id,
        row.enabled_at,
        row.start_at,
        row.end_at,
        row.subject,
        row.body_text,
        row.internal_only,
        row.updated_at
      );
      restoredCounts.oooConfigs += 1;
    }

    for (const row of payload.trusted_senders ?? []) {
      db.prepare('INSERT OR IGNORE INTO trusted_senders (email, created_at) VALUES (?, ?)').run(
        row.email,
        row.created_at
      );
      restoredCounts.trustedSenders += 1;
    }
  });

  return { ok: true, restoredCounts };
}
