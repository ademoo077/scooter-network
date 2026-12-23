import { Router } from 'express';
import { z } from 'zod';
import { writeAuditLog } from '../audit';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  requireRole,
} from '../auth';
import {
  getCaDefaultPermissions,
  getCaPermissionOverrides,
  isAnomalyVisibleToCa,
  isValidCirconscriptionId,
  loadAvantPhotoAnomalyIds,
  resolveEffectiveCaPermissions,
} from '../caScope';
import {
  asyncHandler,
  getAppSettings,
  saveAppSettings,
  type QueryableDb,
} from '../db';
import { CIRCONSCRIPTIONS } from '../referentiel';
import type { EffectiveScope } from '../scope';
import type {
  CaPermissionOverrides,
  CaPermissions,
  CirconscriptionId,
} from '../../src/types/anomaly';

const globalPermissionsPatchSchema = z.object({
  canTreat: z.boolean().optional(),
  canRegistry: z.boolean().optional(),
  canExport: z.boolean().optional(),
  canBulkExport: z.boolean().optional(),
  canPrintPdf: z.boolean().optional(),
  canSynthesis: z.boolean().optional(),
  canAiSynthesis: z.boolean().optional(),
  canCustomizeSynthesis: z.boolean().optional(),
  canSocialPages: z.boolean().optional(),
  canMap: z.boolean().optional(),
  canViewHistory: z.boolean().optional(),
});

const perCaPermissionsPatchSchema = z.object({
  canTreat: z.boolean().nullable().optional(),
  canRegistry: z.boolean().nullable().optional(),
  canExport: z.boolean().nullable().optional(),
  canBulkExport: z.boolean().nullable().optional(),
  canPrintPdf: z.boolean().nullable().optional(),
  canSynthesis: z.boolean().nullable().optional(),
  canAiSynthesis: z.boolean().nullable().optional(),
  canCustomizeSynthesis: z.boolean().nullable().optional(),
  canSocialPages: z.boolean().nullable().optional(),
  canMap: z.boolean().nullable().optional(),
  canViewHistory: z.boolean().nullable().optional(),
});

interface AnomalyLiteRow {
  id: string;
  circonscription: string;
  commune: string;
  status: string;
  report_nature?: string | null;
  photo_before?: string | null;
  photo_before_legacy?: string | null;
  lat?: number | null;
  lng?: number | null;
  deleted_at?: Date | string | null;
}

interface CaUserRow {
  id: number;
  username: string;
  full_name: string;
  phone: string | null;
  circonscription_id: string | null;
  active: boolean | number;
  must_change_password: boolean | number;
  created_at: Date | string | null;
  updated_at: Date | string | null;
}

interface AuditRow {
  id: number;
  user_id: number | null;
  action: string;
  entity: string;
  entity_id: string | null;
  details_json: string | null;
  created_at: Date | string;
}

