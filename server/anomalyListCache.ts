import crypto from 'crypto';
import { promisify } from 'util';
import zlib from 'zlib';
import type { Request, Response } from 'express';
import type { AppDatabase } from './db';

const gzip = promisify(zlib.gzip);
const brotli = promisify(zlib.brotliCompress);
const gunzip = promisify(zlib.gunzip);

// Every write path either bumps anomalies.updated_at or changes one of the
// hashed columns / photo or user rows, so this stamp changes whenever the
// hydrated list could change. It runs inside PostgreSQL (~25 ms on 30k rows)
// instead of blocking the Node event loop for the full build.
const STAMP_SQL = `
  SELECT
    (SELECT count(*)::text || ':' || coalesce(max(updated_at)::text, '') || ':' ||
       coalesce(sum(hashtextextended(concat_ws('|', id, updated_at, deleted_at,
         created_by, assigned_to, treated_by, validated_by, lat, lng), 0)), 0)::text
     FROM anomalies) AS a,
    (SELECT count(*)::text || ':' || coalesce(max(id), 0)::text || ':' ||
       coalesce(sum(hashtextextended(concat_ws('|', id, anomaly_id, kind), 0)), 0)::text
     FROM photos) AS p,
    (SELECT count(*)::text || ':' ||
       coalesce(sum(hashtextextended(concat_ws('|', id, full_name, role), 0)), 0)::text
     FROM users) AS u
`;

interface CacheEntry {
  stamp: string;
  etag: string;
  gzip: Buffer;
  br: Buffer;
  bytes: number;
}

export interface AnomalyListCacheOptions {
  maxBytes?: number;
}

export interface AnomalyListCache {
  /**
   * Serves the list for `variantKey` from cache (or 304), building it with
   * `build` only when the underlying data changed. Returns false when caching
   * is unavailable (non-PostgreSQL backend) so the caller can fall back.
   */
  serve(
    req: Request,
    res: Response,
    variantKey: string,
    build: () => Promise<unknown>
  ): Promise<boolean>;
  clear(): void;
}

function pickEncoding(req: Request): 'br' | 'gzip' | 'identity' {
  const accepted = req.acceptsEncodings(['br', 'gzip', 'identity']);
  return accepted === 'br' || accepted === 'gzip' ? accepted : 'identity';
}

function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  return header
    .split(',')
    .map((t) => t.trim())
    .some((t) => t === '*' || t === etag || t.replace(/^W\//, '') === etag.replace(/^W\//, ''));
}

export function createAnomalyListCache(
  db: AppDatabase,
  options: AnomalyListCacheOptions = {}
): AnomalyListCache {
  const maxBytes = options.maxBytes ?? 64 * 1024 * 1024;
  const entries = new Map<string, CacheEntry>();
  const inflight = new Map<string, Promise<CacheEntry>>();
  let totalBytes = 0;

  function remember(key: string, entry: CacheEntry) {
    const prev = entries.get(key);
    if (prev) {
      totalBytes -= prev.bytes;
      entries.delete(key);
    }
    if (entry.bytes > maxBytes) return;
    entries.set(key, entry);
    totalBytes += entry.bytes;
    for (const [k, e] of entries) {
      if (totalBytes <= maxBytes) break;
      entries.delete(k);
      totalBytes -= e.bytes;
    }
  }

  async function buildEntry(
    key: string,
    stamp: string,
    etag: string,
    build: () => Promise<unknown>
  ): Promise<CacheEntry> {
    const payload = Buffer.from(JSON.stringify(await build()));
    const [gz, br] = await Promise.all([
      gzip(payload, { level: 6 }),
      brotli(payload, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 5,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: payload.length,
        },
      }),
    ]);
    const entry: CacheEntry = { stamp, etag, gzip: gz, br, bytes: gz.length + br.length };
    remember(key, entry);
    return entry;
  }

  async function send(req: Request, res: Response, entry: CacheEntry) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('ETag', entry.etag);
    res.vary('Accept-Encoding');
    const encoding = pickEncoding(req);
    let body: Buffer;
    if (encoding === 'br') body = entry.br;
    else if (encoding === 'gzip') body = entry.gzip;
    else body = await gunzip(entry.gzip);
    if (encoding !== 'identity') res.setHeader('Content-Encoding', encoding);
    res.setHeader('Content-Length', String(body.length));
    res.status(200).end(req.method === 'HEAD' ? undefined : body);
  }

  return {
    async serve(req, res, variantKey, build) {
      if (!db.pool) return false;
      const row = await db.get<{ a: string; p: string; u: string }>(STAMP_SQL);
      const stamp = `${row?.a}|${row?.p}|${row?.u}`;
      const etag = `W/"al-${crypto
        .createHash('sha1')
        .update(`${variantKey}\n${stamp}`)
        .digest('base64url')}"`;

      if (etagMatches(req.headers['if-none-match'], etag)) {
        res.setHeader('Cache-Control', 'private, no-cache');
        res.setHeader('ETag', etag);
        res.vary('Accept-Encoding');
        res.status(304).end();
        return true;
      }

      const cached = entries.get(variantKey);
      if (cached && cached.stamp === stamp) {
        entries.delete(variantKey);
        entries.set(variantKey, cached);
        await send(req, res, cached);
        return true;
      }

      const flightKey = `${variantKey}\n${stamp}`;
      let pending = inflight.get(flightKey);
      if (!pending) {
        pending = buildEntry(variantKey, stamp, etag, build).finally(() => {
          inflight.delete(flightKey);
        });
        inflight.set(flightKey, pending);
      }
      await send(req, res, await pending);
      return true;
    },
    clear() {
      entries.clear();
      totalBytes = 0;
    },
  };
}
