import {
  ANOMALY_TYPES,
  CIRCONSCRIPTIONS,
  EPICS,
} from '../data/anomaliesData';
import {
  ANOMALY_DOMAINS,
  ANOMALY_GROUPS,
  getDefaultTaxonomyForMacro,
  resolveAnomalyPriority,
} from '../data/anomalyTaxonomy';
import { getSocialPlatformLabel } from '../data/socialPagesData';
import {
  AnomalyPriority,
  AnomalyRecord,
  AnomalyTypeId,
  BreakdownRow,
  ChartSelectionConfig,
  CirconscriptionId,
  EpicCode,
  ReportAppearanceConfig,
  SocialPageRecord,
  SynthesisCustomConfig,
  TableSortMode,
  WeekId,
  WeekMeta,
} from '../types/anomaly';
import { createDefaultStatsConfig } from './crossStats';
import {
  addDaysIso,
  formatTodayFr,
  getCalendarWeeks,
  getCurrentWeekId,
  getTodayIso,
  getWeekDateBounds,
  getWeekIdForDate,
  getWeekMeta,
  isoToFrDate,
  parseAnyDateToIso,
} from './weekCalendar';

interface ResolvedTypeMeta {
  id: AnomalyTypeId;
  labelAr: string;
  shortLabelAr: string;
  labelFr: string;
  color: string;
}

interface ResolvedEpicMeta {
  code: EpicCode;
  displayCode: string;
  label: string;
}

interface ResolvedGroupMeta {
  ordre: number;
  labelFr: string;
  labelAr: string;
}

function resolveTypeMetas(records: AnomalyRecord[]): ResolvedTypeMeta[] {
  const map = new Map<AnomalyTypeId, ResolvedTypeMeta>(
    ANOMALY_TYPES.map((meta) => [meta.id, meta])
  );
  for (const record of records) {
    if (map.has(record.type)) continue;
    map.set(record.type, {
      id: record.type,
      labelAr: record.subTypeAr || record.domaineAr || record.type,
      shortLabelAr: record.subTypeAr || record.domaineAr || record.type,
      labelFr: record.domaineAr || record.subTypeAr || record.type,
      color: '#64748b',
    });
  }
  return Array.from(map.values());
}

function resolveEpicMetas(records: AnomalyRecord[]): ResolvedEpicMeta[] {
  const map = new Map<EpicCode, ResolvedEpicMeta>(
    EPICS.map((meta) => [
      meta.code,
      { code: meta.code, displayCode: meta.displayCode, label: meta.label },
    ])
  );
  for (const record of records) {
    if (map.has(record.epic)) continue;
    map.set(record.epic, {
      code: record.epic,
      displayCode: record.epic,
      label: record.epic,
    });
  }
  return Array.from(map.values());
}

const DOMAIN_PALETTE = [
  '#0284c7',
  '#0f766e',
  '#1d4ed8',
  '#d97706',
  '#be123c',
  '#7c3aed',
  '#059669',
  '#ea580c',
  '#4f46e5',
  '#0891b2',
];

const DOMAIN_BY_ORDRE = new Map(ANOMALY_DOMAINS.map((d) => [d.ordre, d]));
const DOMAIN_BY_AR = new Map(ANOMALY_DOMAINS.map((d) => [d.domaineAr.trim(), d]));
const TYPE_META_BY_ID = new Map(ANOMALY_TYPES.map((t) => [t.id, t]));
const GROUP_BY_ORDRE = new Map(ANOMALY_GROUPS.map((g) => [g.ordre, g]));

export function resolveRecordDomainMeta(record: AnomalyRecord): {
  ordre: number;
  domaineAr: string;
  groupeOrdre: number;
  macroType: AnomalyTypeId;
  subTypeAr: string;
  color: string;
} {
  const fallbackTax = getDefaultTaxonomyForMacro(record.type);
  const byOrdre =
    record.domaineOrdre !== undefined
      ? DOMAIN_BY_ORDRE.get(record.domaineOrdre)
      : undefined;
  const byAr =
    !byOrdre && record.domaineAr
      ? DOMAIN_BY_AR.get(record.domaineAr.trim())
      : undefined;
  const matched = byOrdre ?? byAr;
  const ordre = matched?.ordre ?? record.domaineOrdre ?? fallbackTax.domaineOrdre;
  const domaineAr = record.domaineAr?.trim() || matched?.domaineAr || fallbackTax.domaineAr;
  const groupeOrdre =
    record.groupeOrdre ?? matched?.groupeOrdre ?? fallbackTax.groupeOrdre;
  const macroType = matched?.macroType ?? record.type;
  const subTypeAr =
    record.subTypeAr?.trim() ||
    matched?.types.find((t) => t.ordre === record.subTypeOrdre)?.labelAr ||
    fallbackTax.subTypeAr;
  const typeColor = TYPE_META_BY_ID.get(macroType)?.color;
  const color = typeColor ?? DOMAIN_PALETTE[Math.abs(ordre) % DOMAIN_PALETTE.length];
  return { ordre, domaineAr, groupeOrdre, macroType, subTypeAr, color };
}

function resolveGroupMetas(records: AnomalyRecord[]): ResolvedGroupMeta[] {
  const map = new Map<number, ResolvedGroupMeta>(
    ANOMALY_GROUPS.map((group) => [group.ordre, group])
  );
  for (const record of records) {
    const ordre = resolveRecordDomainMeta(record).groupeOrdre;
    if (map.has(ordre)) continue;
    map.set(ordre, {
      ordre,
      labelFr: `Groupe ${ordre}`,
      labelAr: `Groupe ${ordre}`,
    });
  }
  return Array.from(map.values()).sort((a, b) => a.ordre - b.ordre);
}

export function parseFrDateToIso(rawDate: string | undefined): string | null {
  return parseAnyDateToIso(rawDate);
}

export function formatIsoToFr(isoDate: string): string {
  return isoToFrDate(isoDate);
}

