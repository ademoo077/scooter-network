import type { QueryableDb } from './db';
import { ANOMALY_TYPES, EPICS } from '../src/data/anomaliesData';
import {
  ANOMALY_DOMAINS,
  ANOMALY_GROUPS,
  getSuggestedPriorityForDomain,
} from '../src/data/anomalyTaxonomy';
import type {
  AnomalyDomainMeta,
  AnomalyGroupMeta,
  AnomalyPriority,
  AnomalySubTypeMeta,
  AnomalyTypeMeta,
  CirconscriptionId,
  EpicMeta,
} from '../src/types/anomaly';

export interface TaxonomySubType extends AnomalySubTypeMeta {
  labelFr?: string;
  active?: boolean;
}

export interface TaxonomyDomain extends Omit<AnomalyDomainMeta, 'types'> {
  labelFr?: string;
  priority?: AnomalyPriority;
  active?: boolean;
  types: TaxonomySubType[];
}

export interface TaxonomyGroup extends AnomalyGroupMeta {
  active?: boolean;
}

export interface TaxonomyType extends Omit<AnomalyTypeMeta, 'id'> {
  id: string;
  active?: boolean;
}

export interface TaxonomyEpic extends Omit<EpicMeta, 'code'> {
  code: string;
  active?: boolean;
}

export interface TaxonomyData {
  groups: TaxonomyGroup[];
  domains: TaxonomyDomain[];
  anomalyTypes: TaxonomyType[];
  epics: TaxonomyEpic[];
}

function parseJsonArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function parseAllowedCirconscriptions(
  value: unknown
): CirconscriptionId[] | 'all' {
  if (value === 'all') return 'all';
  if (Array.isArray(value)) return value.map(String) as CirconscriptionId[];
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      if (parsed === 'all') return 'all';
      if (Array.isArray(parsed)) return parsed.map(String) as CirconscriptionId[];
    } catch {
      return 'all';
    }
  }
  return 'all';
}

export async function loadTaxonomy(
  db: QueryableDb,
  includeInactive = false
): Promise<TaxonomyData> {
  const activeFilter = includeInactive ? '' : 'WHERE active = true';

  const [groupRows, typeRows, epicRows, domainRows, subtypeRows] =
    await Promise.all([
      db.all<{
        ordre: number;
        label_fr: string;
        label_ar: string;
        active: boolean;
      }>(
        `SELECT ordre, label_fr, label_ar, active
         FROM taxonomy_groups ${activeFilter}
         ORDER BY ordre ASC`
      ),
      db.all<{
        id: string;
        label_fr: string;
        label_ar: string;
        short_label_ar: string;
        color: string;
        active: boolean;
      }>(
        `SELECT id, label_fr, label_ar, short_label_ar, color, active
         FROM taxonomy_types ${activeFilter}
         ORDER BY label_fr ASC`
      ),
      db.all<{
        code: string;
        display_code: string;
        label: string;
        full_name: string;
        missions_ar: unknown;
        missions_fr: unknown;
        scope_ar: string;
        scope_fr: string;
        allowed_circonscriptions: unknown;
        note_scope: string | null;
        active: boolean;
      }>(
        `SELECT code, display_code, label, full_name, missions_ar, missions_fr,
                scope_ar, scope_fr, allowed_circonscriptions, note_scope, active
         FROM taxonomy_epics ${activeFilter}
         ORDER BY label ASC`
      ),
      db.all<{
        ordre: number;
        group_ordre: number;
        label_fr: string;
        domaine_ar: string;
        macro_type: string;
        suggested_epic: string;
        priority: string;
        active: boolean;
      }>(
        `SELECT ordre, group_ordre, label_fr, domaine_ar, macro_type,
                suggested_epic, priority, active
         FROM taxonomy_domains ${activeFilter}
         ORDER BY ordre ASC`
      ),
      db.all<{
        domain_ordre: number;
        ordre: number;
        label_fr: string;
        label_ar: string;
        active: boolean;
      }>(
        `SELECT domain_ordre, ordre, label_fr, label_ar, active
         FROM taxonomy_subtypes ${activeFilter}
         ORDER BY domain_ordre ASC, ordre ASC`
      ),
    ]);

  const subtypesByDomain = new Map<number, TaxonomySubType[]>();
  for (const row of subtypeRows) {
    const list = subtypesByDomain.get(row.domain_ordre) ?? [];
    list.push({
      ordre: row.ordre,
      labelFr: row.label_fr || undefined,
      labelAr: row.label_ar,
      active: row.active,
    });
    subtypesByDomain.set(row.domain_ordre, list);
  }

  return {
    groups: groupRows.map((row) => ({
      ordre: row.ordre,
      labelFr: row.label_fr,
      labelAr: row.label_ar,
      active: row.active,
    })),
    anomalyTypes: typeRows.map((row) => ({
      id: row.id,
      labelFr: row.label_fr,
      labelAr: row.label_ar,
      shortLabelAr: row.short_label_ar,
      color: row.color,
      active: row.active,
    })),
    epics: epicRows.map((row) => ({
      code: row.code,
      displayCode: row.display_code,
      label: row.label,
      fullName: row.full_name,
      missionsAr: parseJsonArray(row.missions_ar),
      missionsFr: parseJsonArray(row.missions_fr),
      scopeAr: row.scope_ar,
      scopeFr: row.scope_fr,
      allowedCirconscriptions: parseAllowedCirconscriptions(
        row.allowed_circonscriptions
      ),
      noteScope: row.note_scope ?? undefined,
      active: row.active,
    })),
    domains: domainRows.map((row) => ({
      ordre: row.ordre,
      groupeOrdre: row.group_ordre,
      labelFr: row.label_fr || undefined,
      domaineAr: row.domaine_ar,
      macroType: row.macro_type as AnomalyDomainMeta['macroType'],
      suggestedEpic: row.suggested_epic as AnomalyDomainMeta['suggestedEpic'],
      priority: (row.priority || 'normale') as AnomalyPriority,
      active: row.active,
      types: subtypesByDomain.get(row.ordre) ?? [],
    })),
  };
}

