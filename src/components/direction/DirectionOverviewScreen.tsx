import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BatteryLow,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  LayoutDashboard,
  Megaphone,
  Navigation,
  Newspaper,
  RefreshCw,
  TrendingUp,
  Wifi,
} from 'lucide-react';
import algiersNightSat from '../../assets/images/algiers_satellite_night_1797895174757.jpg';
import algiersDaySat from '../../assets/images/algiers_satellite_day_1797895173309.jpg';
import type {
  AnomalyRecord,
  ScooterTelemetrySnapshot,
  WeekId,
} from '../../types/anomaly';
import { useI18n } from '../../i18n';
import {
  CONTENT_VISIBILITY_ITEM_STYLE,
  countAnomalyPhotos,
  formatShortDate,
  getCirconscriptionLabel,
  getDirectionSurfaceClass,
  getLocalTodayParts,
  isDirectionAnomalyOverdue,
  isReportedTodayFr,
  type DirectionQuickFilter,
} from './directionHelpers';
import { DirectionAnomalyFeedList } from './DirectionAnomalyFeedList';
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
  stats: DirectionStatsSummary | null;
  telemetry: ScooterTelemetrySnapshot | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: 'territory' | 'scooters' | 'broadcast') => void;
  onSelectAnomaly?: (item: AnomalyRecord) => void;
}

interface WeeklyBucket {
  week: string;
  reported: number;
  treated: number;
}

