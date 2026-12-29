import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Clock,
  Download,
  RotateCcw,
  Table2,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useAuth } from '../../context/AuthContext';
import { isInterceptionModuleEnabled } from '../../utils/qualifyPolicy';
import type {
  AnomalyDomainMeta,
  AnomalyRecord,
  AnomalyTypeMeta,
  CirconscriptionId,
  CrossDimension,
  EpicMeta,
  FilterDimension,
  SocialPageRecord,
  WeekMeta,
} from '../../types/anomaly';
import {
  buildCrossTabReport,
  CROSS_DIMENSIONS,
  downloadCrossTabReport,
  extractDimensionBucket,
  formatCrossMetricValue,
  getCrossDimensionLabel,
} from '../../utils/crossStats';
import { DirectionProgressRing } from '../direction/DirectionProgressRing';
import { DrilldownDrawer } from '../DrilldownDrawer';
import {
  getInterceptSelectClass,
  getInterceptSurfaceClass,
  getInterceptionVisualState,
  INTERCEPTION_STATE_META,
  INTERCEPTION_STATE_ORDER,
  type InterceptionStateKey,
} from './stateStyles';

interface InterceptionStatsViewProps {
  anomalies: AnomalyRecord[];
  weeks: WeekMeta[];
  domains: AnomalyDomainMeta[];
  anomalyTypes: AnomalyTypeMeta[];
  epics: EpicMeta[];
  socialPages: SocialPageRecord[];
  darkMode: boolean;
  isAr: boolean;
  globalDateLabel?: string;
  onSelectAnomaly: (anomaly: AnomalyRecord) => void;
  onGoToRegistry: () => void;
}

const UNASSIGNED_SCOOTER = '__unassigned__';

const URL_KEYS = {
  period: 'stat_period',
  epic: 'stat_epic',
  ca: 'stat_ca',
  commune: 'stat_commune',
  domain: 'stat_domain',
  type: 'stat_type',
  scooter: 'stat_scooter',
} as const;

interface StatsFilters {
  period: string;
  epic: string;
  ca: string;
  commune: string;
  domain: string;
  type: string;
  scooter: string;
}

const DEFAULT_FILTERS: StatsFilters = {
  period: 'all',
  epic: 'all',
  ca: 'all',
  commune: 'all',
  domain: 'all',
  type: 'all',
  scooter: 'all',
};

function readFiltersFromUrl(): StatsFilters {
  if (typeof window === 'undefined') return { ...DEFAULT_FILTERS };
  const params = new URLSearchParams(window.location.search);
  const safeParam = (key: string): string => {
    const raw = params.get(key)?.trim();
    if (!raw || raw.length > 100) return 'all';
    return raw;
  };
  const caRaw = safeParam(URL_KEYS.ca);
  const validCa =
    caRaw === 'all' || CIRCONSCRIPTIONS.some((c) => c.id === caRaw)
      ? caRaw
      : 'all';
  const communeRaw = safeParam(URL_KEYS.commune);
  const caMeta = CIRCONSCRIPTIONS.find((c) => c.id === validCa);
  const validCommune =
    validCa !== 'all' && communeRaw !== 'all' && caMeta?.communes.includes(communeRaw)
      ? communeRaw
      : 'all';

  return {
    period: safeParam(URL_KEYS.period),
    epic: safeParam(URL_KEYS.epic),
    ca: validCa,
    commune: validCommune,
    domain: safeParam(URL_KEYS.domain),
    type: safeParam(URL_KEYS.type),
    scooter: safeParam(URL_KEYS.scooter),
  };
}

function writeFiltersToUrl(filters: StatsFilters): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    (Object.keys(URL_KEYS) as Array<keyof typeof URL_KEYS>).forEach((k) => {
      const val = filters[k];
      if (!val || val === 'all') url.searchParams.delete(URL_KEYS[k]);
      else url.searchParams.set(URL_KEYS[k], val);
    });
    window.history.replaceState({}, '', url.toString());
  } catch {
    /* ignore history errors in restricted frames */
  }
}

function formatDurationAvg(avgHours: number, isAr: boolean): string {
  if (avgHours < 1) {
    const mins = Math.max(1, Math.round(avgHours * 60));
    return isAr ? `${mins} د` : `${mins} min`;
  }
  if (avgHours < 48) {
    return isAr
      ? `${avgHours.toFixed(1).replace('.', ',')} س`
      : `${avgHours.toFixed(1).replace('.', ',')} h`;
  }
  const days = avgHours / 24;
  return isAr
    ? `${days.toFixed(1).replace('.', ',')} ي`
    : `${days.toFixed(1).replace('.', ',')} j`;
}

