import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ExternalLink, Globe, Search, AlertCircle, X } from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyRecord,
  CirconscriptionId,
  SocialPageRecord,
  SocialPlatform,
} from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { getCurrentWeekId } from '../../utils/weekCalendar';

interface CaSocialPagesViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies?: AnomalyRecord[];
  isPreview?: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
}

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  facebook: 'Facebook',
  instagram: 'Instagram',
  tiktok: 'TikTok',
  x: 'X',
  autre: 'Autre',
};

const PAGE_BATCH = 30;

type PageSort = 'reported' | 'untreated' | 'week' | 'name';

interface PageCounts {
  reported: number;
  treated: number;
  untreated: number;
  weekReported: number;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const CaSocialPagesView: React.FC<CaSocialPagesViewProps> = ({
  circonscriptionId,
  anomalies = [],
  isPreview = false,
  darkMode,
  lang,
}) => {
  const isAr = lang === 'ar';
  const [pages, setPages] = useState<SocialPageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState<'all' | SocialPlatform>('all');
  const [communeFilter, setCommuneFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<PageSort>('reported');
  const [visibleCount, setVisibleCount] = useState(PAGE_BATCH);

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId) ?? null,
    [circonscriptionId]
  );

  const allowedCommunes = useMemo(
    () => new Set(caDef?.communes ?? []),
    [caDef]
  );

