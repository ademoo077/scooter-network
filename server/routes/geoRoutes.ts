import { Router } from 'express';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
// Nominatim requires a real User-Agent or Referer. Browsers cannot set a custom
// User-Agent, so geocoding goes through this server proxy with an identifying UA.
const USER_AGENT =
  'Wilaya-Alger-Voirie/1.0 (application interne_cellule_numerisation; contact: numerisation@wilaya.dz)';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MIN_REQUEST_INTERVAL_MS = 1100;
const WILAYA_VIEWBOX = '2.8,36.86,3.35,36.62';

const cache = new Map<string, { value: unknown; cachedAt: number }>();
let lastRequestAt = 0;

async function fetchNominatim(path: string): Promise<unknown> {
  const cached = cache.get(path);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached.value;
  }

  const wait = Math.max(0, MIN_REQUEST_INTERVAL_MS - (Date.now() - lastRequestAt));
  if (wait > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, wait));
  }
  lastRequestAt = Date.now();

  const response = await fetch(`${NOMINATIM_BASE}${path}`, {
    headers: {
      'User-Agent': USER_AGENT,
      'Accept-Language': 'fr',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw new Error(`Nominatim ${response.status}`);
  }
  const value = (await response.json()) as unknown;
  cache.set(path, { value, cachedAt: Date.now() });
  return value;
}

export function createGeoRouter(): Router {
  const router = Router();

  router.get('/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2) {
      res.json([]);
      return;
    }
    const params = new URLSearchParams({
      q,
      format: 'jsonv2',
      addressdetails: '1',
      limit: '6',
      bounded: '1',
      viewbox: WILAYA_VIEWBOX,
      countrycodes: 'dz',
    });
    try {
      res.json(await fetchNominatim(`/search?${params.toString()}`));
    } catch {
      res.status(502).json({
        code: 'GEO_UPSTREAM_ERROR',
        error: 'Recherche OpenStreetMap indisponible.',
      });
    }
  });

  router.get('/reverse', async (req, res) => {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lon ?? req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      res.status(400).json({
        code: 'INVALID_COORDINATES',
        error: 'Coordonnées invalides.',
      });
      return;
    }
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lng),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '18',
    });
    try {
      res.json(await fetchNominatim(`/reverse?${params.toString()}`));
    } catch {
      res.status(502).json({
        code: 'GEO_UPSTREAM_ERROR',
        error: 'Géocodage inverse OpenStreetMap indisponible.',
      });
    }
  });

  return router;
}
