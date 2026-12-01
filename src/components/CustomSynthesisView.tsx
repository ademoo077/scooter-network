import React, { useRef, useState } from 'react';
import {
  BarChart3,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileDown,
  Loader2,
  Share2,
} from 'lucide-react';
import { formatFrDecimal } from '../data/anomaliesData';
import {
  CirconscriptionId,
  EpicCode,
  ReportSectionKey,
  SynthesisCustomConfig,
} from '../types/anomaly';
import { CustomSynthesisMetrics } from '../utils/aggregateReport';
import {
  buildCrossTabReport,
  formatCrossMetricValue,
  getCrossDimensionLabel,
} from '../utils/crossStats';
import { exportElementToPdf } from '../utils/pdfExport';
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

interface CustomSynthesisViewProps {
  metrics: CustomSynthesisMetrics;
  config: SynthesisCustomConfig;
  paperFormat?: PrintPaperFormat;
  onInspectInRegistry?: (filter: {
    circonscription?: CirconscriptionId;
    epic?: EpicCode;
  }) => void;
  onOpenEvidence?: (id: string) => void;
}

export const CustomSynthesisView: React.FC<CustomSynthesisViewProps> = ({
  metrics,
  config,
  paperFormat = 'a4',
  onInspectInRegistry,
  onOpenEvidence,
}) => {
  const sheetRef = useRef<HTMLElement>(null);
  const [pdfStatus, setPdfStatus] = useState<'idle' | 'exporting' | 'error'>(
    'idle'
  );
  const [pdfError, setPdfError] = useState<string | null>(null);

  const isA5 = paperFormat === 'a5';
  const dims = PAPER_DIMENSIONS[paperFormat];
  const { appearance, charts, sectionOrder } = config;
  const isCompact = appearance.density === 'compact';
  const cardRadius =
    appearance.cornerStyle === 'sharp' ? 'rounded-none' : 'rounded-[10px]';
  const cellPy = isCompact ? 'py-1' : 'py-1.5';

  const activeTypeRows = metrics.byType.filter((r) => r.reported > 0);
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

  const renderOrderedSection = (key: ReportSectionKey) => {
    if (key === 'circonscriptions') {
      if (!config.showSections.circonscriptions || metrics.byCirconscription.length === 0) {
        return null;
      }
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
            className="flex justify-between items-center pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            <h2
              className="font-display text-[13px] font-bold"
              style={{ color: appearance.textColor }}
            >
              Répartition par Daïra / Circonscription Administrative
            </h2>
            <div className="flex items-center gap-3 text-[10px] font-medium text-[#64748b]">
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
            </div>
          </div>
          <div
            className={`grid items-center ${
              !appearance.showCharts || isA5
                ? 'grid-cols-1 gap-3'
                : 'grid-cols-[1.15fr_0.85fr] gap-4'
            }`}
          >
            <div
              className={
                !appearance.showCharts
                  ? ''
                  : isA5
                  ? 'border-b pb-2.5'
                  : 'border-r pr-3'
              }
              style={{ borderColor: appearance.borderColor }}
            >
              <table className="w-full border-collapse text-[11px]">
                <thead>
                  <tr>
                    <th
                      className="text-left text-[9.5px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Daïra / Circonscription
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9.5px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Signalé
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9.5px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Traité
                    </th>
                    {appearance.showTauxColumn && (
                      <th
                        className="text-right font-mono-tabular text-[9.5px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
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
                  {metrics.byCirconscription.map((row) => (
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
                        {row.label}
                      </td>
                      <td className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}>
                        {row.reported}
                      </td>
                      <td
                        className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                        style={{ color: appearance.treatedColor }}
                      >
                        {row.treated}
                      </td>
                      {appearance.showTauxColumn && (
                        <td className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}>
                          {formatFrDecimal(row.rate)}%
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {appearance.showCharts && (
              <HorizontalStackedChart
                rows={metrics.byCirconscription.slice(0, 10)}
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
            className="flex justify-between items-center pb-1.5 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            <h2
              className="font-display text-[13px] font-bold"
              style={{ color: appearance.textColor }}
            >
              Détail par Commune ({metrics.byCommune.length} commune
              {metrics.byCommune.length > 1 ? 's' : ''})
            </h2>
            <span className="text-[10px] text-slate-500">
              {metrics.byCommune.length > 15 ? 'Top 15 affichées' : 'Toutes affichées'}
            </span>
          </div>
          <table className="w-full border-collapse text-[10.5px]">
            <thead>
              <tr>
                <th
                  className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Commune
                </th>
                <th
                  className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Daïra
                </th>
                <th
                  className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Signalé
                </th>
                <th
                  className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                  style={{
                    backgroundColor: appearance.cardBgColor,
                    borderColor: appearance.borderColor,
                  }}
                >
                  Traité
                </th>
                {appearance.showTauxColumn && (
                  <th
                    className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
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
              {metrics.byCommune.slice(0, 15).map((row) => (
                <tr key={row.key} className="hover:bg-slate-50">
                  <td
                    className={`px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                    style={{ color: appearance.textColor }}
                  >
                    {row.label}
                  </td>
                  <td className={`px-2 ${cellPy} text-slate-500 border-b border-[#f1f5f9]`}>
                    {row.subLabel}
                  </td>
                  <td className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}>
                    {row.reported}
                  </td>
                  <td
                    className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                    style={{ color: appearance.treatedColor }}
                  >
                    {row.treated}
                  </td>
                  {appearance.showTauxColumn && (
                    <td className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}>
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
            <h2
              className="font-display text-[13px] font-bold"
              style={{ color: appearance.textColor }}
            >
              Répartition par Groupe d&apos;anomalies, Typologie &amp; Criticité
            </h2>
            <div className="flex items-center gap-3 text-[10px]">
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
            </div>
          </div>
          <div
            className={`grid items-center ${
              !appearance.showCharts || isA5
                ? 'grid-cols-1 gap-3'
                : 'grid-cols-[1.15fr_0.85fr] gap-4'
            }`}
          >
            <div
              className={
                !appearance.showCharts
                  ? ''
                  : isA5
                  ? 'border-b pb-2.5'
                  : 'border-r pr-3'
              }
              style={{ borderColor: appearance.borderColor }}
            >
              <table className="w-full border-collapse text-[10.5px]">
                <thead>
                  <tr>
                    <th
                      className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Groupe
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Signalé
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Traité
                    </th>
                    {appearance.showTauxColumn && (
                      <th
                        className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                        style={{
                          backgroundColor: appearance.cardBgColor,
                          borderColor: appearance.borderColor,
                        }}
                      >
                        Part
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {metrics.byGroup.map((g) => (
                    <tr key={g.key}>
                      <td
                        className={`px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                        style={{ color: appearance.textColor }}
                      >
                        {g.label}
                      </td>
                      <td className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}>
                        {g.reported}
                      </td>
                      <td
                        className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                        style={{ color: appearance.treatedColor }}
                      >
                        {g.treated}
                      </td>
                      {appearance.showTauxColumn && (
                        <td className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}>
                          {formatFrDecimal(g.share)}%
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {appearance.showCharts && (
              <AnomalyDonutChart
                rows={activeTypeRows.length > 0 ? activeTypeRows : metrics.byType}
                total={metrics.total}
                chartType={charts.types}
                treatedColor={appearance.treatedColor}
                untreatedColor={appearance.untreatedColor}
                accentColor={appearance.accentColor}
              />
            )}
          </div>
        </article>
      );
    }

    if (key === 'epics') {
      if (!config.showSections.epics || metrics.byEpic.length === 0) {
        return null;
      }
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
            className="flex justify-between items-center pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            <h2
              className="font-display text-[13px] font-bold"
              style={{ color: appearance.textColor }}
            >
              Répartition par EPIC / Organisme
            </h2>
          </div>
          <div
            className={`grid items-center ${
              !appearance.showCharts || isA5
                ? 'grid-cols-1 gap-3'
                : 'grid-cols-[1.15fr_0.85fr] gap-4'
            }`}
          >
            <div
              className={
                !appearance.showCharts
                  ? ''
                  : isA5
                  ? 'border-b pb-2.5'
                  : 'border-r pr-3'
              }
              style={{ borderColor: appearance.borderColor }}
            >
              <table className="w-full border-collapse text-[10.5px]">
                <thead>
                  <tr>
                    <th
                      className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      EPIC
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Signalé
                    </th>
                    <th
                      className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                      style={{
                        backgroundColor: appearance.cardBgColor,
                        borderColor: appearance.borderColor,
                      }}
                    >
                      Traité
                    </th>
                    {appearance.showTauxColumn && (
                      <th
                        className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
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
                  {metrics.byEpic.map((row) => (
                    <tr
                      key={row.key}
                      onClick={() => onInspectInRegistry?.({ epic: row.key })}
                      className="cursor-pointer hover:bg-slate-50"
                    >
                      <td
                        className={`px-2 ${cellPy} font-semibold border-b border-[#f1f5f9]`}
                        style={{ color: appearance.textColor }}
                      >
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
                      </td>
                      <td className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}>
                        {row.reported}
                      </td>
                      <td
                        className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                        style={{ color: appearance.treatedColor }}
                      >
                        {row.treated}
                      </td>
                      {appearance.showTauxColumn && (
                        <td className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}>
                          {formatFrDecimal(row.rate)}%
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {appearance.showCharts && (
              <VerticalStackedChart
                rows={metrics.byEpic}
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
            className="flex justify-between items-center pb-2 border-b"
            style={{ borderColor: appearance.borderColor }}
          >
            <h2
              className="font-display text-[13px] font-bold flex items-center gap-2"
              style={{ color: appearance.textColor }}
            >
              <Share2
                className="w-3.5 h-3.5"
                style={{ color: appearance.accentColor }}
              />
              Veille Réseaux Sociaux &amp; Preuves Avant / Après traitement
            </h2>
            <span className="text-[10px] font-mono-tabular text-slate-500">
              {metrics.bySocialPage.length} page(s) active(s) ·{' '}
              {metrics.bothPhotosCount} dossier(s) complet(s)
            </span>
          </div>

          {metrics.bySocialPage.length > 0 && (
            <table className="w-full border-collapse text-[10.5px]">
              <thead>
                <tr>
                  <th
                    className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Page source
                  </th>
                  <th
                    className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Réseau
                  </th>
                  <th
                    className="text-left text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Daïra · Commune
                  </th>
                  <th
                    className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Captés
                  </th>
                  <th
                    className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
                    style={{
                      backgroundColor: appearance.cardBgColor,
                      borderColor: appearance.borderColor,
                    }}
                  >
                    Traités
                  </th>
                  {appearance.showTauxColumn && (
                    <th
                      className="text-right font-mono-tabular text-[9px] font-bold uppercase text-[#64748b] px-2 py-1.5 border-b"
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
                    <td className={`px-2 ${cellPy} text-slate-500 border-b border-[#f1f5f9]`}>
                      {row.subLabel}
                    </td>
                    <td className={`px-2 ${cellPy} text-right font-mono-tabular border-b border-[#f1f5f9]`}>
                      {row.reported}
                    </td>
                    <td
                      className={`px-2 ${cellPy} text-right font-mono-tabular font-semibold border-b border-[#f1f5f9]`}
                      style={{ color: appearance.treatedColor }}
                    >
                      {row.treated}
                    </td>
                    {appearance.showTauxColumn && (
                      <td className={`px-2 ${cellPy} text-right font-mono-tabular text-slate-600 border-b border-[#f1f5f9]`}>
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
                      {rec.sourceUrl && (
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
                          <img
                            src={rec.photoBefore}
                            alt={`Avant ${rec.reference}`}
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
                          <img
                            src={rec.photoAfter}
                            alt={`Après ${rec.reference}`}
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

  return (
    <div className="w-full overflow-x-auto pb-8">
      <div
        className="no-print mx-auto mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"
        style={{ maxWidth: `${dims.widthPx}px` }}
      >
        <span>
          Synthèse sur mesure · {dims.label} ({dims.dimensionsMm}) ·{' '}
          {metrics.total} anomalie(s)
        </span>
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
                  isA5 ? 'text-[16px]' : 'text-[21px]'
                }`}
                style={{ color: appearance.textColor }}
              >
                {metrics.title}
              </h1>
            </div>
            <div className="text-right flex flex-col items-end gap-1 max-w-[300px] shrink-0">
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

        {metrics.total === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center border border-dashed border-slate-300 rounded-xl p-10 text-center space-y-2">
            <p className="font-display text-base font-bold text-slate-800">
              Aucune anomalie ne correspond aux critères choisis
            </p>
            <p className="text-xs text-slate-500 max-w-md">
              Élargissez la sélection des dates, Daïras, communes, groupes, EPIC ou pages réseaux sociaux dans le panneau ci-dessus.
            </p>
          </div>
        ) : (
          <>
            {/* KPIs */}
            {config.showSections.kpis && (
              <section className="space-y-2.5" aria-label="Indicateurs clés">
                <div
                  className={`grid ${
                    isA5 ? 'grid-cols-2 gap-2' : 'grid-cols-4 gap-3'
                  }`}
                >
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
                </div>

                {/* Secondary strip: Social & Photo Before/After coverage */}
                <div
                  className={`grid ${
                    isA5 ? 'grid-cols-2 gap-2' : 'grid-cols-4 gap-3'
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
                        Avant + Après
                      </div>
                      <div
                        className="font-mono-tabular text-sm font-bold"
                        style={{ color: appearance.textColor }}
                      >
                        {metrics.bothPhotosCount}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">
                      {formatFrDecimal(bothPhotosPct)}%
                    </span>
                  </div>
                </div>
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

        {/* Footer */}
        {appearance.showFooter && (
          <footer
            className="mt-auto flex justify-between items-center pt-2 border-t text-[9.5px] text-[#64748b]"
            style={{ borderColor: appearance.borderColor }}
          >
            <span>{appearance.footerLeftText}</span>
            <span className="font-mono-tabular">
              {metrics.total} anomalie(s) · {formatFrDecimal(metrics.rate)}%
              traité · Format {dims.label}
            </span>
          </footer>
        )}
      </main>
    </div>
  );
};
