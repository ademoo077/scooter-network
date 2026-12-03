import React, { useState } from 'react';
import { formatFrDecimal } from '../../data/anomaliesData';
import {
  AnomalyTypeId,
  BreakdownRow,
  CircEpicChartType,
  CirconscriptionId,
  EpicCode,
  TypeChartType,
} from '../../types/anomaly';

interface SharedColors {
  treatedColor?: string;
  untreatedColor?: string;
  accentColor?: string;
}

function renderHorizontalBars<T extends string>(
  rows: BreakdownRow<T>[],
  mode: 'stacked' | 'grouped' | 'rate',
  colors: { treated: string; untreated: string; accent: string },
  selectedKey: T | null | undefined,
  hovered: T | null,
  setHovered: (k: T | null) => void,
  onSelect: ((k: T) => void) | undefined,
  ariaLabel: string,
  useTypeColor = false
) {
  const isRate = mode === 'rate';
  const maxVal = isRate
    ? 100
    : mode === 'grouped'
    ? Math.max(...rows.map((r) => Math.max(r.treated, r.untreated)), 1)
    : Math.max(...rows.map((r) => r.reported), 1);
  const axisMax = isRate ? 100 : Math.max(12, Math.ceil((maxVal + 3) / 12) * 12);
  const x0 = 86;
  const plotWidth = 174;
  const scale = plotWidth / axisMax;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(axisMax * f));

  const rowStep = mode === 'grouped' ? 30 : 25;
  const svgHeight = Math.max(150, 26 + rows.length * rowStep);
  const gridBottom = svgHeight - 20;
  const tickLabelY = svgHeight - 7;
  const hoveredRow = hovered ? rows.find((r) => r.key === hovered) : null;

  return (
    <div className="relative w-full">
      <svg
        viewBox={`0 0 280 ${svgHeight}`}
        style={{ height: `${Math.max(148, svgHeight - 2)}px` }}
        className="w-full overflow-visible select-none"
        role="img"
        aria-label={ariaLabel}
      >
        {ticks.map((tick, idx) => {
          const x = x0 + tick * scale;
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
                y={tickLabelY}
                textAnchor="middle"
                fontSize={8}
                fill="var(--color-muted)"
                fontFamily="JetBrains Mono, monospace"
              >
                {isRate ? `${tick}%` : tick}
              </text>
            </g>
          );
        })}

        {rows.map((row, idx) => {
          const yRect = 10 + idx * rowStep;
          const yText = yRect + (mode === 'grouped' ? 13 : 11);
          const isDimmed =
            (hovered && hovered !== row.key) ||
            (selectedKey && selectedKey !== row.key);
          const rawLabel = row.shortLabel ?? row.label;
          const displayLabel =
            rawLabel.length > 15 ? `${rawLabel.slice(0, 14)}…` : rawLabel;

          if (isRate) {
            const wRate = Math.max(0, Math.min(100, row.rate) * scale);
            return (
              <g
                key={row.key}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: isDimmed ? 0.45 : 1 }}
                onMouseEnter={() => setHovered(row.key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect?.(row.key)}
              >
                <rect x={0} y={yRect - 3} width={280} height={22} fill="transparent" />
                <text
                  x={80}
                  y={yText}
                  textAnchor="end"
                  fontSize={8.5}
                  fontWeight={600}
                  fontFamily="Cairo, Public Sans, sans-serif"
                  fill="var(--color-muted)"
                >
                  {displayLabel}
                </text>
                <rect
                  x={x0}
                  y={yRect}
                  width={plotWidth}
                  height={14}
                  rx={3}
                  fill="var(--color-canvas-soft)"
                />
                {wRate > 0 && (
                  <rect
                    x={x0}
                    y={yRect}
                    width={wRate}
                    height={14}
                    rx={3}
                    fill={useTypeColor && row.color ? row.color : colors.accent}
                  />
                )}
                <text
                  x={x0 + plotWidth + 4}
                  y={yText}
                  fontSize={8.5}
                  fontWeight={700}
                  fill="var(--color-ink)"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {Math.round(row.rate)}%
                </text>
              </g>
            );
          }

          if (mode === 'grouped') {
            const wTreated = Math.max(0, row.treated * scale);
            const wUntreated = Math.max(0, row.untreated * scale);
            const labelEnd = Math.max(wTreated, wUntreated);
            return (
              <g
                key={row.key}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: isDimmed ? 0.45 : 1 }}
                onMouseEnter={() => setHovered(row.key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect?.(row.key)}
              >
                <rect x={0} y={yRect - 3} width={280} height={26} fill="transparent" />
                <text
                  x={80}
                  y={yText}
                  textAnchor="end"
                  fontSize={8.5}
                  fontWeight={600}
                  fontFamily="Cairo, Public Sans, sans-serif"
                  fill="var(--color-muted)"
                >
                  {displayLabel}
                </text>
                {wTreated > 0 && (
                  <rect
                    x={x0}
                    y={yRect}
                    width={wTreated}
                    height={8}
                    rx={2}
                    fill={colors.treated}
                  />
                )}
                {wUntreated > 0 && (
                  <rect
                    x={x0}
                    y={yRect + 10}
                    width={wUntreated}
                    height={8}
                    rx={2}
                    fill={colors.untreated}
                  />
                )}
                <text
                  x={x0 + labelEnd + 4}
                  y={yText}
                  fontSize={8.5}
                  fontWeight={700}
                  fill="var(--color-ink)"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {row.treated}/{row.reported}
                </text>
              </g>
            );
          }

          const wTreated = Math.max(0, row.treated * scale);
          const wUntreated = Math.max(0, row.untreated * scale);
          const gap = row.treated > 0 && row.untreated > 0 ? 1 : 0;
          const totalEndX = x0 + wTreated + gap + wUntreated + 4.5;

          return (
            <g
              key={row.key}
              className="cursor-pointer transition-opacity duration-150"
              style={{ opacity: isDimmed ? 0.45 : 1 }}
              onMouseEnter={() => setHovered(row.key)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelect?.(row.key)}
            >
              <rect x={0} y={yRect - 4} width={280} height={23} fill="transparent" />
              <text
                x={80}
                y={yText}
                textAnchor="end"
                fontSize={8.8}
                fontWeight={600}
                fontFamily="Cairo, Public Sans, sans-serif"
                fill="var(--color-muted)"
              >
                {displayLabel}
              </text>
              {useTypeColor && row.color ? (
                <rect
                  x={x0}
                  y={yRect}
                  width={Math.max(2, row.reported * scale)}
                  height={14}
                  rx={2}
                  fill={row.color}
                />
              ) : (
                <>
                  {wTreated > 0 && (
                    <rect
                      x={x0}
                      y={yRect}
                      width={wTreated}
                      height={14}
                      rx={2}
                      fill={colors.treated}
                    />
                  )}
                  {wUntreated > 0 && (
                    <rect
                      x={x0 + wTreated + gap}
                      y={yRect}
                      width={wUntreated}
                      height={14}
                      rx={2}
                      fill={colors.untreated}
                    />
                  )}
                </>
              )}
              <text
                x={totalEndX}
                y={yText}
                fontSize={9}
                fontWeight={700}
                fill="var(--color-ink)"
                fontFamily="JetBrains Mono, monospace"
              >
                {row.reported}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredRow && (
        <div className="no-print pointer-events-none absolute -top-7 right-0 bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-sm font-mono-tabular whitespace-nowrap z-10">
          {hoveredRow.label} : {hoveredRow.treated} traités · {hoveredRow.untreated} non traités ({formatFrDecimal(hoveredRow.rate)}%)
        </div>
      )}
    </div>
  );
}

