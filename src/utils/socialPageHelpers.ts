import type {
  AnomalyRecord,
  CirconscriptionId,
  SocialPageRecord,
  SocialPlatform,
  WeekId,
} from '../types/anomaly';

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'igshid',
  'igsh',
  'mibextid',
  'ref',
  'refsrc',
  's',
  'si',
  't',
  'rdid',
  'share_url',
  'paipv',
  'eav',
  '_rdr',
  'hrc',
]);

export function normalizeSocialPageUrlClient(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    const host = parsed.hostname
      .toLowerCase()
      .replace(/^(?:www|m|mobile|web|mbasic)\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '');
    const keptParams: [string, string][] = [];
    parsed.searchParams.forEach((value, key) => {
      const lower = key.toLowerCase();
      if (lower.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lower)) return;
      keptParams.push([lower, value]);
    });
    keptParams.sort(
      (a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])
    );
    const qs = keptParams.length
      ? `?${keptParams.map(([k, v]) => `${k}=${v}`).join('&')}`
      : '';
    return `${host}${pathname}${qs}`.toLowerCase();
  } catch {
    return trimmed.toLowerCase().replace(/#.*$/, '').replace(/\/+$/, '');
  }
}

export function detectSocialPlatformFromUrl(raw: string): SocialPlatform | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const host = new URL(withScheme).hostname.toLowerCase();
    if (host.includes('facebook.com') || host.includes('fb.com') || host.includes('fb.watch')) {
      return 'facebook';
    }
    if (host.includes('instagram.com') || host.includes('instagr.am')) {
      return 'instagram';
    }
    if (host.includes('tiktok.com')) {
      return 'tiktok';
    }
    if (host === 'x.com' || host.endsWith('.x.com') || host.includes('twitter.com')) {
      return 'x';
    }
    return null;
  } catch {
    return null;
  }
}

export function ensureHttpScheme(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export interface SocialPageComputedStats {
  reported: number;
  treated: number;
  untreated: number;
}

export function getSocialPageCountsForPeriod(
  page: SocialPageRecord,
  period: 'all' | 'week',
  currentWeek: WeekId,
  fallbackAnomalies: AnomalyRecord[]
): SocialPageComputedStats {
  if (period === 'all') {
    if (typeof page.reportedCount === 'number') {
      return {
        reported: page.reportedCount,
        treated: page.treatedCount ?? 0,
        untreated:
          page.untreatedCount ??
          Math.max(0, page.reportedCount - (page.treatedCount ?? 0)),
      };
    }
    const subset = fallbackAnomalies.filter((a) => a.sourcePageId === page.id);
    const treated = subset.filter((a) => a.status === 'treated').length;
    return {
      reported: subset.length,
      treated,
      untreated: subset.length - treated,
    };
  }

  if (typeof page.weekReportedCount === 'number') {
    return {
      reported: page.weekReportedCount,
      treated: page.weekTreatedCount ?? 0,
      untreated:
        page.weekUntreatedCount ??
        Math.max(0, page.weekReportedCount - (page.weekTreatedCount ?? 0)),
    };
  }
  const subset = fallbackAnomalies.filter(
    (a) => a.sourcePageId === page.id && a.week === currentWeek
  );
  const treated = subset.filter((a) => a.status === 'treated').length;
  return {
    reported: subset.length,
    treated,
    untreated: subset.length - treated,
  };
}

export function filterSocialPagesForScope(
  pages: SocialPageRecord[],
  scope: {
    all: boolean;
    circonscriptions: CirconscriptionId[];
    communes: string[];
  } | null
): SocialPageRecord[] {
  const circSet = new Set(scope?.circonscriptions ?? []);
  const communeSet = new Set(scope?.communes ?? []);
  return pages.filter((p) => {
    if (!p.active) return false;
    const circ = p.circonscription;
    const com = (p.commune || '').trim();
    if (!circ || !com) return false;
    if (!scope || scope.all) return true;
    return circSet.has(circ) && communeSet.has(com);
  });
}

export function formatDisplayUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const cleanHost = parsed.hostname.replace(/^www\./i, '');
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
    const query = parsed.search || '';
    return `${cleanHost}${cleanPath}${query}`;
  } catch {
    return rawUrl;
  }
}
