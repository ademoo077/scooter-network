import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Clock,
  ExternalLink,
  FileText,
  Map as MapIcon,
  Plus,
  Radio,
  Share2,
  TrendingUp,
} from 'lucide-react';
import algiersNightSat from '../../assets/images/algiers_satellite_night_1797895174757.jpg';
import algiersDaySat from '../../assets/images/algiers_satellite_day_1797895173309.jpg';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type { AnomalyRecord, WeekMeta } from '../../types/anomaly';
import { isSafeExternalUrl } from '../../utils/consentAndAnalytics';
import { DirectionProgressRing } from '../direction/DirectionProgressRing';
import {
  formatAnomalyAge,
  formatAvgDelayLabel,
  getInterceptSurfaceClass,
  getInterceptionVisualState,
  INTERCEPTION_STATE_META,
  INTERCEPTION_STATE_ORDER,
  parseExactIsoTimestampMs,
} from './stateStyles';

interface InterceptionHomeViewProps {
  anomalies: AnomalyRecord[];
  weeks: WeekMeta[];
  currentUserId: number;
  darkMode: boolean;
  isAr: boolean;
  loading: boolean;
  onSelectAnomaly: (anomaly: AnomalyRecord) => void;
  onGoToCreate: () => void;
  onGoToTab: (tab: 'stats' | 'registry' | 'map' | 'synthesis' | 'pages') => void;
  onGoToRegistryWithState: (
    state: 'all' | 'interception' | 'signalement_untreated' | 'in_progress' | 'treated'
  ) => void;
}

