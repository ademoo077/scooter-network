import {
  ANOMALY_TYPES,
  CIRCONSCRIPTIONS,
  EPICS,
  WEEKS,
} from '../data/anomaliesData';
import {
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

function resolveGroupMetas(records: AnomalyRecord[]): ResolvedGroupMeta[] {
  const map = new Map<number, ResolvedGroupMeta>(
    ANOMALY_GROUPS.map((group) => [group.ordre, group])
  );
  for (const record of records) {
    const ordre =
      record.groupeOrdre ?? getDefaultTaxonomyForMacro(record.type).groupeOrdre;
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
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const frMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!frMatch) return null;
  const [, dd, mm, yyyy] = frMatch;
  const month = Number(mm);
  const day = Number(dd);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${yyyy}-${mm}-${dd}`;
}

export function formatIsoToFr(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function addDaysUtcIso(isoDate: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const dt = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays)
  );
  return dt.toISOString().slice(0, 10);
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
    maxIso: maxIso || '2026-11-28',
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
  const fromCandidate = addDaysUtcIso(maxIso, -(days - 1));
  return {
    dateFrom: fromCandidate < minIso ? minIso : fromCandidate,
    dateTo: maxIso,
  };
}

export function filterRecordsByDateRange(
  records: AnomalyRecord[],
  dateFrom: string,
  dateTo: string
): AnomalyRecord[] {
  const normalizedFrom = dateFrom <= dateTo ? dateFrom : dateTo;
  const normalizedTo = dateFrom <= dateTo ? dateTo : dateFrom;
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
    showSectionNumbers: true,
    showDeltas: true,
    showTauxColumn: true,
    showCharts: true,
    showHeaderBanner: true,
    showFooter: true,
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
  deltaTotal: number | null;
  deltaTreated: number | null;
  deltaRatePts: number | null;
  byCirconscription: BreakdownRow<CirconscriptionId>[];
  byType: BreakdownRow<AnomalyTypeId>[];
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
  socialCount: number;
  socialShare: number;
  photoBeforeCount: number;
  photoAfterCount: number;
  bothPhotosCount: number;
  byCirconscription: BreakdownRow<CirconscriptionId>[];
  byCommune: BreakdownRow<string>[];
  byGroup: BreakdownRow<string>[];
  byType: BreakdownRow<AnomalyTypeId>[];
  byEpic: BreakdownRow<EpicCode>[];
  byPriority: BreakdownRow<AnomalyPriority>[];
  bySocialPage: BreakdownRow<string>[];
  matchingRecords: AnomalyRecord[];
}

export function createDefaultCustomSynthesisConfig(
  activeWeek: WeekId
): SynthesisCustomConfig {
  return {
    enabled: false,
    customTitle: 'Synthèse personnalisée environnementale',
    dateRangeMode: 'week',
    dateFrom: '2026-11-22',
    dateTo: '2026-11-28',
    weeks: [activeWeek],
    circonscriptions: [],
    communes: [],
    groupes: [],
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

  const rawTypes: BreakdownRow<AnomalyTypeId>[] = resolveTypeMetas(records).map((meta) => {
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
  });

  const rawEpics: BreakdownRow<EpicCode>[] = resolveEpicMetas(records).map((meta) => {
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
  });

  return {
    weekMeta,
    total,
    treated,
    inProgress,
    strictUntreated,
    untreated,
    rate,
    untreatedShare,
    deltaTotal,
    deltaTreated,
    deltaRatePts,
    byCirconscription: sortMode
      ? sortBreakdownRows(rawCircs, sortMode)
      : rawCircs,
    byType: sortMode ? sortBreakdownRows(rawTypes, sortMode) : rawTypes,
    byEpic: sortMode ? sortBreakdownRows(rawEpics, sortMode) : rawEpics,
  };
}

export function computeWeeklyReport(
  allAnomalies: AnomalyRecord[],
  weekId: WeekId,
  sortMode?: TableSortMode
): WeeklyReportMetrics {
  const weekMeta = WEEKS.find((w) => w.id === weekId) ?? WEEKS[0];
  const weekRecords = allAnomalies.filter((a) => a.week === weekId);
  const total = weekRecords.length;
  const treated = weekRecords.filter((a) => a.status === 'treated').length;
  const rate = total > 0 ? (treated / total) * 100 : 0;

  let deltaTotal: number | null = null;
  let deltaTreated: number | null = null;
  let deltaRatePts: number | null = null;

  if (weekMeta.previousWeekId) {
    const prevRecords = allAnomalies.filter(
      (a) => a.week === weekMeta.previousWeekId
    );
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

export function computeReportForDateRange(
  allAnomalies: AnomalyRecord[],
  dateFrom: string,
  dateTo: string,
  sortMode?: TableSortMode
): WeeklyReportMetrics {
  const filtered = filterRecordsByDateRange(allAnomalies, dateFrom, dateTo);
  const fromIso = dateFrom <= dateTo ? dateFrom : dateTo;
  const toIso = dateFrom <= dateTo ? dateTo : dateFrom;
  const fromFr = formatIsoToFr(fromIso);
  const toFr = formatIsoToFr(toIso);
  const rangeMeta: WeekMeta = {
    id: 'S48',
    label: 'Plage personnalisée',
    periodLabel: fromFr === toFr ? `Le ${fromFr}` : `Du ${fromFr} au ${toFr}`,
    consolidatedDate: toFr,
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
  const circSet = new Set(config.circonscriptions);
  const communeSet = new Set(config.communes);
  const groupSet = new Set(config.groupes);
  const epicSet = new Set(config.epics);
  const prioritySet = new Set(config.priorities);
  const statusSet = new Set(config.statuses);
  const pageSet = new Set(config.sourcePageIds);

  const dateFilteredPool =
    config.dateRangeMode === 'custom_dates'
      ? filterRecordsByDateRange(allAnomalies, config.dateFrom, config.dateTo)
      : allAnomalies;

  const matchingRecords = dateFilteredPool.filter((item) => {
    if (
      config.dateRangeMode !== 'custom_dates' &&
      weekSet.size > 0 &&
      !weekSet.has(item.week)
    ) {
      return false;
    }
    if (circSet.size > 0 && !circSet.has(item.circonscription)) return false;
    if (communeSet.size > 0 && !communeSet.has(item.commune)) return false;

    const tax = getDefaultTaxonomyForMacro(item.type);
    const itemGroup = item.groupeOrdre ?? tax.groupeOrdre;
    if (groupSet.size > 0 && !groupSet.has(itemGroup)) return false;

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

  const total = matchingRecords.length;
  const treated = matchingRecords.filter((a) => a.status === 'treated').length;
  const inProgress = matchingRecords.filter((a) => a.status === 'in_progress').length;
  const strictUntreated = matchingRecords.filter((a) => a.status === 'untreated').length;
  const untreated = total - treated;
  const rate = total > 0 ? (treated / total) * 100 : 0;
  const untreatedShare = total > 0 ? (untreated / total) * 100 : 0;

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
      return {
        key: page.id,
        label: page.name,
        shortLabel: getSocialPlatformLabel(page.platform),
        subLabel: `${circLabelMap.get(page.circonscription) ?? page.circonscription} · ${page.commune}`,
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

  const selectedWeeks =
    config.dateRangeMode === 'custom_dates'
      ? config.dateFrom === config.dateTo
        ? `Le ${formatIsoToFr(config.dateFrom)}`
        : `Du ${formatIsoToFr(config.dateFrom)} au ${formatIsoToFr(config.dateTo)}`
      : config.weeks.length === 0 || config.weeks.length === WEEKS.length
      ? 'Toutes semaines (S46 – S48)'
      : WEEKS.filter((w) => weekSet.has(w.id))
          .map((w) => `${w.id} (${w.periodLabel})`)
          .join(' · ');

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
    socialCount,
    socialShare,
    photoBeforeCount,
    photoAfterCount,
    bothPhotosCount,
    byCirconscription: sortBreakdownRows(byCirconscription, sortMode),
    byCommune: sortBreakdownRows(byCommune, sortMode),
    byGroup: sortBreakdownRows(byGroup, sortMode),
    byType: sortBreakdownRows(byType, sortMode),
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

  const rows = records
    .filter((r) => r.week === weekId)
    .map((r) => {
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
