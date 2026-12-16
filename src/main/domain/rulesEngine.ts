import type { MailRule, MailRuleAction } from '../../shared/types';

export interface RuleMatchCandidate {
  fromEmail: string;
  fromName: string;
  subject: string;
}

export function evaluateRulesForMessage(
  msg: RuleMatchCandidate,
  rules: MailRule[]
): MailRuleAction {
  const combined: MailRuleAction = {};
  const fromEmail = (msg.fromEmail ?? '').toLowerCase();
  const fromDomain = fromEmail.includes('@') ? fromEmail.split('@')[1] : '';
  const fromName = (msg.fromName ?? '').toLowerCase();
  const subject = (msg.subject ?? '').toLowerCase();

  for (const rule of rules) {
    if (!rule.enabled) continue;
    const pattern = (rule.matchValue ?? '').trim().toLowerCase();
    // Never allow empty patterns to match every message
    if (!pattern) continue;

    let matched = false;
    switch (rule.matchField) {
      case 'from_email':
        matched = fromEmail.includes(pattern);
        break;
      case 'from_domain': {
        const cleanDomain = pattern.replace(/^@+/, '');
        if (!cleanDomain) break;
        matched = fromDomain === cleanDomain || fromDomain.endsWith(`.${cleanDomain}`);
        break;
      }
      case 'from_name':
        matched = fromName.includes(pattern);
        break;
      case 'subject':
        matched = subject.includes(pattern);
        break;
    }

    if (matched) {
      Object.assign(combined, rule.actions);
    }
  }

  return combined;
}
