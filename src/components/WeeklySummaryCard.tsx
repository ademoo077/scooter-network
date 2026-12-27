import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import { getDefaultTaxonomyForMacro } from '../data/anomalyTaxonomy';
import { AnomalyRecord, WeeklyAiSummaryResponse } from '../types/anomaly';
import { WeeklyReportMetrics } from '../utils/aggregateReport';
import { parseSummaryPayload } from '../utils/weeklySummary';

interface WeeklySummaryCardProps {
  metrics: WeeklyReportMetrics;
  anomaliesInPeriod: AnomalyRecord[];
  accentColor?: string;
  readOnly?: boolean;
  darkMode?: boolean;
  isAr?: boolean;
}

export const WeeklySummaryCard: React.FC<WeeklySummaryCardProps> = ({
  metrics,
  anomaliesInPeriod,
  accentColor = '#1d4ed8',
  readOnly = false,
  darkMode = false,
  isAr = false,
}) => {
  const [summary, setSummary] = useState<WeeklyAiSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const reduce = useReducedMotion();
  const cacheRef = useRef<Map<string, WeeklyAiSummaryResponse>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  const cacheKey = useMemo(
    () =>
      `${metrics.weekMeta.periodLabel}::${metrics.total}::${metrics.treated}::${metrics.untreated}`,
    [metrics.weekMeta.periodLabel, metrics.total, metrics.treated, metrics.untreated]
  );

  const payload = useMemo(() => {
    const circLabelMap = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c.label]));
    const hotspots = anomaliesInPeriod
      .filter((a) => a.status === 'untreated')
      .slice(0, 6)
      .map((a) => {
        const tax = getDefaultTaxonomyForMacro(a.type);
        return {
          reference: a.reference,
          commune: a.commune,
          circonscription:
            circLabelMap.get(a.circonscription) ?? a.circonscription,
          domaine: a.domaineAr ?? tax.domaineAr,
          epic: a.epic,
        };
      });

    return {
      periodLabel: metrics.weekMeta.periodLabel,
      total: metrics.total,
      treated: metrics.treated,
      untreated: metrics.untreated,
      rate: Number(metrics.rate.toFixed(1)),
      deltaTotal: metrics.deltaTotal,
      deltaRatePts:
        metrics.deltaRatePts !== null
          ? Number(metrics.deltaRatePts.toFixed(1))
          : null,
      topCirconscriptions: metrics.byCirconscription
        .filter((r) => r.reported > 0)
        .slice()
        .sort((a, b) => b.reported - a.reported)
        .slice(0, 8)
        .map((r) => ({
          label: r.label,
          reported: r.reported,
          treated: r.treated,
          untreated: r.untreated,
          rate: Number(r.rate.toFixed(1)),
        })),
      topTypes: metrics.byType
        .filter((r) => r.reported > 0)
        .slice()
        .sort((a, b) => b.reported - a.reported)
        .slice(0, 6)
        .map((r) => ({
          label: r.subLabel ?? r.label,
          reported: r.reported,
          treated: r.treated,
          untreated: r.untreated,
          rate: Number(r.rate.toFixed(1)),
        })),
      topEpics: metrics.byEpic
        .filter((r) => r.reported > 0)
        .slice()
        .sort((a, b) => b.reported - a.reported)
        .slice(0, 8)
        .map((r) => ({
          label: r.label,
          reported: r.reported,
          treated: r.treated,
          untreated: r.untreated,
          rate: Number(r.rate.toFixed(1)),
        })),
      persistentHotspots: hotspots,
    };
  }, [metrics, anomaliesInPeriod]);

  // Never auto-call Gemini: restore from in-memory cache if this period was already generated,
  // and abort any in-flight request when the period/scope changes or the component unmounts.
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
    setErrorMsg(null);

    if (readOnly || metrics.total === 0) {
      setSummary(null);
      return;
    }

    const cached = cacheRef.current.get(cacheKey);
    setSummary(cached ?? null);
  }, [cacheKey, metrics.total, readOnly]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleGenerate = () => {
    if (readOnly || metrics.total === 0 || loading) return;
    abortRef.current?.abort();

    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setErrorMsg(null);

    fetch('/api/weekly-summary', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
      .then(async (res) => {
        const rawText = await res.text();
        const normalized = parseSummaryPayload(
          res.ok,
          res.headers.get('content-type'),
          rawText
        );
        if (controller.signal.aborted) return;
        cacheRef.current.set(cacheKey, normalized);
        setSummary(normalized);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : isAr
              ? 'حدث خطأ أثناء إنشاء الملخص.'
              : 'Erreur lors de la génération du résumé.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
          abortRef.current = null;
        }
      });
  };

  return (
    <motion.section
      aria-label="Résumé IA de la période"
      initial={reduce ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, delay: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
      className={`no-print mx-auto mb-5 max-w-[1120px] overflow-hidden rounded-xl border p-0 ${
        darkMode
          ? 'border-slate-800 bg-[#0f2036] text-slate-100'
          : 'ui-card shadow-2'
      }`}
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 ${
          darkMode ? 'border-slate-800' : 'border-line'
        }`}
        style={{ borderTop: `3px solid ${accentColor}` }}
      >
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-[var(--radius-control)] flex items-center justify-center shrink-0"
            style={{
              backgroundColor: `${accentColor}15`,
              color: accentColor,
            }}
          >
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2
                className={`font-display text-sm font-extrabold ${
                  darkMode ? 'text-slate-100' : 'text-ink'
                }`}
              >
                {isAr
                  ? 'الملخص السردي للفترة'
                  : 'Synthèse narrative de la période'}
              </h2>
              <span
                className={`rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold ${
                  darkMode
                    ? 'bg-[#07111f] text-slate-300'
                    : 'bg-canvas-soft text-muted'
                }`}
              >
                {metrics.weekMeta.periodLabel}
              </span>
              {readOnly && (
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    darkMode
                      ? 'border-slate-700 bg-[#07111f] text-slate-300'
                      : 'border-line bg-canvas-soft text-muted'
                  }`}
                >
                  {isAr ? 'قراءة فقط' : 'Lecture seule'}
                </span>
              )}
            </div>
            <p className={`text-[11px] ${darkMode ? 'text-slate-400' : 'text-muted'}`}>
              {isAr
                ? `تحليل بالذكاء الاصطناعي عند الطلب (${metrics.total} بلاغ)`
                : `Analyse IA à la demande des réussites et des points noirs persistants (${metrics.total} signalements)`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!readOnly && (summary || collapsed) && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={loading || metrics.total === 0}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                summary
                  ? darkMode
                    ? 'border border-slate-700 bg-[#07111f] text-slate-100 hover:bg-slate-800'
                    : 'border border-line bg-surface text-ink hover:bg-canvas-soft'
                  : 'text-white hover:opacity-90'
              }`}
              style={summary ? undefined : { backgroundColor: accentColor }}
              aria-busy={loading}
            >
              {summary ? (
                <>
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                  />
                  <span>{isAr ? 'تحديث' : 'Actualiser'}</span>
                </>
              ) : (
                <>
                  <Sparkles
                    className={`w-3.5 h-3.5 ${loading ? 'animate-pulse' : ''}`}
                  />
                  <span>
                    {loading
                      ? isAr
                        ? 'جاري الإنشاء...'
                        : 'Génération...'
                      : isAr
                        ? 'إنشاء الملخص'
                        : 'Générer la synthèse'}
                  </span>
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Déplier le résumé' : 'Réduire le résumé'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] transition-colors cursor-pointer ${
              darkMode
                ? 'text-slate-400 hover:bg-slate-800 hover:text-white'
                : 'text-muted hover:bg-canvas-soft hover:text-primary'
            }`}
            title={collapsed ? 'Déplier le résumé' : 'Réduire le résumé'}
          >
            {collapsed ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <ChevronUp className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-4">
          {readOnly ? (
            <div
              className={`rounded-lg border px-4 py-3 text-xs leading-relaxed ${
                darkMode
                  ? 'border-slate-700 bg-[#07111f] text-slate-300'
                  : 'border-line bg-canvas-soft text-muted'
              }`}
            >
              {isAr
                ? 'لم يتم إنشاء أي ملخص سردي بالذكاء الاصطناعي لهذه الفترة من قِبل الإدارة بعد. هذا الدور للقراءة فقط ولا يمكنه إنشاء الملخص أو إعادة إنشائه أو تعديله.'
                : "Aucune synthèse narrative IA n'a encore été générée par l'administration pour cette période. Ce rôle est en lecture seule : il ne peut ni la générer, ni la régénérer, ni la modifier."}
            </div>
          ) : metrics.total === 0 ? (
            <p className="text-xs text-muted">
              Aucun signalement trouvé sur cette plage de dates pour générer une analyse.
            </p>
          ) : loading && !summary ? (
            <div className="space-y-2.5 animate-pulse" aria-busy="true">
              <div className="h-4 bg-line rounded w-2/3" />
              <div className="h-3 bg-canvas-soft rounded w-full" />
              <div className="h-3 bg-canvas-soft rounded w-5/6" />
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                <div className="h-20 bg-emerald/10 rounded-[var(--radius-control)]" />
                <div className="h-20 bg-ruby/10 rounded-[var(--radius-control)]" />
              </div>
            </div>
          ) : errorMsg ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-amber/25 bg-amber/10 px-3.5 py-2.5 text-xs text-amber"
            >
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={handleGenerate}
                className="font-semibold underline hover:no-underline cursor-pointer shrink-0"
              >
                {isAr ? 'إعادة المحاولة' : 'Réessayer'}
              </button>
            </div>
          ) : summary ? (
            <div className="space-y-3">
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  {summary.headline}
                </h3>
                <p className="mt-1 text-xs text-muted leading-relaxed">
                  {summary.overview}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-[var(--radius-control)] border border-emerald/25 bg-emerald/10 p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-emerald">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Réussites &amp; dynamiques positives
                  </div>
                  <ul className="space-y-1 text-xs text-ink">
                    {(summary.achievements ?? []).length > 0 ? (
                      (summary.achievements ?? []).map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-emerald shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))
                    ) : (
                      <li className="italic text-muted">
                        Aucun fait marquant positif relevé sur cette période.
                      </li>
                    )}
                  </ul>
                </div>

                <div className="rounded-[var(--radius-control)] border border-ruby/25 bg-ruby/10 p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-ruby">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Points noirs persistants
                  </div>
                  <ul className="space-y-1 text-xs text-ink">
                    {(summary.persistentHotspots ?? []).length > 0 ? (
                      (summary.persistentHotspots ?? []).map((item, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-ruby shrink-0" />
                          <span>{item}</span>
                        </li>
                      ))
                    ) : (
                      <li className="italic text-muted">
                        Aucun point noir persistant relevé sur cette période.
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              {summary.recommendation && (
                <div className="flex items-start gap-2 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 py-2 text-xs text-ink">
                  <Lightbulb
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: accentColor }}
                  />
                  <div>
                    <span className="font-semibold text-ink">
                      Action recommandée :{' '}
                    </span>
                    <span>{summary.recommendation}</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div
              className={`flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-dashed px-4 py-3 text-xs ${
                darkMode
                  ? 'border-slate-700 bg-[#07111f]/60 text-slate-300'
                  : 'border-line bg-canvas-soft/70 text-muted'
              }`}
            >
              <span>
                {isAr
                  ? 'تم إيقاف الإنشاء التلقائي لتوفير الاستهلاك. اضغط على الزر لإنشاء الملخص السردي لهذه الفترة.'
                  : 'Génération manuelle activée pour économiser les tokens. Cliquez sur le bouton pour lancer la synthèse narrative de cette période.'}
              </span>
              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading || metrics.total === 0}
                className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-control)] px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {isAr ? 'إنشاء الملخص بالذكاء الاصطناعي' : 'Générer la synthèse IA'}
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </motion.section>
  );
};
