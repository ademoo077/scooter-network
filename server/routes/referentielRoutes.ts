import { Router } from 'express';
import { z } from 'zod';
import { writeAuditLog } from '../audit';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  requireRole,
} from '../auth';
import { asyncHandler, getAppSettings, type QueryableDb } from '../db';
import {
  ALL_CIRCONSCRIPTION_IDS,
  CIRCONSCRIPTIONS,
  getCalendarWeeks,
  getCurrentWeekId,
  isValidCommuneInCirc,
  SOCIAL_PLATFORMS,
} from '../referentiel';
import {
  hasCaPermission,
  isAnomalyVisibleToCa,
  loadAvantPhotoAnomalyIds,
} from '../caScope';
import { isLocationInScope } from '../scope';
import { normalizeSocialUrl as normalizeSocialPageUrl } from '../socialUrl';
import { loadTaxonomy } from '../taxonomyStore';
import { CirconscriptionId } from '../../src/types/anomaly';
import {
  isInterceptionModuleEnabled,
  isScooterInterceptionHidden,
  shouldHideInterceptionForRole,
} from '../../src/utils/qualifyPolicy';

const socialPageSchema = z.object({
  name: z.string().trim().min(2).max(120),
  handle: z.string().trim().max(80).optional(),
  platform: z.enum(['facebook', 'instagram', 'tiktok', 'x', 'autre']),
  pageUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https?:\/\//i.test(u), 'URL http/https requise'),
  circonscription: z.string().trim(),
  commune: z.string().trim().max(80),
  focus: z.string().trim().max(200).optional(),
  active: z.boolean().optional(),
});

function isValidSocialTerritory(circ: string, commune: string): boolean {
  if (!circ) return commune === '';
  if (!ALL_CIRCONSCRIPTION_IDS.has(circ as CirconscriptionId)) return false;
  if (!commune) return true;
  return isValidCommuneInCirc(circ as CirconscriptionId, commune);
}

