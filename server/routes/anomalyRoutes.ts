import { Router } from 'express';
import fs from 'fs';
import multer from 'multer';
import { z } from 'zod';
import { recordAnomalyEvent, writeAuditLog } from '../audit';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  requireRole,
} from '../auth';
import { getServerConfig } from '../config';
import {
  asyncHandler,
  getAppSettings,
  toIso,
  toIsoNullable,
  type AppDatabase,
  type QueryableDb,
} from '../db';
import {
  createAndPushNotifications,
  resolveScopedRecipients,
} from '../notifications';
import {
  processAndSavePhoto,
  resolveSafeUploadPath,
  saveDataUrlAsPhotoFile,
  uploadPathExists,
} from '../photos';
import type { TelemetryHub } from '../telemetry';
import {
  ALL_CIRCONSCRIPTION_IDS,
  getCurrentWeekId,
  isValidCommuneInCirc,
  isValidWeekId,
  isoToFrDate,
  parseAnyDateToIso,
} from '../referentiel';
import {
  filterRowsForUserRole,
  hasCaPermission,
  hasNonEmptyString,
  hasValidGps,
  isAnomalyVisibleToCa,
  isSingleAnomalyVisibleToCa,
  loadAvantPhotoAnomalyIds,
} from '../caScope';
import { canEditAnomalyContent, isLocationInScope } from '../scope';
import { normalizeSocialUrl } from '../socialUrl';
import { createAnomalyListCache } from '../anomalyListCache';
import {
  AnomalyRecord,
  CirconscriptionId,
  PhotoRecord,
  ReportNature,
  SocialPlatform,
  UserRole,
} from '../../src/types/anomaly';
import {
  computeWeeklyReport,
  parseFrDateToIso,
} from '../../src/utils/aggregateReport';
import {
  canRoleQualifyInterception,
  isInterceptionModuleEnabled,
  isScooterInterceptionHidden,
  isValidHttpUrl,
  shouldHideInterceptionForRole,
} from '../../src/utils/qualifyPolicy';

function projectAnomalyForRole(
  record: AnomalyRecord,
  role: UserRole,
  settings?: { interceptionModuleEnabled?: boolean } | null
): AnomalyRecord {
  if (!shouldHideInterceptionForRole(role, settings)) return record;
  if (record.reportNature === 'interception' || record.qualifiedAt) {
    return {
      ...record,
      reportNature: 'signalement',
      qualifiedAt: null,
    };
  }
  return record;
}

const createAnomalySchema = z.object({
  week: z.string().refine((w) => isValidWeekId(w), 'Semaine invalide'),
  circonscription: z
    .string()
    .refine(
      (c) => ALL_CIRCONSCRIPTION_IDS.has(c as CirconscriptionId),
      'Circonscription invalide'
    ),
  commune: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(80),
  groupeOrdre: z.number().int().min(1).max(9999).optional(),
  domaineOrdre: z.number().int().min(1).max(9999).optional(),
  domaineAr: z.string().trim().max(160).optional(),
  subTypeOrdre: z.number().int().min(1).max(9999).optional(),
  subTypeAr: z.string().trim().max(160).optional(),
  priority: z.enum(['critique', 'haute', 'normale']).default('normale'),
  epic: z.string().trim().min(1).max(40),
  status: z.enum(['untreated', 'in_progress', 'treated']).default('untreated'),
  reportedAt: z.string().trim().max(20).optional(),
  location: z.string().trim().min(2).max(240),
  notes: z.string().trim().max(1000).default(''),
  coordinates: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  placeId: z.string().trim().max(200).optional(),
  origin: z.enum(['terrain', 'reseaux_sociaux']).default('reseaux_sociaux'),
  reportNature: z.enum(['signalement', 'interception']).optional(),
  sourcePageId: z.string().trim().max(80).optional(),
  sourcePlatform: z
    .enum(['facebook', 'instagram', 'tiktok', 'x', 'autre'])
    .optional(),
  sourceUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (v) => !v || /^https?:\/\/.+/i.test(v),
      'Lien de publication invalide (http/https requis)'
    )
    .optional(),
  photoBefore: z.string().optional(),
  photoAfter: z.string().optional(),
  forceDuplicate: z.boolean().optional(),
  confirmDuplicate: z.boolean().optional(),
});

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const patchAnomalySchema = z.object({
  circonscription: z.string().optional(),
  commune: z.string().trim().min(1).max(80).optional(),
  type: z.string().trim().min(1).max(80).optional(),
  groupeOrdre: z.number().int().min(1).max(9999).optional(),
  domaineOrdre: z.number().int().min(1).max(9999).optional(),
  domaineAr: z.string().trim().max(160).optional(),
  subTypeOrdre: z.number().int().min(1).max(9999).optional(),
  subTypeAr: z.string().trim().max(160).optional(),
  priority: z.enum(['critique', 'haute', 'normale']).optional(),
  epic: z.string().trim().min(1).max(40).optional(),
  location: z.string().trim().min(2).max(240).optional(),
  notes: z.string().trim().max(1000).optional(),
  coordinates: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  placeId: z.string().trim().max(200).optional(),
  origin: z.enum(['terrain', 'reseaux_sociaux']).optional(),
  reportNature: z.enum(['signalement', 'interception']).optional(),
  sourcePageId: z.string().trim().max(80).nullable().optional(),
  sourcePlatform: z
    .enum(['facebook', 'instagram', 'tiktok', 'x', 'autre'])
    .nullable()
    .optional(),
  sourceUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => !v || isSafeHttpUrl(v), 'URL http/https requise')
    .nullable()
    .optional(),
  assignedTo: z.number().int().positive().nullable().optional(),
});

const statusSchema = z.object({
  status: z.enum(['untreated', 'in_progress', 'treated']),
  comment: z.string().trim().max(500).optional(),
  force: z.boolean().optional(),
});

const validateSchema = z.object({
  decision: z.enum(['valide', 'rejete']),
  comment: z.string().trim().max(500).optional(),
});

const qualifyInterceptionSchema = z.object({
  coordinates: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  placeId: z.string().trim().max(200).optional(),
  location: z.string().trim().min(2).max(240).optional(),
  notes: z.string().trim().max(1000).optional(),
  photoBefore: z.string().optional(),
});

interface TaxonomyRefInput {
  type: string;
  epic: string;
  groupeOrdre?: number;
  domaineOrdre?: number;
  subTypeOrdre?: number;
}

async function validateTaxonomyReferences(
  db: QueryableDb,
  input: TaxonomyRefInput
): Promise<string | null> {
  const typeRow = await db.get<{ id: string }>(
    'SELECT id FROM taxonomy_types WHERE id = $1 AND active = true',
    [input.type]
  );
  if (!typeRow) return 'Type d’anomalie introuvable ou désactivé.';

  const epicRow = await db.get<{ code: string }>(
    'SELECT code FROM taxonomy_epics WHERE code = $1 AND active = true',
    [input.epic]
  );
  if (!epicRow) return 'EPIC introuvable ou désactivé.';

  if (input.groupeOrdre !== undefined) {
    const groupRow = await db.get<{ ordre: number }>(
      'SELECT ordre FROM taxonomy_groups WHERE ordre = $1 AND active = true',
      [input.groupeOrdre]
    );
    if (!groupRow) return 'Groupe d’anomalie introuvable ou désactivé.';
  }

  if (input.domaineOrdre !== undefined) {
    const domainRow = await db.get<{
      ordre: number;
      group_ordre: number;
      macro_type: string;
    }>(
      `SELECT ordre, group_ordre, macro_type
       FROM taxonomy_domains WHERE ordre = $1 AND active = true`,
      [input.domaineOrdre]
    );
    if (!domainRow) return 'Domaine d’anomalie introuvable ou désactivé.';
    if (
      input.groupeOrdre !== undefined &&
      domainRow.group_ordre !== input.groupeOrdre
    ) {
      return 'Le domaine sélectionné n’appartient pas au groupe choisi.';
    }
    if (domainRow.macro_type !== input.type) {
      return 'Le type d’anomalie ne correspond pas au domaine sélectionné.';
    }
  }

  if (input.subTypeOrdre !== undefined) {
    if (input.domaineOrdre === undefined) {
      return 'Un type de domaine nécessite un domaine parent.';
    }
    const subtypeRow = await db.get<{ ordre: number }>(
      `SELECT ordre FROM taxonomy_subtypes
       WHERE domain_ordre = $1 AND ordre = $2 AND active = true`,
      [input.domaineOrdre, input.subTypeOrdre]
    );
    if (!subtypeRow) return 'Type de domaine introuvable ou désactivé.';
  }

  return null;
}

interface RawAnomalyRow {
  id: string;
  reference: string;
  week: string;
  circonscription: string;
  commune: string;
  type: string;
  groupe_ordre: number | null;
  domaine_ordre: number | null;
  domaine_ar: string | null;
  sub_type_ordre: number | null;
  sub_type_ar: string | null;
  priority: string | null;
  epic: string;
  status: 'untreated' | 'in_progress' | 'treated';
  reported_at: string | null;
  resolved_at: string | null;
  location: string | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  place_id: string | null;
  origin: 'terrain' | 'reseaux_sociaux';
  report_nature: ReportNature;
  source_page_id: string | null;
  source_platform: string | null;
  source_url: string | null;
  photo_before?: string | null;
  photo_after?: string | null;
  photo_before_legacy: string | null;
  photo_after_legacy: string | null;
  created_by: number | null;
  assigned_to: number | null;
  treated_by: number | null;
  validation_status: 'en_attente' | 'valide' | 'rejete' | 'na';
  validated_by: number | null;
  validation_comment: string | null;
  created_at?: Date | string | null;
  qualified_at?: Date | string | null;
  deleted_at: Date | string | null;
  updated_at: Date | string;
  created_by_name?: string | null;
  assigned_to_name?: string | null;
  treated_by_name?: string | null;
  treated_by_role?: string | null;
  validated_by_name?: string | null;
}

function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatTodayFr(): string {
  const now = new Date();
  return `${String(now.getDate()).padStart(2, '0')}/${String(
    now.getMonth() + 1
  ).padStart(2, '0')}/${now.getFullYear()}`;
}

export async function hydrateAnomalies(
  db: QueryableDb,
  rows: RawAnomalyRow[]
): Promise<AnomalyRecord[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const photoRows = await db.all<{
    id: number;
    anomaly_id: string;
    kind: 'avant' | 'apres';
    mime: string;
    size: number;
    taken_at: string | null;
    exif_lat: number | null;
    exif_lng: number | null;
    uploaded_by: number | null;
    uploaded_at: Date | string;
  }>(
    `SELECT id, anomaly_id, kind, mime, size, taken_at, exif_lat, exif_lng, uploaded_by, uploaded_at
     FROM photos
     WHERE anomaly_id = ANY($1::text[])
     ORDER BY id DESC`,
    [ids]
  );

  const photosByAnomaly = new Map<
    string,
    { avant: PhotoRecord[]; apres: PhotoRecord[] }
  >();
  for (const p of photoRows) {
    const bucket = photosByAnomaly.get(p.anomaly_id) ?? {
      avant: [],
      apres: [],
    };
    const mapped: PhotoRecord = {
      id: p.id,
      anomalyId: p.anomaly_id,
      kind: p.kind,
      mime: p.mime,
      size: p.size,
      takenAt: p.taken_at,
      exifLat: p.exif_lat,
      exifLng: p.exif_lng,
      uploadedBy: p.uploaded_by,
      uploadedAt: toIso(p.uploaded_at),
      url: `/api/photos/${p.id}`,
    };
    if (p.kind === 'avant') bucket.avant.push(mapped);
    else bucket.apres.push(mapped);
    photosByAnomaly.set(p.anomaly_id, bucket);
  }

  return rows.map((r) => {
    const pBucket = photosByAnomaly.get(r.id);
    const latestAvant =
      pBucket?.avant[0]?.url ?? r.photo_before_legacy ?? r.photo_before ?? undefined;
    const latestApres =
      pBucket?.apres[0]?.url ?? r.photo_after_legacy ?? r.photo_after ?? undefined;

    return {
      id: r.id,
      reference: r.reference,
      week: r.week as AnomalyRecord['week'],
      circonscription: r.circonscription as AnomalyRecord['circonscription'],
      commune: r.commune,
      type: r.type as AnomalyRecord['type'],
      groupeOrdre: r.groupe_ordre ?? undefined,
      domaineOrdre: r.domaine_ordre ?? undefined,
      domaineAr: r.domaine_ar ?? undefined,
      subTypeOrdre: r.sub_type_ordre ?? undefined,
      subTypeAr: r.sub_type_ar ?? undefined,
      priority: (r.priority || 'normale') as AnomalyRecord['priority'],
      epic: r.epic as AnomalyRecord['epic'],
      status: r.status,
      reportedAt: r.reported_at ?? '',
      resolvedAt: r.resolved_at ?? undefined,
      location: r.location ?? '',
      notes: r.notes ?? '',
      coordinates:
        r.lat !== null && r.lng !== null
          ? { lat: r.lat, lng: r.lng }
          : undefined,
      placeId: r.place_id ?? undefined,
      origin: r.origin ?? 'terrain',
      reportNature: r.report_nature ?? 'signalement',
      sourcePageId: r.source_page_id ?? undefined,
      sourcePlatform: (r.source_platform as SocialPlatform | null) ?? undefined,
      sourceUrl: r.source_url ?? undefined,
      photoBefore: latestAvant,
      photoAfter: latestApres,
      photosAvant: pBucket?.avant ?? [],
      photosApres: pBucket?.apres ?? [],
      createdBy: r.created_by,
      createdByName: r.created_by_name ?? null,
      assignedTo: r.assigned_to,
      assignedToName: r.assigned_to_name ?? null,
      treatedBy: r.treated_by,
      treatedByName: r.treated_by_name ?? null,
      treatedByRole: (r.treated_by_role as UserRole | null) ?? null,
      validationStatus: r.validation_status ?? 'na',
      validatedBy: r.validated_by,
      validatedByName: r.validated_by_name ?? null,
      validationComment: r.validation_comment,
      createdAt: r.created_at ? toIso(r.created_at) : undefined,
      qualifiedAt: toIsoNullable(r.qualified_at ?? null),
      updatedAt: toIso(r.updated_at),
    };
  });
}

