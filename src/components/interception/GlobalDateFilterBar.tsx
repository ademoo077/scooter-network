import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  X,
} from 'lucide-react';
import type { AnomalyRecord } from '../../types/anomaly';
import {
  formatIsoToFr,
  getCalendarPresetRange,
  parseFrDateToIso,
  type CalendarDatePreset,
} from '../../utils/aggregateReport';

export interface GlobalDateFilterState {
  dateFrom: string; // YYYY-MM-DD or ''
  dateTo: string;   // YYYY-MM-DD or ''
}

export const EMPTY_DATE_FILTER: GlobalDateFilterState = {
  dateFrom: '',
  dateTo: '',
};

/**
 * Filter anomalies by exact date or inclusive date range (YYYY-MM-DD).
 * Uses reportedAt first (repo convention), falling back to createdAt ISO date.
 */
export function filterAnomaliesByGlobalDate(
  records: AnomalyRecord[],
  filter: GlobalDateFilterState
): AnomalyRecord[] {
  const { dateFrom, dateTo } = filter;
  if (!dateFrom && !dateTo) return records;

  const hasBoth = Boolean(dateFrom && dateTo);
  const from = hasBoth ? (dateFrom <= dateTo ? dateFrom : dateTo) : dateFrom;
  const to = hasBoth ? (dateFrom <= dateTo ? dateTo : dateFrom) : dateTo;

  return records.filter((rec) => {
    const iso =
      parseFrDateToIso(rec.reportedAt) ??
      (rec.createdAt ? parseFrDateToIso(rec.createdAt.slice(0, 10)) : null);
    if (!iso) return false;
    if (from && iso < from) return false;
    if (to && iso > to) return false;
    return true;
  });
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getTodayIsoLocal(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatGlobalDateFilterLabel(
  filter: GlobalDateFilterState,
  isAr: boolean
): string {
  if (!filter.dateFrom && !filter.dateTo) {
    return isAr ? 'كل التواريخ' : 'Toutes les dates';
  }
  if (filter.dateFrom && filter.dateTo && filter.dateFrom === filter.dateTo) {
    const fr = formatIsoToFr(filter.dateFrom);
    return fr || filter.dateFrom;
  }
  if (filter.dateFrom && filter.dateTo) {
    const [a, b] =
      filter.dateFrom <= filter.dateTo
        ? [filter.dateFrom, filter.dateTo]
        : [filter.dateTo, filter.dateFrom];
    return `${formatIsoToFr(a)} → ${formatIsoToFr(b)}`;
  }
  if (filter.dateFrom) {
    return isAr
      ? `من ${formatIsoToFr(filter.dateFrom)}`
      : `Depuis le ${formatIsoToFr(filter.dateFrom)}`;
  }
  return isAr
    ? `حتى ${formatIsoToFr(filter.dateTo)}`
    : `Jusqu'au ${formatIsoToFr(filter.dateTo)}`;
}

interface GlobalDateFilterBarProps {
  value: GlobalDateFilterState;
  onChange: (next: GlobalDateFilterState) => void;
  totalCount: number;
  matchedCount: number;
  allAnomalies: AnomalyRecord[];
  darkMode: boolean;
  isAr: boolean;
}

export const GlobalDateFilterBar: React.FC<GlobalDateFilterBarProps> = React.memo(({
  value,
  onChange,
  totalCount,
  matchedCount,
  allAnomalies,
  darkMode,
  isAr,
}) => {
  const prefersReduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'single' | 'range'>(() =>
    value.dateFrom && value.dateTo && value.dateFrom !== value.dateTo
      ? 'range'
      : 'single'
  );
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const isActive = Boolean(value.dateFrom || value.dateTo);
  const isSingleDay =
    Boolean(value.dateFrom) && value.dateFrom === value.dateTo;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onClickOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onClickOutside);
    };
  }, [open]);

  const applyPreset = (preset: CalendarDatePreset) => {
    const range = getCalendarPresetRange(preset, allAnomalies);
    setMode(range.dateFrom === range.dateTo ? 'single' : 'range');
    onChange(range);
  };

  const handleStepDay = (delta: number) => {
    const base = value.dateFrom || getTodayIsoLocal();
    const next = shiftIsoDate(base, delta);
    setMode('single');
    onChange({ dateFrom: next, dateTo: next });
  };

  const handleReset = () => {
    onChange(EMPTY_DATE_FILTER);
  };

  const presets: Array<{ id: CalendarDatePreset; fr: string; ar: string }> = [
    { id: 'today', fr: "Aujourd'hui", ar: 'اليوم' },
    { id: 'yesterday', fr: 'Hier', ar: 'أمس' },
    { id: 'last_7_days', fr: '7 jours', ar: '7 أيام' },
    { id: 'last_30_days', fr: '30 jours', ar: '30 يوماً' },
    { id: 'current_week', fr: 'Semaine', ar: 'الأسبوع' },
    { id: 'current_month', fr: 'Ce mois', ar: 'هذا الشهر' },
    { id: 'previous_month', fr: 'Mois préc.', ar: 'الشهر الماضي' },
  ];

  const inputCls = darkMode
    ? 'min-h-10 w-full rounded-xl border border-white/[0.15] bg-[#050f1e]/90 px-3 text-xs font-mono text-slate-50 focus:border-[#7aa7ff] focus:outline-none focus:ring-2 focus:ring-[#7aa7ff]/25 [color-scheme:dark]'
    : 'min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-mono text-slate-900 focus:border-[#0b3a8f] focus:outline-none focus:ring-2 focus:ring-[#0b3a8f]/15';

  const label = formatGlobalDateFilterLabel(value, isAr);

  return (
    <div ref={popoverRef} className="relative">
      <div className="flex w-full items-center gap-1.5 sm:w-auto">
        {isSingleDay && (
          <button
            type="button"
            onClick={() => handleStepDay(-1)}
            aria-label={isAr ? 'اليوم السابق' : 'Jour précédent'}
            title={isAr ? 'اليوم السابق' : 'Jour précédent'}
            className={`inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer sm:h-9 sm:w-8 ${
              darkMode
                ? 'border-[#7aa7ff]/35 bg-[#0b3a8f]/25 text-[#a8c8ff] hover:bg-[#0b3a8f]/45'
                : 'border-[#0b3a8f]/30 bg-[#0b3a8f]/10 text-[#0b3a8f] hover:bg-[#0b3a8f]/15'
            }`}
          >
            <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={isAr ? 'تصفية حسب التاريخ' : 'Filtrer par date'}
          className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-colors duration-150 cursor-pointer whitespace-nowrap sm:min-h-9 sm:flex-none sm:justify-start ${
            isActive
              ? darkMode
                ? 'border-[#7aa7ff]/55 bg-[#0b3a8f]/45 text-white sm:bg-[#0b3a8f]/35 sm:shadow-[0_0_20px_-8px_rgba(122,167,255,0.65)]'
                : 'border-[#0b3a8f]/45 bg-[#0b3a8f]/10 text-[#0b3a8f]'
              : darkMode
                ? 'border-white/[0.12] bg-[#09182b] text-slate-200 hover:bg-white/[0.1] hover:border-white/[0.22] sm:bg-white/[0.04]'
                : 'border-slate-200/90 bg-white text-slate-700 hover:bg-slate-100'
          }`}
        >
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[#7aa7ff]" aria-hidden="true" />
          <span className="truncate">{label}</span>
          {isActive && (
            <span
              className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums leading-none ${
                darkMode
                  ? 'bg-white/15 text-white'
                  : 'bg-[#0b3a8f] text-white'
              }`}
            >
              {matchedCount}
            </span>
          )}
        </button>

        {isSingleDay && (
          <button
            type="button"
            onClick={() => handleStepDay(1)}
            aria-label={isAr ? 'اليوم التالي' : 'Jour suivant'}
            title={isAr ? 'اليوم التالي' : 'Jour suivant'}
            className={`inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer sm:h-9 sm:w-8 ${
              darkMode
                ? 'border-[#7aa7ff]/35 bg-[#0b3a8f]/25 text-[#a8c8ff] hover:bg-[#0b3a8f]/45'
                : 'border-[#0b3a8f]/30 bg-[#0b3a8f]/10 text-[#0b3a8f] hover:bg-[#0b3a8f]/15'
            }`}
          >
            <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
          </button>
        )}

        {isActive && (
          <button
            type="button"
            onClick={handleReset}
            aria-label={isAr ? 'إلغاء فلتر التاريخ' : 'Effacer le filtre de date'}
            title={isAr ? 'عرض كل التواريخ' : 'Afficher toutes les dates'}
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-colors cursor-pointer sm:h-9 sm:w-9 ${
              darkMode
                ? 'border-white/[0.12] bg-[#09182b] text-slate-300 hover:border-rose-400/50 hover:bg-rose-500/15 hover:text-rose-200 sm:bg-white/[0.05]'
                : 'border-slate-200 bg-white text-slate-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700'
            }`}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Floating blurred date picker panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: 4, scale: 0.97 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={`fixed inset-x-3 top-16 z-50 mx-auto max-h-[82dvh] w-auto max-w-md overflow-y-auto rounded-2xl border p-4 shadow-2xl sm:absolute sm:inset-x-auto sm:end-0 sm:top-11 sm:mx-0 sm:max-h-none sm:w-[340px] sm:overflow-visible sm:backdrop-blur-2xl ${
              darkMode
                ? 'border-white/[0.14] bg-[#08172b] sm:bg-[#08172b]/96 text-slate-100'
                : 'border-slate-200 bg-white sm:bg-white/98 text-slate-950'
            }`}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#7aa7ff]" aria-hidden="true" />
                <span className="text-xs font-bold">
                  {isAr ? 'تصفية شاملة حسب التاريخ' : 'Filtrer par date (global)'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={isAr ? 'إغلاق' : 'Fermer'}
                className={`rounded-lg p-1 cursor-pointer ${
                  darkMode ? 'text-slate-400 hover:bg-white/10' : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <p className={`mb-3 text-[11px] leading-snug ${darkMode ? 'text-slate-400' : 'text-slate-600'}`}>
              {isAr
                ? 'يُطبّق على الاستقبال، الإحصائيات، السجل، الخريطة، الملخص والصفحات.'
                : 'S’applique partout : Accueil, Stats, Registre, Carte, Synthèse et Pages.'}
            </p>

            {/* Mode Switcher: Exact day vs Date range */}
            <div
              className={`mb-3 grid grid-cols-2 rounded-xl border p-1 ${
                darkMode
                  ? 'border-white/[0.1] bg-[#050f1e]/80'
                  : 'border-slate-200 bg-slate-100/80'
              }`}
            >
              {(
                [
                  { id: 'single', fr: 'Date exacte', ar: 'تاريخ محدد' },
                  { id: 'range', fr: 'Plage (du → au)', ar: 'فترة (من ← إلى)' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setMode(m.id);
                    if (m.id === 'single' && value.dateFrom && value.dateTo !== value.dateFrom) {
                      onChange({ dateFrom: value.dateFrom, dateTo: value.dateFrom });
                    }
                  }}
                  className={`min-h-8 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    mode === m.id
                      ? darkMode
                        ? 'bg-[#0b3a8f] text-white shadow-sm'
                        : 'bg-white text-[#0b3a8f] shadow-sm'
                      : darkMode
                        ? 'text-slate-400 hover:text-white'
                        : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {isAr ? m.ar : m.fr}
                </button>
              ))}
            </div>

            {/* Inputs */}
            {mode === 'single' ? (
              <div className="mb-3 space-y-2">
                <label className={`block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                  {isAr ? 'اختر أي تاريخ' : 'Choisir n’importe quelle date'}
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStepDay(-1)}
                    aria-label={isAr ? 'اليوم السابق' : 'Jour précédent'}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border cursor-pointer ${
                      darkMode
                        ? 'border-white/[0.13] bg-white/[0.04] hover:bg-white/[0.1]'
                        : 'border-slate-300 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                  </button>
                  <input
                    type="date"
                    value={value.dateFrom}
                    onChange={(e) => {
                      const d = e.target.value;
                      onChange({ dateFrom: d, dateTo: d });
                    }}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => handleStepDay(1)}
                    aria-label={isAr ? 'اليوم التالي' : 'Jour suivant'}
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border cursor-pointer ${
                      darkMode
                        ? 'border-white/[0.13] bg-white/[0.04] hover:bg-white/[0.1]'
                        : 'border-slate-300 bg-white hover:bg-slate-100'
                    }`}
                  >
                    <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="mb-3 grid grid-cols-2 gap-2.5">
                <div>
                  <label className={`mb-1 block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    {isAr ? 'من تاريخ' : 'Du'}
                  </label>
                  <input
                    type="date"
                    value={value.dateFrom}
                    onChange={(e) =>
                      onChange({ ...value, dateFrom: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={`mb-1 block text-[11px] font-semibold ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                    {isAr ? 'إلى تاريخ' : 'Au'}
                  </label>
                  <input
                    type="date"
                    value={value.dateTo}
                    onChange={(e) =>
                      onChange({ ...value, dateTo: e.target.value })
                    }
                    className={inputCls}
                  />
                </div>
              </div>
            )}

            {/* Quick Presets */}
            <div className="mb-3">
              <div className={`mb-1.5 text-[10px] font-bold uppercase tracking-wider ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                {isAr ? 'اختصارات سريعة' : 'Raccourcis'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p) => {
                  const r = getCalendarPresetRange(p.id, allAnomalies);
                  const active =
                    value.dateFrom === r.dateFrom && value.dateTo === r.dateTo;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.id)}
                      className={`min-h-8 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'border-[#7aa7ff] bg-[#0b3a8f] text-white'
                          : darkMode
                            ? 'border-white/[0.1] bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-white'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {isAr ? p.ar : p.fr}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer summary & actions */}
            <div
              className={`flex items-center justify-between gap-2 border-t pt-3 ${
                darkMode ? 'border-white/[0.09]' : 'border-slate-200'
              }`}
            >
              <span className={`font-mono text-[11px] tabular-nums ${darkMode ? 'text-slate-300' : 'text-slate-700'}`}>
                <strong>{matchedCount}</strong> / {totalCount}{' '}
                {isAr ? 'ملف' : 'dossiers'}
              </span>
              <div className="flex items-center gap-2">
                {isActive && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className={`inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                      darkMode
                        ? 'text-slate-300 hover:bg-white/[0.08]'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>{isAr ? 'الكل' : 'Tout voir'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="min-h-8 rounded-lg bg-gradient-to-r from-[#0b3a8f] to-[#1d4ed8] px-3.5 text-[11px] font-bold text-white hover:brightness-110 cursor-pointer"
                >
                  {isAr ? 'تطبيق' : 'OK'}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

GlobalDateFilterBar.displayName = 'GlobalDateFilterBar';
