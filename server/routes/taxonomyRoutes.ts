import { Router, type Response } from 'express';
import { z } from 'zod';
import { writeAuditLog } from '../audit';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  requireRole,
} from '../auth';
import { asyncHandler, type QueryableDb } from '../db';
import { loadTaxonomy, nextOrdre } from '../taxonomyStore';

const prioritySchema = z.enum(['critique', 'haute', 'normale']);

const groupCreateSchema = z.object({
  ordre: z.number().int().positive().max(9999).optional(),
  labelFr: z.string().trim().min(1).max(120),
  labelAr: z.string().trim().min(1).max(160),
  active: z.boolean().optional(),
});

const groupPatchSchema = groupCreateSchema.partial().omit({ ordre: true });

const domainCreateSchema = z.object({
  ordre: z.number().int().positive().max(9999).optional(),
  groupeOrdre: z.number().int().positive(),
  labelFr: z.string().trim().max(160).optional(),
  domaineAr: z.string().trim().min(1).max(160),
  macroType: z.string().trim().min(1).max(80),
  suggestedEpic: z.string().trim().min(1).max(40),
  priority: prioritySchema.optional(),
  active: z.boolean().optional(),
});

const domainPatchSchema = domainCreateSchema.partial().omit({ ordre: true });

const subtypeCreateSchema = z.object({
  ordre: z.number().int().positive().max(999).optional(),
  labelFr: z.string().trim().max(160).optional(),
  labelAr: z.string().trim().min(1).max(160),
  active: z.boolean().optional(),
});

const subtypePatchSchema = subtypeCreateSchema.partial().omit({ ordre: true });

const typeCreateSchema = z.object({
  id: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9_]+$/, 'Identifiant technique invalide'),
  labelFr: z.string().trim().min(1).max(160),
  labelAr: z.string().trim().min(1).max(160),
  shortLabelAr: z.string().trim().max(120).optional(),
  color: z.string().trim().max(30).optional(),
  active: z.boolean().optional(),
});

const typePatchSchema = typeCreateSchema.partial().omit({ id: true });

const epicCreateSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .regex(/^[A-Z0-9_]+$/, 'Code EPIC invalide'),
  displayCode: z.string().trim().min(1).max(40),
  label: z.string().trim().min(1).max(160),
  fullName: z.string().trim().max(200).optional(),
  missionsAr: z.array(z.string().trim().max(300)).max(30).optional(),
  missionsFr: z.array(z.string().trim().max(300)).max(30).optional(),
  scopeAr: z.string().trim().max(300).optional(),
  scopeFr: z.string().trim().max(300).optional(),
  allowedCirconscriptions: z
    .union([z.literal('all'), z.array(z.string().trim().min(1).max(80))])
    .optional(),
  noteScope: z.string().trim().max(300).optional(),
  active: z.boolean().optional(),
});

const epicPatchSchema = epicCreateSchema.partial().omit({ code: true });

async function exists(
  db: QueryableDb,
  table: string,
  column: string,
  value: string | number
): Promise<boolean> {
  const row = await db.get<{ ok: number }>(
    `SELECT 1 AS ok FROM ${table} WHERE ${column} = $1 LIMIT 1`,
    [value]
  );
  return Boolean(row);
}

async function countRows(
  db: QueryableDb,
  sql: string,
  params: unknown[]
): Promise<number> {
  const row = await db.get<{ cnt: string | number }>(sql, params);
  return Number(row?.cnt ?? 0);
}

