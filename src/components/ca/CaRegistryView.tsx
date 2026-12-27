import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Eye,
  MapPin,
  Printer,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { ANOMALY_DOMAINS } from '../../data/anomalyTaxonomy';
import type {
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
} from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { AuthImg } from '../ui';
import {
  buildAnomalyReadModel,
  getEpicColorClasses,
} from '../direction/directionHelpers';

export interface CaRegistryInitialFilter {
  commune?: string;
  status?: AnomalyStatus | 'all';
  overdue?: boolean;
  nonce: number;
}

interface CaRegistryViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies: AnomalyRecord[];
  canTreat: boolean;
  canExport: boolean;
  canBulkExport?: boolean;
  canPrintPdf?: boolean;
  canMap?: boolean;
  initialFilter?: CaRegistryInitialFilter | null;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onOpenRecord: (record: AnomalyRecord) => void;
  onFocusMap?: (recordId: string) => void;
}

interface FilterState {
  q: string;
  dateFrom: string;
  dateTo: string;
  commune: string;
  epic: string;
  type: string;
  status: '' | AnomalyStatus;
  priority: '' | AnomalyPriority;
  overdue: '' | '1';
}

const OVERDUE_DAYS = 7;

function isOverdue(rec: AnomalyRecord, nowMs: number): boolean {
  if (rec.status === 'treated') return false;
  const iso = parseFrDateToIso(rec.reportedAt);
  if (!iso) return false;
  const ts = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(ts) && (nowMs - ts) / 86_400_000 >= OVERDUE_DAYS;
}

type SortKey = 'commune' | 'epic' | 'date' | 'status';
type SortDir = 'asc' | 'desc';

const STATUS_ORDER: Record<AnomalyStatus, number> = {
  untreated: 0,
  in_progress: 1,
  treated: 2,
};

const PRIORITY_ORDER: Record<AnomalyPriority, number> = {
  critique: 0,
  haute: 1,
  normale: 2,
};

function readFiltersFromUrl(): FilterState {
  if (typeof window === 'undefined') {
    return {
      q: '',
      dateFrom: '',
      dateTo: '',
      commune: '',
      epic: '',
      type: '',
      status: '',
      priority: '',
      overdue: '',
    };
  }
  const sp = new URLSearchParams(window.location.search);
  const st = sp.get('status') || '';
  const pr = sp.get('priority') || '';
  return {
    q: sp.get('q') || '',
    dateFrom: sp.get('dateFrom') || '',
    dateTo: sp.get('dateTo') || '',
    commune: sp.get('commune') || '',
    epic: sp.get('epic') || '',
    type: sp.get('type') || '',
    status:
      st === 'untreated' || st === 'in_progress' || st === 'treated' ? st : '',
    priority:
      pr === 'critique' || pr === 'haute' || pr === 'normale' ? pr : '',
    overdue: sp.get('overdue') === '1' ? '1' : '',
  };
}

function csvCell(val: string | number | undefined | null): string {
  const s = String(val ?? '');
  // Neutralize Excel formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function hasValidCoords(rec: AnomalyRecord): boolean {
  const lat = rec.coordinates?.lat;
  const lng = rec.coordinates?.lng;
  return (
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    typeof lng === 'number' &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0)
  );
}