function renderVerticalBars<T extends string>(
  rows: BreakdownRow<T>[],
  mode: 'stacked' | 'grouped' | 'rate',
  colors: { treated: string; untreated: string; accent: string },
  selectedKey: T | null | undefined,
  hovered: T | null,
  setHovered: (k: T | null) => void,
  onSelect: ((k: T) => void) | undefined,
  ariaLabel: string,
  useTypeColor = false
) {
  const isRate = mode === 'rate';
  const maxVal = isRate
    ? 100
    : mode === 'grouped'
    ? Math.max(...rows.map((r) => Math.max(r.treated, r.untreated)), 1)
    : Math.max(...rows.map((r) => r.reported), 1);
  const axisMax = isRate ? 100 : Math.max(20, Math.ceil(maxVal / 10) * 10);
  const baselineY = 128;
  const plotHeight = 104;
  const scale = plotHeight / axisMax;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(axisMax * f));

  const visibleRows = rows.slice(0, 10);
  const hoveredRow = hovered ? visibleRows.find((r) => r.key === hovered) : null;

  return (
    <div className="relative w-full">
      <svg
        viewBox="0 0 280 156"
        className="w-full h-[154px] overflow-visible select-none"
        role="img"
        aria-label={ariaLabel}
      >
        {ticks.map((tick, idx) => {
          const y = baselineY - tick * scale;
          return (
            <g key={tick}>
              <line
                x1={28}
                y1={y}
                x2={272}
                y2={y}
                stroke={idx === 0 ? 'var(--color-line)' : 'var(--color-canvas-soft)'}
                strokeWidth={1}
                strokeDasharray={idx === 0 ? undefined : '2,2'}
              />
              <text
                x={24}
                y={y + 3}
                textAnchor="end"
                fontSize={8}
                fill="var(--color-muted)"
                fontFamily="JetBrains Mono, monospace"
              >
                {isRate ? `${tick}%` : tick}
              </text>
            </g>
          );
        })}

        {visibleRows.map((row, idx) => {
          const useDynamic = visibleRows.length > 5;
          const xStart = 32;
          const slotWidth = useDynamic ? (272 - xStart) / visibleRows.length : 46;
          const barWidth = useDynamic
            ? Math.max(10, Math.min(24, slotWidth * 0.6))
            : 26;
          const x = useDynamic
            ? xStart + idx * slotWidth + (slotWidth - barWidth) / 2
            : 42 + idx * 46;
          const centerX = x + barWidth / 2;
          const isDimmed =
            (hovered && hovered !== row.key) ||
            (selectedKey && selectedKey !== row.key);
          const rawLabel = row.shortLabel ?? row.label;
          const xLabel =
            rawLabel.length > 9 ? `${rawLabel.slice(0, 8)}…` : rawLabel;

          if (isRate) {
            const hRate = Math.max(0, Math.min(100, row.rate) * scale);
            const yTop = baselineY - hRate;
            return (
              <g
                key={row.key}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: isDimmed ? 0.45 : 1 }}
                onMouseEnter={() => setHovered(row.key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect?.(row.key)}
              >
                <rect x={x - 3} y={10} width={barWidth + 6} height={140} fill="transparent" />
                <rect
                  x={x}
                  y={baselineY - plotHeight}
                  width={barWidth}
                  height={plotHeight}
                  rx={2}
                  fill="var(--color-canvas)"
                />
                {hRate > 0 && (
                  <rect
                    x={x}
                    y={yTop}
                    width={barWidth}
                    height={hRate}
                    rx={2}
                    fill={useTypeColor && row.color ? row.color : colors.accent}
                  />
                )}
                <text
                  x={centerX}
                  y={Math.max(12, yTop - 4)}
                  textAnchor="middle"
                  fontSize={8}
                  fontWeight={700}
                  fill="var(--color-ink)"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {Math.round(row.rate)}%
                </text>
                <text
                  x={centerX}
                  y={143}
                  textAnchor="middle"
                  fontSize={visibleRows.length > 6 ? 6.5 : 7.5}
                  fontWeight={700}
                  fill="var(--color-muted)"
                >
                  {xLabel}
                </text>
              </g>
            );
          }

          if (mode === 'grouped') {
            const subW = Math.max(4, (barWidth - 2) / 2);
            const hTreated = Math.max(0, row.treated * scale);
            const hUntreated = Math.max(0, row.untreated * scale);
            const topY = Math.min(baselineY - hTreated, baselineY - hUntreated);
            return (
              <g
                key={row.key}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: isDimmed ? 0.45 : 1 }}
                onMouseEnter={() => setHovered(row.key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect?.(row.key)}
              >
                <rect x={x - 3} y={10} width={barWidth + 6} height={140} fill="transparent" />
                {hTreated > 0 && (
                  <rect
                    x={x}
                    y={baselineY - hTreated}
                    width={subW}
                    height={hTreated}
                    rx={1.5}
                    fill={colors.treated}
                  />
                )}
                {hUntreated > 0 && (
                  <rect
                    x={x + subW + 2}
                    y={baselineY - hUntreated}
                    width={subW}
                    height={hUntreated}
                    rx={1.5}
                    fill={colors.untreated}
                  />
                )}
                <text
                  x={centerX}
                  y={Math.max(12, topY - 4)}
                  textAnchor="middle"
                  fontSize={8}
                  fontWeight={700}
                  fill="var(--color-ink)"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {row.reported}
                </text>
                <text
                  x={centerX}
                  y={143}
                  textAnchor="middle"
                  fontSize={visibleRows.length > 6 ? 6.5 : 7.5}
                  fontWeight={700}
                  fill="var(--color-muted)"
                >
                  {xLabel}
                </text>
              </g>
            );
          }

          const hTreated = Math.max(0, row.treated * scale);
          const hUntreated = Math.max(0, row.untreated * scale);
          const gap = row.treated > 0 && row.untreated > 0 ? 1 : 0;
          const yTreated = baselineY - hTreated;
          const yUntreated = yTreated - gap - hUntreated;
          const topY = useTypeColor
            ? baselineY - row.reported * scale
            : row.untreated > 0
            ? yUntreated
            : yTreated;

          return (
            <g
              key={row.key}
              className="cursor-pointer transition-opacity duration-150"
              style={{ opacity: isDimmed ? 0.45 : 1 }}
              onMouseEnter={() => setHovered(row.key)}
              onMouseLeave={() => setHovered(null)}
              onClick={() => onSelect?.(row.key)}
            >
              <rect x={x - 4} y={12} width={barWidth + 8} height={138} fill="transparent" />
              {useTypeColor && row.color ? (
                <rect
                  x={x}
                  y={baselineY - row.reported * scale}
                  width={barWidth}
                  height={Math.max(0, row.reported * scale)}
                  rx={2}
                  fill={row.color}
                />
              ) : (
                <>
                  {hTreated > 0 && (
                    <rect
                      x={x}
                      y={yTreated}
                      width={barWidth}
                      height={hTreated}
                      rx={2}
                      fill={colors.treated}
                    />
                  )}
                  {hUntreated > 0 && (
                    <rect
                      x={x}
                      y={yUntreated}
                      width={barWidth}
                      height={hUntreated}
                      rx={2}
                      fill={colors.untreated}
                    />
                  )}
                </>
              )}
              <text
                x={centerX}
                y={Math.max(12, topY - 5)}
                textAnchor="middle"
                fontSize={8.5}
                fontWeight={700}
                fill="var(--color-ink)"
                fontFamily="JetBrains Mono, monospace"
              >
                {row.reported}
              </text>
              <text
                x={centerX}
                y={143}
                textAnchor="middle"
                fontSize={visibleRows.length > 6 ? 6.5 : 7.5}
                fontWeight={700}
                fill="var(--color-muted)"
              >
                {xLabel}
              </text>
            </g>
          );
        })}
      </svg>

      {hoveredRow && (
        <div className="no-print pointer-events-none absolute -top-7 right-0 bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-sm font-mono-tabular whitespace-nowrap z-10">
          {hoveredRow.label} : {hoveredRow.treated} traités · {hoveredRow.untreated} non traités ({formatFrDecimal(hoveredRow.rate)}%)
        </div>
      )}
    </div>
  );
}

