import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword } from '../auth';
import type { AppDatabase } from '../db';
import { getCurrentWeekId } from '../referentiel';
import {
  isAllowedMapHostname,
  isAllowedMapUrl,
  isPublicIpAddress,
} from '../routes/geoRoutes';

const adminUrl = 'postgres://postgres:postgres@localhost:5432/postgres';
const testDbName = 'scooter_list_cache_test';
const testDbUrl = `postgres://postgres:postgres@localhost:5432/${testDbName}`;

async function withAdminPool<T>(fn: (pool: Pool) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: adminUrl, connectionTimeoutMillis: 800 });
  try {
    return await fn(pool);
  } finally {
    await pool.end().catch(() => {});
  }
}

async function dropTestDb(pool: Pool) {
  await pool.query(
    'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
    [testDbName]
  );
  await pool.query(`DROP DATABASE IF EXISTS ${testDbName}`);
}

async function startServer(app: import('express').Express): Promise<{
  server: http.Server;
  baseUrl: string;
}> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

describe('resolve-link SSRF guards', () => {
  it('only accepts real Google / OSM map hosts', () => {
    for (const ok of [
      'maps.app.goo.gl',
      'goo.gl',
      'www.google.com',
      'google.dz',
      'maps.google.fr',
      'www.google.co.uk',
      'google.com.tn',
      'www.openstreetmap.org',
    ]) {
      expect(isAllowedMapHostname(ok), ok).toBe(true);
    }
    for (const bad of [
      'google.ab.io',
      'google.evil.com',
      'www.google.attacker.net',
      'google.localhost',
      'google.internal',
      'evilgoogle.com',
      'openstreetmap.org.evil.com',
      'localhost',
      '127.0.0.1',
    ]) {
      expect(isAllowedMapHostname(bad), bad).toBe(false);
    }
  });

  it('rejects non-default ports, credentials and other schemes', () => {
    expect(isAllowedMapUrl(new URL('https://www.google.com/maps?q=1'))).toBe(true);
    expect(isAllowedMapUrl(new URL('https://www.google.com:3001/maps'))).toBe(false);
    expect(isAllowedMapUrl(new URL('http://goo.gl:8080/x'))).toBe(false);
    expect(isAllowedMapUrl(new URL('https://user:pw@www.google.com/maps'))).toBe(false);
    expect(isAllowedMapUrl(new URL('ftp://www.google.com/maps'))).toBe(false);
    expect(isAllowedMapUrl(new URL('file:///etc/passwd'))).toBe(false);
  });

  it('classifies private, loopback and link-local addresses as non-public', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.10',
      '169.254.169.254',
      '100.110.177.63',
      '0.0.0.0',
      '::1',
      '::ffff:127.0.0.1',
      'fd00::1',
      'fe80::1',
    ]) {
      expect(isPublicIpAddress(ip), ip).toBe(false);
    }
    for (const ip of ['142.250.200.14', '8.8.8.8', '2a00:1450:4007:80f::200e']) {
      expect(isPublicIpAddress(ip), ip).toBe(true);
    }
  });
});

