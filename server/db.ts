import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { Pool, type PoolClient, type QueryResultRow } from 'pg';

export function asyncHandler<T extends Request = Request>(
  fn: (req: T, res: Response, next: NextFunction) => Promise<void> | void
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as T, res, next)).catch(next);
  };
}
import { AppSettings } from '../src/types/anomaly';
import {
  DEFAULT_LOGIN_PAGE_CONFIG,
  normalizeLoginPageConfig,
} from '../src/utils/loginPageConfig';
import {
  DEFAULT_QUALIFY_ALLOWED_ROLES,
  normalizeQualifyAllowedRoles,
} from '../src/utils/qualifyPolicy';
import { getServerConfig, validateProductionConfig } from './config';
import { createMemoryDatabase } from './memoryDb';
import { MIGRATIONS } from './migrations/001_initial';
import { INITIAL_SOCIAL_PAGES } from './referentiel';
import { ensureTaxonomySeed } from './taxonomyStore';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  validationRequired: false,
  overdueDaysCritique: 2,
  overdueDaysHaute: 5,
  overdueDaysNormale: 7,
  maxPhotoMb: 10,
  minPasswordLength: 8,
  sessionHours: 8,
  scooterCanCreateAnomaly: true,
  interceptionModuleEnabled: false,
  scooterCanQualifyInterception: false,
  scooterCanEditLocation: true,
  scooterCanAddSocialPage: true,
  scooterRequireVideoLink: true,
  scooterRequireGpsOnCreate: true,
  qualifyAllowedRoles: { ...DEFAULT_QUALIFY_ALLOWED_ROLES },
  requireBeforePhoto: true,
  requireAfterPhoto: true,
  requireGpsOnTreatment: false,
  gpsBounds: {
    north: 36.86,
    south: 36.62,
    west: 2.8,
    east: 3.42,
  },
  enforceGpsBounds: true,
  allowOfflineQueue: true,
  telemetryEnabled: true,
  telemetryIntervalSec: 25,
  lowBatteryAlertPct: 20,
  maxSpeedAlertKmh: 75,
  defaultScooterSort: 'priority',
  mobileShowMapTab: true,
  mobileShowPerimeterTab: true,
  mobileShowPagesTab: true,
  mobileShowHistoryTab: true,
  mobileShowGuideButton: true,
  mobileShowBroadcastsBanner: true,
  mobileEnableBiometrics: true,
  mobileEnableVoiceNotes: true,
  mobileEnableQuickPresets: true,
  mobileEnableXlModeToggle: true,
  mobileAppTitle: 'Env Réseaux 16',
  mobileWelcomeBanner: '',
  mobileMaintenanceMode: false,
  mobileMaintenanceMessage: '',
  mobileMinAppVersion: '1.0.0',
  mobileCustomActions: [],
  mobileChecklistItems: [],
  caDefaultPermissions: {
    canTreat: true,
    canRegistry: true,
    canExport: true,
    canBulkExport: true,
    canPrintPdf: true,
    canSynthesis: true,
    canAiSynthesis: true,
    canCustomizeSynthesis: true,
    canSocialPages: true,
    canMap: true,
    canViewHistory: true,
  },
  loginPageConfig: DEFAULT_LOGIN_PAGE_CONFIG,
};

export interface QueryableDb {
  query<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<{ rows: T[]; rowCount: number }>;
  get<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<T | undefined>;
  all<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[]
  ): Promise<T[]>;
  run(
    sql: string,
    params?: unknown[]
  ): Promise<{ rowCount: number; rows: QueryResultRow[] }>;
  exec(sql: string): Promise<void>;
}

export interface AppDatabase extends QueryableDb {
  pool: Pool;
  transaction<T>(fn: (tx: QueryableDb) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function makeQueryable(runner: Pool | PoolClient): QueryableDb {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = await runner.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? 0 };
    },
    async get<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = await runner.query<T>(sql, params);
      return res.rows[0];
    },
    async all<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = []
    ) {
      const res = await runner.query<T>(sql, params);
      return res.rows;
    },
    async run(sql: string, params: unknown[] = []) {
      const res = await runner.query(sql, params);
      return { rowCount: res.rowCount ?? 0, rows: res.rows };
    },
    async exec(sql: string) {
      await runner.query(sql);
    },
  };
}

export function createPgDatabase(connectionString?: string): AppDatabase {
  const targetUrl = connectionString || getServerConfig().databaseUrl;
  const poolMax = Number(process.env.PG_POOL_MAX) || 50;
  const pool = new Pool({
    connectionString: targetUrl,
    max: poolMax,
    min: 0,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    allowExitOnIdle: false,
    maxUses: 7500,
  });
  const base = makeQueryable(pool);

  return {
    pool,
    ...base,
    async transaction<T>(fn: (tx: QueryableDb) => Promise<T>): Promise<T> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const txDb = makeQueryable(client);
        const result = await fn(txDb);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
    async close() {
      await pool.end();
    },
  };
}

export function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  if (val === null || val === undefined) return '';
  return String(val);
}

export function toIsoNullable(val: unknown): string | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export async function runMigrations(db: AppDatabase): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const appliedRows = await db.all<{ version: number }>(
    'SELECT version FROM schema_migrations'
  );
  const applied = new Set<number>(appliedRows.map((r) => Number(r.version)));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    await db.transaction(async (tx) => {
      await migration.up(tx);
      await tx.run(
        'INSERT INTO schema_migrations (version, name) VALUES ($1, $2)',
        [migration.version, migration.name]
      );
    });
  }
}

