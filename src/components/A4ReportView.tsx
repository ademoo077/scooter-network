import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FileDown,
  Loader2,
  Palette,
} from 'lucide-react';
import { formatFrDecimal } from '../data/anomaliesData';
import {
  AnomalyTypeId,
  ChartSelectionConfig,
  CircEpicChartType,
  CirconscriptionId,
  EpicCode,
  FilterDimension,
  ReportAppearanceConfig,
  TableSortMode,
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
  onChangeCharts?: (next: ChartSelectionConfig) => void;
  onReorderSections?: (next: StandardSectionId[]) => void;
  onOpenCustomizer?: () => void;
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
  onChangeCharts,
  onReorderSections,
  onOpenCustomizer,
}) => {
  const sheetRef = useRef<HTMLElement>(null);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'exporting' | 'error'>(
    'idle'
  );
  const [pdfError, setPdfError] = useState<string | null>(null);

  const appearance = propAppearance ?? createDefaultAppearanceConfig();
  const charts = propCharts ?? createDefaultChartSelectionConfig();
  const sectionOrder: StandardSectionId[] =
    propSectionOrder && propSectionOrder.length === 3
      ? propSectionOrder
      : ['circonscriptions', 'types', 'epics'];

  const isA5 = paperFormat === 'a5';
  const isCompact = appearance.density === 'compact';
  const cardRadius =
    appearance.cornerStyle === 'sharp' ? 'rounded-none' : 'rounded-[10px]';
  const smallRadius =
    appearance.cornerStyle === 'sharp' ? 'rounded-none' : 'rounded-[5px]';
  const dims = PAPER_DIMENSIONS[paperFormat];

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

  const selectedCirc =
    activeDrilldown?.kind === 'circonscription' ? activeDrilldown.value : null;
  const selectedType =
    activeDrilldown?.kind === 'type' ? activeDrilldown.value : null;
  const selectedEpic =
    activeDrilldown?.kind === 'epic' ? activeDrilldown.value : null;

  const displayedCircRows = useMemo(() => {
    const active = metrics.byCirconscription.filter((r) => r.reported > 0);
    const base =
      active.length > 0 ? active : metrics.byCirconscription.slice(0, 5);
    return sortBreakdownRows(base, tableSort);
  }, [metrics.byCirconscription, tableSort]);

  const displayedTypeRows = useMemo(
    () => sortBreakdownRows(metrics.byType, tableSort),
    [metrics.byType, tableSort]
  );

  const displayedEpicRows = useMemo(() => {
    const active = metrics.byEpic.filter((r) => r.reported > 0);
    const base = active.length > 0 ? active : metrics.byEpic.slice(0, 5);
    return sortBreakdownRows(base, tableSort);
  }, [metrics.byEpic, tableSort]);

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

  const renderSection = (sectionId: StandardSectionId, index: number) => {
    const canMoveUp = Boolean(onReorderSections && index > 0);
    const canMoveDown = Boolean(
      onReorderSections && index < sectionOrder.length - 1
    );

    const renderOrderButtons = () =>
      onReorderSections ? (
        <div className="no-print inline-flex items-center gap-0.5 ml-1">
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
      ) : null;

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
            <h2
              className="font-display text-[13px] font-bold flex items-center gap-2"
              style={{ color: appearance.textColor }}
            >
              {appearance.showSectionNumbers && (
                <span
                  className={`inline-flex items-center justify-center w-[18px] h-[18px] ${smallRadius} text-white text-[10px] font-bold`}
                  style={{ backgroundColor: appearance.textColor }}
                >
                  {index + 1}
                </span>
              )}
              Répartition par Circonscription Administrative
            </h2>
            <div className="flex items-center gap-2.5 text-[10px] font-medium text-[#64748b]">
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
              {onChangeCharts && appearance.showCharts && (
                <select
                  aria-label="Type de graphique Circonscription"
                  value={charts.circonscriptions}
                  onChange={(e) =>
                    onChangeCharts({
                      ...charts,
                      circonscriptions: e.target.value as CircEpicChartType,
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
              )}
              {renderOrderButtons()}
            </div>
          </div>

          <div
            className={`grid items-center ${
              !appearance.showCharts || isA5
                ? 'grid-cols-1 gap-3'
                : 'grid-cols-[1.18fr_0.82fr] gap-4'
            }`}
          >
            <div
              className={
                !appearance.showCharts
                  ? ''
                  : isA5
                  ? 'border-b pb-2.5'
                  : 'border-r pr-[14px]'
              }
              style={{ borderColor: appearance.borderColor }}
            >
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr>
                    <th
                      className="text-left text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Circonscription Administrative
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Signalé
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Traité
                    </th>
                    {appearance.showTauxColumn && (
                      <th
                        className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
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
                    const isSelected = selectedCirc === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() =>
                          onDrilldown({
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
                          {row.label}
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
                      className="px-[7px] py-[6px] font-bold text-[11px]"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      Total Circonscriptions
                    </td>
                    <td
                      className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      {metrics.total}
                    </td>
                    <td
                      className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      {metrics.treated}
                    </td>
                    {appearance.showTauxColumn && (
                      <td
                        className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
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

            {appearance.showCharts && (
              <div className="flex flex-col items-center justify-center">
                <div className="text-[9.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5 self-start">
                  Volume par circonscription
                </div>
                <HorizontalStackedChart
                  rows={displayedCircRows}
                  selectedKey={selectedCirc}
                  chartType={charts.circonscriptions}
                  treatedColor={appearance.treatedColor}
                  untreatedColor={appearance.untreatedColor}
                  accentColor={appearance.accentColor}
                  onSelect={(id) => {
                    const found = displayedCircRows.find((r) => r.key === id);
                    onDrilldown({
                      kind: 'circonscription',
                      value: id,
                      title: found?.label ?? id,
                    });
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
            <h2
              className="font-display text-[13px] font-bold flex items-center gap-2"
              style={{ color: appearance.textColor }}
            >
              {appearance.showSectionNumbers && (
                <span
                  className={`inline-flex items-center justify-center w-[18px] h-[18px] ${smallRadius} text-white text-[10px] font-bold`}
                  style={{ backgroundColor: appearance.textColor }}
                >
                  {index + 1}
                </span>
              )}
              Répartition par type d&apos;anomalie
            </h2>
            <div className="flex items-center gap-2.5 text-[10px] font-medium text-[#64748b]">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-[2px]"
                  style={{ backgroundColor: appearance.accentColor }}
                />
                Part du volume total ({metrics.total})
              </span>
              {onChangeCharts && appearance.showCharts && (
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
              )}
              {renderOrderButtons()}
            </div>
          </div>

          <div
            className={`grid items-center ${
              !appearance.showCharts || isA5
                ? 'grid-cols-1 gap-3'
                : 'grid-cols-[1.18fr_0.82fr] gap-4'
            }`}
          >
            <div
              className={
                !appearance.showCharts
                  ? ''
                  : isA5
                  ? 'border-b pb-2.5'
                  : 'border-r pr-[14px]'
              }
              style={{ borderColor: appearance.borderColor }}
            >
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr>
                    <th
                      className="text-left text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Type d&apos;anomalie
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Signalé
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Traité
                    </th>
                    {appearance.showTauxColumn && (
                      <th
                        className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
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
                    const isSelected = selectedType === row.key;
                    return (
                      <tr
                        key={row.key}
                        onClick={() =>
                          onDrilldown({
                            kind: 'type',
                            value: row.key as AnomalyTypeId,
                            title: `${row.label} (${row.subLabel ?? ''})`,
                          })
                        }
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
                          {row.label}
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
                      className="px-[7px] py-[6px] font-bold text-[11px]"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      Total par type
                    </td>
                    <td
                      className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      {metrics.total}
                    </td>
                    <td
                      className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        color: appearance.textColor,
                      }}
                    >
                      {metrics.treated}
                    </td>
                    {appearance.showTauxColumn && (
                      <td
                        className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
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

            {appearance.showCharts && (
              <div className="flex flex-col items-center justify-center">
                <div className="text-[9.5px] font-semibold text-[#64748b] uppercase tracking-[0.04em] mb-1.5 self-start">
                  Distribution par typologie
                </div>
                <AnomalyDonutChart
                  rows={displayedTypeRows}
                  total={metrics.total}
                  selectedKey={selectedType}
                  chartType={charts.types}
                  treatedColor={appearance.treatedColor}
                  untreatedColor={appearance.untreatedColor}
                  accentColor={appearance.accentColor}
                  onSelect={(id) => {
                    const found = displayedTypeRows.find((r) => r.key === id);
                    onDrilldown({
                      kind: 'type',
                      value: id,
                      title: `${found?.label ?? id} (${found?.subLabel ?? ''})`,
                    });
                  }}
                />
              </div>
            )}
          </div>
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
          <h2
            className="font-display text-[13px] font-bold flex items-center gap-2"
            style={{ color: appearance.textColor }}
          >
            {appearance.showSectionNumbers && (
              <span
                className={`inline-flex items-center justify-center w-[18px] h-[18px] ${smallRadius} text-white text-[10px] font-bold`}
                style={{ backgroundColor: appearance.textColor }}
              >
                {index + 1}
              </span>
            )}
            Répartition par Epic
          </h2>
          <div className="flex items-center gap-2.5 text-[10px] font-medium text-[#64748b]">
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
            {onChangeCharts && appearance.showCharts && (
              <select
                aria-label="Type de graphique EPIC"
                value={charts.epics}
                onChange={(e) =>
                  onChangeCharts({
                    ...charts,
                    epics: e.target.value as CircEpicChartType,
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
            )}
            {renderOrderButtons()}
          </div>
        </div>

        <div
          className={`grid items-center ${
            !appearance.showCharts || isA5
              ? 'grid-cols-1 gap-3'
              : 'grid-cols-[1.18fr_0.82fr] gap-4'
          }`}
        >
          <div
            className={
              !appearance.showCharts
                ? ''
                : isA5
                ? 'border-b pb-2.5'
                : 'border-r pr-[14px]'
            }
            style={{ borderColor: appearance.borderColor }}
          >
            <table className="w-full border-collapse text-[11px]">
              <thead>
                <tr>
                  <th
                    className="text-left text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Epic
                  </th>
                  <th
                    className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Signalé
                  </th>
                  <th
                    className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Traité
                  </th>
                  {appearance.showTauxColumn && (
                    <th
                      className="text-right font-mono-tabular text-[9.5px] font-bold uppercase tracking-[0.04em] text-[#64748b] px-[7px] py-[6px] border-b"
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
                        <span
                          dir={row.key === 'COMMUNES' ? 'rtl' : undefined}
                          className={`${
                            row.key === 'COMMUNES'
                              ? 'font-arabic'
                              : 'font-mono-tabular'
                          } text-[9.5px] px-1 py-0.5 rounded-[3px] mr-1.5 font-semibold`}
                          style={{
                            color: appearance.accentColor,
                            backgroundColor: `${appearance.accentColor}15`,
                          }}
                        >
                          {row.label}
                        </span>
                        {row.subLabel}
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
                    className="px-[7px] py-[6px] font-bold text-[11px]"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      color: appearance.textColor,
                    }}
                  >
                    Total par EPIC
                  </td>
                  <td
                    className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      color: appearance.textColor,
                    }}
                  >
                    {metrics.total}
                  </td>
                  <td
                    className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      color: appearance.textColor,
                    }}
                  >
                    {metrics.treated}
                  </td>
                  {appearance.showTauxColumn && (
                    <td
                      className="px-[7px] py-[6px] text-right font-mono-tabular font-bold text-[11px]"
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

          {appearance.showCharts && (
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
    <div className="w-full overflow-x-auto pb-8">
      {/* Direct PDF Export + Sheet Quick Bar attached to A4ReportView */}
      <div
        className="no-print mx-auto mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
        style={{ maxWidth: `${dims.widthPx}px` }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-slate-700">
            Aperçu {dims.label} ({dims.dimensionsMm})
          </span>
          <span className="text-slate-400">·</span>
          <span className="font-mono-tabular">
            {metrics.total} signalements · {formatFrDecimal(metrics.rate)}% traité
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onOpenCustomizer && (
            <button
              type="button"
              onClick={onOpenCustomizer}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5" />
              Couleurs &amp; Détails
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfStatus === 'exporting'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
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
        className="print-only-sheet mx-auto border shadow-sm flex flex-col"
        style={{
          width: `${dims.widthPx}px`,
          minHeight: `${dims.minHeightPx}px`,
          padding: dims.paddingCss,
          gap: `${isCompact ? Math.max(8, dims.gapPx - 4) : dims.gapPx}px`,
          backgroundColor: appearance.sheetBgColor,
          color: appearance.textColor,
          borderColor: appearance.borderColor,
        }}
      >
        {/* Header */}
        {appearance.showHeaderBanner && (
          <header
            className={`flex justify-between items-end border-b-2 ${
              isA5 ? 'pb-2 gap-2' : 'pb-3'
            }`}
            style={{ borderColor: appearance.textColor }}
          >
            <div className="flex items-center gap-3">
              <WilayaLogo size={isA5 ? 'sm' : 'md'} />
              <div>
                <div
                  className={`font-bold tracking-[0.08em] uppercase mb-1 ${
                    isA5 ? 'text-[8.5px]' : 'text-[10px]'
                  }`}
                  style={{ color: appearance.accentColor }}
                >
                  {appearance.eyebrowText}
                </div>
                <h1
                  className={`font-display font-extrabold tracking-[-0.02em] leading-[1.15] ${
                    isA5 ? 'text-[16px]' : 'text-[22px]'
                  }`}
                  style={{ color: appearance.textColor }}
                >
                  {appearance.reportTitle}
                </h1>
              </div>
            </div>
            <div className="text-right flex flex-col items-end gap-1 shrink-0">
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
                {appearance.subtitleText}
              </div>
            </div>
          </header>
        )}

        {/* 4 KPI Strip */}
        {showKpis && (
          <section
            className={`grid ${isA5 ? 'grid-cols-2 gap-2' : 'grid-cols-4 gap-3'}`}
            aria-label="Indicateurs clés"
          >
            {/* Total */}
            <article
              className={`relative overflow-hidden border ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between`}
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

            {/* Traité */}
            <button
              type="button"
              onClick={() =>
                onDrilldown({
                  kind: 'status',
                  value: 'treated',
                  title: 'Anomalies traitées',
                })
              }
              className={`text-left relative overflow-hidden border hover:opacity-95 transition-colors ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between cursor-pointer focus-visible:outline-2`}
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
            </button>

            {/* Non traité */}
            <button
              type="button"
              onClick={() =>
                onDrilldown({
                  kind: 'status',
                  value: 'untreated',
                  title: 'Anomalies non traitées',
                })
              }
              className={`text-left relative overflow-hidden border hover:opacity-95 transition-colors ${cardRadius} px-[14px] py-[12px] flex flex-col justify-between cursor-pointer focus-visible:outline-2`}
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
            </button>

            {/* Taux de traitement */}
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
          </section>
        )}

        {/* Ordered 3 Sections Stack */}
        <section className="flex flex-col gap-[14px] flex-1">
          {sectionOrder.map((secId, idx) => renderSection(secId, idx))}
        </section>

        {/* Footer */}
        {appearance.showFooter && (
          <footer
            className="flex justify-between items-center pt-2 border-t text-[9.5px] text-[#64748b]"
            style={{ borderColor: appearance.borderColor }}
          >
            <span>{appearance.footerLeftText}</span>
            <span className="font-mono-tabular">
              Données consolidées au {metrics.weekMeta.consolidatedDate} ·
              Format {dims.label}
            </span>
          </footer>
        )}
      </main>
    </div>
  );
};