describe('Host header handling', () => {
  const savedEnv = { ...process.env };
  let server: http.Server;
  let baseUrl = '';
  let closeDb: () => Promise<void>;
  let closeHub: () => void;
  let tmpDir = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-host-test-'));
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = '';
    process.env.APP_URL = '';
    process.env.ADMIN_INITIAL_PASSWORD = '';
    const { app, db, telemetryHub } = await createApp({
      databaseUrl: '',
      uploadDir: path.join(tmpDir, 'uploads'),
      disableRateLimit: true,
    });
    closeDb = () => db.close();
    closeHub = () => telemetryHub.close();
    ({ server, baseUrl } = await startServer(app));
  });

  afterAll(async () => {
    process.env = savedEnv;
    closeHub?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb?.();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('never reflects a malformed X-Forwarded-Host into generated URLs', async () => {
    const res = await fetch(`${baseUrl}/robots.txt`, {
      headers: { 'X-Forwarded-Host': 'evil.example"><script>alert(1)</script>' },
    });
    const body = await res.text();
    expect(body).not.toContain('evil.example');
    expect(body).not.toContain('<script>');
    expect(body).toContain('Sitemap: http://localhost:3000/sitemap.xml');
  });

  it('keeps a well-formed forwarded host when APP_URL is not configured', async () => {
    const res = await fetch(`${baseUrl}/robots.txt`, {
      headers: { 'X-Forwarded-Host': 'voirie.example.dz', 'X-Forwarded-Proto': 'https' },
    });
    expect(await res.text()).toContain('Sitemap: https://voirie.example.dz/sitemap.xml');
  });

  it('prefers APP_URL over request headers', async () => {
    process.env.APP_URL = 'https://prod.wilaya-alger.dz';
    try {
      const res = await fetch(`${baseUrl}/robots.txt`, {
        headers: { 'X-Forwarded-Host': 'attacker.example' },
      });
      const body = await res.text();
      expect(body).toContain('https://prod.wilaya-alger.dz/sitemap.xml');
      expect(body).not.toContain('attacker.example');
    } finally {
      process.env.APP_URL = '';
    }
  });
});

