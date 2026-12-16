import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  MailRule,
  MailRuleAction,
  MailRuleInput,
  MailRuleMatchField
} from '../../shared/types';

interface RuleRow {
  id: string;
  name: string;
  enabled: number;
  match_field: string;
  match_value: string;
  actions_json: string;
  created_at: string;
}

function mapRule(row: RuleRow): MailRule {
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled === 1,
    matchField: row.match_field as MailRuleMatchField,
    matchValue: row.match_value,
    actions: JSON.parse(row.actions_json) as MailRuleAction,
    createdAt: row.created_at
  };
}

export class RulesRepo {
  constructor(private readonly db: DatabaseSync) {}

  listRules(): MailRule[] {
    const rows = this.db
      .prepare('SELECT * FROM mail_rules ORDER BY created_at ASC')
      .all() as unknown as RuleRow[];
    return rows.map(mapRule);
  }

  upsertRule(input: MailRuleInput): MailRule {
    const cleanMatch = input.matchValue.trim();
    if (!cleanMatch) {
      throw new Error('Rule match value cannot be empty');
    }
    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO mail_rules (id, name, enabled, match_field, match_value, actions_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           enabled = excluded.enabled,
           match_field = excluded.match_field,
           match_value = excluded.match_value,
           actions_json = excluded.actions_json`
      )
      .run(
        id,
        input.name.trim() || 'Untitled Rule',
        input.enabled ? 1 : 0,
        input.matchField,
        cleanMatch,
        JSON.stringify(input.actions),
        now
      );
    const row = this.db
      .prepare('SELECT * FROM mail_rules WHERE id = ?')
      .get(id) as unknown as RuleRow;
    return mapRule(row);
  }

  deleteRule(ruleId: string): void {
    this.db.prepare('DELETE FROM mail_rules WHERE id = ?').run(ruleId);
  }
}