export async function ensureDefaultsAndBaseline(db: AppDatabase): Promise<void> {
  const existingSettings = await db.get<{ value_json: string }>(
    'SELECT value_json FROM app_settings WHERE key = $1',
    ['global']
  );

  if (!existingSettings) {
    await db.run(
      'INSERT INTO app_settings (key, value_json) VALUES ($1, $2)',
      ['global', JSON.stringify(DEFAULT_APP_SETTINGS)]
    );
  }

  const socialCountRow = await db.get<{ cnt: string | number }>(
    'SELECT COUNT(*)::int AS cnt FROM social_pages'
  );
  const socialCount = Number(socialCountRow?.cnt ?? 0);

  if (socialCount === 0) {
    await db.transaction(async (tx) => {
      for (const p of INITIAL_SOCIAL_PAGES) {
        await tx.run(
          `INSERT INTO social_pages
           (id, name, handle, platform, page_url, circonscription, commune, focus, active, created_at, source_project)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'scooter')
           ON CONFLICT (id) DO NOTHING`,
          [
            p.id,
            p.name,
            p.handle ?? null,
            p.platform,
            p.pageUrl,
            p.circonscription,
            p.commune,
            p.focus ?? null,
            p.active !== false,
            p.createdAt,
          ]
        );
      }
    });
  }

  await ensureTaxonomySeed(db);
}

export async function openDatabase(connectionString?: string): Promise<AppDatabase> {
  validateProductionConfig(connectionString);

  const isProd = process.env.NODE_ENV === 'production';
  const configuredUrl = connectionString || process.env.DATABASE_URL?.trim();
  let db: AppDatabase;

  if (isProd) {
    if (!configuredUrl) {
      throw new Error(
        '[DB] DATABASE_URL est requis en production (aucun repli en mémoire autorisé).'
      );
    }
    const pgDb = createPgDatabase(configuredUrl);
    try {
      await pgDb.get('SELECT 1 AS ok');
      db = pgDb;
    } catch (err) {
      await pgDb.close().catch(() => {});
      throw new Error(
        `[DB] Connexion PostgreSQL impossible en production : ${err instanceof Error ? err.message : String(err)}`
      );
    }
  } else if (configuredUrl) {
    const pgDb = createPgDatabase(configuredUrl);
    try {
      await pgDb.get('SELECT 1 AS ok');
      db = pgDb;
    } catch (err) {
      console.warn(
        '[DB] PostgreSQL unavailable — falling back to in-memory database:',
        err instanceof Error ? err.message : String(err)
      );
      await pgDb.close().catch(() => {});
      db = createMemoryDatabase();
    }
  } else {
    console.warn(
      '[DB] DATABASE_URL not configured — using in-memory database (data resets on restart).'
    );
    db = createMemoryDatabase();
  }

  await runMigrations(db);
  await ensureDefaultsAndBaseline(db);
  return db;
}

const settingsCache = new WeakMap<
  QueryableDb,
  { value: AppSettings; expiresAt: number }
>();
const SETTINGS_CACHE_TTL_MS = 30_000;

export async function getAppSettings(db: QueryableDb): Promise<AppSettings> {
  const now = Date.now();
  const cached = settingsCache.get(db);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  const row = await db.get<{ value_json: string }>(
    'SELECT value_json FROM app_settings WHERE key = $1',
    ['global']
  );
  let value = { ...DEFAULT_APP_SETTINGS };
  if (row) {
    try {
      const parsed = JSON.parse(row.value_json) as Partial<AppSettings>;
      const normalizedRoles = normalizeQualifyAllowedRoles(parsed);
      value = {
        ...DEFAULT_APP_SETTINGS,
        ...parsed,
        qualifyAllowedRoles: normalizedRoles,
        scooterCanQualifyInterception: normalizedRoles.scooter,
        loginPageConfig: normalizeLoginPageConfig(parsed.loginPageConfig),
      };
    } catch {
      value = {
        ...DEFAULT_APP_SETTINGS,
        qualifyAllowedRoles: { ...DEFAULT_QUALIFY_ALLOWED_ROLES },
        scooterCanQualifyInterception: DEFAULT_QUALIFY_ALLOWED_ROLES.scooter,
        loginPageConfig: normalizeLoginPageConfig(null),
      };
    }
  } else {
    value = {
      ...DEFAULT_APP_SETTINGS,
      qualifyAllowedRoles: { ...DEFAULT_QUALIFY_ALLOWED_ROLES },
      scooterCanQualifyInterception: DEFAULT_QUALIFY_ALLOWED_ROLES.scooter,
      loginPageConfig: normalizeLoginPageConfig(null),
    };
  }
  settingsCache.set(db, { value, expiresAt: now + SETTINGS_CACHE_TTL_MS });
  return value;
}

export async function saveAppSettings(
  db: QueryableDb,
  next: AppSettings
): Promise<AppSettings> {
  const normalizedRoles = normalizeQualifyAllowedRoles(next);
  const merged: AppSettings = {
    ...DEFAULT_APP_SETTINGS,
    ...next,
    qualifyAllowedRoles: normalizedRoles,
    scooterCanQualifyInterception: normalizedRoles.scooter,
    loginPageConfig: normalizeLoginPageConfig(next.loginPageConfig),
  };
  await db.run(
    `INSERT INTO app_settings (key, value_json, updated_at)
     VALUES ('global', $1, now())
     ON CONFLICT(key) DO UPDATE SET value_json = EXCLUDED.value_json, updated_at = now()`,
    [JSON.stringify(merged)]
  );
  settingsCache.set(db, {
    value: merged,
    expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS,
  });
  return merged;
}
