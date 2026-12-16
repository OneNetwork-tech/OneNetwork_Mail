export interface ClassifyFocusedInput {
  providerSignal?: 'focused' | 'other';
  headers?: Record<string, string | undefined>;
  fromEmail: string;
}

const BULK_PRECEDENCE = new Set(['bulk', 'list', 'junk', 'auto_reply']);

export function classifyFocused(input: ClassifyFocusedInput): boolean {
  if (input.providerSignal === 'focused') return true;
  if (input.providerSignal === 'other') return false;

  const normalizedHeaders = new Map<string, string>();
  if (input.headers) {
    for (const [key, value] of Object.entries(input.headers)) {
      if (value !== undefined) {
        normalizedHeaders.set(key.toLowerCase(), value.trim().toLowerCase());
      }
    }
  }

  if (normalizedHeaders.has('list-unsubscribe') || normalizedHeaders.has('list-id')) {
    return false;
  }

  const precedence = normalizedHeaders.get('precedence');
  if (precedence && BULK_PRECEDENCE.has(precedence)) {
    return false;
  }

  const autoSubmitted = normalizedHeaders.get('auto-submitted');
  if (autoSubmitted && autoSubmitted !== 'no') {
    return false;
  }

  const fromLower = input.fromEmail.trim().toLowerCase();
  if (/^(no-?reply|donotreply|newsletter|notifications|digest|marketing)@/.test(fromLower)) {
    return false;
  }

  return true;
}
