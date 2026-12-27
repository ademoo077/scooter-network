import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { hashPassword } from '../auth';
import { algiersDateAndHour, CA_OVERDUE_DIGEST_KIND, runCaOverdueDigest } from '../caOverdueDigest';
import type { AppDatabase } from '../db';
import { getCurrentWeekId } from '../referentiel';

const CIRC = 'sidi_mhamed';

function frDate(isoDate: string, minusDays: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - minusDays);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getUTCFullYear()}`;
}

describe('CA overdue digest', () => {
  let db: AppDatabase;
  let tmpDir: string;
  let caUserId: number;
  const suffix = Date.now().toString(36);
  const anomalyIds: string[] = [];
  const todayIso = algiersDateAndHour(new Date()).isoDate;
  // 09:30 and 07:30 in Africa/Algiers (UTC+1, no DST)
  const morning = new Date(`${todayIso}T08:30:00Z`);
  const beforeEight = new Date(`${todayIso}T06:30:00Z`);

  const digestsFor = async (userId: number) =>
    db.all<{ title: string; link_tab: string | null; severity: string }>(
      `SELECT title, link_tab, severity FROM notifications WHERE user_id = $1 AND kind = $2`,
      [userId, CA_OVERDUE_DIGEST_KIND]
    );

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-digest-'));
    const created = await createApp({ databaseUrl: '', uploadDir: tmpDir, disableRateLimit: true });
    db = created.db;

    const pwHash = await hashPassword('Digest-Test-2026!');
    const caRow = await db.get<{ id: number }>(
      `INSERT INTO users (username, password_hash, full_name, role, section_id, circonscription_id, must_change_password, active)
       VALUES ($1, $2, 'CA Digest', 'responsable_ca', NULL, $3, 0, 1) RETURNING id`,
      [`ca_digest_${suffix}`, pwHash, CIRC]
    );
    caUserId = caRow!.id;

    const week = getCurrentWeekId();
    const insert = async (row: {
      key: string;
      status: string;
      nature: string;
      daysAgo: number;
      gps: boolean;
      photo: boolean;
    }) => {
      const id = `DIGEST-${suffix}-${row.key}`;
      anomalyIds.push(id);
      await db.run(
        `INSERT INTO anomalies (
          id, reference, week, circonscription, commune, type, priority, epic, status,
          reported_at, location, notes, lat, lng, origin, report_nature, photo_before
        ) VALUES ($1,$2,$3,$4,'Sidi M''Hamed','dechets_menagers','haute','NETCOM',$5,$6,'Rue Test','Note',$7,$8,'reseaux_sociaux',$9,$10)`,
        [
          id,
          `REF-${id}`,
          week,
          CIRC,
          row.status,
          frDate(todayIso, row.daysAgo),
          row.gps ? 36.75 : null,
          row.gps ? 3.05 : null,
          row.nature,
          row.photo ? `uploads/${id}.jpg` : null,
        ]
      );
    };

    await insert({ key: 'old1', status: 'untreated', nature: 'signalement', daysAgo: 12, gps: true, photo: true });
    await insert({ key: 'old2', status: 'untreated', nature: 'signalement', daysAgo: 7, gps: true, photo: true });
    await insert({ key: 'recent', status: 'untreated', nature: 'signalement', daysAgo: 3, gps: true, photo: true });
    await insert({ key: 'treated', status: 'treated', nature: 'signalement', daysAgo: 20, gps: true, photo: true });
    await insert({ key: 'interception', status: 'untreated', nature: 'interception', daysAgo: 20, gps: true, photo: true });
    await insert({ key: 'nogps', status: 'untreated', nature: 'signalement', daysAgo: 20, gps: false, photo: true });
    await insert({ key: 'nophoto', status: 'untreated', nature: 'signalement', daysAgo: 20, gps: true, photo: false });
  });

  afterAll(async () => {
    await db.run(`DELETE FROM notifications WHERE user_id = $1`, [caUserId]);
    await db.run(`DELETE FROM anomalies WHERE id = ANY($1::text[])`, [anomalyIds]);
    await db.run(`DELETE FROM users WHERE id = $1`, [caUserId]);
    await db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('waits until 08:00 Algiers time', async () => {
    await runCaOverdueDigest(db, undefined, beforeEight);
    expect(await digestsFor(caUserId)).toHaveLength(0);
  });

  it('counts only CA-visible signalements untreated for at least 7 days', async () => {
    await runCaOverdueDigest(db, undefined, morning);
    const rows = await digestsFor(caUserId);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe('2 signalements en retard (≥ 7 jours)');
    expect(rows[0].link_tab).toBe('registry');
    expect(rows[0].severity).toBe('warning');
  });

  it('sends at most one digest per day', async () => {
    await runCaOverdueDigest(db, undefined, new Date(morning.getTime() + 3 * 3600_000));
    expect(await digestsFor(caUserId)).toHaveLength(1);
  });
});
