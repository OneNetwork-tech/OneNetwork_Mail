import type { MailRule, MailRuleAction, MailRuleCondition } from '../../shared/types';

export interface RuleMatchCandidate {
  fromEmail: string;
  fromName: string;
  subject: string;
  hasAttachments?: boolean;
  accountId?: string;
}

function evaluateSingleCondition(
  cond: MailRuleCondition,
  msg: {
    fromEmail: string;
    fromDomain: string;
    fromName: string;
    subject: string;
    hasAttachments: boolean;
    accountId: string;
  }
): boolean {
  const operator = cond.operator || 'contains';
  const rawPattern = (cond.value ?? '').trim().toLowerCase();

  if (cond.field === 'has_attachment') {
    const expected = rawPattern !== 'false' && rawPattern !== '0';
    return operator === 'not_contains' ? msg.hasAttachments !== expected : msg.hasAttachments === expected;
  }

  // Never allow empty patterns to match every message
  if (!rawPattern) return false;

  if (cond.field === 'from_domain') {
    const cleanDomain = rawPattern.replace(/^@+/, '');
    if (!cleanDomain) return false;
    const isMatch =
      operator === 'equals'
        ? msg.fromDomain === cleanDomain
        : msg.fromDomain === cleanDomain || msg.fromDomain.endsWith(`.${cleanDomain}`);
    return operator === 'not_contains' ? !isMatch : isMatch;
  }

  if (cond.field === 'account_id') {
    const isMatch = msg.accountId === rawPattern;
    return operator === 'not_contains' ? !isMatch : isMatch;
  }

  const target =
    cond.field === 'from_email'
      ? msg.fromEmail
      : cond.field === 'from_name'
        ? msg.fromName
        : msg.subject;

  if (operator === 'equals') return target === rawPattern;
  if (operator === 'not_contains') return !target.includes(rawPattern);
  return target.includes(rawPattern);
}

export function evaluateRulesForMessage(
  msg: RuleMatchCandidate,
  rules: MailRule[]
): MailRuleAction {
  const combined: MailRuleAction = {};
  const labelIds = new Set<string>();

  const fromEmail = (msg.fromEmail ?? '').toLowerCase();
  const normalized = {
    fromEmail,
    fromDomain: fromEmail.includes('@') ? fromEmail.split('@')[1] : '',
    fromName: (msg.fromName ?? '').toLowerCase(),
    subject: (msg.subject ?? '').toLowerCase(),
    hasAttachments: Boolean(msg.hasAttachments),
    accountId: (msg.accountId ?? '').toLowerCase()
  };

  for (const rule of rules) {
    if (!rule.enabled) continue;

    const conditions: MailRuleCondition[] =
      rule.conditions && rule.conditions.length > 0
        ? rule.conditions
        : [
            {
              field: rule.matchField,
              operator: 'contains',
              value: rule.matchValue
            }
          ];

    const validConditions = conditions.filter(
      (c) => c.field === 'has_attachment' || Boolean((c.value ?? '').trim())
    );
    if (validConditions.length === 0) continue;

    const mode = rule.matchMode === 'any' ? 'any' : 'all';
    const matched =
      mode === 'any'
        ? validConditions.some((c) => evaluateSingleCondition(c, normalized))
        : validConditions.every((c) => evaluateSingleCondition(c, normalized));

    if (matched) {
      const { applyLabelId, applyLabelIds, ...flagActions } = rule.actions;
      Object.assign(combined, flagActions);
      if (applyLabelId) labelIds.add(applyLabelId);
      for (const lid of applyLabelIds ?? []) {
        if (lid) labelIds.add(lid);
      }
    }
  }

  if (labelIds.size > 0) {
    combined.applyLabelIds = Array.from(labelIds);
  }

  return combined;
}
