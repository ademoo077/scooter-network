import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Printer,
  RotateCcw,
  Search,
  AlertTriangle,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
} from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { AuthImg } from '../ui';

interface CaRegistryViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies: AnomalyRecord[];
  canTreat: boolean;
  canExport: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onOpenRecord: (record: AnomalyRecord) => void;
}

interface FilterState {
  q: string;
  dateFrom: string;
  dateTo: string;
  commune: string;
  epic: string;
  type: string;
  status: '' | AnomalyStatus;
  priority: '' | AnomalyPriority;
}

function readFiltersFromUrl(): FilterState {
  if (typeof window === 'undefined') {
    return {
      q: '',
      dateFrom: '',
      dateTo: '',
      commune: '',
      epic: '',
      type: '',
      status: '',
      priority: '',
    };
  }
  const sp = new URLSearchParams(window.location.search);
  const st = sp.get('status') || '';
  const pr = sp.get('priority') || '';
  return {
    q: sp.get('q') || '',
    dateFrom: sp.get('dateFrom') || '',
    dateTo: sp.get('dateTo') || '',
    commune: sp.get('commune') || '',
    epic: sp.get('epic') || '',
    type: sp.get('type') || '',
    status: st === 'untreated' || st === 'in_progress' || st === 'treated' ? st : '',
    priority: pr === 'critique' || pr === 'haute' || pr === 'normale' ? pr : '',
  };
}

