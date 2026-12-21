import http from 'http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';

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

describe('Mobile Control: appVersion telemetry, server-tracked checklists, and signed APK access', () => {
  let server: http.Server;
  let baseUrl: string;
  let closeDb: () => Promise<void>;
  let closeTelemetry: () => void;
  let adminToken: string;
  let scooterToken: string;
  let scooterUserId: number;

  beforeAll(async () => {
    const appCtx = await createApp();
    closeDb = () => appCtx.db.close();
    closeTelemetry = () => appCtx.telemetryHub.close();
    server = http.createServer(appCtx.app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    baseUrl = `http://127.0.0.1:${port}`;

    // Bootstrap admin + demo team
    const bootRes = await apiRequest(baseUrl, '/api/auth/bootstrap', {
      method: 'POST',
      json: {
        username: 'admin.test',
        fullName: 'Admin Test',
        password: 'StrongPassword!16',
        seedDemoTeam: false,
      },
    });
    expect(bootRes.status).toBe(201);
    const bootJson = (await bootRes.json()) as { sessionToken: string };
    adminToken = bootJson.sessionToken;

    // Create a scooter account
    const createSc = await apiRequest(baseUrl, '/api/users', {
      method: 'POST',
      token: adminToken,
      json: {
        username: 'scooter.ctrl',
        fullName: 'Scooter Ctrl',
        role: 'scooter',
        temporaryPassword: 'TempPassword!16',
      },
    });
    expect(createSc.status).toBe(201);
    const scCreated = (await createSc.json()) as { user: { id: number } };
    scooterUserId = scCreated.user.id;

    // Login scooter and change temp password
    const scLogin = await apiRequest(baseUrl, '/api/auth/login', {
      method: 'POST',
      json: { username: 'scooter.ctrl', password: 'TempPassword!16' },
    });
    expect(scLogin.status).toBe(200);
    const scLoginJson = (await scLogin.json()) as { sessionToken: string };
    scooterToken = scLoginJson.sessionToken;

    const chPwd = await apiRequest(baseUrl, '/api/auth/change-password', {
      method: 'POST',
      token: scooterToken,
      json: {
        currentPassword: 'TempPassword!16',
        newPassword: 'ScooterPassword!16',
      },
    });
    expect(chPwd.status).toBe(200);
    const chPwdJson = (await chPwd.json()) as { sessionToken?: string };
    if (chPwdJson.sessionToken) scooterToken = chPwdJson.sessionToken;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    closeTelemetry?.();
    await closeDb?.();
  });

  it('records sanitized appVersion via heartbeat and surfaces it to admin', async () => {
    const hb = await apiRequest(baseUrl, '/api/telemetry/heartbeat', {
      method: 'POST',
      token: scooterToken,
      json: {
        batteryLevel: 82,
        isCharging: false,
        appVersion: '1.2.3',
      },
    });
    expect(hb.status).toBe(200);

    const fleet = await apiRequest(baseUrl, '/api/telemetry/scooters', {
      token: adminToken,
    });
    expect(fleet.status).toBe(200);
    const fleetJson = (await fleet.json()) as {
      units: { userId: number; appVersion: string | null }[];
    };
    const unit = fleetJson.units.find((u) => u.userId === scooterUserId);
    expect(unit?.appVersion).toBe('1.2.3');
  });

  it('validates required checklist items server-side and lists submissions for admin', async () => {
    const patch = await apiRequest(baseUrl, '/api/settings', {
      method: 'PATCH',
      token: adminToken,
      json: {
        mobileMinAppVersion: '1.2.0',
        mobileChecklistItems: [
          { id: 'helmet', label: 'Casque', required: true, enabled: true },
          { id: 'vest', label: 'Gilet', required: false, enabled: true },
        ],
      },
    });
    expect(patch.status).toBe(200);

    const missing = await apiRequest(baseUrl, '/api/mobile/checklist-submissions', {
      method: 'POST',
      token: scooterToken,
      json: { checkedIds: ['vest'], appVersion: '1.2.3' },
    });
    expect(missing.status).toBe(400);

    const ok = await apiRequest(baseUrl, '/api/mobile/checklist-submissions', {
      method: 'POST',
      token: scooterToken,
      json: { checkedIds: ['helmet', 'bogus_id'], appVersion: '1.2.3' },
    });
    expect(ok.status).toBe(200);
    const okJson = (await ok.json()) as {
      submission: { checkedIds: string[]; requiredCount: number; allRequiredOk: boolean };
    };
    expect(okJson.submission.checkedIds).toEqual(['helmet']);
    expect(okJson.submission.requiredCount).toBe(1);
    expect(okJson.submission.allRequiredOk).toBe(true);

    const today = await apiRequest(baseUrl, '/api/mobile/checklist-submissions/today', {
      token: scooterToken,
    });
    expect(today.status).toBe(200);
    const todayJson = (await today.json()) as { submission: { checkedIds: string[] } | null };
    expect(todayJson.submission?.checkedIds).toEqual(['helmet']);

    const adminList = await apiRequest(baseUrl, '/api/admin/mobile-checklists', {
      token: adminToken,
    });
    expect(adminList.status).toBe(200);
    const listJson = (await adminList.json()) as {
      submissions: { userId: number; allRequiredOk: boolean; appVersion: string | null }[];
    };
    const found = listJson.submissions.find((s) => s.userId === scooterUserId);
    expect(found?.allRequiredOk).toBe(true);
    expect(found?.appVersion).toBe('1.2.3');
  });

  it('allows scooter role to read APK info and rejects tampered download tickets', async () => {
    const info = await apiRequest(baseUrl, '/api/mobile/apk/info', {
      token: scooterToken,
    });
    expect(info.status).toBe(200);

    const badDl = await apiRequest(
      baseUrl,
      '/api/mobile/apk/download?ticket=invalid.signature'
    );
    expect(badDl.status).toBe(401);
  });
});
