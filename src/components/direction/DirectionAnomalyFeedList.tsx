import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Newspaper,
  Radio,
  Search,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAuth } from '../../context/AuthContext';
import { isInterceptionModuleEnabled } from '../../utils/qualifyPolicy';
import { useTaxonomy } from '../../context/TaxonomyContext';
import type { AnomalyRecord } from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { AuthImg } from '../ui';
import {
  buildAnomalyReadModel,
  CONTENT_VISIBILITY_ITEM_STYLE,
  formatAnomalyTimestamp,
  getCirconscriptionLabel,
  getDirectionInputClass,
  getDirectionSurfaceClass,
  type DirectionQuickFilter,
} from './directionHelpers';
import { DirectionAnomalyReadableRow } from './DirectionAnomalyReadableRow';

interface DirectionAnomalyFeedListProps {
  isDark: boolean;
  activeFilter: DirectionQuickFilter;
  onChangeFilter: (next: DirectionQuickFilter) => void;
  onClose: () => void;
  todayAnomalies: AnomalyRecord[];
  reportedAnomalies: AnomalyRecord[];
  untreatedAnomalies: AnomalyRecord[];
  treatedAnomalies: AnomalyRecord[];
  capturedAnomalies: AnomalyRecord[];
  todayLabel: string;
  todayFr: string;
  periodLabel: string;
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
    untreatedAnomalies,
    treatedAnomalies,
    capturedAnomalies,
    todayLabel,
    todayFr,
    periodLabel,
    onSelectAnomaly,
  }) {
    const { t, lang, dir } = useI18n();
    const { settings } = useAuth();
    const showInterception = isInterceptionModuleEnabled(settings);
    const isAr = lang === 'ar';
    const { anomalyTypes, domains } = useTaxonomy();
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);
    const effectiveFilter: DirectionQuickFilter =
      !showInterception && activeFilter === 'captured' ? 'untreated' : activeFilter;

    const sourceList = useMemo(() => {
      switch (effectiveFilter) {
        case 'today':
          return todayAnomalies;
        case 'reported':
          return reportedAnomalies;
        case 'untreated':
          return untreatedAnomalies;
        case 'treated':
          return treatedAnomalies;
        case 'captured':
          return capturedAnomalies;
      }
    }, [
      effectiveFilter,
      todayAnomalies,
      reportedAnomalies,
      untreatedAnomalies,
      treatedAnomalies,
      capturedAnomalies,
    ]);

    const filteredItems = useMemo(() => {
      const q = deferredSearch
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const matched = q
        ? sourceList.filter((item) => {
            const read = buildAnomalyReadModel(item, domains, anomalyTypes, isAr);
            const hay = [
              read.domainLabel,
              read.subTypeLabel,
              read.epicLabel,
              item.commune,
              item.location,
              item.notes,
              getCirconscriptionLabel(item.circonscription, isAr),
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
          return (b.id || '').localeCompare(a.id || '');
        }
        const aIso = parseFrDateToIso(a.reportedAt) ?? '';
        const bIso = parseFrDateToIso(b.reportedAt) ?? '';
        if (aIso !== bIso) return bIso.localeCompare(aIso);
        const aTs = Date.parse(a.updatedAt || '') || 0;
        const bTs = Date.parse(b.updatedAt || '') || 0;
        return bTs - aTs;
      });

      return matched;
    }, [sourceList, deferredSearch, activeFilter, isAr, domains, anomalyTypes]);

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
      untreated: {
        title: t('directionKpiUntreated'),
        subtitle: periodLabel,
        icon: AlertTriangle,
      },
      treated: {
        title: t('directionKpiTreated'),
        subtitle: periodLabel,
        icon: CheckCircle2,
      },
      captured: {
        title: t('directionKpiCaptured'),
        subtitle: isAr ? 'اعتراضات قيد الانتظار' : 'Interceptions en attente',
        icon: Radio,
      },
    };

    const activeInfo = filterMeta[effectiveFilter];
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
        id: 'untreated',
        label: t('directionKpiUntreated'),
        count: untreatedAnomalies.length,
      },
      {
        id: 'treated',
        label: t('directionKpiTreated'),
        count: treatedAnomalies.length,
      },
      ...(showInterception
        ? [
            {
              id: 'captured' as const,
              label: t('directionKpiCaptured'),
              count: capturedAnomalies.length,
            },
          ]
        : []),
    ];

    const openLinkLabel = isAr ? 'عرض التفاصيل' : 'Voir le dossier';
    const sourceLinkLabel = isAr ? 'المصدر' : 'Lien source';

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
                    effectiveFilter === 'untreated'
                      ? isDark
                        ? 'text-rose-300'
                        : 'text-red-700'
                      : effectiveFilter === 'treated'
                        ? isDark
                          ? 'text-emerald-300'
                          : 'text-emerald-700'
                        : effectiveFilter === 'captured'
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
              className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:flex-wrap lg:overflow-visible"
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
                    className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer ${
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
                    ? 'بحث (البلدية، المجال، المكان...)'
                    : 'Rechercher (commune, domaine, lieu...)'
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
              const beforeThumb = item.photosAvant?.[0]?.url || item.photoBefore;
              const afterThumb = item.photosApres?.[0]?.url || item.photoAfter;
              const photoThumb = afterThumb || beforeThumb || null;
              const timeHint =
                activeFilter === 'today'
                  ? formatAnomalyTimestamp(item, isAr, todayFr)
                  : null;

              return (
                <li
                  key={item.id}
                  style={CONTENT_VISIBILITY_ITEM_STYLE}
                  className="min-w-0 px-2 py-1 sm:px-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      {timeHint ? (
                        <p
                          className={`px-2.5 pt-1 text-[11px] font-bold tabular-nums ${
                            isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                          }`}
                        >
                          {timeHint}
                        </p>
                      ) : null}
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
                        showCommune
                        showDate={activeFilter !== 'today'}
                        onSelect={onSelectAnomaly}
                      />
                    </div>
                    {photoThumb ? (
                      <button
                        type="button"
                        onClick={() => onSelectAnomaly?.(item)}
                        className="me-2 hidden shrink-0 overflow-hidden rounded-xl border border-slate-500/20 sm:block cursor-pointer"
                        aria-label={openLinkLabel}
                      >
                        <AuthImg
                          src={photoThumb}
                          alt={item.commune || ''}
                          className="h-14 w-20 object-cover"
                        />
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    );
  });
