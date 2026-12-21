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

export const DirectionProgressRing: React.FC<DirectionProgressRingProps> = ({
  percent,
  size = 132,
  strokeWidth = 11,
  isDark,
  onDarkSurface,
  label,
  sublabel,
}) => {
  const highContrastDark = onDarkSurface ?? isDark;
  const clamped = Number.isFinite(percent)
    ? Math.max(0, Math.min(100, percent))
    : 0;
  const radius = (size - strokeWidth) / 2;
  const innerRadius = Math.max(12, radius - strokeWidth * 1.15);
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 75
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

  const glowColor =
    clamped >= 75
      ? 'rgba(52, 211, 153, 0.32)'
      : clamped >= 45
        ? 'rgba(251, 191, 36, 0.28)'
        : 'rgba(251, 113, 133, 0.3)';

  const trackColor = highContrastDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(11, 58, 143, 0.12)';
  const tickColor = highContrastDark
    ? 'rgba(255, 255, 255, 0.22)'
    : 'rgba(11, 58, 143, 0.18)';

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
        {/* Precision instrument inner graduation ticks */}
        <circle
          cx={size / 2}
          cy={size / 2}
          r={innerRadius}
          fill="none"
          stroke={tickColor}
          strokeWidth={1.5}
          strokeDasharray="1.5 7.5"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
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
          style={
            highContrastDark
              ? { filter: `drop-shadow(0 0 8px ${glowColor})` }
              : undefined
          }
          className="transition-[stroke-dashoffset] duration-500 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`text-3xl font-bold tracking-tight tabular-nums leading-none ${
            highContrastDark ? 'text-white' : 'text-slate-950'
          }`}
        >
          {Math.round(clamped)}%
        </span>
        {sublabel ? (
          <span
            className={`mt-1 text-[11px] font-medium ${
              highContrastDark ? 'text-slate-200/90' : 'text-slate-600'
            }`}
          >
            {sublabel}
          </span>
        ) : null}
      </div>
    </div>
  );
};
