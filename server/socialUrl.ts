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

/**
 * Canonicalizes a social media page or post URL so duplicate checks catch
 * mobile/desktop variants (www., m., mobile., web., mbasic.), trailing slashes,
 * hash fragments, and tracking query parameters while keeping meaningful IDs
 * (such as ?id=, ?story_fbid=, ?fbid=, ?v=).
 */
export function normalizeSocialUrl(raw: string): string {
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
