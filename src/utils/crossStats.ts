import {
  ANOMALY_TYPES,
  CIRCONSCRIPTIONS,
  formatFrDecimal,
  getEpicDisplayCode,
} from '../data/anomaliesData';
import { getDefaultTaxonomyForMacro } from '../data/anomalyTaxonomy';
import {
  AnomalyRecord,
  CrossDimension,
  CrossMetric,
  ReportExportFormat,
  StatsConfigState,
} from '../types/anomaly';

export interface CrossDimensionMeta {
  id: CrossDimension;
  label: string;
  shortLabel: string;
}

export const CROSS_DIMENSIONS: CrossDimensionMeta[] = [
  {
    id: 'circonscription',
    label: 'Circonscription (Daïra)',
    shortLabel: 'Daïra',
  },
  { id: 'commune', label: 'Commune', shortLabel: 'Commune' },
  { id: 'epic', label: 'EPIC / Organisme', shortLabel: 'EPIC' },
  { id: 'domaine', label: 'Domaine', shortLabel: 'Domaine' },
  { id: 'type', label: "Type d'anomalie", shortLabel: 'Type' },
];

export const CROSS_SERIES_COLORS = [
  '#1d4ed8',
  '#0d9488',
  '#d97706',
  '#e11d48',
  '#7c3aed',
  '#0284c7',
  '#059669',
  '#64748b',
];

export interface CrossCellStats {
  reported: number;
  treated: number;
  untreated: number;
  rate: number;
}

export interface CrossAxisBucket extends CrossCellStats {
  key: string;
  label: string;
  isRtl?: boolean;
}

export interface CrossRowBucket extends CrossAxisBucket {
  cells: Record<string, CrossCellStats>;
}

export interface CrossTabResult {
  rowDimension: CrossDimension;
  colDimension: CrossDimension;
  metric: CrossMetric;
  columns: CrossAxisBucket[];
  rows: CrossRowBucket[];
  grandTotal: CrossCellStats;
  totalUniqueRows: number;
  totalUniqueCols: number;
}

export function createDefaultStatsConfig(): StatsConfigState {
  return {
    enabled: true,
    rowDimension: 'circonscription',
    colDimension: 'epic',
    metric: 'reported',
    maxRows: 10,
    maxCols: 6,
    showCrossTable: true,
    showCrossChart: true,
  };
}

const circLabelMap = new Map(CIRCONSCRIPTIONS.map((c) => [c.id, c.label]));
const typeLabelMap = new Map(ANOMALY_TYPES.map((t) => [t.id, t.labelFr]));

export function getCrossDimensionLabel(dim: CrossDimension): string {
  return CROSS_DIMENSIONS.find((d) => d.id === dim)?.label ?? dim;
}

export function extractDimensionBucket(
  record: AnomalyRecord,
  dimension: CrossDimension
): { key: string; label: string; isRtl?: boolean } {
  switch (dimension) {
    case 'circonscription':
      return {
        key: record.circonscription,
        label:
          circLabelMap.get(record.circonscription) ?? record.circonscription,
      };
    case 'commune':
      return {
        key: record.commune,
        label: record.commune,
      };
    case 'epic':
      return {
        key: record.epic,
        label: getEpicDisplayCode(record.epic),
        isRtl: record.epic === 'COMMUNES',
      };
    case 'domaine': {
      const tax = getDefaultTaxonomyForMacro(record.type);
      const domaineAr = record.domaineAr ?? tax.domaineAr;
      return {
        key: domaineAr,
        label: domaineAr,
        isRtl: true,
      };
    }
    case 'type': {
      const label = typeLabelMap.get(record.type) ?? record.type;
      return {
        key: record.type,
        label,
      };
    }
  }
}

function finalizeCell(reported: number, treated: number): CrossCellStats {
  const untreated = Math.max(0, reported - treated);
  return {
    reported,
    treated,
    untreated,
    rate: reported > 0 ? (treated / reported) * 100 : 0,
  };
}

export function getCrossMetricValue(
  cell: CrossCellStats,
  metric: CrossMetric
): number {
  switch (metric) {
    case 'reported':
      return cell.reported;
    case 'treated':
      return cell.treated;
    case 'untreated':
      return cell.untreated;
    case 'rate':
      return cell.rate;
  }
}

