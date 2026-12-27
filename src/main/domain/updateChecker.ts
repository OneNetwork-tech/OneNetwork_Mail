import type { AppUpdateCheckResult } from '../../shared/types';

export function compareSemver(a: string, b: string): number {
  const parse = (v: string): [number, number, number] => {
    const clean = v.trim().replace(/^v/i, '').split('-')[0];
    const [maj = 0, min = 0, pat = 0] = clean.split('.').map((n) => Number(n) || 0);
    return [maj, min, pat];
  };
  const [aMaj, aMin, aPat] = parse(a);
  const [bMaj, bMin, bPat] = parse(b);
  if (aMaj !== bMaj) return aMaj - bMaj;
  if (aMin !== bMin) return aMin - bMin;
  return aPat - bPat;
}

export async function checkForAppUpdates(opts: {
  currentVersion: string;
  feedUrl?: string;
  fetchImpl?: typeof fetch;
}): Promise<AppUpdateCheckResult> {
  const checkedAt = new Date().toISOString();
  const feedUrl = (opts.feedUrl ?? '').trim();

  if (!feedUrl) {
    return {
      currentVersion: opts.currentVersion,
      latestVersion: opts.currentVersion,
      updateAvailable: false,
      releaseUrl: null,
      releaseNotes: 'You are running the latest installed build. Configure a Release Feed URL in Settings to check remote releases automatically.',
      checkedAt
    };
  }

  if (!/^https:\/\//i.test(feedUrl)) {
    return {
      currentVersion: opts.currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: null,
      releaseNotes: null,
      checkedAt,
      error: 'Update feed URL must use https://'
    };
  }

  const fetchFn = opts.fetchImpl ?? fetch;
  try {
    const res = await fetchFn(feedUrl, {
      headers: { Accept: 'application/json', 'User-Agent': `OneNetworkMail/${opts.currentVersion}` },
      signal: AbortSignal.timeout(10_000)
    });
    if (!res.ok) {
      return {
        currentVersion: opts.currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseUrl: null,
        releaseNotes: null,
        checkedAt,
        error: `Update feed returned HTTP ${res.status}`
      };
    }
    const data = (await res.json()) as {
      tag_name?: string;
      version?: string;
      html_url?: string;
      url?: string;
      body?: string;
      notes?: string;
    };
    const latestRaw = (data.tag_name || data.version || '').trim().replace(/^v/i, '');
    if (!latestRaw) {
      return {
        currentVersion: opts.currentVersion,
        latestVersion: null,
        updateAvailable: false,
        releaseUrl: null,
        releaseNotes: null,
        checkedAt,
        error: 'Update feed response did not include a version'
      };
    }
    const updateAvailable = compareSemver(opts.currentVersion, latestRaw) < 0;
    const rawUrl = data.html_url || data.url || null;
    const safeUrl = rawUrl && /^https:\/\//i.test(rawUrl) ? rawUrl : null;
    return {
      currentVersion: opts.currentVersion,
      latestVersion: latestRaw,
      updateAvailable,
      releaseUrl: safeUrl,
      releaseNotes: (data.body || data.notes || '').slice(0, 600) || null,
      checkedAt
    };
  } catch (err) {
    return {
      currentVersion: opts.currentVersion,
      latestVersion: null,
      updateAvailable: false,
      releaseUrl: null,
      releaseNotes: null,
      checkedAt,
      error: err instanceof Error ? err.message : 'Network offline'
    };
  }
}
