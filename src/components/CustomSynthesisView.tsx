import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  Filter,
  Loader2,
  Share2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { formatFrDecimal } from '../data/anomaliesData';
import { ANOMALY_DOMAINS } from '../data/anomalyTaxonomy';
import {
  AnomalyTypeId,
  BreakdownRow,
  CircEpicChartType,
  CirconscriptionId,
  EpicCode,
  FilterDimension,
  ReportAppearanceConfig,
  ReportSectionKey,
  SectionDisplayLayout,
  SynthesisCustomConfig,
  TypeBreakdownLevel,
  TypeChartType,
} from '../types/anomaly';
import {
  CustomSynthesisMetrics,
  sortBreakdownRows,
} from '../utils/aggregateReport';
import {
  buildCrossTabReport,
  formatCrossMetricValue,
  getCrossDimensionLabel,
} from '../utils/crossStats';
import { exportElementToPdf } from '../utils/pdfExport';
import { isSafeExternalUrl } from '../utils/consentAndAnalytics';
import {
  PAPER_DIMENSIONS,
  PrintPaperFormat,
} from '../utils/printFormat';
import { CrossStatsChart } from './charts/CrossStatsChart';
import {
  AnomalyDonutChart,
  HorizontalStackedChart,
  VerticalStackedChart,
} from './charts/ReportCharts';
import { WilayaLogo } from './WilayaLogo';
import { AuthImg } from './ui';

interface CustomSynthesisViewProps {
  metrics: CustomSynthesisMetrics;
  config: SynthesisCustomConfig;
  paperFormat?: PrintPaperFormat;
  onUpdateConfig?: (
    updater: (prev: SynthesisCustomConfig) => SynthesisCustomConfig
  ) => void;
  onDrilldown?: (filter: FilterDimension) => void;
  onInspectInRegistry?: (filter: {
    circonscription?: CirconscriptionId;
    epic?: EpicCode;
    domaine?: number;
    groupe?: number;
    type?: AnomalyTypeId;
  }) => void;
  onOpenEvidence?: (id: string) => void;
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

const DEFAULT_TITLES: Record<ReportSectionKey, string> = {
  circonscriptions: 'Répartition par Daïra / Circonscription Administrative',
  communes: 'Détail par Commune',
  types: "Répartition par type d'anomalie & criticité",
  epics: 'Répartition par EPIC / Organisme',
  socialAndPhotos:
    'Veille Réseaux Sociaux & Preuves Avant / Après traitement',
};

const FONT_FAMILY_CSS: Record<ReportAppearanceConfig['fontFamily'], string> = {
  sans: "'Public Sans', 'Cairo', system-ui, sans-serif",
  editorial: "'Source Serif 4', 'Cairo', Georgia, serif",
  mono: "'JetBrains Mono', 'Cairo', monospace",
};

export const CustomSynthesisView: React.FC<CustomSynthesisViewProps> = ({
  metrics,
  config,
  paperFormat = 'a4',
  onUpdateConfig,
  onDrilldown,
  onInspectInRegistry,
  onOpenEvidence,
}) => {
  const sheetRef = useRef<HTMLElement>(null);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'exporting' | 'error'>(
    'idle'
  );
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);

  const isA5 = paperFormat === 'a5';
  const dims = PAPER_DIMENSIONS[paperFormat];
  const { appearance, charts, sectionOrder } = config;
  const isCompact = appearance.density === 'compact';
  const cardRadius =
    appearance.cornerStyle === 'sharp' ? 'rounded-none' : 'rounded-[10px]';
  const smallRadius =
    appearance.cornerStyle === 'sharp' ? 'rounded-none' : 'rounded-[5px]';
  const cellPy = isCompact ? 'py-1' : 'py-1.5';

  const fontScale = appearance.fontScale ?? 'md';
  const tableTextClass =
    fontScale === 'sm'
      ? 'text-[9.5px]'
      : fontScale === 'lg'
        ? 'text-[11.5px]'
        : 'text-[10.5px]';
  const thTextClass =
    fontScale === 'sm'
      ? 'text-[8.5px]'
      : fontScale === 'lg'
        ? 'text-[10px]'
        : 'text-[9px]';

  const applyRowModifiers = <T extends string>(rows: BreakdownRow<T>[]) => {
    const filtered = appearance.hideZeroRows
      ? rows.filter((r) => r.reported > 0)
      : rows;
    const sorted = sortBreakdownRows(filtered, config.tableSort);
    if (appearance.maxRowsPerTable > 0) {
      return sorted.slice(0, appearance.maxRowsPerTable);
    }
    return sorted;
  };

  const typesOnlyDomaines = config.typesSectionOnlyDomaines ?? [];
  const effectiveTypesOnlyDomaines =
    typesOnlyDomaines.length > 0 ? typesOnlyDomaines : config.domaines;
  const effectiveTypeLevel: TypeBreakdownLevel =
    typesOnlyDomaines.length > 0 &&
    (config.typeBreakdownLevel === 'macro' ||
      config.typeBreakdownLevel === 'group')
      ? 'domain'
      : config.typeBreakdownLevel ?? 'macro';

  const displayedCircRows = useMemo(
    () => applyRowModifiers(metrics.byCirconscription),
    [metrics.byCirconscription, appearance.hideZeroRows, appearance.maxRowsPerTable, config.tableSort]
  );

  const displayedEpicRows = useMemo(
    () => applyRowModifiers(metrics.byEpic),
    [metrics.byEpic, appearance.hideZeroRows, appearance.maxRowsPerTable, config.tableSort]
  );

  const displayedCommuneRows = useMemo(() => {
    const sorted = applyRowModifiers(metrics.byCommune);
    return appearance.maxRowsPerTable > 0 ? sorted : sorted.slice(0, 15);
  }, [metrics.byCommune, appearance.hideZeroRows, appearance.maxRowsPerTable, config.tableSort]);