function parsePositiveInt(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function createTaxonomyRouter(db: QueryableDb): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);
  router.use(requireRole('admin'));

  const respond = async (res: Response) => {
    const taxonomy = await loadTaxonomy(db, true);
    res.json({ ok: true, taxonomy });
  };

  router.get(
    '/taxonomy',
    asyncHandler(async (_req, res) => {
      const taxonomy = await loadTaxonomy(db, true);
      res.json({ taxonomy });
    })
  );

  // Groups
  router.post(
    '/taxonomy/groups',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = groupCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Groupe invalide.' });
        return;
      }
      const d = parsed.data;
      const ordre = d.ordre ?? (await nextOrdre(db, 'taxonomy_groups', 'ordre'));
      if (await exists(db, 'taxonomy_groups', 'ordre', ordre)) {
        res.status(409).json({ code: 'DUPLICATE', error: 'Cet ordre de groupe existe déjà.' });
        return;
      }
      await db.run(
        `INSERT INTO taxonomy_groups (ordre, label_fr, label_ar, active)
         VALUES ($1, $2, $3, $4)`,
        [ordre, d.labelFr, d.labelAr, d.active !== false]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_TAXONOMY_GROUP',
        entity: 'taxonomy_group',
        entityId: String(ordre),
        details: { labelFr: d.labelFr, labelAr: d.labelAr },
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.patch(
    '/taxonomy/groups/:ordre',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = groupPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Groupe invalide.' });
        return;
      }
      const ordre = parsePositiveInt(req.params.ordre);
      if (!ordre) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Ordre de groupe invalide.' });
        return;
      }
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM taxonomy_groups WHERE ordre = $1',
        [ordre]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Groupe introuvable.' });
        return;
      }
      const d = parsed.data;
      await db.run(
        `UPDATE taxonomy_groups
         SET label_fr = $1, label_ar = $2, active = $3, updated_at = now()
         WHERE ordre = $4`,
        [
          d.labelFr ?? existing.label_fr,
          d.labelAr ?? existing.label_ar,
          d.active !== undefined ? d.active : existing.active,
          ordre,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_TAXONOMY_GROUP',
        entity: 'taxonomy_group',
        entityId: String(ordre),
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.delete(
    '/taxonomy/groups/:ordre',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const ordre = parsePositiveInt(req.params.ordre);
      if (!ordre) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Ordre de groupe invalide.' });
        return;
      }
      const used = await countRows(
        db,
        'SELECT COUNT(*)::int AS cnt FROM taxonomy_domains WHERE group_ordre = $1',
        [ordre]
      );
      if (used > 0) {
        await db.run(
          'UPDATE taxonomy_domains SET active = false, updated_at = now() WHERE group_ordre = $1',
          [ordre]
        );
        await db.run(
          'UPDATE taxonomy_groups SET active = false, updated_at = now() WHERE ordre = $1',
          [ordre]
        );
        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'ARCHIVE_TAXONOMY_GROUP',
          entity: 'taxonomy_group',
          entityId: String(ordre),
          details: { domains: used },
          ip: getClientIp(req),
        });
        await respond(res);
        return;
      }
      const info = await db.run('DELETE FROM taxonomy_groups WHERE ordre = $1', [ordre]);
      if (info.rowCount === 0) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Groupe introuvable.' });
        return;
      }
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_TAXONOMY_GROUP',
        entity: 'taxonomy_group',
        entityId: String(ordre),
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  // Macro anomaly types
  router.post(
    '/taxonomy/types',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = typeCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Type invalide.' });
        return;
      }
      const d = parsed.data;
      if (await exists(db, 'taxonomy_types', 'id', d.id)) {
        res.status(409).json({ code: 'DUPLICATE', error: 'Cet identifiant de type existe déjà.' });
        return;
      }
      await db.run(
        `INSERT INTO taxonomy_types
           (id, label_fr, label_ar, short_label_ar, color, active)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          d.id,
          d.labelFr,
          d.labelAr,
          d.shortLabelAr ?? d.labelAr,
          d.color ?? '#0f766e',
          d.active !== false,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_TAXONOMY_TYPE',
        entity: 'taxonomy_type',
        entityId: d.id,
        details: { labelFr: d.labelFr },
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.patch(
    '/taxonomy/types/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = typePatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Type invalide.' });
        return;
      }
      const id = String(req.params.id);
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM taxonomy_types WHERE id = $1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Type introuvable.' });
        return;
      }
      const d = parsed.data;
      await db.run(
        `UPDATE taxonomy_types
         SET label_fr = $1, label_ar = $2, short_label_ar = $3,
             color = $4, active = $5, updated_at = now()
         WHERE id = $6`,
        [
          d.labelFr ?? existing.label_fr,
          d.labelAr ?? existing.label_ar,
          d.shortLabelAr ?? existing.short_label_ar,
          d.color ?? existing.color,
          d.active !== undefined ? d.active : existing.active,
          id,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_TAXONOMY_TYPE',
        entity: 'taxonomy_type',
        entityId: id,
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.delete(
    '/taxonomy/types/:id',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const id = String(req.params.id);
      const usedDomains = await countRows(
        db,
        'SELECT COUNT(*)::int AS cnt FROM taxonomy_domains WHERE macro_type = $1',
        [id]
      );
      const usedAnomalies = await countRows(
        db,
        'SELECT COUNT(*)::int AS cnt FROM anomalies WHERE type = $1',
        [id]
      );
      if (usedDomains > 0 || usedAnomalies > 0) {
        await db.run(
          'UPDATE taxonomy_domains SET active = false, updated_at = now() WHERE macro_type = $1',
          [id]
        );
        await db.run(
          'UPDATE taxonomy_types SET active = false, updated_at = now() WHERE id = $1',
          [id]
        );
        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'ARCHIVE_TAXONOMY_TYPE',
          entity: 'taxonomy_type',
          entityId: id,
          details: { domains: usedDomains, anomalies: usedAnomalies },
          ip: getClientIp(req),
        });
        await respond(res);
        return;
      }
      const info = await db.run('DELETE FROM taxonomy_types WHERE id = $1', [id]);
      if (info.rowCount === 0) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Type introuvable.' });
        return;
      }
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_TAXONOMY_TYPE',
        entity: 'taxonomy_type',
        entityId: id,
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  // EPICs
  router.post(
    '/taxonomy/epics',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = epicCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'EPIC invalide.' });
        return;
      }
      const d = parsed.data;
      if (await exists(db, 'taxonomy_epics', 'code', d.code)) {
        res.status(409).json({ code: 'DUPLICATE', error: 'Ce code EPIC existe déjà.' });
        return;
      }
      await db.run(
        `INSERT INTO taxonomy_epics
           (code, display_code, label, full_name, missions_ar, missions_fr,
            scope_ar, scope_fr, allowed_circonscriptions, note_scope, active)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9::jsonb, $10, $11)`,
        [
          d.code,
          d.displayCode,
          d.label,
          d.fullName ?? '',
          JSON.stringify(d.missionsAr ?? []),
          JSON.stringify(d.missionsFr ?? []),
          d.scopeAr ?? '',
          d.scopeFr ?? '',
          JSON.stringify(d.allowedCirconscriptions ?? 'all'),
          d.noteScope ?? null,
          d.active !== false,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_TAXONOMY_EPIC',
        entity: 'taxonomy_epic',
        entityId: d.code,
        details: { label: d.label },
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.patch(
    '/taxonomy/epics/:code',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = epicPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'EPIC invalide.' });
        return;
      }
      const code = String(req.params.code);
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM taxonomy_epics WHERE code = $1',
        [code]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'EPIC introuvable.' });
        return;
      }
      const d = parsed.data;
      await db.run(
        `UPDATE taxonomy_epics
         SET display_code = $1, label = $2, full_name = $3,
             missions_ar = $4::jsonb, missions_fr = $5::jsonb,
             scope_ar = $6, scope_fr = $7,
             allowed_circonscriptions = $8::jsonb,
             note_scope = $9, active = $10, updated_at = now()
         WHERE code = $11`,
        [
          d.displayCode ?? existing.display_code,
          d.label ?? existing.label,
          d.fullName ?? existing.full_name,
          JSON.stringify(d.missionsAr ?? existing.missions_ar ?? []),
          JSON.stringify(d.missionsFr ?? existing.missions_fr ?? []),
          d.scopeAr ?? existing.scope_ar,
          d.scopeFr ?? existing.scope_fr,
          JSON.stringify(
            d.allowedCirconscriptions ?? existing.allowed_circonscriptions ?? 'all'
          ),
          d.noteScope !== undefined ? d.noteScope : existing.note_scope,
          d.active !== undefined ? d.active : existing.active,
          code,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_TAXONOMY_EPIC',
        entity: 'taxonomy_epic',
        entityId: code,
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.delete(
    '/taxonomy/epics/:code',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const code = String(req.params.code);
      const usedDomains = await countRows(
        db,
        'SELECT COUNT(*)::int AS cnt FROM taxonomy_domains WHERE suggested_epic = $1',
        [code]
      );
      const usedAnomalies = await countRows(
        db,
        'SELECT COUNT(*)::int AS cnt FROM anomalies WHERE epic = $1',
        [code]
      );
      if (usedDomains > 0 || usedAnomalies > 0) {
        await db.run(
          'UPDATE taxonomy_domains SET active = false, updated_at = now() WHERE suggested_epic = $1',
          [code]
        );
        await db.run(
          'UPDATE taxonomy_epics SET active = false, updated_at = now() WHERE code = $1',
          [code]
        );
        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'ARCHIVE_TAXONOMY_EPIC',
          entity: 'taxonomy_epic',
          entityId: code,
          details: { domains: usedDomains, anomalies: usedAnomalies },
          ip: getClientIp(req),
        });
        await respond(res);
        return;
      }
      const info = await db.run('DELETE FROM taxonomy_epics WHERE code = $1', [code]);
      if (info.rowCount === 0) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'EPIC introuvable.' });
        return;
      }
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_TAXONOMY_EPIC',
        entity: 'taxonomy_epic',
        entityId: code,
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  // Domains
  router.post(
    '/taxonomy/domains',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = domainCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Domaine invalide.' });
        return;
      }
      const d = parsed.data;
      if (!(await exists(db, 'taxonomy_groups', 'ordre', d.groupeOrdre))) {
        res.status(400).json({ code: 'INVALID_GROUP', error: 'Groupe inexistant.' });
        return;
      }
      if (!(await exists(db, 'taxonomy_types', 'id', d.macroType))) {
        res.status(400).json({ code: 'INVALID_TYPE', error: 'Type d’anomalie inexistant.' });
        return;
      }
      if (!(await exists(db, 'taxonomy_epics', 'code', d.suggestedEpic))) {
        res.status(400).json({ code: 'INVALID_EPIC', error: 'EPIC inexistant.' });
        return;
      }
      const ordre = d.ordre ?? (await nextOrdre(db, 'taxonomy_domains', 'ordre'));
      await db.run(
        `INSERT INTO taxonomy_domains
           (ordre, group_ordre, label_fr, domaine_ar, macro_type, suggested_epic, priority, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          ordre,
          d.groupeOrdre,
          d.labelFr ?? '',
          d.domaineAr,
          d.macroType,
          d.suggestedEpic,
          d.priority ?? 'normale',
          d.active !== false,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_TAXONOMY_DOMAIN',
        entity: 'taxonomy_domain',
        entityId: String(ordre),
        details: { domaineAr: d.domaineAr, groupeOrdre: d.groupeOrdre },
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.patch(
    '/taxonomy/domains/:ordre',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = domainPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Domaine invalide.' });
        return;
      }
      const ordre = parsePositiveInt(req.params.ordre);
      if (!ordre) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Ordre de domaine invalide.' });
        return;
      }
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM taxonomy_domains WHERE ordre = $1',
        [ordre]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Domaine introuvable.' });
        return;
      }
      const d = parsed.data;
      const nextGroup = d.groupeOrdre ?? Number(existing.group_ordre);
      const nextType = d.macroType ?? String(existing.macro_type);
      const nextEpic = d.suggestedEpic ?? String(existing.suggested_epic);
      if (!(await exists(db, 'taxonomy_groups', 'ordre', nextGroup))) {
        res.status(400).json({ code: 'INVALID_GROUP', error: 'Groupe inexistant.' });
        return;
      }
      if (!(await exists(db, 'taxonomy_types', 'id', nextType))) {
        res.status(400).json({ code: 'INVALID_TYPE', error: 'Type d’anomalie inexistant.' });
        return;
      }
      if (!(await exists(db, 'taxonomy_epics', 'code', nextEpic))) {
        res.status(400).json({ code: 'INVALID_EPIC', error: 'EPIC inexistant.' });
        return;
      }
      await db.run(
        `UPDATE taxonomy_domains
         SET group_ordre = $1, label_fr = $2, domaine_ar = $3,
             macro_type = $4, suggested_epic = $5, priority = $6,
             active = $7, updated_at = now()
         WHERE ordre = $8`,
        [
          nextGroup,
          d.labelFr !== undefined ? d.labelFr : existing.label_fr,
          d.domaineAr ?? existing.domaine_ar,
          nextType,
          nextEpic,
          d.priority ?? existing.priority,
          d.active !== undefined ? d.active : existing.active,
          ordre,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_TAXONOMY_DOMAIN',
        entity: 'taxonomy_domain',
        entityId: String(ordre),
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.delete(
    '/taxonomy/domains/:ordre',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const ordre = parsePositiveInt(req.params.ordre);
      if (!ordre) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Ordre de domaine invalide.' });
        return;
      }
      const used = await countRows(
        db,
        'SELECT COUNT(*)::int AS cnt FROM anomalies WHERE domaine_ordre = $1',
        [ordre]
      );
      if (used > 0) {
        await db.run(
          'UPDATE taxonomy_domains SET active = false, updated_at = now() WHERE ordre = $1',
          [ordre]
        );
        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'ARCHIVE_TAXONOMY_DOMAIN',
          entity: 'taxonomy_domain',
          entityId: String(ordre),
          details: { anomalies: used },
          ip: getClientIp(req),
        });
        await respond(res);
        return;
      }
      const info = await db.run('DELETE FROM taxonomy_domains WHERE ordre = $1', [ordre]);
      if (info.rowCount === 0) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Domaine introuvable.' });
        return;
      }
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_TAXONOMY_DOMAIN',
        entity: 'taxonomy_domain',
        entityId: String(ordre),
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  // Domain subtypes
  router.post(
    '/taxonomy/domains/:ordre/subtypes',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = subtypeCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Type de domaine invalide.' });
        return;
      }
      const domainOrdre = parsePositiveInt(req.params.ordre);
      if (!domainOrdre) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Ordre de domaine invalide.' });
        return;
      }
      if (!(await exists(db, 'taxonomy_domains', 'ordre', domainOrdre))) {
        res.status(400).json({ code: 'INVALID_DOMAIN', error: 'Domaine inexistant.' });
        return;
      }
      const maxRow = await db.get<{ next: string | number }>(
        'SELECT COALESCE(MAX(ordre), 0) + 1 AS next FROM taxonomy_subtypes WHERE domain_ordre = $1',
        [domainOrdre]
      );
      const ordre = parsed.data.ordre ?? Number(maxRow?.next ?? 1);
      const duplicate = await db.get<{ ok: number }>(
        'SELECT 1 AS ok FROM taxonomy_subtypes WHERE domain_ordre = $1 AND ordre = $2',
        [domainOrdre, ordre]
      );
      if (duplicate) {
        res.status(409).json({ code: 'DUPLICATE', error: 'Cet ordre de type existe déjà dans ce domaine.' });
        return;
      }
      const d = parsed.data;
      await db.run(
        `INSERT INTO taxonomy_subtypes
           (domain_ordre, ordre, label_fr, label_ar, active)
         VALUES ($1, $2, $3, $4, $5)`,
        [domainOrdre, ordre, d.labelFr ?? '', d.labelAr, d.active !== false]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_TAXONOMY_SUBTYPE',
        entity: 'taxonomy_subtype',
        entityId: `${domainOrdre}:${ordre}`,
        details: { labelAr: d.labelAr },
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.patch(
    '/taxonomy/domains/:ordre/subtypes/:subOrdre',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = subtypePatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Type de domaine invalide.' });
        return;
      }
      const domainOrdre = parsePositiveInt(req.params.ordre);
      const ordre = parsePositiveInt(req.params.subOrdre);
      if (!domainOrdre || !ordre) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Paramètre de sous-type invalide.' });
        return;
      }
      const existing = await db.get<Record<string, unknown>>(
        'SELECT * FROM taxonomy_subtypes WHERE domain_ordre = $1 AND ordre = $2',
        [domainOrdre, ordre]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Type de domaine introuvable.' });
        return;
      }
      const d = parsed.data;
      await db.run(
        `UPDATE taxonomy_subtypes
         SET label_fr = $1, label_ar = $2, active = $3, updated_at = now()
         WHERE domain_ordre = $4 AND ordre = $5`,
        [
          d.labelFr !== undefined ? d.labelFr : existing.label_fr,
          d.labelAr ?? existing.label_ar,
          d.active !== undefined ? d.active : existing.active,
          domainOrdre,
          ordre,
        ]
      );
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_TAXONOMY_SUBTYPE',
        entity: 'taxonomy_subtype',
        entityId: `${domainOrdre}:${ordre}`,
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  router.delete(
    '/taxonomy/domains/:ordre/subtypes/:subOrdre',
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const domainOrdre = parsePositiveInt(req.params.ordre);
      const ordre = parsePositiveInt(req.params.subOrdre);
      if (!domainOrdre || !ordre) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Paramètre de sous-type invalide.' });
        return;
      }
      const used = await countRows(
        db,
        'SELECT COUNT(*)::int AS cnt FROM anomalies WHERE domaine_ordre = $1 AND sub_type_ordre = $2',
        [domainOrdre, ordre]
      );
      if (used > 0) {
        await db.run(
          `UPDATE taxonomy_subtypes
           SET active = false, updated_at = now()
           WHERE domain_ordre = $1 AND ordre = $2`,
          [domainOrdre, ordre]
        );
        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'ARCHIVE_TAXONOMY_SUBTYPE',
          entity: 'taxonomy_subtype',
          entityId: `${domainOrdre}:${ordre}`,
          details: { anomalies: used },
          ip: getClientIp(req),
        });
        await respond(res);
        return;
      }
      const info = await db.run(
        'DELETE FROM taxonomy_subtypes WHERE domain_ordre = $1 AND ordre = $2',
        [domainOrdre, ordre]
      );
      if (info.rowCount === 0) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Type de domaine introuvable.' });
        return;
      }
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_TAXONOMY_SUBTYPE',
        entity: 'taxonomy_subtype',
        entityId: `${domainOrdre}:${ordre}`,
        ip: getClientIp(req),
      });
      await respond(res);
    })
  );

  return router;
}
