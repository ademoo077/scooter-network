import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  FileDown,
  Filter,
  Loader2,
  Palette,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { formatFrDecimal } from '../data/anomaliesData';
import { ANOMALY_DOMAINS } from '../data/anomalyTaxonomy';
import {
  AnomalyTypeId,
  BreakdownRow,
  ChartSelectionConfig,
  CircEpicChartType,
  CirconscriptionId,
  EpicCode,
  FilterDimension,
  ReportAppearanceConfig,
  ReportSectionKey,
  SectionDisplayLayout,
  SynthesisCustomConfig,
  TableSortMode,
  TypeBreakdownLevel,
  TypeChartType,
} from '../types/anomaly';
import {
  createDefaultAppearanceConfig,
  createDefaultChartSelectionConfig,
  sortBreakdownRows,
  WeeklyReportMetrics,
} from '../utils/aggregateReport';
import { exportElementToPdf } from '../utils/pdfExport';
import {
  PAPER_DIMENSIONS,
  PrintPaperFormat,
} from '../utils/printFormat';
import {
  AnomalyDonutChart,
  HorizontalStackedChart,
  VerticalStackedChart,
} from './charts/ReportCharts';
import { WilayaLogo } from './WilayaLogo';

export type StandardSectionId = 'circonscriptions' | 'types' | 'epics';

interface A4ReportViewProps {
  metrics: WeeklyReportMetrics;
  activeDrilldown: FilterDimension | null;
  onDrilldown: (filter: FilterDimension) => void;
  paperFormat?: PrintPaperFormat;
  appearance?: ReportAppearanceConfig;
  charts?: ChartSelectionConfig;
  sectionOrder?: StandardSectionId[];
  tableSort?: TableSortMode;
  showKpis?: boolean;
  customConfig?: SynthesisCustomConfig;
  onUpdateConfig?: (
    updater: (prev: SynthesisCustomConfig) => SynthesisCustomConfig
  ) => void;
  onChangeCharts?: (next: ChartSelectionConfig) => void;
  onReorderSections?: (next: StandardSectionId[]) => void;
  onOpenCustomizer?: () => void;
  onQuickSwitchPeriod?: (
    action: 'last_30_days' | 'all_weeks' | 'prev_week' | 'new_anomaly'
  ) => void;
  hideCreateAction?: boolean;
  /** When set to 'communes', Section 1 renders breakdown by commune instead of Circonscription Administrative. */
  primaryTerritoryMode?: 'circonscriptions' | 'communes';
  /** Optional full list of communes in the territory so 0-count communes can appear when hideZeroRows is false. */
  territoryCommunes?: string[];
}

const CIRC_EPIC_CHART_LABELS: { id: CircEpicChartType; label: string }[] = [
  { id: 'horizontal_bar', label: 'Barres horiz.' },
  { id: 'vertical_bar', label: 'Barres vert.' },
  { id: 'grouped_bar', label: 'Comparé H/V' },
  { id: 'rate_bar', label: 'Taux %' },
];

const TYPE_CHART_LABELS: { id: TypeChartType; label: string }[] = [
  { id: 'donut', label: 'Anneau' },
  { id: 'pie', label: 'Camembert' },
  { id: 'horizontal_bar', label: 'Barres horiz.' },
  { id: 'vertical_bar', label: 'Colonnes' },
  { id: 'rate_bar', label: 'Taux %' },
];

const LAYOUT_OPTIONS: { id: SectionDisplayLayout; label: string }[] = [
  { id: 'split', label: 'Tableau + Graphe' },
  { id: 'stacked', label: 'Empilé' },
  { id: 'table_only', label: 'Tableau seul' },
  { id: 'chart_only', label: 'Graphe seul' },
];

const DEFAULT_SECTION_TITLES: Record<StandardSectionId, string> = {
  circonscriptions: 'Répartition par Circonscription Administrative',
  types: "Répartition par type d'anomalie",
  epics: 'Répartition par Epic',
};

const FONT_FAMILY_CSS: Record<ReportAppearanceConfig['fontFamily'], string> = {
  sans: "'Public Sans', 'Cairo', system-ui, sans-serif",
  editorial: "'Source Serif 4', 'Cairo', Georgia, serif",
  mono: "'JetBrains Mono', 'Cairo', monospace",
};

