export interface ParsedSearchQuery {
  raw: string;
  freeText: string;
  fromFilter?: string;
  toFilter?: string;
  labelName?: string;
  hasAttachment?: boolean;
  isUnread?: boolean;
  isStarred?: boolean;
  isVip?: boolean;
  dateFromIso?: string;
  dateToIso?: string;
  dateLabel?: string;
  hasMailOnlyDirectives: boolean;
  activeChips: string[];
}

export type ParsedPaletteCommand =
  | { kind: 'create_task'; title: string; durationMinutes: number }
  | { kind: 'create_event'; title: string; startAt: string; endAt: string }
  | { kind: 'search'; query: string }
  | { kind: 'protect_focus' }
  | { kind: 'sync_mirrors' }
  | { kind: 'open_briefing' };

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

function stripWrappingQuotes(val: string): string {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function parseNaturalSearchQuery(raw: string, now = new Date()): ParsedSearchQuery {
  let working = ` ${raw ?? ''} `;
  const activeChips: string[] = [];

  let fromFilter: string | undefined;
  let toFilter: string | undefined;
  let labelName: string | undefined;
  let hasAttachment: boolean | undefined;
  let isUnread: boolean | undefined;
  let isStarred: boolean | undefined;
  let isVip: boolean | undefined;
  let dateFromIso: string | undefined;
  let dateToIso: string | undefined;
  let dateLabel: string | undefined;

  const extractKeyValue = (
    key: 'from' | 'to' | 'label',
    chipPrefix: string
  ): string | undefined => {
    const regex = new RegExp(`(?:^|\\s)${key}:(?:"([^"]*)"|'([^']*)'|([^\\s"']*))`, 'gi');
    let captured: string | undefined;
    working = working.replace(regex, (_full, dq?: string, sq?: string, bare?: string) => {
      const value = stripWrappingQuotes(dq ?? sq ?? bare ?? '');
      if (value && !captured) {
        captured = value;
        activeChips.push(`${chipPrefix}: ${value}`);
      }
      return ' ';
    });
    return captured;
  };

  fromFilter = extractKeyValue('from', 'From');
  toFilter = extractKeyValue('to', 'To');
  labelName = extractKeyValue('label', 'Label');

  if (/(?:^|\s)(?:has:attachments?|with\s+attachments?)(?=\s|$)/i.test(working)) {
    hasAttachment = true;
    activeChips.push('Has attachment');
    working = working.replace(/(?:^|\s)(?:has:attachments?|with\s+attachments?)(?=\s|$)/gi, ' ');
  }

  if (/(?:^|\s)(?:is:unread|unread)(?=\s|$)/i.test(working)) {
    isUnread = true;
    activeChips.push('Unread');
    working = working.replace(/(?:^|\s)(?:is:unread|unread)(?=\s|$)/gi, ' ');
  }

  if (/(?:^|\s)(?:is:starred|starred)(?=\s|$)/i.test(working)) {
    isStarred = true;
    activeChips.push('Starred');
    working = working.replace(/(?:^|\s)(?:is:starred|starred)(?=\s|$)/gi, ' ');
  }

  if (/(?:^|\s)(?:is:vip|vip)(?=\s|$)/i.test(working)) {
    isVip = true;
    activeChips.push('VIP');
    working = working.replace(/(?:^|\s)(?:is:vip|vip)(?=\s|$)/gi, ' ');
  }

  // Temporal phrases
  if (/(?:^|\s)last\s+week(?=\s|$)/i.test(working)) {
    const from = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7));
    const to = endOfDay(now);
    dateFromIso = from.toISOString();
    dateToIso = to.toISOString();
    dateLabel = 'Last 7 days';
    activeChips.push('Last 7 days');
    working = working.replace(/(?:^|\s)last\s+week(?=\s|$)/gi, ' ');
  } else if (/(?:^|\s)this\s+week(?=\s|$)/i.test(working)) {
    const dow = (now.getDay() + 6) % 7;
    const monday = startOfDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow));
    const sunday = endOfDay(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6));
    dateFromIso = monday.toISOString();
    dateToIso = sunday.toISOString();
    dateLabel = 'This week';
    activeChips.push('This week');
    working = working.replace(/(?:^|\s)this\s+week(?=\s|$)/gi, ' ');
  } else if (/(?:^|\s)this\s+month(?=\s|$)/i.test(working)) {
    const first = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    dateFromIso = first.toISOString();
    dateToIso = last.toISOString();
    dateLabel = 'This month';
    activeChips.push('This month');
    working = working.replace(/(?:^|\s)this\s+month(?=\s|$)/gi, ' ');
  } else if (/(?:^|\s)yesterday(?=\s|$)/i.test(working)) {
    const yday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    dateFromIso = startOfDay(yday).toISOString();
    dateToIso = endOfDay(yday).toISOString();
    dateLabel = 'Yesterday';
    activeChips.push('Yesterday');
    working = working.replace(/(?:^|\s)yesterday(?=\s|$)/gi, ' ');
  } else if (/(?:^|\s)today(?=\s|$)/i.test(working)) {
    dateFromIso = startOfDay(now).toISOString();
    dateToIso = endOfDay(now).toISOString();
    dateLabel = 'Today';
    activeChips.push('Today');
    working = working.replace(/(?:^|\s)today(?=\s|$)/gi, ' ');
  }

  const freeText = working.replace(/\s+/g, ' ').trim();
  const hasMailOnlyDirectives = Boolean(hasAttachment || isUnread || isStarred || isVip || labelName);

  return {
    raw,
    freeText,
    fromFilter,
    toFilter,
    labelName,
    hasAttachment,
    isUnread,
    isStarred,
    isVip,
    dateFromIso,
    dateToIso,
    dateLabel,
    hasMailOnlyDirectives,
    activeChips
  };
}

