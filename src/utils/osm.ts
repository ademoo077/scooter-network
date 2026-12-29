/**
 * Geocoding helpers backed by OpenStreetMap data — no paid API key required.
 * Search/reverse requests go through our own /api/geo proxy so Nominatim receives
 * a valid User-Agent. Street tiles come from tile.openstreetmap.org and imagery
 * from Esri (see OsMap.tsx).
 */

import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import { CirconscriptionId, GpsBoundsConfig } from '../types/anomaly';
import { api, ApiError, isOfflineNetworkError } from './api';

export const ALGIERS_BOUNDS = {
  north: 36.86,
  south: 36.62,
  west: 2.8,
  east: 3.42,
} as const;

let activeBounds: GpsBoundsConfig = { ...ALGIERS_BOUNDS };
let enforceBounds = true;

export function isValidGpsBounds(
  bounds: Partial<GpsBoundsConfig> | null | undefined
): bounds is GpsBoundsConfig {
  if (!bounds) return false;
  const { north, south, west, east } = bounds;
  return (
    typeof north === 'number' &&
    typeof south === 'number' &&
    typeof west === 'number' &&
    typeof east === 'number' &&
    Number.isFinite(north) &&
    Number.isFinite(south) &&
    Number.isFinite(west) &&
    Number.isFinite(east) &&
    north > south &&
    east > west
  );
}

export function getActiveAlgiersBounds(): GpsBoundsConfig {
  return { ...activeBounds };
}

export function isGpsBoundsEnforced(): boolean {
  return enforceBounds;
}

export function setActiveAlgiersBounds(
  bounds?: Partial<GpsBoundsConfig> | null,
  enforce?: boolean
): void {
  if (isValidGpsBounds(bounds)) {
    activeBounds = {
      north: bounds.north,
      south: bounds.south,
      west: bounds.west,
      east: bounds.east,
    };
  } else {
    activeBounds = { ...ALGIERS_BOUNDS };
  }
  enforceBounds = enforce !== false;
}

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
  if (
    !Number.isFinite(point.lat) ||
    !Number.isFinite(point.lng) ||
    point.lat < -90 ||
    point.lat > 90 ||
    point.lng < -180 ||
    point.lng > 180
  ) {
    return false;
  }
  if (!enforceBounds) {
    return true;
  }
  return (
    point.lat <= activeBounds.north &&
    point.lat >= activeBounds.south &&
    point.lng <= activeBounds.east &&
    point.lng >= activeBounds.west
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

  const viewbox = `${activeBounds.west},${activeBounds.north},${activeBounds.east},${activeBounds.south}`;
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

function isValidLatLngPair(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    (lat !== 0 || lng !== 0)
  );
}

/**
 * Extracts GPS coordinates locally from raw "lat, lng" strings or full
 * Google Maps / OpenStreetMap / geo: URLs (works offline).
 */
export function extractCoordinatesFromGpsInput(
  rawInput: string
): { lat: number; lng: number; label?: string } | null {
  const raw = rawInput.trim();
  if (!raw) return null;

  const decoded = raw.replace(/%2C/gi, ',').replace(/%2B/gi, '+');

  // 1. Exact Google Maps pin (!3dLAT!4dLNG)
  const pinMatch = decoded.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLngPair(lat, lng)) {
      const placeMatch = decoded.match(/\/maps\/place\/([^/@?]+)/i);
      const label = placeMatch?.[1]
        ? decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim()
        : undefined;
      return { lat, lng, label };
    }
  }

  // 2. Google Maps @LAT,LNG
  const atMatch = decoded.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?:[,zma/]|$)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLngPair(lat, lng)) {
      const placeMatch = decoded.match(/\/maps\/place\/([^/@?]+)/i);
      const label = placeMatch?.[1]
        ? decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim()
        : undefined;
      return { lat, lng, label };
    }
  }

  // 3. Query params (q=, ll=, center=, destination=, etc.)
  const qMatch = decoded.match(
    /[?&](?:q|query|ll|sll|center|destination|daddr|saddr|viewpoint)=(-?\d{1,2}\.\d{3,})[,\s+]+(-?\d{1,3}\.\d{3,})/i
  );
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (isValidLatLngPair(lat, lng)) return { lat, lng };
  }

  // 4. OpenStreetMap & geo: links
  const osmMlat = decoded.match(/[?&#]mlat=(-?\d{1,2}\.\d+)[^#]*?mlon=(-?\d{1,3}\.\d+)/i);
  if (osmMlat) {
    const lat = Number(osmMlat[1]);
    const lng = Number(osmMlat[2]);
    if (isValidLatLngPair(lat, lng)) return { lat, lng };
  }
  const osmHash = decoded.match(/#map=\d+\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)/i);
  if (osmHash) {
    const lat = Number(osmHash[1]);
    const lng = Number(osmHash[2]);
    if (isValidLatLngPair(lat, lng)) return { lat, lng };
  }
  const geoMatch = decoded.match(/^geo:(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/i);
  if (geoMatch) {
    const lat = Number(geoMatch[1]);
    const lng = Number(geoMatch[2]);
    if (isValidLatLngPair(lat, lng)) return { lat, lng };
  }

  // 5. Raw decimal coordinates ("36.7538, 3.0588", "(36.7538 3.0588)")
  const rawCoordsMatch = decoded.match(
    /^\s*\(?\s*(?:lat(?:itude)?\s*[:=]?\s*)?(-?\d{1,2}\.\d{3,})\s*[,;\s/]+\s*(?:lon|lng|longitude\s*[:=]?\s*)?(-?\d{1,3}\.\d{3,})\s*\)?\s*$/i
  );
  if (rawCoordsMatch) {
    const lat = Number(rawCoordsMatch[1]);
    const lng = Number(rawCoordsMatch[2]);
    if (isValidLatLngPair(lat, lng)) return { lat, lng };
  }

  return null;
}

export function looksLikeGpsLinkOrCoords(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (!trimmed) return false;
  if (/https?:\/\/\S+/i.test(trimmed)) return true;
  return extractCoordinatesFromGpsInput(trimmed) !== null;
}

/**
 * Resolves either raw coordinates, a full Google Maps / OSM URL, or a short
 * Google Maps link (e.g. https://maps.app.goo.gl/...) via /api/geo/resolve-link.
 */
export async function resolveGpsLinkOrCoords(rawInput: string): Promise<{
  lat: number;
  lng: number;
  label?: string;
  resolvedUrl?: string;
}> {
  const local = extractCoordinatesFromGpsInput(rawInput);
  if (local) return local;

  const urlMatch = rawInput.trim().match(/https?:\/\/\S+/i);
  if (!urlMatch) {
    throw new Error(
      'Collez un lien GPS (ex. https://maps.app.goo.gl/...) ou des coordonnées (ex. 36.7538, 3.0588).'
    );
  }

  try {
    const resolved = await api.resolveMapsLink(urlMatch[0]);
    return {
      lat: resolved.lat,
      lng: resolved.lng,
      label: resolved.label,
      resolvedUrl: resolved.resolvedUrl,
    };
  } catch (err) {
    if (isOfflineNetworkError(err)) {
      throw new Error(
        'Connexion internet requise pour résoudre un lien court GPS. Saisissez les coordonnées ou placez le point sur la carte.'
      );
    }
    if (err instanceof ApiError) {
      throw new Error(err.message);
    }
    throw new Error('Impossible de détecter la position depuis ce lien GPS.');
  }
}
