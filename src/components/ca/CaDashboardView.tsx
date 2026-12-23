import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Eye,
  AlertTriangle,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type { AnomalyRecord, CirconscriptionId } from '../../types/anomaly';
import { AuthImg } from '../ui';

interface CaDashboardViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies: AnomalyRecord[];
  canTreat: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onOpenRecord: (record: AnomalyRecord) => void;
  onOpenRegistry: (commune?: string) => void;
}

interface DrilldownState {
  title: string;
  subtitle: string;
  items: AnomalyRecord[];
}

function getTileTone(total: number, rate: number, darkMode: boolean): string {
  if (total === 0) {
    return darkMode
      ? 'border-slate-800 bg-[#081322] text-slate-400'
      : 'border-slate-200 bg-slate-50 text-slate-500';
  }
  if (rate >= 80) {
    return darkMode
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-100 hover:border-emerald-400/70'
      : 'border-emerald-300 bg-emerald-50 text-emerald-950 hover:border-emerald-400';
  }
  if (rate >= 45) {
    return darkMode
      ? 'border-amber-500/40 bg-amber-500/10 text-amber-100 hover:border-amber-400/70'
      : 'border-amber-300 bg-amber-50 text-amber-950 hover:border-amber-400';
  }
  return darkMode
    ? 'border-red-500/40 bg-red-500/10 text-red-100 hover:border-red-400/70'
    : 'border-red-300 bg-red-50 text-red-950 hover:border-red-400';
}

function getRateBarColor(total: number, rate: number): string {
  if (total === 0) return 'bg-slate-600/40';
  if (rate >= 80) return 'bg-emerald-500';
  if (rate >= 45) return 'bg-amber-500';
  return 'bg-red-500';
}

