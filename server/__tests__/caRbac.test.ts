import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword } from '../auth';
import { getCurrentWeekId } from '../referentiel';
import { CIRCONSCRIPTIONS } from '../../src/data/anomaliesData';
import type { AppDatabase } from '../db';
import { saveAppSettings, getAppSettings } from '../db';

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
      formData?: FormData;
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
    if (init.formData) {
      body = init.formData;
    } else if (init.json !== undefined) {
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

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

describe('Phase 1 — responsable_ca RBAC, Isolation, Treatment & Permissions', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let db: AppDatabase;

  let adminClient: CookieSessionClient;
  let caAClient: CookieSessionClient;
  let caBClient: CookieSessionClient;
  let chefClient: CookieSessionClient;
  let scooterClient: CookieSessionClient;

  let caAUserId: number;
  let caBUserId: number;
  let socialPageAId: string;

  // Seeded anomaly IDs
  const ids = {
    caAValidUntreated1: 'ca-test-a-valid-1',
    caAValidUntreated2: 'ca-test-a-valid-2',
    caAValidInProgress: 'ca-test-a-inprogress',
    caAValidTreated: 'ca-test-a-treated',
    caAInterception: 'ca-test-a-interception',
    caANoGps: 'ca-test-a-nogps',
    caANoPhoto: 'ca-test-a-nophoto',
    caBValidUntreated: 'ca-test-b-valid-1',
  };

  let photoIdAValid: number;
  let photoIdBValid: number;

  const login = async (username: string) => {
    const client = new CookieSessionClient(baseUrl);
    const res = await client.request('/api/auth/login', {
      method: 'POST',
      json: { username, password: 'StrongTestPass!2026' },
    });
    expect(res.status).toBe(200);
    return { client, body: await res.json() };
  };

  const prevUploadDir = process.env.UPLOAD_DIR;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-ca-test-'));
    process.env.UPLOAD_DIR = tmpDir;
    const created = await createApp({
      databaseUrl: '',
      uploadDir: tmpDir,
      disableRateLimit: true,
    });
    db = created.db;

    server = created.app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('No test server port');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // Explicitly enable global validationRequired to verify CA bypasses validation queue
    const currentSettings = await getAppSettings(db);
    await saveAppSettings(db, {
      ...currentSettings,
      validationRequired: true,
      requireAfterPhoto: false, // Even if global is false, CA MUST provide photo APRÈS
    });

    const pwHash = await hashPassword('StrongTestPass!2026');
    const sec = await db.get<{ id: number }>(
      `INSERT INTO sections (name, name_ar) VALUES ($1, $2) RETURNING id`,
      ['Section Centre', 'الوسط']
    );

    await db.run(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'admin', NULL, 0, 1)`,
      ['admin_ca_test', pwHash, 'Admin Test']
    );
    await db.run(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'chef_section', $4, 0, 1)`,
      ['chef_ca_test', pwHash, 'Chef Centre', sec!.id]
    );
    const scRow = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, must_change_password, active)
       VALUES ($1, $2, $3, 'scooter', $4, 0, 1) RETURNING id`,
      ['sc_ca_test', pwHash, 'Scooter Centre', sec!.id]
    );
    const caARow = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, circonscription_id, must_change_password, active)
       VALUES ($1, $2, $3, 'responsable_ca', NULL, 'sidi_mhamed', 0, 1) RETURNING id`,
      ['ca_sidi_mhamed', pwHash, 'CA Sidi M’Hamed']
    );
    const caBRow = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, circonscription_id, must_change_password, active)
       VALUES ($1, $2, $3, 'responsable_ca', NULL, 'rouiba', 0, 1) RETURNING id`,
      ['ca_rouiba', pwHash, 'CA Rouiba']
    );
    caAUserId = caARow!.id;
    caBUserId = caBRow!.id;

    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
       VALUES ($1, 'sidi_mhamed', 'Alger-Centre', 1, '2024-01-01T00:00:00.000Z')`,
      [scRow!.id]
    );

    // Create a real file on disk for photo streaming tests
    const samplePhotoRel = 'sample-avant.png';
    fs.writeFileSync(path.join(tmpDir, samplePhotoRel), PNG_1X1);

    // Social page in CA A
    socialPageAId = 'PAGE-CA-A-1';
    await db.run(
      `INSERT INTO social_pages (id, name, platform, page_url, circonscription, commune, active, created_at)
       VALUES ($1, $2, 'facebook', 'https://facebook.com/algercentretest', 'sidi_mhamed', 'Alger-Centre', true, '01/01/2026')`,
      [socialPageAId, 'Alger Centre Citoyen']
    );

    const wk = getCurrentWeekId();

    const insertAnomaly = async (row: {
      id: string;
      reference: string;
      circ: string;
      commune: string;
      status: string;
      nature: string;
      lat: number | null;
      lng: number | null;
      sourcePageId?: string | null;
      sourceUrl?: string | null;
      validationStatus?: string;
    }) => {
      await db.run(
        `INSERT INTO anomalies (
          id, reference, week, circonscription, commune, type, priority, epic, status,
          reported_at, location, notes, lat, lng, origin, report_nature,
          source_page_id, source_url, validation_status
        ) VALUES ($1,$2,$3,$4,$5,'dechets_menagers','haute','NETCOM',$6,'10/01/2026','Rue Test','Note',$7,$8,'reseaux_sociaux',$9,$10,$11,$12)`,
        [
          row.id,
          row.reference,
          wk,
          row.circ,
          row.commune,
          row.status,
          row.lat,
          row.lng,
          row.nature,
          row.sourcePageId ?? null,
          row.sourceUrl ?? null,
          row.validationStatus ?? 'na',
        ]
      );
    };

    const insertPhoto = async (anomalyId: string, kind: 'avant' | 'apres') => {
      const p = await db.get<{ id: number }>(
        `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, uploaded_by)
         VALUES ($1, $2, $3, 'image/png', $4, $5) RETURNING id`,
        [anomalyId, kind, samplePhotoRel, PNG_1X1.length, scRow!.id]
      );
      return p!.id;
    };

    // Valid signalements in CA A (different communes)
    await insertAnomaly({
      id: ids.caAValidUntreated1,
      reference: 'REF-CA-A1',
      circ: 'sidi_mhamed',
      commune: 'Alger-Centre',
      status: 'untreated',
      nature: 'signalement',
      lat: 36.775,
      lng: 3.059,
      sourcePageId: socialPageAId,
    });
    photoIdAValid = await insertPhoto(ids.caAValidUntreated1, 'avant');

    await insertAnomaly({
      id: ids.caAValidUntreated2,
      reference: 'REF-CA-A2',
      circ: 'sidi_mhamed',
      commune: 'El Madania',
      status: 'untreated',
      nature: 'signalement',
      lat: 36.745,
      lng: 3.071,
    });
    await insertPhoto(ids.caAValidUntreated2, 'avant');

    await insertAnomaly({
      id: ids.caAValidInProgress,
      reference: 'REF-CA-A3',
      circ: 'sidi_mhamed',
      commune: "Sidi M'Hamed",
      status: 'in_progress',
      nature: 'signalement',
      lat: 36.762,
      lng: 3.052,
    });
    await insertPhoto(ids.caAValidInProgress, 'avant');

    await insertAnomaly({
      id: ids.caAValidTreated,
      reference: 'REF-CA-A4',
      circ: 'sidi_mhamed',
      commune: 'El Mouradia',
      status: 'treated',
      nature: 'signalement',
      lat: 36.752,
      lng: 3.078,
      validationStatus: 'valide',
    });
    await insertPhoto(ids.caAValidTreated, 'avant');
    await insertPhoto(ids.caAValidTreated, 'apres');

    // Hidden from CA A: interception, missing GPS, missing photo AVANT
    await insertAnomaly({
      id: ids.caAInterception,
      reference: 'REF-CA-INT',
      circ: 'sidi_mhamed',
      commune: 'Alger-Centre',
      status: 'untreated',
      nature: 'interception',
      lat: null,
      lng: null,
      sourcePageId: socialPageAId,
      sourceUrl: 'https://facebook.com/secret-interception-123',
    });

    await insertAnomaly({
      id: ids.caANoGps,
      reference: 'REF-CA-NOGPS',
      circ: 'sidi_mhamed',
      commune: 'Alger-Centre',
      status: 'untreated',
      nature: 'signalement',
      lat: null,
      lng: null,
    });
    await insertPhoto(ids.caANoGps, 'avant');

    await insertAnomaly({
      id: ids.caANoPhoto,
      reference: 'REF-CA-NOPHOTO',
      circ: 'sidi_mhamed',
      commune: 'Alger-Centre',
      status: 'untreated',
      nature: 'signalement',
      lat: 36.771,
      lng: 3.058,
    });

    // Record events for both visible and hidden anomalies (for history check)
    await db.run(
      `INSERT INTO anomaly_events (anomaly_id, user_id, event, to_value, comment)
       VALUES ($1, $2, 'created', 'untreated', 'Visible event')`,
      [ids.caAValidUntreated1, scRow!.id]
    );
    await db.run(
      `INSERT INTO anomaly_events (anomaly_id, user_id, event, to_value, comment)
       VALUES ($1, $2, 'created', 'untreated', 'Hidden interception event')`,
      [ids.caAInterception, scRow!.id]
    );

    // Valid signalement in CA B (Rouiba)
    await insertAnomaly({
      id: ids.caBValidUntreated,
      reference: 'REF-CA-B1',
      circ: 'rouiba',
      commune: 'Rouiba',
      status: 'untreated',
      nature: 'signalement',
      lat: 36.738,
      lng: 3.285,
    });
    photoIdBValid = await insertPhoto(ids.caBValidUntreated, 'avant');

    adminClient = (await login('admin_ca_test')).client;
    chefClient = (await login('chef_ca_test')).client;
    scooterClient = (await login('sc_ca_test')).client;
    const caALogin = await login('ca_sidi_mhamed');
    caAClient = caALogin.client;
    caBClient = (await login('ca_rouiba')).client;

    // Login payload must not leak global settings, and must include exact CA scope + default permissions
    expect(caALogin.body.settings).toBeNull();
    expect(caALogin.body.user.circonscriptionId).toBe('sidi_mhamed');
    expect(caALogin.body.caPermissions).toEqual({
      canTreat: true,
      canRegistry: true,
      canExport: true,
      canBulkExport: true,
      canPrintPdf: true,
      canSynthesis: true,
      canAiSynthesis: true,
      canCustomizeSynthesis: true,
      canSocialPages: true,
      canMap: true,
      canViewHistory: true,
    });
    const sidiDef = CIRCONSCRIPTIONS.find((c) => c.id === 'sidi_mhamed')!;
    expect(caALogin.body.scope.all).toBe(false);
    expect(caALogin.body.scope.circonscriptions).toEqual(['sidi_mhamed']);
    expect([...caALogin.body.scope.communes].sort()).toEqual(
      [...sidiDef.communes].sort()
    );
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    if (prevUploadDir === undefined) delete process.env.UPLOAD_DIR;
    else process.env.UPLOAD_DIR = prevUploadDir;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('strictly hides CA B, interceptions, and incomplete signalements from CA A (404 on direct IDs)', async () => {
    const listRes = await caAClient.request('/api/anomalies');
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    const returnedIds = listBody.anomalies.map((a: { id: string }) => a.id).sort();
    expect(returnedIds).toEqual(
      [
        ids.caAValidUntreated1,
        ids.caAValidUntreated2,
        ids.caAValidInProgress,
        ids.caAValidTreated,
      ].sort()
    );

    // Direct reads of out-of-scope / hidden anomalies return 404
    for (const forbiddenId of [
      ids.caBValidUntreated,
      ids.caAInterception,
      ids.caANoGps,
      ids.caANoPhoto,
    ]) {
      expect(
        (await caAClient.request(`/api/anomalies/${forbiddenId}`)).status,
        `GET /anomalies/${forbiddenId}`
      ).toBe(404);
      expect(
        (await caAClient.request(`/api/anomalies/${forbiddenId}/events`)).status,
        `GET /anomalies/${forbiddenId}/events`
      ).toBe(404);
    }

    // Photos: allowed for CA A valid, 404 for CA B valid
    expect((await caAClient.request(`/api/photos/${photoIdAValid}`)).status).toBe(200);
    expect((await caAClient.request(`/api/photos/${photoIdBValid}`)).status).toBe(404);

    // History never leaks interceptions
    const histRes = await caAClient.request('/api/anomalies/history');
    expect(histRes.status).toBe(200);
    const histIds = (await histRes.json()).history.map(
      (h: { anomalyId: string }) => h.anomalyId
    );
    expect(histIds).toContain(ids.caAValidUntreated1);
    expect(histIds).not.toContain(ids.caAInterception);
    expect(histIds).not.toContain(ids.caBValidUntreated);

    // Social pages exclude interceptions and omit interceptionCount / convertedCount
    const spRes = await caAClient.request('/api/social-pages');
    expect(spRes.status).toBe(200);
    const spBody = await spRes.json();
    const pageA = spBody.pages.find((p: { id: string }) => p.id === socialPageAId);
    expect(pageA).toBeTruthy();
    expect(pageA.reportedCount).toBe(1); // Only caAValidUntreated1, NOT caAInterception
    expect(pageA.interceptionCount).toBeUndefined();
    expect(pageA.convertedCount).toBeUndefined();

    // Check source URL endpoint blocked for CA
    expect(
      (
        await caAClient.request(
          '/api/anomalies/check-source-url?url=https://facebook.com/secret-interception-123'
        )
      ).status
    ).toBe(403);
  });

  it('keeps commune breakdown totals equal to total CA signalements and hides fleet leaderboard', async () => {
    const statsRes = await caAClient.request('/api/stats/summary');
    expect(statsRes.status).toBe(200);
    const stats = await statsRes.json();
    expect(stats.weeklyReport.total).toBe(4);
    expect(stats.scooterLeaderboard).toEqual([]);
    const circSum = stats.weeklyReport.byCirconscription.reduce(
      (acc: number, c: { reported: number }) => acc + c.reported,
      0
    );
    expect(circSum).toBe(stats.weeklyReport.total);

    const listRes = await caAClient.request('/api/anomalies');
    const listBody = await listRes.json();
    const sidiDef = CIRCONSCRIPTIONS.find((c) => c.id === 'sidi_mhamed')!;
    const perCommuneSum = sidiDef.communes.reduce(
      (acc, commune) =>
        acc +
        listBody.anomalies.filter((a: { commune: string }) => a.commune === commune)
          .length,
      0
    );
    expect(perCommuneSum).toBe(stats.weeklyReport.total);
  });

  it('returns 403 by default for all non-treat mutations, edits, and admin endpoints', async () => {
    const blocked: Array<{ method: string; url: string; json?: unknown }> = [
      {
        method: 'POST',
        url: '/api/anomalies',
        json: {
          week: getCurrentWeekId(),
          circonscription: 'sidi_mhamed',
          commune: 'Alger-Centre',
          type: 'dechets_menagers',
          epic: 'NETCOM',
          priority: 'normale',
          location: 'Rue Interdite',
        },
      },
      {
        method: 'PATCH',
        url: `/api/anomalies/${ids.caAValidUntreated1}`,
        json: { notes: 'hack' },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${ids.caAValidUntreated1}/status`,
        json: { status: 'in_progress' },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${ids.caAValidUntreated1}/qualify`,
        json: { coordinates: { lat: 36.77, lng: 3.05 } },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${ids.caAValidUntreated1}/photos`,
        json: { kind: 'avant' },
      },
      {
        method: 'POST',
        url: `/api/anomalies/${ids.caAValidUntreated1}/validate`,
        json: { decision: 'valide' },
      },
      { method: 'DELETE', url: `/api/anomalies/${ids.caAValidUntreated1}` },
      {
        method: 'POST',
        url: '/api/social-pages',
        json: {
          name: 'Page Interdite',
          platform: 'facebook',
          pageUrl: 'https://facebook.com/interdite',
          circonscription: 'sidi_mhamed',
          commune: 'Alger-Centre',
        },
      },
      { method: 'GET', url: '/api/settings' },
      { method: 'GET', url: '/api/users' },
      { method: 'GET', url: '/api/audit' },
      { method: 'GET', url: '/api/admin/anomalies/duplicates' },
      { method: 'GET', url: '/api/broadcasts' },
      { method: 'POST', url: '/api/weekly-summary', json: {} },
    ];

    for (const req of blocked) {
      const res = await caAClient.request(req.url, {
        method: req.method,
        json: req.json,
      });
      expect(res.status, `${req.method} ${req.url}`).toBe(403);
    }

    // Other roles cannot call the dedicated CA treat route
    expect(
      (await chefClient.request(`/api/anomalies/${ids.caAValidUntreated1}/treat`, { method: 'POST' })).status
    ).toBe(403);
    expect(
      (await scooterClient.request(`/api/anomalies/${ids.caAValidUntreated1}/treat`, { method: 'POST' })).status
    ).toBe(403);
  });

  it('validates strict treatment rules: mandatory photo APRÈS, no extra fields, open->treated only, immediate validation', async () => {
    // 1. CA A cannot treat CA B item -> 404
    const fdCross = new FormData();
    fdCross.append('photo', new Blob([PNG_1X1], { type: 'image/png' }), 'apres.png');
    expect(
      (await caAClient.request(`/api/anomalies/${ids.caBValidUntreated}/treat`, { method: 'POST', formData: fdCross })).status
    ).toBe(404);

    // 2. Without photo APRÈS -> 400 (even though global requireAfterPhoto = false)
    const fdNoPhoto = new FormData();
    fdNoPhoto.append('comment', 'Sans photo');
    const noPhotoRes = await caAClient.request(
      `/api/anomalies/${ids.caAValidUntreated1}/treat`,
      { method: 'POST', formData: fdNoPhoto }
    );
    expect(noPhotoRes.status).toBe(400);
    expect((await noPhotoRes.json()).code).toBe('AFTER_PHOTO_REQUIRED');

    // 3. Disallowed extra body field -> 403
    const fdExtra = new FormData();
    fdExtra.append('photo', new Blob([PNG_1X1], { type: 'image/png' }), 'apres.png');
    fdExtra.append('commune', 'Rouiba');
    const extraRes = await caAClient.request(
      `/api/anomalies/${ids.caAValidUntreated1}/treat`,
      { method: 'POST', formData: fdExtra }
    );
    expect(extraRes.status).toBe(403);
    expect((await extraRes.json()).code).toBe('DISALLOWED_FIELD');

    // 4. Disallowed file field (photoBefore) -> 403
    const fdBadFile = new FormData();
    fdBadFile.append('photoBefore', new Blob([PNG_1X1], { type: 'image/png' }), 'avant.png');
    const badFileRes = await caAClient.request(
      `/api/anomalies/${ids.caAValidUntreated1}/treat`,
      { method: 'POST', formData: fdBadFile }
    );
    expect(badFileRes.status).toBe(403);

    // 5. Already treated cannot be reopened -> 409; in_progress can be closed with photo APRÈS -> 200
    const fdTreated = new FormData();
    fdTreated.append('photo', new Blob([PNG_1X1], { type: 'image/png' }), 'apres.png');
    expect(
      (await caAClient.request(`/api/anomalies/${ids.caAValidTreated}/treat`, { method: 'POST', formData: fdTreated })).status
    ).toBe(409);

    const fdInProg = new FormData();
    fdInProg.append('photo', new Blob([PNG_1X1], { type: 'image/png' }), 'apres.png');
    const inProgRes = await caAClient.request(`/api/anomalies/${ids.caAValidInProgress}/treat`, { method: 'POST', formData: fdInProg });
    expect(inProgRes.status).toBe(200);
    expect((await inProgRes.json()).anomaly.status).toBe('treated');

    // 6. Valid treatment succeeds with immediate validation despite global validationRequired = true
    const fdOk = new FormData();
    fdOk.append('photo', new Blob([PNG_1X1], { type: 'image/png' }), 'apres.png');
    fdOk.append('comment', 'Intervention terminée par équipe CA.');
    const okRes = await caAClient.request(
      `/api/anomalies/${ids.caAValidUntreated1}/treat`,
      { method: 'POST', formData: fdOk }
    );
    expect(okRes.status).toBe(200);
    const treated = (await okRes.json()).anomaly;
    expect(treated.status).toBe('treated');
    expect(treated.validationStatus).toBe('valide');
    expect(treated.treatedBy).toBe(caAUserId);
    expect(treated.validatedBy).toBe(caAUserId);
    expect(treated.validationComment).toBe('Intervention terminée par équipe CA.');
    expect(treated.photosApres.length).toBeGreaterThan(0);

    // 7. Re-treating the same point is refused (cannot reopen)
    const fdAgain = new FormData();
    fdAgain.append('photo', new Blob([PNG_1X1], { type: 'image/png' }), 'apres2.png');
    expect(
      (await caAClient.request(`/api/anomalies/${ids.caAValidUntreated1}/treat`, { method: 'POST', formData: fdAgain })).status
    ).toBe(409);
  });

  it('enforces single active account per CA and server-side ca_permissions', async () => {
    // Missing circonscriptionId -> 400
    const missingCirc = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'ca_missing',
        fullName: 'Sans CA',
        role: 'responsable_ca',
      },
    });
    expect(missingCirc.status).toBe(400);

    // Duplicate active account for sidi_mhamed -> 409
    const dupRes = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'ca_sidi_dup',
        fullName: 'Doublon CA',
        role: 'responsable_ca',
        circonscriptionId: 'sidi_mhamed',
      },
    });
    expect(dupRes.status).toBe(409);

    // Disable canTreat and canSocialPages for sidi_mhamed in ca_permissions
    await db.run(
      `INSERT INTO ca_permissions (circonscription_id, can_treat, can_social_pages)
       VALUES ('sidi_mhamed', false, false)`
    );

    const fdBlocked = new FormData();
    fdBlocked.append('photo', new Blob([PNG_1X1], { type: 'image/png' }), 'apres.png');
    const treatBlocked = await caAClient.request(
      `/api/anomalies/${ids.caAValidUntreated2}/treat`,
      { method: 'POST', formData: fdBlocked }
    );
    expect(treatBlocked.status).toBe(403);
    expect((await treatBlocked.json()).code).toBe('FEATURE_DISABLED');

    const spBlocked = await caAClient.request('/api/social-pages');
    expect(spBlocked.status).toBe(403);
    expect((await spBlocked.json()).code).toBe('FEATURE_DISABLED');

    // CA B (rouiba) unaffected
    expect((await caBClient.request('/api/social-pages')).status).toBe(200);
    expect(caBUserId).toBeGreaterThan(0);
  });

  it('scopes GET /api/ca/anomalies/:id/history and enforces canViewHistory', async () => {
    // CA A sees history for its own visible signalement
    const okHist = await caAClient.request(`/api/ca/anomalies/${ids.caAValidUntreated1}/history`);
    expect(okHist.status).toBe(200);
    const okBody = await okHist.json();
    expect(okBody.anomalyId).toBe(ids.caAValidUntreated1);
    expect(Array.isArray(okBody.timeline)).toBe(true);
    expect(okBody.timeline.length).toBeGreaterThanOrEqual(1);

    // CA A cannot see history for interception or CA B records (404)
    expect(
      (await caAClient.request(`/api/ca/anomalies/${ids.caAInterception}/history`)).status
    ).toBe(404);
    expect(
      (await caAClient.request(`/api/ca/anomalies/${ids.caBValidUntreated}/history`)).status
    ).toBe(404);

    // Disable canViewHistory for sidi_mhamed -> 403 FEATURE_DISABLED
    await db.run(
      `INSERT INTO ca_permissions (circonscription_id, can_view_history)
       VALUES ('sidi_mhamed', false)
       ON CONFLICT (circonscription_id) DO UPDATE SET can_view_history = false`
    );
    const blockedHist = await caAClient.request(
      `/api/ca/anomalies/${ids.caAValidUntreated1}/history`
    );
    expect(blockedHist.status).toBe(403);
    expect((await blockedHist.json()).code).toBe('FEATURE_DISABLED');
  });

  it('immediately revokes access when a responsable_ca account is suspended', async () => {
    const suspendRes = await adminClient.request(`/api/users/${caAUserId}`, {
      method: 'PATCH',
      json: { active: false },
    });
    expect(suspendRes.status).toBe(200);

    // Existing session cookie is immediately invalidated
    expect((await caAClient.request('/api/auth/me')).status).toBe(401);
    expect((await caAClient.request('/api/anomalies')).status).toBe(401);

    // New login attempt fails
    const relogin = new CookieSessionClient(baseUrl);
    const loginRes = await relogin.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'ca_sidi_mhamed', password: 'StrongTestPass!2026' },
    });
    expect(loginRes.status).toBe(401);
  });
});
