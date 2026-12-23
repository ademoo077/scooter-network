import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  CalendarRange,
  Download,
  FileText,
  Palette,
  Printer,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  AnomalyRecord,
  FilterDimension,
  ReportExportFormat,
  ReportSectionKey,
  SocialPageRecord,
  SynthesisCustomConfig,
  SynthesisPreset,
  WeekId,
  WeekMeta,
} from '../../types/anomaly';
import {
  applySynthesisScopeFilters,
  CalendarDatePreset,
  computeCustomSynthesis,
  computeReportForDateRange,
  computeReportForWeeks,
  createDefaultCustomSynthesisConfig,
  exportAnomaliesCsv,
  filterRecordsByDateRange,
  getCalendarPresetRange,
  normalizeSynthesisCustomConfig,
} from '../../utils/aggregateReport';
import {
  buildCrossTabReport,
  downloadCrossTabReport,
} from '../../utils/crossStats';
import { formatTodayFr, getCurrentWeekId, isValidWeekId } from '../../utils/weekCalendar';
import { A4ReportView, type StandardSectionId } from '../A4ReportView';
import { CustomSynthesisView } from '../CustomSynthesisView';
import { DrilldownDrawer } from '../DrilldownDrawer';
import { StatsConfigPanel } from '../StatsConfigPanel';
import { SynthesisCustomizerPanel } from '../SynthesisCustomizerPanel';
import { WeeklySummaryCard } from '../WeeklySummaryCard';

// Isolated storage keys so intercepteur_reseaux NEVER overwrites other roles' configs
const INTERCEPTEUR_SYNTHESIS_CONFIG_KEY =
  'wilaya_intercepteur_synthesis_config_v1';
const INTERCEPTEUR_SYNTHESIS_PRESETS_KEY =
  'wilaya_intercepteur_synthesis_presets_v1';

interface InterceptionSynthesisViewProps {
  anomalies: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  weeks: WeekMeta[];
  darkMode: boolean;
  isAr: boolean;
  globalDateFilter?: { dateFrom: string; dateTo: string };
  onSelectAnomaly: (anomaly: AnomalyRecord) => void;
  onGoToRegistry: () => void;
}

export const InterceptionSynthesisView: React.FC<
  InterceptionSynthesisViewProps