export const InterceptionHomeView: React.FC<InterceptionHomeViewProps> = ({
  anomalies,
  weeks,
  currentUserId,
  darkMode,
  isAr,
  loading,
  onSelectAnomaly,
  onGoToCreate,
  onGoToTab,
  onGoToRegistryWithState,
}) => {
  const prefersReduced = useReducedMotion();
  const [period, setPeriod] = useState<'week' | 'all'>('all');
  const [heroImgError, setHeroImgError] = useState(false);

  const currentWeek = useMemo(() => weeks.find((w) => w.isCurrent) ?? weeks[0], [weeks]);
  const currentWeekId = currentWeek?.id ?? '';

  const circMap = useMemo(
    () => new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c])),
    []
  );

  const scopedAnomalies = useMemo(() => {
    if (period === 'week' && currentWeekId) {
      return anomalies.filter((a) => a.week === currentWeekId);
    }
    return anomalies;
  }, [anomalies, period, currentWeekId]);

  const counts = useMemo(() => {
    let interception = 0;
    let signalementUntreated = 0;
    let inProgress = 0;
    let treated = 0;
    for (const a of scopedAnomalies) {
      const s = getInterceptionVisualState(a);
      if (s === 'interception') interception++;
      else if (s === 'signalement_untreated') signalementUntreated++;
      else if (s === 'in_progress') inProgress++;
      else treated++;
    }
    const total = scopedAnomalies.length;
    const rate = total > 0 ? (treated / total) * 100 : 0;
    return {
      total,
      interception,
      signalementUntreated,
      inProgress,
      treated,
      rate,
      treatedShare: total > 0 ? (treated / total) * 100 : 0,
      inProgressShare: total > 0 ? (inProgress / total) * 100 : 0,
      untreatedShare: total > 0 ? (signalementUntreated / total) * 100 : 0,
      interceptionShare: total > 0 ? (interception / total) * 100 : 0,
    };
  }, [scopedAnomalies]);

  // Exact timestamp delay averages (only when ISO timestamps exist)
  const avgDelays = useMemo(() => {
    let intSum = 0;
    let intCount = 0;
    let treatSum = 0;
    let treatCount = 0;
    for (const a of scopedAnomalies) {
      const createdMs = parseExactIsoTimestampMs(a.createdAt);
      const qualifiedMs = parseExactIsoTimestampMs(a.qualifiedAt);
      const resolvedMs = parseExactIsoTimestampMs(a.resolvedAt);
      if (createdMs !== null && qualifiedMs !== null && qualifiedMs >= createdMs) {
        intSum += (qualifiedMs - createdMs) / 3_600_000;
        intCount++;
      }
      const startMs = qualifiedMs ?? createdMs;
      if (
        a.status === 'treated' &&
        startMs !== null &&
        resolvedMs !== null &&
        resolvedMs >= startMs
      ) {
        treatSum += (resolvedMs - startMs) / 3_600_000;
        treatCount++;
      }
    }
    return {
      intToSig: intCount > 0 ? formatAvgDelayLabel(intSum / intCount, isAr) : null,
      sigToTreat: treatCount > 0 ? formatAvgDelayLabel(treatSum / treatCount, isAr) : null,
    };
  }, [scopedAnomalies, isAr]);

  const waitingInterceptions = useMemo(() => {
    const mine = anomalies.filter(
      (a) =>
        getInterceptionVisualState(a) === 'interception' &&
        a.createdBy === currentUserId
    );
    const list =
      mine.length > 0
        ? mine
        : anomalies.filter(
            (a) => getInterceptionVisualState(a) === 'interception'
          );
    return {
      isMineOnly: mine.length > 0,
      totalWaiting: anomalies.filter(
        (a) => getInterceptionVisualState(a) === 'interception'
      ).length,
      items: list
        .slice()
        .sort((a, b) => {
          const da = a.createdAt ? Date.parse(a.createdAt) : 0;
          const db = b.createdAt ? Date.parse(b.createdAt) : 0;
          return da - db;
        })
        .slice(0, 8),
    };
  }, [anomalies, currentUserId]);

  const trendWeeks = useMemo(() => {
    const recent = weeks.slice(0, 8).reverse();
    const buckets = recent.map((w) => {
      const subset = anomalies.filter((a) => a.week === w.id);
      let interception = 0;
      let untreated = 0;
      let inProgress = 0;
      let treated = 0;
      for (const a of subset) {
        const s = getInterceptionVisualState(a);
        if (s === 'interception') interception++;
        else if (s === 'signalement_untreated') untreated++;
        else if (s === 'in_progress') inProgress++;
        else treated++;
      }
      return {
        id: w.id,
        label: w.id.replace(/^\d{4}-/, ''),
        total: subset.length,
        interception,
        untreated,
        inProgress,
        treated,
      };
    });
    const maxTotal = Math.max(1, ...buckets.map((b) => b.total));
    return { buckets, maxTotal };
  }, [anomalies, weeks]);

  const topCAs = useMemo(() => {
    const map = new Map<
      string,
      { id: string; label: string; total: number; treated: number; interception: number; untreated: number; inProgress: number }
    >();
    for (const a of scopedAnomalies) {
      const c = circMap.get(a.circonscription);
      const label = isAr ? c?.labelAr || a.circonscription : c?.label || a.circonscription;
      let entry = map.get(a.circonscription);
      if (!entry) {
        entry = {
          id: a.circonscription,
          label,
          total: 0,
          treated: 0,
          interception: 0,
          untreated: 0,
          inProgress: 0,
        };
        map.set(a.circonscription, entry);
      }
      entry.total++;
      const s = getInterceptionVisualState(a);
      if (s === 'treated') entry.treated++;
      else if (s === 'interception') entry.interception++;
      else if (s === 'in_progress') entry.inProgress++;
      else entry.untreated++;
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [scopedAnomalies, circMap, isAr]);

  const cardCls = getInterceptSurfaceClass(darkMode);
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const primaryText = darkMode ? 'text-white' : 'text-slate-950';
  const dividerCls = darkMode ? 'border-white/[0.08]' : 'border-slate-200/90';

  const heroImageSrc = darkMode ? algiersNightSat : algiersDaySat;
  const heroScrimStyle: React.CSSProperties = darkMode
    ? {
        background:
          'linear-gradient(125deg, rgba(4, 12, 26, 0.92) 0%, rgba(7, 24, 52, 0.72) 52%, rgba(4, 13, 29, 0.90) 100%)',
      }
    : {
        background:
          'linear-gradient(125deg, rgba(7, 34, 85, 0.90) 0%, rgba(11, 58, 143, 0.72) 52%, rgba(6, 27, 64, 0.88) 100%)',
      };

  const periodBadgeLabel =
    period === 'week' && currentWeek
      ? `${currentWeek.id}`
      : isAr
        ? 'تراكم شامل'
        : 'Cumul global';

  if (loading) {
    return (
      <div className="space-y-5" aria-busy="true">
        <div className={`${cardCls} h-64 animate-pulse motion-reduce:animate-none`} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className={`${cardCls} h-28 animate-pulse motion-reduce:animate-none`}
            />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-12">
          <div className={`${cardCls} h-64 animate-pulse motion-reduce:animate-none lg:col-span-7`} />
          <div className={`${cardCls} h-64 animate-pulse motion-reduce:animate-none lg:col-span-5`} />
        </div>
      </div>
    );
  }

  const kpiCards: Array<{
    key: 'all' | 'interception' | 'signalement_untreated' | 'in_progress' | 'treated';
    label: string;
    value: number;
    sub: string;
    accentClass: string;
    Icon: typeof Radio;
  }> = [
    {
      key: 'all',
      label: isAr ? 'الإجمالي' : 'Total dossiers',
      value: counts.total,
      sub: periodBadgeLabel,
      accentClass: darkMode ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]',
      Icon: BarChart3,
    },
    {
      key: 'interception',
      label: isAr ? 'اعتراضات' : 'Interceptions',
      value: counts.interception,
      sub: isAr ? 'بانتظار الدراجة' : 'En attente scooter',
      accentClass: darkMode ? 'text-amber-400' : 'text-amber-700',
      Icon: INTERCEPTION_STATE_META.interception.Icon,
    },
    {
      key: 'signalement_untreated',
      label: isAr ? 'غير معالجة' : 'Non traités',
      value: counts.signalementUntreated,
      sub: isAr ? 'مؤهلة ميدانياً' : 'Qualifiés terrain',
      accentClass: darkMode ? 'text-rose-400' : 'text-rose-700',
      Icon: INTERCEPTION_STATE_META.signalement_untreated.Icon,
    },
    {
      key: 'in_progress',
      label: isAr ? 'قيد المعالجة' : 'En cours',
      value: counts.inProgress,
      sub: isAr ? 'تدخل جاري' : 'Intervention active',
      accentClass: darkMode ? 'text-sky-400' : 'text-sky-700',
      Icon: INTERCEPTION_STATE_META.in_progress.Icon,
    },
    {
      key: 'treated',
      label: isAr ? 'معالجة' : 'Traités',
      value: counts.treated,
      sub: `${Math.round(counts.rate)}% ${isAr ? 'مكتمل' : 'résolus'}`,
      accentClass: darkMode ? 'text-emerald-400' : 'text-emerald-700',
      Icon: INTERCEPTION_STATE_META.treated.Icon,
    },
  ];

  const todayLabel = new Date().toLocaleDateString(isAr ? 'ar-DZ' : 'fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-5">
      {/* 1. EXECUTIVE STATISTICS HERO — FIRST, inspired by responsable_general */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        className="relative overflow-hidden rounded-3xl border border-white/15 bg-[#040d1d] p-5 text-white shadow-[0_20px_50px_-24px_rgba(2,10,24,0.82)] sm:p-6"
        aria-label={isAr ? 'ملخص الإحصائيات' : 'Synthèse statistique'}
      >
        {!heroImgError ? (
          <img
            src={heroImageSrc}
            alt={
              isAr
                ? 'صورة فضائية لولاية الجزائر'
                : "Vue satellite de la Wilaya d'Alger"
            }
            loading="eager"
            decoding="async"
            onError={() => setHeroImgError(true)}
            className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[50%_58%] opacity-90"
          />
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_70%_at_70%_45%,rgba(11,58,143,0.62),transparent_72%)]"
          />
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={heroScrimStyle}
        />

        <div className="relative z-10 space-y-5">
          {/* Top row: Title + Period toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                  {isAr ? 'لوحة المراقبة والإحصائيات' : 'Pilotage & Statistiques Réseaux'}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-200/85">
                {isAr ? 'ولاية الجزائر' : "Wilaya d'Alger"} · {todayLabel}
              </p>
            </div>

            <div
              className="inline-flex shrink-0 rounded-xl border border-white/15 bg-[#041022]/65 p-1 backdrop-blur-md"
              role="group"
              aria-label={isAr ? 'الفترة' : 'Période'}
            >
              {(
                [
                  { id: 'all', fr: 'Toutes périodes', ar: 'كل الفترات' },
                  { id: 'week', fr: 'Semaine en cours', ar: 'هذا الأسبوع' },
                ] as const
              ).map((opt) => {
                const active = period === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPeriod(opt.id)}
                    aria-pressed={active}
                    className={`min-h-[34px] whitespace-nowrap rounded-lg px-3.5 text-xs font-semibold transition-all duration-150 cursor-pointer ${
                      active
                        ? 'bg-white text-[#072255] shadow-sm'
                        : 'text-slate-100/85 hover:text-white'
                    }`}
                  >
                    {isAr ? opt.ar : opt.fr}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center Row: DirectionProgressRing + Key Stats Readout + Actions */}
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
              <DirectionProgressRing
                percent={counts.rate}
                size={134}
                strokeWidth={11}
                isDark={darkMode}
                onDarkSurface
                label={isAr ? 'نسبة المعالجة' : 'Taux de traitement'}
                sublabel={isAr ? 'معالجة' : 'Traités'}
              />

              <div className="w-full space-y-2.5 text-center sm:w-auto sm:min-w-[260px] sm:text-start">
                <p className="text-xs font-semibold text-[#a8c8ff]">
                  {isAr ? 'نسبة المعالجة' : 'Taux de traitement'} · {periodBadgeLabel}
                </p>
                <p className="font-mono text-3xl font-bold tabular-nums leading-none tracking-tight text-white sm:text-4xl">
                  {counts.treated}
                  <span className="text-base font-medium text-slate-200/80 sm:text-lg">
                    {' '}
                    / {counts.total}
                  </span>
                </p>
                <p className="text-xs text-slate-200/90 tabular-nums">
                  {counts.interception}{' '}
                  {isAr ? 'اعتراض' : 'interceptions'} · {counts.signalementUntreated}{' '}
                  {isAr ? 'غير معالج' : 'non traités'} · {counts.inProgress}{' '}
                  {isAr ? 'قيد المعالجة' : 'en cours'}
                </p>

                {/* Animated 4-state proportional bar */}
                <div className="mx-auto flex h-2.5 w-full max-w-[300px] overflow-hidden rounded-full bg-white/15 sm:mx-0">
                  {counts.treatedShare > 0 && (
                    <motion.div
                      initial={prefersReduced ? false : { width: 0 }}
                      animate={{ width: `${counts.treatedShare}%` }}
                      transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-emerald-400"
                    />
                  )}
                  {counts.inProgressShare > 0 && (
                    <motion.div
                      initial={prefersReduced ? false : { width: 0 }}
                      animate={{ width: `${counts.inProgressShare}%` }}
                      transition={{ duration: 0.6, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-sky-400"
                    />
                  )}
                  {counts.untreatedShare > 0 && (
                    <motion.div
                      initial={prefersReduced ? false : { width: 0 }}
                      animate={{ width: `${counts.untreatedShare}%` }}
                      transition={{ duration: 0.6, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-rose-400"
                    />
                  )}
                  {counts.interceptionShare > 0 && (
                    <motion.div
                      initial={prefersReduced ? false : { width: 0 }}
                      animate={{ width: `${counts.interceptionShare}%` }}
                      transition={{ duration: 0.6, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
                      className="h-full bg-amber-400"
                    />
                  )}
                </div>

                {/* Inline exact delay metrics */}
                {(avgDelays.intToSig || avgDelays.sigToTreat) && (
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[11px] text-slate-200/90 sm:justify-start">
                    {avgDelays.intToSig && (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                        {isAr ? 'اعتراض←بلاغ:' : 'Int.→Sig.:'} {avgDelays.intToSig}
                      </span>
                    )}
                    {avgDelays.sigToTreat && (
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Clock className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                        {isAr ? 'بلاغ←معالجة:' : 'Sig.→Trait.:'} {avgDelays.sigToTreat}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Hero Actions */}
            <div className="flex flex-col gap-2.5 border-t border-white/15 pt-4 sm:flex-row lg:min-w-[270px] lg:flex-col lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0">
              <button
                type="button"
                onClick={() => onGoToTab('stats')}
                className="group flex min-h-[50px] flex-1 items-center justify-between gap-3 rounded-xl border border-white/20 bg-[#041022]/60 px-4 py-2.5 text-start backdrop-blur-md transition-all duration-150 hover:border-[#7aa7ff]/60 hover:bg-[#041022]/85 cursor-pointer"
              >
                <span className="flex items-center gap-2.5 text-xs font-semibold text-white">
                  <BarChart3 className="h-4 w-4 text-[#a8c8ff]" aria-hidden="true" />
                  <span>{isAr ? 'فتح الإحصائيات المفصلة' : 'Statistiques détaillées'}</span>
                </span>
                <ArrowRight
                  className="h-4 w-4 text-slate-300 transition-transform duration-150 group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
                  aria-hidden="true"
                />
              </button>

              <button
                type="button"
                onClick={onGoToCreate}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 text-xs font-bold text-white shadow-[0_10px_24px_-8px_rgba(245,158,11,0.75)] transition-all duration-150 hover:brightness-110 active:scale-[0.98] cursor-pointer"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isAr ? 'إضافة اعتراض جديد' : 'Nouvelle interception'}</span>
              </button>
            </div>
          </div>
        </div>
      </motion.section>

      {/* 2. STAGGERED 5 KPI CARDS (Stats-First!) */}
      <section aria-label={isAr ? 'المؤشرات الرئيسية' : 'Indicateurs clés'}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {kpiCards.map((card, idx) => {
            const Icon = card.Icon;
            return (
              <motion.button
                key={card.key}
                type="button"
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.25,
                  delay: prefersReduced ? 0 : 0.04 * idx,
                  ease: [0.22, 1, 0.36, 1],
                }}
                whileHover={prefersReduced ? undefined : { y: -2 }}
                onClick={() => onGoToRegistryWithState(card.key)}
                className={`${getInterceptSurfaceClass(darkMode, true)} group flex flex-col justify-between p-4 text-start cursor-pointer ${
                  card.key === 'all'
                    ? ''
                    : darkMode
                      ? INTERCEPTION_STATE_META[card.key].borderStartDark
                      : INTERCEPTION_STATE_META[card.key].borderStartLight
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`truncate text-xs font-semibold ${mutedCls}`}>
                    {card.label}
                  </span>
                  <Icon className={`h-4 w-4 shrink-0 ${card.accentClass}`} aria-hidden="true" />
                </div>
                <div className={`mt-2.5 font-mono text-2xl font-bold tabular-nums tracking-tight sm:text-3xl ${card.accentClass}`}>
                  {card.value}
                </div>
                <div className={`mt-1 flex items-center justify-between gap-1 text-[11px] ${mutedCls}`}>
                  <span className="truncate">{card.sub}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-50 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden="true" />
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* 3. CHARTS FIRST: 8-week trend + Top 5 CA */}
      <div className="grid gap-4 lg:grid-cols-12">
        <motion.section
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.08 }}
          className={`${cardCls} flex flex-col p-5 lg:col-span-7`}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TrendingUp className={`h-4 w-4 ${darkMode ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`} aria-hidden="true" />
              <h2 className="text-sm font-bold tracking-tight">
                {isAr ? 'الاتجاه الأسبوعي' : 'Tendance hebdomadaire (8 semaines)'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              {INTERCEPTION_STATE_ORDER.map((k) => {
                const m = INTERCEPTION_STATE_META[k];
                return (
                  <span key={k} className={`inline-flex items-center gap-1.5 ${mutedCls}`}>
                    <span className={`h-2 w-2 rounded-sm ${m.dotClass}`} />
                    <span>{isAr ? m.shortAr : m.shortFr}</span>
                  </span>
                );
              })}
            </div>
          </div>

          {trendWeeks.buckets.length === 0 ? (
            <p className={`py-10 text-center text-xs ${mutedCls}`}>
              {isAr ? 'لا توجد بيانات أسبوعية بعد.' : 'Aucune donnée hebdomadaire disponible.'}
            </p>
          ) : (
            <div className="mt-auto grid grid-cols-4 items-end gap-2.5 pt-2 sm:grid-cols-8">
              {trendWeeks.buckets.map((b, i) => {
                const heightPct =
                  b.total > 0
                    ? Math.max(10, Math.round((b.total / trendWeeks.maxTotal) * 100))
                    : 0;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onGoToTab('stats')}
                    className="group flex flex-col items-center gap-2 cursor-pointer"
                  >
                    <span className={`font-mono text-[11px] font-semibold tabular-nums ${mutedCls} group-hover:text-white`}>
                      {b.total}
                    </span>
                    <div
                      className={`flex h-36 w-full max-w-[38px] flex-col justify-end overflow-hidden rounded-lg ${
                        darkMode ? 'bg-white/[0.04]' : 'bg-slate-100'
                      }`}
                    >
                      {b.total > 0 && (
                        <motion.div
                          initial={prefersReduced ? false : { scaleY: 0 }}
                          animate={{ scaleY: 1 }}
                          transition={{
                            duration: 0.45,
                            delay: prefersReduced ? 0 : 0.04 * i,
                            ease: [0.22, 1, 0.36, 1],
                          }}
                          style={{ height: `${heightPct}%`, transformOrigin: 'bottom' }}
                          className="flex w-full flex-col overflow-hidden rounded-t-md transition-all group-hover:brightness-110"
                        >
                          {b.interception > 0 && (
                            <div
                              className="w-full bg-amber-500"
                              style={{ flexGrow: b.interception }}
                              title={`${b.interception} interception(s)`}
                            />
                          )}
                          {b.untreated > 0 && (
                            <div
                              className="w-full bg-rose-500"
                              style={{ flexGrow: b.untreated }}
                              title={`${b.untreated} non traité(s)`}
                            />
                          )}
                          {b.inProgress > 0 && (
                            <div
                              className="w-full bg-sky-500"
                              style={{ flexGrow: b.inProgress }}
                              title={`${b.inProgress} en cours`}
                            />
                          )}
                          {b.treated > 0 && (
                            <div
                              className="w-full bg-emerald-500"
                              style={{ flexGrow: b.treated }}
                              title={`${b.treated} traité(s)`}
                            />
                          )}
                        </motion.div>
                      )}
                    </div>
                    <span className={`truncate font-mono text-[10px] ${mutedCls}`}>
                      {b.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </motion.section>

        {/* Top 5 CA */}
        <motion.section
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, delay: 0.12 }}
          className={`${cardCls} flex flex-col p-5 lg:col-span-5`}
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-tight">
              {isAr ? 'أكثر المقاطعات نشاطاً (Top 5 CA)' : 'Top 5 Circonscriptions (CA)'}
            </h2>
            <button
              type="button"
              onClick={() => onGoToTab('stats')}
              className={`text-xs font-semibold cursor-pointer ${
                darkMode ? 'text-[#7aa7ff] hover:text-white' : 'text-[#0b3a8f] hover:underline'
              }`}
            >
              {isAr ? 'التفاصيل' : 'Explorer'} →
            </button>
          </div>

          {topCAs.length === 0 ? (
            <p className={`py-10 text-center text-xs ${mutedCls}`}>
              {isAr ? 'لا توجد بيانات لهذه الفترة.' : 'Aucune donnée sur cette période.'}
            </p>
          ) : (
            <div className="space-y-3.5">
              {topCAs.map((ca, idx) => {
                const maxCa = Math.max(1, topCAs[0].total);
                const widthPct = (ca.total / maxCa) * 100;
                const rate = ca.total > 0 ? Math.round((ca.treated / ca.total) * 100) : 0;
                return (
                  <div key={ca.id} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className={`truncate font-semibold ${primaryText}`}>
                        {ca.label}
                      </span>
                      <span className="shrink-0 font-mono tabular-nums">
                        <span className="font-bold">{ca.total}</span>
                        <span className={`ms-2 text-[10px] ${mutedCls}`}>{rate}%</span>
                      </span>
                    </div>
                    <div
                      className={`h-2.5 w-full overflow-hidden rounded-full ${
                        darkMode ? 'bg-white/[0.06]' : 'bg-slate-100'
                      }`}
                    >
                      <motion.div
                        initial={prefersReduced ? false : { scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{
                          duration: 0.45,
                          delay: prefersReduced ? 0 : 0.05 * idx,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        style={{
                          width: `${widthPct}%`,
                          transformOrigin: isAr ? 'right' : 'left',
                        }}
                        className="flex h-full overflow-hidden rounded-full"
                      >
                        {ca.treated > 0 && (
                          <div className="h-full bg-emerald-500" style={{ flexGrow: ca.treated }} />
                        )}
                        {ca.inProgress > 0 && (
                          <div className="h-full bg-sky-500" style={{ flexGrow: ca.inProgress }} />
                        )}
                        {ca.untreated > 0 && (
                          <div className="h-full bg-rose-500" style={{ flexGrow: ca.untreated }} />
                        )}
                        {ca.interception > 0 && (
                          <div className="h-full bg-amber-500" style={{ flexGrow: ca.interception }} />
                        )}
                      </motion.div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Quick Jump Row */}
          <div className={`mt-auto grid grid-cols-3 gap-2 border-t pt-4 ${dividerCls}`}>
            {(
              [
                { id: 'map', label: isAr ? 'الخريطة' : 'Carte', Icon: MapIcon },
                { id: 'synthesis', label: isAr ? 'الملخص' : 'Synthèse', Icon: FileText },
                { id: 'pages', label: isAr ? 'الصفحات' : 'Pages', Icon: Share2 },
              ] as const
            ).map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => onGoToTab(q.id)}
                className={`flex min-h-9 items-center justify-center gap-1.5 rounded-xl border text-[11px] font-semibold transition-colors cursor-pointer ${
                  darkMode
                    ? 'border-white/[0.1] bg-white/[0.03] text-slate-200 hover:border-[#7aa7ff]/40 hover:bg-white/[0.08]'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                <q.Icon className="h-3.5 w-3.5 text-[#7aa7ff]" aria-hidden="true" />
                <span>{q.label}</span>
              </button>
            ))}
          </div>
        </motion.section>
      </div>

      {/* 4. PENDING INTERCEPTIONS QUEUE */}
      <motion.section
        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.16 }}
        className={`${cardCls} overflow-hidden`}
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}
        >
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight">
              <Radio className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>
                {waitingInterceptions.isMineOnly
                  ? isAr
                    ? 'اعتراضاتي في انتظار المفتش'
                    : 'Mes interceptions en attente du scooter'
                  : isAr
                    ? 'الاعتراضات في انتظار المفتش'
                    : 'Interceptions en attente du scooter'}
              </span>
              {waitingInterceptions.totalWaiting > 0 && (
                <span
                  className={`rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                    darkMode
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {waitingInterceptions.totalWaiting}
                </span>
              )}
            </h2>
            <p className={`mt-0.5 text-xs ${mutedCls}`}>
              {isAr
                ? 'مرتبة من الأقدم إلى الأحدث لتسريع المتابعة الميدانية'
                : 'Classées de la plus ancienne à la plus récente pour prioriser le terrain'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onGoToRegistryWithState('interception')}
            className={`text-xs font-semibold cursor-pointer ${
              darkMode
                ? 'text-[#7aa7ff] hover:text-white'
                : 'text-[#0b3a8f] hover:underline'
            }`}
          >
            {isAr ? 'عرض الكل' : 'Voir tout'} →
          </button>
        </div>

        {waitingInterceptions.items.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Radio
              className={`mx-auto h-7 w-7 opacity-40 ${mutedCls}`}
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-semibold">
              {isAr
                ? 'لا توجد اعتراضات قيد الانتظار'
                : 'Aucune interception en attente'}
            </p>
            <p className={`mt-1 text-xs ${mutedCls}`}>
              {isAr
                ? 'كل المنشورات المعترضة تم تأهيلها أو لم يتم تسجيل أي اعتراض بعد.'
                : 'Toutes les interceptions ont été qualifiées ou aucune n’est encore enregistrée.'}
            </p>
            <button
              type="button"
              onClick={onGoToCreate}
              className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-4 text-xs font-bold text-white shadow-[0_8px_20px_-8px_rgba(245,158,11,0.7)] hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'اعتراض جديد' : 'Nouvelle interception'}</span>
            </button>
          </div>
        ) : (
          <ul
            className={`divide-y ${
              darkMode ? 'divide-white/[0.06]' : 'divide-slate-200/80'
            }`}
          >
            {waitingInterceptions.items.map((item) => {
              const age = formatAnomalyAge(item, isAr);
              const circ = circMap.get(item.circonscription);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => onSelectAnomaly(item)}
                    className={`flex w-full items-center justify-between gap-4 border-s-4 border-s-amber-500 px-5 py-3.5 text-start cursor-pointer transition-colors duration-150 ${
                      darkMode ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-50/90'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold">
                          {item.reference}
                        </span>
                        <span
                          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            darkMode
                              ? 'bg-white/[0.08] text-slate-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {item.epic}
                        </span>
                        <span className={`text-xs ${mutedCls}`}>
                          {item.commune} ·{' '}
                          {isAr
                            ? circ?.labelAr || item.circonscription
                            : circ?.label || item.circonscription}
                        </span>
                      </div>
                      <div className={`truncate text-xs ${mutedCls}`}>
                        {item.location || '—'}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                      {item.sourceUrl && isSafeExternalUrl(item.sourceUrl) && (
                        <span
                          onClick={(e) => e.stopPropagation()}
                          className="hidden sm:inline-flex"
                        >
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={isAr ? 'رابط المنشور' : 'Ouvrir le lien source'}
                            className={`rounded-lg p-1.5 transition-colors ${
                              darkMode
                                ? 'text-[#7aa7ff] hover:bg-white/[0.08]'
                                : 'text-[#0b3a8f] hover:bg-slate-200/70'
                            }`}
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        </span>
                      )}
                      <span
                        className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                          age.days >= 3
                            ? darkMode
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-amber-100 text-amber-900'
                            : darkMode
                              ? 'bg-white/[0.08] text-slate-200'
                              : 'bg-slate-100 text-slate-800'
                        }`}
                      >
                        {age.label}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </motion.section>
    </div>
  );
};
