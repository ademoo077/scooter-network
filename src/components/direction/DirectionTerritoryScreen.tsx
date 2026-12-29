import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Filter,
  MapPin,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useTaxonomy } from '../../context/TaxonomyContext';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import type {
  AnomalyRecord,
  CirconscriptionId,
} from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { isInterceptionModuleEnabled } from '../../utils/qualifyPolicy';
import {
  CONTENT_VISIBILITY_ITEM_STYLE,
  getDirectionInputClass,
  getDirectionStatusBucket,
  getDirectionSurfaceClass,
} from './directionHelpers';
import { DirectionAnomalyReadableRow } from './DirectionAnomalyReadableRow';

export interface DirectionCoverageEntry {
  circonscriptionId: CirconscriptionId;
  circonscriptionName: string;
  circonscriptionNameAr: string;
  commune: string;
  assignedScooters: {
    userId: number;
    username: string;
    fullName: string;
    isPrimary: boolean;
  }[];
}

export interface DirectionCoveragePayload {
  totalCommunes: number;
  coveredCommunes: number;
  uncoveredCount: number;
  coverage: DirectionCoverageEntry[];
}

interface DirectionTerritoryScreenProps {
  isDark: boolean;
  anomalies: AnomalyRecord[];
  coverage: DirectionCoveragePayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onSelectAnomaly?: (item: AnomalyRecord) => void;
}

type SortKey = 'rate' | 'volume' | 'open';

interface CommuneMetric {
  nameFr: string;
  nameAr: string;
  reported: number;
  treated: number;
  captured: number;
  untreated: number;
  criticalOpen: number;
  rate: number;
  scooters: DirectionCoverageEntry['assignedScooters'];
  coverageStatus: 'covered' | 'uncovered' | 'overcovered';
  items: AnomalyRecord[];
}

interface CaMetric {
  id: CirconscriptionId;
  labelFr: string;
  labelAr: string;
  reported: number;
  treated: number;
  captured: number;
  untreated: number;
  open: number;
  criticalOpen: number;
  rate: number;
  coveredCommunes: number;
  totalCommunes: number;
  communes: CommuneMetric[];
}

