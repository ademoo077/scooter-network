import { Router } from 'express';
import { z } from 'zod';
import { writeAuditLog } from '../audit';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  requireRole,
} from '../auth';
import { asyncHandler, type QueryableDb } from '../db';
import {
  CIRCONSCRIPTIONS,
  getCalendarWeeks,
  isValidCommuneInCirc,
  SOCIAL_PLATFORMS,
} from '../referentiel';
import { loadTaxonomy } from '../taxonomyStore';
import { CirconscriptionId } from '../../src/types/anomaly';

import { ALL_CIRCONSCRIPTION_IDS } from '../referentiel';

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
      const scope = req.authScope!;
      const rows = await db.all<{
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
      );

      const mapped = rows
        .filter(
          (r) =>
            scope.all ||
            (r.circonscription &&
              scope.circonscriptions.has(r.circonscription as CirconscriptionId))
        )
        .map((r) => ({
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
        }));

      res.json({ pages: mapped });
    })
  );

  router.post(
    '/social-pages',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = socialPageSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Données invalides pour la page réseau social.',
        });
        return;
      }

      const d = parsed.data;
      if (!isValidSocialTerritory(d.circonscription, d.commune)) {
        res.status(400).json({
          code: 'INVALID_TERRITORY',
          error: 'Commune incohérente avec la circonscription.',
        });
        return;
      }

      const id = `PAGE-${Date.now()}`;
      const today = new Date();
      const createdAt = `${String(today.getDate()).padStart(2, '0')}/${String(
        today.getMonth() + 1
      ).padStart(2, '0')}/${today.getFullYear()}`;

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
          d.active !== false,
          createdAt,
        ]
      );

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_SOCIAL_PAGE',
        entity: 'social_page',
        entityId: id,
        details: { name: d.name, commune: d.commune },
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
          active: d.active !== false,
          createdAt,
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