export const A4ReportView: React.FC<A4ReportViewProps> = ({
  metrics,
  activeDrilldown,
  onDrilldown,
  paperFormat = 'a4',
  appearance: propAppearance,
  charts: propCharts,
  sectionOrder: propSectionOrder,
  tableSort = 'reported_desc',
  showKpis = true,
  customConfig,
  onUpdateConfig,
  onChangeCharts,
  onReorderSections,
  onOpenCustomizer,
  onQuickSwitchPeriod,
  hideCreateAction = false,
  primaryTerritoryMode = 'circonscriptions',
  territoryCommunes,
}) => {
  const isCommuneMode = primaryTerritoryMode === 'communes';
  const sheetRef = useRef<HTMLElement>(null);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'exporting' | 'error'>(
    'idle'
  );
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);

  const appearance = propAppearance ?? createDefaultAppearanceConfig();
  const charts = propCharts ?? createDefaultChartSelectionConfig();
  const sectionOrder: StandardSectionId[] =
    propSectionOrder && propSectionOrder.length === 3
      ? propSectionOrder
      : ['circonscriptions', 'types', 'epics'];

  const showSections = customConfig?.showSections ?? {
    kpis: showKpis,
    circonscriptions: true,
    communes: false,
    types: true,
    epics: true,
    socialAndPhotos: false,
  };
  const effectiveShowKpis = showKpis && showSections.kpis;

  const isA5 = paperFormat === 'a5';
  const isCompact = appearance.density === 'compact';
  const cardRadius =
    appearance.cornerStyle === 'sharp' ? 'rounded-none' : 'rounded-[10px]';
  const smallRadius =
    appearance.cornerStyle === 'sharp' ? 'rounded-none' : 'rounded-[5px]';
  const dims = PAPER_DIMENSIONS[paperFormat];

  const fontScale = appearance.fontScale ?? 'md';
  const tableTextClass =
    fontScale === 'sm'
      ? 'text-[10px]'
      : fontScale === 'lg'
        ? 'text-[12px]'
        : 'text-[11px]';
  const thTextClass =
    fontScale === 'sm'
      ? 'text-[8.5px]'
      : fontScale === 'lg'
        ? 'text-[10px]'
        : 'text-[9.5px]';

  const typeBreakdownLevel: TypeBreakdownLevel =
    customConfig?.typeBreakdownLevel ?? 'macro';
  const typesOnlyDomaines = customConfig?.typesSectionOnlyDomaines ?? [];
  const globalDomaines = customConfig?.domaines ?? [];
  const effectiveTypesOnlyDomaines =
    typesOnlyDomaines.length > 0 ? typesOnlyDomaines : globalDomaines;

  const formatDelta = (delta: number | null, suffix: string) => {
    if (delta === null) return 'Référence';
    const sign = delta > 0 ? '+' : '';
    return `${sign}${delta} ${suffix}`;
  };

  const formatDeltaPts = (delta: number | null) => {
    if (delta === null) return 'Référence';
    const sign = delta > 0 ? '+' : '';
    return `${sign}${formatFrDecimal(delta)} pts`;
  };

  const applyMaxRows = <T extends string>(rows: BreakdownRow<T>[]) => {
    const filtered = appearance.hideZeroRows
      ? rows.filter((r) => r.reported > 0)
      : rows;
    if (appearance.maxRowsPerTable > 0) {
      return filtered.slice(0, appearance.maxRowsPerTable);
    }
    return filtered;
  };

  const displayedCircRows = useMemo<BreakdownRow<string>[]>(() => {
    if (isCommuneMode) {
      const existing = metrics.byCommune ?? [];
      let base: BreakdownRow<string>[] = existing;
      if (territoryCommunes && territoryCommunes.length > 0 && !appearance.hideZeroRows) {
        const byKey = new Map(existing.map((r) => [r.key, r]));
        const merged: BreakdownRow<string>[] = [];
        for (const communeName of territoryCommunes) {
          const hit = byKey.get(communeName);
          if (hit) {
            merged.push(hit);
            byKey.delete(communeName);
          } else {
            merged.push({
              key: communeName,
              label: communeName,
              reported: 0,
              treated: 0,
              inProgress: 0,
              untreated: 0,
              rate: 0,
              share: 0,
            });
          }
        }
        for (const leftover of byKey.values()) {
          merged.push(leftover);
        }
        base = merged;
      }
      return applyMaxRows(sortBreakdownRows(base, tableSort));
    }

    const active = metrics.byCirconscription.filter((r) => r.reported > 0);
    const base =
      active.length > 0 || appearance.hideZeroRows
        ? active
        : metrics.byCirconscription.slice(0, 5);
    return applyMaxRows(sortBreakdownRows(base, tableSort));
  }, [
    isCommuneMode,
    metrics.byCommune,
    metrics.byCirconscription,
    territoryCommunes,
    tableSort,
    appearance.hideZeroRows,
    appearance.maxRowsPerTable,
  ]);

  const effectiveTypeLevel: TypeBreakdownLevel =
    typesOnlyDomaines.length > 0 &&
    (typeBreakdownLevel === 'macro' || typeBreakdownLevel === 'group')
      ? 'domain'
      : typeBreakdownLevel;

  const displayedTypeRows = useMemo<BreakdownRow<string>[]>(() => {
    const onlyDomSet = new Set(effectiveTypesOnlyDomaines);
    let source: BreakdownRow<string>[] = [];

    if (effectiveTypeLevel === 'domain') {
      source =
        onlyDomSet.size > 0
          ? metrics.byDomain.filter((r) => onlyDomSet.has(Number(r.key)))
          : metrics.byDomain;
    } else if (effectiveTypeLevel === 'group') {
      source = metrics.byGroup;
    } else if (effectiveTypeLevel === 'subtype') {
      source =
        onlyDomSet.size > 0
          ? metrics.bySubtype.filter((r) =>
              onlyDomSet.has(Number(r.key.split('::')[0]))
            )
          : metrics.bySubtype;
    } else {
      source = metrics.byType;
    }

    const sorted = sortBreakdownRows(source, tableSort);
    return applyMaxRows(sorted);
  }, [
    effectiveTypeLevel,
    effectiveTypesOnlyDomaines,
    metrics.byDomain,
    metrics.byGroup,
    metrics.bySubtype,
    metrics.byType,
    tableSort,
    appearance.hideZeroRows,
    appearance.maxRowsPerTable,
  ]);

  const typesFooterTotals = useMemo(() => {
    if (effectiveTypesOnlyDomaines.length === 0) {
      return {
        reported: metrics.total,
        treated: metrics.treated,
        untreated: metrics.untreated,
        rate: metrics.rate,
        isSubset: false,
      };
    }
    const rep = displayedTypeRows.reduce((s, r) => s + r.reported, 0);
    const tr = displayedTypeRows.reduce((s, r) => s + r.treated, 0);
    return {
      reported: rep,
      treated: tr,
      untreated: rep - tr,
      rate: rep > 0 ? (tr / rep) * 100 : 0,
      isSubset: true,
    };
  }, [
    effectiveTypesOnlyDomaines,
    displayedTypeRows,
    metrics.total,
    metrics.treated,
    metrics.untreated,
    metrics.rate,
  ]);

  const displayedEpicRows = useMemo(() => {
    const active = metrics.byEpic.filter((r) => r.reported > 0);
    const base =
      active.length > 0 || appearance.hideZeroRows
        ? active
        : metrics.byEpic.slice(0, 5);
    return applyMaxRows(sortBreakdownRows(base, tableSort));
  }, [
    metrics.byEpic,
    tableSort,
    appearance.hideZeroRows,
    appearance.maxRowsPerTable,
  ]);

  const selectedTerritoryKey: string | null = isCommuneMode
    ? activeDrilldown?.kind === 'commune'
      ? activeDrilldown.value
      : null
    : activeDrilldown?.kind === 'circonscription'
      ? activeDrilldown.value
      : null;
  const selectedEpic =
    activeDrilldown?.kind === 'epic' ? activeDrilldown.value : null;
  const selectedTypeKey = useMemo(() => {
    if (!activeDrilldown) return null;
    if (activeDrilldown.kind === 'type' && effectiveTypeLevel === 'macro') {
      return activeDrilldown.value;
    }
    if (activeDrilldown.kind === 'domain' && effectiveTypeLevel === 'domain') {
      return String(activeDrilldown.value);
    }
    if (activeDrilldown.kind === 'group' && effectiveTypeLevel === 'group') {
      return String(activeDrilldown.value);
    }
    if (activeDrilldown.kind === 'subtype' && effectiveTypeLevel === 'subtype') {
      return activeDrilldown.value;
    }
    return null;
  }, [activeDrilldown, effectiveTypeLevel]);

  const handleTypeRowSelect = (row: BreakdownRow<string>) => {
    if (effectiveTypeLevel === 'domain') {
      onDrilldown({
        kind: 'domain',
        value: Number(row.key),
        title: `${row.label}${row.subLabel ? ` (${row.subLabel})` : ''}`,
      });
      return;
    }
    if (effectiveTypeLevel === 'group') {
      onDrilldown({
        kind: 'group',
        value: Number(row.key),
        title: `${row.label}${row.subLabel ? ` (${row.subLabel})` : ''}`,
      });
      return;
    }
    if (effectiveTypeLevel === 'subtype') {
      onDrilldown({
        kind: 'subtype',
        value: row.key,
        title: `${row.label}${row.subLabel ? ` · ${row.subLabel}` : ''}`,
      });
      return;
    }
    onDrilldown({
      kind: 'type',
      value: row.key as AnomalyTypeId,
      title: `${row.label}${row.subLabel ? ` (${row.subLabel})` : ''}`,
    });
  };

  const getSectionLayout = (sectionId: ReportSectionKey): SectionDisplayLayout => {
    const customLayout = appearance.sectionLayouts?.[sectionId];
    if (customLayout) return customLayout;
    return appearance.showCharts ? 'split' : 'table_only';
  };

  const setSectionLayout = (
    sectionId: ReportSectionKey,
    layout: SectionDisplayLayout
  ) => {
    onUpdateConfig?.((prev) => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        sectionLayouts: {
          ...prev.appearance.sectionLayouts,
          [sectionId]: layout,
        },
      },
    }));
  };

  const setSectionTitle = (sectionId: ReportSectionKey, title: string) => {
    onUpdateConfig?.((prev) => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        sectionTitles: {
          ...prev.appearance.sectionTitles,
          [sectionId]: title,
        },
      },
    }));
  };

  const toggleSectionVisibility = (
    key: 'kpis' | 'circonscriptions' | 'types' | 'epics',
    visible: boolean
  ) => {
    const targetKey =
      key === 'circonscriptions' && isCommuneMode ? 'communes' : key;
    onUpdateConfig?.((prev) => ({
      ...prev,
      showSections: {
        ...prev.showSections,
        [targetKey]: visible,
      },
    }));
  };

  const moveSection = (id: StandardSectionId, dir: -1 | 1) => {
    if (!onReorderSections) return;
    const idx = sectionOrder.indexOf(id);
    const targetIdx = idx + dir;
    if (idx < 0 || targetIdx < 0 || targetIdx >= sectionOrder.length) return;
    const next = [...sectionOrder];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    onReorderSections(next);
  };

  const handleDownloadPdf = async () => {
    if (!sheetRef.current || pdfStatus === 'exporting') return;
    setPdfStatus('exporting');
    setPdfError(null);
    try {
      const slug = metrics.weekMeta.periodLabel
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '_')
        .replace(/^_+|_+$/g, '');
      await exportElementToPdf(sheetRef.current, {
        filename: `synthese_wilaya_alger_${slug || metrics.weekMeta.id}_${paperFormat}.pdf`,
        paperFormat,
        backgroundColor: appearance.sheetBgColor,
      });
      setPdfStatus('idle');
    } catch (err) {
      setPdfStatus('error');
      setPdfError(
        err instanceof Error
          ? err.message
          : 'Impossible de générer le document PDF.'
      );
    }
  };

  const cellPy = isCompact ? 'py-[3.5px]' : 'py-[5.5px]';
  const sectionPad = isCompact ? 'px-3.5 py-2.5' : 'px-4 py-[13px]';

  const hiddenBlocks: {
    key: 'kpis' | 'circonscriptions' | 'types' | 'epics';
    label: string;
  }[] = [];
  const isTerritoryVisible = isCommuneMode
    ? showSections.communes
    : showSections.circonscriptions;
  if (!effectiveShowKpis) hiddenBlocks.push({ key: 'kpis', label: 'Indicateurs KPI' });
  if (!isTerritoryVisible)
    hiddenBlocks.push({
      key: 'circonscriptions',
      label: isCommuneMode ? 'Communes' : 'Circonscriptions',
    });
  if (!showSections.types)
    hiddenBlocks.push({ key: 'types', label: "Types d'anomalie" });
  if (!showSections.epics) hiddenBlocks.push({ key: 'epics', label: 'EPIC' });

  const visibleKpis = appearance.visibleKpis ?? {
    total: true,
    treated: true,
    untreated: true,
    rate: true,
    social: false,
    photos: false,
    critical: false,
  };

  const kpiCardsToRender = (
    ['total', 'treated', 'untreated', 'rate', 'critical', 'social', 'photos'] as const
  ).filter((k) => visibleKpis[k]);

  const renderSectionControls = (
    sectionId: StandardSectionId,
    index: number,
    canMoveUp: boolean,
    canMoveDown: boolean
  ) => {
    const layout = getSectionLayout(sectionId);
    const chartSelect =
      sectionId === 'types' ? (
        onChangeCharts && layout !== 'table_only' ? (
          <select
            aria-label="Type de graphique Typologie"
            value={charts.types}
            onChange={(e) =>
              onChangeCharts({
                ...charts,
                types: e.target.value as TypeChartType,
              })
            }
            className="no-print text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 cursor-pointer"
          >
            {TYPE_CHART_LABELS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        ) : null
      ) : onChangeCharts && layout !== 'table_only' ? (
        <select
          aria-label={`Type de graphique ${sectionId}`}
          value={charts[sectionId]}
          onChange={(e) =>
            onChangeCharts({
              ...charts,
              [sectionId]: e.target.value as CircEpicChartType,
            })
          }
          className="no-print text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 cursor-pointer"
        >
          {CIRC_EPIC_CHART_LABELS.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : null;

    return (
      <div className="no-print inline-flex items-center gap-1 flex-wrap">
        {chartSelect}
        {editMode && onUpdateConfig && (
          <select
            aria-label={`Disposition ${sectionId}`}
            value={layout}
            onChange={(e) =>
              setSectionLayout(sectionId, e.target.value as SectionDisplayLayout)
            }
            className="text-[10px] bg-blue-50 border border-blue-200 rounded px-1.5 py-0.5 text-blue-800 font-medium cursor-pointer"
          >
            {LAYOUT_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        )}
        {onReorderSections && (
          <div className="inline-flex items-center gap-0.5">
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => moveSection(sectionId, -1)}
              title="Monter ce bloc"
              className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => moveSection(sectionId, 1)}
              title="Descendre ce bloc"
              className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
          </div>
        )}
        {editMode && onUpdateConfig && (
          <button
            type="button"
            onClick={() => toggleSectionVisibility(sectionId, false)}
            title="Masquer ce bloc"
            className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-700 cursor-pointer"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  };

  const renderGridClasses = (layout: SectionDisplayLayout) => {
    if (layout === 'table_only' || layout === 'chart_only' || layout === 'stacked' || isA5) {
      return 'grid grid-cols-1 gap-3 items-center';
    }
    return 'grid grid-cols-1 gap-4 md:grid-cols-[1.18fr_0.82fr] md:items-center print:grid-cols-[1.18fr_0.82fr] print:items-center';
  };

  const renderTableWrapperClass = (layout: SectionDisplayLayout) => {
    if (layout === 'table_only') return 'overflow-x-auto min-w-0';
    if (layout === 'stacked' || isA5) return 'overflow-x-auto min-w-0 border-b pb-2.5';
    return 'overflow-x-auto min-w-0 border-b pb-3 md:border-b-0 md:pb-0 md:border-r md:pr-[14px] print:border-b-0 print:pb-0 print:border-r print:pr-[14px]';
  };

  const renderCustomNoteBlock = () => {
    if (!appearance.showCustomNote) return null;
    if (
      !editMode &&
      !appearance.customNoteBody.trim() &&
      !appearance.customNoteTitle.trim()
    ) {
      return null;
    }
    return (
      <section
        className={`${cardRadius} border px-3.5 py-2.5 space-y-1.5`}
        style={{
          backgroundColor: appearance.cardBgColor,
          borderColor: appearance.borderColor,
        }}
      >
        {editMode && onUpdateConfig ? (
          <div className="no-print space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={appearance.customNoteTitle}
                onChange={(e) =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    appearance: {
                      ...prev.appearance,
                      customNoteTitle: e.target.value,
                    },
                  }))
                }
                placeholder="Titre de l'observation..."
                className="flex-1 text-xs font-bold bg-white border border-slate-200 rounded px-2 py-1 text-slate-900"
              />
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    appearance: {
                      ...prev.appearance,
                      showCustomNote: false,
                    },
                  }))
                }
                className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                title="Masquer la note"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </button>
            </div>
            <textarea
              rows={2}
              value={appearance.customNoteBody}
              onChange={(e) =>
                onUpdateConfig((prev) => ({
                  ...prev,
                  appearance: {
                    ...prev.appearance,
                    customNoteBody: e.target.value,
                  },
                }))
              }
              placeholder="Saisissez vos observations ou instructions destinées au PDF..."
              className="w-full text-[11px] bg-white border border-slate-200 rounded px-2 py-1 text-slate-800"
            />
          </div>
        ) : (
          <>
            {appearance.customNoteTitle && (
              <div
                className="text-[11px] font-bold uppercase tracking-[0.04em]"
                style={{ color: appearance.accentColor }}
              >
                {appearance.customNoteTitle}
              </div>
            )}
            {appearance.customNoteBody && (
              <p
                className="text-[11px] leading-relaxed whitespace-pre-line"
                style={{ color: appearance.textColor }}
              >
                {appearance.customNoteBody}
              </p>
            )}
          </>
        )}
      </section>
    );
  };

  const isSectionShown = (id: StandardSectionId) =>
    id === 'circonscriptions' && isCommuneMode
      ? showSections.communes
      : showSections[id];

  const renderSection = (sectionId: StandardSectionId, index: number) => {
    if (!isSectionShown(sectionId)) return null;
    const visibleOrder = sectionOrder.filter((id) => isSectionShown(id));
    const visibleIdx = visibleOrder.indexOf(sectionId);
    const canMoveUp = Boolean(onReorderSections && index > 0);
    const canMoveDown = Boolean(
      onReorderSections && index < sectionOrder.length - 1
    );
    const layout = getSectionLayout(sectionId);
    const showTable = layout !== 'chart_only';
    const showChart = layout !== 'table_only';
    const defaultSectionTitle =
      sectionId === 'circonscriptions' && isCommuneMode
        ? 'Répartition par commune'
        : DEFAULT_SECTION_TITLES[sectionId];
    const customTitle = appearance.sectionTitles?.[sectionId];
    const effectiveTitle =
      customTitle && customTitle.trim().length > 0
        ? isCommuneMode &&
          sectionId === 'circonscriptions' &&
          customTitle === DEFAULT_SECTION_TITLES.circonscriptions
          ? 'Répartition par commune'
          : customTitle
        : defaultSectionTitle;

    const renderTitleNode = () => (
      <h2
        className="font-display text-[13px] font-bold flex items-center gap-2 min-w-0"
        style={{ color: appearance.textColor }}
      >
        {appearance.showSectionNumbers && (
          <span
            className={`inline-flex items-center justify-center w-[18px] h-[18px] shrink-0 ${smallRadius} text-white text-[10px] font-bold`}
            style={{ backgroundColor: appearance.textColor }}
          >
            {visibleIdx + 1}
          </span>
        )}
        {editMode && onUpdateConfig ? (
          <input
            type="text"
            value={effectiveTitle}
            onChange={(e) => setSectionTitle(sectionId, e.target.value)}
            aria-label={`Titre du bloc ${sectionId}`}
            className="no-print text-[12.5px] font-bold bg-slate-50 border border-slate-300 rounded px-2 py-0.5 text-slate-900 min-w-[210px]"
          />
        ) : (
          <span>{effectiveTitle}</span>
        )}
      </h2>
    );

    if (sectionId === 'circonscriptions') {
      return (
        <article
          key="circonscriptions"
          className={`${cardRadius} ${sectionPad} flex flex-col gap-2.5 border`}
          style={{
            backgroundColor: appearance.sheetBgColor,
            borderColor: appearance.borderColor,
          }}
        >
          <div
            className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            {renderTitleNode()}
            <div className="flex items-center gap-2.5 text-[10px] font-medium text-[#64748b] flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-[2px]"
                  style={{ backgroundColor: appearance.treatedColor }}
                />
                Traité
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-[2px]"
                  style={{ backgroundColor: appearance.untreatedColor }}
                />
                Non traité
              </span>
              {renderSectionControls('circonscriptions', index, canMoveUp, canMoveDown)}
            </div>
          </div>

          <div className={renderGridClasses(layout)}>
            {showTable && (
              <div
                className={renderTableWrapperClass(layout)}
                style={{ borderColor: appearance.borderColor }}
              >
                <table className={`w-full border-collapse ${tableTextClass}`}>
                  <thead>
                    <tr>
                      <th
                        className={`text-left ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        {isCommuneMode ? 'Commune' : 'Circonscription Administrative'}
                      </th>
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Signalé
                      </th>
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Traité
                      </th>
                      {appearance.showUntreatedColumn && (
                        <th
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            borderColor: appearance.borderColor,
                          }}
                        >
                          Reste
                        </th>
                      )}
                      {appearance.showTauxColumn && (
                        <th
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            borderColor: appearance.borderColor,
                          }}
                        >
                          Taux
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {displayedCircRows.map((row, rIdx) => {
                      const isLast = rIdx === displayedCircRows.length - 1;
                      const isSelected = selectedTerritoryKey === row.key;
                      return (
                        <tr
                          key={row.key}
                          onClick={() =>
                            isCommuneMode
                              ? onDrilldown({
                                  kind: 'commune',
                                  value: row.key,
                                  title: row.label,
                                })
                              : onDrilldown({
                                  kind: 'circonscription',
                                  value: row.key as CirconscriptionId,
                                  title: row.label,
                                })
                          }
                          className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                            isSelected ? 'bg-blue-50/70' : ''
                          }`}
                        >
                          <td
                            className={`px-[7px] ${cellPy} font-semibold border-b`}
                            style={{
                              color: appearance.textColor,
                              borderColor: isLast
                                ? appearance.borderColor
                                : '#f1f5f9',
                            }}
                          >
                            <div>{row.label}</div>
                            {appearance.showProgressBars && (
                              <div className="mt-1 h-[3px] w-full rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, row.rate))}%`,
                                    backgroundColor: appearance.treatedColor,
                                  }}
                                />
                              </div>
                            )}
                          </td>
                          <td
                            className={`px-[7px] ${cellPy} text-right font-mono-tabular font-medium text-[#334155] border-b`}
                            style={{
                              borderColor: isLast
                                ? appearance.borderColor
                                : '#f1f5f9',
                            }}
                          >
                            {row.reported}
                          </td>
                          <td
                            className={`px-[7px] ${cellPy} text-right font-mono-tabular font-semibold border-b`}
                            style={{
                              color: appearance.treatedColor,
                              borderColor: isLast
                                ? appearance.borderColor
                                : '#f1f5f9',
                            }}
                          >
                            {row.treated}
                          </td>
                          {appearance.showUntreatedColumn && (
                            <td
                              className={`px-[7px] ${cellPy} text-right font-mono-tabular font-semibold border-b`}
                              style={{
                                color: appearance.untreatedColor,
                                borderColor: isLast
                                  ? appearance.borderColor
                                  : '#f1f5f9',
                              }}
                            >
                              {row.untreated}
                            </td>
                          )}
                          {appearance.showTauxColumn && (
                            <td
                              className={`px-[7px] ${cellPy} text-right font-mono-tabular text-[#64748b] border-b`}
                              style={{
                                borderColor: isLast
                                  ? appearance.borderColor
                                  : '#f1f5f9',
                              }}
                            >
                              {formatFrDecimal(row.rate)}%
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td
                        className={`px-[7px] py-[6px] font-bold ${tableTextClass}`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.textColor,
                        }}
                      >
                        {isCommuneMode ? 'Total Communes' : 'Total Circonscriptions'}
                      </td>
                      <td
                        className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.textColor,
                        }}
                      >
                        {metrics.total}
                      </td>
                      <td
                        className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.textColor,
                        }}
                      >
                        {metrics.treated}
                      </td>
                      {appearance.showUntreatedColumn && (
                        <td
                          className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.untreatedColor,
                          }}
                        >
                          {metrics.untreated}
                        </td>
                      )}
                      {appearance.showTauxColumn && (
                        <td
                          className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.accentColor,
                          }}
                        >
                          {formatFrDecimal(metrics.rate)}%
                        </td>
                      )}
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {showChart && (
              <div className="flex flex-col items-center justify-center">
                <div className="text-[9.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5 self-start">
                  {isCommuneMode ? 'Volume par commune' : 'Volume par circonscription'}
                </div>
                <HorizontalStackedChart<string>
                  rows={displayedCircRows}
                  selectedKey={selectedTerritoryKey}
                  chartType={charts.circonscriptions}
                  treatedColor={appearance.treatedColor}
                  untreatedColor={appearance.untreatedColor}
                  accentColor={appearance.accentColor}
                  ariaLabel={
                    isCommuneMode
                      ? 'Volume par commune'
                      : 'Volume par Circonscription Administrative'
                  }
                  onSelect={(id) => {
                    const found = displayedCircRows.find((r) => r.key === id);
                    if (isCommuneMode) {
                      onDrilldown({
                        kind: 'commune',
                        value: id,
                        title: found?.label ?? id,
                      });
                    } else {
                      onDrilldown({
                        kind: 'circonscription',
                        value: id as CirconscriptionId,
                        title: found?.label ?? id,
                      });
                    }
                  }}
                />
              </div>
            )}
          </div>
        </article>
      );
    }

    if (sectionId === 'types') {
      return (
        <article
          key="types"
          className={`${cardRadius} ${sectionPad} flex flex-col gap-2.5 border`}
          style={{
            backgroundColor: appearance.sheetBgColor,
            borderColor: appearance.borderColor,
          }}
        >
          <div
            className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            {renderTitleNode()}
            <div className="flex items-center gap-2 text-[10px] font-medium text-[#64748b] flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-[2px]"
                  style={{ backgroundColor: appearance.accentColor }}
                />
                {typesFooterTotals.isSubset
                  ? `Sélection (${typesFooterTotals.reported} / ${metrics.total})`
                  : `Part du volume total (${metrics.total})`}
              </span>
              {renderSectionControls('types', index, canMoveUp, canMoveDown)}
            </div>
          </div>

          {/* Direct component customization bar for Répartition par type (no-print) */}
          {onUpdateConfig && (
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1">
                  <Filter className="w-3 h-3" />
                  Niveau :
                </span>
                {(
                  [
                    { id: 'macro', label: 'Macro (5)' },
                    { id: 'domain', label: 'Domaines (70)' },
                    { id: 'group', label: 'Groupes (9)' },
                    { id: 'subtype', label: 'Sous-types' },
                  ] as const
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        typeBreakdownLevel: lvl.id,
                      }))
                    }
                    className={`px-2 py-0.5 rounded text-[10.5px] font-semibold transition-colors cursor-pointer ${
                      effectiveTypeLevel === lvl.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig((prev) => {
                      const active = prev.typesSectionOnlyDomaines.includes(28);
                      return {
                        ...prev,
                        typeBreakdownLevel: active ? prev.typeBreakdownLevel : 'domain',
                        typesSectionOnlyDomaines: active ? [] : [28],
                      };
                    })
                  }
                  dir="rtl"
                  className={`font-arabic px-2 py-0.5 rounded text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                    effectiveTypesOnlyDomaines.includes(28) &&
                    effectiveTypesOnlyDomaines.length === 1
                      ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                  }`}
                  title="Afficher uniquement ركود المياه dans ce composant"
                >
                  ركود المياه فقط
                </button>
                <select
                  aria-label="Filtrer uniquement un domaine dans Répartition par type"
                  value={
                    typesOnlyDomaines.length === 1
                      ? String(typesOnlyDomaines[0])
                      : ''
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    onUpdateConfig((prev) => ({
                      ...prev,
                      typeBreakdownLevel:
                        val === ''
                          ? prev.typeBreakdownLevel
                          : prev.typeBreakdownLevel === 'subtype'
                            ? 'subtype'
                            : 'domain',
                      typesSectionOnlyDomaines: val === '' ? [] : [Number(val)],
                    }));
                  }}
                  className="text-[10.5px] bg-white border border-slate-200 rounded px-2 py-0.5 text-slate-700 max-w-[200px] cursor-pointer"
                >
                  <option value="">Tous les domaines…</option>
                  {ANOMALY_DOMAINS.map((d) => (
                    <option key={d.ordre} value={String(d.ordre)}>
                      {d.domaineAr}
                    </option>
                  ))}
                </select>
                {typesOnlyDomaines.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateConfig((prev) => ({
                        ...prev,
                        typesSectionOnlyDomaines: [],
                      }))
                    }
                    title="Réinitialiser le filtre de ce composant"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                    Tout
                  </button>
                )}
              </div>
            </div>
          )}

          {displayedTypeRows.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 py-5 text-center text-xs text-slate-500">
              Aucune anomalie sur la période pour ce filtre de domaine.
            </div>
          ) : (
            <div className={renderGridClasses(layout)}>
              {showTable && (
                <div
                  className={renderTableWrapperClass(layout)}
                  style={{ borderColor: appearance.borderColor }}
                >
                  <table className={`w-full border-collapse ${tableTextClass}`}>
                    <thead>
                      <tr>
                        <th
                          className={`text-left ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            borderColor: appearance.borderColor,
                          }}
                        >
                          {effectiveTypeLevel === 'domain'
                            ? 'Domaine'
                            : effectiveTypeLevel === 'group'
                              ? 'Groupe'
                              : effectiveTypeLevel === 'subtype'
                                ? 'Sous-type'
                                : "Type d'anomalie"}
                        </th>
                        <th
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            borderColor: appearance.borderColor,
                          }}
                        >
                          Signalé
                        </th>
                        <th
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            borderColor: appearance.borderColor,
                          }}
                        >
                          Traité
                        </th>
                        {appearance.showUntreatedColumn && (
                          <th
                            className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                            style={{
                              backgroundColor: appearance.cardBgColor,
                              borderColor: appearance.borderColor,
                            }}
                          >
                            Reste
                          </th>
                        )}
                        {appearance.showTauxColumn && (
                          <th
                            className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                            style={{
                              backgroundColor: appearance.cardBgColor,
                              borderColor: appearance.borderColor,
                            }}
                          >
                            Taux
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {displayedTypeRows.map((row, rIdx) => {
                        const isLast = rIdx === displayedTypeRows.length - 1;
                        const isSelected = selectedTypeKey === row.key;
                        return (
                          <tr
                            key={row.key}
                            onClick={() => handleTypeRowSelect(row)}
                            className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                              isSelected ? 'bg-blue-50/70' : ''
                            }`}
                          >
                            <td
                              dir="rtl"
                              style={{
                                textAlign: 'left',
                                color: appearance.textColor,
                                borderColor: isLast
                                  ? appearance.borderColor
                                  : '#f1f5f9',
                              }}
                              className={`font-arabic px-[7px] ${cellPy} font-semibold border-b`}
                            >
                              {effectiveTypeLevel === 'subtype' ? (
                                <div className="w-full">{row.label}</div>
                              ) : (
                                <div className="flex items-center justify-between gap-2">
                                  <span>{row.label}</span>
                                  {row.subLabel && effectiveTypeLevel !== 'macro' && (
                                    <span
                                      dir="ltr"
                                      className="text-[9px] font-sans font-normal text-slate-400 truncate max-w-[120px]"
                                    >
                                      {row.subLabel}
                                    </span>
                                  )}
                                </div>
                              )}
                              {appearance.showProgressBars && (
                                <div className="mt-1 h-[3px] w-full rounded-full bg-slate-100 overflow-hidden">
                                  <div
                                    className="h-full rounded-full"
                                    style={{
                                      width: `${Math.min(100, Math.max(0, row.rate))}%`,
                                      backgroundColor: appearance.treatedColor,
                                    }}
                                  />
                                </div>
                              )}
                            </td>
                            <td
                              className={`px-[7px] ${cellPy} text-right font-mono-tabular font-medium text-[#334155] border-b`}
                              style={{
                                borderColor: isLast
                                  ? appearance.borderColor
                                  : '#f1f5f9',
                              }}
                            >
                              {row.reported}
                            </td>
                            <td
                              className={`px-[7px] ${cellPy} text-right font-mono-tabular font-semibold border-b`}
                              style={{
                                color: appearance.treatedColor,
                                borderColor: isLast
                                  ? appearance.borderColor
                                  : '#f1f5f9',
                              }}
                            >
                              {row.treated}
                            </td>
                            {appearance.showUntreatedColumn && (
                              <td
                                className={`px-[7px] ${cellPy} text-right font-mono-tabular font-semibold border-b`}
                                style={{
                                  color: appearance.untreatedColor,
                                  borderColor: isLast
                                    ? appearance.borderColor
                                    : '#f1f5f9',
                                }}
                              >
                                {row.untreated}
                              </td>
                            )}
                            {appearance.showTauxColumn && (
                              <td
                                className={`px-[7px] ${cellPy} text-right font-mono-tabular text-[#64748b] border-b`}
                                style={{
                                  borderColor: isLast
                                    ? appearance.borderColor
                                    : '#f1f5f9',
                                }}
                              >
                                {formatFrDecimal(row.rate)}%
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td
                          className={`px-[7px] py-[6px] font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.textColor,
                          }}
                        >
                          {typesFooterTotals.isSubset
                            ? 'Total sélection'
                            : 'Total par type'}
                        </td>
                        <td
                          className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.textColor,
                          }}
                        >
                          {typesFooterTotals.reported}
                        </td>
                        <td
                          className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.textColor,
                          }}
                        >
                          {typesFooterTotals.treated}
                        </td>
                        {appearance.showUntreatedColumn && (
                          <td
                            className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                            style={{
                              backgroundColor: appearance.cardBgColor,
                              color: appearance.untreatedColor,
                            }}
                          >
                            {typesFooterTotals.untreated}
                          </td>
                        )}
                        {appearance.showTauxColumn && (
                          <td
                            className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                            style={{
                              backgroundColor: appearance.cardBgColor,
                              color: appearance.accentColor,
                            }}
                          >
                            {formatFrDecimal(typesFooterTotals.rate)}%
                          </td>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {showChart && (
                <div className="flex flex-col items-center justify-center">
                  <div className="text-[9.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5 self-start">
                    Distribution par typologie
                  </div>
                  <AnomalyDonutChart
                    rows={displayedTypeRows}
                    total={typesFooterTotals.reported}
                    selectedKey={selectedTypeKey}
                    chartType={charts.types}
                    treatedColor={appearance.treatedColor}
                    untreatedColor={appearance.untreatedColor}
                    accentColor={appearance.accentColor}
                    onSelect={(id) => {
                      const found = displayedTypeRows.find((r) => r.key === id);
                      if (found) handleTypeRowSelect(found);
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </article>
      );
    }

    return (
      <article
        key="epics"
        className={`${cardRadius} ${sectionPad} flex flex-col gap-2.5 border`}
        style={{
          backgroundColor: appearance.sheetBgColor,
          borderColor: appearance.borderColor,
        }}
      >
        <div
          className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b"
          style={{ borderColor: appearance.borderColor }}
        >
          {renderTitleNode()}
          <div className="flex items-center gap-2.5 text-[10px] font-medium text-[#64748b] flex-wrap">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-[2px]"
                style={{ backgroundColor: appearance.treatedColor }}
              />
              Traité
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2 h-2 rounded-[2px]"
                style={{ backgroundColor: appearance.untreatedColor }}
              />
              Non traité
            </span>
            {renderSectionControls('epics', index, canMoveUp, canMoveDown)}
          </div>
        </div>

        <div className={renderGridClasses(layout)}>
          {showTable && (
            <div
              className={renderTableWrapperClass(layout)}
              style={{ borderColor: appearance.borderColor }}
            >
              <table className={`w-full border-collapse ${tableTextClass}`}>
                <thead>
                  <tr>
                    <th
                      className={`text-left ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Epic
                    </th>
                    <th
                      className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Signalé
                    </th>
                    <th
                      className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Traité
                    </th>
                    {appearance.showUntreatedColumn && (
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Reste
                      </th>
                    )}
                    {appearance.showTauxColumn && (
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Taux
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {displayedEpicRows.map((row, rIdx) => {
                    const isLast = rIdx === displayedEpicRows.length - 1;
                    const isSelected = selectedEpic === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() =>
                          onDrilldown({
                            kind: 'epic',
                            value: row.key as EpicCode,
                            title: `${row.label} · ${row.subLabel ?? ''}`,
                          })
                        }
                        className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                          isSelected ? 'bg-blue-50/70' : ''
                        }`}
                      >
                        <td
                          className={`px-[7px] ${cellPy} font-semibold border-b`}
                          style={{
                            color: appearance.textColor,
                            borderColor: isLast
                              ? appearance.borderColor
                              : '#f1f5f9',
                          }}
                        >
                          <div>
                            <span
                              dir={row.key === 'COMMUNES' ? 'rtl' : undefined}
                              className={`${
                                row.key === 'COMMUNES'
                                  ? 'font-arabic'
                                  : 'font-mono-tabular'
                              } inline-block text-[9.5px] px-1 py-0.5 rounded-[3px] font-semibold`}
                              style={{
                                color: appearance.accentColor,
                                backgroundColor: `${appearance.accentColor}15`,
                              }}
                            >
                              {row.label}
                            </span>
                          </div>
                          {appearance.showProgressBars && (
                            <div className="mt-1 h-[3px] w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${Math.min(100, Math.max(0, row.rate))}%`,
                                  backgroundColor: appearance.treatedColor,
                                }}
                              />
                            </div>
                          )}
                        </td>
                        <td
                          className={`px-[7px] ${cellPy} text-right font-mono-tabular font-medium text-[#334155] border-b`}
                          style={{
                            borderColor: isLast
                              ? appearance.borderColor
                              : '#f1f5f9',
                          }}
                        >
                          {row.reported}
                        </td>
                        <td
                          className={`px-[7px] ${cellPy} text-right font-mono-tabular font-semibold border-b`}
                          style={{
                            color: appearance.treatedColor,
                            borderColor: isLast
                              ? appearance.borderColor
                              : '#f1f5f9',
                          }}
                        >
                          {row.treated}
                        </td>
                        {appearance.showUntreatedColumn && (
                          <td
                            className={`px-[7px] ${cellPy} text-right font-mono-tabular font-semibold border-b`}
                            style={{
                              color: appearance.untreatedColor,
                              borderColor: isLast
                                ? appearance.borderColor
                                : '#f1f5f9',
                            }}
                          >
                            {row.untreated}
                          </td>
                        )}
                        {appearance.showTauxColumn && (
                          <td
                            className={`px-[7px] ${cellPy} text-right font-mono-tabular text-[#64748b] border-b`}
                            style={{
                              borderColor: isLast
                                ? appearance.borderColor
                                : '#f1f5f9',
                            }}
                          >
                            {formatFrDecimal(row.rate)}%
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr>
                    <td
                      className={`px-[7px] py-[6px] font-bold ${tableTextClass}`}
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      Total par EPIC
                    </td>
                    <td
                      className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      {metrics.total}
                    </td>
                    <td
                      className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      {metrics.treated}
                    </td>
                    {appearance.showUntreatedColumn && (
                      <td
                        className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.untreatedColor,
                        }}
                      >
                        {metrics.untreated}
                      </td>
                    )}
                    {appearance.showTauxColumn && (
                      <td
                        className={`px-[7px] py-[6px] text-right font-mono-tabular font-bold ${tableTextClass}`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          color: appearance.accentColor,
                        }}
                      >
                        {formatFrDecimal(metrics.rate)}%
                      </td>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          {showChart && (
            <div className="flex flex-col items-center justify-center">
              <div className="text-[9.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5 self-start">
                Avancement par EPIC
              </div>
              <VerticalStackedChart
                rows={displayedEpicRows}
                selectedKey={selectedEpic}
                chartType={charts.epics}
                treatedColor={appearance.treatedColor}
                untreatedColor={appearance.untreatedColor}
                accentColor={appearance.accentColor}
                onSelect={(code) => {
                  const found = displayedEpicRows.find((r) => r.key === code);
                  onDrilldown({
                    kind: 'epic',
                    value: code,
                    title: `${found?.label ?? code} · ${found?.subLabel ?? ''}`,
                  });
                }}
              />
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="w-full min-w-0 pb-6 sm:pb-8 print:overflow-visible print:pb-0">
      {/* Direct PDF Export + Sheet Quick Bar attached to A4ReportView */}
      <div
        className="no-print mx-auto mb-3 flex w-full flex-col gap-2.5 text-xs text-slate-600 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
        style={{ maxWidth: `${dims.widthPx}px` }}
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-semibold text-slate-700">
            Aperçu {dims.label}{' '}
            <span className="hidden sm:inline font-normal">({dims.dimensionsMm})</span>
          </span>
          <span className="text-slate-400">·</span>
          <span className="tabular-nums">
            {metrics.total} signalements · {formatFrDecimal(metrics.rate)}% traité
          </span>
          {effectiveTypesOnlyDomaines.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
              Domaine filtré ({effectiveTypesOnlyDomaines.length})
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
          {onUpdateConfig && (
            <button
              type="button"
              onClick={() => setEditMode((v) => !v)}
              className={`inline-flex min-h-9 items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer sm:whitespace-nowrap ${
                editMode
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {editMode ? 'Terminer' : 'Édition blocs'}
              </span>
            </button>
          )}
          {onOpenCustomizer && (
            <button
              type="button"
              onClick={onOpenCustomizer}
              className="inline-flex min-h-9 items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer sm:whitespace-nowrap"
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Personnaliser</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfStatus === 'exporting'}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer whitespace-nowrap ${
              onUpdateConfig && onOpenCustomizer ? 'col-span-2 sm:col-span-1' : ''
            }`}
            style={{ backgroundColor: appearance.accentColor }}
          >
            {pdfStatus === 'exporting' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Génération PDF...
              </>
            ) : (
              <>
                <FileDown className="w-3.5 h-3.5" />
                Télécharger PDF ({dims.label})
              </>
            )}
          </button>
        </div>
      </div>

      {/* Restore bar for hidden blocks */}
      {onUpdateConfig && hiddenBlocks.length > 0 && (
        <div
          className="no-print mx-auto mb-2.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2 flex flex-wrap items-center gap-2 text-xs"
          style={{ maxWidth: `${dims.widthPx}px` }}
        >
          <span className="font-semibold text-slate-600">Blocs masqués :</span>
          {hiddenBlocks.map((b) => (
            <button
              key={b.key}
              type="button"
              onClick={() => toggleSectionVisibility(b.key, true)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 hover:border-blue-300 hover:text-blue-700 font-medium cursor-pointer"
            >
              <Eye className="w-3 h-3" />
              Afficher {b.label}
            </button>
          ))}
        </div>
      )}

      {pdfStatus === 'error' && pdfError && (
        <div
          role="alert"
          className="no-print mx-auto mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-[#be123c]"
          style={{ maxWidth: `${dims.widthPx}px` }}
        >
          Échec de l&apos;export PDF : {pdfError}
        </div>
      )}

      <main
        ref={sheetRef}
        data-paper-format={paperFormat}
        className={`print-only-sheet mx-auto w-full min-w-0 rounded-xl border shadow-sm flex flex-col p-3.5 sm:p-6 md:p-7 print:rounded-none print:border-0 print:p-0 print:shadow-none ${
          isA5 ? 'sm:min-h-[700px]' : 'md:min-h-[1040px]'
        }`}
        style={{
          maxWidth: `${dims.widthPx}px`,
          gap: `${isCompact ? Math.max(8, dims.gapPx - 4) : dims.gapPx}px`,
          backgroundColor: appearance.sheetBgColor,
          color: appearance.textColor,
          borderColor: appearance.borderColor,
          fontFamily: FONT_FAMILY_CSS[appearance.fontFamily ?? 'sans'],
        }}
      >
        {/* Header */}
        {appearance.showHeaderBanner && (
          <header
            className={`flex flex-col items-start gap-2.5 border-b-2 sm:flex-row sm:items-end sm:justify-between print:flex-row print:items-end print:justify-between ${
              isA5 ? 'pb-2' : 'pb-3'
            }`}
            style={{ borderColor: appearance.textColor }}
          >
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {appearance.showWilayaLogo !== false && (
                <WilayaLogo size={isA5 ? 'sm' : 'md'} className="shrink-0" />
              )}
              <div className="min-w-0">
                <div
                  className={`font-bold tracking-[0.06em] uppercase mb-0.5 sm:mb-1 ${
                    isA5 ? 'text-[8.5px]' : 'text-[9px] sm:text-[10px]'
                  }`}
                  style={{ color: appearance.accentColor }}
                >
                  {appearance.eyebrowText}
                </div>
                <h1
                  className={`font-display font-extrabold tracking-[-0.02em] leading-[1.2] break-words ${
                    isA5 ? 'text-[15px] sm:text-[16px]' : 'text-[17px] sm:text-[22px]'
                  }`}
                  style={{ color: appearance.textColor }}
                >
                  {appearance.reportTitle}
                </h1>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 sm:items-end sm:text-right print:items-end print:text-right shrink-0">
              <div
                className={`inline-flex items-center gap-1.5 rounded border font-semibold ${
                  isA5 ? 'px-2 py-0.5 text-[9.5px]' : 'px-2.5 py-1 text-[11px]'
                }`}
                style={{
                  backgroundColor: appearance.cardBgColor,
                  borderColor: appearance.borderColor,
                  color: appearance.textColor,
                }}
              >
                <span
                  className="w-1.5 h-1.5 rounded-[1px]"
                  style={{ backgroundColor: appearance.accentColor }}
                  aria-hidden="true"
                />
                <span>{metrics.weekMeta.periodLabel}</span>
              </div>
              <div
                className={`text-[#64748b] font-medium ${
                  isA5 ? 'text-[9px]' : 'text-[10.5px]'
                }`}
              >
                {isCommuneMode &&
                appearance.subtitleText === 'Périmètre : Circonscriptions · EPIC'
                  ? 'Périmètre : Communes · EPIC'
                  : appearance.subtitleText}
              </div>
            </div>
          </header>
        )}

        {appearance.customNotePosition === 'top' && renderCustomNoteBlock()}

        {metrics.total === 0 && onQuickSwitchPeriod && (
          <div
            className="no-print rounded-lg border border-dashed px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: appearance.cardBgColor,
              borderColor: appearance.borderColor,
            }}
          >
            <span className="font-medium" style={{ color: appearance.textColor }}>
              Aucun signalement enregistré sur la période{' '}
              <strong>{metrics.weekMeta.periodLabel}</strong> pour le moment.
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {!hideCreateAction && (
                <button
                  type="button"
                  onClick={() => onQuickSwitchPeriod('new_anomaly')}
                  className="px-2.5 py-1 rounded-md font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: appearance.accentColor }}
                >
                  + Signaler aujourd&apos;hui
                </button>
              )}
              {metrics.weekMeta.previousWeekId && (
                <button
                  type="button"
                  onClick={() => onQuickSwitchPeriod('prev_week')}
                  className="px-2.5 py-1 rounded-md font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Voir {metrics.weekMeta.previousWeekId}
                </button>
              )}
              <button
                type="button"
                onClick={() => onQuickSwitchPeriod('last_30_days')}
                className="px-2.5 py-1 rounded-md font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                30 derniers jours
              </button>
              <button
                type="button"
                onClick={() => onQuickSwitchPeriod('all_weeks')}
                className="px-2.5 py-1 rounded-md font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Toutes les semaines
              </button>
            </div>
          </div>
        )}

        {/* Configurable KPI Strip */}
        {effectiveShowKpis && kpiCardsToRender.length > 0 && (
          <section className="space-y-1.5" aria-label="Indicateurs clés">
            {editMode && onUpdateConfig && (
              <div className="no-print flex items-center justify-between text-[10px] text-slate-500 px-1">
                <span className="font-semibold uppercase">Bloc Indicateurs KPI</span>
                <button
                  type="button"
                  onClick={() => toggleSectionVisibility('kpis', false)}
                  className="inline-flex items-center gap-1 text-rose-700 hover:underline cursor-pointer"
                >
                  <EyeOff className="w-3 h-3" /> Masquer les KPI
                </button>
              </div>
            )}
            <div
              className={`grid ${
                isA5
                  ? 'grid-cols-1 min-[390px]:grid-cols-2 gap-2 print:grid-cols-2'
                  : kpiCardsToRender.length <= 2
                    ? 'grid-cols-1 min-[390px]:grid-cols-2 gap-2.5 sm:gap-3 print:grid-cols-2'
                    : kpiCardsToRender.length === 3
                      ? 'grid-cols-1 min-[390px]:grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3 print:grid-cols-3'
                      : 'grid-cols-1 min-[390px]:grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 print:grid-cols-4'
              }`}
            >
              {visibleKpis.total && (
                <article
                  className={`ca-kpi-card relative overflow-hidden border ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between print:overflow-visible`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ backgroundColor: appearance.textColor }}
                  />
                  <div className="text-[10.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5">
                    Total des anomalies
                  </div>
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span
                      className="font-display text-[26px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                      style={{ color: appearance.textColor }}
                    >
                      {metrics.total}
                    </span>
                    {appearance.showDeltas && (
                      <span className="font-mono-tabular text-[9.5px] font-semibold px-1.5 py-0.5 rounded bg-[#e2e8f0] text-[#334155]">
                        {formatDelta(
                          metrics.deltaTotal,
                          `vs ${metrics.weekMeta.previousWeekLabel ?? ''}`
                        )}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-[10px] text-[#64748b]">
                    Anomalies ouvertes &amp; clôturées
                  </div>
                </article>
              )}

              {visibleKpis.treated && (
                <article
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    onDrilldown({
                      kind: 'status',
                      value: 'treated',
                      title: 'Anomalies traitées',
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onDrilldown({
                        kind: 'status',
                        value: 'treated',
                        title: 'Anomalies traitées',
                      });
                    }
                  }}
                  className={`ca-kpi-card text-left relative overflow-hidden border hover:opacity-95 transition-colors ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between cursor-pointer focus-visible:outline-2 print:overflow-visible`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ backgroundColor: appearance.treatedColor }}
                  />
                  <div className="text-[10.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5">
                    Traité
                  </div>
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span
                      className="font-display text-[26px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                      style={{ color: appearance.treatedColor }}
                    >
                      {metrics.treated}
                    </span>
                    {appearance.showDeltas && (
                      <span
                        className="font-mono-tabular text-[9.5px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor: `${appearance.treatedColor}1f`,
                          color: appearance.treatedColor,
                        }}
                      >
                        {formatDelta(
                          metrics.deltaTreated,
                          `vs ${metrics.weekMeta.previousWeekLabel ?? ''}`
                        )}
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-[10px] text-[#64748b]">
                    Résolues et vérifiées
                  </div>
                </article>
              )}

              {visibleKpis.untreated && (
                <article
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    onDrilldown({
                      kind: 'status',
                      value: 'untreated',
                      title: 'Anomalies non traitées',
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onDrilldown({
                        kind: 'status',
                        value: 'untreated',
                        title: 'Anomalies non traitées',
                      });
                    }
                  }}
                  className={`ca-kpi-card text-left relative overflow-hidden border hover:opacity-95 transition-colors ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between cursor-pointer focus-visible:outline-2 print:overflow-visible`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ backgroundColor: appearance.untreatedColor }}
                  />
                  <div className="text-[10.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5">
                    Non traité
                  </div>
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span
                      className="font-display text-[26px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                      style={{ color: appearance.untreatedColor }}
                    >
                      {metrics.untreated}
                    </span>
                    {appearance.showDeltas && (
                      <span
                        className="font-mono-tabular text-[9.5px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor: `${appearance.untreatedColor}1f`,
                          color: appearance.untreatedColor,
                        }}
                      >
                        {formatFrDecimal(metrics.untreatedShare)} %
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-[10px] text-[#64748b] tabular-nums">
                    {metrics.inProgress > 0
                      ? `${metrics.strictUntreated} en attente · ${metrics.inProgress} en cours`
                      : 'En attente ou en cours'}
                  </div>
                </article>
              )}

              {visibleKpis.rate && (
                <article
                  className={`ca-kpi-card relative overflow-hidden border ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between print:overflow-visible`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ backgroundColor: appearance.accentColor }}
                  />
                  <div className="text-[10.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5">
                    Taux de traitement
                  </div>
                  <div className="flex items-baseline justify-between gap-1.5">
                    <span
                      className="font-display text-[26px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                      style={{ color: appearance.accentColor }}
                    >
                      {formatFrDecimal(metrics.rate)}%
                    </span>
                    {appearance.showDeltas && (
                      <span
                        className="font-mono-tabular text-[9.5px] font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor:
                            metrics.deltaRatePts !== null &&
                            metrics.deltaRatePts < 0
                              ? `${appearance.untreatedColor}1f`
                              : `${appearance.treatedColor}1f`,
                          color:
                            metrics.deltaRatePts !== null &&
                            metrics.deltaRatePts < 0
                              ? appearance.untreatedColor
                              : appearance.treatedColor,
                        }}
                      >
                        {formatDeltaPts(metrics.deltaRatePts)}
                      </span>
                    )}
                  </div>
                  <div
                    className="mt-[7px] w-full h-[5px] rounded-full overflow-hidden"
                    style={{ backgroundColor: `${appearance.accentColor}22` }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.min(100, Math.max(0, metrics.rate))}%`,
                        backgroundColor: appearance.accentColor,
                      }}
                    />
                  </div>
                </article>
              )}

              {visibleKpis.critical && (
                <article
                  className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ backgroundColor: '#dc2626' }}
                  />
                  <div className="text-[10.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5">
                    Priorité Urgent
                  </div>
                  <div className="font-display text-[26px] font-extrabold tracking-[-0.03em] tabular-nums leading-none text-rose-700">
                    {metrics.criticalCount}
                  </div>
                  <div className="mt-1.5 text-[10px] text-[#64748b]">
                    {metrics.total > 0
                      ? `${formatFrDecimal((metrics.criticalCount / metrics.total) * 100)}% du volume`
                      : '0% du volume'}
                  </div>
                </article>
              )}

              {visibleKpis.social && (
                <article
                  className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ backgroundColor: appearance.accentColor }}
                  />
                  <div className="text-[10.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5">
                    Réseaux sociaux
                  </div>
                  <div
                    className="font-display text-[26px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                    style={{ color: appearance.accentColor }}
                  >
                    {metrics.socialCount}
                  </div>
                  <div className="mt-1.5 text-[10px] text-[#64748b]">
                    {formatFrDecimal(metrics.socialShare)}% des signalements
                  </div>
                </article>
              )}

              {visibleKpis.photos && (
                <article
                  className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  <div
                    className="absolute top-0 left-0 right-0 h-[3px]"
                    style={{ backgroundColor: appearance.treatedColor }}
                  />
                  <div className="text-[10.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5">
                    Dossiers Avant/Après
                  </div>
                  <div
                    className="font-display text-[26px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                    style={{ color: appearance.treatedColor }}
                  >
                    {metrics.bothPhotosCount}
                  </div>
                  <div className="mt-1.5 text-[10px] text-[#64748b] tabular-nums">
                    Avant : {metrics.photoBeforeCount} · Après : {metrics.photoAfterCount}
                  </div>
                </article>
              )}
            </div>
          </section>
        )}

        {/* Ordered Sections Stack */}
        <section className="flex flex-col gap-[14px] flex-1">
          {sectionOrder.map((secId, idx) => renderSection(secId, idx))}
        </section>

        {appearance.customNotePosition !== 'top' && renderCustomNoteBlock()}

        {/* Signature Block */}
        {appearance.showSignatureBlock && (
          <section
            className="grid grid-cols-1 gap-5 sm:grid-cols-2 sm:gap-6 print:grid-cols-2 pt-3 mt-1 border-t border-dashed"
            style={{ borderColor: appearance.borderColor }}
          >
            <div className="text-[10.5px]">
              <div className="font-bold text-[#334155]">
                {appearance.signatureLeftLabel}
              </div>
              <div className="mt-8 border-b border-dotted border-slate-300 w-40 sm:w-48" />
            </div>
            <div className="text-[10.5px] sm:text-right flex flex-col sm:items-end print:text-right print:items-end">
              <div className="font-bold text-[#334155]">
                {appearance.signatureRightLabel}
              </div>
              <div className="mt-8 border-b border-dotted border-slate-300 w-40 sm:w-48" />
            </div>
          </section>
        )}

        {/* Footer */}
        {appearance.showFooter && (
          <footer
            className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between print:flex-row print:items-center print:justify-between pt-2 border-t text-[9.5px] text-[#64748b]"
            style={{ borderColor: appearance.borderColor }}
          >
            <span>{appearance.footerLeftText}</span>
            <span className="tabular-nums">
              Données consolidées au {metrics.weekMeta.consolidatedDate} ·
              Format {dims.label}
            </span>
          </footer>
        )}
      </main>
    </div>
  );
};