export function formatCrossMetricValue(
  cell: CrossCellStats,
  metric: CrossMetric
): string {
  if (cell.reported === 0) return '—';
  if (metric === 'rate') return `${formatFrDecimal(cell.rate)}%`;
  return String(getCrossMetricValue(cell, metric));
}

export function buildCrossTabReport(
  records: AnomalyRecord[],
  config: StatsConfigState
): CrossTabResult {
  const rowDim = config.rowDimension;
  const colDim = config.colDimension;

  const colTotals = new Map<
    string,
    { label: string; isRtl?: boolean; reported: number; treated: number }
  >();
  const rowTotals = new Map<
    string,
    { label: string; isRtl?: boolean; reported: number; treated: number }
  >();
  const pairMap = new Map<string, { reported: number; treated: number }>();

  let grandReported = 0;
  let grandTreated = 0;

  for (const rec of records) {
    const rBucket = extractDimensionBucket(rec, rowDim);
    const cBucket = extractDimensionBucket(rec, colDim);
    const isTreated = rec.status === 'treated' ? 1 : 0;

    grandReported += 1;
    grandTreated += isTreated;

    const rAcc = rowTotals.get(rBucket.key) ?? {
      label: rBucket.label,
      isRtl: rBucket.isRtl,
      reported: 0,
      treated: 0,
    };
    rAcc.reported += 1;
    rAcc.treated += isTreated;
    rowTotals.set(rBucket.key, rAcc);

    const cAcc = colTotals.get(cBucket.key) ?? {
      label: cBucket.label,
      isRtl: cBucket.isRtl,
      reported: 0,
      treated: 0,
    };
    cAcc.reported += 1;
    cAcc.treated += isTreated;
    colTotals.set(cBucket.key, cAcc);

    const pairKey = `${rBucket.key}|||${cBucket.key}`;
    const pAcc = pairMap.get(pairKey) ?? { reported: 0, treated: 0 };
    pAcc.reported += 1;
    pAcc.treated += isTreated;
    pairMap.set(pairKey, pAcc);
  }

  const sortedCols = Array.from(colTotals.entries())
    .map(([key, val]) => ({ key, ...val }))
    .sort((a, b) => b.reported - a.reported || a.label.localeCompare(b.label));

  const maxCols = Math.max(2, config.maxCols);
  const topCols = sortedCols.slice(0, maxCols);
  const overflowCols = sortedCols.slice(maxCols);
  const overflowColKeys = new Set(overflowCols.map((c) => c.key));

  const columns: CrossAxisBucket[] = topCols.map((c) => ({
    key: c.key,
    label: c.label,
    isRtl: c.isRtl,
    ...finalizeCell(c.reported, c.treated),
  }));

  if (overflowCols.length > 0) {
    const otherRep = overflowCols.reduce((s, c) => s + c.reported, 0);
    const otherTr = overflowCols.reduce((s, c) => s + c.treated, 0);
    columns.push({
      key: '__other__',
      label: `Autres (${overflowCols.length})`,
      ...finalizeCell(otherRep, otherTr),
    });
  }

  const sortedRows = Array.from(rowTotals.entries())
    .map(([key, val]) => ({ key, ...val }))
    .sort((a, b) => b.reported - a.reported || a.label.localeCompare(b.label));

  const maxRows = Math.max(2, config.maxRows);
  const topRows = sortedRows.slice(0, maxRows);
  const overflowRows = sortedRows.slice(maxRows);

  const buildRowCells = (rowKeys: string[]): Record<string, CrossCellStats> => {
    const cells: Record<string, CrossCellStats> = {};
    for (const col of columns) {
      let rep = 0;
      let tr = 0;
      for (const rKey of rowKeys) {
        if (col.key === '__other__') {
          for (const ocKey of overflowColKeys) {
            const pair = pairMap.get(`${rKey}|||${ocKey}`);
            if (pair) {
              rep += pair.reported;
              tr += pair.treated;
            }
          }
        } else {
          const pair = pairMap.get(`${rKey}|||${col.key}`);
          if (pair) {
            rep += pair.reported;
            tr += pair.treated;
          }
        }
      }
      cells[col.key] = finalizeCell(rep, tr);
    }
    return cells;
  };

  const rows: CrossRowBucket[] = topRows.map((r) => ({
    key: r.key,
    label: r.label,
    isRtl: r.isRtl,
    ...finalizeCell(r.reported, r.treated),
    cells: buildRowCells([r.key]),
  }));

  if (overflowRows.length > 0) {
    const otherRep = overflowRows.reduce((s, r) => s + r.reported, 0);
    const otherTr = overflowRows.reduce((s, r) => s + r.treated, 0);
    rows.push({
      key: '__other_rows__',
      label: `Autres (${overflowRows.length})`,
      ...finalizeCell(otherRep, otherTr),
      cells: buildRowCells(overflowRows.map((r) => r.key)),
    });
  }

  return {
    rowDimension: rowDim,
    colDimension: colDim,
    metric: config.metric,
    columns,
    rows,
    grandTotal: finalizeCell(grandReported, grandTreated),
    totalUniqueRows: sortedRows.length,
    totalUniqueCols: sortedCols.length,
  };
}

