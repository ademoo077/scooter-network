import dns from 'dns/promises';
import net from 'net';
import { Router } from 'express';

const NOMINATIM_BASE = 'https://nominatim.openstreetmap.org';
// Nominatim requires a real User-Agent or Referer. Browsers cannot set a custom
// User-Agent, so geocoding goes through this server proxy with an identifying UA.
const USER_AGENT =
  'Wilaya-Alger-Voirie/1.0 (application interne_cellule_numerisation; contact: numerisation@wilaya.dz)';
const BROWSER_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 2000;
const MIN_REQUEST_INTERVAL_MS = 1100;
const WILAYA_VIEWBOX = '2.8,36.86,3.35,36.62';

const cache = new Map<string, { value: unknown; cachedAt: number }>();
let lastRequestAt = 0;

// Explicit list: a pattern such as google\.[a-z.]+ also matches hosts anyone
// can register (google.example.io), which turns this proxy into an SSRF vector.
const GOOGLE_MAP_TLDS = new Set([
  'com', 'dz', 'fr', 'be', 'ca', 'ch', 'de', 'es', 'it', 'nl', 'pt', 'ae',
  'co.uk', 'co.ma', 'com.tn', 'com.eg', 'com.sa', 'com.tr', 'com.ly', 'com.qa',
]);

export function isAllowedMapHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.+$/, '');
  if (!host) return false;
  if (
    host === 'maps.app.goo.gl' ||
    host === 'goo.gl' ||
    host === 'g.co' ||
    host === 'osm.org' ||
    host === 'consent.google.com' ||
    host === 'openstreetmap.org' ||
    host === 'www.openstreetmap.org'
  ) {
    return true;
  }
  const google = host.match(/^(?:www\.|maps\.)?google\.(.+)$/);
  return Boolean(google && GOOGLE_MAP_TLDS.has(google[1]));
}

export function isAllowedMapUrl(url: URL): boolean {
  return (
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    !url.username &&
    !url.password &&
    url.port === '' &&
    isAllowedMapHostname(url.hostname)
  );
}

export function isPublicIpAddress(address: string): boolean {
  const ip = address.toLowerCase();
  const mapped = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPublicIpAddress(mapped[1]);
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    return !(
      ip === '::' ||
      ip === '::1' ||
      /^f[cd]/.test(ip) ||
      /^fe[89ab]/.test(ip) ||
      /^ff/.test(ip) ||
      ip.startsWith('64:ff9b:') ||
      ip.startsWith('2001:db8:')
    );
  }
  return false;
}

async function resolvesToPublicAddresses(hostname: string): Promise<boolean> {
  try {
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    return records.length > 0 && records.every((r) => isPublicIpAddress(r.address));
  } catch {
    return false;
  }
}

