export interface CachedGeoPoint {
  lat: number;
  lng: number;
  formattedAddress?: string;
  placeId?: string;
  cachedAt: number;
}

export interface CachedGeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
  centerLat: number;
  centerLng: number;
  placeId?: string;
  cachedAt: number;
}

const GEO_CACHE_KEY = 'wilaya_alger_gmp_geocache_v1';
const WILAYA_BOUNDS_CACHE_KEY = 'wilaya_alger_gmp_bounds_v1';
// Per Google Maps Platform Terms of Service, lat/lng caching is limited to 30 consecutive calendar days
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export function dispatchGmpQuotaIfNeeded(err: unknown): boolean {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : JSON.stringify(err ?? '');

  if (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('OVER_QUERY_LIMIT') ||
    message.includes('OverQuotaMapError') ||
    message.includes('QuotaExceededError') ||
    message.includes('429')
  ) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    return true;
  }
  return false;
}

export function loadGeoCache(): Record<string, CachedGeoPoint> {
  try {
    const raw = window.localStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, CachedGeoPoint>;
    const now = Date.now();
    const valid: Record<string, CachedGeoPoint> = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry.lat === 'number' &&
        typeof entry.lng === 'number' &&
        typeof entry.cachedAt === 'number' &&
        now - entry.cachedAt < THIRTY_DAYS_MS
      ) {
        valid[key] = entry;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

export function saveGeoCache(cache: Record<string, CachedGeoPoint>): void {
  try {
    window.localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadWilayaBoundsCache(): CachedGeoBounds | null {
  try {
    const raw = window.localStorage.getItem(WILAYA_BOUNDS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedGeoBounds;
    if (
      parsed &&
      typeof parsed.north === 'number' &&
      typeof parsed.south === 'number' &&
      typeof parsed.east === 'number' &&
      typeof parsed.west === 'number' &&
      typeof parsed.centerLat === 'number' &&
      typeof parsed.centerLng === 'number' &&
      typeof parsed.cachedAt === 'number' &&
      Date.now() - parsed.cachedAt < THIRTY_DAYS_MS
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveWilayaBoundsCache(bounds: CachedGeoBounds): void {
  try {
    window.localStorage.setItem(WILAYA_BOUNDS_CACHE_KEY, JSON.stringify(bounds));
  } catch {
    // Ignore storage quota errors
  }
}

export function isPointInBounds(
  point: { lat: number; lng: number },
  bounds: { north: number; south: number; east: number; west: number }
): boolean {
  return (
    point.lat <= bounds.north &&
    point.lat >= bounds.south &&
    point.lng <= bounds.east &&
    point.lng >= bounds.west
  );
}
