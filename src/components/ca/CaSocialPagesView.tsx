import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Globe, Search, AlertCircle } from 'lucide-react';
import type { SocialPageRecord, SocialPlatform } from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';

interface CaSocialPagesViewProps {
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

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const CaSocialPagesView: React.FC<CaSocialPagesViewProps> = ({
  darkMode,
  lang,
}) => {
  const [pages, setPages] = useState<SocialPageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState<'all' | SocialPlatform>('all');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMsg(null);
    api
      .listSocialPages()
      .then((res) => {
        if (!active) return;
        setPages(res.pages);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError) {
          setErrorMsg(err.message);
        } else {
          setErrorMsg(
            lang === 'ar'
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
  }, [lang]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return pages.filter((p) => {
      if (platform !== 'all' && p.platform !== platform) return false;
      if (needle) {
        const hay = `${p.name} ${p.handle || ''} ${p.commune} ${p.focus || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [pages, platform, query]);

  const panelCls = darkMode
    ? 'border-slate-800 bg-[#0f2036] text-slate-100'
    : 'border-slate-200 bg-white text-slate-900';
  const inputCls = darkMode
    ? 'border-slate-700 bg-[#07111f] text-slate-100 placeholder:text-slate-500 focus:border-sky-400'
    : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-sky-600';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-500';

  if (loading) {
    return (
      <div className={`border p-12 text-center text-sm ${panelCls}`}>
        {lang === 'ar'
          ? 'جاري تحميل الصفحات الاجتماعية...'
          : 'Chargement des pages sociales...'}
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="flex items-center gap-2 border border-red-500/50 bg-red-500/10 px-4 py-3 text-xs font-medium text-red-300">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{errorMsg}</span>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header / Read-only Filter Bar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 border p-4 ${panelCls}`}>
        <div>
          <h2 className="text-base font-bold tracking-tight">
            {lang === 'ar'
              ? 'الصفحات الاجتماعية للمقاطعة'
              : 'Pages sociales de la circonscription'}
          </h2>
          <p className={`mt-0.5 text-xs ${mutedCls}`}>
            {lang === 'ar'
              ? 'قراءة فقط · إحصائيات التبليغات المؤكدة حصراً'
              : 'Consultation seule · compteurs basés uniquement sur les signalements confirmés'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className={`pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedCls}`}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث...' : 'Rechercher...'}
              className={`border py-1.5 pe-3 ps-8 text-xs focus:outline-none ${inputCls}`}
            />
          </div>

          <select
            value={platform}
            onChange={(e) => setPlatform(e.target.value as 'all' | SocialPlatform)}
            aria-label={lang === 'ar' ? 'المنصة' : 'Plateforme'}
            className={`border px-2.5 py-1.5 text-xs focus:outline-none ${inputCls}`}
          >
            <option value="all">{lang === 'ar' ? 'كل المنصات' : 'Toutes plateformes'}</option>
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
        <div className={`border p-10 text-center ${panelCls}`}>
          <Globe className={`mx-auto h-7 w-7 opacity-50 ${mutedCls}`} />
          <p className="mt-2 text-sm font-semibold">
            {lang === 'ar'
              ? 'لا توجد صفحات مسجلة في هذا النطاق.'
              : 'Aucune page sociale référencée pour cette sélection.'}
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((page) => {
            const safeUrl = isSafeHttpUrl(page.pageUrl);
            const reported = page.reportedCount ?? 0;
            const treated = page.treatedCount ?? 0;
            const untreated = page.untreatedCount ?? 0;
            const weekReported = page.weekReportedCount ?? 0;
            return (
              <article
                key={page.id}
                className={`flex flex-col border p-4 ${panelCls}`}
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
                      aria-label={lang === 'ar' ? 'فتح الصفحة' : 'Ouvrir la page'}
                      className={`shrink-0 border p-1.5 transition-colors ${
                        darkMode
                          ? 'border-slate-700 text-sky-400 hover:bg-slate-800'
                          : 'border-slate-300 text-sky-600 hover:bg-slate-100'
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
                      {lang === 'ar' ? 'الإجمالي' : 'Signalés'}
                    </p>
                    <p className="text-sm font-bold">{reported}</p>
                  </div>
                  <div>
                    <p className={`font-sans text-[10px] ${mutedCls}`}>
                      {lang === 'ar' ? 'معالج' : 'Traités'}
                    </p>
                    <p className="text-sm font-bold text-emerald-400">{treated}</p>
                  </div>
                  <div>
                    <p className={`font-sans text-[10px] ${mutedCls}`}>
                      {lang === 'ar' ? 'متبقٍ' : 'Non tr.'}
                    </p>
                    <p className="text-sm font-bold text-red-400">{untreated}</p>
                  </div>
                  <div>
                    <p className={`font-sans text-[10px] ${mutedCls}`}>
                      {lang === 'ar' ? 'الأسبوع' : 'Sem.'}
                    </p>
                    <p className="text-sm font-bold text-sky-400">{weekReported}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
