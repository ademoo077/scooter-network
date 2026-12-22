import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  ExternalLink,
  Eye,
  Filter,
  List,
  MapPin,
  Newspaper,
  Plus,
  RotateCcw,
  Satellite,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  CIRCONSCRIPTIONS,
  getEpicDisplayCode,
} from '../data/anomaliesData';
import {
  getDefaultTaxonomyForMacro,
  resolveAnomalyPriority,
} from '../data/anomalyTaxonomy';
import { useTaxonomy } from '../context/TaxonomyContext';
import { getSocialPlatformLabel } from '../data/socialPagesData';
import { useI18n } from '../i18n';
import {
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  AnomalyTypeId,
  CirconscriptionId,
  EpicCode,
  SocialPageRecord,
} from '../types/anomaly';
import { parseFrDateToIso } from '../utils/aggregateReport';
import { isSafeExternalUrl } from '../utils/consentAndAnalytics';
import {
  formatTreatmentDateTime,
  formatTreatmentRole,
} from '../utils/treatmentFormat';
import { AuthImg } from './ui';

export interface RegistryFilters {
  search: string;
  status: 'all' | AnomalyStatus;
  priority: 'all' | AnomalyPriority;
  circonscription: 'all' | CirconscriptionId;
  commune: 'all' | string;
  groupe: 'all' | number;
  domaine: 'all' | number;
  type: 'all' | AnomalyTypeId;
  epic: 'all' | EpicCode;
  origin: 'all' | 'social' | 'direct';
  sourcePageId: 'all' | string;
  validationStatus?: 'all' | 'en_attente' | 'valide' | 'rejete';
}

const PRIORITY_VISUAL: Record<
  AnomalyPriority,
  {
    label: string;
    dotClass: string;
    badgeClass: string;
    title: string;
  }
> = {
  critique: {
    label: 'Urgent',
    dotClass: 'bg-red-600 ring-2 ring-red-200',
    badgeClass: 'bg-red-50 text-red-700 border-red-200 font-semibold',
    title: 'Criticité Urgent (Rouge) · Sécurité, assainissement, réseau ou risque naturel',
  },
  haute: {
    label: 'Modéré',
    dotClass: 'bg-orange-500 ring-2 ring-orange-200',
    badgeClass: 'bg-orange-50 text-orange-700 border-orange-200 font-semibold',
    title: 'Criticité Modéré (Orange) · Intervention prioritaire recommandée',
  },
  normale: {
    label: 'Faible',
    dotClass: 'bg-emerald-600 ring-2 ring-emerald-200',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 font-medium',
    title: 'Criticité Faible (Vert) · Entretien courant planifié',
  },
};

interface AnomalyRegistryViewProps {
  weekLabel: string;
  anomalies: AnomalyRecord[];
  allAnomalies?: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  filters: RegistryFilters;
  onChangeFilters: (next: RegistryFilters) => void;
  onToggleStatus: (id: string) => void;
  onDeleteRecord: (id: string) => void;
  onOpenNewModal: () => void;
  onOpenDetails?: (record: AnomalyRecord) => void;
  onOpenEvidence: (record: AnomalyRecord) => void;
  onExportCsv: () => void;
  onLocateOnSatellite?: (id: string) => void;
  canDelete?: boolean;
  canValidate?: boolean;
  onValidate?: (
    id: string,
    decision: 'valide' | 'rejete',
    comment?: string
  ) => void;
}