  useEffect(() => {
    setCommuneFilter('all');
  }, [circonscriptionId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    api
      .listSocialPages()
      .then((res) => {
        if (!active) return;
        const scoped = (res.pages ?? []).filter((p) => {
          const circ = (p.circonscription ?? '').trim();
          if (circ !== circonscriptionId) return false;
          const com = (p.commune ?? '').trim();
          if (com && allowedCommunes.size > 0 && !allowedCommunes.has(com)) {
            return false;
          }
          return true;
        });
        setPages(scoped);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg(
            isAr
              ? 'تعذّر تحميل الصفحات الاجتماعية.'
              : 'Impossible de charger les pages sociales.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [circonscriptionId, allowedCommunes, isAr]);

  const previewCountsByPageId = useMemo(() => {
    if (!isPreview) return null;
    const currentWeek = getCurrentWeekId();
    const map = new Map<
      string,
      { reported: number; treated: number; untreated: number; weekReported: number }
    >();
    for (const a of anomalies) {
      if (!a.sourcePageId) continue;
      const cur = map.get(a.sourcePageId) ?? {
        reported: 0,
        treated: 0,
        untreated: 0,
        weekReported: 0,
      };
      cur.reported += 1;
      if (a.status === 'treated') cur.treated += 1;
      else cur.untreated += 1;
      if (a.week === currentWeek) cur.weekReported += 1;
      map.set(a.sourcePageId, cur);
    }
    return map;
  }, [anomalies, isPreview]);

  const availableCommunes = useMemo(() => {
    if (caDef?.communeDetails?.length) return caDef.communeDetails;
    const names = Array.from(
      new Set(pages.map((p) => (p.commune ?? '').trim()).filter(Boolean))
    );
    return names.map((name) => ({ nameFr: name, nameAr: name }));
  }, [caDef, pages]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return pages.filter((p) => {
      if (platform !== 'all' && p.platform !== platform) return false;
      if (communeFilter !== 'all' && (p.commune ?? '').trim() !== communeFilter) {
        return false;
      }
      if (needle) {
        const hay = `${p.name} ${p.handle || ''} ${p.commune} ${p.focus || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [pages, platform, communeFilter, query]);

  const countsFor = (page: SocialPageRecord): PageCounts => {
    if (isPreview) {
      const s = previewCountsByPageId?.get(page.id);
      return {
        reported: s?.reported ?? 0,
        treated: s?.treated ?? 0,
        untreated: s?.untreated ?? 0,
        weekReported: s?.weekReported ?? 0,
      };
    }
    return {
      reported: page.reportedCount ?? 0,
      treated: page.treatedCount ?? 0,
      untreated: page.untreatedCount ?? 0,
      weekReported: page.weekReportedCount ?? 0,
    };
  };

  const sorted = useMemo(() => {
    const withCounts = filtered.map((page) => ({ page, counts: countsFor(page) }));
    const locale = isAr ? 'ar' : 'fr';
    withCounts.sort((a, b) => {
      const byName = a.page.name.localeCompare(b.page.name, locale);
      if (sortBy === 'name') return byName;
      const key: keyof PageCounts =
        sortBy === 'untreated' ? 'untreated' : sortBy === 'week' ? 'weekReported' : 'reported';
      return (
        b.counts[key] - a.counts[key] ||
        b.counts.reported - a.counts.reported ||
        byName
      );
    });
    return withCounts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, sortBy, isAr, isPreview, previewCountsByPageId]);

  useEffect(() => {
    setVisibleCount(PAGE_BATCH);
  }, [platform, communeFilter, query, sortBy, circonscriptionId]);

  const visiblePages = sorted.slice(0, visibleCount);
  const remainingCount = sorted.length - visiblePages.length;

  const panelCls = darkMode
    ? 'border-slate-800 bg-[#0d1d31]/95 text-slate-100'
    : 'border-slate-200 bg-white text-[#0b1b33]';
  const inputCls = darkMode
    ? 'border-slate-700/80 bg-[#07111f] text-slate-100 placeholder:text-slate-500 focus:border-sky-400'
    : 'border-slate-300 bg-white text-[#0b1b33] placeholder:text-slate-400 focus:border-[#0b3a8f]';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-[#5b6b82]';

  if (loading) {
    return (
      <div className={`rounded-2xl border p-12 text-center text-sm ${panelCls}`}>
        {isAr
          ? 'جاري تحميل الصفحات الاجتماعية...'
          : 'Chargement des pages sociales...'}
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div
        className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
          darkMode
            ? 'border-red-500/50 bg-red-500/10 text-red-300'
            : 'border-red-200 bg-red-50 text-red-700'
        }`}
      >
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{errorMsg}</span>
      </div>
    );
  }

  const caTitle = caDef
    ? isAr
      ? caDef.labelAr
      : caDef.label
    : circonscriptionId;

  return (
    <div className="space-y-4">
      {/* Header / Read-only Filter Bar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 sm:px-5 ${panelCls}`}>
        <div>
          <h2 className="text-base font-bold tracking-tight">
            {isAr
              ? `الصفحات الاجتماعية — ${caTitle}`
              : `Pages sociales — ${caTitle}`}
          </h2>
          <p className={`mt-0.5 text-xs ${mutedCls}`}>
            <span className={`font-mono font-bold tabular-nums ${darkMode ? 'text-slate-100' : 'text-[#0b1b33]'}`}>
              {filtered.length}
            </span>
            {filtered.length !== pages.length && (
              <>
                {' / '}
                <span className="font-mono tabular-nums">{pages.length}</span>
              </>
            )}{' '}
            {isAr
              ? 'صفحة تابعة للمقاطعة · قراءة فقط'
              : `page${filtered.length > 1 ? 's' : ''} rattachée${filtered.length > 1 ? 's' : ''} à la CA · consultation seule`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              className={`pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedCls}`}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAr ? 'بحث...' : 'Rechercher...'}
              className={`min-h-9 rounded-lg border py-1.5 pe-7 ps-8 text-xs focus:outline-none ${inputCls}`}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={isAr ? 'مسح' : 'Effacer'}
                className={`absolute end-2 top-1/2 -translate-y-1/2 cursor-pointer ${mutedCls} hover:opacity-100`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {availableCommunes.length > 1 && (
            <select
              value={communeFilter}
              onChange={(e) => setCommuneFilter(e.target.value)}
              aria-label={isAr ? 'البلدية' : 'Commune'}
              className={`min-h-9 cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputCls}`}
            >
              <option value="all">
                {isAr ? 'كل البلديات' : 'Toutes les communes'}
              </option>
              {availableCommunes.map((c) => (
                <option key={c.nameFr} value={c.nameFr}>
                  {isAr ? c.nameAr : c.nameFr}
                </option>
              ))}
            </select>
          )}

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as PageSort)}
            aria-label={isAr ? 'الترتيب' : 'Trier'}
            className={`min-h-9 cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-semibold focus:outline-none ${inputCls}`}
          >
            <option value="reported">
              {isAr ? 'الأكثر تبليغاً أولاً' : 'Les plus signalées'}
            </option>
            <option value="untreated">
              {isAr ? 'الأكثر غير معالج' : 'Le plus de non traités'}
            </option>
            <option value="week">
              {isAr ? 'الأكثر هذا الأسبوع' : 'Les plus actives cette semaine'}
            </option>
            <option value="name">{isAr ? 'حسب الاسم' : 'Par nom (A → Z)'}</option>
          </select>

          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as 'all' | SocialPlatform)}
            aria-label={isAr ? 'المنصة' : 'Plateforme'}
            className={`min-h-9 cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs focus:outline-none ${inputCls}`}
          >
            <option value="all">{isAr ? 'كل المنصات' : 'Toutes plateformes'}</option>
            {(['facebook', 'instagram', 'tiktok', 'x', 'autre'] as const).map((pl) => (
              <option key={pl} value={pl}>
                {PLATFORM_LABELS[pl]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pages Grid */}
      {filtered.length === 0 ? (
        <div className={`rounded-2xl border p-10 text-center ${panelCls}`}>
          <Globe className={`mx-auto h-7 w-7 opacity-50 ${mutedCls}`} />
          <p className="mt-2 text-sm font-semibold">
            {isAr
              ? 'لا توجد صفحات مسجلة لهذه المقاطعة.'
              : 'Aucune page sociale rattachée à cette circonscription.'}
          </p>
          {(query || platform !== 'all' || communeFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setPlatform('all');
                setCommuneFilter('all');
              }}
              className={`mt-3 cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${inputCls}`}
            >
              {isAr ? 'إعادة ضبط الفلاتر' : 'Réinitialiser les filtres'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visiblePages.map(({ page, counts }) => {
              const safeUrl = isSafeHttpUrl(page.pageUrl);
              const { reported, treated, untreated, weekReported } = counts;
              return (
                <article
                  key={page.id}
                  className={`ca-card-lift flex flex-col rounded-2xl border p-4 ${panelCls}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold">{page.name}</h3>
                      <p className={`mt-0.5 text-xs ${mutedCls}`}>
                        {PLATFORM_LABELS[page.platform] || page.platform}
                        {page.commune ? ` · ${page.commune}` : ''}
                      </p>
                    </div>
                    {safeUrl && (
                      <a
                        href={page.pageUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={isAr ? 'فتح الصفحة' : 'Ouvrir la page'}
                        className={`shrink-0 rounded-lg border p-1.5 transition-colors ${
                          darkMode
                            ? 'border-slate-700 text-sky-400 hover:bg-slate-800'
                            : 'border-slate-300 text-[#0b3a8f] hover:bg-slate-100'
                        }`}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>

                  {page.focus && (
                    <p className={`mt-2 line-clamp-2 text-xs leading-relaxed ${mutedCls}`}>
                      {page.focus}
                    </p>
                  )}

                  {/* Signalement-only metrics (NO interception counters) */}
                  <div
                    className={`mt-auto grid grid-cols-4 gap-2 border-t pt-3 text-center font-mono tabular-nums ${
                      darkMode ? 'border-slate-800' : 'border-slate-200'
                    }`}
                  >
                    <div>
                      <p className={`font-sans text-[10px] ${mutedCls}`}>
                        {isAr ? 'الإجمالي' : 'Signalés'}
                      </p>
                      <p className="text-sm font-bold">{reported}</p>
                    </div>
                    <div>
                      <p className={`font-sans text-[10px] ${mutedCls}`}>
                        {isAr ? 'معالج' : 'Traités'}
                      </p>
                      <p className={`text-sm font-bold ${darkMode ? 'text-emerald-400' : 'text-emerald-700'}`}>
                        {treated}
                      </p>
                    </div>
                    <div>
                      <p className={`font-sans text-[10px] ${mutedCls}`}>
                        {isAr ? 'متبقٍ' : 'Non tr.'}
                      </p>
                      <p className={`text-sm font-bold ${darkMode ? 'text-red-400' : 'text-red-700'}`}>
                        {untreated}
                      </p>
                    </div>
                    <div>
                      <p className={`font-sans text-[10px] ${mutedCls}`}>
                        {isAr ? 'الأسبوع' : 'Sem.'}
                      </p>
                      <p className={`text-sm font-bold ${darkMode ? 'text-sky-400' : 'text-[#0b3a8f]'}`}>
                        {weekReported}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
          {remainingCount > 0 && (
            <div className="flex flex-col items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + PAGE_BATCH)}
                className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-4 text-xs font-bold transition-colors ${inputCls}`}
              >
                <ChevronDown className="h-4 w-4" />
                {isAr
                  ? `عرض المزيد (${Math.min(PAGE_BATCH, remainingCount)})`
                  : `Afficher plus (${Math.min(PAGE_BATCH, remainingCount)})`}
              </button>
              <span className={`font-mono text-[11px] tabular-nums ${mutedCls}`}>
                {visiblePages.length} / {sorted.length}
              </span>
            </div>
          )}
        </>
      )}
    </div>
  );
};

