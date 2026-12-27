export interface ParsedUnsubscribe {
  url: string | null;
  oneClickPost: boolean;
}

export function parseListUnsubscribeHeader(
  listUnsubscribe?: string | null,
  listUnsubscribePost?: string | null
): ParsedUnsubscribe {
  if (!listUnsubscribe) {
    return { url: null, oneClickPost: false };
  }

  // Prefer https:// or http:// URL inside <...> over mailto:
  const matches = Array.from(listUnsubscribe.matchAll(/<([^>]+)>/g)).map((m) => m[1].trim());
  const httpUrl = matches.find((u) => /^https?:\/\//i.test(u)) ?? null;
  const fallbackMailto = matches.find((u) => /^mailto:/i.test(u)) ?? null;
  const url = httpUrl ?? fallbackMailto;

  const oneClickPost =
    Boolean(httpUrl) &&
    Boolean(listUnsubscribePost && /List-Unsubscribe\s*=\s*One-Click/i.test(listUnsubscribePost));

  return { url, oneClickPost };
}

export async function executeOneClickUnsubscribe(
  url: string,
  oneClickPost: boolean,
  openBrowser: (targetUrl: string) => Promise<void> | void,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; method: 'post' | 'browser'; message: string }> {
  if (oneClickPost && /^https:\/\//i.test(url)) {
    try {
      const res = await fetchImpl(url, {
        method: 'POST',
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'List-Unsubscribe=One-Click'
      });
      if (res.ok) {
        return {
          ok: true,
          method: 'post',
          message: 'Unsubscribed via RFC 8058 One-Click POST.'
        };
      }
    } catch {
      // Fallback to opening unsubscribe link in browser
    }
  }

  if (/^(?:https?:\/\/|mailto:)/i.test(url)) {
    await openBrowser(url);
    return {
      ok: true,
      method: 'browser',
      message: 'Opened unsubscribe page in your browser.'
    };
  }

  return {
    ok: false,
    method: 'browser',
    message: 'No valid unsubscribe URL found.'
  };
}
