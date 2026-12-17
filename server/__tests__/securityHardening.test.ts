import fs from 'fs';
import type http from 'http';
import JSZip from 'jszip';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../app';
import { isOriginAllowed } from '../auth';
import { validateProductionConfig } from '../config';
import { openDatabase } from '../db';

async function createSamplePngWithExifBuffer(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80"><rect width="120" height="80" fill="#1e293b"/></svg>`;
  return sharp(Buffer.from(svg))
    .jpeg({ quality: 80 })
    .withMetadata({ exif: { IFD0: { ImageDescription: 'SECRET_CAMERA_EXIF' } } })
    .toBuffer();
}

describe('Production Security Hardening Verification', () => {
  const savedEnv = { ...process.env };
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let wsBaseUrl: string;
  let closeDb: () => Promise<void>;
  let closeHub: () => void;

  let envAdminInitialToken = '';
  let envAdminToken = '';
  let envAdminCookie = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-hardening-test-'));
    const uploadDir = path.join(tmpDir, 'uploads');

    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = '';
    process.env.UPLOAD_DIR = uploadDir;
    process.env.ADMIN_INITIAL_PASSWORD = 'TempInitPassword16!';
    process.env.APP_URL = 'https://prod.wilaya-alger.dz';
    process.env.ALLOWED_ORIGINS = 'https://192.168.100.12:8443,http://192.168.100.12';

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

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({
        username: 'admin',
        password: 'TempInitPassword16!',
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as {
      sessionToken: string;
      user: { mustChangePassword: boolean };
    };
    expect(loginBody.user.mustChangePassword).toBe(true);
    envAdminInitialToken = loginBody.sessionToken;
  });

  afterEach(() => {
    process.env = {
      ...savedEnv,
      NODE_ENV: 'test',
      DATABASE_URL: '',
      UPLOAD_DIR: path.join(tmpDir, 'uploads'),
      APP_URL: 'https://prod.wilaya-alger.dz',
      ALLOWED_ORIGINS: 'https://192.168.100.12:8443,http://192.168.100.12',
    };
  });

  afterAll(async () => {
    process.env = savedEnv;
    closeHub?.();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (closeDb) {
      await closeDb();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('fails fast in NODE_ENV=production when DATABASE_URL, JWT_SECRET, or ANALYTICS_SALT are missing, weak, or unreachable', async () => {
    const validSecretA = 'a'.repeat(64);
    const validSecretB = 'b'.repeat(64);

    process.env.NODE_ENV = 'production';
    process.env.DATABASE_URL = '';
    process.env.JWT_SECRET = validSecretA;
    process.env.ANALYTICS_SALT = validSecretB;
    expect(() => validateProductionConfig()).toThrow(/DATABASE_URL/i);
    await expect(openDatabase('')).rejects.toThrow(/DATABASE_URL/i);

    process.env.DATABASE_URL = 'postgres://wilaya:strong@127.0.0.1:59999/db';
    process.env.JWT_SECRET = 'wilaya-alger-lan-secret-change-me-2026';
    expect(() => validateProductionConfig()).toThrow(/JWT_SECRET/i);

    process.env.JWT_SECRET = 'short';
    expect(() => validateProductionConfig()).toThrow(/JWT_SECRET/i);

    process.env.JWT_SECRET = validSecretA;
    process.env.ANALYTICS_SALT = '';
    expect(() => validateProductionConfig()).toThrow(/ANALYTICS_SALT/i);

    process.env.ANALYTICS_SALT = 'remplacez-par-un-sel-aleatoire-de-64-caracteres';
    expect(() => validateProductionConfig()).toThrow(/ANALYTICS_SALT/i);

    // Valid config, unreachable PostgreSQL -> must reject instead of falling back to memory DB
    process.env.ANALYTICS_SALT = validSecretB;
    expect(() => validateProductionConfig()).not.toThrow();
    await expect(openDatabase()).rejects.toThrow(/PostgreSQL/i);
  });

  it('enforces server-side must_change_password=1 on admin created by env var across REST and WebSocket', async () => {
    // Allowed: /api/auth/me
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${envAdminInitialToken}` },
    });
    expect(meRes.status).toBe(200);

    // Blocked: business endpoints
    const anomaliesBlocked = await fetch(`${baseUrl}/api/anomalies`, {
      headers: { Authorization: `Bearer ${envAdminInitialToken}` },
    });
    expect(anomaliesBlocked.status).toBe(403);
    expect(((await anomaliesBlocked.json()) as { code: string }).code).toBe(
      'PASSWORD_CHANGE_REQUIRED'
    );

    // Blocked: WebSocket upgrade with provisional password cookie
    const wsBlocked = await new Promise<boolean>((resolve) => {
      const ws = new WebSocket(`${wsBaseUrl}/api/telemetry/ws`, {
        headers: {
          Cookie: `wilaya_session=${encodeURIComponent(envAdminInitialToken)}`,
        },
      });
      const timer = setTimeout(() => {
        ws.terminate();
        resolve(false);
      }, 2000);
      ws.on('unexpected-response', (_req, res) => {
        clearTimeout(timer);
        resolve(res.statusCode === 401 || res.statusCode === 403);
      });
      ws.on('open', () => {
        clearTimeout(timer);
        ws.close();
        resolve(false);
      });
    });
    expect(wsBlocked).toBe(true);

    // Allowed: /api/auth/change-password
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${envAdminInitialToken}`,
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({
        currentPassword: 'TempInitPassword16!',
        newPassword: 'ProdAdminPassword16!',
      }),
    });
    expect(changeRes.status).toBe(200);
    const changeBody = (await changeRes.json()) as { sessionToken: string };
    envAdminToken = changeBody.sessionToken;
    envAdminCookie = `wilaya_session=${encodeURIComponent(envAdminToken)}`;

    // Now business routes work
    const anomaliesAllowed = await fetch(`${baseUrl}/api/anomalies`, {
      headers: { Cookie: envAdminCookie },
    });
    expect(anomaliesAllowed.status).toBe(200);
  });

  it('rejects *.run.app and localhost origins in NODE_ENV=production while permitting APP_URL, ALLOWED_ORIGINS, and same host', async () => {
    process.env.NODE_ENV = 'production';

    expect(
      isOriginAllowed('https://preview-abc.run.app', { host: 'prod.wilaya-alger.dz' }, { allowDevPatterns: true })
    ).toBe(false);
    expect(
      isOriginAllowed('http://localhost:3000', { host: 'prod.wilaya-alger.dz' }, { allowDevPatterns: true })
    ).toBe(false);
    expect(
      isOriginAllowed('https://prod.wilaya-alger.dz', { host: '127.0.0.1:3000' }, { allowDevPatterns: true })
    ).toBe(true);
    expect(
      isOriginAllowed('https://192.168.100.12:8443', { host: '127.0.0.1:3000' }, { allowDevPatterns: true })
    ).toBe(true);

    const corsBlockedRunApp = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://preview-abc.run.app' },
    });
    expect(corsBlockedRunApp.headers.get('access-control-allow-origin')).toBeNull();

    const corsAllowedLan = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'https://192.168.100.12:8443' },
    });
    expect(corsAllowedLan.headers.get('access-control-allow-origin')).toBe(
      'https://192.168.100.12:8443'
    );
  });

  it('blocks cookie CSRF even with X-Requested-With header and prevents X-Forwarded-For lockout bypass', async () => {
    // 1. Cookie + X-Requested-With WITHOUT Origin/Referer must be blocked (403)
    const csrfBlocked = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Cookie: envAdminCookie,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({}),
    });
    expect(csrfBlocked.status).toBe(403);
    expect(((await csrfBlocked.json()) as { code: string }).code).toBe(
      'CSRF_ORIGIN_MISMATCH'
    );

    // 2. Spoofing leftmost X-Forwarded-For IP behind reverse proxy (trust proxy = 1) does NOT bypass 5-attempt lockout
    for (let attempt = 1; attempt <= 5; attempt++) {
      const failRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          'X-Forwarded-For': `10.99.0.${attempt}, 198.51.100.77`,
        },
        body: JSON.stringify({
          username: 'admin',
          password: `WrongPassword${attempt}!`,
        }),
      });
      expect(failRes.status).toBe(attempt === 5 ? 429 : 401);
    }

    const lockedRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Forwarded-For': '10.99.0.250, 198.51.100.77',
      },
      body: JSON.stringify({
        username: 'admin',
        password: 'ProdAdminPassword16!',
      }),
    });
    expect(lockedRes.status).toBe(429);
    expect(((await lockedRes.json()) as { code: string }).code).toBe('ACCOUNT_LOCKED');
  });

  it('sets Permissions-Policy, disables static /uploads mount, sanitizes legacy import URLs, strips EXIF, and blocks ZIP traversal', async () => {
    // Permissions-Policy header + no static /uploads mount
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.headers.get('permissions-policy')).toBe(
      'geolocation=(self), camera=(self)'
    );

    const staticUploadRes = await fetch(`${baseUrl}/uploads/test.jpg`);
    expect(staticUploadRes.status).toBe(404);

    // Legacy import rejects javascript: URLs in socialPages & sourceUrl
    const importRes = await fetch(`${baseUrl}/api/admin/import-legacy`, {
      method: 'POST',
      headers: {
        Cookie: envAdminCookie,
        Origin: baseUrl,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        socialPages: [
          {
            id: 'sp-bad',
            name: 'Bad Page',
            pageUrl: 'javascript:alert(1)',
            commune: 'Alger-Centre',
          },
          {
            id: 'sp-good',
            name: 'Good Page',
            pageUrl: 'https://facebook.com/good-page',
            commune: 'Alger-Centre',
          },
        ],
        anomalies: [
          {
            id: 'ano-legacy-1',
            reference: 'SIG-LEG-1',
            commune: 'Alger-Centre',
            sourceUrl: 'javascript:alert(document.cookie)',
            location: 'Rue Didouche Mourad',
          },
        ],
      }),
    });
    expect(importRes.status).toBe(200);
    const importJson = (await importRes.json()) as {
      importedPages: number;
      importedAnomalies: number;
    };
    expect(importJson.importedPages).toBe(1);
    expect(importJson.importedAnomalies).toBe(1);

    const importedAnoRes = await fetch(`${baseUrl}/api/anomalies/ano-legacy-1`, {
      headers: { Cookie: envAdminCookie },
    });
    expect(importedAnoRes.status).toBe(200);
    const importedAno = ((await importedAnoRes.json()) as {
      anomaly: { sourceUrl?: string | null };
    }).anomaly;
    expect(importedAno.sourceUrl ?? null).toBeNull();

    // Photo upload strips EXIF metadata via Sharp
    const jpegWithExif = await createSamplePngWithExifBuffer();
    const fd = new FormData();
    fd.append('kind', 'avant');
    fd.append(
      'photo',
      new Blob([new Uint8Array(jpegWithExif)], { type: 'image/jpeg' }),
      'exif-test.jpg'
    );
    const photoUpRes = await fetch(`${baseUrl}/api/anomalies/ano-legacy-1/photos`, {
      method: 'POST',
      headers: {
        Cookie: envAdminCookie,
        Origin: baseUrl,
      },
      body: fd,
    });
    expect(photoUpRes.status).toBe(201);
    const uploadedPhoto = (await photoUpRes.json()) as { photoId: number };

    const photoGetRes = await fetch(`${baseUrl}/api/photos/${uploadedPhoto.photoId}`, {
      headers: { Cookie: envAdminCookie },
    });
    expect(photoGetRes.status).toBe(200);
    const storedBuf = Buffer.from(await photoGetRes.arrayBuffer());
    const meta = await sharp(storedBuf).metadata();
    expect(meta.exif).toBeUndefined();

    // ZIP restore blocks path traversal entries
    const badZip = new JSZip();
    badZip.file('../evil.txt', 'pwn');
    badZip.file(
      'wilaya-postgres-dump.json',
      JSON.stringify({ format: 'wilaya-postgres-json-v2', tables: {} })
    );
    const zipBuf = await badZip.generateAsync({ type: 'nodebuffer' });
    const restoreFd = new FormData();
    restoreFd.append(
      'backup',
      new Blob([new Uint8Array(zipBuf)], { type: 'application/zip' }),
      'traversal.zip'
    );
    const restoreRes = await fetch(`${baseUrl}/api/admin/restore`, {
      method: 'POST',
      headers: {
        Cookie: envAdminCookie,
        Origin: baseUrl,
      },
      body: restoreFd,
    });
    expect(restoreRes.status).toBe(400);
  });

  it('never redirects /api/* on FORCE_HTTPS=true and adapts SameSite=Lax vs Partitioned cookies by iframe context', async () => {
    process.env.FORCE_HTTPS = 'true';
    try {
      // 1. Direct HTTPS browser login -> no 301 even if internal hop passed X-Forwarded-Proto: http, and sets SameSite=Lax
      const directLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://prod.wilaya-alger.dz',
          'X-Forwarded-Proto': 'http',
          'X-Forwarded-Host': 'prod.wilaya-alger.dz',
        },
        body: JSON.stringify({
          username: 'admin',
          password: 'ProdAdminPassword16!',
        }),
      });
      expect(directLoginRes.status).toBe(200);
      const setCookieDirect = directLoginRes.headers.get('set-cookie') || '';
      expect(setCookieDirect).toContain('SameSite=Lax');
      expect(setCookieDirect).toContain('Secure');
      expect(setCookieDirect).not.toContain('Partitioned');

      const loginPayload = (await directLoginRes.json()) as {
        sessionToken: string;
        settings: { sessionHours: number };
      };
      expect(loginPayload.settings).toBeDefined();
      expect(loginPayload.settings.sessionHours).toBeGreaterThan(0);

      // 2. GET /api/auth/me with Bearer fallback (when cookies blocked) and X-Forwarded-Proto: http must return 200, never 301
      const meNoRedirect = await fetch(`${baseUrl}/api/auth/me`, {
        redirect: 'manual',
        headers: {
          Authorization: `Bearer ${loginPayload.sessionToken}`,
          'X-Forwarded-Proto': 'http',
          'X-Forwarded-Host': 'prod.wilaya-alger.dz',
        },
      });
      expect(meNoRedirect.status).toBe(200);

      // 3. Embedded iframe login over HTTPS -> uses SameSite=None; Partitioned
      const iframeLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://prod.wilaya-alger.dz',
          'X-Forwarded-Proto': 'https',
          'Sec-Fetch-Dest': 'iframe',
        },
        body: JSON.stringify({
          username: 'admin',
          password: 'ProdAdminPassword16!',
        }),
      });
      expect(iframeLoginRes.status).toBe(200);
      const setCookieIframe = iframeLoginRes.headers.get('set-cookie') || '';
      expect(setCookieIframe).toContain('SameSite=None');
      expect(setCookieIframe).toContain('Partitioned');
      expect(setCookieIframe).toContain('Secure');
    } finally {
      delete process.env.FORCE_HTTPS;
    }
  });
});
