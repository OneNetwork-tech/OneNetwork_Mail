import { randomUUID } from 'crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { BusyMirrorRule, BusyMirrorRuleInput, CalendarEvent } from '../../shared/types';
import { CalendarsRepo } from './calendarsRepo';

interface RuleRow {
  id: string;
  source_calendar_id: string;
  target_calendar_id: string;
  label: string;
  enabled: number;
  created_at: string;
}

function mapRule(row: RuleRow): BusyMirrorRule {
  return {
    id: row.id,
    sourceCalendarId: row.source_calendar_id,
    targetCalendarId: row.target_calendar_id,
    label: row.label,
    enabled: row.enabled === 1,
    createdAt: row.created_at
  };
}

export class BusyMirrorRepo {
  private readonly calendarsRepo: CalendarsRepo;

  constructor(private readonly db: DatabaseSync) {
    this.calendarsRepo = new CalendarsRepo(db);
  }

  listRules(): BusyMirrorRule[] {
    const rows = this.db
      .prepare('SELECT * FROM busy_mirror_rules ORDER BY created_at ASC')
      .all() as unknown as RuleRow[];
    return rows.map(mapRule);
  }

  getRule(ruleId: string): BusyMirrorRule | null {
    const row = this.db
      .prepare('SELECT * FROM busy_mirror_rules WHERE id = ?')
      .get(ruleId) as unknown as RuleRow | undefined;
    return row ? mapRule(row) : null;
  }

  upsertRule(input: BusyMirrorRuleInput): BusyMirrorRule {
    if (!input.sourceCalendarId || !input.targetCalendarId) {
      throw new Error('Source and target calendars are required');
    }
    if (input.sourceCalendarId === input.targetCalendarId) {
      throw new Error('Source and target calendars must be different');
    }
    const targetCal = this.calendarsRepo.getCalendar(input.targetCalendarId);
    if (!targetCal) {
      throw new Error('Target calendar not found');
    }
    if (targetCal.readOnly) {
      throw new Error('Cannot mirror busy blocks into a read-only calendar');
    }

    const existingPair = this.db
      .prepare(
        'SELECT id FROM busy_mirror_rules WHERE source_calendar_id = ? AND target_calendar_id = ?'
      )
      .get(input.sourceCalendarId, input.targetCalendarId) as unknown as { id: string } | undefined;

    const id = input.id ?? existingPair?.id ?? randomUUID();
    const now = new Date().toISOString();
    const label = (input.label ?? 'Busy').trim() || 'Busy';
    const enabled = input.enabled !== false ? 1 : 0;

    this.db
      .prepare(
        `INSERT INTO busy_mirror_rules (id, source_calendar_id, target_calendar_id, label, enabled, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           source_calendar_id = excluded.source_calendar_id,
           target_calendar_id = excluded.target_calendar_id,
           label = excluded.label,
           enabled = excluded.enabled`
      )
      .run(id, input.sourceCalendarId, input.targetCalendarId, label, enabled, now);

    return this.getRule(id)!;
  }

  deleteRule(ruleId: string): void {
    this.db.prepare('DELETE FROM busy_mirror_rules WHERE id = ?').run(ruleId);
  }

  listMirrorEventsByRule(ruleId: string): CalendarEvent[] {
    const rows = this.db
      .prepare('SELECT id FROM events WHERE mirror_rule_id = ?')
      .all(ruleId) as unknown as Array<{ id: string }>;
    return rows
      .map((r) => this.calendarsRepo.getEvent(r.id))
      .filter((e): e is CalendarEvent => Boolean(e));
  }
}
