import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart2,
  CalendarRange,
  Palette,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { CIRCONSCRIPTIONS, EPICS, WEEKS } from '../data/anomaliesData';
import { ANOMALY_GROUPS } from '../data/anomalyTaxonomy';
import { getSocialPlatformLabel } from '../data/socialPagesData';
import {
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CircEpicChartType,
  CirconscriptionId,
  EpicCode,
  ReportAppearanceConfig,
  ReportSectionKey,
  SocialPageRecord,
  SynthesisCustomConfig,
  TableSortMode,
  TypeChartType,
  WeekId,
} from '../types/anomaly';
import {
  createDefaultAppearanceConfig,
  createDefaultChartSelectionConfig,
  getPresetDateRange,
} from '../utils/aggregateReport';

export type CustomizerTab = 'scope' | 'charts' | 'style';

interface SynthesisCustomizerPanelProps {
  config: SynthesisCustomConfig;
  allAnomalies: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  matchedCount: number;
  initialTab?: CustomizerTab;
  standardOnly?: boolean;
  onChange: (next: SynthesisCustomConfig) => void;
  onReset: () => void;
}

function toggleArrayItem<T>(arr: T[], item: T): T[] {
  return arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];
}

const SECTION_LABELS: Record<ReportSectionKey, string> = {
  circonscriptions: 'Circonscriptions / Daïras',
  communes: 'Détail par Commune',
  types: "Types d'anomalies & Criticité",
  epics: 'EPIC / Organismes',
  socialAndPhotos: 'Réseaux Sociaux & Photos Avant/Après',
};

const PALETTE_PRESETS: {
  id: string;
  label: string;
  patch: Partial<ReportAppearanceConfig>;
}[] = [
  {
    id: 'official',
    label: 'Officiel Wilaya',
    patch: {
      accentColor: '#1d4ed8',
      treatedColor: '#0d9488',
      untreatedColor: '#e11d48',
      sheetBgColor: '#ffffff',
      cardBgColor: '#f8fafc',
      textColor: '#0f172a',
      borderColor: '#e2e8f0',
    },
  },
  {
    id: 'emerald',
    label: 'Émeraude & Forêt',
    patch: {
      accentColor: '#047857',
      treatedColor: '#059669',
      untreatedColor: '#dc2626',
      sheetBgColor: '#ffffff',
      cardBgColor: '#f0fdf4',
      textColor: '#064e3b',
      borderColor: '#bbf7d0',
    },
  },
  {
    id: 'bordeaux',
    label: 'Bordeaux & Ambre',
    patch: {
      accentColor: '#9f1239',
      treatedColor: '#0f766e',
      untreatedColor: '#b45309',
      sheetBgColor: '#fffdfb',
      cardBgColor: '#fff7ed',
      textColor: '#1c1917',
      borderColor: '#fed7aa',
    },
  },
  {
    id: 'monochrome',
    label: 'Sobre Impression N&B',
    patch: {
      accentColor: '#1e293b',
      treatedColor: '#334155',
      untreatedColor: '#94a3b8',
      sheetBgColor: '#ffffff',
      cardBgColor: '#f8fafc',
      textColor: '#0f172a',
      borderColor: '#cbd5e1',
    },
  },
];

export const SynthesisCustomizerPanel: React.FC<
  SynthesisCustomizerPanelProps
