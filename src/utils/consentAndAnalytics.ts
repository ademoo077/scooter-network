export interface CookieConsentPreference {
  status: 'accepted' | 'rejected' | 'custom';
  analytics: boolean;
  updatedAt: string;
  version: 1;
}

const CONSENT_STORAGE_KEY = 'wilaya_cookie_consent_v1';

export function loadConsentPreference(): CookieConsentPreference | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookieConsentPreference>;
    if (
      parsed &&
      (parsed.status === 'accepted' ||
        parsed.status === 'rejected' ||
        parsed.status === 'custom') &&
      typeof parsed.analytics === 'boolean'
    ) {
      return {
        status: parsed.status,
        analytics: parsed.analytics,
        updatedAt: parsed.updatedAt || new Date().toISOString(),
        version: 1,
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function saveConsentPreference(
  status: CookieConsentPreference['status'],
  analytics: boolean
): CookieConsentPreference {
  const next: CookieConsentPreference = {
    status,
    analytics,
    updatedAt: new Date().toISOString(),
    version: 1,
  };
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage may be restricted
  }
  return next;
}

export function isAnalyticsAllowed(): boolean {
  if (typeof navigator !== 'undefined' && navigator.doNotTrack === '1') {
    return false;
  }
  const pref = loadConsentPreference();
  return pref?.analytics === true;
}

export function trackAnalyticsEvent(payload: {
  eventType: 'page_view' | 'cta_click' | 'feature_use';
  path: string;
  label?: string;
}): void {
  if (!isAnalyticsAllowed()) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const deviceType: 'mobile' | 'desktop' =
    typeof window !== 'undefined' && window.innerWidth < 1024
      ? 'mobile'
      : 'desktop';

  try {
    void fetch('/api/analytics/event', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      credentials: 'include',
      keepalive: true,
      body: JSON.stringify({
        eventType: payload.eventType,
        path: payload.path,
        label: payload.label,
        deviceType,
        consentAnalytics: true,
      }),
    }).catch(() => undefined);
  } catch {
    // non-blocking analytics
  }
}

export function updatePageSeoMetadata(options: {
  title: string;
  description: string;
  robots?: string;
}): void {
  if (typeof document === 'undefined') return;
  document.title = options.title;

  const setMeta = (selector: string, attr: string, value: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute(attr, value);
  };

  setMeta('meta[name="description"]', 'content', options.description);
  setMeta('meta[property="og:title"]', 'content', options.title);
  setMeta('meta[property="og:description"]', 'content', options.description);
  setMeta('meta[name="twitter:title"]', 'content', options.title);
  setMeta('meta[name="twitter:description"]', 'content', options.description);
  const ogImageUrl = `${window.location.origin}/og-preview.png`;
  setMeta('meta[property="og:image"]', 'content', ogImageUrl);
  setMeta('meta[name="twitter:image"]', 'content', ogImageUrl);
  if (options.robots) {
    setMeta('meta[name="robots"]', 'content', options.robots);
  }

  const canonicalUrl = `${window.location.origin}${window.location.pathname}`;
  let canonicalEl = document.querySelector('link[rel="canonical"]');
  if (!canonicalEl) {
    canonicalEl = document.createElement('link');
    canonicalEl.setAttribute('rel', 'canonical');
    document.head.appendChild(canonicalEl);
  }
  canonicalEl.setAttribute('href', canonicalUrl);

  let ogUrlEl = document.querySelector('meta[property="og:url"]');
  if (!ogUrlEl) {
    ogUrlEl = document.createElement('meta');
    ogUrlEl.setAttribute('property', 'og:url');
    document.head.appendChild(ogUrlEl);
  }
  ogUrlEl.setAttribute('content', canonicalUrl);
}

export function isSafeExternalUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return false;
  try {
    const parsed = new URL(raw.trim(), window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
