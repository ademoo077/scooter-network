import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Rows3,
  Rows4,
  RotateCcw,
  Search,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { isInAlgiers } from '../../utils/osm';
import type {
  AnomalyDomainMeta,
  AnomalyRecord,
  CirconscriptionId,
  EpicMeta,
  SocialPageRecord,
} from '../../types/anomaly';
import {
  formatAnomalyAge,
  formatShortDate,
  formatSocialPlatformLabel,
  getInterceptSelectClass,
  getInterceptSurfaceClass,
  getInterceptionVisualState,
  INTERCEPT_CARD_CONTENT_VISIBILITY,
  INTERCEPTION_STATE_META,
  INTERCEPTION_STATE_ORDER,
  parseAnomalyTimestampMs,
  type InterceptionStateKey,
} from './stateStyles';

export type RegistryStateFilter = 'all' | InterceptionStateKey;
type SortKey = 'date_desc' | 'date_asc' | 'age_desc' | 'state' | 'commune' | 'ref';

interface InterceptionRegistryViewProps {
  anomalies: AnomalyRecord[];
  domains: AnomalyDomainMeta[];
  epics: EpicMeta[];
  socialPages: SocialPageRecord[];
  currentUserId: number;
  darkMode: boolean;
  isAr: boolean;
  loading: boolean;
  initialStateFilter?: RegistryStateFilter;
  initialPageIdFilter?: string;
  initialUnlocatedOnly?: boolean;
  onSelectAnomaly: (anomaly: AnomalyRecord) => void;
}

const PAGE_SIZE = 20;

export const InterceptionRegistryView: React.FC<
  InterceptionRegistryViewProps
