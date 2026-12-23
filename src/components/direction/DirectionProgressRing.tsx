import React from 'react';

interface DirectionProgressRingProps {
  percent: number;
  size?: number;
  strokeWidth?: number;
  isDark: boolean;
  onDarkSurface?: boolean;
  label: string;
  sublabel?: string;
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
      ? 'rgba(255, 255, 255, 0.16)'
      : 'rgba(11, 58, 143, 0.11)';
    const tickColor = highContrastDark
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(11, 58, 143, 0.15)';

    return (
      <div
        className="relative inline-flex shrink-0 items-center justify-center"
        style={{ width: size, height: size }}
        role="img"
        aria-label={`${label}: ${Math.round(clamped)}%`}
      >
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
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
          {clamped > 0 && (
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
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className={`font-display text-[1.65rem] font-extrabold tracking-tight tabular-nums leading-none ${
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
              className={`mt-1 text-[10.5px] font-semibold tracking-wide ${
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