interface HorizontalStackedChartProps extends SharedColors {
  rows: BreakdownRow<CirconscriptionId>[];
  selectedKey?: CirconscriptionId | null;
  chartType?: CircEpicChartType;
  onSelect?: (id: CirconscriptionId) => void;
}

export const HorizontalStackedChart: React.FC<HorizontalStackedChartProps> = ({
  rows,
  selectedKey,
  chartType = 'horizontal_bar',
  treatedColor = 'var(--color-emerald)',
  untreatedColor = 'var(--color-ruby)',
  accentColor = 'var(--color-primary-bright)',
  onSelect,
}) => {
  const [hovered, setHovered] = useState<CirconscriptionId | null>(null);
  const colors = {
    treated: treatedColor,
    untreated: untreatedColor,
    accent: accentColor,
  };

  if (chartType === 'vertical_bar') {
    return renderVerticalBars(
      rows,
      'stacked',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      'Graphe vertical par Circonscription Administrative'
    );
  }
  if (chartType === 'grouped_bar') {
    return renderHorizontalBars(
      rows,
      'grouped',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      'Graphe groupé par Circonscription Administrative'
    );
  }
  if (chartType === 'rate_bar') {
    return renderHorizontalBars(
      rows,
      'rate',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      'Taux de traitement par Circonscription Administrative'
    );
  }

  return renderHorizontalBars(
    rows,
    'stacked',
    colors,
    selectedKey,
    hovered,
    setHovered,
    onSelect,
    'Graphe par Circonscription Administrative'
  );
};

