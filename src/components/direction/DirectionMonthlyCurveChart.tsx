import React, { useMemo, useState } from 'react';
import type { MonthlyBucket } from './directionHelpers';

interface DirectionMonthlyCurveChartProps {
  buckets: MonthlyBucket[];
  isDark: boolean;
  isAr: boolean;
  reportedLabel: string;
  treatedLabel: string;
  untreatedLabel: string;
  capturedLabel: string;
}

interface Point {
  x: number;
  y: number;
}

/**
 * Generates a smooth monotonic cubic-bezier SVG path through ordered points
 * so curves never overshoot below zero or spike artificially.
 */
function buildSmoothPath(points: Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x} ${points[0].y}`;
  }
  if (points.length === 2) {
    const p1 = points[0];
    const p2 = points[1];
    const dx = p2.x - p1.x;
    return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} C ${(p1.x + dx * 0.42).toFixed(1)} ${p1.y.toFixed(1)}, ${(p2.x - dx * 0.42).toFixed(1)} ${p2.y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  const parts: string[] = [`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    const minY = Math.min(p1.y, p2.y);
    const maxY = Math.max(p1.y, p2.y);

    const c1y = Math.max(minY, Math.min(maxY, cp1y));
    const c2y = Math.max(minY, Math.min(maxY, cp2y));

    parts.push(
      `C ${cp1x.toFixed(1)} ${c1y.toFixed(1)}, ${cp2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
    );
  }
  return parts.join(' ');
}

function buildAreaPath(points: Point[], baselineY: number): string {
  if (points.length === 0) return '';
  const line = buildSmoothPath(points);
  const last = points[points.length - 1];
  const first = points[0];
  return `${line} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

export const DirectionMonthlyCurveChart: React.FC<DirectionMonthlyCurveChartProps> =
  React.memo(function DirectionMonthlyCurveChart({
    buckets,
    isDark,
    isAr,
    reportedLabel,
    treatedLabel,
    untreatedLabel,
    capturedLabel,
  }) {
    const [activeIdx, setActiveIdx] = useState<number | null>(null);

    const vbWidth = 640;
    const vbHeight = 220;
    const padLeft = 40;
    const padRight = 32;
    const padTop = 20;
    const padBottom = 38;
    const innerW = vbWidth - padLeft - padRight;
    const innerH = vbHeight - padTop - padBottom;
    const baselineY = padTop + innerH;

    const chartData = useMemo(() => {
      const rawMax = buckets.reduce(
        (m, b) => Math.max(m, b.reported, b.treated),
        0
      );
      const niceMax = Math.max(4, Math.ceil(rawMax / 4) * 4);
      const count = buckets.length;

      const xAt = (idx: number) => {
        if (count <= 1) return padLeft + innerW / 2;
        return padLeft + (idx / (count - 1)) * innerW;
      };
      const yAt = (val: number) => baselineY - (val / niceMax) * innerH;

      const reportedPts: Point[] = buckets.map((b, i) => ({
        x: xAt(i),
        y: yAt(b.reported),
      }));
      const treatedPts: Point[] = buckets.map((b, i) => ({
        x: xAt(i),
        y: yAt(b.treated),
      }));

      const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
        val: Math.round(niceMax * t),
        y: baselineY - t * innerH,
      }));

      return {
        reportedPts,
        treatedPts,
        reportedPath: buildSmoothPath(reportedPts),
        treatedPath: buildSmoothPath(treatedPts),
        reportedArea: buildAreaPath(reportedPts, baselineY),
        treatedArea: buildAreaPath(treatedPts, baselineY),
        ticks,
        niceMax,
      };
    }, [buckets, innerW, innerH, baselineY]);

    const selectedBucket =
      activeIdx !== null && buckets[activeIdx]
        ? buckets[activeIdx]
        : buckets[buckets.length - 1] ?? null;

    const reportedStroke = isDark ? '#60a5fa' : '#0b3a8f';
    const treatedStroke = isDark ? '#34d399' : '#059669';
    const gridColor = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(15,23,42,0.07)';
    const labelColor = isDark ? '#94a3b8' : '#64748b';
    const primaryText = isDark ? 'text-white' : 'text-slate-950';
    const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
    const highlightedIdx =
      activeIdx !== null && buckets[activeIdx] ? activeIdx : buckets.length - 1;

    if (buckets.length === 0) {
      return null;
    }

    return (
      <div className="space-y-3">
        {/* Selected month clean unboxed readout with hairline divider */}
        {selectedBucket ? (
          <div
            className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 border-b pb-2.5 text-xs ${
              isDark ? 'border-white/[0.08]' : 'border-slate-200/80'
            }`}
          >
            <span className={`font-bold capitalize ${primaryText}`}>
              {selectedBucket.fullLabel}
            </span>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-0.5 tabular-nums">
              <span className={isDark ? 'font-semibold text-blue-400' : 'font-semibold text-[#0b3a8f]'}>
                {reportedLabel} {selectedBucket.reported}
              </span>
              <span className={isDark ? 'font-semibold text-emerald-400' : 'font-semibold text-emerald-700'}>
                {treatedLabel} {selectedBucket.treated}
              </span>
              <span className={isDark ? 'font-semibold text-rose-400' : 'font-semibold text-red-700'}>
                {untreatedLabel} {selectedBucket.untreated}
              </span>
              {selectedBucket.captured > 0 ? (
                <span className={isDark ? 'font-semibold text-amber-400' : 'font-semibold text-amber-700'}>
                  {capturedLabel} {selectedBucket.captured}
                </span>
              ) : null}
              <span className={`font-bold ${primaryText}`}>
                {selectedBucket.rate}%
              </span>
            </div>
          </div>
        ) : null}

        {/* Responsive SVG smooth curve canvas */}
        <div dir="ltr" className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${vbWidth} ${vbHeight}`}
            className="h-[205px] w-full sm:h-[225px]"
            role="img"
            aria-label={isAr ? 'منحنى شهري للبلاغات والمعالجة' : 'Courbe mensuelle signalés vs traités'}
            onMouseLeave={() => setActiveIdx(null)}
          >
            <defs>
              <linearGradient id="dir-monthly-reported-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={reportedStroke} stopOpacity={isDark ? 0.22 : 0.16} />
                <stop offset="100%" stopColor={reportedStroke} stopOpacity="0" />
              </linearGradient>
              <linearGradient id="dir-monthly-treated-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={treatedStroke} stopOpacity={isDark ? 0.20 : 0.15} />
                <stop offset="100%" stopColor={treatedStroke} stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines & Y axis values */}
            {chartData.ticks.map((tick) => (
              <g key={tick.val}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={vbWidth - padRight}
                  y2={tick.y}
                  stroke={gridColor}
                  strokeDasharray={tick.val === 0 ? undefined : '4 4'}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill={labelColor}
                  style={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {tick.val}
                </text>
              </g>
            ))}

            {/* Areas under smooth curves (when >= 2 months) */}
            {buckets.length >= 2 ? (
              <>
                <path d={chartData.reportedArea} fill="url(#dir-monthly-reported-fill)" />
                <path d={chartData.treatedArea} fill="url(#dir-monthly-treated-fill)" />
                <path
                  d={chartData.reportedPath}
                  fill="none"
                  stroke={reportedStroke}
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d={chartData.treatedPath}
                  fill="none"
                  stroke={treatedStroke}
                  strokeWidth={2.75}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </>
            ) : null}

            {/* Subtle vertical guide for highlighted month */}
            {chartData.reportedPts[highlightedIdx] ? (
              <line
                x1={chartData.reportedPts[highlightedIdx].x}
                y1={padTop}
                x2={chartData.reportedPts[highlightedIdx].x}
                y2={baselineY}
                stroke={isDark ? 'rgba(255,255,255,0.16)' : 'rgba(11,58,143,0.18)'}
                strokeWidth={1.25}
                strokeDasharray="3 3"
              />
            ) : null}

            {/* Interactive month nodes & X labels */}
            {buckets.map((b, i) => {
              const rPt = chartData.reportedPts[i];
              const tPt = chartData.treatedPts[i];
              const isHighlighted = highlightedIdx === i;
              const hitW =
                buckets.length <= 1 ? innerW : innerW / Math.max(1, buckets.length - 1);

              return (
                <g key={b.key}>
                  {/* Invisible generous touch/hover hit strip */}
                  <rect
                    x={Math.max(0, rPt.x - hitW / 2)}
                    y={padTop}
                    width={Math.max(28, hitW)}
                    height={innerH + padBottom}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setActiveIdx(i)}
                    onClick={() => setActiveIdx(i)}
                    onFocus={() => setActiveIdx(i)}
                    tabIndex={0}
                    role="button"
                    aria-label={`${b.fullLabel}: ${b.reported} ${reportedLabel}, ${b.treated} ${treatedLabel}`}
                  />

                  {/* Soft halo rings for highlighted month */}
                  {isHighlighted ? (
                    <>
                      <circle cx={rPt.x} cy={rPt.y} r={10} fill={reportedStroke} fillOpacity={0.2} />
                      <circle cx={tPt.x} cy={tPt.y} r={10} fill={treatedStroke} fillOpacity={0.2} />
                    </>
                  ) : null}

                  {/* Data markers */}
                  <circle
                    cx={rPt.x}
                    cy={rPt.y}
                    r={isHighlighted ? 5.5 : 4}
                    fill={reportedStroke}
                    stroke={isDark ? '#09182b' : '#ffffff'}
                    strokeWidth={2}
                  />
                  <circle
                    cx={tPt.x}
                    cy={tPt.y}
                    r={isHighlighted ? 5.5 : 4}
                    fill={treatedStroke}
                    stroke={isDark ? '#09182b' : '#ffffff'}
                    strokeWidth={2}
                  />

                  {/* Single-month vertical stems for visual clarity */}
                  {buckets.length === 1 ? (
                    <>
                      <line
                        x1={rPt.x - 10}
                        y1={baselineY}
                        x2={rPt.x - 10}
                        y2={rPt.y}
                        stroke={reportedStroke}
                        strokeWidth={6}
                        strokeLinecap="round"
                      />
                      <line
                        x1={tPt.x + 10}
                        y1={baselineY}
                        x2={tPt.x + 10}
                        y2={tPt.y}
                        stroke={treatedStroke}
                        strokeWidth={6}
                        strokeLinecap="round"
                      />
                    </>
                  ) : null}

                  {/* Month label */}
                  <text
                    x={rPt.x}
                    y={baselineY + 18}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={isHighlighted ? 700 : 500}
                    fill={isHighlighted ? (isDark ? '#ffffff' : '#0f172a') : labelColor}
                  >
                    {b.label}
                  </text>
                  <text
                    x={rPt.x}
                    y={baselineY + 30}
                    textAnchor="middle"
                    fontSize="9.5"
                    fill={labelColor}
                    style={{ fontVariantNumeric: 'tabular-nums' }}
                  >
                    {b.rate}%
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    );
  });
