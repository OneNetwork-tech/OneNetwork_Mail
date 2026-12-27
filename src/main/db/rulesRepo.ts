import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  MailRule,
  MailRuleAction,
  MailRuleCondition,
  MailRuleInput,
  MailRuleMatchField,
  MailRuleMatchMode
} from '../../shared/types';

interface RuleRow {
  id: string;
  name: string;
  enabled: number;
  match_field: string;
  match_value: string;
  match_mode?: string | null;
  conditions_json?: string | null;
  actions_json: string;
  created_at: string;
}

function mapRule(row: RuleRow): MailRule {
  let conditions: MailRuleCondition[] = [];
  if (row.conditions_json) {
    try {
      const parsed = JSON.parse(row.conditions_json) as MailRuleCondition[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        conditions = parsed;
      }
    } catch {
      // Fall back to legacy single condition
    }
  }
  if (conditions.length === 0) {
    conditions = [
      {
        field: row.match_field as MailRuleMatchField,
        operator: 'contains',
        value: row.match_value
      }
    ];
  }
  return {
    id: row.id,
    name: row.name,
    enabled: row.enabled === 1,
    matchField: row.match_field as MailRuleMatchField,
    matchValue: row.match_value,
    matchMode: (row.match_mode === 'any' ? 'any' : 'all') as MailRuleMatchMode,
    conditions,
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
    const normalizedConditions: MailRuleCondition[] =
      input.conditions && input.conditions.length > 0
        ? input.conditions
            .map((c) => ({
              field: c.field,
              operator: c.operator || 'contains',
              value: (c.value ?? '').trim()
            }))
            .filter((c) => c.value.length > 0 || c.field === 'has_attachment')
        : [
            {
              field: input.matchField,
              operator: 'contains',
              value: (input.matchValue ?? '').trim()
            }
          ];

    const primary = normalizedConditions[0];
    if (!primary || (!primary.value && primary.field !== 'has_attachment')) {
      throw new Error('Rule match value cannot be empty');
    }

    const id = input.id ?? randomUUID();
    const now = new Date().toISOString();
    const matchMode: MailRuleMatchMode = input.matchMode === 'any' ? 'any' : 'all';

    this.db
      .prepare(
        `INSERT INTO mail_rules (id, name, enabled, match_field, match_value, match_mode, conditions_json, actions_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           enabled = excluded.enabled,
           match_field = excluded.match_field,
           match_value = excluded.match_value,
           match_mode = excluded.match_mode,
           conditions_json = excluded.conditions_json,
           actions_json = excluded.actions_json`
      )
      .run(
        id,
        input.name.trim() || 'Untitled Rule',
        input.enabled ? 1 : 0,
        primary.field,
        primary.value || 'true',
        matchMode,
        JSON.stringify(normalizedConditions),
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
