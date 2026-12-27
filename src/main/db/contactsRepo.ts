import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Contact, ContactInput } from '../../shared/types';

interface ContactRow {
  id: string;
  email: string;
  name: string;
  company: string;
  phone: string;
  notes: string;
  is_vip: number;
  updated_at: string;
}

function mapContact(row: ContactRow): Contact {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    company: row.company,
    phone: row.phone,
    notes: row.notes,
    isVip: row.is_vip === 1,
    updatedAt: row.updated_at
  };
}

export class ContactsRepo {
  constructor(private readonly db: DatabaseSync) {}

  listContacts(query?: string): Contact[] {
    const filter = query?.trim().toLowerCase() ?? '';
    const rows = this.db
      .prepare('SELECT * FROM contacts ORDER BY is_vip DESC, name ASC')
      .all() as unknown as ContactRow[];
    return rows
      .filter(
        (r) =>
          !filter ||
          r.email.includes(filter) ||
          r.name.toLowerCase().includes(filter) ||
          r.company.toLowerCase().includes(filter)
      )
      .map(mapContact);
  }

  getByEmail(email: string): Contact | null {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return null;
    const row = this.db
      .prepare('SELECT * FROM contacts WHERE email = ?')
      .get(normalized) as unknown as ContactRow | undefined;
    return row ? mapContact(row) : null;
  }

  upsertContact(input: ContactInput): Contact {
    const email = input.email.trim().toLowerCase();
    if (!email) {
      throw new Error('Contact email cannot be empty');
    }
    const existingByEmail = this.getByEmail(email);
    const id = input.id ?? existingByEmail?.id ?? randomUUID();
    const now = new Date().toISOString();
    const name = input.name.trim() || email;

    this.db
      .prepare(
        `INSERT INTO contacts (id, email, name, company, phone, notes, is_vip, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           email = excluded.email,
           name = excluded.name,
           company = excluded.company,
           phone = excluded.phone,
           notes = excluded.notes,
           is_vip = excluded.is_vip,
           updated_at = excluded.updated_at`
      )
      .run(
        id,
        email,
        name,
        input.company?.trim() ?? '',
        input.phone?.trim() ?? '',
        input.notes?.trim() ?? '',
        input.isVip ? 1 : 0,
        now
      );

    const row = this.db
      .prepare('SELECT * FROM contacts WHERE id = ?')
      .get(id) as unknown as ContactRow;
    return mapContact(row);
  }

  toggleVip(email: string, isVip: boolean, fallbackName?: string): Contact {
    const normalized = email.trim().toLowerCase();
    const existing = this.getByEmail(normalized);
    if (existing) {
      return this.upsertContact({
        ...existing,
        isVip
      });
    }
    return this.upsertContact({
      email: normalized,
      name: fallbackName?.trim() || normalized,
      isVip
    });
  }

  deleteContact(id: string): void {
    this.db.prepare('DELETE FROM contacts WHERE id = ?').run(id);
  }

  listVipEmails(): Set<string> {
    const rows = this.db
      .prepare('SELECT email FROM contacts WHERE is_vip = 1')
      .all() as unknown as Array<{ email: string }>;
    return new Set(rows.map((r) => r.email.toLowerCase()));
  }
}
