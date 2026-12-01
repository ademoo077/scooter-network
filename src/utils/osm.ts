/**
 * Geocoding helpers backed by OpenStreetMap data — no paid API key required.
 * Search/reverse requests go through our own /api/geo proxy so Nominatim receives
 * a valid User-Agent. Tiles are served by CARTO / Esri (see OsMap.tsx), never by
 * the volunteer-run tile.openstreetmap.org servers.
 */

import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import { CirconscriptionId } from '../types/anomaly';

export const ALGIERS_BOUNDS = {
  north: 36.86,
  south: 36.62,
  west: 2.8,
  east: 3.35,
} as const;

export const ALGIERS_CENTER: [number, number] = [36.7538, 3.0588];

export interface OsmSearchResult {
  placeId: string;
  displayName: string;
  shortName: string;
  lat: number;
  lng: number;
  type: string;
}

export interface OsmReverseResult {
  displayName: string;
  lat: number;
  lng: number;
  osmId: string;
  road: string;
  houseNumber: string;
  commune: string;
  postcode: string;
  address: Record<string, string>;
}

const GEO_CACHE_KEY = 'wilaya_alger_osm_geocache_v1';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_REQUEST_INTERVAL_MS = 1100;

let lastRequestAt = 0;
let memoryCache: Record<string, unknown> | null = null;

function readCache(): Record<string, unknown> {
  if (memoryCache) return memoryCache;
  try {
    const raw = window.localStorage.getItem(GEO_CACHE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const now = Date.now();
    memoryCache = {};
    for (const [key, value] of Object.entries(parsed)) {
      const entry = value as { cachedAt?: number };
      if (
        entry &&
        typeof entry.cachedAt === 'number' &&
        now - entry.cachedAt < CACHE_TTL_MS
      ) {
        memoryCache[key] = value;
      }
    }
  } catch {
    memoryCache = {};
  }
  return memoryCache;
}

function cacheGet<T>(key: string): T | undefined {
  return readCache()[key] as T | undefined;
}

function cacheSet<T>(key: string, value: T & { cachedAt: number }): void {
  const cache = readCache();
  cache[key] = value;
  try {
    window.localStorage.setItem(GEO_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // Storage full or unavailable — keep in-memory cache only.
  }
}

export interface CachedOsmPoint {
  lat: number;
  lng: number;
  formattedAddress?: string;
  placeId?: string;
  cachedAt: number;
}

export function loadOsmCache(): Record<string, CachedOsmPoint> {
  return readCache() as Record<string, CachedOsmPoint>;
}

export function saveOsmCacheEntry(
  key: string,
  entry: Omit<CachedOsmPoint, 'cachedAt'>
): void {
  cacheSet(key, { ...entry, cachedAt: Date.now() });
}

async function geoFetch(path: string, signal?: AbortSignal): Promise<Response> {
  const wait = Math.max(0, MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt));
  if (wait > 0) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, wait));
  }
  lastRequestAt = Date.now();
  return fetch(path, {
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'XMLHttpRequest' },
    signal,
  });
}

export function isInAlgiers(point: { lat: number; lng: number }): boolean {
  return (
    point.lat <= ALGIERS_BOUNDS.north &&
    point.lat >= ALGIERS_BOUNDS.south &&
    point.lng <= ALGIERS_BOUNDS.east &&
    point.lng >= ALGIERS_BOUNDS.west
  );
}

export function normalizeOsmText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

/** Best-effort mapping of a free-text address to one of the 14 administrative circonscriptions. */
export function matchAlgiersAdminFromText(text: string): {
  circonscription?: CirconscriptionId;
  commune?: string;
} {
  const normalized = normalizeOsmText(text);
  for (const circ of CIRCONSCRIPTIONS) {
    for (const com of circ.communeDetails) {
      if (
        normalized.includes(normalizeOsmText(com.nameFr)) ||
        text.includes(com.nameAr)
      ) {
        return { circonscription: circ.id, commune: com.nameFr };
      }
    }
    if (
      normalized.includes(normalizeOsmText(circ.label)) ||
      text.includes(circ.labelAr)
    ) {
      return { circonscription: circ.id, commune: circ.communes[0] };
    }
  }
  return {};
}

export async function searchOsmPlaces(
  query: string,
  signal?: AbortSignal
): Promise<OsmSearchResult[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const cacheKey = `search:${normalizeOsmText(trimmed)}`;
  const cached = cacheGet<{ results: OsmSearchResult[] }>(cacheKey);
  if (cached) return cached.results;

  const viewbox = `${ALGIERS_BOUNDS.west},${ALGIERS_BOUNDS.north},${ALGIERS_BOUNDS.east},${ALGIERS_BOUNDS.south}`;
  const url =
    '/api/geo/search?' +
    new URLSearchParams({
      q: trimmed,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
      bounded: '1',
      viewbox,
      countrycodes: 'dz',
    });

  const res = await geoFetch(url, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!res.ok) throw new Error(`Geo proxy ${res.status}`);
  const rows = (await res.json()) as {
    place_id?: number;
    osm_type?: string;
    osm_id?: number;
    display_name?: string;
    lat?: string;
    lon?: string;
    type?: string;
  }[];
  const results: OsmSearchResult[] = rows
    .map((row) => {
      const lat = Number(row.lat);
      const lng = Number(row.lon);
      const displayName = row.display_name ?? '';
      return {
        placeId: `${row.osm_type ?? 'node'}/${row.osm_id ?? row.place_id ?? ''}`,
        displayName,
        shortName: displayName.split(',').slice(0, 2).join(',').trim(),
        lat,
        lng,
        type: row.type ?? '',
      };
    })
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng) && isInAlgiers(r));
  cacheSet(cacheKey, { results, cachedAt: Date.now() });
  return results;
}

export async function reverseGeocodeOsm(
  lat: number,
  lng: number,
  signal?: AbortSignal
): Promise<OsmReverseResult> {
  const cacheKey = `reverse:${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = cacheGet<{ result: OsmReverseResult }>(cacheKey);
  if (cached) return cached.result;

  const url =
    '/api/geo/reverse?' +
    new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '18',
    });

  const res = await geoFetch(url, signal);
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  if (!res.ok) throw new Error(`Geo proxy ${res.status}`);
  const row = (await res.json()) as {
    display_name?: string;
    lat?: string;
    lon?: string;
    osm_type?: string;
    osm_id?: number;
    address?: Record<string, string>;
    error?: string;
  };
  if (row.error) throw new Error(row.error);
  const address = row.address ?? {};
  const result: OsmReverseResult = {
    displayName: row.display_name ?? '',
    lat: Number(row.lat ?? lat),
    lng: Number(row.lon ?? lng),
    osmId: `${row.osm_type ?? 'node'}/${row.osm_id ?? ''}`,
    road: address.road || address.pedestrian || address.footway || address.steps || '',
    houseNumber: address.house_number ?? '',
    commune:
      address.city ||
      address.town ||
      address.village ||
      address.municipality ||
      address.county ||
      '',
    postcode: address.postcode ?? '',
    address,
  };
  cacheSet(cacheKey, { result, cachedAt: Date.now() });
  return result;
}

/** Build a short, human-friendly street label from a Nominatim reverse result. */
export function formatOsmStreet(result: OsmReverseResult): string {
  const street = [result.houseNumber, result.road]
    .filter(Boolean)
    .join(' ')
    .trim();
  if (street) {
    const commune = result.commune && !street.toLowerCase().includes(result.commune.toLowerCase())
      ? `, ${result.commune}`
      : '';
    return `${street}${commune}`;
  }
  return result.displayName.split(',').slice(0, 4).join(',').trim();
}
