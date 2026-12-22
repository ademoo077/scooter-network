import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { AppDatabase } from '../db';
import { getCurrentWeekId } from '../referentiel';

async function apiRequest(
  baseUrl: string,
  urlPath: string,
  opts: { method?: string; token?: string; json?: unknown } = {}
): Promise<Response> {
  const headers: Record<string, string> = {
    'X-Client-Platform': 'mobile-native',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  let body: string | undefined;
  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.json);
  }
  return fetch(`${baseUrl}${urlPath}`, {
    method: opts.method ?? 'GET',
    headers,
    body,
  });
}

describe('Scooter Social Pages: strict CA/commune scoping, ranking, scoped creation & duplicate protection', () => {
  let server: http.Server;
  let baseUrl: string;
  let db: AppDatabase;
  let closeTelemetry: () => void;
  let adminToken: string;
  let scooterToken: string;
  let rgToken: string;

  beforeAll(async () => {
    const appCtx = await createApp({ disableRateLimit: true });
    db = appCtx.db;
    closeTelemetry = () => appCtx.telemetryHub.close();
    server = http.createServer(appCtx.app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    // Bootstrap admin
    const bootRes = await apiRequest(baseUrl, '/api/auth/bootstrap', {
      method: 'POST',
      json: {
        username: 'admin.pages',
        fullName: 'Admin Pages',
        password: 'StrongPassword!16',
        seedDemoTeam: false,
      },
    });
    expect(bootRes.status).toBe(201);
    adminToken = ((await bootRes.json()) as { sessionToken: string }).sessionToken;

    // Create section
    const secRes = await apiRequest(baseUrl, '/api/sections', {
      method: 'POST',
      token: adminToken,
      json: { name: 'Section Ouest', nameAr: 'القسم الغربي' },
    });
    expect(secRes.status).toBe(201);
    const secJson = (await secRes.json()) as { id?: number; section?: { id: number } };
    const secId = secJson.id ?? secJson.section?.id ?? null;

    // Create scooter assigned strictly to draria -> Draria, Baba Hassen
    const scooterRes = await apiRequest(baseUrl, '/api/users', {
      method: 'POST',
      token: adminToken,
      json: {
        username: 'scooter.draria',
        fullName: 'Inspecteur Draria',
        role: 'scooter',
        sectionId: secId,
        temporaryPassword: 'ScooterPassword!16',
      },
    });
    expect(scooterRes.status).toBe(201);
    const scooterId = ((await scooterRes.json()) as { user: { id: number } }).user.id;
    await db.run('UPDATE users SET must_change_password = 0 WHERE id = $1', [scooterId]);
    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
       VALUES ($1, 'draria', 'Draria', 1, now())`,
      [scooterId]
    );
    await db.run(
      `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
       VALUES ($1, 'draria', 'Baba Hassen', 0, now())`,
      [scooterId]
    );

    const loginScooter = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      json: { username: 'scooter.draria', password: 'ScooterPassword!16' },
    });
    expect(loginScooter.status).toBe(200);
    scooterToken = ((await loginScooter.json()) as { sessionToken: string }).sessionToken;

    // Create responsable_general (read-only)
    const rgRes = await apiRequest(baseUrl, '/api/users', {
      method: 'POST',
      token: adminToken,
      json: {
        username: 'rg.pages',
        fullName: 'Direction Test',
        role: 'responsable_general',
        temporaryPassword: 'DirectionPassword!16',
      },
    });
    expect(rgRes.status).toBe(201);
    const rgId = ((await rgRes.json()) as { user: { id: number } }).user.id;
    await db.run('UPDATE users SET must_change_password = 0 WHERE id = $1', [rgId]);

    const loginRg = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      json: { username: 'rg.pages', password: 'DirectionPassword!16' },
    });
    expect(loginRg.status).toBe(200);
    rgToken = ((await loginRg.json()) as { sessionToken: string }).sessionToken;

    // Seed controlled test social pages
    await db.run('DELETE FROM social_pages');
    await db.run('DELETE FROM anomalies');

    const pages = [
      ['P-DR-LOW', 'Page Draria Faible', 'facebook', 'https://www.facebook.com/draria.low', 'draria', 'Draria'],
      ['P-DR-TOP', 'Page Baba Hassen Top', 'facebook', 'https://www.facebook.com/babahassen.top', 'draria', 'Baba Hassen'],
      ['P-DR-OTHER-COM', 'Page El Achour Hors Scope', 'instagram', 'https://www.instagram.com/elachour.news', 'draria', 'El Achour'],
      ['P-OTHER-CA', 'Page Cheraga Hors CA', 'tiktok', 'https://www.tiktok.com/@cheraga.news', 'cheraga', 'Chéraga'],
      ['P-UNASSIGNED', 'Page Sans Territoire', 'facebook', 'https://www.facebook.com/sans.territoire', '', ''],
    ];
    for (const [id, name, platform, url, circ, com] of pages) {
      await db.run(
        `INSERT INTO social_pages (id, name, platform, page_url, circonscription, commune, active, created_at, source_project)
         VALUES ($1, $2, $3, $4, $5, $6, true, '22/12/2026', 'scooter')`,
        [id, name, platform, url, circ, com]
      );
    }

    const thisWeek = getCurrentWeekId();
    // 1 historical + 1 current week on P-DR-LOW (total 2, week 1)
    // 3 historical + 0 current week on P-DR-TOP (total 3, week 0)
    const anomalies = [
      ['AN-1', 'REF-1', '2026-W01', 'draria', 'Draria', 'P-DR-LOW', 'treated'],
      ['AN-2', 'REF-2', thisWeek, 'draria', 'Draria', 'P-DR-LOW', 'untreated'],
      ['AN-3', 'REF-3', '2026-W01', 'draria', 'Baba Hassen', 'P-DR-TOP', 'untreated'],
      ['AN-4', 'REF-4', '2026-W02', 'draria', 'Baba Hassen', 'P-DR-TOP', 'untreated'],
      ['AN-5', 'REF-5', '2026-W03', 'draria', 'Baba Hassen', 'P-DR-TOP', 'treated'],
    ];
    for (const [id, ref, weekId, circ, com, pageId, status] of anomalies) {
      await db.run(
        `INSERT INTO anomalies (id, reference, week_id, circonscription, commune, type, epic, status, report_date, source_page_id)
         VALUES ($1, $2, $3, $4, $5, 'dechets', 'NETCOM', $6, '2026-12-22', $7)`,
        [id, ref, weekId, circ, com, status, pageId]
      );
    }
  });

  afterAll(async () => {
    closeTelemetry();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
  });

  it('filters strictly by assigned CA and communes and ranks from most reported to least reported', async () => {
    const res = await apiRequest(baseUrl, '/api/social-pages', { token: scooterToken });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      pages: {
        id: string;
        reportedCount: number;
        treatedCount: number;
        untreatedCount: number;
        weekReportedCount: number;
      }[];
    };

    expect(data.pages.map((p) => p.id)).toEqual(['P-DR-TOP', 'P-DR-LOW']);
    expect(data.pages[0].reportedCount).toBe(3);
    expect(data.pages[0].treatedCount).toBe(1);
    expect(data.pages[0].untreatedCount).toBe(2);
    expect(data.pages[0].weekReportedCount).toBe(0);

    expect(data.pages[1].reportedCount).toBe(2);
    expect(data.pages[1].treatedCount).toBe(1);
    expect(data.pages[1].untreatedCount).toBe(1);
    expect(data.pages[1].weekReportedCount).toBe(1);
  });

  it('allows scooter to create a missing page in its own CA & commune, blocks duplicates and out-of-scope', async () => {
    // Out-of-scope commune inside same CA
    const outCom = await apiRequest(baseUrl, '/api/social-pages', {
      method: 'POST',
      token: scooterToken,
      json: {
        name: 'Page El Achour Interdite',
        platform: 'facebook',
        pageUrl: 'https://www.facebook.com/elachour.forbidden',
        circonscription: 'draria',
        commune: 'El Achour',
      },
    });
    expect(outCom.status).toBe(403);

    // Unassigned / blank territory blocked
    const blank = await apiRequest(baseUrl, '/api/social-pages', {
      method: 'POST',
      token: scooterToken,
      json: {
        name: 'Page Globale Interdite',
        platform: 'facebook',
        pageUrl: 'https://www.facebook.com/global.forbidden',
        circonscription: '',
        commune: '',
      },
    });
    expect(blank.status).toBe(400);

    // Duplicate URL (with m. host + tracking params) blocked with 409
    const dup = await apiRequest(baseUrl, '/api/social-pages', {
      method: 'POST',
      token: scooterToken,
      json: {
        name: 'Copie Baba Hassen',
        platform: 'facebook',
        pageUrl: 'https://m.facebook.com/babahassen.top/?fbclid=xyz123&utm_source=test',
        circonscription: 'draria',
        commune: 'Baba Hassen',
      },
    });
    expect(dup.status).toBe(409);

    // Read-only responsable_general cannot create
    const rgAttempt = await apiRequest(baseUrl, '/api/social-pages', {
      method: 'POST',
      token: rgToken,
      json: {
        name: 'Page Direction',
        platform: 'facebook',
        pageUrl: 'https://www.facebook.com/direction.page',
        circonscription: 'draria',
        commune: 'Draria',
      },
    });
    expect(rgAttempt.status).toBe(403);

    // Valid scooter creation in assigned CA & commune
    const ok = await apiRequest(baseUrl, '/api/social-pages', {
      method: 'POST',
      token: scooterToken,
      json: {
        name: 'Draria Infos Citoyennes',
        handle: '@draria.citoyen',
        platform: 'facebook',
        pageUrl: 'https://www.facebook.com/draria.citoyennes',
        circonscription: 'draria',
        commune: 'Draria',
        focus: 'Quartier 1600 logements',
      },
    });
    expect(ok.status).toBe(201);
    const created = ((await ok.json()) as { page: { id: string; reportedCount: number } }).page;
    expect(created.reportedCount).toBe(0);

    // Scooter still cannot PATCH or DELETE existing pages
    const patchRes = await apiRequest(baseUrl, `/api/social-pages/${created.id}`, {
      method: 'PATCH',
      token: scooterToken,
      json: { name: 'Hacked Name' },
    });
    expect(patchRes.status).toBe(403);

    const delRes = await apiRequest(baseUrl, `/api/social-pages/${created.id}`, {
      method: 'DELETE',
      token: scooterToken,
    });
    expect(delRes.status).toBe(403);

    // Admin disabling scooterCanAddSocialPage blocks subsequent creation
    const settingsRes = await apiRequest(baseUrl, '/api/settings', {
      method: 'PATCH',
      token: adminToken,
      json: { scooterCanAddSocialPage: false },
    });
    expect(settingsRes.status).toBe(200);

    const blockedAfterToggle = await apiRequest(baseUrl, '/api/social-pages', {
      method: 'POST',
      token: scooterToken,
      json: {
        name: 'Nouvelle Page Bloquée',
        platform: 'facebook',
        pageUrl: 'https://www.facebook.com/draria.blocked',
        circonscription: 'draria',
        commune: 'Draria',
      },
    });
    expect(blockedAfterToggle.status).toBe(403);
  });
});