export function formatCrossTabCsv(crossTab: CrossTabResult): string {
  const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const metricHeaderMap: Record<CrossMetric, string> = {
    reported: 'Signalées',
    treated: 'Traitées',
    untreated: 'Non traitées',
    rate: 'Taux (%)',
  };
  const headers = [
    `${getCrossDimensionLabel(crossTab.rowDimension)} \\ ${getCrossDimensionLabel(crossTab.colDimension)} (${metricHeaderMap[crossTab.metric]})`,
    ...crossTab.columns.map((c) => c.label),
    'Total Signalées',
    'Total Traitées',
    'Total Non traitées',
    'Taux (%)',
  ];

  const lines = crossTab.rows.map((row) =>
    [
      row.label,
      ...crossTab.columns.map((col) => {
        const cell = row.cells[col.key] ?? finalizeCell(0, 0);
        return cell.reported === 0
          ? '0'
          : crossTab.metric === 'rate'
          ? `${formatFrDecimal(cell.rate)}%`
          : String(getCrossMetricValue(cell, crossTab.metric));
      }),
      String(row.reported),
      String(row.treated),
      String(row.untreated),
      `${formatFrDecimal(row.rate)}%`,
    ]
      .map(escape)
      .join(';')
  );

  const totalLine = [
    'TOTAL GÉNÉRAL',
    ...crossTab.columns.map((col) =>
      crossTab.metric === 'rate'
        ? `${formatFrDecimal(col.rate)}%`
        : String(getCrossMetricValue(col, crossTab.metric))
    ),
    String(crossTab.grandTotal.reported),
    String(crossTab.grandTotal.treated),
    String(crossTab.grandTotal.untreated),
    `${formatFrDecimal(crossTab.grandTotal.rate)}%`,
  ]
    .map(escape)
    .join(';');

  return '\uFEFF' + [headers.map(escape).join(';'), ...lines, totalLine].join('\n');
}

