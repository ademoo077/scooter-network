import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BatteryLow,
  CheckCircle2,
  ChevronRight,
  Clock,
  Megaphone,
  Navigation,
  RefreshCw,
  TrendingUp,
  Wifi,
} from 'lucide-react';
import algiersNightSat from '../../assets/images/algiers_satellite_night_1797895174757.jpg';
import algiersDaySat from '../../assets/images/algiers_satellite_day_1797895173309.jpg';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyRecord,
  ScooterTelemetrySnapshot,
  WeekId,
} from '../../types/anomaly';
import { useI18n } from '../../i18n';
import { DirectionProgressRing } from './DirectionProgressRing';

export interface DirectionStatsSummary {
  period: 'week' | 'all';
  week: WeekId;
  overdueCount: number;
  pendingValidationCount: number;
}

interface DirectionOverviewScreenProps {
  isDark: boolean;
  period: 'week' | 'all';
  onPeriodChange: (next: 'week' | 'all') => void;
  anomalies: AnomalyRecord[];
  stats: DirectionStatsSummary | null;
  telemetry: ScooterTelemetrySnapshot | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigateTab: (tab: 'territory' | 'scooters' | 'broadcast') => void;
}

interface WeeklyBucket {
  week: string;
  reported: number;
  treated: number;
}