export function getDateBoundsFromRecords(records: AnomalyRecord[]): {
  minIso: string;
  maxIso: string;
} {
  let minIso = '';
  let maxIso = '';
  for (const r of records) {
    const iso = parseFrDateToIso(r.reportedAt);
    if (!iso) continue;
    if (!minIso || iso < minIso) minIso = iso;
    if (!maxIso || iso > maxIso) maxIso = iso;
  }
  return {
    minIso: minIso || '2026-11-08',
    maxIso: maxIso || getTodayIso(),
  };
}

export function getPresetDateRange(
  records: AnomalyRecord[],
  days: number
): { dateFrom: string; dateTo: string } {
  const { minIso, maxIso } = getDateBoundsFromRecords(records);
  if (days <= 0) {
    return { dateFrom: minIso, dateTo: maxIso };
  }
  const fromCandidate = addDaysIso(maxIso, -(days - 1));
  return {
    dateFrom: fromCandidate < minIso ? minIso : fromCandidate,
    dateTo: maxIso,
  };
}

export type CalendarDatePreset =
  | 'today'
  | 'yesterday'
  | 'current_week'
  | 'last_7_days'
  | 'last_14_days'
  | 'last_30_days'
  | 'current_month'
  | 'previous_month'
  | 'all_to_today';

export function getCalendarPresetRange(
  preset: CalendarDatePreset,
  records: AnomalyRecord[] = [],
  refDate: Date = new Date()
): { dateFrom: string; dateTo: string } {
  const todayIso = getTodayIso(refDate);
  switch (preset) {
    case 'today':
      return { dateFrom: todayIso, dateTo: todayIso };
    case 'yesterday': {
      const y = addDaysIso(todayIso, -1);
      return { dateFrom: y, dateTo: y };
    }
    case 'current_week':
      return getWeekDateBounds(getCurrentWeekId(refDate));
    case 'last_7_days':
      return { dateFrom: addDaysIso(todayIso, -6), dateTo: todayIso };
    case 'last_14_days':
      return { dateFrom: addDaysIso(todayIso, -13), dateTo: todayIso };
    case 'last_30_days':
      return { dateFrom: addDaysIso(todayIso, -29), dateTo: todayIso };
    case 'current_month':
      return { dateFrom: `${todayIso.slice(0, 7)}-01`, dateTo: todayIso };
    case 'previous_month': {
      const year = refDate.getFullYear();
      const month = refDate.getMonth();
      const prevStart = new Date(Date.UTC(year, month - 1, 1))
        .toISOString()
        .slice(0, 10);
      const prevEnd = new Date(Date.UTC(year, month, 0))
        .toISOString()
        .slice(0, 10);
      return { dateFrom: prevStart, dateTo: prevEnd };
    }
    case 'all_to_today': {
      const bounds = getDateBoundsFromRecords(records);
      return {
        dateFrom: bounds.minIso < '2026-11-08' ? bounds.minIso : '2026-11-08',
        dateTo: bounds.maxIso > todayIso ? bounds.maxIso : todayIso,
      };
    }
  }
}

export function filterRecordsByDateRange(
  records: AnomalyRecord[],
  dateFrom: string,
  dateTo: string
): AnomalyRecord[] {
  const hasBoth = Boolean(dateFrom && dateTo);
  const normalizedFrom = hasBoth
    ? dateFrom <= dateTo
      ? dateFrom
      : dateTo
    : dateFrom;
  const normalizedTo = hasBoth
    ? dateFrom <= dateTo
      ? dateTo
      : dateFrom
    : dateTo;
  return records.filter((rec) => {
    const iso = parseFrDateToIso(rec.reportedAt);
    if (!iso) return false;
    if (normalizedFrom && iso < normalizedFrom) return false;
    if (normalizedTo && iso > normalizedTo) return false;
    return true;
  });
}

export function sortBreakdownRows<T extends string>(
  rows: BreakdownRow<T>[],
  sortMode: TableSortMode
): BreakdownRow<T>[] {
  const copy = [...rows];
  switch (sortMode) {
    case 'reported_asc':
      return copy.sort((a, b) => a.reported - b.reported || b.rate - a.rate);
    case 'treated_desc':
      return copy.sort((a, b) => b.treated - a.treated || b.reported - a.reported);
    case 'rate_desc':
      return copy.sort((a, b) => b.rate - a.rate || b.reported - a.reported);
    case 'rate_asc':
      return copy.sort((a, b) => a.rate - b.rate || b.reported - a.reported);
    case 'alpha_asc':
      return copy.sort((a, b) => a.label.localeCompare(b.label, 'fr'));
    case 'reported_desc':
    default:
      return copy.sort((a, b) => b.reported - a.reported || b.treated - a.treated);
  }
}

export function createDefaultChartSelectionConfig(): ChartSelectionConfig {
  return {
    circonscriptions: 'horizontal_bar',
    types: 'donut',
    epics: 'vertical_bar',
  };
}

export function createDefaultAppearanceConfig(): ReportAppearanceConfig {
  return {
    accentColor: '#1d4ed8',
    treatedColor: '#0d9488',
    untreatedColor: '#e11d48',
    sheetBgColor: '#ffffff',
    cardBgColor: '#f8fafc',
    textColor: '#0f172a',
    borderColor: '#e2e8f0',
    eyebrowText: "Cellule Technique de Numérisation · Wilaya d'Alger (16)",
    reportTitle: 'Synthèse hebdomadaire environnementale',
    subtitleText: 'Périmètre : Circonscriptions · EPIC',
    footerLeftText:
      "Cellule Technique de Numérisation · Wilaya d'Alger (16) · Synthèse Environnementale",
    density: 'comfortable',
    cornerStyle: 'rounded',
    fontFamily: 'sans',
    fontScale: 'md',
    showWilayaLogo: true,
    showHeroBanner: true,
    showNarrativeSummary: true,
    showSectionNumbers: true,
    showDeltas: true,
    showTauxColumn: true,
    showUntreatedColumn: false,
    showProgressBars: false,
    hideZeroRows: false,
    maxRowsPerTable: 0,
    showCharts: true,
    showHeaderBanner: true,
    showFooter: true,
    sectionTitles: {},
    sectionLayouts: {},
    visibleKpis: {
      total: true,
      treated: true,
      untreated: true,
      rate: true,
      social: false,
      photos: false,
      critical: false,
    },
    showCustomNote: false,
    customNoteTitle: 'Observations & Recommandations de la Cellule',
    customNoteBody: '',
    customNotePosition: 'bottom',
    showSignatureBlock: false,
    signatureLeftLabel: 'Le Chef de Cellule Technique',
    signatureRightLabel: 'Le Directeur / Visa Officiel',
  };
}

