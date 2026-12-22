import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { AppDatabase } from '../db';
import { getCurrentWeekId } from '../referentiel';
import { normalizeSocialUrl } from '../socialUrl';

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

describe('Wilaya-wide duplicate social URL blocking & privacy', () => {
  let server: http.Server;
  let baseUrl: string;
  let db: AppDatabase;
  let closeTelemetry: () => void;
  let adminToken: string;
  let scooterDrariaToken: string;
  let scooterRouibaToken: string;
  let drariaAnomalyId: string;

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

    const bootRes = await apiRequest(baseUrl, '/api/auth/bootstrap', {
      method: 'POST',
      json: {
        username: 'admin.dup',
        fullName: 'Admin Dup',
        password: 'StrongPassword!16',
        seedDemoTeam: false,
      },
    });
    expect(bootRes.status).toBe(201);
    adminToken = ((await bootRes.json()) as { sessionToken: string }).sessionToken;

    const createScooter = async (
      username: string,
      circ: string,
      commune: string
    ) => {
      const res = await apiRequest(baseUrl, '/api/users', {
        method: 'POST',
        token: adminToken,
        json: {
          username,
          fullName: username,
          role: 'scooter',
          temporaryPassword: 'ScooterPassword!16',
        },
      });
      expect(res.status).toBe(201);
      const id = ((await res.json()) as { user: { id: number } }).user.id;
      await db.run('UPDATE users SET must_change_password = 0 WHERE id = $1', [id]);
      await db.run(
        `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from)
         VALUES ($1, $2, $3, 1, now())`,
        [id, circ, commune]
      );
      const loginRes = await apiRequest(baseUrl, '/api/auth/login', {
        method: 'POST',
        json: { username, password: 'ScooterPassword!16' },
      });
      expect(loginRes.status).toBe(200);
      return ((await loginRes.json()) as { sessionToken: string }).sessionToken;
    };

    scooterDrariaToken = await createScooter('sc.draria', 'draria', 'Draria');
    scooterRouibaToken = await createScooter('sc.rouiba', 'rouiba', 'Rouiba');
  });

  afterAll(async () => {
    closeTelemetry();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('normalizes mobile/desktop social post variants & tracking params', () => {
    expect(
      normalizeSocialUrl(
        'https://m.facebook.com/story.php?story_fbid=12345&id=999&fbclid=abc&utm_source=share&mibextid=xyz'
      )
    ).toBe(
      normalizeSocialUrl(
        'https://www.facebook.com/story.php?id=999&story_fbid=12345#comments'
      )
    );
  });

  it('blocks duplicate social URLs across the whole Wilaya (even with confirmDuplicate=true) and masks out-of-scope details', async () => {
    const week = getCurrentWeekId();
    const firstRes = await apiRequest(baseUrl, '/api/anomalies', {
      method: 'POST',
      token: scooterDrariaToken,
      json: {
        week,
        reportedAt: '22/12/2026',
        circonscription: 'draria',
        commune: 'Draria',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Rue Secrète 42 Draria',
        notes: 'Note privée Draria',
        origin: 'reseaux_sociaux',
        reportNature: 'interception',
        sourceUrl:
          'https://www.facebook.com/drariatv/posts/pfbid0999888/?fbclid=IwAR123&utm_medium=social',
      },
    });
    expect(firstRes.status).toBe(201);
    drariaAnomalyId = ((await firstRes.json()) as { anomaly: { id: string } }).anomaly.id;

    // 1. In-scope check returns id and location so the button can open the existing anomaly
    const inScopeCheck = await apiRequest(
      baseUrl,
      `/api/anomalies/check-source-url?url=${encodeURIComponent(
        'https://m.facebook.com/drariatv/posts/pfbid0999888?mibextid=zzz'
      )}`,
      { token: scooterDrariaToken }
    );
    expect(inScopeCheck.status).toBe(200);
    const inScopeData = (await inScopeCheck.json()) as {
      duplicate: { inScope: boolean; id?: string; commune: string; location?: string };
    };
    expect(inScopeData.duplicate.inScope).toBe(true);
    expect(inScopeData.duplicate.id).toBe(drariaAnomalyId);
    expect(inScopeData.duplicate.commune).toBe('Draria');

    // 2. Out-of-scope check blocks without leaking id or street address
    const outScopeCheck = await apiRequest(
      baseUrl,
      `/api/anomalies/check-source-url?url=${encodeURIComponent(
        'https://mobile.facebook.com/drariatv/posts/pfbid0999888/'
      )}`,
      { token: scooterRouibaToken }
    );
    expect(outScopeCheck.status).toBe(200);
    const outScopeData = (await outScopeCheck.json()) as {
      duplicate: { inScope: boolean; id?: string; commune: string; location?: string };
    };
    expect(outScopeData.duplicate.inScope).toBe(false);
    expect(outScopeData.duplicate.id).toBeUndefined();
    expect(outScopeData.duplicate.location).toBeUndefined();
    expect(outScopeData.duplicate.commune).toBe('Draria');

    // 3. Hard block on POST across Wilaya even with confirmDuplicate: true
    const dupPost = await apiRequest(baseUrl, '/api/anomalies', {
      method: 'POST',
      token: scooterRouibaToken,
      json: {
        week,
        reportedAt: '22/12/2026',
        circonscription: 'rouiba',
        commune: 'Rouiba',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Centre Rouiba',
        origin: 'reseaux_sociaux',
        reportNature: 'interception',
        sourceUrl: 'https://web.facebook.com/drariatv/posts/pfbid0999888?ref=share',
        confirmDuplicate: true,
        forceDuplicate: true,
      },
    });
    expect(dupPost.status).toBe(409);
    const dupJson = (await dupPost.json()) as {
      code: string;
      duplicate: { inScope: boolean; id?: string; location?: string };
    };
    expect(dupJson.code).toBe('DUPLICATE_SOURCE_URL');
    expect(dupJson.duplicate.inScope).toBe(false);
    expect(dupJson.duplicate.id).toBeUndefined();
    expect(dupJson.duplicate.location).toBeUndefined();
  });

  it('blocks duplicate social URL on PATCH when editing another anomaly', async () => {
    const week = getCurrentWeekId();
    const secondRes = await apiRequest(baseUrl, '/api/anomalies', {
      method: 'POST',
      token: scooterDrariaToken,
      json: {
        week,
        reportedAt: '22/12/2026',
        circonscription: 'draria',
        commune: 'Draria',
        type: 'dechets_menagers',
        priority: 'normale',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Autre Rue Draria',
        origin: 'reseaux_sociaux',
        reportNature: 'interception',
        sourceUrl: 'https://facebook.com/drariatv/posts/pfbid_unique_second',
      },
    });
    expect(secondRes.status).toBe(201);
    const secondId = ((await secondRes.json()) as { anomaly: { id: string } }).anomaly.id;

    const patchDup = await apiRequest(baseUrl, `/api/anomalies/${secondId}`, {
      method: 'PATCH',
      token: scooterDrariaToken,
      json: {
        sourceUrl: 'https://m.facebook.com/drariatv/posts/pfbid0999888?fbclid=xyz',
      },
    });
    expect(patchDup.status).toBe(409);
    expect(((await patchDup.json()) as { code: string }).code).toBe(
      'DUPLICATE_SOURCE_URL'
    );
  });
});
