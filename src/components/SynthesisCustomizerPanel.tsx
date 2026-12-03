import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart2,
  BookmarkPlus,
  CalendarRange,
  Check,
  Eye,
  EyeOff,
  FileText,
  LayoutGrid,
  Palette,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS, EPICS } from '../data/anomaliesData';
import { ANOMALY_DOMAINS, ANOMALY_GROUPS } from '../data/anomalyTaxonomy';
import { getSocialPlatformLabel } from '../data/socialPagesData';
import {
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  AnomalyTypeId,
  CircEpicChartType,
  CirconscriptionId,
  EpicCode,
  ReportAppearanceConfig,
  ReportFontFamily,
  ReportSectionKey,
  SectionDisplayLayout,
  SocialPageRecord,
  SynthesisCustomConfig,
  SynthesisPreset,
  TableSortMode,
  TypeBreakdownLevel,
  TypeChartType,
  VisibleKpiKeys,
  WeekId,
} from '../types/anomaly';
import {
  CalendarDatePreset,
  createDefaultAppearanceConfig,
  createDefaultChartSelectionConfig,
  createDefaultCustomSynthesisConfig,
  formatIsoToFr,
  getCalendarPresetRange,
} from '../utils/aggregateReport';
import { getCalendarWeeks, getCurrentWeekId } from '../utils/weekCalendar';

export type CustomizerTab = 'scope' | 'charts' | 'layout' | 'style';

interface SynthesisCustomizerPanelProps {
  config: SynthesisCustomConfig;
  allAnomalies: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  matchedCount: number;
  initialTab?: CustomizerTab;
  standardOnly?: boolean;
  presets?: SynthesisPreset[];
  onSavePreset?: (name: string) => void;
  onApplyPreset?: (preset: SynthesisPreset) => void;
  onDeletePreset?: (id: string) => void;
  onChange: (next: SynthesisCustomConfig) => void;
  onReset: () => void;
}

function toggleArrayItem<T>(arr: T[], item: T): T[] {
  return arr.includes(item) ? arr.filter((x) => x !== item) : [...arr, item];
}

const SECTION_LABELS: Record<ReportSectionKey, string> = {
  circonscriptions: 'Circonscriptions / Daïras',
  communes: 'Détail par Commune',
  types: "Répartition par type d'anomalie",
  epics: 'EPIC / Organismes',
  socialAndPhotos: 'Réseaux Sociaux & Photos Avant/Après',
};

const LAYOUT_OPTIONS: { id: SectionDisplayLayout; label: string }[] = [
  { id: 'split', label: 'Tableau + Graphe' },
  { id: 'stacked', label: 'Empilé' },
  { id: 'table_only', label: 'Tableau seul' },
  { id: 'chart_only', label: 'Graphe seul' },
];