export interface WeeklyReportMetrics {
  weekMeta: WeekMeta;
  total: number;
  treated: number;
  inProgress: number;
  strictUntreated: number;
  untreated: number;
  rate: number;
  untreatedShare: number;
  criticalCount: number;
  socialCount: number;
  socialShare: number;
  photoBeforeCount: number;
  photoAfterCount: number;
  bothPhotosCount: number;
  deltaTotal: number | null;
  deltaTreated: number | null;
  deltaRatePts: number | null;
  byCirconscription: BreakdownRow<CirconscriptionId>[];
  byCommune: BreakdownRow<string>[];
  byType: BreakdownRow<AnomalyTypeId>[];
  byDomain: BreakdownRow<string>[];
  byGroup: BreakdownRow<string>[];
  bySubtype: BreakdownRow<string>[];
  byEpic: BreakdownRow<EpicCode>[];
}

export interface CustomSynthesisMetrics {
  title: string;
  periodSummary: string;
  total: number;
  treated: number;
  inProgress: number;
  strictUntreated: number;
  untreated: number;
  rate: number;
  untreatedShare: number;
  criticalCount: number;
  socialCount: number;
  socialShare: number;
  photoBeforeCount: number;
  photoAfterCount: number;
  bothPhotosCount: number;
  byCirconscription: BreakdownRow<CirconscriptionId>[];
  byCommune: BreakdownRow<string>[];
  byGroup: BreakdownRow<string>[];
  byType: BreakdownRow<AnomalyTypeId>[];
  byDomain: BreakdownRow<string>[];
  bySubtype: BreakdownRow<string>[];
  byEpic: BreakdownRow<EpicCode>[];
  byPriority: BreakdownRow<AnomalyPriority>[];
  bySocialPage: BreakdownRow<string>[];
  matchingRecords: AnomalyRecord[];
}

export function createDefaultCustomSynthesisConfig(
  activeWeek: WeekId = getCurrentWeekId()
): SynthesisCustomConfig {
  const bounds = getWeekDateBounds(activeWeek);
  return {
    enabled: false,
    customTitle: 'Synthèse personnalisée environnementale',
    dateRangeMode: 'week',
    dateFrom: bounds.dateFrom,
    dateTo: bounds.dateTo,
    weeks: [activeWeek],
    circonscriptions: [],
    communes: [],
    groupes: [],
    domaines: [],
    macroTypes: [],
    typeBreakdownLevel: 'macro',
    typesSectionOnlyDomaines: [],
    epics: [],
    priorities: [],
    statuses: [],
    socialFilter: 'all',
    sourcePageIds: [],
    tableSort: 'reported_desc',
    sectionOrder: [
      'circonscriptions',
      'communes',
      'types',
      'epics',
      'socialAndPhotos',
    ],
    charts: createDefaultChartSelectionConfig(),
    appearance: createDefaultAppearanceConfig(),
    showSections: {
      kpis: true,
      circonscriptions: true,
      communes: true,
      types: true,
      epics: true,
      socialAndPhotos: true,
    },
    statsConfig: createDefaultStatsConfig(),
  };
}

export function normalizeSynthesisCustomConfig(
  raw: Partial<SynthesisCustomConfig> | null | undefined,
  activeWeek: WeekId
): SynthesisCustomConfig {
  const base = createDefaultCustomSynthesisConfig(activeWeek);
  if (!raw || typeof raw !== 'object') return base;
  const rawApp = (raw.appearance ?? {}) as Partial<ReportAppearanceConfig>;
  return {
    ...base,
    ...raw,
    weeks: Array.isArray(raw.weeks) ? raw.weeks : base.weeks,
    circonscriptions: Array.isArray(raw.circonscriptions)
      ? raw.circonscriptions
      : base.circonscriptions,
    communes: Array.isArray(raw.communes) ? raw.communes : base.communes,
    groupes: Array.isArray(raw.groupes) ? raw.groupes : base.groupes,
    domaines: Array.isArray(raw.domaines) ? raw.domaines : base.domaines,
    macroTypes: Array.isArray(raw.macroTypes) ? raw.macroTypes : base.macroTypes,
    typesSectionOnlyDomaines: Array.isArray(raw.typesSectionOnlyDomaines)
      ? raw.typesSectionOnlyDomaines
      : base.typesSectionOnlyDomaines,
    epics: Array.isArray(raw.epics) ? raw.epics : base.epics,
    priorities: Array.isArray(raw.priorities) ? raw.priorities : base.priorities,
    statuses: Array.isArray(raw.statuses) ? raw.statuses : base.statuses,
    sourcePageIds: Array.isArray(raw.sourcePageIds)
      ? raw.sourcePageIds
      : base.sourcePageIds,
    sectionOrder:
      Array.isArray(raw.sectionOrder) && raw.sectionOrder.length > 0
        ? raw.sectionOrder
        : base.sectionOrder,
    charts: { ...base.charts, ...(raw.charts ?? {}) },
    showSections: { ...base.showSections, ...(raw.showSections ?? {}) },
    statsConfig: { ...base.statsConfig, ...(raw.statsConfig ?? {}) },
    appearance: {
      ...base.appearance,
      ...rawApp,
      sectionTitles: {
        ...base.appearance.sectionTitles,
        ...(rawApp.sectionTitles ?? {}),
      },
      sectionLayouts: {
        ...base.appearance.sectionLayouts,
        ...(rawApp.sectionLayouts ?? {}),
      },
      visibleKpis: {
        ...base.appearance.visibleKpis,
        ...(rawApp.visibleKpis ?? {}),
      },
    },
  };
}