export const DirectionOverviewScreen: React.FC<DirectionOverviewScreenProps> = React.memo(
  function DirectionOverviewScreen({
    isDark,
    period,
    onPeriodChange,
    anomalies,
    stats,
    telemetry,
    loading,
    error,
    onRetry,
    onNavigateTab,
    onSelectAnomaly,
  }) {
    const { t, lang, dir } = useI18n();
    const isAr = lang === 'ar';
    const [heroImgError, setHeroImgError] = useState(false);
    const [activeFilter, setActiveFilter] = useState<DirectionQuickFilter | null>(null);
    const filteredListRef = useRef<HTMLDivElement | null>(null);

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

    const overdueIdsSet = useMemo<ReadonlySet<string> | null>(() => {
      if (Array.isArray(stats?.overdueIds)) {
        return new Set(stats.overdueIds);
      }
      return null;
    }, [stats?.overdueIds]);

    const scopedAnomalies = useMemo(() => {
      if (period === 'week' && currentWeek) {
        return anomalies.filter((a) => a.week === currentWeek);
      }
      return anomalies;
    }, [anomalies, period, currentWeek]);

    const todayAnomalies = useMemo(
      () => anomalies.filter((a) => isReportedTodayFr(a.reportedAt, todayFr, todayIso)),
      [anomalies, todayFr, todayIso]
    );

    const inProgressAnomalies = useMemo(
      () => scopedAnomalies.filter((a) => a.status === 'in_progress'),
      [scopedAnomalies]
    );

    const treatedAnomalies = useMemo(
      () => scopedAnomalies.filter((a) => a.status === 'treated'),
      [scopedAnomalies]
    );

    const overdueAnomalies = useMemo(
      () => anomalies.filter((a) => isDirectionAnomalyOverdue(a, overdueIdsSet)),
      [anomalies, overdueIdsSet]
    );

    const counts = useMemo(() => {
      const treated = treatedAnomalies.length;
      const inProgress = inProgressAnomalies.length;
      const reported = scopedAnomalies.length;
      const untreated = Math.max(0, reported - treated - inProgress);
      const rate = reported > 0 ? (treated / reported) * 100 : 0;
      return {
        reported,
        treated,
        inProgress,
        untreated,
        rate,
        treatedShare: reported > 0 ? (treated / reported) * 100 : 0,
        inProgressShare: reported > 0 ? (inProgress / reported) * 100 : 0,
        untreatedShare: reported > 0 ? (untreated / reported) * 100 : 0,
      };
    }, [scopedAnomalies, treatedAnomalies, inProgressAnomalies]);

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

    const weeklySeries = useMemo<WeeklyBucket[]>(() => {
      const map = new Map<string, WeeklyBucket>();
      for (const a of anomalies) {
        const wk = a.week || '—';
        const existing = map.get(wk);
        if (existing) {
          existing.reported += 1;
          if (a.status === 'treated') existing.treated += 1;
        } else {
          map.set(wk, {
            week: wk,
            reported: 1,
            treated: a.status === 'treated' ? 1 : 0,
          });
        }
      }
      return Array.from(map.values())
        .sort((a, b) => a.week.localeCompare(b.week))
        .slice(-8);
    }, [anomalies]);

    const weeklyRateDelta = useMemo<number | null>(() => {
      if (weeklySeries.length < 2) return null;
      const last = weeklySeries[weeklySeries.length - 1];
      const prev = weeklySeries[weeklySeries.length - 2];
      if (last.reported === 0 || prev.reported === 0) return null;
      const lastRate = (last.treated / last.reported) * 100;
      const prevRate = (prev.treated / prev.reported) * 100;
      return Math.round(lastRate - prevRate);
    }, [weeklySeries]);

    const maxWeekVal = useMemo(
      () =>
        weeklySeries.reduce(
          (max, b) => Math.max(max, b.reported, b.treated),
          1
        ),
      [weeklySeries]
    );

    const criticalOpenAlerts = useMemo(() => {
      return scopedAnomalies
        .filter((a) => a.priority === 'critique' && a.status !== 'treated')
        .sort((a, b) => Date.parse(a.reportedAt) - Date.parse(b.reportedAt))
        .slice(0, 6);
    }, [scopedAnomalies]);

    const executiveMetrics = useMemo(() => {
      let totalHours = 0;
      let delaySamples = 0;
      const caMap = new Map<
        string,
        { label: string; reported: number; treated: number }
      >();
      const epicOpenMap = new Map<string, number>();

      for (const a of scopedAnomalies) {
        if (a.status === 'treated' && a.resolvedAt) {
          const start = Date.parse(a.reportedAt);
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

        if (a.status !== 'treated') {
          const epic = a.epic || '—';
          epicOpenMap.set(epic, (epicOpenMap.get(epic) ?? 0) + 1);
        }
      }

      const avgHours = delaySamples > 0 ? totalHours / delaySamples : null;
      const avgDelayLabel =
        avgHours === null
          ? '—'
          : avgHours < 24
            ? `${Math.max(1, Math.round(avgHours))} h`
            : `${(avgHours / 24).toFixed(1)} j`;

      const rankedCas = Array.from(caMap.values())
        .filter((c) => c.reported >= 1)
        .map((c) => ({ ...c, rate: Math.round((c.treated / c.reported) * 100) }))
        .sort((a, b) => b.rate - a.rate || b.reported - a.reported);

      const bestCa = rankedCas[0] ?? null;
      const laggingCa =
        rankedCas.length > 1 ? rankedCas[rankedCas.length - 1] : null;

      const epicOpenList = Array.from(epicOpenMap.entries())
        .map(([epic, count]) => ({ epic, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 6);
      const maxEpicOpen = epicOpenList[0]?.count ?? 1;

      return {
        avgDelayLabel,
        bestCa,
        laggingCa,
        epicOpenList,
        maxEpicOpen,
      };
    }, [scopedAnomalies, isAr]);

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

    if (loading && anomalies.length === 0) {
      return (
        <div className="space-y-4" aria-busy="true" aria-label={t('directionNavOverview')}>
          <div className={`h-56 sm:h-60 animate-pulse motion-reduce:animate-none ${cardClass}`} />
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

    if (error && anomalies.length === 0 && !stats) {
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

    const overdueCount = stats?.overdueCount ?? overdueAnomalies.length;
    const fleetSummary = telemetry?.summary ?? null;
    const fleetConnectedCount = fleetSummary
      ? fleetSummary.onlineCount +
        fleetSummary.chargingCount +
        fleetSummary.idleCount
      : 0;
    const periodLabel =
      period === 'week' && currentWeek
        ? `${t('directionPeriodWeek')} · ${currentWeek}`
        : t('directionPeriodAll');
    const isDailyFeedMode = activeFilter === 'today';

    return (
      <div className="space-y-4">
        {anomalies.length === 0 ? (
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
            {/* Top Mode Switcher: Synthèse / Fil du jour */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                className={`inline-flex rounded-xl border p-1 ${
                  isDark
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
                  className={`inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                    !isDailyFeedMode
                      ? isDark
                        ? 'bg-[#7aa7ff]/20 text-white'
                        : 'bg-[#0b3a8f] text-white'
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
                  className={`inline-flex min-h-[38px] items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                    isDailyFeedMode
                      ? isDark
                        ? 'bg-[#7aa7ff]/20 text-white'
                        : 'bg-[#0b3a8f] text-white'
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
                        ? isDark
                          ? 'bg-white/15 text-white'
                          : 'bg-white/20 text-white'
                        : isDark
                          ? 'bg-white/10 text-slate-200'
                          : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    {todayAnomalies.length}
                  </span>
                </button>
              </div>
              <p className={`text-xs ${subtleText}`}>{todayLabel}</p>
            </div>

            {isDailyFeedMode ? (
              <DirectionAnomalyFeedList
                isDark={isDark}
                activeFilter="today"
                onChangeFilter={(next) => setActiveFilter(next)}
                onClose={() => setActiveFilter(null)}
                todayAnomalies={todayAnomalies}
                reportedAnomalies={scopedAnomalies}
                inProgressAnomalies={inProgressAnomalies}
                treatedAnomalies={treatedAnomalies}
                overdueAnomalies={overdueAnomalies}
                todayLabel={todayLabel}
                todayFr={todayFr}
                periodLabel={periodLabel}
                overdueIdsSet={overdueIdsSet}
                onSelectAnomaly={onSelectAnomaly}
              />
            ) : (
            <>
            {/* Satellite Command Hero */}
            <section
              className="relative overflow-hidden rounded-2xl border border-white/15 bg-[#040d1d] p-4 text-white shadow-[0_16px_38px_-20px_rgba(2,10,24,0.72)] sm:rounded-3xl sm:p-6"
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

              <div className="relative z-10 space-y-4 sm:space-y-5">
                {/* Top row: Title + Period Segmented Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold tracking-tight text-white [text-wrap:balance] sm:text-xl">
                      {t('directionNavOverview')}
                    </h2>
                    <p className="text-xs text-slate-200/85">
                      {isAr ? 'ولاية الجزائر' : "Wilaya d'Alger"}
                      <span aria-hidden="true"> · </span>
                      {period === 'week' && currentWeek
                        ? `${t('directionPeriodWeek')} · ${currentWeek}`
                        : `14 CA / 57 ${isAr ? 'بلدية' : 'communes'}`}
                    </p>
                  </div>

                  <div
                    className="inline-flex shrink-0 rounded-xl border border-white/15 bg-[#041022]/60 p-1"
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
                          className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
                            active
                              ? 'bg-white text-[#072255] shadow-sm'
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
                </div>

                {/* Center row: Precision Ring + Readout + Fleet & Broadcast Controls */}
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
                  <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:gap-5">
                    <DirectionProgressRing
                      percent={counts.rate}
                      size={128}
                      strokeWidth={11}
                      isDark={isDark}
                      onDarkSurface
                      label={t('directionTreatmentRate')}
                      sublabel={t('directionKpiTreated')}
                    />

                    <div className="w-full space-y-2 text-center sm:w-auto sm:min-w-[220px] sm:text-start">
                      <p className="text-xs font-semibold text-[#a8c8ff]">
                        {t('directionTreatmentRate')}
                      </p>
                      <p className="text-3xl font-bold tracking-tight tabular-nums leading-none text-white sm:text-4xl">
                        {counts.treated}
                        <span className="text-base font-medium text-slate-200/80 sm:text-lg">
                          {' '}
                          / {counts.reported}
                        </span>
                      </p>
                      <p className="text-xs text-slate-200/90 tabular-nums">
                        {counts.inProgress} {t('directionKpiInProgress').toLowerCase()}
                        <span aria-hidden="true"> · </span>
                        {counts.untreated} {isAr ? 'غير معالج' : 'non traités'}
                      </p>

                      <div
                        className="mx-auto flex h-2 w-full max-w-[260px] overflow-hidden rounded-full bg-white/15 sm:mx-0 sm:w-60"
                        role="img"
                        aria-label={`${Math.round(counts.treatedShare)}% ${t('directionKpiTreated')}, ${Math.round(counts.inProgressShare)}% ${t('directionKpiInProgress')}, ${Math.round(counts.untreatedShare)}% ${isAr ? 'غير معالج' : 'non traités'}`}
                      >
                        {counts.treatedShare > 0 ? (
                          <div
                            style={{ width: `${counts.treatedShare}%` }}
                            className="h-full bg-emerald-400 transition-[width] duration-300 motion-reduce:transition-none"
                          />
                        ) : null}
                        {counts.inProgressShare > 0 ? (
                          <div
                            style={{ width: `${counts.inProgressShare}%` }}
                            className="h-full bg-amber-400 transition-[width] duration-300 motion-reduce:transition-none"
                          />
                        ) : null}
                        {counts.untreatedShare > 0 ? (
                          <div
                            style={{ width: `${counts.untreatedShare}%` }}
                            className="h-full bg-rose-400/90 transition-[width] duration-300 motion-reduce:transition-none"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {/* Command Actions */}
                  <div className="flex flex-col gap-2.5 border-t border-white/15 pt-3.5 sm:flex-row sm:items-stretch lg:min-w-[280px] lg:flex-col lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0">
                    <button
                      type="button"
                      onClick={() => onNavigateTab('scooters')}
                      className="group flex min-h-[52px] flex-1 items-center justify-between gap-3 rounded-xl border border-white/15 bg-[#041022]/55 px-4 py-2.5 text-start transition-colors duration-150 hover:bg-[#041022]/75 motion-reduce:transition-none cursor-pointer"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-200/85">
                          <Navigation className="h-3.5 w-3.5 text-[#a8c8ff]" aria-hidden="true" />
                          {t('directionFleetOnline')}
                        </span>
                        {fleetSummary ? (
                          <div className="flex items-baseline gap-2">
                            <span className="text-xl font-bold tabular-nums text-white">
                              {fleetConnectedCount}
                              <span className="text-xs font-medium text-slate-300/80">
                                {' '}
                                {t('directionFleetTotal')} {fleetSummary.totalFleet}
                              </span>
                            </span>
                            {fleetSummary.lowBatteryCount > 0 ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-300">
                                <BatteryLow className="h-3.5 w-3.5" aria-hidden="true" />
                                {fleetSummary.lowBatteryCount}
                              </span>
                            ) : (
                              <Wifi className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                            )}
                          </div>
                        ) : (
                          <p className="truncate text-xs text-slate-300/80">
                            {t('directionNoLiveTelemetry')}
                          </p>
                        )}
                      </div>
                      <ChevronRight
                        className={`h-4 w-4 shrink-0 text-slate-300 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none ${
                          dir === 'rtl' ? 'rotate-180 group-hover:-translate-x-0.5' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigateTab('broadcast')}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/20 bg-white/15 px-4 text-xs font-semibold text-white transition-colors duration-150 hover:bg-white/25 motion-reduce:transition-none cursor-pointer sm:min-w-[190px] lg:min-w-0"
                    >
                      <Megaphone className="h-4 w-4 text-[#a8c8ff]" aria-hidden="true" />
                      {isAr ? 'إرسال توجيه للأسطول' : 'Diffuser une consigne'}
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* 4 Interactive KPI Cards — click to filter anomalies */}
            <section
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
              aria-label={isAr ? 'تصفية البلاغات حسب الحالة' : 'Filtrer les anomalies par statut'}
            >
              <button
                type="button"
                onClick={() => handleToggleKpiFilter('reported')}
                aria-pressed={activeFilter === 'reported'}
                className={`${cardClass} p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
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
                  <span className="truncate">{t('directionKpiReported')}</span>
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
                onClick={() => handleToggleKpiFilter('in_progress')}
                aria-pressed={activeFilter === 'in_progress'}
                className={`${cardClass} p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
                  activeFilter === 'in_progress'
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
                    <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('directionKpiInProgress')}</span>
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 opacity-60 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </span>
                <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                  {counts.inProgress}
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleToggleKpiFilter('treated')}
                aria-pressed={activeFilter === 'treated'}
                className={`${cardClass} p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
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

              <button
                type="button"
                onClick={() => handleToggleKpiFilter('overdue')}
                aria-pressed={activeFilter === 'overdue'}
                className={`${cardClass} p-4 text-start space-y-1 transition-all duration-150 cursor-pointer motion-reduce:transition-none ${
                  activeFilter === 'overdue'
                    ? isDark
                      ? 'ring-2 ring-rose-400 border-rose-400/60'
                      : 'ring-2 ring-red-600 border-red-600/50'
                    : isDark
                      ? 'hover:border-rose-400/40'
                      : 'hover:border-red-600/40'
                }`}
              >
                <span className={`flex items-center justify-between gap-2 text-xs font-medium ${overdueCount > 0 ? (isDark ? 'text-rose-300' : 'text-red-700') : mutedText}`}>
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{t('directionKpiOverdue')}</span>
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 opacity-60 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </span>
                <p className={`text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${overdueCount > 0 ? (isDark ? 'text-rose-300' : 'text-red-700') : primaryText}`}>
                  {overdueCount}
                </p>
              </button>
            </section>

            {/* Filtered anomalies list triggered by clicking any KPI card */}
            {activeFilter !== null ? (
              <div ref={filteredListRef}>
                <DirectionAnomalyFeedList
                  isDark={isDark}
                  activeFilter={activeFilter}
                  onChangeFilter={(next) => setActiveFilter(next)}
                  onClose={() => setActiveFilter(null)}
                  todayAnomalies={todayAnomalies}
                  reportedAnomalies={scopedAnomalies}
                  inProgressAnomalies={inProgressAnomalies}
                  treatedAnomalies={treatedAnomalies}
                  overdueAnomalies={overdueAnomalies}
                  todayLabel={todayLabel}
                  todayFr={todayFr}
                  periodLabel={periodLabel}
                  overdueIdsSet={overdueIdsSet}
                  onSelectAnomaly={onSelectAnomaly}
                />
              </div>
            ) : null}

            {/* Balanced 2-col split: Weekly trend + Critical alerts */}
            <div className="grid items-stretch gap-4 lg:grid-cols-12">
              <section className={`${cardClass} flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-7 space-y-4`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className={`inline-flex items-center gap-2 text-sm font-semibold ${primaryText}`}>
                        <TrendingUp
                          className={`h-4 w-4 ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                          aria-hidden="true"
                        />
                        {t('directionWeeklyTrend')}
                      </h3>
                      {weeklyRateDelta !== null && weeklyRateDelta !== 0 ? (
                        <span
                          className={`inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums ${
                            weeklyRateDelta > 0
                              ? isDark
                                ? 'text-emerald-300'
                                : 'text-emerald-700'
                              : isDark
                                ? 'text-rose-300'
                                : 'text-red-700'
                          }`}
                        >
                          {weeklyRateDelta > 0 ? (
                            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {weeklyRateDelta > 0 ? `+${weeklyRateDelta}` : weeklyRateDelta} pts
                        </span>
                      ) : null}
                    </div>
                    <p className={`mt-0.5 text-xs ${subtleText}`}>
                      {t('directionWeeklyTrendSub')}
                    </p>
                  </div>
                  <div className={`flex items-center gap-3 text-[11px] font-medium ${mutedText}`}>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className={`h-2.5 w-2.5 rounded-sm ${isDark ? 'bg-[#7aa7ff]' : 'bg-[#0b3a8f]'}`}
                        aria-hidden="true"
                      />
                      {t('directionKpiReported')}
                    </span>
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <span
                        className={`h-2.5 w-2.5 rounded-sm ${isDark ? 'bg-emerald-400' : 'bg-emerald-600'}`}
                        aria-hidden="true"
                      />
                      {t('directionKpiTreated')}
                    </span>
                  </div>
                </div>

                {weeklySeries.length === 0 ? (
                  <p className={`py-8 text-center text-sm ${subtleText}`}>
                    {t('directionEmptyTitle')}
                  </p>
                ) : (
                  <div
                    className="no-scrollbar mt-auto flex min-w-0 max-w-full items-end justify-between gap-1.5 overflow-x-auto pt-2 sm:gap-2"
                    role="img"
                    aria-label={t('directionWeeklyTrend')}
                  >
                    {weeklySeries.map((bucket) => {
                      const repPct = Math.max(
                        4,
                        Math.round((bucket.reported / maxWeekVal) * 100)
                      );
                      const trPct =
                        bucket.treated > 0
                          ? Math.max(4, Math.round((bucket.treated / maxWeekVal) * 100))
                          : 0;
                      const shortWeek = bucket.week.includes('-W')
                        ? `S${bucket.week.split('-W')[1]}`
                        : bucket.week.slice(-5);
                      return (
                        <div
                          key={bucket.week}
                          className="flex min-w-[36px] flex-1 flex-col items-center gap-2"
                        >
                          <div className="flex h-36 w-full items-end justify-center gap-1 sm:h-40">
                            <div
                              title={`${bucket.week} · ${t('directionKpiReported')}: ${bucket.reported}`}
                              style={{ height: `${repPct}%` }}
                              className={`w-full max-w-[16px] rounded-t-md ${
                                isDark ? 'bg-[#7aa7ff]/85' : 'bg-[#0b3a8f]'
                              }`}
                            />
                            <div
                              title={`${bucket.week} · ${t('directionKpiTreated')}: ${bucket.treated}`}
                              style={{ height: `${trPct}%` }}
                              className={`w-full max-w-[16px] rounded-t-md ${
                                isDark ? 'bg-emerald-400/90' : 'bg-emerald-600'
                              }`}
                            />
                          </div>
                          <div className="text-center leading-tight">
                            <div className={`text-[11px] font-semibold tabular-nums ${primaryText}`}>
                              {shortWeek}
                            </div>
                            <div className={`text-[10px] tabular-nums ${subtleText}`}>
                              {bucket.treated}/{bucket.reported}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className={`${cardClass} flex flex-col p-4 sm:p-5 lg:col-span-5 space-y-3`}>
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
                  <ul className={`divide-y ${dividerClass}`}>
                    {criticalOpenAlerts.map((item) => {
                      const photoCount = countAnomalyPhotos(item);
                      return (
                        <li
                          key={item.id}
                          style={CONTENT_VISIBILITY_ITEM_STYLE}
                          className="first:pt-0.5 last:pb-0"
                        >
                          <button
                            type="button"
                            onClick={() => onSelectAnomaly?.(item)}
                            className={`-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-xl px-2 py-2.5 text-start transition-colors motion-reduce:transition-none cursor-pointer ${
                              isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-100/80'
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex items-center gap-2">
                                <p className={`truncate text-sm font-semibold ${primaryText}`}>
                                  {item.commune}
                                </p>
                                {photoCount > 0 ? (
                                  <span
                                    className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                                      isDark
                                        ? 'bg-white/10 text-slate-200'
                                        : 'bg-slate-200/80 text-slate-700'
                                    }`}
                                    aria-label={`${photoCount} photos`}
                                  >
                                    <Camera className="h-2.5 w-2.5" aria-hidden="true" />
                                    {photoCount}
                                  </span>
                                ) : null}
                              </div>
                              <p dir="auto" className={`truncate text-xs ${mutedText}`}>
                                {item.location || t('directionNoLocation')}
                              </p>
                              <p className={`truncate text-[11px] tabular-nums ${subtleText}`}>
                                {item.reference} · {item.epic} · {formatShortDate(item.reportedAt, isAr)}
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`whitespace-nowrap text-xs font-semibold ${
                                  item.status === 'in_progress'
                                    ? isDark
                                      ? 'text-amber-300'
                                      : 'text-amber-700'
                                    : isDark
                                      ? 'text-rose-300'
                                      : 'text-red-700'
                                }`}
                              >
                                {item.status === 'in_progress'
                                  ? t('directionKpiInProgress')
                                  : t('directionPriorityCritique')}
                              </span>
                              <ChevronRight
                                className={`h-4 w-4 shrink-0 ${subtleText} ${
                                  dir === 'rtl' ? 'rotate-180' : ''
                                }`}
                                aria-hidden="true"
                              />
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>

            {/* Executive Insights Row */}
            <div className="grid items-stretch gap-4 lg:grid-cols-12">
              <section className={`${cardClass} grid grid-cols-2 gap-4 p-4 sm:p-5 lg:col-span-5`}>
                <div className="space-y-1">
                  <p className={`text-[11px] font-medium ${subtleText}`}>
                    {isAr ? 'متوسط مدة المعالجة' : 'Délai moyen'}
                  </p>
                  <p className={`text-2xl font-bold tabular-nums ${primaryText}`}>
                    {executiveMetrics.avgDelayLabel}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className={`text-[11px] font-medium ${subtleText}`}>
                    {isAr ? 'بانتظار المصادقة' : 'À valider'}
                  </p>
                  <p className={`text-2xl font-bold tabular-nums ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}>
                    {stats?.pendingValidationCount ?? 0}
                  </p>
                </div>
                {executiveMetrics.bestCa ? (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('territory')}
                    className={`col-span-1 border-t pt-3 text-start transition-opacity hover:opacity-80 cursor-pointer ${dividerClass}`}
                  >
                    <p className={`text-[11px] font-medium ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {isAr ? 'أفضل مقاطعة' : 'CA en tête'}
                    </p>
                    <p className={`truncate text-sm font-bold ${primaryText}`}>
                      {executiveMetrics.bestCa.label}
                    </p>
                    <p className={`text-xs font-semibold tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {executiveMetrics.bestCa.rate}% ({executiveMetrics.bestCa.treated}/{executiveMetrics.bestCa.reported})
                    </p>
                  </button>
                ) : null}
                {executiveMetrics.laggingCa ? (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('territory')}
                    className={`col-span-1 border-t pt-3 text-start transition-opacity hover:opacity-80 cursor-pointer ${dividerClass}`}
                  >
                    <p className={`text-[11px] font-medium ${isDark ? 'text-rose-300' : 'text-red-700'}`}>
                      {isAr ? 'تحتاج متابعة' : 'CA à renforcer'}
                    </p>
                    <p className={`truncate text-sm font-bold ${primaryText}`}>
                      {executiveMetrics.laggingCa.label}
                    </p>
                    <p className={`text-xs font-semibold tabular-nums ${isDark ? 'text-rose-300' : 'text-red-700'}`}>
                      {executiveMetrics.laggingCa.rate}% ({executiveMetrics.laggingCa.treated}/{executiveMetrics.laggingCa.reported})
                    </p>
                  </button>
                ) : null}
              </section>

              <section className={`${cardClass} p-4 sm:p-5 lg:col-span-7 space-y-3`}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className={`text-sm font-semibold ${primaryText}`}>
                    {isAr ? 'البلاغات المفتوحة حسب المؤسسة (EPIC)' : 'Dossiers ouverts par EPIC'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('territory')}
                    className={`whitespace-nowrap shrink-0 text-xs font-semibold cursor-pointer ${
                      isDark ? 'text-[#7aa7ff] hover:text-white' : 'text-[#0b3a8f] hover:text-slate-950'
                    }`}
                  >
                    {t('directionViewAll')}
                  </button>
                </div>
                {executiveMetrics.epicOpenList.length === 0 ? (
                  <p className={`py-4 text-center text-xs ${subtleText}`}>
                    {isAr ? 'لا توجد بلاغات مفتوحة.' : 'Aucun dossier ouvert sur cette période.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {executiveMetrics.epicOpenList.map((row) => {
                      const widthPct = Math.max(
                        6,
                        Math.round((row.count / executiveMetrics.maxEpicOpen) * 100)
                      );
                      return (
                        <div key={row.epic} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className={`font-semibold ${primaryText}`}>{row.epic}</span>
                            <span className={`tabular-nums font-bold ${mutedText}`}>
                              {row.count}
                            </span>
                          </div>
                          <div
                            className={`h-2 w-full overflow-hidden rounded-full ${
                              isDark ? 'bg-white/10' : 'bg-slate-200'
                            }`}
                          >
                            <div
                              style={{ width: `${widthPct}%` }}
                              className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${
                                isDark ? 'bg-[#7aa7ff]' : 'bg-[#0b3a8f]'
                              }`}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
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