export const CaDashboardView: React.FC<CaDashboardViewProps> = ({
  circonscriptionId,
  anomalies,
  canTreat,
  darkMode,
  lang,
  onOpenRecord,
  onOpenRegistry,
}) => {
  const [drilldown, setDrilldown] = useState<DrilldownState | null>(null);

  useEffect(() => {
    if (!drilldown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrilldown(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drilldown]);

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId) ?? null,
    [circonscriptionId]
  );

  // Strict commune stats including 0-count communes
  const communeRows = useMemo(() => {
    const details = caDef?.communeDetails ?? [];
    return details.map((c) => {
      const items = anomalies.filter((a) => a.commune === c.nameFr);
      const total = items.length;
      const treated = items.filter((a) => a.status === 'treated').length;
      const inProgress = items.filter((a) => a.status === 'in_progress').length;
      const untreated = items.filter((a) => a.status === 'untreated').length;
      const rate = total > 0 ? (treated / total) * 100 : 0;
      return {
        nameFr: c.nameFr,
        nameAr: c.nameAr,
        total,
        treated,
        inProgress,
        untreated,
        rate,
        items,
      };
    });
  }, [caDef, anomalies]);

  const epicRows = useMemo(() => {
    const map = new Map<string, AnomalyRecord[]>();
    for (const a of anomalies) {
      const key = a.epic || 'AUTRE';
      const arr = map.get(key) ?? [];
      arr.push(a);
      map.set(key, arr);
    }
    return Array.from(map.entries())
      .map(([epic, items]) => {
        const total = items.length;
        const treated = items.filter((a) => a.status === 'treated').length;
        const untreated = items.filter((a) => a.status === 'untreated').length;
        return {
          epic,
          total,
          treated,
          untreated,
          rate: total > 0 ? (treated / total) * 100 : 0,
          items,
        };
      })
      .sort((a, b) => b.total - a.total || a.epic.localeCompare(b.epic));
  }, [anomalies]);

  const typeRows = useMemo(() => {
    const map = new Map<string, AnomalyRecord[]>();
    for (const a of anomalies) {
      const key = a.type;
      const arr = map.get(key) ?? [];
      arr.push(a);
      map.set(key, arr);
    }
    return Array.from(map.entries())
      .map(([typeId, items]) => {
        const meta = ANOMALY_TYPES.find((t) => t.id === typeId);
        const total = items.length;
        const treated = items.filter((a) => a.status === 'treated').length;
        const untreated = items.filter((a) => a.status === 'untreated').length;
        return {
          typeId,
          label: lang === 'ar' ? meta?.labelAr || typeId : meta?.labelFr || typeId,
          shortLabel:
            lang === 'ar'
              ? meta?.shortLabelAr || meta?.labelAr || typeId
              : meta?.labelFr || typeId,
          color: meta?.color || '#38bdf8',
          total,
          treated,
          untreated,
          rate: total > 0 ? (treated / total) * 100 : 0,
          items,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [anomalies, lang]);

  // Weekly trend chart series (up to last 8 active weeks)
  const weeklyTrend = useMemo(() => {
    const map = new Map<string, { week: string; total: number; treated: number }>();
    for (const a of anomalies) {
      const w = a.week || 'S?';
      const cur = map.get(w) ?? { week: w, total: 0, treated: 0 };
      cur.total += 1;
      if (a.status === 'treated') cur.treated += 1;
      map.set(w, cur);
    }
    return Array.from(map.values())
      .sort((a, b) => a.week.localeCompare(b.week))
      .slice(-8);
  }, [anomalies]);

  const maxWeeklyTotal = useMemo(
    () => Math.max(1, ...weeklyTrend.map((w) => w.total)),
    [weeklyTrend]
  );

  // Commune × Domain cross-table columns (only active macro types)
  const activeTypes = useMemo(() => typeRows.slice(0, 6), [typeRows]);

  const untreatedPreview = useMemo(
    () => anomalies.filter((a) => a.status === 'untreated').slice(0, 6),
    [anomalies]
  );

  const panelCls = darkMode
    ? 'border-slate-800 bg-[#0f2036] text-slate-100'
    : 'border-slate-200 bg-white text-slate-900';
  const dividerCls = darkMode ? 'border-slate-800' : 'border-slate-200';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-500';
  const hoverRowCls = darkMode ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50';

  const openCommuneDrilldown = (row: (typeof communeRows)[number]) => {
    setDrilldown({
      title: lang === 'ar' ? row.nameAr : row.nameFr,
      subtitle: `${row.total} ${lang === 'ar' ? 'تبليغ' : 'signalement(s)'} · ${row.treated} ${lang === 'ar' ? 'معالج' : 'traité(s)'}`,
      items: row.items,
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. Commune Tile Grid (No invented GeoJSON polygons) */}
      <section className={`overflow-hidden rounded-xl border ${panelCls}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}>
          <div>
            <h2 className="text-base font-bold tracking-tight">
              {lang === 'ar'
                ? 'التوزيع حسب البلديات'
                : 'Situation par commune'}
            </h2>
            <p className={`mt-0.5 text-xs ${mutedCls}`}>
              {lang === 'ar'
                ? `${communeRows.length} بلديات في المقاطعة · اضغط على أي بلدية لعرض التفاصيل`
                : `${communeRows.length} communes du périmètre · cliquez sur une tuile pour consulter le détail`}
            </p>
          </div>
          <div className={`flex flex-wrap items-center gap-3 text-[11px] font-medium ${mutedCls}`}>
            <span>≥ 80% {lang === 'ar' ? 'ممتاز' : 'traité'}</span>
            <span aria-hidden="true">·</span>
            <span>45–79% {lang === 'ar' ? 'متوسط' : 'en progression'}</span>
            <span aria-hidden="true">·</span>
            <span>&lt; 45% {lang === 'ar' ? 'أولوية' : 'prioritaire'}</span>
          </div>
        </div>

        <div className="grid gap-3.5 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {communeRows.map((row) => (
            <button
              key={row.nameFr}
              type="button"
              onClick={() => openCommuneDrilldown(row)}
              className={`group flex cursor-pointer flex-col justify-between rounded-xl border p-4 text-start transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md ${getTileTone(
                row.total,
                row.rate,
                darkMode
              )}`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-bold leading-snug">
                    {lang === 'ar' ? row.nameAr : row.nameFr}
                  </p>
                  <span className="font-mono text-lg font-extrabold tabular-nums leading-none">
                    {row.total > 0 ? `${Math.round(row.rate)}%` : '—'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] opacity-75">
                  {lang === 'ar' ? row.nameFr : row.nameAr}
                </p>
              </div>

              <div className="mt-4">
                <div
                  className={`h-1.5 w-full overflow-hidden rounded-full ${
                    darkMode ? 'bg-slate-800' : 'bg-slate-200'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${getRateBarColor(
                      row.total,
                      row.rate
                    )}`}
                    style={{ width: `${row.total > 0 ? Math.max(4, row.rate) : 0}%` }}
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between font-mono text-[11px] tabular-nums opacity-90">
                  <span>
                    {row.total} {lang === 'ar' ? 'إجمالي' : 'total'}
                  </span>
                  <span>
                    {row.treated} {lang === 'ar' ? 'معالج' : 'tr.'} · {row.untreated}{' '}
                    {lang === 'ar' ? 'متبقٍ' : 'n.tr.'}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 2. Breakdowns: EPIC + Domain */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`overflow-hidden rounded-xl border ${panelCls}`}>
          <div className={`border-b px-5 py-3.5 ${dividerCls}`}>
            <h2 className="text-sm font-bold tracking-tight">
              {lang === 'ar' ? 'التوزيع حسب المؤسسات (EPIC)' : 'Répartition par EPIC'}
            </h2>
          </div>
          {epicRows.length === 0 ? (
            <p className={`p-6 text-center text-xs ${mutedCls}`}>
              {lang === 'ar' ? 'لا توجد بيانات متاحة.' : 'Aucun signalement enregistré.'}
            </p>
          ) : (
            <div className={`divide-y ${darkMode ? 'divide-slate-800' : 'divide-slate-200'}`}>
              {epicRows.map((row) => (
                <button
                  key={row.epic}
                  type="button"
                  onClick={() =>
                    setDrilldown({
                      title: row.epic,
                      subtitle: `${row.total} ${lang === 'ar' ? 'تبليغ' : 'signalement(s)'} · ${Math.round(row.rate)}% ${lang === 'ar' ? 'معالج' : 'traité'}`,
                      items: row.items,
                    })
                  }
                  className={`flex w-full items-center gap-4 px-5 py-3 text-start transition-colors ${hoverRowCls}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-bold">{row.epic}</span>
                      <span className={`font-mono tabular-nums ${mutedCls}`}>
                        {row.treated}/{row.total} ({Math.round(row.rate)}%)
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 h-1.5 w-full overflow-hidden ${
                        darkMode ? 'bg-slate-800' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className={`h-full ${getRateBarColor(row.total, row.rate)}`}
                        style={{ width: `${row.rate}%` }}
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className={`overflow-hidden rounded-xl border ${panelCls}`}>
          <div className={`border-b px-5 py-3.5 ${dividerCls}`}>
            <h2 className="text-sm font-bold tracking-tight">
              {lang === 'ar' ? 'التوزيع حسب المجال' : 'Répartition par domaine'}
            </h2>
          </div>
          {typeRows.length === 0 ? (
            <p className={`p-6 text-center text-xs ${mutedCls}`}>
              {lang === 'ar' ? 'لا توجد بيانات متاحة.' : 'Aucun signalement enregistré.'}
            </p>
          ) : (
            <div className={`divide-y ${darkMode ? 'divide-slate-800' : 'divide-slate-200'}`}>
              {typeRows.map((row) => (
                <button
                  key={row.typeId}
                  type="button"
                  onClick={() =>
                    setDrilldown({
                      title: row.label,
                      subtitle: `${row.total} ${lang === 'ar' ? 'تبليغ' : 'signalement(s)'} · ${Math.round(row.rate)}% ${lang === 'ar' ? 'معالج' : 'traité'}`,
                      items: row.items,
                    })
                  }
                  className={`flex w-full items-center gap-4 px-5 py-3 text-start transition-colors ${hoverRowCls}`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-semibold">{row.label}</span>
                      <span className={`shrink-0 font-mono tabular-nums ${mutedCls}`}>
                        {row.treated}/{row.total} ({Math.round(row.rate)}%)
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 h-1.5 w-full overflow-hidden ${
                        darkMode ? 'bg-slate-800' : 'bg-slate-200'
                      }`}
                    >
                      <div
                        className="h-full"
                        style={{
                          width: `${row.rate}%`,
                          backgroundColor: row.color,
                        }}
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 3. Weekly Trend Chart */}
      {weeklyTrend.length > 0 && (
        <section className={`border p-5 ${panelCls}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold tracking-tight">
              {lang === 'ar'
                ? 'التطور الأسبوعي للتبليغات'
                : 'Évolution hebdomadaire'}
            </h2>
            <div className={`flex items-center gap-4 text-[11px] font-medium ${mutedCls}`}>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 bg-sky-500/75" />
                {lang === 'ar' ? 'مسجل' : 'Signalés'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 bg-emerald-500" />
                {lang === 'ar' ? 'معالج' : 'Traités'}
              </span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-8">
            {weeklyTrend.map((w) => {
              const totalH = Math.max(6, Math.round((w.total / maxWeeklyTotal) * 100));
              const treatedH =
                w.total > 0 ? Math.round((w.treated / maxWeeklyTotal) * 100) : 0;
              return (
                <div key={w.week} className="flex flex-col items-center">
                  <div className="flex h-28 w-full items-end justify-center gap-1.5 border-b border-slate-700/40 pb-1">
                    <div
                      title={`${w.week} · Signalés: ${w.total}`}
                      className="w-4 bg-sky-500/70 transition-all duration-300"
                      style={{ height: `${totalH}%` }}
                    />
                    <div
                      title={`${w.week} · Traités: ${w.treated}`}
                      className="w-4 bg-emerald-500 transition-all duration-300"
                      style={{ height: `${treatedH}%` }}
                    />
                  </div>
                  <p className="mt-2 font-mono text-[11px] font-bold tabular-nums">
                    {w.week}
                  </p>
                  <p className={`font-mono text-[10px] tabular-nums ${mutedCls}`}>
                    {w.treated}/{w.total}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Commune × Domain Cross-Table */}
      {activeTypes.length > 0 && (
        <section className={`overflow-hidden rounded-xl border ${panelCls}`}>
          <div className={`border-b px-5 py-3.5 ${dividerCls}`}>
            <h2 className="text-sm font-bold tracking-tight">
              {lang === 'ar'
                ? 'مصفوفة البلدية × المجال'
                : 'Tableau croisé Commune × Domaine'}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead
                className={`border-b text-[11px] font-semibold uppercase ${
                  darkMode
                    ? 'border-slate-800 bg-[#081322] text-slate-400'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <tr>
                  <th className="px-4 py-2.5 text-start">
                    {lang === 'ar' ? 'البلدية' : 'Commune'}
                  </th>
                  {activeTypes.map((t) => (
                    <th key={t.typeId} className="px-3 py-2.5 text-center">
                      <span className="inline-block max-w-[120px] truncate align-bottom">
                        {t.shortLabel}
                      </span>
                    </th>
                  ))}
                  <th className="px-4 py-2.5 text-end">
                    {lang === 'ar' ? 'الإجمالي' : 'Total'}
                  </th>
                </tr>
              </thead>
              <tbody className={`divide-y ${darkMode ? 'divide-slate-800' : 'divide-slate-200'}`}>
                {communeRows.map((cRow) => (
                  <tr key={cRow.nameFr} className={hoverRowCls}>
                    <td className="px-4 py-2.5 font-semibold whitespace-nowrap">
                      {lang === 'ar' ? cRow.nameAr : cRow.nameFr}
                    </td>
                    {activeTypes.map((t) => {
                      const cellItems = cRow.items.filter((a) => a.type === t.typeId);
                      const count = cellItems.length;
                      return (
                        <td key={t.typeId} className="px-3 py-2.5 text-center">
                          {count > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setDrilldown({
                                  title: `${lang === 'ar' ? cRow.nameAr : cRow.nameFr} · ${t.shortLabel}`,
                                  subtitle: `${count} ${lang === 'ar' ? 'تبليغ' : 'signalement(s)'}`,
                                  items: cellItems,
                                })
                              }
                              className="inline-flex min-w-[2rem] items-center justify-center border border-sky-500/40 bg-sky-500/10 px-2 py-0.5 font-mono font-bold tabular-nums text-sky-300 hover:bg-sky-500/20"
                            >
                              {count}
                            </button>
                          ) : (
                            <span className={`font-mono ${mutedCls}`}>0</span>
                          )}
                        </td>
                      );
                    })}
                    <td className="px-4 py-2.5 text-end font-mono font-bold tabular-nums">
                      {cRow.total}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot
                className={`border-t font-mono font-bold tabular-nums ${
                  darkMode
                    ? 'border-slate-700 bg-[#081322] text-white'
                    : 'border-slate-300 bg-slate-100 text-slate-900'
                }`}
              >
                <tr>
                  <td className="px-4 py-2.5 font-sans">
                    {lang === 'ar' ? 'مجموع المقاطعة' : 'Total CA'}
                  </td>
                  {activeTypes.map((t) => (
                    <td key={t.typeId} className="px-3 py-2.5 text-center">
                      {t.total}
                    </td>
                  ))}
                  <td className="px-4 py-2.5 text-end">{anomalies.length}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* 5. Untreated Actionable Queue */}
      <section className={`overflow-hidden rounded-xl border ${panelCls}`}>
        <div className={`flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}>
          <div>
            <h2 className="text-base font-bold tracking-tight">
              {lang === 'ar'
                ? 'التبليغات غير المعالجة (جاهزة للتدخل)'
                : 'Signalements non traités à clôturer'}
            </h2>
            <p className={`mt-0.5 text-xs ${mutedCls}`}>
              {lang === 'ar'
                ? 'أضف الصورة بعد المعالجة لإغلاق كل نقطة واعتمادها مباشرة.'
                : 'Ajoutez la photo APRÈS intervention pour clôturer et valider définitivement chaque point.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenRegistry()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-400 hover:underline"
          >
            <span>
              {lang === 'ar' ? 'عرض السجل الكامل' : 'Ouvrir le registre complet'}
            </span>
            <ArrowRight className={`h-3.5 w-3.5 ${lang === 'ar' ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {untreatedPreview.length === 0 ? (
          <div className="p-10 text-center">
            <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-400" />
            <p className="mt-2 text-sm font-semibold">
              {lang === 'ar'
                ? 'لا توجد تبليغات غير معالجة حالياً.'
                : 'Aucun signalement non traité en attente.'}
            </p>
          </div>
        ) : (
          <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {untreatedPreview.map((rec) => (
              <article
                key={rec.id}
                className={`group flex flex-col overflow-hidden border transition-colors ${
                  darkMode
                    ? 'border-slate-800 bg-[#081322] hover:border-slate-600'
                    : 'border-slate-200 bg-slate-50 hover:border-slate-300'
                }`}
              >
                <div className="relative h-40 w-full overflow-hidden bg-slate-900">
                  {rec.photoBefore && (
                    <AuthImg
                      src={rec.photoBefore}
                      alt={rec.reference}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#07111f]/90 to-transparent px-3 pb-2 pt-6">
                    <p className="font-mono text-[11px] font-semibold tabular-nums text-white">
                      {rec.reference} · {rec.epic}
                    </p>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="text-sm font-bold">{rec.commune}</p>
                  <p className={`mt-0.5 line-clamp-2 text-xs ${mutedCls}`}>
                    {rec.location}
                  </p>
                  <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                    <span className={`font-mono text-[11px] tabular-nums ${mutedCls}`}>
                      {rec.reportedAt}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenRecord(rec)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold transition-colors ${
                        canTreat
                          ? 'border border-emerald-500/60 bg-emerald-600 text-white hover:bg-emerald-500'
                          : darkMode
                            ? 'border border-slate-700 text-slate-200 hover:bg-slate-800'
                            : 'border border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {canTreat
                        ? lang === 'ar'
                          ? 'معالجة'
                          : 'Traiter'
                        : lang === 'ar'
                          ? 'عرض'
                          : 'Voir'}
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Read-only Drilldown Drawer */}
      {drilldown && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-[#040a14]/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrilldown(null);
          }}
        >
          <aside
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className={`flex h-full w-full max-w-lg flex-col border-s shadow-2xl ${
              darkMode
                ? 'border-slate-700 bg-[#0b1829] text-slate-100'
                : 'border-slate-200 bg-white text-slate-900'
            }`}
          >
            <div className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${dividerCls}`}>
              <div>
                <h3 className="text-base font-bold">{drilldown.title}</h3>
                <p className={`mt-0.5 text-xs ${mutedCls}`}>{drilldown.subtitle}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrilldown(null)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                className={`border p-2 ${darkMode ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {drilldown.items.length === 0 ? (
                <p className={`py-12 text-center text-sm ${mutedCls}`}>
                  {lang === 'ar'
                    ? 'لا توجد تبليغات في هذا القسم.'
                    : 'Aucun signalement dans cette sélection.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {drilldown.items.map((rec) => {
                    const actionable = rec.status === 'untreated' && canTreat;
                    return (
                      <article
                        key={rec.id}
                        className={`flex gap-3 border p-3 ${
                          darkMode
                            ? 'border-slate-800 bg-[#0f2036]'
                            : 'border-slate-200 bg-slate-50'
                        }`}
                      >
                        <div className="h-16 w-20 shrink-0 overflow-hidden bg-slate-900">
                          {rec.photoBefore && (
                            <AuthImg
                              src={rec.photoBefore}
                              alt={rec.reference}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-[11px] font-bold tabular-nums">
                              {rec.reference}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                                rec.status === 'treated'
                                  ? 'text-emerald-400'
                                  : rec.status === 'in_progress'
                                    ? 'text-sky-400'
                                    : 'text-red-400'
                              }`}
                            >
                              {rec.status === 'treated' ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : rec.status === 'in_progress' ? (
                                <Clock className="h-3 w-3" />
                              ) : (
                                <AlertTriangle className="h-3 w-3" />
                              )}
                              {rec.status === 'treated'
                                ? lang === 'ar'
                                  ? 'معالج'
                                  : 'Traité'
                                : rec.status === 'in_progress'
                                  ? lang === 'ar'
                                    ? 'قيد المعالجة'
                                    : 'En cours'
                                  : lang === 'ar'
                                    ? 'غير معالج'
                                    : 'Non traité'}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs font-semibold">
                            {rec.commune} · {rec.epic}
                          </p>
                          <p className={`truncate text-xs ${mutedCls}`}>
                            {rec.location}
                          </p>
                          <div className="mt-2 flex items-center justify-between">
                            <span className={`font-mono text-[10px] tabular-nums ${mutedCls}`}>
                              {rec.reportedAt}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDrilldown(null);
                                onOpenRecord(rec);
                              }}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold ${
                                actionable
                                  ? 'border border-emerald-500/60 bg-emerald-600 text-white hover:bg-emerald-500'
                                  : darkMode
                                    ? 'border border-slate-700 text-slate-200 hover:bg-slate-800'
                                    : 'border border-slate-300 text-slate-700 hover:bg-slate-100'
                              }`}
                            >
                              {actionable ? (
                                <>
                                  <CheckCircle2 className="h-3 w-3" />
                                  {lang === 'ar' ? 'معالجة' : 'Traiter'}
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3 w-3" />
                                  {lang === 'ar' ? 'عرض' : 'Voir'}
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
