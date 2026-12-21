import React from 'react';

interface DirectionBackdropProps {
  isDark: boolean;
}

/**
 * Lightweight, GPU-composited ambient backdrop for the Responsable/Direction cockpit.
 * Uses only transform & opacity keyframes, zero JS timers, and respects reduced-motion.
 * Rendered at -z-10 inside an isolated root so headers, nav bars, and modals keep exact stacking.
 */
export const DirectionBackdrop: React.FC<DirectionBackdropProps> = React.memo(
  function DirectionBackdrop({ isDark }) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden select-none print:hidden"
      >
        {/* Base atmospheric gradient wash */}
        <div
          className={
            isDark
              ? 'absolute inset-0 bg-[linear-gradient(160deg,#040b18_0%,#061327_52%,#040e1f_100%)]'
              : 'absolute inset-0 bg-[linear-gradient(160deg,#f1f6fd_0%,#f7faff_50%,#edf3fb_100%)]'
          }
        />

        {/* Slowly drifting institutional radial orbs (transform-only GPU animation) */}
        <div
          className={`dir-orb-a absolute -top-32 -start-28 h-[28rem] w-[28rem] rounded-full blur-3xl sm:h-[36rem] sm:w-[36rem] ${
            isDark
              ? 'bg-[radial-gradient(circle,rgba(29,78,216,0.34)_0%,rgba(11,58,143,0.14)_45%,transparent_72%)]'
              : 'bg-[radial-gradient(circle,rgba(29,78,216,0.18)_0%,rgba(11,58,143,0.07)_48%,transparent_74%)]'
          }`}
        />
        <div
          className={`dir-orb-b absolute top-[18%] -end-32 h-[24rem] w-[24rem] rounded-full blur-3xl sm:h-[34rem] sm:w-[34rem] ${
            isDark
              ? 'bg-[radial-gradient(circle,rgba(45,212,191,0.18)_0%,rgba(15,118,110,0.08)_46%,transparent_72%)]'
              : 'bg-[radial-gradient(circle,rgba(13,148,136,0.13)_0%,rgba(15,118,110,0.05)_50%,transparent_74%)]'
          }`}
        />
        <div
          className={`dir-orb-c absolute -bottom-36 start-[22%] h-[26rem] w-[26rem] rounded-full blur-3xl sm:h-[34rem] sm:w-[34rem] ${
            isDark
              ? 'bg-[radial-gradient(circle,rgba(122,167,255,0.20)_0%,rgba(29,78,216,0.08)_48%,transparent_72%)]'
              : 'bg-[radial-gradient(circle,rgba(59,130,246,0.14)_0%,rgba(11,58,143,0.05)_50%,transparent_74%)]'
          }`}
        />

        {/* Subtle drifting supervision dot/grid texture */}
        <div
          className={`dir-grid-drift absolute -inset-12 ${
            isDark ? 'opacity-[0.18]' : 'opacity-[0.26]'
          }`}
          style={{
            backgroundImage: isDark
              ? 'radial-gradient(rgba(122,167,255,0.55) 1px, transparent 1px)'
              : 'radial-gradient(rgba(11,58,143,0.32) 1px, transparent 1px)',
            backgroundSize: '36px 36px',
            maskImage:
              'radial-gradient(ellipse 80% 72% at 50% 42%, #000 35%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 80% 72% at 50% 42%, #000 35%, transparent 100%)',
          }}
        />

        {/* Subtle concentric territory radar rings (bottom-end corner) */}
        <div className="absolute -bottom-24 -end-24 h-72 w-72 sm:h-96 sm:w-96">
          <div
            className={`dir-radar-ring absolute inset-0 rounded-full border ${
              isDark ? 'border-[#7aa7ff]/20' : 'border-[#0b3a8f]/14'
            }`}
          />
          <div
            className={`dir-radar-ring dir-radar-ring-delay-1 absolute inset-0 rounded-full border ${
              isDark ? 'border-[#5eead4]/16' : 'border-[#0f766e]/12'
            }`}
          />
          <div
            className={`dir-radar-ring dir-radar-ring-delay-2 absolute inset-0 rounded-full border ${
              isDark ? 'border-[#7aa7ff]/14' : 'border-[#0b3a8f]/10'
            }`}
          />
        </div>

        {/* Soft diagonal light sheen */}
        <div
          className={`dir-sheen absolute -inset-y-20 -start-1/2 w-[55%] ${
            isDark
              ? 'bg-[linear-gradient(105deg,transparent_0%,rgba(122,167,255,0.06)_50%,transparent_100%)]'
              : 'bg-[linear-gradient(105deg,transparent_0%,rgba(29,78,216,0.045)_50%,transparent_100%)]'
          }`}
        />
      </div>
    );
  }
);