interface AnomalyDonutChartProps<T extends string = AnomalyTypeId>
  extends SharedColors {
  rows: BreakdownRow<T>[];
  total: number;
  selectedKey?: T | null;
  chartType?: TypeChartType;
  onSelect?: (id: T) => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describePieSector(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const clampedEnd = Math.min(endAngle, startAngle + 359.95);
  const start = polarToCartesian(cx, cy, r, clampedEnd);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = clampedEnd - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    cx,
    cy,
    'L',
    start.x.toFixed(2),
    start.y.toFixed(2),
    'A',
    r,
    r,
    0,
    largeArcFlag,
    0,
    end.x.toFixed(2),
    end.y.toFixed(2),
    'Z',
  ].join(' ');
}

export function AnomalyDonutChart<T extends string = AnomalyTypeId>({
  rows,
  total,
  selectedKey,
  chartType = 'donut',
  treatedColor = 'var(--color-emerald)',
  untreatedColor = 'var(--color-ruby)',
  accentColor = 'var(--color-primary-bright)',
  onSelect,
}: AnomalyDonutChartProps<T>) {
  const [hovered, setHovered] = useState<T | null>(null);
  const colors = {
    treated: treatedColor,
    untreated: untreatedColor,
    accent: accentColor,
  };

  if (chartType === 'horizontal_bar') {
    return renderHorizontalBars(
      rows,
      'stacked',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      "Graphe en barres horizontales par type d'anomalie",
      true
    );
  }

  if (chartType === 'vertical_bar') {
    return renderVerticalBars(
      rows,
      'stacked',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      "Graphe en colonnes par type d'anomalie",
      true
    );
  }

  if (chartType === 'rate_bar') {
    return renderHorizontalBars(
      rows,
      'rate',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      "Taux de résolution par type d'anomalie",
      true
    );
  }

  const r = 44;
  const circumference = 2 * Math.PI * r;
  let cumulativeOffset = 0;
  let cumulativeAngle = 0;

  const slices = rows.map((row) => {
    const ratio = total > 0 ? row.reported / total : 0;
    const length = ratio * circumference;
    const offset = -cumulativeOffset;
    cumulativeOffset += length;
    const startAngle = cumulativeAngle;
    const sweepAngle = ratio * 360;
    cumulativeAngle += sweepAngle;
    return {
      ...row,
      length,
      offset,
      startAngle,
      endAngle: startAngle + sweepAngle,
    };
  });

  const activeSlice =
    (hovered && slices.find((s) => s.key === hovered)) ||
    (selectedKey && slices.find((s) => s.key === selectedKey)) ||
    null;

  return (
    <div className="relative w-full">
      <svg
        viewBox="0 0 280 152"
        className="w-full h-[150px] overflow-visible select-none"
        role="img"
        aria-label="Graphe par type d'anomalie"
      >
        {chartType === 'pie' ? (
          <g>
            {total === 0 ? (
              <circle cx={60} cy={76} r={50} fill="var(--color-canvas-soft)" />
            ) : (
              slices
                .filter((s) => s.reported > 0)
                .map((slice) => {
                  const isDimmed =
                    (hovered && hovered !== slice.key) ||
                    (selectedKey && selectedKey !== slice.key);
                  return (
                    <path
                      key={slice.key}
                      d={describePieSector(
                        60,
                        76,
                        hovered === slice.key ? 53 : 50,
                        slice.startAngle,
                        slice.endAngle
                      )}
                      fill={slice.color ?? 'var(--color-muted)'}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      className="cursor-pointer transition-all duration-150"
                      style={{ opacity: isDimmed ? 0.35 : 1 }}
                      onMouseEnter={() => setHovered(slice.key)}
                      onMouseLeave={() => setHovered(null)}
                      onClick={() => onSelect?.(slice.key)}
                    />
                  );
                })
            )}
          </g>
        ) : (
          <>
            <g transform="translate(60, 76) rotate(-90)">
              <circle
                r={r}
                cx={0}
                cy={0}
                fill="none"
                stroke="var(--color-canvas-soft)"
                strokeWidth={18}
              />
              {slices.map((slice) => {
                const isDimmed =
                  (hovered && hovered !== slice.key) ||
                  (selectedKey && selectedKey !== slice.key);
                return (
                  <circle
                    key={slice.key}
                    r={r}
                    cx={0}
                    cy={0}
                    fill="none"
                    stroke={slice.color ?? 'var(--color-muted)'}
                    strokeWidth={hovered === slice.key ? 20 : 18}
                    strokeDasharray={`${slice.length.toFixed(2)} ${circumference.toFixed(2)}`}
                    strokeDashoffset={slice.offset.toFixed(2)}
                    className="cursor-pointer transition-all duration-150"
                    style={{ opacity: isDimmed ? 0.35 : 1 }}
                    onMouseEnter={() => setHovered(slice.key)}
                    onMouseLeave={() => setHovered(null)}
                    onClick={() => onSelect?.(slice.key)}
                  />
                );
              })}
            </g>

            {/* Center Total or Active Slice Value */}
            <text
              x={60}
              y={73}
              textAnchor="middle"
              fontFamily="Plus Jakarta Sans, sans-serif"
              fontSize={18}
              fontWeight={800}
              fill="var(--color-ink)"
            >
              {activeSlice ? activeSlice.reported : total}
            </text>
            <text
              x={60}
              y={86}
              textAnchor="middle"
              fontSize={8.5}
              fontWeight={600}
              fill="var(--color-muted)"
            >
              {activeSlice ? `${formatFrDecimal(activeSlice.share)}%` : 'TOTAL'}
            </text>
          </>
        )}

        {/* RTL Arabic Legend */}
        <g transform="translate(122, 26)">
          {slices.slice(0, 6).map((slice, idx) => {
            const y = idx * 22;
            const isDimmed =
              (hovered && hovered !== slice.key) ||
              (selectedKey && selectedKey !== slice.key);
            const rawSliceLabel = slice.shortLabel ?? slice.label;
            const sliceLabel =
              rawSliceLabel.length > 16
                ? `${rawSliceLabel.slice(0, 15)}…`
                : rawSliceLabel;
            return (
              <g
                key={slice.key}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: isDimmed ? 0.45 : 1 }}
                onMouseEnter={() => setHovered(slice.key)}
                onMouseLeave={() => setHovered(null)}
                onClick={() => onSelect?.(slice.key)}
              >
                <rect x={-4} y={y - 4} width={162} height={18} fill="transparent" />
                <text
                  x={0}
                  y={y + 8}
                  fontSize={9}
                  fontFamily="JetBrains Mono, monospace"
                  fontWeight={600}
                  fill="var(--color-ink)"
                >
                  {formatFrDecimal(slice.share)}%
                </text>
                <text
                  x={140}
                  y={y + 8}
                  textAnchor="end"
                  fontSize={9}
                  fontFamily="Cairo, sans-serif"
                  fontWeight={600}
                  fill="var(--color-muted)"
                >
                  {sliceLabel}
                </text>
                <rect
                  x={145}
                  y={y}
                  width={9}
                  height={9}
                  rx={2}
                  fill={slice.color ?? 'var(--color-muted)'}
                />
              </g>
            );
          })}
        </g>
      </svg>

      {activeSlice && (
        <div className="no-print pointer-events-none absolute -top-7 right-0 bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-sm font-mono-tabular whitespace-nowrap z-10">
          {activeSlice.label} : {activeSlice.reported} ({formatFrDecimal(activeSlice.share)}%)
        </div>
      )}
    </div>
  );
}