export function applySynthesisScopeFilters(
  records: AnomalyRecord[],
  config: Pick<
    SynthesisCustomConfig,
    | 'circonscriptions'
    | 'communes'
    | 'groupes'
    | 'domaines'
    | 'macroTypes'
    | 'epics'
    | 'priorities'
    | 'statuses'
    | 'socialFilter'
    | 'sourcePageIds'
  >
): AnomalyRecord[] {
  const circSet = new Set(config.circonscriptions);
  const communeSet = new Set(config.communes);
  const groupSet = new Set(config.groupes);
  const domainSet = new Set(config.domaines);
  const macroSet = new Set(config.macroTypes);
  const epicSet = new Set(config.epics);
  const prioritySet = new Set(config.priorities);
  const statusSet = new Set(config.statuses);
  const pageSet = new Set(config.sourcePageIds);

  return records.filter((item) => {
    if (circSet.size > 0 && !circSet.has(item.circonscription)) return false;
    if (communeSet.size > 0 && !communeSet.has(item.commune)) return false;

    const resolvedDom = resolveRecordDomainMeta(item);
    if (groupSet.size > 0 && !groupSet.has(resolvedDom.groupeOrdre)) return false;
    if (domainSet.size > 0 && !domainSet.has(resolvedDom.ordre)) return false;
    if (macroSet.size > 0 && !macroSet.has(item.type)) return false;

    if (epicSet.size > 0 && !epicSet.has(item.epic)) return false;

    const itemPriority = resolveAnomalyPriority(item);
    if (prioritySet.size > 0 && !prioritySet.has(itemPriority)) return false;

    if (statusSet.size > 0 && !statusSet.has(item.status)) return false;

    const isSocial = Boolean(item.sourcePageId || item.sourceUrl);
    if (config.socialFilter === 'social_only' && !isSocial) return false;
    if (config.socialFilter === 'direct_only' && isSocial) return false;

    if (
      pageSet.size > 0 &&
      (!item.sourcePageId || !pageSet.has(item.sourcePageId))
    ) {
      return false;
    }

    return true;
  });
}

function buildDomainBreakdown(
  records: AnomalyRecord[],
  total: number,
  sortMode?: TableSortMode
): BreakdownRow<string>[] {
  const map = new Map<
    number,
    {
      ordre: number;
      label: string;
      subLabel: string;
      color: string;
      reported: number;
      treated: number;
      inProgress: number;
    }
  >();

  for (const item of records) {
    const dom = resolveRecordDomainMeta(item);
    const groupLabel = GROUP_BY_ORDRE.get(dom.groupeOrdre)?.labelFr ?? `Groupe ${dom.groupeOrdre}`;
    const existing = map.get(dom.ordre) ?? {
      ordre: dom.ordre,
      label: dom.domaineAr,
      subLabel: groupLabel,
      color: dom.color,
      reported: 0,
      treated: 0,
      inProgress: 0,
    };
    existing.reported += 1;
    if (item.status === 'treated') existing.treated += 1;
    if (item.status === 'in_progress') existing.inProgress += 1;
    map.set(dom.ordre, existing);
  }

  const rows: BreakdownRow<string>[] = Array.from(map.values()).map((d) => ({
    key: String(d.ordre),
    label: d.label,
    shortLabel: d.label,
    subLabel: d.subLabel,
    color: d.color,
    reported: d.reported,
    treated: d.treated,
    inProgress: d.inProgress,
    untreated: d.reported - d.treated,
    rate: d.reported > 0 ? (d.treated / d.reported) * 100 : 0,
    share: total > 0 ? (d.reported / total) * 100 : 0,
  }));

  return sortBreakdownRows(rows, sortMode ?? 'reported_desc');
}

function buildGroupBreakdown(
  records: AnomalyRecord[],
  total: number,
  sortMode?: TableSortMode
): BreakdownRow<string>[] {
  const rows: BreakdownRow<string>[] = resolveGroupMetas(records)
    .map((g, idx) => {
      const subset = records.filter(
        (a) => resolveRecordDomainMeta(a).groupeOrdre === g.ordre
      );
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      const ip = subset.filter((a) => a.status === 'in_progress').length;
      return {
        key: String(g.ordre),
        label: g.labelAr,
        shortLabel: g.labelAr,
        subLabel: g.labelFr,
        color: DOMAIN_PALETTE[idx % DOMAIN_PALETTE.length],
        reported: rep,
        treated: tr,
        inProgress: ip,
        untreated: rep - tr,
        rate: rep > 0 ? (tr / rep) * 100 : 0,
        share: total > 0 ? (rep / total) * 100 : 0,
      };
    })
    .filter((r) => r.reported > 0);
  return sortBreakdownRows(rows, sortMode ?? 'reported_desc');
}

function buildSubtypeBreakdown(
  records: AnomalyRecord[],
  total: number,
  sortMode?: TableSortMode
): BreakdownRow<string>[] {
  const map = new Map<
    string,
    {
      key: string;
      label: string;
      subLabel: string;
      color: string;
      reported: number;
      treated: number;
      inProgress: number;
    }
  >();

  for (const item of records) {
    const dom = resolveRecordDomainMeta(item);
    const key = `${dom.ordre}::${dom.subTypeAr}`;
    const existing = map.get(key) ?? {
      key,
      label: `${dom.domaineAr} — ${dom.subTypeAr}`,
      subLabel: dom.domaineAr,
      color: dom.color,
      reported: 0,
      treated: 0,
      inProgress: 0,
    };
    existing.reported += 1;
    if (item.status === 'treated') existing.treated += 1;
    if (item.status === 'in_progress') existing.inProgress += 1;
    map.set(key, existing);
  }

  const rows: BreakdownRow<string>[] = Array.from(map.values()).map((s) => ({
    key: s.key,
    label: s.label,
    shortLabel: s.label,
    subLabel: s.subLabel,
    color: s.color,
    reported: s.reported,
    treated: s.treated,
    inProgress: s.inProgress,
    untreated: s.reported - s.treated,
    rate: s.reported > 0 ? (s.treated / s.reported) * 100 : 0,
    share: total > 0 ? (s.reported / total) * 100 : 0,
  }));

  return sortBreakdownRows(rows, sortMode ?? 'reported_desc');
}

