import React, { useState } from 'react';
import { ArrowRight, ChevronDown, ChevronUp, MapPin, Plus } from 'lucide-react';
import {
  CIRCONSCRIPTIONS,
  EPICS,
  formatFrDecimal,
} from '../data/anomaliesData';
import {
  AnomalyRecord,
  CirconscriptionId,
  EpicCode,
} from '../types/anomaly';
import { WeeklyReportMetrics } from '../utils/aggregateReport';

interface EpicPerformanceViewProps {
  metrics: WeeklyReportMetrics;
  weekAnomalies: AnomalyRecord[];
  onInspectEpic: (epic: EpicCode) => void;
  onInspectCell: (circ: CirconscriptionId, epic: EpicCode) => void;
  onCreateForEpic?: (epic: EpicCode) => void;
}

export const EpicPerformanceView: React.FC<EpicPerformanceViewProps> = ({
  metrics,
  weekAnomalies,
  onInspectEpic,
  onInspectCell,
  onCreateForEpic,
}) => {
  const [expandedMissions, setExpandedMissions] = useState<
    Record<string, boolean>
  >({});

  const epicMetaMap = new Map(EPICS.map((e) => [e.code, e]));

  const toggleMissions = (code: EpicCode) => {
    setExpandedMissions((prev) => ({
      ...prev,
      [code]: !prev[code],
    }));
  };

  return (
    <div className="max-w-[1280px] mx-auto space-y-6 pb-10">
      {/* Header summary */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">
            Référentiel &amp; Suivi des EPIC et Intervenants · {metrics.weekMeta.label}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {EPICS.length} organismes compétents de la Wilaya d&apos;Alger · Missions officielles, zones d&apos;intervention et taux de clôture ({metrics.weekMeta.periodLabel}).
          </p>
        </div>
        <div className="flex items-center gap-6 text-right">
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
              Taux global
            </div>
            <div className="font-display text-2xl font-extrabold tabular-nums text-[#1d4ed8]">
              {formatFrDecimal(metrics.rate)}%
            </div>
          </div>
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-[0.04em] text-slate-500">
              Reliquat total
            </div>
            <div className="font-display text-2xl font-extrabold tabular-nums text-[#be123c]">
              {metrics.untreated}
            </div>
          </div>
        </div>
      </div>

      {/* 11 Official EPIC / Intervenant Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
        {metrics.byEpic.map((row) => {
          const meta = epicMetaMap.get(row.key)!;
          const isExpanded = Boolean(expandedMissions[row.key]);
          const hasActivity = row.reported > 0;
          const visibleCount = isExpanded ? meta.missionsFr.length : 3;
          const hasMore = meta.missionsFr.length > 3;

          return (
            <article
              key={row.key}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                {/* Code + Rate */}
                <div className="flex items-center justify-between gap-2">
                  <span
                    dir={meta.code === 'COMMUNES' ? 'rtl' : undefined}
                    className={`${
                      meta.code === 'COMMUNES'
                        ? 'font-arabic'
                        : 'font-mono-tabular'
                    } text-xs font-bold text-[#1d4ed8] bg-[#eff6ff] px-2 py-0.5 rounded`}
                  >
                    {meta.displayCode}
                  </span>
                  <span className="font-mono-tabular text-sm font-bold text-slate-900">
                    {hasActivity ? `${formatFrDecimal(row.rate)}%` : '0,0%'}
                  </span>
                </div>

                {/* Title & Full Name */}
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {meta.label}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed mt-0.5">
                    {meta.fullName}
                  </p>
                </div>

                {/* Progress + Counts */}
                <div className="space-y-2">
                  <div
                    className={`w-full h-1.5 rounded-full overflow-hidden ${
                      hasActivity ? 'bg-rose-100' : 'bg-slate-100'
                    }`}
                  >
                    <div
                      className="h-full bg-[#0d9488] rounded-full transition-all duration-300"
                      style={{
                        width: `${hasActivity ? Math.min(100, row.rate) : 0}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="text-slate-600">
                      Signalé :{' '}
                      <strong className="text-slate-900">{row.reported}</strong>
                    </span>
                    <span className="text-[#0f766e] font-medium">
                      Traité : <strong>{row.treated}</strong>
                    </span>
                    <span className="text-[#be123c] font-medium">
                      Reliquat : <strong>{row.untreated}</strong>
                    </span>
                  </div>
                </div>

                {/* Scope / Zone d'intervention */}
                <div className="pt-3 border-t border-slate-100 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-slate-400" />
                      Périmètre d&apos;intervention
                    </span>
                    <span dir="rtl" className="font-arabic text-slate-400">
                      مجال التدخل
                    </span>
                  </div>
                  <p className="text-xs text-slate-700 leading-snug">
                    {meta.scopeFr}
                  </p>
                  <p
                    dir="rtl"
                    className="font-arabic text-[11px] text-slate-500 leading-snug"
                  >
                    {meta.scopeAr}
                  </p>
                </div>

                {/* Missions FR + AR */}
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="flex items-center justify-between text-[10.5px] font-semibold uppercase tracking-[0.04em] text-slate-500">
                    <span>Missions ({meta.missionsFr.length})</span>
                    <span dir="rtl" className="font-arabic text-slate-400">
                      المهام
                    </span>
                  </div>

                  <ul className="space-y-1.5">
                    {meta.missionsFr
                      .slice(0, visibleCount)
                      .map((missionFr, idx) => (
                        <li
                          key={idx}
                          className="text-[11.5px] leading-snug bg-slate-50/80 border border-slate-100 rounded-md px-2.5 py-1.5 space-y-0.5"
                        >
                          <div className="text-slate-800">{missionFr}</div>
                          {meta.missionsAr[idx] && (
                            <div
                              dir="rtl"
                              className="font-arabic text-[11px] text-slate-500"
                            >
                              {meta.missionsAr[idx]}
                            </div>
                          )}
                        </li>
                      ))}
                  </ul>

                  {hasMore && (
                    <button
                      type="button"
                      onClick={() => toggleMissions(row.key)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1d4ed8] hover:text-blue-800 cursor-pointer"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="w-3.5 h-3.5" />
                          Réduire la liste
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-3.5 h-3.5" />
                          Afficher les {meta.missionsFr.length - 3} autres missions
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              {/* Card Actions */}
              <div className="pt-2 flex items-center gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => onInspectEpic(row.key)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  Consulter ({row.reported})
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                {onCreateForEpic && (
                  <button
                    type="button"
                    onClick={() => onCreateForEpic(row.key)}
                    title={`Signaler une anomalie pour ${meta.displayCode}`}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-[#1d4ed8] bg-[#eff6ff] hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Signaler
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      {/* Cross Matrix: Circonscription x EPIC */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900">
              Matrice croisée Circonscription × EPIC ({EPICS.length} intervenants)
            </h3>
            <p className="text-xs text-slate-500">
              Format affiché : Traité / Signalé (cliquez sur une cellule pour filtrer le registre).
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500">
            <span>Vert : 100% clôturé</span>
            <span aria-hidden="true">·</span>
            <span>Rouge : Reliquat en attente</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="py-3 px-4 text-left font-semibold uppercase tracking-[0.04em] text-[11px] whitespace-nowrap">
                  Circonscription
                </th>
                {EPICS.map((ep) => (
                  <th
                    key={ep.code}
                    dir={ep.code === 'COMMUNES' ? 'rtl' : undefined}
                    className={`${
                      ep.code === 'COMMUNES' ? 'font-arabic' : 'font-mono-tabular'
                    } py-3 px-3 text-right font-bold text-[11px] text-slate-700 whitespace-nowrap`}
                  >
                    {ep.displayCode}
                  </th>
                ))}
                <th className="py-3 px-4 text-right font-semibold uppercase tracking-[0.04em] text-[11px] bg-slate-100 text-slate-800 whitespace-nowrap">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {CIRCONSCRIPTIONS.map((circ) => {
                const circRecords = weekAnomalies.filter(
                  (a) => a.circonscription === circ.id
                );
                const circTreated = circRecords.filter(
                  (a) => a.status === 'treated'
                ).length;

                return (
                  <tr key={circ.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {circ.label}
                    </td>
                    {EPICS.map((ep) => {
                      const cell = circRecords.filter(
                        (a) => a.epic === ep.code
                      );
                      const cellTreated = cell.filter(
                        (a) => a.status === 'treated'
                      ).length;
                      const cellUntreated = cell.length - cellTreated;

                      return (
                        <td
                          key={ep.code}
                          className="py-2 px-3 text-right whitespace-nowrap"
                        >
                          {cell.length === 0 ? (
                            <span className="font-mono-tabular text-slate-300">
                              —
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onInspectCell(circ.id, ep.code)}
                              className="inline-flex flex-col items-end px-2 py-1 rounded hover:bg-blue-50 transition-colors cursor-pointer"
                            >
                              <span className="font-mono-tabular font-semibold text-slate-900">
                                {cellTreated} / {cell.length}
                              </span>
                              <span
                                className={`font-mono-tabular text-[10px] ${
                                  cellUntreated > 0
                                    ? 'text-[#be123c]'
                                    : 'text-[#0f766e]'
                                }`}
                              >
                                {cellUntreated > 0
                                  ? `${cellUntreated} restant${cellUntreated > 1 ? 's' : ''}`
                                  : 'Complet'}
                              </span>
                            </button>
                          )}
                        </td>
                      );
                    })}
                    <td className="py-3 px-4 text-right font-mono-tabular font-bold text-slate-900 bg-slate-50 whitespace-nowrap">
                      {circTreated} / {circRecords.length}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