export function createReferentielRouter(db: QueryableDb): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get(
    '/referentiel',
    requireAuth,
    asyncHandler(async (_req, res) => {
      const taxonomy = await loadTaxonomy(db);
      res.json({
        circonscriptions: CIRCONSCRIPTIONS,
        epics: taxonomy.epics,
        weeks: getCalendarWeeks(),
        anomalyTypes: taxonomy.anomalyTypes,
        groups: taxonomy.groups,
        domains: taxonomy.domains,
        socialPlatforms: SOCIAL_PLATFORMS,
      });
    })
  );

  router.get(
    '/social-pages',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const scope = req.authScope!;
      const isCa = user.role === 'responsable_ca';

      if (isCa && !(await hasCaPermission(db, user, 'canSocialPages'))) {
        res.status(403).json({
          code: 'FEATURE_DISABLED',
          error:
            "L'accès aux pages réseaux sociaux est désactivé pour cette circonscription.",
        });
        return;
      }

      const currentWeek = getCurrentWeekId();
      const [rows, anomalyStatsRows] = await Promise.all([
        db.all<{
          id: string;
          name: string;
          handle: string | null;
          platform: string;
          page_url: string;
          circonscription: string | null;
          commune: string | null;
          focus: string | null;
          active: boolean | number;
          created_at: string | null;
        }>(
          `SELECT id, name, handle, platform, page_url, circonscription, commune, focus, active, created_at
           FROM social_pages ORDER BY created_at DESC NULLS LAST, name ASC`
        ),
        db.all<{
          id: string;
          circonscription: string;
          commune: string;
          source_page_id: string | null;
          week: string | null;
          status: string | null;
          report_nature: string | null;
          qualified_at: Date | string | null;
          photo_before_legacy: string | null;
          lat: number | null;
          lng: number | null;
        }>(
          `SELECT id, circonscription, commune, source_page_id, week, status, report_nature, qualified_at, photo_before_legacy, lat, lng
           FROM anomalies
           WHERE source_page_id IS NOT NULL AND deleted_at IS NULL`
        ),
      ]);

      const refSettings = await getAppSettings(db);
      const interceptionEnabled = isInterceptionModuleEnabled(refSettings);
      const hideInterceptionStats = shouldHideInterceptionForRole(
        req.authUser!.role,
        refSettings
      );
      const hideScooterInterceptionsWhenEnabled =
        interceptionEnabled &&
        req.authUser!.role === 'scooter' &&
        isScooterInterceptionHidden(refSettings);
      const visibleAnomalyRows = isCa
        ? await (async () => {
            const avantIds = await loadAvantPhotoAnomalyIds(
              db,
              anomalyStatsRows.map((a) => a.id)
            );
            return anomalyStatsRows.filter((a) =>
              isAnomalyVisibleToCa(a, scope, avantIds)
            );
          })()
        : hideScooterInterceptionsWhenEnabled
          ? anomalyStatsRows.filter(
              (a) => (a.report_nature ?? 'signalement') !== 'interception'
            )
          : anomalyStatsRows;

      const countsByPageId = new Map<
        string,
        {
          reportedCount: number;
          treatedCount: number;
          untreatedCount: number;
          interceptionCount: number;
          convertedCount: number;
          weekReportedCount: number;
          weekTreatedCount: number;
          weekUntreatedCount: number;
        }
      >();

      for (const a of visibleAnomalyRows) {
        if (!a.source_page_id) continue;
        let bucket = countsByPageId.get(a.source_page_id);
        if (!bucket) {
          bucket = {
            reportedCount: 0,
            treatedCount: 0,
            untreatedCount: 0,
            interceptionCount: 0,
            convertedCount: 0,
            weekReportedCount: 0,
            weekTreatedCount: 0,
            weekUntreatedCount: 0,
          };
          countsByPageId.set(a.source_page_id, bucket);
        }
        const isTreated = a.status === 'treated';
        const isInterception =
          !isCa && !hideInterceptionStats && a.report_nature === 'interception' && !isTreated;
        const isConverted = !isCa && !hideInterceptionStats && Boolean(a.qualified_at);

        bucket.reportedCount += 1;
        if (isTreated) bucket.treatedCount += 1;
        else bucket.untreatedCount += 1;
        if (isInterception) bucket.interceptionCount += 1;
        if (isConverted) bucket.convertedCount += 1;

        if (a.week === currentWeek) {
          bucket.weekReportedCount += 1;
          if (isTreated) bucket.weekTreatedCount += 1;
          else bucket.weekUntreatedCount += 1;
        }
      }

      const mapped = rows
        .filter((r) => {
          if (scope.all) return true;
          const circ = (r.circonscription ?? '').trim();
          const com = (r.commune ?? '').trim();
          if (!circ || !com) return false;
          return (
            scope.circonscriptions.has(circ as CirconscriptionId) &&
            scope.communes.has(com)
          );
        })
        .map((r) => {
          const counts = countsByPageId.get(r.id) ?? {
            reportedCount: 0,
            treatedCount: 0,
            untreatedCount: 0,
            interceptionCount: 0,
            convertedCount: 0,
            weekReportedCount: 0,
            weekTreatedCount: 0,
            weekUntreatedCount: 0,
          };
          const base = {
            id: r.id,
            name: r.name,
            handle: r.handle ?? undefined,
            platform: r.platform,
            pageUrl: r.page_url,
            circonscription: r.circonscription ?? '',
            commune: r.commune ?? '',
            focus: r.focus ?? undefined,
            active: r.active === true || r.active === 1,
            createdAt: r.created_at ?? '',
            reportedCount: counts.reportedCount,
            treatedCount: counts.treatedCount,
            untreatedCount: counts.untreatedCount,
            weekReportedCount: counts.weekReportedCount,
            weekTreatedCount: counts.weekTreatedCount,
            weekUntreatedCount: counts.weekUntreatedCount,
          };
          if (isCa || hideInterceptionStats || hideScooterInterceptionsWhenEnabled) {
            return base;
          }
          return {
            ...base,
            interceptionCount: counts.interceptionCount,
            convertedCount: counts.convertedCount,
          };
        })
        .sort(
          (a, b) =>
            b.reportedCount - a.reportedCount ||
            b.untreatedCount - a.untreatedCount ||
            a.name.localeCompare(b.name, 'fr')
        );

      res.json({ pages: mapped });
    })
  );

  router.post(
    '/social-pages',
    requireAuth,
    requireRole('admin', 'chef_section', 'scooter', 'intercepteur_reseaux'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const scope = req.authScope!;

      if (user.role === 'scooter') {
        const settings = await getAppSettings(db);
        if (settings.scooterCanAddSocialPage === false) {
          res.status(403).json({
            code: 'FEATURE_DISABLED',
            error:
              "L'ajout de pages réseaux sociaux par les scooters est désactivé par l'administrateur.",
          });
          return;
        }
      }

      const parsed = socialPageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Données invalides pour la page réseau social.',
        });
        return;
      }

      const d = parsed.data;
      if (user.role !== 'admin') {
        if (!d.circonscription || !d.commune) {
          res.status(400).json({
            code: 'TERRITORY_REQUIRED',
            error:
              'La circonscription administrative et la commune sont obligatoires.',
          });
          return;
        }
        if (!isValidSocialTerritory(d.circonscription, d.commune)) {
          res.status(400).json({
            code: 'INVALID_TERRITORY',
            error: 'Commune incohérente avec la circonscription.',
          });
          return;
        }
        if (!isLocationInScope(d.circonscription, d.commune, scope)) {
          res.status(403).json({
            code: 'OUT_OF_SCOPE',
            error:
              'Vous pouvez uniquement ajouter une page dans votre CA et vos communes affectées.',
          });
          return;
        }
      } else if (!isValidSocialTerritory(d.circonscription, d.commune)) {
        res.status(400).json({
          code: 'INVALID_TERRITORY',
          error: 'Commune incohérente avec la circonscription.',
        });
        return;
      }

      const normalizedCandidate = normalizeSocialPageUrl(d.pageUrl);
      const existingPages = await db.all<{
        id: string;
        name: string;
        page_url: string;
        circonscription: string | null;
        commune: string | null;
      }>(
        'SELECT id, name, page_url, circonscription, commune FROM social_pages'
      );
      const duplicate = existingPages.find(
        (p) => normalizeSocialPageUrl(p.page_url) === normalizedCandidate
      );
      if (duplicate) {
        res.status(409).json({
          code: 'DUPLICATE_SOCIAL_PAGE',
          error: `Cette page existe déjà (${duplicate.name}${
            duplicate.commune ? ` · ${duplicate.commune}` : ''
          }).`,
          existingPage: {
            id: duplicate.id,
            name: duplicate.name,
            circonscription: duplicate.circonscription ?? '',
            commune: duplicate.commune ?? '',
          },
        });
        return;
      }

      const id = `PAGE-${Date.now()}`;
      const today = new Date();
      const createdAt = `${String(today.getDate()).padStart(2, '0')}/${String(
        today.getMonth() + 1
      ).padStart(2, '0')}/${today.getFullYear()}`;
      const nextActive = user.role === 'admin' ? d.active !== false : true;

      await db.run(
        `INSERT INTO social_pages (id, name, handle, platform, page_url, circonscription, commune, focus, active, created_at, source_project)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'scooter')`,
        [
          id,
          d.name,
          d.handle ?? null,
          d.platform,
          d.pageUrl,
          d.circonscription,
          d.commune,
          d.focus ?? null,
          nextActive,
          createdAt,
        ]
      );

      await writeAuditLog(db, {
        userId: user.id,
        action: 'CREATE_SOCIAL_PAGE',
        entity: 'social_page',
        entityId: id,
        details: {
          name: d.name,
          circonscription: d.circonscription,
          commune: d.commune,
          pageUrl: d.pageUrl,
          role: user.role,
        },
        ip: getClientIp(req),
      });

      res.status(201).json({
        page: {
          id,
          name: d.name,
          handle: d.handle,
          platform: d.platform,
          pageUrl: d.pageUrl,
          circonscription: d.circonscription,
          commune: d.commune,
          focus: d.focus,
          active: nextActive,
          createdAt,
          reportedCount: 0,
          treatedCount: 0,
          untreatedCount: 0,
          weekReportedCount: 0,
          weekTreatedCount: 0,
          weekUntreatedCount: 0,
        },
      });
    })
  );

  router.patch(
    '/social-pages/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = socialPageSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Données invalides pour la mise à jour.',
        });
        return;
      }

      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM social_pages WHERE id = $1',
        [req.params.id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Page introuvable.' });
        return;
      }

      const d = parsed.data;
      const nextCirc = String(
        d.circonscription !== undefined
          ? d.circonscription
          : existing.circonscription ?? ''
      );
      const nextCommune = String(
        d.commune !== undefined
          ? d.commune
          : d.circonscription === ''
            ? ''
            : existing.commune ?? ''
      );
      if (!isValidSocialTerritory(nextCirc, nextCommune)) {
        res.status(400).json({
          code: 'INVALID_TERRITORY',
          error: 'Commune incohérente avec la circonscription.',
        });
        return;
      }

      await db.run(
        `UPDATE social_pages
         SET name = $1, handle = $2, platform = $3, page_url = $4, circonscription = $5, commune = $6, focus = $7, active = $8
         WHERE id = $9`,
        [
          d.name ?? existing.name,
          d.handle !== undefined ? d.handle : existing.handle,
          d.platform ?? existing.platform,
          d.pageUrl ?? existing.page_url,
          nextCirc,
          nextCommune,
          d.focus !== undefined ? d.focus : existing.focus,
          d.active !== undefined ? d.active : Boolean(existing.active),
          req.params.id,
        ]
      );

      res.json({ ok: true });
    })
  );

  router.delete(
    '/social-pages/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const info = await db.run('DELETE FROM social_pages WHERE id = $1', [
        req.params.id,
      ]);
      if (info.rowCount === 0) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Page introuvable.' });
        return;
      }
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_SOCIAL_PAGE',
        entity: 'social_page',
        entityId: String(req.params.id),
        ip: getClientIp(req),
      });
      res.json({ ok: true });
    })
  );

  return router;
}