function buildWeeklyMetricsFromRecords(
  records: AnomalyRecord[],
  weekMeta: WeekMeta,
  deltaTotal: number | null,
  deltaTreated: number | null,
  deltaRatePts: number | null,
  sortMode?: TableSortMode
): WeeklyReportMetrics {
  const total = records.length;
  const treated = records.filter((a) => a.status === 'treated').length;
  const inProgress = records.filter((a) => a.status === 'in_progress').length;
  const strictUntreated = records.filter((a) => a.status === 'untreated').length;
  const untreated = total - treated;
  const rate = total > 0 ? (treated / total) * 100 : 0;
  const untreatedShare = total > 0 ? (untreated / total) * 100 : 0;
  const criticalCount = records.filter(
    (a) => resolveAnomalyPriority(a) === 'critique'
  ).length;
  const socialCount = records.filter((a) =>
    Boolean(a.sourcePageId || a.sourceUrl)
  ).length;
  const socialShare = total > 0 ? (socialCount / total) * 100 : 0;
  const photoBeforeCount = records.filter((a) => Boolean(a.photoBefore)).length;
  const photoAfterCount = records.filter((a) => Boolean(a.photoAfter)).length;
  const bothPhotosCount = records.filter((a) =>
    Boolean(a.photoBefore && a.photoAfter)
  ).length;

  const rawCircs: BreakdownRow<CirconscriptionId>[] = CIRCONSCRIPTIONS.map(
    (meta) => {
      const subset = records.filter((a) => a.circonscription === meta.id);
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      const ip = subset.filter((a) => a.status === 'in_progress').length;
      return {
        key: meta.id,
        label: meta.label,
        shortLabel: meta.shortLabel,
        reported: rep,
        treated: tr,
        inProgress: ip,
        untreated: rep - tr,
        rate: rep > 0 ? (tr / rep) * 100 : 0,
        share: total > 0 ? (rep / total) * 100 : 0,
      };
    }
  );

  const rawTypes: BreakdownRow<AnomalyTypeId>[] = resolveTypeMetas(records).map(
    (meta) => {
      const subset = records.filter((a) => a.type === meta.id);
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      const ip = subset.filter((a) => a.status === 'in_progress').length;
      return {
        key: meta.id,
        label: meta.labelAr,
        shortLabel: meta.shortLabelAr,
        subLabel: meta.labelFr,
        color: meta.color,
        reported: rep,
        treated: tr,
        inProgress: ip,
        untreated: rep - tr,
        rate: rep > 0 ? (tr / rep) * 100 : 0,
        share: total > 0 ? (rep / total) * 100 : 0,
      };
    }
  );

  const rawEpics: BreakdownRow<EpicCode>[] = resolveEpicMetas(records).map(
    (meta) => {
      const subset = records.filter((a) => a.epic === meta.code);
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      const ip = subset.filter((a) => a.status === 'in_progress').length;
      return {
        key: meta.code,
        label: meta.displayCode,
        shortLabel: meta.displayCode,
        subLabel: meta.label,
        reported: rep,
        treated: tr,
        inProgress: ip,
        untreated: rep - tr,
        rate: rep > 0 ? (tr / rep) * 100 : 0,
        share: total > 0 ? (rep / total) * 100 : 0,
      };
    }
  );

  const communeMap = new Map<
    string,
    { circLabel: string; reported: number; treated: number; inProgress: number }
  >();
  const circLabelById = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c.label]));
  for (const item of records) {
    const key = (item.commune || '').trim() || 'Non précisée';
    const existing = communeMap.get(key) ?? {
      circLabel: circLabelById.get(item.circonscription) ?? item.circonscription,
      reported: 0,
      treated: 0,
      inProgress: 0,
    };
    existing.reported += 1;
    if (item.status === 'treated') existing.treated += 1;
    if (item.status === 'in_progress') existing.inProgress += 1;
    communeMap.set(key, existing);
  }
  const rawCommunes: BreakdownRow<string>[] = Array.from(communeMap.entries())
    .map(([communeName, stats]) => ({
      key: communeName,
      label: communeName,
      subLabel: stats.circLabel,
      reported: stats.reported,
      treated: stats.treated,
      inProgress: stats.inProgress,
      untreated: stats.reported - stats.treated,
      rate: stats.reported > 0 ? (stats.treated / stats.reported) * 100 : 0,
      share: total > 0 ? (stats.reported / total) * 100 : 0,
    }))
    .sort((a, b) => b.reported - a.reported || a.label.localeCompare(b.label, 'fr'));

  return {
    weekMeta,
    total,
    treated,
    inProgress,
    strictUntreated,
    untreated,
    rate,
    untreatedShare,
    criticalCount,
    socialCount,
    socialShare,
    photoBeforeCount,
    photoAfterCount,
    bothPhotosCount,
    deltaTotal,
    deltaTreated,
    deltaRatePts,
    byCirconscription: sortMode
      ? sortBreakdownRows(rawCircs, sortMode)
      : rawCircs,
    byCommune: sortMode
      ? sortBreakdownRows(rawCommunes, sortMode)
      : rawCommunes,
    byType: sortMode ? sortBreakdownRows(rawTypes, sortMode) : rawTypes,
    byDomain: buildDomainBreakdown(records, total, sortMode),
    byGroup: buildGroupBreakdown(records, total, sortMode),
    bySubtype: buildSubtypeBreakdown(records, total, sortMode),
    byEpic: sortMode ? sortBreakdownRows(rawEpics, sortMode) : rawEpics,
  };
}

export type SynthesisScopeFilter = Pick<
  SynthesisCustomConfig,
  | 'circonscriptions'
  | 'communes'
  | 'groupes'
  | 'domaines'
  | 'macroTypes'
  | 'epics'
  | 'priorities'
  | 'statuses'
  | 'socialFilter'
  | 'sourcePageIds'
>;