const QUICK_FOCUS_DOMAINS: { ordre: number; label: string }[] = [
  { ordre: 28, label: 'ركود المياه' },
  { ordre: 1, label: 'نفايات منزلية' },
  { ordre: 8, label: 'البالوعات' },
  { ordre: 18, label: 'الإنارة العمومية' },
  { ordre: 16, label: 'الطريق' },
  { ordre: 11, label: 'تسرب مياه الصرف الصحي' },
  { ordre: 17, label: 'أرصفة' },
];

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
  presets = [],
  onSavePreset,
  onApplyPreset,
  onDeletePreset,
  onChange,
  onReset,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<CustomizerTab>(initialTab);
  const [domainSearch, setDomainSearch] = useState('');
  const [domainScopeMode, setDomainScopeMode] = useState<'global' | 'types_only'>(
    config.typesSectionOnlyDomaines.length > 0 && config.domaines.length === 0
      ? 'types_only'
      : 'global'
  );
  const [presetName, setPresetName] = useState('');

  const calendarWeeks = useMemo(
    () =>
      getCalendarWeeks(
        new Date(),
        allAnomalies.map((a) => a.week)
      ),
    [allAnomalies]
  );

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

  const filteredDomains = useMemo(() => {
    const q = domainSearch.trim().toLowerCase();
    if (!q) return ANOMALY_DOMAINS;
    return ANOMALY_DOMAINS.filter((d) => {
      const grp = ANOMALY_GROUPS.find((g) => g.ordre === d.groupeOrdre);
      return (
        d.domaineAr.toLowerCase().includes(q) ||
        String(d.ordre).includes(q) ||
        (grp?.labelFr.toLowerCase().includes(q) ?? false) ||
        (grp?.labelAr.toLowerCase().includes(q) ?? false)
      );
    });
  }, [domainSearch]);

  const activeDomainSelection =
    domainScopeMode === 'types_only'
      ? config.typesSectionOnlyDomaines
      : config.domaines;

  const setDomainSelection = (nextDomaines: number[]) => {
    if (domainScopeMode === 'types_only') {
      onChange({
        ...config,
        typesSectionOnlyDomaines: nextDomaines,
        typeBreakdownLevel:
          nextDomaines.length > 0 ? 'domain' : config.typeBreakdownLevel,
      });
    } else {
      onChange({
        ...config,
        domaines: nextDomaines,
        typeBreakdownLevel:
          nextDomaines.length > 0 ? 'domain' : config.typeBreakdownLevel,
      });
    }
  };

  const applyQuickFocusDomain = (ordre: number, label: string) => {
    const alreadyFocused =
      activeDomainSelection.length === 1 && activeDomainSelection[0] === ordre;
    if (alreadyFocused) {
      setDomainSelection([]);
      return;
    }
    if (domainScopeMode === 'types_only') {
      onChange({
        ...config,
        typesSectionOnlyDomaines: [ordre],
        typeBreakdownLevel: 'domain',
        appearance: {
          ...config.appearance,
          hideZeroRows: true,
          sectionTitles: {
            ...config.appearance.sectionTitles,
            types: `Répartition · ${label}`,
          },
        },
      });
    } else {
      onChange({
        ...config,
        domaines: [ordre],
        typeBreakdownLevel: 'domain',
        appearance: {
          ...config.appearance,
          hideZeroRows: true,
          sectionTitles: {
            ...config.appearance.sectionTitles,
            types: `Répartition · ${label}`,
          },
        },
      });
    }
  };

  const applyBuiltInTemplate = (
    templateId: 'full' | 'rokoud' | 'executive_a5' | 'urgent_epics'
  ) => {
    const activeWeek = config.weeks[0] ?? getCurrentWeekId();
    const base = createDefaultCustomSynthesisConfig(activeWeek);
    if (templateId === 'full') {
      onChange({
        ...base,
        enabled: config.enabled,
      });
      return;
    }
    if (templateId === 'rokoud') {
      onChange({
        ...base,
        enabled: config.enabled,
        customTitle: 'Synthèse thématique · ركود المياه (Stagnation des eaux)',
        domaines: [28],
        typeBreakdownLevel: 'domain',
        charts: {
          ...base.charts,
          types: 'horizontal_bar',
        },
        appearance: {
          ...base.appearance,
          reportTitle: 'Synthèse thématique · ركود المياه',
          subtitleText: 'Focus domaine : ركود المياه · Circonscriptions & EPIC',
          accentColor: '#0284c7',
          hideZeroRows: true,
          showProgressBars: true,
          sectionTitles: {
            types: "Répartition par type d'anomalie · ركود المياه",
          },
        },
      });
      return;
    }
    if (templateId === 'executive_a5') {
      onChange({
        ...base,
        enabled: config.enabled,
        customTitle: 'Bilan exécutif express',
        typeBreakdownLevel: 'domain',
        showSections: {
          ...base.showSections,
          communes: false,
          socialAndPhotos: false,
        },
        appearance: {
          ...base.appearance,
          reportTitle: 'Bilan exécutif hebdomadaire',
          density: 'compact',
          hideZeroRows: true,
          maxRowsPerTable: 6,
          showCustomNote: true,
          customNoteTitle: 'Décisions & Priorités',
          customNotePosition: 'bottom',
        },
      });
      return;
    }
    onChange({
      ...base,
      enabled: config.enabled,
      customTitle: 'Contrôle EPIC & Urgences Critiques',
      priorities: ['critique', 'haute'],
      sectionOrder: [
        'epics',
        'circonscriptions',
        'types',
        'communes',
        'socialAndPhotos',
      ],
      appearance: {
        ...base.appearance,
        reportTitle: 'Suivi des Urgences & Organismes EPIC',
        accentColor: '#9f1239',
        showProgressBars: true,
        hideZeroRows: true,
        visibleKpis: {
          ...base.appearance.visibleKpis,
          critical: true,
        },
      },
    });
  };

  const moveSectionOrder = (key: ReportSectionKey, dir: -1 | 1) => {
    const idx = config.sectionOrder.indexOf(key);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= config.sectionOrder.length) return;
    const next = [...config.sectionOrder];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onChange({ ...config, sectionOrder: next });
  };

  const applyCalendarPreset = (preset: CalendarDatePreset) => {
    const range = getCalendarPresetRange(preset, allAnomalies);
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

  const handleSaveNewPreset = () => {
    const clean = presetName.trim();
    if (!clean || !onSavePreset) return;
    onSavePreset(clean);
    setPresetName('');
  };

  return (
    <section
      aria-label="Studio de personnalisation libre de la synthèse"
      className="no-print max-w-[1120px] mx-auto mb-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#eff6ff] text-[#1d4ed8] flex items-center justify-center">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Studio de personnalisation libre · Main libre sur la Synthèse
            </h3>
            <p className="text-xs text-slate-500">
              {matchedCount} anomalie{matchedCount > 1 ? 's' : ''} retenue{matchedCount > 1 ? 's' : ''} · Filtrez par domaine exact (ex. ركود المياه), modifiez chaque bloc, mise en page, notes et modèles.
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
              Périmètre &amp; Domaines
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
              Composants &amp; Graphes
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('layout')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                activeSubTab === 'layout'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Note &amp; Signatures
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
              Style &amp; Police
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

      {/* Quick Templates + Saved Presets Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 mr-1">
            <Sparkles className="w-3.5 h-3.5 text-[#1d4ed8]" />
            Modèles rapides :
          </span>
          <button
            type="button"
            onClick={() => applyBuiltInTemplate('full')}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            Vue Complète
          </button>
          <button
            type="button"
            onClick={() => applyBuiltInTemplate('rokoud')}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 cursor-pointer"
          >
            Focus ركود المياه
          </button>
          <button
            type="button"
            onClick={() => applyBuiltInTemplate('executive_a5')}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            Bilan Exécutif A5
          </button>
          <button
            type="button"
            onClick={() => applyBuiltInTemplate('urgent_epics')}
            className="px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
          >
            Urgences &amp; EPIC
          </button>
          {presets.map((preset) => (
            <div
              key={preset.id}
              className="inline-flex items-center rounded-md border border-blue-200 bg-white overflow-hidden"
            >
              <button
                type="button"
                onClick={() => onApplyPreset?.(preset)}
                className="px-2.5 py-1 text-[11px] font-semibold text-[#1d4ed8] hover:bg-blue-50 cursor-pointer"
                title={`Charger le modèle "${preset.name}"`}
              >
                {preset.name}
              </button>
              {onDeletePreset && (
                <button
                  type="button"
                  onClick={() => onDeletePreset(preset.id)}
                  aria-label={`Supprimer le modèle ${preset.name}`}
                  className="px-1.5 py-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 border-l border-slate-200 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>

        {onSavePreset && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Nom du modèle à enregistrer…"
              className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md w-48 focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
            />
            <button
              type="button"
              disabled={!presetName.trim()}
              onClick={handleSaveNewPreset}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              Enregistrer
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: Scope, Flexible Dates & Domain Filtering */}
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
                  Période / Plage de dates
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
                  {calendarWeeks.map((w) => {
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
                        {w.isCurrent ? ' · En cours' : ''}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ ...config, weeks: [getCurrentWeekId()] })
                    }
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      config.weeks.length === 1 &&
                      config.weeks[0] === getCurrentWeekId()
                        ? 'bg-emerald-700 border-emerald-700 text-white'
                        : 'bg-white border-emerald-200 text-emerald-800 hover:bg-emerald-50'
                    }`}
                  >
                    Semaine actuelle
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ ...config, weeks: [] })}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      config.weeks.length === 0
                        ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                        : 'bg-white border-slate-200 text-[#1d4ed8] hover:bg-slate-50'
                    }`}
                  >
                    Toutes
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'today', label: "Aujourd'hui" },
                        { id: 'yesterday', label: 'Hier' },
                        { id: 'current_week', label: 'Cette semaine' },
                        { id: 'last_7_days', label: '7 derniers jours' },
                        { id: 'last_14_days', label: '14 derniers jours' },
                        { id: 'last_30_days', label: '30 derniers jours' },
                        { id: 'current_month', label: 'Ce mois' },
                        { id: 'previous_month', label: 'Mois précédent' },
                        { id: 'all_to_today', label: "Tout jusqu'à aujourd'hui" },
                      ] as const
                    ).map((preset) => {
                      const target = getCalendarPresetRange(preset.id, allAnomalies);
                      const isPresetActive =
                        config.dateFrom === target.dateFrom &&
                        config.dateTo === target.dateTo;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => applyCalendarPreset(preset.id)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border transition-colors cursor-pointer ${
                            isPresetActive
                              ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                              : 'border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-700'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-500">Du</span>
                    <input
                      type="date"
                      aria-label="Date de début"
                      value={config.dateFrom}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          dateRangeMode: 'custom_dates',
                          dateFrom: e.target.value,
                        })
                      }
                      className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
                    />
                    <span className="text-slate-500">au</span>
                    <input
                      type="date"
                      aria-label="Date de fin"
                      value={config.dateTo}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          dateRangeMode: 'custom_dates',
                          dateTo: e.target.value,
                        })
                      }
                      className="px-2 py-1 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
                    />
                    {config.dateFrom && config.dateTo && config.dateFrom > config.dateTo && (
                      <span className="text-[11px] font-medium text-amber-700">
                        Bornes inversées ({formatIsoToFr(config.dateTo)} →{' '}
                        {formatIsoToFr(config.dateFrom)} appliqué automatiquement)
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Dedicated Domain Selector (ركود المياه & all 70 domains) */}
          <div className="border border-blue-200 bg-blue-50/40 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Filtrer par Type / Domaine précis (ex. uniquement ركود المياه)
                </div>
                <p className="text-[11px] text-slate-600">
                  Choisissez si ce filtre s&apos;applique à toute la synthèse ou uniquement au composant « Répartition par type d&apos;anomalie ».
                </p>
              </div>
              <div className="inline-flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDomainScopeMode('global')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                    domainScopeMode === 'global'
                      ? 'bg-[#1d4ed8] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Toute la synthèse ({config.domaines.length || 'Tous'})
                </button>
                <button
                  type="button"
                  onClick={() => setDomainScopeMode('types_only')}
                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                    domainScopeMode === 'types_only'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Uniquement « Répartition par type » ({config.typesSectionOnlyDomaines.length || 'Tous'})
                </button>
              </div>
            </div>

            {/* Quick Domain Focus Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-slate-600 mr-1">
                Raccourcis :
              </span>
              {QUICK_FOCUS_DOMAINS.map((qd) => {
                const isFocused =
                  activeDomainSelection.length === 1 &&
                  activeDomainSelection[0] === qd.ordre;
                return (
                  <button
                    key={qd.ordre}
                    type="button"
                    onClick={() => applyQuickFocusDomain(qd.ordre, qd.label)}
                    className={`font-arabic px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                      isFocused
                        ? 'bg-[#0284c7] border-[#0284c7] text-white'
                        : 'bg-white border-slate-200 text-slate-800 hover:border-blue-300'
                    }`}
                  >
                    {qd.label}
                  </button>
                );
              })}
              {(config.domaines.length > 0 ||
                config.typesSectionOnlyDomaines.length > 0) && (
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      domaines: [],
                      typesSectionOnlyDomaines: [],
                    })
                  }
                  className="px-2 py-1 text-[11px] font-semibold text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  Tout réafficher
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={domainSearch}
                      onChange={(e) => setDomainSearch(e.target.value)}
                      placeholder="Rechercher un domaine (ex: ركود المياه, بالوعات, voirie…)"
                      className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                    />
                  </div>
                  {activeDomainSelection.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDomainSelection([])}
                      className="text-[11px] font-semibold text-[#1d4ed8] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Effacer ({activeDomainSelection.length})
                    </button>
                  )}
                </div>
                <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 pr-1">
                  {filteredDomains.map((dom) => {
                    const checked = activeDomainSelection.includes(dom.ordre);
                    return (
                      <label
                        key={dom.ordre}
                        className={`flex items-center justify-between gap-2 text-[11px] px-2 py-1 rounded border cursor-pointer ${
                          checked
                            ? 'bg-blue-50 border-blue-300 text-slate-900 font-semibold'
                            : 'border-transparent hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setDomainSelection(
                                toggleArrayItem<number>(
                                  activeDomainSelection,
                                  dom.ordre
                                )
                              )
                            }
                            className="rounded border-slate-300 text-[#1d4ed8]"
                          />
                          <span dir="rtl" className="font-arabic truncate">
                            {dom.domaineAr}
                          </span>
                        </span>
                        <span className="font-mono-tabular text-[10px] text-slate-400 shrink-0">
                          #{dom.ordre}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
                  <span>
                    Macro-catégories ({config.macroTypes.length || 'Toutes'})
                  </span>
                  {config.macroTypes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...config, macroTypes: [] })}
                      className="text-[#1d4ed8] cursor-pointer"
                    >
                      Toutes
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  {ANOMALY_TYPES.map((mt) => {
                    const checked = config.macroTypes.includes(mt.id);
                    return (
                      <label
                        key={mt.id}
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-700 cursor-pointer hover:bg-slate-50 px-1.5 py-0.5 rounded"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              onChange({
                                ...config,
                                macroTypes: toggleArrayItem<AnomalyTypeId>(
                                  config.macroTypes,
                                  mt.id
                                ),
                              })
                            }
                            className="rounded border-slate-300 text-[#1d4ed8]"
                          />
                          <span className="truncate">{mt.labelFr}</span>
                        </span>
                        <span
                          dir="rtl"
                          className="font-arabic text-[11px] text-slate-500 shrink-0"
                        >
                          {mt.shortLabelAr}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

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
                    { id: 'in_progress', label: 'En cours' },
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
                        const nextCircs = toggleArrayItem<CirconscriptionId>(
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
                    onClick={() => onChange({ ...config, sourcePageIds: [] })}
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
        </div>
      )}

      {/* TAB 2: Component Studio, Type Granularity, Charts & Table Columns */}
      {activeSubTab === 'charts' && (
        <div className="space-y-4">
          {/* Interactive Component Studio */}
          <div className="border border-slate-200 rounded-lg p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Gestionnaire libre des composants de la synthèse
                </div>
                <p className="text-[11px] text-slate-500">
                  Activez/masquez chaque bloc, renommez son titre, changez son ordre et sa disposition (tableau + graphe, empilé, tableau seul, graphe seul).
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.showSections.kpis}
                  onChange={() =>
                    onChange({
                      ...config,
                      showSections: {
                        ...config.showSections,
                        kpis: !config.showSections.kpis,
                      },
                    })
                  }
                  className="rounded border-slate-300 text-[#1d4ed8]"
                />
                Afficher le bandeau KPI
              </label>
            </div>

            <div className="space-y-2">
              {config.sectionOrder
                .filter(
                  (k) =>
                    !standardOnly ||
                    k === 'circonscriptions' ||
                    k === 'types' ||
                    k === 'epics'
                )
                .map((secKey, idx, arr) => {
                  const visible = config.showSections[secKey];
                  const customTitle = config.appearance.sectionTitles[secKey] ?? '';
                  const layout = config.appearance.sectionLayouts[secKey] ?? 'split';
                  return (
                    <div
                      key={secKey}
                      className={`grid grid-cols-1 md:grid-cols-12 gap-2 items-center px-3 py-2 rounded-lg border text-xs ${
                        visible
                          ? 'bg-slate-50 border-slate-200'
                          : 'bg-slate-50/40 border-dashed border-slate-200 opacity-70'
                      }`}
                    >
                      <div className="md:col-span-4 flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            onChange({
                              ...config,
                              showSections: {
                                ...config.showSections,
                                [secKey]: !visible,
                              },
                            })
                          }
                          aria-label={visible ? `Masquer ${SECTION_LABELS[secKey]}` : `Afficher ${SECTION_LABELS[secKey]}`}
                          className={`p-1.5 rounded-md border cursor-pointer shrink-0 ${
                            visible
                              ? 'bg-white border-slate-200 text-[#1d4ed8]'
                              : 'bg-slate-100 border-slate-200 text-slate-400'
                          }`}
                        >
                          {visible ? (
                            <Eye className="w-3.5 h-3.5" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <div className="min-w-0 flex-1">
                          <input
                            type="text"
                            value={customTitle}
                            onChange={(e) =>
                              updateAppearance({
                                sectionTitles: {
                                  ...config.appearance.sectionTitles,
                                  [secKey]: e.target.value,
                                },
                              })
                            }
                            placeholder={SECTION_LABELS[secKey]}
                            className="w-full px-2 py-1 text-xs font-semibold bg-white border border-slate-200 rounded focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                          />
                        </div>
                      </div>

                      <div className="md:col-span-4">
                        {secKey === 'communes' ? (
                          <span className="text-[11px] text-slate-500">
                            Tableau détaillé par commune
                          </span>
                        ) : (
                          <select
                            value={layout}
                            onChange={(e) =>
                              updateAppearance({
                                sectionLayouts: {
                                  ...config.appearance.sectionLayouts,
                                  [secKey]: e.target.value as SectionDisplayLayout,
                                },
                              })
                            }
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                          >
                            {LAYOUT_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                Disposition : {opt.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>

                      <div className="md:col-span-3">
                        {secKey === 'circonscriptions' && (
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
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                          >
                            <option value="horizontal_bar">Barres horizontales</option>
                            <option value="vertical_bar">Colonnes verticales</option>
                            <option value="grouped_bar">Comparées</option>
                            <option value="rate_bar">Taux (%)</option>
                          </select>
                        )}
                        {secKey === 'types' && (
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
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                          >
                            <option value="donut">Anneau (Donut)</option>
                            <option value="pie">Camembert (Pie)</option>
                            <option value="horizontal_bar">Barres horizontales</option>
                            <option value="vertical_bar">Colonnes verticales</option>
                            <option value="rate_bar">Taux (%)</option>
                          </select>
                        )}
                        {secKey === 'epics' && (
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
                            className="w-full px-2 py-1 text-xs bg-white border border-slate-200 rounded"
                          >
                            <option value="vertical_bar">Colonnes verticales</option>
                            <option value="horizontal_bar">Barres horizontales</option>
                            <option value="grouped_bar">Comparées</option>
                            <option value="rate_bar">Taux (%)</option>
                          </select>
                        )}
                      </div>

                      <div className="md:col-span-1 flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveSectionOrder(secKey, -1)}
                          className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          title="Monter"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === arr.length - 1}
                          onClick={() => moveSectionOrder(secKey, 1)}
                          className="p-1 rounded bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          title="Descendre"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Granularité Répartition par type d'anomalie */}
            <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Niveau « Répartition par type »
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChange({
                      ...config,
                      charts: createDefaultChartSelectionConfig(),
                      typeBreakdownLevel: 'macro',
                    })
                  }
                  className="text-[11px] text-[#1d4ed8] font-medium cursor-pointer"
                >
                  Défaut
                </button>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {(
                  [
                    {
                      id: 'macro',
                      label: 'Macro-catégories (5)',
                      desc: 'Synthèse officielle par grande famille',
                    },
                    {
                      id: 'domain',
                      label: 'Domaines précis (ركود المياه, البالوعات…)',
                      desc: 'Affiche chaque domaine exact en arabe',
                    },
                    {
                      id: 'group',
                      label: 'Groupes thématiques (9)',
                      desc: 'Regroupement par secteur opérationnel',
                    },
                    {
                      id: 'subtype',
                      label: 'Sous-types détaillés',
                      desc: 'Niveau le plus fin (domaine + motif)',
                    },
                  ] as { id: TypeBreakdownLevel; label: string; desc: string }[]
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() =>
                      onChange({ ...config, typeBreakdownLevel: lvl.id })
                    }
                    className={`text-left px-2.5 py-1.5 rounded-md border text-xs transition-colors cursor-pointer ${
                      config.typeBreakdownLevel === lvl.id
                        ? 'bg-[#eff6ff] border-[#1d4ed8] text-slate-900'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="font-semibold flex items-center justify-between">
                      <span>{lvl.label}</span>
                      {config.typeBreakdownLevel === lvl.id && (
                        <Check className="w-3.5 h-3.5 text-[#1d4ed8]" />
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500">{lvl.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* KPIs personnalisés */}
            <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
              <span className="block text-xs font-bold text-slate-900">
                Indicateurs KPI affichés
              </span>
              <div className="grid grid-cols-1 gap-1.5 text-xs">
                {(
                  [
                    { key: 'total', label: 'Total des anomalies' },
                    { key: 'treated', label: 'Dossiers traités' },
                    { key: 'untreated', label: 'Dossiers non traités' },
                    { key: 'rate', label: 'Taux de traitement (%)' },
                    { key: 'critical', label: 'Urgences Critiques' },
                    { key: 'social', label: 'Captés Réseaux Sociaux' },
                    { key: 'photos', label: 'Dossiers Photos Avant/Après' },
                  ] as { key: keyof VisibleKpiKeys; label: string }[]
                ).map((kpi) => (
                  <label
                    key={kpi.key}
                    className="inline-flex items-center gap-2 text-slate-700 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={config.appearance.visibleKpis[kpi.key]}
                      onChange={() =>
                        updateAppearance({
                          visibleKpis: {
                            ...config.appearance.visibleKpis,
                            [kpi.key]: !config.appearance.visibleKpis[kpi.key],
                          },
                        })
                      }
                      className="rounded border-slate-300 text-[#1d4ed8]"
                    />
                    <span>{kpi.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Tri, Colonnes & Lignes */}
            <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  Tri des tableaux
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

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Limite de lignes par tableau
                </label>
                <select
                  value={config.appearance.maxRowsPerTable}
                  onChange={(e) =>
                    updateAppearance({
                      maxRowsPerTable: Number(e.target.value),
                    })
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-md bg-slate-50 text-xs"
                >
                  <option value={0}>Toutes les lignes</option>
                  <option value={5}>Top 5</option>
                  <option value={8}>Top 8</option>
                  <option value={10}>Top 10</option>
                  <option value={15}>Top 15</option>
                </select>
              </div>

              <div className="space-y-1.5 pt-1 border-t border-slate-100 text-xs">
                {(
                  [
                    { key: 'hideZeroRows', label: 'Masquer les lignes à 0' },
                    { key: 'showUntreatedColumn', label: 'Colonne Restant (Non traité)' },
                    { key: 'showTauxColumn', label: 'Colonne Taux / Part (%)' },
                    { key: 'showProgressBars', label: 'Barres de progression dans tableaux' },
                  ] as const
                ).map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2 text-slate-700 cursor-pointer"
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

      {/* TAB 3: Editorial Notes, Signatures & Page Elements */}
      {activeSubTab === 'layout' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-6 border border-slate-200 rounded-lg p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <FileText className="w-4 h-4 text-[#1d4ed8]" />
                Bloc Note / Commentaire éditorial libre
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.appearance.showCustomNote}
                  onChange={() =>
                    updateAppearance({
                      showCustomNote: !config.appearance.showCustomNote,
                    })
                  }
                  className="rounded border-slate-300 text-[#1d4ed8]"
                />
                Afficher sur la feuille
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Titre de l&apos;encadré
                </label>
                <input
                  type="text"
                  value={config.appearance.customNoteTitle}
                  onChange={(e) =>
                    updateAppearance({ customNoteTitle: e.target.value })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Position sur la synthèse
                </label>
                <select
                  value={config.appearance.customNotePosition}
                  onChange={(e) =>
                    updateAppearance({
                      customNotePosition: e.target.value as 'top' | 'bottom',
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50"
                >
                  <option value="top">Haut (juste après les KPI)</option>
                  <option value="bottom">Bas (avant signatures / pied de page)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Contenu libre (observations, directives, priorités terrain…)
              </label>
              <textarea
                rows={3}
                value={config.appearance.customNoteBody}
                onChange={(e) =>
                  updateAppearance({ customNoteBody: e.target.value })
                }
                placeholder="Ex : Priorité d'intervention cette semaine sur les points de stagnation d'eaux (ركود المياه) avant les précipitations..."
                className="w-full px-2.5 py-2 text-xs border border-slate-200 rounded-md bg-slate-50 focus:bg-white"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Zone de Visa &amp; Signatures officielles
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.appearance.showSignatureBlock}
                    onChange={() =>
                      updateAppearance({
                        showSignatureBlock: !config.appearance.showSignatureBlock,
                      })
                    }
                    className="rounded border-slate-300 text-[#1d4ed8]"
                  />
                  Afficher
                </label>
              </div>
              {config.appearance.showSignatureBlock && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={config.appearance.signatureLeftLabel}
                    onChange={(e) =>
                      updateAppearance({ signatureLeftLabel: e.target.value })
                    }
                    placeholder="Signature gauche"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50"
                  />
                  <input
                    type="text"
                    value={config.appearance.signatureRightLabel}
                    onChange={(e) =>
                      updateAppearance({ signatureRightLabel: e.target.value })
                    }
                    placeholder="Signature droite"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-slate-50"
                  />
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-6 border border-slate-200 rounded-lg p-3.5 space-y-3">
            <span className="block text-xs font-bold text-slate-900">
              Textes officiels &amp; Éléments d&apos;en-tête / écran
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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

            <div className="grid grid-cols-2 gap-2 text-xs pt-2 border-t border-slate-100">
              {(
                [
                  { key: 'showHeaderBanner', label: 'En-tête document' },
                  { key: 'showWilayaLogo', label: 'Logo Wilaya dans en-tête' },
                  { key: 'showFooter', label: 'Pied de page' },
                  { key: 'showSectionNumbers', label: 'Numéros de blocs' },
                  { key: 'showDeltas', label: 'Évolution vs S−1 (Δ)' },
                  { key: 'showCharts', label: 'Afficher les graphiques' },
                  { key: 'showHeroBanner', label: 'Bandeau Commandement (écran)' },
                  { key: 'showNarrativeSummary', label: 'Résumé narratif (écran)' },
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
      )}

      {/* TAB 4: Colors, Typography, Density & Corners */}
      {activeSubTab === 'style' && (
        <div className="space-y-4">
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

          <div className="border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
            <div>
              <span className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Police typographique
              </span>
              <div className="flex flex-col gap-1">
                {(
                  [
                    { id: 'sans', label: 'Moderne (Plus Jakarta / Public)' },
                    { id: 'editorial', label: 'Officielle Serif (Source Serif 4)' },
                    { id: 'mono', label: 'Analytique (JetBrains Mono)' },
                  ] as { id: ReportFontFamily; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => updateAppearance({ fontFamily: f.id })}
                    className={`px-2.5 py-1.5 text-left rounded border text-[11px] font-medium cursor-pointer ${
                      config.appearance.fontFamily === f.id
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Échelle du texte
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'sm', label: 'Compact' },
                    { id: 'md', label: 'Standard' },
                    { id: 'lg', label: 'Grand' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => updateAppearance({ fontScale: s.id })}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                      config.appearance.fontScale === s.id
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Densité des tableaux
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['comfortable', 'compact'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => updateAppearance({ density: d })}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer ${
                      config.appearance.density === d
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    {d === 'comfortable' ? 'Confort' : 'Compact'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-bold text-slate-700 mb-1.5">
                Style des angles
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(['rounded', 'sharp'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => updateAppearance({ cornerStyle: c })}
                    className={`px-2.5 py-1 rounded border text-[11px] font-medium cursor-pointer ${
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
          </div>
        </div>
      )}
    </section>
  );
};
