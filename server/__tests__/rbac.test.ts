import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import { Pool } from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { openDatabase } from '../db';
import { hashPassword } from '../auth';
import { CIRCONSCRIPTIONS, getCurrentWeekId } from '../referentiel';
import { getEffectiveScope } from '../scope';
import { seedDemoDataset } from '../seedData';

class CookieSessionClient {
  private cookies = new Map<string, string>();
  constructor(private readonly baseUrl: string) {}

  private buildCookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private captureCookies(res: Response) {
    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const rawList = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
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
    if (cookieHeader) {
      headers['Cookie'] = cookieHeader;
    }

    let body: BodyInit | undefined;
    if (init.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.json);
    } else if (init.formData) {
      body = init.formData;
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

async function createSampleJpegBuffer(label: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <rect width="320" height="200" fill="#1e293b"/>
    <text x="160" y="100" text-anchor="middle" fill="#ffffff" font-size="22">${label}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

describe('RBAC, Perimeter Scope, Photos & Assignments', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let closeDb: () => Promise<void>;
  const adminUrl = 'postgres://postgres:postgres@localhost:5432/postgres';
  const testDbName = 'scooter_rbac_test';
  const testDbUrl = `postgres://postgres:postgres@localhost:5432/${testDbName}`;

  let pgAvailable = false;

  async function checkPgAvailable(): Promise<boolean> {
    const probePool = new Pool({
      connectionString: adminUrl,
      connectionTimeoutMillis: 800,
    });
    try {
      await probePool.query('SELECT 1');
      return true;
    } catch {
      return false;
    } finally {
      await probePool.end().catch(() => {});
    }
  }

  async function resetTestDb(dbName = testDbName) {
    if (!pgAvailable) return;
    const adminPool = new Pool({ connectionString: adminUrl });
    try {
      await adminPool.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [dbName]
      );
      await adminPool.query(`DROP DATABASE IF EXISTS ${dbName}`);
      await adminPool.query(`CREATE DATABASE ${dbName}`);
    } finally {
      await adminPool.end();
    }
  }

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-rbac-test-'));
    const uploadDir = path.join(tmpDir, 'uploads');
    pgAvailable = await checkPgAvailable();
    process.env.DATABASE_URL = pgAvailable ? testDbUrl : '';
    process.env.UPLOAD_DIR = uploadDir;
    process.env.ADMIN_INITIAL_PASSWORD = '';

    await resetTestDb(testDbName);

    const { app, db } = await createApp({
      databaseUrl: pgAvailable ? testDbUrl : '',
      uploadDir,
      disableRateLimit: true,
    });
    closeDb = () => db.close();

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (closeDb) {
      await closeDb();
    }
    if (pgAvailable) {
      const adminPool = new Pool({ connectionString: adminUrl });
      try {
        await adminPool.query(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
          [testDbName]
        );
        await adminPool.query(`DROP DATABASE IF EXISTS ${testDbName}`);
      } finally {
        await adminPool.end();
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it(
    'seed covers 100% of the 14 circonscriptions and 57 communes without gaps',
    async () => {
      const unitDbName = 'scooter_unit_cov_test';
    const unitDbUrl = `postgres://postgres:postgres@localhost:5432/${unitDbName}`;
    await resetTestDb(unitDbName);
    const memDb = await openDatabase(pgAvailable ? unitDbUrl : '');
    const seedTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-seed-cov-'));
    await seedDemoDataset(memDb, seedTmp, {
      adminPassword: 'AdminTest123!',
      demoPassword: 'DemoUser123!',
      includeBaselineAnomalies: false,
    });

    const activeRows = await memDb.all<{
      circonscription_id: string;
      commune: string;
    }>('SELECT circonscription_id, commune FROM assignments WHERE active_to IS NULL');

    const assignedSet = new Set(
      activeRows.map((r) => `${r.circonscription_id}::${r.commune}`)
    );

    let totalCommunes = 0;
    for (const ca of CIRCONSCRIPTIONS) {
      for (const commune of ca.communes) {
        totalCommunes++;
        expect(assignedSet.has(`${ca.id}::${commune}`)).toBe(true);
      }
    }
    expect(CIRCONSCRIPTIONS).toHaveLength(14);
    expect(totalCommunes).toBe(57);

    await memDb.close();
    fs.rmSync(seedTmp, { recursive: true, force: true });
    if (pgAvailable) {
      const adminPool = new Pool({ connectionString: adminUrl });
      await adminPool.query(`DROP DATABASE IF EXISTS ${unitDbName}`);
      await adminPool.end();
    }
  }, 15000);

  it('computes effective scope accurately for admin, chef_section and scooter', async () => {
    const unitDbName = 'scooter_unit_scope_test';
    const unitDbUrl = `postgres://postgres:postgres@localhost:5432/${unitDbName}`;
    await resetTestDb(unitDbName);
    const memDb = await openDatabase(pgAvailable ? unitDbUrl : '');
    const pwdHash = await hashPassword('TestPass123!');
    const secId = (
      await memDb.get<{ id: number }>(
        "INSERT INTO sections (name) VALUES ('Section Test') RETURNING id"
      )
    )!.id;
    const chefId = (
      await memDb.get<{ id: number }>(
        `INSERT INTO users (username, full_name, role, section_id, password_hash, must_change_password, active)
         VALUES ('chef.test', 'Chef Test', 'chef_section', $1, $2, 0, 1)
         RETURNING id`,
        [secId, pwdHash]
      )
    )!.id;
    const scooterId = (
      await memDb.get<{ id: number }>(
        `INSERT INTO users (username, full_name, role, section_id, password_hash, must_change_password, active)
         VALUES ('sc.test', 'Scooter Test', 'scooter', $1, $2, 0, 1)
         RETURNING id`,
        [secId, pwdHash]
      )
    )!.id;
    await memDb.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary)
       VALUES ($1, 'sidi_mhamed', 'Alger-Centre', 1)`,
      [scooterId]
    );

    const scooterScope = await getEffectiveScope(memDb, {
      id: scooterId,
      role: 'scooter',
      sectionId: secId,
    });
    expect(scooterScope.all).toBe(false);
    expect(Array.from(scooterScope.communes)).toEqual(['Alger-Centre']);

    const chefScope = await getEffectiveScope(memDb, {
      id: chefId,
      role: 'chef_section',
      sectionId: secId,
    });
    expect(chefScope.all).toBe(false);
    expect(Array.from(chefScope.communes)).toContain('Alger-Centre');
    await memDb.close();
    if (pgAvailable) {
      const adminPool = new Pool({ connectionString: adminUrl });
      await adminPool.query(`DROP DATABASE IF EXISTS ${unitDbName}`);
      await adminPool.end();
    }
  });

  it('enforces end-to-end RBAC, 404 isolation, photo requirements, chef validation & immediate assignment change', async () => {
    const adminClient = new CookieSessionClient(baseUrl);
    const chefClient = new CookieSessionClient(baseUrl);
    const scooterClient = new CookieSessionClient(baseUrl);

    // 1. Bootstrap first-run admin + demo team
    const statusRes = await adminClient.request('/api/auth/bootstrap-status');
    expect(statusRes.status).toBe(200);
    const statusJson = (await statusRes.json()) as { needsSetup: boolean };
    expect(statusJson.needsSetup).toBe(true);

    const bootRes = await adminClient.request('/api/auth/bootstrap', {
      method: 'POST',
      json: {
        username: 'admin.wilaya',
        fullName: 'Admin Wilaya',
        password: 'AdminPassword16!',
        seedDemoTeam: true,
      },
    });
    expect(bootRes.status).toBe(201);
    const bootJson = (await bootRes.json()) as {
      seededAccounts: { username: string; role: string; temporaryPassword?: string }[];
    };
    const chefDemo = bootJson.seededAccounts.find((a) => a.username === 'chef.centre');
    expect(chefDemo?.temporaryPassword).toBeTruthy();

    // 2. Admin creates a dedicated scooter account and assigns it to Sidi M'Hamed / Alger-Centre
    const createScooterRes = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'scooter.test1',
        fullName: 'Inspecteur Test 1',
        role: 'scooter',
        sectionId: 1,
        phone: '0550001122',
        temporaryPassword: 'TempScooter16!',
      },
    });
    expect(createScooterRes.status).toBe(201);
    const createdScooter = (await createScooterRes.json()) as { user: { id: number } };
    const scooterUserId = createdScooter.user.id;

    const assignRes = await adminClient.request(`/api/users/${scooterUserId}/assignments`, {
      method: 'PUT',
      json: {
        items: [
          {
            circonscriptionId: 'sidi_mhamed',
            commune: 'Alger-Centre',
            isPrimary: true,
          },
        ],
        reason: 'Affectation initiale Sidi M Hamed',
      },
    });
    expect(assignRes.status).toBe(200);

    // 3. Scooter logs in, must change password before full workflow
    const scLoginRes = await scooterClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'scooter.test1', password: 'TempScooter16!' },
    });
    expect(scLoginRes.status).toBe(200);
    const scLoginJson = (await scLoginRes.json()) as {
      user: { mustChangePassword: boolean };
    };
    expect(scLoginJson.user.mustChangePassword).toBe(true);

    const scChangePwdRes = await scooterClient.request('/api/auth/change-password', {
      method: 'POST',
      json: {
        currentPassword: 'TempScooter16!',
        newPassword: 'ScooterFinal16!',
      },
    });
    expect(scChangePwdRes.status).toBe(200);

    // 4. Scooter cannot create an anomaly outside its assigned commune (Rouiba -> 403)
    const outOfScopeCreate = await scooterClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: 'S48',
        circonscription: 'rouiba',
        commune: 'Rouiba',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Rue Principale Rouiba',
        origin: 'terrain',
      },
    });
    expect(outOfScopeCreate.status).toBe(403);

    // 5. Admin creates an out-of-perimeter anomaly in Rouiba with photoBefore; scooter gets 404 on anomaly & photo
    const rouibaJpg = await createSampleJpegBuffer('ROUIBA-AVANT');
    const adminCreateRouiba = await adminClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: 'S48',
        circonscription: 'rouiba',
        commune: 'Rouiba',
        type: 'decharge_sauvage',
        priority: 'critique',
        epic: 'ASROUT',
        status: 'untreated',
        location: 'Zone Est Rouiba',
        origin: 'terrain',
        photoBefore: `data:image/jpeg;base64,${rouibaJpg.toString('base64')}`,
      },
    });
    expect(adminCreateRouiba.status).toBe(201);
    const rouibaAno = (await adminCreateRouiba.json()) as {
      anomaly: { id: string; photosAvant: { id: number }[] };
    };
    expect(rouibaAno.anomaly.photosAvant.length).toBeGreaterThanOrEqual(1);

    const scGetRouiba = await scooterClient.request(`/api/anomalies/${rouibaAno.anomaly.id}`);
    expect(scGetRouiba.status).toBe(404);
    const scGetRouibaPhoto = await scooterClient.request(
      `/api/photos/${rouibaAno.anomaly.photosAvant[0].id}`
    );
    expect(scGetRouibaPhoto.status).toBe(404);

    // 6. Scooter creates a signalement in Alger-Centre (with mandatory photoBefore + video link + GPS), cannot set treated without photoAfter (400)
    const initBeforeBuf = await createSampleJpegBuffer('AVANT-INIT');
    const scCreateCenter = await scooterClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: 'S48',
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Rue Didouche Mourad, Alger-Centre',
        origin: 'terrain',
        reportNature: 'interception',
        sourceUrl: 'https://facebook.com/alger-centre/videos/1001',
        coordinates: { lat: 36.771, lng: 3.056 },
        photoBefore: `data:image/jpeg;base64,${initBeforeBuf.toString('base64')}`,
      },
    });
    expect(scCreateCenter.status).toBe(201);
    const scCreatedBody = (await scCreateCenter.json()) as {
      anomaly: { id: string; week: string; origin: string; reportNature: string };
    };
    expect(scCreatedBody.anomaly.week).toBe(getCurrentWeekId());
    expect(scCreatedBody.anomaly.origin).toBe('reseaux_sociaux');
    expect(scCreatedBody.anomaly.reportNature).toBe('signalement');
    const scAnoId = scCreatedBody.anomaly.id;

    // Attempt to mark treated without after photo -> rejected 400
    const missingAfterRes = await scooterClient.request(`/api/anomalies/${scAnoId}/status`, {
      method: 'POST',
      json: { status: 'treated', comment: 'Tente sans photo' },
    });
    expect(missingAfterRes.status).toBe(400);
    const missingAfterBody = (await missingAfterRes.json()) as { code: string };
    expect(missingAfterBody.code).toBe('AFTER_PHOTO_REQUIRED');

    // Move to in_progress first
    const inProgRes = await scooterClient.request(`/api/anomalies/${scAnoId}/status`, {
      method: 'POST',
      json: { status: 'in_progress', comment: 'Equipe sur place' },
    });
    expect(inProgRes.status).toBe(200);

    // Upload avant & apres real JPEGs via multipart
    const beforeBuf = await createSampleJpegBuffer('AVANT');
    const afterBuf = await createSampleJpegBuffer('APRES');

    const fdBefore = new FormData();
    fdBefore.append('kind', 'avant');
    fdBefore.append('photo', new Blob([new Uint8Array(beforeBuf)], { type: 'image/jpeg' }), 'avant.jpg');
    const upBefore = await scooterClient.request(`/api/anomalies/${scAnoId}/photos`, {
      method: 'POST',
      formData: fdBefore,
    });
    expect(upBefore.status).toBe(201);

    const fdAfter = new FormData();
    fdAfter.append('kind', 'apres');
    fdAfter.append('photo', new Blob([new Uint8Array(afterBuf)], { type: 'image/jpeg' }), 'apres.jpg');
    const upAfter = await scooterClient.request(`/api/anomalies/${scAnoId}/photos`, {
      method: 'POST',
      formData: fdAfter,
    });
    expect(upAfter.status).toBe(201);

    // Now mark treated -> succeeds & is directly validated without mandatory Chef de Section approval
    const treatedRes = await scooterClient.request(`/api/anomalies/${scAnoId}/status`, {
      method: 'POST',
      json: { status: 'treated', comment: 'Nettoyage terminé' },
    });
    expect(treatedRes.status).toBe(200);
    const treatedBody = (await treatedRes.json()) as {
      anomaly: { status: string; validationStatus: string };
    };
    expect(treatedBody.anomaly.status).toBe('treated');
    expect(treatedBody.anomaly.validationStatus).toBe('valide');

    // 7. Chef de Section logs in, changes temp password, and can still optionally record review
    const chefLogin = await chefClient.request('/api/auth/login', {
      method: 'POST',
      json: {
        username: 'chef.centre',
        password: chefDemo!.temporaryPassword,
      },
    });
    expect(chefLogin.status).toBe(200);
    await chefClient.request('/api/auth/change-password', {
      method: 'POST',
      json: {
        currentPassword: chefDemo!.temporaryPassword,
        newPassword: 'ChefFinal16!',
      },
    });

    const valRes = await chefClient.request(`/api/anomalies/${scAnoId}/validate`, {
      method: 'POST',
      json: { decision: 'valide', comment: 'Conforme après vérification' },
    });
    expect(valRes.status).toBe(200);
    const valBody = (await valRes.json()) as {
      anomaly: { validationStatus: string };
    };
    expect(valBody.anomaly.validationStatus).toBe('valide');

    // 8. Admin reassigns scooter to Bab El Oued -> immediate effect WITHOUT re-login!
    const reassignRes = await adminClient.request(`/api/users/${scooterUserId}/assignments`, {
      method: 'PUT',
      json: {
        items: [
          {
            circonscriptionId: 'bab_el_oued',
            commune: 'Bab El Oued',
            isPrimary: true,
          },
        ],
        reason: 'Redéploiement opérationnel vers Bab El Oued',
      },
    });
    expect(reassignRes.status).toBe(200);

    // Verify assignment history archived old row
    const histRes = await adminClient.request(
      `/api/users/${scooterUserId}/assignments/history`
    );
    expect(histRes.status).toBe(200);
    const histJson = (await histRes.json()) as {
      history: { commune: string; activeTo: string | null }[];
    };
    expect(histJson.history.some((h) => h.commune === 'Alger-Centre' && h.activeTo !== null)).toBe(true);
    expect(histJson.history.some((h) => h.commune === 'Bab El Oued' && h.activeTo === null)).toBe(true);

    // Immediately without re-login, scooter gets 404 on old Alger-Centre anomaly
    const scOldGet = await scooterClient.request(`/api/anomalies/${scAnoId}`);
    expect(scOldGet.status).toBe(404);

    // 9. Targeted Fleet Broadcasts: admin creates CA-targeted & global broadcasts, scooter only sees matching ones
    const forbiddenBcRes = await scooterClient.request('/api/admin/broadcasts', {
      method: 'POST',
      json: {
        title: 'Test non autorisé',
        message: 'Un scooter ne peut pas diffuser',
        priority: 'urgent',
        targetType: 'all',
      },
    });
    expect(forbiddenBcRes.status).toBe(403);

    const bcBabElOued = await adminClient.request('/api/admin/broadcasts', {
      method: 'POST',
      json: {
        title: 'Opération Bab El Oued',
        message: 'Nettoyage prioritaire avenue Colonel Lotfi',
        priority: 'urgent',
        targetType: 'circonscription',
        targetCirconscription: 'bab_el_oued',
        expiresInHours: 12,
      },
    });
    expect(bcBabElOued.status).toBe(201);

    const bcHydra = await adminClient.request('/api/admin/broadcasts', {
      method: 'POST',
      json: {
        title: 'Opération Hydra',
        message: 'Ciblée uniquement sur Hydra',
        priority: 'normal',
        targetType: 'circonscription',
        targetCirconscription: 'bir_mourad_rais',
      },
    });
    expect(bcHydra.status).toBe(201);

    const scBroadcastsRes = await scooterClient.request('/api/broadcasts');
    expect(scBroadcastsRes.status).toBe(200);
    const scBroadcastsBody = (await scBroadcastsRes.json()) as {
      broadcasts: { title: string }[];
    };
    expect(
      scBroadcastsBody.broadcasts.some((b) => b.title === 'Opération Bab El Oued')
    ).toBe(true);
    expect(
      scBroadcastsBody.broadcasts.some((b) => b.title === 'Opération Hydra')
    ).toBe(false);

    // 10. Duplicate Detection & Lossless Merge: cluster nearby anomalies & preserve photos + social link
    const dupA = await adminClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: 'S48',
        circonscription: 'bab_el_oued',
        commune: 'Bab El Oued',
        type: 'dechets_menagers',
        priority: 'normale',
        epic: 'NETCOM',
        location: 'Place des Trois Horloges',
        notes: 'Premier signalement terrain',
        coordinates: { lat: 36.7912, lng: 3.0498 },
        origin: 'terrain',
      },
    });
    expect(dupA.status).toBe(201);
    const dupAId = ((await dupA.json()) as { anomaly: { id: string } }).anomaly.id;

    const dupB = await adminClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week: 'S48',
        circonscription: 'bab_el_oued',
        commune: 'Bab El Oued',
        type: 'dechets_menagers',
        priority: 'critique',
        epic: 'NETCOM',
        location: 'Place Trois Horloges coté arrêt',
        notes: 'Signalement page Facebook',
        coordinates: { lat: 36.79145, lng: 3.04995 },
        origin: 'reseaux_sociaux',
        sourceUrl: 'https://facebook.com/alger-propre/posts/999',
        forceDuplicate: true,
      },
    });
    expect(dupB.status).toBe(201);
    const dupBId = ((await dupB.json()) as { anomaly: { id: string } }).anomaly.id;

    // Upload a photo on dupB before merging
    const dupPhotoBuf = await createSampleJpegBuffer('DOUBLON');
    const fdDup = new FormData();
    fdDup.append('kind', 'avant');
    fdDup.append(
      'photo',
      new Blob([new Uint8Array(dupPhotoBuf)], { type: 'image/jpeg' }),
      'doublon.jpg'
    );
    const upDupPhoto = await adminClient.request(`/api/anomalies/${dupBId}/photos`, {
      method: 'POST',
      formData: fdDup,
    });
    expect(upDupPhoto.status).toBe(201);

    const dupListRes = await adminClient.request(
      '/api/admin/anomalies/duplicates?radiusMeters=100&daysWindow=14'
    );
    expect(dupListRes.status).toBe(200);
    const dupListBody = (await dupListRes.json()) as {
      clusters: { items: { id: string }[] }[];
    };
    const foundCluster = dupListBody.clusters.find(
      (c) =>
        c.items.some((i) => i.id === dupAId) &&
        c.items.some((i) => i.id === dupBId)
    );
    expect(foundCluster).toBeTruthy();

    // Non-admin cannot merge
    const forbiddenMerge = await scooterClient.request('/api/admin/anomalies/merge', {
      method: 'POST',
      json: { primaryId: dupAId, duplicateIds: [dupBId] },
    });
    expect(forbiddenMerge.status).toBe(403);

    // Admin merges dupB into dupA -> preserves photo, social URL, upgraded critique priority
    const mergeRes = await adminClient.request('/api/admin/anomalies/merge', {
      method: 'POST',
      json: { primaryId: dupAId, duplicateIds: [dupBId] },
    });
    expect(mergeRes.status).toBe(200);
    const mergeBody = (await mergeRes.json()) as {
      ok: boolean;
      mergedCount: number;
      anomaly: {
        id: string;
        priority: string;
        origin: string;
        sourceUrl?: string;
        photosAvant?: unknown[];
      };
    };
    expect(mergeBody.ok).toBe(true);
    expect(mergeBody.mergedCount).toBe(1);
    expect(mergeBody.anomaly.priority).toBe('critique');
    expect(mergeBody.anomaly.origin).toBe('reseaux_sociaux');
    expect(mergeBody.anomaly.sourceUrl).toBe(
      'https://facebook.com/alger-propre/posts/999'
    );
    expect((mergeBody.anomaly.photosAvant ?? []).length).toBeGreaterThanOrEqual(1);

    // Merged duplicate is soft-deleted (404)
    const getDeletedDup = await adminClient.request(`/api/anomalies/${dupBId}`);
    expect(getDeletedDup.status).toBe(404);
  }, 25000);
});