export function computeWeeklyReport(
  allAnomalies: AnomalyRecord[],
  weekId: WeekId,
  sortMode?: TableSortMode,
  scopeFilter?: SynthesisScopeFilter
): WeeklyReportMetrics {
  const weekMeta = getWeekMeta(weekId);
  const rawWeekRecords = allAnomalies.filter((a) => a.week === weekId);
  const weekRecords = scopeFilter
    ? applySynthesisScopeFilters(rawWeekRecords, scopeFilter)
    : rawWeekRecords;
  const total = weekRecords.length;
  const treated = weekRecords.filter((a) => a.status === 'treated').length;
  const rate = total > 0 ? (treated / total) * 100 : 0;

  let deltaTotal: number | null = null;
  let deltaTreated: number | null = null;
  let deltaRatePts: number | null = null;

  if (weekMeta.previousWeekId) {
    const rawPrevRecords = allAnomalies.filter(
      (a) => a.week === weekMeta.previousWeekId
    );
    const prevRecords = scopeFilter
      ? applySynthesisScopeFilters(rawPrevRecords, scopeFilter)
      : rawPrevRecords;
    const prevTotal = prevRecords.length;
    const prevTreated = prevRecords.filter((a) => a.status === 'treated').length;
    const prevRate = prevTotal > 0 ? (prevTreated / prevTotal) * 100 : 0;
    deltaTotal = total - prevTotal;
    deltaTreated = treated - prevTreated;
    deltaRatePts = rate - prevRate;
  }

  return buildWeeklyMetricsFromRecords(
    weekRecords,
    weekMeta,
    deltaTotal,
    deltaTreated,
    deltaRatePts,
    sortMode
  );
}

export function computeReportForWeeks(
  allAnomalies: AnomalyRecord[],
  weeks: WeekId[],
  sortMode?: TableSortMode,
  scopeFilter?: SynthesisScopeFilter
): WeeklyReportMetrics {
  if (weeks.length === 1) {
    return computeWeeklyReport(allAnomalies, weeks[0], sortMode, scopeFilter);
  }
  const dynamicWeeks = getCalendarWeeks(
    new Date(),
    allAnomalies.map((a) => a.week)
  );
  const weekSet = new Set(weeks);
  const rawRecords =
    weekSet.size === 0
      ? allAnomalies
      : allAnomalies.filter((a) => weekSet.has(a.week));
  const filtered = scopeFilter
    ? applySynthesisScopeFilters(rawRecords, scopeFilter)
    : rawRecords;

  const isAll = weekSet.size === 0 || weekSet.size >= dynamicWeeks.length;
  const matchedWeeks = dynamicWeeks.filter((w) => weekSet.has(w.id));
  const latestWeek = matchedWeeks[0] ?? dynamicWeeks[0];
  const earliestWeek =
    matchedWeeks[matchedWeeks.length - 1] ?? dynamicWeeks[dynamicWeeks.length - 1];
  const meta: WeekMeta = {
    id: latestWeek.id,
    label: isAll
      ? 'Toutes semaines'
      : matchedWeeks.map((w) => w.id).join(' · '),
    periodLabel: isAll
      ? `Toutes semaines (${earliestWeek.id} – ${latestWeek.id})`
      : matchedWeeks.map((w) => `${w.id} (${w.periodLabel})`).join(' · '),
    consolidatedDate: latestWeek.consolidatedDate,
    previousWeekId: null,
    previousWeekLabel: null,
  };
  return buildWeeklyMetricsFromRecords(
    filtered,
    meta,
    null,
    null,
    null,
    sortMode
  );
}

export function computeReportForDateRange(
  allAnomalies: AnomalyRecord[],
  dateFrom: string,
  dateTo: string,
  sortMode?: TableSortMode,
  scopeFilter?: SynthesisScopeFilter
): WeeklyReportMetrics {
  const rawFiltered = filterRecordsByDateRange(allAnomalies, dateFrom, dateTo);
  const filtered = scopeFilter
    ? applySynthesisScopeFilters(rawFiltered, scopeFilter)
    : rawFiltered;
  const hasBoth = Boolean(dateFrom && dateTo);
  const fromIso = hasBoth ? (dateFrom <= dateTo ? dateFrom : dateTo) : dateFrom;
  const toIso = hasBoth ? (dateFrom <= dateTo ? dateTo : dateFrom) : dateTo;
  const fromFr = fromIso ? formatIsoToFr(fromIso) : '…';
  const toFr = toIso ? formatIsoToFr(toIso) : '…';
  const rangeMeta: WeekMeta = {
    id: getWeekIdForDate(toIso || fromIso || getTodayIso()),
    label: 'Plage personnalisée',
    periodLabel:
      hasBoth && fromFr === toFr
        ? `Le ${fromFr}`
        : !dateFrom && dateTo
          ? `Jusqu'au ${toFr}`
          : dateFrom && !dateTo
            ? `À partir du ${fromFr}`
            : `Du ${fromFr} au ${toFr}`,
    consolidatedDate: toIso ? toFr : formatTodayFr(),
    previousWeekId: null,
    previousWeekLabel: null,
  };
  return buildWeeklyMetricsFromRecords(
    filtered,
    rangeMeta,
    null,
    null,
    null,
    sortMode
  );
}

