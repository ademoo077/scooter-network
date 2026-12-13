import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Plus,
  TrendingUp,
} from 'lucide-react';
import { AnomalyRecord, WeekId } from '../types/anomaly';
import { computeWeeklyReport, WeeklyReportMetrics } from '../utils/aggregateReport';
import { getCalendarWeeks } from '../utils/weekCalendar';
import { StatCard } from './ui';
import { WilayaLogo } from './WilayaLogo';

interface CommandHeroProps {
  metrics: WeeklyReportMetrics;
  anomalies: AnomalyRecord[];
  weekId: WeekId;
  onInspectStatus?: (status: 'all' | 'treated' | 'untreated') => void;
  onOpenPerformance?: () => void;
  onOpenNewAnomaly?: () => void;
}

function Sparkline({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const points = values
    .map((value, index) => {
      const x = values.length === 1 ? 0 : (index / (values.length - 1)) * 116;
      const y = 32 - ((value - min) / span) * 26;
      return `${x + 2},${y + 2}`;
    })
    .join(' ');

  return (
    <svg
      viewBox="0 0 120 36"
      className="ui-sparkline h-9 w-30 overflow-visible"
      role="img"
      aria-label="Évolution des déclarations sur trois semaines"
    >
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5eead4" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#5eead4" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polyline
        points={`2,36 ${points} 118,36`}
        fill="url(#spark-fill)"
        stroke="none"
      />
      <polyline
        points={points}
        fill="none"
        stroke="#5eead4"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points.split(' ').map((point, index) => {
        const [cx, cy] = point.split(',');
        return <circle key={index} cx={cx} cy={cy} r="2.5" fill="#ffffff" />;
      })}
    </svg>
  );
}