export const AnomalyRegistryView: React.FC<AnomalyRegistryViewProps> = ({
  weekLabel,
  anomalies,
  allAnomalies,
  socialPages,
  filters,
  onChangeFilters,
  onToggleStatus,
  onDeleteRecord,
  onOpenNewModal,
  onOpenDetails,
  onOpenEvidence,
  onExportCsv,
  onLocateOnSatellite,
  canDelete = false,
  canValidate = false,
  onValidate,
}) => {
  const { lang, t } = useI18n();
  const {
    groups,
    domains: taxonomyDomains,
    anomalyTypes,
    epics,
  } = useTaxonomy();
  const [page, setPage] = useState(1);
  const [viewMode, setViewMode] = useState<'table' | 'today'>('table');
  const [sortKey, setSortKey] = useState<'reported' | 'priority' | 'reference'>(
    'reported'
  );
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [filtersOpen, setFiltersOpen] = useState(true);
  const reduce = useReducedMotion();
  const { todayFr, todayIso, todayLabel } = useMemo(() => {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, '0');
    const fr = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
    const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    const label = now.toLocaleDateString(lang === 'ar' ? 'ar-DZ' : 'fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return { todayFr: fr, todayIso: iso, todayLabel: label };
  }, [lang]);
  const pageSize = 20;

  const isReportedToday = (item: AnomalyRecord): boolean => {
    if (item.reportedAt === todayFr) return true;
    const parsedReported = item.reportedAt ? parseFrDateToIso(item.reportedAt) : null;
    return parsedReported === todayIso;
  };

  const formatFeedTime = (item: AnomalyRecord): string => {
    const source = item.updatedAt;
    if (!source) return item.reportedAt || todayFr;
    const dt = new Date(source);
    if (Number.isNaN(dt.getTime())) return item.reportedAt || todayFr;
    return dt.toLocaleTimeString(lang === 'ar' ? 'ar-DZ' : 'fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const todaySourceAnomalies = useMemo(() => {
    const pool = allAnomalies ?? anomalies;
    return pool.filter((item) => isReportedToday(item));
  }, [allAnomalies, anomalies, todayFr, todayIso]);

  const activeSourceAnomalies =
    viewMode === 'today' ? todaySourceAnomalies : anomalies;

  const circMap = useMemo(
    () => new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c])),
    []
  );
  const typeMap = useMemo(
    () => new Map(anomalyTypes.map((t) => [t.id, t])),
    [anomalyTypes]
  );
  const groupMap = useMemo(
    () => new Map(groups.map((g) => [g.ordre, g])),
    [groups]
  );
  const domainMap = useMemo(
    () => new Map(taxonomyDomains.map((d) => [d.ordre, d])),
    [taxonomyDomains]
  );
  const socialPageMap = useMemo(
    () => new Map(socialPages.map((p) => [p.id, p])),
    [socialPages]
  );
  const communeArMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of CIRCONSCRIPTIONS) {
      for (const com of c.communeDetails) {
        map.set(com.nameFr, com.nameAr);
      }
    }
    return map;
  }, []);

  const selectedCircMeta =
    filters.circonscription === 'all'
      ? null
      : circMap.get(filters.circonscription) ?? null;

  const availableDomains = useMemo(() => {
    if (filters.groupe === 'all') return taxonomyDomains;
    return taxonomyDomains.filter((d) => d.groupeOrdre === filters.groupe);
  }, [filters.groupe, taxonomyDomains]);

  const normalizeSearchText = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const filtered = useMemo(() => {
    const tokens = normalizeSearchText(filters.search.trim())
      .split(/\s+/)
      .filter(Boolean);
    return activeSourceAnomalies.filter((item) => {
      const fallbackTax = getDefaultTaxonomyForMacro(item.type);
      const itemGroupe = item.groupeOrdre ?? fallbackTax.groupeOrdre;
      const itemDomaine = item.domaineOrdre ?? fallbackTax.domaineOrdre;
      const itemDomaineAr = item.domaineAr ?? fallbackTax.domaineAr;
      const itemSubTypeAr = item.subTypeAr ?? '';
      const isSocial = Boolean(item.sourcePageId || item.sourceUrl);
      const sourcePage = item.sourcePageId
        ? socialPageMap.get(item.sourcePageId)
        : undefined;

      if (filters.status !== 'all' && item.status !== filters.status) {
        return false;
      }
      if (
        filters.priority !== 'all' &&
        resolveAnomalyPriority(item) !== filters.priority
      ) {
        return false;
      }
      if (
        filters.circonscription !== 'all' &&
        item.circonscription !== filters.circonscription
      ) {
        return false;
      }
      if (filters.commune !== 'all' && item.commune !== filters.commune) {
        return false;
      }
      if (filters.groupe !== 'all' && itemGroupe !== filters.groupe) {
        return false;
      }
      if (filters.domaine !== 'all' && itemDomaine !== filters.domaine) {
        return false;
      }
      if (filters.type !== 'all' && item.type !== filters.type) {
        return false;
      }
      if (filters.epic !== 'all' && item.epic !== filters.epic) {
        return false;
      }
      if (filters.origin === 'social' && !isSocial) {
        return false;
      }
      if (filters.origin === 'direct' && isSocial) {
        return false;
      }
      if (
        filters.sourcePageId !== 'all' &&
        item.sourcePageId !== filters.sourcePageId
      ) {
        return false;
      }
      if (
        filters.validationStatus &&
        filters.validationStatus !== 'all' &&
        (item.validationStatus ?? 'na') !== filters.validationStatus
      ) {
        return false;
      }
      if (tokens.length > 0) {
        const tMeta = typeMap.get(item.type);
        const circMeta = circMap.get(item.circonscription);
        const gMeta = groupMap.get(itemGroupe);
        const communeAr = communeArMap.get(item.commune) ?? '';
        const epicDisplay = getEpicDisplayCode(item.epic);
        const searchableText = normalizeSearchText(
          [
            item.reference,
            item.notes,
            item.location,
            item.commune,
            communeAr,
            item.epic,
            epicDisplay,
            sourcePage?.name ?? '',
            sourcePage?.handle ?? '',
            circMeta?.label ?? '',
            circMeta?.labelAr ?? '',
            gMeta?.labelFr ?? '',
            gMeta?.labelAr ?? '',
            itemDomaineAr,
            itemSubTypeAr,
            tMeta?.labelFr ?? '',
            tMeta?.labelAr ?? '',
          ].join(' ')
        );
        if (!tokens.every((token) => searchableText.includes(token))) {
          return false;
        }
      }
      return true;
    });
  }, [activeSourceAnomalies, filters, circMap, typeMap, groupMap, communeArMap, socialPageMap]);

  const sortedFiltered = useMemo(() => {
    const priorityRank: Record<AnomalyPriority, number> = {
      critique: 3,
      haute: 2,
      normale: 1,
    };
    const copy = [...filtered];
    if (viewMode === 'today') {
      copy.sort((a, b) => {
        const aTs = Date.parse(a.updatedAt || '') || 0;
        const bTs = Date.parse(b.updatedAt || '') || 0;
        if (bTs !== aTs) return bTs - aTs;
        return b.reference.localeCompare(a.reference);
      });
      return copy;
    }
    copy.sort((a, b) => {
      if (sortKey === 'reported') {
        const aToday = a.reportedAt === todayFr;
        const bToday = b.reportedAt === todayFr;
        if (aToday !== bToday) return aToday ? -1 : 1;

        const aIso = parseFrDateToIso(a.reportedAt) ?? '';
        const bIso = parseFrDateToIso(b.reportedAt) ?? '';
        if (aIso !== bIso) {
          return sortDir === 'asc'
            ? aIso.localeCompare(bIso)
            : bIso.localeCompare(aIso);
        }
        return (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '');
      }

      let diff = 0;
      if (sortKey === 'priority') {
        diff =
          priorityRank[resolveAnomalyPriority(a)] -
          priorityRank[resolveAnomalyPriority(b)];
      } else {
        diff = a.reference.localeCompare(b.reference);
      }
      return sortDir === 'asc' ? diff : -diff;
    });
    return copy;
  }, [filtered, sortKey, sortDir, todayFr, viewMode]);

  const toggleSort = (key: typeof sortKey) => {
    if (sortKey === key) {
      setSortDir((dir) => (dir === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(sortedFiltered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginated = sortedFiltered.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  const treatedCount = filtered.filter((a) => a.status === 'treated').length;
  const inProgressCount = filtered.filter(
    (a) => a.status === 'in_progress'
  ).length;
  const untreatedCount = filtered.length - treatedCount;
  const treatedRate = filtered.length
    ? Math.round((treatedCount / filtered.length) * 100)
    : 0;

  const priorityCounts = useMemo(() => {
    const counts: Record<AnomalyPriority, number> = {
      critique: 0,
      haute: 0,
      normale: 0,
    };
    for (const item of filtered) {
      counts[resolveAnomalyPriority(item)]++;
    }
    return counts;
  }, [filtered]);

  const pendingValidationCount = useMemo(
    () =>
      anomalies.filter(
        (a) => a.status === 'treated' && a.validationStatus === 'en_attente'
      ).length,
    [anomalies]
  );

  const resetFilters = () => {
    setPage(1);
    onChangeFilters({
      search: '',
      status: 'all',
      priority: 'all',
      circonscription: 'all',
      commune: 'all',
      groupe: 'all',
      domaine: 'all',
      type: 'all',
      epic: 'all',
      origin: 'all',
      sourcePageId: 'all',
      validationStatus: 'all',
    });
  };

  const activeFilterCount = [
    filters.search,
    filters.status,
    filters.priority,
    filters.circonscription,
    filters.commune,
    filters.groupe === 'all' ? 'all' : String(filters.groupe),
    filters.domaine === 'all' ? 'all' : String(filters.domaine),
    filters.type,
    filters.epic,
    filters.origin,
    filters.sourcePageId,
    filters.validationStatus ?? 'all',
  ].filter((value) => value !== '' && value !== 'all').length;

  const hasActiveFilter =
    filters.search !== '' ||
    filters.status !== 'all' ||
    filters.priority !== 'all' ||
    filters.circonscription !== 'all' ||
    filters.commune !== 'all' ||
    filters.groupe !== 'all' ||
    filters.domaine !== 'all' ||
    filters.type !== 'all' ||
    filters.epic !== 'all' ||
    filters.origin !== 'all' ||
    filters.sourcePageId !== 'all' ||
    (filters.validationStatus ?? 'all') !== 'all';

  return (
    <div className="max-w-[1280px] mx-auto space-y-5 pb-10">
      {/* Interactive Operational KPIs (click to filter) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: viewMode === 'today' ? "Signalements du jour" : 'Signalements',
            value: filtered.length,
            hint: `${activeSourceAnomalies.length} au total · Tout afficher`,
            accent: 'from-primary-solid to-primary-bright',
            icon: Filter,
            active: filters.status === 'all' && filters.priority === 'all',
            onClick: () => {
              setPage(1);
              onChangeFilters({
                ...filters,
                status: 'all',
                priority: 'all',
                validationStatus: 'all',
              });
            },
          },
          {
            label: 'Taux de traitement',
            value: `${treatedRate}%`,
            hint: `${treatedCount} clôturé${treatedCount > 1 ? 's' : ''} · Filtrer traités`,
            accent: 'from-teal-700 to-emerald-600',
            icon: CheckCircle2,
            active: filters.status === 'treated',
            onClick: () => {
              setPage(1);
              onChangeFilters({
                ...filters,
                status: filters.status === 'treated' ? 'all' : 'treated',
              });
            },
          },
          {
            label: 'En intervention',
            value: inProgressCount,
            hint: 'Suivi terrain · Filtrer en cours',
            accent: 'from-amber-600 to-orange-500',
            icon: Clock,
            active: filters.status === 'in_progress',
            onClick: () => {
              setPage(1);
              onChangeFilters({
                ...filters,
                status:
                  filters.status === 'in_progress' ? 'all' : 'in_progress',
              });
            },
          },
          {
            label: 'Urgents',
            value: priorityCounts.critique,
            hint: 'Rouge · Filtrer critiques',
            accent: 'from-rose-800 to-red-600',
            icon: MapPin,
            active: filters.priority === 'critique',
            onClick: () => {
              setPage(1);
              onChangeFilters({
                ...filters,
                priority: filters.priority === 'critique' ? 'all' : 'critique',
              });
            },
          },
        ].map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className={`relative overflow-hidden rounded-[var(--radius-card)] border bg-surface p-3.5 text-start shadow-sm transition-all cursor-pointer hover:border-primary/45 ${
              kpi.active ? 'border-primary ring-2 ring-primary/15' : 'border-line'
            }`}
          >
            <div
              className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${kpi.accent}`}
            />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted truncate">
                  {kpi.label}
                </p>
                <p className="font-display text-2xl font-extrabold text-ink tabular-nums leading-tight mt-1">
                  {kpi.value}
                </p>
                <p className="text-[11px] text-muted truncate mt-0.5">{kpi.hint}</p>
              </div>
              <span className="p-2 rounded-[var(--radius-control)] bg-canvas-soft text-muted shrink-0">
                <kpi.icon className="w-4 h-4" />
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* Toolbar */}
      <div className="bg-surface border border-line rounded-[var(--radius-card)] p-4 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-6 w-1 rounded-full bg-gradient-to-b from-emerald-600 to-teal-700" />
              <h2 className="font-display text-lg font-bold text-ink">
                {viewMode === 'today'
                  ? `Fil d'actualité du jour · ${todayLabel}`
                  : `Registre opérationnel des anomalies · ${weekLabel}`}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted mt-0.5 tabular-nums">
              <span>
                {filtered.length} anomalie{filtered.length > 1 ? 's' : ''}{' '}
                affichée{filtered.length > 1 ? 's' : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald font-medium">
                {treatedCount} traitées
              </span>
              {inProgressCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-700 font-medium">
                    {inProgressCount} en cours
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="text-ruby font-medium">
                {untreatedCount} non traitées
              </span>
              <span aria-hidden="true" className="hidden sm:inline">
                |
              </span>
              {(['critique', 'haute', 'normale'] as const).map((prio) => {
                const visual = PRIORITY_VISUAL[prio];
                const active = filters.priority === prio;
                return (
                  <button
                    key={prio}
                    type="button"
                    onClick={() => {
                      setPage(1);
                      onChangeFilters({
                        ...filters,
                        priority: active ? 'all' : prio,
                      });
                    }}
                    title={`Filtrer : ${visual.label}`}
                    className={`inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                      active
                        ? 'bg-canvas-soft text-ink font-semibold'
                        : 'hover:bg-canvas-soft'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${visual.dotClass.split(' ')[0]}`}
                      aria-hidden="true"
                    />
                    <span>
                      {priorityCounts[prio]} {visual.label}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-1.5 w-48 max-w-full rounded-full bg-canvas-soft overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all"
                  style={{ width: `${treatedRate}%` }}
                />
              </div>
              <span className="text-[10px] font-medium text-muted tabular-nums">
                {treatedRate}% traitées
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Segmented switch: Registre vs Fil d'actualité du jour */}
            <div
              role="group"
              aria-label="Mode d'affichage du registre"
              className="inline-flex items-center rounded-[var(--radius-control)] border border-line bg-canvas-soft p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'table'}
                onClick={() => {
                  setViewMode('table');
                  setPage(1);
                }}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-surface text-ink shadow-xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <List className="h-3.5 w-3.5 shrink-0" />
                <span>Registre</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'today'}
                onClick={() => {
                  setViewMode('today');
                  setPage(1);
                }}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-[calc(var(--radius-control)-2px)] px-2.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'today'
                    ? 'bg-surface text-primary shadow-xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <Newspaper className="h-3.5 w-3.5 shrink-0" />
                <span>Fil du jour</span>
                <span className="font-mono-tabular text-[11px] font-bold text-primary">
                  ({todaySourceAnomalies.length})
                </span>
              </button>
            </div>

            {pendingValidationCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  onChangeFilters({
                    ...filters,
                    validationStatus:
                      filters.validationStatus === 'en_attente'
                        ? 'all'
                        : 'en_attente',
                  });
                }}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border px-3 text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                  filters.validationStatus === 'en_attente'
                    ? 'border-amber-600 bg-amber-600 text-white'
                    : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>À valider ({pendingValidationCount})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setFiltersOpen((open) => !open)}
              aria-expanded={filtersOpen}
              aria-label={filtersOpen ? 'Replier les filtres' : 'Déplier les filtres'}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} />
              Filtres
              {activeFilterCount > 0 && (
                <span className="font-mono-tabular inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white tabular-nums">
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${filtersOpen ? 'rotate-180' : ''}`}
                strokeWidth={1.75}
              />
            </button>
            <button
              type="button"
              onClick={onExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-ink bg-surface border border-line hover:bg-canvas-soft rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exporter CSV
            </button>
            <button
              type="button"
              onClick={onOpenNewModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-gradient-to-br from-primary-solid to-primary-solid-bright hover:brightness-110 rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Signaler une anomalie
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {filtersOpen && (
            <motion.div
              key="registry-filters"
              initial={reduce ? false : { height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              className="overflow-hidden"
            >
        {/* Row 1: Search + Status + Circonscription + Commune */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-line pt-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="w-4 h-4 text-muted absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => {
                setPage(1);
                onChangeFilters({ ...filters, search: e.target.value });
              }}
              aria-label="Rechercher par numéro de référence, description ou commune"
              placeholder="Rechercher par n° de référence, description ou commune..."
              className="w-full pl-9 pr-8 py-2 text-xs bg-canvas-soft border border-line rounded-[var(--radius-control)] focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
            />
            {filters.search !== '' && (
              <button
                type="button"
                onClick={() => {
                  setPage(1);
                  onChangeFilters({ ...filters, search: '' });
                }}
                aria-label="Effacer la recherche"
                className="absolute end-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted hover:text-ink hover:bg-line/70 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Segmented status */}
          <div className="inline-flex items-center gap-1 p-1 bg-canvas-soft rounded-[var(--radius-control)] shrink-0">
            {(
              [
                { id: 'all', label: 'Toutes' },
                { id: 'untreated', label: 'Non traité' },
                { id: 'in_progress', label: 'En cours' },
                { id: 'treated', label: 'Traité' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setPage(1);
                  onChangeFilters({ ...filters, status: tab.id });
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-[var(--radius-control)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filters.status === tab.id
                    ? 'bg-surface text-ink shadow-sm'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Circonscription */}
          <select
            value={filters.circonscription}
            onChange={(e) => {
              const nextCirc = e.target.value as 'all' | CirconscriptionId;
              const nextCircMeta =
                nextCirc === 'all' ? null : circMap.get(nextCirc) ?? null;
              const keepCommune =
                nextCirc === 'all' ||
                filters.commune === 'all' ||
                (nextCircMeta?.communes.includes(filters.commune) ?? false);
              setPage(1);
              onChangeFilters({
                ...filters,
                circonscription: nextCirc,
                commune: keepCommune ? filters.commune : 'all',
              });
            }}
            aria-label="Filtrer par circonscription"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">Toutes circonscriptions (14)</option>
            {CIRCONSCRIPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} — {c.labelAr}
              </option>
            ))}
          </select>

          {/* Commune (dynamique selon circonscription) */}
          <select
            value={filters.commune}
            onChange={(e) => {
              setPage(1);
              onChangeFilters({
                ...filters,
                commune: e.target.value,
              });
            }}
            aria-label="Filtrer par commune"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">
              {selectedCircMeta
                ? `Toutes communes (${selectedCircMeta.communeDetails.length})`
                : 'Toutes communes (57)'}
            </option>
            {selectedCircMeta
              ? selectedCircMeta.communeDetails.map((com) => (
                  <option key={com.nameFr} value={com.nameFr}>
                    {com.nameFr} — {com.nameAr}
                  </option>
                ))
              : CIRCONSCRIPTIONS.map((c) => (
                  <optgroup key={c.id} label={`${c.label} — ${c.labelAr}`}>
                    {c.communeDetails.map((com) => (
                      <option key={`${c.id}-${com.nameFr}`} value={com.nameFr}>
                        {com.nameFr} — {com.nameAr}
                      </option>
                    ))}
                  </optgroup>
                ))}
          </select>
        </div>

        {/* Row 2: Groupe + Domaine + Catégorie A4 + EPIC + Reset */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Groupe (9) */}
          <select
            value={filters.groupe === 'all' ? 'all' : String(filters.groupe)}
            onChange={(e) => {
              const nextGroup =
                e.target.value === 'all' ? 'all' : Number(e.target.value);
              const keepDomaine =
                nextGroup === 'all' ||
                filters.domaine === 'all' ||
                domainMap.get(filters.domaine)?.groupeOrdre === nextGroup;
              setPage(1);
              onChangeFilters({
                ...filters,
                groupe: nextGroup,
                domaine: keepDomaine ? filters.domaine : 'all',
              });
            }}
            aria-label="Filtrer par groupe"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">Tous groupes ({groups.length})</option>
            {groups.map((g) => (
              <option key={g.ordre} value={String(g.ordre)}>
                {g.ordre}. {g.labelFr} — {g.labelAr}
              </option>
            ))}
          </select>

          {/* Domaine (dynamique selon groupe, 70 domaines) */}
          <select
            value={filters.domaine === 'all' ? 'all' : String(filters.domaine)}
            onChange={(e) => {
              const nextDom =
                e.target.value === 'all' ? 'all' : Number(e.target.value);
              setPage(1);
              onChangeFilters({
                ...filters,
                domaine: nextDom,
              });
            }}
            aria-label="Filtrer par domaine"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">
              {filters.groupe === 'all'
                ? `Tous domaines (${taxonomyDomains.length})`
                : `Tous domaines du groupe (${availableDomains.length})`}
            </option>
            {availableDomains.map((d) => (
              <option key={d.ordre} value={String(d.ordre)}>
                {d.domaineAr}
              </option>
            ))}
          </select>

          {/* Macro Type (Synthèse A4) */}
          <select
            value={filters.type}
            onChange={(e) => {
              setPage(1);
              onChangeFilters({
                ...filters,
                type: e.target.value as 'all' | AnomalyTypeId,
              });
            }}
            aria-label="Filtrer par catégorie de synthèse"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">Toutes catégories A4</option>
            {anomalyTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.labelFr}
              </option>
            ))}
          </select>

          {/* EPIC */}
          <select
            value={filters.epic}
            onChange={(e) => {
              setPage(1);
              onChangeFilters({
                ...filters,
                epic: e.target.value as 'all' | EpicCode,
              });
            }}
            aria-label="Filtrer par EPIC"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">Tous les EPIC</option>
            {epics.map((ep) => (
              <option key={ep.code} value={ep.code}>
                {ep.displayCode} · {ep.label}
              </option>
            ))}
          </select>

          {/* Criticité / Priorité */}
          <select
            value={filters.priority}
            onChange={(e) => {
              setPage(1);
              onChangeFilters({
                ...filters,
                priority: e.target.value as 'all' | AnomalyPriority,
              });
            }}
            aria-label="Filtrer par criticité"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">Toutes criticités</option>
            <option value="critique">Urgent (Rouge)</option>
            <option value="haute">Modéré (Orange)</option>
            <option value="normale">Faible (Vert)</option>
          </select>

          {/* Origine (Réseaux sociaux / Direct) */}
          <select
            value={filters.origin}
            onChange={(e) => {
              setPage(1);
              onChangeFilters({
                ...filters,
                origin: e.target.value as 'all' | 'social' | 'direct',
              });
            }}
            aria-label="Filtrer par origine"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">Toutes origines</option>
            <option value="social">Réseaux sociaux</option>
            <option value="direct">Signalement direct</option>
          </select>

          {/* Page source */}
          <select
            value={filters.sourcePageId}
            onChange={(e) => {
              setPage(1);
              onChangeFilters({
                ...filters,
                sourcePageId: e.target.value,
              });
            }}
            aria-label="Filtrer par page réseau social"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25 max-w-[210px]"
          >
            <option value="all">Toutes pages ({socialPages.length})</option>
            {socialPages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({getSocialPlatformLabel(p.platform)})
              </option>
            ))}
          </select>

          {/* Statut de validation */}
          <select
            value={filters.validationStatus ?? 'all'}
            onChange={(e) => {
              setPage(1);
              onChangeFilters({
                ...filters,
                validationStatus: e.target.value as
                  | 'all'
                  | 'en_attente'
                  | 'valide'
                  | 'rejete',
              });
            }}
            aria-label="Filtrer par statut de validation"
            className="px-3 py-2 text-xs bg-surface border border-line rounded-[var(--radius-control)] focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
          >
            <option value="all">Toutes validations</option>
            <option value="en_attente">
              À valider ({pendingValidationCount})
            </option>
            <option value="valide">Validées</option>
            <option value="rejete">Rejetées</option>
          </select>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex min-h-9 items-center gap-1 px-2.5 text-xs font-medium text-muted hover:text-primary cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Réinitialiser
            </button>
          )}
        </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Data Grid or Daily News Feed */}
      <div className="bg-surface border border-line rounded-[var(--radius-card)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-3">
            <p className="text-sm font-medium text-ink">
              {viewMode === 'today'
                ? activeSourceAnomalies.length === 0
                  ? "Aucun signalement enregistré aujourd'hui pour le moment."
                  : "Aucun signalement d'aujourd'hui ne correspond aux filtres sélectionnés."
                : 'Aucune anomalie ne correspond aux critères sélectionnés.'}
            </p>
            <p className="text-xs text-muted">
              {viewMode === 'today' && activeSourceAnomalies.length === 0
                ? 'Les nouveaux signalements terrain ou réseaux sociaux apparaîtront ici en direct.'
                : "Modifiez votre recherche ou réinitialisez les filtres pour afficher l'ensemble."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-br from-primary-solid to-primary-solid-bright hover:brightness-110 rounded-[var(--radius-control)] transition-colors cursor-pointer"
                >
                  Réinitialiser les filtres
                </button>
              )}
              {viewMode === 'today' && (
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-ink bg-canvas-soft border border-line hover:bg-surface rounded-[var(--radius-control)] transition-colors cursor-pointer"
                >
                  Voir tout le registre
                </button>
              )}
            </div>
          </div>
        ) : viewMode === 'today' ? (
          <div className="divide-y divide-line">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-soft px-4 py-2.5 text-xs text-muted">
              <span className="font-semibold text-ink capitalize">
                {todayLabel}
              </span>
              <span className="font-mono-tabular">
                {filtered.length} signalement{filtered.length > 1 ? 's' : ''} · trié du plus récent au plus ancien
              </span>
            </div>

            {sortedFiltered.map((item) => {
              const prio = resolveAnomalyPriority(item);
              const prioMeta = PRIORITY_VISUAL[prio];
              const circMeta = circMap.get(item.circonscription);
              const fallbackTax = getDefaultTaxonomyForMacro(item.type);
              const domLabel =
                lang === 'ar'
                  ? item.domaineAr || fallbackTax.domaineAr
                  : domainMap.get(item.domaineOrdre ?? fallbackTax.domaineOrdre)
                      ?.labelFr ||
                    typeMap.get(item.type)?.labelFr ||
                    item.type;
              const sourcePage = item.sourcePageId
                ? socialPageMap.get(item.sourcePageId)
                : undefined;
              const isSocial = Boolean(item.sourcePageId || item.sourceUrl);
              const beforeThumb = item.photosAvant?.[0]?.url || item.photoBefore;
              const afterThumb = item.photosApres?.[0]?.url || item.photoAfter;
              const hasPhotos = Boolean(beforeThumb || afterThumb);
              const safeSocialUrl =
                item.sourceUrl && isSafeExternalUrl(item.sourceUrl)
                  ? item.sourceUrl
                  : null;
              const photoThumb = afterThumb || beforeThumb || null;

              return (
                <article
                  key={item.id}
                  className="p-4 hover:bg-canvas-soft/60 transition-colors"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {/* Top quiet metadata row */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className="font-mono-tabular font-bold text-primary">
                          {formatFeedTime(item)}
                        </span>
                        <span aria-hidden="true" className="text-muted">·</span>
                        <span className="font-mono-tabular font-semibold text-ink">
                          {item.reference}
                        </span>
                        <span aria-hidden="true" className="text-muted">·</span>
                        <span
                          className={`font-semibold ${
                            prio === 'critique'
                              ? 'text-ruby'
                              : prio === 'haute'
                                ? 'text-amber-700'
                                : 'text-emerald'
                          }`}
                        >
                          {prioMeta.label}
                        </span>
                        <span aria-hidden="true" className="text-muted">·</span>
                        <span
                          className={`font-semibold ${
                            item.status === 'treated'
                              ? 'text-emerald'
                              : item.status === 'in_progress'
                                ? 'text-amber-700'
                                : 'text-muted'
                          }`}
                        >
                          {item.status === 'treated'
                            ? 'Traitée'
                            : item.status === 'in_progress'
                              ? 'En cours'
                              : item.reportNature === 'interception'
                                ? 'À capter'
                                : 'Non traitée'}
                        </span>
                        {item.validationStatus === 'en_attente' && (
                          <>
                            <span aria-hidden="true" className="text-muted">·</span>
                            <span className="font-semibold text-amber-700">
                              À valider
                            </span>
                          </>
                        )}
                      </div>

                      {/* Title */}
                      <h3 className="font-display text-sm font-bold text-ink break-words">
                        {item.commune} · {item.location || 'Lieu non précisé'}
                      </h3>

                      {/* Context line */}
                      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted">
                        <span>
                          {lang === 'ar'
                            ? circMeta?.labelAr ?? item.circonscription
                            : circMeta?.label ?? item.circonscription}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-ink/80">
                          {getEpicDisplayCode(item.epic)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{domLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {isSocial
                            ? sourcePage
                              ? sourcePage.name
                              : 'Réseaux sociaux'
                            : 'Constat terrain'}
                        </span>
                      </p>

                      {item.notes && (
                        <p className="line-clamp-2 text-xs text-ink/80 leading-relaxed">
                          {item.notes}
                        </p>
                      )}

                      {item.status === 'treated' && item.treatedByName && (
                        <p className="text-[11px] text-emerald font-medium">
                          Traitée par {item.treatedByName}
                          {item.treatedByRole
                            ? ` (${formatTreatmentRole(item.treatedByRole, t)})`
                            : ''}
                          {item.resolvedAt
                            ? ` · ${formatTreatmentDateTime(item.resolvedAt)}`
                            : ''}
                        </p>
                      )}
                    </div>

                    {photoThumb && (
                      <button
                        type="button"
                        onClick={() => onOpenEvidence(item)}
                        className="shrink-0 overflow-hidden rounded-xl border border-line bg-canvas-soft hover:opacity-90 cursor-pointer"
                        aria-label={`Voir les photos de ${item.reference}`}
                      >
                        <AuthImg
                          src={photoThumb}
                          alt={item.reference}
                          className="h-20 w-28 object-cover"
                        />
                      </button>
                    )}
                  </div>

                  {/* Action row */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    {onOpenDetails && (
                      <button
                        type="button"
                        onClick={() => onOpenDetails(item)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Détails</span>
                      </button>
                    )}
                    {hasPhotos && (
                      <button
                        type="button"
                        onClick={() => onOpenEvidence(item)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        <span>Preuves</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onToggleStatus(item.id)}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border px-3 text-xs font-semibold cursor-pointer ${
                        item.status === 'treated'
                          ? 'border-line bg-surface text-muted hover:text-ink'
                          : 'border-emerald/35 bg-emerald/10 text-emerald hover:bg-emerald/15'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>
                        {item.status === 'treated'
                          ? 'Rouvrir'
                          : 'Marquer traitée'}
                      </span>
                    </button>
                    {safeSocialUrl && (
                      <a
                        href={safeSocialUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-semibold text-primary hover:bg-canvas-soft"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>Lien</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {onLocateOnSatellite && item.coordinates && (
                      <button
                        type="button"
                        onClick={() => onLocateOnSatellite(item.id)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
                      >
                        <Satellite className="h-3.5 w-3.5" />
                        <span>Carte</span>
                      </button>
                    )}
                    {canValidate &&
                      item.status === 'treated' &&
                      item.validationStatus === 'en_attente' &&
                      onValidate && (
                        <>
                          <button
                            type="button"
                            onClick={() => onValidate(item.id, 'valide')}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] bg-emerald px-3 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" />
                            <span>Valider</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onValidate(item.id, 'rejete')}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-ruby/35 bg-ruby/10 px-3 text-xs font-semibold text-ruby hover:bg-ruby/15 cursor-pointer"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Rejeter</span>
                          </button>
                        </>
                      )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDeleteRecord(item.id)}
                        aria-label={`Supprimer ${item.reference}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-control)] px-2.5 text-xs font-semibold text-muted hover:bg-ruby/10 hover:text-ruby cursor-pointer ms-auto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Supprimer</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <>
            <div className="overflow-auto max-h-[600px]">
              <table className="w-full border-collapse text-xs min-w-[1120px]">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-canvas-soft border-b border-line text-start text-[11px] font-semibold uppercase tracking-[0.04em] text-muted shadow-sm">
                    <th className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort('reference')}
                        className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                      >
                        Référence
                        {sortKey === 'reference' &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          ))}
                      </button>
                    </th>
                    <th className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort('priority')}
                        className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                      >
                        Criticité
                        {sortKey === 'priority' &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          ))}
                      </button>
                    </th>
                    <th className="py-2.5 px-4">Circonscription &amp; Localisation</th>
                    <th className="py-2.5 px-4">Domaine &amp; Type d&apos;anomalie</th>
                    <th className="py-2.5 px-4">Source &amp; Preuves</th>
                    <th className="py-2.5 px-4">EPIC</th>
                    <th className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => toggleSort('reported')}
                        className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                      >
                        Signalée le
                        {sortKey === 'reported' &&
                          (sortDir === 'asc' ? (
                            <ArrowUp className="w-3 h-3" />
                          ) : (
                            <ArrowDown className="w-3 h-3" />
                          ))}
                      </button>
                    </th>
                    <th className="py-2.5 px-4 text-right">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {paginated.map((item) => {
                    const tMeta = typeMap.get(item.type);
                    const fallbackTax = getDefaultTaxonomyForMacro(item.type);
                    const gMeta = groupMap.get(
                      item.groupeOrdre ?? fallbackTax.groupeOrdre
                    );
                    const domaineAr = item.domaineAr ?? fallbackTax.domaineAr;
                    const subTypeAr = item.subTypeAr ?? fallbackTax.subTypeAr;
                    const priority = resolveAnomalyPriority(item);
                    const priorityVisual = PRIORITY_VISUAL[priority];
                    const isTreated = item.status === 'treated';
                    const isInProgress = item.status === 'in_progress';
                    const sourcePage = item.sourcePageId
                      ? socialPageMap.get(item.sourcePageId)
                      : undefined;
                    const hasBefore = Boolean(
                      item.photosAvant?.[0]?.url || item.photoBefore
                    );
                    const hasAfter = Boolean(
                      item.photosApres?.[0]?.url || item.photoAfter
                    );
                    const beforeThumb =
                      item.photosAvant?.[0]?.url || item.photoBefore;
                    const afterThumb =
                      item.photosApres?.[0]?.url || item.photoAfter;
                    const openRowDetails = () =>
                      (onOpenDetails ?? onOpenEvidence)(item);

                    return (
                      <tr
                        key={item.id}
                        onClick={openRowDetails}
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openRowDetails();
                          }
                        }}
                        title="Cliquer pour voir tous les détails, localisation et photos Avant / Après"
                        className="odd:bg-surface even:bg-canvas-soft/40 hover:bg-primary/5 transition-colors cursor-pointer group"
                      >
                        <td className="py-2.5 px-4 font-mono-tabular font-semibold text-ink whitespace-nowrap">
                          <span
                            className="inline-flex items-center gap-2 group-hover:text-primary transition-colors"
                            title={`${priorityVisual.label} · Domaine : ${domaineAr}`}
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full shrink-0 ${priorityVisual.dotClass}`}
                              aria-label={`Pastille criticité ${priorityVisual.label}`}
                            />
                            {item.reference}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            title={`${priorityVisual.title} · Domaine : ${domaineAr}`}
                            className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                              priority === 'critique'
                                ? 'text-ruby'
                                : priority === 'haute'
                                  ? 'text-amber'
                                  : 'text-emerald'
                            }`}
                          >
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${priorityVisual.dotClass.split(' ')[0]}`}
                              aria-hidden="true"
                            />
                            {priorityVisual.label}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <div className="font-semibold text-ink flex items-center gap-1.5">
                            {item.coordinates && (
                              <MapPin
                                className="w-3.5 h-3.5 text-emerald shrink-0"
                                aria-label="Position géolocalisée"
                              />
                            )}
                            <span className="truncate max-w-[260px]">{item.location}</span>
                          </div>
                          <div className="text-[11px] text-muted">
                            {circMap.get(item.circonscription)?.label} ({item.commune}) ·{' '}
                            {item.notes}
                          </div>
                          {isTreated && item.treatedByName && (
                            <div className="mt-0.5 text-[11px] font-medium text-emerald">
                              {t('treatedBy')} : {item.treatedByName} ·{' '}
                              {formatTreatmentRole(item.treatedByRole, t)} ·{' '}
                              {formatTreatmentDateTime(
                                item.updatedAt,
                                lang === 'ar' ? 'ar-DZ' : 'fr-FR'
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${priorityVisual.dotClass.split(' ')[0]}`}
                              title={`Criticité du domaine : ${priorityVisual.label}`}
                              aria-hidden="true"
                            />
                            <div
                              dir="rtl"
                              style={{ textAlign: 'left' }}
                              className="font-arabic font-semibold text-ink"
                            >
                              {domaineAr}
                              {subTypeAr ? ` · ${subTypeAr}` : ''}
                            </div>
                          </div>
                          <div className="text-[11px] text-muted pl-4">
                            {gMeta?.labelFr ?? tMeta?.labelFr}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-2.5">
                            {(beforeThumb || afterThumb) && (
                              <div className="flex items-center -space-x-1.5 shrink-0">
                                {beforeThumb && (
                                  <AuthImg
                                    src={beforeThumb}
                                    alt={`Photo avant ${item.reference}`}
                                    loading="lazy"
                                    decoding="async"
                                    fallbackIconClassName="h-3.5 w-3.5 opacity-60"
                                    className="h-7 w-7 rounded-md object-cover ring-2 ring-surface"
                                  />
                                )}
                                {afterThumb && (
                                  <AuthImg
                                    src={afterThumb}
                                    alt={`Photo après ${item.reference}`}
                                    loading="lazy"
                                    decoding="async"
                                    fallbackIconClassName="h-3.5 w-3.5 opacity-60"
                                    className="h-7 w-7 rounded-md object-cover ring-2 ring-surface"
                                  />
                                )}
                              </div>
                            )}
                            <div className="space-y-0.5">
                              {sourcePage || (item.sourceUrl && isSafeExternalUrl(item.sourceUrl)) ? (
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <Share2 className="w-3 h-3 text-primary shrink-0" />
                                  <span className="font-medium text-ink max-w-[130px] truncate">
                                    {sourcePage?.name ?? 'Lien social'}
                                  </span>
                                  {item.sourceUrl && isSafeExternalUrl(item.sourceUrl) && (
                                    <a
                                      href={item.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      title="Ouvrir le lien du signalement"
                                      aria-label={`Ouvrir le lien du signalement ${item.reference}`}
                                      className="text-primary hover:text-primary-bright"
                                    >
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] text-muted">
                                  Direct terrain
                                </span>
                              )}
                              <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                                <span
                                  className={
                                    item.reportNature === 'interception'
                                      ? 'text-amber'
                                      : 'text-emerald'
                                  }
                                >
                                  {item.reportNature === 'interception'
                                    ? t('natureInterception')
                                    : t('natureSignalement')}
                                </span>
                                <span className="text-muted">·</span>
                                <span className={hasBefore ? 'text-ruby' : 'text-muted'}>
                                  Avant {hasBefore ? '✓' : '—'}
                                </span>
                                <span className="text-muted">·</span>
                                <span className={hasAfter ? 'text-emerald' : 'text-muted'}>
                                  Après {hasAfter ? '✓' : '—'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap">
                          <span
                            dir={item.epic === 'COMMUNES' ? 'rtl' : undefined}
                            className={`${
                              item.epic === 'COMMUNES'
                                ? 'font-arabic'
                                : 'font-mono-tabular'
                            } text-[11px] font-bold text-primary`}
                          >
                            {getEpicDisplayCode(item.epic)}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 font-mono-tabular text-muted whitespace-nowrap">
                          {item.reportedAt}
                          {item.reportedAt === todayFr && (
                            <span className="ml-1.5 text-[10px] font-bold text-emerald">
                              · {t('today')}
                            </span>
                          )}
                        </td>
                        <td
                          className="py-2.5 px-4 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={openRowDetails}
                              title="Ouvrir la fiche détaillée"
                              aria-label={`Détails ${item.reference}`}
                              className="p-1.5 rounded text-muted hover:text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenEvidence(item)}
                              title="Modifier preuves Avant / Après"
                              aria-label={`Photos Avant / Après ${item.reference}`}
                              className={`p-1.5 rounded transition-colors cursor-pointer ${
                                hasBefore || hasAfter
                                  ? 'text-emerald bg-emerald/10 hover:bg-emerald/15'
                                  : 'text-muted hover:text-primary hover:bg-primary/10'
                              }`}
                            >
                              <Camera className="w-3.5 h-3.5" />
                            </button>
                            {onLocateOnSatellite && (
                              <button
                                type="button"
                                onClick={() => onLocateOnSatellite(item.id)}
                                title="Voir sur la carte OpenStreetMap"
                                aria-label="Voir sur la carte OpenStreetMap"
                                className="p-1.5 text-muted hover:text-primary hover:bg-primary/10 rounded transition-colors cursor-pointer"
                              >
                                <Satellite className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onToggleStatus(item.id)}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-control)] text-[11px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                                isTreated
                                  ? 'bg-emerald/10 border-emerald/25 text-emerald hover:bg-emerald/15'
                                  : isInProgress
                                    ? 'bg-amber/10 border-amber/25 text-amber hover:bg-amber/15'
                                    : 'bg-ruby/10 border-ruby/25 text-ruby hover:bg-ruby/15'
                              }`}
                            >
                              {isTreated ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Traité
                                </>
                              ) : isInProgress ? (
                                <>
                                  <Clock className="w-3.5 h-3.5" />
                                  En cours
                                </>
                              ) : (
                                <>
                                  <Clock className="w-3.5 h-3.5" />
                                  Non traité
                                </>
                              )}
                            </button>
                            {item.validationStatus &&
                              item.validationStatus !== 'na' && (
                                <span
                                  title={item.validationComment || undefined}
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-bold ${
                                    item.validationStatus === 'valide'
                                      ? 'bg-emerald/10 text-emerald'
                                      : item.validationStatus === 'rejete'
                                        ? 'bg-ruby/10 text-ruby'
                                        : 'bg-amber/15 text-amber'
                                  }`}
                                >
                                  {item.validationStatus === 'valide' ? (
                                    <ShieldCheck className="w-3 h-3" />
                                  ) : item.validationStatus === 'rejete' ? (
                                    <XCircle className="w-3 h-3" />
                                  ) : (
                                    <Clock className="w-3 h-3" />
                                  )}
                                  {item.validationStatus === 'valide'
                                    ? 'Validé'
                                    : item.validationStatus === 'rejete'
                                      ? 'Rejeté'
                                      : 'À valider'}
                                </span>
                              )}
                            {canValidate &&
                              onValidate &&
                              isTreated &&
                              item.validationStatus === 'en_attente' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onValidate(item.id, 'valide', 'Conforme')
                                  }
                                  title="Valider immédiatement ce traitement"
                                  aria-label={`Valider ${item.reference}`}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-control)] bg-emerald text-white text-[11px] font-bold hover:brightness-110 cursor-pointer"
                                >
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>Valider</span>
                                </button>
                              )}
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => onDeleteRecord(item.id)}
                                title="Supprimer ce signalement"
                                aria-label="Supprimer ce signalement"
                                className="p-1.5 text-muted hover:text-ruby hover:bg-ruby/10 rounded transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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

            {/* Pagination */}
            <div className="px-4 py-3 border-t border-line bg-canvas-soft flex items-center justify-between text-xs text-muted">
              <span className="tabular-nums">
                Affichage {(safePage - 1) * pageSize + 1}–
                {Math.min(safePage * pageSize, filtered.length)} sur{' '}
                {filtered.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 bg-surface border border-line rounded-[var(--radius-control)] font-medium disabled:opacity-40 hover:bg-canvas-soft transition-colors cursor-pointer disabled:cursor-default"
                >
                  Précédent
                </button>
                <span className="px-2 font-mono-tabular">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="px-3 py-1.5 bg-surface border border-line rounded-[var(--radius-control)] font-medium disabled:opacity-40 hover:bg-canvas-soft transition-colors cursor-pointer disabled:cursor-default"
                >
                  Suivant
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
