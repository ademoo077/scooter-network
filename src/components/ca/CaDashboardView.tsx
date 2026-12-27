import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Filter,
  Layers,
  LayoutGrid,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Table2,
  TrendingUp,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS, EPICS } from '../../data/anomaliesData';
import { ANOMALY_DOMAINS, ANOMALY_GROUPS } from '../../data/anomalyTaxonomy';
import type {
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
} from '../../types/anomaly';
import { parseFrDateToIso, resolveRecordDomainMeta } from '../../utils/aggregateReport';
import { AuthImg } from '../ui';
import { DirectionProgressRing } from '../direction/DirectionProgressRing';
import { DirectionMonthlyCurveChart } from '../direction/DirectionMonthlyCurveChart';
import {
  buildAnomalyReadModel,
  buildDailyBuckets,
  buildMonthlyBuckets,
  getEpicColorClasses,
} from '../direction/directionHelpers';

interface CaDashboardViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies: AnomalyRecord[];
  canTreat: boolean;
  canRegistry?: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onOpenRecord: (record: AnomalyRecord) => void;
  onOpenRegistry: (commune?: string, status?: AnomalyStatus | 'all') => void;
}

interface DrilldownState {
  title: string;
  subtitle: string;
  items: AnomalyRecord[];
}

type PeriodPreset = 'all' | '7d' | '30d' | 'custom';
type DomainSortMode = 'volume' | 'untreated' | 'ordre' | 'rate';
type DomainViewMode = 'grid' | 'table';
type CrossMode = 'epic' | 'group';

function getTileTone(total: number, rate: number, darkMode: boolean): string {
  if (total === 0) {
    return darkMode
      ? 'border-slate-800/90 bg-[#081322] text-slate-300 hover:border-slate-700'
      : 'border-slate-200 bg-slate-50/90 text-slate-700 hover:border-slate-300';
  }
  if (rate >= 80) {
    return darkMode
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100 hover:border-emerald-400/75'
      : 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:border-emerald-400';
  }
  if (rate >= 45) {
    return darkMode
      ? 'border-amber-500/40 bg-amber-500/10 text-amber-100 hover:border-amber-400/75'
      : 'border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-400';
  }
  return darkMode
    ? 'border-red-500/40 bg-red-500/10 text-red-100 hover:border-red-400/75'
    : 'border-red-300 bg-red-50 text-red-950 hover:border-red-400';
}

function getRateBarColor(total: number, rate: number): string {
  if (total === 0) return 'bg-slate-500/30';
  if (rate >= 80) return 'bg-emerald-500';
  if (rate >= 45) return 'bg-amber-500';
  return 'bg-red-500';
}

function getIsoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export const CaDashboardView: React.FC<CaDashboardViewProps> = ({
  circonscriptionId,
  anomalies,
  canTreat,
  canRegistry = true,
  darkMode,
  lang,
  onOpenRecord,
  onOpenRegistry,
}) => {
  const isAr = lang === 'ar';

  // Fluid Unified Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [communeFilter, setCommuneFilter] = useState<string>('');
  const [epicFilter, setEpicFilter] = useState<string>('');
  const [domainFilter, setDomainFilter] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<AnomalyStatus | 'all'>('all');
  const [periodPreset, setPeriodPreset] = useState<PeriodPreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [filtersExpanded, setFiltersExpanded] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true
  );

  // Section display toggles
  const [showAllEpics, setShowAllEpics] = useState(true);
  const [selectedGroupOrdre, setSelectedGroupOrdre] = useState<number | 'all'>('all');
  const [domainSearch, setDomainSearch] = useState('');
  const [domainOnlyActive, setDomainOnlyActive] = useState(true);
  const [domainSort, setDomainSort] = useState<DomainSortMode>('volume');
  const [domainViewMode, setDomainViewMode] = useState<DomainViewMode>('grid');
  const [crossMode, setCrossMode] = useState<CrossMode>('epic');

  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);
  const [drawerStatusTab, setDrawerStatusTab] = useState<'all' | AnomalyStatus>('all');

  useEffect(() => {
    if (!drilldown) return;
    setDrawerStatusTab('all');
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrilldown(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [drilldown]);

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId) ?? null,
    [circonscriptionId]
  );

  // Applicable EPICs for this CA (from official EPICS registry)
  const applicableEpics = useMemo(() => {
    return EPICS.filter(
      (e) =>
        e.allowedCirconscriptions === 'all' ||
        e.allowedCirconscriptions.includes(circonscriptionId)
    );
  }, [circonscriptionId]);

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (searchQuery.trim()) n += 1;
    if (communeFilter) n += 1;
    if (epicFilter) n += 1;
    if (domainFilter) n += 1;
    if (statusFilter !== 'all') n += 1;
    if (periodPreset !== 'all' || dateFrom || dateTo) n += 1;
    return n;
  }, [searchQuery, communeFilter, epicFilter, domainFilter, statusFilter, periodPreset, dateFrom, dateTo]);

  const resetFilters = () => {
    setSearchQuery('');
    setCommuneFilter('');
    setEpicFilter('');
    setDomainFilter('');
    setStatusFilter('all');
    setPeriodPreset('all');
    setDateFrom('');
    setDateTo('');
  };

  const handleSelectPeriod = (preset: PeriodPreset) => {
    setPeriodPreset(preset);
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (preset === '7d') {
      setDateFrom(getIsoDaysAgo(7));
      setDateTo('');
    } else if (preset === '30d') {
      setDateFrom(getIsoDaysAgo(30));
      setDateTo('');
    }
  };

  // Master filtered anomalies powering EVERY KPI, table, chart & queue
  const filteredAnomalies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return anomalies.filter((a) => {
      if (communeFilter && a.commune !== communeFilter) return false;
      if (epicFilter && a.epic !== epicFilter) return false;
      if (domainFilter && String(a.domaineOrdre ?? '') !== domainFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (dateFrom || dateTo) {
        const iso = parseFrDateToIso(a.reportedAt);
        if (!iso) return false;
        if (dateFrom && iso < dateFrom) return false;
        if (dateTo && iso > dateTo) return false;
      }
      if (q) {
        const rm = buildAnomalyReadModel(a, ANOMALY_DOMAINS, ANOMALY_TYPES, isAr);
        const hay = [
          rm.domainLabel,
          rm.subTypeLabel,
          a.commune,
          a.epic,
          a.location,
          a.domaineAr,
          a.subTypeAr,
          a.notes,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    anomalies,
    searchQuery,
    communeFilter,
    epicFilter,
    domainFilter,
    statusFilter,
    dateFrom,
    dateTo,
    isAr,
  ]);

  const kpis = useMemo(() => {
    const total = filteredAnomalies.length;
    const treated = filteredAnomalies.filter((a) => a.status === 'treated').length;
    const inProgress = filteredAnomalies.filter((a) => a.status === 'in_progress').length;
    const untreated = filteredAnomalies.filter((a) => a.status === 'untreated').length;
    const rate = total > 0 ? Math.round((treated / total) * 1000) / 10 : 0;
    return { total, treated, inProgress, untreated, rate };
  }, [filteredAnomalies]);

  // 1. Commune stats (all communes of the CA, including 0-count)
  const communeRows = useMemo(() => {
    const details = caDef?.communeDetails ?? [];
    return details.map((c) => {
      const items = filteredAnomalies.filter((a) => a.commune === c.nameFr);
      const total = items.length;
      const treated = items.filter((a) => a.status === 'treated').length;
      const inProgress = items.filter((a) => a.status === 'in_progress').length;
      const untreated = items.filter((a) => a.status === 'untreated').length;
      const rate = total > 0 ? (treated / total) * 100 : 0;
      return { nameFr: c.nameFr, nameAr: c.nameAr, total, treated, inProgress, untreated, rate, items };
    });
  }, [caDef, filteredAnomalies]);

  // 2. EPIC stats (all applicable EPICs OR active only)
  const epicRows = useMemo(() => {
    const byEpic = new Map<string, AnomalyRecord[]>();
    for (const a of filteredAnomalies) {
      const key = a.epic || 'AUTRE';
      const arr = byEpic.get(key) ?? [];
      arr.push(a);
      byEpic.set(key, arr);
    }

    const keys = new Set<string>();
    if (showAllEpics) {
      for (const e of applicableEpics) keys.add(e.code);
    }
    for (const k of byEpic.keys()) keys.add(k);

    return Array.from(keys)
      .map((code) => {
        const meta = EPICS.find((e) => e.code === code);
        const items = byEpic.get(code) ?? [];
        const total = items.length;
        const treated = items.filter((a) => a.status === 'treated').length;
        const inProgress = items.filter((a) => a.status === 'in_progress').length;
        const untreated = items.filter((a) => a.status === 'untreated').length;
        return {
          code,
          label: meta?.label ?? code,
          fullName: meta?.fullName ?? code,
          total,
          treated,
          inProgress,
          untreated,
          rate: total > 0 ? (treated / total) * 100 : 0,
          items,
        };
      })
      .sort((a, b) => b.total - a.total || a.code.localeCompare(b.code));
  }, [applicableEpics, filteredAnomalies, showAllEpics]);

  const maxEpicTotal = useMemo(
    () => Math.max(1, ...epicRows.map((r) => r.total)),
    [epicRows]
  );

  // 3. Official 70 Anomalie / Domaine stats (uses resolveRecordDomainMeta so no record is dropped)
  const allDomainStats = useMemo(() => {
    const byOrdre = new Map<number, AnomalyRecord[]>();
    for (const a of filteredAnomalies) {
      const ordre =
        typeof a.domaineOrdre === 'number'
          ? a.domaineOrdre
          : resolveRecordDomainMeta(a).ordre;
      const arr = byOrdre.get(ordre) ?? [];
      arr.push(a);
      byOrdre.set(ordre, arr);
    }
    const groupByOrdre = new Map(ANOMALY_GROUPS.map((g) => [g.ordre, g]));
    const typeById = new Map(ANOMALY_TYPES.map((t) => [t.id, t]));
    return ANOMALY_DOMAINS.map((d) => {
      const items = byOrdre.get(d.ordre) ?? [];
      const total = items.length;
      const treated = items.filter((a) => a.status === 'treated').length;
      const inProgress = items.filter((a) => a.status === 'in_progress').length;
      const untreated = items.filter((a) => a.status === 'untreated').length;
      const openCount = untreated + inProgress;
      const group = groupByOrdre.get(d.groupeOrdre);
      const macroMeta = typeById.get(d.macroType);
      return {
        ordre: d.ordre,
        groupeOrdre: d.groupeOrdre,
        groupLabelFr: group?.labelFr ?? `Groupe ${d.groupeOrdre}`,
        groupLabelAr: group?.labelAr ?? `مجموعة ${d.groupeOrdre}`,
        domaineAr: d.domaineAr,
        macroLabelFr: macroMeta?.labelFr ?? '',
        macroLabelAr: macroMeta?.labelAr ?? '',
        suggestedEpic: d.suggestedEpic,
        subTypesCount: d.types.length,
        total,
        treated,
        inProgress,
        untreated,
        openCount,
        rate: total > 0 ? (treated / total) * 100 : 0,
        items,
      };
    });
  }, [filteredAnomalies]);

  const groupCounts = useMemo(() => {
    const map = new Map<number, { domains: number; activeDomains: number; anomalies: number }>();
    for (const g of ANOMALY_GROUPS) {
      map.set(g.ordre, { domains: 0, activeDomains: 0, anomalies: 0 });
    }
    for (const d of allDomainStats) {
      const cur = map.get(d.groupeOrdre) ?? { domains: 0, activeDomains: 0, anomalies: 0 };
      cur.domains += 1;
      if (d.total > 0) cur.activeDomains += 1;
      cur.anomalies += d.total;
      map.set(d.groupeOrdre, cur);
    }
    return map;
  }, [allDomainStats]);

  const effectiveOnlyActive =
    domainOnlyActive && allDomainStats.some((d) => d.total > 0);

  const visibleDomains = useMemo(() => {
    const q = domainSearch.trim().toLowerCase();
    const list = allDomainStats.filter((d) => {
      if (selectedGroupOrdre !== 'all' && d.groupeOrdre !== selectedGroupOrdre) {
        return false;
      }
      if (effectiveOnlyActive && d.total === 0) return false;
      if (q) {
        const hay = `${d.ordre} ${d.domaineAr} ${d.macroLabelFr} ${d.groupLabelFr} ${d.groupLabelAr} ${d.suggestedEpic}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (domainSort === 'ordre') {
      return [...list].sort((a, b) => a.ordre - b.ordre);
    }
    if (domainSort === 'untreated') {
      return [...list].sort((a, b) => b.openCount - a.openCount || b.total - a.total || a.ordre - b.ordre);
    }
    if (domainSort === 'rate') {
      return [...list].sort((a, b) => b.rate - a.rate || b.total - a.total || a.ordre - b.ordre);
    }
    return [...list].sort((a, b) => b.total - a.total || b.openCount - a.openCount || a.ordre - b.ordre);
  }, [allDomainStats, selectedGroupOrdre, effectiveOnlyActive, domainSearch, domainSort]);

  const maxDomainTotal = useMemo(
    () => Math.max(1, ...allDomainStats.map((d) => d.total)),
    [allDomainStats]
  );

  const domainSummary = useMemo(() => {
    let total = 0;
    let treated = 0;
    let inProgress = 0;
    let untreated = 0;
    for (const d of allDomainStats) {
      total += d.total;
      treated += d.treated;
      inProgress += d.inProgress;
      untreated += d.untreated;
    }
    return { total, treated, inProgress, untreated };
  }, [allDomainStats]);

  // Active domains count summary
  const activeDomainsCount = useMemo(
    () => allDomainStats.filter((d) => d.total > 0).length,
    [allDomainStats]
  );

  // Monthly curve trend (auto-falls back to daily points when all data is in a single month)
  const monthlyTrend = useMemo(() => {
    const months = buildMonthlyBuckets(filteredAnomalies, isAr, 12);
    if (months.length === 1) {
      return {
        mode: 'daily' as const,
        buckets: buildDailyBuckets(filteredAnomalies, isAr, 14),
      };
    }
    return {
      mode: 'monthly' as const,
      buckets: months,
    };
  }, [filteredAnomalies, isAr]);

  // Cross-table columns (Commune × EPIC or Commune × 9 Groups)
  const crossColumns = useMemo(() => {
    if (crossMode === 'epic') {
      return epicRows
        .slice(0, 8)
        .map((e) => ({ key: e.code, label: e.code, title: e.fullName }));
    }
    return ANOMALY_GROUPS.map((g) => ({
      key: String(g.ordre),
      label: isAr ? `م${g.ordre}` : `G${g.ordre}`,
      title: isAr ? g.labelAr : g.labelFr,
    }));
  }, [crossMode, epicRows, isAr]);

  const untreatedPreview = useMemo(
    () => filteredAnomalies.filter((a) => a.status === 'untreated').slice(0, 6),
    [filteredAnomalies]
  );

  const panelCls = darkMode
    ? 'border-slate-800/90 bg-[#0d1d31]/95 text-slate-100 shadow-[0_12px_34px_-18px_rgba(0,0,0,0.65)]'
    : 'border-slate-200 bg-white text-[#0b1b33] shadow-[0_8px_28px_-14px_rgba(11,58,143,0.12)]';
  const subSurfaceCls = darkMode
    ? 'border-slate-700/75 bg-[#07111f]/75 text-slate-100'
    : 'border-slate-200 bg-slate-50 text-[#0b1b33]';
  const inputCls = darkMode
    ? 'border-slate-700/80 bg-[#07111f] text-slate-100 placeholder:text-slate-500 focus:border-sky-400'
    : 'border-slate-300 bg-white text-[#0b1b33] placeholder:text-slate-400 focus:border-[#0b3a8f]';
  const dividerCls = darkMode ? 'border-slate-800/90' : 'border-slate-200';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-[#5b6b82]';
  const hoverRowCls = darkMode ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50';

  // Executive Direction-style quick indicators (Aujourd'hui, En retard >= 7j, Critiques, Délai moyen)
  const executiveInsights = useMemo(() => {
    const now = new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const todayItems: AnomalyRecord[] = [];
    const overdueItems: AnomalyRecord[] = [];
    const criticalOpenItems: AnomalyRecord[] = [];
    let totalDelayHours = 0;
    let delayCount = 0;

    for (const a of filteredAnomalies) {
      const iso = parseFrDateToIso(a.reportedAt);
      if (iso === todayIso) {
        todayItems.push(a);
      }
      if (a.status !== 'treated' && a.priority === 'critique') {
        criticalOpenItems.push(a);
      }
      if (a.status !== 'treated' && iso) {
        const ts = new Date(`${iso}T00:00:00Z`).getTime();
        if (Number.isFinite(ts)) {
          const ageDays = (Date.now() - ts) / 86_400_000;
          if (ageDays >= 7) overdueItems.push(a);
        }
      }
      if (a.status === 'treated' && a.resolvedAt && iso) {
        const resolvedIso = parseFrDateToIso(a.resolvedAt);
        if (resolvedIso) {
          const s = new Date(`${iso}T00:00:00Z`).getTime();
          const e = new Date(`${resolvedIso}T00:00:00Z`).getTime();
          if (Number.isFinite(s) && Number.isFinite(e) && e >= s) {
            totalDelayHours += (e - s) / 3_600_000;
            delayCount += 1;
          }
        }
      }
    }

    const avgDelayDays =
      delayCount > 0 ? Math.round((totalDelayHours / delayCount / 24) * 10) / 10 : null;

    const priorityCommune =
      [...communeRows]
        .filter((c) => c.untreated + c.inProgress > 0)
        .sort(
          (a, b) =>
            b.untreated + b.inProgress - (a.untreated + a.inProgress) ||
            a.rate - b.rate
        )[0] ?? null;

    return {
      todayItems,
      overdueItems,
      criticalOpenItems,
      avgDelayDays,
      priorityCommune,
    };
  }, [filteredAnomalies, communeRows]);

  const openDrilldown = (title: string, items: AnomalyRecord[]) => {
    const treated = items.filter((a) => a.status === 'treated').length;
    setDrilldown({
      title,
      subtitle: `${items.length} ${isAr ? 'تبليغ' : 'signalement(s)'} · ${treated} ${isAr ? 'معالج' : 'traité(s)'}`,
      items,
    });
  };

  const totalSafe = kpis.total;
  const pctTreated = totalSafe > 0 ? (kpis.treated / totalSafe) * 100 : 0;
  const pctInProgress = totalSafe > 0 ? (kpis.inProgress / totalSafe) * 100 : 0;
  const pctUntreated = totalSafe > 0 ? (kpis.untreated / totalSafe) * 100 : 0;

  return (
    <div className="space-y-5">
      {/* Unified Overlapping Executive Cockpit (single elevated surface, zero nested boxes) */}
      <section
        className={`ca-enter relative z-20 -mt-12 overflow-hidden rounded-2xl border sm:-mt-14 lg:-mt-16 ${
          darkMode
            ? 'border-slate-700/80 bg-[#0d1d31] text-slate-100 shadow-[0_22px_54px_-18px_rgba(0,0,0,0.68)]'
            : 'border-[#dce4f0] bg-white text-[#0b1b33] shadow-[0_20px_50px_-20px_rgba(11,58,143,0.18)]'
        }`}
      >
        {/* Upper Tier: Progress Ring + Headline | 4 Interactive Primary KPI Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Left 5 cols: Ring + Pilotage CA headline */}
          <div
            className={`flex items-center gap-4 border-b px-5 py-5 sm:gap-5 sm:px-6 sm:py-6 lg:col-span-5 lg:border-e lg:border-b-0 ${dividerCls}`}
          >
            <DirectionProgressRing
              percent={kpis.rate}
              size={96}
              strokeWidth={8.5}
              isDark={darkMode}
              onDarkSurface={darkMode}
              label={isAr ? 'نسبة المعالجة' : 'Taux traité'}
              sublabel={isAr ? 'معالج' : 'traité'}
            />
            <div className="min-w-0 flex-1">
              <p className={`text-[11px] font-bold tracking-[0.1em] uppercase ${mutedCls}`}>
                {isAr ? 'لوحة متابعة المسؤول' : 'Pilotage CA'}
              </p>
              <div className="mt-1 flex items-baseline gap-1.5">
                <span className="font-display text-3xl font-extrabold leading-none tracking-tight tabular-nums sm:text-[2rem]">
                  {kpis.treated}
                </span>
                <span className={`font-display text-base font-semibold tabular-nums ${mutedCls}`}>
                  / {kpis.total}
                </span>
              </div>
              <p className={`mt-1.5 text-xs ${mutedCls}`}>
                {kpis.total === 0
                  ? isAr
                    ? 'لا توجد تبليغات مسجلة حالياً في هذا النطاق'
                    : 'Aucun signalement enregistré sur ce périmètre'
                  : isAr
                    ? `${kpis.untreated} متبقٍ · ${kpis.inProgress} قيد المعالجة`
                    : `${kpis.untreated} non traité(s) · ${kpis.inProgress} en cours`}
              </p>
              {executiveInsights.avgDelayDays !== null && (
                <p className={`mt-1 text-[11px] font-medium ${mutedCls}`}>
                  {isAr ? 'متوسط المدة:' : 'Délai moyen :'}{' '}
                  <span className="font-display font-bold tabular-nums">
                    {executiveInsights.avgDelayDays}
                    {isAr ? ' ي' : ' j'}
                  </span>
                </p>
              )}
              {canRegistry && kpis.untreated > 0 && (
                <button
                  type="button"
                  onClick={() => onOpenRegistry(undefined, 'untreated')}
                  className={`mt-3 inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-colors ${
                    darkMode
                      ? 'bg-sky-600 text-white hover:bg-sky-500'
                      : 'bg-[#0b3a8f] text-white hover:bg-[#0d48b0]'
                  }`}
                >
                  <span>{isAr ? 'معالجة المتبقي' : 'Ouvrir les non traités'}</span>
                  <ArrowRight className={`h-3.5 w-3.5 ${isAr ? 'rotate-180' : ''}`} />
                </button>
              )}
            </div>
          </div>

          {/* Right 7 cols: 4 Clean Hairline-Divided Primary Status Readouts */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:col-span-7">
            {(
              [
                {
                  id: 'all' as const,
                  label: isAr ? 'الإجمالي' : 'Signalements',
                  value: kpis.total,
                  sub: isAr ? 'عرض الكل' : 'Total filtré',
                  dot: darkMode ? 'bg-slate-400' : 'bg-[#0b3a8f]',
                  valueCls: darkMode ? 'text-white' : 'text-[#0b1b33]',
                  activeRing: darkMode
                    ? 'bg-sky-500/[0.07]'
                    : 'bg-[#eef4fc]/70',
                },
                {
                  id: 'untreated' as const,
                  label: isAr ? 'غير معالج' : 'Non traités',
                  value: kpis.untreated,
                  sub: totalSafe > 0 ? `${Math.round(pctUntreated)}%` : '—',
                  dot: 'bg-rose-500',
                  valueCls:
                    kpis.untreated > 0
                      ? darkMode
                        ? 'text-rose-300'
                        : 'text-rose-600'
                      : darkMode
                        ? 'text-slate-300'
                        : 'text-[#0b1b33]',
                  activeRing: darkMode
                    ? 'bg-rose-500/12'
                    : 'bg-rose-50/80',
                },
                {
                  id: 'in_progress' as const,
                  label: isAr ? 'قيد المعالجة' : 'En cours',
                  value: kpis.inProgress,
                  sub: totalSafe > 0 ? `${Math.round(pctInProgress)}%` : '—',
                  dot: 'bg-sky-500',
                  valueCls:
                    kpis.inProgress > 0
                      ? darkMode
                        ? 'text-sky-300'
                        : 'text-sky-700'
                      : darkMode
                        ? 'text-slate-300'
                        : 'text-[#0b1b33]',
                  activeRing: darkMode
                    ? 'bg-sky-500/12'
                    : 'bg-sky-50/80',
                },
                {
                  id: 'treated' as const,
                  label: isAr ? 'تمت المعالجة' : 'Traités',
                  value: kpis.treated,
                  sub: totalSafe > 0 ? `${Math.round(pctTreated)}%` : '—',
                  dot: 'bg-emerald-500',
                  valueCls:
                    kpis.treated > 0
                      ? darkMode
                        ? 'text-emerald-300'
                        : 'text-emerald-700'
                      : darkMode
                        ? 'text-slate-300'
                        : 'text-[#0b1b33]',
                  activeRing: darkMode
                    ? 'bg-emerald-500/12'
                    : 'bg-emerald-50/80',
                },
              ]
            ).map((item, idx) => {
              const isSelected = statusFilter === item.id && item.id !== 'all';
              const borderClasses =
                idx === 0
                  ? `border-b border-e sm:border-b-0 ${dividerCls}`
                  : idx === 1
                    ? `border-b sm:border-e sm:border-b-0 ${dividerCls}`
                    : idx === 2
                      ? `border-e ${dividerCls}`
                      : '';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setStatusFilter(
                      item.id === 'all'
                        ? 'all'
                        : statusFilter === item.id
                          ? 'all'
                          : item.id
                    )
                  }
                  className={`flex min-h-[104px] cursor-pointer flex-col justify-between px-4 py-4 text-start transition-colors sm:min-h-full sm:px-5 sm:py-6 ${borderClasses} ${
                    isSelected
                      ? item.activeRing
                      : darkMode
                        ? 'hover:bg-white/[0.03]'
                        : 'hover:bg-[#f6f9fd]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${item.dot}`} />
                    <span className={`text-[11px] font-semibold tracking-wide uppercase ${mutedCls}`}>
                      {item.label}
                    </span>
                  </span>
                  <div className="mt-3 flex items-baseline justify-between gap-2">
                    <span
                      className={`font-display text-3xl font-extrabold leading-none tracking-tight tabular-nums sm:text-[2.15rem] ${item.valueCls}`}
                    >
                      {item.value}
                    </span>
                    <span className={`font-display text-[11px] font-semibold tabular-nums ${mutedCls}`}>
                      {item.sub}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Hairline Proportional Multi-Segment Progress Strip */}
        <div
          className={`flex h-1 w-full overflow-hidden ${
            darkMode ? 'bg-slate-800/90' : 'bg-[#eef3fa]'
          }`}
          aria-hidden="true"
        >
          {totalSafe > 0 && (
            <>
              <div
                className="h-full bg-emerald-500 transition-all duration-700"
                style={{ width: `${pctTreated}%` }}
              />
              <div
                className="h-full bg-sky-500 transition-all duration-700"
                style={{ width: `${pctInProgress}%` }}
              />
              <div
                className="h-full bg-rose-500 transition-all duration-700"
                style={{ width: `${pctUntreated}%` }}
              />
            </>
          )}
        </div>

        {/* Lower Tier: 4 One-Tap Operational Insights (seamless hairline grid) */}
        <div className={`grid grid-cols-2 lg:grid-cols-4 border-t ${dividerCls}`}>
          <button
            type="button"
            onClick={() =>
              openDrilldown(
                isAr ? 'تبليغات اليوم' : "Signalements d'aujourd'hui",
                executiveInsights.todayItems
              )
            }
            className={`group flex min-h-[68px] cursor-pointer items-center justify-between gap-3 border-e border-b px-4 py-3.5 text-start transition-colors sm:px-5 lg:border-b-0 ${dividerCls} ${
              darkMode ? 'hover:bg-white/[0.03]' : 'hover:bg-[#f6f9fd]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  darkMode ? 'bg-sky-500/12 text-sky-400' : 'bg-sky-50 text-sky-600'
                }`}
              >
                <Clock className="h-4 w-4" />
              </span>
              <span className={`truncate text-xs font-semibold ${mutedCls}`}>
                {isAr ? 'اليوم' : "Aujourd'hui"}
              </span>
            </div>
            <span className="font-display text-lg font-extrabold tabular-nums">
              {executiveInsights.todayItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              openDrilldown(
                isAr ? 'متأخرة (≥ 7 أيام)' : 'En retard (≥ 7 jours)',
                executiveInsights.overdueItems
              )
            }
            className={`group flex min-h-[68px] cursor-pointer items-center justify-between gap-3 border-b px-4 py-3.5 text-start transition-colors sm:px-5 lg:border-e lg:border-b-0 ${dividerCls} ${
              executiveInsights.overdueItems.length > 0
                ? darkMode
                  ? 'bg-amber-500/[0.08] text-amber-100 hover:bg-amber-500/14'
                  : 'bg-amber-50/75 text-amber-950 hover:bg-amber-100/75'
                : darkMode
                  ? 'hover:bg-white/[0.03]'
                  : 'hover:bg-[#f6f9fd]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  executiveInsights.overdueItems.length > 0
                    ? darkMode
                      ? 'bg-amber-500/20 text-amber-300'
                      : 'bg-amber-100 text-amber-700'
                    : darkMode
                      ? 'bg-slate-800 text-amber-400'
                      : 'bg-amber-50 text-amber-600'
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span className="truncate text-xs font-semibold opacity-80">
                {isAr ? 'متأخرة ≥ 7ي' : 'Retard ≥ 7j'}
              </span>
            </div>
            <span className="font-display text-lg font-extrabold tabular-nums">
              {executiveInsights.overdueItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              openDrilldown(
                isAr ? 'نقاط حرجة مفتوحة' : 'Points critiques ouverts',
                executiveInsights.criticalOpenItems
              )
            }
            className={`group flex min-h-[68px] cursor-pointer items-center justify-between gap-3 border-e px-4 py-3.5 text-start transition-colors sm:px-5 ${dividerCls} ${
              executiveInsights.criticalOpenItems.length > 0
                ? darkMode
                  ? 'bg-rose-500/[0.08] text-rose-100 hover:bg-rose-500/14'
                  : 'bg-rose-50/75 text-rose-950 hover:bg-rose-100/75'
                : darkMode
                  ? 'hover:bg-white/[0.03]'
                  : 'hover:bg-[#f6f9fd]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  executiveInsights.criticalOpenItems.length > 0
                    ? darkMode
                      ? 'bg-rose-500/20 text-rose-300'
                      : 'bg-rose-100 text-rose-700'
                    : darkMode
                      ? 'bg-slate-800 text-rose-400'
                      : 'bg-rose-50 text-rose-600'
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
              </span>
              <span className="truncate text-xs font-semibold opacity-80">
                {isAr ? 'حرجة مفتوحة' : 'Critiques'}
              </span>
            </div>
            <span className="font-display text-lg font-extrabold tabular-nums">
              {executiveInsights.criticalOpenItems.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (executiveInsights.priorityCommune) {
                openDrilldown(
                  isAr
                    ? executiveInsights.priorityCommune.nameAr
                    : executiveInsights.priorityCommune.nameFr,
                  executiveInsights.priorityCommune.items
                );
              }
            }}
            className={`group flex min-h-[68px] cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors sm:px-5 ${
              darkMode ? 'hover:bg-white/[0.03]' : 'hover:bg-[#f6f9fd]'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                  executiveInsights.priorityCommune
                    ? darkMode
                      ? 'bg-sky-500/12 text-sky-300'
                      : 'bg-[#0b3a8f]/8 text-[#0b3a8f]'
                    : darkMode
                      ? 'bg-emerald-500/12 text-emerald-400'
                      : 'bg-emerald-50 text-emerald-600'
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className={`truncate text-[11px] font-semibold ${mutedCls}`}>
                  {isAr ? 'البلدية الأولوية' : 'Priorité commune'}
                </p>
                {executiveInsights.priorityCommune ? (
                  <p className="truncate text-xs font-bold leading-snug">
                    {isAr
                      ? executiveInsights.priorityCommune.nameAr
                      : executiveInsights.priorityCommune.nameFr}
                  </p>
                ) : (
                  <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    {isAr ? 'كل شيء معالج' : 'À jour'}
                  </p>
                )}
              </div>
            </div>
            {executiveInsights.priorityCommune ? (
              <span className="font-display shrink-0 text-sm font-extrabold tabular-nums text-rose-600 dark:text-rose-300">
                {executiveInsights.priorityCommune.untreated +
                  executiveInsights.priorityCommune.inProgress}
              </span>
            ) : (
              <span className={`text-xs font-semibold ${mutedCls}`}>0</span>
            )}
          </button>
        </div>
      </section>

      {/* Streamlined Collapsible Filter Toolbar */}
      <section
        className={`ca-enter overflow-hidden rounded-2xl border ${
          darkMode
            ? 'border-slate-700/75 bg-[#0d1d31]'
            : 'border-[#e1e7f0] bg-white shadow-[0_2px_10px_rgba(11,58,143,0.04)]'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 ${
            filtersExpanded ? `border-b ${dividerCls}` : ''
          }`}
        >
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`inline-flex h-8 w-8 items-center justify-center rounded-lg ${
                darkMode ? 'bg-sky-500/12 text-sky-300' : 'bg-[#eef3fa] text-[#0b3a8f]'
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
            </span>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <h2 className="font-display text-sm font-bold tracking-tight">
                {isAr ? 'تصفية وتحليل المقاطعة' : 'Filtres dynamiques & exploration'}
              </h2>
              <span className={`text-xs ${mutedCls}`}>
                <span className="font-display font-semibold tabular-nums">
                  {kpis.total}
                </span>
                {' / '}
                <span className="font-display tabular-nums">{anomalies.length}</span>{' '}
                {isAr ? 'تبليغ مطابق' : 'signalement(s)'}
                {activeFilterCount > 0 && (
                  <>
                    {' · '}
                    <span className={darkMode ? 'font-semibold text-sky-300' : 'font-semibold text-[#0b3a8f]'}>
                      {activeFilterCount}{' '}
                      {isAr
                        ? 'فلتر نشط'
                        : `actif${activeFilterCount > 1 ? 's' : ''}`}
                    </span>
                  </>
                )}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  darkMode
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-amber-400/60 bg-amber-50 text-amber-900 hover:bg-amber-100'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{isAr ? 'إعادة ضبط' : 'Réinitialiser'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
                darkMode
                  ? 'border-slate-700/80 bg-[#091626] text-slate-200 hover:border-sky-400/60 hover:text-white'
                  : 'border-[#dce4f0] bg-[#f8fafd] text-[#22344f] hover:border-[#0b3a8f]/40 hover:bg-[#eef3fa]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>
                {filtersExpanded
                  ? isAr
                    ? 'طي الفلاتر'
                    : 'Masquer'
                  : isAr
                    ? 'إظهار الفلاتر'
                    : 'Afficher'}
              </span>
            </button>
          </div>
        </div>

        {filtersExpanded && (
          <div className="space-y-3.5 p-4 sm:p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {/* Search */}
              <div className="relative">
                <Search className={`pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedCls} ${isAr ? 'right-3' : 'left-3'}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isAr ? 'بحث بالمرجع، الموقع، البلدية...' : 'Rechercher réf., lieu, commune...'}
                  className={`min-h-10 w-full rounded-lg border text-xs transition focus:outline-none ${inputCls} ${
                    isAr ? 'pr-9 pl-3' : 'pr-3 pl-9'
                  }`}
                />
              </div>

              {/* Commune */}
              <select
                value={communeFilter}
                onChange={(e) => setCommuneFilter(e.target.value)}
                aria-label={isAr ? 'البلدية' : 'Commune'}
                className={`min-h-10 w-full cursor-pointer rounded-lg border px-3 text-xs transition focus:outline-none ${inputCls}`}
              >
                <option value="">
                  {isAr ? `كل البلديات (${communeRows.length})` : `Toutes les communes (${communeRows.length})`}
                </option>
                {(caDef?.communeDetails ?? []).map((c) => (
                  <option key={c.nameFr} value={c.nameFr}>
                    {isAr ? c.nameAr : c.nameFr}
                  </option>
                ))}
              </select>

              {/* EPIC */}
              <select
                value={epicFilter}
                onChange={(e) => setEpicFilter(e.target.value)}
                aria-label="EPIC"
                className={`min-h-10 w-full cursor-pointer rounded-lg border px-3 text-xs transition focus:outline-none ${inputCls}`}
              >
                <option value="">
                  {isAr ? `كل المؤسسات (${applicableEpics.length})` : `Tous les EPIC (${applicableEpics.length})`}
                </option>
                {applicableEpics.map((e) => (
                  <option key={e.code} value={e.code}>
                    {e.code} — {e.label}
                  </option>
                ))}
              </select>

              {/* Domaine (70) grouped by 9 official groups */}
              <select
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
                aria-label={isAr ? 'المجال (70)' : 'Domaine (70)'}
                className={`min-h-10 w-full cursor-pointer rounded-lg border px-3 text-xs transition focus:outline-none ${inputCls}`}
              >
                <option value="">
                  {isAr ? 'كل المجالات / الإختلالات (70)' : 'Tous les domaines (70)'}
                </option>
                {ANOMALY_GROUPS.map((g) => (
                  <optgroup
                    key={g.ordre}
                    label={`${g.ordre}. ${isAr ? g.labelAr : g.labelFr}`}
                  >
                    {ANOMALY_DOMAINS.filter((d) => d.groupeOrdre === g.ordre).map((d) => (
                      <option key={d.ordre} value={String(d.ordre)}>
                        #{d.ordre} · {d.domaineAr} ({d.suggestedEpic})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Second Row: Status segmented switch + Period chips + Date range */}
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: isAr ? 'الكل' : 'Tous', count: anomalies.length },
                    {
                      id: 'untreated',
                      label: isAr ? 'غير معالج' : 'Non traités',
                      count: anomalies.filter((a) => a.status === 'untreated').length,
                    },
                    {
                      id: 'in_progress',
                      label: isAr ? 'قيد المعالجة' : 'En cours',
                      count: anomalies.filter((a) => a.status === 'in_progress').length,
                    },
                    {
                      id: 'treated',
                      label: isAr ? 'تمت المعالجة' : 'Traités',
                      count: anomalies.filter((a) => a.status === 'treated').length,
                    },
                  ] as const
                ).map((opt) => {
                  const active = statusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[11px] font-semibold transition sm:min-h-8 sm:px-2.5 ${
                        active
                          ? darkMode
                            ? 'border-sky-400 bg-sky-500/20 text-white'
                            : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                          : `${subSurfaceCls} hover:border-sky-400/50`
                      }`}
                    >
                      <span>{opt.label}</span>
                      <span className="font-mono text-[10px] tabular-nums opacity-80">
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: isAr ? 'كل الفترة' : 'Tout' },
                    { id: '7d', label: isAr ? '7 أيام' : '7 jours' },
                    { id: '30d', label: isAr ? '30 يوماً' : '30 jours' },
                  ] as const
                ).map((p) => {
                  const active = periodPreset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleSelectPeriod(p.id)}
                      className={`min-h-10 cursor-pointer rounded-lg border px-3 text-[11px] font-semibold transition sm:min-h-8 sm:px-2.5 ${
                        active
                          ? darkMode
                            ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                            : 'border-emerald-600 bg-emerald-600 text-white'
                          : `${subSurfaceCls} hover:border-emerald-400/50`
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => {
                    setPeriodPreset('custom');
                    setDateFrom(e.target.value);
                  }}
                  aria-label={isAr ? 'من تاريخ' : 'Date début'}
                  className={`min-h-8 rounded-lg border px-2 font-mono text-[11px] focus:outline-none ${inputCls}`}
                />
                <span className={`text-[11px] ${mutedCls}`}>→</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => {
                    setPeriodPreset('custom');
                    setDateTo(e.target.value);
                  }}
                  aria-label={isAr ? 'إلى تاريخ' : 'Date fin'}
                  className={`min-h-8 rounded-lg border px-2 font-mono text-[11px] focus:outline-none ${inputCls}`}
                />
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 1. Statistiques par Commune */}
      <section className={`ca-enter overflow-hidden rounded-2xl border ${panelCls}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}>
          <div>
            <h2 className="text-base font-bold tracking-tight">
              {isAr ? 'الإحصائيات حسب البلديات' : 'Statistiques par commune'}
            </h2>
            <p className={`mt-0.5 text-xs ${mutedCls}`}>
              {isAr
                ? `${communeRows.length} بلديات في المقاطعة · اضغط على أي بلدية لعرض التفاصيل`
                : `${communeRows.length} communes du périmètre · cliquez pour explorer ou filtrer`}
            </p>
          </div>
          <div className={`flex flex-wrap items-center gap-3 text-[11px] font-medium ${mutedCls}`}>
            <span>≥ 80% {isAr ? 'ممتاز' : 'traité'}</span>
            <span aria-hidden="true">·</span>
            <span>45–79% {isAr ? 'متوسط' : 'en progression'}</span>
            <span aria-hidden="true">·</span>
            <span>&lt; 45% {isAr ? 'أولوية' : 'prioritaire'}</span>
          </div>
        </div>

        <div className="ca-stagger grid gap-3.5 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {communeRows.map((row) => {
            const isSelected = communeFilter === row.nameFr;
            return (
              <div
                key={row.nameFr}
                className={`ca-card-lift flex flex-col justify-between rounded-xl border p-4 transition-all ${getTileTone(
                  row.total,
                  row.rate,
                  darkMode
                )} ${isSelected ? 'ring-2 ring-sky-400' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => openDrilldown(isAr ? row.nameAr : row.nameFr, row.items)}
                  className="cursor-pointer text-start"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold leading-snug">
                      {isAr ? row.nameAr : row.nameFr}
                    </p>
                    <span className="font-mono text-lg font-extrabold tabular-nums leading-none">
                      {row.total > 0 ? `${Math.round(row.rate)}%` : '—'}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] opacity-75">
                    {isAr ? row.nameFr : row.nameAr}
                  </p>

                  <div
                    className={`mt-4 h-1.5 w-full overflow-hidden rounded-full ${
                      darkMode ? 'bg-slate-800' : 'bg-slate-200'
                    }`}
                  >
                    <div
                      className={`ca-bar-grow h-full rounded-full ${getRateBarColor(row.total, row.rate)}`}
                      style={{ width: `${row.total > 0 ? Math.max(4, row.rate) : 0}%` }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums opacity-90">
                    <span>
                      {row.total} {isAr ? 'إجمالي' : 'total'}
                    </span>
                    <span>
                      {row.treated} tr. · {row.untreated} n.tr.
                    </span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCommuneFilter((prev) => (prev === row.nameFr ? '' : row.nameFr))
                  }
                  className={`mt-3 w-full cursor-pointer rounded-lg border py-1.5 text-[11px] font-semibold transition ${
                    isSelected
                      ? darkMode
                        ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                        : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                      : darkMode
                        ? 'border-slate-700/80 text-slate-300 hover:border-sky-400/50 hover:text-white'
                        : 'border-slate-300 bg-white text-[#22344f] hover:border-[#0b3a8f]/45 hover:text-[#0b3a8f]'
                  }`}
                >
                  {isSelected
                    ? isAr
                      ? 'إزالة الفلتر'
                      : 'Retirer le filtre'
                    : isAr
                      ? 'تصفية حسب البلدية'
                      : 'Filtrer cette commune'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Statistiques par EPIC */}
      <section className={`ca-enter overflow-hidden rounded-2xl border ${panelCls}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}>
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
              <BarChart3 className={`h-4 w-4 ${darkMode ? 'text-sky-400' : 'text-[#0b3a8f]'}`} />
              <span>{isAr ? 'الإحصائيات حسب المؤسسات (EPIC)' : 'Statistiques par EPIC'}</span>
            </h2>
            <p className={`mt-0.5 text-xs ${mutedCls}`}>
              {isAr
                ? `${epicRows.length} مؤسسة معروضة · مرتبة حسب حجم التبليغات`
                : `${epicRows.length} EPIC affichés · barres empilées traités / non traités`}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAllEpics(true)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                showAllEpics
                  ? darkMode
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                  : subSurfaceCls
              }`}
            >
              {isAr ? `الكل (${applicableEpics.length})` : `Tous (${applicableEpics.length})`}
            </button>
            <button
              type="button"
              onClick={() => setShowAllEpics(false)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                !showAllEpics
                  ? darkMode
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                  : subSurfaceCls
              }`}
            >
              {isAr ? 'النشطة فقط' : 'Actifs uniquement'}
            </button>
          </div>
        </div>

        <div className={`divide-y p-2 sm:p-3 ${darkMode ? 'divide-slate-800/70' : 'divide-[#eef3fa]'}`}>
          {epicRows.length === 0 ? (
            <p className={`py-10 text-center text-xs ${mutedCls}`}>
              {isAr ? 'لا توجد مؤسسات مطابقة.' : 'Aucun EPIC avec signalements sur cette sélection.'}
            </p>
          ) : (
            epicRows.map((row) => {
              const barPct = row.total > 0 ? Math.max(4, (row.total / maxEpicTotal) * 100) : 0;
              const treatedShare = row.total > 0 ? (row.treated / row.total) * 100 : 0;
              const isSelected = epicFilter === row.code;
              return (
                <div
                  key={row.code}
                  className={`flex flex-col gap-2 rounded-xl px-3 py-2.5 transition sm:flex-row sm:items-center sm:gap-4 ${hoverRowCls} ${
                    isSelected
                      ? darkMode
                        ? 'bg-sky-500/10 ring-1 ring-sky-400/50'
                        : 'bg-[#0b3a8f]/[0.06] ring-1 ring-[#0b3a8f]/30'
                      : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openDrilldown(`${row.code} — ${row.label}`, row.items)}
                    className="min-w-0 flex-1 cursor-pointer text-start"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-xs font-bold">{row.code}</span>
                        <span className={`mx-1.5 text-xs ${mutedCls}`}>·</span>
                        <span className={`text-xs ${mutedCls}`}>{row.label}</span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                        <span className="font-bold">{row.total}</span>
                        <span className={darkMode ? 'text-emerald-300' : 'text-emerald-600'}>
                          {row.treated} tr.
                        </span>
                        <span className={darkMode ? 'text-red-300' : 'text-red-600'}>
                          {row.untreated} n.tr.
                        </span>
                        <span className={`w-10 text-end font-semibold ${mutedCls}`}>
                          {row.total > 0 ? `${Math.round(row.rate)}%` : '—'}
                        </span>
                      </div>
                    </div>
                    <div className={`mt-1.5 h-2 w-full overflow-hidden rounded-full ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`}>
                      {row.total > 0 && (
                        <div
                          className="ca-bar-grow flex h-full overflow-hidden rounded-full"
                          style={{ width: `${barPct}%` }}
                        >
                          <div
                            className="h-full bg-emerald-500"
                            style={{ width: `${treatedShare}%` }}
                          />
                          <div className="h-full flex-1 bg-red-500/85" />
                        </div>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEpicFilter((prev) => (prev === row.code ? '' : row.code))}
                    className={`shrink-0 cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                      isSelected
                        ? darkMode
                          ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                          : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                        : `${subSurfaceCls} hover:border-sky-400/50`
                    }`}
                  >
                    {isSelected
                      ? isAr
                        ? 'إلغاء'
                        : 'Actif'
                      : isAr
                        ? 'تصفية'
                        : 'Filtrer'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* 3. Statistiques par Anomalie / Domaine (70) */}
      <section className={`ca-enter overflow-hidden rounded-2xl border ${panelCls}`}>
        <div className={`border-b px-5 py-4 ${dividerCls}`}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h2 className="flex items-center gap-2 text-base font-bold tracking-tight">
                <Layers className={`h-4 w-4 ${darkMode ? 'text-sky-400' : 'text-[#0b3a8f]'}`} />
                <span>
                  {isAr
                    ? 'الإحصائيات حسب المجالات / الاختلالات (70 مجالاً)'
                    : 'Statistiques par anomalie / domaine (70 domaines)'}
                </span>
              </h2>
              <div className={`mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${mutedCls}`}>
                <span>
                  <span className={`font-mono font-bold tabular-nums ${darkMode ? 'text-slate-100' : 'text-slate-900'}`}>
                    {activeDomainsCount}
                  </span>
                  {' / 70 '}
                  {isAr ? 'مجالاً نشطاً' : 'domaines actifs'}
                </span>
                {domainSummary.total > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className={`font-mono font-semibold tabular-nums ${darkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                      {domainSummary.treated} {isAr ? 'معالج' : 'traité(s)'}
                    </span>
                    {domainSummary.inProgress > 0 && (
                      <span className={`font-mono font-semibold tabular-nums ${darkMode ? 'text-sky-400' : 'text-sky-700'}`}>
                        {domainSummary.inProgress} {isAr ? 'قيد المعالجة' : 'en cours'}
                      </span>
                    )}
                    <span className={`font-mono font-semibold tabular-nums ${darkMode ? 'text-red-400' : 'text-red-700'}`}>
                      {domainSummary.untreated} {isAr ? 'غير معالج' : 'non traité(s)'}
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className={`pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedCls} ${isAr ? 'right-2.5' : 'left-2.5'}`} />
                <input
                  type="text"
                  value={domainSearch}
                  onChange={(e) => setDomainSearch(e.target.value)}
                  placeholder={isAr ? 'بحث (رمز، اسم، هيئة...)' : 'Rechercher (code, nom, EPIC)...'}
                  className={`min-h-8 w-52 rounded-lg border text-[11.5px] focus:outline-none ${inputCls} ${
                    isAr ? 'pr-8 pl-7' : 'pr-7 pl-8'
                  }`}
                />
                {domainSearch && (
                  <button
                    type="button"
                    onClick={() => setDomainSearch('')}
                    aria-label={isAr ? 'مسح' : 'Effacer'}
                    className={`absolute top-1/2 -translate-y-1/2 cursor-pointer ${mutedCls} hover:opacity-100 ${isAr ? 'left-2' : 'right-2'}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <select
                value={domainSort}
                onChange={(e) => setDomainSort(e.target.value as DomainSortMode)}
                aria-label="Tri des domaines"
                className={`min-h-8 cursor-pointer rounded-lg border px-2.5 text-[11.5px] font-semibold focus:outline-none ${inputCls}`}
              >
                <option value="volume">{isAr ? 'ترتيب: العدد' : 'Tri : Volume'}</option>
                <option value="untreated">{isAr ? 'ترتيب: المتبقية' : 'Tri : Non traités'}</option>
                <option value="rate">{isAr ? 'ترتيب: نسبة المعالجة' : 'Tri : Taux %'}</option>
                <option value="ordre">{isAr ? 'ترتيب: الرمز 1–70' : 'Tri : Code 1–70'}</option>
              </select>

              {/* Active / All 70 segmented toggle */}
              <div className={`inline-flex overflow-hidden rounded-lg border p-0.5 ${subSurfaceCls}`}>
                <button
                  type="button"
                  onClick={() => setDomainOnlyActive(true)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    domainOnlyActive
                      ? darkMode
                        ? 'bg-sky-600 text-white'
                        : 'bg-[#0b3a8f] text-white'
                      : `${mutedCls} hover:opacity-100`
                  }`}
                >
                  {isAr ? `النشطة (${activeDomainsCount})` : `Actifs (${activeDomainsCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => setDomainOnlyActive(false)}
                  className={`cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                    !domainOnlyActive
                      ? darkMode
                        ? 'bg-sky-600 text-white'
                        : 'bg-[#0b3a8f] text-white'
                      : `${mutedCls} hover:opacity-100`
                  }`}
                >
                  {isAr ? 'الكل (70)' : 'Tous (70)'}
                </button>
              </div>

              {/* Grid / Table switcher */}
              <div className={`inline-flex overflow-hidden rounded-lg border p-0.5 ${subSurfaceCls}`}>
                <button
                  type="button"
                  onClick={() => setDomainViewMode('grid')}
                  title={isAr ? 'عرض شبكة' : 'Vue grille'}
                  aria-label={isAr ? 'عرض شبكة' : 'Vue grille'}
                  className={`cursor-pointer rounded-md p-1.5 transition ${
                    domainViewMode === 'grid'
                      ? darkMode
                        ? 'bg-sky-600 text-white'
                        : 'bg-[#0b3a8f] text-white'
                      : `${mutedCls} hover:opacity-100`
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setDomainViewMode('table')}
                  title={isAr ? 'عرض جدول' : 'Vue tableau'}
                  aria-label={isAr ? 'عرض جدول' : 'Vue tableau'}
                  className={`cursor-pointer rounded-md p-1.5 transition ${
                    domainViewMode === 'table'
                      ? darkMode
                        ? 'bg-sky-600 text-white'
                        : 'bg-[#0b3a8f] text-white'
                      : `${mutedCls} hover:opacity-100`
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* 9 Group Filter Strip */}
          <div className="no-scrollbar mt-3.5 flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedGroupOrdre('all')}
              className={`shrink-0 cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                selectedGroupOrdre === 'all'
                  ? darkMode
                    ? 'border-sky-400 bg-sky-500/20 text-white'
                    : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                  : subSurfaceCls
              }`}
            >
              {isAr ? 'كل المجموعات' : 'Tous les groupes'}
              <span className="ms-1.5 font-mono text-[10px] tabular-nums opacity-80">
                {domainSummary.total}
              </span>
            </button>
            {ANOMALY_GROUPS.map((g) => {
              const info = groupCounts.get(g.ordre) ?? {
                domains: 0,
                activeDomains: 0,
                anomalies: 0,
              };
              const active = selectedGroupOrdre === g.ordre;
              const hasData = info.anomalies > 0;
              return (
                <button
                  key={g.ordre}
                  type="button"
                  onClick={() =>
                    setSelectedGroupOrdre((prev) => (prev === g.ordre ? 'all' : g.ordre))
                  }
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                    active
                      ? darkMode
                        ? 'border-sky-400 bg-sky-500/20 text-white'
                        : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                      : hasData
                        ? `${subSurfaceCls} hover:border-sky-400/60`
                        : `${subSurfaceCls} opacity-65 hover:opacity-100`
                  }`}
                >
                  <span>
                    {g.ordre}. {isAr ? g.labelAr : g.labelFr}
                  </span>
                  <span
                    className={`rounded px-1 font-mono text-[10px] tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : hasData
                          ? darkMode
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-[#0b3a8f]/10 text-[#0b3a8f]'
                          : 'opacity-70'
                    }`}
                  >
                    {hasData ? info.anomalies : info.domains}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Domains Content: Grid OR Analytical Table */}
        <div className="max-h-[560px] overflow-y-auto p-4 sm:p-5">
          {visibleDomains.length === 0 ? (
            <div className="py-12 text-center">
              <p className={`text-sm font-medium ${mutedCls}`}>
                {isAr
                  ? 'لا توجد مجالات مطابقة لهذا البحث.'
                  : 'Aucun domaine ne correspond à ce filtre.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setDomainSearch('');
                  setSelectedGroupOrdre('all');
                  setDomainOnlyActive(false);
                }}
                className={`mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${subSurfaceCls} hover:border-sky-400/60`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isAr ? 'عرض الـ 70 مجالاً' : 'Afficher les 70 domaines'}
              </button>
            </div>
          ) : domainViewMode === 'table' ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] border-collapse text-xs">
                <thead>
                  <tr className={`border-b text-[10.5px] font-bold uppercase tracking-wide ${dividerCls} ${mutedCls}`}>
                    <th className="px-3 py-2.5 text-start">#</th>
                    <th className="px-3 py-2.5 text-start">{isAr ? 'المجال' : 'Domaine / Catégorie'}</th>
                    <th className="px-3 py-2.5 text-start">{isAr ? 'المجموعة' : 'Groupe'}</th>
                    <th className="px-3 py-2.5 text-start">EPIC</th>
                    <th className="px-3 py-2.5 text-end font-mono">{isAr ? 'المجموع' : 'Total'}</th>
                    <th className="px-3 py-2.5 text-end font-mono">{isAr ? 'معالج' : 'Traités'}</th>
                    <th className="px-3 py-2.5 text-end font-mono">{isAr ? 'المتبقي' : 'Reste'}</th>
                    <th className="w-40 px-3 py-2.5 text-start">{isAr ? 'التقدم' : 'Avancement'}</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${darkMode ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                  {visibleDomains.map((d) => {
                    const trW = d.total > 0 ? (d.treated / d.total) * 100 : 0;
                    const ipW = d.total > 0 ? (d.inProgress / d.total) * 100 : 0;
                    const unW = d.total > 0 ? (d.untreated / d.total) * 100 : 0;
                    return (
                      <tr
                        key={d.ordre}
                        onClick={() =>
                          d.total > 0
                            ? openDrilldown(`#${d.ordre} · ${d.domaineAr}`, d.items)
                            : setDomainFilter((prev) =>
                                prev === String(d.ordre) ? '' : String(d.ordre)
                              )
                        }
                        className={`cursor-pointer transition-colors ${hoverRowCls} ${
                          d.total === 0 ? 'opacity-60 hover:opacity-100' : ''
                        }`}
                      >
                        <td className={`px-3 py-2.5 font-mono text-[11px] font-bold tabular-nums ${mutedCls}`}>
                          {String(d.ordre).padStart(2, '0')}
                        </td>
                        <td className="px-3 py-2.5">
                          <p dir="rtl" className="font-arabic text-[13px] font-bold leading-snug text-start">
                            {d.domaineAr}
                          </p>
                          {!isAr && d.macroLabelFr && (
                            <p className={`text-[11px] ${mutedCls}`}>{d.macroLabelFr}</p>
                          )}
                        </td>
                        <td className={`px-3 py-2.5 ${mutedCls}`}>
                          {isAr ? d.groupLabelAr : d.groupLabelFr}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] font-semibold">
                          {d.suggestedEpic}
                        </td>
                        <td className="px-3 py-2.5 text-end font-mono text-sm font-extrabold tabular-nums">
                          {d.total}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-end font-mono font-semibold tabular-nums ${
                            d.treated > 0
                              ? darkMode
                                ? 'text-emerald-400'
                                : 'text-emerald-700'
                              : mutedCls
                          }`}
                        >
                          {d.treated}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-end font-mono font-semibold tabular-nums ${
                            d.openCount > 0
                              ? darkMode
                                ? 'text-red-400'
                                : 'text-red-700'
                              : mutedCls
                          }`}
                        >
                          {d.openCount}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <div
                              className={`flex h-2 flex-1 overflow-hidden rounded-full ${
                                darkMode ? 'bg-slate-800' : 'bg-slate-200'
                              }`}
                            >
                              {trW > 0 && (
                                <div
                                  className="h-full bg-emerald-500"
                                  style={{ width: `${trW}%` }}
                                />
                              )}
                              {ipW > 0 && (
                                <div
                                  className="h-full bg-sky-500"
                                  style={{ width: `${ipW}%` }}
                                />
                              )}
                              {unW > 0 && (
                                <div
                                  className="h-full bg-red-500"
                                  style={{ width: `${unW}%` }}
                                />
                              )}
                            </div>
                            <span className="w-9 text-end font-mono text-[11px] font-bold tabular-nums">
                              {d.total > 0 ? `${Math.round(d.rate)}%` : '—'}
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleDomains.map((d) => {
                const isSelected = domainFilter === String(d.ordre);
                const trW = d.total > 0 ? (d.treated / d.total) * 100 : 0;
                const ipW = d.total > 0 ? (d.inProgress / d.total) * 100 : 0;
                const unW = d.total > 0 ? (d.untreated / d.total) * 100 : 0;
                const volumePct = d.total > 0 ? (d.total / maxDomainTotal) * 100 : 0;

                return (
                  <button
                    key={d.ordre}
                    type="button"
                    onClick={() =>
                      d.total > 0
                        ? openDrilldown(`#${d.ordre} · ${d.domaineAr}`, d.items)
                        : setDomainFilter((prev) =>
                            prev === String(d.ordre) ? '' : String(d.ordre)
                          )
                    }
                    className={`ca-card-lift flex h-full cursor-pointer flex-col justify-between rounded-xl border p-4 text-start transition ${
                      isSelected
                        ? 'border-sky-400 bg-sky-500/10 ring-1 ring-sky-400/50'
                        : d.total > 0
                          ? darkMode
                            ? 'border-slate-700/90 bg-[#0f233b] hover:border-sky-400/75'
                            : 'border-slate-200 bg-white hover:border-[#0b3a8f]/60'
                          : darkMode
                            ? 'border-slate-800/80 bg-[#081322]/75 opacity-75 hover:border-slate-700 hover:opacity-100'
                            : 'border-slate-200/80 bg-slate-50/75 opacity-75 hover:border-slate-300 hover:opacity-100'
                    }`}
                  >
                    {/* Top row: EPIC badge + Domain/Group + Big Count */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] font-semibold">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide ${getEpicColorClasses(d.suggestedEpic, darkMode).badge}`}
                          >
                            {d.suggestedEpic}
                          </span>
                          <span className={`truncate ${mutedCls}`}>
                            {isAr ? d.groupLabelAr : d.groupLabelFr}
                          </span>
                        </div>
                        <p
                          dir="rtl"
                          className="font-arabic text-[15px] font-bold leading-snug text-start"
                        >
                          {d.domaineAr}
                        </p>
                        {!isAr && d.macroLabelFr && (
                          <p className={`truncate text-[11px] font-medium ${mutedCls}`}>
                            {d.macroLabelFr}
                          </p>
                        )}
                      </div>

                      <div className="shrink-0 text-end">
                        <span
                          className={`block font-mono text-2xl font-extrabold leading-none tabular-nums ${
                            d.total > 0
                              ? darkMode
                                ? 'text-white'
                                : 'text-[#0b1b33]'
                              : mutedCls
                          }`}
                        >
                          {d.total}
                        </span>
                        {d.total > 0 && (
                          <span
                            className={`mt-1 block font-mono text-[10.5px] font-bold tabular-nums ${
                              d.rate >= 80
                                ? darkMode
                                  ? 'text-emerald-400'
                                  : 'text-emerald-700'
                                : d.rate >= 45
                                  ? darkMode
                                    ? 'text-amber-400'
                                    : 'text-amber-700'
                                  : darkMode
                                    ? 'text-red-400'
                                    : 'text-red-700'
                            }`}
                          >
                            {Math.round(d.rate)}%
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Stacked status bar & crisp footer */}
                    <div className="mt-3.5 space-y-2">
                      {d.total > 0 ? (
                        <div className="space-y-1">
                          <div
                            className={`flex h-2 w-full overflow-hidden rounded-full ${
                              darkMode ? 'bg-slate-800' : 'bg-slate-200'
                            }`}
                            title={`${d.treated} traité(s) · ${d.inProgress} en cours · ${d.untreated} non traité(s)`}
                          >
                            {trW > 0 && (
                              <div
                                className="h-full bg-emerald-500 transition-all duration-300"
                                style={{ width: `${trW}%` }}
                              />
                            )}
                            {ipW > 0 && (
                              <div
                                className="h-full bg-sky-500 transition-all duration-300"
                                style={{ width: `${ipW}%` }}
                              />
                            )}
                            {unW > 0 && (
                              <div
                                className="h-full bg-red-500 transition-all duration-300"
                                style={{ width: `${unW}%` }}
                              />
                            )}
                          </div>
                          <div className={`h-0.5 w-full overflow-hidden rounded-full ${darkMode ? 'bg-slate-800/60' : 'bg-slate-100'}`}>
                            <div
                              className={darkMode ? 'h-full bg-sky-400/50' : 'h-full bg-[#0b3a8f]/40'}
                              style={{ width: `${volumePct}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className={`h-1.5 w-full rounded-full ${darkMode ? 'bg-slate-800' : 'bg-slate-200'}`} />
                      )}

                      <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium tabular-nums ${mutedCls}`}>
                        {d.total > 0 ? (
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`inline-flex items-center gap-1 font-mono ${
                                d.treated > 0
                                  ? darkMode
                                    ? 'text-emerald-400'
                                    : 'text-emerald-700'
                                  : ''
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {d.treated}
                            </span>
                            {d.inProgress > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 font-mono ${
                                  darkMode ? 'text-sky-400' : 'text-sky-700'
                                }`}
                              >
                                <Clock className="h-3 w-3" />
                                {d.inProgress}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 font-mono ${
                                d.untreated > 0
                                  ? darkMode
                                    ? 'text-red-400'
                                    : 'text-red-700'
                                  : ''
                              }`}
                            >
                              <AlertTriangle className="h-3 w-3" />
                              {d.untreated}
                            </span>
                          </div>
                        ) : (
                          <span>
                            {d.subTypesCount}{' '}
                            {isAr ? 'نوع فرعي' : `sous-type${d.subTypesCount > 1 ? 's' : ''}`}
                          </span>
                        )}
                        <span className="text-[10.5px] font-semibold">
                          {d.total > 0
                            ? isAr
                              ? 'عرض التفاصيل ←'
                              : 'Voir le détail →'
                            : isAr
                              ? 'لا يوجد تبليغ'
                              : '0 signalement'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 4. Monthly Curve Trend + Cross-Table */}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {/* Monthly / Daily Curve Chart (same design system as Direction) */}
        <section className={`ca-enter overflow-hidden rounded-2xl border ${panelCls}`}>
          <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5 ${dividerCls}`}>
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold tracking-tight">
                <TrendingUp className="h-4 w-4 text-sky-500" />
                {monthlyTrend.mode === 'daily'
                  ? isAr
                    ? 'التطور اليومي للبلاغات'
                    : 'Tendance du mois'
                  : isAr
                    ? 'الاتجاه الشهري'
                    : 'Tendance par mois'}
              </h2>
              <p className={`mt-0.5 text-[11px] ${mutedCls}`}>
                {monthlyTrend.mode === 'daily'
                  ? isAr
                    ? 'تطور البلاغات مقابل المعالجة خلال الشهر'
                    : 'Évolution quotidienne signalés vs traités'
                  : isAr
                    ? 'تطور البلاغات مقابل المعالجة حسب الشهر'
                    : 'Évolution mensuelle signalés vs traités'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-blue-500" />
                {isAr ? 'مبلّغ عنها' : 'Signalés'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {isAr ? 'معالجة' : 'Traités'}
              </span>
            </div>
          </div>
          <div className="p-4">
            {monthlyTrend.buckets.length === 0 ? (
              <p className={`py-12 text-center text-xs ${mutedCls}`}>
                {isAr
                  ? 'لا توجد بيانات زمنية حالياً.'
                  : 'Aucune donnée temporelle sur la sélection.'}
              </p>
            ) : (
              <DirectionMonthlyCurveChart
                buckets={monthlyTrend.buckets}
                isDark={darkMode}
                isAr={isAr}
                reportedLabel={isAr ? 'مبلّغ عنها' : 'Signalés'}
                treatedLabel={isAr ? 'معالجة' : 'Traités'}
                untreatedLabel={isAr ? 'غير معالجة' : 'Non traités'}
                capturedLabel={isAr ? 'مرصودة' : 'Captés'}
              />
            )}
          </div>
        </section>

        {/* Cross-Table: Commune × EPIC / Commune × Group (9) */}
        <section className={`ca-enter overflow-hidden rounded-2xl border ${panelCls}`}>
          <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3 ${dividerCls}`}>
            <h2 className="text-sm font-bold tracking-tight">
              {isAr ? 'الجدول المتقاطع للبلديات' : 'Tableau croisé des communes'}
            </h2>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCrossMode('epic')}
                className={`cursor-pointer rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                  crossMode === 'epic'
                    ? darkMode
                      ? 'border-sky-400 bg-sky-500/20 text-white'
                      : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                    : subSurfaceCls
                }`}
              >
                × EPIC
              </button>
              <button
                type="button"
                onClick={() => setCrossMode('group')}
                className={`cursor-pointer rounded-md border px-2 py-1 text-[10.5px] font-semibold transition ${
                  crossMode === 'group'
                    ? darkMode
                      ? 'border-sky-400 bg-sky-500/20 text-white'
                      : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                    : subSurfaceCls
                }`}
              >
                × 9 {isAr ? 'مجموعات' : 'Groupes'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto p-2">
            <table className="w-full min-w-[460px] border-collapse text-xs">
              <thead>
                <tr className={`border-b text-[10px] font-semibold uppercase ${dividerCls} ${mutedCls}`}>
                  <th className="px-2.5 py-2 text-start">
                    {isAr ? 'البلدية' : 'Commune'}
                  </th>
                  {crossColumns.map((col) => (
                    <th key={col.key} title={col.title} className="px-1.5 py-2 text-center font-mono">
                      {col.label}
                    </th>
                  ))}
                  <th className="px-2 py-2 text-end font-mono">Total</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${darkMode ? 'divide-slate-800/70' : 'divide-slate-100'}`}>
                {communeRows.map((c) => {
                  const groupByDomain = new Map(
                    ANOMALY_DOMAINS.map((d) => [d.ordre, d.groupeOrdre])
                  );
                  return (
                    <tr key={c.nameFr} className={hoverRowCls}>
                      <td className="whitespace-nowrap px-2.5 py-2 font-semibold">
                        {isAr ? c.nameAr : c.nameFr}
                      </td>
                      {crossColumns.map((col) => {
                        const cellItems = c.items.filter((a) => {
                          if (crossMode === 'epic') return a.epic === col.key;
                          const gOrdre =
                            a.groupeOrdre ??
                            (typeof a.domaineOrdre === 'number'
                              ? groupByDomain.get(a.domaineOrdre)
                              : undefined);
                          return String(gOrdre ?? '') === col.key;
                        });
                        const count = cellItems.length;
                        return (
                          <td key={col.key} className="px-1 py-1.5 text-center">
                            <button
                              type="button"
                              disabled={count === 0}
                              onClick={() =>
                                openDrilldown(
                                  `${isAr ? c.nameAr : c.nameFr} · ${col.title}`,
                                  cellItems
                                )
                              }
                              className={`mx-auto inline-flex h-6 min-w-7 items-center justify-center rounded font-mono text-[11px] tabular-nums transition ${
                                count > 0
                                  ? darkMode
                                    ? 'cursor-pointer bg-sky-500/20 font-bold text-sky-200 hover:bg-sky-500/35'
                                    : 'cursor-pointer bg-[#0b3a8f]/10 font-bold text-[#0b3a8f] hover:bg-[#0b3a8f]/20'
                                  : `cursor-default ${mutedCls} opacity-45`
                              }`}
                            >
                              {count || '·'}
                            </button>
                          </td>
                        );
                      })}
                      <td className="px-2 py-2 text-end font-mono font-bold tabular-nums">
                        {c.total}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* 5. Untreated Actionable Queue */}
      <section className={`ca-enter overflow-hidden rounded-2xl border ${panelCls}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}>
          <div>
            <h2 className="text-base font-bold tracking-tight">
              {isAr ? 'أولويات المعالجة (غير معالج)' : 'File d’attente prioritaire (non traités)'}
            </h2>
            <p className={`mt-0.5 text-xs ${mutedCls}`}>
              {isAr
                ? `${untreatedPreview.length} تبليغات ظاهرة من أصل ${kpis.untreated}`
                : `${untreatedPreview.length} affichés sur ${kpis.untreated} non traité(s)`}
            </p>
          </div>
          {canRegistry && (
            <button
              type="button"
              onClick={() => onOpenRegistry(communeFilter || undefined, statusFilter === 'all' ? 'untreated' : statusFilter)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${subSurfaceCls} hover:border-[#0b3a8f]/50 dark:hover:border-sky-400/60`}
            >
              <span>{isAr ? 'فتح السجل الكامل' : 'Voir tout le registre'}</span>
              <ArrowRight className={`h-3.5 w-3.5 ${isAr ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>

        {untreatedPreview.length === 0 ? (
          <p className={`p-10 text-center text-xs ${mutedCls}`}>
            {isAr
              ? 'لا توجد تبليغات غير معالجة مطابقة للتصفية الحالية.'
              : 'Aucun signalement non traité sur la sélection actuelle.'}
          </p>
        ) : (
          <div className="ca-stagger grid gap-3.5 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {untreatedPreview.map((rec) => {
              const rm = buildAnomalyReadModel(rec, ANOMALY_DOMAINS, ANOMALY_TYPES, isAr);
              const epicTone = getEpicColorClasses(rec.epic, darkMode);
              return (
                <article
                  key={rec.id}
                  className={`ca-card-lift flex flex-col overflow-hidden rounded-xl border ${subSurfaceCls}`}
                >
                  <div
                    className={`relative h-32 w-full overflow-hidden ${
                      darkMode ? 'bg-slate-900' : 'bg-[#eef3fa]'
                    }`}
                  >
                    {rec.photoBefore && (
                      <AuthImg
                        src={rec.photoBefore}
                        alt={rm.subTypeLabel || rec.commune}
                        className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                      />
                    )}
                    <span
                      className={`absolute top-2 end-2 rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide backdrop-blur-sm ${epicTone.badge}`}
                    >
                      {rm.epicLabel}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-3.5">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs leading-snug">
                        {rm.domainLabel && (
                          <span dir="auto" className={mutedCls}>
                            {rm.domainLabel}
                          </span>
                        )}
                        {rm.domainLabel && rm.subTypeLabel && (
                          <span aria-hidden="true" className={mutedCls}>·</span>
                        )}
                        <span dir="auto" className="font-bold">
                          {rm.subTypeLabel || '—'}
                        </span>
                      </div>
                      <p dir="auto" className={`line-clamp-2 text-xs ${mutedCls}`}>
                        {rec.location || '—'}
                      </p>
                      <p className={`text-[11px] font-medium tabular-nums ${mutedCls}`}>
                        <span>{rec.commune}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{rm.dateLabel}</span>
                      </p>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2">
                      {rm.safeSourceUrl ? (
                        <a
                          href={rm.safeSourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold hover:underline ${
                            darkMode ? 'text-sky-400' : 'text-[#0b3a8f]'
                          }`}
                        >
                          <ExternalLink className="h-3 w-3" />
                          {isAr ? 'المصدر' : 'Lien source'}
                        </a>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenRecord(rec)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/60 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {canTreat
                          ? isAr
                            ? 'معالجة'
                            : 'Traiter'
                          : isAr
                            ? 'عرض'
                            : 'Voir'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Viewport-anchored Drilldown Drawer via Portal (never clipped by ancestor transforms) */}
      {drilldown &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            dir={isAr ? 'rtl' : 'ltr'}
            className="ca-backdrop-in print:hidden fixed inset-0 z-[100] flex justify-end bg-slate-950/55 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrilldown(null);
            }}
          >
            <aside
              className={`ca-drawer-in flex h-[100dvh] w-full max-w-lg flex-col border-s shadow-2xl ${
                darkMode
                  ? 'border-slate-700 bg-[#0b1829] text-slate-100'
                  : 'border-slate-200 bg-white text-[#0b1b33]'
              }`}
            >
              <div className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}>
                <div className="min-w-0">
                  <h3 className="truncate text-base font-bold">{drilldown.title}</h3>
                  <p className={`mt-0.5 text-xs ${mutedCls}`}>{drilldown.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDrilldown(null)}
                  aria-label={isAr ? 'إغلاق' : 'Fermer'}
                  className={`shrink-0 cursor-pointer rounded-lg border p-2 transition ${
                    darkMode
                      ? 'border-slate-700 hover:bg-slate-800'
                      : 'border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Inline quick status filter when multiple records are shown */}
              {drilldown.items.length > 1 && (
                <div className={`flex flex-wrap items-center gap-1.5 border-b px-4 py-2.5 ${dividerCls}`}>
                  {(
                    [
                      {
                        id: 'all',
                        label: isAr ? 'الكل' : 'Tous',
                        count: drilldown.items.length,
                      },
                      {
                        id: 'untreated',
                        label: isAr ? 'غير معالج' : 'Non traités',
                        count: drilldown.items.filter((a) => a.status === 'untreated').length,
                      },
                      {
                        id: 'in_progress',
                        label: isAr ? 'قيد المعالجة' : 'En cours',
                        count: drilldown.items.filter((a) => a.status === 'in_progress').length,
                      },
                      {
                        id: 'treated',
                        label: isAr ? 'معالج' : 'Traités',
                        count: drilldown.items.filter((a) => a.status === 'treated').length,
                      },
                    ] as const
                  )
                    .filter((t) => t.id === 'all' || t.count > 0)
                    .map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDrawerStatusTab(t.id)}
                        className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          drawerStatusTab === t.id
                            ? darkMode
                              ? 'border-sky-400 bg-sky-600 text-white'
                              : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                            : subSurfaceCls
                        }`}
                      >
                        <span>{t.label}</span>
                        <span className="font-mono text-[10px] tabular-nums opacity-85">
                          {t.count}
                        </span>
                      </button>
                    ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-4">
                {(() => {
                  const shown =
                    drawerStatusTab === 'all'
                      ? drilldown.items
                      : drilldown.items.filter((r) => r.status === drawerStatusTab);
                  if (shown.length === 0) {
                    return (
                      <p className={`py-12 text-center text-sm ${mutedCls}`}>
                        {isAr
                          ? 'لا توجد تبليغات في هذا القسم.'
                          : 'Aucun signalement dans cette sélection.'}
                      </p>
                    );
                  }
                  return (
                    <div className="space-y-3">
                      {shown.map((rec) => {
                        const rm = buildAnomalyReadModel(
                          rec,
                          ANOMALY_DOMAINS,
                          ANOMALY_TYPES,
                          isAr
                        );
                        const epicTone = getEpicColorClasses(rec.epic, darkMode);
                        const actionable =
                          (rec.status === 'untreated' || rec.status === 'in_progress') && canTreat;
                        return (
                          <article
                            key={rec.id}
                            className={`flex gap-3 rounded-xl border p-3 transition-colors ${
                              darkMode
                                ? 'border-slate-800 bg-[#0f2036] hover:border-slate-700'
                                : 'border-slate-200 bg-slate-50/80 hover:border-slate-300 hover:bg-white'
                            }`}
                          >
                            <div
                              className={`h-16 w-20 shrink-0 overflow-hidden rounded-lg ${
                                darkMode ? 'bg-slate-900' : 'bg-[#eef3fa]'
                              }`}
                            >
                              {rec.photoBefore && (
                                <AuthImg
                                  src={rec.photoBefore}
                                  alt={rm.subTypeLabel || rec.commune}
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span
                                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide ${epicTone.badge}`}
                                >
                                  {rm.epicLabel}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                    rec.status === 'treated'
                                      ? darkMode
                                        ? 'text-emerald-400'
                                        : 'text-emerald-700'
                                      : rec.status === 'in_progress'
                                        ? darkMode
                                          ? 'text-sky-400'
                                          : 'text-sky-700'
                                        : darkMode
                                          ? 'text-red-400'
                                          : 'text-red-700'
                                  }`}
                                >
                                  {rec.status === 'treated' ? (
                                    <CheckCircle2 className="h-3 w-3" />
                                  ) : rec.status === 'in_progress' ? (
                                    <Clock className="h-3 w-3" />
                                  ) : (
                                    <AlertTriangle className="h-3 w-3" />
                                  )}
                                  {rec.status === 'treated'
                                    ? isAr
                                      ? 'معالج'
                                      : 'Traité'
                                    : rec.status === 'in_progress'
                                      ? isAr
                                        ? 'قيد المعالجة'
                                        : 'En cours'
                                      : isAr
                                        ? 'غير معالج'
                                        : 'Non traité'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs leading-snug">
                                {rm.domainLabel && (
                                  <span dir="auto" className={mutedCls}>
                                    {rm.domainLabel}
                                  </span>
                                )}
                                {rm.domainLabel && rm.subTypeLabel && (
                                  <span aria-hidden="true" className={mutedCls}>·</span>
                                )}
                                <span dir="auto" className="font-bold">
                                  {rm.subTypeLabel || '—'}
                                </span>
                              </div>
                              <p dir="auto" className={`truncate text-xs ${mutedCls}`}>
                                {rec.location || '—'}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                                <div className={`flex flex-wrap items-center gap-x-2 text-[10.5px] tabular-nums ${mutedCls}`}>
                                  <span className="font-semibold">{rec.commune}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{rm.dateLabel}</span>
                                  {rm.safeSourceUrl && (
                                    <a
                                      href={rm.safeSourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                                        darkMode ? 'text-sky-400' : 'text-[#0b3a8f]'
                                      }`}
                                    >
                                      <ExternalLink className="h-3 w-3" />
                                      {isAr ? 'المصدر' : 'Lien'}
                                    </a>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDrilldown(null);
                                    onOpenRecord(rec);
                                  }}
                                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                                    actionable
                                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                      : darkMode
                                        ? 'border border-slate-700 text-slate-200 hover:bg-slate-800'
                                        : 'border border-slate-300 text-slate-700 hover:bg-slate-100'
                                  }`}
                                >
                                  {actionable ? (
                                    <>
                                      <CheckCircle2 className="h-3 w-3" />
                                      {isAr ? 'معالجة' : 'Traiter'}
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="h-3 w-3" />
                                      {isAr ? 'عرض' : 'Voir'}
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </aside>
          </div>,
          document.body
        )}
    </div>
  );
};
