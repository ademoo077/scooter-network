import React from 'react';

export interface RingSegment {
  value: number;
  color: string;
}

interface DirectionProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  isDark: boolean;
  onDarkSurface?: boolean;
  label: string;
  sublabel?: string;
  segments?: RingSegment[];
  className?: string;
}

export const DirectionProgressRing: React.FC<DirectionProgressRingProps> = React.memo(
  function DirectionProgressRing({
    percent,
    size = 132,
    strokeWidth = 11,
    isDark,
    onDarkSurface,
    label,
    sublabel,
    segments,
    className,
  }) {
    const highContrastDark = onDarkSurface ?? isDark;
    const clamped = Number.isFinite(percent)
      ? Math.max(0, Math.min(100, percent))
      : 0;
    const radius = (size - strokeWidth) / 2;
    const innerRadius = Math.max(12, radius - strokeWidth * 1.15);
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference - (clamped / 100) * circumference;

    const strokeColor =
      clamped <= 0
        ? 'transparent'
        : clamped >= 75
          ? highContrastDark
            ? '#34d399'
            : '#059669'
          : clamped >= 45
            ? highContrastDark
              ? '#fbbf24'
              : '#d97706'
            : highContrastDark
              ? '#fb7185'
              : '#dc2626';

    const trackColor = highContrastDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(11, 58, 143, 0.11)';
    const tickColor = highContrastDark
      ? 'rgba(255, 255, 255, 0.18)'
      : 'rgba(11, 58, 143, 0.15)';

    const validSegments = (segments ?? []).filter((s) => Number.isFinite(s.value) && s.value > 0);
    const totalSegmentValue = validSegments.reduce((sum, s) => sum + s.value, 0);
    const segmentArcs =
      totalSegmentValue > 0
        ? (() => {
            const gap = validSegments.length > 1 ? 3 : 0;
            let cursor = 0;
            return validSegments.map((seg, idx) => {
              const frac = seg.value / totalSegmentValue;
              const rawLen = frac * circumference;
              const len = Math.max(0, rawLen - gap);
              const offset = -cursor;
              cursor += rawLen;
              return { key: `${idx}-${seg.color}`, color: seg.color, len, offset };
            });
          })()
        : null;

    return (
      <div
        className={`relative inline-flex shrink-0 items-center justify-center ${className ?? ''}`}
        style={className ? undefined : { width: size, height: size }}
        role="img"
        aria-label={`${label}: ${Math.round(clamped)}%`}
      >
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="h-full w-full -rotate-90"
          aria-hidden="true"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={innerRadius}
            fill="none"
            stroke={tickColor}
            strokeWidth={1.25}
            strokeDasharray="1.5 6.5"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth={strokeWidth}
          />
          {segmentArcs ? (
            segmentArcs.map((arc) => (
              <circle
                key={arc.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth={strokeWidth}
                strokeLinecap="butt"
                strokeDasharray={`${arc.len} ${circumference}`}
                strokeDashoffset={arc.offset}
                className="transition-[stroke-dasharray,stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
              />
            ))
          ) : (
            clamped > 0 && (
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
              />
            )
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className={`font-display font-extrabold tracking-tight tabular-nums leading-none ${
              className ? 'text-xl sm:text-[1.65rem]' : 'text-[1.65rem]'
            } ${
              highContrastDark
                ? 'text-white'
                : clamped <= 0
                  ? 'text-[#0b1b33]'
                  : 'text-slate-950'
            }`}
          >
            {Math.round(clamped)}%
          </span>
          {sublabel ? (
            <span
              className={`font-semibold tracking-wide ${
                className ? 'mt-0.5 text-[9.5px] sm:mt-1 sm:text-[10.5px]' : 'mt-1 text-[10.5px]'
              } ${
                highContrastDark ? 'text-slate-300' : 'text-[#5b6b82]'
              }`}
            >
              {sublabel}
            </span>
          ) : null}
        </div>
      </div>
    );
  }
);
