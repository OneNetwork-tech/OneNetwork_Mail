import { describe, expect, it } from 'vitest';
import { sanitizeEmailHtml } from '../../src/main/domain/sanitizer';

describe('sanitizeEmailHtml (Review Focus #2)', () => {
  it('strips scripts, event handlers, and javascript: links', () => {
    const dirty = `
      <div>
        <script>window.pwned = true;</script>
        <p onclick="alert(1)">Hello</p>
        <a href="javascript:alert(2)">Click</a>
        <img src="x" onerror="alert(3)" />
      </div>
    `;
    const result = sanitizeEmailHtml(dirty, { allowRemoteImages: false });
    expect(result.html).not.toContain('<script');
    expect(result.html).not.toContain('onclick');
    expect(result.html).not.toContain('onerror');
    expect(result.html).not.toContain('javascript:');
    expect(result.html).toContain('Hello');
  });

  it('blocks remote img src and inline CSS url() trackers when allowRemoteImages is false', () => {
    const dirty = `
      <div style="background-image: url('https://tracker.evil.com/bg.png'); color: #222;">
        <img src="https://tracker.evil.com/pixel.gif" width="1" height="1" />
        <img src="cid:inline-logo@meridian" alt="Inline Logo" />
        <img src="data:image/png;base64,iVBORw0KGgo=" alt="Data img" />
      </div>
    `;
    const blocked = sanitizeEmailHtml(dirty, { allowRemoteImages: false });
    expect(blocked.blockedRemoteCount).toBe(2);
    expect(blocked.html).not.toContain('https://tracker.evil.com/pixel.gif');
    expect(blocked.html).not.toContain('https://tracker.evil.com/bg.png');
    expect(blocked.html).toContain('cid:inline-logo@meridian');
    expect(blocked.html).toContain('data:image/png;base64,');

    const allowed = sanitizeEmailHtml(dirty, { allowRemoteImages: true });
    expect(allowed.blockedRemoteCount).toBe(0);
    expect(allowed.html).toContain('https://tracker.evil.com/pixel.gif');
    expect(allowed.html).toContain('https://tracker.evil.com/bg.png');
  });

  it('blocks unquoted, whitespace-padded, entity-encoded, video poster trackers and strips fixed positioning', () => {
    const tricky = `
      <div style="position: fixed; inset: 0; z-index: 9999; background-image: url(&quot;https://tracker.evil.com/ent.png&quot;)">
        <img src=https://tracker.evil.com/unquoted.gif />
        <img src=" https://tracker.evil.com/padded.gif" />
        <img src="&#104;ttps://tracker.evil.com/entity.gif" />
        <video poster="https://tracker.evil.com/poster.jpg"></video>
      </div>
    `;
    const res = sanitizeEmailHtml(tricky, { allowRemoteImages: false });
    expect(res.blockedRemoteCount).toBeGreaterThanOrEqual(5);
    expect(res.html).not.toContain('tracker.evil.com');
    expect(res.html).not.toMatch(/position\s*:\s*fixed/i);
  });
});