export function computeCustomSynthesis(
  allAnomalies: AnomalyRecord[],
  socialPages: SocialPageRecord[],
  config: SynthesisCustomConfig
): CustomSynthesisMetrics {
  const weekSet = new Set(config.weeks);

  const dateFilteredPool =
    config.dateRangeMode === 'custom_dates'
      ? filterRecordsByDateRange(allAnomalies, config.dateFrom, config.dateTo)
      : allAnomalies.filter(
          (item) => weekSet.size === 0 || weekSet.has(item.week)
        );

  const matchingRecords = applySynthesisScopeFilters(dateFilteredPool, config);

  const total = matchingRecords.length;
  const treated = matchingRecords.filter((a) => a.status === 'treated').length;
  const inProgress = matchingRecords.filter((a) => a.status === 'in_progress').length;
  const strictUntreated = matchingRecords.filter((a) => a.status === 'untreated').length;
  const untreated = total - treated;
  const rate = total > 0 ? (treated / total) * 100 : 0;
  const untreatedShare = total > 0 ? (untreated / total) * 100 : 0;
  const criticalCount = matchingRecords.filter(
    (a) => resolveAnomalyPriority(a) === 'critique'
  ).length;

  const socialCount = matchingRecords.filter(
    (a) => Boolean(a.sourcePageId || a.sourceUrl)
  ).length;
  const socialShare = total > 0 ? (socialCount / total) * 100 : 0;
  const photoBeforeCount = matchingRecords.filter((a) =>
    Boolean(a.photoBefore)
  ).length;
  const photoAfterCount = matchingRecords.filter((a) =>
    Boolean(a.photoAfter)
  ).length;
  const bothPhotosCount = matchingRecords.filter(
    (a) => Boolean(a.photoBefore && a.photoAfter)
  ).length;

  const byCirconscription: BreakdownRow<CirconscriptionId>[] = CIRCONSCRIPTIONS.map(
    (meta) => {
      const subset = matchingRecords.filter(
        (a) => a.circonscription === meta.id
      );
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      return {
        key: meta.id,
        label: meta.label,
        shortLabel: meta.shortLabel,
        subLabel: meta.labelAr,
        reported: rep,
        treated: tr,
        untreated: rep - tr,
        rate: rep > 0 ? (tr / rep) * 100 : 0,
        share: total > 0 ? (rep / total) * 100 : 0,
      };
    }
  )
    .filter((r) => r.reported > 0)
    .sort((a, b) => b.reported - a.reported);

  const communeMap = new Map<
    string,
    { circLabel: string; reported: number; treated: number }
  >();
  const circLabelMap = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c.label]));
  for (const item of matchingRecords) {
    const existing = communeMap.get(item.commune) ?? {
      circLabel: circLabelMap.get(item.circonscription) ?? item.circonscription,
      reported: 0,
      treated: 0,
    };
    existing.reported += 1;
    if (item.status === 'treated') existing.treated += 1;
    communeMap.set(item.commune, existing);
  }
  const byCommune: BreakdownRow<string>[] = Array.from(communeMap.entries())
    .map(([communeName, stats]) => ({
      key: communeName,
      label: communeName,
      subLabel: stats.circLabel,
      reported: stats.reported,
      treated: stats.treated,
      untreated: stats.reported - stats.treated,
      rate: stats.reported > 0 ? (stats.treated / stats.reported) * 100 : 0,
      share: total > 0 ? (stats.reported / total) * 100 : 0,
    }))
    .sort((a, b) => b.reported - a.reported);

  const byGroup: BreakdownRow<string>[] = resolveGroupMetas(matchingRecords).map((g) => {
    const subset = matchingRecords.filter((a) => {
      const tax = getDefaultTaxonomyForMacro(a.type);
      return (a.groupeOrdre ?? tax.groupeOrdre) === g.ordre;
    });
    const rep = subset.length;
    const tr = subset.filter((a) => a.status === 'treated').length;
    return {
      key: String(g.ordre),
      label: g.labelFr,
      subLabel: g.labelAr,
      reported: rep,
      treated: tr,
      untreated: rep - tr,
      rate: rep > 0 ? (tr / rep) * 100 : 0,
      share: total > 0 ? (rep / total) * 100 : 0,
    };
  })
    .filter((r) => r.reported > 0)
    .sort((a, b) => b.reported - a.reported);

  const byType: BreakdownRow<AnomalyTypeId>[] = resolveTypeMetas(matchingRecords).map((meta) => {
    const subset = matchingRecords.filter((a) => a.type === meta.id);
    const rep = subset.length;
    const tr = subset.filter((a) => a.status === 'treated').length;
    return {
      key: meta.id,
      label: meta.labelAr,
      shortLabel: meta.shortLabelAr,
      subLabel: meta.labelFr,
      color: meta.color,
      reported: rep,
      treated: tr,
      untreated: rep - tr,
      rate: rep > 0 ? (tr / rep) * 100 : 0,
      share: total > 0 ? (rep / total) * 100 : 0,
    };
  });

  const byEpic: BreakdownRow<EpicCode>[] = resolveEpicMetas(matchingRecords).map((meta) => {
    const subset = matchingRecords.filter((a) => a.epic === meta.code);
    const rep = subset.length;
    const tr = subset.filter((a) => a.status === 'treated').length;
    return {
      key: meta.code,
      label: meta.displayCode,
      shortLabel: meta.displayCode,
      subLabel: meta.label,
      reported: rep,
      treated: tr,
      untreated: rep - tr,
      rate: rep > 0 ? (tr / rep) * 100 : 0,
      share: total > 0 ? (rep / total) * 100 : 0,
    };
  })
    .filter((r) => r.reported > 0)
    .sort((a, b) => b.reported - a.reported);

  const priorityMeta: { id: AnomalyPriority; label: string; color: string }[] = [
    { id: 'critique', label: 'Critique', color: '#e11d48' },
    { id: 'haute', label: 'Haute', color: '#d97706' },
    { id: 'normale', label: 'Normale', color: '#0d9488' },
  ];
  const byPriority: BreakdownRow<AnomalyPriority>[] = priorityMeta.map((p) => {
    const subset = matchingRecords.filter(
      (a) => resolveAnomalyPriority(a) === p.id
    );
    const rep = subset.length;
    const tr = subset.filter((a) => a.status === 'treated').length;
    return {
      key: p.id,
      label: p.label,
      color: p.color,
      reported: rep,
      treated: tr,
      untreated: rep - tr,
      rate: rep > 0 ? (tr / rep) * 100 : 0,
      share: total > 0 ? (rep / total) * 100 : 0,
    };
  });

  const bySocialPage: BreakdownRow<string>[] = socialPages
    .map((page) => {
      const subset = matchingRecords.filter((a) => a.sourcePageId === page.id);
      const rep = subset.length;
      const tr = subset.filter((a) => a.status === 'treated').length;
      const circLabel = page.circonscription
        ? circLabelMap.get(page.circonscription) ?? page.circonscription
        : "Wilaya d'Alger";
      return {
        key: page.id,
        label: page.name,
        shortLabel: getSocialPlatformLabel(page.platform),
        subLabel: page.commune ? `${circLabel} · ${page.commune}` : circLabel,
        reported: rep,
        treated: tr,
        untreated: rep - tr,
        rate: rep > 0 ? (tr / rep) * 100 : 0,
        share: total > 0 ? (rep / total) * 100 : 0,
      };
    })
    .filter((r) => r.reported > 0)
    .sort((a, b) => b.reported - a.reported);

  const sortMode = config.tableSort ?? 'reported_desc';

  const hasBothDates = Boolean(config.dateFrom && config.dateTo);
  const normFrom = hasBothDates
    ? config.dateFrom <= config.dateTo
      ? config.dateFrom
      : config.dateTo
    : config.dateFrom;
  const normTo = hasBothDates
    ? config.dateFrom <= config.dateTo
      ? config.dateTo
      : config.dateFrom
    : config.dateTo;

  const dynamicWeeks = getCalendarWeeks(
    new Date(),
    allAnomalies.map((a) => a.week)
  );
  const firstDyn = dynamicWeeks[dynamicWeeks.length - 1];
  const lastDyn = dynamicWeeks[0];

  const selectedWeeks =
    config.dateRangeMode === 'custom_dates'
      ? hasBothDates && normFrom === normTo
        ? `Le ${formatIsoToFr(normFrom)}`
        : !normFrom && normTo
          ? `Jusqu'au ${formatIsoToFr(normTo)}`
          : normFrom && !normTo
            ? `À partir du ${formatIsoToFr(normFrom)}`
            : `Du ${formatIsoToFr(normFrom)} au ${formatIsoToFr(normTo)}`
      : config.weeks.length === 0 || config.weeks.length >= dynamicWeeks.length
      ? `Toutes semaines (${firstDyn?.id ?? 'S46'} – ${lastDyn?.id ?? getCurrentWeekId()})`
      : dynamicWeeks
          .filter((w) => weekSet.has(w.id))
          .map((w) => `${w.id} (${w.periodLabel})`)
          .join(' · ');

  const byDomain = buildDomainBreakdown(
    matchingRecords,
    total,
    config.tableSort
  );
  const bySubtype = buildSubtypeBreakdown(
    matchingRecords,
    total,
    config.tableSort
  );

  return {
    title:
      config.customTitle.trim() || 'Synthèse personnalisée environnementale',
    periodSummary: selectedWeeks,
    total,
    treated,
    inProgress,
    strictUntreated,
    untreated,
    rate,
    untreatedShare,
    criticalCount,
    socialCount,
    socialShare,
    photoBeforeCount,
    photoAfterCount,
    bothPhotosCount,
    byCirconscription: sortBreakdownRows(byCirconscription, sortMode),
    byCommune: sortBreakdownRows(byCommune, sortMode),
    byGroup: sortBreakdownRows(byGroup, sortMode),
    byType: sortBreakdownRows(byType, sortMode),
    byDomain,
    bySubtype,
    byEpic: sortBreakdownRows(byEpic, sortMode),
    byPriority,
    bySocialPage: sortBreakdownRows(bySocialPage, sortMode),
    matchingRecords,
  };
}