export function createAdminCaRouter(db: QueryableDb): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  // Entire router is strictly admin-only
  router.use(requireAuth, requireRole('admin'));

  router.get(
    '/overview',
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      const [globalDefaults, caUsers, allAnomalies, auditRows] =
        await Promise.all([
          getCaDefaultPermissions(db),
          db.all<CaUserRow>(
            `SELECT id, username, full_name, phone, circonscription_id, active, must_change_password, created_at, updated_at
             FROM users
             WHERE role = 'responsable_ca'
             ORDER BY created_at DESC`
          ),
          db.all<AnomalyLiteRow>(
            `SELECT id, circonscription, commune, status, report_nature, photo_before, photo_before_legacy, lat, lng, deleted_at
             FROM anomalies
             WHERE deleted_at IS NULL`
          ),
          db.all<AuditRow>(
            `SELECT id, user_id, action, entity, entity_id, details_json, created_at
             FROM audit_log
             ORDER BY created_at DESC
             LIMIT 250`
          ),
        ]);

      const avantIds = await loadAvantPhotoAnomalyIds(
        db,
        allAnomalies.map((a) => a.id)
      );

      // Map userId -> circonscriptionId for activity tracking
      const userIdToCa = new Map<number, CirconscriptionId>();
      for (const u of caUsers) {
        if (u.circonscription_id && isValidCirconscriptionId(u.circonscription_id)) {
          userIdToCa.set(u.id, u.circonscription_id);
        }
      }

      const lastActivityByCa = new Map<CirconscriptionId, string>();
      for (const log of auditRows) {
        let caId: CirconscriptionId | null = null;
        if (log.user_id && userIdToCa.has(log.user_id)) {
          caId = userIdToCa.get(log.user_id)!;
        } else if (
          log.entity === 'ca_permissions' &&
          log.entity_id &&
          isValidCirconscriptionId(log.entity_id)
        ) {
          caId = log.entity_id;
        }
        if (caId && !lastActivityByCa.has(caId)) {
          lastActivityByCa.set(
            caId,
            new Date(log.created_at).toISOString()
          );
        }
      }

      const rawItems = await Promise.all(
        CIRCONSCRIPTIONS.map(async (circ) => {
          const singleScope: EffectiveScope = {
            all: false,
            circonscriptions: new Set([circ.id]),
            communes: new Set(circ.communes),
            sectionScooterIds: new Set(),
          };
          const visible = allAnomalies.filter((a) =>
            isAnomalyVisibleToCa(a, singleScope, avantIds)
          );
          const total = visible.length;
          const treated = visible.filter((a) => a.status === 'treated').length;
          const inProgress = visible.filter(
            (a) => a.status === 'in_progress'
          ).length;
          const untreated = visible.filter(
            (a) => a.status === 'untreated'
          ).length;
          const rate = total > 0 ? Math.round((treated / total) * 1000) / 10 : 0;

          const matchingUsers = caUsers.filter(
            (u) => u.circonscription_id === circ.id
          );
          const activeRow =
            matchingUsers.find((u) => u.active === true || u.active === 1) ??
            null;
          const inactiveAccounts = matchingUsers.filter(
            (u) => !(u.active === true || u.active === 1)
          );

          const overrides = await getCaPermissionOverrides(db, circ.id);
          const effectivePermissions: CaPermissions =
            resolveEffectiveCaPermissions(globalDefaults, overrides);

          return {
            id: circ.id,
            label: circ.label,
            labelAr: circ.labelAr,
            communesCount: circ.communes.length,
            total,
            treated,
            inProgress,
            untreated,
            rate,
            activeAccount: activeRow
              ? {
                  id: activeRow.id,
                  username: activeRow.username,
                  fullName: activeRow.full_name,
                  phone: activeRow.phone ?? '',
                  active: true,
                  mustChangePassword:
                    activeRow.must_change_password === true ||
                    activeRow.must_change_password === 1,
                }
              : null,
            inactiveAccounts: inactiveAccounts.map((u) => ({
              id: u.id,
              username: u.username,
              fullName: u.full_name,
              active: false,
            })),
            overrides,
            effectivePermissions,
            lastActivityAt: lastActivityByCa.get(circ.id) ?? null,
          };
        })
      );

      // Compute ranking sorted by treatment rate DESC, then treated count DESC, then total DESC
      const rankedIds = [...rawItems]
        .sort(
          (a, b) =>
            b.rate - a.rate || b.treated - a.treated || b.total - a.total
        )
        .map((it) => it.id);

      const items = rawItems.map((it) => ({
        ...it,
        rank: rankedIds.indexOf(it.id) + 1,
      }));

      const ranking = [...items].sort((a, b) => a.rank - b.rank);

      res.json({
        globalDefaults,
        items,
        ranking,
      });
    })
  );

  router.get(
    '/permissions',
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      const globalDefaults = await getCaDefaultPermissions(db);
      const overridesByCa: Record<string, CaPermissionOverrides> = {};
      for (const circ of CIRCONSCRIPTIONS) {
        overridesByCa[circ.id] = await getCaPermissionOverrides(db, circ.id);
      }
      res.json({ globalDefaults, overridesByCa });
    })
  );

  router.patch(
    '/permissions',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = globalPermissionsPatchSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Paramètres de permissions globales invalides.',
        });
        return;
      }

      const currentSettings = await getAppSettings(db);
      const currentDefaults = await getCaDefaultPermissions(db);
      const nextDefaults: CaPermissions = {
        ...currentDefaults,
        ...parsed.data,
      };
      await saveAppSettings(db, {
        ...currentSettings,
        caDefaultPermissions: nextDefaults,
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CA_GLOBAL_PERMISSIONS_UPDATED',
        entity: 'ca_permissions',
        entityId: 'global',
        details: nextDefaults as unknown as Record<string, unknown>,
        ip: getClientIp(req),
      });

      res.json({ globalDefaults: nextDefaults });
    })
  );

  router.patch(
    '/:circonscriptionId/permissions',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const circId = String(req.params.circonscriptionId || '').trim();
      if (!isValidCirconscriptionId(circId)) {
        res.status(400).json({
          code: 'INVALID_CIRCONSCRIPTION',
          error: 'Circonscription Administrative invalide.',
        });
        return;
      }

      const parsed = perCaPermissionsPatchSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Paramètres de permissions invalides pour cette CA.',
        });
        return;
      }

      const currentOverrides = await getCaPermissionOverrides(db, circId);
      const nextOverrides: CaPermissionOverrides = {
        canTreat:
          parsed.data.canTreat !== undefined
            ? parsed.data.canTreat
            : currentOverrides.canTreat,
        canRegistry:
          parsed.data.canRegistry !== undefined
            ? parsed.data.canRegistry
            : currentOverrides.canRegistry,
        canExport:
          parsed.data.canExport !== undefined
            ? parsed.data.canExport
            : currentOverrides.canExport,
        canBulkExport:
          parsed.data.canBulkExport !== undefined
            ? parsed.data.canBulkExport
            : currentOverrides.canBulkExport,
        canPrintPdf:
          parsed.data.canPrintPdf !== undefined
            ? parsed.data.canPrintPdf
            : currentOverrides.canPrintPdf,
        canSynthesis:
          parsed.data.canSynthesis !== undefined
            ? parsed.data.canSynthesis
            : currentOverrides.canSynthesis,
        canAiSynthesis:
          parsed.data.canAiSynthesis !== undefined
            ? parsed.data.canAiSynthesis
            : currentOverrides.canAiSynthesis,
        canCustomizeSynthesis:
          parsed.data.canCustomizeSynthesis !== undefined
            ? parsed.data.canCustomizeSynthesis
            : currentOverrides.canCustomizeSynthesis,
        canSocialPages:
          parsed.data.canSocialPages !== undefined
            ? parsed.data.canSocialPages
            : currentOverrides.canSocialPages,
        canMap:
          parsed.data.canMap !== undefined
            ? parsed.data.canMap
            : currentOverrides.canMap,
        canViewHistory:
          parsed.data.canViewHistory !== undefined
            ? parsed.data.canViewHistory
            : currentOverrides.canViewHistory,
      };

      await db.run(
        `INSERT INTO ca_permissions (
          circonscription_id, can_treat, can_registry, can_export, can_bulk_export,
          can_print_pdf, can_synthesis, can_ai_synthesis, can_customize_synthesis,
          can_social_pages, can_map, can_view_history, updated_by, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, now())
        ON CONFLICT (circonscription_id) DO UPDATE SET
          can_treat = EXCLUDED.can_treat,
          can_registry = EXCLUDED.can_registry,
          can_export = EXCLUDED.can_export,
          can_bulk_export = EXCLUDED.can_bulk_export,
          can_print_pdf = EXCLUDED.can_print_pdf,
          can_synthesis = EXCLUDED.can_synthesis,
          can_ai_synthesis = EXCLUDED.can_ai_synthesis,
          can_customize_synthesis = EXCLUDED.can_customize_synthesis,
          can_social_pages = EXCLUDED.can_social_pages,
          can_map = EXCLUDED.can_map,
          can_view_history = EXCLUDED.can_view_history,
          updated_by = EXCLUDED.updated_by,
          updated_at = now()`,
        [
          circId,
          nextOverrides.canTreat ?? null,
          nextOverrides.canRegistry ?? null,
          nextOverrides.canExport ?? null,
          nextOverrides.canBulkExport ?? null,
          nextOverrides.canPrintPdf ?? null,
          nextOverrides.canSynthesis ?? null,
          nextOverrides.canAiSynthesis ?? null,
          nextOverrides.canCustomizeSynthesis ?? null,
          nextOverrides.canSocialPages ?? null,
          nextOverrides.canMap ?? null,
          nextOverrides.canViewHistory ?? null,
          req.authUser!.id,
        ]
      );

      const globalDefaults = await getCaDefaultPermissions(db);
      const effectivePermissions: CaPermissions =
        resolveEffectiveCaPermissions(globalDefaults, nextOverrides);

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CA_PERMISSIONS_UPDATED',
        entity: 'ca_permissions',
        entityId: circId,
        details: {
          circonscriptionId: circId,
          overrides: nextOverrides,
          effectivePermissions,
        },
        ip: getClientIp(req),
      });

      res.json({
        circonscriptionId: circId,
        overrides: nextOverrides,
        effectivePermissions,
      });
    })
  );

  router.get(
    '/activity',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const filterCirc = String(req.query.circonscriptionId || '').trim();
      const rawLimit = Number(req.query.limit ?? 80);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(200, Math.max(1, Math.round(rawLimit)))
        : 80;

      const [caUsers, allLogs] = await Promise.all([
        db.all<{
          id: number;
          username: string;
          full_name: string;
          circonscription_id: string | null;
        }>(
          `SELECT id, username, full_name, circonscription_id
           FROM users
           WHERE role = 'responsable_ca'`
        ),
        db.all<AuditRow>(
          `SELECT id, user_id, action, entity, entity_id, details_json, created_at
           FROM audit_log
           ORDER BY created_at DESC
           LIMIT 300`
        ),
      ]);

      const userById = new Map(caUsers.map((u) => [u.id, u]));
      const entries = allLogs
        .map((log) => {
          const actor = log.user_id ? userById.get(log.user_id) : undefined;
          const isCaPermEvent =
            log.entity === 'ca_permissions' ||
            log.action.startsWith('CA_');
          if (!actor && !isCaPermEvent) return null;

          const circId =
            actor?.circonscription_id ||
            (log.entity === 'ca_permissions' && log.entity_id !== 'global'
              ? log.entity_id
              : null);

          if (filterCirc && circId !== filterCirc) return null;

          let details: Record<string, unknown> = {};
          try {
            details = log.details_json ? JSON.parse(log.details_json) : {};
          } catch {
            details = {};
          }

          return {
            id: log.id,
            action: log.action,
            entity: log.entity,
            entityId: log.entity_id,
            circonscriptionId: circId,
            actorName: actor?.full_name || 'Administrateur',
            actorUsername: actor?.username || null,
            details,
            createdAt: new Date(log.created_at).toISOString(),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null)
        .slice(0, limit);

      res.json({ entries });
    })
  );

  return router;
}