const LIST_FILTERS: ReadonlyArray<
  [param: string, column: string, accept: (v: string) => boolean]
> = [
  ['status', 'status', (v) => ['untreated', 'in_progress', 'treated'].includes(v)],
  ['week', 'week', (v) => isValidWeekId(v)],
  [
    'circonscription',
    'circonscription',
    (v) => ALL_CIRCONSCRIPTION_IDS.has(v as CirconscriptionId),
  ],
  ['commune', 'commune', (v) => v.length > 0 && v.length <= 80],
  [
    'validationStatus',
    'validation_status',
    (v) => ['en_attente', 'valide', 'rejete', 'na'].includes(v),
  ],
];

function parseListFilters(query: Record<string, unknown>): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [param, column, accept] of LIST_FILTERS) {
    const raw = query[param];
    if (typeof raw !== 'string') continue;
    const value = raw.trim();
    if (value && accept(value)) out.push([column, value]);
  }
  return out;
}

const ANOMALY_SELECT = `
  SELECT a.*,
    uc.full_name AS created_by_name,
    ua.full_name AS assigned_to_name,
    ut.full_name AS treated_by_name,
    ut.role AS treated_by_role,
    uv.full_name AS validated_by_name
  FROM anomalies a
  LEFT JOIN users uc ON uc.id = a.created_by
  LEFT JOIN users ua ON ua.id = a.assigned_to
  LEFT JOIN users ut ON ut.id = a.treated_by
  LEFT JOIN users uv ON uv.id = a.validated_by
`;

