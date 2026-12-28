import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../app';
import { getCurrentWeekId } from '../referentiel';

async function createSampleJpegBuffer(label: string): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200">
    <rect width="320" height="200" fill="#0f766e"/>
    <text x="160" y="100" text-anchor="middle" fill="#ffffff" font-size="22">${label}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

describe('Public Launch Readiness: CORS, Proxy CSRF, Validation, Scope & Interception Flow', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let wsBaseUrl: string;
  let closeDb: () => Promise<void>;
  let closeHub: () => void;

  let adminToken = '';
  let chefCentreToken = '';
  let scooterCentreToken = '';
  let otherScooterId = 0;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-public-test-'));
    const uploadDir = path.join(tmpDir, 'uploads');
    process.env.DATABASE_URL = '';
    process.env.UPLOAD_DIR = uploadDir;
    process.env.ADMIN_INITIAL_PASSWORD = '';

    const { app, db, telemetryHub } = await createApp({
      databaseUrl: '',
      uploadDir,
      disableRateLimit: true,
    });
    closeDb = () => db.close();
    closeHub = () => telemetryHub.close();

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
        telemetryHub.attachWebSocketServer(server);
        resolve();
      });
    });

    // Bootstrap first admin + demo fleet
    const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({
        username: 'admin.public',
        fullName: 'Admin Public Test',
        password: 'AdminPublic16!',
        seedDemoTeam: true,
      }),
    });
    expect(bootRes.status).toBe(201);
    const bootJson = (await bootRes.json()) as {
      sessionToken: string;
      seededAccounts: { username: string; temporaryPassword?: string }[];
    };
    adminToken = bootJson.sessionToken;

    const chefSeed = bootJson.seededAccounts.find((a) => a.username === 'chef.centre')!;
    const scCentreSeed = bootJson.seededAccounts.find((a) => a.username === 'scooter.centre')!;
    const scOtherSectionSeed = bootJson.seededAccounts.find((a) => a.username === 'scooter.hussein')!;

    // Login chef.centre & verify 403 PASSWORD_CHANGE_REQUIRED before changing password
    const chefLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ username: 'chef.centre', password: chefSeed.temporaryPassword }),
    });
    expect(chefLogin.status).toBe(200);
    const chefInitialToken = ((await chefLogin.json()) as { sessionToken: string }).sessionToken;

    const blockedBeforeChange = await fetch(`${baseUrl}/api/anomalies`, {
      headers: { Authorization: `Bearer ${chefInitialToken}` },
    });
    expect(blockedBeforeChange.status).toBe(403);
    expect(((await blockedBeforeChange.json()) as { code: string }).code).toBe('PASSWORD_CHANGE_REQUIRED');

    const chefChangePwd = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chefInitialToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        currentPassword: chefSeed.temporaryPassword,
        newPassword: 'ChefPublic16!',
      }),
    });
    expect(chefChangePwd.status).toBe(200);
    chefCentreToken = ((await chefChangePwd.json()) as { sessionToken: string }).sessionToken;

    // Login scooter.centre & change temporary password
    const scLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ username: 'scooter.centre', password: scCentreSeed.temporaryPassword }),
    });
    expect(scLogin.status).toBe(200);
    const scInitialToken = ((await scLogin.json()) as { sessionToken: string }).sessionToken;

    const scChangePwd = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scInitialToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        currentPassword: scCentreSeed.temporaryPassword,
        newPassword: 'ScooterPublic16!',
      }),
    });
    expect(scChangePwd.status).toBe(200);
    scooterCentreToken = ((await scChangePwd.json()) as { sessionToken: string }).sessionToken;

    // Login scooter.hussein (section 2) to capture its ID
    const scOtherLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ username: 'scooter.hussein', password: scOtherSectionSeed.temporaryPassword }),
    });
    expect(scOtherLogin.status).toBe(200);
    otherScooterId = ((await scOtherLogin.json()) as { user: { id: number } }).user.id;
  });

  afterAll(async () => {
    closeHub?.();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (closeDb) {
      await closeDb();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves health check and enforces auth on protected endpoints', async () => {
    const health = await fetch(`${baseUrl}/api/health`);
    expect(health.status).toBe(200);
    const body = (await health.json()) as { ok: boolean; service: string };
    expect(body.ok).toBe(true);
    expect(body.service).toBe('wilaya-alger-voirie');

    const unauthAnom = await fetch(`${baseUrl}/api/anomalies`);
    expect(unauthAnom.status).toBe(401);

    const unauthUsers = await fetch(`${baseUrl}/api/users`);
    expect(unauthUsers.status).toBe(401);

    const unauthTel = await fetch(`${baseUrl}/api/telemetry/scooters`);
    expect(unauthTel.status).toBe(401);
  });

  it('allows same-origin public custom domain CORS and multi-hop forwarded host CSRF, rejects foreign origin', async () => {
    const allowedCors = await fetch(`${baseUrl}/api/health`, {
      headers: {
        Origin: 'https://voirie.wilaya-alger.dz',
        'X-Forwarded-Host': 'voirie.wilaya-alger.dz, edge.proxy.internal',
      },
    });
    expect(allowedCors.status).toBe(200);
    expect(allowedCors.headers.get('access-control-allow-origin')).toBe(
      'https://voirie.wilaya-alger.dz'
    );

    const blockedCors = await fetch(`${baseUrl}/api/health`, {
      headers: {
        Origin: 'https://evil-domain.example',
        'X-Forwarded-Host': 'voirie.wilaya-alger.dz',
      },
    });
    expect(blockedCors.headers.get('access-control-allow-origin')).toBeNull();

    // Multi-hop forwarded host without X-Requested-With passes same-origin CSRF check
    const csrfPass = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Origin: 'https://voirie.wilaya-alger.dz',
        'X-Forwarded-Host': 'voirie.wilaya-alger.dz, proxy-2.internal',
      },
      body: JSON.stringify({}), // hits validation 400, NOT 403 CSRF!
    });
    expect(csrfPass.status).toBe(400);

    const csrfBlock = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Origin: 'https://attacker.example',
        'X-Forwarded-Host': 'voirie.wilaya-alger.dz',
      },
      body: JSON.stringify({}),
    });
    expect(csrfBlock.status).toBe(403);
  });

  it('returns clean 400/413 JSON responses for malformed IDs, bad JSON, and oversized photos', async () => {
    const badUserPatch = await fetch(`${baseUrl}/api/users/not-a-number`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ fullName: 'Test' }),
    });
    expect(badUserPatch.status).toBe(400);

    const badTaxPatch = await fetch(`${baseUrl}/api/admin/taxonomy/groups/abc`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ labelFr: 'Test' }),
    });
    expect(badTaxPatch.status).toBe(400);

    const badJson = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: '{"broken": ',
    });
    expect(badJson.status).toBe(400);

    // Create anomaly then test >12MB upload returns 413 cleanly
    const created = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        week: 'S48',
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'normale',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Rue Emir Abdelkader',
        origin: 'terrain',
      }),
    });
    expect(created.status).toBe(201);
    const anoId = ((await created.json()) as { anomaly: { id: string } }).anomaly.id;

    const oversized = Buffer.alloc(13 * 1024 * 1024, 0xff);
    const fd = new FormData();
    fd.append('kind', 'avant');
    fd.append('photo', new Blob([oversized], { type: 'image/jpeg' }), 'huge.jpg');
    const upRes = await fetch(`${baseUrl}/api/anomalies/${anoId}/photos`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: fd,
    });
    expect(upRes.status).toBe(413);
  });

  it('prevents cross-section horizontal read on user assignments by chef_section', async () => {
    const crossRead = await fetch(
      `${baseUrl}/api/users/${otherScooterId}/assignments`,
      {
        headers: {
          Authorization: `Bearer ${chefCentreToken}`,
        },
      }
    );
    expect(crossRead.status).toBe(404);

    const crossHist = await fetch(
      `${baseUrl}/api/users/${otherScooterId}/assignments/history`,
      {
        headers: {
          Authorization: `Bearer ${chefCentreToken}`,
        },
      }
    );
    expect(crossHist.status).toBe(404);
  });

  it('runs complete interception -> qualify -> treat -> validate workflow & live GPS telemetry', async () => {
    // 1. Admin creates social media anomaly without photo/GPS -> automatically 'interception'
    const interRes = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        week: 'S48',
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Place Audin',
        origin: 'reseaux_sociaux',
        sourcePlatform: 'facebook',
        sourceUrl: 'https://facebook.com/alger-propre/posts/999',
      }),
    });
    expect(interRes.status).toBe(201);
    const interAno = ((await interRes.json()) as {
      anomaly: { id: string; reportNature: string; status: string };
    }).anomaly;
    expect(interAno.reportNature).toBe('interception');
    expect(interAno.status).toBe('untreated');

    // 2. Scooter is blocked from qualifying interceptions by default (403); admin qualifies it on site
    const beforeJpg = await createSampleJpegBuffer('INTERCEPTION-CAPTEE');
    const scooterQualBlocked = await fetch(`${baseUrl}/api/anomalies/${interAno.id}/qualify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scooterCentreToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        coordinates: { lat: 36.768, lng: 3.053 },
        location: 'Place Audin, Alger-Centre',
        photoBefore: `data:image/jpeg;base64,${beforeJpg.toString('base64')}`,
      }),
    });
    expect(scooterQualBlocked.status).toBe(403);

    const qualRes = await fetch(`${baseUrl}/api/anomalies/${interAno.id}/qualify`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        coordinates: { lat: 36.768, lng: 3.053 },
        location: 'Place Audin, Alger-Centre',
        photoBefore: `data:image/jpeg;base64,${beforeJpg.toString('base64')}`,
      }),
    });
    expect(qualRes.status).toBe(200);
    const qualAno = ((await qualRes.json()) as {
      anomaly: {
        week: string;
        reportNature: string;
        status: string;
        photosAvant: { id: number }[];
      };
    }).anomaly;
    expect(qualAno.week).toBe(getCurrentWeekId());
    expect(qualAno.reportNature).toBe('signalement');
    expect(qualAno.status).toBe('untreated');
    expect(qualAno.photosAvant.length).toBeGreaterThanOrEqual(1);

    // 2b. Scooter report without Photo AVANT + video link + GPS -> rejected 400
    const incompleteScooterRes = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scooterCentreToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        week: 'S48',
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Boulevard Zirout Youcef',
        origin: 'reseaux_sociaux',
      }),
    });
    expect(incompleteScooterRes.status).toBe(400);

    const socialReadyRes = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scooterCentreToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        week: 'S50',
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Rue Larbi Ben Mhidi',
        origin: 'reseaux_sociaux',
        sourceUrl: 'https://facebook.com/alger-propre/videos/123456',
        coordinates: { lat: 36.772, lng: 3.058 },
        photoBefore: `data:image/jpeg;base64,${beforeJpg.toString('base64')}`,
      }),
    });
    expect(socialReadyRes.status).toBe(201);
    const socialReadyAno = ((await socialReadyRes.json()) as {
      anomaly: { week: string; origin: string; reportNature: string };
    }).anomaly;
    expect(socialReadyAno.week).toBe(getCurrentWeekId());
    expect(socialReadyAno.origin).toBe('reseaux_sociaux');
    expect(socialReadyAno.reportNature).toBe('signalement');

    // 3. Scooter uploads photoAfter and directly treats
    const afterJpg = await createSampleJpegBuffer('TRAITE-APRES');
    const fdAfter = new FormData();
    fdAfter.append('kind', 'apres');
    fdAfter.append(
      'photo',
      new Blob([new Uint8Array(afterJpg)], { type: 'image/jpeg' }),
      'apres.jpg'
    );
    const upAfter = await fetch(`${baseUrl}/api/anomalies/${interAno.id}/photos`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scooterCentreToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: fdAfter,
    });
    expect(upAfter.status).toBe(201);

    const treatRes = await fetch(`${baseUrl}/api/anomalies/${interAno.id}/status`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scooterCentreToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ status: 'treated', comment: 'Nettoyage complet' }),
    });
    expect(treatRes.status).toBe(200);
    const treatedAno = ((await treatRes.json()) as {
      anomaly: { status: string; validationStatus: string };
    }).anomaly;
    expect(treatedAno.status).toBe('treated');
    expect(treatedAno.validationStatus).toBe('valide');

    // 3b. Scooter treatment history endpoint returns scoped timeline entries
    const histRes = await fetch(`${baseUrl}/api/anomalies/history?mineOnly=1`, {
      headers: { Authorization: `Bearer ${scooterCentreToken}` },
    });
    expect(histRes.status).toBe(200);
    const histJson = (await histRes.json()) as {
      history: { anomalyId: string; event: string }[];
    };
    expect(histJson.history.some((h) => h.anomalyId === interAno.id && h.event === 'status_changed')).toBe(true);

    // 4. Optional supervisor review endpoint remains accessible if needed
    const valRes = await fetch(`${baseUrl}/api/anomalies/${interAno.id}/validate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${chefCentreToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ decision: 'valide', comment: 'Validé terrain' }),
    });
    expect(valRes.status).toBe(200);

    // 5. Scooter sends live GPS telemetry + connects WebSocket
    const hbRes = await fetch(`${baseUrl}/api/telemetry/heartbeat`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scooterCentreToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        batteryLevel: 84,
        isCharging: false,
        currentSpeedKmh: 28,
        connectionState: 'online',
        signalQuality: 'good',
        lat: 36.7681,
        lng: 3.0532,
        gpsStatus: 'granted',
        gpsAccuracyM: 8,
      }),
    });
    expect(hbRes.status).toBe(200);
    const hbJson = (await hbRes.json()) as {
      unit: { gpsStatus: string; coordinates: { lat: number; lng: number } };
    };
    expect(hbJson.unit.gpsStatus).toBe('granted');
    expect(hbJson.unit.coordinates.lat).toBeCloseTo(36.7681, 3);

    // Verify WebSocket telemetry stream rejects ?token= without cookie and accepts cookie auth
    const wsTokenRejected = await new Promise<boolean>((resolve) => {
      const badWs = new WebSocket(
        `${wsBaseUrl}/api/telemetry/ws?token=${encodeURIComponent(adminToken)}`
      );
      const timer = setTimeout(() => {
        badWs.terminate();
        resolve(false);
      }, 2000);
      badWs.on('unexpected-response', (_req, res) => {
        clearTimeout(timer);
        resolve(res.statusCode === 401);
      });
      badWs.on('error', () => {
        clearTimeout(timer);
        resolve(true);
      });
      badWs.on('open', () => {
        clearTimeout(timer);
        badWs.close();
        resolve(false);
      });
    });
    expect(wsTokenRejected).toBe(true);

    const wsMessage = await new Promise<{ type: string }>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/api/telemetry/ws`, {
        headers: {
          Cookie: `wilaya_session=${encodeURIComponent(adminToken)}`,
        },
      });
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS timeout'));
      }, 4000);
      ws.on('message', (raw) => {
        clearTimeout(timer);
        const parsed = JSON.parse(raw.toString('utf8')) as { type: string };
        ws.close();
        resolve(parsed);
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    expect(wsMessage.type).toBe('telemetry:snapshot');

    // Verify native mobile login (cookie-less + X-Client-Platform: mobile-native) and Bearer WebSocket auth
    const mobileLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Client-Platform': 'mobile-native',
      },
      body: JSON.stringify({
        username: 'scooter.centre',
        password: 'ScooterPublic16!',
      }),
    });
    expect(mobileLogin.status).toBe(200);
    const mobileToken = ((await mobileLogin.json()) as { sessionToken: string }).sessionToken;
    expect(mobileToken).toBeTruthy();

    const wsBearerOpen = await new Promise<boolean>((resolve, reject) => {
      const ws = new WebSocket(`${wsBaseUrl}/api/telemetry/ws`, {
        headers: {
          Authorization: `Bearer ${mobileToken}`,
        },
      });
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error('WS Bearer timeout'));
      }, 4000);
      ws.on('open', () => {
        clearTimeout(timer);
        ws.close();
        resolve(true);
      });
      ws.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    expect(wsBearerOpen).toBe(true);

    // 6. Verify upgraded scooter ranking & period support in /api/stats/summary
    const activeWeek = getCurrentWeekId();
    const statsWeekRes = await fetch(
      `${baseUrl}/api/stats/summary?week=${encodeURIComponent(activeWeek)}&period=week`,
      {
        headers: { Authorization: `Bearer ${adminToken}` },
      }
    );
    expect(statsWeekRes.status).toBe(200);
    const statsWeek = (await statsWeekRes.json()) as {
      period: string;
      week: string;
      scooterLeaderboard: Array<{
        rank: number;
        userId: number;
        username: string;
        score: number;
        hasActivity: boolean;
        treatedCount: number;
        resolutionRate: number;
        evidenceRate: number;
        scoreBreakdown: {
          resolutionPts: number;
          slaPts: number;
          evidencePts: number;
          qualityPts: number;
          volumePts: number;
        };
      }>;
    };
    expect(statsWeek.period).toBe('week');
    expect(statsWeek.week).toBe(activeWeek);
    expect(statsWeek.scooterLeaderboard.length).toBeGreaterThanOrEqual(2);
    expect(statsWeek.scooterLeaderboard[0].rank).toBe(1);
    const scCentreRank = statsWeek.scooterLeaderboard.find((s) => s.username === 'scooter.centre');
    expect(scCentreRank).toBeDefined();
    expect(scCentreRank!.hasActivity).toBe(true);
    expect(scCentreRank!.treatedCount).toBeGreaterThanOrEqual(1);
    expect(scCentreRank!.score).toBeGreaterThan(0);
    expect(scCentreRank!.score).toBeLessThanOrEqual(100);
    expect(scCentreRank!.evidenceRate).toBeGreaterThan(0);
    expect(scCentreRank!.evidenceRate).toBeLessThanOrEqual(100);
    expect(scCentreRank!.scoreBreakdown.evidencePts).toBe(
      Number(((scCentreRank!.evidenceRate / 100) * 20).toFixed(1))
    );

    const statsAllRes = await fetch(`${baseUrl}/api/stats/summary?week=S48&period=all`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(statsAllRes.status).toBe(200);
    const statsAll = (await statsAllRes.json()) as { period: string; scooterLeaderboard: Array<{ rank: number }> };
    expect(statsAll.period).toBe('all');
    expect(statsAll.scooterLeaderboard.map((s) => s.rank)).toEqual(
      statsAll.scooterLeaderboard.map((_, i) => i + 1)
    );
  });

  it('extracts coordinates from Google Maps links and blocks untrusted hosts on /api/geo/resolve-link', async () => {
    const gmapsUrl =
      'https://www.google.com/maps/place/Alger-Centre/@36.76812,3.05324,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d36.76895!4d3.05412';
    const okRes = await fetch(
      `${baseUrl}/api/geo/resolve-link?url=${encodeURIComponent(gmapsUrl)}`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(okRes.status).toBe(200);
    const okJson = (await okRes.json()) as {
      ok: boolean;
      lat: number;
      lng: number;
      label?: string;
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.lat).toBeCloseTo(36.76895, 5);
    expect(okJson.lng).toBeCloseTo(3.05412, 5);
    expect(okJson.label).toBe('Alger-Centre');

    const ssrfRes = await fetch(
      `${baseUrl}/api/geo/resolve-link?url=${encodeURIComponent('http://127.0.0.1:3000/api/health')}`,
      { headers: { Authorization: `Bearer ${adminToken}` } }
    );
    expect(ssrfRes.status).toBe(400);
  });
});