interface VerticalStackedChartProps extends SharedColors {
  rows: BreakdownRow<EpicCode>[];
  selectedKey?: EpicCode | null;
  chartType?: CircEpicChartType;
  onSelect?: (code: EpicCode) => void;
}

export const VerticalStackedChart: React.FC<VerticalStackedChartProps> = ({
  rows,
  selectedKey,
  chartType = 'vertical_bar',
  treatedColor = 'var(--color-emerald)',
  untreatedColor = 'var(--color-ruby)',
  accentColor = 'var(--color-primary-bright)',
  onSelect,
}) => {
  const [hovered, setHovered] = useState<EpicCode | null>(null);
  const colors = {
    treated: treatedColor,
    untreated: untreatedColor,
    accent: accentColor,
  };

  if (chartType === 'horizontal_bar') {
    return renderHorizontalBars(
      rows,
      'stacked',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      'Graphe horizontal par EPIC'
    );
  }
  if (chartType === 'grouped_bar') {
    return renderVerticalBars(
      rows,
      'grouped',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      'Graphe groupé par EPIC'
    );
  }
  if (chartType === 'rate_bar') {
    return renderHorizontalBars(
      rows,
      'rate',
      colors,
      selectedKey,
      hovered,
      setHovered,
      onSelect,
      'Taux de traitement par EPIC'
    );
  }

  return renderVerticalBars(
    rows,
    'stacked',
    colors,
    selectedKey,
    hovered,
    setHovered,
    onSelect,
    'Graphe par EPIC'
  );
};