describe('GET /api/anomalies cache and filters (PostgreSQL)', () => {
  const savedEnv = { ...process.env };
  let pgAvailable = false;
  let server: http.Server | null = null;
  let baseUrl = '';
  let db: AppDatabase | null = null;
  let closeHub: () => void = () => {};
  let tmpDir = '';
  let adminToken = '';
  let scooterToken = '';

  async function login(username: string, password: string): Promise<string> {
    const res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ username, password }),
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as { sessionToken: string }).sessionToken;
  }

  async function list(token: string, query = '', headers: Record<string, string> = {}) {
    return fetch(`${baseUrl}/api/anomalies${query}`, {
      headers: { Authorization: `Bearer ${token}`, ...headers },
    });
  }

  async function ids(res: Response): Promise<string[]> {
    const body = (await res.json()) as { anomalies: { id: string }[] };
    return body.anomalies.map((a) => a.id).sort();
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-list-cache-test-'));
    pgAvailable = await withAdminPool(async (pool) => {
      try {
        await pool.query('SELECT 1');
        await dropTestDb(pool);
        await pool.query(`CREATE DATABASE ${testDbName}`);
        return true;
      } catch {
        return false;
      }
    });
    if (!pgAvailable) return;

    process.env.NODE_ENV = 'test';
    process.env.ADMIN_INITIAL_PASSWORD = '';
    const created = await createApp({
      databaseUrl: testDbUrl,
      uploadDir: path.join(tmpDir, 'uploads'),
      disableRateLimit: true,
    });
    db = created.db;
    closeHub = () => created.telemetryHub.close();
    ({ server, baseUrl } = await startServer(created.app));

    const hash = await hashPassword('CachePassword16!');
    await db.run(
      `INSERT INTO users (username, full_name, role, password_hash, must_change_password, active)
       VALUES ('cache.admin', 'Cache Admin', 'admin', $1, 0, 1)`,
      [hash]
    );
    const scooter = await db.get<{ id: number }>(
      `INSERT INTO users (username, full_name, role, password_hash, must_change_password, active)
       VALUES ('cache.scooter', 'Cache Scooter', 'scooter', $1, 0, 1) RETURNING id`,
      [hash]
    );
    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary)
       VALUES ($1, 'sidi_mhamed', 'Alger-Centre', 1)`,
      [scooter!.id]
    );
    const week = getCurrentWeekId();
    const rows: Array<[string, string, string, string]> = [
      ['cache-a1', 'sidi_mhamed', 'Alger-Centre', 'untreated'],
      ['cache-a2', 'sidi_mhamed', 'Alger-Centre', 'treated'],
      ['cache-b1', 'bab_el_oued', 'Bab El Oued', 'untreated'],
    ];
    for (const [id, circ, commune, status] of rows) {
      await db.run(
        `INSERT INTO anomalies (id, reference, week, circonscription, commune, type, epic, status)
         VALUES ($1, $1, $2, $3, $4, 'voirie', 'VOIRIE', $5)`,
        [id, week, circ, commune, status]
      );
    }

    adminToken = await login('cache.admin', 'CachePassword16!');
    scooterToken = await login('cache.scooter', 'CachePassword16!');
  });

  afterAll(async () => {
    process.env = savedEnv;
    closeHub();
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    if (db) await db.close();
    if (pgAvailable) await withAdminPool(dropTestDb);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('answers 304 to a matching If-None-Match and invalidates on any change', async () => {
    if (!db) return;
    const first = await list(adminToken);
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('private, no-cache');
    const etag = first.headers.get('etag')!;
    expect(etag).toMatch(/^W\/"al-/);
    expect(await ids(first)).toEqual(['cache-a1', 'cache-a2', 'cache-b1']);

    const notModified = await list(adminToken, '', { 'If-None-Match': etag });
    expect(notModified.status).toBe(304);

    // An UPDATE that does not touch updated_at must still invalidate.
    await db.run(`UPDATE anomalies SET assigned_to = (SELECT id FROM users WHERE username = 'cache.scooter') WHERE id = 'cache-b1'`);
    const afterAssign = await list(adminToken, '', { 'If-None-Match': etag });
    expect(afterAssign.status).toBe(200);
    const assigned = (await afterAssign.json()) as {
      anomalies: { id: string; assignedToName: string | null }[];
    };
    expect(assigned.anomalies.find((a) => a.id === 'cache-b1')?.assignedToName).toBe(
      'Cache Scooter'
    );

    // Renaming a referenced user changes the hydrated names.
    const etag2 = afterAssign.headers.get('etag')!;
    await db.run(`UPDATE users SET full_name = 'Scooter Renamed' WHERE username = 'cache.scooter'`);
    const afterRename = await list(adminToken, '', { 'If-None-Match': etag2 });
    expect(afterRename.status).toBe(200);
    expect(JSON.stringify(await afterRename.json())).toContain('Scooter Renamed');

    await db.run(`UPDATE anomalies SET deleted_at = now(), updated_at = now() WHERE id = 'cache-a2'`);
    expect(await ids(await list(adminToken))).toEqual(['cache-a1', 'cache-b1']);
    await db.run(`UPDATE anomalies SET deleted_at = NULL, updated_at = now() WHERE id = 'cache-a2'`);
  });

  it('keeps scopes separate and never serves one user the cached list of another', async () => {
    if (!db) return;
    const admin = await list(adminToken);
    const scooter = await list(scooterToken);
    expect(await ids(admin)).toEqual(['cache-a1', 'cache-a2', 'cache-b1']);
    expect(await ids(scooter)).toEqual(['cache-a1', 'cache-a2']);
    expect(scooter.headers.get('etag')).not.toBe(admin.headers.get('etag'));
    const replay = await list(scooterToken, '', {
      'If-None-Match': admin.headers.get('etag')!,
    });
    expect(replay.status).toBe(200);
  });

  it('applies the documented query filters', async () => {
    if (!db) return;
    expect(await ids(await list(adminToken, '?status=untreated'))).toEqual([
      'cache-a1',
      'cache-b1',
    ]);
    expect(await ids(await list(adminToken, '?circonscription=bab_el_oued'))).toEqual([
      'cache-b1',
    ]);
    expect(await ids(await list(scooterToken, '?status=untreated'))).toEqual(['cache-a1']);
    expect(await ids(await list(adminToken, "?status=x' OR '1'='1"))).toEqual([
      'cache-a1',
      'cache-a2',
      'cache-b1',
    ]);
  });

  it('serves identical bodies for br, gzip and identity encodings', async () => {
    if (!db) return;
    const plain = await (await list(adminToken, '', { 'Accept-Encoding': 'identity' })).text();
    const gz = await list(adminToken, '', { 'Accept-Encoding': 'gzip' });
    const br = await list(adminToken, '', { 'Accept-Encoding': 'br' });
    expect(gz.headers.get('content-encoding')).toBe('gzip');
    expect(br.headers.get('content-encoding')).toBe('br');
    expect(await gz.text()).toBe(plain);
    expect(await br.text()).toBe(plain);
  });
});
