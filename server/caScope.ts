import type {
  CaPermissionKey,
  CaPermissionOverrides,
  CaPermissions,
  CirconscriptionId,
} from '../src/types/anomaly';
import { getAppSettings, type QueryableDb } from './db';
import {
  ALL_CIRCONSCRIPTION_IDS,
  isValidCommuneInCirc,
} from './referentiel';
import { isLocationInScope, type AuthUser, type EffectiveScope } from './scope';

export const DEFAULT_CA_PERMISSIONS: CaPermissions = {
  canTreat: true,
  canExport: true,
  canSynthesis: true,
  canSocialPages: true,
  canMap: true,
};

export interface CaVisibilityCandidate {
  id: string;
  circonscription: string;
  commune: string;
  report_nature?: string | null;
  photo_before?: string | null;
  photo_before_legacy?: string | null;
  lat?: number | null;
  lng?: number | null;
  deleted_at?: Date | string | null;
}

export function isValidCirconscriptionId(
  raw: unknown
): raw is CirconscriptionId {
  return (
    typeof raw === 'string' &&
    ALL_CIRCONSCRIPTION_IDS.has(raw.trim() as CirconscriptionId)
  );
}

export function hasNonEmptyString(val: unknown): boolean {
  return typeof val === 'string' && val.trim().length > 0;
}

export function hasValidGps(
  lat: unknown,
  lng: unknown
): boolean {
  const nLat = typeof lat === 'number' ? lat : lat !== null && lat !== undefined ? Number(lat) : NaN;
  const nLng = typeof lng === 'number' ? lng : lng !== null && lng !== undefined ? Number(lng) : NaN;
  return (
    Number.isFinite(nLat) &&
    Number.isFinite(nLng) &&
    nLat >= -90 &&
    nLat <= 90 &&
    nLng >= -180 &&
    nLng <= 180
  );
}

/**
 * Single server-side visibility check for `responsable_ca`.
 * A record is visible to a CA account ONLY IF:
 *   1. Not soft-deleted
 *   2. Inside the account's CA scope (exact circonscription + valid commune of that CA)
 *   3. report_nature === 'signalement' (never 'interception')
 *   4. Has a photo AVANT (photo_before, photo_before_legacy, or a `photos` row with kind='avant')
 *   5. Has valid GPS coordinates (lat & lng)
 */
export function isAnomalyVisibleToCa(
  row: CaVisibilityCandidate,
  scope: EffectiveScope,
  avantPhotoAnomalyIds?: Set<string>
): boolean {
  if (row.deleted_at !== null && row.deleted_at !== undefined) return false;
  if (!isLocationInScope(row.circonscription, row.commune, scope)) return false;
  if (
    !isValidCirconscriptionId(row.circonscription) ||
    !isValidCommuneInCirc(row.circonscription, row.commune)
  ) {
    return false;
  }
  const nature = row.report_nature ?? 'signalement';
  if (nature !== 'signalement') return false;
  if (!hasValidGps(row.lat, row.lng)) return false;

  const hasPhotoAvant =
    hasNonEmptyString(row.photo_before) ||
    hasNonEmptyString(row.photo_before_legacy) ||
    Boolean(avantPhotoAnomalyIds?.has(row.id));

  return hasPhotoAvant;
}

export async function loadAvantPhotoAnomalyIds(
  db: QueryableDb,
  anomalyIds?: string[]
): Promise<Set<string>> {
  if (anomalyIds && anomalyIds.length === 0) {
    return new Set();
  }
  const rows = anomalyIds
    ? await db.all<{ anomaly_id: string }>(
        `SELECT DISTINCT anomaly_id FROM photos WHERE kind = 'avant' AND anomaly_id = ANY($1::text[])`,
        [anomalyIds]
      )
    : await db.all<{ anomaly_id: string }>(
        `SELECT DISTINCT anomaly_id FROM photos WHERE kind = 'avant'`
      );
  return new Set(rows.map((r) => r.anomaly_id));
}

export async function filterRowsForUserRole<T extends CaVisibilityCandidate>(
  db: QueryableDb,
  user: Pick<AuthUser, 'role'>,
  scope: EffectiveScope,
  rows: T[]
): Promise<T[]> {
  if (user.role === 'responsable_ca') {
    if (rows.length === 0 || scope.circonscriptions.size === 0) return [];
    const avantIds = await loadAvantPhotoAnomalyIds(
      db,
      rows.map((r) => r.id)
    );
    return rows.filter((r) => isAnomalyVisibleToCa(r, scope, avantIds));
  }
  if (scope.all) return rows;
  return rows.filter((r) => isLocationInScope(r.circonscription, r.commune, scope));
}

