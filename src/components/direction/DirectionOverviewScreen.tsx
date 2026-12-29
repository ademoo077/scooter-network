import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Layers,
  LayoutDashboard,
  Megaphone,
  Newspaper,
  Radio,
  RefreshCw,
  TrendingUp,
  X,
} from 'lucide-react';
import algiersNightSat from '../../assets/images/algiers_satellite_night_1797895174757.jpg';
import algiersDaySat from '../../assets/images/algiers_satellite_day_1797895173309.jpg';
import type { AnomalyRecord, WeekId } from '../../types/anomaly';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { useTaxonomy } from '../../context/TaxonomyContext';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { isInterceptionModuleEnabled } from '../../utils/qualifyPolicy';
import {
  buildDailyBuckets,
  buildMonthlyBuckets,
  CONTENT_VISIBILITY_ITEM_STYLE,
  getCirconscriptionLabel,
  getDirectionStatusBucket,
  getDirectionSurfaceClass,
  getEpicColorClasses,
  getLocalTodayParts,
  isReportedTodayFr,
  type DirectionQuickFilter,
} from './directionHelpers';
import { DirectionAnomalyFeedList } from './DirectionAnomalyFeedList';
import { DirectionAnomalyReadableRow } from './DirectionAnomalyReadableRow';
import { DirectionMonthlyCurveChart } from './DirectionMonthlyCurveChart';
import { DirectionProgressRing } from './DirectionProgressRing';

export interface DirectionStatsSummary {
  period: 'week' | 'all';
  week: WeekId;
  overdueCount: number;
  overdueIds?: string[];
  pendingValidationCount: number;
}

interface DirectionOverviewScreenProps {
  isDark: boolean;
  period: 'week' | 'all';
  onPeriodChange: (next: 'week' | 'all') => void | Promise<void>;
  anomalies: AnomalyRecord[];
  allAnomalies: AnomalyRecord[];
  hasDateFilter: boolean;
  dateFilterLabel: string;
  stats: DirectionStatsSummary | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: 'territory' | 'scooters' | 'broadcast') => void;
  onSelectAnomaly?: (item: AnomalyRecord) => void;
}

interface EpicBreakdownRow {
  epic: string;
  total: number;
  treated: number;
  untreated: number;
  treatedPct: number;
  untreatedPct: number;
}

