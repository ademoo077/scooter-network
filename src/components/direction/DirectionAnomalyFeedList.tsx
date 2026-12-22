import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronRight,
  Clock,
  Newspaper,
  Search,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useTaxonomy } from '../../context/TaxonomyContext';
import type { AnomalyRecord } from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { AuthImg } from '../ui';
import {
  CONTENT_VISIBILITY_ITEM_STYLE,
  countAnomalyPhotos,
  formatAnomalyDateLabel,
  formatAnomalyTimestamp,
  getCirconscriptionLabel,
  getDirectionInputClass,
  getDirectionSurfaceClass,
  type DirectionQuickFilter,
} from './directionHelpers';

interface DirectionAnomalyFeedListProps {
  isDark: boolean;
  activeFilter: DirectionQuickFilter;
  onChangeFilter: (next: DirectionQuickFilter) => void;
  onClose: () => void;
  todayAnomalies: AnomalyRecord[];
  reportedAnomalies: AnomalyRecord[];
  inProgressAnomalies: AnomalyRecord[];
  treatedAnomalies: AnomalyRecord[];
  overdueAnomalies: AnomalyRecord[];
  todayLabel: string;
  todayFr: string;
  periodLabel: string;
  overdueIdsSet: ReadonlySet<string> | null;
  onSelectAnomaly?: (item: AnomalyRecord) => void;
}

