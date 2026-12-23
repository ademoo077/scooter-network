import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Download,
  FileText,
  Image as ImageIcon,
  Palette,
  Printer,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { getCaIdentity } from '../../data/caPhotos';
import type {
  AnomalyRecord,
  CirconscriptionId,
  FilterDimension,
  ReportExportFormat,
  ReportSectionKey,
  SocialPageRecord,
  SynthesisCustomConfig,
  SynthesisPreset,
  WeekId,
} from '../../types/anomaly';
import {
  applySynthesisScopeFilters,
  computeCustomSynthesis,
  computeReportForDateRange,
  computeReportForWeeks,
  createDefaultCustomSynthesisConfig,
  exportAnomaliesCsv,
  filterRecordsByDateRange,
  getCalendarPresetRange,
  normalizeSynthesisCustomConfig,
} from '../../utils/aggregateReport';
import { api, ApiError } from '../../utils/api';
import {
  buildCrossTabReport,
  downloadCrossTabReport,
} from '../../utils/crossStats';
import { getCurrentWeekId, isValidWeekId } from '../../utils/weekCalendar';
import { A4ReportView, type StandardSectionId } from '../A4ReportView';
import { CustomSynthesisView } from '../CustomSynthesisView';
import { DrilldownDrawer } from '../DrilldownDrawer';
import { StatsConfigPanel } from '../StatsConfigPanel';
import { SynthesisCustomizerPanel } from '../SynthesisCustomizerPanel';
import { WilayaLogo } from '../WilayaLogo';

interface CaSynthesisViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies: AnomalyRecord[];
  canExport: boolean;
  canAiSynthesis?: boolean;
  canCustomizeSynthesis?: boolean;
  canPrintPdf?: boolean;
  isPreview?: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onOpenRecord?: (record: AnomalyRecord) => void;
  onOpenRegistry?: () => void;
}

interface AiSummaryState {
  headline: string;
  overview: string;
  achievements: string[];
  persistentHotspots: string[];
  recommendation: string;
  generatedAt: string;
  cached: boolean;
}

function getConfigStorageKey(circId: CirconscriptionId): string {
  return `wilaya_ca_synthesis_config_v1_${circId}`;
}

function getPresetsStorageKey(circId: CirconscriptionId): string {
  return `wilaya_ca_synthesis_presets_v1_${circId}`;
}

function createCaDefaultConfig(
  circId: CirconscriptionId,
  weekId: WeekId,
  frenchTitle: string
): SynthesisCustomConfig {
  const base = createDefaultCustomSynthesisConfig(weekId);
  return {
    ...base,
    circonscriptions: [circId],
    weeks: [], // show all periods by default so newly captured CA records are immediately visible
    customTitle: frenchTitle,
    appearance: {
      ...base.appearance,
      subtitleText: 'Périmètre : Communes · EPIC',
    },
    showSections: {
      ...base.showSections,
      communes: true,
      circonscriptions: false,
    },
    sectionOrder: ['communes', 'types', 'epics', 'socialAndPhotos'],
  };
}

function normalizeCaScopedConfig(
  parsed: Partial<SynthesisCustomConfig>,
  circId: CirconscriptionId,
  currentWeek: WeekId
): SynthesisCustomConfig {
  const norm = normalizeSynthesisCustomConfig(parsed, currentWeek);
  const subtitle =
    !norm.appearance.subtitleText ||
    norm.appearance.subtitleText === 'Périmètre : Circonscriptions · EPIC'
      ? 'Périmètre : Communes · EPIC'
      : norm.appearance.subtitleText;
  return {
    ...norm,
    circonscriptions: [circId],
    appearance: {
      ...norm.appearance,
      subtitleText: subtitle,
    },
  };
}