export const DirectionTerritoryScreen: React.FC<DirectionTerritoryScreenProps> =
  React.memo(function DirectionTerritoryScreen({
    isDark,
    anomalies,
    coverage,
    loading,
    error,
    onRetry,
    onSelectAnomaly,
  }) {
    const { t, lang, dir } = useI18n();
    const { settings } = useAuth();
    const showInterception = isInterceptionModuleEnabled(settings);
    const isAr = lang === 'ar';
    const { anomalyTypes, domains, epics } = useTaxonomy();

    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);
    const [filtersOpen, setFiltersOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [epicFilter, setEpicFilter] = useState<string>('');
  const [priorityFilter, setPriorityFilter] = useState<string>('');
  const [originFilter, setOriginFilter] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('rate');
  const [selectedCaId, setSelectedCaId] = useState<CirconscriptionId | null>(
    null
  );
  const [expandedCommune, setExpandedCommune] = useState<string | null>(null);
  const [showAllCommune, setShowAllCommune] = useState<string | null>(null);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (categoryFilter) count += 1;
    if (epicFilter) count += 1;
    if (priorityFilter) count += 1;
    if (originFilter) count += 1;
    return count;
  }, [categoryFilter, epicFilter, priorityFilter, originFilter]);

  const resetFilters = () => {
    setCategoryFilter('');
    setEpicFilter('');
    setPriorityFilter('');
    setOriginFilter('');
    setSearchQuery('');
  };

  // Build available category & EPIC options from real taxonomy + loaded data
  const categoryOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const tp of anomalyTypes) {
      map.set(tp.id, {
        id: tp.id,
        label: isAr ? tp.labelAr || tp.labelFr : tp.labelFr,
      });
    }
    for (const a of anomalies) {
      if (a.type && !map.has(a.type)) {
        map.set(a.type, { id: a.type, label: a.type });
      }
    }
    return Array.from(map.values());
  }, [anomalyTypes, anomalies, isAr]);

  const epicOptions = useMemo(() => {
    const set = new Set<string>();
    for (const e of epics) set.add(e.code);
    for (const a of anomalies) {
      if (a.epic) set.add(a.epic);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [epics, anomalies]);

  const filteredAnomalies = useMemo(() => {
    return anomalies.filter((a) => {
      if (categoryFilter && a.type !== categoryFilter) return false;
      if (epicFilter && a.epic !== epicFilter) return false;
      if (priorityFilter && (a.priority || 'normale') !== priorityFilter) {
        return false;
      }
      if (originFilter && (a.origin || 'terrain') !== originFilter) {
        return false;
      }
      return true;
    });
  }, [
    anomalies,
    categoryFilter,
    epicFilter,
    priorityFilter,
    originFilter,
  ]);

  const coverageMap = useMemo(() => {
    const map = new Map<string, DirectionCoverageEntry['assignedScooters']>();
    if (!coverage) return map;
    for (const entry of coverage.coverage) {
      map.set(
        `${entry.circonscriptionId}::${entry.commune}`,
        entry.assignedScooters
      );
    }
    return map;
  }, [coverage]);

  const rankedCas = useMemo<CaMetric[]>(() => {
    const byCommune = new Map<string, AnomalyRecord[]>();
    for (const a of filteredAnomalies) {
      const key = `${a.circonscription}::${a.commune}`;
      const list = byCommune.get(key) ?? [];
      list.push(a);
      byCommune.set(key, list);
    }

    const metrics: CaMetric[] = CIRCONSCRIPTIONS.map((ca) => {
      let caReported = 0;
      let caTreated = 0;
      let caCaptured = 0;
      let caUntreated = 0;
      let caCriticalOpen = 0;
      let coveredCommunes = 0;

      const communes: CommuneMetric[] = ca.communeDetails.map((com) => {
        const key = `${ca.id}::${com.nameFr}`;
        const items = (byCommune.get(key) ?? []).sort((x, y) => {
          const xIso = parseFrDateToIso(x.reportedAt) ?? '';
          const yIso = parseFrDateToIso(y.reportedAt) ?? '';
          return yIso.localeCompare(xIso);
        });
        let treated = 0;
        let captured = 0;
        let untreated = 0;
        let criticalOpen = 0;

        for (const it of items) {
          const bucket = getDirectionStatusBucket(it);
          if (bucket === 'treated') treated += 1;
          else if (bucket === 'captured') captured += 1;
          else untreated += 1;

          if (it.priority === 'critique' && it.status !== 'treated') {
            criticalOpen += 1;
          }
        }

        const reported = items.length;
        const rate = reported > 0 ? (treated / reported) * 100 : 0;
        const scooters = coverageMap.get(key) ?? [];
        const coverageStatus =
          scooters.length === 0
            ? 'uncovered'
            : scooters.length > 1
              ? 'overcovered'
              : 'covered';

        if (scooters.length > 0) coveredCommunes += 1;

        caReported += reported;
        caTreated += treated;
        caCaptured += captured;
        caUntreated += untreated;
        caCriticalOpen += criticalOpen;

        return {
          nameFr: com.nameFr,
          nameAr: com.nameAr,
          reported,
          treated,
          captured,
          untreated,
          criticalOpen,
          rate,
          scooters,
          coverageStatus,
          items,
        };
      });

      const caOpen = caCaptured + caUntreated;
      const caRate = caReported > 0 ? (caTreated / caReported) * 100 : 0;

      communes.sort((a, b) => {
        if (b.reported !== a.reported) return b.reported - a.reported;
        return (isAr ? a.nameAr : a.nameFr).localeCompare(
          isAr ? b.nameAr : b.nameFr
        );
      });

      return {
        id: ca.id,
        labelFr: ca.label,
        labelAr: ca.labelAr,
        reported: caReported,
        treated: caTreated,
        captured: caCaptured,
        untreated: caUntreated,
        open: caOpen,
        criticalOpen: caCriticalOpen,
        rate: caRate,
        coveredCommunes,
        totalCommunes: communes.length,
        communes,
      };
    });

    const q = deferredSearch.trim().toLowerCase();
    const searched = q
      ? metrics.filter((ca) => {
          const caMatch =
            ca.labelFr.toLowerCase().includes(q) ||
            ca.labelAr.toLowerCase().includes(q);
          const comMatch = ca.communes.some(
            (c) =>
              c.nameFr.toLowerCase().includes(q) ||
              c.nameAr.toLowerCase().includes(q)
          );
          return caMatch || comMatch;
        })
      : metrics;

    return [...searched].sort((a, b) => {
      if (sortBy === 'volume') {
        if (b.reported !== a.reported) return b.reported - a.reported;
        return b.rate - a.rate;
      }
      if (sortBy === 'open') {
        if (b.open !== a.open) return b.open - a.open;
        return b.criticalOpen - a.criticalOpen;
      }
      // Sort by rate: CAs with real dossiers ranked before 0-dossier CAs
      if (a.reported > 0 && b.reported === 0) return -1;
      if (b.reported > 0 && a.reported === 0) return 1;
      if (b.rate !== a.rate) return b.rate - a.rate;
      return b.reported - a.reported;
    });
  }, [filteredAnomalies, coverageMap, deferredSearch, sortBy, isAr]);

  const activeCa = useMemo(() => {
    if (!selectedCaId) return null;
    return rankedCas.find((c) => c.id === selectedCaId) ?? null;
  }, [rankedCas, selectedCaId]);

  const desktopFallbackCa = activeCa ?? rankedCas[0] ?? null;

  const cardClass = getDirectionSurfaceClass(isDark);
  const inputClass = getDirectionInputClass(isDark);
  const primaryText = isDark ? 'text-white' : 'text-slate-950';
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
  const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
  const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

  const getRateBarColor = (rate: number, reported: number) => {
    if (reported === 0) return isDark ? 'bg-slate-700' : 'bg-slate-200';
    if (rate >= 75) return isDark ? 'bg-emerald-400' : 'bg-emerald-600';
    if (rate >= 45) return isDark ? 'bg-amber-400' : 'bg-amber-500';
    return isDark ? 'bg-red-400' : 'bg-red-600';
  };

  const getRateTextColor = (rate: number, reported: number) => {
    if (reported === 0) return subtleText;
    if (rate >= 75) return isDark ? 'text-emerald-300' : 'text-emerald-700';
    if (rate >= 45) return isDark ? 'text-amber-300' : 'text-amber-700';
    return isDark ? 'text-red-300' : 'text-red-700';
  };

  const openLinkLabel = isAr ? 'عرض التفاصيل' : 'Voir le dossier';
  const sourceLinkLabel = isAr ? 'المصدر' : 'Lien source';

  if (loading && anomalies.length === 0) {
    return (
      <div className="space-y-4" aria-busy="true">
        <div
          className={`h-16 animate-pulse motion-reduce:animate-none ${cardClass}`}
        />
        <div className="space-y-3">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className={`h-20 animate-pulse motion-reduce:animate-none ${cardClass}`}
            />
          ))}
        </div>
      </div>
    );
  }

  if (error && anomalies.length === 0) {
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
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[#0b3a8f] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#092f75] cursor-pointer"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('directionRetry')}
        </button>
      </div>
    );
  }

  const renderCaDetail = (ca: CaMetric) => (
    <section className={`${cardClass} overflow-hidden`}>
      <div className={`border-b p-4 sm:p-5 space-y-3 ${dividerClass}`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <button
              type="button"
              onClick={() => {
                setSelectedCaId(null);
                setExpandedCommune(null);
              }}
              className={`inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold lg:hidden cursor-pointer ${
                isDark
                  ? 'text-[#7aa7ff] hover:text-white'
                  : 'text-[#0b3a8f] hover:text-slate-950'
              }`}
            >
              <ArrowLeft
                className={`h-4 w-4 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
              {t('directionTerritoryBackToList')}
            </button>
            <h3 className={`text-lg font-bold tracking-tight ${primaryText}`}>
              {isAr ? ca.labelAr : ca.labelFr}
            </h3>
            <p className={`text-xs ${subtleText}`}>
              {ca.communes.length} {t('directionTerritoryCommunes').toLowerCase()}
              {' · '}
              {coverage
                ? `${ca.coveredCommunes}/${ca.totalCommunes} ${t('directionTerritoryCoverageRatio')}`
                : t('directionTerritoryNoCoverageData')}
            </p>
          </div>
          <div className="text-end shrink-0">
            <div
              className={`text-2xl font-bold tabular-nums leading-none ${getRateTextColor(
                ca.rate,
                ca.reported
              )}`}
            >
              {ca.reported > 0 ? `${Math.round(ca.rate)}%` : '—'}
            </div>
            <div className={`mt-1 text-[11px] tabular-nums ${subtleText}`}>
              {ca.treated}/{ca.reported}
            </div>
          </div>
        </div>

        <div className={`grid gap-3 pt-1 ${showInterception ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'}`}>
          <div>
            <div className={`text-[11px] ${subtleText}`}>
              {t('directionKpiReported')}
            </div>
            <div className={`text-lg font-bold tabular-nums ${primaryText}`}>
              {ca.reported}
            </div>
          </div>
          <div>
            <div className={`text-[11px] ${isDark ? 'text-rose-300' : 'text-red-700'}`}>
              {t('directionKpiUntreated')}
            </div>
            <div className={`text-lg font-bold tabular-nums ${isDark ? 'text-rose-300' : 'text-red-700'}`}>
              {ca.untreated}
            </div>
          </div>
          <div>
            <div className={`text-[11px] ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
              {t('directionKpiTreated')}
            </div>
            <div className={`text-lg font-bold tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
              {ca.treated}
            </div>
          </div>
          {showInterception ? (
            <div>
              <div className={`text-[11px] ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                {t('directionKpiCaptured')}
              </div>
              <div className={`text-lg font-bold tabular-nums ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                {ca.captured}
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <ul className={`divide-y ${dividerClass}`}>
        {ca.communes.map((com) => {
          const isOpen = expandedCommune === com.nameFr;
          const covColor =
            com.coverageStatus === 'uncovered'
              ? isDark
                ? 'text-red-300'
                : 'text-red-700'
              : com.coverageStatus === 'overcovered'
                ? isDark
                  ? 'text-amber-300'
                  : 'text-amber-700'
                : isDark
                  ? 'text-emerald-300'
                  : 'text-emerald-700';

          const covLabel =
            com.coverageStatus === 'uncovered'
              ? t('directionTerritoryUncovered')
              : com.coverageStatus === 'overcovered'
                ? t('directionTerritoryOvercovered')
                : t('directionTerritoryCovered');

          return (
            <li key={com.nameFr}>
              <button
                type="button"
                onClick={() =>
                  setExpandedCommune(isOpen ? null : com.nameFr)
                }
                aria-expanded={isOpen}
                className={`flex min-h-[60px] w-full items-center justify-between gap-3 px-4 py-3 text-start transition-colors motion-reduce:transition-none sm:px-5 cursor-pointer ${
                  isDark ? 'hover:bg-white/5' : 'hover:bg-slate-50'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={`text-sm font-semibold ${primaryText}`}>
                      {isAr ? com.nameAr : com.nameFr}
                    </span>
                    {coverage ? (
                      <span className={`text-[11px] font-medium ${covColor}`}>
                        · {covLabel}
                      </span>
                    ) : null}
                  </div>
                  <div className={`text-[11px] ${subtleText}`}>
                    <span className="tabular-nums">
                      {com.treated}/{com.reported} {t('directionKpiTreated').toLowerCase()}
                    </span>
                    {com.criticalOpen > 0 ? (
                      <span className={isDark ? 'text-red-300' : 'text-red-700'}>
                        {' · '}
                        {com.criticalOpen} {t('directionPriorityCritique').toLowerCase()}
                      </span>
                    ) : null}
                    {com.scooters.length > 0 ? (
                      <span>
                        {' · '}
                        {com.scooters.map((s) => s.fullName).join(', ')}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`text-sm font-bold tabular-nums ${getRateTextColor(
                      com.rate,
                      com.reported
                    )}`}
                  >
                    {com.reported > 0 ? `${Math.round(com.rate)}%` : '—'}
                  </span>
                  {isOpen ? (
                    <ChevronUp
                      className={`h-4 w-4 ${subtleText}`}
                      aria-hidden="true"
                    />
                  ) : (
                    <ChevronDown
                      className={`h-4 w-4 ${subtleText}`}
                      aria-hidden="true"
                    />
                  )}
                </div>
              </button>

              {isOpen ? (
                <div
                  className={`border-t px-4 py-3 sm:px-5 ${dividerClass} ${
                    isDark ? 'bg-[#07111f]/45' : 'bg-slate-50/80'
                  }`}
                >
                  {com.items.length === 0 ? (
                    <p className={`py-2 text-xs ${subtleText}`}>
                      {t('directionTerritoryNoAnomaliesCommune')}
                    </p>
                  ) : (
                    <>
                      <ul className={`divide-y ${dividerClass}`}>
                        {(showAllCommune === com.nameFr
                          ? com.items
                          : com.items.slice(0, 20)
                        ).map((item) => (
                          <li key={item.id} className="py-1 first:pt-0 last:pb-0">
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
                              showCommune={false}
                              showDate
                              onSelect={onSelectAnomaly}
                            />
                          </li>
                        ))}
                      </ul>
                      {com.items.length > 20 ? (
                        <button
                          type="button"
                          onClick={() =>
                            setShowAllCommune((prev) =>
                              prev === com.nameFr ? null : com.nameFr
                            )
                          }
                          className={`mt-2 inline-flex min-h-[36px] w-full items-center justify-center rounded-lg border text-xs font-semibold cursor-pointer ${
                            isDark
                              ? 'border-white/10 bg-white/[0.04] text-[#7aa7ff] hover:bg-white/[0.08]'
                              : 'border-slate-200 bg-white text-[#0b3a8f] hover:bg-slate-50'
                          }`}
                        >
                          {showAllCommune === com.nameFr
                            ? isAr
                              ? 'إظهار أقل'
                              : 'Réduire la liste'
                            : isAr
                              ? `عرض الكل (${com.items.length})`
                              : `Voir tout (${com.items.length})`}
                        </button>
                      ) : null}
                    </>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className={`text-lg font-bold tracking-tight ${primaryText}`}>
            {t('directionNavTerritory')}
          </h2>
          <p className={`text-xs ${subtleText}`}>
            {t('directionTerritorySubtitle')}
            {' · '}
            <span className="tabular-nums">
              {filteredAnomalies.length} {isAr ? 'بلاغ' : 'signalements'}
            </span>
          </p>
        </div>
        {coverage ? (
          <div className={`inline-flex whitespace-nowrap shrink-0 items-center gap-1.5 text-xs font-medium ${mutedText}`}>
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              {coverage.coveredCommunes}/{coverage.totalCommunes}{' '}
              {t('directionTerritoryCoverageRatio')}
            </span>
          </div>
        ) : null}
      </div>

      {/* Search + Filter Toggle + Sort */}
      <div className="space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 start-3 ${subtleText}`}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('directionTerritorySearch')}
              aria-label={t('directionTerritorySearch')}
              className={`${inputClass} ps-9`}
            />
          </div>
          <button
            type="button"
            onClick={() => setFiltersOpen((prev) => !prev)}
            aria-expanded={filtersOpen}
            className={`inline-flex min-h-[44px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
              filtersOpen || activeFilterCount > 0
                ? 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                : isDark
                  ? 'border-white/15 bg-[#0d1c31]/80 text-slate-200 hover:bg-white/10'
                  : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
            }`}
          >
            <Filter className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t('directionTerritoryFilters')}</span>
            {activeFilterCount > 0 ? (
              <span className="tabular-nums">({activeFilterCount})</span>
            ) : null}
          </button>
        </div>

        {/* Collapsible Filters Panel */}
        {filtersOpen ? (
          <div className={`${cardClass} p-4 space-y-3`}>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">

              <label className="space-y-1">
                <span className={`text-[11px] font-medium ${mutedText}`}>
                  {t('directionTerritoryCategory')}
                </span>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className={inputClass}
                >
                  <option value="">{t('directionTerritoryAll')}</option>
                  {categoryOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className={`text-[11px] font-medium ${mutedText}`}>
                  {t('directionTerritoryEpic')}
                </span>
                <select
                  value={epicFilter}
                  onChange={(e) => setEpicFilter(e.target.value)}
                  className={inputClass}
                >
                  <option value="">{t('directionTerritoryAll')}</option>
                  {epicOptions.map((ep) => (
                    <option key={ep} value={ep}>
                      {ep}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className={`text-[11px] font-medium ${mutedText}`}>
                  {t('directionTerritoryPriority')}
                </span>
                <select
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value)}
                  className={inputClass}
                >
                  <option value="">{t('directionTerritoryAll')}</option>
                  <option value="critique">{t('directionPriorityCritique')}</option>
                  <option value="haute">{t('directionPriorityHaute')}</option>
                  <option value="normale">{t('directionPriorityNormale')}</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className={`text-[11px] font-medium ${mutedText}`}>
                  {t('directionTerritoryOrigin')}
                </span>
                <select
                  value={originFilter}
                  onChange={(e) => setOriginFilter(e.target.value)}
                  className={inputClass}
                >
                  <option value="">{t('directionTerritoryAll')}</option>
                  <option value="terrain">
                    {t('directionTerritoryOriginTerrain')}
                  </option>
                  <option value="reseaux_sociaux">
                    {t('directionTerritoryOriginSocial')}
                  </option>
                </select>
              </label>
            </div>

            {activeFilterCount > 0 || searchQuery ? (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={resetFilters}
                  className={`inline-flex min-h-[44px] whitespace-nowrap items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                    isDark
                      ? 'text-[#7aa7ff] hover:text-white'
                      : 'text-[#0b3a8f] hover:text-slate-950'
                  }`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('directionTerritoryResetFilters')}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Sort segmented control */}
        <div
          className={`no-scrollbar inline-flex min-w-0 max-w-full overflow-x-auto rounded-xl border p-1 ${
            isDark
              ? 'border-white/10 bg-[#09182b]'
              : 'border-slate-200 bg-white'
          }`}
          role="group"
          aria-label="Tri"
        >
          {(
            [
              { id: 'rate', label: t('directionTerritorySortRate') },
              { id: 'volume', label: t('directionTerritorySortVolume') },
              { id: 'open', label: t('directionTerritorySortOpen') },
            ] as const
          ).map((opt) => {
            const active = sortBy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                aria-pressed={active}
                className={`min-h-[36px] whitespace-nowrap shrink-0 rounded-lg px-3.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                  active
                    ? 'bg-[#0b3a8f] text-white'
                    : isDark
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Master / Detail Layout */}
      {rankedCas.length === 0 ? (
        <div className={`${cardClass} p-8 text-center space-y-3`}>
          <p className={`text-sm ${mutedText}`}>
            {t('directionTerritoryNoMatches')}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0b3a8f] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            {t('directionTerritoryResetFilters')}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          {/* 14 CA Ranked List */}
          <section
            className={`${cardClass} overflow-hidden lg:col-span-5 ${
              activeCa ? 'hidden lg:block' : 'block'
            }`}
            aria-label={t('directionTerritorySubtitle')}
          >
            <ul className={`divide-y ${dividerClass}`}>
              {rankedCas.map((ca, idx) => {
                const isSelected = (selectedCaId ?? desktopFallbackCa?.id) === ca.id;
                const barWidth =
                  ca.reported > 0 ? Math.max(4, Math.round(ca.rate)) : 0;

                return (
                  <li key={ca.id} style={CONTENT_VISIBILITY_ITEM_STYLE}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCaId(ca.id);
                        setExpandedCommune(null);
                      }}
                      className={`flex min-h-[68px] w-full items-center gap-3 px-4 py-3 text-start transition-colors motion-reduce:transition-none cursor-pointer ${
                        isSelected
                          ? isDark
                            ? 'bg-[#0b3a8f]/28 lg:ring-1 lg:ring-inset lg:ring-[#7aa7ff]/35'
                            : 'bg-[#0b3a8f]/[0.07] lg:ring-1 lg:ring-inset lg:ring-[#0b3a8f]/20'
                          : isDark
                            ? 'hover:bg-white/[0.05]'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`w-6 shrink-0 text-center text-xs font-bold tabular-nums ${
                          idx < 3 && ca.reported > 0
                            ? isDark
                              ? 'text-[#7aa7ff]'
                              : 'text-[#0b3a8f]'
                            : subtleText
                        }`}
                      >
                        {idx + 1}
                      </span>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`truncate text-sm font-semibold ${primaryText}`}>
                            {isAr ? ca.labelAr : ca.labelFr}
                          </span>
                          <span
                            className={`shrink-0 text-sm font-bold tabular-nums ${getRateTextColor(
                              ca.rate,
                              ca.reported
                            )}`}
                          >
                            {ca.reported > 0 ? `${Math.round(ca.rate)}%` : '—'}
                          </span>
                        </div>

                        <div
                          className={`h-1.5 w-full overflow-hidden rounded-full ${
                            isDark ? 'bg-white/10' : 'bg-slate-200'
                          }`}
                        >
                          <div
                            style={{ width: `${barWidth}%` }}
                            className={`h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none ${getRateBarColor(
                              ca.rate,
                              ca.reported
                            )}`}
                          />
                        </div>

                        <div className={`flex flex-wrap items-center gap-x-2 text-[11px] tabular-nums ${subtleText}`}>
                          <span>
                            {ca.treated}/{ca.reported}{' '}
                            {t('directionKpiTreated').toLowerCase()}
                          </span>
                          <span>·</span>
                          <span>
                            {ca.open} {t('directionTerritoryOpenCount')}
                          </span>
                          {coverage ? (
                            <>
                              <span>·</span>
                              <span>
                                {ca.coveredCommunes}/{ca.totalCommunes}{' '}
                                {isAr ? 'مغطاة' : 'couv.'}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <ChevronRight
                        className={`h-4 w-4 shrink-0 ${subtleText} ${
                          dir === 'rtl' ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Commune Detail Panel */}
          <div
            className={`lg:col-span-7 ${
              activeCa ? 'block' : 'hidden lg:block'
            }`}
          >
            {desktopFallbackCa ? (
              renderCaDetail(desktopFallbackCa)
            ) : (
              <div
                className={`${cardClass} flex min-h-[260px] flex-col items-center justify-center p-8 text-center space-y-2`}
              >
                <MapPin className={`h-7 w-7 ${subtleText}`} aria-hidden="true" />
                <p className={`max-w-xs text-sm ${mutedText}`}>
                  {t('directionTerritorySelectCa')}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
