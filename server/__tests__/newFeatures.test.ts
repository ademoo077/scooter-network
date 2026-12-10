import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import JSZip from 'jszip';
import { Pool } from 'pg';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../app';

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
      formData?: FormData;
      headers?: Record<string, string>;
    } = {}
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      ...(init.headers || {}),
    };
    const cookieHeader = this.getCookieHeader();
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="160">
    <rect width="240" height="160" fill="#0f172a"/>
    <text x="120" y="85" text-anchor="middle" fill="#ffffff" font-size="20">${label}</text>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer();
}

function getAlgiersTodayDateStr(): string {
  const nowAlgiersMs = Date.now() + 3600_000;
  return new Date(nowAlgiersMs).toISOString().slice(0, 10);
}

describe('Real-Time Notifications, ZIP Backup Restore & GPS Route History', () => {
  let tmpDir: string;
  let uploadDir: string;
  let server: http.Server;
  let baseUrl: string;
  let wsBaseUrl: string;
  let closeDb: () => Promise<void>;
  let closeTelemetry: () => void;

  const adminUrl = 'postgres://postgres:postgres@localhost:5432/postgres';
  const testDbName = 'scooter_new_features_test';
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
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-newfeat-test-'));
    uploadDir = path.join(tmpDir, 'uploads');
    pgAvailable = await checkPgAvailable();
    process.env.DATABASE_URL = pgAvailable ? testDbUrl : '';
    process.env.UPLOAD_DIR = uploadDir;
    process.env.ADMIN_INITIAL_PASSWORD = '';

    await resetTestDb(testDbName);

    const { app, db, telemetryHub } = await createApp({
      databaseUrl: pgAvailable ? testDbUrl : '',
      uploadDir,
      disableRateLimit: true,
    });
    closeDb = () => db.close();
    closeTelemetry = () => telemetryHub.close();

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        wsBaseUrl = `ws://127.0.0.1:${addr.port}`;
        telemetryHub.attachWebSocketServer(server);
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (closeTelemetry) closeTelemetry();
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

  it('persists GPS route history, enforces RBAC, pushes real-time notifications & restores ZIP backups safely', async () => {
    const adminClient = new CookieSessionClient(baseUrl);
    const chefClient = new CookieSessionClient(baseUrl);
    const scooterClient = new CookieSessionClient(baseUrl);
    const otherScooterClient = new CookieSessionClient(baseUrl);

    // 1. Bootstrap admin + demo team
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
      seededAccounts: { id: number; username: string; role: string; temporaryPassword?: string }[];
    };
    const chefCentre = bootJson.seededAccounts.find((a) => a.username === 'chef.centre');
    expect(chefCentre?.temporaryPassword).toBeTruthy();

    // Create section 2 to verify cross-section RBAC
    const sec2Res = await adminClient.request('/api/sections', {
      method: 'POST',
      json: { name: 'Section Est Test', nameAr: 'قسم الشرق' },
    });
    expect(sec2Res.status).toBe(201);
    const sec2Id = ((await sec2Res.json()) as { id: number }).id;

    // Scooter 1 in section 1 (Alger-Centre)
    const createSc1 = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'sc.gps1',
        fullName: 'Scooter GPS 1',
        role: 'scooter',
        sectionId: 1,
        temporaryPassword: 'TempSc1Password!',
      },
    });
    expect(createSc1.status).toBe(201);
    const sc1Id = ((await createSc1.json()) as { user: { id: number } }).user.id;

    await adminClient.request(`/api/users/${sc1Id}/assignments`, {
      method: 'PUT',
      json: {
        items: [
          { circonscriptionId: 'sidi_mhamed', commune: 'Alger-Centre', isPrimary: true },
        ],
        reason: 'Affectation GPS 1',
      },
    });

    // Scooter 2 in section 2 (Rouiba)
    const createSc2 = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'sc.gps2',
        fullName: 'Scooter GPS 2',
        role: 'scooter',
        sectionId: sec2Id,
        temporaryPassword: 'TempSc2Password!',
      },
    });
    expect(createSc2.status).toBe(201);
    const sc2Id = ((await createSc2.json()) as { user: { id: number } }).user.id;

    await adminClient.request(`/api/users/${sc2Id}/assignments`, {
      method: 'PUT',
      json: {
        items: [{ circonscriptionId: 'rouiba', commune: 'Rouiba', isPrimary: true }],
        reason: 'Affectation GPS 2',
      },
    });

    // Log in chef.centre, scooter 1, scooter 2 & complete first-login password change
    await chefClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'chef.centre', password: chefCentre!.temporaryPassword },
    });
    await chefClient.request('/api/auth/change-password', {
      method: 'POST',
      json: {
        currentPassword: chefCentre!.temporaryPassword,
        newPassword: 'ChefFinalPassword16!',
      },
    });

    await scooterClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'sc.gps1', password: 'TempSc1Password!' },
    });
    await scooterClient.request('/api/auth/change-password', {
      method: 'POST',
      json: { currentPassword: 'TempSc1Password!', newPassword: 'Sc1FinalPassword16!' },
    });

    await otherScooterClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'sc.gps2', password: 'TempSc2Password!' },
    });
    await otherScooterClient.request('/api/auth/change-password', {
      method: 'POST',
      json: { currentPassword: 'TempSc2Password!', newPassword: 'Sc2FinalPassword16!' },
    });

    // ── FEATURE A: GPS Route History & Track Replay ──
    const hb1 = await scooterClient.request('/api/telemetry/heartbeat', {
      method: 'POST',
      json: {
        batteryLevel: 88,
        isCharging: false,
        currentSpeedKmh: 24,
        avgSpeedKmh: 20,
        connectionState: 'online',
        signalQuality: 'good',
        lat: 36.7712,
        lng: 3.0588,
        gpsStatus: 'granted',
        gpsAccuracyM: 8,
      },
    });
    expect(hb1.status).toBe(200);

    // Move > 15m so second point is stored despite immediate timing
    const hb2 = await scooterClient.request('/api/telemetry/heartbeat', {
      method: 'POST',
      json: {
        batteryLevel: 85,
        isCharging: false,
        currentSpeedKmh: 36,
        avgSpeedKmh: 28,
        connectionState: 'online',
        signalQuality: 'good',
        lat: 36.7765,
        lng: 3.0642,
        gpsStatus: 'granted',
        gpsAccuracyM: 6,
      },
    });
    expect(hb2.status).toBe(200);

    const todayStr = getAlgiersTodayDateStr();

    // Admin, chef of section 1, and owning scooter 1 can read tracks
    for (const client of [adminClient, chefClient, scooterClient]) {
      const res = await client.request(
        `/api/telemetry/scooters/${sc1Id}/tracks?date=${todayStr}`
      );
      expect(res.status).toBe(200);
      const body = (await res.json()) as {
        userId: number;
        points: { lat: number; lng: number; speedKmh: number }[];
        stats: { totalDistanceKm: number; pointCount: number; maxSpeedKmh: number };
      };
      expect(body.userId).toBe(sc1Id);
      expect(body.points.length).toBeGreaterThanOrEqual(2);
      expect(body.stats.pointCount).toBe(body.points.length);
      expect(body.stats.totalDistanceKm).toBeGreaterThan(0.5);
      expect(body.stats.maxSpeedKmh).toBe(36);
    }

    // RBAC isolation checks
    const otherScooterTrackRes = await otherScooterClient.request(
      `/api/telemetry/scooters/${sc1Id}/tracks?date=${todayStr}`
    );
    expect(otherScooterTrackRes.status).toBe(403);

    const chefCrossSectionRes = await chefClient.request(
      `/api/telemetry/scooters/${sc2Id}/tracks?date=${todayStr}`
    );
    expect(chefCrossSectionRes.status).toBe(403);

    // ── FEATURE B: Real-Time Push Notifications & WebSocket Delivery ──
    const scooterWsEvents: { type: string; payload: unknown }[] = [];
    const scooterWs = new WebSocket(`${wsBaseUrl}/api/telemetry/ws`, {
      headers: {
        Cookie: scooterClient.getCookieHeader(),
      },
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WS timeout')), 4000);
      scooterWs.on('open', () => {
        clearTimeout(timer);
        resolve();
      });
      scooterWs.on('error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    scooterWs.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString('utf8')) as {
          type: string;
          payload: unknown;
        };
        scooterWsEvents.push(parsed);
      } catch {
        // ignore
      }
    });

    const photoBeforeBuf = await createSampleJpegBuffer('NOTIF-AVANT');
    let createdAnoId = '';
    try {
      // Admin creates a critical anomaly in Alger-Centre with photo -> notifies scooters covering Alger-Centre
      const createAnoRes = await adminClient.request('/api/anomalies', {
        method: 'POST',
        json: {
          week: 'S48',
          circonscription: 'sidi_mhamed',
          commune: 'Alger-Centre',
          type: 'dechets_menagers',
          priority: 'critique',
          epic: 'NETCOM',
          status: 'untreated',
          location: 'Rue Larbi Ben Mhidi',
          origin: 'terrain',
          photoBefore: `data:image/jpeg;base64,${photoBeforeBuf.toString('base64')}`,
        },
      });
      expect(createAnoRes.status).toBe(201);
      createdAnoId = ((await createAnoRes.json()) as { anomaly: { id: string } }).anomaly.id;

      // Also assign explicitly to sc1Id to verify reassignment notification
      const assignAnoRes = await adminClient.request(`/api/anomalies/${createdAnoId}`, {
        method: 'PATCH',
        json: { assignedTo: sc1Id },
      });
      expect(assignAnoRes.status).toBe(200);

      // Wait briefly for WS frames to arrive on scooterWs
      await new Promise<void>((resolve) => {
        const deadline = Date.now() + 2500;
        const poll = () => {
          const hasNotif = scooterWsEvents.some((e) => e.type === 'notification:new');
          const hasSync = scooterWsEvents.some((e) => e.type === 'anomaly:changed');
          if (hasNotif && hasSync) {
            resolve();
            return;
          }
          if (Date.now() > deadline) {
            resolve();
            return;
          }
          setTimeout(poll, 40);
        };
        poll();
      });

      expect(scooterWsEvents.some((e) => e.type === 'notification:new')).toBe(true);
      expect(scooterWsEvents.some((e) => e.type === 'anomaly:changed')).toBe(true);
    } finally {
      scooterWs.terminate();
    }
    expect(createdAnoId).toBeTruthy();

    // Verify assignment update emitted a notification for scooter 1
    const scNotifRes = await scooterClient.request('/api/notifications');
    expect(scNotifRes.status).toBe(200);
    const scNotifBody = (await scNotifRes.json()) as {
      notifications: { id: number; kind: string; readAt: string | null }[];
      unreadCount: number;
      totalCount: number;
    };
    expect(scNotifBody.unreadCount).toBeGreaterThanOrEqual(2);
    expect(
      scNotifBody.notifications.some((n) => n.kind === 'assignments_updated')
    ).toBe(true);
    const targetNotifId = scNotifBody.notifications[0].id;

    // Filter query (?unreadOnly=1) returns only unread notifications
    const unreadFilterRes = await scooterClient.request(
      '/api/notifications?unreadOnly=1'
    );
    expect(unreadFilterRes.status).toBe(200);
    const unreadFilterBody = (await unreadFilterRes.json()) as {
      notifications: { id: number; readAt: string | null }[];
      unreadCount: number;
    };
    expect(unreadFilterBody.notifications.every((n) => n.readAt === null)).toBe(
      true
    );

    // Other scooter cannot mark or delete scooter 1's notification
    const forbiddenRead = await otherScooterClient.request(
      `/api/notifications/${targetNotifId}/read`,
      { method: 'POST' }
    );
    expect(forbiddenRead.status).toBe(403);

    const forbiddenDelete = await otherScooterClient.request(
      `/api/notifications/${targetNotifId}`,
      { method: 'DELETE' }
    );
    expect(forbiddenDelete.status).toBe(403);

    const markOneRead = await scooterClient.request(
      `/api/notifications/${targetNotifId}/read`,
      { method: 'POST' }
    );
    expect(markOneRead.status).toBe(200);

    // Toggle back to unread
    const markOneUnread = await scooterClient.request(
      `/api/notifications/${targetNotifId}/unread`,
      { method: 'POST' }
    );
    expect(markOneUnread.status).toBe(200);
    const unreadBody = (await markOneUnread.json()) as { unreadCount: number };
    expect(unreadBody.unreadCount).toBe(scNotifBody.unreadCount);

    // Mark all read then clear read notifications, keeping backup-verifiable state clean
    const markAllRead = await scooterClient.request('/api/notifications/read-all', {
      method: 'POST',
    });
    expect(markAllRead.status).toBe(200);

    const afterReadRes = await scooterClient.request('/api/notifications');
    const afterReadBody = (await afterReadRes.json()) as { unreadCount: number };
    expect(afterReadBody.unreadCount).toBe(0);

    // Delete a single notification and verify 404 when missing
    const deleteOne = await scooterClient.request(
      `/api/notifications/${targetNotifId}`,
      { method: 'DELETE' }
    );
    expect(deleteOne.status).toBe(200);

    const deleteMissing = await scooterClient.request(
      `/api/notifications/${targetNotifId}`,
      { method: 'DELETE' }
    );
    expect(deleteMissing.status).toBe(404);

    // Clear remaining read notifications -> totalCount drops to 0, re-seed one assignment notification for backup check
    const clearReadRes = await scooterClient.request(
      '/api/notifications/clear-read',
      { method: 'DELETE' }
    );
    expect(clearReadRes.status).toBe(200);
    const afterClearRes = await scooterClient.request('/api/notifications');
    const afterClearBody = (await afterClearRes.json()) as {
      notifications: unknown[];
      totalCount: number;
    };
    expect(afterClearBody.totalCount).toBe(0);

    await adminClient.request(`/api/users/${sc1Id}/assignments`, {
      method: 'PUT',
      json: {
        items: [
          { circonscriptionId: 'sidi_mhamed', commune: 'Alger-Centre', isPrimary: true },
        ],
        reason: 'Vérification sauvegarde',
      },
    });

    // ── FEATURE C: ZIP Backup Export & Secure Restore ──
    const backupRes = await adminClient.request('/api/admin/backup', {
      method: 'POST',
    });
    expect(backupRes.status).toBe(200);
    const backupBuffer = Buffer.from(await backupRes.arrayBuffer());
    const exportedZip = await JSZip.loadAsync(backupBuffer);
    expect(exportedZip.file('wilaya-postgres-dump.json')).toBeTruthy();

    const uploadEntries = Object.keys(exportedZip.files).filter((k) =>
      k.startsWith('uploads/') && !exportedZip.files[k].dir
    );
    expect(uploadEntries.length).toBeGreaterThanOrEqual(1);

    // Non-admin cannot restore
    const forbiddenFd = new FormData();
    forbiddenFd.append(
      'backup',
      new Blob([new Uint8Array(backupBuffer)], { type: 'application/zip' }),
      'backup.zip'
    );
    const forbiddenRestore = await scooterClient.request('/api/admin/restore', {
      method: 'POST',
      formData: forbiddenFd,
    });
    expect(forbiddenRestore.status).toBe(403);

    // Path traversal (Zip-Slip) archive must be rejected with 400
    const zipSlip = new JSZip();
    const validDumpText = await exportedZip
      .file('wilaya-postgres-dump.json')!
      .async('string');
    zipSlip.file('wilaya-postgres-dump.json', validDumpText);
    const placeholderName = 'uploads/x/y/z/evil.jpg';
    const traversalName = 'uploads/../../evil.jpg';
    // Ensure equal byte length (24 chars) to rewrite ZIP headers directly
    zipSlip.file(placeholderName, photoBeforeBuf);
    let zipSlipBuf = await zipSlip.generateAsync({ type: 'nodebuffer' });
    const patchedStr = zipSlipBuf
      .toString('latin1')
      .split(placeholderName)
      .join(traversalName);
    zipSlipBuf = Buffer.from(patchedStr, 'latin1');

    const slipFd = new FormData();
    slipFd.append(
      'backup',
      new Blob([new Uint8Array(zipSlipBuf)], { type: 'application/zip' }),
      'slip.zip'
    );
    const slipRes = await adminClient.request('/api/admin/restore', {
      method: 'POST',
      formData: slipFd,
    });
    expect(slipRes.status).toBe(400);
    const slipJson = (await slipRes.json()) as { code: string };
    expect(slipJson.code).toBe('UNSAFE_ARCHIVE_PATH');

    // Non-image file disguised in uploads/ must be rejected with INVALID_BACKUP_IMAGE
    const badImgZip = new JSZip();
    badImgZip.file('wilaya-postgres-dump.json', validDumpText);
    badImgZip.file('uploads/fake-script.jpg', Buffer.from('#!/bin/sh\necho pwn\n'));
    const badImgBuf = await badImgZip.generateAsync({ type: 'nodebuffer' });

    const badImgFd = new FormData();
    badImgFd.append(
      'backup',
      new Blob([new Uint8Array(badImgBuf)], { type: 'application/zip' }),
      'badimg.zip'
    );
    const badImgRes = await adminClient.request('/api/admin/restore', {
      method: 'POST',
      formData: badImgFd,
    });
    expect(badImgRes.status).toBe(400);
    const badImgJson = (await badImgRes.json()) as { code: string };
    expect(badImgJson.code).toBe('INVALID_BACKUP_IMAGE');

    // Mutate DB: delete the created anomaly and confirm it's gone
    const delAnoRes = await adminClient.request(`/api/anomalies/${createdAnoId}`, {
      method: 'DELETE',
    });
    expect(delAnoRes.status).toBe(200);
    const checkGone = await adminClient.request(`/api/anomalies/${createdAnoId}`);
    expect(checkGone.status).toBe(404);

    // Restore original backup ZIP -> anomaly + GPS tracks + notifications come back & admin session remains valid
    const restoreFd = new FormData();
    restoreFd.append(
      'backup',
      new Blob([new Uint8Array(backupBuffer)], { type: 'application/zip' }),
      'wilaya-backup.zip'
    );
    const restoreRes = await adminClient.request('/api/admin/restore', {
      method: 'POST',
      formData: restoreFd,
    });
    expect(restoreRes.status).toBe(200);
    const restoreJson = (await restoreRes.json()) as {
      ok: boolean;
      summary: {
        anomalies: number;
        gpsTracks: number;
        notifications: number;
        uploadedFiles: number;
      };
    };
    expect(restoreJson.ok).toBe(true);
    expect(restoreJson.summary.anomalies).toBeGreaterThanOrEqual(1);
    expect(restoreJson.summary.gpsTracks).toBeGreaterThanOrEqual(2);
    expect(restoreJson.summary.notifications).toBeGreaterThanOrEqual(1);
    expect(restoreJson.summary.uploadedFiles).toBeGreaterThanOrEqual(1);

    // Admin session still works and previously deleted anomaly is restored
    const checkRestored = await adminClient.request(`/api/anomalies/${createdAnoId}`);
    expect(checkRestored.status).toBe(200);

    // Serial sequences are resynced cleanly so creating a new user after restore succeeds
    const postRestoreUserRes = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'sc.postrestore',
        fullName: 'Post Restore Scooter',
        role: 'scooter',
        sectionId: 1,
        temporaryPassword: 'PostRestore16!',
      },
    });
    expect(postRestoreUserRes.status).toBe(201);
  }, 30000);
});
