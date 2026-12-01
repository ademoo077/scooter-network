import React, { useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Download,
  FileSpreadsheet,
  Printer,
  RotateCcw,
  Table2,
} from 'lucide-react';
import {
  CrossDimension,
  CrossMetric,
  ReportExportFormat,
  StatsConfigState,
} from '../types/anomaly';
import {
  CROSS_DIMENSIONS,
  createDefaultStatsConfig,
} from '../utils/crossStats';

interface StatsConfigPanelProps {
  config: StatsConfigState;
  matchedCount: number;
  onChange: (next: StatsConfigState) => void;
  onExportReport: (format: ReportExportFormat) => void;
  onPrint?: () => void;
  onPrintA5?: () => void;
}

const METRIC_OPTIONS: { id: CrossMetric; label: string }[] = [
  { id: 'reported', label: 'Signalées' },
  { id: 'treated', label: 'Traitées' },
  { id: 'untreated', label: 'Non traitées' },
  { id: 'rate', label: 'Taux (%)' },
];

const DEPTH_PRESETS: {
  id: string;
  label: string;
  maxRows: number;
  maxCols: number;
}[] = [
  { id: 'compact', label: '8 lignes × 5 col.', maxRows: 8, maxCols: 5 },
  { id: 'standard', label: '10 lignes × 6 col.', maxRows: 10, maxCols: 6 },
  { id: 'extended', label: '15 lignes × 8 col.', maxRows: 15, maxCols: 8 },
  { id: 'full', label: 'Complet (50 × 12)', maxRows: 50, maxCols: 12 },
];

export const StatsConfigPanel: React.FC<StatsConfigPanelProps> = ({
  config,
  matchedCount,
  onChange,
  onExportReport,
  onPrint,
  onPrintA5,
}) => {
  const [exportFormat, setExportFormat] = useState<ReportExportFormat>('html');

  const handleSelectRowDimension = (nextRow: CrossDimension) => {
    if (nextRow === config.colDimension) {
      onChange({
        ...config,
        enabled: true,
        rowDimension: nextRow,
        colDimension: config.rowDimension,
      });
    } else {
      onChange({
        ...config,
        enabled: true,
        rowDimension: nextRow,
      });
    }
  };

  const handleSelectColDimension = (nextCol: CrossDimension) => {
    if (nextCol === config.rowDimension) {
      onChange({
        ...config,
        enabled: true,
        colDimension: nextCol,
        rowDimension: config.colDimension,
      });
    } else {
      onChange({
        ...config,
        enabled: true,
        colDimension: nextCol,
      });
    }
  };

  const handleSwapDimensions = () => {
    onChange({
      ...config,
      enabled: true,
      rowDimension: config.colDimension,
      colDimension: config.rowDimension,
    });
  };

  const activePreset =
    DEPTH_PRESETS.find(
      (p) => p.maxRows === config.maxRows && p.maxCols === config.maxCols
    )?.id ?? 'standard';

  return (
    <section
      aria-label="Configuration des Statistiques"
      className="no-print max-w-[1120px] mx-auto mb-5 bg-white border border-blue-200 rounded-xl p-5 space-y-4 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#eff6ff] text-[#1d4ed8] flex items-center justify-center">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-slate-900">
              Configuration des Statistiques · Analyse croisée dynamique
            </h2>
            <p className="text-xs text-slate-500">
              Croisez dynamiquement Circonscription, Commune, EPIC, Domaine et Type sur {matchedCount} anomalie{matchedCount > 1 ? 's' : ''}.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 mr-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) =>
                onChange({ ...config, enabled: e.target.checked })
              }
              className="rounded border-slate-300 text-[#1d4ed8]"
            />
            Inclure dans la synthèse
          </label>
          <button
            type="button"
            onClick={() => onChange(createDefaultStatsConfig())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser axes
          </button>
        </div>
      </div>

      {/* Row x Column Dimensions + Swap */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] gap-4 items-center">
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-slate-600">
            1. Dimension en Lignes (Axe vertical)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CROSS_DIMENSIONS.map((dim) => {
              const active = config.rowDimension === dim.id;
              return (
                <button
                  key={dim.id}
                  type="button"
                  onClick={() => handleSelectRowDimension(dim.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1d4ed8] border-[#1d4ed8] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {dim.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={handleSwapDimensions}
            title="Inverser lignes et colonnes"
            aria-label="Inverser les dimensions lignes et colonnes"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#1d4ed8]" />
            <span className="lg:hidden">Inverser</span>
          </button>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.04em] text-slate-600">
            2. Dimension en Colonnes (Croisement)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CROSS_DIMENSIONS.map((dim) => {
              const active = config.colDimension === dim.id;
              return (
                <button
                  key={dim.id}
                  type="button"
                  onClick={() => handleSelectColDimension(dim.id)}
                  aria-pressed={active}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0f766e] border-[#0f766e] text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {dim.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Metric, Depth, Toggles, and Specific Report Export */}
      <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-4">
          {/* Metric */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-600 mr-1">
              Mesure :
            </span>
            {METRIC_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() =>
                  onChange({ ...config, enabled: true, metric: m.id })
                }
                className={`px-2.5 py-1 text-[11px] font-semibold rounded-md border cursor-pointer ${
                  config.metric === m.id
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Depth */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="stats-depth-select"
              className="text-[11px] font-semibold text-slate-600"
            >
              Densité :
            </label>
            <select
              id="stats-depth-select"
              value={activePreset}
              onChange={(e) => {
                const preset = DEPTH_PRESETS.find(
                  (p) => p.id === e.target.value
                );
                if (preset) {
                  onChange({
                    ...config,
                    maxRows: preset.maxRows,
                    maxCols: preset.maxCols,
                  });
                }
              }}
              className="px-2.5 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
            >
              {DEPTH_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          {/* Display toggles */}
          <div className="flex items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.showCrossTable}
                onChange={(e) =>
                  onChange({
                    ...config,
                    showCrossTable: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-[#1d4ed8]"
              />
              <Table2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Tableau croisé</span>
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.showCrossChart}
                onChange={(e) =>
                  onChange({
                    ...config,
                    showCrossChart: e.target.checked,
                  })
                }
                className="rounded border-slate-300 text-[#1d4ed8]"
              />
              <BarChart3 className="w-3.5 h-3.5 text-slate-500" />
              <span>Graphique croisé</span>
            </label>
          </div>
        </div>

        {/* Specific Format Export */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5">
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#1d4ed8] shrink-0" />
          <select
            value={exportFormat}
            onChange={(e) =>
              setExportFormat(e.target.value as ReportExportFormat)
            }
            aria-label="Format d'exportation du rapport"
            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
          >
            <option value="html">Rapport HTML autonome (.html)</option>
            <option value="csv">Tableau croisé CSV (.csv)</option>
            <option value="json">Données structurées JSON (.json)</option>
          </select>
          <button
            type="button"
            onClick={() => onExportReport(exportFormat)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#1d4ed8] hover:bg-blue-800 rounded-md transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Exporter rapport
          </button>
          {onPrint && (
            <button
              type="button"
              onClick={onPrint}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              title="Imprimer ou enregistrer en PDF format A4"
            >
              <Printer className="w-3.5 h-3.5" />
              A4
            </button>
          )}
          {onPrintA5 && (
            <button
              type="button"
              onClick={onPrintA5}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md transition-colors cursor-pointer whitespace-nowrap"
              title="Imprimer ou enregistrer en PDF format A5"
            >
              <Printer className="w-3.5 h-3.5" />
              A5
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
