import fs from 'fs';
import type http from 'http';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import type { AppDatabase } from '../db';
import { getCurrentWeekId } from '../referentiel';

class CookieClient {
  private cookies = new Map<string, string>();
  constructor(private readonly baseUrl: string) {}

  private buildCookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  private captureCookies(res: Response) {
    const getSetCookie = (res.headers as unknown as { getSetCookie?: () => string[] }).getSetCookie;
    const rawList = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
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
    init: { method?: string; json?: unknown; formData?: FormData } = {}
  ): Promise<Response> {
    const headers: Record<string, string> = { Origin: this.baseUrl };
    const cookieHeader = this.buildCookieHeader();
    if (cookieHeader) headers.Cookie = cookieHeader;
    let body: BodyInit | undefined;
    if (init.formData) {
      body = init.formData;
    } else if (init.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.json);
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

describe('Scooter editing of signalements and interceptions (PATCH /api/anomalies/:id)', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;
  let db: AppDatabase;
  let adminClient: CookieClient;
  let scooterClient: CookieClient;
  let week: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-scooter-edit-'));
    const uploadDir = path.join(tmpDir, 'uploads');
    process.env.DATABASE_URL = '';
    process.env.UPLOAD_DIR = uploadDir;
    process.env.ADMIN_INITIAL_PASSWORD = '';

    const created = await createApp({
      databaseUrl: '',
      uploadDir,
      disableRateLimit: true,
    });
    db = created.db;

    await new Promise<void>((resolve) => {
      server = created.app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    adminClient = new CookieClient(baseUrl);
    scooterClient = new CookieClient(baseUrl);
    week = getCurrentWeekId();

    const boot = await adminClient.request('/api/auth/bootstrap', {
      method: 'POST',
      json: {
        username: 'admin.edit',
        fullName: 'Admin Edit',
        password: 'AdminPassword16!',
        seedDemoAccounts: true,
      },
    });
    expect(boot.status).toBe(201);

    const createScooter = await adminClient.request('/api/users', {
      method: 'POST',
      json: {
        username: 'scooter.editor',
        fullName: 'Scooter Editor',
        role: 'scooter',
        phone: '0550009988',
        temporaryPassword: 'TempSc16!Edit',
      },
    });
    expect(createScooter.status).toBe(201);
    const { user: scooterUser } = (await createScooter.json()) as {
      user: { id: number };
    };

    const assign = await adminClient.request(`/api/users/${scooterUser.id}/assignments`, {
      method: 'PUT',
      json: {
        items: [
          { circonscriptionId: 'sidi_mhamed', commune: 'Alger-Centre', isPrimary: true },
          { circonscriptionId: 'sidi_mhamed', commune: "Sidi M'Hamed", isPrimary: false },
        ],
        reason: 'Affectation multi-communes test',
      },
    });
    expect(assign.status).toBe(200);

    const login = await scooterClient.request('/api/auth/login', {
      method: 'POST',
      json: { username: 'scooter.editor', password: 'TempSc16!Edit' },
    });
    expect(login.status).toBe(200);

    const pwdChange = await scooterClient.request('/api/auth/change-password', {
      method: 'POST',
      json: {
        currentPassword: 'TempSc16!Edit',
        newPassword: 'FinalSc16!Edit',
      },
    });
    expect(pwdChange.status).toBe(200);
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (db) await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('allows scooter to add/update/clear sourceUrl, fix commune within scope, update taxonomy, and logs updated events', async () => {
    const samplePhoto =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    // Scooter creates a signalement with mandatory photoBefore + video link + GPS
    const createRes = await scooterClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week,
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'normale',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Rue Didouche Mourad 12',
        origin: 'reseaux_sociaux',
        reportNature: 'signalement',
        sourceUrl: 'https://facebook.com/wilaya/posts/000001',
        coordinates: { lat: 36.771, lng: 3.056 },
        photoBefore: samplePhoto,
      },
    });
    expect(createRes.status).toBe(201);
    const { anomaly } = (await createRes.json()) as {
      anomaly: { id: string; commune: string; sourceUrl?: string };
    };
    expect(anomaly.commune).toBe('Alger-Centre');
    expect(anomaly.sourceUrl).toBe('https://facebook.com/wilaya/posts/000001');

    // Lookup valid taxonomy record from DB
    const domain = await db.get<{ ordre: number; group_ordre: number; macro_type: string; domaine_ar: string }>(
      'SELECT ordre, group_ordre, macro_type, domaine_ar FROM taxonomy_domains WHERE active = true LIMIT 1'
    );
    expect(domain).toBeTruthy();

    // Scooter updates forgotten link, corrects commune to Sidi M'Hamed, edits location & taxonomy
    const patchRes = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: {
        commune: "Sidi M'Hamed",
        sourceUrl: 'https://facebook.com/wilaya/posts/123456',
        location: 'Rue Didouche Mourad 45',
        priority: 'haute',
        type: domain!.macro_type,
        groupeOrdre: domain!.group_ordre,
        domaineOrdre: domain!.ordre,
        domaineAr: domain!.domaine_ar,
      },
    });
    expect(patchRes.status).toBe(200);
    const { anomaly: updated } = (await patchRes.json()) as {
      anomaly: {
        commune: string;
        sourceUrl?: string;
        location: string;
        priority: string;
        domaineOrdre?: number;
      };
    };
    expect(updated.commune).toBe("Sidi M'Hamed");
    expect(updated.sourceUrl).toBe('https://facebook.com/wilaya/posts/123456');
    expect(updated.location).toBe('Rue Didouche Mourad 45');
    expect(updated.priority).toBe('haute');
    expect(updated.domaineOrdre).toBe(domain!.ordre);

    // Event timeline includes 'updated' entry
    const eventsRes = await scooterClient.request(`/api/anomalies/${anomaly.id}/events`);
    expect(eventsRes.status).toBe(200);
    const { events } = (await eventsRes.json()) as {
      events: { event: string; comment?: string }[];
    };
    expect(events.some((e) => e.event === 'updated' && e.comment?.includes('commune'))).toBe(true);
    expect(events.some((e) => e.event === 'updated' && e.comment?.includes('lien'))).toBe(true);

    // Scooter can clear the link
    const clearRes = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: { sourceUrl: null },
    });
    expect(clearRes.status).toBe(200);
    const { anomaly: cleared } = (await clearRes.json()) as {
      anomaly: { sourceUrl?: string };
    };
    expect(cleared.sourceUrl).toBeUndefined();
  });

  it('blocks unsafe URLs, out-of-scope communes, nature bypass, and edits after validation', async () => {
    const samplePhoto =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const createRes = await scooterClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week,
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'haute',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Place Audin',
        origin: 'reseaux_sociaux',
        reportNature: 'signalement',
        sourceUrl: 'https://facebook.com/wilaya/posts/000002',
        coordinates: { lat: 36.752, lng: 3.041 },
        photoBefore: samplePhoto,
      },
    });
    expect(createRes.status).toBe(201);
    const { anomaly } = (await createRes.json()) as { anomaly: { id: string } };

    // Unsafe URL rejected
    const badUrlRes = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: { sourceUrl: 'javascript:alert(1)' },
    });
    expect(badUrlRes.status).toBe(400);

    // Out-of-scope commune rejected
    const outScopeRes = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: { circonscription: 'rouiba', commune: 'Rouiba' },
    });
    expect(outScopeRes.status).toBe(403);
    const outScopeBody = (await outScopeRes.json()) as { code: string };
    expect(outScopeBody.code).toBe('OUT_OF_PERIMETER');

    // Flipping signalement -> interception via PATCH blocked for scooter
    const bypassRes = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: { reportNature: 'interception' },
    });
    expect(bypassRes.status).toBe(403);

    // Lock anomaly after validation
    await db.run(
      `UPDATE anomalies SET validation_status = 'valide' WHERE id = $1`,
      [anomaly.id]
    );
    const lockedRes = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: { sourceUrl: 'https://facebook.com/wilaya/posts/999' },
    });
    expect(lockedRes.status).toBe(403);
    const lockedBody = (await lockedRes.json()) as { code: string };
    expect(lockedBody.code).toBe('LOCKED_AFTER_VALIDATION');
  });

  it('allows scooter to edit treated points and replace before/after photos when auto-validated without supervisor lock', async () => {
    const png1x1 = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64'
    );

    const createRes = await scooterClient.request('/api/anomalies', {
      method: 'POST',
      json: {
        week,
        circonscription: 'sidi_mhamed',
        commune: 'Alger-Centre',
        type: 'dechets_menagers',
        priority: 'normale',
        epic: 'NETCOM',
        status: 'untreated',
        location: 'Boulevard Amirouche 10',
        origin: 'terrain',
        reportNature: 'signalement',
        sourceUrl: 'https://facebook.com/wilaya/posts/000003',
        coordinates: { lat: 36.738, lng: 3.089 },
        photoBefore: `data:image/png;base64,${png1x1.toString('base64')}`,
      },
    });
    expect(createRes.status).toBe(201);
    const { anomaly } = (await createRes.json()) as { anomaly: { id: string } };

    // Upload initial before & after photos
    const initAvant = new FormData();
    initAvant.append('kind', 'avant');
    initAvant.append('photo', new Blob([png1x1], { type: 'image/png' }), 'avant1.png');
    expect(
      (await scooterClient.request(`/api/anomalies/${anomaly.id}/photos`, { method: 'POST', formData: initAvant })).status
    ).toBe(201);

    const initApres = new FormData();
    initApres.append('kind', 'apres');
    initApres.append('photo', new Blob([png1x1], { type: 'image/png' }), 'apres1.png');
    expect(
      (await scooterClient.request(`/api/anomalies/${anomaly.id}/photos`, { method: 'POST', formData: initApres })).status
    ).toBe(201);

    // Close anomaly -> with default validationRequired=false, status becomes treated & validation_status='valide', validated_by=null
    const closeRes = await scooterClient.request(`/api/anomalies/${anomaly.id}/status`, {
      method: 'POST',
      json: { status: 'treated' },
    });
    expect(closeRes.status).toBe(200);
    const { anomaly: closed } = (await closeRes.json()) as {
      anomaly: {
        status: string;
        validationStatus: string;
        validatedBy?: number | null;
        photosAvant: { id: number }[];
        photosApres: { id: number }[];
      };
    };
    expect(closed.status).toBe('treated');
    expect(closed.validationStatus).toBe('valide');
    expect(closed.validatedBy ?? null).toBeNull();
    const oldAvantId = closed.photosAvant[0].id;
    const oldApresId = closed.photosApres[0].id;

    // Scooter can still edit fields on this treated point
    const patchTreated = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: { location: 'Boulevard Amirouche 12', notes: 'Correction après traitement' },
    });
    expect(patchTreated.status).toBe(200);
    const { anomaly: patched } = (await patchTreated.json()) as {
      anomaly: { location: string; notes: string };
    };
    expect(patched.location).toBe('Boulevard Amirouche 12');
    expect(patched.notes).toBe('Correction après traitement');

    // Scooter can replace avant & apres photos; new photos become index 0
    const newAvant = new FormData();
    newAvant.append('kind', 'avant');
    newAvant.append('photo', new Blob([png1x1], { type: 'image/png' }), 'avant2.png');
    const newAvantRes = await scooterClient.request(`/api/anomalies/${anomaly.id}/photos`, {
      method: 'POST',
      formData: newAvant,
    });
    expect(newAvantRes.status).toBe(201);
    const newAvantBody = (await newAvantRes.json()) as {
      photoId: number;
      anomaly: { photosAvant: { id: number }[] };
    };
    expect(newAvantBody.photoId).not.toBe(oldAvantId);
    expect(newAvantBody.anomaly.photosAvant[0].id).toBe(newAvantBody.photoId);

    const newApres = new FormData();
    newApres.append('kind', 'apres');
    newApres.append('photo', new Blob([png1x1], { type: 'image/png' }), 'apres2.png');
    const newApresRes = await scooterClient.request(`/api/anomalies/${anomaly.id}/photos`, {
      method: 'POST',
      formData: newApres,
    });
    expect(newApresRes.status).toBe(201);
    const newApresBody = (await newApresRes.json()) as {
      photoId: number;
      anomaly: { photosApres: { id: number }[] };
    };
    expect(newApresBody.photoId).not.toBe(oldApresId);
    expect(newApresBody.anomaly.photosApres[0].id).toBe(newApresBody.photoId);

    // Once explicitly validated by admin/chef, scooter edits & photo uploads are locked again
    const validateRes = await adminClient.request(`/api/anomalies/${anomaly.id}/validate`, {
      method: 'POST',
      json: { decision: 'valide' },
    });
    expect(validateRes.status).toBe(200);

    const blockedPatch = await scooterClient.request(`/api/anomalies/${anomaly.id}`, {
      method: 'PATCH',
      json: { notes: 'Tentative après validation chef' },
    });
    expect(blockedPatch.status).toBe(403);
    expect(((await blockedPatch.json()) as { code: string }).code).toBe('LOCKED_AFTER_VALIDATION');

    const blockedPhoto = new FormData();
    blockedPhoto.append('kind', 'apres');
    blockedPhoto.append('photo', new Blob([png1x1], { type: 'image/png' }), 'apres3.png');
    const blockedPhotoRes = await scooterClient.request(`/api/anomalies/${anomaly.id}/photos`, {
      method: 'POST',
      formData: blockedPhoto,
    });
    expect(blockedPhotoRes.status).toBe(403);
  });
});