> = ({
  anomalies,
  socialPages,
  weeks,
  darkMode,
  isAr,
  globalDateFilter,
  onSelectAnomaly,
  onGoToRegistry,
}) => {
  const [config, setConfig] = useState<SynthesisCustomConfig>(() => {
    const currentWeek = getCurrentWeekId();
    try {
      const raw = localStorage.getItem(INTERCEPTEUR_SYNTHESIS_CONFIG_KEY);
      if (raw) {
        return normalizeSynthesisCustomConfig(
          JSON.parse(raw) as Partial<SynthesisCustomConfig>,
          currentWeek
        );
      }
    } catch {
      /* ignore malformed localStorage */
    }
    return createDefaultCustomSynthesisConfig(currentWeek);
  });

  const [selectedWeek, setSelectedWeek] = useState<WeekId>(() => {
    const currentWeek = getCurrentWeekId();
    if (config.weeks.length === 1 && isValidWeekId(config.weeks[0])) {
      return config.weeks[0];
    }
    return currentWeek;
  });

  const [presets, setPresets] = useState<SynthesisPreset[]>(() => {
    const currentWeek = getCurrentWeekId();
    try {
      const raw = localStorage.getItem(INTERCEPTEUR_SYNTHESIS_PRESETS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((p) => ({
            ...p,
            config: normalizeSynthesisCustomConfig(p?.config, currentWeek),
          }));
        }
      }
    } catch {
      /* ignore malformed localStorage */
    }
    return [];
  });

  const [showStatsConfigPanel, setShowStatsConfigPanel] = useState(false);
  const [showStandardCustomizer, setShowStandardCustomizer] = useState(false);
  const [activeDrilldown, setActiveDrilldown] =
    useState<FilterDimension | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        INTERCEPTEUR_SYNTHESIS_CONFIG_KEY,
        JSON.stringify(config)
      );
    } catch {
      /* ignore storage errors */
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(
        INTERCEPTEUR_SYNTHESIS_PRESETS_KEY,
        JSON.stringify(presets)
      );
    } catch {
      /* ignore storage errors */
    }
  }, [presets]);

  useEffect(() => {
    if (!globalDateFilter) return;
    if (globalDateFilter.dateFrom || globalDateFilter.dateTo) {
      setConfig((prev) => ({
        ...prev,
        dateRangeMode: 'custom_dates',
        dateFrom: globalDateFilter.dateFrom || globalDateFilter.dateTo,
        dateTo: globalDateFilter.dateTo || globalDateFilter.dateFrom,
      }));
    }
  }, [globalDateFilter?.dateFrom, globalDateFilter?.dateTo]);

  const handleSavePreset = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setPresets((prev) => [
      {
        id: `int_preset_${Date.now()}`,
        name: clean,
        updatedAt: new Date().toISOString(),
        config: normalizeSynthesisCustomConfig(config, selectedWeek),
      },
      ...prev,
    ]);
  };

  const handleApplyPreset = (preset: SynthesisPreset) => {
    const normalized = normalizeSynthesisCustomConfig(
      preset.config,
      selectedWeek
    );
    setConfig((prev) => ({ ...normalized, enabled: prev.enabled }));
  };

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const standardScopeFilter = useMemo(
    () => ({
      circonscriptions: config.circonscriptions,
      communes: config.communes,
      groupes: config.groupes,
      domaines: config.domaines,
      macroTypes: config.macroTypes,
      epics: config.epics,
      priorities: config.priorities,
      statuses: config.statuses,
      socialFilter: config.socialFilter,
      sourcePageIds: config.sourcePageIds,
    }),
    [config]
  );

  const metrics = useMemo(() => {
    if (config.dateRangeMode === 'custom_dates') {
      return computeReportForDateRange(
        anomalies,
        config.dateFrom,
        config.dateTo,
        config.tableSort,
        standardScopeFilter
      );
    }
    return computeReportForWeeks(
      anomalies,
      config.weeks,
      config.tableSort,
      standardScopeFilter
    );
  }, [
    anomalies,
    config.dateRangeMode,
    config.weeks,
    config.dateFrom,
    config.dateTo,
    config.tableSort,
    standardScopeFilter,
  ]);

  const customMetrics = useMemo(
    () => computeCustomSynthesis(anomalies, socialPages, config),
    [anomalies, socialPages, config]
  );

  const periodAnomalies = useMemo(() => {
    if (config.dateRangeMode === 'custom_dates') {
      return filterRecordsByDateRange(anomalies, config.dateFrom, config.dateTo);
    }
    if (config.weeks.length === 0) return anomalies;
    const set = new Set(config.weeks);
    return anomalies.filter((a) => set.has(a.week));
  }, [
    anomalies,
    config.dateRangeMode,
    config.weeks,
    config.dateFrom,
    config.dateTo,
  ]);

  const reportAnomalies = useMemo(
    () =>
      config.enabled
        ? customMetrics.matchingRecords
        : applySynthesisScopeFilters(periodAnomalies, standardScopeFilter),
    [
      config.enabled,
      customMetrics.matchingRecords,
      periodAnomalies,
      standardScopeFilter,
    ]
  );

  const standardSectionOrder = useMemo<StandardSectionId[]>(() => {
    const filtered = config.sectionOrder.filter(
      (k): k is StandardSectionId =>
        k === 'circonscriptions' || k === 'types' || k === 'epics'
    );
    return filtered.length === 3
      ? filtered
      : ['circonscriptions', 'types', 'epics'];
  }, [config.sectionOrder]);

  const handleReorderStandardSections = (nextStd: StandardSectionId[]) => {
    setConfig((prev) => {
      const extras = prev.sectionOrder.filter(
        (k): k is Exclude<ReportSectionKey, StandardSectionId> =>
          k === 'communes' || k === 'socialAndPhotos'
      );
      return { ...prev, sectionOrder: [...nextStd, ...extras] };
    });
  };

  const barCls = darkMode
    ? 'border-white/[0.1] bg-[#09182b] lg:bg-[#09182b]/84 lg:backdrop-blur-md text-slate-100 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.7)]'
    : 'border-slate-200/90 bg-white lg:bg-white/90 lg:backdrop-blur-md text-slate-950 shadow-[0_6px_20px_-14px_rgba(11,58,143,0.14)]';
  const subBtnIdle = darkMode
    ? 'text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors'
    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 transition-colors';
  const actionBtnCls = darkMode
    ? 'inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/[0.13] bg-white/[0.04] px-3 text-xs font-semibold text-slate-200 hover:bg-white/[0.1] cursor-pointer whitespace-nowrap transition-colors'
    : 'inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer whitespace-nowrap transition-colors';

  return (
    <div className="space-y-4">
      {/* Toolbar: periods, modes, exports */}
      <div
        className={`no-print rounded-2xl border p-4 space-y-3 ${barCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Week switcher */}
          <div className="flex flex-wrap items-center gap-1.5">
            {weeks.slice(0, 3).map((w) => {
              const active =
                config.dateRangeMode === 'week' &&
                config.weeks.length === 1 &&
                config.weeks[0] === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setSelectedWeek(w.id);
                    setActiveDrilldown(null);
                    setConfig((prev) => ({
                      ...prev,
                      dateRangeMode: 'week',
                      weeks: [w.id],
                    }));
                  }}
                  className={`min-h-8 rounded-md px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                    active ? 'bg-amber-600 text-white' : subBtnIdle
                  }`}
                >
                  {w.id} · {w.shortPeriodLabel ?? w.periodLabel}
                </button>
              );
            })}

            {weeks.length > 3 && (
              <select
                aria-label={isAr ? 'أسابيع سابقة' : 'Semaines précédentes'}
                value={
                  weeks.slice(3).some(
                    (w) =>
                      config.dateRangeMode === 'week' &&
                      config.weeks.length === 1 &&
                      config.weeks[0] === w.id
                  )
                    ? selectedWeek
                    : ''
                }
                onChange={(e) => {
                  const wid = e.target.value;
                  if (!wid) return;
                  setSelectedWeek(wid);
                  setActiveDrilldown(null);
                  setConfig((prev) => ({
                    ...prev,
                    dateRangeMode: 'week',
                    weeks: [wid],
                  }));
                }}
                className={`min-h-8 rounded-md border px-2 text-xs font-medium cursor-pointer ${
                  darkMode
                    ? 'border-slate-700 bg-[#07111f] text-slate-200'
                    : 'border-line bg-canvas-soft text-ink'
                }`}
              >
                <option value="">{isAr ? 'المزيد...' : 'Plus…'}</option>
                {weeks.slice(3).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.id} · {w.shortPeriodLabel ?? w.periodLabel}
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => {
                setActiveDrilldown(null);
                setConfig((prev) => ({
                  ...prev,
                  dateRangeMode: 'week',
                  weeks: [],
                }));
              }}
              className={`min-h-8 rounded-md px-2.5 text-xs font-medium cursor-pointer ${
                config.dateRangeMode === 'week' && config.weeks.length === 0
                  ? 'bg-amber-600 text-white'
                  : subBtnIdle
              }`}
            >
              {isAr ? 'الكل' : 'Toutes'}
            </button>
          </div>

          {/* Calendar presets */}
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                {
                  id: 'today',
                  label: isAr
                    ? 'اليوم'
                    : `Aujourd'hui (${formatTodayFr().slice(0, 5)})`,
                },
                { id: 'last_7_days', label: isAr ? '7 أيام' : '7 jours' },
                { id: 'current_month', label: isAr ? 'هذا الشهر' : 'Ce mois' },
                {
                  id: 'previous_month',
                  label: isAr ? 'الشهر الماضي' : 'Mois préc.',
                },
              ] as { id: CalendarDatePreset; label: string }[]
            ).map((preset) => {
              const target = getCalendarPresetRange(preset.id, anomalies);
              const active =
                config.dateRangeMode === 'custom_dates' &&
                config.dateFrom === target.dateFrom &&
                config.dateTo === target.dateTo;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setActiveDrilldown(null);
                    setConfig((prev) => ({
                      ...prev,
                      dateRangeMode: 'custom_dates',
                      dateFrom: target.dateFrom,
                      dateTo: target.dateTo,
                    }));
                  }}
                  className={`min-h-8 rounded-md px-2.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                    active ? 'bg-amber-600 text-white' : subBtnIdle
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setActiveDrilldown(null);
                setConfig((prev) => ({
                  ...prev,
                  dateRangeMode:
                    prev.dateRangeMode === 'custom_dates'
                      ? 'week'
                      : 'custom_dates',
                }));
              }}
              className={`inline-flex min-h-8 items-center gap-1 rounded-md px-2.5 text-xs font-medium cursor-pointer ${
                config.dateRangeMode === 'custom_dates'
                  ? darkMode
                    ? 'bg-slate-700 text-white'
                    : 'bg-ink text-white'
                  : subBtnIdle
              }`}
            >
              <CalendarRange className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'نطاق حر' : 'Plage libre'}</span>
            </button>

            {config.dateRangeMode === 'custom_dates' && (
              <div className="flex items-center gap-1 text-xs">
                <input
                  type="date"
                  aria-label="Date début"
                  value={config.dateFrom}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      dateRangeMode: 'custom_dates',
                      dateFrom: e.target.value,
                    }))
                  }
                  className={`rounded border px-1.5 py-1 text-[11px] ${
                    darkMode
                      ? 'border-slate-700 bg-[#07111f] text-slate-100'
                      : 'border-line bg-canvas-soft text-ink'
                  }`}
                />
                <span>→</span>
                <input
                  type="date"
                  aria-label="Date fin"
                  value={config.dateTo}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      dateRangeMode: 'custom_dates',
                      dateTo: e.target.value,
                    }))
                  }
                  className={`rounded border px-1.5 py-1 text-[11px] ${
                    darkMode
                      ? 'border-slate-700 bg-[#07111f] text-slate-100'
                      : 'border-line bg-canvas-soft text-ink'
                  }`}
                />
              </div>
            )}
          </div>
        </div>

        {/* Mode switch & Exports */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-t pt-3 ${
            darkMode ? 'border-slate-800' : 'border-line'
          }`}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setShowStatsConfigPanel(false);
                setConfig((prev) => ({ ...prev, enabled: false }));
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                !config.enabled ? 'bg-amber-600 text-white' : subBtnIdle
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'ملخص A4' : 'Standard A4'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowStatsConfigPanel(false);
                setShowStandardCustomizer(false);
                setConfig((prev) => ({ ...prev, enabled: true }));
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                config.enabled && !showStatsConfigPanel
                  ? 'bg-sky-600 text-white'
                  : subBtnIdle
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {isAr ? 'ملخص مخصص' : 'Synthèse personnalisable'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowStatsConfigPanel(true);
                setShowStandardCustomizer(false);
                setConfig((prev) => ({
                  ...prev,
                  enabled: true,
                  statsConfig: { ...prev.statsConfig, enabled: true },
                }));
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                config.enabled && showStatsConfigPanel
                  ? darkMode
                    ? 'bg-slate-700 text-white'
                    : 'bg-ink text-white'
                  : subBtnIdle
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'إعداد الإحصائيات' : 'Tableaux croisés'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!config.enabled && (
              <button
                type="button"
                onClick={() => setShowStandardCustomizer((s) => !s)}
                className={actionBtnCls}
              >
                <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isAr ? 'تخصيص' : 'Personnaliser'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => exportAnomaliesCsv(reportAnomalies, 'ALL', socialPages)}
              className={actionBtnCls}
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className={actionBtnCls}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'طباعة / PDF' : 'Imprimer / PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* AI Narrative Summary — STRICTLY READ-ONLY for intercepteur_reseaux */}
      {config.appearance.showNarrativeSummary !== false && (
        <WeeklySummaryCard
          metrics={metrics}
          anomaliesInPeriod={reportAnomalies}
          accentColor={config.appearance.accentColor}
          readOnly
          darkMode={darkMode}
          isAr={isAr}
        />
      )}

      {/* Report Views */}
      {!config.enabled ? (
        <div className="space-y-4">
          {showStandardCustomizer && (
            <SynthesisCustomizerPanel
              config={config}
              allAnomalies={anomalies}
              socialPages={socialPages}
              matchedCount={metrics.total}
              initialTab="scope"
              standardOnly
              presets={presets}
              onSavePreset={handleSavePreset}
              onApplyPreset={handleApplyPreset}
              onDeletePreset={handleDeletePreset}
              onChange={setConfig}
              onReset={() => setConfig(createDefaultCustomSynthesisConfig(selectedWeek))}
            />
          )}
          <A4ReportView
            metrics={metrics}
            activeDrilldown={activeDrilldown}
            onDrilldown={(dim) => setActiveDrilldown(dim)}
            appearance={config.appearance}
            charts={config.charts}
            sectionOrder={standardSectionOrder}
            tableSort={config.tableSort}
            showKpis={config.showSections.kpis}
            customConfig={config}
            onUpdateConfig={setConfig}
            onChangeCharts={(nextCharts) =>
              setConfig((prev) => ({ ...prev, charts: nextCharts }))
            }
            onReorderSections={handleReorderStandardSections}
            onOpenCustomizer={() => setShowStandardCustomizer((s) => !s)}
            onQuickSwitchPeriod={(action) => {
              setActiveDrilldown(null);
              if (action === 'prev_week' && metrics.weekMeta.previousWeekId) {
                const prevId = metrics.weekMeta.previousWeekId;
                setSelectedWeek(prevId);
                setConfig((prev) => ({
                  ...prev,
                  dateRangeMode: 'week',
                  weeks: [prevId],
                }));
              } else if (action === 'all_weeks') {
                setConfig((prev) => ({
                  ...prev,
                  dateRangeMode: 'week',
                  weeks: [],
                }));
              } else if (action === 'last_30_days') {
                const range = getCalendarPresetRange('last_30_days', anomalies);
                setConfig((prev) => ({
                  ...prev,
                  dateRangeMode: 'custom_dates',
                  dateFrom: range.dateFrom,
                  dateTo: range.dateTo,
                }));
              }
            }}
          />
        </div>
      ) : (
        <div className="space-y-4">
          {showStatsConfigPanel ? (
            <StatsConfigPanel
              config={config.statsConfig}
              matchedCount={customMetrics.total}
              onChange={(nextStats) =>
                setConfig((prev) => ({ ...prev, statsConfig: nextStats }))
              }
              onExportReport={(format: ReportExportFormat) => {
                const crossTab = buildCrossTabReport(
                  customMetrics.matchingRecords,
                  config.statsConfig
                );
                downloadCrossTabReport(
                  crossTab,
                  format,
                  customMetrics.title,
                  customMetrics.periodSummary
                );
              }}
              onPrint={() => window.print()}
            />
          ) : (
            <SynthesisCustomizerPanel
              config={config}
              allAnomalies={anomalies}
              socialPages={socialPages}
              matchedCount={customMetrics.total}
              presets={presets}
              onSavePreset={handleSavePreset}
              onApplyPreset={handleApplyPreset}
              onDeletePreset={handleDeletePreset}
              onChange={setConfig}
              onReset={() =>
                setConfig({
                  ...createDefaultCustomSynthesisConfig(selectedWeek),
                  enabled: true,
                })
              }
            />
          )}
          <CustomSynthesisView
            metrics={customMetrics}
            config={config}
            onUpdateConfig={setConfig}
            onDrilldown={(dim) => setActiveDrilldown(dim)}
            onInspectInRegistry={() => onGoToRegistry()}
            onOpenEvidence={(id) => {
              const target = anomalies.find((a) => a.id === id);
              if (target) onSelectAnomaly(target);
            }}
          />
        </div>
      )}

      {/* Read-only Drilldown Drawer */}
      <DrilldownDrawer
        filter={activeDrilldown}
        anomalies={reportAnomalies}
        socialPages={socialPages}
        readOnly
        onClose={() => setActiveDrilldown(null)}
        onToggleStatus={() => {
          // Read-only role
        }}
        onOpenInRegistry={() => {
          setActiveDrilldown(null);
          onGoToRegistry();
        }}
        onOpenEvidence={(record) => onSelectAnomaly(record)}
      />
    </div>
  );
};