> = ({
  config,
  allAnomalies,
  socialPages,
  matchedCount,
  initialTab = 'scope',
  standardOnly = false,
  onChange,
  onReset,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<CustomizerTab>(initialTab);

  const availableCommunes = useMemo(() => {
    const sourceCircs =
      config.circonscriptions.length > 0
        ? CIRCONSCRIPTIONS.filter((c) => config.circonscriptions.includes(c.id))
        : CIRCONSCRIPTIONS;
    return sourceCircs.flatMap((c) =>
      c.communeDetails.map((com) => ({
        nameFr: com.nameFr,
        circLabel: c.label,
      }))
    );
  }, [config.circonscriptions]);

  const moveSectionOrder = (key: ReportSectionKey, dir: -1 | 1) => {
    const idx = config.sectionOrder.indexOf(key);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= config.sectionOrder.length) return;
    const next = [...config.sectionOrder];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange({ ...config, sectionOrder: next });
  };

  const applyPresetDays = (days: number) => {
    const range = getPresetDateRange(allAnomalies, days);
    onChange({
      ...config,
      dateRangeMode: 'custom_dates',
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
    });
  };

  const updateAppearance = (patch: Partial<ReportAppearanceConfig>) => {
    onChange({
      ...config,
      appearance: {
        ...config.appearance,
        ...patch,
      },
    });
  };

  return (
    <section
      aria-label="Constructeur de synthèse personnalisable"
      className="no-print max-w-[1120px] mx-auto mb-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#eff6ff] text-[#1d4ed8] flex items-center justify-center">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              {standardOnly
                ? 'Personnalisation de la fiche (Graphiques, Ordre, Couleurs & Détails)'
                : 'Compositeur complet de synthèse personnalisable'}
            </h3>
            <p className="text-xs text-slate-500">
              {matchedCount} anomalie{matchedCount > 1 ? 's' : ''} dans le périmètre · Modifiez dates, graphiques, ordre des tableaux, couleurs et textes.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveSubTab('scope')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeSubTab === 'scope'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CalendarRange className="w-3.5 h-3.5" />
              Dates &amp; Périmètre
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('charts')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeSubTab === 'charts'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart2 className="w-3.5 h-3.5" />
              Graphiques &amp; Ordre
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('style')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeSubTab === 'style'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              Couleurs &amp; Détails
            </button>
          </div>

          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser
          </button>
        </div>
      </div>

      {/* TAB 1: Scope & Flexible Date Ranges */}
      {activeSubTab === 'scope' && (
        <div className="space-y-4">
          {/* Flexible Date Range + Title */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-4">
              <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500 mb-1.5">
                Titre de la synthèse
              </label>
              <input
                type="text"
                value={
                  standardOnly
                    ? config.appearance.reportTitle
                    : config.customTitle
                }
                onChange={(e) => {
                  if (standardOnly) {
                    updateAppearance({ reportTitle: e.target.value });
                  } else {
                    onChange({ ...config, customTitle: e.target.value });
                  }
                }}
                placeholder="Synthèse personnalisée environnementale"
                className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div className="lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                  Période / Plage de dates (2 jours, 3 jours, semaine, plage libre)
                </span>
                <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-md">
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ ...config, dateRangeMode: 'week' })
                    }
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                      config.dateRangeMode === 'week'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Par semaines
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ ...config, dateRangeMode: 'custom_dates' })
                    }
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                      config.dateRangeMode === 'custom_dates'
                        ? 'bg-white text-[#1d4ed8] shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Plage de dates libre
                  </button>
                </div>
              </div>

              {config.dateRangeMode === 'week' ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {WEEKS.map((w) => {
                    const active = config.weeks.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            weeks: toggleArrayItem<WeekId>(config.weeks, w.id),
                          })
                        }
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {w.id} ({w.periodLabel})
                      </button>
                    );
                  })}
                  {config.weeks.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...config, weeks: [] })}
                      className="px-2 py-1 text-xs text-[#1d4ed8] font-medium hover:underline cursor-pointer"
                    >
                      Toutes
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { days: 2, label: '2 derniers jours' },
                    { days: 3, label: '3 derniers jours' },
                    { days: 7, label: '7 derniers jours' },
                    { days: 0, label: 'Toute la période' },
                  ].map((preset) => (
                    <button
                      key={preset.days}
                      type="button"
                      onClick={() => applyPresetDays(preset.days)}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700 cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className="text-slate-500">Du</span>
                    <input
                      type="date"
                      value={config.dateFrom}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          dateRangeMode: 'custom_dates',
                          dateFrom: e.target.value,
                        })
                      }
                      className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                    />
                    <span className="text-slate-500">au</span>
                    <input
                      type="date"
                      value={config.dateTo}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          dateRangeMode: 'custom_dates',
                          dateTo: e.target.value,
                        })
                      }
                      className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {!standardOnly && (
            <>
              {/* Origin, Status, Priority */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500 mb-1.5">
                    Origine &amp; Statut
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'Toutes origines' },
                        { id: 'social_only', label: 'Réseaux sociaux' },
                        { id: 'direct_only', label: 'Direct terrain' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          onChange({ ...config, socialFilter: opt.id })
                        }
                        className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                          config.socialFilter === opt.id
                            ? 'bg-slate-900 border-slate-900 text-white'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    {(
                      [
                        { id: 'untreated', label: 'Non traité' },
                        { id: 'treated', label: 'Traité' },
                      ] as const
                    ).map((st) => {
                      const active = config.statuses.includes(st.id);
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() =>
                            onChange({
                              ...config,
                              statuses: toggleArrayItem<AnomalyStatus>(
                                config.statuses,
                                st.id
                              ),
                            })
                          }
                          className={`px-2 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                            active
                              ? 'bg-teal-700 border-teal-700 text-white'
                              : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500 mb-1.5">
                    <span>Criticité</span>
                    {config.priorities.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChange({ ...config, priorities: [] })}
                        className="text-[#1d4ed8] font-medium normal-case cursor-pointer"
                      >
                        Toutes
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        {
                          id: 'critique',
                          label: 'Critique',
                          dot: 'bg-[#e11d48]',
                        },
                        { id: 'haute', label: 'Haute', dot: 'bg-[#d97706]' },
                        {
                          id: 'normale',
                          label: 'Normale',
                          dot: 'bg-[#0d9488]',
                        },
                      ] as const
                    ).map((p) => {
                      const active = config.priorities.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() =>
                            onChange({
                              ...config,
                              priorities: toggleArrayItem<AnomalyPriority>(
                                config.priorities,
                                p.id
                              ),
                            })
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-md border cursor-pointer ${
                            active
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${p.dot}`} />
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Multi-select Daïras, Communes, Groupes, EPICs, Pages Sociales */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100">
                <div className="border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                    <span>
                      Daïras ({config.circonscriptions.length || 'Toutes'})
                    </span>
                    {config.circonscriptions.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onChange({
                            ...config,
                            circonscriptions: [],
                            communes: [],
                          })
                        }
                        className="text-[#1d4ed8] cursor-pointer"
                      >
                        Tout
                      </button>
                    )}
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {CIRCONSCRIPTIONS.map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer hover:bg-slate-50 px-1 py-0.5 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={config.circonscriptions.includes(c.id)}
                          onChange={() => {
                            const nextCircs =
                              toggleArrayItem<CirconscriptionId>(
                                config.circonscriptions,
                                c.id
                              );
                            const allowedCommuneNames = new Set(
                              (nextCircs.length > 0
                                ? CIRCONSCRIPTIONS.filter((x) =>
                                    nextCircs.includes(x.id)
                                  )
                                : CIRCONSCRIPTIONS
                              ).flatMap((x) => x.communes)
                            );
                            onChange({
                              ...config,
                              circonscriptions: nextCircs,
                              communes: config.communes.filter((com) =>
                                allowedCommuneNames.has(com)
                              ),
                            });
                          }}
                          className="rounded border-slate-300"
                        />
                        <span className="truncate">{c.label}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                    <span>Communes ({config.communes.length || 'Toutes'})</span>
                    {config.communes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChange({ ...config, communes: [] })}
                        className="text-[#1d4ed8] cursor-pointer"
                      >
                        Tout
                      </button>
                    )}
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {availableCommunes.map((com) => (
                      <label
                        key={com.nameFr}
                        className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer hover:bg-slate-50 px-1 py-0.5 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={config.communes.includes(com.nameFr)}
                          onChange={() =>
                            onChange({
                              ...config,
                              communes: toggleArrayItem<string>(
                                config.communes,
                                com.nameFr
                              ),
                            })
                          }
                          className="rounded border-slate-300"
                        />
                        <span className="truncate">{com.nameFr}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                    <span>Groupes ({config.groupes.length || 'Tous'})</span>
                    {config.groupes.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChange({ ...config, groupes: [] })}
                        className="text-[#1d4ed8] cursor-pointer"
                      >
                        Tout
                      </button>
                    )}
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {ANOMALY_GROUPS.map((g) => (
                      <label
                        key={g.ordre}
                        className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer hover:bg-slate-50 px-1 py-0.5 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={config.groupes.includes(g.ordre)}
                          onChange={() =>
                            onChange({
                              ...config,
                              groupes: toggleArrayItem<number>(
                                config.groupes,
                                g.ordre
                              ),
                            })
                          }
                          className="rounded border-slate-300"
                        />
                        <span className="truncate">
                          {g.ordre}. {g.labelFr}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                    <span>EPIC ({config.epics.length || 'Tous'})</span>
                    {config.epics.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onChange({ ...config, epics: [] })}
                        className="text-[#1d4ed8] cursor-pointer"
                      >
                        Tout
                      </button>
                    )}
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {EPICS.map((ep) => (
                      <label
                        key={ep.code}
                        className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer hover:bg-slate-50 px-1 py-0.5 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={config.epics.includes(ep.code)}
                          onChange={() =>
                            onChange({
                              ...config,
                              epics: toggleArrayItem<EpicCode>(
                                config.epics,
                                ep.code
                              ),
                            })
                          }
                          className="rounded border-slate-300"
                        />
                        <span className="truncate">{ep.displayCode}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="border border-slate-200 rounded-lg p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                    <span>
                      Pages réseaux ({config.sourcePageIds.length || 'Toutes'})
                    </span>
                    {config.sourcePageIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onChange({ ...config, sourcePageIds: [] })
                        }
                        className="text-[#1d4ed8] cursor-pointer"
                      >
                        Tout
                      </button>
                    )}
                  </div>
                  <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                    {socialPages.map((p) => (
                      <label
                        key={p.id}
                        className="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer hover:bg-slate-50 px-1 py-0.5 rounded"
                      >
                        <input
                          type="checkbox"
                          checked={config.sourcePageIds.includes(p.id)}
                          onChange={() =>
                            onChange({
                              ...config,
                              sourcePageIds: toggleArrayItem<string>(
                                config.sourcePageIds,
                                p.id
                              ),
                            })
                          }
                          className="rounded border-slate-300"
                        />
                        <span className="truncate">
                          {p.name} ({getSocialPlatformLabel(p.platform)})
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* TAB 2: Charts, Table Sorting & Section Reordering */}
      {activeSubTab === 'charts' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Chart Types */}
          <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">
                Type de graphiques
              </span>
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...config,
                    charts: createDefaultChartSelectionConfig(),
                  })
                }
                className="text-[11px] text-[#1d4ed8] font-medium cursor-pointer"
              >
                Défaut
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Circonscriptions / Daïras
                </label>
                <select
                  value={config.charts.circonscriptions}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      charts: {
                        ...config.charts,
                        circonscriptions: e.target.value as CircEpicChartType,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 text-xs"
                >
                  <option value="horizontal_bar">Barres horizontales empilées</option>
                  <option value="vertical_bar">Colonnes verticales empilées</option>
                  <option value="grouped_bar">Barres comparées (Traité / Non traité)</option>
                  <option value="rate_bar">Barres Taux de traitement (%)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Typologie d&apos;anomalies
                </label>
                <select
                  value={config.charts.types}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      charts: {
                        ...config.charts,
                        types: e.target.value as TypeChartType,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 text-xs"
                >
                  <option value="donut">Anneau (Donut)</option>
                  <option value="pie">Camembert plein (Pie)</option>
                  <option value="horizontal_bar">Barres horizontales</option>
                  <option value="vertical_bar">Colonnes verticales</option>
                  <option value="rate_bar">Taux de résolution (%)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Organismes / EPIC
                </label>
                <select
                  value={config.charts.epics}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      charts: {
                        ...config.charts,
                        epics: e.target.value as CircEpicChartType,
                      },
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 text-xs"
                >
                  <option value="vertical_bar">Colonnes verticales empilées</option>
                  <option value="horizontal_bar">Barres horizontales empilées</option>
                  <option value="grouped_bar">Colonnes comparées (Traité / Non traité)</option>
                  <option value="rate_bar">Barres Taux de traitement (%)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section Ordering */}
          <div className="border border-slate-200 rounded-lg p-3 space-y-2">
            <div className="text-xs font-bold text-slate-900">
              Ordre des tableaux &amp; sections
            </div>
            <div className="space-y-1.5">
              {config.sectionOrder
                .filter(
                  (k) =>
                    !standardOnly ||
                    k === 'circonscriptions' ||
                    k === 'types' ||
                    k === 'epics'
                )
                .map((secKey, idx, arr) => (
                  <div
                    key={secKey}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-slate-50 border border-slate-200 text-xs"
                  >
                    <span className="font-medium text-slate-800 truncate">
                      {idx + 1}. {SECTION_LABELS[secKey]}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveSectionOrder(secKey, -1)}
                        className="p-1 rounded hover:bg-white border border-transparent hover:border-slate-200 disabled:opacity-30 cursor-pointer"
                        title="Monter"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === arr.length - 1}
                        onClick={() => moveSectionOrder(secKey, 1)}
                        className="p-1 rounded hover:bg-white border border-transparent hover:border-slate-200 disabled:opacity-30 cursor-pointer"
                        title="Descendre"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>

          {/* Row Sort & Visible Blocks */}
          <div className="border border-slate-200 rounded-lg p-3 space-y-3">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1.5">
                Tri des lignes dans les tableaux
              </label>
              <select
                value={config.tableSort}
                onChange={(e) =>
                  onChange({
                    ...config,
                    tableSort: e.target.value as TableSortMode,
                  })
                }
                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 text-xs"
              >
                <option value="reported_desc">Volume signalé décroissant</option>
                <option value="reported_asc">Volume signalé croissant</option>
                <option value="treated_desc">Nombre traité décroissant</option>
                <option value="rate_desc">Taux de traitement décroissant</option>
                <option value="rate_asc">Taux de traitement croissant</option>
                <option value="alpha_asc">Ordre alphabétique (A → Z)</option>
              </select>
            </div>

            {!standardOnly && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                  Blocs visibles
                </div>
                <div className="grid grid-cols-1 gap-1 text-xs">
                  {(
                    [
                      { key: 'kpis', label: 'Indicateurs clés (KPI)' },
                      { key: 'circonscriptions', label: 'Par Daïra' },
                      { key: 'communes', label: 'Par Commune' },
                      { key: 'types', label: 'Groupes & Typologie' },
                      { key: 'epics', label: 'Par EPIC' },
                      {
                        key: 'socialAndPhotos',
                        label: 'Réseaux Sociaux & Photos',
                      },
                    ] as const
                  ).map((sec) => (
                    <label
                      key={sec.key}
                      className="inline-flex items-center gap-2 text-slate-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={config.showSections[sec.key]}
                        onChange={() =>
                          onChange({
                            ...config,
                            showSections: {
                              ...config.showSections,
                              [sec.key]: !config.showSections[sec.key],
                            },
                          })
                        }
                        className="rounded border-slate-300 text-[#1d4ed8]"
                      />
                      <span>{sec.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Full Colors, Typography, Text & Micro-Details */}
      {activeSubTab === 'style' && (
        <div className="space-y-4">
          {/* Palette Presets & Color Pickers */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 border border-slate-200 rounded-lg p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Thèmes de couleurs rapides
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      appearance: createDefaultAppearanceConfig(),
                    })
                  }
                  className="text-[11px] text-[#1d4ed8] font-medium cursor-pointer"
                >
                  Couleurs par défaut
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {PALETTE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateAppearance(preset.patch)}
                    className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 hover:border-slate-400 bg-slate-50 text-left text-xs font-medium text-slate-800 cursor-pointer"
                  >
                    <span className="flex items-center gap-0.5 shrink-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: preset.patch.accentColor }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: preset.patch.treatedColor }}
                      />
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: preset.patch.untreatedColor }}
                      />
                    </span>
                    <span className="truncate">{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 border border-slate-200 rounded-lg p-3 space-y-2">
              <span className="block text-xs font-bold text-slate-900">
                Couleurs personnalisées
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
                {(
                  [
                    { key: 'accentColor', label: 'Accent principal' },
                    { key: 'treatedColor', label: 'Traité' },
                    { key: 'untreatedColor', label: 'Non traité' },
                    { key: 'sheetBgColor', label: 'Fond de feuille' },
                    { key: 'cardBgColor', label: 'Fond cartes / en-têtes' },
                    { key: 'textColor', label: 'Texte principal' },
                    { key: 'borderColor', label: 'Bordures' },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-md px-2 py-1.5 cursor-pointer"
                  >
                    <input
                      type="color"
                      value={config.appearance[item.key]}
                      onChange={(e) =>
                        updateAppearance({ [item.key]: e.target.value })
                      }
                      className="w-6 h-5 rounded border-0 bg-transparent cursor-pointer shrink-0 p-0"
                    />
                    <span className="text-slate-700 font-medium truncate">
                      {item.label}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Editable Texts + Micro-layout Details */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 border border-slate-200 rounded-lg p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Surtitre institutionnel
                </label>
                <input
                  type="text"
                  value={config.appearance.eyebrowText}
                  onChange={(e) =>
                    updateAppearance({ eyebrowText: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Titre principal
                </label>
                <input
                  type="text"
                  value={
                    standardOnly
                      ? config.appearance.reportTitle
                      : config.customTitle
                  }
                  onChange={(e) =>
                    standardOnly
                      ? updateAppearance({ reportTitle: e.target.value })
                      : onChange({ ...config, customTitle: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Sous-titre périmètre
                </label>
                <input
                  type="text"
                  value={config.appearance.subtitleText}
                  onChange={(e) =>
                    updateAppearance({ subtitleText: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Texte pied de page
                </label>
                <input
                  type="text"
                  value={config.appearance.footerLeftText}
                  onChange={(e) =>
                    updateAppearance({ footerLeftText: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white"
                />
              </div>
            </div>

            <div className="lg:col-span-5 border border-slate-200 rounded-lg p-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-600">Densité :</span>
                  {(['comfortable', 'compact'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => updateAppearance({ density: d })}
                      className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer ${
                        config.appearance.density === d
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {d === 'comfortable' ? 'Confort' : 'Compact'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="font-semibold text-slate-600">Coins :</span>
                  {(['rounded', 'sharp'] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateAppearance({ cornerStyle: c })}
                      className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer ${
                        config.appearance.cornerStyle === c
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-700'
                      }`}
                    >
                      {c === 'rounded' ? 'Arrondis' : 'Droits'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1 border-t border-slate-100">
                {(
                  [
                    { key: 'showSectionNumbers', label: 'Numéros de blocs' },
                    { key: 'showDeltas', label: 'Badges évolution (Δ)' },
                    { key: 'showTauxColumn', label: 'Colonne Taux (%)' },
                    { key: 'showCharts', label: 'Afficher graphiques' },
                    { key: 'showHeaderBanner', label: 'En-tête document' },
                    { key: 'showFooter', label: 'Pied de page' },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.key}
                    className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={config.appearance[opt.key]}
                      onChange={() =>
                        updateAppearance({
                          [opt.key]: !config.appearance[opt.key],
                        })
                      }
                      className="rounded border-slate-300 text-[#1d4ed8]"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