export const CommandHero: React.FC<CommandHeroProps> = ({
  metrics,
  anomalies,
  weekId,
  onInspectStatus,
  onOpenPerformance,
  onOpenNewAnomaly,
}) => {
  const reduce = useReducedMotion();
  const trio = useMemo(() => {
    const calendarWeeks = getCalendarWeeks(
      new Date(),
      anomalies.map((a) => a.week)
    );
    const ids = calendarWeeks.slice(0, 3).map((week) => week.id);
    if (!ids.includes(weekId)) ids.unshift(weekId);
    return ids
      .slice(0, 3)
      .reverse()
      .map((id) => computeWeeklyReport(anomalies, id));
  }, [anomalies, weekId]);

  const rate = metrics.rate ?? 0;
  const radius = 30;
  const circumference = 2 * Math.PI * radius;
  const dash = (Math.min(100, Math.max(0, rate)) / 100) * circumference;

  return (
    <section className="no-print mb-5" aria-label="Vue de commandement hebdomadaire">
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }}
        className="ui-hero relative overflow-hidden rounded-[var(--radius-card)] p-5 text-white shadow-3"
      >
        {/* Filigree administrative contour */}
        <svg
          aria-hidden="true"
          viewBox="0 0 220 140"
          className="pointer-events-none absolute -end-6 -top-6 h-52 w-80 opacity-[0.13]"
        >
          <path
            d="M46 12 L96 6 L138 22 L178 18 L206 48 L194 82 L212 110 L176 132 L132 124 L88 136 L50 116 L18 96 L28 62 L12 36 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M62 34 L98 28 L128 42 L158 38 L178 58 L166 80 L180 102 L148 114 L112 106 L76 116 L48 98 L56 70 L44 50 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
          />
          <circle cx="110" cy="72" r="7" fill="currentColor" />
        </svg>

        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div className="min-w-0">
            <div className="mb-2.5 flex items-center gap-2.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white/90">
              <WilayaLogo size="xs" className="ring-white/30" />
              <span>Direction de l&apos;Environnement · Wilaya d&apos;Alger (16)</span>
            </div>
            <h1 className="font-display text-xl font-extrabold leading-tight tracking-tight text-white sm:text-2xl">
              Synthèse hebdomadaire environnementale
            </h1>
            <p className="mt-1.5 max-w-xl text-xs text-white/90">
              {metrics.weekMeta.label} · {metrics.weekMeta.periodLabel} — pilotage des
              anomalies par circonscription, typologie et EPIC.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-3">
              {onOpenNewAnomaly && (
                <button
                  type="button"
                  onClick={onOpenNewAnomaly}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-control)] bg-white px-3.5 py-2 text-xs font-extrabold text-primary shadow-sm transition-transform hover:scale-[1.01] hover:bg-white/95 cursor-pointer"
                >
                  <Plus className="h-4 w-4 shrink-0" strokeWidth={2.25} />
                  <span>Signaler une anomalie</span>
                </button>
              )}
              <span className="font-mono-tabular rounded-[var(--radius-control)] bg-white/15 px-2.5 py-1 text-[11px] font-bold tabular-nums text-white">
                {metrics.weekMeta.label}
                {metrics.weekMeta.isCurrent ? ' · En cours' : ''}
              </span>
              <Sparkline values={trio.map((m) => m.total)} />
            </div>
          </div>

          <div className="relative flex items-center gap-4">
            <div className="relative h-20 w-20 shrink-0">
              <svg viewBox="0 0 72 72" className="h-20 w-20 -rotate-90">
                <circle
                  cx="36"
                  cy="36"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.22)"
                  strokeWidth="7"
                />
                <motion.circle
                  cx="36"
                  cy="36"
                  r={radius}
                  fill="none"
                  stroke="#5eead4"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  initial={reduce ? false : { strokeDashoffset: circumference }}
                  animate={{ strokeDashoffset: circumference - dash }}
                  transition={{ duration: 0.75, ease: [0.2, 0.8, 0.2, 1] }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono-tabular text-lg font-extrabold leading-none tabular-nums text-white">
                  {Math.round(rate)}%
                </span>
                <span className="text-[8px] font-bold uppercase tracking-wider text-white/85">
                  traité
                </span>
              </div>
            </div>
            <div className="hidden sm:block">
              <p className="text-[10px] font-bold uppercase tracking-wider text-white/85">
                Traitées / déclarées
              </p>
              <p className="font-mono-tabular mt-0.5 text-sm font-bold tabular-nums text-white">
                {metrics.treated} / {metrics.total}
              </p>
              <p className="mt-1 text-[10px] text-white/85">Objectif : 100 %</p>
            </div>
          </div>
        </div>
      </motion.div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Déclarations"
          value={metrics.total}
          hint={`${metrics.weekMeta.label} · périmètre complet`}
          icon={<ClipboardList className="h-4 w-4" strokeWidth={1.75} />}
          tone="primary"
          trend={
            metrics.deltaTotal === null
              ? 'Première semaine observée'
              : `Variation ${metrics.deltaTotal > 0 ? '+' : ''}${metrics.deltaTotal} vs semaine précédente`
          }
          delay={0.03}
          onClick={onInspectStatus ? () => onInspectStatus('all') : undefined}
        />
        <StatCard
          label="Dossiers traités"
          value={metrics.treated}
          hint="Clôturés et validés"
          icon={<CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />}
          tone="emerald"
          progress={rate}
          delay={0.07}
          onClick={onInspectStatus ? () => onInspectStatus('treated') : undefined}
        />
        <StatCard
          label="En attente"
          value={metrics.untreated}
          hint="À instruire cette semaine"
          icon={<AlertTriangle className="h-4 w-4" strokeWidth={1.75} />}
          tone="ruby"
          progress={100 - rate}
          delay={0.11}
          onClick={onInspectStatus ? () => onInspectStatus('untreated') : undefined}
        />
        <StatCard
          label="Taux de traitement"
          value={`${Math.round(rate)}%`}
          hint="Performance par circonscription & EPIC"
          icon={<TrendingUp className="h-4 w-4" strokeWidth={1.75} />}
          tone="amber"
          trend={
            metrics.deltaRatePts === null
              ? 'Référence initiale'
              : `${metrics.deltaRatePts > 0 ? '+' : ''}${metrics.deltaRatePts.toFixed(1)} pt vs S−1`
          }
          delay={0.15}
          onClick={onOpenPerformance}
        />
      </div>
    </section>
  );
};
