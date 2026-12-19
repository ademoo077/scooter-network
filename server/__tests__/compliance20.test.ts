import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';

describe('20-Point Compliance: SEO, Privacy Analytics, Anti-Spam & HTTPS Redirect', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let closeDb: () => Promise<void>;
  let closeHub: () => void;

  let adminToken = '';
  let scooterToken = '';
  const prevForceHttps = process.env.FORCE_HTTPS;
  const prevAppUrl = process.env.APP_URL;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-compliance-test-'));
    const uploadDir = path.join(tmpDir, 'uploads');
    process.env.DATABASE_URL = '';
    process.env.UPLOAD_DIR = uploadDir;
    process.env.ADMIN_INITIAL_PASSWORD = '';
    process.env.FORCE_HTTPS = '';
    delete process.env.APP_URL;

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
        resolve();
      });
    });

    const bootRes = await fetch(`${baseUrl}/api/auth/bootstrap`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({
        username: 'admin.comp',
        fullName: 'Admin Compliance',
        password: 'AdminComp16!',
        seedDemoTeam: true,
      }),
    });
    expect(bootRes.status).toBe(201);
    const bootJson = (await bootRes.json()) as {
      sessionToken: string;
      seededAccounts: { username: string; temporaryPassword?: string }[];
    };
    adminToken = bootJson.sessionToken;

    const scSeed = bootJson.seededAccounts.find(
      (a) => a.username === 'scooter.centre'
    )!;
    const scLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({
        username: 'scooter.centre',
        password: scSeed.temporaryPassword,
      }),
    });
    expect(scLogin.status).toBe(200);
    const scInitialToken = ((await scLogin.json()) as { sessionToken: string })
      .sessionToken;

    const scChangePwd = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${scInitialToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        currentPassword: scSeed.temporaryPassword,
        newPassword: 'ScooterComp16!',
      }),
    });
    expect(scChangePwd.status).toBe(200);
    scooterToken = ((await scChangePwd.json()) as { sessionToken: string })
      .sessionToken;
  });

  afterAll(async () => {
    if (prevForceHttps === undefined) {
      delete process.env.FORCE_HTTPS;
    } else {
      process.env.FORCE_HTTPS = prevForceHttps;
    }
    if (prevAppUrl === undefined) {
      delete process.env.APP_URL;
    } else {
      process.env.APP_URL = prevAppUrl;
    }
    closeHub?.();
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (closeDb) {
      await closeDb();
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves dynamic robots.txt and sitemap.xml indexing only public routes', async () => {
    const robotsRes = await fetch(`${baseUrl}/robots.txt`, {
      headers: {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'voirie.wilaya-alger.dz',
      },
    });
    expect(robotsRes.status).toBe(200);
    expect(robotsRes.headers.get('content-type')).toContain('text/plain');
    const robotsText = await robotsRes.text();
    expect(robotsText).toContain('Allow: /');
    expect(robotsText).toContain('Allow: /confidentialite');
    expect(robotsText).toContain('Allow: /conditions');
    expect(robotsText).toContain('Disallow: /api/');
    expect(robotsText).toContain(
      'Sitemap: https://voirie.wilaya-alger.dz/sitemap.xml'
    );

    const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`, {
      headers: {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'voirie.wilaya-alger.dz',
      },
    });
    expect(sitemapRes.status).toBe(200);
    expect(sitemapRes.headers.get('content-type')).toContain('application/xml');
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain('<loc>https://voirie.wilaya-alger.dz/</loc>');
    expect(sitemapXml).toContain(
      '<loc>https://voirie.wilaya-alger.dz/confidentialite</loc>'
    );
    expect(sitemapXml).toContain(
      '<loc>https://voirie.wilaya-alger.dz/conditions</loc>'
    );
  });

  it('falls back to forwarded request headers when APP_URL is malformed', async () => {
    process.env.APP_URL = 'https://';
    try {
      const headers = {
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-Host': 'scooter-network.tail9ac582.ts.net',
      };
      const robotsRes = await fetch(`${baseUrl}/robots.txt`, { headers });
      expect(robotsRes.status).toBe(200);
      const robotsText = await robotsRes.text();
      expect(robotsText).toContain(
        'Sitemap: https://scooter-network.tail9ac582.ts.net/sitemap.xml'
      );
      expect(robotsText).not.toContain('https:/sitemap.xml');

      const sitemapRes = await fetch(`${baseUrl}/sitemap.xml`, { headers });
      expect(sitemapRes.status).toBe(200);
      const sitemapXml = await sitemapRes.text();
      expect(sitemapXml).toContain(
        '<loc>https://scooter-network.tail9ac582.ts.net/</loc>'
      );
      expect(sitemapXml).toContain(
        '<loc>https://scooter-network.tail9ac582.ts.net/confidentialite</loc>'
      );
      expect(sitemapXml).not.toContain('<loc>https:/</loc>');
    } finally {
      delete process.env.APP_URL;
    }
  });

  it('respects consent & DNT on internal analytics and enforces admin RBAC on summary', async () => {
    const declined = await fetch(`${baseUrl}/api/analytics/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        eventType: 'page_view',
        path: '/',
        consentAnalytics: false,
      }),
    });
    expect(declined.status).toBe(200);
    expect(((await declined.json()) as { skippedByConsent?: boolean }).skippedByConsent).toBe(true);

    const dntRes = await fetch(`${baseUrl}/api/analytics/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        DNT: '1',
      },
      body: JSON.stringify({
        eventType: 'page_view',
        path: '/confidentialite',
        consentAnalytics: true,
      }),
    });
    expect(dntRes.status).toBe(200);
    expect(((await dntRes.json()) as { skippedByConsent?: boolean }).skippedByConsent).toBe(true);

    const spamRes = await fetch(`${baseUrl}/api/analytics/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        eventType: 'page_view',
        path: '/',
        honeypot: 'http://spam-bot.example',
        consentAnalytics: true,
      }),
    });
    expect(spamRes.status).toBe(200);
    expect(((await spamRes.json()) as { ignored?: boolean }).ignored).toBe(true);

    const validView = await fetch(`${baseUrl}/api/analytics/event`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        eventType: 'page_view',
        path: '/confidentialite',
        deviceType: 'mobile',
        consentAnalytics: true,
      }),
    });
    expect(validView.status).toBe(201);

    const validCta = await fetch(`${baseUrl}/api/analytics/event`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        eventType: 'cta_click',
        path: '/',
        label: 'hero_new_anomaly',
        deviceType: 'desktop',
        consentAnalytics: true,
      }),
    });
    expect(validCta.status).toBe(201);

    // Scooter cannot access admin analytics summary
    const forbidden = await fetch(`${baseUrl}/api/admin/analytics?days=30`, {
      headers: { Authorization: `Bearer ${scooterToken}` },
    });
    expect(forbidden.status).toBe(403);

    const adminStats = await fetch(`${baseUrl}/api/admin/analytics?days=30`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    expect(adminStats.status).toBe(200);
    const json = (await adminStats.json()) as {
      totalPageViews: number;
      ctaClicks: number;
      mobileViews: number;
      topPaths: { path: string; views: number }[];
      topCtas: { label: string; clicks: number }[];
    };
    expect(json.totalPageViews).toBe(1);
    expect(json.ctaClicks).toBe(1);
    expect(json.mobileViews).toBe(1);
    expect(json.topPaths[0].path).toBe('/confidentialite');
    expect(json.topCtas[0].label).toBe('hero_new_anomaly');
  });

  it('blocks automated honeypot and instantaneous bot submissions on /api/auth/login', async () => {
    const honeypotRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({
        username: 'admin.comp',
        password: 'AdminComp16!',
        website: 'https://bot.example',
        formStartedAt: Date.now() - 5000,
      }),
    });
    expect(honeypotRes.status).toBe(400);
    expect(((await honeypotRes.json()) as { code: string }).code).toBe(
      'SPAM_DETECTED'
    );

    const tooFastRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({
        username: 'admin.comp',
        password: 'AdminComp16!',
        formStartedAt: Date.now() - 50,
      }),
    });
    expect(tooFastRes.status).toBe(400);
    expect(((await tooFastRes.json()) as { code: string }).code).toBe(
      'SPAM_DETECTED'
    );
  });

  it('redirects public HTTP requests to HTTPS (301) when FORCE_HTTPS=true while exempting /api/health and localhost', async () => {
    process.env.FORCE_HTTPS = 'true';
    try {
      const redirectRes = await fetch(`${baseUrl}/confidentialite`, {
        redirect: 'manual',
        headers: {
          'X-Forwarded-Proto': 'http',
          'X-Forwarded-Host': 'voirie.wilaya-alger.dz',
        },
      });
      expect(redirectRes.status).toBe(301);
      expect(redirectRes.headers.get('location')).toBe(
        'https://voirie.wilaya-alger.dz/confidentialite'
      );

      const healthRes = await fetch(`${baseUrl}/api/health`, {
        redirect: 'manual',
        headers: {
          'X-Forwarded-Proto': 'http',
          'X-Forwarded-Host': 'voirie.wilaya-alger.dz',
        },
      });
      expect(healthRes.status).toBe(200);

      const localRes = await fetch(`${baseUrl}/robots.txt`, {
        redirect: 'manual',
        headers: {
          'X-Forwarded-Proto': 'http',
          'X-Forwarded-Host': 'localhost:3000',
        },
      });
      expect(localRes.status).toBe(200);
    } finally {
      process.env.FORCE_HTTPS = '';
    }
  });

  it('provides a dedicated 1200x630 Open Graph and Twitter Card preview image referenced in index.html', async () => {
    const { default: sharp } = await import('sharp');
    const ogPath = path.resolve(process.cwd(), 'public', 'og-preview.png');
    expect(fs.existsSync(ogPath)).toBe(true);
    const meta = await sharp(ogPath).metadata();
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(630);
    expect(meta.format).toBe('png');

    const html = fs.readFileSync(
      path.resolve(process.cwd(), 'index.html'),
      'utf-8'
    );
    expect(html).toContain('<meta property="og:image" content="/og-preview.png"');
    expect(html).toContain('<meta property="og:image:width" content="1200"');
    expect(html).toContain('<meta property="og:image:height" content="630"');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image"');
    expect(html).toContain('<meta name="twitter:image" content="/og-preview.png"');
  });

  it('serves /api/photos/:id via Bearer token without cookies and falls back to legacyUploadDir', async () => {
    const { default: sharp } = await import('sharp');
    const jpgBuffer = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 3,
        background: { r: 22, g: 163, b: 74 },
      },
    })
      .jpeg()
      .toBuffer();

    const createRes = await fetch(`${baseUrl}/api/anomalies`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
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
        location: 'Rue Test Photo',
        origin: 'terrain',
        photoBefore: `data:image/jpeg;base64,${jpgBuffer.toString('base64')}`,
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      anomaly: { photosAvant: { id: number }[] };
    };
    expect(created.anomaly.photosAvant.length).toBe(1);
    const photoUrl = `/api/photos/${created.anomaly.photosAvant[0].id}`;

    // Unauthenticated request (no cookie, no Bearer) must return 401
    const unauthRes = await fetch(`${baseUrl}${photoUrl}`);
    expect(unauthRes.status).toBe(401);

    // Bearer-only request (cross-site iframe scenario where cookies are blocked) must return 200 image/jpeg
    const bearerRes = await fetch(`${baseUrl}${photoUrl}`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    expect(bearerRes.status).toBe(200);
    expect(bearerRes.headers.get('content-type')).toContain('image/jpeg');
    const fetchedBytes = Buffer.from(await bearerRes.arrayBuffer());
    expect(fetchedBytes.length).toBeGreaterThan(100);

    // Move uploaded file from uploadDir into legacyUploadDir and verify fallback works
    const primaryUploadDir = process.env.UPLOAD_DIR!;
    const legacyDir = path.join(tmpDir, 'legacy-uploads');
    fs.mkdirSync(legacyDir, { recursive: true });
    for (const file of fs.readdirSync(primaryUploadDir)) {
      fs.renameSync(
        path.join(primaryUploadDir, file),
        path.join(legacyDir, file)
      );
    }
    const prevLegacy = process.env.LEGACY_UPLOAD_DIR;
    process.env.LEGACY_UPLOAD_DIR = legacyDir;
    try {
      const fallbackRes = await fetch(`${baseUrl}${photoUrl}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      expect(fallbackRes.status).toBe(200);
      expect(fallbackRes.headers.get('content-type')).toContain('image/jpeg');
    } finally {
      if (prevLegacy === undefined) {
        delete process.env.LEGACY_UPLOAD_DIR;
      } else {
        process.env.LEGACY_UPLOAD_DIR = prevLegacy;
      }
    }
  });

  it('accepts valid Bearer token or fresh duplicate cookie when stale wilaya_session cookies are present', async () => {
    const staleWithBearer = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Cookie: 'wilaya_session=stale.invalid.jwt',
      },
    });
    expect(staleWithBearer.status).toBe(200);
    const meJson = (await staleWithBearer.json()) as {
      user: { username: string };
    };
    expect(meJson.user.username).toBe('admin.comp');

    const duplicateCookieRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Cookie: `wilaya_session=stale.invalid.jwt; wilaya_session=${encodeURIComponent(adminToken)}`,
      },
    });
    expect(duplicateCookieRes.status).toBe(200);
    const dupJson = (await duplicateCookieRes.json()) as {
      user: { username: string };
    };
    expect(dupJson.user.username).toBe('admin.comp');
  });
});