export function exportAnomaliesCsv(
  records: AnomalyRecord[],
  weekId: WeekId,
  socialPages: SocialPageRecord[] = []
): void {
  const circMap = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c.label]));
  const typeMap = new Map(ANOMALY_TYPES.map((t) => [t.id, t]));
  const epicMap = new Map(EPICS.map((e) => [e.code, e.displayCode]));
  const groupMap = new Map(ANOMALY_GROUPS.map((g) => [g.ordre, g]));
  const pageMap = new Map(socialPages.map((p) => [p.id, p]));
  const headers = [
    'Référence',
    'Semaine',
    'Circonscription Administrative',
    'Commune',
    'Localisation',
    'Groupe (FR)',
    'Groupe (AR)',
    'Domaine (AR)',
    "Type d'anomalie (AR)",
    'Catégorie Synthèse (FR)',
    'EPIC',
    'Priorité',
    'Statut',
    'Page Réseau Social',
    'Lien Publication',
    'Photo Avant',
    'Photo Après',
    'Date Signalement',
    'Date Clôture',
    'Observations',
  ];

  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;

  const priorityLabelMap = {
    critique: 'Critique',
    haute: 'Haute',
    normale: 'Normale',
  } as const;

  const rows = (
    weekId === 'ALL'
      ? records
      : records.filter((r) => r.week === weekId)
  ).map((r) => {
      const tMeta = typeMap.get(r.type);
      const fallbackTax = getDefaultTaxonomyForMacro(r.type);
      const groupe = groupMap.get(r.groupeOrdre ?? fallbackTax.groupeOrdre);
      const prio = resolveAnomalyPriority(r);
      const page = r.sourcePageId ? pageMap.get(r.sourcePageId) : undefined;
      return [
        r.reference,
        r.week,
        circMap.get(r.circonscription) ?? r.circonscription,
        r.commune,
        r.location,
        groupe?.labelFr ?? `Groupe ${r.groupeOrdre ?? fallbackTax.groupeOrdre}`,
        groupe?.labelAr ?? `Groupe ${r.groupeOrdre ?? fallbackTax.groupeOrdre}`,
        r.domaineAr ?? fallbackTax.domaineAr,
        r.subTypeAr ?? tMeta?.labelAr ?? r.type,
        tMeta?.labelFr ?? r.domaineAr ?? r.type,
        epicMap.get(r.epic) ?? r.epic,
        priorityLabelMap[prio],
        r.status === 'treated'
          ? 'Traité'
          : r.status === 'in_progress'
          ? 'En cours'
          : 'Non traité',
        page ? `${page.name} (${getSocialPlatformLabel(page.platform)})` : '',
        r.sourceUrl ?? '',
        r.photoBefore ? 'Oui' : 'Non',
        r.photoAfter ? 'Oui' : 'Non',
        r.reportedAt,
        r.resolvedAt ?? '',
        r.notes,
      ]
        .map(escape)
        .join(';');
    });

  const csvContent = '\uFEFF' + [headers.map(escape).join(';'), ...rows].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `synthese_anomalies_${weekId}_alger.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