export async function ensureTaxonomySeed(db: QueryableDb): Promise<void> {
  const groupCount = await db.get<{ cnt: string | number }>(
    'SELECT COUNT(*)::int AS cnt FROM taxonomy_groups'
  );
  if (Number(groupCount?.cnt ?? 0) === 0) {
    for (const group of ANOMALY_GROUPS) {
      await db.run(
        `INSERT INTO taxonomy_groups (ordre, label_fr, label_ar)
         VALUES ($1, $2, $3) ON CONFLICT (ordre) DO NOTHING`,
        [group.ordre, group.labelFr, group.labelAr]
      );
    }
  }

  const typeCount = await db.get<{ cnt: string | number }>(
    'SELECT COUNT(*)::int AS cnt FROM taxonomy_types'
  );
  if (Number(typeCount?.cnt ?? 0) === 0) {
    for (const type of ANOMALY_TYPES) {
      await db.run(
        `INSERT INTO taxonomy_types
           (id, label_fr, label_ar, short_label_ar, color)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (id) DO NOTHING`,
        [type.id, type.labelFr, type.labelAr, type.shortLabelAr, type.color]
      );
    }
  }

  const epicCount = await db.get<{ cnt: string | number }>(
    'SELECT COUNT(*)::int AS cnt FROM taxonomy_epics'
  );
  if (Number(epicCount?.cnt ?? 0) < EPICS.length) {
    for (const epic of EPICS) {
      await db.run(
        `INSERT INTO taxonomy_epics
           (code, display_code, label, full_name, missions_ar, missions_fr,
            scope_ar, scope_fr, allowed_circonscriptions, note_scope)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9::jsonb, $10)
         ON CONFLICT (code) DO NOTHING`,
        [
          epic.code,
          epic.displayCode,
          epic.label,
          epic.fullName,
          JSON.stringify(epic.missionsAr ?? []),
          JSON.stringify(epic.missionsFr ?? []),
          epic.scopeAr ?? '',
          epic.scopeFr ?? '',
          JSON.stringify(epic.allowedCirconscriptions ?? 'all'),
          epic.noteScope ?? null,
        ]
      );
    }
  }

  const domainCount = await db.get<{ cnt: string | number }>(
    'SELECT COUNT(*)::int AS cnt FROM taxonomy_domains'
  );
  if (Number(domainCount?.cnt ?? 0) === 0) {
    for (const domain of ANOMALY_DOMAINS) {
      await db.run(
        `INSERT INTO taxonomy_domains
           (ordre, group_ordre, domaine_ar, macro_type, suggested_epic, priority)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (ordre) DO NOTHING`,
        [
          domain.ordre,
          domain.groupeOrdre,
          domain.domaineAr,
          domain.macroType,
          domain.suggestedEpic,
          getSuggestedPriorityForDomain(
            domain.groupeOrdre,
            domain.macroType,
            domain.ordre
          ),
        ]
      );
      for (const subtype of domain.types) {
        await db.run(
          `INSERT INTO taxonomy_subtypes (domain_ordre, ordre, label_ar)
           VALUES ($1, $2, $3)
           ON CONFLICT (domain_ordre, ordre) DO NOTHING`,
          [domain.ordre, subtype.ordre, subtype.labelAr]
        );
      }
    }
  }
}

export async function nextOrdre(
  db: QueryableDb,
  table: 'taxonomy_groups' | 'taxonomy_domains',
  column: 'ordre'
): Promise<number> {
  const row = await db.get<{ next: string | number | null }>(
    `SELECT COALESCE(MAX(${column}), 0) + 1 AS next FROM ${table}`
  );
  return Number(row?.next ?? 1);
}
