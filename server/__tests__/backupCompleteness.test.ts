import os from 'os';
import path from 'path';
import fs from 'fs';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ALL_BACKUP_TABLES,
  NON_BACKED_UP_TABLES,
  TABLE_SPECS,
  createBackupZipBuffer,
  restoreBackupFromZipBuffer,
} from '../backup';
import { openDatabase, type AppDatabase } from '../db';

const adminUrl = 'postgres://postgres:postgres@localhost:5432/postgres';
const testDbName = 'scooter_backup_completeness_test';
const testDbUrl = `postgres://postgres:postgres@localhost:5432/${testDbName}`;

async function withAdminPool<T>(fn: (pool: Pool) => Promise<T>): Promise<T> {
  const pool = new Pool({ connectionString: adminUrl, connectionTimeoutMillis: 800 });
  try {
    return await fn(pool);
  } finally {
    await pool.end().catch(() => {});
  }
}

async function dropTestDb(pool: Pool) {
  await pool.query(
    'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()',
    [testDbName]
  );
  await pool.query(`DROP DATABASE IF EXISTS ${testDbName}`);
}

describe('Backup completeness against the real PostgreSQL schema', () => {
  let pgAvailable = false;
  let db: AppDatabase | null = null;
  let tmpDir = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'wilaya-backup-test-'));
    pgAvailable = await withAdminPool(async (pool) => {
      try {
        await pool.query('SELECT 1');
        await dropTestDb(pool);
        await pool.query(`CREATE DATABASE ${testDbName}`);
        return true;
      } catch {
        return false;
      }
    });
    if (pgAvailable) db = await openDatabase(testDbUrl);
  });

  afterAll(async () => {
    if (db) await db.close();
    if (pgAvailable) await withAdminPool(dropTestDb);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('covers every table and column created by the migrations', async () => {
    if (!db) return;
    const rows = await db.all<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = current_schema()
       ORDER BY table_name, ordinal_position`
    );
    const schema = new Map<string, string[]>();
    for (const r of rows) {
      schema.set(r.table_name, [...(schema.get(r.table_name) ?? []), r.column_name]);
    }

    const backedUp = new Set<string>(ALL_BACKUP_TABLES);
    for (const [table, columns] of schema) {
      if (NON_BACKED_UP_TABLES.has(table)) continue;
      expect(backedUp.has(table), `table ${table} is not backed up`).toBe(true);
      expect(TABLE_SPECS[table]?.columns ?? [], `columns of ${table}`).toEqual(
        expect.arrayContaining(columns)
      );
      for (const col of TABLE_SPECS[table].columns) {
        expect(columns, `${table}.${col} does not exist`).toContain(col);
      }
    }
  });

  it('round-trips CA accounts, CA permissions, taxonomy and qualified anomalies', async () => {
    if (!db) return;
    const admin = await db.get<{ id: number }>(
      `INSERT INTO users (username, full_name, role, password_hash, active)
       VALUES ('admin', 'Admin', 'admin', 'x', 1) RETURNING id`
    );
    const ca = await db.get<{ id: number }>(
      `INSERT INTO users (username, full_name, role, password_hash, active, circonscription_id, last_login_at)
       VALUES ('ca.sidi', 'CA Sidi', 'responsable_ca', 'x', 1, 'sidi_mhamed', now()) RETURNING id`
    );
    await db.run(
      `INSERT INTO ca_permissions (circonscription_id, can_treat, can_ai_synthesis, updated_by)
       VALUES ('sidi_mhamed', false, false, $1)`,
      [admin!.id]
    );
    await db.run(
      `INSERT INTO anomalies (id, reference, week, circonscription, commune, type, epic, qualified_at, source)
       VALUES ('A-1', 'REF-1', 'S01', 'sidi_mhamed', 'El Madania', 'dechets_menagers', 'NETCOM', now(), '{"k":"v"}'::jsonb)`
    );
    await db.run(
      `INSERT INTO mobile_checklist_submissions (user_id, submission_date, checked_ids_json)
       VALUES ($1, '2026-12-26', '["casque"]')`,
      [ca!.id]
    );
    const taxonomyBefore = await db.get<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM taxonomy_domains'
    );
    expect(taxonomyBefore!.cnt).toBeGreaterThan(0);

    const zip = await createBackupZipBuffer(db, tmpDir);

    await db.run("UPDATE users SET circonscription_id = 'bab_el_oued' WHERE id = $1", [ca!.id]);
    await db.run('DELETE FROM ca_permissions');
    await db.run('UPDATE anomalies SET qualified_at = NULL');

    await restoreBackupFromZipBuffer(db, tmpDir, zip);

    const restoredCa = await db.get<{ circonscription_id: string; last_login_at: Date | null }>(
      'SELECT circonscription_id, last_login_at FROM users WHERE id = $1',
      [ca!.id]
    );
    expect(restoredCa?.circonscription_id).toBe('sidi_mhamed');
    expect(restoredCa?.last_login_at).not.toBeNull();

    const perms = await db.get<{ can_treat: boolean; can_ai_synthesis: boolean }>(
      "SELECT can_treat, can_ai_synthesis FROM ca_permissions WHERE circonscription_id = 'sidi_mhamed'"
    );
    expect(perms).toEqual({ can_treat: false, can_ai_synthesis: false });

    const anomaly = await db.get<{ qualified_at: Date | null; source: unknown }>(
      "SELECT qualified_at, source FROM anomalies WHERE id = 'A-1'"
    );
    expect(anomaly?.qualified_at).not.toBeNull();
    expect(anomaly?.source).toEqual({ k: 'v' });

    const checklist = await db.get<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM mobile_checklist_submissions'
    );
    expect(checklist!.cnt).toBe(1);

    const taxonomyAfter = await db.get<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM taxonomy_domains'
    );
    expect(taxonomyAfter!.cnt).toBe(taxonomyBefore!.cnt);

    const next = await db.get<{ id: number }>(
      `INSERT INTO mobile_checklist_submissions (user_id, submission_date)
       VALUES ($1, '2026-12-27') RETURNING id`,
      [ca!.id]
    );
    expect(next!.id).toBeGreaterThan(1);
  });
});
