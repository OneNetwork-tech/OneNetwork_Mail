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

const BLANK_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);?/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/gi, '&');
}

function isRemoteUrl(rawVal: string): boolean {
  const decoded = decodeHtmlEntities(rawVal).trim();
  return /^(?:https?:)?\/\//i.test(decoded);
}

function isDangerousScheme(rawVal: string): boolean {
  const decoded = decodeHtmlEntities(rawVal).replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  return (
    decoded.startsWith('javascript:') ||
    decoded.startsWith('vbscript:') ||
    decoded.startsWith('data:text/html')
  );
}

export function sanitizeEmailHtml(rawHtml: string, options: SanitizeOptions): SanitizeResult {
  if (!rawHtml) {
    return { html: '', blockedRemoteCount: 0 };
  }

  let html = rawHtml;
  let blockedRemoteCount = 0;

  // 1. Repeatedly strip dangerous tags until stable (prevents nested <sc<script></script>ript>)
  let prev = '';
  let passes = 0;
  while (prev !== html && passes < 5) {
    prev = html;
    passes += 1;
    for (const tag of BLOCKED_TAGS) {
      const paired = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
      const selfClosing = new RegExp(`<${tag}\\b[^>]*\\/?>`, 'gi');
      html = html.replace(paired, '').replace(selfClosing, '');
    }
  }

  // 2. Strip inline event handler attributes (quoted or unquoted)
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // 3. Neutralize javascript:, vbscript:, and data:text/html URLs (including entity-encoded/unquoted)
  html = html.replace(
    /\b(href|src|action|xlink:href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (full, attr: string, dq?: string, sq?: string, uq?: string) => {
      const value = dq ?? sq ?? uq ?? '';
      if (isDangerousScheme(value)) {
        return `${attr}="#"`;
      }
      return full;
    }
  );

  // 4. Strip UI-redressing fixed/sticky CSS positioning from inline style attributes
  html = html.replace(
    /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_full, dq?: string, sq?: string) => {
      const rawStyle = dq ?? sq ?? '';
      const decodedStyle = decodeHtmlEntities(rawStyle);
      let safeStyle = decodedStyle.replace(
        /position\s*:\s*(?:fixed|sticky)\s*(!important)?/gi,
        'position: static'
      );

      if (!options.allowRemoteImages) {
        safeStyle = safeStyle.replace(
          /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi,
          (urlMatch, uDq?: string, uSq?: string, uBare?: string) => {
            const candidate = uDq ?? uSq ?? uBare ?? '';
            if (isRemoteUrl(candidate)) {
              blockedRemoteCount += 1;
              return 'none';
            }
            return urlMatch;
          }
        );
      }

      const escaped = safeStyle.replace(/"/g, '&quot;');
      return `style="${escaped}"`;
    }
  );

  // 5. Enforce rel="noopener noreferrer" target="_blank" on links
  html = html.replace(/<a\b([^>]*)>/gi, (_match, attrs: string) => {
    const cleanAttrs = attrs
      .replace(/\s+target\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\s+rel\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return `<a${cleanAttrs} target="_blank" rel="noopener noreferrer">`;
  });

  // 6. Block remote images, video/audio posters, srcset, and legacy background attributes
  if (!options.allowRemoteImages) {
    html = html.replace(
      /\b(src|poster|background)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (full, attr: string, dq?: string, sq?: string, uq?: string) => {
        const value = dq ?? sq ?? uq ?? '';
        if (isRemoteUrl(value)) {
          blockedRemoteCount += 1;
          return attr.toLowerCase() === 'src'
            ? `data-blocked-remote="true" src="${BLANK_PIXEL}"`
            : `data-blocked-${attr.toLowerCase()}="true"`;
        }
        return full;
      }
    );

    html = html.replace(
      /\bsrcset\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
      (full, dq?: string, sq?: string, uq?: string) => {
        const value = decodeHtmlEntities(dq ?? sq ?? uq ?? '');
        if (/(?:https?:)?\/\//i.test(value)) {
          blockedRemoteCount += 1;
          return 'data-blocked-srcset="true"';
        }
        return full;
      }
    );
  }

  return { html, blockedRemoteCount };
}

export interface InlineCidAsset {
  contentId: string;
  mimeType: string;
  dataBase64: string;
}

export function resolveInlineCidImages(html: string, assets: InlineCidAsset[]): string {
  if (!html || assets.length === 0) return html;
  const lookup = new Map<string, InlineCidAsset>();
  for (const asset of assets) {
    const cleanCid = asset.contentId.replace(/^<|>$/g, '').trim().toLowerCase();
    if (cleanCid) lookup.set(cleanCid, asset);
  }

  return html.replace(
    /\bsrc\s*=\s*(?:"cid:([^"]+)"|'cid:([^']+)')/gi,
    (full, dq?: string, sq?: string) => {
      const cid = (dq ?? sq ?? '').trim().toLowerCase();
      const asset = lookup.get(cid);
      if (!asset) return full;
      const mime = /^image\/[a-z0-9.+-]+$/i.test(asset.mimeType) ? asset.mimeType : 'image/png';
      return `src="data:${mime};base64,${asset.dataBase64}"`;
    }
  );
}