function parseExactIsoMs(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // Only accept ISO / full timestamps for precise duration averages (never bare date strings)
  if (!/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(trimmed)) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

interface StackedRow {
  key: string;
  label: string;
  items: AnomalyRecord[];
  counts: Record<InterceptionStateKey, number>;
  byState: Record<InterceptionStateKey, AnomalyRecord[]>;
}

function buildStackedRows(
  items: AnomalyRecord[],
  keyFn: (a: AnomalyRecord) => { key: string; label: string }
): StackedRow[] {
  const map = new Map<string, StackedRow>();
  for (const a of items) {
    const { key, label } = keyFn(a);
    let row = map.get(key);
    if (!row) {
      row = {
        key,
        label,
        items: [],
        counts: {
          interception: 0,
          signalement_untreated: 0,
          in_progress: 0,
          treated: 0,
        },
        byState: {
          interception: [],
          signalement_untreated: [],
          in_progress: [],
          treated: [],
        },
      };
      map.set(key, row);
    }
    const s = getInterceptionVisualState(a);
    row.items.push(a);
    row.counts[s] += 1;
    row.byState[s].push(a);
  }
  return Array.from(map.values()).sort(
    (a, b) => b.items.length - a.items.length || a.label.localeCompare(b.label, 'fr')
  );
}

interface ActiveDrillState {
  title: string;
  subtitle: string;
  items: AnomalyRecord[];
  filterDim: FilterDimension;
}

export const InterceptionStatsView: React.FC<InterceptionStatsViewProps> = React.memo(({
  anomalies,
  weeks,
  domains,
  anomalyTypes,
  epics,
  socialPages,
  darkMode,
  isAr,
  globalDateLabel,
  onSelectAnomaly,
  onGoToRegistry,
}) => {
  const prefersReduced = useReducedMotion();
  const { settings } = useAuth();
  const canIntercept = isInterceptionModuleEnabled(settings);
  const [filters, setFilters] = useState<StatsFilters>(() => readFiltersFromUrl());
  const [drill, setDrill] = useState<ActiveDrillState | null>(null);
  const [crossRowDim, setCrossRowDim] = useState<CrossDimension>('circonscription');
  const [crossColDim, setCrossColDim] = useState<CrossDimension>('epic');

  useEffect(() => {
    writeFiltersToUrl(filters);
  }, [filters]);

  const updateFilter = useCallback(
    <K extends keyof StatsFilters>(key: K, value: StatsFilters[K]) => {
      setFilters((prev) => {
        if (key === 'ca') {
          return { ...prev, ca: value, commune: 'all' };
        }
        return { ...prev, [key]: value };
      });
    },
    []
  );

  const resetFilters = () => {
    setFilters({ ...DEFAULT_FILTERS });
  };

  const selectedCirc = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === filters.ca) ?? null,
    [filters.ca]
  );

  const circLabelMap = useMemo(
    () =>
      new Map<CirconscriptionId, string>(
        CIRCONSCRIPTIONS.map((c) => [c.id, isAr ? c.labelAr : c.label])
      ),
    [isAr]
  );

  const domainMap = useMemo(
    () => new Map(domains.map((d) => [d.ordre, d])),
    [domains]
  );

  const typeLabelMap = useMemo(
    () =>
      new Map(
        anomalyTypes.map((t) => [t.id, isAr ? t.labelAr : t.labelFr])
      ),
    [anomalyTypes, isAr]
  );

  const scooterOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of anomalies) {
      if (a.assignedTo && a.assignedToName) {
        map.set(String(a.assignedTo), a.assignedToName);
      } else if (a.assignedToName) {
        map.set(a.assignedToName, a.assignedToName);
      }
    }
    return Array.from(map.entries())
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'));
  }, [anomalies]);

  const periodLabel = useMemo(() => {
    if (globalDateLabel) {
      return globalDateLabel;
    }
    if (filters.period === 'all') {
      return isAr ? 'كل الفترات (تراكم شامل)' : 'Toutes périodes (cumul global)';
    }
    const w = weeks.find((wk) => wk.id === filters.period);
    if (w) return `${w.id} · ${w.shortPeriodLabel ?? w.periodLabel}`;
    return filters.period;
  }, [filters.period, weeks, isAr, globalDateLabel]);

  const filtered = useMemo(() => {
    return anomalies.filter((a) => {
      if (filters.period !== 'all' && a.week !== filters.period) return false;
      if (filters.epic !== 'all' && a.epic !== filters.epic) return false;
      if (filters.ca !== 'all' && a.circonscription !== filters.ca) return false;
      if (filters.commune !== 'all' && a.commune !== filters.commune) return false;
      if (filters.domain !== 'all' && String(a.domaineOrdre ?? '') !== filters.domain) {
        return false;
      }
      if (filters.type !== 'all' && a.type !== filters.type) return false;
      if (filters.scooter === UNASSIGNED_SCOOTER) {
        if (a.assignedTo || a.assignedToName) return false;
      } else if (filters.scooter !== 'all') {
        const matchId = a.assignedTo
          ? String(a.assignedTo) === filters.scooter
          : false;
        const matchName = a.assignedToName === filters.scooter;
        if (!matchId && !matchName) return false;
      }
      return true;
    });
  }, [anomalies, filters]);

  // Cumulative global pending interceptions (explicitly marked "cumul global")
  const globalPendingInterceptions = useMemo(
    () => anomalies.filter((a) => getInterceptionVisualState(a) === 'interception'),
    [anomalies]
  );

  // State buckets on filtered set (100% consistent with period label)
  const stateBuckets = useMemo(() => {
    const out: Record<InterceptionStateKey, AnomalyRecord[]> = {
      interception: [],
      signalement_untreated: [],
      in_progress: [],
      treated: [],
    };
    for (const a of filtered) {
      out[getInterceptionVisualState(a)].push(a);
    }
    return out;
  }, [filtered]);

  const treatmentRate =
    filtered.length > 0
      ? (stateBuckets.treated.length / filtered.length) * 100
      : 0;

  // Exact delay averages — ONLY when real ISO timestamps exist
  const delayStats = useMemo(() => {
    const intToSigItems: AnomalyRecord[] = [];
    let intToSigSumHours = 0;

    const sigToTreatItems: AnomalyRecord[] = [];
    let sigToTreatSumHours = 0;

    for (const a of filtered) {
      const createdMs = parseExactIsoMs(a.createdAt);
      const qualifiedMs = parseExactIsoMs(a.qualifiedAt);
      const resolvedMs = parseExactIsoMs(a.resolvedAt);

      if (createdMs !== null && qualifiedMs !== null && qualifiedMs >= createdMs) {
        intToSigItems.push(a);
        intToSigSumHours += (qualifiedMs - createdMs) / 3_600_000;
      }

      const startMs = qualifiedMs ?? createdMs;
      if (
        a.status === 'treated' &&
        startMs !== null &&
        resolvedMs !== null &&
        resolvedMs >= startMs
      ) {
        sigToTreatItems.push(a);
        sigToTreatSumHours += (resolvedMs - startMs) / 3_600_000;
      }
    }

    return {
      intToSig: {
        items: intToSigItems,
        avgHours:
          intToSigItems.length > 0 ? intToSigSumHours / intToSigItems.length : null,
      },
      sigToTreat: {
        items: sigToTreatItems,
        avgHours:
          sigToTreatItems.length > 0
            ? sigToTreatSumHours / sigToTreatItems.length
            : null,
      },
    };
  }, [filtered]);

  // Weekly trend (chronological oldest → newest across filtered records)
  const weeklyRows = useMemo(() => {
    const orderMap = new Map(weeks.map((w, idx) => [w.id, weeks.length - idx]));
    const rows = buildStackedRows(filtered, (a) => {
      const w = weeks.find((wk) => wk.id === a.week);
      return {
        key: a.week,
        label: w ? `${w.id}` : a.week,
      };
    });
    return rows
      .sort((a, b) => (orderMap.get(a.key) ?? 0) - (orderMap.get(b.key) ?? 0))
      .slice(-12);
  }, [filtered, weeks]);

  const epicRows = useMemo(
    () =>
      buildStackedRows(filtered, (a) => {
        const meta = epics.find((e) => e.code === a.epic);
        return { key: a.epic, label: meta?.displayCode || a.epic };
      }),
    [filtered, epics]
  );

  const caRows = useMemo(
    () =>
      buildStackedRows(filtered, (a) => ({
        key: a.circonscription,
        label: circLabelMap.get(a.circonscription) || a.circonscription,
      })),
    [filtered, circLabelMap]
  );

  const communeRows = useMemo(
    () =>
      buildStackedRows(filtered, (a) => ({
        key: `${a.circonscription}::${a.commune}`,
        label: a.commune,
      })).slice(0, filters.ca !== 'all' ? 20 : 12),
    [filtered, filters.ca]
  );

  const domainRows = useMemo(
    () =>
      buildStackedRows(filtered, (a) => {
        const key = a.domaineOrdre ? String(a.domaineOrdre) : 'inconnu';
        const dMeta = a.domaineOrdre ? domainMap.get(a.domaineOrdre) : undefined;
        const label = isAr
          ? a.domaineAr || dMeta?.domaineAr || 'غير محدد'
          : dMeta?.labelFr || a.domaineAr || dMeta?.domaineAr || 'Non classé';
        return { key, label };
      }),
    [filtered, domainMap, isAr]
  );

  const typeRows = useMemo(
    () =>
      buildStackedRows(filtered, (a) => ({
        key: a.type,
        label: typeLabelMap.get(a.type) || a.type,
      })),
    [filtered, typeLabelMap]
  );

  const scooterRows = useMemo(
    () =>
      buildStackedRows(filtered, (a) => {
        if (!a.assignedTo && !a.assignedToName) {
          return {
            key: UNASSIGNED_SCOOTER,
            label: isAr ? 'غير مسندة' : 'Non attribuée',
          };
        }
        const key = a.assignedTo ? String(a.assignedTo) : a.assignedToName!;
        return { key, label: a.assignedToName || `Scooter #${a.assignedTo}` };
      }),
    [filtered, isAr]
  );

  // Cross-tab matrix powered by utils/crossStats
  const crossTab = useMemo(
    () =>
      buildCrossTabReport(filtered, {
        enabled: true,
        rowDimension: crossRowDim,
        colDimension: crossColDim,
        metric: 'reported',
        maxRows: 12,
        maxCols: 8,
        showCrossTable: true,
        showCrossChart: false,
      }),
    [filtered, crossRowDim, crossColDim]
  );

  const openDrill = (
    title: string,
    items: AnomalyRecord[],
    subtitle?: string
  ) => {
    setDrill({
      title,
      subtitle: subtitle ?? periodLabel,
      items,
      filterDim: { kind: 'status', value: 'untreated', title },
    });
  };

  const hasFilters = Object.values(filters).some((v) => v !== 'all');

  const cardCls = getInterceptSurfaceClass(darkMode);
  const interactiveCardCls = getInterceptSurfaceClass(darkMode, true);
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const selectCls = getInterceptSelectClass(darkMode);
  const periodPillCls = darkMode
    ? 'inline-flex rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] text-slate-300'
    : 'inline-flex rounded-lg border border-slate-200 bg-slate-100/80 px-2 py-0.5 font-mono text-[10px] text-slate-600';

  return (
    <div className="space-y-6">
      {/* Global combinable filters bar (URL-synced) */}
      <section className={`${cardCls} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold tracking-tight">
              {isAr ? 'عوامل التصفية الشاملة' : 'Filtres globaux combinables'}
            </h2>
            <p className={`text-[11px] ${mutedCls}`}>
              {isAr
                ? 'تُحفظ الفلاتر في الرابط وتُطبَّق على جميع المؤشرات والرسوم البيانية.'
                : "Conservés dans l'URL et appliqués de façon identique à tous les indicateurs et graphiques."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className={periodPillCls}>{periodLabel}</span>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className={`inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium cursor-pointer transition-colors duration-150 motion-reduce:transition-none ${
                  darkMode
                    ? 'border-slate-700 bg-[#07111f] text-slate-200 hover:bg-slate-800'
                    : 'border-line bg-canvas-soft text-ink hover:bg-line/30'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'إعادة تعيين' : 'Réinitialiser'}</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
          <select
            value={filters.period}
            onChange={(e) => updateFilter('period', e.target.value)}
            aria-label={isAr ? 'الفترة' : 'Période'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل الفترات' : 'Toutes périodes'}</option>
            {weeks.map((w) => (
              <option key={w.id} value={w.id}>
                {w.id} · {w.shortPeriodLabel ?? w.periodLabel}
              </option>
            ))}
          </select>

          <select
            value={filters.epic}
            onChange={(e) => updateFilter('epic', e.target.value)}
            aria-label="EPIC"
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل المؤسسات' : 'Tous EPIC'}</option>
            {epics.map((ep) => (
              <option key={ep.code} value={ep.code}>
                {ep.displayCode || ep.code}
              </option>
            ))}
          </select>

          <select
            value={filters.ca}
            onChange={(e) => updateFilter('ca', e.target.value)}
            aria-label={isAr ? 'المقاطعة' : 'CA'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل المقاطعات' : 'Toutes CA (14)'}</option>
            {CIRCONSCRIPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {isAr ? c.labelAr : c.label}
              </option>
            ))}
          </select>

          <select
            value={filters.commune}
            onChange={(e) => updateFilter('commune', e.target.value)}
            disabled={!selectedCirc}
            aria-label={isAr ? 'البلدية' : 'Commune'}
            className={`${selectCls} disabled:opacity-50`}
          >
            <option value="all">{isAr ? 'كل البلديات' : 'Toutes communes'}</option>
            {(selectedCirc?.communes ?? []).map((cm) => (
              <option key={cm} value={cm}>
                {cm}
              </option>
            ))}
          </select>

          <select
            value={filters.domain}
            onChange={(e) => updateFilter('domain', e.target.value)}
            aria-label={isAr ? 'المجال' : 'Domaine'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل المجالات' : 'Tous domaines'}</option>
            {domains.map((d) => (
              <option key={d.ordre} value={String(d.ordre)}>
                {isAr ? d.domaineAr : d.labelFr || d.domaineAr}
              </option>
            ))}
          </select>

          <select
            value={filters.type}
            onChange={(e) => updateFilter('type', e.target.value)}
            aria-label={isAr ? 'النوع' : 'Type'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل الأنواع' : 'Tous types'}</option>
            {anomalyTypes.map((tp) => (
              <option key={tp.id} value={tp.id}>
                {isAr ? tp.labelAr : tp.labelFr}
              </option>
            ))}
          </select>

          <select
            value={filters.scooter}
            onChange={(e) => updateFilter('scooter', e.target.value)}
            aria-label={isAr ? 'الدراجة' : 'Scooter'}
            className={selectCls}
          >
            <option value="all">{isAr ? 'كل الدراجات' : 'Tous scooters'}</option>
            <option value={UNASSIGNED_SCOOTER}>
              {isAr ? 'غير مسندة' : 'Non attribuée'}
            </option>
            {scooterOptions.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.label}
              </option>
            ))}
          </select>
        </div>

        {/* 4-state legend */}
        <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
          {INTERCEPTION_STATE_ORDER.map((k) => {
            const meta = INTERCEPTION_STATE_META[k];
            const Icon = meta.Icon;
            return (
              <span key={k} className="inline-flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-sm ${meta.dotClass}`} aria-hidden="true" />
                <Icon
                  className={`h-3 w-3 ${darkMode ? meta.textDark : meta.textLight}`}
                  aria-hidden="true"
                />
                <span className={mutedCls}>{isAr ? meta.labelAr : meta.labelFr}</span>
              </span>
            );
          })}
        </div>
      </section>

      {/* Primary KPI cards — all clickable with exact period pill */}
      <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <motion.button
          type="button"
          whileHover={prefersReduced ? undefined : { y: -2 }}
          onClick={() =>
            openDrill(isAr ? 'كل البلاغات' : 'Total des dossiers', filtered)
          }
          className={`${interactiveCardCls} p-4 text-start cursor-pointer`}
        >
          <div className={`text-[11px] font-semibold ${mutedCls}`}>
            {isAr ? 'الإجمالي' : 'Total'}
          </div>
          <div className={`mt-2 font-mono text-2xl font-bold tabular-nums ${darkMode ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}>
            {filtered.length}
          </div>
          <div className="mt-2">
            <span className={periodPillCls}>{periodLabel}</span>
          </div>
        </motion.button>

        {INTERCEPTION_STATE_ORDER.map((stateKey) => {
          const meta = INTERCEPTION_STATE_META[stateKey];
          const Icon = meta.Icon;
          const items = stateBuckets[stateKey];
          return (
            <motion.button
              key={stateKey}
              type="button"
              whileHover={prefersReduced ? undefined : { y: -2 }}
              onClick={() =>
                openDrill(isAr ? meta.labelAr : meta.labelFr, items)
              }
              className={`${interactiveCardCls} ${
                darkMode ? meta.borderStartDark : meta.borderStartLight
              } p-4 text-start cursor-pointer`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={`text-[11px] font-semibold ${mutedCls}`}>
                  {isAr ? meta.shortAr : meta.labelFr}
                </span>
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    darkMode ? meta.textDark : meta.textLight
                  }`}
                  aria-hidden="true"
                />
              </div>
              <div
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  darkMode ? meta.textDark : meta.textLight
                }`}
              >
                {items.length}
              </div>
              <div className="mt-2">
                <span className={periodPillCls}>{periodLabel}</span>
              </div>
            </motion.button>
          );
        })}

        <motion.button
          type="button"
          whileHover={prefersReduced ? undefined : { y: -2 }}
          onClick={() =>
            openDrill(
              isAr ? 'البلاغات المعالجة' : 'Dossiers traités',
              stateBuckets.treated
            )
          }
          className={`${interactiveCardCls} p-4 text-start cursor-pointer`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className={`text-[11px] font-semibold ${mutedCls}`}>
                {isAr ? 'نسبة المعالجة' : 'Taux de traitement'}
              </div>
              <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-400">
                {treatmentRate.toFixed(1).replace('.', ',')}%
              </div>
            </div>
            <DirectionProgressRing
              percent={treatmentRate}
              size={58}
              strokeWidth={6}
              isDark={darkMode}
              label={isAr ? 'نسبة المعالجة' : 'Taux de traitement'}
            />
          </div>
          <div className="mt-2">
            <span className={periodPillCls}>{periodLabel}</span>
          </div>
        </motion.button>
      </section>

      {/* Delay cards (only when real timestamps exist) + global backlog badge */}
      <section className={`grid grid-cols-1 gap-4 ${canIntercept ? 'md:grid-cols-3' : 'md:grid-cols-1'}`}>
        {canIntercept && (
        <button
          type="button"
          onClick={() =>
            openDrill(
              isAr
                ? 'اعتراض → بلاغ (بيانات التوقيت المتوفرة)'
                : 'Délai Interception → Signalement',
              delayStats.intToSig.items
            )
          }
          className={`${cardCls} p-4 text-start hover:border-slate-500 transition-colors duration-150 motion-reduce:transition-none cursor-pointer`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-semibold ${mutedCls}`}>
              {isAr
                ? 'متوسط مدة: اعتراض ← بلاغ'
                : 'Délai moyen Interception → Signalement'}
            </span>
            <Clock className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold tabular-nums">
            {delayStats.intToSig.avgHours !== null
              ? formatDurationAvg(delayStats.intToSig.avgHours, isAr)
              : isAr
                ? 'غير متوفر'
                : 'Données insuffisantes'}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={periodPillCls}>{periodLabel}</span>
            <span className={`font-mono text-[10px] ${mutedCls}`}>
              n = {delayStats.intToSig.items.length}
            </span>
          </div>
        </button>
        )}

        <button
          type="button"
          onClick={() =>
            openDrill(
              isAr
                ? 'بلاغ → معالجة (بيانات التوقيت المتوفرة)'
                : 'Délai Signalement → Traitement',
              delayStats.sigToTreat.items
            )
          }
          className={`${cardCls} p-4 text-start hover:border-slate-500 transition-colors duration-150 motion-reduce:transition-none cursor-pointer`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-semibold ${mutedCls}`}>
              {isAr
                ? 'متوسط مدة: بلاغ ← معالجة'
                : 'Délai moyen Signalement → Traitement'}
            </span>
            <Clock className="h-4 w-4 text-emerald-500 shrink-0" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-xl font-bold tabular-nums">
            {delayStats.sigToTreat.avgHours !== null
              ? formatDurationAvg(delayStats.sigToTreat.avgHours, isAr)
              : isAr
                ? 'غير متوفر'
                : 'Données insuffisantes'}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className={periodPillCls}>{periodLabel}</span>
            <span className={`font-mono text-[10px] ${mutedCls}`}>
              n = {delayStats.sigToTreat.items.length}
            </span>
          </div>
        </button>

        {canIntercept && (
        <button
          type="button"
          onClick={() =>
            openDrill(
              isAr
                ? 'الاعتراضات قيد الانتظار (تراكم شامل)'
                : 'Interceptions en attente (cumul global)',
              globalPendingInterceptions,
              isAr ? 'تراكم شامل (خارج الفلتر الزمني)' : 'Cumul global (hors période)'
            )
          }
          className={`${cardCls} ${
            darkMode
              ? INTERCEPTION_STATE_META.interception.borderStartDark
              : INTERCEPTION_STATE_META.interception.borderStartLight
          } p-4 text-start hover:border-slate-500 transition-colors duration-150 motion-reduce:transition-none cursor-pointer`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs font-semibold ${mutedCls}`}>
              {isAr
                ? 'اعتراضات بانتظار الدراجة'
                : 'Stock interceptions en attente'}
            </span>
            <span
              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                darkMode
                  ? 'border-amber-500/40 bg-amber-500/12 text-amber-300'
                  : 'border-amber-400 bg-amber-50 text-amber-900'
              }`}
            >
              {isAr ? 'تراكم شامل' : 'cumul global'}
            </span>
          </div>
          <div className="mt-2 font-mono text-xl font-bold tabular-nums text-amber-500">
            {globalPendingInterceptions.length}
          </div>
          <div className={`mt-2 text-[10px] ${mutedCls}`}>
            {isAr
              ? 'جميع الأسابيع دون تصفية زمنية'
              : 'Toutes périodes confondues (hors filtre de période)'}
          </div>
        </button>
        )}
      </section>

      {/* Weekly Trend (vertical stacked clickable bars) */}
      <section className={`${cardCls} p-4 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">
              {isAr ? 'التطور الأسبوعي (مكدس)' : 'Tendance hebdomadaire (empilée)'}
            </h3>
            <p className={`text-[11px] ${mutedCls}`}>
              {isAr
                ? 'اضغط على أي أسبوع أو شريحة لعرض القائمة المطابقة.'
                : 'Cliquez sur une semaine ou sur un segment coloré pour ouvrir la liste exacte.'}
            </p>
          </div>
          <span className={periodPillCls}>{periodLabel}</span>
        </div>

        {weeklyRows.length === 0 ? (
          <p className={`py-8 text-center text-xs ${mutedCls}`}>
            {isAr
              ? 'لا توجد بيانات مطابقة لهذه الفلاتر.'
              : 'Aucune donnée ne correspond à ces filtres.'}
          </p>
        ) : (
          <div className="flex items-end gap-2 overflow-x-auto pb-2 pt-4">
            {(() => {
              const maxVal = Math.max(1, ...weeklyRows.map((r) => r.items.length));
              return weeklyRows.map((row) => (
                <div
                  key={row.key}
                  className="flex min-w-[52px] flex-1 flex-col items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => openDrill(`${row.label}`, row.items)}
                    className={`font-mono text-[11px] font-semibold tabular-nums hover:underline cursor-pointer ${
                      darkMode ? 'text-slate-200' : 'text-ink'
                    }`}
                  >
                    {row.items.length}
                  </button>
                  <div className="flex h-36 w-8 flex-col-reverse overflow-hidden rounded-t-md bg-slate-800/20">
                    {INTERCEPTION_STATE_ORDER.map((s) => {
                      const count = row.counts[s];
                      if (count === 0) return null;
                      const heightPct = (count / maxVal) * 100;
                      const meta = INTERCEPTION_STATE_META[s];
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() =>
                            openDrill(
                              `${row.label} · ${isAr ? meta.labelAr : meta.labelFr}`,
                              row.byState[s]
                            )
                          }
                          title={`${row.label} · ${isAr ? meta.labelAr : meta.labelFr} : ${count}`}
                          aria-label={`${row.label} · ${isAr ? meta.labelAr : meta.labelFr} : ${count}`}
                          style={{ height: `${heightPct}%` }}
                          className={`w-full ${meta.barClass} hover:brightness-110 transition-all duration-150 motion-reduce:transition-none cursor-pointer`}
                        />
                      );
                    })}
                  </div>
                  <span className={`font-mono text-[10px] ${mutedCls}`}>
                    {row.label}
                  </span>
                </div>
              ));
            })()}
          </div>
        )}
      </section>

      {/* 6 Horizontal Stacked Breakdown Charts */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {(
          [
            {
              id: 'epic',
              title: isAr ? 'التوزيع حسب المؤسسة (EPIC)' : 'Répartition par EPIC',
              rows: epicRows,
            },
            {
              id: 'ca',
              title: isAr
                ? 'التوزيع حسب المقاطعة الإدارية (CA)'
                : 'Répartition par CA / Circonscription',
              rows: caRows,
            },
            {
              id: 'commune',
              title: isAr
                ? 'التوزيع حسب البلدية'
                : filters.ca !== 'all'
                  ? 'Répartition par Commune (CA filtrée)'
                  : 'Répartition par Commune (Top 12)',
              rows: communeRows,
            },
            {
              id: 'domain',
              title: isAr ? 'التوزيع حسب المجال' : 'Répartition par Domaine',
              rows: domainRows,
            },
            {
              id: 'type',
              title: isAr ? 'التوزيع حسب النوع' : 'Répartition par Type',
              rows: typeRows,
            },
            {
              id: 'scooter',
              title: isAr
                ? 'التوزيع حسب الدراجة (غير المسندة مدرجة)'
                : 'Répartition par Scooter (« Non attribuée » incluse)',
              rows: scooterRows,
            },
          ] as const
        ).map((chart) => {
          const maxTotal = Math.max(1, ...chart.rows.map((r) => r.items.length));
          return (
            <div key={chart.id} className={`${cardCls} p-4 space-y-3`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">{chart.title}</h3>
                <span className={periodPillCls}>{periodLabel}</span>
              </div>

              {chart.rows.length === 0 ? (
                <p className={`py-6 text-center text-xs ${mutedCls}`}>
                  {isAr ? 'لا توجد بيانات مطابقة.' : 'Aucune donnée pour ce filtre.'}
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[340px] overflow-y-auto pe-1">
                  {chart.rows.map((row) => (
                    <div key={row.key} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => openDrill(row.label, row.items)}
                          className="truncate text-start font-medium hover:underline cursor-pointer"
                        >
                          {row.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => openDrill(row.label, row.items)}
                          className="shrink-0 font-mono font-bold tabular-nums hover:underline cursor-pointer"
                        >
                          {row.items.length}
                        </button>
                      </div>
                      <div
                        className={`flex h-3.5 w-full overflow-hidden rounded-sm ${
                          darkMode ? 'bg-[#07111f]' : 'bg-canvas-soft'
                        }`}
                      >
                        {INTERCEPTION_STATE_ORDER.map((s) => {
                          const count = row.counts[s];
                          if (count === 0) return null;
                          const widthPct = (count / maxTotal) * 100;
                          const meta = INTERCEPTION_STATE_META[s];
                          return (
                            <button
                              key={s}
                              type="button"
                              onClick={() =>
                                openDrill(
                                  `${row.label} · ${isAr ? meta.labelAr : meta.labelFr}`,
                                  row.byState[s]
                                )
                              }
                              style={{ width: `${widthPct}%` }}
                              title={`${row.label} · ${isAr ? meta.labelAr : meta.labelFr} : ${count}`}
                              aria-label={`${row.label} · ${isAr ? meta.labelAr : meta.labelFr} : ${count}`}
                              className={`h-full ${meta.barClass} hover:brightness-110 transition-all duration-150 motion-reduce:transition-none cursor-pointer`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Interactive Cross-Tab Matrix reusing utils/crossStats */}
      <section className={`${cardCls} p-4 space-y-4`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Table2 className="h-4 w-4 text-amber-500" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold">
                {isAr ? 'مصفوفة التقاطع التفاعلية' : 'Tableau croisé interactif'}
              </h3>
              <p className={`text-[11px] ${mutedCls}`}>
                {isAr
                  ? 'كل خلية قابلة للضغط وتفتح القائمة المطابقة بدقة.'
                  : 'Chaque cellule est cliquable et ouvre la liste exacte correspondante.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={crossRowDim}
              onChange={(e) => setCrossRowDim(e.target.value as CrossDimension)}
              aria-label={isAr ? 'بعد الصفوف' : 'Dimension lignes'}
              className={selectCls}
            >
              {CROSS_DIMENSIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <span className={`text-xs ${mutedCls}`}>×</span>
            <select
              value={crossColDim}
              onChange={(e) => setCrossColDim(e.target.value as CrossDimension)}
              aria-label={isAr ? 'بعد الأعمدة' : 'Dimension colonnes'}
              className={selectCls}
            >
              {CROSS_DIMENSIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                downloadCrossTabReport(
                  crossTab,
                  'csv',
                  'Statistiques Interception',
                  periodLabel
                )
              }
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold cursor-pointer ${
                darkMode
                  ? 'border-slate-700 bg-[#07111f] text-slate-200 hover:bg-slate-800'
                  : 'border-line bg-canvas-soft text-ink hover:bg-line/30'
              }`}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr
                className={`border-b ${
                  darkMode ? 'border-slate-800 bg-[#07111f]' : 'border-line bg-canvas-soft'
                }`}
              >
                <th className="px-3 py-2 text-start font-semibold">
                  {getCrossDimensionLabel(crossTab.rowDimension)}
                </th>
                {crossTab.columns.map((col) => (
                  <th
                    key={col.key}
                    className="px-2.5 py-2 text-center font-semibold whitespace-nowrap"
                  >
                    {col.label}
                  </th>
                ))}
                <th className="px-3 py-2 text-center font-bold">Total</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y ${
                darkMode ? 'divide-slate-800' : 'divide-line'
              }`}
            >
              {crossTab.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={crossTab.columns.length + 2}
                    className={`px-4 py-6 text-center ${mutedCls}`}
                  >
                    {isAr ? 'لا توجد بيانات مطابقة.' : 'Aucune donnée pour ce croisement.'}
                  </td>
                </tr>
              ) : (
                crossTab.rows.map((row) => (
                  <tr key={row.key}>
                    <td className="px-3 py-2 font-medium whitespace-nowrap">
                      {row.label}
                    </td>
                    {crossTab.columns.map((col) => {
                      const cell = row.cells[col.key];
                      const count = cell?.reported ?? 0;
                      return (
                        <td key={col.key} className="px-2.5 py-2 text-center">
                          {count > 0 ? (
                            <button
                              type="button"
                              onClick={() => {
                                const matching = filtered.filter(
                                  (a) =>
                                    extractDimensionBucket(a, crossRowDim).key === row.key &&
                                    extractDimensionBucket(a, crossColDim).key === col.key
                                );
                                openDrill(`${row.label} × ${col.label}`, matching);
                              }}
                              className="font-mono font-semibold tabular-nums text-amber-500 hover:underline cursor-pointer"
                            >
                              {cell ? formatCrossMetricValue(cell, 'reported') : '0'}
                            </button>
                          ) : (
                            <span className={`font-mono ${mutedCls}`}>0</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          const matching = filtered.filter(
                            (a) => extractDimensionBucket(a, crossRowDim).key === row.key
                          );
                          openDrill(row.label, matching);
                        }}
                        className="font-mono font-bold tabular-nums hover:underline cursor-pointer"
                      >
                        {row.reported}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Read-only DrilldownDrawer with exact overrideItems matching */}
      <DrilldownDrawer
        filter={drill?.filterDim ?? null}
        anomalies={filtered}
        socialPages={socialPages}
        overrideItems={drill?.items ?? null}
        overrideSubtitle={drill?.subtitle}
        readOnly
        darkMode={darkMode}
        isAr={isAr}
        onClose={() => setDrill(null)}
        onToggleStatus={() => {
          // Read-only role
        }}
        onOpenInRegistry={() => {
          setDrill(null);
          onGoToRegistry();
        }}
        onOpenEvidence={(record) => onSelectAnomaly(record)}
      />
    </div>
  );
});

InterceptionStatsView.displayName = 'InterceptionStatsView';