function csvCell(val: string | number | undefined | null): string {
  const s = String(val ?? '');
  // Neutralize Excel formula injection
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const CaRegistryView: React.FC<CaRegistryViewProps> = ({
  circonscriptionId,
  anomalies,
  canTreat,
  canExport,
  darkMode,
  lang,
  onOpenRecord,
}) => {
  const [filters, setFilters] = useState<FilterState>(() => readFiltersFromUrl());

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId),
    [circonscriptionId]
  );

  // Sync combinable filters to URL query params without leaving /ca
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams();
    (Object.keys(filters) as Array<keyof FilterState>).forEach((k) => {
      if (filters[k]) sp.set(k, filters[k]);
    });
    const nextSearch = sp.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.replaceState({}, '', nextUrl);
    }
  }, [filters]);

  const availableEpics = useMemo(() => {
    const set = new Set<string>();
    for (const a of anomalies) {
      if (a.epic) set.add(a.epic);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [anomalies]);

  const filtered = useMemo(() => {
    const needle = filters.q.trim().toLowerCase();
    return anomalies.filter((a) => {
      if (filters.commune && a.commune !== filters.commune) return false;
      if (filters.epic && a.epic !== filters.epic) return false;
      if (filters.type && a.type !== filters.type) return false;
      if (filters.status && a.status !== filters.status) return false;
      if (filters.priority && a.priority !== filters.priority) return false;
      if (filters.dateFrom || filters.dateTo) {
        const iso = parseFrDateToIso(a.reportedAt) || '';
        if (!iso) return false;
        if (filters.dateFrom && iso < filters.dateFrom) return false;
        if (filters.dateTo && iso > filters.dateTo) return false;
      }
      if (needle) {
        const hay = `${a.reference} ${a.commune} ${a.location} ${a.epic} ${a.notes || ''} ${a.domaineAr || ''}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [anomalies, filters]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: keyof FilterState; label: string }> = [];
    if (filters.q) chips.push({ key: 'q', label: `"${filters.q}"` });
    if (filters.commune) chips.push({ key: 'commune', label: filters.commune });
    if (filters.epic) chips.push({ key: 'epic', label: filters.epic });
    if (filters.type) {
      const t = ANOMALY_TYPES.find((x) => x.id === filters.type);
      chips.push({
        key: 'type',
        label: lang === 'ar' ? t?.labelAr || filters.type : t?.labelFr || filters.type,
      });
    }
    if (filters.status) {
      const map: Record<AnomalyStatus, string> =
        lang === 'ar'
          ? { untreated: 'غير معالج', in_progress: 'قيد المعالجة', treated: 'معالج' }
          : { untreated: 'Non traité', in_progress: 'En cours', treated: 'Traité' };
      chips.push({ key: 'status', label: map[filters.status] });
    }
    if (filters.priority) {
      chips.push({ key: 'priority', label: filters.priority });
    }
    if (filters.dateFrom) chips.push({ key: 'dateFrom', label: `≥ ${filters.dateFrom}` });
    if (filters.dateTo) chips.push({ key: 'dateTo', label: `≤ ${filters.dateTo}` });
    return chips;
  }, [filters, lang]);

  const resetFilters = () =>
    setFilters({
      q: '',
      dateFrom: '',
      dateTo: '',
      commune: '',
      epic: '',
      type: '',
      status: '',
      priority: '',
    });

  const handleExportCsv = () => {
    if (!canExport) return;
    const headers = [
      'Référence',
      'Commune',
      'Localisation',
      'Domaine',
      'EPIC',
      'Priorité',
      'Statut',
      'Date signalement',
      'Date traitement',
      'Latitude',
      'Longitude',
    ];
    const lines = [
      headers.map(csvCell).join(';'),
      ...filtered.map((r) => {
        const typeMeta = ANOMALY_TYPES.find((t) => t.id === r.type);
        return [
          r.reference,
          r.commune,
          r.location,
          typeMeta?.labelFr || r.type,
          r.epic,
          r.priority,
          r.status === 'treated'
            ? 'Traité'
            : r.status === 'in_progress'
              ? 'En cours'
              : 'Non traité',
          r.reportedAt,
          r.resolvedAt || '',
          r.coordinates?.lat ?? '',
          r.coordinates?.lng ?? '',
        ]
          .map(csvCell)
          .join(';');
      }),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `signalements-${circonscriptionId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const panelCls = darkMode
    ? 'border-slate-800 bg-[#0f2036] text-slate-100'
    : 'border-slate-200 bg-white text-slate-900';
  const inputCls = darkMode
    ? 'border-slate-700 bg-[#07111f] text-slate-100 placeholder:text-slate-500 focus:border-sky-400'
    : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-sky-600';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-500';
  const rowDividerCls = darkMode ? 'divide-slate-800' : 'divide-slate-200';

  const statusMeta = (status: AnomalyStatus) => {
    if (status === 'treated') {
      return {
        label: lang === 'ar' ? 'معالج' : 'Traité',
        icon: CheckCircle2,
        cls: darkMode ? 'text-emerald-400' : 'text-emerald-700',
      };
    }
    if (status === 'in_progress') {
      return {
        label: lang === 'ar' ? 'قيد المعالجة' : 'En cours',
        icon: Clock,
        cls: darkMode ? 'text-sky-400' : 'text-sky-700',
      };
    }
    return {
      label: lang === 'ar' ? 'غير معالج' : 'Non traité',
      icon: AlertTriangle,
      cls: darkMode ? 'text-red-400' : 'text-red-700',
    };
  };

  return (
    <div className="space-y-4">
      {/* Print-only formal header for Registry export */}
      <div className="hidden border-b-2 border-slate-900 pb-3 print:block">
        <p className="text-[10px] font-bold tracking-[0.14em] text-blue-800 uppercase">
          {lang === 'ar'
            ? 'ولاية الجزائر · سجل التبليغات'
            : "Wilaya d'Alger · Registre des signalements"}
        </p>
        <div className="mt-1 flex items-baseline justify-between gap-4">
          <h1 className="text-lg font-extrabold text-slate-900">
            {caDef?.label ?? circonscriptionId}
          </h1>
          <span className="font-mono text-xs text-slate-600">
            {filtered.length} {lang === 'ar' ? 'تبليغ' : 'signalement(s)'} ·{' '}
            {new Date().toLocaleDateString(lang === 'ar' ? 'ar-DZ' : 'fr-FR')}
          </span>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className={`rounded-2xl border p-4 print:hidden ${panelCls}`}>
        <div className="grid gap-3 md:grid-cols-12">
          <div className="relative md:col-span-4">
            <Search
              className={`pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 ${mutedCls}`}
            />
            <input
              type="search"
              value={filters.q}
              onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
              placeholder={
                lang === 'ar'
                  ? 'بحث (المرجع، البلدية، العنوان)...'
                  : 'Rechercher (référence, commune, adresse)...'
              }
              className={`w-full border py-2 pe-3 ps-9 text-sm focus:outline-none ${inputCls}`}
            />
          </div>

          <select
            value={filters.commune}
            onChange={(e) =>
              setFilters((prev) => ({ ...prev, commune: e.target.value }))
            }
            aria-label={lang === 'ar' ? 'البلدية' : 'Commune'}
            className={`border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls}`}
          >
            <option value="">
              {lang === 'ar' ? 'كل البلديات' : 'Toutes communes'}
            </option>
            {(caDef?.communeDetails ?? []).map((c) => (
              <option key={c.nameFr} value={c.nameFr}>
                {lang === 'ar' ? c.nameAr : c.nameFr}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                status: e.target.value as FilterState['status'],
              }))
            }
            aria-label={lang === 'ar' ? 'الحالة' : 'Statut'}
            className={`border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls}`}
          >
            <option value="">{lang === 'ar' ? 'كل الحالات' : 'Tous statuts'}</option>
            <option value="untreated">
              {lang === 'ar' ? 'غير معالج' : 'Non traité'}
            </option>
            <option value="in_progress">
              {lang === 'ar' ? 'قيد المعالجة' : 'En cours'}
            </option>
            <option value="treated">{lang === 'ar' ? 'معالج' : 'Traité'}</option>
          </select>

          <select
            value={filters.epic}
            onChange={(e) => setFilters((prev) => ({ ...prev, epic: e.target.value }))}
            aria-label="EPIC"
            className={`border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls}`}
          >
            <option value="">{lang === 'ar' ? 'كل المؤسسات' : 'Tous EPIC'}</option>
            {availableEpics.map((ep) => (
              <option key={ep} value={ep}>
                {ep}
              </option>
            ))}
          </select>

          <select
            value={filters.priority}
            onChange={(e) =>
              setFilters((prev) => ({
                ...prev,
                priority: e.target.value as FilterState['priority'],
              }))
            }
            aria-label={lang === 'ar' ? 'الأولوية' : 'Priorité'}
            className={`border px-3 py-2 text-sm focus:outline-none md:col-span-2 ${inputCls}`}
          >
            <option value="">
              {lang === 'ar' ? 'كل الأولويات' : 'Toutes priorités'}
            </option>
            <option value="critique">
              {lang === 'ar' ? 'حرجة' : 'Critique'}
            </option>
            <option value="haute">{lang === 'ar' ? 'عالية' : 'Haute'}</option>
            <option value="normale">{lang === 'ar' ? 'عادية' : 'Normale'}</option>
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={filters.type}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, type: e.target.value }))
              }
              aria-label={lang === 'ar' ? 'المجال' : 'Domaine'}
              className={`border px-3 py-1.5 text-xs focus:outline-none ${inputCls}`}
            >
              <option value="">
                {lang === 'ar' ? 'كل المجالات' : 'Tous domaines'}
              </option>
              {ANOMALY_TYPES.map((t) => (
                <option key={t.id} value={t.id}>
                  {lang === 'ar' ? t.labelAr : t.labelFr}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, dateFrom: e.target.value }))
              }
              aria-label={lang === 'ar' ? 'من تاريخ' : 'Du'}
              className={`border px-2.5 py-1.5 font-mono text-xs focus:outline-none ${inputCls}`}
            />
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, dateTo: e.target.value }))
              }
              aria-label={lang === 'ar' ? 'إلى تاريخ' : 'Au'}
              className={`border px-2.5 py-1.5 font-mono text-xs focus:outline-none ${inputCls}`}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className={`font-mono text-xs tabular-nums ${mutedCls}`}>
              {filtered.length} / {anomalies.length}
            </span>
            {canExport && (
              <>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    darkMode
                      ? 'border-slate-700 bg-[#07111f] text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <Download className="h-3.5 w-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold transition-colors ${
                    darkMode
                      ? 'border-slate-700 bg-[#07111f] text-slate-200 hover:bg-slate-800'
                      : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <Printer className="h-3.5 w-3.5" />
                  PDF
                </button>
              </>
            )}
          </div>
        </div>

        {/* Active filter chips */}
        {activeChips.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-700/40 pt-3">
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, [chip.key]: '' }))}
                className={`inline-flex items-center gap-1 border px-2.5 py-0.5 text-[11px] font-medium ${
                  darkMode
                    ? 'border-sky-500/40 bg-sky-500/10 text-sky-200 hover:bg-sky-500/20'
                    : 'border-sky-300 bg-sky-50 text-sky-800 hover:bg-sky-100'
                }`}
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold hover:underline ${mutedCls}`}
            >
              <RotateCcw className="h-3 w-3" />
              {lang === 'ar' ? 'إعادة ضبط' : 'Réinitialiser'}
            </button>
          </div>
        )}
      </div>

      {/* Empty state */}
      {filtered.length === 0 ? (
        <div className={`border p-10 text-center ${panelCls}`}>
          <p className="text-sm font-semibold">
            {lang === 'ar'
              ? 'لا توجد تبليغات مطابقة للمعايير المحددة.'
              : 'Aucun signalement ne correspond aux filtres actifs.'}
          </p>
          {activeChips.length > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 border border-sky-500/50 px-4 py-1.5 text-xs font-semibold text-sky-400 hover:bg-sky-500/10"
            >
              {lang === 'ar' ? 'مسح الفلاتر' : 'Réinitialiser les filtres'}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop Table (always printed cleanly in full width) */}
          <div
            className={`hidden overflow-x-auto rounded-2xl border md:block print:block print:overflow-visible print:rounded-none print:border-slate-300 print:bg-white print:text-slate-900 ${panelCls}`}
          >
            <table className="w-full text-start text-sm print:text-xs">
              <thead
                className={`border-b text-[11px] font-semibold tracking-wider uppercase print:border-slate-300 print:bg-slate-100 print:text-slate-700 ${
                  darkMode
                    ? 'border-slate-700/80 bg-[#081322] text-slate-400'
                    : 'border-slate-200 bg-slate-50 text-slate-500'
                }`}
              >
                <tr>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">{lang === 'ar' ? 'الصورة' : 'Photo'}</th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">{lang === 'ar' ? 'المرجع' : 'Référence'}</th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">{lang === 'ar' ? 'البلدية / الموقع' : 'Commune · Localisation'}</th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">{lang === 'ar' ? 'المجال / المؤسسة' : 'Domaine · EPIC'}</th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">{lang === 'ar' ? 'التاريخ' : 'Date'}</th>
                  <th className="px-4 py-3 text-start print:px-2 print:py-2">{lang === 'ar' ? 'الحالة' : 'Statut'}</th>
                  <th className="px-4 py-3 text-end print:hidden">{lang === 'ar' ? 'إجراء' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className={`divide-y print:divide-slate-200 ${rowDividerCls}`}>
                {filtered.map((rec) => {
                  const st = statusMeta(rec.status);
                  const StIcon = st.icon;
                  const typeMeta = ANOMALY_TYPES.find((t) => t.id === rec.type);
                  const actionable =
                    (rec.status === 'untreated' || rec.status === 'in_progress') && canTreat;
                  return (
                    <tr
                      key={rec.id}
                      className={`transition-colors print:break-inside-avoid ${
                        darkMode ? 'hover:bg-slate-800/40' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="px-4 py-2.5 print:px-2 print:py-1.5">
                        <div className="h-11 w-14 overflow-hidden rounded-lg border border-slate-700/30 bg-slate-900 print:h-10 print:w-12 print:rounded-none print:border-slate-300">
                          {rec.photoBefore && (
                            <AuthImg
                              src={rec.photoBefore}
                              alt={rec.reference}
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap print:px-2 print:py-1.5 print:text-slate-900">
                        {rec.reference}
                        <span
                          className={`block text-[10px] font-medium uppercase ${
                            rec.priority === 'critique'
                              ? darkMode
                                ? 'text-red-400 print:text-red-700'
                                : 'text-red-700'
                              : rec.priority === 'haute'
                                ? darkMode
                                  ? 'text-amber-400 print:text-amber-700'
                                  : 'text-amber-700'
                                : `${mutedCls} print:text-slate-600`
                          }`}
                        >
                          {rec.priority}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 print:px-2 print:py-1.5">
                        <p className="font-semibold print:text-slate-900">{rec.commune}</p>
                        <p className={`max-w-[260px] truncate text-xs print:max-w-none print:whitespace-normal print:text-slate-600 ${mutedCls}`}>
                          {rec.location}
                        </p>
                      </td>
                      <td className="px-4 py-2.5 print:px-2 print:py-1.5">
                        <p className="text-xs font-medium print:text-slate-900">
                          {lang === 'ar'
                            ? rec.domaineAr || typeMeta?.labelAr || rec.type
                            : typeMeta?.labelFr || rec.type}
                        </p>
                        <p className={`font-mono text-[11px] print:text-slate-600 ${mutedCls}`}>{rec.epic}</p>
                      </td>
                      <td className={`px-4 py-2.5 font-mono text-xs tabular-nums whitespace-nowrap print:px-2 print:py-1.5 print:text-slate-700 ${mutedCls}`}>
                        {rec.reportedAt}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap print:px-2 print:py-1.5">
                        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${st.cls}`}>
                          <StIcon className="h-3.5 w-3.5" />
                          {st.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-end whitespace-nowrap print:hidden">
                        {actionable ? (
                          <button
                            type="button"
                            onClick={() => onOpenRecord(rec)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {lang === 'ar' ? 'معالجة' : 'Traiter'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenRecord(rec)}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                              darkMode
                                ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {lang === 'ar' ? 'عرض' : 'Voir'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List (hidden when printing so desktop table prints cleanly) */}
          <div className="space-y-3 md:hidden print:hidden">
            {filtered.map((rec) => {
              const st = statusMeta(rec.status);
              const StIcon = st.icon;
              const actionable =
                (rec.status === 'untreated' || rec.status === 'in_progress') && canTreat;
              return (
                <article key={rec.id} className={`rounded-2xl border p-3.5 ${panelCls}`}>
                  <div className="flex gap-3">
                    <div className="h-16 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-700/30 bg-slate-900">
                      {rec.photoBefore && (
                        <AuthImg
                          src={rec.photoBefore}
                          alt={rec.reference}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-mono text-[11px] font-semibold tabular-nums">
                          {rec.reference}
                        </p>
                        <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${st.cls}`}>
                          <StIcon className="h-3 w-3" />
                          {st.label}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-sm font-bold">{rec.commune}</p>
                      <p className={`truncate text-xs ${mutedCls}`}>{rec.location}</p>
                      <p className={`mt-1 font-mono text-[11px] ${mutedCls}`}>
                        {rec.epic} · {rec.reportedAt} · {rec.priority}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 flex justify-end border-t border-slate-700/25 pt-2.5">
                    {actionable ? (
                      <button
                        type="button"
                        onClick={() => onOpenRecord(rec)}
                        className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {lang === 'ar' ? 'معالجة (صورة بعد)' : 'Traiter avec photo APRÈS'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenRecord(rec)}
                        className={`inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                          darkMode
                            ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {lang === 'ar' ? 'عرض التفاصيل' : 'Voir les détails'}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};