export async function isSingleAnomalyVisibleToCa(
  db: QueryableDb,
  row: CaVisibilityCandidate,
  scope: EffectiveScope
): Promise<boolean> {
  if (hasNonEmptyString(row.photo_before) || hasNonEmptyString(row.photo_before_legacy)) {
    return isAnomalyVisibleToCa(row, scope);
  }
  const avantRow = await db.get<{ cnt: number }>(
    `SELECT COUNT(*)::int AS cnt FROM photos WHERE anomaly_id = $1 AND kind = 'avant'`,
    [row.id]
  );
  const avantIds = (avantRow?.cnt ?? 0) > 0 ? new Set([row.id]) : new Set<string>();
  return isAnomalyVisibleToCa(row, scope, avantIds);
}

/**
 * Enforces the strict single active `responsable_ca` account per CA rule
 * on both PostgreSQL (complementing partial unique index) and memoryDb.
 */
export async function findActiveCaAccountConflict(
  db: QueryableDb,
  circonscriptionId: string,
  excludeUserId?: number
): Promise<{ id: number; username: string } | null> {
  const row = excludeUserId
    ? await db.get<{ id: number; username: string }>(
        `SELECT id, username FROM users
         WHERE role = 'responsable_ca' AND active = 1 AND circonscription_id = $1 AND id <> $2
         LIMIT 1`,
        [circonscriptionId, excludeUserId]
      )
    : await db.get<{ id: number; username: string }>(
        `SELECT id, username FROM users
         WHERE role = 'responsable_ca' AND active = 1 AND circonscription_id = $1
         LIMIT 1`,
        [circonscriptionId]
      );
  return row ?? null;
}

export async function getCaDefaultPermissions(
  db: QueryableDb
): Promise<CaPermissions> {
  const settings = await getAppSettings(db);
  return {
    ...DEFAULT_CA_PERMISSIONS,
    ...(settings.caDefaultPermissions ?? {}),
  };
}

export async function getCaPermissionOverrides(
  db: QueryableDb,
  circonscriptionId: CirconscriptionId
): Promise<CaPermissionOverrides> {
  const row = await db.get<{
    can_treat: boolean | number | null;
    can_export: boolean | number | null;
    can_synthesis: boolean | number | null;
    can_social_pages: boolean | number | null;
    can_map: boolean | number | null;
  }>(
    `SELECT can_treat, can_export, can_synthesis, can_social_pages, can_map
     FROM ca_permissions WHERE circonscription_id = $1`,
    [circonscriptionId]
  );

  const norm = (val: boolean | number | null | undefined): boolean | null => {
    if (val === null || val === undefined) return null;
    return val === true || val === 1;
  };

  return {
    canTreat: norm(row?.can_treat),
    canExport: norm(row?.can_export),
    canSynthesis: norm(row?.can_synthesis),
    canSocialPages: norm(row?.can_social_pages),
    canMap: norm(row?.can_map),
  };
}

export async function getEffectiveCaPermissions(
  db: QueryableDb,
  circonscriptionId: CirconscriptionId | null | undefined
): Promise<CaPermissions> {
  const defaults = await getCaDefaultPermissions(db);
  if (!circonscriptionId || !isValidCirconscriptionId(circonscriptionId)) {
    return {
      canTreat: false,
      canExport: false,
      canSynthesis: false,
      canSocialPages: false,
      canMap: false,
    };
  }
  const overrides = await getCaPermissionOverrides(db, circonscriptionId);
  return {
    canTreat: overrides.canTreat ?? defaults.canTreat,
    canExport: overrides.canExport ?? defaults.canExport,
    canSynthesis: overrides.canSynthesis ?? defaults.canSynthesis,
    canSocialPages: overrides.canSocialPages ?? defaults.canSocialPages,
    canMap: overrides.canMap ?? defaults.canMap,
  };
}

export async function hasCaPermission(
  db: QueryableDb,
  user: Pick<AuthUser, 'role' | 'circonscriptionId'>,
  key: CaPermissionKey
): Promise<boolean> {
  if (user.role !== 'responsable_ca') return true;
  const perms = await getEffectiveCaPermissions(db, user.circonscriptionId);
  return Boolean(perms[key]);
}
