import { describe, expect, it } from 'vitest';
import { classifyFocused } from '../../src/main/domain/focusedClassifier';

describe('classifyFocused', () => {
  it('prioritizes provider classification signals over headers', () => {
    expect(
      classifyFocused({
        providerSignal: 'other',
        headers: {},
        fromEmail: 'ceo@company.com'
      })
    ).toBe(false);
    expect(
      classifyFocused({
        providerSignal: 'focused',
        headers: { 'list-unsubscribe': '<mailto:unsub@news.com>' },
        fromEmail: 'digest@news.com'
      })
    ).toBe(true);
  });

  it('routes bulk and newsletter headers to Other when provider signal is absent', () => {
    expect(
      classifyFocused({
        headers: { 'List-Unsubscribe': '<https://news.io/unsub>' },
        fromEmail: 'weekly@news.io'
      })
    ).toBe(false);
    expect(
      classifyFocused({
        headers: { Precedence: 'bulk' },
        fromEmail: 'updates@saas.io'
      })
    ).toBe(false);
    expect(
      classifyFocused({
        headers: { 'Auto-Submitted': 'auto-generated' },
        fromEmail: 'noreply@github.com'
      })
    ).toBe(false);
    expect(
      classifyFocused({
        headers: {},
        fromEmail: 'sarah@acme.io'
      })
    ).toBe(true);
  });
});