function parseOptionalEventTime(
  text: string,
  now: Date
): { cleanTitle: string; startAt: string; endAt: string } {
  let title = text.trim();
  const target = new Date(now);
  target.setSeconds(0, 0);

  let daySpecified = false;
  if (/\btomorrow\b/i.test(title)) {
    target.setDate(target.getDate() + 1);
    title = title.replace(/\btomorrow\b/gi, ' ');
    daySpecified = true;
  } else if (/\btoday\b/i.test(title)) {
    title = title.replace(/\btoday\b/gi, ' ');
    daySpecified = true;
  }

  let timeSpecified = false;
  const timeMatch = title.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b|\bat\s+(\d{1,2}):(\d{2})\b/i);
  if (timeMatch) {
    let hour = Number(timeMatch[1] ?? timeMatch[4]);
    const minute = Number(timeMatch[2] ?? timeMatch[5] ?? 0);
    const meridiem = timeMatch[3]?.toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      target.setHours(hour, minute, 0, 0);
      timeSpecified = true;
      title = title.replace(timeMatch[0], ' ');
    }
  }

  if (!timeSpecified) {
    if (daySpecified) {
      target.setHours(10, 0, 0, 0);
    } else {
      target.setHours(target.getHours() + 1, 0, 0, 0);
    }
  }

  const end = new Date(target.getTime() + 60 * 60_000);
  const cleanTitle = title.replace(/\s+/g, ' ').trim();
  return {
    cleanTitle: cleanTitle || 'New Event',
    startAt: target.toISOString(),
    endAt: end.toISOString()
  };
}

export function parseCommandPaletteAction(
  raw: string,
  now = new Date()
): ParsedPaletteCommand | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  if (lower === 'focus time' || lower === 'protect focus' || lower === 'protect focus time') {
    return { kind: 'protect_focus' };
  }
  if (lower === 'sync mirrors' || lower === 'sync busy mirrors') {
    return { kind: 'sync_mirrors' };
  }
  if (lower === 'briefing' || lower === 'daily briefing' || lower === 'morning briefing') {
    return { kind: 'open_briefing' };
  }

  const taskMatch = trimmed.match(/^(?:add\s+task|todo|task)\s+(.+)$/i);
  if (taskMatch) {
    let title = taskMatch[1].trim();
    let durationMinutes = 30;
    const durMatch = title.match(/\b(\d+)\s*(m|min|mins|h|hr|hrs)\s*$/i);
    if (durMatch) {
      const n = Number(durMatch[1]);
      const unit = durMatch[2].toLowerCase();
      durationMinutes = Math.min(480, Math.max(15, unit.startsWith('h') ? n * 60 : n));
      title = title.slice(0, durMatch.index).trim();
    }
    if (title) {
      return { kind: 'create_task', title, durationMinutes };
    }
  }

  const eventMatch = trimmed.match(/^(?:new\s+event|schedule(?:\s+meeting)?)\s+(.+)$/i);
  if (eventMatch) {
    const parsed = parseOptionalEventTime(eventMatch[1], now);
    return {
      kind: 'create_event',
      title: parsed.cleanTitle,
      startAt: parsed.startAt,
      endAt: parsed.endAt
    };
  }

  const searchMatch = trimmed.match(/^(?:search|find)\s+(.+)$/i);
  if (searchMatch && searchMatch[1].trim()) {
    return { kind: 'search', query: searchMatch[1].trim() };
  }

  return null;
}