> = React.memo(({
  anomalies,
  domains,
  epics,
  socialPages,
  currentUserId,
  darkMode,
  isAr,
  loading,
  initialStateFilter = 'all',
  initialPageIdFilter = '',
  initialUnlocatedOnly = false,
  onSelectAnomaly,
}) => {
  const [stateFilter, setStateFilter] =
    useState<RegistryStateFilter>(initialStateFilter);
  const [search, setSearch] = useState('');
  const [circFilter, setCircFilter] = useState<'all' | CirconscriptionId>('all');
  const [epicFilter, setEpicFilter] = useState<'all' | string>('all');
  const [sourceFilter, setSourceFilter] = useState<
    'all' | 'reseaux_sociaux' | 'terrain'
  >('all');
  const [pageIdFilter, setPageIdFilter] = useState(initialPageIdFilter);
  const [mineOnly, setMineOnly] = useState(false);
  const [unlocatedOnly, setUnlocatedOnly] = useState(initialUnlocatedOnly);
  const [sortBy, setSortBy] = useState<SortKey>('date_desc');
  const [density, setDensity] = useState<'comfortable' | 'compact'>(
    'comfortable'
  );
  const [page, setPage] = useState(1);

  React.useEffect(() => {
    setStateFilter(initialStateFilter);
    setPage(1);
  }, [initialStateFilter]);

  React.useEffect(() => {
    setPageIdFilter(initialPageIdFilter);
    setPage(1);
  }, [initialPageIdFilter]);

  React.useEffect(() => {
    setUnlocatedOnly(initialUnlocatedOnly);
    setPage(1);
  }, [initialUnlocatedOnly]);

  const circMap = useMemo(
    () => new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c])),
    []
  );
  const domainMap = useMemo(
    () => new Map(domains.map((d) => [d.ordre, d])),
    [domains]
  );
  const pageMap = useMemo(
    () => new Map(socialPages.map((p) => [p.id, p])),
    [socialPages]
  );

  // Base set matching everything EXCEPT stateFilter (so state counters remain clickable & accurate)
  const preStateList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return anomalies.filter((a) => {
      if (circFilter !== 'all' && a.circonscription !== circFilter) return false;
      if (epicFilter !== 'all' && a.epic !== epicFilter) return false;
      if (sourceFilter !== 'all' && a.origin !== sourceFilter) return false;
      if (pageIdFilter && a.sourcePageId !== pageIdFilter) return false;
      if (mineOnly && a.createdBy !== currentUserId) return false;
      if (unlocatedOnly && a.coordinates && isInAlgiers(a.coordinates)) return false;
      if (q) {
        const dMeta = a.domaineOrdre ? domainMap.get(a.domaineOrdre) : undefined;
        const pMeta = a.sourcePageId ? pageMap.get(a.sourcePageId) : undefined;
        const hay = [
          a.reference,
          a.commune,
          a.circonscription,
          a.location,
          a.epic,
          a.assignedToName || '',
          a.domaineAr || '',
          dMeta?.labelFr || '',
          a.subTypeAr || '',
          pMeta?.name || '',
          a.sourceUrl || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    anomalies,
    search,
    circFilter,
    epicFilter,
    sourceFilter,
    pageIdFilter,
    mineOnly,
    unlocatedOnly,
    currentUserId,
    domainMap,
    pageMap,
  ]);

  const stateCounts = useMemo(() => {
    const counts: Record<RegistryStateFilter, number> = {
      all: preStateList.length,
      interception: 0,
      signalement_untreated: 0,
      in_progress: 0,
      treated: 0,
    };
    for (const a of preStateList) {
      counts[getInterceptionVisualState(a)] += 1;
    }
    return counts;
  }, [preStateList]);

  const filteredAndSorted = useMemo(() => {
    const subset =
      stateFilter === 'all'
        ? preStateList
        : preStateList.filter((a) => getInterceptionVisualState(a) === stateFilter);

    const stateRank: Record<InterceptionStateKey, number> = {
      interception: 1,
      signalement_untreated: 2,
      in_progress: 3,
      treated: 4,
    };

    return subset.slice().sort((a, b) => {
      if (sortBy === 'date_desc' || sortBy === 'age_desc') {
        const ta = parseAnomalyTimestampMs(a) ?? 0;
        const tb = parseAnomalyTimestampMs(b) ?? 0;
        return sortBy === 'age_desc' ? ta - tb : tb - ta;
      }
      if (sortBy === 'date_asc') {
        return (parseAnomalyTimestampMs(a) ?? 0) - (parseAnomalyTimestampMs(b) ?? 0);
      }
      if (sortBy === 'state') {
        return (
          stateRank[getInterceptionVisualState(a)] -
          stateRank[getInterceptionVisualState(b)]
        );
      }
      if (sortBy === 'commune') {
        return a.commune.localeCompare(b.commune, 'fr');
      }
      return a.reference.localeCompare(b.reference, 'fr');
    });
  }, [preStateList, stateFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = filteredAndSorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const hasFilters =
    stateFilter !== 'all' ||
    search.trim() !== '' ||
    circFilter !== 'all' ||
    epicFilter !== 'all' ||
    sourceFilter !== 'all' ||
    pageIdFilter !== '' ||
    mineOnly ||
    unlocatedOnly;

  const resetAll = () => {
    setStateFilter('all');
    setSearch('');
    setCircFilter('all');
    setEpicFilter('all');
    setSourceFilter('all');
    setPageIdFilter('');
    setMineOnly(false);
    setUnlocatedOnly(false);
    setPage(1);
  };

  const cardCls = getInterceptSurfaceClass(darkMode);
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const inputCls = getInterceptSelectClass(darkMode);
  const cellPad = density === 'compact' ? 'px-3 py-2' : 'px-3 py-3';

  if (loading) {
    return (
      <div className="space-y-4">
        <div className={`${cardCls} h-16 animate-pulse`} />
        <div className={`${cardCls} h-80 animate-pulse`} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Clickable state counters */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setStateFilter('all');
            setPage(1);
          }}
          className={`inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors duration-150 motion-reduce:transition-none sm:min-h-9 ${
            stateFilter === 'all'
              ? darkMode
                ? 'border-slate-400 bg-slate-800 text-white'
                : 'border-ink bg-ink text-white'
              : darkMode
                ? 'border-slate-800 bg-[#0f2036] text-slate-300 hover:border-slate-600'
                : 'border-line bg-surface text-ink hover:border-slate-400'
          }`}
        >
          <span>{isAr ? 'الكل' : 'Tous'}</span>
          <span className="font-mono tabular-nums">{stateCounts.all}</span>
        </button>

        {INTERCEPTION_STATE_ORDER.map((k) => {
          const meta = INTERCEPTION_STATE_META[k];
          const Icon = meta.Icon;
          const active = stateFilter === k;
          return (
            <button
              key={k}
              type="button"
              onClick={() => {
                setStateFilter(k);
                setPage(1);
              }}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors duration-150 motion-reduce:transition-none sm:min-h-9 ${
                active
                  ? darkMode
                    ? meta.activeChipDark
                    : meta.activeChipLight
                  : darkMode
                    ? 'border-slate-800 bg-[#0f2036] text-slate-300 hover:border-slate-600'
                    : 'border-line bg-surface text-ink hover:border-slate-400'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  darkMode ? meta.textDark : meta.textLight
                }`}
                aria-hidden="true"
              />
              <span>{isAr ? meta.shortAr : meta.shortFr}</span>
              <span className="font-mono tabular-nums">{stateCounts[k]}</span>
            </button>
          );
        })}
      </div>

      {/* Toolbar & chip filters */}
      <div className={`${cardCls} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className={`pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedCls}`}
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={
                isAr
                  ? 'بحث بالمرجع، البلدية، العنوان...'
                  : 'Rechercher référence, commune, adresse, scooter...'
              }
              className={`${inputCls} w-full ps-8`}
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label={isAr ? 'ترتيب' : 'Trier'}
            className={inputCls}
          >
            <option value="date_desc">
              {isAr ? 'الأحدث أولاً' : 'Date : récent → ancien'}
            </option>
            <option value="age_desc">
              {isAr ? 'الأقدم أولاً' : 'Ancienneté décroissante'}
            </option>
            <option value="date_asc">
              {isAr ? 'تاريخ تصاعدي' : 'Date : ancien → récent'}
            </option>
            <option value="state">{isAr ? 'حسب الحالة' : 'Par état'}</option>
            <option value="commune">{isAr ? 'حسب البلدية' : 'Par commune'}</option>
            <option value="ref">{isAr ? 'حسب المرجع' : 'Par référence'}</option>
          </select>

          <button
            type="button"
            onClick={() =>
              setDensity((d) =>
                d === 'comfortable' ? 'compact' : 'comfortable'
              )
            }
            aria-label={
              density === 'compact'
                ? isAr
                  ? 'كثافة مريحة'
                  : 'Densité confortable'
                : isAr
                  ? 'كثافة مضغوطة'
                  : 'Densité compacte'
            }
            className={`hidden md:inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium cursor-pointer ${
              darkMode
                ? 'border-slate-700 bg-[#07111f] text-slate-300 hover:bg-slate-800'
                : 'border-line bg-canvas-soft text-ink hover:bg-line/30'
            }`}
          >
            {density === 'compact' ? (
              <>
                <Rows4 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'مضغوط' : 'Compact'}</span>
              </>
            ) : (
              <>
                <Rows3 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'مريح' : 'Confortable'}</span>
              </>
            )}
          </button>
        </div>

        {/* Filter chips row */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={circFilter}
            onChange={(e) => {
              setCircFilter(e.target.value as 'all' | CirconscriptionId);
              setPage(1);
            }}
            className={inputCls}
            aria-label={isAr ? 'تصفية حسب المقاطعة' : 'Filtrer par CA'}
          >
            <option value="all">{isAr ? 'كل المقاطعات (14)' : 'Toutes CA (14)'}</option>
            {CIRCONSCRIPTIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {isAr ? c.labelAr : c.label}
              </option>
            ))}
          </select>

          <select
            value={epicFilter}
            onChange={(e) => {
              setEpicFilter(e.target.value);
              setPage(1);
            }}
            className={inputCls}
            aria-label={isAr ? 'تصفية حسب المؤسسة' : 'Filtrer par EPIC'}
          >
            <option value="all">{isAr ? 'كل المؤسسات' : 'Tous EPIC'}</option>
            {epics.map((ep) => (
              <option key={ep.code} value={ep.code}>
                {ep.displayCode || ep.code}
              </option>
            ))}
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => {
              setSourceFilter(
                e.target.value as 'all' | 'reseaux_sociaux' | 'terrain'
              );
              setPage(1);
            }}
            className={inputCls}
            aria-label={isAr ? 'تصفية حسب المصدر' : 'Filtrer par source'}
          >
            <option value="all">{isAr ? 'كل المصادر' : 'Toutes sources'}</option>
            <option value="reseaux_sociaux">
              {isAr ? 'الشبكات الاجتماعية' : 'Réseaux sociaux'}
            </option>
            <option value="terrain">{isAr ? 'ميداني' : 'Terrain'}</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setMineOnly((v) => !v);
              setPage(1);
            }}
            className={`min-h-9 rounded-lg border px-3 text-xs font-medium cursor-pointer transition-colors duration-150 motion-reduce:transition-none ${
              mineOnly
                ? darkMode
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-amber-600 bg-amber-50 text-amber-900'
                : darkMode
                  ? 'border-slate-700 bg-[#07111f] text-slate-300 hover:bg-slate-800'
                  : 'border-line bg-canvas-soft text-muted hover:text-ink'
            }`}
          >
            {isAr ? 'اعتراضاتي فقط' : 'Mes déclarations'}
          </button>

          <button
            type="button"
            onClick={() => {
              setUnlocatedOnly((v) => !v);
              setPage(1);
            }}
            className={`min-h-9 rounded-lg border px-3 text-xs font-medium cursor-pointer transition-colors duration-150 motion-reduce:transition-none ${
              unlocatedOnly
                ? darkMode
                  ? 'border-orange-500/60 bg-orange-500/15 text-orange-200'
                  : 'border-orange-600 bg-orange-50 text-orange-900'
                : darkMode
                  ? 'border-slate-700 bg-[#07111f] text-slate-300 hover:bg-slate-800'
                  : 'border-line bg-canvas-soft text-muted hover:text-ink'
            }`}
          >
            {isAr ? 'بدون GPS فقط' : 'Sans GPS'}
          </button>

          {pageIdFilter && (
            <button
              type="button"
              onClick={() => setPageIdFilter('')}
              className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium cursor-pointer ${
                darkMode
                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                  : 'border-sky-600 bg-sky-50 text-sky-900'
              }`}
            >
              <span>
                {pageMap.get(pageIdFilter)?.name || pageIdFilter}
              </span>
              <span aria-hidden="true">×</span>
            </button>
          )}

          {hasFilters && (
            <button
              type="button"
              onClick={resetAll}
              className={`inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 text-xs font-medium cursor-pointer ${mutedCls} hover:underline`}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'إعادة تعيين' : 'Réinitialiser'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Empty state */}
      {visibleRows.length === 0 ? (
        <div className={`${cardCls} px-6 py-12 text-center`}>
          <p className="text-sm font-semibold">
            {isAr
              ? 'لا توجد نتائج تطابق الفلاتر المختارة'
              : 'Aucun élément ne correspond à ces filtres'}
          </p>
          <p className={`mt-1 text-xs ${mutedCls}`}>
            {isAr
              ? 'جرّب تعديل البحث أو إعادة تعيين الفلاتر.'
              : 'Essayez d’élargir la recherche ou de réinitialiser les filtres.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-2.5 md:hidden">
            {visibleRows.map((a) => {
              const sKey = getInterceptionVisualState(a);
              const meta = INTERCEPTION_STATE_META[sKey];
              const Icon = meta.Icon;
              const circ = circMap.get(a.circonscription);
              const age = formatAnomalyAge(a, isAr);
              return (
                <button
                  key={a.id}
                  type="button"
                  style={INTERCEPT_CARD_CONTENT_VISIBILITY}
                  onClick={() => onSelectAnomaly(a)}
                  className={`${cardCls} ${
                    darkMode ? meta.borderStartDark : meta.borderStartLight
                  } block w-full p-4 text-start space-y-2 cursor-pointer`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs font-bold">
                      {a.reference}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        darkMode ? meta.badgeDark : meta.badgeLight
                      }`}
                    >
                      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>{isAr ? meta.labelAr : meta.labelFr}</span>
                    </span>
                  </div>
                  <div className="text-xs font-semibold">
                    {a.commune} ·{' '}
                    <span className={`font-normal ${mutedCls}`}>
                      {isAr
                        ? circ?.labelAr || a.circonscription
                        : circ?.label || a.circonscription}
                    </span>
                  </div>
                  <div className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${mutedCls}`}>
                    <span className="font-mono">{a.epic}</span>
                    <span>
                      {a.assignedToName ||
                        (isAr ? 'غير مسندة' : 'Non attribuée')}
                    </span>
                    <span className="font-mono tabular-nums">{age.label}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className={`${cardCls} hidden md:block overflow-hidden`}>
            <div className="max-h-[68vh] overflow-auto">
              <table className="w-full min-w-[920px] border-collapse text-start text-xs">
                <thead
                  className={`sticky top-0 z-10 border-b text-[11px] font-semibold uppercase tracking-wide lg:backdrop-blur-md ${
                    darkMode
                      ? 'border-white/[0.08] bg-[#071426] lg:bg-[#071426]/92 text-slate-400'
                      : 'border-slate-200 bg-slate-50 lg:bg-slate-50/94 text-slate-600'
                  }`}
                >
                  <tr>
                    <th className="px-3 py-2.5 text-start">
                      {isAr ? 'المرجع' : 'Référence'}
                    </th>
                    <th className="px-3 py-2.5 text-start">
                      {isAr ? 'الحالة' : 'État'}
                    </th>
                    <th className="px-3 py-2.5 text-start">
                      {isAr ? 'البلدية والمقاطعة' : 'Commune & CA'}
                    </th>
                    <th className="px-3 py-2.5 text-start">
                      {isAr ? 'المجال والنوع' : 'Domaine & Type'}
                    </th>
                    <th className="px-3 py-2.5 text-start">EPIC</th>
                    <th className="px-3 py-2.5 text-start">
                      {isAr ? 'المفتش' : 'Scooter'}
                    </th>
                    <th className="px-3 py-2.5 text-start">
                      {isAr ? 'المصدر' : 'Source'}
                    </th>
                    <th className="px-3 py-2.5 text-start">
                      {isAr ? 'التاريخ' : 'Date'}
                    </th>
                    <th className="px-3 py-2.5 text-end">
                      {isAr ? 'الأقدمية' : 'Ancienneté'}
                    </th>
                  </tr>
                </thead>
                <tbody
                  className={`divide-y ${
                    darkMode ? 'divide-slate-800/70' : 'divide-line'
                  }`}
                >
                  {visibleRows.map((a) => {
                    const sKey = getInterceptionVisualState(a);
                    const meta = INTERCEPTION_STATE_META[sKey];
                    const Icon = meta.Icon;
                    const circ = circMap.get(a.circonscription);
                    const dMeta = a.domaineOrdre
                      ? domainMap.get(a.domaineOrdre)
                      : undefined;
                    const pMeta = a.sourcePageId
                      ? pageMap.get(a.sourcePageId)
                      : undefined;
                    const age = formatAnomalyAge(a, isAr);

                    return (
                      <tr
                        key={a.id}
                        onClick={() => onSelectAnomaly(a)}
                        className={`cursor-pointer transition-colors duration-150 motion-reduce:transition-none ${
                          darkMode
                            ? 'hover:bg-white/[0.05]'
                            : 'hover:bg-slate-50/90'
                        }`}
                      >
                        <td
                          className={`${cellPad} whitespace-nowrap font-mono font-bold ${
                            darkMode ? meta.borderStartDark : meta.borderStartLight
                          }`}
                        >
                          {a.reference}
                        </td>
                        <td className={`${cellPad} whitespace-nowrap`}>
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              darkMode ? meta.badgeDark : meta.badgeLight
                            }`}
                          >
                            <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{isAr ? meta.labelAr : meta.labelFr}</span>
                          </span>
                        </td>
                        <td className={cellPad}>
                          <div className="font-semibold">{a.commune}</div>
                          <div className={`text-[11px] ${mutedCls}`}>
                            {isAr
                              ? circ?.labelAr || a.circonscription
                              : circ?.label || a.circonscription}
                          </div>
                        </td>
                        <td className={`${cellPad} max-w-[200px]`}>
                          <div className="truncate font-medium">
                            {isAr
                              ? a.domaineAr || dMeta?.domaineAr || a.type
                              : dMeta?.labelFr || a.domaineAr || a.type}
                          </div>
                          {a.subTypeAr && (
                            <div className={`truncate text-[11px] ${mutedCls}`}>
                              {a.subTypeAr}
                            </div>
                          )}
                        </td>
                        <td className={`${cellPad} whitespace-nowrap font-mono font-semibold`}>
                          {a.epic}
                        </td>
                        <td className={`${cellPad} whitespace-nowrap`}>
                          {a.assignedToName ? (
                            <span>{a.assignedToName}</span>
                          ) : (
                            <span className={mutedCls}>
                              {isAr ? 'غير مسندة' : 'Non attribuée'}
                            </span>
                          )}
                        </td>
                        <td className={`${cellPad} whitespace-nowrap`}>
                          {a.origin === 'reseaux_sociaux'
                            ? pMeta?.name ||
                              formatSocialPlatformLabel(a.sourcePlatform)
                            : isAr
                              ? 'ميداني'
                              : 'Terrain'}
                        </td>
                        <td className={`${cellPad} whitespace-nowrap font-mono tabular-nums ${mutedCls}`}>
                          {formatShortDate(a.createdAt || a.reportedAt, isAr)}
                        </td>
                        <td className={`${cellPad} whitespace-nowrap text-end font-mono font-semibold tabular-nums`}>
                          {age.label}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={mutedCls}>
              <span className="font-mono tabular-nums">
                {filteredAndSorted.length}
              </span>{' '}
              {isAr ? 'نتيجة' : 'résultat(s)'} ·{' '}
              <span className="font-mono tabular-nums">
                {safePage}/{totalPages}
              </span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 font-medium disabled:opacity-40 cursor-pointer ${
                  darkMode
                    ? 'border-slate-700 bg-[#0f2036] text-slate-200 hover:bg-slate-800'
                    : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                }`}
              >
                <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                <span>{isAr ? 'السابق' : 'Précédent'}</span>
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 font-medium disabled:opacity-40 cursor-pointer ${
                  darkMode
                    ? 'border-slate-700 bg-[#0f2036] text-slate-200 hover:bg-slate-800'
                    : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                }`}
              >
                <span>{isAr ? 'التالي' : 'Suivant'}</span>
                <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
});

InterceptionRegistryView.displayName = 'InterceptionRegistryView';