export const DirectionAnomalyFeedList: React.FC<DirectionAnomalyFeedListProps> =
  React.memo(function DirectionAnomalyFeedList({
    isDark,
    activeFilter,
    onChangeFilter,
    onClose,
    todayAnomalies,
    reportedAnomalies,
    inProgressAnomalies,
    treatedAnomalies,
    overdueAnomalies,
    todayLabel,
    todayFr,
    periodLabel,
    overdueIdsSet,
    onSelectAnomaly,
  }) {
    const { t, lang, dir } = useI18n();
    const isAr = lang === 'ar';
    const { anomalyTypes, domains } = useTaxonomy();
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);

    const domainMap = useMemo(
      () => new Map(domains.map((d) => [d.ordre, d])),
      [domains]
    );
    const typeMap = useMemo(
      () => new Map(anomalyTypes.map((tp) => [tp.id, tp])),
      [anomalyTypes]
    );

    const sourceList = useMemo(() => {
      switch (activeFilter) {
        case 'today':
          return todayAnomalies;
        case 'reported':
          return reportedAnomalies;
        case 'in_progress':
          return inProgressAnomalies;
        case 'treated':
          return treatedAnomalies;
        case 'overdue':
          return overdueAnomalies;
      }
    }, [
      activeFilter,
      todayAnomalies,
      reportedAnomalies,
      inProgressAnomalies,
      treatedAnomalies,
      overdueAnomalies,
    ]);

    const filteredItems = useMemo(() => {
      const q = deferredSearch
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const matched = q
        ? sourceList.filter((item) => {
            const hay = [
              item.reference,
              item.commune,
              item.location,
              item.notes,
              item.epic,
              item.circonscription,
              getCirconscriptionLabel(item.circonscription, isAr),
              item.domaineAr,
              item.subTypeAr,
              typeMap.get(item.type)?.labelFr,
              typeMap.get(item.type)?.labelAr,
              item.treatedByName,
            ]
              .filter(Boolean)
              .join(' ')
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '');
            return hay.includes(q);
          })
        : [...sourceList];

      matched.sort((a, b) => {
        if (activeFilter === 'today') {
          const aTs = Date.parse(a.updatedAt || '') || 0;
          const bTs = Date.parse(b.updatedAt || '') || 0;
          if (bTs !== aTs) return bTs - aTs;
          return b.reference.localeCompare(a.reference);
        }
        const aIso = parseFrDateToIso(a.reportedAt) ?? '';
        const bIso = parseFrDateToIso(b.reportedAt) ?? '';
        if (activeFilter === 'overdue') {
          if (aIso !== bIso) return aIso.localeCompare(bIso);
        } else if (aIso !== bIso) {
          return bIso.localeCompare(aIso);
        }
        const aTs = Date.parse(a.updatedAt || '') || 0;
        const bTs = Date.parse(b.updatedAt || '') || 0;
        if (bTs !== aTs) return bTs - aTs;
        return b.reference.localeCompare(a.reference);
      });

      return matched;
    }, [sourceList, deferredSearch, activeFilter, isAr, typeMap]);

    const cardClass = getDirectionSurfaceClass(isDark);
    const primaryText = isDark ? 'text-white' : 'text-slate-950';
    const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
    const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
    const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';
    const inputClass = getDirectionInputClass(isDark);

    const filterMeta: Record<
      DirectionQuickFilter,
      { title: string; subtitle: string; icon: React.FC<{ className?: string }> }
    > = {
      today: {
        title: isAr ? 'آخر المستجدات اليوم' : "Fil d'actualité du jour",
        subtitle: todayLabel,
        icon: Newspaper,
      },
      reported: {
        title: t('directionKpiReported'),
        subtitle: periodLabel,
        icon: Newspaper,
      },
      in_progress: {
        title: t('directionKpiInProgress'),
        subtitle: periodLabel,
        icon: Clock,
      },
      treated: {
        title: t('directionKpiTreated'),
        subtitle: periodLabel,
        icon: CheckCircle2,
      },
      overdue: {
        title: t('directionKpiOverdue'),
        subtitle: isAr ? 'على كامل ولاية الجزائر' : "Toutes périodes · Wilaya d'Alger",
        icon: AlertTriangle,
      },
    };

    const activeInfo = filterMeta[activeFilter];
    const ActiveIcon = activeInfo.icon;

    const filterTabs: Array<{
      id: DirectionQuickFilter;
      label: string;
      count: number;
    }> = [
      {
        id: 'today',
        label: isAr ? 'بلاغات اليوم' : 'Fil du jour',
        count: todayAnomalies.length,
      },
      {
        id: 'reported',
        label: t('directionKpiReported'),
        count: reportedAnomalies.length,
      },
      {
        id: 'in_progress',
        label: t('directionKpiInProgress'),
        count: inProgressAnomalies.length,
      },
      {
        id: 'treated',
        label: t('directionKpiTreated'),
        count: treatedAnomalies.length,
      },
      {
        id: 'overdue',
        label: t('directionKpiOverdue'),
        count: overdueAnomalies.length,
      },
    ];

    return (
      <section
        className={`${cardClass} min-w-0 overflow-hidden`}
        aria-label={activeInfo.title}
      >
        {/* Header */}
        <div className={`border-b p-4 sm:p-5 space-y-3.5 ${dividerClass}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <ActiveIcon
                  className={`h-4 w-4 shrink-0 ${
                    activeFilter === 'overdue'
                      ? isDark
                        ? 'text-rose-300'
                        : 'text-red-700'
                      : activeFilter === 'treated'
                        ? isDark
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                        : activeFilter === 'in_progress'
                          ? isDark
                            ? 'text-amber-300'
                            : 'text-amber-700'
                          : isDark
                            ? 'text-[#7aa7ff]'
                            : 'text-[#0b3a8f]'
                  }`}
                  aria-hidden="true"
                />
                <h3 className={`text-base font-bold tracking-tight ${primaryText}`}>
                  {activeInfo.title}
                </h3>
                <span className={`text-xs font-semibold tabular-nums ${subtleText}`}>
                  ({filteredItems.length})
                </span>
              </div>
              <p className={`text-xs ${subtleText}`}>{activeInfo.subtitle}</p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                isDark
                  ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                  : 'border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {activeFilter === 'today'
                  ? isAr
                    ? 'العودة للملخص'
                    : 'Voir la synthèse'
                  : isAr
                    ? 'إغلاق'
                    : 'Fermer'}
              </span>
            </button>
          </div>

          {/* Filter pills + search */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label={isAr ? 'تصفية البلاغات' : 'Filtrer les signalements'}
            >
              {filterTabs.map((tab) => {
                const selected = activeFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onChangeFilter(tab.id)}
                    aria-pressed={selected}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? isDark
                          ? 'border-[#7aa7ff]/60 bg-[#7aa7ff]/20 text-white'
                          : 'border-[#0b3a8f] bg-[#0b3a8f] text-white'
                        : isDark
                          ? 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] hover:text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`tabular-nums text-[11px] ${
                        selected
                          ? isDark
                            ? 'text-[#c2d8ff]'
                            : 'text-white/85'
                          : subtleText
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="relative w-full min-w-0 lg:w-72">
              <Search
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 ${
                  dir === 'rtl' ? 'right-3' : 'left-3'
                } ${subtleText}`}
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? 'بحث (البلدية، المرجع، المكان...)'
                    : 'Rechercher (commune, réf., lieu...)'
                }
                aria-label={
                  isAr ? 'بحث في البلاغات' : 'Rechercher dans les signalements'
                }
                className={`${inputClass} ${dir === 'rtl' ? 'pr-9 pl-3' : 'pl-9 pr-3'}`}
              />
            </div>
          </div>
        </div>

        {/* Feed / Filtered list */}
        {filteredItems.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            <p className={`text-sm font-medium ${mutedText}`}>
              {searchQuery.trim()
                ? isAr
                  ? 'لا توجد نتائج مطابقة للبحث.'
                  : 'Aucun signalement ne correspond à votre recherche.'
                : activeFilter === 'today'
                  ? isAr
                    ? 'لا يوجد أي بلاغ مسجل اليوم.'
                    : "Aucun signalement n'a été enregistré aujourd'hui."
                  : isAr
                    ? 'لا توجد بلاغات ضمن هذا التصنيف.'
                    : 'Aucun signalement dans cette catégorie.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {searchQuery.trim() ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className={`inline-flex min-h-[38px] items-center rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                    isDark
                      ? 'border-white/15 text-slate-200 hover:bg-white/10'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isAr ? 'مسح البحث' : 'Effacer la recherche'}
                </button>
              ) : null}
              {activeFilter !== 'reported' ? (
                <button
                  type="button"
                  onClick={() => onChangeFilter('reported')}
                  className="inline-flex min-h-[38px] items-center rounded-xl bg-[#0b3a8f] px-3.5 text-xs font-semibold text-white hover:bg-[#092f75] cursor-pointer"
                >
                  {isAr ? 'عرض جميع البلاغات' : 'Voir tous les signalements'}
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <ul className={`divide-y ${dividerClass}`}>
            {filteredItems.map((item) => {
              const prio = item.priority || 'normale';
              const isOverdue = overdueIdsSet ? overdueIdsSet.has(item.id) : false;
              const beforeThumb = item.photosAvant?.[0]?.url || item.photoBefore;
              const afterThumb = item.photosApres?.[0]?.url || item.photoAfter;
              const photoThumb = afterThumb || beforeThumb || null;
              const photoCount = countAnomalyPhotos(item);
              const domLabel =
                lang === 'ar'
                  ? item.domaineAr || typeMap.get(item.type)?.labelAr || item.type
                  : (item.domaineOrdre != null
                      ? domainMap.get(item.domaineOrdre)?.labelFr
                      : undefined) ||
                    typeMap.get(item.type)?.labelFr ||
                    item.type;

              const statusLabel =
                item.status === 'treated'
                  ? t('directionKpiTreated')
                  : item.status === 'in_progress'
                    ? t('directionKpiInProgress')
                    : isAr
                      ? 'غير معالج'
                      : 'Non traité';

              const statusClass =
                item.status === 'treated'
                  ? isDark
                    ? 'text-emerald-300'
                    : 'text-emerald-700'
                  : item.status === 'in_progress'
                    ? isDark
                      ? 'text-amber-300'
                      : 'text-amber-700'
                    : isDark
                      ? 'text-rose-300'
                      : 'text-red-700';

              const prioLabel =
                prio === 'critique'
                  ? t('directionPriorityCritique')
                  : prio === 'haute'
                    ? isAr
                      ? 'عالية'
                      : 'Haute'
                    : isAr
                      ? 'عادية'
                      : 'Normale';

              const prioClass =
                prio === 'critique'
                  ? isDark
                    ? 'text-rose-300'
                    : 'text-red-700'
                  : prio === 'haute'
                    ? isDark
                      ? 'text-amber-300'
                      : 'text-amber-700'
                    : mutedText;

              const primaryTime =
                activeFilter === 'today'
                  ? formatAnomalyTimestamp(item, isAr, todayFr)
                  : formatAnomalyDateLabel(item.reportedAt, isAr);

              return (
                <li
                  key={item.id}
                  style={CONTENT_VISIBILITY_ITEM_STYLE}
                  className="min-w-0"
                >
                  <button
                    type="button"
                    onClick={() => onSelectAnomaly?.(item)}
                    className={`group flex w-full min-w-0 items-start justify-between gap-3 p-4 text-start transition-colors cursor-pointer sm:px-5 ${
                      isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-50/90'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span
                          className={`font-bold tabular-nums ${
                            isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                          }`}
                        >
                          {primaryTime}
                        </span>
                        <span aria-hidden="true" className={subtleText}>
                          ·
                        </span>
                        <span className={`font-semibold tabular-nums ${primaryText}`}>
                          {item.reference}
                        </span>
                        <span aria-hidden="true" className={subtleText}>
                          ·
                        </span>
                        <span className={`font-semibold ${prioClass}`}>
                          {prioLabel}
                        </span>
                        <span aria-hidden="true" className={subtleText}>
                          ·
                        </span>
                        <span className={`font-semibold ${statusClass}`}>
                          {statusLabel}
                        </span>
                        {isOverdue && activeFilter !== 'overdue' ? (
                          <>
                            <span aria-hidden="true" className={subtleText}>
                              ·
                            </span>
                            <span
                              className={`font-semibold ${
                                isDark ? 'text-rose-300' : 'text-red-700'
                              }`}
                            >
                              {t('directionKpiOverdue')}
                            </span>
                          </>
                        ) : null}
                      </div>

                      <p className={`text-sm font-bold break-words ${primaryText}`}>
                        {item.commune}
                        <span aria-hidden="true"> · </span>
                        <span dir="auto">
                          {item.location || t('directionNoLocation')}
                        </span>
                      </p>

                      <p className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs ${mutedText}`}>
                        <span>{getCirconscriptionLabel(item.circonscription, isAr)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold">{item.epic}</span>
                        <span aria-hidden="true">·</span>
                        <span>{domLabel}</span>
                        {photoCount > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Camera className="h-3 w-3" aria-hidden="true" />
                              {photoCount}
                            </span>
                          </>
                        ) : null}
                      </p>

                      {item.notes ? (
                        <p
                          dir="auto"
                          className={`line-clamp-2 text-xs leading-relaxed ${subtleText}`}
                        >
                          {item.notes}
                        </p>
                      ) : null}

                      {item.status === 'treated' && item.treatedByName ? (
                        <p
                          className={`text-[11px] font-medium ${
                            isDark ? 'text-emerald-300' : 'text-emerald-700'
                          }`}
                        >
                          {isAr ? 'عولج من طرف' : 'Traitée par'} {item.treatedByName}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex shrink-0 items-center gap-2 self-center">
                      {photoThumb ? (
                        <div className="hidden overflow-hidden rounded-xl border border-slate-500/20 sm:block">
                          <AuthImg
                            src={photoThumb}
                            alt={item.reference}
                            className="h-14 w-20 object-cover"
                          />
                        </div>
                      ) : null}
                      <ChevronRight
                        className={`h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${subtleText} ${
                          dir === 'rtl' ? 'rotate-180 group-hover:-translate-x-0.5' : ''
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
    );
  });
