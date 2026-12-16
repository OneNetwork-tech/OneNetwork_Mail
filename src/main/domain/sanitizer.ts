export interface SanitizeOptions {
  allowRemoteImages: boolean;
}

export interface SanitizeResult {
  html: string;
  blockedRemoteCount: number;
}

const BLOCKED_TAGS = [
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'meta',
  'link',
  'base',
  'style'
];

export function sanitizeEmailHtml(rawHtml: string, options: SanitizeOptions): SanitizeResult {
  if (!rawHtml) {
    return { html: '', blockedRemoteCount: 0 };
  }

  let html = rawHtml;
  let blockedRemoteCount = 0;

  // 1. Strip dangerous tags and their contents
  for (const tag of BLOCKED_TAGS) {
    const paired = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    const selfClosing = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
    html = html.replace(paired, '').replace(selfClosing, '');
  }

  // 2. Strip inline event handler attributes (onclick, onerror, onload, etc.)
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // 3. Neutralize javascript:, vbscript:, and data:text/html URLs in href/src/action
  html = html.replace(
    /\b(href|src|action|xlink:href)\s*=\s*(?:"\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^"]*"|'\s*(?:javascript|vbscript|data\s*:\s*text\/html)[^']*')/gi,
    '$1="#"'
  );

  // 4. Enforce rel="noopener noreferrer" target="_blank" on links
  html = html.replace(/<a\b([^>]*)>/gi, (_match, attrs: string) => {
    const cleanAttrs = attrs
      .replace(/\s+target\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+rel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return `<a${cleanAttrs} target="_blank" rel="noopener noreferrer">`;
  });

  // 5. Block remote images & remote CSS url() trackers unless allowed
  if (!options.allowRemoteImages) {
    // Block <img src="http(s)://..."> and protocol-relative //..., preserve cid: and data:image/*
    html = html.replace(
      /(<img\b[^>]*?)\bsrc\s*=\s*(?:"((?:https?:)?\/\/[^"]+)"|'((?:https?:)?\/\/[^']+)')/gi,
      (_match, prefix: string) => {
        blockedRemoteCount += 1;
        return `${prefix}data-blocked-remote="true" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"`;
      }
    );

    // Block <img srcset="http(s)://...">
    html = html.replace(
      /\bsrcset\s*=\s*(?:"[^"]*https?:\/\/[^"]*"|'[^']*https?:\/\/[^']*')/gi,
      () => {
        blockedRemoteCount += 1;
        return 'data-blocked-srcset="true"';
      }
    );

    // Block inline CSS url(https://...) / url(http://...) / url(//...)
    html = html.replace(
      /url\(\s*(?:"(?:https?:)?\/\/[^"]+"|'(?:https?:)?\/\/[^']+'|(?:https?:)?\/\/[^)\s]+)\s*\)/gi,
      () => {
        blockedRemoteCount += 1;
        return 'none';
      }
    );

    // Block legacy background="https://..." attribute
    html = html.replace(
      /\bbackground\s*=\s*(?:"(?:https?:)?\/\/[^"]+"|'(?:https?:)?\/\/[^']+')/gi,
      () => {
        blockedRemoteCount += 1;
        return 'data-blocked-bg="true"';
      }
    );
  }

  return { html, blockedRemoteCount };
}
