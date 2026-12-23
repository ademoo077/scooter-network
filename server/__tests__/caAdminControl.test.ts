import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword } from '../auth';
import type { AppDatabase } from '../db';

interface JsonResponse<T = Record<string, unknown>> {
  status: number;
  body: T;
}

function request(
  server: http.Server,
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {}
): Promise<JsonResponse> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      reject(new Error('Invalid server address'));
      return;
    }
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      Origin: `http://127.0.0.1:${addr.port}`,
    };
    let payload: string | undefined;
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }
    if (options.body !== undefined) {
      payload = JSON.stringify(options.body);
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(Buffer.byteLength(payload));
    }

    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: addr.port,
        path,
        method,
        headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks).toString('utf8');
          let parsed: Record<string, unknown> = {};
          try {
            parsed = raw ? JSON.parse(raw) : {};
          } catch {
            parsed = { raw };
          }
          resolve({ status: res.statusCode ?? 0, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

describe('Phase 4 — Admin 14-CA control endpoints', () => {
  let server: http.Server;
  let db: AppDatabase;
  let adminToken = '';
  let caToken = '';

  beforeAll(async () => {
    const created = await createApp({
      databaseUrl: '',
      disableRateLimit: true,
    });
    db = created.db;
    server = created.app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));

    const pwHash = await hashPassword('AdminControl!1234');
    await db.run(
      `INSERT INTO users (username, full_name, role, password_hash, must_change_password, active)
       VALUES ($1, $2, 'admin', $3, 0, 1)`,
      ['admin_ca_ctrl', 'Admin CA Ctrl', pwHash]
    );
    await db.run(
      `INSERT INTO users (username, full_name, role, circonscription_id, password_hash, must_change_password, active)
       VALUES ($1, $2, 'responsable_ca', 'el_harrach', $3, 0, 1)`,
      ['ca_harrach_ctrl', 'CA El Harrach', pwHash]
    );

    const loginAdmin = await request(server, 'POST', '/api/auth/login', {
      body: { username: 'admin_ca_ctrl', password: 'AdminControl!1234' },
    });
    adminToken = String(loginAdmin.body.sessionToken ?? '');

    const loginCa = await request(server, 'POST', '/api/auth/login', {
      body: { username: 'ca_harrach_ctrl', password: 'AdminControl!1234' },
    });
    caToken = String(loginCa.body.sessionToken ?? '');

    // Seed one visible signalement & one interception in El Harrach (interception must NOT be counted)
    await db.run(
      `INSERT INTO anomalies (id, reference, week, circonscription, commune, type, priority, epic, status, report_nature, reported_at, location, photo_before_legacy, lat, lng)
       VALUES ('ca4-sig-1', 'ALG-401', 'S46', 'el_harrach', 'El Harrach', 'dechets_menagers', 'normale', 'NETCOM', 'treated', 'signalement', '12/11/2026', 'Rue 1', '/uploads/a.jpg', 36.72, 3.13)`
    );
    await db.run(
      `INSERT INTO anomalies (id, reference, week, circonscription, commune, type, priority, epic, status, report_nature, reported_at, location, photo_before_legacy, lat, lng)
       VALUES ('ca4-int-1', 'ALG-402', 'S46', 'el_harrach', 'El Harrach', 'dechets_menagers', 'critique', 'NETCOM', 'untreated', 'interception', '12/11/2026', 'Rue 2', '/uploads/b.jpg', 36.72, 3.13)`
    );
  });

  afterAll(async () => {
    server?.close();
    await db?.close();
  });

  it('denies non-admin roles on all /api/admin/ca/* endpoints', async () => {
    const r1 = await request(server, 'GET', '/api/admin/ca/overview', {
      token: caToken,
    });
    expect(r1.status).toBe(403);

    const r2 = await request(server, 'PATCH', '/api/admin/ca/permissions', {
      token: caToken,
      body: { canMap: false },
    });
    expect(r2.status).toBe(403);

    const r3 = await request(
      server,
      'PATCH',
      '/api/admin/ca/el_harrach/permissions',
      { token: caToken, body: { canTreat: false } }
    );
    expect(r3.status).toBe(403);
  });

  it('returns all 14 CA with strictly CA-visible signalements (zero interceptions)', async () => {
    const res = await request(server, 'GET', '/api/admin/ca/overview', {
      token: adminToken,
    });
    expect(res.status).toBe(200);
    const items = res.body.items as Array<{
      id: string;
      total: number;
      treated: number;
      activeAccount: { username: string } | null;
    }>;
    expect(items.length).toBe(14);
    const harrach = items.find((i) => i.id === 'el_harrach');
    expect(harrach).toBeDefined();
    expect(harrach!.total).toBe(1);
    expect(harrach!.treated).toBe(1);
    expect(harrach!.activeAccount?.username).toBe('ca_harrach_ctrl');
  });

  it('updates global and per-CA permissions and reflects them immediately', async () => {
    const patchGlobal = await request(
      server,
      'PATCH',
      '/api/admin/ca/permissions',
      {
        token: adminToken,
        body: { canExport: false },
      }
    );
    expect(patchGlobal.status).toBe(200);
    expect((patchGlobal.body.globalDefaults as { canExport: boolean }).canExport).toBe(false);

    // Override el_harrach specifically to keep canExport=true, disable canSocialPages
    const patchOne = await request(
      server,
      'PATCH',
      '/api/admin/ca/el_harrach/permissions',
      {
        token: adminToken,
        body: { canExport: true, canSocialPages: false },
      }
    );
    expect(patchOne.status).toBe(200);
    const eff = patchOne.body.effectivePermissions as {
      canExport: boolean;
      canSocialPages: boolean;
    };
    expect(eff.canExport).toBe(true);
    expect(eff.canSocialPages).toBe(false);

    // Verify immediate server-side enforcement for El Harrach CA account
    const socialRes = await request(server, 'GET', '/api/social-pages', {
      token: caToken,
    });
    expect(socialRes.status).toBe(403);
    expect(socialRes.body.code).toBe('FEATURE_DISABLED');

    // Invalid circonscription returns 400
    const badCirc = await request(
      server,
      'PATCH',
      '/api/admin/ca/fake_ca/permissions',
      { token: adminToken, body: { canMap: false } }
    );
    expect(badCirc.status).toBe(400);

    // Activity log captures the permission updates
    const act = await request(
      server,
      'GET',
      '/api/admin/ca/activity?circonscriptionId=el_harrach',
      { token: adminToken }
    );
    expect(act.status).toBe(200);
    const entries = act.body.entries as Array<{ action: string }>;
    expect(entries.some((e) => e.action === 'CA_PERMISSIONS_UPDATED')).toBe(true);
  });

  it('supports granular tab/action permissions inheritance and per-CA overrides', async () => {
    const patchGlobal = await request(
      server,
      'PATCH',
      '/api/admin/ca/permissions',
      {
        token: adminToken,
        body: {
          canBulkExport: false,
          canPrintPdf: false,
          canCustomizeSynthesis: false,
        },
      }
    );
    expect(patchGlobal.status).toBe(200);
    const g = patchGlobal.body.globalDefaults as Record<string, boolean>;
    expect(g.canBulkExport).toBe(false);
    expect(g.canPrintPdf).toBe(false);
    expect(g.canCustomizeSynthesis).toBe(false);

    // Override el_harrach to re-enable canPrintPdf while disabling canAiSynthesis & canViewHistory
    const patchOne = await request(
      server,
      'PATCH',
      '/api/admin/ca/el_harrach/permissions',
      {
        token: adminToken,
        body: {
          canPrintPdf: true,
          canAiSynthesis: false,
          canViewHistory: false,
          canRegistry: true,
        },
      }
    );
    expect(patchOne.status).toBe(200);
    const eff = patchOne.body.effectivePermissions as Record<string, boolean>;
    expect(eff.canBulkExport).toBe(false); // inherited from global default
    expect(eff.canPrintPdf).toBe(true); // overridden per CA
    expect(eff.canAiSynthesis).toBe(false);
    expect(eff.canViewHistory).toBe(false);
    expect(eff.canRegistry).toBe(true);
  });
});