export function createAnomalyRouter(
  db: AppDatabase,
  telemetryHub?: TelemetryHub
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 12 * 1024 * 1024 },
  });

  function scopeWhere(scope: AuthenticatedRequest['authScope']) {
    if (!scope || scope.all) return { sql: '', params: [] as unknown[] };
    const circs = Array.from(scope.circonscriptions);
    if (circs.length === 0) return { sql: ' AND FALSE', params: [] as unknown[] };
    return { sql: ' AND a.circonscription = ANY($1::text[])', params: [circs] };
  }

  async function isRowCaVisible(row: {
    id: string;
    report_nature?: string | null;
    photo_before?: string | null;
    photo_before_legacy?: string | null;
    lat?: number | null;
    lng?: number | null;
    deleted_at?: Date | string | null;
  }): Promise<boolean> {
    if (row.deleted_at !== null && row.deleted_at !== undefined) return false;
    if ((row.report_nature ?? 'signalement') !== 'signalement') return false;
    if (!hasValidGps(row.lat, row.lng)) return false;
    if (
      hasNonEmptyString(row.photo_before) ||
      hasNonEmptyString(row.photo_before_legacy)
    ) {
      return true;
    }
    const avantRow = await db.get<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM photos WHERE anomaly_id = $1 AND kind = 'avant'`,
      [row.id]
    );
    return (avantRow?.cnt ?? 0) > 0;
  }

  const listCache = createAnomalyListCache(db);

  // List anomalies strictly filtered by user's current effective perimeter
  router.get(
    '/anomalies',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const scope = req.authScope!;
      const user = req.authUser!;
      const filters = parseListFilters(req.query);

      const settings = await getAppSettings(db);
      const interceptionEnabled = isInterceptionModuleEnabled(settings);
      const projectToSignalement = shouldHideInterceptionForRole(user.role, settings);
      const hideScooterInterceptions =
        interceptionEnabled &&
        user.role === 'scooter' &&
        isScooterInterceptionHidden(settings);

      const build = async () => {
        const sw = scopeWhere(scope);
        const params: unknown[] = [...sw.params];
        let filterSql = '';
        if (db.pool) {
          for (const [col, value] of filters) {
            params.push(value);
            filterSql += ` AND a.${col} = $${params.length}`;
          }
        }
        let rows = await db.all<RawAnomalyRow>(
          `${ANOMALY_SELECT} WHERE a.deleted_at IS NULL${sw.sql}${filterSql} ORDER BY a.updated_at DESC, a.reference DESC`,
          params
        );
        if (!db.pool && filters.length > 0) {
          rows = rows.filter((r) =>
            filters.every(
              ([col, value]) => (r as unknown as Record<string, unknown>)[col] === value
            )
          );
        }
        const scopedRows = await filterRowsForUserRole(db, user, scope, rows, {
          hideScooterInterceptions,
        });
        const hydrated = await hydrateAnomalies(db, scopedRows);
        return {
          anomalies: projectToSignalement
            ? hydrated.map((r) => projectAnomalyForRole(r, user.role, settings))
            : hydrated,
        };
      };

      const variantKey = JSON.stringify([
        interceptionEnabled ? 'int_on' : 'int_off',
        user.role === 'admin' ? 'admin' : 'non_admin',
        user.role === 'responsable_ca'
          ? 'ca'
          : hideScooterInterceptions
            ? 'scooter_no_int'
            : 'std',
        scope.all,
        scope.all ? [] : Array.from(scope.circonscriptions).sort(),
        scope.all ? [] : Array.from(scope.communes).sort(),
        filters,
      ]);
      if (await listCache.serve(req, res, variantKey, build)) return;
      res.json(await build());
    })
  );

  async function findWilayaDuplicateBySourceUrl(
    rawUrl: string,
    scope: AuthenticatedRequest['authScope'],
    excludeId?: string
  ): Promise<{
    reference: string;
    commune: string;
    circonscription: CirconscriptionId;
    status: string;
    reportNature: ReportNature;
    inScope: boolean;
    id?: string;
    location?: string;
  } | null> {
    const normalized = normalizeSocialUrl(rawUrl);
    if (!normalized) return null;

    const candidates = await db.all<{
      id: string;
      reference: string;
      circonscription: CirconscriptionId;
      commune: string;
      status: string;
      report_nature: ReportNature | null;
      location: string | null;
      source_url: string;
    }>(
      excludeId
        ? `SELECT id, reference, circonscription, commune, status, report_nature, location, source_url
           FROM anomalies
           WHERE deleted_at IS NULL AND source_url IS NOT NULL AND id != $1
           ORDER BY CASE WHEN status = 'treated' THEN 1 ELSE 0 END ASC, updated_at DESC`
        : `SELECT id, reference, circonscription, commune, status, report_nature, location, source_url
           FROM anomalies
           WHERE deleted_at IS NULL AND source_url IS NOT NULL
           ORDER BY CASE WHEN status = 'treated' THEN 1 ELSE 0 END ASC, updated_at DESC`,
      excludeId ? [excludeId] : []
    );

    for (const row of candidates) {
      if (normalizeSocialUrl(row.source_url) !== normalized) continue;
      const inScope = scope
        ? isLocationInScope(row.circonscription, row.commune, scope)
        : false;
      if (inScope) {
        return {
          id: row.id,
          reference: row.reference,
          commune: row.commune,
          circonscription: row.circonscription,
          status: row.status,
          reportNature: row.report_nature ?? 'signalement',
          location: row.location ?? '',
          inScope: true,
        };
      }
      return {
        reference: row.reference,
        commune: row.commune,
        circonscription: row.circonscription,
        status: row.status,
        reportNature: row.report_nature ?? 'signalement',
        inScope: false,
      };
    }

    return null;
  }

  // Wilaya-wide duplicate social URL check (privacy-safe for out-of-scope matches)
  router.get(
    '/anomalies/check-source-url',
    requireAuth,
    requireRole(
      'admin',
      'chef_section',
      'scooter',
      'responsable_general',
      'intercepteur_reseaux'
    ),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
      const excludeId =
        typeof req.query.excludeId === 'string' && req.query.excludeId.trim()
          ? req.query.excludeId.trim()
          : undefined;
      if (!rawUrl || rawUrl.length > 2000) {
        res.json({ duplicate: null });
        return;
      }
      const duplicate = await findWilayaDuplicateBySourceUrl(
        rawUrl,
        req.authScope!,
        excludeId
      );
      res.json({ duplicate });
    })
  );

  // Scoped treatment & field activity history across user's perimeter
  router.get(
    '/anomalies/history',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const scope = req.authScope!;
      const userId = req.authUser!.id;
      const mineOnly =
        req.query.mineOnly === '1' || req.query.mineOnly === 'true';
      const rawLimit = Number(req.query.limit ?? 80);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(Math.max(Math.trunc(rawLimit), 1), 150)
        : 80;

      const rows = await db.all<{
        id: number;
        anomaly_id: string;
        user_id: number | null;
        user_name: string | null;
        user_role: string | null;
        event: string;
        from_value: string | null;
        to_value: string | null;
        comment: string | null;
        created_at: Date | string;
        reference: string;
        circonscription: CirconscriptionId;
        commune: string;
        location: string;
        domaine_ar: string | null;
        sub_type_ar: string | null;
        epic: string;
        status: string;
        report_nature: string | null;
        photo_before_legacy: string | null;
        lat: number | null;
        lng: number | null;
        deleted_at: Date | string | null;
      }>(
        `SELECT e.id, e.anomaly_id, e.user_id, u.full_name AS user_name, u.role AS user_role,
                e.event, e.from_value, e.to_value, e.comment, e.created_at,
                a.reference, a.circonscription, a.commune, a.location,
                a.domaine_ar, a.sub_type_ar, a.epic, a.status, a.report_nature,
                a.photo_before_legacy, a.lat, a.lng, a.deleted_at
         FROM anomaly_events e
         LEFT JOIN anomalies a ON a.id = e.anomaly_id
         LEFT JOIN users u ON u.id = e.user_id
         ORDER BY e.created_at DESC, e.id DESC`
      );

      const isCa = req.authUser!.role === 'responsable_ca';
      const historySettings = await getAppSettings(db);
      const interceptionEnabled = isInterceptionModuleEnabled(historySettings);
      const hideInterceptionHistory = shouldHideInterceptionForRole(
        req.authUser!.role,
        historySettings
      );
      const hideScooterHistoryInt =
        interceptionEnabled &&
        req.authUser!.role === 'scooter' &&
        isScooterInterceptionHidden(historySettings);
      const avantIds = isCa
        ? await loadAvantPhotoAnomalyIds(
            db,
            Array.from(new Set(rows.map((r) => r.anomaly_id)))
          )
        : undefined;

      const scoped = rows
        .filter((r) => {
          if (r.deleted_at || !r.reference) return false;
          if (mineOnly && r.user_id !== userId) return false;
          if (
            hideScooterHistoryInt &&
            (r.report_nature ?? 'signalement') === 'interception'
          ) {
            return false;
          }
          if (isCa) {
            return isAnomalyVisibleToCa(
              {
                id: r.anomaly_id,
                circonscription: r.circonscription,
                commune: r.commune,
                report_nature: r.report_nature,
                photo_before_legacy: r.photo_before_legacy,
                lat: r.lat,
                lng: r.lng,
                deleted_at: r.deleted_at,
              },
              scope,
              avantIds
            );
          }
          return isLocationInScope(r.circonscription, r.commune, scope);
        })
        .slice(0, limit);

      res.json({
        history: scoped.map((ev) => ({
          id: ev.id,
          anomalyId: ev.anomaly_id,
          reference: ev.reference,
          circonscription: ev.circonscription,
          commune: ev.commune,
          location: ev.location,
          domaineAr: ev.domaine_ar,
          subTypeAr: ev.sub_type_ar,
          epic: ev.epic,
          status: ev.status,
          reportNature: hideInterceptionHistory
            ? 'signalement'
            : (ev.report_nature ?? 'signalement'),
          userId: ev.user_id,
          userName: ev.user_name,
          userRole: ev.user_role,
          event: ev.event,
          fromValue: ev.from_value,
          toValue: ev.to_value,
          comment: ev.comment,
          createdAt: toIso(ev.created_at),
        })),
      });
    })
  );

  // Create new anomaly (scooter inside assigned communes; intercepteur_reseaux creates social interceptions only)
  router.post(
    '/anomalies',
    requireAuth,
    requireRole('admin', 'chef_section', 'scooter', 'intercepteur_reseaux'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = createAnomalySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error:
            parsed.error.issues[0]?.message || 'Données de signalement invalides.',
        });
        return;
      }

      const d = parsed.data;
      const taxonomyError = await validateTaxonomyReferences(db, d);
      if (taxonomyError) {
        res.status(400).json({
          code: 'INVALID_TAXONOMY',
          error: taxonomyError,
        });
        return;
      }

      if (!isValidCommuneInCirc(d.circonscription as CirconscriptionId, d.commune)) {
        res.status(400).json({
          code: 'INVALID_TERRITORY',
          error: 'La commune ne correspond pas à la circonscription sélectionnée.',
        });
        return;
      }

      const user = req.authUser!;
      const scope = req.authScope!;
      const policySettings = await getAppSettings(db);
      if (user.role === 'scooter' && !policySettings.scooterCanCreateAnomaly) {
        res.status(403).json({
          code: 'SCOOTER_CREATE_DISABLED',
          error:
            'La création de nouveaux signalements par les scooters est désactivée par l’administrateur.',
        });
        return;
      }
      if (!isLocationInScope(d.circonscription, d.commune, scope)) {
        res.status(403).json({
          code: 'OUT_OF_PERIMETER',
          error: 'Vous ne pouvez pas créer de signalement hors de votre périmètre affecté.',
        });
        return;
      }

      const isInterceptor = user.role === 'intercepteur_reseaux';
      const isScooter = user.role === 'scooter';
      const interceptionEnabled = isInterceptionModuleEnabled(policySettings);
      const scooterInterceptionDisabled =
        isScooter && (!interceptionEnabled || isScooterInterceptionHidden(policySettings));

      if (isInterceptor && !interceptionEnabled) {
        res.status(403).json({
          code: 'INTERCEPTION_DISABLED',
          error:
            "Le module d'interception est actuellement désactivé par l'administrateur.",
        });
        return;
      }

      if (isInterceptor && !d.sourceUrl?.trim()) {
        res.status(400).json({
          code: 'SOURCE_URL_REQUIRED',
          error:
            'Le lien de la publication est obligatoire pour créer une interception.',
        });
        return;
      }

      if (isScooter && scooterInterceptionDisabled) {
        const requireVideo = policySettings.scooterRequireVideoLink !== false;
        const requireGps = policySettings.scooterRequireGpsOnCreate !== false;
        const trimmedUrl = d.sourceUrl?.trim() ?? '';
        if (requireVideo && !trimmedUrl) {
          res.status(400).json({
            code: 'VIDEO_LINK_REQUIRED',
            error:
              'Le lien de la vidéo (HTTP/HTTPS) est obligatoire pour créer un signalement.',
          });
          return;
        }
        if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
          res.status(400).json({
            code: 'INVALID_VIDEO_LINK',
            error:
              'Le lien de la vidéo doit être une adresse HTTP ou HTTPS valide.',
          });
          return;
        }
        if (
          requireGps &&
          (!d.coordinates ||
            !Number.isFinite(d.coordinates.lat) ||
            !Number.isFinite(d.coordinates.lng) ||
            (d.coordinates.lat === 0 && d.coordinates.lng === 0))
        ) {
          res.status(400).json({
            code: 'GPS_REQUIRED',
            error:
              'La position GPS est obligatoire pour créer un signalement.',
          });
          return;
        }
        if (policySettings.requireBeforePhoto && !d.photoBefore?.trim()) {
          res.status(400).json({
            code: 'BEFORE_PHOTO_REQUIRED',
            error:
              'La photo AVANT est obligatoire pour créer un signalement.',
          });
          return;
        }
      }

      if (d.sourceUrl?.trim()) {
        const dup = await findWilayaDuplicateBySourceUrl(d.sourceUrl, scope);
        if (dup) {
          res.status(409).json({
            code: 'DUPLICATE_SOURCE_URL',
            error: dup.inScope
              ? `Ce lien a déjà été déclaré (${dup.reference} · ${dup.commune}).`
              : `Ce lien a déjà été déclaré dans ${dup.commune} (${dup.reference}, hors de votre secteur).`,
            duplicateReference: dup.reference,
            duplicate: dup,
          });
          return;
        }
      }

      if (!isInterceptor && !d.forceDuplicate && !d.confirmDuplicate) {
        const openRows = await db.all<{
          id: string;
          reference: string;
          location: string | null;
          lat: number | null;
          lng: number | null;
        }>(
          `SELECT id, reference, location, lat, lng
           FROM anomalies
           WHERE deleted_at IS NULL AND status != 'treated' AND circonscription = $1`,
          [d.circonscription]
        );

        for (const existing of openRows) {
          if (
            d.coordinates &&
            existing.lat !== null &&
            existing.lng !== null &&
            haversineMeters(
              d.coordinates.lat,
              d.coordinates.lng,
              existing.lat,
              existing.lng
            ) <= 30
          ) {
            res.status(409).json({
              code: 'DUPLICATE_PROXIMITY',
              error: `Une anomalie ouverte (${existing.reference} — ${existing.location ?? ''}) existe à moins de 30 m.`,
              duplicateReference: existing.reference,
            });
            return;
          }
        }
      }

      let assignedTo: number | null = user.role === 'scooter' ? user.id : null;
      if (!assignedTo) {
        const primaryAssign = await db.get<{ user_id: number }>(
          `SELECT user_id FROM assignments
           WHERE circonscription_id = $1 AND commune = $2 AND active_to IS NULL
           ORDER BY is_primary DESC, id ASC LIMIT 1`,
          [d.circonscription, d.commune]
        );
        assignedTo = primaryAssign?.user_id ?? null;
      }

      const effectiveWeek =
        user.role === 'scooter' || isInterceptor ? getCurrentWeekId() : d.week;
      const weekCountRow = await db.get<{ cnt: number }>(
        'SELECT COUNT(*)::int AS cnt FROM anomalies WHERE week = $1',
        [effectiveWeek]
      );
      const weekCount = weekCountRow?.cnt ?? 0;
      const reference = `ANO-${effectiveWeek}-${String(weekCount + 1).padStart(3, '0')}-${Math.random()
        .toString(36)
        .slice(2, 5)
        .toUpperCase()}`;
      const id = `CUSTOM-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const rawReported = d.reportedAt?.trim();
      const parsedReportedIso = rawReported ? parseAnyDateToIso(rawReported) : null;
      const reportedAt =
        user.role === 'scooter' || isInterceptor
          ? formatTodayFr()
          : parsedReportedIso
            ? isoToFrDate(parsedReportedIso)
            : rawReported || formatTodayFr();
      const settings = await getAppSettings(db);

      const isTreated = !isInterceptor && d.status === 'treated';
      const validationStatus = isTreated
        ? user.role === 'admin' || !settings.validationRequired
          ? 'valide'
          : 'en_attente'
        : 'na';

      const cfg = getServerConfig();
      let legacyBeforeUrl: string | null = null;
      let legacyAfterUrl: string | null = null;
      let storedBefore: Awaited<ReturnType<typeof saveDataUrlAsPhotoFile>> = null;
      let storedAfter: Awaited<ReturnType<typeof saveDataUrlAsPhotoFile>> = null;

      if (!isInterceptor) {
        try {
          if (d.photoBefore) {
            if (d.photoBefore.startsWith('data:')) {
              storedBefore = await saveDataUrlAsPhotoFile(d.photoBefore, cfg.uploadDir);
            } else if (/^https?:\/\//i.test(d.photoBefore)) {
              legacyBeforeUrl = d.photoBefore;
            }
          }
          if (d.photoAfter) {
            if (d.photoAfter.startsWith('data:')) {
              storedAfter = await saveDataUrlAsPhotoFile(d.photoAfter, cfg.uploadDir);
            } else if (/^https?:\/\//i.test(d.photoAfter)) {
              legacyAfterUrl = d.photoAfter;
            }
          }
        } catch (err) {
          res.status(400).json({
            code: 'INVALID_IMAGE',
            error:
              err instanceof Error
                ? err.message
                : 'Impossible de traiter la photo envoyée.',
          });
          return;
        }
      }

      const hasBeforePhoto = !isInterceptor && Boolean(storedBefore || legacyBeforeUrl);
      const effectiveLat = isInterceptor
        ? null
        : (d.coordinates?.lat ?? storedBefore?.exifLat ?? null);
      const effectiveLng = isInterceptor
        ? null
        : (d.coordinates?.lng ?? storedBefore?.exifLng ?? null);
      const effectivePlaceId = isInterceptor ? null : (d.placeId ?? null);
      const hasGps = effectiveLat !== null && effectiveLng !== null;
      const isSocialOrigin =
        isInterceptor ||
        d.origin === 'reseaux_sociaux' ||
        Boolean(d.sourceUrl?.trim()) ||
        Boolean(d.sourcePageId);
      const effectiveOrigin: 'terrain' | 'reseaux_sociaux' = isSocialOrigin
        ? 'reseaux_sociaux'
        : 'terrain';

      // Règle métier :
      // - intercepteur_reseaux => toujours origin='reseaux_sociaux', reportNature='interception', status='untreated', sans GPS ni photo AVANT
      // - scooter (lorsque la captation est désactivée par Admin) => toujours 'signalement' non traité (jamais 'interception')
      // - Constat terrain => toujours 'signalement'
      // - Anomalie réseaux sociaux sans GPS ou sans photo AVANT (non clôturée) => 'interception' (statut 'untreated')
      // - Anomalie réseaux sociaux avec GPS + photo AVANT => 'signalement' prêt pour traitement direct
      const reportNature: ReportNature = !interceptionEnabled && user.role !== 'admin'
        ? 'signalement'
        : isInterceptor
          ? 'interception'
          : isScooter && scooterInterceptionDisabled
            ? 'signalement'
            : isTreated
              ? 'signalement'
              : isSocialOrigin
                ? hasBeforePhoto && hasGps
                  ? 'signalement'
                  : 'interception'
                : user.role === 'scooter'
                  ? 'signalement'
                  : d.reportNature ?? 'signalement';
      const initialStatus = isInterceptor
        ? 'untreated'
        : reportNature === 'interception' && !isTreated
          ? 'untreated'
          : d.status;

      if (
        !isInterceptor &&
        user.role !== 'admin' &&
        isTreated &&
        !storedAfter &&
        !legacyAfterUrl
      ) {
        res.status(400).json({
          code: 'AFTER_PHOTO_REQUIRED',
          error:
            'Une photo APRÈS traitement est obligatoire pour clôturer une anomalie.',
        });
        return;
      }

      await db.run(
        `INSERT INTO anomalies (
          id, reference, week, circonscription, commune, type,
          groupe_ordre, domaine_ordre, domaine_ar, sub_type_ordre, sub_type_ar,
          priority, epic, status, reported_at, resolved_at, location, notes,
          lat, lng, place_id, origin, report_nature, source_page_id, source_platform, source_url,
          photo_before_legacy, photo_after_legacy,
          created_by, assigned_to, treated_by, validation_status, source_project, updated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11,
          $12, $13, $14, $15, $16, $17, $18,
          $19, $20, $21, $22, $23, $24, $25, $26,
          $27, $28,
          $29, $30, $31, $32, 'scooter', now()
        )`,
        [
          id,
          reference,
          effectiveWeek,
          d.circonscription,
          d.commune,
          d.type,
          d.groupeOrdre ?? null,
          d.domaineOrdre ?? null,
          d.domaineAr ?? null,
          d.subTypeOrdre ?? null,
          d.subTypeAr ?? null,
          d.priority,
          d.epic,
          initialStatus,
          reportedAt,
          isTreated ? reportedAt : null,
          d.location.includes(d.commune) ? d.location : `${d.location}, ${d.commune}`,
          d.notes || 'Signalement enregistré sur la plateforme Wilaya.',
          effectiveLat,
          effectiveLng,
          effectivePlaceId,
          effectiveOrigin,
          reportNature,
          d.sourcePageId ?? null,
          d.sourcePlatform ?? null,
          d.sourceUrl ?? null,
          legacyBeforeUrl,
          legacyAfterUrl,
          user.id,
          assignedTo,
          isTreated ? user.id : null,
          validationStatus,
        ]
      );

      if (storedBefore) {
        await db.run(
          `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, taken_at, exif_lat, exif_lng, uploaded_by)
           VALUES ($1, 'avant', $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            storedBefore.relativeFilePath,
            storedBefore.mime,
            storedBefore.size,
            storedBefore.takenAt,
            storedBefore.exifLat,
            storedBefore.exifLng,
            user.id,
          ]
        );
      }
      if (storedAfter) {
        await db.run(
          `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, taken_at, exif_lat, exif_lng, uploaded_by)
           VALUES ($1, 'apres', $2, $3, $4, $5, $6, $7, $8)`,
          [
            id,
            storedAfter.relativeFilePath,
            storedAfter.mime,
            storedAfter.size,
            storedAfter.takenAt,
            storedAfter.exifLat,
            storedAfter.exifLng,
            user.id,
          ]
        );
      }

      await recordAnomalyEvent(db, {
        anomalyId: id,
        userId: user.id,
        event: 'created',
        toValue: initialStatus,
        comment:
          reportNature === 'interception'
            ? 'Interception réseaux sociaux (en attente photo AVANT + GPS par le scooter)'
            : effectiveOrigin === 'reseaux_sociaux'
              ? 'Signalement réseaux sociaux prêt (photo AVANT + GPS)'
              : 'Signalement terrain',
      });

      await writeAuditLog(db, {
        userId: user.id,
        action: 'CREATE_ANOMALY',
        entity: 'anomaly',
        entityId: id,
        details: {
          reference,
          commune: d.commune,
          origin: effectiveOrigin,
          reportNature,
        },
        ip: getClientIp(req),
      });

      const createdRow = (await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1`,
        [id]
      ))!;
      const hydrated = await hydrateAnomalies(db, [createdRow]);

      const createdCaVisible =
        reportNature === 'signalement' && hasBeforePhoto && hasGps;
      const notifRecipients = await resolveScopedRecipients(db, {
        circonscription: d.circonscription,
        commune: d.commune,
        includeAdmins: d.priority === 'critique' || d.priority === 'haute' || user.role !== 'admin',
        includeResponsableGeneral: true,
        includeChefs: true,
        includeScooters:
          user.role !== 'scooter' &&
          (reportNature === 'interception' ||
            d.priority === 'critique' ||
            d.priority === 'haute'),
        includeResponsableCa: createdCaVisible,
        userIds: assignedTo ? [assignedTo] : [],
        excludeUserId: user.id,
      });
      await createAndPushNotifications(db, telemetryHub, {
        userIds: notifRecipients,
        kind:
          reportNature === 'interception'
            ? 'interception_created'
            : d.priority === 'critique'
              ? 'anomaly_critical'
              : 'anomaly_created',
        title:
          reportNature === 'interception'
            ? `Nouvelle interception · ${d.commune}`
            : d.priority === 'critique'
              ? `Urgence critique · ${d.commune}`
              : `Nouveau signalement · ${d.commune}`,
        body: `${d.epic} — ${d.location}`,
        severity:
          d.priority === 'critique'
            ? 'urgent'
            : reportNature === 'interception' || d.priority === 'haute'
              ? 'warning'
              : 'info',
        entityType: 'anomaly',
        entityId: id,
        linkTab: reportNature === 'interception' ? 'scooter' : 'registry',
      });
      telemetryHub?.broadcastAnomalyEvent('created', {
        anomalyId: id,
        circonscription: d.circonscription,
        commune: d.commune,
        assignedTo,
        reportNature,
        isCaVisible: createdCaVisible,
      });

      res.status(201).json({ anomaly: hydrated[0] });
    })
  );

  // Get single anomaly — returns 404 (not 403) if outside perimeter
  router.get(
    '/anomalies/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const row = await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1 AND a.deleted_at IS NULL`,
        [req.params.id]
      );

      const detailSettings = await getAppSettings(db);
      const interceptionEnabled = isInterceptionModuleEnabled(detailSettings);
      const isHiddenForScooter =
        row &&
        interceptionEnabled &&
        req.authUser!.role === 'scooter' &&
        isScooterInterceptionHidden(detailSettings) &&
        (row.report_nature ?? 'signalement') === 'interception';
      const isVisible =
        row &&
        !isHiddenForScooter &&
        (req.authUser!.role === 'responsable_ca'
          ? await isSingleAnomalyVisibleToCa(db, row, req.authScope!)
          : isLocationInScope(row.circonscription, row.commune, req.authScope!));

      if (!row || !isVisible) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      const hydrated = await hydrateAnomalies(db, [row]);
      res.json({
        anomaly: projectAnomalyForRole(hydrated[0], req.authUser!.role, detailSettings),
      });
    })
  );

  // Patch anomaly fields
  router.patch(
    '/anomalies/:id',
    requireAuth,
    requireRole('admin', 'chef_section', 'scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const row = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );

      if (
        !row ||
        !isLocationInScope(row.circonscription, row.commune, req.authScope!)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      const editSettings = await getAppSettings(db);
      if (
        req.authUser!.role === 'scooter' &&
        row.report_nature === 'interception' &&
        isScooterInterceptionHidden(editSettings)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }
      if (
        !canEditAnomalyContent(req.authUser!, row, req.authScope!, {
          validationRequired: editSettings.validationRequired,
        })
      ) {
        res.status(403).json({
          code: 'LOCKED_AFTER_VALIDATION',
          error: 'Anomalie déjà validée : modification impossible.',
        });
        return;
      }

      const parsed = patchAnomalySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message || 'Données invalides.',
        });
        return;
      }

      const d = parsed.data;

      const patchSettings = await getAppSettings(db);
      if (
        !isInterceptionModuleEnabled(patchSettings) &&
        req.authUser!.role !== 'admin' &&
        d.reportNature === 'interception'
      ) {
        res.status(403).json({
          code: 'INTERCEPTION_DISABLED',
          error:
            "Le module d'interception est actuellement désactivé par l'administrateur.",
        });
        return;
      }

      if (
        req.authUser!.role === 'scooter' &&
        d.reportNature !== undefined &&
        d.reportNature !== (row.report_nature ?? 'signalement')
      ) {
        res.status(403).json({
          code: 'FORBIDDEN',
          error:
            'Utilisez la qualification terrain (photo AVANT + GPS) pour transformer une interception en signalement.',
        });
        return;
      }

      const nextType = d.type ?? row.type;
      const nextEpic = d.epic ?? row.epic;
      const nextGroupeOrdre =
        d.groupeOrdre !== undefined ? d.groupeOrdre : row.groupe_ordre ?? undefined;
      const nextDomaineOrdre =
        d.domaineOrdre !== undefined ? d.domaineOrdre : row.domaine_ordre ?? undefined;
      const nextSubTypeOrdre =
        d.subTypeOrdre !== undefined ? d.subTypeOrdre : row.sub_type_ordre ?? undefined;
      const hasTaxonomyEdit =
        d.type !== undefined ||
        d.groupeOrdre !== undefined ||
        d.domaineOrdre !== undefined ||
        d.subTypeOrdre !== undefined;

      if (hasTaxonomyEdit) {
        const taxonomyError = await validateTaxonomyReferences(db, {
          type: nextType,
          epic: nextEpic,
          groupeOrdre: nextGroupeOrdre,
          domaineOrdre: nextDomaineOrdre,
          subTypeOrdre: nextSubTypeOrdre,
        });
        if (taxonomyError) {
          res.status(400).json({
            code: 'INVALID_TAXONOMY',
            error: taxonomyError,
          });
          return;
        }
      } else if (d.epic !== undefined) {
        const epicRow = await db.get<{ code: string }>(
          'SELECT code FROM taxonomy_epics WHERE code = $1 AND active = true',
          [d.epic]
        );
        if (!epicRow) {
          res.status(400).json({
            code: 'INVALID_TAXONOMY',
            error: 'EPIC introuvable ou désactivé.',
          });
          return;
        }
      }

      const nextCirc = (d.circonscription ?? row.circonscription) as CirconscriptionId;
      const nextCommune = d.commune ?? row.commune;
      if (!isValidCommuneInCirc(nextCirc, nextCommune)) {
        res.status(400).json({
          code: 'INVALID_TERRITORY',
          error: 'Commune invalide pour cette circonscription.',
        });
        return;
      }
      if (!isLocationInScope(nextCirc, nextCommune, req.authScope!)) {
        res.status(403).json({
          code: 'OUT_OF_PERIMETER',
          error: 'Nouveau périmètre hors de vos communes affectées.',
        });
        return;
      }

      let nextAssigned = row.assigned_to;
      if (d.assignedTo !== undefined) {
        if (req.authUser!.role === 'scooter') {
          res.status(403).json({
            code: 'FORBIDDEN',
            error: 'Seul un chef de section ou administrateur peut réassigner.',
          });
          return;
        }
        if (
          req.authUser!.role === 'chef_section' &&
          d.assignedTo !== null &&
          !req.authScope!.sectionScooterIds.has(d.assignedTo)
        ) {
          res.status(403).json({
            code: 'OUT_OF_SECTION',
            error: 'Ce scooter n’appartient pas à votre section.',
          });
          return;
        }
        nextAssigned = d.assignedTo;
        if (nextAssigned !== row.assigned_to) {
          await recordAnomalyEvent(db, {
            anomalyId: row.id,
            userId: req.authUser!.id,
            event: 'reassigned',
            fromValue: row.assigned_to ? String(row.assigned_to) : null,
            toValue: nextAssigned ? String(nextAssigned) : null,
          });
        }
      }

      const nextPriority = d.priority ?? row.priority ?? 'normale';
      const nextLocation = d.location ?? row.location ?? '';
      const nextNotes = d.notes ?? row.notes ?? '';
      const nextOrigin = d.origin ?? row.origin;
      const nextReportNature =
        d.reportNature ?? row.report_nature ?? 'signalement';
      const nextSourcePageId =
        d.sourcePageId !== undefined
          ? d.sourcePageId || null
          : row.source_page_id;
      const nextSourcePlatform =
        d.sourcePlatform !== undefined
          ? d.sourcePlatform || null
          : row.source_platform;
      const nextSourceUrl =
        d.sourceUrl !== undefined ? d.sourceUrl || null : row.source_url;
      if (
        d.sourceUrl !== undefined &&
        nextSourceUrl &&
        normalizeSocialUrl(nextSourceUrl) !==
          normalizeSocialUrl(row.source_url ?? '')
      ) {
        const dup = await findWilayaDuplicateBySourceUrl(
          nextSourceUrl,
          req.authScope!,
          row.id
        );
        if (dup) {
          res.status(409).json({
            code: 'DUPLICATE_SOURCE_URL',
            error: dup.inScope
              ? `Ce lien a déjà été déclaré (${dup.reference} · ${dup.commune}).`
              : `Ce lien a déjà été déclaré dans ${dup.commune} (${dup.reference}, hors de votre secteur).`,
            duplicateReference: dup.reference,
            duplicate: dup,
          });
          return;
        }
      }
      const nextDomaineAr =
        d.domaineAr !== undefined ? d.domaineAr || null : row.domaine_ar;
      const nextSubTypeAr =
        d.subTypeAr !== undefined ? d.subTypeAr || null : row.sub_type_ar;

      const changedFields: string[] = [];
      if (nextCirc !== row.circonscription) changedFields.push('circonscription');
      if (nextCommune !== row.commune) changedFields.push('commune');
      if (nextType !== row.type || nextDomaineOrdre !== (row.domaine_ordre ?? undefined) || nextSubTypeOrdre !== (row.sub_type_ordre ?? undefined)) {
        changedFields.push('catégorie');
      }
      if (nextPriority !== (row.priority ?? 'normale')) changedFields.push('priorité');
      if (nextEpic !== row.epic) changedFields.push('epic');
      if (nextLocation !== (row.location ?? '')) changedFields.push('adresse');
      if (nextNotes !== (row.notes ?? '')) changedFields.push('notes');
      if (d.coordinates && (d.coordinates.lat !== row.lat || d.coordinates.lng !== row.lng)) {
        changedFields.push('gps');
      }
      if (nextOrigin !== row.origin) changedFields.push('origine');
      if (nextReportNature !== (row.report_nature ?? 'signalement')) {
        changedFields.push('nature');
      }
      if (nextSourcePageId !== row.source_page_id) changedFields.push('page');
      if (nextSourceUrl !== row.source_url) changedFields.push('lien');

      await db.run(
        `UPDATE anomalies SET
          circonscription = $1, commune = $2, type = $3,
          groupe_ordre = $4, domaine_ordre = $5, domaine_ar = $6,
          sub_type_ordre = $7, sub_type_ar = $8,
          priority = $9, epic = $10,
          location = $11, notes = $12, lat = $13, lng = $14, place_id = $15,
          origin = $16, report_nature = $17, source_page_id = $18,
          source_platform = $19, source_url = $20,
          assigned_to = $21, updated_at = now()
         WHERE id = $22`,
        [
          nextCirc,
          nextCommune,
          nextType,
          nextGroupeOrdre ?? null,
          nextDomaineOrdre ?? null,
          nextDomaineAr,
          nextSubTypeOrdre ?? null,
          nextSubTypeAr,
          nextPriority,
          nextEpic,
          nextLocation,
          nextNotes,
          d.coordinates ? d.coordinates.lat : row.lat,
          d.coordinates ? d.coordinates.lng : row.lng,
          d.placeId !== undefined ? d.placeId : row.place_id,
          nextOrigin,
          nextReportNature,
          nextSourcePageId,
          nextSourcePlatform,
          nextSourceUrl,
          nextAssigned,
          row.id,
        ]
      );

      if (changedFields.length > 0) {
        const fromParts: string[] = [];
        const toParts: string[] = [];
        if (nextCommune !== row.commune) {
          fromParts.push(row.commune);
          toParts.push(nextCommune);
        }
        if (nextSourceUrl !== row.source_url) {
          fromParts.push(row.source_url ? 'lien renseigné' : 'sans lien');
          toParts.push(nextSourceUrl ? 'lien mis à jour' : 'lien retiré');
        }
        await recordAnomalyEvent(db, {
          anomalyId: row.id,
          userId: req.authUser!.id,
          event: 'updated',
          fromValue: fromParts.length > 0 ? fromParts.join(' · ') : null,
          toValue: toParts.length > 0 ? toParts.join(' · ') : null,
          comment: `Données modifiées : ${changedFields.join(', ')}`,
        });
        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'UPDATE_ANOMALY',
          entity: 'anomaly',
          entityId: row.id,
          details: {
            reference: row.reference,
            changedFields,
            previousCommune: nextCommune !== row.commune ? row.commune : undefined,
            commune: nextCommune,
          },
          ip: getClientIp(req),
        });
      }

      const updated = (await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1`,
        [row.id]
      ))!;
      const hydrated = await hydrateAnomalies(db, [updated]);

      if (
        d.assignedTo !== undefined &&
        nextAssigned !== row.assigned_to &&
        nextAssigned &&
        nextAssigned !== req.authUser!.id
      ) {
        await createAndPushNotifications(db, telemetryHub, {
          userIds: [nextAssigned],
          kind: 'anomaly_assigned',
          title: `Dossier assigné · ${nextCommune}`,
          body: `${row.reference} — ${d.location ?? row.location ?? nextCommune}`,
          severity: (d.priority ?? row.priority) === 'critique' ? 'urgent' : 'info',
          entityType: 'anomaly',
          entityId: row.id,
          linkTab: 'scooter',
        });
      }
      const updatedCaVisible = await isRowCaVisible({
        id: row.id,
        report_nature: nextReportNature,
        photo_before: updated.photo_before,
        photo_before_legacy: updated.photo_before_legacy,
        lat: updated.lat,
        lng: updated.lng,
        deleted_at: updated.deleted_at,
      });
      telemetryHub?.broadcastAnomalyEvent('updated', {
        anomalyId: row.id,
        circonscription: nextCirc,
        commune: nextCommune,
        assignedTo: nextAssigned,
        reportNature: nextReportNature,
        isCaVisible: updatedCaVisible,
      });

      res.json({ anomaly: hydrated[0] });
    })
  );

  // Transition status (untreated -> in_progress -> treated)
  router.post(
    '/anomalies/:id/status',
    requireAuth,
    requireRole('admin', 'chef_section', 'scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const row = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );

      if (
        !row ||
        !isLocationInScope(row.circonscription, row.commune, req.authScope!)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      const parsed = statusSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Statut invalide.' });
        return;
      }

      const { status: nextStatus, comment, force } = parsed.data;
      const user = req.authUser!;

      if (user.role === 'scooter' && row.validation_status === 'valide') {
        res.status(403).json({
          code: 'LOCKED_AFTER_VALIDATION',
          error: 'Anomalie déjà validée par le chef de section.',
        });
        return;
      }

      const settings = await getAppSettings(db);
      const interceptionEnabled = isInterceptionModuleEnabled(settings);
      if (
        interceptionEnabled &&
        user.role === 'scooter' &&
        row.report_nature === 'interception' &&
        isScooterInterceptionHidden(settings)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      if (nextStatus === 'treated' && !(user.role === 'admin' && force)) {
        const photoCounts = await db.all<{ kind: 'avant' | 'apres'; cnt: number }>(
          `SELECT kind, COUNT(*)::int AS cnt FROM photos WHERE anomaly_id = $1 GROUP BY kind`,
          [row.id]
        );
        const hasAvant =
          photoCounts.some((p) => p.kind === 'avant' && p.cnt > 0) ||
          Boolean(row.photo_before_legacy || row.photo_before);
        const hasApres =
          photoCounts.some((p) => p.kind === 'apres' && p.cnt > 0) ||
          Boolean(row.photo_after_legacy || row.photo_after);

        if (interceptionEnabled && user.role === 'scooter' && row.report_nature === 'interception') {
          res.status(400).json({
            code: 'INTERCEPTION_QUALIFICATION_REQUIRED',
            error:
              'Veuillez d’abord capter cette interception (photo AVANT + position GPS) pour la transformer en signalement non traité.',
          });
          return;
        }

        if (settings.requireAfterPhoto && !hasApres) {
          res.status(400).json({
            code: 'AFTER_PHOTO_REQUIRED',
            error:
              'La photo APRÈS traitement est obligatoire pour marquer cette anomalie comme traitée.',
          });
          return;
        }
        if (settings.requireBeforePhoto && !hasAvant && user.role === 'scooter') {
          res.status(400).json({
            code: 'BEFORE_PHOTO_REQUIRED',
            error:
              'Veuillez joindre la photo AVANT traitement avant de clôturer.',
          });
          return;
        }
        if (
          settings.requireGpsOnTreatment &&
          user.role === 'scooter' &&
          (row.lat === null || row.lng === null)
        ) {
          res.status(400).json({
            code: 'GPS_REQUIRED_FOR_TREATMENT',
            error:
              'Une position GPS valide est exigée par l’administrateur pour clôturer ce traitement.',
          });
          return;
        }
      }
      const resolvedAt =
        nextStatus === 'treated' ? row.resolved_at || formatTodayFr() : null;
      const treatedBy = nextStatus === 'treated' ? user.id : row.treated_by;
      let validationStatus = row.validation_status;
      if (nextStatus === 'treated') {
        validationStatus =
          user.role === 'admin' || !settings.validationRequired
            ? 'valide'
            : 'en_attente';
      } else {
        validationStatus = 'na';
      }

      await db.run(
        `UPDATE anomalies
         SET status = $1, resolved_at = $2, treated_by = $3, validation_status = $4, updated_at = now()
         WHERE id = $5`,
        [nextStatus, resolvedAt, treatedBy, validationStatus, row.id]
      );

      await recordAnomalyEvent(db, {
        anomalyId: row.id,
        userId: user.id,
        event: 'status_changed',
        fromValue: row.status,
        toValue: nextStatus,
        comment: comment ?? null,
      });

      await writeAuditLog(db, {
        userId: user.id,
        action: 'ANOMALY_STATUS_CHANGE',
        entity: 'anomaly',
        entityId: row.id,
        details: { from: row.status, to: nextStatus },
        ip: getClientIp(req),
      });

      const updated = (await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1`,
        [row.id]
      ))!;
      const hydrated = await hydrateAnomalies(db, [updated]);

      const statusCaVisible = await isRowCaVisible(updated);
      if (nextStatus === 'treated' && row.status !== 'treated') {
        const recipients = await resolveScopedRecipients(db, {
          circonscription: row.circonscription,
          commune: row.commune,
          includeAdmins: true,
          includeResponsableGeneral: true,
          includeChefs: true,
          includeResponsableCa: statusCaVisible,
          excludeUserId: user.id,
        });
        await createAndPushNotifications(db, telemetryHub, {
          userIds: recipients,
          kind: 'anomaly_treated',
          title:
            validationStatus === 'en_attente'
              ? `Validation requise · ${row.commune}`
              : `Signalement clôturé · ${row.commune}`,
          body: `${row.epic} — traité par ${user.fullName}.`,
          severity: validationStatus === 'en_attente' ? 'warning' : 'success',
          entityType: 'anomaly',
          entityId: row.id,
          linkTab: validationStatus === 'en_attente' ? 'chef' : 'registry',
        });
      }
      telemetryHub?.broadcastAnomalyEvent('status', {
        anomalyId: row.id,
        circonscription: row.circonscription,
        commune: row.commune,
        assignedTo: row.assigned_to,
        reportNature: updated.report_nature ?? 'signalement',
        isCaVisible: statusCaVisible,
      });

      res.json({ anomaly: hydrated[0] });
    })
  );

  // Qualify an interception: capture Photo AVANT + GPS -> becomes Signalement (untreated)
  // Controlled dynamically by settings.qualifyAllowedRoles
  router.post(
    '/anomalies/:id/qualify',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const policySettings = await getAppSettings(db);
      if (!isInterceptionModuleEnabled(policySettings)) {
        res.status(403).json({
          code: 'INTERCEPTION_DISABLED',
          error:
            "Le module d'interception est actuellement désactivé par l'administrateur.",
        });
        return;
      }
      if (!canRoleQualifyInterception(req.authUser!.role, policySettings)) {
        res.status(403).json({
          code: 'QUALIFY_ROLE_DISABLED',
          error:
            'La fonction de captation (qualification d’interception) n’est pas autorisée pour votre rôle par l’administrateur.',
        });
        return;
      }

      const row = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );

      if (
        !row ||
        !isLocationInScope(row.circonscription, row.commune, req.authScope!)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      if (req.authUser!.role !== 'admin' && row.validation_status === 'valide') {
        res.status(403).json({
          code: 'LOCKED_AFTER_VALIDATION',
          error: 'Anomalie déjà validée : qualification impossible.',
        });
        return;
      }

      const parsed = qualifyInterceptionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error:
            parsed.error.issues[0]?.message ||
            'Position GPS valide et photo AVANT requises.',
        });
        return;
      }

      const d = parsed.data;
      const cfg = getServerConfig();
      let storedBefore: Awaited<ReturnType<typeof saveDataUrlAsPhotoFile>> = null;
      if (d.photoBefore && d.photoBefore.startsWith('data:')) {
        try {
          storedBefore = await saveDataUrlAsPhotoFile(d.photoBefore, cfg.uploadDir);
        } catch (err) {
          res.status(400).json({
            code: 'INVALID_IMAGE',
            error:
              err instanceof Error
                ? err.message
                : 'Impossible de traiter la photo envoyée.',
          });
          return;
        }
      }

      const existingAvant = await db.all<{ kind: 'avant' | 'apres'; cnt: number }>(
        `SELECT kind, COUNT(*)::int AS cnt FROM photos WHERE anomaly_id = $1 GROUP BY kind`,
        [row.id]
      );
      const hasAvant =
        Boolean(storedBefore) ||
        existingAvant.some((p) => p.kind === 'avant' && p.cnt > 0) ||
        Boolean(row.photo_before_legacy || row.photo_before);

      if (!hasAvant) {
        res.status(400).json({
          code: 'BEFORE_PHOTO_REQUIRED',
          error:
            'La photo AVANT est obligatoire pour transformer cette interception en signalement.',
        });
        return;
      }

      if (storedBefore) {
        await db.run(
          `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, taken_at, exif_lat, exif_lng, uploaded_by)
           VALUES ($1, 'avant', $2, $3, $4, $5, $6, $7, $8)`,
          [
            row.id,
            storedBefore.relativeFilePath,
            storedBefore.mime,
            storedBefore.size,
            storedBefore.takenAt,
            storedBefore.exifLat,
            storedBefore.exifLng,
            req.authUser!.id,
          ]
        );
      }

      const nextStatus = row.status === 'treated' ? 'treated' : 'untreated';
      const currentWeek = getCurrentWeekId();
      const todayFr = formatTodayFr();
      const nextLocation = d.location?.trim() || row.location || '';
      const nextNotes = d.notes?.trim() ? d.notes.trim() : row.notes ?? '';
      const nextPlaceId =
        d.placeId ??
        row.place_id ??
        `osm:${d.coordinates.lat.toFixed(6)},${d.coordinates.lng.toFixed(6)}`;
      const nextAssigned =
        row.assigned_to ??
        (req.authUser!.role === 'scooter' ? req.authUser!.id : null);

      const qualifiedAtIso =
        row.qualified_at ? toIso(row.qualified_at) : new Date().toISOString();

      await db.run(
        `UPDATE anomalies
         SET report_nature = 'signalement',
             week = $1,
             reported_at = $2,
             status = $3,
             lat = $4,
             lng = $5,
             place_id = $6,
             location = $7,
             notes = $8,
             assigned_to = $9,
             qualified_at = $11,
             updated_at = now()
         WHERE id = $10`,
        [
          currentWeek,
          todayFr,
          nextStatus,
          d.coordinates.lat,
          d.coordinates.lng,
          nextPlaceId,
          nextLocation,
          nextNotes,
          nextAssigned,
          row.id,
          qualifiedAtIso,
        ]
      );

      await recordAnomalyEvent(db, {
        anomalyId: row.id,
        userId: req.authUser!.id,
        event: 'qualified_signalement',
        fromValue: row.report_nature ?? 'interception',
        toValue: 'signalement',
        comment:
          row.week !== currentWeek
            ? `Interception captée sur le terrain (photo AVANT + GPS) → Signalement non traité (${row.week} → ${currentWeek})`
            : 'Interception captée sur le terrain (photo AVANT + GPS) → Signalement non traité',
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'QUALIFY_INTERCEPTION',
        entity: 'anomaly',
        entityId: row.id,
        details: {
          lat: d.coordinates.lat,
          lng: d.coordinates.lng,
          location: nextLocation,
          previousWeek: row.week,
          week: currentWeek,
        },
        ip: getClientIp(req),
      });

      const updated = (await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1`,
        [row.id]
      ))!;
      const hydrated = await hydrateAnomalies(db, [updated]);

      const qualifyRecipients = await resolveScopedRecipients(db, {
        circonscription: row.circonscription,
        commune: row.commune,
        includeAdmins:
          row.priority === 'critique' ||
          row.priority === 'haute' ||
          req.authUser!.role !== 'admin',
        includeResponsableGeneral: true,
        includeChefs: true,
        includeResponsableCa: true,
        excludeUserId: req.authUser!.id,
      });
      await createAndPushNotifications(db, telemetryHub, {
        userIds: qualifyRecipients,
        kind: 'interception_qualified',
        title: `Interception captée · ${row.commune}`,
        body: `${row.epic} — qualifiée sur le terrain par ${req.authUser!.fullName}.`,
        severity: row.priority === 'critique' ? 'urgent' : 'warning',
        entityType: 'anomaly',
        entityId: row.id,
        linkTab: 'registry',
      });

      telemetryHub?.broadcastAnomalyEvent('updated', {
        anomalyId: row.id,
        circonscription: row.circonscription,
        commune: row.commune,
        assignedTo: nextAssigned,
        reportNature: 'signalement',
        isCaVisible: true,
      });
      res.json({ anomaly: hydrated[0] });
    })
  );

  // Upload photo avant | apres
  router.post(
    '/anomalies/:id/photos',
    requireAuth,
    requireRole('admin', 'chef_section', 'scooter'),
    upload.single('photo'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const row = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );

      if (
        !row ||
        !isLocationInScope(row.circonscription, row.commune, req.authScope!)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      const settings = await getAppSettings(db);
      if (
        req.authUser!.role === 'scooter' &&
        row.report_nature === 'interception' &&
        isScooterInterceptionHidden(settings)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }
      if (
        !canEditAnomalyContent(req.authUser!, row, req.authScope!, {
          validationRequired: settings.validationRequired,
        })
      ) {
        res.status(403).json({
          code: 'LOCKED_AFTER_VALIDATION',
          error: 'Anomalie validée : ajout de photo non autorisé.',
        });
        return;
      }

      const kind =
        req.body?.kind === 'apres'
          ? 'apres'
          : req.body?.kind === 'avant'
          ? 'avant'
          : null;
      if (!kind) {
        res.status(400).json({
          code: 'INVALID_KIND',
          error: 'Type de photo requis (avant ou apres).',
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({
          code: 'PHOTO_MISSING',
          error: 'Aucun fichier image fourni.',
        });
        return;
      }

      const maxBytes = Math.max(1, settings.maxPhotoMb) * 1024 * 1024;
      if (req.file.size > maxBytes) {
        res.status(413).json({
          code: 'PHOTO_TOO_LARGE',
          error: `Photo trop volumineuse (max ${settings.maxPhotoMb} Mo).`,
        });
        return;
      }

      try {
        const cfg = getServerConfig();
        const stored = await processAndSavePhoto(req.file.buffer, cfg.uploadDir);

        const inserted = await db.get<{ id: number }>(
          `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, taken_at, exif_lat, exif_lng, uploaded_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id`,
          [
            row.id,
            kind,
            stored.relativeFilePath,
            stored.mime,
            stored.size,
            stored.takenAt,
            stored.exifLat,
            stored.exifLng,
            req.authUser!.id,
          ]
        );
        const photoId = inserted!.id;

        if (
          row.lat === null &&
          stored.exifLat !== null &&
          stored.exifLng !== null
        ) {
          await db.run('UPDATE anomalies SET lat = $1, lng = $2, updated_at = now() WHERE id = $3', [
            stored.exifLat,
            stored.exifLng,
            row.id,
          ]);
        }

        await recordAnomalyEvent(db, {
          anomalyId: row.id,
          userId: req.authUser!.id,
          event: kind === 'avant' ? 'photo_avant_added' : 'photo_apres_added',
          toValue: String(photoId),
        });

        const updated = (await db.get<RawAnomalyRow>(
          `${ANOMALY_SELECT} WHERE a.id = $1`,
          [row.id]
        ))!;
        const hydrated = await hydrateAnomalies(db, [updated]);
        res.status(201).json({
          photoId,
          url: `/api/photos/${photoId}`,
          anomaly: hydrated[0],
        });
      } catch (err) {
        res.status(400).json({
          code: 'INVALID_IMAGE',
          error:
            err instanceof Error
              ? err.message
              : 'Impossible de traiter l’image envoyée.',
        });
      }
    })
  );

  // Authenticated photo streaming with strict perimeter verification
  router.get(
    '/photos/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const photoId = Number(req.params.id);
      if (!Number.isInteger(photoId) || photoId <= 0) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Photo introuvable.' });
        return;
      }

      const row = await db.get<{
        anomaly_id: string;
        file_path: string;
        mime: string;
        circonscription: string;
        commune: string;
        report_nature: string | null;
        photo_before_legacy: string | null;
        lat: number | null;
        lng: number | null;
        deleted_at: Date | string | null;
      }>(
        `SELECT p.anomaly_id, p.file_path, p.mime, a.circonscription, a.commune,
                a.report_nature, a.photo_before_legacy, a.lat, a.lng, a.deleted_at
         FROM photos p
         JOIN anomalies a ON a.id = p.anomaly_id
         WHERE p.id = $1`,
        [photoId]
      );

      const photoVisible =
        row &&
        row.deleted_at === null &&
        (req.authUser!.role === 'responsable_ca'
          ? await isSingleAnomalyVisibleToCa(
              db,
              {
                id: row.anomaly_id,
                circonscription: row.circonscription,
                commune: row.commune,
                report_nature: row.report_nature,
                photo_before_legacy: row.photo_before_legacy,
                lat: row.lat,
                lng: row.lng,
                deleted_at: row.deleted_at,
              },
              req.authScope!
            )
          : isLocationInScope(row.circonscription, row.commune, req.authScope!));

      if (!row || !photoVisible) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Photo introuvable.' });
        return;
      }

      const cfg = getServerConfig();
      let absPath = resolveSafeUploadPath(cfg.uploadDir, row.file_path);
      if ((!absPath || !uploadPathExists(absPath)) && cfg.legacyUploadDir) {
        const legacyPath = resolveSafeUploadPath(cfg.legacyUploadDir, row.file_path);
        if (legacyPath && uploadPathExists(legacyPath)) {
          absPath = legacyPath;
        }
      }
      if (!absPath || !uploadPathExists(absPath)) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Fichier photo introuvable.' });
        return;
      }

      res.setHeader('Content-Type', row.mime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.sendFile(absPath);
    })
  );

  // Validate or reject treatment (chef_section in perimeter or admin)
  router.post(
    '/anomalies/:id/validate',
    requireAuth,
    requireRole('chef_section', 'admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const row = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );

      if (
        !row ||
        !isLocationInScope(row.circonscription, row.commune, req.authScope!)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      const parsed = validateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Décision invalide.' });
        return;
      }

      const { decision, comment } = parsed.data;
      if (decision === 'rejete' && (!comment || comment.trim().length < 3)) {
        res.status(400).json({
          code: 'COMMENT_REQUIRED',
          error: 'Un motif explicite est obligatoire lors d’un rejet.',
        });
        return;
      }

      const nextStatus = decision === 'rejete' ? 'in_progress' : 'treated';
      const nextResolved =
        decision === 'rejete' ? null : row.resolved_at || formatTodayFr();

      await db.run(
        `UPDATE anomalies
         SET status = $1, resolved_at = $2, validation_status = $3, validated_by = $4, validation_comment = $5, updated_at = now()
         WHERE id = $6`,
        [
          nextStatus,
          nextResolved,
          decision,
          req.authUser!.id,
          comment ?? null,
          row.id,
        ]
      );

      await recordAnomalyEvent(db, {
        anomalyId: row.id,
        userId: req.authUser!.id,
        event: decision === 'valide' ? 'validated' : 'rejected',
        fromValue: row.validation_status,
        toValue: decision,
        comment: comment ?? null,
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: decision === 'valide' ? 'VALIDATE_ANOMALY' : 'REJECT_ANOMALY',
        entity: 'anomaly',
        entityId: row.id,
        details: { decision, comment: comment ?? null },
        ip: getClientIp(req),
      });

      const updated = (await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1`,
        [row.id]
      ))!;
      const hydrated = await hydrateAnomalies(db, [updated]);

      const targetAgents = await resolveScopedRecipients(db, {
        userIds: [row.treated_by, row.assigned_to],
        excludeUserId: req.authUser!.id,
      });
      await createAndPushNotifications(db, telemetryHub, {
        userIds: targetAgents,
        kind: decision === 'valide' ? 'anomaly_validated' : 'anomaly_rejected',
        title:
          decision === 'valide'
            ? `Traitement validé · ${row.commune}`
            : `Traitement rejeté · ${row.commune}`,
        body:
          decision === 'valide'
            ? `${row.reference} validé par ${req.authUser!.fullName}.`
            : `${row.reference} rejeté : ${comment ?? 'Correction demandée.'}`,
        severity: decision === 'valide' ? 'success' : 'warning',
        entityType: 'anomaly',
        entityId: row.id,
        linkTab: 'scooter',
      });
      const validatedCaVisible = await isRowCaVisible(updated);
      telemetryHub?.broadcastAnomalyEvent('validated', {
        anomalyId: row.id,
        circonscription: row.circonscription,
        commune: row.commune,
        assignedTo: row.assigned_to,
        reportNature: updated.report_nature ?? 'signalement',
        isCaVisible: validatedCaVisible,
      });

      res.json({ anomaly: hydrated[0] });
    })
  );

  // Soft delete (admin only)
  router.delete(
    '/anomalies/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const existing = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      const deletedCaVisible = await isRowCaVisible(existing);
      await db.run(
        'UPDATE anomalies SET deleted_at = now(), updated_at = now() WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_ANOMALY',
        entity: 'anomaly',
        entityId: String(req.params.id),
        ip: getClientIp(req),
      });

      telemetryHub?.broadcastAnomalyEvent('deleted', {
        anomalyId: String(req.params.id),
        circonscription: existing.circonscription,
        commune: existing.commune,
        assignedTo: existing.assigned_to,
        reportNature: existing.report_nature ?? 'signalement',
        isCaVisible: deletedCaVisible,
      });

      res.json({ ok: true });
    })
  );

  // Dedicated treatment endpoint for responsable_ca:
  // ONLY allows untreated -> treated with mandatory photo APRÈS + optional comment.
  // Rejects ANY other field (403) and immediately validates (even when validationRequired is enabled).
  router.post(
    '/anomalies/:id/treat',
    requireAuth,
    requireRole('responsable_ca'),
    (req, res, next) => {
      upload.single('photo')(req, res, (err: unknown) => {
        if (!err) {
          next();
          return;
        }
        const code = (err as { code?: string })?.code;
        if (code === 'LIMIT_UNEXPECTED_FILE') {
          res.status(403).json({
            code: 'DISALLOWED_FIELD',
            error: 'Seul le champ photo (APRÈS) est autorisé.',
          });
          return;
        }
        if (code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({
            code: 'PHOTO_TOO_LARGE',
            error: 'Photo trop volumineuse.',
          });
          return;
        }
        res.status(400).json({
          code: 'UPLOAD_ERROR',
          error: 'Erreur lors de la réception de la photo.',
        });
      });
    },
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const scope = req.authScope!;

      if (!(await hasCaPermission(db, user, 'canTreat'))) {
        res.status(403).json({
          code: 'FEATURE_DISABLED',
          error:
            'Le traitement des signalements est désactivé pour cette circonscription.',
        });
        return;
      }

      const bodyObj =
        req.body && typeof req.body === 'object' && !Array.isArray(req.body)
          ? (req.body as Record<string, unknown>)
          : {};
      const disallowedKeys = Object.keys(bodyObj).filter((k) => k !== 'comment');
      if (disallowedKeys.length > 0) {
        res.status(403).json({
          code: 'DISALLOWED_FIELD',
          error: `Champs non autorisés : ${disallowedKeys.join(', ')}. Seuls la photo APRÈS et le commentaire sont acceptés.`,
        });
        return;
      }

      const rawComment = bodyObj.comment;
      if (rawComment !== undefined && rawComment !== null && typeof rawComment !== 'string') {
        res.status(400).json({
          code: 'INVALID_COMMENT',
          error: 'Le commentaire doit être un texte.',
        });
        return;
      }
      const comment =
        typeof rawComment === 'string' && rawComment.trim().length > 0
          ? rawComment.trim().slice(0, 500)
          : null;

      const row = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [req.params.id]
      );

      if (!row || !(await isSingleAnomalyVisibleToCa(db, row, scope))) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Signalement introuvable.' });
        return;
      }

      if (row.status !== 'untreated' && row.status !== 'in_progress') {
        res.status(409).json({
          code: 'INVALID_STATUS_TRANSITION',
          error:
            'Ce signalement est déjà traité et ne peut pas être traité à nouveau.',
        });
        return;
      }

      if (!req.file) {
        res.status(400).json({
          code: 'AFTER_PHOTO_REQUIRED',
          error:
            'La photo APRÈS traitement est obligatoire pour clôturer ce signalement.',
        });
        return;
      }

      const settings = await getAppSettings(db);
      const maxBytes = Math.max(1, settings.maxPhotoMb) * 1024 * 1024;
      if (req.file.size > maxBytes) {
        res.status(413).json({
          code: 'PHOTO_TOO_LARGE',
          error: `Photo trop volumineuse (max ${settings.maxPhotoMb} Mo).`,
        });
        return;
      }

      const cfg = getServerConfig();
      let stored: Awaited<ReturnType<typeof processAndSavePhoto>>;
      try {
        stored = await processAndSavePhoto(req.file.buffer, cfg.uploadDir);
      } catch (err) {
        res.status(400).json({
          code: 'INVALID_IMAGE',
          error:
            err instanceof Error
              ? err.message
              : 'Impossible de traiter la photo APRÈS envoyée.',
        });
        return;
      }

      const resolvedAt = formatTodayFr();
      let photoId = 0;

      await db.transaction(async (tx) => {
        const insertedPhoto = await tx.get<{ id: number }>(
          `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, taken_at, exif_lat, exif_lng, uploaded_by)
           VALUES ($1, 'apres', $2, $3, $4, $5, $6, $7, $8)
           RETURNING id`,
          [
            row.id,
            stored.relativeFilePath,
            stored.mime,
            stored.size,
            stored.takenAt,
            stored.exifLat,
            stored.exifLng,
            user.id,
          ]
        );
        photoId = insertedPhoto!.id;

        // Immediately validated regardless of global validationRequired setting
        await tx.run(
          `UPDATE anomalies
           SET status = 'treated',
               resolved_at = $1,
               treated_by = $2,
               validation_status = 'valide',
               validated_by = $2,
               validation_comment = $3,
               updated_at = now()
           WHERE id = $4`,
          [resolvedAt, user.id, comment, row.id]
        );

        await recordAnomalyEvent(tx, {
          anomalyId: row.id,
          userId: user.id,
          event: 'photo_apres_added',
          toValue: String(photoId),
        });
        await recordAnomalyEvent(tx, {
          anomalyId: row.id,
          userId: user.id,
          event: 'status_changed',
          fromValue: row.status,
          toValue: 'treated',
          comment,
        });
      });

      await writeAuditLog(db, {
        userId: user.id,
        action: 'CA_ANOMALY_TREATED',
        entity: 'anomaly',
        entityId: row.id,
        details: {
          reference: row.reference,
          circonscription: row.circonscription,
          commune: row.commune,
          photoId,
          hasComment: Boolean(comment),
        },
        ip: getClientIp(req),
      });

      const updated = (await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1`,
        [row.id]
      ))!;
      const hydrated = await hydrateAnomalies(db, [updated]);

      const recipients = await resolveScopedRecipients(db, {
        circonscription: row.circonscription,
        commune: row.commune,
        includeAdmins: true,
        includeResponsableGeneral: true,
        includeChefs: true,
        includeScooters: true,
        userIds: row.assigned_to ? [row.assigned_to] : [],
        excludeUserId: user.id,
      });
      await createAndPushNotifications(db, telemetryHub, {
        userIds: recipients,
        kind: 'anomaly_treated',
        title: `Signalement traité par CA · ${row.commune}`,
        body: `${row.epic} — clôturé avec photo APRÈS par ${user.fullName}.`,
        severity: 'success',
        entityType: 'anomaly',
        entityId: row.id,
        linkTab: 'registry',
      });

      telemetryHub?.broadcastAnomalyEvent('status', {
        anomalyId: row.id,
        circonscription: row.circonscription,
        commune: row.commune,
        assignedTo: row.assigned_to,
        reportNature: 'signalement',
        isCaVisible: true,
      });

      res.json({ anomaly: hydrated[0] });
    })
  );

  // Chronological timeline events
  router.get(
    '/anomalies/:id/events',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const row = await db.get<{
        id: string;
        circonscription: string;
        commune: string;
        report_nature: string | null;
        photo_before_legacy: string | null;
        lat: number | null;
        lng: number | null;
        deleted_at: Date | string | null;
      }>(
        `SELECT id, circonscription, commune, report_nature, photo_before_legacy, lat, lng, deleted_at
         FROM anomalies WHERE id = $1 AND deleted_at IS NULL`,
        [req.params.id]
      );

      const eventsVisible =
        row &&
        (req.authUser!.role === 'responsable_ca'
          ? await isSingleAnomalyVisibleToCa(db, row, req.authScope!)
          : isLocationInScope(row.circonscription, row.commune, req.authScope!));

      if (!row || !eventsVisible) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Anomalie introuvable.' });
        return;
      }

      const events = await db.all<{
        id: number;
        anomaly_id: string;
        user_id: number | null;
        user_name: string | null;
        user_role: string | null;
        event: string;
        from_value: string | null;
        to_value: string | null;
        comment: string | null;
        created_at: Date | string;
      }>(
        `SELECT e.id, e.anomaly_id, e.user_id, u.full_name AS user_name, u.role AS user_role,
                e.event, e.from_value, e.to_value, e.comment, e.created_at
         FROM anomaly_events e
         LEFT JOIN users u ON u.id = e.user_id
         WHERE e.anomaly_id = $1
         ORDER BY e.created_at ASC, e.id ASC`,
        [req.params.id]
      );

      res.json({
        events: events.map((ev) => ({
          id: ev.id,
          anomalyId: ev.anomaly_id,
          userId: ev.user_id,
          userName: ev.user_name,
          userRole: ev.user_role,
          event: ev.event,
          fromValue: ev.from_value,
          toValue: ev.to_value,
          comment: ev.comment,
          createdAt: toIso(ev.created_at),
        })),
      });
    })
  );

  // Server-side scoped stats & supervision KPIs
  router.get(
    '/stats/summary',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const scope = req.authScope!;
      const rawWeek = typeof req.query.week === 'string' ? req.query.week.trim() : '';
      const week = isValidWeekId(rawWeek) ? rawWeek : getCurrentWeekId();
      const rawPeriod = typeof req.query.period === 'string' ? req.query.period.trim() : 'all';
      const period: 'week' | 'all' = rawPeriod === 'week' ? 'week' : 'all';

      const sw = scopeWhere(scope);
      const rows = await db.all<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.deleted_at IS NULL${sw.sql}`,
        sw.params
      );

      const settings = await getAppSettings(db);
      const interceptionEnabled = isInterceptionModuleEnabled(settings);
      const scopedRows = await filterRowsForUserRole(
        db,
        req.authUser!,
        scope,
        rows,
        {
          hideScooterInterceptions:
            interceptionEnabled && isScooterInterceptionHidden(settings),
        }
      );
      const rawHydrated = await hydrateAnomalies(db, scopedRows);
      const hydrated = shouldHideInterceptionForRole(req.authUser!.role, settings)
        ? rawHydrated.map((r) => projectAnomalyForRole(r, req.authUser!.role, settings))
        : rawHydrated;
      const weeklyReport = computeWeeklyReport(hydrated, week);

      const now = Date.now();
      const isOverdueAnomaly = (a: (typeof hydrated)[number]): boolean => {
        if (a.status === 'treated') return false;
        const iso = parseFrDateToIso(a.reportedAt);
        if (!iso) return false;
        const ageDays = Math.floor((now - Date.parse(`${iso}T00:00:00Z`)) / 86400000);
        const limit =
          a.priority === 'critique'
            ? settings.overdueDaysCritique
            : a.priority === 'haute'
            ? settings.overdueDaysHaute
            : settings.overdueDaysNormale;
        return ageDays > limit;
      };

      const overdue = hydrated.filter(isOverdueAnomaly);

      const pendingValidations =
        req.authUser!.role === 'responsable_ca'
          ? []
          : hydrated.filter((a) => a.validationStatus === 'en_attente');

      const scooterUsers =
        req.authUser!.role === 'responsable_ca'
          ? []
          : await db.all<{
              id: number;
              username: string;
              full_name: string;
              section_id: number | null;
              section_name: string | null;
              active: number;
            }>(
              `SELECT u.id, u.username, u.full_name, u.section_id, s.name AS section_name, u.active
               FROM users u
               LEFT JOIN sections s ON s.id = u.section_id
               WHERE u.role = 'scooter'`
            );

      const visibleScooters =
        req.authUser!.role === 'responsable_ca'
          ? []
          : req.authUser!.role === 'admin' ||
              req.authUser!.role === 'responsable_general' ||
              req.authUser!.role === 'intercepteur_reseaux'
            ? scooterUsers
            : scooterUsers.filter((s) => scope.sectionScooterIds.has(s.id));

      const activeAssignmentsRows = await db.all<{
        user_id: number;
        commune: string;
      }>(
        `SELECT user_id, commune FROM assignments WHERE active_to IS NULL ORDER BY is_primary DESC, commune ASC`
      );
      const communesByUser = new Map<number, string[]>();
      for (const row of activeAssignmentsRows) {
        const list = communesByUser.get(row.user_id) || [];
        list.push(row.commune);
        communesByUser.set(row.user_id, list);
      }

      const leaderboardPool =
        period === 'week'
          ? hydrated.filter((a) => a.week === week)
          : hydrated;

      const weekPool = hydrated.filter((a) => a.week === week);

      const rawMetrics = visibleScooters.map((sc) => {
        const assigned = leaderboardPool.filter(
          (a) => a.assignedTo === sc.id || a.treatedBy === sc.id
        );
        const treatedList = assigned.filter((a) => a.status === 'treated');
        const inProgressCount = assigned.filter(
          (a) => a.status === 'in_progress'
        ).length;
        const openCount = assigned.filter((a) => a.status !== 'treated').length;
        const overdueForScooter = assigned.filter(isOverdueAnomaly).length;
        const rejectedCount = assigned.filter(
          (a) => a.validationStatus === 'rejete'
        ).length;
        const criticalTreatedCount = treatedList.filter(
          (a) => a.priority === 'critique' || a.priority === 'haute'
        ).length;

        let delaySum = 0;
        let delayCount = 0;
        let onTimeCount = 0;
        for (const a of treatedList) {
          const repIso = parseFrDateToIso(a.reportedAt);
          const resIso = parseFrDateToIso(a.resolvedAt);
          if (repIso && resIso) {
            const d = Math.max(
              0,
              Math.round((Date.parse(resIso) - Date.parse(repIso)) / 86400000)
            );
            delaySum += d;
            delayCount++;
            const limit =
              a.priority === 'critique'
                ? settings.overdueDaysCritique
                : a.priority === 'haute'
                ? settings.overdueDaysHaute
                : settings.overdueDaysNormale;
            if (d <= limit) onTimeCount++;
          }
        }

        const withAfterAndGpsCount = treatedList.filter(
          (a) =>
            Boolean(a.coordinates) &&
            Boolean(a.photoAfter || (a.photosApres && a.photosApres.length > 0))
        ).length;
        const withGpsAssignedCount = assigned.filter((a) =>
          Boolean(a.coordinates)
        ).length;

        const resolutionRate =
          assigned.length > 0
            ? Number(((treatedList.length / assigned.length) * 100).toFixed(1))
            : 0;

        const onTimeRate =
          delayCount > 0
            ? Number(((onTimeCount / delayCount) * 100).toFixed(1))
            : treatedList.length > 0
            ? 100
            : 0;

        const evidenceRate =
          treatedList.length > 0
            ? Number(
                ((withAfterAndGpsCount / treatedList.length) * 100).toFixed(1)
              )
            : assigned.length > 0
            ? Number(
                ((withGpsAssignedCount / assigned.length) * 100).toFixed(1)
              )
            : 0;

        const rejectionRate =
          treatedList.length + rejectedCount > 0
            ? Number(
                (
                  (rejectedCount / (treatedList.length + rejectedCount)) *
                  100
                ).toFixed(1)
              )
            : 0;

        const avgDelayDays =
          delayCount > 0 ? Number((delaySum / delayCount).toFixed(1)) : null;

        const weekTreatedCount = weekPool.filter(
          (a) =>
            (a.assignedTo === sc.id || a.treatedBy === sc.id) &&
            a.status === 'treated'
        ).length;

        return {
          userId: sc.id,
          username: sc.username,
          fullName: sc.full_name,
          sectionId: sc.section_id,
          sectionName: sc.section_name ?? null,
          active: sc.active === 1,
          assignedCommunes: communesByUser.get(sc.id) || [],
          assignedCount: assigned.length,
          treatedCount: treatedList.length,
          inProgressCount,
          openCount,
          overdueCount: overdueForScooter,
          criticalTreatedCount,
          weekTreatedCount,
          avgDelayDays,
          resolutionRate,
          onTimeRate,
          evidenceRate,
          rejectionRate,
        };
      });

      const maxTreated = Math.max(
        1,
        ...rawMetrics.map((m) => m.treatedCount)
      );

      const scored = rawMetrics.map((m) => {
        const hasActivity = m.assignedCount > 0 || m.treatedCount > 0;
        if (!hasActivity) {
          return {
            ...m,
            hasActivity: false,
            score: 0,
            scoreBreakdown: {
              resolutionPts: 0,
              slaPts: 0,
              evidencePts: 0,
              qualityPts: 0,
              volumePts: 0,
            },
          };
        }

        const resolutionPts = Number(
          ((m.resolutionRate / 100) * 35).toFixed(1)
        );
        const rawSla = (m.onTimeRate / 100) * 25;
        const overduePenalty = Math.min(10, m.overdueCount * 2.5);
        const slaPts = Number(Math.max(0, rawSla - overduePenalty).toFixed(1));
        const evidencePts = Number(((m.evidenceRate / 100) * 20).toFixed(1));
        const qualityPts = Number(
          Math.max(0, 10 - m.rejectionRate / 10).toFixed(1)
        );
        const volumePts = Number(
          ((m.treatedCount / maxTreated) * 10).toFixed(1)
        );

        const totalScore = Math.min(
          100,
          Math.max(
            0,
            Math.round(
              resolutionPts + slaPts + evidencePts + qualityPts + volumePts
            )
          )
        );

        return {
          ...m,
          hasActivity: true,
          score: totalScore,
          scoreBreakdown: {
            resolutionPts,
            slaPts,
            evidencePts,
            qualityPts,
            volumePts,
          },
        };
      });

      scored.sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        if (a.hasActivity !== b.hasActivity) return a.hasActivity ? -1 : 1;
        if (b.score !== a.score) return b.score - a.score;
        if (b.treatedCount !== a.treatedCount)
          return b.treatedCount - a.treatedCount;
        const da = a.avgDelayDays ?? Number.POSITIVE_INFINITY;
        const db = b.avgDelayDays ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
        if (a.overdueCount !== b.overdueCount)
          return a.overdueCount - b.overdueCount;
        return a.fullName.localeCompare(b.fullName, 'fr');
      });

      const scooterLeaderboard = scored.map((item, idx) => ({
        rank: idx + 1,
        ...item,
      }));

      res.json({
        period,
        week,
        weeklyReport,
        overdueCount: overdue.length,
        overdueIds: overdue.map((a) => a.id),
        pendingValidationCount: pendingValidations.length,
        scooterLeaderboard,
      });
    })
  );

  // ── Admin: Duplicate detection & lossless merge ──
  const normalizeLocText = (txt: string | undefined | null): string =>
    (txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const LOCATION_STOP_WORDS = new Set([
    'rue',
    'avenue',
    'boulevard',
    'cite',
    'quartier',
    'route',
    'pres',
    'face',
    'alger',
    'commune',
    'wilaya',
    'de',
    'du',
    'des',
    'la',
    'le',
    'les',
    'el',
    'et',
    'a',
    'au',
  ]);

  interface PreparedLocation {
    text: string;
    tokens: Set<string>;
  }

  const prepareLocation = (loc: string | undefined | null): PreparedLocation => {
    const text = normalizeLocText(loc);
    return {
      text,
      tokens: new Set(
        text.split(' ').filter((w) => w.length >= 3 && !LOCATION_STOP_WORDS.has(w))
      ),
    };
  };

  const areLocationsSimilar = (pa: PreparedLocation, pb: PreparedLocation): boolean => {
    const a = pa.text;
    const b = pb.text;
    if (!a || !b || a.length < 4 || b.length < 4) return false;
    if (a === b) return true;
    if (a.length >= 8 && b.length >= 8 && (a.includes(b) || b.includes(a))) {
      return true;
    }
    const tokA = pa.tokens;
    const tokB = pb.tokens;
    if (tokA.size === 0 || tokB.size === 0) return false;
    let intersection = 0;
    for (const w of tokA) {
      if (tokB.has(w)) intersection++;
    }
    const union = tokA.size + tokB.size - intersection;
    return union > 0 && intersection >= 2 && intersection / union >= 0.65;
  };

  const getAnomalyDayMs = (a: AnomalyRecord): number => {
    const iso = parseFrDateToIso(a.reportedAt);
    if (iso) {
      const ms = Date.parse(iso);
      if (Number.isFinite(ms)) return ms;
    }
    if (a.updatedAt) {
      const ms = Date.parse(a.updatedAt);
      if (Number.isFinite(ms)) return ms;
    }
    return Date.now();
  };

  router.get(
    '/admin/anomalies/duplicates',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const rawRadius = Number(req.query.radiusMeters);
      const radiusMeters = Number.isFinite(rawRadius)
        ? Math.max(25, Math.min(500, Math.round(rawRadius)))
        : 100;
      const rawDays = Number(req.query.daysWindow);
      const daysWindow = Number.isFinite(rawDays)
        ? Math.max(1, Math.min(90, Math.round(rawDays)))
        : 14;
      const includeTreated =
        req.query.includeTreated === '1' || req.query.includeTreated === 'true';

      const rows = await db.all<RawAnomalyRow>(
        `${ANOMALY_SELECT}
         WHERE a.deleted_at IS NULL${includeTreated ? '' : ` AND a.status <> 'treated'`}
         ORDER BY a.created_at DESC`
      );
      const candidates = await hydrateAnomalies(db, rows);

      // Group by normalized commune + type
      const buckets = new Map<string, AnomalyRecord[]>();
      for (const item of candidates) {
        const key = `${item.commune.trim().toLowerCase()}::${item.type}`;
        const list = buckets.get(key) ?? [];
        list.push(item);
        buckets.set(key, list);
      }

      const maxDiffMs = daysWindow * 86_400_000;
      const clusters: Array<{
        clusterId: string;
        commune: string;
        circonscription: CirconscriptionId;
        type: AnomalyRecord['type'];
        maxDistanceMeters: number | null;
        daySpan: number;
        matchReason: 'gps_proximity' | 'location_similarity';
        suggestedPrimaryId: string;
        items: AnomalyRecord[];
      }> = [];

      let clusterCounter = 1;

      for (const bucket of buckets.values()) {
        if (bucket.length < 2) continue;
        const group = bucket
          .map((item) => ({
            item,
            ms: getAnomalyDayMs(item),
            loc: prepareLocation(item.location),
          }))
          .sort((x, y) => x.ms - y.ms);
        const dayMs = group.map((g) => g.ms);
        const n = group.length;
        const parent = Array.from({ length: n }, (_, idx) => idx);
        const find = (x: number): number => {
          while (parent[x] !== x) {
            parent[x] = parent[parent[x]];
            x = parent[x];
          }
          return x;
        };
        const union = (a: number, b: number) => {
          const ra = find(a);
          const rb = find(b);
          if (ra !== rb) parent[rb] = ra;
        };

        const pairDist = new Map<string, number>();
        const pairReason = new Map<string, 'gps_proximity' | 'location_similarity'>();

        for (let i = 0; i < n; i++) {
          const a = group[i].item;
          for (let j = i + 1; j < n; j++) {
            if (dayMs[j] - dayMs[i] > maxDiffMs) break;
            const b = group[j].item;

            if (a.coordinates && b.coordinates) {
              const dist = haversineMeters(
                a.coordinates.lat,
                a.coordinates.lng,
                b.coordinates.lat,
                b.coordinates.lng
              );
              if (dist <= radiusMeters) {
                union(i, j);
                const pk = `${i}:${j}`;
                pairDist.set(pk, Math.round(dist));
                pairReason.set(pk, 'gps_proximity');
              }
            } else if (areLocationsSimilar(group[i].loc, group[j].loc)) {
              union(i, j);
              pairReason.set(`${i}:${j}`, 'location_similarity');
            }
          }
        }

        const components = new Map<number, number[]>();
        for (let i = 0; i < n; i++) {
          const root = find(i);
          const comp = components.get(root) ?? [];
          comp.push(i);
          components.set(root, comp);
        }

        for (const indices of components.values()) {
          if (indices.length < 2) continue;

          let maxDist: number | null = null;
          let hasGpsReason = false;
          let minDayMs = Number.POSITIVE_INFINITY;
          let maxDayMs = Number.NEGATIVE_INFINITY;

          for (let x = 0; x < indices.length; x++) {
            const idxA = indices[x];
            const ms = dayMs[idxA];
            if (ms < minDayMs) minDayMs = ms;
            if (ms > maxDayMs) maxDayMs = ms;
            for (let y = x + 1; y < indices.length; y++) {
              const idxB = indices[y];
              const lo = Math.min(idxA, idxB);
              const hi = Math.max(idxA, idxB);
              const d = pairDist.get(`${lo}:${hi}`);
              if (d !== undefined) {
                hasGpsReason = true;
                maxDist = maxDist === null ? d : Math.max(maxDist, d);
              }
              if (pairReason.get(`${lo}:${hi}`) === 'gps_proximity') {
                hasGpsReason = true;
              }
            }
          }

          const items = indices.map((i) => group[i].item);
          // Score items to suggest best primary record to keep
          const scorePrimary = (item: AnomalyRecord): number => {
            let s = 0;
            if (item.validationStatus === 'valide') s += 1000;
            if (item.status === 'treated') s += 500;
            else if (item.status === 'in_progress') s += 200;
            if (item.coordinates) s += 80;
            const photoCount =
              (item.photosAvant?.length ?? 0) +
              (item.photosApres?.length ?? 0) +
              (item.photoBefore ? 1 : 0) +
              (item.photoAfter ? 1 : 0);
            s += photoCount * 20;
            if (item.sourceUrl) s += 15;
            if (item.priority === 'critique') s += 10;
            return s;
          };

          const sorted = [...items].sort((a, b) => {
            const diff = scorePrimary(b) - scorePrimary(a);
            if (diff !== 0) return diff;
            return getAnomalyDayMs(a) - getAnomalyDayMs(b);
          });

          const daySpan = Math.max(
            0,
            Math.round((maxDayMs - minDayMs) / 86_400_000)
          );

          clusters.push({
            clusterId: `dup-${clusterCounter++}-${sorted[0].id}`,
            commune: sorted[0].commune,
            circonscription: sorted[0].circonscription,
            type: sorted[0].type,
            maxDistanceMeters: maxDist,
            daySpan,
            matchReason: hasGpsReason ? 'gps_proximity' : 'location_similarity',
            suggestedPrimaryId: sorted[0].id,
            items: sorted,
          });
        }
      }

      clusters.sort((a, b) => {
        if (b.items.length !== a.items.length) {
          return b.items.length - a.items.length;
        }
        const da = a.maxDistanceMeters ?? 9999;
        const db = b.maxDistanceMeters ?? 9999;
        return da - db;
      });

      res.json({
        clusters,
        scannedCount: candidates.length,
        radiusMeters,
        daysWindow,
      });
    })
  );

  const mergeDuplicatesSchema = z.object({
    primaryId: z.string().trim().min(1).max(120),
    duplicateIds: z.array(z.string().trim().min(1).max(120)).min(1).max(25),
  });

  router.post(
    '/admin/anomalies/merge',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = mergeDuplicatesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error:
            parsed.error.issues[0]?.message ||
            'Sélection de signalements à fusionner invalide.',
        });
        return;
      }

      const { primaryId } = parsed.data;
      const duplicateIds = Array.from(
        new Set(parsed.data.duplicateIds.filter((id) => id !== primaryId))
      );
      if (duplicateIds.length === 0) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Aucun doublon distinct sélectionné pour la fusion.',
        });
        return;
      }

      const primaryRow = await db.get<RawAnomalyRow>(
        'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
        [primaryId]
      );
      if (!primaryRow) {
        res.status(404).json({
          code: 'NOT_FOUND',
          error: 'Le signalement principal est introuvable.',
        });
        return;
      }

      const dupRows: RawAnomalyRow[] = [];
      for (const dupId of duplicateIds) {
        const dup = await db.get<RawAnomalyRow>(
          'SELECT * FROM anomalies WHERE id = $1 AND deleted_at IS NULL',
          [dupId]
        );
        if (!dup) {
          res.status(404).json({
            code: 'NOT_FOUND',
            error: `Doublon introuvable ou déjà supprimé (${dupId}).`,
          });
          return;
        }
        dupRows.push(dup);
      }

      const priorityRank: Record<string, number> = {
        critique: 3,
        haute: 2,
        normale: 1,
      };
      const allRows = [primaryRow, ...dupRows];

      let bestPriority = primaryRow.priority || 'normale';
      for (const r of allRows) {
        const p = r.priority || 'normale';
        if ((priorityRank[p] ?? 0) > (priorityRank[bestPriority] ?? 0)) {
          bestPriority = p;
        }
      }

      let mergedLat = primaryRow.lat;
      let mergedLng = primaryRow.lng;
      let mergedPlaceId = primaryRow.place_id;
      for (const r of dupRows) {
        if ((mergedLat === null || mergedLng === null) && r.lat !== null && r.lng !== null) {
          mergedLat = r.lat;
          mergedLng = r.lng;
          mergedPlaceId = mergedPlaceId ?? r.place_id;
          break;
        }
      }

      let mergedLegacyBefore = primaryRow.photo_before_legacy;
      let mergedLegacyAfter = primaryRow.photo_after_legacy;
      for (const r of dupRows) {
        if (!mergedLegacyBefore && r.photo_before_legacy) {
          mergedLegacyBefore = r.photo_before_legacy;
        }
        if (!mergedLegacyAfter && r.photo_after_legacy) {
          mergedLegacyAfter = r.photo_after_legacy;
        }
      }

      // Preserve social metadata and collect all unique social URLs
      const hasSocial = allRows.some(
        (r) => r.origin === 'reseaux_sociaux' || Boolean(r.source_url || r.source_page_id)
      );
      const mergedOrigin = hasSocial ? 'reseaux_sociaux' : primaryRow.origin;
      let mergedSourcePageId = primaryRow.source_page_id;
      let mergedSourcePlatform = primaryRow.source_platform;
      let mergedSourceUrl = primaryRow.source_url;
      const extraSocialUrls: string[] = [];

      for (const r of dupRows) {
        if (!mergedSourcePageId && r.source_page_id) mergedSourcePageId = r.source_page_id;
        if (!mergedSourcePlatform && r.source_platform) mergedSourcePlatform = r.source_platform;
        if (!mergedSourceUrl && r.source_url) {
          mergedSourceUrl = r.source_url;
        } else if (
          r.source_url &&
          r.source_url !== mergedSourceUrl &&
          !extraSocialUrls.includes(r.source_url)
        ) {
          extraSocialUrls.push(r.source_url);
        }
      }

      // Merge distinct notes + extra social links losslessly
      const noteParts: string[] = [];
      if (primaryRow.notes?.trim()) noteParts.push(primaryRow.notes.trim());
      for (const r of dupRows) {
        const candidate = r.notes?.trim();
        if (candidate && !noteParts.some((n) => n.includes(candidate))) {
          noteParts.push(`[Fusion ${r.reference}] ${candidate}`);
        }
      }
      if (extraSocialUrls.length > 0) {
        noteParts.push(
          `[Liens sociaux fusionnés] ${extraSocialUrls.join(' | ')}`
        );
      }
      const mergedNotes = noteParts.join('\n').slice(0, 1000);

      // Keep treated metadata if primary wasn't treated yet
      let mergedStatus = primaryRow.status;
      let mergedResolvedAt = primaryRow.resolved_at;
      let mergedTreatedBy = primaryRow.treated_by;
      let mergedValidationStatus = primaryRow.validation_status;
      let mergedValidatedBy = primaryRow.validated_by;
      if (mergedStatus !== 'treated') {
        const treatedDonor =
          dupRows.find((r) => r.status === 'treated' && r.validation_status === 'valide') ??
          dupRows.find((r) => r.status === 'treated');
        if (treatedDonor) {
          mergedStatus = treatedDonor.status;
          mergedResolvedAt = treatedDonor.resolved_at;
          mergedTreatedBy = treatedDonor.treated_by;
          mergedValidationStatus = treatedDonor.validation_status;
          mergedValidatedBy = treatedDonor.validated_by;
        }
      }

      const mergedRefs = dupRows.map((d) => d.reference);

      await db.transaction(async (tx) => {
        for (const dup of dupRows) {
          await tx.run(
            'UPDATE photos SET anomaly_id = $1 WHERE anomaly_id = $2',
            [primaryId, dup.id]
          );
          await tx.run(
            'UPDATE anomaly_events SET anomaly_id = $1 WHERE anomaly_id = $2',
            [primaryId, dup.id]
          );
          await tx.run(
            'UPDATE anomalies SET deleted_at = now(), updated_at = now() WHERE id = $1',
            [dup.id]
          );
        }

        await tx.run(
          `UPDATE anomalies
           SET priority = $1,
               lat = $2,
               lng = $3,
               place_id = $4,
               origin = $5,
               source_page_id = $6,
               source_platform = $7,
               source_url = $8,
               photo_before_legacy = $9,
               photo_after_legacy = $10,
               notes = $11,
               status = $12,
               resolved_at = $13,
               treated_by = $14,
               validation_status = $15,
               validated_by = $16,
               updated_at = now()
           WHERE id = $17`,
          [
            bestPriority,
            mergedLat,
            mergedLng,
            mergedPlaceId,
            mergedOrigin,
            mergedSourcePageId,
            mergedSourcePlatform,
            mergedSourceUrl,
            mergedLegacyBefore,
            mergedLegacyAfter,
            mergedNotes,
            mergedStatus,
            mergedResolvedAt,
            mergedTreatedBy,
            mergedValidationStatus,
            mergedValidatedBy,
            primaryId,
          ]
        );

        await recordAnomalyEvent(tx, {
          anomalyId: primaryId,
          userId: req.authUser!.id,
          event: 'MERGED_DUPLICATES',
          fromValue: mergedRefs.join(', '),
          toValue: primaryRow.reference,
          comment: `Fusion de ${dupRows.length} doublon(s) (${mergedRefs.join(', ')}) sans perte de photos ni liens sociaux.`,
        });
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'ANOMALIES_MERGED',
        entity: 'anomaly',
        entityId: primaryId,
        details: {
          primaryReference: primaryRow.reference,
          mergedIds: duplicateIds,
          mergedReferences: mergedRefs,
        },
        ip: getClientIp(req),
      });

      const updatedRow = (await db.get<RawAnomalyRow>(
        `${ANOMALY_SELECT} WHERE a.id = $1`,
        [primaryId]
      ))!;
      const [hydrated] = await hydrateAnomalies(db, [updatedRow]);

      res.json({
        ok: true,
        mergedCount: dupRows.length,
        anomaly: hydrated,
      });
    })
  );

  return router;
}