function parseValidLatLng(latRaw: string, lngRaw: string): { lat: number; lng: number } | null {
  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

function decodeHtmlAndEscapes(input: string): string {
  return input
    .replace(/\\u0026/gi, '&')
    .replace(/\\u003d/gi, '=')
    .replace(/\\u002f/gi, '/')
    .replace(/&amp;/gi, '&')
    .replace(/%2C/gi, ',')
    .replace(/%2B/gi, '+')
    .replace(/%20/gi, ' ');
}

export function extractCoordinatesFromMapText(raw: string): { lat: number; lng: number } | null {
  if (!raw) return null;
  const variants = [raw, decodeHtmlAndEscapes(raw)];

  for (const text of variants) {
    // 1. Exact Google Maps pin (!3dLAT!4dLNG)
    const pinMatch = text.match(/!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
    if (pinMatch) {
      const parsed = parseValidLatLng(pinMatch[1], pinMatch[2]);
      if (parsed) return parsed;
    }

    // 2. Google Maps viewport/place (@LAT,LNG)
    const atMatch = text.match(/@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?:[,zma/]|$)/);
    if (atMatch) {
      const parsed = parseValidLatLng(atMatch[1], atMatch[2]);
      if (parsed) return parsed;
    }

    // 3. Query params (?q=LAT,LNG, ll=, sll=, center=, destination=, viewpoint=)
    const qMatch = text.match(
      /[?&](?:q|query|ll|sll|center|destination|daddr|saddr|viewpoint)=(-?\d{1,2}\.\d{3,})[,\s+]+(-?\d{1,3}\.\d{3,})/i
    );
    if (qMatch) {
      const parsed = parseValidLatLng(qMatch[1], qMatch[2]);
      if (parsed) return parsed;
    }

    // 4. Google Maps /search/LAT,LNG or /place/LAT,LNG
    const pathMatch = text.match(
      /\/(?:search|place)\/(-?\d{1,2}\.\d{3,})[,\s+]+(-?\d{1,3}\.\d{3,})/i
    );
    if (pathMatch) {
      const parsed = parseValidLatLng(pathMatch[1], pathMatch[2]);
      if (parsed) return parsed;
    }

    // 5. OpenStreetMap links (mlat/mlon or #map=zoom/lat/lng)
    const osmMlat = text.match(/[?&#]mlat=(-?\d{1,2}\.\d+)[^#]*?mlon=(-?\d{1,3}\.\d+)/i);
    if (osmMlat) {
      const parsed = parseValidLatLng(osmMlat[1], osmMlat[2]);
      if (parsed) return parsed;
    }
    const osmHash = text.match(/#map=\d+\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)/i);
    if (osmHash) {
      const parsed = parseValidLatLng(osmHash[1], osmHash[2]);
      if (parsed) return parsed;
    }

    // 6. Google Maps staticmap or embedded APP_INITIALIZATION_STATE coordinates in HTML
    const staticMapMatch = text.match(
      /staticmap\?[^"'\s]*?center=(-?\d{1,2}\.\d{3,})[,\s]+(-?\d{1,3}\.\d{3,})/i
    );
    if (staticMapMatch) {
      const parsed = parseValidLatLng(staticMapMatch[1], staticMapMatch[2]);
      if (parsed) return parsed;
    }

    const appInitMatch = text.match(
      /\[\s*null\s*,\s*null\s*,\s*(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})\s*\]/
    );
    if (appInitMatch) {
      const parsed = parseValidLatLng(appInitMatch[1], appInitMatch[2]);
      if (parsed) return parsed;
    }
  }

  return null;
}

function extractPlaceLabelFromMapUrlOrHtml(urlStr: string, html?: string): string | undefined {
  const placeMatch = urlStr.match(/\/maps\/place\/([^/@?]+)/i);
  if (placeMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
      if (decoded && !/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(decoded)) {
        return decoded;
      }
    } catch {
      // ignore malformed URI sequence
    }
  }
  if (html) {
    const ogTitle = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
    const rawTitle = ogTitle?.[1] ?? html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
    if (rawTitle) {
      const cleaned = rawTitle
        .replace(/\s*[·\-–|]\s*Google Maps.*$/i, '')
        .replace(/^Google Maps\s*$/i, '')
        .trim();
      if (cleaned) return cleaned;
    }
  }
  return undefined;
}

async function fetchNominatim(path: string): Promise<unknown> {
  const now = Date.now();
  const cached = cache.get(path);
  if (cached) {
    if (now - cached.cachedAt < CACHE_TTL_MS) {
      cache.delete(path);
      cache.set(path, cached);
      return cached.value;
    }
    cache.delete(path);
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

  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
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

  router.get('/resolve-link', async (req, res) => {
    const rawInput = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    if (!rawInput || rawInput.length > 2000) {
      res.status(400).json({
        code: 'INVALID_MAP_URL',
        error: 'Veuillez fournir un lien GPS valide.',
      });
      return;
    }

    const urlMatch = rawInput.match(/https?:\/\/\S+/i);
    const initialUrlStr = urlMatch ? urlMatch[0] : rawInput;

    let parsedInitial: URL;
    try {
      parsedInitial = new URL(initialUrlStr);
    } catch {
      res.status(400).json({
        code: 'INVALID_MAP_URL',
        error: 'Format de lien GPS invalide.',
      });
      return;
    }

    if (!isAllowedMapUrl(parsedInitial)) {
      res.status(400).json({
        code: 'UNSUPPORTED_MAP_HOST',
        error:
          'Domaine non supporté. Utilisez un lien Google Maps (maps.app.goo.gl, google.com/maps) ou OpenStreetMap.',
      });
      return;
    }

    const directCoords = extractCoordinatesFromMapText(parsedInitial.toString());
    if (directCoords) {
      res.json({
        ok: true,
        lat: directCoords.lat,
        lng: directCoords.lng,
        resolvedUrl: parsedInitial.toString(),
        label: extractPlaceLabelFromMapUrlOrHtml(parsedInitial.toString()),
      });
      return;
    }

    try {
      let currentUrl = parsedInitial.toString();
      let htmlBody = '';

      for (let hop = 0; hop < 6; hop += 1) {
        const currentParsed = new URL(currentUrl);
        if (currentParsed.hostname.toLowerCase() === 'consent.google.com') {
          const cont = currentParsed.searchParams.get('continue');
          if (cont) {
            const contParsed = new URL(cont);
            if (isAllowedMapUrl(contParsed)) {
              currentUrl = contParsed.toString();
              const contCoords = extractCoordinatesFromMapText(currentUrl);
              if (contCoords) {
                res.json({
                  ok: true,
                  lat: contCoords.lat,
                  lng: contCoords.lng,
                  resolvedUrl: currentUrl,
                  label: extractPlaceLabelFromMapUrlOrHtml(currentUrl),
                });
                return;
              }
            }
          }
        }

        if (!(await resolvesToPublicAddresses(currentParsed.hostname))) {
          res.status(400).json({
            code: 'UNSUPPORTED_MAP_HOST',
            error: 'Le domaine du lien ne pointe pas vers une adresse publique.',
          });
          return;
        }

        const response = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': BROWSER_USER_AGENT,
            'Accept-Language': 'fr,en;q=0.9',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
          signal: AbortSignal.timeout(8000),
        });

        if (response.status >= 300 && response.status < 400) {
          const locationHeader = response.headers.get('location');
          if (!locationHeader) break;
          const nextUrl = new URL(locationHeader, currentUrl);
          if (!isAllowedMapUrl(nextUrl)) {
            res.status(400).json({
              code: 'UNSUPPORTED_REDIRECT_HOST',
              error: 'La redirection du lien pointe vers un domaine non autorisé.',
            });
            return;
          }
          currentUrl = nextUrl.toString();
          const hopCoords = extractCoordinatesFromMapText(currentUrl);
          if (hopCoords) {
            res.json({
              ok: true,
              lat: hopCoords.lat,
              lng: hopCoords.lng,
              resolvedUrl: currentUrl,
              label: extractPlaceLabelFromMapUrlOrHtml(currentUrl),
            });
            return;
          }
          continue;
        }

        if (response.ok) {
          htmlBody = (await response.text()).slice(0, 512_000);
          // Check meta refresh or canonical link inside HTML
          const canonicalMatch =
            htmlBody.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) ||
            htmlBody.match(/<meta[^>]+http-equiv=["']refresh["'][^>]+content=["'][^"']*url=([^"'\s>]+)/i);
          if (canonicalMatch?.[1]) {
            const decodedHref = decodeHtmlAndEscapes(canonicalMatch[1]);
            const canonicalCoords = extractCoordinatesFromMapText(decodedHref);
            if (canonicalCoords) {
              res.json({
                ok: true,
                lat: canonicalCoords.lat,
                lng: canonicalCoords.lng,
                resolvedUrl: decodedHref,
                label: extractPlaceLabelFromMapUrlOrHtml(decodedHref, htmlBody),
              });
              return;
            }
          }
        }
        break;
      }

      const finalCoords =
        extractCoordinatesFromMapText(currentUrl) ??
        extractCoordinatesFromMapText(htmlBody);
      if (finalCoords) {
        res.json({
          ok: true,
          lat: finalCoords.lat,
          lng: finalCoords.lng,
          resolvedUrl: currentUrl,
          label: extractPlaceLabelFromMapUrlOrHtml(currentUrl, htmlBody),
        });
        return;
      }

      res.status(422).json({
        code: 'COORDINATES_NOT_FOUND',
        error:
          'Impossible d’extraire la position GPS depuis ce lien. Ouvrez le lien dans Google Maps puis copiez l’URL complète ou les coordonnées.',
      });
    } catch {
      res.status(502).json({
        code: 'LINK_RESOLVE_ERROR',
        error: 'Impossible de résoudre ce lien GPS pour le moment.',
      });
    }
  });

  return router;
}
