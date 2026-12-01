import React, { useState } from 'react';
import { formatFrDecimal } from '../../data/anomaliesData';
import {
  CROSS_SERIES_COLORS,
  CrossTabResult,
  formatCrossMetricValue,
  getCrossDimensionLabel,
  getCrossMetricValue,
} from '../../utils/crossStats';

interface CrossStatsChartProps {
  crossTab: CrossTabResult;
}

export const CrossStatsChart: React.FC<CrossStatsChartProps> = ({
  crossTab,
}) => {
  const [hoveredRowKey, setHoveredRowKey] = useState<string | null>(null);

  const displayRows = crossTab.rows.slice(0, 12);
  const isRateMode = crossTab.metric === 'rate';

  const rowTotalsForMetric = displayRows.map((row) => {
    if (isRateMode) return row.rate;
    return crossTab.columns.reduce((sum, col) => {
      const cell = row.cells[col.key];
      return sum + (cell ? getCrossMetricValue(cell, crossTab.metric) : 0);
    }, 0);
  });

  const maxVal = isRateMode
    ? 100
    : Math.max(...rowTotalsForMetric, 1);
  const axisMax = isRateMode
    ? 100
    : Math.max(8, Math.ceil((maxVal * 1.12) / 4) * 4);

  const labelColWidth = 164;
  const rightPadding = 44;
  const totalWidth = 710;
  const plotWidth = totalWidth - labelColWidth - rightPadding;
  const scale = plotWidth / axisMax;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(axisMax * f));

  const rowStep = 24;
  const svgHeight = Math.max(120, 32 + displayRows.length * rowStep);
  const gridBottom = svgHeight - 20;
  const hoveredRow = hoveredRowKey
    ? displayRows.find((r) => r.key === hoveredRowKey) ?? null
    : null;

  return (
    <div className="space-y-2.5">
      {/* Series Legend */}
      {!isRateMode && (
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[10px] text-slate-600">
          <span className="font-semibold text-slate-700">
            {getCrossDimensionLabel(crossTab.colDimension)} :
          </span>
          {crossTab.columns.map((col, idx) => (
            <span
              key={col.key}
              className="inline-flex items-center gap-1.5"
              dir={col.isRtl ? 'rtl' : undefined}
            >
              <span
                className="w-2.5 h-2.5 rounded-[2px] shrink-0"
                style={{
                  backgroundColor:
                    CROSS_SERIES_COLORS[idx % CROSS_SERIES_COLORS.length],
                }}
              />
              <span className={col.isRtl ? 'font-arabic' : ''}>{col.label}</span>
            </span>
          ))}
        </div>
      )}

      <div className="relative w-full">
        <svg
          viewBox={`0 0 ${totalWidth} ${svgHeight}`}
          style={{ height: `${svgHeight}px` }}
          className="w-full overflow-visible select-none"
          role="img"
          aria-label={`Graphique croisé ${getCrossDimensionLabel(crossTab.rowDimension)} par ${getCrossDimensionLabel(crossTab.colDimension)}`}
        >
          {ticks.map((tick, idx) => {
            const x = labelColWidth + tick * scale;
            return (
              <g key={tick}>
                <line
                  x1={x}
                  y1={6}
                  x2={x}
                  y2={gridBottom}
                  stroke={idx === 0 ? 'var(--color-line)' : 'var(--color-canvas-soft)'}
                  strokeWidth={1}
                  strokeDasharray={idx === 0 ? undefined : '2,2'}
                />
                <text
                  x={x}
                  y={svgHeight - 6}
                  textAnchor="middle"
                  fontSize={8.5}
                  fill="var(--color-muted)"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {isRateMode ? `${tick}%` : tick}
                </text>
              </g>
            );
          })}

          {displayRows.map((row, rowIdx) => {
            const yRect = 10 + rowIdx * rowStep;
            const yText = 21 + rowIdx * rowStep;
            const isDimmed = hoveredRowKey && hoveredRowKey !== row.key;
            const totalMetricVal = rowTotalsForMetric[rowIdx];

            let cursorX = labelColWidth;
            const truncatedLabel =
              row.label.length > 25
                ? `${row.label.slice(0, 24)}…`
                : row.label;

            return (
              <g
                key={row.key}
                className="transition-opacity duration-150"
                style={{ opacity: isDimmed ? 0.45 : 1 }}
                onMouseEnter={() => setHoveredRowKey(row.key)}
                onMouseLeave={() => setHoveredRowKey(null)}
              >
                <rect
                  x={0}
                  y={yRect - 3}
                  width={totalWidth}
                  height={20}
                  fill="transparent"
                />
                <text
                  x={labelColWidth - 8}
                  y={yText}
                  textAnchor="end"
                  fontSize={9.5}
                  fontWeight={600}
                  fill="var(--color-ink)"
                  fontFamily={
                    row.isRtl
                      ? 'Cairo, sans-serif'
                      : 'Public Sans, sans-serif'
                  }
                >
                  {truncatedLabel}
                </text>

                {isRateMode ? (
                  <>
                    <rect
                      x={labelColWidth}
                      y={yRect}
                      width={plotWidth}
                      height={14}
                      rx={3}
                      fill="var(--color-canvas-soft)"
                    />
                    <rect
                      x={labelColWidth}
                      y={yRect}
                      width={Math.max(0, row.rate * scale)}
                      height={14}
                      rx={3}
                      fill={
                        row.rate >= 70
                          ? 'var(--color-emerald)'
                          : row.rate >= 40
                          ? 'var(--color-primary-bright)'
                          : 'var(--color-ruby)'
                      }
                    />
                    <text
                      x={labelColWidth + Math.max(0, row.rate * scale) + 6}
                      y={yText}
                      fontSize={9}
                      fontWeight={700}
                      fill="var(--color-ink)"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {formatFrDecimal(row.rate)}%
                    </text>
                  </>
                ) : (
                  <>
                    {crossTab.columns.map((col, colIdx) => {
                      const cell = row.cells[col.key];
                      const val = cell
                        ? getCrossMetricValue(cell, crossTab.metric)
                        : 0;
                      const w = Math.max(0, val * scale);
                      const segX = cursorX;
                      cursorX += w;
                      if (w <= 0) return null;
                      return (
                        <rect
                          key={col.key}
                          x={segX}
                          y={yRect}
                          width={Math.max(1, w - 0.8)}
                          height={14}
                          rx={1.5}
                          fill={
                            CROSS_SERIES_COLORS[
                              colIdx % CROSS_SERIES_COLORS.length
                            ]
                          }
                        />
                      );
                    })}
                    <text
                      x={cursorX + 6}
                      y={yText}
                      fontSize={9.5}
                      fontWeight={700}
                      fill="var(--color-ink)"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {totalMetricVal}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>

        {hoveredRow && (
          <div className="no-print pointer-events-none mt-1.5 rounded-lg bg-slate-900 text-white px-3 py-1.5 text-[10.5px] flex flex-wrap items-center gap-x-3 gap-y-1 shadow-sm">
            <span className="font-bold">{hoveredRow.label} :</span>
            {crossTab.columns.map((col) => {
              const cell = hoveredRow.cells[col.key];
              if (!cell || cell.reported === 0) return null;
              return (
                <span key={col.key} className="font-mono-tabular">
                  {col.label}:{' '}
                  <strong>
                    {formatCrossMetricValue(cell, crossTab.metric)}
                  </strong>
                </span>
              );
            })}
            <span className="font-mono-tabular text-teal-300">
              Total: {hoveredRow.reported} ({formatFrDecimal(hoveredRow.rate)}% traité)
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
