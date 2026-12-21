import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword } from '../auth';
import { getCurrentWeekId } from '../referentiel';

class CookieSessionClient {
  private cookies = new Map<string, string>();
  constructor(private readonly baseUrl: string) {}

  private buildCookieHeader(): string {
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
    const cookieHeader = this.buildCookieHeader();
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

describe('Direction RBAC, Multi-Target Broadcasts & Scooter Receipts', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let closeDb: () => Promise<void>;

  let sectionId1: number;
  let sectionId2: number;
  let scooter1Id: number;
  let scooter2Id: number;
  let scooter3Id: number;
  let anomalyId: string;

  let adminClient: CookieSessionClient;
  let directionClient: CookieSessionClient;
  let chefClient: CookieSessionClient;
  let scooter1Client: CookieSessionClient;
  let scooter2Client: CookieSessionClient;
  let scooter3Client: CookieSessionClient;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-direction-test-'));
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
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const pwHash = await hashPassword('StrongTestPass!2026');

    const s1 = await db.get<{ id: number }>(
      `INSERT INTO sections (name, name_ar) VALUES ($1, $2) RETURNING id`,
      ['Section Centre', 'الوسط']
    );
    const s2 = await db.get<{ id: number }>(
      `INSERT INTO sections (name, name_ar) VALUES ($1, $2) RETURNING id`,
      ['Section Est', 'الشرق']
    );
    sectionId1 = s1!.id;
    sectionId2 = s2!.id;

    await db.run(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'admin', NULL, 0, 1)`,
      ['admin_dir_test', pwHash, 'Admin Test']
    );
    await db.run(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'responsable_general', NULL, 0, 1)`,
      ['rg_test', pwHash, 'Responsable Général']
    );
    await db.run(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'chef_section', $4, 0, 1)`,
      ['chef_dir_test', pwHash, 'Chef Section Centre', sectionId1]
    );
    const sc1 = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'scooter', $4, 0, 1) RETURNING id`,
      ['sc_dir_1', pwHash, 'Scooter Un', sectionId1]
    );
    const sc2 = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'scooter', $4, 0, 1) RETURNING id`,
      ['sc_dir_2', pwHash, 'Scooter Deux', sectionId1]
    );
    const sc3 = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'scooter', $4, 0, 1) RETURNING id`,
      ['sc_dir_3', pwHash, 'Scooter Trois', sectionId2]
    );
    scooter1Id = sc1!.id;
    scooter2Id = sc2!.id;
    scooter3Id = sc3!.id;

    // Assign communes: sc1 -> Alger-Centre, sc2 -> Sidi M'Hamed, sc3 -> Rouiba
    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
       VALUES ($1, 'sidi_mhamed', 'Alger-Centre', 1, '2024-01-01T00:00:00.000Z')`,
      [scooter1Id]
    );
    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
       VALUES ($1, 'sidi_mhamed', 'Sidi M''Hamed', 1, '2024-01-01T00:00:00.000Z')`,
      [scooter2Id]
    );
    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
       VALUES ($1, 'rouiba', 'Rouiba', 1, '2024-01-01T00:00:00.000Z')`,
      [scooter3Id]
    );

    anomalyId = 'anom-dir-1';
    await db.run(
      `INSERT INTO anomalies (id, reference, week, circonscription, commune, type, priority, epic, status, reported_at, location, notes)
       VALUES ($1, $2, $3, 'sidi_mhamed', 'Alger-Centre', 'dechets_menagers', 'critique', 'NETCOM', 'untreated', $4, 'Rue Didouche', 'Point critique')`,
      [anomalyId, 'REF-DIR-1', getCurrentWeekId(), '2025-01-01T10:00:00.000Z']
    );
    await db.run(
      `INSERT INTO anomalies (id, reference, week, circonscription, commune, type, priority, epic, status, reported_at, location, notes)
       VALUES ($1, $2, $3, 'rouiba', 'Rouiba', 'decharge_sauvage', 'haute', 'EXTRANET', 'in_progress', $4, 'Zone Industrielle', 'En cours')`,
      ['anom-dir-2', 'REF-DIR-2', getCurrentWeekId(), new Date().toISOString()]
    );

    const login = async (username: string) => {
      const client = new CookieSessionClient(baseUrl);
      const res = await client.request('/api/auth/login', {
        method: 'POST',
        json: { username, password: 'StrongTestPass!2026' },
      });
      expect(res.status).toBe(200);
      return { client, body: await res.json() };
    };

    const adminLogin = await login('admin_dir_test');
    const dirLogin = await login('rg_test');
    const chefLogin = await login('chef_dir_test');
    const sc1Login = await login('sc_dir_1');
    const sc2Login = await login('sc_dir_2');
    const sc3Login = await login('sc_dir_3');

    adminClient = adminLogin.client;
    directionClient = dirLogin.client;
    chefClient = chefLogin.client;
    scooter1Client = sc1Login.client;
    scooter2Client = sc2Login.client;
    scooter3Client = sc3Login.client;

    // Settings must not leak on login for responsable_general
    expect(dirLogin.body.settings).toBeNull();
    expect(adminLogin.body.settings).toBeTruthy();
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('grants responsable_general read access across all 14 CA / 57 communes without leaking settings', async () => {
    const meRes = await directionClient.request('/api/auth/me');
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.scope.all).toBe(true);
    expect(meBody.scope.circonscriptions.length).toBe(14);
    expect(meBody.scope.communes.length).toBe(57);
    expect(meBody.settings).toBeNull();

    const anomRes = await directionClient.request('/api/anomalies');
    expect(anomRes.status).toBe(200);
    const anomBody = await anomRes.json();
    expect(anomBody.anomalies.length).toBe(2);

    const statsRes = await directionClient.request('/api/stats/summary');
    expect(statsRes.status).toBe(200);
    const statsBody = await statsRes.json();
    expect(statsBody.overdueCount).toBeGreaterThanOrEqual(1);
    expect(statsBody.scooterLeaderboard.length).toBe(3);

    const covRes = await directionClient.request('/api/assignments/coverage');
    expect(covRes.status).toBe(200);
    const covBody = await covRes.json();
    expect(covBody.coverage.length).toBe(14);

    const secRes = await directionClient.request('/api/sections');
    expect(secRes.status).toBe(200);
    const secBody = await secRes.json();
    expect(secBody.sections.length).toBe(2);

    const telRes = await directionClient.request('/api/telemetry/scooters');
    expect(telRes.status).toBe(200);
    const telBody = await telRes.json();
    expect(telBody.units.length).toBe(3);

    const trackRes = await directionClient.request(
      `/api/telemetry/scooters/${scooter1Id}/tracks`
    );
    expect(trackRes.status).toBe(200);
  });

  it('strictly blocks responsable_general from settings, accounts, backups, audit, sections write, and anomaly mutations', async () => {
    const blocked: Array<{ method: string; url: string; json?: unknown }> = [
      { method: 'GET', url: '/api/settings' },
      { method: 'PATCH', url: '/api/settings', json: { overdueDaysCritique: 5 } },
      { method: 'GET', url: '/api/users' },
      {
        method: 'POST',
        url: '/api/users',
        json: {
          username: 'unauth_u',
          fullName: 'Unauth User',
          role: 'scooter',
        },
      },
      { method: 'POST', url: '/api/admin/backup' },
      { method: 'POST', url: '/api/admin/restore' },
      { method: 'GET', url: '/api/audit' },
      {
        method: 'POST',
        url: '/api/sections',
        json: { name: 'Section Interdite', nameAr: '' },
      },
      {
        method: 'POST',
        url: '/api/anomalies',
        json: {
          circonscription: 'sidi_mhamed',
          commune: 'Alger Centre',
          type: 'dechets_menagers',
          epic: 'NETCOM',
          priority: 'normale',
          location: 'Rue Test',
        },
      },
      {
        method: 'PATCH',
        url: `/api/anomalies/${anomalyId}`,
        json: { notes: 'hacked' },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${anomalyId}/status`,
        json: { status: 'in_progress' },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${anomalyId}/validate`,
        json: { decision: 'valide' },
      },
      { method: 'DELETE', url: `/api/anomalies/${anomalyId}` },
    ];

    for (const req of blocked) {
      const res = await directionClient.request(req.url, {
        method: req.method,
        json: req.json,
      });
      expect(res.status, `${req.method} ${req.url} should be 403`).toBe(403);
    }
  });

  it('supports multi-commune and multi-scooter targeted broadcasts with ack/read receipts', async () => {
    // 1. Multi-commune broadcast targeting Alger Centre + Rouiba (sc1 & sc3, NOT sc2)
    const createCommuneRes = await directionClient.request(
      '/api/admin/broadcasts',
      {
        method: 'POST',
        json: {
          title: 'Opération multi-communes',
          message: 'Priorité absolue sur Alger Centre et Rouiba ce matin.',
          priority: 'urgent',
          targetType: 'commune',
          targetCommunes: [
            { circonscriptionId: 'sidi_mhamed', commune: 'Alger-Centre' },
            { circonscriptionId: 'rouiba', commune: 'Rouiba' },
          ],
          expiresInHours: 12,
        },
      }
    );
    expect(createCommuneRes.status).toBe(201);
    const createdCommune = (await createCommuneRes.json()).broadcast;
    expect(createdCommune.targetType).toBe('commune');
    expect(createdCommune.receiptSummary).toEqual({
      totalTargets: 2,
      receivedCount: 0,
      readCount: 0,
    });

    // Visibility check
    const sc1List = await (await scooter1Client.request('/api/broadcasts')).json();
    const sc2List = await (await scooter2Client.request('/api/broadcasts')).json();
    const sc3List = await (await scooter3Client.request('/api/broadcasts')).json();
    expect(sc1List.broadcasts.some((b: { id: number }) => b.id === createdCommune.id)).toBe(true);
    expect(sc2List.broadcasts.some((b: { id: number }) => b.id === createdCommune.id)).toBe(false);
    expect(sc3List.broadcasts.some((b: { id: number }) => b.id === createdCommune.id)).toBe(true);

    // Non-targeted scooter2 cannot ack or read
    const sc2Ack = await scooter2Client.request(
      `/api/broadcasts/${createdCommune.id}/ack`,
      { method: 'POST' }
    );
    expect(sc2Ack.status).toBe(403);
    const sc2Read = await scooter2Client.request(
      `/api/broadcasts/${createdCommune.id}/read`,
      { method: 'POST' }
    );
    expect(sc2Read.status).toBe(403);

    // Targeted scooter1 acks then reads (idempotent)
    const sc1Ack = await scooter1Client.request(
      `/api/broadcasts/${createdCommune.id}/ack`,
      { method: 'POST' }
    );
    expect(sc1Ack.status).toBe(200);
    const sc1AckBody = await sc1Ack.json();
    expect(sc1AckBody.receivedAt).toBeTruthy();
    expect(sc1AckBody.readAt).toBeNull();
    expect(sc1AckBody.receiptSummary).toEqual({
      totalTargets: 2,
      receivedCount: 1,
      readCount: 0,
    });

    const sc1Read = await scooter1Client.request(
      `/api/broadcasts/${createdCommune.id}/read`,
      { method: 'POST' }
    );
    expect(sc1Read.status).toBe(200);
    const sc1ReadBody = await sc1Read.json();
    expect(sc1ReadBody.readAt).toBeTruthy();
    expect(sc1ReadBody.receiptSummary).toEqual({
      totalTargets: 2,
      receivedCount: 1,
      readCount: 1,
    });

    // Duplicate read keeps exact count 1/2
    const sc1ReadAgain = await scooter1Client.request(
      `/api/broadcasts/${createdCommune.id}/read`,
      { method: 'POST' }
    );
    expect(sc1ReadAgain.status).toBe(200);
    expect((await sc1ReadAgain.json()).receiptSummary.readCount).toBe(1);

    // Receipts detail endpoint
    const recRes = await directionClient.request(
      `/api/admin/broadcasts/${createdCommune.id}/receipts`
    );
    expect(recRes.status).toBe(200);
    const recBody = await recRes.json();
    expect(recBody.receipts.length).toBe(2);
    const r1 = recBody.receipts.find((r: { userId: number }) => r.userId === scooter1Id);
    const r3 = recBody.receipts.find((r: { userId: number }) => r.userId === scooter3Id);
    expect(r1.receivedAt).toBeTruthy();
    expect(r1.readAt).toBeTruthy();
    expect(r3.receivedAt).toBeNull();
    expect(r3.readAt).toBeNull();

    // 2. Multi-scooter broadcast targeting sc2 + sc3
    const createScooterRes = await directionClient.request(
      '/api/admin/broadcasts',
      {
        method: 'POST',
        json: {
          title: 'Consigne directe binôme',
          message: 'Contrôle des dépôts sauvages avant 16h.',
          priority: 'normal',
          targetType: 'scooter',
          targetUserIds: [scooter2Id, scooter3Id],
          expiresInHours: 6,
        },
      }
    );
    expect(createScooterRes.status).toBe(201);
    const createdScooter = (await createScooterRes.json()).broadcast;
    expect(createdScooter.receiptSummary).toEqual({
      totalTargets: 2,
      receivedCount: 0,
      readCount: 0,
    });

    const sc1List2 = await (await scooter1Client.request('/api/broadcasts')).json();
    expect(sc1List2.broadcasts.some((b: { id: number }) => b.id === createdScooter.id)).toBe(false);

    // Toggle inactive & delete by responsable_general
    const toggleRes = await directionClient.request(
      `/api/admin/broadcasts/${createdScooter.id}`,
      { method: 'PATCH', json: { active: false } }
    );
    expect(toggleRes.status).toBe(200);
    expect((await toggleRes.json()).broadcast.active).toBe(false);

    const delRes = await directionClient.request(
      `/api/admin/broadcasts/${createdScooter.id}`,
      { method: 'DELETE' }
    );
    expect(delRes.status).toBe(200);

    // chef_section and scooter remain blocked from broadcast management
    expect((await chefClient.request('/api/admin/broadcasts')).status).toBe(403);
    expect((await scooter1Client.request('/api/admin/broadcasts')).status).toBe(403);
    expect(
      (
        await chefClient.request(
          `/api/admin/broadcasts/${createdCommune.id}/receipts`
        )
      ).status
    ).toBe(403);
  });

  it('allows admin to create a responsable_general account via POST /api/users', async () => {
    const res = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'rg_second',
        fullName: 'Direction Adjoint',
        role: 'responsable_general',
      },
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.user.role).toBe('responsable_general');
  });

  it('renews sliding 30-day session via POST /api/auth/refresh for responsable_general', async () => {
    const res = await directionClient.request('/api/auth/refresh', {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.expiresInHours).toBe(24 * 30);
    expect(typeof body.sessionToken).toBe('string');

    // Subsequent call still authenticates cleanly
    const meRes = await directionClient.request('/api/auth/me');
    expect(meRes.status).toBe(200);

    // Unauthenticated refresh is rejected
    const anon = new CookieSessionClient(baseUrl);
    const anonRes = await anon.request('/api/auth/refresh', { method: 'POST' });
    expect(anonRes.status).toBe(401);
  });
});
