import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword } from '../auth';
import { getCurrentWeekId } from '../referentiel';
import type { TelemetryHub } from '../telemetry';

async function createSampleJpegDataUrl(label: string): Promise<string> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <rect width="320" height="200" fill="#0f766e"/>
    <text x="160" y="100" text-anchor="middle" fill="#ffffff" font-size="22">${label}</text>
  </svg>`;
  const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
  return `data:image/jpeg;base64,${buf.toString('base64')}`;
}

class CookieSessionClient {
  private cookies = new Map<string, string>();
  constructor(private readonly baseUrl: string) {}

  getCookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private captureCookies(res: Response) {
    const getSetCookie = (
      res.headers as unknown as { getSetCookie?: () => string[] }
    ).getSetCookie;
    const rawList =
      typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
    const fallback = res.headers.get('set-cookie');
    const all = rawList.length > 0 ? rawList : fallback ? [fallback] : [];

    for (const header of all) {
      const firstPart = header.split(';')[0]?.trim();
      if (!firstPart) continue;
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = firstPart.slice(0, eqIdx).trim();
      const val = firstPart.slice(eqIdx + 1).trim();
      if (!val || header.toLowerCase().includes('max-age=0')) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  async request(
    urlPath: string,
    init: {
      method?: string;
      json?: unknown;
      headers?: Record<string, string>;
    } = {}
  ): Promise<Response> {
    const headers: Record<string, string> = {
      Origin: this.baseUrl,
      ...(init.headers || {}),
    };
    const cookieHeader = this.getCookieHeader();
    if (cookieHeader) headers['Cookie'] = cookieHeader;

    let body: BodyInit | undefined;
    if (init.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.json);
    }

    const res = await fetch(`${this.baseUrl}${urlPath}`, {
      method: init.method || 'GET',
      headers,
      body,
    });
    this.captureCookies(res);
    return res;
  }
}

function sendWsUpgradeStatus(
  port: number,
  urlPath: string,
  cookieHeader: string,
  origin: string
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port,
      path: urlPath,
      method: 'GET',
      headers: {
        Connection: 'Upgrade',
        Upgrade: 'websocket',
        'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
        'Sec-WebSocket-Version': '13',
        Origin: origin,
        Cookie: cookieHeader,
      },
    });
    req.on('response', (res) => {
      resolve(res.statusCode ?? 0);
      res.resume();
    });
    req.on('upgrade', (_res, socket) => {
      socket.destroy();
      resolve(101);
    });
    req.on('error', reject);
    req.end();
  });
}

describe('Intercepteur réseaux RBAC, forced interception creation & qualification', () => {
  let tmpDir: string;
  let server: http.Server;
  let port: number;
  let baseUrl: string;
  let closeDb: () => Promise<void>;
  let telemetryHub: TelemetryHub;

  let sectionId: number;
  let scooterId: number;
  let existingAnomalyId: string;
  let createdInterceptionId: string;
  let createdPageId: string;

  let adminClient: CookieSessionClient;
  let interceptorClient: CookieSessionClient;
  let scooterClient: CookieSessionClient;
  let samplePhotoDataUrl: string;

  beforeAll(async () => {
    samplePhotoDataUrl = await createSampleJpegDataUrl('INTERCEPTION');
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-intercepteur-test-'));
    const created = await createApp({
      databaseUrl: '',
      uploadDir: tmpDir,
      disableRateLimit: true,
    });
    const db = created.db;
    closeDb = () => db.close();

    server = created.app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('No test server port');
    port = addr.port;
    baseUrl = `http://127.0.0.1:${port}`;

    telemetryHub = created.telemetryHub;
    telemetryHub.attachWebSocketServer(server);

    const pwHash = await hashPassword('StrongTestPass!2026');

    const sec = await db.get<{ id: number }>(
      `INSERT INTO sections (name, name_ar) VALUES ($1, $2) RETURNING id`,
      ['Section Centre', 'الوسط']
    );
    sectionId = sec!.id;

    await db.run(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'admin', NULL, 0, 1)`,
      ['admin_int_test', pwHash, 'Admin Test']
    );

    const sc = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'scooter', $4, 0, 1) RETURNING id`,
      ['scooter_int_test', pwHash, 'Scooter Centre', sectionId]
    );
    scooterId = sc!.id;

    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
       VALUES ($1, 'sidi_mhamed', 'Alger-Centre', 1, '2024-01-01T00:00:00.000Z')`,
      [scooterId]
    );

    existingAnomalyId = 'anom-int-existing';
    await db.run(
      `INSERT INTO anomalies (id, reference, week, circonscription, commune, type, priority, epic, status, reported_at, location, notes)
       VALUES ($1, $2, $3, 'rouiba', 'Rouiba', 'dechets_menagers', 'normale', 'NETCOM', 'untreated', $4, 'Avenue Test', 'Existant')`,
      [existingAnomalyId, 'REF-INT-1', getCurrentWeekId(), '10/12/2026']
    );

    adminClient = new CookieSessionClient(baseUrl);
    const adminLoginRes = await adminClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'admin_int_test', password: 'StrongTestPass!2026' },
    });
    expect(adminLoginRes.status).toBe(200);

    // Create intercepteur_reseaux via Admin API (passing a sectionId — server MUST force null)
    const createUserRes = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'inter_test',
        fullName: 'Intercepteur Social',
        role: 'intercepteur_reseaux',
        sectionId,
        temporaryPassword: 'TempIntPassword!2026',
      },
    });
    expect(createUserRes.status).toBe(201);
    const createdUserBody = await createUserRes.json();
    expect(createdUserBody.user.role).toBe('intercepteur_reseaux');
    expect(createdUserBody.user.sectionId).toBeNull();

    // Update must_change_password = 0 for direct login testing (then password change is tested too)
    await db.run(
      'UPDATE users SET must_change_password = 0 WHERE id = $1',
      [createdUserBody.user.id]
    );

    interceptorClient = new CookieSessionClient(baseUrl);
    const intLoginRes = await interceptorClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'inter_test', password: 'TempIntPassword!2026' },
    });
    expect(intLoginRes.status).toBe(200);
    const intLoginBody = await intLoginRes.json();
    expect(intLoginBody.user.role).toBe('intercepteur_reseaux');
    expect(intLoginBody.user.sectionId).toBeNull();
    expect(intLoginBody.settings).toBeNull();
    expect(intLoginBody.scope.all).toBe(true);

    scooterClient = new CookieSessionClient(baseUrl);
    const scLoginRes = await scooterClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'scooter_int_test', password: 'StrongTestPass!2026' },
    });
    expect(scLoginRes.status).toBe(200);
  });

  afterAll(async () => {
    telemetryHub.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('grants Wilaya-wide read access without leaking settings or broadcasts', async () => {
    const meRes = await interceptorClient.request('/api/auth/me');
    expect(meRes.status).toBe(200);
    const me = await meRes.json();
    expect(me.scope.all).toBe(true);
    expect(me.scope.circonscriptions.length).toBe(14);
    expect(me.scope.communes.length).toBe(57);
    expect(me.settings).toBeNull();

    expect((await interceptorClient.request('/api/anomalies')).status).toBe(200);
    expect(
      (await interceptorClient.request(`/api/anomalies/${existingAnomalyId}`)).status
    ).toBe(200);
    expect((await interceptorClient.request('/api/stats/summary')).status).toBe(200);
    expect((await interceptorClient.request('/api/referentiel')).status).toBe(200);
    expect((await interceptorClient.request('/api/social-pages')).status).toBe(200);
    expect((await interceptorClient.request('/api/notifications')).status).toBe(200);
  });

  it('forces interception without GPS or BEFORE photo, checks duplicate URL, and notifies scooter', async () => {
    // Missing sourceUrl -> 400
    const missingUrlRes = await interceptorClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: getCurrentWeekId(),
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        epic: 'NETCOM',
        priority: 'haute',
        location: 'Place Audin',
        origin: 'terrain',
      },
    });
    expect(missingUrlRes.status).toBe(400);

    // Attempt to spoof GPS, BEFORE/AFTER photos, origin=terrain, reportNature=signalement, status=treated
    const postUrl = 'https://facebook.com/algerpage/posts/987654321';
    const createRes = await interceptorClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: '2020-S01',
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        epic: 'NETCOM',
        priority: 'haute',
        location: 'Place Audin',
        notes: 'Publication signalée sur Facebook',
        origin: 'terrain',
        reportNature: 'signalement',
        status: 'treated',
        sourceUrl: postUrl,
        sourcePlatform: 'facebook',
        coordinates: { lat: 36.77, lng: 3.05 },
        placeId: 'fake-place-id',
        photoBefore: samplePhotoDataUrl,
        photoAfter: samplePhotoDataUrl,
      },
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()).anomaly;
    createdInterceptionId = created.id;

    expect(created.origin).toBe('reseaux_sociaux');
    expect(created.reportNature).toBe('interception');
    expect(created.status).toBe('untreated');
    expect(created.coordinates).toBeUndefined();
    expect(created.placeId).toBeUndefined();
    expect(created.photoBefore).toBeUndefined();
    expect(created.photoAfter).toBeUndefined();
    expect(created.photosAvant).toEqual([]);
    expect(created.photosApres).toEqual([]);
    expect(created.qualifiedAt).toBeNull();
    expect(created.week).toBe(getCurrentWeekId());

    // Duplicate URL -> 409
    const dupRes = await interceptorClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: getCurrentWeekId(),
        circonscription: 'rouiba',
        commune: 'Rouiba',
        type: 'dechets_menagers',
        epic: 'EXTRANET',
        priority: 'normale',
        location: 'Autre lieu',
        sourceUrl: 'https://www.facebook.com/algerpage/posts/987654321?utm_source=share',
      },
    });
    expect(dupRes.status).toBe(409);
    expect((await dupRes.json()).code).toBe('DUPLICATE_SOURCE_URL');

    // Scooter in the commune was notified
    const notifRes = await scooterClient.request('/api/notifications');
    expect(notifRes.status).toBe(200);
    const notifBody = await notifRes.json();
    expect(
      notifBody.notifications.some(
        (n: { entityId?: string; kind?: string }) =>
          n.entityId === createdInterceptionId &&
          n.kind === 'interception_created'
      )
    ).toBe(true);
  });

  it('allows adding social pages across the wilaya but blocks edit and delete with 403', async () => {
    const createRes = await interceptorClient.request('/api/social-pages', {
      method: 'POST',
      json: {
        name: 'Alger Veille Citoyenne',
        platform: 'facebook',
        pageUrl: 'https://facebook.com/alger-veille-citoyenne-test',
        circonscription: 'rouiba',
        commune: 'Rouiba',
      },
    });
    expect(createRes.status).toBe(201);
    const createdPage = (await createRes.json()).page;
    createdPageId = createdPage.id;

    expect(
      (
        await interceptorClient.request(`/api/social-pages/${createdPageId}`, {
          method: 'PATCH',
          json: { name: 'Hacked Name' },
        })
      ).status
    ).toBe(403);

    expect(
      (
        await interceptorClient.request(`/api/social-pages/${createdPageId}`, {
          method: 'DELETE',
        })
      ).status
    ).toBe(403);
  });

  it('denies all unauthorized HTTP routes and telemetry WebSocket with 403', async () => {
    const blocked: Array<{ method: string; url: string; json?: unknown }> = [
      {
        method: 'PATCH',
        url: `/api/anomalies/${createdInterceptionId}`,
        json: { notes: 'hacked' },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${createdInterceptionId}/status`,
        json: { status: 'in_progress' },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${createdInterceptionId}/photos`,
      },
      {
        method: 'POST',
        url: `/api/anomalies/${existingAnomalyId}/validate`,
        json: { decision: 'valide' },
      },
      { method: 'DELETE', url: `/api/anomalies/${existingAnomalyId}` },
      {
        method: 'POST',
        url: '/api/weekly-summary',
        json: {
          periodLabel: 'Test',
          total: 1,
          treated: 0,
          untreated: 1,
          rate: 0,
          deltaTotal: null,
          deltaRatePts: null,
          topCirconscriptions: [],
          topTypes: [],
          topEpics: [],
          persistentHotspots: [],
        },
      },
      { method: 'PATCH', url: '/api/settings', json: { overdueDaysCritique: 9 } },
      { method: 'GET', url: '/api/users' },
      {
        method: 'POST',
        url: '/api/users',
        json: {
          username: 'hacked_user',
          fullName: 'Hacker',
          role: 'admin',
        },
      },
      { method: 'GET', url: '/api/audit' },
      { method: 'GET', url: '/api/broadcasts' },
      { method: 'GET', url: '/api/admin/broadcasts' },
      {
        method: 'POST',
        url: '/api/admin/broadcasts',
        json: {
          title: 'Spam',
          message: 'Interdit',
          priority: 'urgent',
          targetType: 'all',
        },
      },
      { method: 'POST', url: '/api/admin/backup' },
      { method: 'POST', url: '/api/admin/restore' },
      { method: 'GET', url: '/api/admin/analytics' },
      {
        method: 'POST',
        url: '/api/admin/anomalies/merge',
        json: {
          primaryId: existingAnomalyId,
          duplicateIds: [createdInterceptionId],
        },
      },
      {
        method: 'POST',
        url: '/api/admin/anomalies/bulk-assign',
        json: { anomalyIds: [existingAnomalyId], assignedTo: scooterId },
      },
      { method: 'GET', url: '/api/telemetry/scooters' },
      { method: 'GET', url: `/api/telemetry/scooters/${scooterId}/tracks` },
      {
        method: 'POST',
        url: '/api/sections',
        json: { name: 'Interdite', nameAr: '' },
      },
    ];

    for (const req of blocked) {
      const res = await interceptorClient.request(req.url, {
        method: req.method,
        json: req.json,
      });
      expect(res.status, `${req.method} ${req.url} should be 403`).toBe(403);
    }

    const wsStatus = await sendWsUpgradeStatus(
      port,
      '/api/telemetry/ws',
      interceptorClient.getCookieHeader(),
      baseUrl
    );
    expect(wsStatus).toBe(403);
  });

  it('blocks scooter from qualifying by default and transitions interception when intercepteur_reseaux qualifies it', async () => {
    const scooterQualifyRes = await scooterClient.request(
      `/api/anomalies/${createdInterceptionId}/qualify`,
      {
        method: 'POST',
        json: {
          coordinates: { lat: 36.7712, lng: 3.0588 },
          location: 'Place Audin - Entrée Nord',
          photoBefore: samplePhotoDataUrl,
        },
      }
    );
    expect(scooterQualifyRes.status).toBe(403);

    const qualifyRes = await interceptorClient.request(
      `/api/anomalies/${createdInterceptionId}/qualify`,
      {
        method: 'POST',
        json: {
          coordinates: { lat: 36.7712, lng: 3.0588 },
          location: 'Place Audin - Entrée Nord',
          photoBefore: samplePhotoDataUrl,
        },
      }
    );
    expect(qualifyRes.status).toBe(200);
    const qualified = (await qualifyRes.json()).anomaly;
    expect(qualified.reportNature).toBe('signalement');
    expect(qualified.status).toBe('untreated');
    expect(qualified.coordinates).toEqual({ lat: 36.7712, lng: 3.0588 });
    expect(qualified.photoBefore).toBeTruthy();
    expect(qualified.qualifiedAt).toBeTruthy();

    // Interceptor reads the updated anomaly as a signalement with qualifiedAt
    const getRes = await interceptorClient.request(
      `/api/anomalies/${createdInterceptionId}`
    );
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()).anomaly;
    expect(fetched.reportNature).toBe('signalement');
    expect(fetched.status).toBe('untreated');
    expect(fetched.qualifiedAt).toBe(qualified.qualifiedAt);
  });

  it('allows intercepteur_reseaux to change their own password', async () => {
    const res = await interceptorClient.request('/api/auth/change-password', {
      method: 'POST',
      json: {
        currentPassword: 'TempIntPassword!2026',
        newPassword: 'NewStrongPassword!2026',
      },
    });
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
  });
});