export const DirectionOverviewScreen: React.FC<DirectionOverviewScreenProps> = React.memo(
  function DirectionOverviewScreen({
    isDark,
    period,
    onPeriodChange,
    anomalies,
    allAnomalies,
    hasDateFilter,
    dateFilterLabel,
    stats,
    loading,
    error,
    onRetry,
    onNavigateTab,
    onSelectAnomaly,
  }) {
    const { t, lang, dir } = useI18n();
    const { settings } = useAuth();
    const showInterception = isInterceptionModuleEnabled(settings);
    const isAr = lang === 'ar';
    const { domains, anomalyTypes } = useTaxonomy();
    const [heroImgError, setHeroImgError] = useState(false);
    const [activeFilter, setActiveFilter] = useState<DirectionQuickFilter | null>(null);
    const [selectedEpicFilter, setSelectedEpicFilter] = useState<{
      epic: string;
      status: 'all' | 'treated' | 'untreated';
    } | null>(null);
    const filteredListRef = useRef<HTMLDivElement | null>(null);
    const epicDetailRef = useRef<HTMLDivElement | null>(null);

    const currentWeek = stats?.week ?? '';

    const { todayFr, todayIso, todayLabel } = useMemo(() => {
      const parts = getLocalTodayParts();
      const label = new Date().toLocaleDateString(isAr ? 'ar-DZ' : 'fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      return { ...parts, todayLabel: label };
    }, [isAr]);

    // When free date filter is active, use the date-filtered list directly.
    // Otherwise respect the quick week/global segmented toggle.
    const scopedAnomalies = useMemo(() => {
      if (hasDateFilter) return anomalies;
      if (period === 'week' && currentWeek) {
        return anomalies.filter((a) => a.week === currentWeek);
      }
      return anomalies;
    }, [anomalies, hasDateFilter, period, currentWeek]);

    const todayAnomalies = useMemo(
      () => allAnomalies.filter((a) => isReportedTodayFr(a.reportedAt, todayFr, todayIso)),
      [allAnomalies, todayFr, todayIso]
    );

    const { treatedAnomalies, untreatedAnomalies, capturedAnomalies } = useMemo(() => {
      const treated: AnomalyRecord[] = [];
      const untreated: AnomalyRecord[] = [];
      const captured: AnomalyRecord[] = [];
      for (const item of scopedAnomalies) {
        const bucket = getDirectionStatusBucket(item);
        if (bucket === 'treated') treated.push(item);
        else if (bucket === 'captured') captured.push(item);
        else untreated.push(item);
      }
      return {
        treatedAnomalies: treated,
        untreatedAnomalies: untreated,
        capturedAnomalies: captured,
      };
    }, [scopedAnomalies]);

    const counts = useMemo(() => {
      const reported = scopedAnomalies.length;
      const treated = treatedAnomalies.length;
      const untreated = untreatedAnomalies.length;
      const captured = capturedAnomalies.length;
      const rate = reported > 0 ? (treated / reported) * 100 : 0;
      return {
        reported,
        treated,
        untreated,
        captured,
        rate,
        treatedShare: reported > 0 ? (treated / reported) * 100 : 0,
        capturedShare: reported > 0 ? (captured / reported) * 100 : 0,
        untreatedShare: reported > 0 ? (untreated / reported) * 100 : 0,
      };
    }, [scopedAnomalies, treatedAnomalies, untreatedAnomalies, capturedAnomalies]);

    const handleToggleKpiFilter = (filter: DirectionQuickFilter) => {
      setActiveFilter((prev) => {
        const next = prev === filter ? null : filter;
        if (next && filter !== 'today') {
          window.setTimeout(() => {
            filteredListRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'nearest',
            });
          }, 40);
        }
        return next;
      });
    };

    const handleToggleEpicFilter = (
      epic: string,
      status: 'all' | 'treated' | 'untreated'
    ) => {
      setSelectedEpicFilter((prev) => {
        const next =
          prev && prev.epic === epic && prev.status === status
            ? null
            : { epic, status };
        if (next) {
          window.setTimeout(() => {
            epicDetailRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'nearest',
            });
          }, 40);
        }
        return next;
      });
    };

    // Monthly smooth curve series (falls back to daily curve when only 1 month has data)
    const monthlySeries = useMemo(
      () => buildMonthlyBuckets(anomalies, isAr, 12),
      [anomalies, isAr]
    );
    const isDailyCurveFallback = monthlySeries.length === 1;
    const chartSeries = useMemo(
      () =>
        isDailyCurveFallback
          ? buildDailyBuckets(anomalies, isAr, 14)
          : monthlySeries,
      [anomalies, isAr, isDailyCurveFallback, monthlySeries]
    );
    const peakBucket = useMemo(() => {
      if (chartSeries.length === 0) return null;
      return chartSeries.reduce((best, cur) =>
        cur.reported > best.reported ? cur : best
      );
    }, [chartSeries]);

    const monthlyRateDelta = useMemo<number | null>(() => {
      if (monthlySeries.length < 2) return null;
      const last = monthlySeries[monthlySeries.length - 1];
      const prev = monthlySeries[monthlySeries.length - 2];
      // Avoid misleading percentage-point swings when the active month has tiny volume
      if (last.reported < 5 || prev.reported < 5) return null;
      return last.rate - prev.rate;
    }, [monthlySeries]);

    const criticalOpenAlerts = useMemo(() => {
      return scopedAnomalies
        .filter((a) => a.priority === 'critique' && a.status !== 'treated')
        .sort((a, b) => {
          const aIso = parseFrDateToIso(a.reportedAt) ?? '';
          const bIso = parseFrDateToIso(b.reportedAt) ?? '';
          return aIso.localeCompare(bIso);
        })
        .slice(0, 6);
    }, [scopedAnomalies]);

    const executiveMetrics = useMemo(() => {
      let totalHours = 0;
      let delaySamples = 0;
      const caMap = new Map<
        string,
        { label: string; reported: number; treated: number }
      >();
      const epicMap = new Map<
        string,
        { treated: number; untreated: number; total: number }
      >();

      for (const a of scopedAnomalies) {
        if (a.status === 'treated' && a.resolvedAt) {
          const startIso = parseFrDateToIso(a.reportedAt);
          const start = startIso
            ? Date.parse(`${startIso}T00:00:00Z`)
            : Date.parse(a.reportedAt);
          const end = Date.parse(a.resolvedAt);
          if (Number.isFinite(start) && Number.isFinite(end) && end >= start) {
            totalHours += (end - start) / 3_600_000;
            delaySamples += 1;
          }
        }
        const caKey = a.circonscription || '—';
        let caEntry = caMap.get(caKey);
        if (!caEntry) {
          caEntry = {
            label: getCirconscriptionLabel(caKey, isAr),
            reported: 0,
            treated: 0,
          };
          caMap.set(caKey, caEntry);
        }
        caEntry.reported += 1;
        if (a.status === 'treated') caEntry.treated += 1;

        const epic = (a.epic || '—').trim();
        let eEntry = epicMap.get(epic);
        if (!eEntry) {
          eEntry = { treated: 0, untreated: 0, total: 0 };
          epicMap.set(epic, eEntry);
        }
        eEntry.total += 1;
        if (a.status === 'treated') eEntry.treated += 1;
        else eEntry.untreated += 1;
      }

      const avgHours = delaySamples > 0 ? totalHours / delaySamples : null;
      const avgDelayLabel =
        avgHours === null
          ? '—'
          : avgHours < 24
            ? `${Math.max(1, Math.round(avgHours))} h`
            : `${(avgHours / 24).toFixed(1)} ${isAr ? 'ي' : 'j'}`;

      const rankedCas = Array.from(caMap.values())
        .filter((c) => c.reported >= 1)
        .map((c) => ({ ...c, rate: Math.round((c.treated / c.reported) * 100) }))
        .sort((a, b) => b.rate - a.rate || b.reported - a.reported);

      const bestCa = rankedCas[0] ?? null;
      const laggingCa =
        rankedCas.length > 1 ? rankedCas[rankedCas.length - 1] : null;
      const topCas = rankedCas.slice(0, 4);

      const epicBreakdownList: EpicBreakdownRow[] = Array.from(epicMap.entries())
        .map(([epic, vals]) => {
          const treatedPct = vals.total > 0 ? Math.round((vals.treated / vals.total) * 100) : 0;
          const untreatedPct = Math.max(0, 100 - treatedPct);
          return {
            epic,
            total: vals.total,
            treated: vals.treated,
            untreated: vals.untreated,
            treatedPct,
            untreatedPct,
          };
        })
        .sort((a, b) => b.untreated - a.untreated || b.total - a.total)
        .slice(0, 8);

      return {
        avgDelayLabel,
        bestCa,
        laggingCa,
        topCas,
        epicBreakdownList,
      };
    }, [scopedAnomalies, isAr]);

    const selectedEpicDetail = useMemo(() => {
      if (!selectedEpicFilter) return null;
      const allForEpic = scopedAnomalies.filter(
        (a) => (a.epic || '—').trim() === selectedEpicFilter.epic
      );
      const treatedList: AnomalyRecord[] = [];
      const untreatedList: AnomalyRecord[] = [];
      for (const item of allForEpic) {
        if (item.status === 'treated') treatedList.push(item);
        else untreatedList.push(item);
      }
      const list =
        selectedEpicFilter.status === 'treated'
          ? treatedList
          : selectedEpicFilter.status === 'untreated'
            ? untreatedList
            : allForEpic;
      const sorted = [...list].sort((a, b) => {
        const aIso = parseFrDateToIso(a.reportedAt) ?? '';
        const bIso = parseFrDateToIso(b.reportedAt) ?? '';
        if (aIso !== bIso) return bIso.localeCompare(aIso);
        const aTs = Date.parse(a.updatedAt || '') || 0;
        const bTs = Date.parse(b.updatedAt || '') || 0;
        return bTs - aTs;
      });
      return {
        epic: selectedEpicFilter.epic,
        status: selectedEpicFilter.status,
        totalCount: allForEpic.length,
        treatedCount: treatedList.length,
        untreatedCount: untreatedList.length,
        items: sorted,
      };
    }, [scopedAnomalies, selectedEpicFilter]);

    const cardClass = getDirectionSurfaceClass(isDark);
    const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
    const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
    const primaryText = isDark ? 'text-white' : 'text-slate-950';
    const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

    const heroImageSrc = isDark ? algiersNightSat : algiersDaySat;
    const heroScrimStyle: React.CSSProperties = isDark
      ? {
          background:
            'linear-gradient(125deg, rgba(4, 12, 26, 0.90) 0%, rgba(7, 24, 52, 0.68) 52%, rgba(4, 13, 29, 0.88) 100%)',
        }
      : {
          background:
            'linear-gradient(125deg, rgba(7, 34, 85, 0.88) 0%, rgba(11, 58, 143, 0.66) 52%, rgba(6, 27, 64, 0.86) 100%)',
        };

    if (loading && allAnomalies.length === 0) {
      return (
        <div className="space-y-4" aria-busy="true" aria-label={t('directionNavOverview')}>
          <div className={`h-52 sm:h-56 animate-pulse motion-reduce:animate-none ${cardClass}`} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-[88px] animate-pulse motion-reduce:animate-none ${cardClass}`}
              />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-12">
            <div className={`h-64 animate-pulse motion-reduce:animate-none lg:col-span-7 ${cardClass}`} />
            <div className={`h-64 animate-pulse motion-reduce:animate-none lg:col-span-5 ${cardClass}`} />
          </div>
        </div>
      );
    }

    if (error && allAnomalies.length === 0 && !stats) {
      return (
        <div className={`${cardClass} p-6 text-center space-y-4`} role="alert">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-500">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className={`text-base font-semibold ${primaryText}`}>
              {t('directionErrorLoad')}
            </h2>
            <p className={`text-sm ${mutedText}`}>{error}</p>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0b3a8f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#092f75] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa7ff] cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('directionRetry')}
          </button>
        </div>
      );
    }

    const periodLabel = hasDateFilter
      ? dateFilterLabel
      : period === 'week' && currentWeek
        ? t('directionPeriodWeek')
        : t('directionPeriodAll');
    const isDailyFeedMode = activeFilter === 'today';

    const renderModeSwitcher = (onDark: boolean) => (
      <div
        className={`grid w-full grid-cols-2 rounded-xl border p-1 sm:inline-flex sm:w-auto sm:shrink-0 ${
          onDark
            ? 'border-white/15 bg-[#041022]/65'
            : isDark
              ? 'border-white/[0.1] bg-[#09182b]/90'
              : 'border-slate-200/90 bg-white/95'
        }`}
        role="tablist"
        aria-label={isAr ? 'وضع العرض' : "Mode d'affichage"}
      >
        <button
          type="button"
          role="tab"
          aria-selected={!isDailyFeedMode}
          onClick={() => setActiveFilter(null)}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer sm:min-h-[36px] sm:px-3 ${
            !isDailyFeedMode
              ? onDark
                ? 'bg-[#ffffff] text-[#072255] shadow-sm'
                : isDark
                  ? 'bg-[#7aa7ff]/20 text-white'
                  : 'bg-[#0b3a8f] text-white'
              : onDark
                ? 'text-slate-100/85 hover:text-white'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <LayoutDashboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isAr ? 'الملخص' : 'Synthèse'}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={isDailyFeedMode}
          onClick={() => setActiveFilter('today')}
          className={`inline-flex min-h-[34px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors cursor-pointer sm:min-h-[36px] sm:px-3 ${
            isDailyFeedMode
              ? onDark
                ? 'bg-[#ffffff] text-[#072255] shadow-sm'
                : isDark
                  ? 'bg-[#7aa7ff]/20 text-white'
                  : 'bg-[#0b3a8f] text-white'
              : onDark
                ? 'text-slate-100/85 hover:text-white'
                : isDark
                  ? 'text-slate-300 hover:text-white'
                  : 'text-slate-600 hover:text-slate-950'
          }`}
        >
          <Newspaper className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{isAr ? 'بلاغات اليوم' : 'Fil du jour'}</span>
          <span
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums leading-none ${
              isDailyFeedMode
                ? onDark
                  ? 'bg-[#0b3a8f]/15 text-[#072255]'
                  : 'bg-white/20 text-white'
                : onDark
                  ? 'bg-white/15 text-white'
                  : isDark
                    ? 'bg-white/10 text-slate-200'
                    : 'bg-slate-200/80 text-slate-700'
            }`}
          >
            {todayAnomalies.length}
          </span>
        </button>
      </div>
    );

    const openLinkLabel = isAr ? 'عرض التفاصيل' : 'Voir le dossier';
    const sourceLinkLabel = isAr ? 'المصدر' : 'Lien source';

    return (
      <div className="space-y-4">
        {allAnomalies.length === 0 ? (
          <div className={`${cardClass} p-8 text-center space-y-2`}>
            <CheckCircle2
              className="mx-auto h-8 w-8 text-slate-400"
              aria-hidden="true"
            />
            <h3 className={`text-base font-semibold ${primaryText}`}>
              {t('directionEmptyTitle')}
            </h3>
            <p className={`text-sm ${mutedText}`}>{t('directionEmptyBody')}</p>
          </div>
        ) : (
          <>
            {isDailyFeedMode ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {renderModeSwitcher(false)}
                  <p className={`text-xs ${subtleText}`}>{todayLabel}</p>
                </div>
                <DirectionAnomalyFeedList
                  isDark={isDark}
                  activeFilter="today"
                  onChangeFilter={(next) => setActiveFilter(next)}
                  onClose={() => setActiveFilter(null)}
                  todayAnomalies={todayAnomalies}
                  reportedAnomalies={scopedAnomalies}
                  untreatedAnomalies={untreatedAnomalies}
                  treatedAnomalies={treatedAnomalies}
                  capturedAnomalies={capturedAnomalies}
                  todayLabel={todayLabel}
                  todayFr={todayFr}
                  periodLabel={periodLabel}
                  onSelectAnomaly={onSelectAnomaly}
                />
              </div>
            ) : (
              <>
                {/* Satellite Command Hero — Synthèse | Fil du jour integrated top-right */}
                <section
                  className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#040d1d] p-3.5 text-white shadow-[0_16px_38px_-20px_rgba(2,10,24,0.72)] sm:rounded-3xl sm:p-6"
                  aria-label={t('directionTreatmentRate')}
                >
                  {!heroImgError ? (
                    <img
                      src={heroImageSrc}
                      alt={
                        isAr
                          ? 'صورة فضائية لخليج ولاية الجزائر'
                          : "Vue satellite de la baie et de la Wilaya d'Alger"
                      }
                      loading="eager"
                      decoding="async"
                      fetchPriority="high"
                      referrerPolicy="no-referrer"
                      onError={() => setHeroImgError(true)}
                      className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[50%_58%]"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        backgroundImage:
                          'radial-gradient(ellipse 80% 70% at 70% 45%, rgba(11,58,143,0.62), transparent 72%)',
                      }}
                    />
                  )}

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={heroScrimStyle}
                  />

                  <div className="relative z-10 space-y-3 sm:space-y-5">
                    {/* Top row: Title + Balanced Mobile Switchers */}
                    <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                      <div className="flex items-baseline justify-between gap-2 lg:block lg:min-w-0">
                        <h2 className="text-base font-bold tracking-tight text-white [text-wrap:balance] sm:text-xl">
                          {t('directionNavOverview')}
                        </h2>
                        <p className="truncate text-[11px] text-slate-200/80 sm:text-xs">
                          {isAr ? 'ولاية الجزائر' : "Wilaya d'Alger"}
                          <span className="hidden sm:inline" aria-hidden="true"> · </span>
                          <span className="hidden sm:inline">
                            {hasDateFilter
                              ? dateFilterLabel
                              : period === 'week' && currentWeek
                                ? t('directionPeriodWeek')
                                : `14 CA / 57 ${isAr ? 'بلدية' : 'communes'}`}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
                        {renderModeSwitcher(true)}

                        {!hasDateFilter ? (
                          <div
                            className="grid w-full grid-cols-2 rounded-xl border border-white/15 bg-[#041022]/65 p-1 sm:inline-flex sm:w-auto sm:shrink-0"
                            role="group"
                            aria-label={t('directionTerritoryPeriod')}
                          >
                            {(['week', 'all'] as const).map((opt) => {
                              const active = period === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => void onPeriodChange(opt)}
                                  aria-pressed={active}
                                  className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer sm:min-h-[36px] sm:px-3 ${
                                    active
                                      ? 'bg-[#ffffff] text-[#072255] shadow-sm'
                                      : 'text-slate-100/85 hover:text-white'
                                  }`}
                                >
                                  {opt === 'week'
                                    ? t('directionPeriodWeek')
                                    : t('directionPeriodAll')}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {/* Center row: Horizontal Ring + Readout on all viewports for low vertical clutter */}
                    <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
                      <div className="flex items-center gap-3.5 sm:gap-5">
                        <DirectionProgressRing
                          percent={counts.rate}
                          size={122}
                          strokeWidth={11}
                          isDark={isDark}
                          onDarkSurface
                          label={t('directionTreatmentRate')}
                          sublabel={t('directionKpiTreated')}
                          className="h-[88px] w-[88px] sm:h-[120px] sm:w-[120px]"
                          segments={[
                            { value: counts.treated, color: '#34d399' },
                            ...(showInterception
                              ? [{ value: counts.captured, color: '#fbbf24' }]
                              : []),
                            { value: counts.untreated, color: '#fb7185' },
                          ]}
                        />

                        <div className="min-w-0 flex-1 space-y-1 text-start sm:flex-none sm:min-w-[230px] sm:space-y-2">
                          <p className="text-[11px] font-semibold text-[#a8c8ff] sm:text-xs">
                            {t('directionTreatmentRate')}
                          </p>
                          <p className="text-2xl font-bold tracking-tight tabular-nums leading-none text-white sm:text-4xl">
                            {counts.treated}
                            <span className="text-sm font-medium text-slate-200/80 sm:text-lg">
                              {' '}
                              / {counts.reported}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-200/90 tabular-nums sm:text-xs">
                            {counts.untreated} {t('directionKpiUntreated').toLowerCase()}
                            {showInterception ? (
                              <>
                                <span aria-hidden="true"> · </span>
                                {counts.captured} {t('directionKpiCaptured').toLowerCase()}
                              </>
                            ) : null}
                          </p>

                          {/* Linear breakdown bar shown on tablet/desktop (ring already displays exact segments on mobile) */}
                          <div
                            className="hidden h-2 w-full max-w-[280px] overflow-hidden rounded-full bg-white/15 sm:flex sm:w-64"
                            role="img"
                            aria-label={
                              showInterception
                                ? `${Math.round(counts.treatedShare)}% ${t('directionKpiTreated')}, ${Math.round(counts.capturedShare)}% ${t('directionKpiCaptured')}, ${Math.round(counts.untreatedShare)}% ${t('directionKpiUntreated')}`
                                : `${Math.round(counts.treatedShare)}% ${t('directionKpiTreated')}, ${Math.round(counts.untreatedShare)}% ${t('directionKpiUntreated')}`
                            }
                          >
                            {counts.treatedShare > 0 ? (
                              <div
                                style={{ width: `${counts.treatedShare}%` }}
                                className="h-full bg-emerald-400 transition-[width] duration-300 motion-reduce:transition-none"
                              />
                            ) : null}
                            {showInterception && counts.capturedShare > 0 ? (
                              <div
                                style={{ width: `${counts.capturedShare}%` }}
                                className="h-full bg-amber-400 transition-[width] duration-300 motion-reduce:transition-none"
                              />
                            ) : null}
                            {counts.untreatedShare > 0 ? (
                              <div
                                style={{ width: `${counts.untreatedShare}%` }}
                                className="h-full bg-rose-400/95 transition-[width] duration-300 motion-reduce:transition-none"
                              />
                            ) : null}
                          </div>
                        </div>
                      </div>

                      {/* Single Clean Command Action */}
                      <div className="flex flex-col gap-2 border-t border-white/15 pt-2.5 md:border-s md:border-t-0 md:ps-6 md:pt-0">
                        <p className="hidden text-[11px] font-medium text-slate-200/75 md:block">
                          {todayLabel}
                        </p>
                        <button
                          type="button"
                          onClick={() => onNavigateTab('broadcast')}
                          className="inline-flex min-h-[40px] w-full shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/20 bg-white/15 px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-white/25 motion-reduce:transition-none cursor-pointer sm:min-h-[44px] md:w-auto md:min-w-[210px]"
                        >
                          <Megaphone className="h-4 w-4 text-[#a8c8ff]" aria-hidden="true" />
                          {isAr ? 'إرسال تعليمة' : 'Diffuser une consigne'}
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Interactive KPI Cards: Signalés · Non traités · Traités (· Captés si actif) */}
                <section
                  className={`grid gap-2.5 sm:gap-3 ${
                    showInterception ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-1 sm:grid-cols-3'
                  }`}
                  aria-label={isAr ? 'تصفية البلاغات حسب الحالة' : 'Filtrer les anomalies par statut'}
                >
                  <button
                    type="button"
                    onClick={() => handleToggleKpiFilter('reported')}
                    aria-pressed={activeFilter === 'reported'}
                    className={`${cardClass} min-h-[84px] p-3.5 sm:p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
                      activeFilter === 'reported'
                        ? isDark
                          ? 'ring-2 ring-[#7aa7ff] border-[#7aa7ff]/60'
                          : 'ring-2 ring-[#0b3a8f] border-[#0b3a8f]/50'
                        : isDark
                          ? 'hover:border-[#7aa7ff]/40'
                          : 'hover:border-[#0b3a8f]/40'
                    }`}
                  >
                    <span className={`flex items-center justify-between gap-2 text-xs font-medium ${mutedText}`}>
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden="true" />
                        <span className="truncate">{t('directionKpiReported')}</span>
                      </span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 opacity-60 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                    <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${primaryText}`}>
                      {counts.reported}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleKpiFilter('untreated')}
                    aria-pressed={activeFilter === 'untreated'}
                    className={`${cardClass} min-h-[84px] p-3.5 sm:p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
                      activeFilter === 'untreated'
                        ? isDark
                          ? 'ring-2 ring-rose-400 border-rose-400/60'
                          : 'ring-2 ring-red-600 border-red-600/50'
                        : isDark
                          ? 'hover:border-rose-400/40'
                          : 'hover:border-red-600/40'
                    }`}
                  >
                    <span className={`flex items-center justify-between gap-2 text-xs font-medium ${isDark ? 'text-rose-300' : 'text-red-700'}`}>
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('directionKpiUntreated')}</span>
                      </span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 opacity-60 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                    <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${isDark ? 'text-rose-300' : 'text-red-700'}`}>
                      {counts.untreated}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleKpiFilter('treated')}
                    aria-pressed={activeFilter === 'treated'}
                    className={`${cardClass} min-h-[84px] p-3.5 sm:p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
                      activeFilter === 'treated'
                        ? isDark
                          ? 'ring-2 ring-emerald-400 border-emerald-400/60'
                          : 'ring-2 ring-emerald-600 border-emerald-600/50'
                        : isDark
                          ? 'hover:border-emerald-400/40'
                          : 'hover:border-emerald-600/40'
                    }`}
                  >
                    <span className={`flex items-center justify-between gap-2 text-xs font-medium ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('directionKpiTreated')}</span>
                      </span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 opacity-60 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                    <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {counts.treated}
                    </p>
                  </button>

                  {showInterception ? (
                  <button
                    type="button"
                    onClick={() => handleToggleKpiFilter('captured')}
                    aria-pressed={activeFilter === 'captured'}
                    className={`${cardClass} min-h-[84px] p-3.5 sm:p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
                      activeFilter === 'captured'
                        ? isDark
                          ? 'ring-2 ring-amber-400 border-amber-400/60'
                          : 'ring-2 ring-amber-600 border-amber-600/50'
                        : isDark
                          ? 'hover:border-amber-400/40'
                          : 'hover:border-amber-600/40'
                    }`}
                  >
                    <span className={`flex items-center justify-between gap-2 text-xs font-medium ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{t('directionKpiCaptured')}</span>
                      </span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 opacity-60 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                        aria-hidden="true"
                      />
                    </span>
                    <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                      {counts.captured}
                    </p>
                  </button>
                  ) : null}
                </section>

                {/* Filtered anomalies list triggered by clicking any KPI card */}
                {activeFilter !== null && (showInterception || activeFilter !== 'captured') ? (
                  <div ref={filteredListRef}>
                    <DirectionAnomalyFeedList
                      isDark={isDark}
                      activeFilter={activeFilter}
                      onChangeFilter={(next) => setActiveFilter(next)}
                      onClose={() => setActiveFilter(null)}
                      todayAnomalies={todayAnomalies}
                      reportedAnomalies={scopedAnomalies}
                      untreatedAnomalies={untreatedAnomalies}
                      treatedAnomalies={treatedAnomalies}
                      capturedAnomalies={capturedAnomalies}
                      todayLabel={todayLabel}
                      todayFr={todayFr}
                      periodLabel={periodLabel}
                      onSelectAnomaly={onSelectAnomaly}
                    />
                  </div>
                ) : null}

                {/* Balanced 2-col split: Smooth curves + Capped scrollable Critical alerts */}
                <div className="grid items-start gap-4 lg:grid-cols-12">
                  <section className={`${cardClass} flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-7 space-y-3.5`}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className={`inline-flex items-center gap-2 text-sm font-semibold ${primaryText}`}>
                            <TrendingUp
                              className={`h-4 w-4 ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                              aria-hidden="true"
                            />
                            {isDailyCurveFallback
                              ? isAr
                                ? 'التطور اليومي'
                                : 'Tendance du mois'
                              : t('directionWeeklyTrend')}
                          </h3>
                          {monthlyRateDelta !== null && monthlyRateDelta !== 0 ? (
                            <span
                              className={`inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums ${
                                monthlyRateDelta > 0
                                  ? isDark
                                    ? 'text-emerald-300'
                                    : 'text-emerald-700'
                                  : isDark
                                    ? 'text-rose-300'
                                    : 'text-red-700'
                              }`}
                            >
                              {monthlyRateDelta > 0 ? (
                                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {monthlyRateDelta > 0 ? `+${monthlyRateDelta}` : monthlyRateDelta} pts
                            </span>
                          ) : null}
                        </div>
                        <p className={`mt-0.5 text-xs ${subtleText}`}>
                          {isDailyCurveFallback
                            ? isAr
                              ? `تطور يومي للبلاغات والمعالجة · ${monthlySeries[0]?.fullLabel ?? ''}`
                              : `Évolution quotidienne · ${monthlySeries[0]?.fullLabel ?? ''}`
                            : t('directionWeeklyTrendSub')}
                        </p>
                      </div>
                      <div className={`flex items-center gap-3 text-[11px] font-medium ${mutedText}`}>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${isDark ? 'bg-blue-400' : 'bg-[#0b3a8f]'}`}
                            aria-hidden="true"
                          />
                          {t('directionKpiReported')}
                        </span>
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${isDark ? 'bg-emerald-400' : 'bg-emerald-600'}`}
                            aria-hidden="true"
                          />
                          {t('directionKpiTreated')}
                        </span>
                      </div>
                    </div>

                    {chartSeries.length === 0 ? (
                      <p className={`py-8 text-center text-sm ${subtleText}`}>
                        {t('directionEmptyTitle')}
                      </p>
                    ) : (
                      <>
                        <DirectionMonthlyCurveChart
                          buckets={chartSeries}
                          isDark={isDark}
                          isAr={isAr}
                          reportedLabel={t('directionKpiReported')}
                          treatedLabel={t('directionKpiTreated')}
                          untreatedLabel={t('directionKpiUntreated')}
                          capturedLabel={t('directionKpiCaptured')}
                        />
                        <div className={`grid grid-cols-3 gap-3 border-t pt-3 text-xs ${dividerClass}`}>
                          <div>
                            <p className={`text-[11px] ${subtleText}`}>
                              {isAr ? 'أعلى حجم' : 'Pic enregistré'}
                            </p>
                            <p className={`font-bold tabular-nums ${primaryText}`}>
                              {peakBucket ? `${peakBucket.reported}` : '—'}
                              {peakBucket ? (
                                <span className={`ms-1.5 font-normal ${subtleText}`}>
                                  {peakBucket.label}
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div>
                            <p className={`text-[11px] ${subtleText}`}>
                              {isAr ? 'تنبيهات حرجة' : 'Alertes critiques'}
                            </p>
                            <p className={`font-bold tabular-nums ${criticalOpenAlerts.length > 0 ? (isDark ? 'text-rose-400' : 'text-red-700') : primaryText}`}>
                              {criticalOpenAlerts.length}
                            </p>
                          </div>
                          <div>
                            <p className={`text-[11px] ${subtleText}`}>
                              {isAr ? 'نسبة المعالجة' : 'Taux sur période'}
                            </p>
                            <p className={`font-bold tabular-nums ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                              {Math.round(counts.rate)}%
                            </p>
                          </div>
                        </div>
                      </>
                    )}
                  </section>

                  <section className={`${cardClass} flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-5 space-y-3`}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className={`inline-flex items-center gap-2 text-sm font-semibold ${primaryText}`}>
                        <AlertTriangle
                          className={`h-4 w-4 ${
                            criticalOpenAlerts.length > 0
                              ? isDark
                                ? 'text-rose-400'
                                : 'text-red-600'
                              : subtleText
                          }`}
                          aria-hidden="true"
                        />
                        {t('directionCriticalAlerts')}
                        {criticalOpenAlerts.length > 0 ? (
                          <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                            · {criticalOpenAlerts.length}
                          </span>
                        ) : null}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('territory')}
                        className={`min-h-[36px] whitespace-nowrap shrink-0 text-xs font-semibold cursor-pointer ${
                          isDark
                            ? 'text-[#7aa7ff] hover:text-white'
                            : 'text-[#0b3a8f] hover:text-slate-950'
                        }`}
                      >
                        {t('directionViewAll')}
                      </button>
                    </div>

                    {criticalOpenAlerts.length === 0 ? (
                      <div className={`flex flex-1 items-center justify-center py-8 text-center text-sm ${mutedText}`}>
                        {t('directionCriticalEmpty')}
                      </div>
                    ) : (
                      <ul className={`dir-scroll max-h-[420px] overflow-y-auto divide-y pe-1.5 ${dividerClass}`}>
                        {criticalOpenAlerts.map((item) => (
                          <li
                            key={item.id}
                            style={CONTENT_VISIBILITY_ITEM_STYLE}
                            className="py-1 first:pt-0 last:pb-0"
                          >
                            <DirectionAnomalyReadableRow
                              item={item}
                              domains={domains}
                              anomalyTypes={anomalyTypes}
                              isDark={isDark}
                              isAr={isAr}
                              dir={dir}
                              treatedLabel={t('directionKpiTreated')}
                              untreatedLabel={t('directionKpiUntreated')}
                              capturedLabel={t('directionKpiCaptured')}
                              criticalLabel={t('directionPriorityCritique')}
                              noLocationLabel={t('directionNoLocation')}
                              openLinkLabel={openLinkLabel}
                              sourceLinkLabel={sourceLinkLabel}
                              showCommune
                              showDate
                              forceCriticalBadge
                              onSelect={onSelectAnomaly}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>

                {/* Executive Insights Row: Key Metrics + Color-Coded EPIC Breakdown (Green Treated / Red Untreated + %) */}
                <div className="grid items-start gap-4 lg:grid-cols-12">
                  <section className={`${cardClass} space-y-4 p-4 sm:p-5 lg:col-span-5`}>
                    <div className="space-y-2.5">
                      <h3 className={`text-sm font-semibold ${primaryText}`}>
                        {isAr ? 'مؤشرات الأداء' : 'Indicateurs clés'}
                      </h3>
                      <div className="grid grid-cols-2 gap-4">
                        <div className="space-y-0.5">
                          <p className={`text-xs font-medium ${subtleText}`}>
                            {isAr ? 'متوسط مدة المعالجة' : 'Délai moyen'}
                          </p>
                          <p className={`text-2xl font-bold tabular-nums sm:text-3xl ${primaryText}`}>
                            {executiveMetrics.avgDelayLabel}
                          </p>
                          <p className={`text-[11px] ${subtleText}`}>
                            {isAr ? 'على الملفات المعالجة' : 'Sur dossiers clôturés'}
                          </p>
                        </div>
                        <div className="space-y-0.5">
                          <p className={`text-xs font-medium ${subtleText}`}>
                            {isAr ? 'بانتظار المصادقة' : 'À valider'}
                          </p>
                          <p className={`text-2xl font-bold tabular-nums sm:text-3xl ${isDark ? 'text-blue-400' : 'text-[#0b3a8f]'}`}>
                            {stats?.pendingValidationCount ?? 0}
                          </p>
                          <p className={`text-[11px] ${subtleText}`}>
                            {isAr ? 'في انتظار المراجعة' : 'En attente de contrôle'}
                          </p>
                        </div>
                      </div>
                    </div>

                    {executiveMetrics.topCas.length > 0 ? (
                      <div className={`space-y-2.5 border-t pt-4 ${dividerClass}`}>
                        <div className="flex items-center justify-between gap-2">
                          <p className={`text-xs font-semibold ${mutedText}`}>
                            {isAr ? 'ترتيب المقاطعات الإدارية' : 'Circonscriptions actives'}
                          </p>
                          <button
                            type="button"
                            onClick={() => onNavigateTab('territory')}
                            className={`text-[11px] font-semibold cursor-pointer ${
                              isDark ? 'text-[#7aa7ff] hover:text-white' : 'text-[#0b3a8f] hover:text-slate-950'
                            }`}
                          >
                            {t('directionViewAll')}
                          </button>
                        </div>
                        <div className="space-y-2.5">
                          {executiveMetrics.topCas.map((ca) => {
                            const barCls =
                              ca.rate >= 70
                                ? 'bg-emerald-500'
                                : ca.rate >= 40
                                  ? 'bg-amber-400'
                                  : 'bg-rose-500';
                            const textCls =
                              ca.rate >= 70
                                ? isDark
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : ca.rate >= 40
                                  ? isDark
                                    ? 'text-amber-300'
                                    : 'text-amber-700'
                                  : isDark
                                    ? 'text-rose-400'
                                    : 'text-red-700';
                            return (
                              <div key={ca.label} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className={`truncate font-medium ${primaryText}`}>
                                    {ca.label}
                                  </span>
                                  <span className={`shrink-0 font-semibold tabular-nums ${textCls}`}>
                                    {ca.rate}% · {ca.treated}/{ca.reported}
                                  </span>
                                </div>
                                <div
                                  className={`h-1.5 w-full overflow-hidden rounded-full ${
                                    isDark ? 'bg-white/10' : 'bg-slate-200/80'
                                  }`}
                                >
                                  <div
                                    style={{ width: `${ca.rate}%` }}
                                    className={`h-full rounded-full transition-[width] duration-300 ${barCls}`}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}

                    {(executiveMetrics.bestCa || executiveMetrics.laggingCa) ? (
                      <div className={`grid grid-cols-2 gap-4 border-t pt-4 ${dividerClass}`}>
                        {executiveMetrics.bestCa ? (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('territory')}
                            className="min-w-0 space-y-0.5 text-start transition-opacity hover:opacity-80 cursor-pointer"
                          >
                            <p className={`text-[11px] font-semibold ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}>
                              {isAr ? 'أفضل مقاطعة' : 'CA en tête'}
                            </p>
                            <p className={`truncate text-sm font-bold ${primaryText}`}>
                              {executiveMetrics.bestCa.label}
                            </p>
                            <p className={`text-xs font-semibold tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                              {executiveMetrics.bestCa.rate}% · {executiveMetrics.bestCa.treated}/{executiveMetrics.bestCa.reported}
                            </p>
                          </button>
                        ) : null}
                        {executiveMetrics.laggingCa ? (
                          <button
                            type="button"
                            onClick={() => onNavigateTab('territory')}
                            className="min-w-0 space-y-0.5 text-start transition-opacity hover:opacity-80 cursor-pointer"
                          >
                            <p className={`text-[11px] font-semibold ${isDark ? 'text-rose-400' : 'text-red-700'}`}>
                              {isAr ? 'تحتاج متابعة' : 'CA à renforcer'}
                            </p>
                            <p className={`truncate text-sm font-bold ${primaryText}`}>
                              {executiveMetrics.laggingCa.label}
                            </p>
                            <p className={`text-xs font-semibold tabular-nums ${isDark ? 'text-rose-300' : 'text-red-700'}`}>
                              {executiveMetrics.laggingCa.rate}% · {executiveMetrics.laggingCa.treated}/{executiveMetrics.laggingCa.reported}
                            </p>
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </section>

                  <section className={`${cardClass} min-w-0 p-4 sm:p-5 lg:col-span-7 space-y-3.5`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className={`text-sm font-semibold ${primaryText}`}>
                          {isAr ? 'حالة الملفات حسب المؤسسة (EPIC)' : 'Dossiers par EPIC'}
                        </h3>
                        <div className={`mt-1 flex flex-wrap items-center gap-3 text-[11px] font-medium ${subtleText}`}>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                            <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                              {t('directionKpiTreated')}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                            <span className={isDark ? 'text-rose-300' : 'text-red-700'}>
                              {t('directionKpiUntreated')}
                            </span>
                          </span>
                          <span className={`hidden sm:inline ${subtleText}`}>
                            · {isAr ? 'اضغط على جزء من الشريط لعرض الملفات' : 'Cliquez sur une barre pour voir les anomalies'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('territory')}
                        className={`min-h-[36px] whitespace-nowrap shrink-0 text-xs font-semibold cursor-pointer ${
                          isDark ? 'text-[#7aa7ff] hover:text-white' : 'text-[#0b3a8f] hover:text-slate-950'
                        }`}
                      >
                        {t('directionViewAll')}
                      </button>
                    </div>

                    {executiveMetrics.epicBreakdownList.length === 0 ? (
                      <p className={`py-4 text-center text-xs ${subtleText}`}>
                        {isAr ? 'لا توجد بيانات لهذه الفترة.' : 'Aucun dossier sur cette période.'}
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {executiveMetrics.epicBreakdownList.map((row) => {
                          const epicStyle = getEpicColorClasses(row.epic, isDark);
                          const isRowActive = selectedEpicFilter?.epic === row.epic;
                          const isAllActive = isRowActive && selectedEpicFilter?.status === 'all';
                          const isTreatedActive =
                            isRowActive && selectedEpicFilter?.status === 'treated';
                          const isUntreatedActive =
                            isRowActive && selectedEpicFilter?.status === 'untreated';
                          return (
                            <div
                              key={row.epic}
                              className={`space-y-1.5 rounded-xl p-1.5 -mx-1.5 transition-colors ${
                                isRowActive
                                  ? isDark
                                    ? 'bg-white/[0.04]'
                                    : 'bg-slate-100/70'
                                  : ''
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                <button
                                  type="button"
                                  onClick={() => handleToggleEpicFilter(row.epic, 'all')}
                                  aria-pressed={isAllActive}
                                  title={
                                    isAr
                                      ? `عرض جميع ملفات ${row.epic}`
                                      : `Afficher tous les dossiers ${row.epic}`
                                  }
                                  className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold tracking-wide transition-all cursor-pointer hover:opacity-90 ${epicStyle.badge} ${
                                    isAllActive
                                      ? isDark
                                        ? 'ring-2 ring-[#7aa7ff]'
                                        : 'ring-2 ring-[#0b3a8f]'
                                      : ''
                                  }`}
                                >
                                  {row.epic}
                                  <span className="ms-1.5 font-semibold opacity-75 tabular-nums">
                                    {row.total}
                                  </span>
                                </button>
                                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums text-[11px] font-semibold">
                                  <button
                                    type="button"
                                    disabled={row.treated === 0}
                                    onClick={() => handleToggleEpicFilter(row.epic, 'treated')}
                                    aria-pressed={isTreatedActive}
                                    title={
                                      isAr
                                        ? `عرض الملفات المعالجة لـ ${row.epic}`
                                        : `Afficher les anomalies traitées de ${row.epic}`
                                    }
                                    className={`rounded-md px-1.5 py-0.5 transition-colors disabled:cursor-default disabled:opacity-60 cursor-pointer ${
                                      isTreatedActive
                                        ? isDark
                                          ? 'bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400'
                                          : 'bg-emerald-100 text-emerald-900 ring-1 ring-emerald-500'
                                        : isDark
                                          ? 'text-emerald-300 hover:bg-emerald-500/15'
                                          : 'text-emerald-700 hover:bg-emerald-50'
                                    }`}
                                  >
                                    {row.treated} ({row.treatedPct}%)
                                  </button>
                                  <span className={subtleText} aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    disabled={row.untreated === 0}
                                    onClick={() => handleToggleEpicFilter(row.epic, 'untreated')}
                                    aria-pressed={isUntreatedActive}
                                    title={
                                      isAr
                                        ? `عرض الملفات غير المعالجة لـ ${row.epic}`
                                        : `Afficher les anomalies non traitées de ${row.epic}`
                                    }
                                    className={`rounded-md px-1.5 py-0.5 transition-colors disabled:cursor-default disabled:opacity-60 cursor-pointer ${
                                      isUntreatedActive
                                        ? isDark
                                          ? 'bg-rose-500/25 text-rose-200 ring-1 ring-rose-400'
                                          : 'bg-rose-100 text-rose-900 ring-1 ring-rose-500'
                                        : isDark
                                          ? 'text-rose-300 hover:bg-rose-500/15'
                                          : 'text-red-700 hover:bg-rose-50'
                                    }`}
                                  >
                                    {row.untreated} ({row.untreatedPct}%)
                                  </button>
                                </div>
                              </div>
                              <div
                                className={`flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full ${
                                  isDark ? 'bg-white/10' : 'bg-slate-200/80'
                                }`}
                                role="group"
                                aria-label={`${row.epic}: ${row.treatedPct}% ${t('directionKpiTreated')}, ${row.untreatedPct}% ${t('directionKpiUntreated')}`}
                              >
                                {row.treated > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleEpicFilter(row.epic, 'treated')}
                                    aria-pressed={isTreatedActive}
                                    aria-label={`${row.epic} — ${row.treated} ${t('directionKpiTreated')} (${row.treatedPct}%)`}
                                    title={
                                      isAr
                                        ? `عرض ${row.treated} ملف معالج لـ ${row.epic}`
                                        : `Afficher les ${row.treated} anomalies traitées (${row.epic})`
                                    }
                                    style={{
                                      width: `${Math.max(row.treatedPct, row.untreated > 0 ? 4 : 100)}%`,
                                      minWidth: '12px',
                                    }}
                                    className={`h-full cursor-pointer bg-emerald-500 transition-all duration-200 hover:bg-emerald-400 motion-reduce:transition-none ${
                                      row.untreated > 0 ? 'rounded-s-full' : 'rounded-full'
                                    } ${
                                      isTreatedActive
                                        ? 'ring-2 ring-inset ring-white/90 brightness-110'
                                        : isUntreatedActive
                                          ? 'opacity-45 hover:opacity-85'
                                          : ''
                                    }`}
                                  />
                                ) : null}
                                {row.untreated > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleEpicFilter(row.epic, 'untreated')}
                                    aria-pressed={isUntreatedActive}
                                    aria-label={`${row.epic} — ${row.untreated} ${t('directionKpiUntreated')} (${row.untreatedPct}%)`}
                                    title={
                                      isAr
                                        ? `عرض ${row.untreated} ملف غير معالج لـ ${row.epic}`
                                        : `Afficher les ${row.untreated} anomalies non traitées (${row.epic})`
                                    }
                                    style={{
                                      width: `${Math.max(row.untreatedPct, row.treated > 0 ? 4 : 100)}%`,
                                      minWidth: '12px',
                                    }}
                                    className={`h-full cursor-pointer bg-rose-500 transition-all duration-200 hover:bg-rose-400 motion-reduce:transition-none ${
                                      row.treated > 0 ? 'rounded-e-full' : 'rounded-full'
                                    } ${
                                      isUntreatedActive
                                        ? 'ring-2 ring-inset ring-white/90 brightness-110'
                                        : isTreatedActive
                                          ? 'opacity-45 hover:opacity-85'
                                          : ''
                                    }`}
                                  />
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {selectedEpicDetail ? (
                      <div
                        ref={epicDetailRef}
                        className={`space-y-3 border-t pt-4 ${dividerClass}`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                                getEpicColorClasses(selectedEpicDetail.epic, isDark).badge
                              }`}
                            >
                              {selectedEpicDetail.epic}
                            </span>
                            <span className={`text-xs font-semibold ${primaryText}`}>
                              {selectedEpicDetail.status === 'untreated'
                                ? isAr
                                  ? 'الملفات غير المعالجة'
                                  : 'Anomalies non traitées'
                                : selectedEpicDetail.status === 'treated'
                                  ? isAr
                                    ? 'الملفات المعالجة'
                                    : 'Anomalies traitées'
                                  : isAr
                                    ? 'جميع الملفات'
                                    : 'Tous les dossiers'}
                            </span>
                            <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                              ({selectedEpicDetail.items.length})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setSelectedEpicFilter(null)}
                            aria-label={isAr ? 'إغلاق القائمة' : 'Fermer la liste'}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                              isDark
                                ? 'border-white/15 text-slate-300 hover:bg-white/10 hover:text-white'
                                : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-950'
                            }`}
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-1.5"
                          role="tablist"
                          aria-label={isAr ? 'تصفية حسب الحالة' : 'Filtrer par statut'}
                        >
                          {(
                            [
                              {
                                id: 'all',
                                label: isAr ? 'الكل' : 'Tous',
                                count: selectedEpicDetail.totalCount,
                                activeCls: isDark
                                  ? 'bg-[#7aa7ff]/20 text-white border-[#7aa7ff]/50'
                                  : 'bg-[#0b3a8f] text-white border-[#0b3a8f]',
                              },
                              {
                                id: 'untreated',
                                label: t('directionKpiUntreated'),
                                count: selectedEpicDetail.untreatedCount,
                                activeCls: isDark
                                  ? 'bg-rose-500/20 text-rose-200 border-rose-400/60'
                                  : 'bg-rose-600 text-white border-rose-600',
                              },
                              {
                                id: 'treated',
                                label: t('directionKpiTreated'),
                                count: selectedEpicDetail.treatedCount,
                                activeCls: isDark
                                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                                  : 'bg-emerald-600 text-white border-emerald-600',
                              },
                            ] as const
                          ).map((tab) => {
                            const active = selectedEpicDetail.status === tab.id;
                            return (
                              <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={active}
                                onClick={() =>
                                  setSelectedEpicFilter({
                                    epic: selectedEpicDetail.epic,
                                    status: tab.id,
                                  })
                                }
                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? tab.activeCls
                                    : isDark
                                      ? 'border-white/10 text-slate-300 hover:bg-white/[0.06]'
                                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                                }`}
                              >
                                <span>{tab.label}</span>
                                <span className="tabular-nums opacity-85">{tab.count}</span>
                              </button>
                            );
                          })}
                        </div>

                        {selectedEpicDetail.items.length === 0 ? (
                          <p className={`py-6 text-center text-xs ${subtleText}`}>
                            {isAr
                              ? 'لا توجد ملفات مطابقة لهذا التصنيف.'
                              : 'Aucun dossier correspondant à ce filtre.'}
                          </p>
                        ) : (
                          <ul
                            className={`dir-scroll max-h-[420px] overflow-y-auto divide-y pe-1.5 ${dividerClass}`}
                          >
                            {selectedEpicDetail.items.map((item) => (
                              <li
                                key={item.id}
                                style={CONTENT_VISIBILITY_ITEM_STYLE}
                                className="py-1 first:pt-0 last:pb-0"
                              >
                                <DirectionAnomalyReadableRow
                                  item={item}
                                  domains={domains}
                                  anomalyTypes={anomalyTypes}
                                  isDark={isDark}
                                  isAr={isAr}
                                  dir={dir}
                                  treatedLabel={t('directionKpiTreated')}
                                  untreatedLabel={t('directionKpiUntreated')}
                                  capturedLabel={t('directionKpiCaptured')}
                                  criticalLabel={t('directionPriorityCritique')}
                                  noLocationLabel={t('directionNoLocation')}
                                  openLinkLabel={openLinkLabel}
                                  sourceLinkLabel={sourceLinkLabel}
                                  showCommune
                                  showDate
                                  onSelect={onSelectAnomaly}
                                />
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ) : null}
                  </section>
                </div>
              </>
            )}
          </>
        )}
      </div>
    );
  }
);