export function formatCrossTabJson(
  crossTab: CrossTabResult,
  title: string,
  periodSummary: string
): string {
  return JSON.stringify(
    {
      title,
      periodSummary,
      generatedAt: new Date().toISOString(),
      rowDimension: crossTab.rowDimension,
      colDimension: crossTab.colDimension,
      metric: crossTab.metric,
      grandTotal: crossTab.grandTotal,
      columns: crossTab.columns,
      rows: crossTab.rows,
    },
    null,
    2
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatCrossTabHtml(
  crossTab: CrossTabResult,
  title: string,
  periodSummary: string
): string {
  const rowLabel = getCrossDimensionLabel(crossTab.rowDimension);
  const colLabel = getCrossDimensionLabel(crossTab.colDimension);
  const maxRowTotal = Math.max(...crossTab.rows.map((r) => r.reported), 1);

  const colHeaders = crossTab.columns
    .map((c) => `<th>${escapeHtml(c.label)}</th>`)
    .join('');

  const bodyRows = crossTab.rows
    .map((row) => {
      const cellsHtml = crossTab.columns
        .map((col) => {
          const cell = row.cells[col.key] ?? finalizeCell(0, 0);
          return `<td class="num">${escapeHtml(formatCrossMetricValue(cell, crossTab.metric))}</td>`;
        })
        .join('');
      const barWidth = Math.round((row.reported / maxRowTotal) * 100);
      const treatedWidth =
        row.reported > 0 ? Math.round((row.treated / row.reported) * 100) : 0;
      return `<tr>
        <td><strong>${escapeHtml(row.label)}</strong>
          <div class="bar-track" style="width:${barWidth}%"><div class="bar-fill" style="width:${treatedWidth}%"></div></div>
        </td>
        ${cellsHtml}
        <td class="num bold">${row.reported}</td>
        <td class="num teal">${row.treated}</td>
        <td class="num">${formatFrDecimal(row.rate)}%</td>
      </tr>`;
    })
    .join('\n');

  const footerCols = crossTab.columns
    .map(
      (col) =>
        `<td class="num bold">${escapeHtml(formatCrossMetricValue(col, crossTab.metric))}</td>`
    )
    .join('');

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(title)} — Analyse croisée</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #0f172a; margin: 32px; background: #fff; }
    header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 18px; }
    .eyebrow { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #1d4ed8; }
    h1 { font-size: 20px; margin: 4px 0 0; }
    .meta { font-size: 12px; color: #475569; text-align: right; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 14px; background: #f8fafc; }
    .kpi .lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .kpi .val { font-size: 22px; font-weight: 800; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th, td { border: 1px solid #e2e8f0; padding: 7px 9px; text-align: left; }
    th { background: #f8fafc; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #475569; }
    td.num { text-align: right; font-variant-numeric: tabular-nums; }
    td.bold { font-weight: 700; }
    td.teal { color: #0f766e; font-weight: 700; }
    tfoot td { background: #f1f5f9; font-weight: 700; }
    .bar-track { height: 4px; background: #fecdd3; border-radius: 99px; margin-top: 4px; overflow: hidden; }
    .bar-fill { height: 100%; background: #0d9488; }
    footer { margin-top: 18px; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
    @media print { body { margin: 14px; } }
  </style>
</head>
<body>
  <header>
    <div>
      <div class="eyebrow">Cellule Technique de Numérisation · Wilaya d'Alger (16)</div>
      <h1>${escapeHtml(title)}</h1>
    </div>
    <div class="meta">
      <div><strong>${escapeHtml(periodSummary)}</strong></div>
      <div>Croisement : ${escapeHtml(rowLabel)} × ${escapeHtml(colLabel)}</div>
    </div>
  </header>
  <section class="kpis">
    <div class="kpi"><div class="lbl">Total signalées</div><div class="val">${crossTab.grandTotal.reported}</div></div>
    <div class="kpi"><div class="lbl">Traitées</div><div class="val" style="color:#0f766e">${crossTab.grandTotal.treated}</div></div>
    <div class="kpi"><div class="lbl">Non traitées</div><div class="val" style="color:#be123c">${crossTab.grandTotal.untreated}</div></div>
    <div class="kpi"><div class="lbl">Taux de traitement</div><div class="val" style="color:#1d4ed8">${formatFrDecimal(crossTab.grandTotal.rate)}%</div></div>
  </section>
  <table>
    <thead>
      <tr>
        <th>${escapeHtml(rowLabel)} \\ ${escapeHtml(colLabel)}</th>
        ${colHeaders}
        <th>Signalées</th>
        <th>Traitées</th>
        <th>Taux</th>
      </tr>
    </thead>
    <tbody>${bodyRows}</tbody>
    <tfoot>
      <tr>
        <td>TOTAL GÉNÉRAL</td>
        ${footerCols}
        <td class="num">${crossTab.grandTotal.reported}</td>
        <td class="num teal">${crossTab.grandTotal.treated}</td>
        <td class="num">${formatFrDecimal(crossTab.grandTotal.rate)}%</td>
      </tr>
    </tfoot>
  </table>
  <footer>
    <span>Wilaya d'Alger (16) · Rapport statistique croisé</span>
    <span>Export autonome HTML</span>
  </footer>
</body>
</html>`;
}

export function downloadCrossTabReport(
  crossTab: CrossTabResult,
  format: ReportExportFormat,
  title: string,
  periodSummary: string
): void {
  let content = '';
  let mime = 'text/plain;charset=utf-8;';
  let ext = 'txt';

  if (format === 'csv') {
    content = formatCrossTabCsv(crossTab);
    mime = 'text/csv;charset=utf-8;';
    ext = 'csv';
  } else if (format === 'html') {
    content = formatCrossTabHtml(crossTab, title, periodSummary);
    mime = 'text/html;charset=utf-8;';
    ext = 'html';
  } else {
    content = formatCrossTabJson(crossTab, title, periodSummary);
    mime = 'application/json;charset=utf-8;';
    ext = 'json';
  }

  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `rapport_statistiques_${crossTab.rowDimension}_x_${crossTab.colDimension}_alger.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