export const DirectionOverviewScreen: React.FC<DirectionOverviewScreenProps> = ({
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
}) => {
  const { t, lang, dir } = useI18n();
  const isAr = lang === 'ar';
  const [heroImgError, setHeroImgError] = useState(false);

  const currentWeek = stats?.week ?? '';

  const scopedAnomalies = useMemo(() => {
    if (period === 'week' && currentWeek) {
      return anomalies.filter((a) => a.week === currentWeek);
    }
    return anomalies;
  }, [anomalies, period, currentWeek]);

  const counts = useMemo(() => {
    let treated = 0;
    let inProgress = 0;
    let untreated = 0;
    for (const a of scopedAnomalies) {
      if (a.status === 'treated') treated += 1;
      else if (a.status === 'in_progress') inProgress += 1;
      else untreated += 1;
    }
    const reported = scopedAnomalies.length;
    const rate = reported > 0 ? (treated / reported) * 100 : 0;
    const treatedShare = reported > 0 ? (treated / reported) * 100 : 0;
    const inProgressShare = reported > 0 ? (inProgress / reported) * 100 : 0;
    const untreatedShare = reported > 0 ? (untreated / reported) * 100 : 0;
    return {
      reported,
      treated,
      inProgress,
      untreated,
      rate,
      treatedShare,
      inProgressShare,
      untreatedShare,
    };
  }, [scopedAnomalies]);

  const weeklySeries = useMemo<WeeklyBucket[]>(() => {
    const map = new Map<string, WeeklyBucket>();
    for (const a of anomalies) {
      const wk = a.week || '—';
      const existing = map.get(wk) ?? { week: wk, reported: 0, treated: 0 };
      existing.reported += 1;
      if (a.status === 'treated') existing.treated += 1;
      map.set(wk, existing);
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
      const caMeta = CIRCONSCRIPTIONS.find((c) => c.id === caKey);
      const caLabel = caMeta ? (isAr ? caMeta.labelAr : caMeta.label) : caKey;
      const caEntry = caMap.get(caKey) ?? {
        label: caLabel,
        reported: 0,
        treated: 0,
      };
      caEntry.reported += 1;
      if (a.status === 'treated') caEntry.treated += 1;
      caMap.set(caKey, caEntry);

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

  // Harmonized deep marine slate surfaces to match the Algiers Bay orbital palette
  const cardClass = isDark
    ? 'rounded-2xl border border-white/[0.09] bg-[#071426]/86 ring-1 ring-inset ring-white/[0.04] shadow-[0_14px_34px_-18px_rgba(0,0,0,0.72)] backdrop-blur-md'
    : 'rounded-2xl border border-slate-200/85 bg-white/95 shadow-[0_8px_26px_-14px_rgba(11,58,143,0.12)] backdrop-blur-md';

  const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
  const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
  const primaryText = isDark ? 'text-white' : 'text-slate-950';
  const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

  const heroImageSrc = isDark ? algiersNightSat : algiersDaySat;
  const heroScrimStyle: React.CSSProperties = isDark
    ? {
        background:
          'linear-gradient(125deg, rgba(4, 12, 26, 0.90) 0%, rgba(7, 24, 52, 0.66) 52%, rgba(4, 13, 29, 0.88) 100%)',
      }
    : {
        background:
          'linear-gradient(125deg, rgba(7, 34, 85, 0.88) 0%, rgba(11, 58, 143, 0.64) 52%, rgba(6, 27, 64, 0.86) 100%)',
      };

  if (loading && anomalies.length === 0) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label={t('directionNavOverview')}>
        <div
          className={`h-56 animate-pulse motion-reduce:animate-none ${cardClass}`}
        />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`h-24 animate-pulse motion-reduce:animate-none ${cardClass}`}
            />
          ))}
        </div>
        <div
          className={`h-52 animate-pulse motion-reduce:animate-none ${cardClass}`}
        />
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
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0b3a8f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#092f75] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7aa7ff] cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('directionRetry')}
        </button>
      </div>
    );
  }

  const overdueCount = stats?.overdueCount ?? 0;
  const fleetSummary = telemetry?.summary ?? null;
  const fleetConnectedCount = fleetSummary
    ? fleetSummary.onlineCount +
      fleetSummary.chargingCount +
      fleetSummary.idleCount
    : 0;

  const formatDateShort = (iso: string) => {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '—';
    return new Intl.DateTimeFormat(isAr ? 'ar-DZ' : 'fr-FR', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(ms));
  };

  return (
    <div className="space-y-4">
      {anomalies.length === 0 ? (
        <div className={`${cardClass} p-6 text-center space-y-2`}>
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
          {/* Satellite Command Hero — Wilaya d'Alger orbital backdrop */}
          <section
            className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#040d1d] p-5 text-white shadow-[0_22px_50px_-24px_rgba(2,10,24,0.85)] sm:p-6"
            aria-label={t('directionTreatmentRate')}
          >
            {/* Satellite Photography Background Layer */}
            {!heroImgError ? (
              <img
                src={heroImageSrc}
                alt={
                  isAr
                    ? 'صورة فضائية لخليج ولاية الجزائر'
                    : "Vue satellite de la baie et de la Wilaya d'Alger"
                }
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[50%_58%] transition-transform duration-700 ease-out motion-reduce:transition-none"
              />
            ) : (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage:
                    'radial-gradient(ellipse 80% 70% at 70% 45%, rgba(11,58,143,0.62), transparent 72%), radial-gradient(ellipse 60% 60% at 15% 80%, rgba(16,185,129,0.16), transparent 70%)',
                }}
              />
            )}

            {/* Measured WCAG AA Contrast Scrim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={heroScrimStyle}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#030b18]/75 via-transparent to-[#030b18]/35"
            />

            {/* Subtle Cartographic Corner Hairlines */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-3 h-3 w-3 rounded-tl border-l border-t border-white/25"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-3 h-3 w-3 rounded-tr border-r border-t border-white/25"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3 left-3 h-3 w-3 rounded-bl border-b border-l border-white/25"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3 right-3 h-3 w-3 rounded-br border-b border-r border-white/25"
            />

            {/* Content Layer */}
            <div className="relative z-10 space-y-5">
              {/* Top Row: Context + Period Segmented Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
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
                  className="inline-flex rounded-xl border border-white/15 bg-[#041022]/55 p-1 backdrop-blur-md"
                  role="group"
                  aria-label={t('directionTerritoryPeriod')}
                >
                  {(['week', 'all'] as const).map((opt) => {
                    const active = period === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => onPeriodChange(opt)}
                        aria-pressed={active}
                        className={`min-h-[38px] whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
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

              {/* Center Row: Precision Ring + Treatment Readout + Fleet & Broadcast Controls */}
              <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
                  <DirectionProgressRing
                    percent={counts.rate}
                    size={136}
                    strokeWidth={11}
                    isDark={isDark}
                    onDarkSurface
                    label={t('directionTreatmentRate')}
                    sublabel={t('directionKpiTreated')}
                  />

                  <div className="w-full space-y-2.5 text-center sm:w-auto sm:min-w-[230px] sm:text-start">
                    <p className="text-xs font-semibold text-[#9fc2ff]">
                      {t('directionTreatmentRate')}
                    </p>
                    <p className="text-4xl font-bold tracking-tight tabular-nums leading-none text-white">
                      {counts.treated}
                      <span className="text-lg font-medium text-slate-200/75">
                        {' '}
                        / {counts.reported}
                      </span>
                    </p>
                    <p className="text-xs text-slate-200/90 tabular-nums">
                      {counts.inProgress} {t('directionKpiInProgress').toLowerCase()}
                      <span aria-hidden="true"> · </span>
                      {counts.untreated} {isAr ? 'غير معالج' : 'non traités'}
                    </p>

                    {/* Proportional Status Distribution Micro-Bar */}
                    <div
                      className="flex h-2 w-full overflow-hidden rounded-full bg-white/15 sm:w-60"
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

                {/* Right Command Column: Live Fleet + Direct Broadcast Action */}
                <div className="flex flex-col gap-3 border-t border-white/15 pt-4 sm:flex-row sm:items-center sm:justify-between lg:min-w-[270px] lg:flex-col lg:items-stretch lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('scooters')}
                    className="group flex min-h-[52px] flex-1 items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#041022]/45 px-4 py-2.5 text-start backdrop-blur-md transition-colors duration-150 hover:bg-[#041022]/65 motion-reduce:transition-none cursor-pointer"
                  >
                    <div className="space-y-0.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-200/85">
                        <Navigation className="h-3.5 w-3.5 text-[#9fc2ff]" aria-hidden="true" />
                        {t('directionFleetOnline')}
                      </span>
                      {fleetSummary ? (
                        <div className="flex flex-wrap items-baseline gap-x-2">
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
                            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                              <Wifi className="h-3 w-3" aria-hidden="true" />
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-300/80">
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
                    className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-2xl border border-white/20 bg-white/12 px-4 text-xs font-semibold text-white backdrop-blur-md transition-colors duration-150 hover:bg-white/22 motion-reduce:transition-none cursor-pointer"
                  >
                    <Megaphone className="h-4 w-4 text-[#9fc2ff]" aria-hidden="true" />
                    {isAr ? 'إرسال توجيه للأسطول' : 'Diffuser une consigne'}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 4 Big KPI Tiles with subtle top-edge semantic sheen */}
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className={`${cardClass} relative overflow-hidden p-4 space-y-1.5`}>
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-4 top-0 h-px ${
                  isDark
                    ? 'bg-gradient-to-r from-transparent via-[#7aa7ff]/60 to-transparent'
                    : 'bg-gradient-to-r from-transparent via-[#0b3a8f]/40 to-transparent'
                }`}
              />
              <span className={`text-xs font-medium ${mutedText}`}>
                {t('directionKpiReported')}
              </span>
              <p className={`text-3xl font-bold tracking-tight tabular-nums ${primaryText}`}>
                {counts.reported}
              </p>
            </div>

            <div className={`${cardClass} relative overflow-hidden p-4 space-y-1.5`}>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/70 to-transparent"
              />
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {t('directionKpiInProgress')}
              </span>
              <p className={`text-3xl font-bold tracking-tight tabular-nums ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                {counts.inProgress}
              </p>
            </div>

            <div className={`${cardClass} relative overflow-hidden p-4 space-y-1.5`}>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent"
              />
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('directionKpiTreated')}
              </span>
              <p className={`text-3xl font-bold tracking-tight tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                {counts.treated}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('territory')}
              className={`${cardClass} relative overflow-hidden p-4 text-start space-y-1.5 transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:transition-none cursor-pointer`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-x-4 top-0 h-px ${
                  overdueCount > 0
                    ? 'bg-gradient-to-r from-transparent via-rose-400/80 to-transparent'
                    : 'bg-gradient-to-r from-transparent via-slate-400/30 to-transparent'
                }`}
              />
              <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${overdueCount > 0 ? (isDark ? 'text-rose-300' : 'text-red-700') : mutedText}`}>
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {t('directionKpiOverdue')}
              </span>
              <p className={`text-3xl font-bold tracking-tight tabular-nums ${overdueCount > 0 ? (isDark ? 'text-rose-300' : 'text-red-700') : primaryText}`}>
                {overdueCount}
              </p>
            </button>
          </section>

          {/* Desktop 2-col split: Weekly trend + Critical alerts */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Real Week-by-Week Trend */}
            <section className={`${cardClass} p-5 lg:col-span-7 space-y-4`}>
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
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`h-2.5 w-2.5 rounded-sm ${
                        isDark ? 'bg-[#7aa7ff]' : 'bg-[#0b3a8f]'
                      }`}
                      aria-hidden="true"
                    />
                    {t('directionKpiReported')}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className={`h-2.5 w-2.5 rounded-sm ${
                        isDark ? 'bg-emerald-400' : 'bg-emerald-600'
                      }`}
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
                  className="flex items-end justify-between gap-2 pt-2"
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
                        ? Math.max(
                            4,
                            Math.round((bucket.treated / maxWeekVal) * 100)
                          )
                        : 0;
                    const shortWeek = bucket.week.includes('-W')
                      ? `S${bucket.week.split('-W')[1]}`
                      : bucket.week.slice(-5);
                    return (
                      <div
                        key={bucket.week}
                        className="flex min-w-0 flex-1 flex-col items-center gap-2"
                      >
                        <div className="flex h-36 w-full items-end justify-center gap-1">
                          <div
                            title={`${bucket.week} · ${t('directionKpiReported')}: ${bucket.reported}`}
                            style={{ height: `${repPct}%` }}
                            className={`w-full max-w-[16px] rounded-t-md transition-[height] duration-300 motion-reduce:transition-none ${
                              isDark ? 'bg-[#7aa7ff]/85' : 'bg-[#0b3a8f]'
                            }`}
                          />
                          <div
                            title={`${bucket.week} · ${t('directionKpiTreated')}: ${bucket.treated}`}
                            style={{ height: `${trPct}%` }}
                            className={`w-full max-w-[16px] rounded-t-md transition-[height] duration-300 motion-reduce:transition-none ${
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

            {/* Critical Open Alerts */}
            <section className={`${cardClass} p-5 lg:col-span-5 space-y-3`}>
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
                  className={`min-h-[36px] text-xs font-semibold cursor-pointer ${
                    isDark
                      ? 'text-[#7aa7ff] hover:text-white'
                      : 'text-[#0b3a8f] hover:text-slate-950'
                  }`}
                >
                  {t('directionViewAll')}
                </button>
              </div>

              {criticalOpenAlerts.length === 0 ? (
                <div className={`py-8 text-center text-sm ${mutedText}`}>
                  {t('directionCriticalEmpty')}
                </div>
              ) : (
                <ul className={`divide-y ${dividerClass}`}>
                  {criticalOpenAlerts.map((item) => (
                    <li key={item.id} className="py-3 first:pt-1 last:pb-0">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className={`truncate text-sm font-semibold ${primaryText}`}>
                            {item.commune}
                          </p>
                          <p
                            dir="auto"
                            className={`truncate text-xs ${mutedText}`}
                          >
                            {item.location || t('directionNoLocation')}
                          </p>
                          <p className={`text-[11px] tabular-nums ${subtleText}`}>
                            {item.reference} · {item.epic} · {formatDateShort(item.reportedAt)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 text-xs font-semibold ${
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
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Executive Insights: Avg Delay, Validation Queue, Top/Lagging CA & Open Volume by EPIC */}
          <div className="grid gap-4 lg:grid-cols-12">
            <section className={`${cardClass} p-5 lg:col-span-5 grid grid-cols-2 gap-4`}>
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
                  className={`col-span-1 border-t pt-3 text-start transition-colors hover:opacity-85 cursor-pointer ${dividerClass}`}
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
                  className={`col-span-1 border-t pt-3 text-start transition-colors hover:opacity-85 cursor-pointer ${dividerClass}`}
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

            <section className={`${cardClass} p-5 lg:col-span-7 space-y-3`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className={`text-sm font-semibold ${primaryText}`}>
                  {isAr ? 'البلاغات المفتوحة حسب المؤسسة (EPIC)' : 'Dossiers ouverts par EPIC'}
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigateTab('territory')}
                  className={`text-xs font-semibold cursor-pointer ${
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
    </div>
  );
};
