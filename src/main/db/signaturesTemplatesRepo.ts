import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  EmailSignature,
  EmailSignatureInput,
  EmailTemplate,
  EmailTemplateInput
} from '../../shared/types';
import { withTransaction } from './database';

interface SignatureRow {
  id: string;
  account_id: string;
  name: string;
  html: string;
  is_default: number;
  updated_at: string;
}

interface TemplateRow {
  id: string;
  name: string;
  shortcut: string;
  subject: string;
  body_html: string;
  body_text: string;
  updated_at: string;
}

function mapSignature(row: SignatureRow): EmailSignature {
  return {
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    html: row.html,
    isDefault: row.is_default === 1,
    updatedAt: row.updated_at
  };
}

function mapTemplate(row: TemplateRow): EmailTemplate {
  return {
    id: row.id,
    name: row.name,
    shortcut: row.shortcut,
    subject: row.subject,
    bodyHtml: row.body_html,
    bodyText: row.body_text,
    updatedAt: row.updated_at
  };
}

export function normalizeTemplateShortcut(raw: string): string {
  const clean = raw
    .trim()
    .replace(/^\/+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-');
  if (!clean || !/^[a-z0-9][a-z0-9_-]*$/.test(clean)) {
    throw new Error('Template shortcut must contain letters, numbers, hyphens, or underscores');
  }
  return clean;
}

export class SignaturesTemplatesRepo {
  constructor(private readonly db: DatabaseSync) {}

  listSignatures(accountId?: string): EmailSignature[] {
    const rows = accountId
      ? (this.db
          .prepare('SELECT * FROM email_signatures WHERE account_id = ? ORDER BY is_default DESC, name ASC')
          .all(accountId) as unknown as SignatureRow[])
      : (this.db
          .prepare('SELECT * FROM email_signatures ORDER BY account_id ASC, is_default DESC, name ASC')
          .all() as unknown as SignatureRow[]);
    return rows.map(mapSignature);
  }

  getDefaultSignature(accountId: string): EmailSignature | null {
    const row = this.db
      .prepare('SELECT * FROM email_signatures WHERE account_id = ? AND is_default = 1 LIMIT 1')
      .get(accountId) as unknown as SignatureRow | undefined;
    return row ? mapSignature(row) : null;
  }

  upsertSignature(input: EmailSignatureInput): EmailSignature {
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const name = input.name.trim() || 'Default Signature';
    const isDefault = Boolean(input.isDefault);

    return withTransaction(this.db, () => {
      if (isDefault) {
        this.db
          .prepare('UPDATE email_signatures SET is_default = 0 WHERE account_id = ? AND id != ?')
          .run(input.accountId, id);
      }

      this.db
        .prepare(
          `INSERT INTO email_signatures (id, account_id, name, html, is_default, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             account_id = excluded.account_id,
             name = excluded.name,
             html = excluded.html,
             is_default = excluded.is_default,
             updated_at = excluded.updated_at`
        )
        .run(id, input.accountId, name, input.html, isDefault ? 1 : 0, now);

      const row = this.db
        .prepare('SELECT * FROM email_signatures WHERE id = ?')
        .get(id) as unknown as SignatureRow;
      return mapSignature(row);
    });
  }

  deleteSignature(id: string): void {
    this.db.prepare('DELETE FROM email_signatures WHERE id = ?').run(id);
  }

  listTemplates(): EmailTemplate[] {
    const rows = this.db
      .prepare('SELECT * FROM email_templates ORDER BY shortcut ASC')
      .all() as unknown as TemplateRow[];
    return rows.map(mapTemplate);
  }

  upsertTemplate(input: EmailTemplateInput): EmailTemplate {
    const shortcut = normalizeTemplateShortcut(input.shortcut);
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const name = input.name.trim() || shortcut;

    this.db
      .prepare(
        `INSERT INTO email_templates (id, name, shortcut, subject, body_html, body_text, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           shortcut = excluded.shortcut,
           subject = excluded.subject,
           body_html = excluded.body_html,
           body_text = excluded.body_text,
           updated_at = excluded.updated_at`
      )
      .run(id, name, shortcut, input.subject ?? '', input.bodyHtml, input.bodyText, now);

    const row = this.db
      .prepare('SELECT * FROM email_templates WHERE id = ?')
      .get(id) as unknown as TemplateRow;
    return mapTemplate(row);
  }

  deleteTemplate(id: string): void {
    this.db.prepare('DELETE FROM email_templates WHERE id = ?').run(id);
  }
}