  const displayedTypeRows = useMemo<BreakdownRow<string>[]>(() => {
    const onlySet = new Set(effectiveTypesOnlyDomaines);
    let source: BreakdownRow<string>[] = [];

    if (effectiveTypeLevel === 'domain') {
      source =
        onlySet.size > 0
          ? metrics.byDomain.filter((r) => onlySet.has(Number(r.key)))
          : metrics.byDomain;
    } else if (effectiveTypeLevel === 'group') {
      source = metrics.byGroup;
    } else if (effectiveTypeLevel === 'subtype') {
      source =
        onlySet.size > 0
          ? metrics.bySubtype.filter((r) =>
              onlySet.has(Number(r.key.split('::')[0]))
            )
          : metrics.bySubtype;
    } else {
      source = metrics.byType;
    }

    return applyRowModifiers(source);
  }, [
    effectiveTypeLevel,
    effectiveTypesOnlyDomaines,
    metrics.byDomain,
    metrics.byGroup,
    metrics.bySubtype,
    metrics.byType,
    appearance.hideZeroRows,
    appearance.maxRowsPerTable,
    config.tableSort,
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

  const photoSamples = metrics.matchingRecords
    .filter((r) => Boolean(r.photoBefore || r.photoAfter))
    .slice(0, 4);

  const crossTab = buildCrossTabReport(
    metrics.matchingRecords,
    config.statsConfig
  );

  const photoBeforePct =
    metrics.total > 0 ? (metrics.photoBeforeCount / metrics.total) * 100 : 0;
  const photoAfterPct =
    metrics.total > 0 ? (metrics.photoAfterCount / metrics.total) * 100 : 0;
  const bothPhotosPct =
    metrics.total > 0 ? (metrics.bothPhotosCount / metrics.total) * 100 : 0;

  const getSectionLayout = (key: ReportSectionKey): SectionDisplayLayout => {
    const custom = appearance.sectionLayouts?.[key];
    if (custom) return custom;
    return appearance.showCharts ? 'split' : 'table_only';
  };

  const setSectionLayout = (
    key: ReportSectionKey,
    layout: SectionDisplayLayout
  ) => {
    onUpdateConfig?.((prev) => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        sectionLayouts: {
          ...prev.appearance.sectionLayouts,
          [key]: layout,
        },
      },
    }));
  };

  const setSectionTitle = (key: ReportSectionKey, title: string) => {
    onUpdateConfig?.((prev) => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        sectionTitles: {
          ...prev.appearance.sectionTitles,
          [key]: title,
        },
      },
    }));
  };

  const moveSection = (key: ReportSectionKey, dir: -1 | 1) => {
    onUpdateConfig?.((prev) => {
      const idx = prev.sectionOrder.indexOf(key);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= prev.sectionOrder.length) {
        return prev;
      }
      const nextOrder = [...prev.sectionOrder];
      const [moved] = nextOrder.splice(idx, 1);
      nextOrder.splice(nextIdx, 0, moved);
      return { ...prev, sectionOrder: nextOrder };
    });
  };

  const toggleSection = (
    key: keyof SynthesisCustomConfig['showSections'],
    visible: boolean
  ) => {
    onUpdateConfig?.((prev) => ({
      ...prev,
      showSections: {
        ...prev.showSections,
        [key]: visible,
      },
    }));
  };

  const handleTypeRowSelect = (row: BreakdownRow<string>) => {
    if (effectiveTypeLevel === 'domain') {
      if (onDrilldown) {
        onDrilldown({
          kind: 'domain',
          value: Number(row.key),
          title: `${row.label}${row.subLabel ? ` (${row.subLabel})` : ''}`,
        });
      } else {
        onInspectInRegistry?.({ domaine: Number(row.key) });
      }
      return;
    }
    if (effectiveTypeLevel === 'group') {
      if (onDrilldown) {
        onDrilldown({
          kind: 'group',
          value: Number(row.key),
          title: `${row.label}${row.subLabel ? ` (${row.subLabel})` : ''}`,
        });
      } else {
        onInspectInRegistry?.({ groupe: Number(row.key) });
      }
      return;
    }
    if (effectiveTypeLevel === 'subtype') {
      if (onDrilldown) {
        onDrilldown({
          kind: 'subtype',
          value: row.key,
          title: `${row.label}${row.subLabel ? ` · ${row.subLabel}` : ''}`,
        });
      } else {
        onInspectInRegistry?.({ domaine: Number(row.key.split('::')[0]) });
      }
      return;
    }
    if (onDrilldown) {
      onDrilldown({
        kind: 'type',
        value: row.key as AnomalyTypeId,
        title: `${row.label}${row.subLabel ? ` (${row.subLabel})` : ''}`,
      });
    } else {
      onInspectInRegistry?.({ type: row.key as AnomalyTypeId });
    }
  };

  const handleDownloadPdf = async () => {
    if (!sheetRef.current || pdfStatus === 'exporting') return;
    setPdfStatus('exporting');
    setPdfError(null);
    try {
      const slug = metrics.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '_')
        .replace(/^_+|_+$/g, '');
      await exportElementToPdf(sheetRef.current, {
        filename: `${slug || 'synthese_personnalisee'}_${paperFormat}.pdf`,
        paperFormat,
        backgroundColor: appearance.sheetBgColor,
      });
      setPdfStatus('idle');
    } catch (err) {
      setPdfStatus('error');
      setPdfError(
        err instanceof Error ? err.message : 'Échec de génération du PDF.'
      );
    }
  };

  const renderGridClasses = (layout: SectionDisplayLayout) => {
    if (
      layout === 'table_only' ||
      layout === 'chart_only' ||
      layout === 'stacked' ||
      isA5
    ) {
      return 'grid grid-cols-1 gap-3 items-center';
    }
    return 'grid grid-cols-1 gap-4 md:grid-cols-[1.15fr_0.85fr] md:items-center print:grid-cols-[1.15fr_0.85fr] print:items-center';
  };

  const renderTableWrapperClass = (layout: SectionDisplayLayout) => {
    if (layout === 'table_only') return 'overflow-x-auto min-w-0';
    if (layout === 'stacked' || isA5) return 'overflow-x-auto min-w-0 border-b pb-2.5';
    return 'overflow-x-auto min-w-0 border-b pb-3 md:border-b-0 md:pb-0 md:border-r md:pr-3 print:border-b-0 print:pb-0 print:border-r print:pr-3';
  };

  const renderHeaderControls = (
    key: ReportSectionKey,
    chartKind?: 'circ' | 'type' | 'epic'
  ) => {
    if (!onUpdateConfig) return null;
    const idx = sectionOrder.indexOf(key);
    const layout = getSectionLayout(key);

    return (
      <div className="no-print inline-flex items-center gap-1 flex-wrap">
        {chartKind === 'circ' && layout !== 'table_only' && (
          <select
            aria-label="Graphique Circonscription"
            value={charts.circonscriptions}
            onChange={(e) =>
              onUpdateConfig((prev) => ({
                ...prev,
                charts: {
                  ...prev.charts,
                  circonscriptions: e.target.value as CircEpicChartType,
                },
              }))
            }
            className="text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 cursor-pointer"
          >
            {CIRC_EPIC_CHART_LABELS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        )}
        {chartKind === 'type' && layout !== 'table_only' && (
          <select
            aria-label="Graphique Type"
            value={charts.types}
            onChange={(e) =>
              onUpdateConfig((prev) => ({
                ...prev,
                charts: {
                  ...prev.charts,
                  types: e.target.value as TypeChartType,
                },
              }))
            }
            className="text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 cursor-pointer"
          >
            {TYPE_CHART_LABELS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        )}
        {chartKind === 'epic' && layout !== 'table_only' && (
          <select
            aria-label="Graphique EPIC"
            value={charts.epics}
            onChange={(e) =>
              onUpdateConfig((prev) => ({
                ...prev,
                charts: {
                  ...prev.charts,
                  epics: e.target.value as CircEpicChartType,
                },
              }))
            }
            className="text-[10px] bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-slate-700 cursor-pointer"
          >
            {CIRC_EPIC_CHART_LABELS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        )}
        {editMode && chartKind && (
          <select
            aria-label={`Disposition ${key}`}
            value={layout}
            onChange={(e) =>
              setSectionLayout(key, e.target.value as SectionDisplayLayout)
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
        {editMode && (
          <>
            <button
              type="button"
              disabled={idx <= 0}
              onClick={() => moveSection(key, -1)}
              title="Monter ce bloc"
              className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
            >
              <ArrowUp className="w-3 h-3" />
            </button>
            <button
              type="button"
              disabled={idx >= sectionOrder.length - 1}
              onClick={() => moveSection(key, 1)}
              title="Descendre ce bloc"
              className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer"
            >
              <ArrowDown className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => toggleSection(key, false)}
              title="Masquer ce bloc"
              className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-700 cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>
    );
  };

  const renderSectionTitle = (
    key: ReportSectionKey,
    visibleNum: number,
    suffix?: string,
    icon?: React.ReactNode
  ) => {
    const customTitle = appearance.sectionTitles?.[key];
    const effective =
      customTitle && customTitle.trim().length > 0
        ? customTitle
        : `${DEFAULT_TITLES[key]}${suffix ? ` ${suffix}` : ''}`;

    return (
      <h2
        className="font-display text-[13px] font-bold flex items-center gap-2 min-w-0"
        style={{ color: appearance.textColor }}
      >
        {appearance.showSectionNumbers && (
          <span
            className={`inline-flex items-center justify-center w-[18px] h-[18px] shrink-0 ${smallRadius} text-white text-[10px] font-bold`}
            style={{ backgroundColor: appearance.textColor }}
          >
            {visibleNum}
          </span>
        )}
        {icon}
        {editMode && onUpdateConfig ? (
          <input
            type="text"
            value={customTitle ?? DEFAULT_TITLES[key]}
            onChange={(e) => setSectionTitle(key, e.target.value)}
            aria-label={`Titre du bloc ${key}`}
            className="no-print text-[12.5px] font-bold bg-slate-50 border border-slate-300 rounded px-2 py-0.5 text-slate-900 min-w-[220px]"
          />
        ) : (
          <span>{effective}</span>
        )}
      </h2>
    );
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
                placeholder="Titre de la note..."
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
              placeholder="Saisissez vos commentaires éditoriaux..."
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

  const visibleOrder = sectionOrder.filter((k) => {
    if (!config.showSections[k]) return false;
    if (k === 'circonscriptions' && metrics.byCirconscription.length === 0)
      return false;
    if (k === 'communes' && metrics.byCommune.length === 0) return false;
    if (k === 'epics' && metrics.byEpic.length === 0) return false;
    return true;
  });

  const renderOrderedSection = (key: ReportSectionKey) => {
    const visibleNum = Math.max(1, visibleOrder.indexOf(key) + 1);

    if (key === 'circonscriptions') {
      if (!config.showSections.circonscriptions || metrics.byCirconscription.length === 0) {
        return null;
      }
      const layout = getSectionLayout('circonscriptions');
      const showTable = layout !== 'chart_only';
      const showChart = layout !== 'table_only';

      return (
        <article
          key="circonscriptions"
          className={`border ${cardRadius} px-4 py-3 flex flex-col gap-2.5`}
          style={{
            backgroundColor: appearance.sheetBgColor,
            borderColor: appearance.borderColor,
          }}
        >
          <div
            className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            {renderSectionTitle('circonscriptions', visibleNum)}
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
              {renderHeaderControls('circonscriptions', 'circ')}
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
                        className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Daïra / Circonscription
                      </th>
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Signalé
                      </th>
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Traité
                      </th>
                      {appearance.showUntreatedColumn && (
                        <th
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                    {displayedCircRows.map((row) => (
                      <tr
                        key={row.key}
                        onClick={() =>
                          onInspectInRegistry?.({ circonscription: row.key })
                        }
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td
                          className={`px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                          style={{ color: appearance.textColor }}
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
                          className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}
                        >
                          {row.reported}
                        </td>
                        <td
                          className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                          style={{ color: appearance.treatedColor }}
                        >
                          {row.treated}
                        </td>
                        {appearance.showUntreatedColumn && (
                          <td
                            className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                            style={{ color: appearance.untreatedColor }}
                          >
                            {row.untreated}
                          </td>
                        )}
                        {appearance.showTauxColumn && (
                          <td
                            className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}
                          >
                            {formatFrDecimal(row.rate)}%
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {showChart && (
              <HorizontalStackedChart
                rows={displayedCircRows.slice(0, 10)}
                chartType={charts.circonscriptions}
                treatedColor={appearance.treatedColor}
                untreatedColor={appearance.untreatedColor}
                accentColor={appearance.accentColor}
                onSelect={(id) =>
                  onInspectInRegistry?.({ circonscription: id })
                }
              />
            )}
          </div>
        </article>
      );
    }

    if (key === 'communes') {
      if (!config.showSections.communes || metrics.byCommune.length === 0) {
        return null;
      }
      return (
        <article
          key="communes"
          className={`border ${cardRadius} px-4 py-3 flex flex-col gap-2`}
          style={{
            backgroundColor: appearance.sheetBgColor,
            borderColor: appearance.borderColor,
          }}
        >
          <div
            className="flex flex-wrap justify-between items-center gap-2 pb-1.5 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            {renderSectionTitle(
              'communes',
              visibleNum,
              `(${metrics.byCommune.length} commune${metrics.byCommune.length > 1 ? 's' : ''})`
            )}
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-slate-500">
                {metrics.byCommune.length > displayedCommuneRows.length
                  ? `Top ${displayedCommuneRows.length} affichées`
                  : 'Toutes affichées'}
              </span>
              {renderHeaderControls('communes')}
            </div>
          </div>
          <table className={`w-full border-collapse ${tableTextClass}`}>
            <thead>
              <tr>
                <th
                  className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Commune
                </th>
                <th
                  className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Daïra
                </th>
                <th
                  className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Signalé
                </th>
                <th
                  className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Traité
                </th>
                {appearance.showUntreatedColumn && (
                  <th
                    className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                    className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
              {displayedCommuneRows.map((row) => (
                <tr key={row.key} className="hover:bg-slate-50">
                  <td
                    className={`px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                    style={{ color: appearance.textColor }}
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
                    className={`px-2 ${cellPy} text-slate-500 border-b border-[#f1f5f9]`}
                  >
                    {row.subLabel}
                  </td>
                  <td
                    className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}
                  >
                    {row.reported}
                  </td>
                  <td
                    className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                    style={{ color: appearance.treatedColor }}
                  >
                    {row.treated}
                  </td>
                  {appearance.showUntreatedColumn && (
                    <td
                      className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                      style={{ color: appearance.untreatedColor }}
                    >
                      {row.untreated}
                    </td>
                  )}
                  {appearance.showTauxColumn && (
                    <td
                      className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}
                    >
                      {formatFrDecimal(row.rate)}%
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      );
    }

    if (key === 'types') {
      if (!config.showSections.types) return null;
      const layout = getSectionLayout('types');
      const showTable = layout !== 'chart_only';
      const showChart = layout !== 'table_only';

      return (
        <article
          key="types"
          className={`border ${cardRadius} px-4 py-3 flex flex-col gap-2.5`}
          style={{
            backgroundColor: appearance.sheetBgColor,
            borderColor: appearance.borderColor,
          }}
        >
          <div
            className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            {renderSectionTitle('types', visibleNum)}
            <div className="flex items-center gap-2.5 text-[10px] flex-wrap">
              {metrics.byPriority.map((p) => (
                <span
                  key={p.key}
                  className="inline-flex items-center gap-1 font-medium text-slate-700"
                >
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: p.color }}
                  />
                  {p.label}:{' '}
                  <strong className="font-mono-tabular">{p.reported}</strong>
                </span>
              ))}
              {renderHeaderControls('types', 'type')}
            </div>
          </div>

          {/* Direct component controls for Répartition par type (no-print) */}
          {onUpdateConfig && (
            <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[11px]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1">
                  <Filter className="w-3 h-3" />
                  Affichage :
                </span>
                {(
                  [
                    { id: 'macro', label: 'Macro (5)' },
                    { id: 'domain', label: 'Domaines (ركود المياه…)' },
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
                        typeBreakdownLevel: active
                          ? prev.typeBreakdownLevel
                          : 'domain',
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
                >
                  ركود المياه فقط
                </button>
                <select
                  aria-label="Filtrer uniquement un domaine"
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
              Aucune anomalie ne correspond à ce filtre dans ce composant.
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
                          className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            borderColor: appearance.borderColor,
                          }}
                        >
                          Signalé
                        </th>
                        <th
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            borderColor: appearance.borderColor,
                          }}
                        >
                          Traité
                        </th>
                        {appearance.showUntreatedColumn && (
                          <th
                            className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                            className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                      {displayedTypeRows.map((row) => (
                        <tr
                          key={row.key}
                          onClick={() => handleTypeRowSelect(row)}
                          className="cursor-pointer hover:bg-slate-50"
                        >
                          <td
                            dir="rtl"
                            style={{
                              textAlign: 'left',
                              color: appearance.textColor,
                            }}
                            className={`font-arabic px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                          >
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
                            className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}
                          >
                            {row.reported}
                          </td>
                          <td
                            className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                            style={{ color: appearance.treatedColor }}
                          >
                            {row.treated}
                          </td>
                          {appearance.showUntreatedColumn && (
                            <td
                              className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                              style={{ color: appearance.untreatedColor }}
                            >
                              {row.untreated}
                            </td>
                          )}
                          {appearance.showTauxColumn && (
                            <td
                              className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}
                            >
                              {formatFrDecimal(row.rate)}%
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td
                          className={`px-2 py-1.5 font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.textColor,
                          }}
                        >
                          {typesFooterTotals.isSubset
                            ? 'Total sélection'
                            : 'Total'}
                        </td>
                        <td
                          className={`px-2 py-1.5 text-right font-mono-tabular font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.textColor,
                          }}
                        >
                          {typesFooterTotals.reported}
                        </td>
                        <td
                          className={`px-2 py-1.5 text-right font-mono-tabular font-bold ${tableTextClass}`}
                          style={{
                            backgroundColor: appearance.cardBgColor,
                            color: appearance.treatedColor,
                          }}
                        >
                          {typesFooterTotals.treated}
                        </td>
                        {appearance.showUntreatedColumn && (
                          <td
                            className={`px-2 py-1.5 text-right font-mono-tabular font-bold ${tableTextClass}`}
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
                            className={`px-2 py-1.5 text-right font-mono-tabular font-bold ${tableTextClass}`}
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
                <AnomalyDonutChart
                  rows={displayedTypeRows}
                  total={typesFooterTotals.reported}
                  chartType={charts.types}
                  treatedColor={appearance.treatedColor}
                  untreatedColor={appearance.untreatedColor}
                  accentColor={appearance.accentColor}
                  onSelect={(id) => {
                    const found = displayedTypeRows.find((r) => r.key === id);
                    if (found) handleTypeRowSelect(found);
                  }}
                />
              )}
            </div>
          )}
        </article>
      );
    }

    if (key === 'epics') {
      if (!config.showSections.epics || metrics.byEpic.length === 0) {
        return null;
      }
      const layout = getSectionLayout('epics');
      const showTable = layout !== 'chart_only';
      const showChart = layout !== 'table_only';

      return (
        <article
          key="epics"
          className={`border ${cardRadius} px-4 py-3 flex flex-col gap-2.5`}
          style={{
            backgroundColor: appearance.sheetBgColor,
            borderColor: appearance.borderColor,
          }}
        >
          <div
            className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            {renderSectionTitle('epics', visibleNum)}
            {renderHeaderControls('epics', 'epic')}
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
                        className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        EPIC
                      </th>
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Signalé
                      </th>
                      <th
                        className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Traité
                      </th>
                      {appearance.showUntreatedColumn && (
                        <th
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                          className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                    {displayedEpicRows.map((row) => (
                      <tr
                        key={row.key}
                        onClick={() => onInspectInRegistry?.({ epic: row.key })}
                        className="cursor-pointer hover:bg-slate-50"
                      >
                        <td
                          className={`px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                          style={{ color: appearance.textColor }}
                        >
                          <div>
                            <span
                              className="font-mono-tabular text-[9.5px] px-1 py-0.5 rounded mr-1.5"
                              style={{
                                color: appearance.accentColor,
                                backgroundColor: `${appearance.accentColor}15`,
                              }}
                            >
                              {row.label}
                            </span>
                            {row.subLabel}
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
                          className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}
                        >
                          {row.reported}
                        </td>
                        <td
                          className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                          style={{ color: appearance.treatedColor }}
                        >
                          {row.treated}
                        </td>
                        {appearance.showUntreatedColumn && (
                          <td
                            className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                            style={{ color: appearance.untreatedColor }}
                          >
                            {row.untreated}
                          </td>
                        )}
                        {appearance.showTauxColumn && (
                          <td
                            className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}
                          >
                            {formatFrDecimal(row.rate)}%
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {showChart && (
              <VerticalStackedChart
                rows={displayedEpicRows}
                chartType={charts.epics}
                treatedColor={appearance.treatedColor}
                untreatedColor={appearance.untreatedColor}
                accentColor={appearance.accentColor}
                onSelect={(code) => onInspectInRegistry?.({ epic: code })}
              />
            )}
          </div>
        </article>
      );
    }

    if (key === 'socialAndPhotos' && config.showSections.socialAndPhotos) {
      return (
        <article
          key="socialAndPhotos"
          className={`border ${cardRadius} px-4 py-3 flex flex-col gap-3`}
          style={{
            backgroundColor: appearance.sheetBgColor,
            borderColor: appearance.borderColor,
          }}
        >
          <div
            className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            {renderSectionTitle(
              'socialAndPhotos',
              visibleNum,
              undefined,
              <Share2
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: appearance.accentColor }}
              />
            )}
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono-tabular text-slate-500">
                {metrics.bySocialPage.length} page(s) active(s) ·{' '}
                {metrics.bothPhotosCount} dossier(s) complet(s)
              </span>
              {renderHeaderControls('socialAndPhotos')}
            </div>
          </div>

          {metrics.bySocialPage.length > 0 && (
            <table className={`w-full border-collapse ${tableTextClass}`}>
              <thead>
                <tr>
                  <th
                    className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Page source
                  </th>
                  <th
                    className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Réseau
                  </th>
                  <th
                    className={`text-left ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Daïra · Commune
                  </th>
                  <th
                    className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Captés
                  </th>
                  <th
                    className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Traités
                  </th>
                  {appearance.showTauxColumn && (
                    <th
                      className={`text-right font-mono-tabular ${thTextClass} font-bold uppercase text-[#64748b] px-2 py-1.5 border-b`}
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
                {metrics.bySocialPage.slice(0, 10).map((row) => (
                  <tr key={row.key}>
                    <td
                      className={`px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                      style={{ color: appearance.textColor }}
                    >
                      {row.label}
                    </td>
                    <td
                      className={`px-2 ${cellPy} font-medium border-b border-[#f1f5f9]`}
                      style={{ color: appearance.accentColor }}
                    >
                      {row.shortLabel}
                    </td>
                    <td
                      className={`px-2 ${cellPy} text-slate-500 border-b border-[#f1f5f9]`}
                    >
                      {row.subLabel}
                    </td>
                    <td
                      className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}
                    >
                      {row.reported}
                    </td>
                    <td
                      className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                      style={{ color: appearance.treatedColor }}
                    >
                      {row.treated}
                    </td>
                    {appearance.showTauxColumn && (
                      <td
                        className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}
                      >
                        {formatFrDecimal(row.rate)}%
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {photoSamples.length > 0 && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              {photoSamples.map((rec) => (
                <div
                  key={rec.id}
                  className="border rounded-lg p-2.5 space-y-2 bg-slate-50/50"
                  style={{ borderColor: appearance.borderColor }}
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-mono-tabular font-bold text-slate-900">
                      {rec.reference} · {rec.commune}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {rec.sourceUrl && isSafeExternalUrl(rec.sourceUrl) && (
                        <a
                          href={rec.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline inline-flex items-center gap-0.5"
                          style={{ color: appearance.accentColor }}
                        >
                          Lien <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                      {onOpenEvidence && (
                        <button
                          type="button"
                          onClick={() => onOpenEvidence(rec.id)}
                          aria-label={`Preuves photo ${rec.reference}`}
                          className="no-print text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Camera className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div
                        className="text-[9px] font-bold uppercase"
                        style={{ color: appearance.untreatedColor }}
                      >
                        Avant
                      </div>
                      <div className="aspect-[16/10] bg-white border border-rose-200 rounded overflow-hidden flex items-center justify-center">
                        {rec.photoBefore ? (
                          <AuthImg
                            src={rec.photoBefore}
                            alt={`Avant ${rec.reference}`}
                            loading="lazy"
                            decoding="async"
                            fallbackIconClassName="h-5 w-5 opacity-60"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-[9px] text-slate-400">
                            Non jointe
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <div
                        className="text-[9px] font-bold uppercase inline-flex items-center gap-1"
                        style={{ color: appearance.treatedColor }}
                      >
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Après
                      </div>
                      <div className="aspect-[16/10] bg-white border border-teal-200 rounded overflow-hidden flex items-center justify-center">
                        {rec.photoAfter ? (
                          <AuthImg
                            src={rec.photoAfter}
                            alt={`Après ${rec.reference}`}
                            loading="lazy"
                            decoding="async"
                            fallbackIconClassName="h-5 w-5 opacity-60"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <span className="text-[9px] text-slate-400">
                            En attente
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      );
    }

    return null;
  };

  const hiddenBlocks: {
    key: keyof SynthesisCustomConfig['showSections'];
    label: string;
  }[] = [];
  if (!config.showSections.kpis)
    hiddenBlocks.push({ key: 'kpis', label: 'Indicateurs KPI' });
  if (!config.showSections.circonscriptions)
    hiddenBlocks.push({ key: 'circonscriptions', label: 'Circonscriptions' });
  if (!config.showSections.communes)
    hiddenBlocks.push({ key: 'communes', label: 'Communes' });
  if (!config.showSections.types)
    hiddenBlocks.push({ key: 'types', label: "Types d'anomalie" });
  if (!config.showSections.epics)
    hiddenBlocks.push({ key: 'epics', label: 'EPIC' });
  if (!config.showSections.socialAndPhotos)
    hiddenBlocks.push({ key: 'socialAndPhotos', label: 'Réseaux & Photos' });

  const visibleKpis = appearance.visibleKpis ?? {
    total: true,
    treated: true,
    untreated: true,
    rate: true,
    social: false,
    photos: false,
    critical: false,
  };

  return (
    <div className="w-full min-w-0 pb-6 sm:pb-8 print:overflow-visible print:pb-0">
      <div
        className="no-print mx-auto mb-3 flex w-full flex-col gap-2.5 text-xs text-slate-600 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"
        style={{ maxWidth: `${dims.widthPx}px` }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span>
            Synthèse sur mesure · {dims.label}{' '}
            <span className="hidden sm:inline">({dims.dimensionsMm})</span> ·{' '}
            {metrics.total} anomalie(s)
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
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfStatus === 'exporting'}
            className={`inline-flex min-h-9 items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer whitespace-nowrap ${
              !onUpdateConfig ? 'col-span-2 sm:col-span-1' : ''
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
              onClick={() => toggleSection(b.key, true)}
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
                    isA5 ? 'text-[15px] sm:text-[16px]' : 'text-[17px] sm:text-[21px]'
                  }`}
                  style={{ color: appearance.textColor }}
                >
                  {metrics.title}
                </h1>
              </div>
            </div>
            <div className="flex flex-col items-start gap-1 sm:items-end sm:text-right sm:max-w-[300px] print:items-end print:text-right shrink-0">
              <div
                className={`inline-flex items-center gap-1.5 rounded border font-semibold ${
                  isA5 ? 'px-2 py-0.5 text-[9.5px]' : 'px-2.5 py-1 text-[10.5px]'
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
                <span className="truncate">{metrics.periodSummary}</span>
              </div>
              <div
                className={`text-[#64748b] font-medium ${
                  isA5 ? 'text-[9px]' : 'text-[10px]'
                }`}
              >
                Format {dims.label} · {metrics.total} anomalie
                {metrics.total > 1 ? 's' : ''} consolidée
                {metrics.total > 1 ? 's' : ''}
              </div>
            </div>
          </header>
        )}

        {appearance.customNotePosition === 'top' && renderCustomNoteBlock()}

        {metrics.total === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-2">
            <p className="font-display text-base font-bold text-slate-800">
              Aucune anomalie ne correspond aux critères choisis
            </p>
            <p className="text-xs text-slate-500 max-w-md">
              Élargissez la sélection des dates, Daïras, communes, groupes, domaines, EPIC ou pages réseaux sociaux dans le studio ci-dessus.
            </p>
          </div>
        ) : (
          <>
            {/* KPIs */}
            {config.showSections.kpis && (
              <section className="space-y-2.5" aria-label="Indicateurs clés">
                {editMode && onUpdateConfig && (
                  <div className="no-print flex items-center justify-between text-[10px] text-slate-500 px-1">
                    <span className="font-semibold uppercase">
                      Bloc Indicateurs KPI
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleSection('kpis', false)}
                      className="inline-flex items-center gap-1 text-rose-700 hover:underline cursor-pointer"
                    >
                      <EyeOff className="w-3 h-3" /> Masquer les KPI
                    </button>
                  </div>
                )}
                {(visibleKpis.total ||
                  visibleKpis.treated ||
                  visibleKpis.untreated ||
                  visibleKpis.rate) && (
                  <div
                    className={`grid ${
                      isA5
                        ? 'grid-cols-1 min-[390px]:grid-cols-2 gap-2 print:grid-cols-2'
                        : 'grid-cols-1 min-[390px]:grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 print:grid-cols-4'
                    }`}
                  >
                    {visibleKpis.total && (
                      <article
                        className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[10px]`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        <div
                          className="absolute top-0 left-0 right-0 h-[3px]"
                          style={{ backgroundColor: appearance.textColor }}
                        />
                        <div className="text-[10px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1">
                          Total retenu
                        </div>
                        <div
                          className="font-display text-[24px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                          style={{ color: appearance.textColor }}
                        >
                          {metrics.total}
                        </div>
                        <div className="mt-1 text-[10px] text-[#64748b]">
                          Périmètre sélectionné
                        </div>
                      </article>
                    )}

                    {visibleKpis.treated && (
                      <article
                        className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[10px]`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        <div
                          className="absolute top-0 left-0 right-0 h-[3px]"
                          style={{ backgroundColor: appearance.treatedColor }}
                        />
                        <div className="text-[10px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1">
                          Traité
                        </div>
                        <div
                          className="font-display text-[24px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                          style={{ color: appearance.treatedColor }}
                        >
                          {metrics.treated}
                        </div>
                        <div className="mt-1 text-[10px] text-[#64748b]">
                          Résolues &amp; clôturées
                        </div>
                      </article>
                    )}

                    {visibleKpis.untreated && (
                      <article
                        className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[10px]`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        <div
                          className="absolute top-0 left-0 right-0 h-[3px]"
                          style={{ backgroundColor: appearance.untreatedColor }}
                        />
                        <div className="text-[10px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1">
                          Non traité
                        </div>
                        <div className="flex items-baseline justify-between">
                          <span
                            className="font-display text-[24px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                            style={{ color: appearance.untreatedColor }}
                          >
                            {metrics.untreated}
                          </span>
                          <span
                            className="font-mono-tabular text-[9.5px] font-semibold px-1.5 py-0.5 rounded"
                            style={{
                              backgroundColor: `${appearance.untreatedColor}1f`,
                              color: appearance.untreatedColor,
                            }}
                          >
                            {formatFrDecimal(metrics.untreatedShare)}%
                          </span>
                        </div>
                        <div className="mt-1 text-[10px] text-[#64748b]">
                          En attente d&apos;intervention
                        </div>
                      </article>
                    )}

                    {visibleKpis.rate && (
                      <article
                        className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[10px]`}
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        <div
                          className="absolute top-0 left-0 right-0 h-[3px]"
                          style={{ backgroundColor: appearance.accentColor }}
                        />
                        <div className="text-[10px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1">
                          Taux de traitement
                        </div>
                        <div
                          className="font-display text-[24px] font-extrabold tracking-[-0.03em] tabular-nums leading-none"
                          style={{ color: appearance.accentColor }}
                        >
                          {formatFrDecimal(metrics.rate)}%
                        </div>
                        <div
                          className="mt-2 w-full h-[5px] rounded-full overflow-hidden"
                          style={{ backgroundColor: `${appearance.accentColor}22` }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(0, metrics.rate))}%`,
                              backgroundColor: appearance.accentColor,
                            }}
                          />
                        </div>
                      </article>
                    )}
                  </div>
                )}

                {/* Secondary strip: Social, Critical & Photo coverage */}
                {(visibleKpis.social ||
                  visibleKpis.photos ||
                  visibleKpis.critical ||
                  config.showSections.socialAndPhotos) && (
                  <div
                    className={`grid ${
                      isA5
                        ? 'grid-cols-1 min-[390px]:grid-cols-2 gap-2 print:grid-cols-2'
                        : 'grid-cols-1 min-[390px]:grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-3 print:grid-cols-4'
                    }`}
                  >
                    <div
                      className="border rounded-lg px-3 py-2 flex items-center justify-between"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      <div>
                        <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                          Captés Réseaux
                        </div>
                        <div
                          className="font-mono-tabular text-sm font-bold"
                          style={{ color: appearance.accentColor }}
                        >
                          {metrics.socialCount}
                        </div>
                      </div>
                      <span
                        className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor: `${appearance.accentColor}15`,
                          color: appearance.accentColor,
                        }}
                      >
                        {formatFrDecimal(metrics.socialShare)}%
                      </span>
                    </div>

                    <div
                      className="border rounded-lg px-3 py-2 flex items-center justify-between"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      <div>
                        <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                          Photos Avant
                        </div>
                        <div
                          className="font-mono-tabular text-sm font-bold"
                          style={{ color: appearance.untreatedColor }}
                        >
                          {metrics.photoBeforeCount}
                        </div>
                      </div>
                      <span
                        className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor: `${appearance.untreatedColor}15`,
                          color: appearance.untreatedColor,
                        }}
                      >
                        {formatFrDecimal(photoBeforePct)}%
                      </span>
                    </div>

                    <div
                      className="border rounded-lg px-3 py-2 flex items-center justify-between"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      <div>
                        <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                          Photos Après
                        </div>
                        <div
                          className="font-mono-tabular text-sm font-bold"
                          style={{ color: appearance.treatedColor }}
                        >
                          {metrics.photoAfterCount}
                        </div>
                      </div>
                      <span
                        className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded"
                        style={{
                          backgroundColor: `${appearance.treatedColor}15`,
                          color: appearance.treatedColor,
                        }}
                      >
                        {formatFrDecimal(photoAfterPct)}%
                      </span>
                    </div>

                    <div
                      className="border rounded-lg px-3 py-2 flex items-center justify-between"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      <div>
                        <div className="text-[9.5px] font-semibold uppercase text-slate-500">
                          {visibleKpis.critical
                            ? 'Urgents / Avant+Après'
                            : 'Avant + Après'}
                        </div>
                        <div
                          className="font-mono-tabular text-sm font-bold"
                          style={{ color: appearance.textColor }}
                        >
                          {visibleKpis.critical
                            ? `${metrics.criticalCount} / ${metrics.bothPhotosCount}`
                            : metrics.bothPhotosCount}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">
                        {formatFrDecimal(bothPhotosPct)}%
                      </span>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Dynamic Cross-Tabulation Table & Chart */}
            {config.statsConfig.enabled &&
              (config.statsConfig.showCrossTable ||
                config.statsConfig.showCrossChart) && (
                <article
                  aria-label="Analyse croisée personnalisée"
                  className={`border ${cardRadius} px-4 py-3 flex flex-col gap-3`}
                  style={{
                    backgroundColor: appearance.sheetBgColor,
                    borderColor: appearance.accentColor,
                  }}
                >
                  <div
                    className="flex justify-between items-center pb-2 border-b"
                    style={{ borderColor: appearance.borderColor }}
                  >
                    <h2
                      className="font-display text-[13px] font-bold flex items-center gap-2"
                      style={{ color: appearance.textColor }}
                    >
                      <BarChart3
                        className="w-4 h-4"
                        style={{ color: appearance.accentColor }}
                      />
                      Analyse croisée :{' '}
                      {getCrossDimensionLabel(crossTab.rowDimension)} ×{' '}
                      {getCrossDimensionLabel(crossTab.colDimension)}
                    </h2>
                    <span className="text-[10px] font-mono-tabular text-slate-500">
                      Mesure :{' '}
                      {crossTab.metric === 'reported'
                        ? 'Signalées'
                        : crossTab.metric === 'treated'
                          ? 'Traitées'
                          : crossTab.metric === 'untreated'
                            ? 'Non traitées'
                            : 'Taux (%)'}
                    </span>
                  </div>

                  {config.statsConfig.showCrossTable && (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-[10px]">
                        <thead>
                          <tr>
                            <th
                              className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                              style={{
                                backgroundColor: appearance.cardBgColor,
                                borderColor: appearance.borderColor,
                              }}
                            >
                              {getCrossDimensionLabel(crossTab.rowDimension)}
                            </th>
                            {crossTab.columns.map((col) => (
                              <th
                                key={col.key}
                                dir={col.isRtl ? 'rtl' : undefined}
                                className={`${
                                  col.isRtl ? 'font-arabic' : ''
                                } text-right text-[9px] font-bold text-[#475569] px-1.5 py-1.5 border-b max-w-[90px] truncate`}
                                style={{
                                  backgroundColor: appearance.cardBgColor,
                                  borderColor: appearance.borderColor,
                                }}
                                title={col.label}
                              >
                                {col.label}
                              </th>
                            ))}
                            <th className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#0f172a] bg-[#f1f5f9] px-2 py-1.5 border-b border-[#cbd5e1]">
                              Total
                            </th>
                            <th className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#0f766e] bg-[#f1f5f9] px-2 py-1.5 border-b border-[#cbd5e1]">
                              Taux
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {crossTab.rows.map((row) => (
                            <tr key={row.key} className="hover:bg-slate-50">
                              <td
                                dir={row.isRtl ? 'rtl' : undefined}
                                style={{
                                  textAlign: 'left',
                                  color: appearance.textColor,
                                }}
                                className={`${
                                  row.isRtl ? 'font-arabic' : ''
                                } px-2 py-1.5 font-semibold border-b border-[#f1f5f9]`}
                              >
                                {row.label}
                              </td>
                              {crossTab.columns.map((col) => {
                                const cell = row.cells[col.key];
                                const empty = !cell || cell.reported === 0;
                                return (
                                  <td
                                    key={col.key}
                                    className={`px-1.5 py-1.5 text-right font-mono-tabular border-b border-[#f1f5f9] ${
                                      empty
                                        ? 'text-slate-300'
                                        : 'text-slate-800 font-medium'
                                    }`}
                                  >
                                    {cell
                                      ? formatCrossMetricValue(
                                          cell,
                                          crossTab.metric
                                        )
                                      : '—'}
                                  </td>
                                );
                              })}
                              <td className="px-2 py-1.5 text-right font-mono-tabular font-bold text-[#0f172a] bg-slate-50/70 border-b border-[#f1f5f9]">
                                {row.reported}
                              </td>
                              <td
                                className="px-2 py-1.5 text-right font-mono-tabular font-semibold bg-slate-50/70 border-b border-[#f1f5f9]"
                                style={{ color: appearance.treatedColor }}
                              >
                                {formatFrDecimal(row.rate)}%
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr>
                            <td className="px-2 py-1.5 font-bold text-[#0f172a] bg-[#f1f5f9]">
                              Total Général
                            </td>
                            {crossTab.columns.map((col) => (
                              <td
                                key={col.key}
                                className="px-1.5 py-1.5 text-right font-mono-tabular font-bold text-[#0f172a] bg-[#f1f5f9]"
                              >
                                {formatCrossMetricValue(col, crossTab.metric)}
                              </td>
                            ))}
                            <td className="px-2 py-1.5 text-right font-mono-tabular font-bold text-[#0f172a] bg-[#e2e8f0]">
                              {crossTab.grandTotal.reported}
                            </td>
                            <td
                              className="px-2 py-1.5 text-right font-mono-tabular font-bold bg-[#e2e8f0]"
                              style={{ color: appearance.treatedColor }}
                            >
                              {formatFrDecimal(crossTab.grandTotal.rate)}%
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  )}

                  {config.statsConfig.showCrossChart && (
                    <div className="pt-1 border-t border-slate-100">
                      <CrossStatsChart crossTab={crossTab} />
                    </div>
                  )}
                </article>
              )}

            {/* Dynamic Ordered Sections */}
            {sectionOrder.map((secKey) => renderOrderedSection(secKey))}
          </>
        )}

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
            className="mt-auto flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between print:flex-row print:items-center print:justify-between pt-2 border-t text-[9.5px] text-[#64748b]"
            style={{ borderColor: appearance.borderColor }}
          >
            <span>{appearance.footerLeftText}</span>
            <span className="tabular-nums">
              {metrics.total} anomalie(s) · {formatFrDecimal(metrics.rate)}%
              traité · Format {dims.label}
            </span>
          </footer>
        )}
      </main>
    </div>
  );
};