export const CaSynthesisView: React.FC<CaSynthesisViewProps> = ({
  circonscriptionId,
  anomalies,
  canExport,
  canAiSynthesis = true,
  canCustomizeSynthesis = true,
  canPrintPdf = true,
  isPreview = false,
  darkMode,
  lang,
  onOpenRecord,
  onOpenRegistry,
}) => {
  const identity = useMemo(
    () => getCaIdentity(circonscriptionId),
    [circonscriptionId]
  );
  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId) ?? null,
    [circonscriptionId]
  );

  const [socialPages, setSocialPages] = useState<SocialPageRecord[]>([]);
  const [showPhotoHeader, setShowPhotoHeader] = useState<boolean>(true);
  const [headerImgFailed, setHeaderImgFailed] = useState<boolean>(false);
  const [showStatsConfigPanel, setShowStatsConfigPanel] = useState(false);
  const [showStandardCustomizer, setShowStandardCustomizer] = useState(false);
  const [activeDrilldown, setActiveDrilldown] = useState<FilterDimension | null>(null);

  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<AiSummaryState | null>(null);

  const [config, setConfig] = useState<SynthesisCustomConfig>(() => {
    const currentWeek = getCurrentWeekId();
    const fallback = createCaDefaultConfig(
      circonscriptionId,
      currentWeek,
      identity?.frenchTitle ?? 'Circonscription Administrative'
    );
    try {
      const raw = window.localStorage.getItem(getConfigStorageKey(circonscriptionId));
      if (raw) {
        return normalizeCaScopedConfig(
          JSON.parse(raw) as Partial<SynthesisCustomConfig>,
          circonscriptionId,
          currentWeek
        );
      }
    } catch {
      // ignore storage errors
    }
    return fallback;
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
      const raw = window.localStorage.getItem(getPresetsStorageKey(circonscriptionId));
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.map((p) => ({
            ...p,
            config: {
              ...normalizeSynthesisCustomConfig(p?.config, currentWeek),
              circonscriptions: [circonscriptionId],
            },
          }));
        }
      }
    } catch {
      // ignore malformed presets
    }
    return [];
  });

  // Reset scoped config cleanly if admin switches preview CA
  useEffect(() => {
    const currentWeek = getCurrentWeekId();
    setHeaderImgFailed(false);
    setAiSummary(null);
    setAiError(null);
    try {
      const raw = window.localStorage.getItem(getConfigStorageKey(circonscriptionId));
      if (raw) {
        setConfig(
          normalizeCaScopedConfig(
            JSON.parse(raw) as Partial<SynthesisCustomConfig>,
            circonscriptionId,
            currentWeek
          )
        );
      } else {
        setConfig(
          createCaDefaultConfig(
            circonscriptionId,
            currentWeek,
            identity?.frenchTitle ?? 'Circonscription Administrative'
          )
        );
      }
      const rawPresets = window.localStorage.getItem(getPresetsStorageKey(circonscriptionId));
      if (rawPresets) {
        const parsedPresets = JSON.parse(rawPresets);
        if (Array.isArray(parsedPresets)) {
          setPresets(
            parsedPresets.map((p) => ({
              ...p,
              config: {
                ...normalizeSynthesisCustomConfig(p?.config, currentWeek),
                circonscriptions: [circonscriptionId],
              },
            }))
          );
          return;
        }
      }
      setPresets([]);
    } catch {
      setConfig(
        createCaDefaultConfig(
          circonscriptionId,
          currentWeek,
          identity?.frenchTitle ?? 'Circonscription Administrative'
        )
      );
      setPresets([]);
    }
  }, [circonscriptionId, identity?.frenchTitle]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        getConfigStorageKey(circonscriptionId),
        JSON.stringify({ ...config, circonscriptions: [circonscriptionId] })
      );
    } catch {
      // ignore storage errors
    }
  }, [circonscriptionId, config]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        getPresetsStorageKey(circonscriptionId),
        JSON.stringify(presets)
      );
    } catch {
      // ignore storage errors
    }
  }, [circonscriptionId, presets]);

  useEffect(() => {
    let cancelled = false;
    api
      .listSocialPages()
      .then((res) => {
        if (!cancelled) {
          setSocialPages(
            (res.pages ?? []).filter(
              (p) => (p.circonscription ?? '').trim() === circonscriptionId
            )
          );
        }
      })
      .catch(() => {
        // Non-blocking fallback when social pages permission is disabled
        if (!cancelled) setSocialPages([]);
      });
    return () => {
      cancelled = true;
    };
  }, [circonscriptionId]);

  // Keep config always locked to this CA
  const safeUpdateConfig: React.Dispatch<React.SetStateAction<SynthesisCustomConfig>> = (
    updater
  ) => {
    setConfig((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      return { ...next, circonscriptions: [circonscriptionId] };
    });
  };

  const handleSavePreset = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    setPresets((prev) => [
      {
        id: `ca_preset_${Date.now()}`,
        name: clean,
        updatedAt: new Date().toISOString(),
        config: {
          ...normalizeSynthesisCustomConfig(config, selectedWeek),
          circonscriptions: [circonscriptionId],
        },
      },
      ...prev,
    ]);
  };

  const handleApplyPreset = (preset: SynthesisPreset) => {
    const normalized = normalizeSynthesisCustomConfig(preset.config, selectedWeek);
    safeUpdateConfig((prev) => ({
      ...normalized,
      enabled: prev.enabled,
      circonscriptions: [circonscriptionId],
    }));
  };

  const handleDeletePreset = (id: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const standardScopeFilter = useMemo(
    () => ({
      circonscriptions: [circonscriptionId],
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
    [circonscriptionId, config]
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
    () =>
      computeCustomSynthesis(anomalies, socialPages, {
        ...config,
        circonscriptions: [circonscriptionId],
      }),
    [anomalies, socialPages, config, circonscriptionId]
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
    safeUpdateConfig((prev) => {
      const extras = prev.sectionOrder.filter(
        (k): k is Exclude<ReportSectionKey, StandardSectionId> =>
          k === 'communes' || k === 'socialAndPhotos'
      );
      return { ...prev, sectionOrder: [...nextStd, ...extras] };
    });
  };

  // Fall back to standard A4 mode when customization permission is revoked
  useEffect(() => {
    if (!canCustomizeSynthesis) {
      setShowStatsConfigPanel(false);
      setShowStandardCustomizer(false);
      setConfig((prev) => (prev.enabled ? { ...prev, enabled: false } : prev));
    }
  }, [canCustomizeSynthesis]);

  const generateAiSummary = async (forceRefresh = false) => {
    if (isPreview || !canAiSynthesis) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await api.getCaSynthesisSummary({
        week:
          config.dateRangeMode === 'week' && config.weeks.length === 1
            ? config.weeks[0]
            : undefined,
        dateFrom: config.dateRangeMode === 'custom_dates' ? config.dateFrom : undefined,
        dateTo: config.dateRangeMode === 'custom_dates' ? config.dateTo : undefined,
        lang,
        force: forceRefresh,
      });
      setAiSummary({
        headline: res.headline,
        overview: res.overview,
        achievements: res.achievements,
        persistentHotspots: res.persistentHotspots,
        recommendation: res.recommendation,
        generatedAt: res.generatedAt,
        cached: res.cached,
      });
    } catch (err) {
      setAiError(
        err instanceof ApiError
          ? err.message
          : lang === 'ar'
            ? 'تعذّر توليد الملخص الذكي حالياً.'
            : 'Impossible de générer la synthèse IA pour le moment.'
      );
    } finally {
      setAiLoading(false);
    }
  };

  if (!identity) return null;

  const isAr = lang === 'ar';
  const toolbarCls = darkMode
    ? 'rounded-xl border-slate-700/80 bg-[#0d1d31] text-slate-100 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.55)]'
    : 'rounded-xl border-slate-200 bg-white text-[#0b1b33] shadow-[0_4px_18px_-10px_rgba(11,58,143,0.14)]';
  const subBtnIdle = darkMode
    ? 'rounded-lg border border-slate-700/80 bg-[#07111f] text-slate-300 hover:border-sky-400/50 hover:text-white'
    : 'rounded-lg border border-slate-200 bg-slate-50 text-[#22344f] hover:bg-slate-100 hover:text-[#0b1b33]';
  const actionBtnCls = `inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition ${
    darkMode
      ? 'border-slate-700/80 bg-[#07111f] text-slate-200 hover:border-sky-400/60 hover:text-white'
      : 'border-slate-300 bg-white text-[#22344f] hover:bg-slate-50 hover:text-[#0b1b33]'
  }`;

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="w-full min-w-0 space-y-4 sm:space-y-5">
      {/* Mode Switcher & Actions Toolbar (hidden on print) */}
      <div className={`border p-3 sm:p-4 print:hidden ${toolbarCls}`}>
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
            <button
              type="button"
              onClick={() => {
                setShowStatsConfigPanel(false);
                safeUpdateConfig((prev) => ({ ...prev, enabled: false }));
              }}
              className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition ${
                !config.enabled
                  ? 'bg-sky-600 text-white shadow-xs'
                  : subBtnIdle
              }`}
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="sm:hidden">{isAr ? 'قياسي A4' : 'Standard A4'}</span>
              <span className="hidden sm:inline">
                {isAr ? 'الملخص القياسي A4' : 'Synthèse standard A4'}
              </span>
            </button>
            {canCustomizeSynthesis && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setShowStatsConfigPanel(false);
                    setShowStandardCustomizer(false);
                    safeUpdateConfig((prev) => ({ ...prev, enabled: true }));
                  }}
                  className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition ${
                    config.enabled && !showStatsConfigPanel
                      ? 'bg-sky-600 text-white shadow-xs'
                      : subBtnIdle
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sm:hidden">{isAr ? 'مخصص' : 'Personnalisable'}</span>
                  <span className="hidden sm:inline">
                    {isAr ? 'ملخص مخصص' : 'Synthèse personnalisable'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowStatsConfigPanel(true);
                    setShowStandardCustomizer(false);
                    safeUpdateConfig((prev) => ({
                      ...prev,
                      enabled: true,
                      statsConfig: { ...prev.statsConfig, enabled: true },
                    }));
                  }}
                  className={`inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold whitespace-nowrap transition ${
                    config.enabled && showStatsConfigPanel
                      ? 'bg-sky-600 text-white shadow-xs'
                      : subBtnIdle
                  }`}
                >
                  <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="sm:hidden">{isAr ? 'متقاطعة' : 'Croisés'}</span>
                  <span className="hidden sm:inline">
                    {isAr ? 'جداول متقاطعة' : 'Tableaux croisés'}
                  </span>
                </button>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center sm:gap-2">
            {canCustomizeSynthesis && !config.enabled && (
              <button
                type="button"
                onClick={() => setShowStandardCustomizer((s) => !s)}
                className={`${actionBtnCls} justify-center sm:justify-start`}
              >
                <Palette className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{isAr ? 'تخصيص' : 'Personnaliser'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowPhotoHeader((p) => !p)}
              className={`${actionBtnCls} justify-center sm:justify-start`}
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {showPhotoHeader
                  ? isAr
                    ? 'إخفاء الغلاف'
                    : 'Masquer photo'
                  : isAr
                    ? 'إظهار الغلاف'
                    : 'Afficher photo'}
              </span>
            </button>
            {!isPreview && canAiSynthesis && (
              <button
                type="button"
                onClick={() => void generateAiSummary(Boolean(aiSummary))}
                disabled={aiLoading}
                className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-sky-500/60 bg-sky-600 px-3 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:opacity-50 sm:justify-start"
              >
                {aiLoading ? (
                  <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
                ) : (
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {aiSummary
                    ? isAr
                      ? 'تحديث IA'
                      : 'Actualiser IA'
                    : isAr
                      ? 'ملخص IA'
                      : 'Synthèse IA'}
                </span>
              </button>
            )}
            {canExport && (
              <button
                type="button"
                onClick={() => exportAnomaliesCsv(reportAnomalies, 'ALL', socialPages)}
                className={`${actionBtnCls} justify-center sm:justify-start`}
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>CSV</span>
              </button>
            )}
            {canPrintPdf && (
              <button
                type="button"
                onClick={() => window.print()}
                className={`${actionBtnCls} col-span-2 justify-center sm:col-span-1 sm:justify-start`}
              >
                <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isAr ? 'طباعة / PDF' : 'Imprimer / PDF'}</span>
              </button>
            )}
          </div>
        </div>
        <div
          className={`mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] ${
            darkMode ? 'text-slate-400' : 'text-[#5b6b82]'
          }`}
        >
          <span>
            {isAr
              ? `النطاق: ${identity.arabicTitle} (تبليغات فقط)`
              : `Périmètre : ${identity.frenchTitle} (signalements uniquement)`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            {reportAnomalies.length}{' '}
            {isAr ? 'تبليغ' : `signalement${reportAnomalies.length > 1 ? 's' : ''}`}
          </span>
        </div>
      </div>

      {/* Customizer / Cross-Tab Panels (always crisp white for clean editing) */}
      {!config.enabled && showStandardCustomizer && (
        <div className="force-light-paper rounded-xl border border-slate-300 bg-white p-2 text-slate-900 shadow-lg print:hidden">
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
            onChange={safeUpdateConfig}
            onReset={() =>
              safeUpdateConfig(
                createCaDefaultConfig(
                  circonscriptionId,
                  selectedWeek,
                  identity.frenchTitle
                )
              )
            }
          />
        </div>
      )}

      {config.enabled && (
        <div className="force-light-paper rounded-xl border border-slate-300 bg-white p-2 text-slate-900 shadow-lg print:hidden">
          {showStatsConfigPanel ? (
            <StatsConfigPanel
              config={config.statsConfig}
              matchedCount={customMetrics.total}
              onChange={(nextStats) =>
                safeUpdateConfig((prev) => ({ ...prev, statsConfig: nextStats }))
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
              onChange={safeUpdateConfig}
              onReset={() =>
                safeUpdateConfig({
                  ...createCaDefaultConfig(
                    circonscriptionId,
                    selectedWeek,
                    identity.frenchTitle
                  ),
                  enabled: true,
                })
              }
            />
          )}
        </div>
      )}

      {/* AI Error Notice */}
      {aiError && (
        <div
          role="alert"
          className={`mx-auto flex max-w-[794px] items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium print:hidden ${
            darkMode
              ? 'border-red-500/45 bg-red-500/12 text-red-200'
              : 'border-red-300 bg-red-50 text-red-900'
          }`}
        >
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{aiError}</span>
        </div>
      )}

      {/* Centered Paper Desk — floating white A4 sheet aligned cleanly with optional photo cover */}
      <div className="mx-auto w-full max-w-[826px] space-y-4 print:m-0 print:max-w-none print:space-y-2 print:p-0">
        {(showPhotoHeader || aiSummary) && (
          <div className="ca-print-cover force-light-paper mx-auto w-full max-w-[794px] overflow-hidden rounded-xl border border-slate-200/90 bg-white text-slate-900 shadow-[0_14px_38px_-14px_rgba(7,17,31,0.42)] print:max-w-none print:rounded-none print:border-0 print:shadow-none">
            {showPhotoHeader && !headerImgFailed && (
              <header className="relative h-36 overflow-hidden bg-[#07111f] text-white sm:h-40 print:h-24">
                <img
                  src={identity.photo.src}
                  alt={identity.frenchTitle}
                  onError={() => setHeaderImgFailed(true)}
                  style={{
                    objectPosition: identity.photo.objectPosition,
                    transform: `scale(${identity.photo.scale})`,
                  }}
                  className="absolute inset-0 h-full w-full object-cover print:transform-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#07111f]/90 via-[#07111f]/48 to-[#07111f]/32"
                />
                <div className="relative z-10 flex h-full flex-col justify-between p-5 print:p-3.5">
                  <div className="flex items-center gap-2 text-[10px] font-semibold tracking-[0.18em] text-slate-200/95 uppercase">
                    <WilayaLogo size="xs" />
                    <span>
                      {isAr
                        ? 'ولاية الجزائر · تقرير المقاطعة الإدارية'
                        : "Wilaya d'Alger · Rapport de la Circonscription Administrative"}
                    </span>
                  </div>
                  <div className="flex flex-col items-start gap-0.5 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h2
                        dir="rtl"
                        className="font-['Cairo','IBM_Plex_Sans_Arabic',sans-serif] text-2xl font-extrabold leading-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.55)] sm:text-[1.9rem] print:text-xl print:drop-shadow-none"
                      >
                        {identity.arabicTitle}
                      </h2>
                      <p className="mt-0.5 text-xs font-medium text-slate-200">
                        {identity.frenchTitle}
                      </p>
                    </div>
                  </div>
                </div>
              </header>
            )}

            {aiSummary && (
              <div className="space-y-3 bg-white p-5 text-xs text-slate-900 print:break-inside-avoid print:p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-2">
                  <p className="text-[11px] font-bold tracking-wider text-sky-800 uppercase">
                    {isAr ? 'تحليل تنفيذي ذكي' : 'Analyse exécutive assistée par IA'}
                  </p>
                  <span className="font-mono text-[10px] text-slate-500">
                    {aiSummary.cached ? 'Cache · ' : ''}
                    {new Date(aiSummary.generatedAt).toLocaleString(
                      isAr ? 'ar-DZ' : 'fr-FR'
                    )}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900">{aiSummary.headline}</p>
                <p className="leading-relaxed text-slate-700">{aiSummary.overview}</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {aiSummary.achievements.length > 0 && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3">
                      <p className="mb-1 text-[11px] font-bold text-emerald-900">
                        {isAr ? 'نقاط القوة والإنجازات' : 'Points forts & acquis'}
                      </p>
                      <ul className="list-inside list-disc space-y-1 text-emerald-950">
                        {aiSummary.achievements.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {aiSummary.persistentHotspots.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3">
                      <p className="mb-1 text-[11px] font-bold text-amber-900">
                        {isAr ? 'نقاط تتطلب متابعة' : 'Points de vigilance'}
                      </p>
                      <ul className="list-inside list-disc space-y-1 text-amber-950">
                        {aiSummary.persistentHotspots.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                {aiSummary.recommendation && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                    <p className="text-[11px] font-bold text-slate-800">
                      {isAr ? 'التوصية ذات الأولوية' : 'Recommandation prioritaire'}
                    </p>
                    <p className="mt-1 text-slate-700">{aiSummary.recommendation}</p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Platform White Paper Report Views (fluid responsive sheet on screen, exact A4 on print) */}
        <div
          className={`force-light-paper w-full min-w-0 pb-4 print:w-full print:overflow-visible print:pb-0 ${
            darkMode ? 'ca-synthesis-dark-meta' : ''
          }`}
        >
          {!config.enabled ? (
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
              hideCreateAction
              primaryTerritoryMode="communes"
              territoryCommunes={caDef?.communes}
              onUpdateConfig={safeUpdateConfig}
              onChangeCharts={(nextCharts) =>
                safeUpdateConfig((prev) => ({ ...prev, charts: nextCharts }))
              }
              onReorderSections={handleReorderStandardSections}
              onOpenCustomizer={() => setShowStandardCustomizer((s) => !s)}
              onQuickSwitchPeriod={(action) => {
                setActiveDrilldown(null);
                if (action === 'prev_week' && metrics.weekMeta.previousWeekId) {
                  const prevId = metrics.weekMeta.previousWeekId;
                  setSelectedWeek(prevId);
                  safeUpdateConfig((prev) => ({
                    ...prev,
                    dateRangeMode: 'week',
                    weeks: [prevId],
                  }));
                } else if (action === 'all_weeks') {
                  safeUpdateConfig((prev) => ({
                    ...prev,
                    dateRangeMode: 'week',
                    weeks: [],
                  }));
                } else if (action === 'last_30_days') {
                  const range = getCalendarPresetRange('last_30_days', anomalies);
                  safeUpdateConfig((prev) => ({
                    ...prev,
                    dateRangeMode: 'custom_dates',
                    dateFrom: range.dateFrom,
                    dateTo: range.dateTo,
                  }));
                }
              }}
            />
          ) : (
            <CustomSynthesisView
              metrics={customMetrics}
              config={config}
              onUpdateConfig={safeUpdateConfig}
              onDrilldown={(dim) => setActiveDrilldown(dim)}
              onInspectInRegistry={() => onOpenRegistry?.()}
              onOpenEvidence={(id) => {
                const target = anomalies.find((a) => a.id === id);
                if (target && onOpenRecord) onOpenRecord(target);
              }}
            />
          )}
        </div>
      </div>

      {/* Read-only Drilldown Drawer */}
      <DrilldownDrawer
        filter={activeDrilldown}
        anomalies={reportAnomalies}
        socialPages={socialPages}
        readOnly
        onClose={() => setActiveDrilldown(null)}
        onToggleStatus={() => {
          // Read-only from synthesis
        }}
        onOpenInRegistry={() => {
          setActiveDrilldown(null);
          onOpenRegistry?.();
        }}
      />
    </div>
  );
};
