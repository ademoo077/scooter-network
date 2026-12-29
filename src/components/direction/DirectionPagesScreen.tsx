import React, { useDeferredValue, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Globe,
  MapPinOff,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import {
  getSocialPlatformLabel,
  SOCIAL_PLATFORMS,
} from '../../data/socialPagesData';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import type {
  AnomalyRecord,
  CirconscriptionId,
  SocialPageRecord,
  SocialPlatform,
} from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { isSafeExternalUrl } from '../../utils/consentAndAnalytics';
import { isInterceptionModuleEnabled } from '../../utils/qualifyPolicy';
import {
  getDirectionInputClass,
  getDirectionStatusBucket,
  getDirectionSurfaceClass,
} from './directionHelpers';

export interface DirectionPagesScreenProps {
  isDark: boolean;
  pages: SocialPageRecord[];
  anomalies: AnomalyRecord[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  hasDateFilter?: boolean;
  dateFilterLabel?: string;
  onResetDateFilter?: () => void;
}

type ActivityFilter =
  | 'all'
  | 'active_with_reports'
  | 'active_empty'
  | 'inactive'
  | 'unassigned';

type SortKey = 'reported' | 'untreated' | 'rate' | 'recent' | 'name';

interface EnrichedPageRow {
  page: SocialPageRecord;
  reported: number;
  treated: number;
  untreated: number;
  captured: number;
  rate: number;
  lastActivityIso: string;
  isActive: boolean;
  caLabelFr: string;
  caLabelAr: string;
  platformLabel: string;
}

interface CaPageAgg {
  id: CirconscriptionId;
  labelFr: string;
  labelAr: string;
  pageCount: number;
  activePageCount: number;
  totalCommunes: number;
  coveredCommunes: number;
  reported: number;
  treated: number;
  untreated: number;
  rate: number;
}

interface CommunePageAgg {
  key: string;
  caId: CirconscriptionId;
  caLabelFr: string;
  caLabelAr: string;
  commune: string;
  pageCount: number;
  reported: number;
  treated: number;
  untreated: number;
  rate: number;
}

interface PlatformAgg {
  platform: SocialPlatform;
  label: string;
  pageCount: number;
  reported: number;
  treated: number;
  untreated: number;
  sharePct: number;
  rate: number;
}

const TOTAL_CA_COUNT = CIRCONSCRIPTIONS.length;
const TOTAL_COMMUNE_COUNT = CIRCONSCRIPTIONS.reduce(
  (sum, c) => sum + c.communes.length,
  0
);

function escapeCsvCell(value: unknown): string {
  const raw = String(value ?? '');
  const trimmed = raw.trimStart();
  const safe =
    trimmed.startsWith('=') ||
    trimmed.startsWith('+') ||
    trimmed.startsWith('-') ||
    trimmed.startsWith('@') ||
    raw.startsWith('\t') ||
    raw.startsWith('\r')
      ? `'${raw}`
      : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function getRateColor(rate: number, reported: number, isDark: boolean): string {
  if (reported === 0) return isDark ? 'text-slate-400' : 'text-slate-500';
  if (rate >= 70) return isDark ? 'text-emerald-300' : 'text-emerald-700';
  if (rate >= 40) return isDark ? 'text-amber-300' : 'text-amber-700';
  return isDark ? 'text-rose-300' : 'text-red-700';
}

function getRateBarColor(rate: number, reported: number): string {
  if (reported === 0) return 'bg-slate-400/50';
  if (rate >= 70) return 'bg-emerald-500';
  if (rate >= 40) return 'bg-amber-500';
  return 'bg-rose-500';
}

export const DirectionPagesScreen: React.FC<DirectionPagesScreenProps> = React.memo(
  function DirectionPagesScreen({
    isDark,
    pages,
    anomalies,
    loading,
    error,
    onRetry,
    hasDateFilter = false,
    dateFilterLabel,
    onResetDateFilter,
  }) {
    const { lang } = useI18n();
    const { settings } = useAuth();
    const showInterception = isInterceptionModuleEnabled(settings);
    const isAr = lang === 'ar';

    const [caFilter, setCaFilter] = useState<'all' | 'unassigned' | CirconscriptionId>('all');
    const [communeFilter, setCommuneFilter] = useState<string>('all');
    const [platformFilter, setPlatformFilter] = useState<'all' | SocialPlatform>('all');
    const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);
    const [sortBy, setSortBy] = useState<SortKey>('reported');
    const [showAllBlindSpots, setShowAllBlindSpots] = useState(false);

    const circMap = useMemo(
      () => new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c])),
      []
    );

    const availableCommunes = useMemo(() => {
      if (caFilter === 'all' || caFilter === 'unassigned') return [];
      return circMap.get(caFilter)?.communes ?? [];
    }, [caFilter, circMap]);

    // Map anomalies by sourcePageId for fast accurate stats (no double-counting)
    const statsByPageId = useMemo(() => {
      const map = new Map<
        string,
        {
          reported: number;
          treated: number;
          untreated: number;
          captured: number;
          lastIso: string;
        }
      >();
      for (const a of anomalies) {
        if (!a.sourcePageId) continue;
        let bucket = map.get(a.sourcePageId);
        if (!bucket) {
          bucket = { reported: 0, treated: 0, untreated: 0, captured: 0, lastIso: '' };
          map.set(a.sourcePageId, bucket);
        }
        bucket.reported += 1;
        const statusBucket = getDirectionStatusBucket(a);
        if (statusBucket === 'treated') {
          bucket.treated += 1;
        } else if (showInterception && statusBucket === 'captured') {
          bucket.captured += 1;
        } else {
          bucket.untreated += 1;
        }
        const iso = parseFrDateToIso(a.reportedAt) ?? (a.createdAt ? a.createdAt.slice(0, 10) : '');
        if (iso && iso > bucket.lastIso) {
          bucket.lastIso = iso;
        }
      }
      return map;
    }, [anomalies, showInterception]);

    const enrichedPages = useMemo<EnrichedPageRow[]>(() => {
      return pages.map((page) => {
        const s = statsByPageId.get(page.id);
        const reported = s?.reported ?? 0;
        const treated = s?.treated ?? 0;
        const untreated = s?.untreated ?? 0;
        const captured = s?.captured ?? 0;
        const rate = reported > 0 ? Math.round((treated / reported) * 1000) / 10 : 0;
        const circ = page.circonscription ? circMap.get(page.circonscription) : undefined;
        return {
          page,
          reported,
          treated,
          untreated,
          captured,
          rate,
          lastActivityIso: s?.lastIso ?? '',
          isActive: page.active !== false,
          caLabelFr: circ?.label ?? (isAr ? 'غير معين' : 'Non assignée'),
          caLabelAr: circ?.labelAr ?? 'غير معين',
          platformLabel: getSocialPlatformLabel(page.platform),
        };
      });
    }, [pages, statsByPageId, circMap, isAr]);

    // Apply all filters EXCEPT cross-filter dims when needed for breakdowns
    const filteredPages = useMemo(() => {
      const q = deferredSearch
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');

      const matched = enrichedPages.filter((row) => {
        const { page } = row;
        if (caFilter === 'unassigned') {
          if (page.circonscription) return false;
        } else if (caFilter !== 'all') {
          if (page.circonscription !== caFilter) return false;
        }
        if (communeFilter !== 'all' && page.commune !== communeFilter) {
          return false;
        }
        if (platformFilter !== 'all' && page.platform !== platformFilter) {
          return false;
        }
        if (activityFilter === 'active_with_reports') {
          if (!row.isActive || row.reported === 0) return false;
        } else if (activityFilter === 'active_empty') {
          if (!row.isActive || row.reported > 0) return false;
        } else if (activityFilter === 'inactive') {
          if (row.isActive) return false;
        } else if (activityFilter === 'unassigned') {
          if (page.circonscription) return false;
        }
        if (q) {
          const hay = [
            page.name,
            page.handle ?? '',
            page.commune ?? '',
            page.focus ?? '',
            row.caLabelFr,
            row.caLabelAr,
            row.platformLabel,
          ]
            .join(' ')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '');
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      return matched.sort((a, b) => {
        switch (sortBy) {
          case 'untreated':
            return b.untreated - a.untreated || b.reported - a.reported || a.page.name.localeCompare(b.page.name, 'fr');
          case 'rate':
            if (a.reported === 0 && b.reported === 0) return a.page.name.localeCompare(b.page.name, 'fr');
            if (a.reported === 0) return 1;
            if (b.reported === 0) return -1;
            return b.rate - a.rate || b.reported - a.reported;
          case 'recent':
            return b.lastActivityIso.localeCompare(a.lastActivityIso) || b.reported - a.reported;
          case 'name':
            return a.page.name.localeCompare(b.page.name, 'fr');
          case 'reported':
          default:
            return b.reported - a.reported || b.untreated - a.untreated || a.page.name.localeCompare(b.page.name, 'fr');
        }
      });
    }, [enrichedPages, caFilter, communeFilter, platformFilter, activityFilter, deferredSearch, sortBy]);

    // Executive KPIs (reflect current filters)
    const kpis = useMemo(() => {
      const totalPages = filteredPages.length;
      let activePages = 0;
      let reported = 0;
      let treated = 0;
      let untreated = 0;
      let captured = 0;
      const casSet = new Set<string>();
      const communesSet = new Set<string>();

      for (const row of filteredPages) {
        if (row.isActive) activePages += 1;
        reported += row.reported;
        treated += row.treated;
        untreated += row.untreated;
        captured += row.captured;
        if (row.page.circonscription) {
          casSet.add(row.page.circonscription);
          if (row.page.commune) {
            communesSet.add(`${row.page.circonscription}::${row.page.commune}`);
          }
        }
      }
      const rate = reported > 0 ? Math.round((treated / reported) * 1000) / 10 : 0;
      return {
        totalPages,
        activePages,
        reported,
        treated,
        untreated,
        captured,
        rate,
        coveredCas: casSet.size,
        coveredCommunes: communesSet.size,
      };
    }, [filteredPages]);

    // Global territorial coverage & blind spots (always computed on all pages, filtered optionally by platform/activity)
    const caBreakdown = useMemo<CaPageAgg[]>(() => {
      const map = new Map<CirconscriptionId, { pages: EnrichedPageRow[]; communes: Set<string> }>();
      for (const circ of CIRCONSCRIPTIONS) {
        map.set(circ.id, { pages: [], communes: new Set() });
      }
      for (const row of enrichedPages) {
        if (platformFilter !== 'all' && row.page.platform !== platformFilter) continue;
        if (activityFilter === 'active_with_reports' && (!row.isActive || row.reported === 0)) continue;
        if (activityFilter === 'active_empty' && (!row.isActive || row.reported > 0)) continue;
        if (activityFilter === 'inactive' && row.isActive) continue;
        if (!row.page.circonscription) continue;
        const entry = map.get(row.page.circonscription);
        if (!entry) continue;
        entry.pages.push(row);
        if (row.page.commune) entry.communes.add(row.page.commune);
      }

      return CIRCONSCRIPTIONS.map((circ) => {
        const entry = map.get(circ.id)!;
        let reported = 0;
        let treated = 0;
        let untreated = 0;
        let activePageCount = 0;
        for (const r of entry.pages) {
          if (r.isActive) activePageCount += 1;
          reported += r.reported;
          treated += r.treated;
          untreated += r.untreated;
        }
        const rate = reported > 0 ? Math.round((treated / reported) * 100) : 0;
        return {
          id: circ.id,
          labelFr: circ.label,
          labelAr: circ.labelAr,
          pageCount: entry.pages.length,
          activePageCount,
          totalCommunes: circ.communes.length,
          coveredCommunes: entry.communes.size,
          reported,
          treated,
          untreated,
          rate,
        };
      }).sort((a, b) => b.reported - a.reported || b.pageCount - a.pageCount || a.labelFr.localeCompare(b.labelFr, 'fr'));
    }, [enrichedPages, platformFilter, activityFilter]);

    const maxCaVolume = useMemo(
      () => Math.max(1, ...caBreakdown.map((c) => c.reported)),
      [caBreakdown]
    );

    const communeBreakdown = useMemo<CommunePageAgg[]>(() => {
      const map = new Map<string, CommunePageAgg>();
      for (const row of filteredPages) {
        if (!row.page.circonscription || !row.page.commune) continue;
        const key = `${row.page.circonscription}::${row.page.commune}`;
        let entry = map.get(key);
        if (!entry) {
          entry = {
            key,
            caId: row.page.circonscription,
            caLabelFr: row.caLabelFr,
            caLabelAr: row.caLabelAr,
            commune: row.page.commune,
            pageCount: 0,
            reported: 0,
            treated: 0,
            untreated: 0,
            rate: 0,
          };
          map.set(key, entry);
        }
        entry.pageCount += 1;
        entry.reported += row.reported;
        entry.treated += row.treated;
        entry.untreated += row.untreated;
      }
      return Array.from(map.values())
        .map((item) => ({
          ...item,
          rate: item.reported > 0 ? Math.round((item.treated / item.reported) * 100) : 0,
        }))
        .sort((a, b) => b.reported - a.reported || b.pageCount - a.pageCount || a.commune.localeCompare(b.commune, 'fr'))
        .slice(0, 12);
    }, [filteredPages]);

    const platformBreakdown = useMemo<PlatformAgg[]>(() => {
      const map = new Map<SocialPlatform, { pages: number; reported: number; treated: number; untreated: number }>();
      for (const p of SOCIAL_PLATFORMS) {
        map.set(p.id, { pages: 0, reported: 0, treated: 0, untreated: 0 });
      }
      let totalReported = 0;
      for (const row of enrichedPages) {
        if (caFilter === 'unassigned' && row.page.circonscription) continue;
        if (caFilter !== 'all' && caFilter !== 'unassigned' && row.page.circonscription !== caFilter) continue;
        if (communeFilter !== 'all' && row.page.commune !== communeFilter) continue;
        const entry = map.get(row.page.platform) ?? { pages: 0, reported: 0, treated: 0, untreated: 0 };
        entry.pages += 1;
        entry.reported += row.reported;
        entry.treated += row.treated;
        entry.untreated += row.untreated;
        totalReported += row.reported;
        map.set(row.page.platform, entry);
      }
      return SOCIAL_PLATFORMS.map((p) => {
        const entry = map.get(p.id)!;
        return {
          platform: p.id,
          label: p.label,
          pageCount: entry.pages,
          reported: entry.reported,
          treated: entry.treated,
          untreated: entry.untreated,
          sharePct: totalReported > 0 ? Math.round((entry.reported / totalReported) * 100) : 0,
          rate: entry.reported > 0 ? Math.round((entry.treated / entry.reported) * 100) : 0,
        };
      })
        .filter((item) => item.pageCount > 0 || item.reported > 0)
        .sort((a, b) => b.reported - a.reported || b.pageCount - a.pageCount);
    }, [enrichedPages, caFilter, communeFilter]);

    // Blind spots: communes across all 14 CA with zero tracked pages
    const blindSpots = useMemo(() => {
      const coveredSet = new Set<string>();
      for (const p of pages) {
        if (p.circonscription && p.commune) {
          coveredSet.add(`${p.circonscription}::${p.commune}`);
        }
      }
      const missingCas: Array<{ id: CirconscriptionId; labelFr: string; labelAr: string }> = [];
      const missingCommunes: Array<{ caId: CirconscriptionId; caFr: string; caAr: string; commune: string }> = [];

      for (const circ of CIRCONSCRIPTIONS) {
        let caHasAny = false;
        for (const com of circ.communes) {
          if (coveredSet.has(`${circ.id}::${com}`)) {
            caHasAny = true;
          } else {
            missingCommunes.push({
              caId: circ.id,
              caFr: circ.label,
              caAr: circ.labelAr,
              commune: com,
            });
          }
        }
        if (!caHasAny) {
          missingCas.push({ id: circ.id, labelFr: circ.label, labelAr: circ.labelAr });
        }
      }
      return { missingCas, missingCommunes };
    }, [pages]);

    const hasActiveFilters =
      caFilter !== 'all' ||
      communeFilter !== 'all' ||
      platformFilter !== 'all' ||
      activityFilter !== 'all' ||
      searchQuery.trim() !== '';

    const resetFilters = () => {
      setCaFilter('all');
      setCommuneFilter('all');
      setPlatformFilter('all');
      setActivityFilter('all');
      setSearchQuery('');
    };

    const handleExportCsv = () => {
      const headers = [
        isAr ? 'الصفحة' : 'Page',
        isAr ? 'المعرف' : 'Handle',
        isAr ? 'المنصة' : 'Plateforme',
        isAr ? 'المقاطعة الإدارية' : 'CA',
        isAr ? 'البلدية' : 'Commune',
        isAr ? 'الحالة' : 'Statut',
        isAr ? 'البلاغات' : 'Signalements',
        isAr ? 'المعالجة' : 'Traités',
        isAr ? 'غير المعالجة' : 'Non traités',
        ...(showInterception ? [isAr ? 'الاعتراضات' : 'Interceptions'] : []),
        isAr ? 'نسبة المعالجة %' : 'Taux traitement %',
        isAr ? 'آخر نشاط' : 'Dernière activité',
        'URL',
      ];
      const rows = filteredPages.map((row) => [
        row.page.name,
        row.page.handle ?? '',
        row.platformLabel,
        isAr ? row.caLabelAr : row.caLabelFr,
        row.page.commune ?? '',
        row.isActive ? (isAr ? 'نشطة' : 'Active') : (isAr ? 'غير نشطة' : 'Inactive'),
        row.reported,
        row.treated,
        row.untreated,
        ...(showInterception ? [row.captured] : []),
        row.reported > 0 ? row.rate : '',
        row.lastActivityIso,
        row.page.pageUrl,
      ]);
      const csv = [headers, ...rows]
        .map((line) => line.map(escapeCsvCell).join(';'))
        .join('\r\n');
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date().toISOString().slice(0, 10);
      a.download = `pages-sociales-${dateStr}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };

    const cardClass = getDirectionSurfaceClass(isDark);
    const inputClass = getDirectionInputClass(isDark);
    const primaryText = isDark ? 'text-white' : 'text-slate-950';
    const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
    const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
    const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

    if (loading && pages.length === 0) {
      return (
        <div className="space-y-4" aria-busy="true">
          <div className={`h-24 animate-pulse motion-reduce:animate-none ${cardClass}`} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className={`h-24 animate-pulse motion-reduce:animate-none ${cardClass}`} />
            ))}
          </div>
          <div className={`h-72 animate-pulse motion-reduce:animate-none ${cardClass}`} />
        </div>
      );
    }

    if (error && pages.length === 0) {
      return (
        <div className={`${cardClass} p-6 text-center space-y-4`} role="alert">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/15 text-red-500">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className={`text-sm font-semibold ${primaryText}`}>{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0b3a8f] px-5 text-sm font-semibold text-white hover:bg-[#092f75] cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {isAr ? 'إعادة المحاولة' : 'Réessayer'}
          </button>
        </div>
      );
    }

    const visibleBlindCommunes = showAllBlindSpots
      ? blindSpots.missingCommunes
      : blindSpots.missingCommunes.slice(0, 12);

    return (
      <div className="space-y-4">
        {/* Header & Export */}
        <section className={`${cardClass} p-4 sm:p-5 space-y-4`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <Share2
                  className={`h-5 w-5 shrink-0 ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                  aria-hidden="true"
                />
                <h2 className={`text-lg font-bold tracking-tight ${primaryText}`}>
                  {isAr ? 'إحصائيات الصفحات الاجتماعية' : 'Statistiques des pages sociales'}
                </h2>
              </div>
              <p className={`text-xs ${subtleText}`}>
                {isAr
                  ? 'توزيع الصفحات والبلاغات حسب المقاطعة الإدارية، البلدية، المنصة وحالة النشاط.'
                  : 'Couverture territoriale et performance des pages suivies par CA, commune, plateforme et activité.'}
                {hasDateFilter && dateFilterLabel ? ` · ${dateFilterLabel}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold cursor-pointer transition-colors ${
                    isDark
                      ? 'border-white/15 text-slate-200 hover:bg-white/10'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {isAr ? 'إعادة تعيين' : 'Réinitialiser'}
                </button>
              ) : null}
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredPages.length === 0}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0b3a8f] px-3.5 text-xs font-semibold text-white hover:bg-[#092f75] disabled:opacity-45 cursor-pointer transition-colors"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {isAr ? 'تصدير CSV' : 'Exporter CSV'}
              </button>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
            <div className="relative lg:col-span-2">
              <Search
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 start-3 ${subtleText}`}
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isAr ? 'بحث عن صفحة أو بلدية...' : 'Rechercher une page, commune...'}
                aria-label={isAr ? 'بحث عن صفحة' : 'Rechercher une page'}
                className={`${inputClass} w-full ps-9`}
              />
            </div>

            <select
              value={caFilter}
              onChange={(e) => {
                setCaFilter(e.target.value as 'all' | 'unassigned' | CirconscriptionId);
                setCommuneFilter('all');
              }}
              aria-label={isAr ? 'تصفية حسب المقاطعة' : 'Filtrer par CA'}
              className={`${inputClass} w-full`}
            >
              <option value="all">{isAr ? 'كل المقاطعات (14)' : 'Toutes les CA (14)'}</option>
              <option value="unassigned">{isAr ? 'غير معينة' : 'Non assignées'}</option>
              {CIRCONSCRIPTIONS.map((c) => (
                <option key={c.id} value={c.id}>
                  {isAr ? c.labelAr : c.label}
                </option>
              ))}
            </select>

            <select
              value={communeFilter}
              onChange={(e) => setCommuneFilter(e.target.value)}
              disabled={availableCommunes.length === 0}
              aria-label={isAr ? 'تصفية حسب البلدية' : 'Filtrer par commune'}
              className={`${inputClass} w-full disabled:opacity-50`}
            >
              <option value="all">{isAr ? 'كل البلديات' : 'Toutes les communes'}</option>
              {availableCommunes.map((com) => (
                <option key={com} value={com}>
                  {com}
                </option>
              ))}
            </select>

            <select
              value={platformFilter}
              onChange={(e) => setPlatformFilter(e.target.value as 'all' | SocialPlatform)}
              aria-label={isAr ? 'تصفية حسب المنصة' : 'Filtrer par plateforme'}
              className={`${inputClass} w-full`}
            >
              <option value="all">{isAr ? 'كل المنصات' : 'Toutes plateformes'}</option>
              {SOCIAL_PLATFORMS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>

            <select
              value={activityFilter}
              onChange={(e) => setActivityFilter(e.target.value as ActivityFilter)}
              aria-label={isAr ? 'تصفية حسب النشاط' : 'Filtrer par activité'}
              className={`${inputClass} w-full`}
            >
              <option value="all">{isAr ? 'كل الحالات' : 'Tous statuts'}</option>
              <option value="active_with_reports">{isAr ? 'نشطة ببلاغات' : 'Actives avec signalements'}</option>
              <option value="active_empty">{isAr ? 'نشطة بدون بلاغات' : 'Actives sans signalement'}</option>
              <option value="inactive">{isAr ? 'غير نشطة' : 'Inactives'}</option>
              <option value="unassigned">{isAr ? 'بدون مقاطعة' : 'Sans CA assignée'}</option>
            </select>
          </div>
        </section>

        {/* 4-column Executive KPI Strip */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className={`${cardClass} p-4 space-y-1`}>
            <div className={`text-xs font-medium ${subtleText}`}>
              {isAr ? 'الصفحات المتابعة' : 'Pages suivies'}
            </div>
            <div className={`text-2xl sm:text-3xl font-bold tracking-tight tabular-nums ${primaryText}`}>
              {kpis.totalPages}
            </div>
            <div className={`text-[11px] tabular-nums ${mutedText}`}>
              {kpis.activePages} {isAr ? 'نشطة' : kpis.activePages > 1 ? 'actives' : 'active'}
              {kpis.totalPages - kpis.activePages > 0
                ? ` · ${kpis.totalPages - kpis.activePages} ${isAr ? 'غير نشطة' : 'inactive(s)'}`
                : ''}
            </div>
          </div>

          <div className={`${cardClass} p-4 space-y-1`}>
            <div className={`text-xs font-medium ${subtleText}`}>
              {isAr ? 'بلاغات الشبكات' : 'Signalements réseaux'}
            </div>
            <div className={`text-2xl sm:text-3xl font-bold tracking-tight tabular-nums ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}>
              {kpis.reported}
            </div>
            <div className={`text-[11px] tabular-nums ${mutedText}`}>
              {kpis.treated} {isAr ? 'معالج' : 'traités'} · {kpis.untreated}{' '}
              {isAr ? 'غير معالج' : 'en attente'}
            </div>
          </div>

          <div className={`${cardClass} p-4 space-y-1`}>
            <div className={`text-xs font-medium ${subtleText}`}>
              {isAr ? 'نسبة المعالجة' : 'Taux de traitement'}
            </div>
            <div className={`text-2xl sm:text-3xl font-bold tracking-tight tabular-nums ${getRateColor(kpis.rate, kpis.reported, isDark)}`}>
              {kpis.reported > 0 ? `${kpis.rate}%` : '—'}
            </div>
            <div className={`mt-1 h-1.5 w-full overflow-hidden rounded-full ${isDark ? 'bg-white/10' : 'bg-slate-200'}`}>
              <div
                className={`h-full rounded-full transition-all ${getRateBarColor(kpis.rate, kpis.reported)}`}
                style={{ width: `${kpis.reported > 0 ? Math.min(100, kpis.rate) : 0}%` }}
              />
            </div>
          </div>

          <div className={`${cardClass} p-4 space-y-1`}>
            <div className={`text-xs font-medium ${subtleText}`}>
              {isAr ? 'التغطية الترابية' : 'Couverture territoriale'}
            </div>
            <div className={`text-2xl sm:text-3xl font-bold tracking-tight tabular-nums ${primaryText}`}>
              {kpis.coveredCas}/{TOTAL_CA_COUNT} <span className={`text-sm font-medium ${subtleText}`}>CA</span>
            </div>
            <div className={`text-[11px] tabular-nums ${mutedText}`}>
              {kpis.coveredCommunes}/{TOTAL_COMMUNE_COUNT}{' '}
              {isAr ? 'بلدية مغطاة' : 'communes couvertes'}
            </div>
          </div>
        </section>

        {/* Cross-filterable Breakdowns: CA & Platform */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Répartition par CA */}
          <section className={`${cardClass} lg:col-span-7 overflow-hidden`}>
            <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5 ${dividerClass}`}>
              <div>
                <h3 className={`text-sm font-bold ${primaryText}`}>
                  {isAr ? 'التوزيع حسب المقاطعة الإدارية' : 'Répartition par circonscription (CA)'}
                </h3>
                <p className={`text-[11px] ${subtleText}`}>
                  {isAr ? 'اضغط على مقاطعة لتصفية الجدول' : 'Cliquez sur une CA pour filtrer le classement'}
                </p>
              </div>
              {caFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => {
                    setCaFilter('all');
                    setCommuneFilter('all');
                  }}
                  className={`text-xs font-semibold cursor-pointer ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                >
                  {isAr ? 'عرض الكل' : 'Toutes les CA'}
                </button>
              ) : null}
            </div>
            <ul className={`divide-y max-h-[380px] overflow-y-auto ${dividerClass}`}>
              {caBreakdown.map((ca) => {
                const selected = caFilter === ca.id;
                const barPct = ca.reported > 0 ? Math.max(4, Math.round((ca.reported / maxCaVolume) * 100)) : 0;
                return (
                  <li key={ca.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (selected) {
                          setCaFilter('all');
                          setCommuneFilter('all');
                        } else {
                          setCaFilter(ca.id);
                          setCommuneFilter('all');
                        }
                      }}
                      className={`w-full px-4 py-3 sm:px-5 text-start transition-colors cursor-pointer ${
                        selected
                          ? isDark
                            ? 'bg-[#0b3a8f]/25'
                            : 'bg-[#0b3a8f]/[0.07]'
                          : isDark
                            ? 'hover:bg-white/[0.04]'
                            : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className={`truncate text-xs font-semibold ${primaryText}`}>
                            {isAr ? ca.labelAr : ca.labelFr}
                          </div>
                          <div className={`text-[11px] tabular-nums ${subtleText}`}>
                            {ca.pageCount} {isAr ? 'صفحة' : ca.pageCount > 1 ? 'pages' : 'page'} · {ca.coveredCommunes}/{ca.totalCommunes}{' '}
                            {isAr ? 'بلدية' : 'comm.'}
                            {ca.reported > 0 ? ` · ${ca.treated}/${ca.reported}` : ''}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-3 tabular-nums">
                          <span className={`text-xs font-bold ${primaryText}`}>{ca.reported}</span>
                          <span className={`w-10 text-end text-xs font-semibold ${getRateColor(ca.rate, ca.reported, isDark)}`}>
                            {ca.reported > 0 ? `${ca.rate}%` : '—'}
                          </span>
                        </div>
                      </div>
                      <div className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-slate-200/80'}`}>
                        <div
                          className={`h-full rounded-full ${selected ? 'bg-[#7aa7ff]' : getRateBarColor(ca.rate, ca.reported)}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Right column: Platforms + Top Communes */}
          <div className="space-y-4 lg:col-span-5">
            <section className={`${cardClass} overflow-hidden`}>
              <div className={`flex items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5 ${dividerClass}`}>
                <h3 className={`text-sm font-bold ${primaryText}`}>
                  {isAr ? 'حسب المنصة' : 'Par plateforme'}
                </h3>
                {platformFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setPlatformFilter('all')}
                    className={`text-xs font-semibold cursor-pointer ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                  >
                    {isAr ? 'الكل' : 'Toutes'}
                  </button>
                ) : null}
              </div>
              {platformBreakdown.length === 0 ? (
                <p className={`px-5 py-6 text-center text-xs ${subtleText}`}>
                  {isAr ? 'لا توجد بيانات' : 'Aucune donnée pour cette sélection.'}
                </p>
              ) : (
                <ul className={`divide-y ${dividerClass}`}>
                  {platformBreakdown.map((item) => {
                    const selected = platformFilter === item.platform;
                    return (
                      <li key={item.platform}>
                        <button
                          type="button"
                          onClick={() => setPlatformFilter(selected ? 'all' : item.platform)}
                          className={`w-full px-4 py-3 sm:px-5 text-start transition-colors cursor-pointer ${
                            selected
                              ? isDark
                                ? 'bg-[#0b3a8f]/25'
                                : 'bg-[#0b3a8f]/[0.07]'
                              : isDark
                                ? 'hover:bg-white/[0.04]'
                                : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Globe className={`h-3.5 w-3.5 shrink-0 ${subtleText}`} aria-hidden="true" />
                              <span className={`truncate text-xs font-semibold ${primaryText}`}>
                                {item.label}
                              </span>
                              <span className={`text-[11px] tabular-nums ${subtleText}`}>
                                · {item.pageCount}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2.5 text-xs tabular-nums">
                              <span className={`font-bold ${primaryText}`}>{item.reported}</span>
                              <span className={subtleText}>{item.sharePct}%</span>
                              <span className={`w-9 text-end font-semibold ${getRateColor(item.rate, item.reported, isDark)}`}>
                                {item.reported > 0 ? `${item.rate}%` : '—'}
                              </span>
                            </div>
                          </div>
                          <div className={`mt-1.5 h-1.5 w-full overflow-hidden rounded-full ${isDark ? 'bg-white/[0.08]' : 'bg-slate-200/80'}`}>
                            <div
                              className="h-full rounded-full bg-[#0b3a8f] dark:bg-[#7aa7ff]"
                              style={{ width: `${item.sharePct}%` }}
                            />
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* Top Communes */}
            <section className={`${cardClass} overflow-hidden`}>
              <div className={`flex items-center justify-between gap-2 border-b px-4 py-3.5 sm:px-5 ${dividerClass}`}>
                <h3 className={`text-sm font-bold ${primaryText}`}>
                  {isAr ? 'أكثر البلديات نشاطاً' : 'Top communes'}
                </h3>
                {communeFilter !== 'all' ? (
                  <button
                    type="button"
                    onClick={() => setCommuneFilter('all')}
                    className={`text-xs font-semibold cursor-pointer ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                  >
                    {isAr ? 'الكل' : 'Toutes'}
                  </button>
                ) : null}
              </div>
              {communeBreakdown.length === 0 ? (
                <p className={`px-5 py-6 text-center text-xs ${subtleText}`}>
                  {isAr ? 'لا توجد بلديات مطابقة.' : 'Aucune commune assignée dans cette sélection.'}
                </p>
              ) : (
                <ul className={`divide-y max-h-[240px] overflow-y-auto ${dividerClass}`}>
                  {communeBreakdown.map((com) => {
                    const selected = caFilter === com.caId && communeFilter === com.commune;
                    return (
                      <li key={com.key}>
                        <button
                          type="button"
                          onClick={() => {
                            if (selected) {
                              setCommuneFilter('all');
                            } else {
                              setCaFilter(com.caId);
                              setCommuneFilter(com.commune);
                            }
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-4 py-2.5 sm:px-5 text-start transition-colors cursor-pointer ${
                            selected
                              ? isDark
                                ? 'bg-[#0b3a8f]/25'
                                : 'bg-[#0b3a8f]/[0.07]'
                              : isDark
                                ? 'hover:bg-white/[0.04]'
                                : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className={`truncate text-xs font-semibold ${primaryText}`}>
                              {com.commune}
                            </div>
                            <div className={`truncate text-[11px] tabular-nums ${subtleText}`}>
                              {isAr ? com.caLabelAr : com.caLabelFr} · {com.pageCount}{' '}
                              {isAr ? 'صفحة' : com.pageCount > 1 ? 'pages' : 'page'}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-2.5 text-xs tabular-nums">
                            <span className={`font-bold ${primaryText}`}>{com.reported}</span>
                            <span className={`w-9 text-end font-semibold ${getRateColor(com.rate, com.reported, isDark)}`}>
                              {com.reported > 0 ? `${com.rate}%` : '—'}
                            </span>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>

        {/* Zones blanches (blind spots) */}
        {blindSpots.missingCommunes.length > 0 ? (
          <section className={`${cardClass} p-4 sm:p-5 space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MapPinOff
                  className={`h-4 w-4 shrink-0 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}
                  aria-hidden="true"
                />
                <h3 className={`text-sm font-bold ${primaryText}`}>
                  {isAr ? 'مناطق غير مغطاة (بدون صفحات)' : 'Zones blanches (sans page suivie)'}
                </h3>
                <span className={`text-xs tabular-nums ${subtleText}`}>
                  · {blindSpots.missingCas.length} CA · {blindSpots.missingCommunes.length}{' '}
                  {isAr ? 'بلدية' : 'communes'}
                </span>
              </div>
              {blindSpots.missingCommunes.length > 12 ? (
                <button
                  type="button"
                  onClick={() => setShowAllBlindSpots((prev) => !prev)}
                  className={`text-xs font-semibold cursor-pointer ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                >
                  {showAllBlindSpots
                    ? isAr
                      ? 'عرض أقل'
                      : 'Réduire'
                    : isAr
                      ? `عرض الكل (${blindSpots.missingCommunes.length})`
                      : `Voir les ${blindSpots.missingCommunes.length}`}
                </button>
              ) : null}
            </div>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              {visibleBlindCommunes.map((item, idx) => (
                <React.Fragment key={`${item.caId}::${item.commune}`}>
                  {idx > 0 ? ' · ' : ''}
                  <span>{item.commune}</span>
                </React.Fragment>
              ))}
              {!showAllBlindSpots && blindSpots.missingCommunes.length > 12
                ? ` · +${blindSpots.missingCommunes.length - 12}`
                : ''}
            </p>
          </section>
        ) : null}

        {/* Ranked Social Pages Table / List */}
        <section className={`${cardClass} overflow-hidden`}>
          <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5 sm:px-5 ${dividerClass}`}>
            <div className="min-w-0">
              <h3 className={`text-sm font-bold ${primaryText}`}>
                {isAr ? 'ترتيب الصفحات الاجتماعية' : 'Classement des pages sociales'}{' '}
                <span className={`font-normal tabular-nums ${subtleText}`}>
                  ({filteredPages.length})
                </span>
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="direction-pages-sort" className={`text-[11px] font-medium ${subtleText}`}>
                {isAr ? 'ترتيب:' : 'Trier par :'}
              </label>
              <select
                id="direction-pages-sort"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className={`${inputClass} text-xs py-1.5`}
              >
                <option value="reported">{isAr ? 'الأكثر بلاغات' : 'Plus de signalements'}</option>
                <option value="untreated">{isAr ? 'الأكثر تأخراً' : 'Plus de non traités'}</option>
                <option value="rate">{isAr ? 'أعلى نسبة معالجة' : 'Meilleur taux'}</option>
                <option value="recent">{isAr ? 'الأحدث نشاطاً' : 'Activité récente'}</option>
                <option value="name">{isAr ? 'الاسم (أ-ي)' : 'Nom (A-Z)'}</option>
              </select>
            </div>
          </div>

          {filteredPages.length === 0 ? (
            <div className="px-5 py-10 text-center space-y-3">
              <p className={`text-sm font-semibold ${primaryText}`}>
                {isAr
                  ? 'لا توجد صفحات تطابق هذه الفلاتر.'
                  : 'Aucune page ne correspond à vos filtres.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                      isDark
                        ? 'border-white/15 text-slate-200 hover:bg-white/10'
                        : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {isAr ? 'إعادة تعيين الفلاتر' : 'Réinitialiser les filtres'}
                  </button>
                ) : null}
                {hasDateFilter && onResetDateFilter ? (
                  <button
                    type="button"
                    onClick={onResetDateFilter}
                    className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                      isDark
                        ? 'border-[#7aa7ff]/35 text-[#9bc0ff] hover:bg-[#0b3a8f]/20'
                        : 'border-[#0b3a8f]/30 text-[#0b3a8f] hover:bg-blue-50'
                    }`}
                  >
                    {isAr ? 'عرض كل التواريخ' : 'Toutes les dates'}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className={`border-b text-[11px] font-semibold uppercase tracking-wide ${dividerClass} ${subtleText}`}>
                      <th className="px-5 py-3 text-start">{isAr ? 'الصفحة' : 'Page'}</th>
                      <th className="px-3 py-3 text-start">{isAr ? 'الإقليم' : 'Territoire'}</th>
                      <th className="px-3 py-3 text-start">{isAr ? 'المنصة' : 'Plateforme'}</th>
                      <th className="px-3 py-3 text-end">{isAr ? 'البلاغات' : 'Signalés'}</th>
                      <th className="px-3 py-3 text-end">{isAr ? 'معالجة' : 'Traités'}</th>
                      <th className="px-3 py-3 text-end">{isAr ? 'غير معالجة' : 'Non traités'}</th>
                      {showInterception ? (
                        <th className="px-3 py-3 text-end">{isAr ? 'معترضة' : 'Captés'}</th>
                      ) : null}
                      <th className="px-3 py-3 text-end">{isAr ? 'النسبة' : 'Taux'}</th>
                      <th className="px-5 py-3 text-end">{isAr ? 'الحالة' : 'Activité'}</th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dividerClass}`}>
                    {filteredPages.map((row) => {
                      const safeUrl = isSafeExternalUrl(row.page.pageUrl);
                      return (
                        <tr
                          key={row.page.id}
                          className={isDark ? 'hover:bg-white/[0.03]' : 'hover:bg-slate-50/80'}
                        >
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <div className="min-w-0">
                                <div className={`truncate font-semibold ${primaryText}`}>
                                  {row.page.name}
                                </div>
                                {row.page.handle ? (
                                  <div className={`truncate font-mono text-[11px] ${subtleText}`}>
                                    {row.page.handle}
                                  </div>
                                ) : null}
                              </div>
                              {safeUrl ? (
                                <a
                                  href={row.page.pageUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  referrerPolicy="no-referrer"
                                  aria-label={row.page.name}
                                  className={`shrink-0 rounded-lg p-1 ${
                                    isDark
                                      ? 'text-[#7aa7ff] hover:bg-white/10'
                                      : 'text-[#0b3a8f] hover:bg-slate-200/70'
                                  }`}
                                >
                                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                </a>
                              ) : null}
                            </div>
                          </td>
                          <td className={`px-3 py-3 ${mutedText}`}>
                            <div className="font-medium">
                              {isAr ? row.caLabelAr : row.caLabelFr}
                            </div>
                            <div className={`text-[11px] ${subtleText}`}>
                              {row.page.commune || (isAr ? 'كل بلديات المقاطعة' : 'Toute la CA')}
                            </div>
                          </td>
                          <td className={`px-3 py-3 whitespace-nowrap ${mutedText}`}>
                            {row.platformLabel}
                          </td>
                          <td className={`px-3 py-3 text-end font-bold tabular-nums ${primaryText}`}>
                            {row.reported}
                          </td>
                          <td className={`px-3 py-3 text-end font-semibold tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                            {row.treated}
                          </td>
                          <td className={`px-3 py-3 text-end font-semibold tabular-nums ${row.untreated > 0 ? (isDark ? 'text-rose-300' : 'text-red-700') : subtleText}`}>
                            {row.untreated}
                          </td>
                          {showInterception ? (
                            <td className={`px-3 py-3 text-end font-semibold tabular-nums ${row.captured > 0 ? (isDark ? 'text-amber-300' : 'text-amber-700') : subtleText}`}>
                              {row.captured}
                            </td>
                          ) : null}
                          <td className="px-3 py-3 text-end tabular-nums">
                            <div className="inline-flex items-center gap-2">
                              <div className={`h-1.5 w-12 overflow-hidden rounded-full ${isDark ? 'bg-white/10' : 'bg-slate-200'}`}>
                                <div
                                  className={`h-full rounded-full ${getRateBarColor(row.rate, row.reported)}`}
                                  style={{ width: `${row.reported > 0 ? Math.min(100, row.rate) : 0}%` }}
                                />
                              </div>
                              <span className={`w-10 font-semibold ${getRateColor(row.rate, row.reported, isDark)}`}>
                                {row.reported > 0 ? `${Math.round(row.rate)}%` : '—'}
                              </span>
                            </div>
                          </td>
                          <td className={`px-5 py-3 text-end whitespace-nowrap text-[11px] font-medium ${row.isActive ? (isDark ? 'text-emerald-300' : 'text-emerald-700') : subtleText}`}>
                            {row.isActive ? (isAr ? 'نشطة' : 'Active') : (isAr ? 'غير نشطة' : 'Inactive')}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Stacked Rows */}
              <ul className={`divide-y md:hidden ${dividerClass}`}>
                {filteredPages.map((row) => {
                  const safeUrl = isSafeExternalUrl(row.page.pageUrl);
                  return (
                    <li key={row.page.id} className="px-4 py-3.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className={`truncate text-sm font-semibold ${primaryText}`}>
                            {row.page.name}
                          </div>
                          <div className={`text-[11px] ${subtleText}`}>
                            {row.platformLabel} · {isAr ? row.caLabelAr : row.caLabelFr}
                            {row.page.commune ? ` · ${row.page.commune}` : ''}
                          </div>
                        </div>
                        {safeUrl ? (
                          <a
                            href={row.page.pageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            referrerPolicy="no-referrer"
                            aria-label={row.page.name}
                            className={`shrink-0 rounded-lg p-1.5 ${
                              isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                            }`}
                          >
                            <ExternalLink className="h-4 w-4" aria-hidden="true" />
                          </a>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
                        <span className={mutedText}>
                          <strong className={primaryText}>{row.reported}</strong>{' '}
                          {isAr ? 'بلاغ' : 'sig.'} ·{' '}
                          <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                            {row.treated} {isAr ? 'معالج' : 'tr.'}
                          </span>{' '}
                          ·{' '}
                          <span className={isDark ? 'text-rose-300' : 'text-red-700'}>
                            {row.untreated} {isAr ? 'معلق' : 'att.'}
                          </span>
                        </span>
                        <span className={`font-bold ${getRateColor(row.rate, row.reported, isDark)}`}>
                          {row.reported > 0 ? `${Math.round(row.rate)}%` : '—'}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </div>
    );
  }
);

DirectionPagesScreen.displayName = 'DirectionPagesScreen';
