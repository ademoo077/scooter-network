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

describe('CA AI synthesis route & caching', () => {
  let server: http.Server;
  let db: AppDatabase;
  let prevGeminiKey: string | undefined;
  let adminToken = '';
  let caAToken = '';
  let caBToken = '';

  beforeAll(async () => {
    prevGeminiKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const created = await createApp({
      databaseUrl: '',
      disableRateLimit: true,
    });
    db = created.db;
    server = created.app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));

    const pwHash = await hashPassword('StrongTestPass!123');
    await db.run(
      `INSERT INTO users (username, full_name, role, password_hash, must_change_password, active)
       VALUES ($1, $2, 'admin', $3, 0, 1)`,
      ['admin_synth', 'Admin Synth', pwHash]
    );
    await db.run(
      `INSERT INTO users (username, full_name, role, circonscription_id, password_hash, must_change_password, active)
       VALUES ($1, $2, 'responsable_ca', 'sidi_mhamed', $3, 0, 1)`,
      ['ca_sidi_synth', 'CA Sidi Mhamed', pwHash]
    );
    await db.run(
      `INSERT INTO users (username, full_name, role, circonscription_id, password_hash, must_change_password, active)
       VALUES ($1, $2, 'responsable_ca', 'bab_el_oued', $3, 0, 1)`,
      ['ca_beo_synth', 'CA Bab El Oued', pwHash]
    );

    const loginAdmin = await request(server, 'POST', '/api/auth/login', {
      body: { username: 'admin_synth', password: 'StrongTestPass!123' },
    });
    adminToken = String(loginAdmin.body.sessionToken ?? '');

    const loginCaA = await request(server, 'POST', '/api/auth/login', {
      body: { username: 'ca_sidi_synth', password: 'StrongTestPass!123' },
    });
    caAToken = String(loginCaA.body.sessionToken ?? '');

    const loginCaB = await request(server, 'POST', '/api/auth/login', {
      body: { username: 'ca_beo_synth', password: 'StrongTestPass!123' },
    });
    caBToken = String(loginCaB.body.sessionToken ?? '');

    // Seed cached summary for sidi_mhamed only
    await db.run(
      `INSERT INTO ca_ai_summary_cache (circonscription_id, period_key, summary_json, generated_at)
       VALUES ('sidi_mhamed', 'all:fr', $1, now())`,
      [
        JSON.stringify({
          headline: 'Synthèse Sidi Mhamed confidentielle',
          overview: 'Données exclusives Sidi Mhamed.',
          achievements: ['El Mouradia 100%'],
          persistentHotspots: ['Alger-Centre 2 points'],
          recommendation: 'Prioriser Alger-Centre.',
          generatedAt: new Date().toISOString(),
          periodKey: 'all',
          lang: 'fr',
          statsSnapshot: {
            total: 4,
            treated: 2,
            inProgress: 0,
            untreated: 2,
            rate: 50,
          },
        }),
      ]
    );
  });

  afterAll(async () => {
    if (prevGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = prevGeminiKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
    server?.close();
    await db?.close();
  });

  it('rejects non-CA roles on POST /api/ca/synthesis-summary', async () => {
    const res = await request(server, 'POST', '/api/ca/synthesis-summary', {
      token: adminToken,
      body: { lang: 'fr' },
    });
    expect(res.status).toBe(403);
  });

  it('returns cached summary strictly scoped to the caller CA', async () => {
    const resA = await request(server, 'POST', '/api/ca/synthesis-summary', {
      token: caAToken,
      body: { periodKey: 'all', lang: 'fr', total: 999999 },
    });
    expect(resA.status).toBe(200);
    expect(resA.body.cached).toBe(true);
    expect(resA.body.headline).toBe('Synthèse Sidi Mhamed confidentielle');
    expect((resA.body.statsSnapshot as { total: number }).total).toBe(4);

    // Bab El Oued must NOT receive Sidi Mhamed cache (no GEMINI_API_KEY -> 503 API_KEY_MISSING)
    const resB = await request(server, 'POST', '/api/ca/synthesis-summary', {
      token: caBToken,
      body: { periodKey: 'all', lang: 'fr' },
    });
    expect(resB.status).toBe(503);
    expect(resB.body.code).toBe('API_KEY_MISSING');
  });

  it('enforces canSynthesis permission server-side', async () => {
    await db.run(
      `INSERT INTO ca_permissions (circonscription_id, can_synthesis)
       VALUES ('sidi_mhamed', false)
       ON CONFLICT (circonscription_id) DO UPDATE SET can_synthesis = false`
    );
    const res = await request(server, 'POST', '/api/ca/synthesis-summary', {
      token: caAToken,
      body: { periodKey: 'all', lang: 'fr' },
    });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FEATURE_DISABLED');
  });

  it('blocks AI synthesis when canAiSynthesis is false even if canSynthesis is true', async () => {
    await db.run(
      `INSERT INTO ca_permissions (circonscription_id, can_synthesis, can_ai_synthesis)
       VALUES ('sidi_mhamed', true, false)
       ON CONFLICT (circonscription_id) DO UPDATE SET can_synthesis = true, can_ai_synthesis = false`
    );
    const res = await request(server, 'POST', '/api/ca/synthesis-summary', {
      token: caAToken,
      body: { periodKey: 'all', lang: 'fr' },
    });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FEATURE_DISABLED');
  });
});