export const CaRegistryView: React.FC<CaRegistryViewProps> = ({
  circonscriptionId,
  anomalies,
  canTreat,
  canExport,
  canBulkExport = canExport,
  canPrintPdf = true,
  canMap = true,
  initialFilter = null,
  darkMode,
  lang,
  onOpenRecord,
  onFocusMap,
}) => {
  const isAr = lang === 'ar';
  const [filters, setFilters] = useState<FilterState>(() => readFiltersFromUrl());
  const [sortKey, setSortKey] = useState<SortKey>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Sync deep-link filter jumps coming from Dashboard KPI/commune rows
  useEffect(() => {
    if (!initialFilter) return;
    setFilters((prev) => ({
      ...prev,
      commune:
        initialFilter.commune !== undefined ? initialFilter.commune : prev.commune,
      status:
        initialFilter.status !== undefined
          ? initialFilter.status === 'all'
            ? ''
            : initialFilter.status
          : prev.status,
      overdue:
        initialFilter.overdue !== undefined
          ? initialFilter.overdue
            ? '1'
            : ''
          : prev.overdue,
    }));
  }, [initialFilter?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId),
    [circonscriptionId]
  );

  // Sync combinable filters to URL query params without leaving /ca
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams();
    (Object.keys(filters) as Array<keyof FilterState>).forEach((k) => {
      if (filters[k]) sp.set(k, filters[k]);
    });
    const nextSearch = sp.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [filters]);

  const availableEpics = useMemo(() => {
    const set = new Set<string>();
    for (const a of anomalies) {
      if (a.epic) set.add(a.epic);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [anomalies]);

  const baseFiltered = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    const nowMs = Date.now();
    return anomalies.filter((a) => {
      if (filters.overdue && !isOverdue(a, nowMs)) return false;
      if (filters.commune && a.commune !== filters.commune) return false;
      if (filters.epic && a.epic !== filters.epic) return false;
      if (filters.type && a.type !== filters.type) return false;
      if (filters.priority && a.priority !== filters.priority) return false;
      if (filters.dateFrom || filters.dateTo) {
        const iso = parseFrDateToIso(a.reportedAt) || '';
        if (!iso) return false;
        if (filters.dateFrom && iso < filters.dateFrom) return false;
        if (filters.dateTo && iso > filters.dateTo) return false;
      }
      if (needle) {
        const rm = buildAnomalyReadModel(a, ANOMALY_DOMAINS, ANOMALY_TYPES, isAr);
        const hay = `${a.commune} ${a.location} ${a.epic} ${rm.domainLabel} ${rm.subTypeLabel} ${a.notes || ''} ${a.domaineAr || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [anomalies, filters, isAr]);

  const summaryCounts = useMemo(() => {
    let untreated = 0;
    let inProgress = 0;
    let treated = 0;
    for (const r of baseFiltered) {
      if (r.status === 'treated') treated += 1;
      else if (r.status === 'in_progress') inProgress += 1;
      else untreated += 1;
    }
    return {
      all: baseFiltered.length,
      untreated,
      in_progress: inProgress,
      treated,
    };
  }, [baseFiltered]);

  const filtered = useMemo(() => {
    const rows = filters.status
      ? baseFiltered.filter((a) => a.status === filters.status)
      : baseFiltered;

    const dir = sortDir === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      if (sortKey === 'commune') {
        return (
          (a.commune.localeCompare(b.commune) ||
            a.location.localeCompare(b.location)) * dir
        );
      }
      if (sortKey === 'epic') {
        return (a.epic || '').localeCompare(b.epic || '') * dir;
      }
      if (sortKey === 'status') {
        return (
          (STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
            PRIORITY_ORDER[a.priority ?? 'normale'] -
              PRIORITY_ORDER[b.priority ?? 'normale']) * dir
        );
      }
      const isoA = parseFrDateToIso(a.reportedAt) || '';
      const isoB = parseFrDateToIso(b.reportedAt) || '';
      if (isoA !== isoB) return isoA.localeCompare(isoB) * dir;
      return a.commune.localeCompare(b.commune) * dir;
    });
  }, [baseFiltered, filters.status, sortKey, sortDir]);

  // Drop stale selections when records disappear
  useEffect(() => {
    const visibleSet = new Set(anomalies.map((a) => a.id));
    setSelectedIds((prev) => {
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visibleSet.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [anomalies]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: keyof FilterState; label: string }> = [];
    if (filters.q) chips.push({ key: 'q', label: `"${filters.q}"` });
    if (filters.commune) chips.push({ key: 'commune', label: filters.commune });
    if (filters.epic) chips.push({ key: 'epic', label: filters.epic });
    if (filters.type) {
      const t = ANOMALY_TYPES.find((x) => x.id === filters.type);
      chips.push({
        key: 'type',
        label: isAr ? t?.labelAr || filters.type : t?.labelFr || filters.type,
      });
    }
    if (filters.status) {
      const map: Record<AnomalyStatus, string> = isAr
        ? { untreated: 'غير معالج', in_progress: 'قيد المعالجة', treated: 'معالج' }
        : { untreated: 'Non traité', in_progress: 'En cours', treated: 'Traité' };
      chips.push({ key: 'status', label: map[filters.status] });
    }
    if (filters.priority) {
      chips.push({ key: 'priority', label: filters.priority });
    }
    if (filters.dateFrom) chips.push({ key: 'dateFrom', label: `≥ ${filters.dateFrom}` });
    if (filters.dateTo) chips.push({ key: 'dateTo', label: `≤ ${filters.dateTo}` });
    if (filters.overdue) {
      chips.push({ key: 'overdue', label: isAr ? 'متأخرة ≥ 7ي' : 'Retard ≥ 7 j' });
    }
    return chips;
  }, [filters, isAr]);

  const quickCounts = useMemo(() => {
    const nowMs = Date.now();
    let overdue = 0;
    let critical = 0;
    for (const a of anomalies) {
      if (isOverdue(a, nowMs)) overdue += 1;
      if (a.status !== 'treated' && a.priority === 'critique') critical += 1;
    }
    return { overdue, critical };
  }, [anomalies]);

  const mobileCollapsedCls = mobileFiltersOpen ? '' : 'hidden md:block';
  const advancedFilterCount = [
    filters.commune,
    filters.status,
    filters.epic,
    filters.priority,
    filters.type,
    filters.dateFrom,
    filters.dateTo,
  ].filter(Boolean).length;

  const resetFilters = () =>
    setFilters({
      q: '',
      dateFrom: '',
      dateTo: '',
      commune: '',
      epic: '',
      type: '',
      status: '',
      priority: '',
      overdue: '',
    });

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'date' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-sky-600 dark:text-sky-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-sky-600 dark:text-sky-400" />
    );
  };

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((r) => selectedIds.has(r.id));
  const selectedRows = useMemo(
    () => filtered.filter((r) => selectedIds.has(r.id)),
    [filtered, selectedIds]
  );

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filtered.forEach((r) => next.delete(r.id));
        return next;
      });
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        filtered.forEach((r) => next.add(r.id));
        return next;
      });
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const exportCsvRows = (rows: AnomalyRecord[], suffix = '') => {
    const headers = [
      'Sous-type',
      'Commune',
      'Localisation',
      'Domaine',
      'EPIC',
      'Priorité',
      'Statut',
      'Date signalement',
      'Date traitement',
      'Latitude',
      'Longitude',
    ];
    const lines = [
      headers.map(csvCell).join(';'),
      ...rows.map((r) => {
        const rm = buildAnomalyReadModel(r, ANOMALY_DOMAINS, ANOMALY_TYPES, false);
        return [
          rm.subTypeLabel,
          r.commune,
          r.location,
          rm.domainLabel,
          r.epic,
          r.priority,
          r.status === 'treated'
            ? 'Traité'
            : r.status === 'in_progress'
              ? 'En cours'
              : 'Non traité',
          r.reportedAt,
          r.resolvedAt || '',
          r.coordinates?.lat ?? '',
          r.coordinates?.lng ?? '',
        ]
          .map(csvCell)
          .join(';');
      }),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `signalements-${circonscriptionId}${suffix}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyCoords = async (rec: AnomalyRecord) => {
    if (!hasValidCoords(rec)) return;
    const text = `${rec.coordinates!.lat.toFixed(6)}, ${rec.coordinates!.lng.toFixed(6)}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(rec.id);
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === rec.id ? null : cur));
      }, 1500);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const panelCls = darkMode
    ? 'border-slate-800/90 bg-[#0d1c30] text-slate-100 shadow-[0_12px_32px_-20px_rgba(0,0,0,0.65)]'
    : 'border-[#e1e7f0] bg-white text-[#0a192f] shadow-[0_8px_24px_-16px_rgba(11,58,143,0.14)]';
  const inputCls = darkMode
    ? 'rounded-xl border-slate-700/80 bg-[#07111f] text-slate-100 placeholder:text-slate-500 focus:border-sky-400'
    : 'rounded-xl border-[#d4dce9] bg-[#f8fafc] text-[#0a192f] placeholder:text-[#7a8ba3] focus:border-[#0b3a8f] focus:bg-white';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-[#5b6b82]';
  const dividerCls = darkMode ? 'border-slate-800' : 'border-[#e6ecf5]';
  const rowDividerCls = darkMode ? 'divide-slate-800/80' : 'divide-[#ebf0f7]';
  const thumbCls = darkMode
    ? 'border-slate-700/60 bg-[#081322]'
    : 'border-[#dce4f0] bg-[#eef2f8]';
  const secondaryBtnCls = darkMode
    ? 'border-slate-700/80 bg-[#07111f] text-slate-200 hover:border-sky-400/50 hover:bg-slate-800'
    : 'border-[#d4dce9] bg-white text-[#1e314b] hover:border-[#0b3a8f]/40 hover:bg-[#f1f5fb]';

  const statusMeta = (status: AnomalyStatus) => {
    if (status === 'treated') {
      return {
        label: isAr ? 'معالج' : 'Traité',
        icon: CheckCircle2,
        cls: darkMode ? 'text-emerald-400' : 'text-emerald-700',
        chipCls: darkMode
          ? 'border-emerald-500/30 bg-emerald-500/12 text-emerald-300'
          : 'border-emerald-200 bg-emerald-50 text-emerald-800',
      };
    }
    if (status === 'in_progress') {
      return {
        label: isAr ? 'قيد المعالجة' : 'En cours',
        icon: Clock,
        cls: darkMode ? 'text-sky-400' : 'text-sky-700',
        chipCls: darkMode
          ? 'border-sky-500/30 bg-sky-500/12 text-sky-300'
          : 'border-sky-200 bg-sky-50 text-sky-800',
      };
    }
    return {
      label: isAr ? 'غير معالج' : 'Non traité',
      icon: AlertTriangle,
      cls: darkMode ? 'text-rose-400' : 'text-rose-700',
      chipCls: darkMode
        ? 'border-rose-500/30 bg-rose-500/12 text-rose-300'
        : 'border-rose-200 bg-rose-50 text-rose-700',
    };
  };

  const printedCount = selectedRows.length > 0 ? selectedRows.length : filtered.length;
  const allowMultiSelect = (canExport && canBulkExport) || canPrintPdf;

  return (
    <div className="space-y-4">
      {/* Print-only formal header */}
      <div className="hidden border-b-2 border-slate-900 pb-3 print:block">
        <p className="text-[10px] font-bold tracking-[0.14em] text-blue-800 uppercase">
          {isAr
            ? 'ولاية الجزائر · سجل التبليغات'
            : "Wilaya d'Alger · Registre des signalements"}
        </p>
        <div className="mt-1 flex items-baseline justify-between gap-4">
          <h1 className="text-lg font-extrabold text-slate-900">
            {caDef?.label ?? circonscriptionId}
          </h1>
          <span className="font-mono text-xs text-slate-600">
            {printedCount} {isAr ? 'تبليغ' : 'signalement(s)'}
            {selectedRows.length > 0
              ? isAr
                ? ' (محدد)'
                : ' (sélection)'
              : ''}{' '}
            · {new Date().toLocaleDateString(isAr ? 'ar-DZ' : 'fr-FR')}
          </span>
        </div>
      </div>

      {/* Interactive Status Summary Strip */}
      <div className="grid grid-cols-4 gap-2 sm:gap-3 print:hidden">
        {(
          [
            {
              id: '' as const,
              label: isAr ? 'الإجمالي الظاهر' : 'Total affiché',
              shortLabel: isAr ? 'الإجمالي' : 'Total',
              count: summaryCounts.all,
              dotCls: darkMode ? 'bg-slate-400' : 'bg-[#0b3a8f]',
              activeCls: darkMode
                ? 'border-sky-400/70 bg-sky-500/14 ring-1 ring-sky-400/30'
                : 'border-[#0b3a8f] bg-[#eef4ff] ring-1 ring-[#0b3a8f]/20',
            },
            {
              id: 'untreated' as const,
              label: isAr ? 'غير معالج' : 'Non traités',
              shortLabel: isAr ? 'غير معالج' : 'Non traités',
              count: summaryCounts.untreated,
              dotCls: 'bg-rose-500',
              activeCls: darkMode
                ? 'border-rose-400/70 bg-rose-500/14 ring-1 ring-rose-400/30'
                : 'border-rose-500 bg-rose-50 ring-1 ring-rose-500/20',
            },
            {
              id: 'in_progress' as const,
              label: isAr ? 'قيد المعالجة' : 'En cours',
              shortLabel: isAr ? 'قيد المعالجة' : 'En cours',
              count: summaryCounts.in_progress,
              dotCls: 'bg-sky-500',
              activeCls: darkMode
                ? 'border-sky-400/70 bg-sky-500/14 ring-1 ring-sky-400/30'
                : 'border-sky-500 bg-sky-50 ring-1 ring-sky-500/20',
            },
            {
              id: 'treated' as const,
              label: isAr ? 'معالج' : 'Traités',
              shortLabel: isAr ? 'معالج' : 'Traités',
              count: summaryCounts.treated,
              dotCls: 'bg-emerald-500',
              activeCls: darkMode
                ? 'border-emerald-400/70 bg-emerald-500/14 ring-1 ring-emerald-400/30'
                : 'border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500/20',
            },
          ] as const
        ).map((item) => {
          const isActive = filters.status === item.id;
          return (
            <button
              key={item.id || 'all'}
              type="button"
              onClick={() =>
                setFilters((prev) => ({
                  ...prev,
                  status: prev.status === item.id ? '' : item.id,
                }))
              }
              className={`ca-card-lift flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-2xl border px-2.5 py-2 text-start transition-all sm:min-h-16 sm:px-4 sm:py-3 ${
                isActive ? item.activeCls : panelCls
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${item.dotCls}`} />
                  <span className={`truncate text-[10px] font-semibold sm:text-[11px] ${mutedCls}`}>
                    <span className="sm:hidden">{item.shortLabel}</span>
                    <span className="hidden sm:inline">{item.label}</span>
                  </span>
                </div>
                <p className="mt-1 font-mono text-lg font-extrabold tabular-nums sm:text-xl">
                  {item.count}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div className={`rounded-2xl border p-3 sm:p-4 print:hidden ${panelCls}`}>
        <div className="grid gap-3 md:grid-cols-12">
          <div className="flex gap-2 md:col-span-4">
            <div className="relative min-w-0 flex-1">
              <Search
                className={`pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedCls}`}
              />
              <input
                type="search"
                value={filters.q}
                onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
                placeholder={
                  isAr
                    ? 'بحث (البلدية، العنوان، المجال، المؤسسة)...'
                    : 'Rechercher (commune, adresse, domaine, EPIC)...'
                }
                className={`min-h-10 w-full border py-2 pe-3 ps-9 text-sm focus:outline-none ${inputCls}`}
              />
            </div>
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors md:hidden ${secondaryBtnCls}`}
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span>{isAr ? 'فلاتر' : 'Filtres'}</span>
              {advancedFilterCount > 0 && (
                <span className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#0b3a8f] px-1 font-mono text-[10px] font-bold leading-[18px] text-white">
                  {advancedFilterCount}
                </span>
              )}
            </button>
          </div>

          <select
            value={filters.commune}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, commune: e.target.value }))
            }
            aria-label={isAr ? 'البلدية' : 'Commune'}
            className={`min-h-10 border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls} ${mobileCollapsedCls}`}
          >
            <option value="">
              {isAr ? 'كل البلديات' : 'Toutes communes'}
            </option>
            {(caDef?.communeDetails ?? []).map((c) => (
              <option key={c.nameFr} value={c.nameFr}>
                {isAr ? c.nameAr : c.nameFr}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                status: e.target.value as FilterState['status'],
              }))
            }
            aria-label={isAr ? 'الحالة' : 'Statut'}
            className={`min-h-10 border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls} ${mobileCollapsedCls}`}
          >
            <option value="">{isAr ? 'كل الحالات' : 'Tous statuts'}</option>
            <option value="untreated">
              {isAr ? 'غير معالج' : 'Non traité'}
            </option>
            <option value="in_progress">
              {isAr ? 'قيد المعالجة' : 'En cours'}
            </option>
            <option value="treated">{isAr ? 'معالج' : 'Traité'}</option>
          </select>

          <select
            value={filters.epic}
            onChange={(e) => setFilters((prev) => ({ ...prev, epic: e.target.value }))}
            aria-label="EPIC"
            className={`min-h-10 border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls} ${mobileCollapsedCls}`}
          >
            <option value="">{isAr ? 'كل المؤسسات' : 'Tous EPIC'}</option>
            {availableEpics.map((ep) => (
              <option key={ep} value={ep}>
                {ep}
              </option>
            ))}
          </select>

          <select
            value={filters.priority}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                priority: e.target.value as FilterState['priority'],
              }))
            }
            aria-label={isAr ? 'الأولوية' : 'Priorité'}
            className={`min-h-10 border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls} ${mobileCollapsedCls}`}
          >
            <option value="">
              {isAr ? 'كل الأولويات' : 'Toutes priorités'}
            </option>
            <option value="critique">
              {isAr ? 'حرجة' : 'Critique'}
            </option>
            <option value="haute">{isAr ? 'عالية' : 'Haute'}</option>
            <option value="normale">{isAr ? 'عادية' : 'Normale'}</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={filters.overdue === '1'}
            onClick={() =>
              setFilters((prev) => ({ ...prev, overdue: prev.overdue ? '' : '1' }))
            }
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors ${
              filters.overdue
                ? 'border-amber-500 bg-amber-500 text-white'
                : darkMode
                  ? 'border-amber-400/40 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20'
                  : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>{isAr ? 'متأخرة ≥ 7ي' : 'Retard ≥ 7 j'}</span>
            <span className="font-mono tabular-nums opacity-80">{quickCounts.overdue}</span>
          </button>
          <button
            type="button"
            aria-pressed={filters.priority === 'critique'}
            onClick={() =>
              setFilters((prev) => ({
                ...prev,
                priority: prev.priority === 'critique' ? '' : 'critique',
              }))
            }
            className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-bold transition-colors ${
              filters.priority === 'critique'
                ? 'border-rose-600 bg-rose-600 text-white'
                : darkMode
                  ? 'border-rose-400/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20'
                  : 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{isAr ? 'حرجة' : 'Critiques'}</span>
            <span className="font-mono tabular-nums opacity-80">{quickCounts.critical}</span>
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className={`flex-wrap items-center gap-2 ${mobileFiltersOpen ? 'flex' : 'hidden md:flex'}`}>
            <select
              value={filters.type}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, type: e.target.value }))
              }
              aria-label={isAr ? 'المجال' : 'Domaine'}
              className={`min-h-9 border px-3 py-1.5 text-xs focus:outline-none ${inputCls}`}
            >
              <option value="">
                {isAr ? 'كل المجالات' : 'Tous domaines'}
              </option>
              {ANOMALY_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {isAr ? t.labelAr : t.labelFr}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
              }
              aria-label={isAr ? 'من تاريخ' : 'Du'}
              className={`min-h-9 border px-2.5 py-1.5 font-mono text-xs focus:outline-none ${inputCls}`}
            />
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, dateTo: e.target.value }))
              }
              aria-label={isAr ? 'إلى تاريخ' : 'Au'}
              className={`min-h-9 border px-2.5 py-1.5 font-mono text-xs focus:outline-none ${inputCls}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-mono text-xs tabular-nums ${mutedCls}`}>
              {filtered.length} / {anomalies.length}
            </span>
            {canExport && (
              <button
                type="button"
                onClick={() => exportCsvRows(filtered)}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${secondaryBtnCls}`}
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
            )}
            {canPrintPdf && (
              <button
                type="button"
                onClick={() => window.print()}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors ${secondaryBtnCls}`}
              >
                <Printer className="h-3.5 w-3.5" />
                PDF
              </button>
            )}
          </div>
        </div>

        {/* Active filter chips */}
        {activeChips.length > 0 && (
          <div className={`mt-3 flex flex-wrap items-center gap-2 border-t pt-3 ${dividerCls}`}>
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, [chip.key]: '' }))}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  darkMode
                    ? 'border-sky-500/40 bg-sky-500/12 text-sky-200 hover:bg-sky-500/22'
                    : 'border-sky-200 bg-sky-50 text-[#0b3a8f] hover:bg-sky-100'
                }`}
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold hover:underline ${mutedCls}`}
            >
              <RotateCcw className="h-3 w-3" />
              {isAr ? 'إعادة ضبط' : 'Réinitialiser'}
            </button>
          </div>
        )}
      </div>

      {/* Contextual Bulk Action Bar */}
      {allowMultiSelect && selectedRows.length > 0 && (
        <div
          className={`ca-enter flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 print:hidden ${
            darkMode
              ? 'border-sky-500/45 bg-sky-950/60 text-sky-100'
              : 'border-[#0b3a8f]/30 bg-[#eef4ff] text-[#0a192f]'
          }`}
        >
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-lg bg-[#0b3a8f] px-1.5 font-mono text-[11px] text-white tabular-nums">
              {selectedRows.length}
            </span>
            <span>
              {isAr
                ? 'تبليغ محدد للإجراءات الجماعية'
                : `signalement${selectedRows.length > 1 ? 's' : ''} sélectionné${selectedRows.length > 1 ? 's' : ''}`}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canExport && canBulkExport && (
              <button
                type="button"
                onClick={() => exportCsvRows(selectedRows, '-selection')}
                className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl bg-[#0b3a8f] px-3.5 text-xs font-bold text-white transition-colors hover:bg-[#0d48b0]"
              >
                <Download className="h-3.5 w-3.5" />
                {isAr ? 'تصدير المحدد CSV' : 'Exporter sélection (CSV)'}
              </button>
            )}
            {canPrintPdf && (
              <button
                type="button"
                onClick={() => window.print()}
                className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors ${secondaryBtnCls}`}
              >
                <Printer className="h-3.5 w-3.5" />
                {isAr ? 'طباعة المحدد' : 'Imprimer sélection'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
                darkMode ? 'text-slate-300 hover:bg-white/10' : 'text-[#42536b] hover:bg-white/70'
              }`}
            >
              <X className="h-3.5 w-3.5" />
              {isAr ? 'إلغاء' : 'Effacer'}
            </button>
          </div>
        </div>
      )}

      {/* Empty state */}
      {filtered.length === 0 ? (
        <div className={`rounded-2xl border p-10 text-center ${panelCls}`}>
          <p className="text-sm font-semibold">
            {isAr
              ? 'لا توجد تبليغات مطابقة للمعايير المحددة.'
              : 'Aucun signalement ne correspond aux filtres actifs.'}
          </p>
          {activeChips.length > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className={`mt-3 cursor-pointer rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                darkMode
                  ? 'border-sky-500/50 text-sky-300 hover:bg-sky-500/15'
                  : 'border-[#0b3a8f]/40 bg-[#f0f5ff] text-[#0b3a8f] hover:bg-[#e3ecff]'
              }`}
            >
              {isAr ? 'مسح الفلاتر' : 'Réinitialiser les filtres'}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div
            className={`hidden overflow-x-auto rounded-2xl border md:block print:block print:overflow-visible print:rounded-none print:border-slate-300 print:bg-white print:text-slate-900 ${panelCls}`}
          >
            <table className="w-full text-start text-sm print:text-xs">
              <thead
                className={`border-b text-[11px] font-bold tracking-wider uppercase print:border-slate-300 print:bg-slate-100 print:text-slate-700 ${
                  darkMode
                    ? 'border-slate-800 bg-[#081322] text-slate-400'
                    : 'border-[#e1e7f0] bg-[#f4f7fb] text-[#4c5e77]'
                }`}
              >
                <tr>
                  {allowMultiSelect && (
                    <th className="w-10 px-3 py-3 text-center print:hidden">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAll}
                        aria-label={isAr ? 'تحديد الكل' : 'Tout sélectionner'}
                        className="h-4 w-4 cursor-pointer rounded border-slate-400 accent-[#0b3a8f]"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">
                    {isAr ? 'الصورة' : 'Photo'}
                  </th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">
                    <button
                      type="button"
                      onClick={() => handleSort('commune')}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-sky-600"
                    >
                      <span>{isAr ? 'البلدية / الموقع' : 'Commune · Localisation'}</span>
                      {renderSortIcon('commune')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">
                    <button
                      type="button"
                      onClick={() => handleSort('epic')}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-sky-600"
                    >
                      <span>{isAr ? 'المجال / المؤسسة' : 'Domaine · EPIC'}</span>
                      {renderSortIcon('epic')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">
                    <button
                      type="button"
                      onClick={() => handleSort('date')}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-sky-600"
                    >
                      <span>{isAr ? 'التاريخ' : 'Date'}</span>
                      {renderSortIcon('date')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">
                    <button
                      type="button"
                      onClick={() => handleSort('status')}
                      className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-sky-600"
                    >
                      <span>{isAr ? 'الحالة' : 'Statut'}</span>
                      {renderSortIcon('status')}
                    </button>
                  </th>
                  <th className="px-4 py-3 text-end print:hidden">
                    {isAr ? 'إجراءات' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className={`divide-y print:divide-slate-200 ${rowDividerCls}`}>
                {filtered.map((rec) => {
                  const st = statusMeta(rec.status);
                  const StIcon = st.icon;
                  const readModel = buildAnomalyReadModel(
                    rec,
                    ANOMALY_DOMAINS,
                    ANOMALY_TYPES,
                    isAr
                  );
                  const epicTone = getEpicColorClasses(rec.epic, darkMode);
                  const actionable =
                    (rec.status === 'untreated' || rec.status === 'in_progress') && canTreat;
                  const isSelected = selectedIds.has(rec.id);
                  const hideWhenPrintingSelection =
                    selectedRows.length > 0 && !isSelected;
                  const coordsOk = hasValidCoords(rec);

                  return (
                    <tr
                      key={rec.id}
                      className={`transition-colors print:break-inside-avoid ${
                        hideWhenPrintingSelection ? 'print:hidden' : ''
                      } ${
                        isSelected
                          ? darkMode
                            ? 'bg-sky-500/12'
                            : 'bg-[#eef4ff]/80'
                          : darkMode
                            ? 'hover:bg-slate-800/45'
                            : 'hover:bg-[#f6f9fd]'
                      }`}
                    >
                      {allowMultiSelect && (
                        <td className="px-3 py-2.5 text-center print:hidden">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectOne(rec.id)}
                            aria-label={`${isAr ? 'تحديد' : 'Sélectionner'} ${readModel.subTypeLabel || rec.commune}`}
                            className="h-4 w-4 cursor-pointer rounded border-slate-400 accent-[#0b3a8f]"
                          />
                        </td>
                      )}
                      <td className="px-4 py-2.5 print:px-2 print:py-1.5">
                        <div
                          className={`h-11 w-14 overflow-hidden rounded-lg border print:h-10 print:w-12 print:rounded-none print:border-slate-300 ${thumbCls}`}
                        >
                          {rec.photoBefore && (
                            <AuthImg
                              src={rec.photoBefore}
                              alt={readModel.subTypeLabel || rec.commune}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 print:px-2 print:py-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold print:text-slate-900">{rec.commune}</p>
                          {(rec.priority === 'critique' || rec.priority === 'haute') && (
                            <span
                              className={`text-[10px] font-bold uppercase ${
                                rec.priority === 'critique'
                                  ? darkMode
                                    ? 'text-rose-400 print:text-red-700'
                                    : 'text-rose-700'
                                  : darkMode
                                    ? 'text-amber-400 print:text-amber-700'
                                    : 'text-amber-700'
                              }`}
                            >
                              {rec.priority}
                            </span>
                          )}
                        </div>
                        <p
                          dir="auto"
                          className={`max-w-[260px] truncate text-xs print:max-w-none print:whitespace-normal print:text-slate-600 ${mutedCls}`}
                        >
                          {rec.location || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 print:px-2 print:py-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs leading-snug">
                          {readModel.domainLabel && (
                            <span dir="auto" className={`print:text-slate-600 ${mutedCls}`}>
                              {readModel.domainLabel}
                            </span>
                          )}
                          {readModel.domainLabel && readModel.subTypeLabel && (
                            <span aria-hidden="true" className={mutedCls}>·</span>
                          )}
                          <span dir="auto" className="font-bold print:text-slate-900">
                            {readModel.subTypeLabel || '—'}
                          </span>
                        </div>
                        <span
                          className={`mt-1 inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-bold tracking-wide print:border-slate-300 print:bg-slate-100 print:text-slate-800 ${epicTone.badge}`}
                        >
                          {readModel.epicLabel}
                        </span>
                      </td>
                      <td
                        className={`px-4 py-2.5 text-xs tabular-nums whitespace-nowrap print:px-2 print:py-1.5 print:text-slate-700 ${mutedCls}`}
                      >
                        {readModel.dateLabel}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap print:px-2 print:py-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${st.chipCls}`}
                        >
                          <StIcon className="h-3.5 w-3.5" />
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-end whitespace-nowrap print:hidden">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {readModel.safeSourceUrl && (
                            <a
                              href={readModel.safeSourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={isAr ? 'رابط المنشور' : 'Lien source'}
                              aria-label={isAr ? 'رابط المنشور' : 'Lien source'}
                              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${secondaryBtnCls}`}
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          {coordsOk && canMap && onFocusMap && (
                            <button
                              type="button"
                              onClick={() => onFocusMap(rec.id)}
                              title={isAr ? 'عرض على الخريطة' : 'Voir sur la carte'}
                              aria-label={isAr ? 'عرض على الخريطة' : 'Voir sur la carte'}
                              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${secondaryBtnCls}`}
                            >
                              <MapPin className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {coordsOk && (
                            <button
                              type="button"
                              onClick={() => void handleCopyCoords(rec)}
                              title={isAr ? 'نسخ الإحداثيات' : 'Copier coordonnées GPS'}
                              aria-label={isAr ? 'نسخ الإحداثيات' : 'Copier coordonnées GPS'}
                              className={`inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border transition-colors ${
                                copiedId === rec.id
                                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                                  : secondaryBtnCls
                              }`}
                            >
                              {copiedId === rec.id ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}
                          {actionable ? (
                            <button
                              type="button"
                              onClick={() => onOpenRecord(rec)}
                              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {isAr ? 'معالجة' : 'Traiter'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenRecord(rec)}
                              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${secondaryBtnCls}`}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {isAr ? 'عرض' : 'Voir'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden print:hidden">
            {filtered.map((rec) => {
              const st = statusMeta(rec.status);
              const StIcon = st.icon;
              const readModel = buildAnomalyReadModel(
                rec,
                ANOMALY_DOMAINS,
                ANOMALY_TYPES,
                isAr
              );
              const epicTone = getEpicColorClasses(rec.epic, darkMode);
              const actionable =
                (rec.status === 'untreated' || rec.status === 'in_progress') && canTreat;
              const isSelected = selectedIds.has(rec.id);
              const coordsOk = hasValidCoords(rec);

              return (
                <article
                  key={rec.id}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    isSelected
                      ? darkMode
                        ? 'border-sky-500/60 bg-sky-950/35'
                        : 'border-[#0b3a8f]/50 bg-[#eef4ff]/65'
                      : panelCls
                  }`}
                >
                  <div className="flex gap-3">
                    {allowMultiSelect && (
                      <div className="flex items-start pt-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(rec.id)}
                          aria-label={`${isAr ? 'تحديد' : 'Sélectionner'} ${readModel.subTypeLabel || rec.commune}`}
                          className="h-4.5 w-4.5 cursor-pointer rounded border-slate-400 accent-[#0b3a8f]"
                        />
                      </div>
                    )}
                    <div
                      className={`h-16 w-20 shrink-0 overflow-hidden rounded-xl border ${thumbCls}`}
                    >
                      {rec.photoBefore && (
                        <AuthImg
                          src={rec.photoBefore}
                          alt={readModel.subTypeLabel || rec.commune}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide ${epicTone.badge}`}
                        >
                          {readModel.epicLabel}
                        </span>
                        <span
                          className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${st.chipCls}`}
                        >
                          <StIcon className="h-3 w-3" />
                          {st.label}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs leading-snug">
                        {readModel.domainLabel && (
                          <span dir="auto" className={mutedCls}>
                            {readModel.domainLabel}
                          </span>
                        )}
                        {readModel.domainLabel && readModel.subTypeLabel && (
                          <span aria-hidden="true" className={mutedCls}>·</span>
                        )}
                        <span dir="auto" className="font-bold">
                          {readModel.subTypeLabel || '—'}
                        </span>
                      </div>
                      <p dir="auto" className={`line-clamp-2 text-xs ${mutedCls}`}>
                        {rec.location || '—'}
                      </p>
                      <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums ${mutedCls}`}>
                        <span className="font-semibold">{rec.commune}</span>
                        <span aria-hidden="true">·</span>
                        <span>{readModel.dateLabel}</span>
                        {(rec.priority === 'critique' || rec.priority === 'haute') && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-bold uppercase ${
                                rec.priority === 'critique'
                                  ? darkMode
                                    ? 'text-rose-400'
                                    : 'text-rose-700'
                                  : darkMode
                                    ? 'text-amber-400'
                                    : 'text-amber-700'
                              }`}
                            >
                              {rec.priority}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className={`mt-3 flex items-center gap-2 border-t pt-2.5 ${dividerCls}`}>
                    {readModel.safeSourceUrl && (
                      <a
                        href={readModel.safeSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={isAr ? 'رابط المنشور' : 'Lien source'}
                        aria-label={isAr ? 'رابط المنشور' : 'Lien source'}
                        className={`inline-flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${secondaryBtnCls}`}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                    {coordsOk && canMap && onFocusMap && (
                      <button
                        type="button"
                        onClick={() => onFocusMap(rec.id)}
                        aria-label={isAr ? 'عرض على الخريطة' : 'Voir sur la carte'}
                        className={`inline-flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${secondaryBtnCls}`}
                      >
                        <MapPin className="h-4 w-4" />
                      </button>
                    )}
                    {coordsOk && (
                      <button
                        type="button"
                        onClick={() => void handleCopyCoords(rec)}
                        aria-label={isAr ? 'نسخ الإحداثيات' : 'Copier coordonnées GPS'}
                        className={`inline-flex min-h-10 min-w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-colors ${
                          copiedId === rec.id
                            ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                            : secondaryBtnCls
                        }`}
                      >
                        {copiedId === rec.id ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    )}
                    {actionable ? (
                      <button
                        type="button"
                        onClick={() => onOpenRecord(rec)}
                        className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isAr ? 'معالجة (صورة بعد)' : 'Traiter (photo APRÈS)'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenRecord(rec)}
                        className={`inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${secondaryBtnCls}`}
                      >
                        <Eye className="h-4 w-4" />
                        {isAr ? 'عرض التفاصيل' : 'Voir les détails'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
