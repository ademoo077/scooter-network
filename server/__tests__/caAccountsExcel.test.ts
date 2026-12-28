import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword, validatePasswordStrength } from '../auth';
import { generateCaTemporaryPassword, type CaAccountCredential } from '../caAccountsExcel';
import type { AppDatabase } from '../db';

describe('CA accounts Excel provisioning', () => {
  let db: AppDatabase;
  let server: http.Server;
  let baseUrl: string;
  let tmpDir: string;
  let adminCookie: string;
  let existingId: number;
  let suspendedId: number;
  const password = 'StrongTestPass!2026';

  const call = (route: string, init: { cookie?: string; json?: unknown } = {}) =>
    fetch(`${baseUrl}${route}`, {
      method: init.json === undefined ? 'GET' : 'POST',
      headers: {
        Origin: baseUrl,
        'Content-Type': 'application/json',
        ...(init.cookie ? { Cookie: init.cookie } : {}),
      },
      body: init.json === undefined ? undefined : JSON.stringify(init.json),
    });

  const login = async (username: string, pwd: string) => {
    const res = await call('/api/auth/login', { json: { username, password: pwd } });
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    return { status: res.status, cookie, body: await res.json() };
  };

  const provision = (accounts: unknown[], cookie = adminCookie) =>
    call('/api/admin/ca/accounts/provision', { cookie, json: { accounts } });

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-excel-'));
    const created = await createApp({ databaseUrl: '', uploadDir: tmpDir, disableRateLimit: true });
    db = created.db;
    server = created.app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('No test server port');
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const hash = await hashPassword(password);
    await db.run(
      `INSERT INTO users (username, password_hash, full_name, role, must_change_password, active)
       VALUES ('admin_excel', $1, 'Admin', 'admin', 0, 1)`,
      [hash]
    );
    existingId = (await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, circonscription_id, must_change_password, active)
       VALUES ('ca_existing', $1, 'CA', 'responsable_ca', 'rouiba', 0, 1) RETURNING id`,
      [hash]
    ))!.id;
    suspendedId = (await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, circonscription_id, must_change_password, active)
       VALUES ('ca_suspended', $1, 'CA', 'responsable_ca', 'cheraga', 0, 0) RETURNING id`,
      [hash]
    ))!.id;
    adminCookie = (await login('admin_excel', password)).cookie;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('generates passwords that meet the configured strength', () => {
    for (const min of [6, 8, 20, 32]) {
      const pwd = generateCaTemporaryPassword(min);
      expect(validatePasswordStrength(pwd, min)).toBeNull();
    }
  });

  it('is reserved to administrators', async () => {
    const ca = await login('ca_existing', password);
    const res = await provision([{ circonscriptionId: 'baraki', action: 'create' }], ca.cookie);
    expect(res.status).toBe(403);
  });

  it('refuses a batch whose expected state no longer matches', async () => {
    const res = await provision([
      { circonscriptionId: 'baraki', action: 'create' },
      { circonscriptionId: 'rouiba', action: 'create' },
    ]);
    expect(res.status).toBe(409);
    const baraki = await db.get(`SELECT id FROM users WHERE circonscription_id = 'baraki'`);
    expect(baraki).toBeUndefined();
  });

  it('creates, resets and reactivates accounts and returns an Excel workbook', async () => {
    const res = await provision([
      { circonscriptionId: 'baraki', action: 'create' },
      { circonscriptionId: 'rouiba', action: 'reset', userId: existingId },
      { circonscriptionId: 'cheraga', action: 'reactivate', userId: suspendedId },
    ]);
    expect(res.status).toBe(201);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const body = (await res.json()) as {
      accounts: CaAccountCredential[];
      fileName: string;
      xlsxBase64: string;
    };
    expect(body.fileName).toMatch(/^comptes-ca-dairas-\d{4}-\d{2}-\d{2}\.xlsx$/);
    expect(body.accounts.map((a) => a.username).sort()).toEqual(['ca_baraki', 'ca_existing', 'ca_suspended']);

    const zip = await JSZip.loadAsync(Buffer.from(body.xlsxBase64, 'base64'));
    const sheet = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
    const audit = JSON.stringify(await db.all('SELECT details_json FROM audit_log'));

    for (const account of body.accounts) {
      expect(sheet).toContain(account.username);
      expect(sheet).toContain(account.temporaryPassword);
      expect(audit).not.toContain(account.temporaryPassword);
      const session = await login(account.username, account.temporaryPassword);
      expect(session.status).toBe(200);
      expect(session.body.user.mustChangePassword).toBe(true);
      expect(session.body.user.circonscriptionId).toBe(account.circonscriptionId);
    }
    expect((await login('ca_existing', password)).status).toBe(401);

    const baraki = body.accounts.find((a) => a.circonscriptionId === 'baraki')!;
    const session = await login(baraki.username, baraki.temporaryPassword);
    const changed = await call('/api/auth/change-password', {
      cookie: session.cookie,
      json: { currentPassword: baraki.temporaryPassword, newPassword: 'Personnel2026x' },
    });
    expect(changed.status).toBe(200);
    const again = await login(baraki.username, 'Personnel2026x');
    expect(again.body.user.mustChangePassword).toBe(false);
  });
});
