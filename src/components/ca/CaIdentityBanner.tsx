import React, { useEffect, useState } from 'react';
import { MapPin } from 'lucide-react';
import { getCaIdentity } from '../../data/caPhotos';
import type { CirconscriptionId } from '../../types/anomaly';
import { WilayaLogo } from '../WilayaLogo';

interface CaIdentityBannerProps {
  circonscriptionId: CirconscriptionId;
  variant?: 'hero' | 'compact' | 'card';
  lang?: 'fr' | 'ar';
  darkMode?: boolean;
  /** Optional KPI stats rendered inside the hero bottom strip */
  stats?: {
    total: number;
    untreated: number;
    inProgress: number;
    treated: number;
    rate: number;
  };
  /** Optional right-side slot (e.g. actions or toggle on compact banner / status on card) */
  actions?: React.ReactNode;
  /** Optional footer slot for admin 14-CA cards */
  footer?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

export const CaIdentityBanner: React.FC<CaIdentityBannerProps> = ({
  circonscriptionId,
  variant = 'hero',
  lang = 'fr',
  darkMode = true,
  stats,
  actions,
  footer,
  onClick,
  className = '',
}) => {
  const identity = getCaIdentity(circonscriptionId);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [circonscriptionId]);

  if (!identity) return null;

  const { def, photo, arabicTitle, frenchTitle } = identity;
  const isRtl = lang === 'ar';

  const bgImageLayer = (
    <>
      {!imgFailed ? (
        <img
          src={photo.src}
          alt={frenchTitle}
          onError={() => setImgFailed(true)}
          loading={variant === 'card' ? 'lazy' : 'eager'}
          decoding="async"
          style={{
            objectPosition: photo.objectPosition,
            transform: `scale(${photo.scale})`,
          }}
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out will-change-transform motion-reduce:transition-none"
        />
      ) : (
        <div
          className="absolute inset-0 flex items-center justify-end overflow-hidden bg-gradient-to-br from-[#0b1b33] via-[#07111f] to-[#0d2238] pr-10"
          aria-hidden="true"
        >
          <WilayaLogo size="xl" className="opacity-15" />
        </div>
      )}

      {/* Calibrated architectural double scrim for WCAG AAA contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: darkMode
            ? `linear-gradient(180deg, rgba(7,17,31,${Math.max(0.32, photo.scrimStrength - 0.36)}) 0%, rgba(7,17,31,${Math.min(0.88, photo.scrimStrength - 0.08)}) 52%, rgba(7,17,31,0.96) 100%)`
            : `linear-gradient(180deg, rgba(7,17,31,${Math.max(0.28, photo.scrimStrength - 0.38)}) 0%, rgba(7,17,31,${Math.min(0.84, photo.scrimStrength - 0.12)}) 56%, rgba(7,17,31,0.92) 100%)`,
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isRtl
            ? 'linear-gradient(270deg, rgba(7,17,31,0.82) 0%, rgba(7,17,31,0.34) 55%, rgba(7,17,31,0.12) 100%)'
            : 'linear-gradient(90deg, rgba(7,17,31,0.82) 0%, rgba(7,17,31,0.34) 55%, rgba(7,17,31,0.12) 100%)',
        }}
      />
      {/* Subtle architectural hairline highlight at top */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px opacity-60"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${photo.accentHex} 50%, transparent 100%)`,
        }}
      />
    </>
  );

  if (variant === 'card') {
    const interactiveClasses = onClick
      ? 'cursor-pointer hover:border-sky-400/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400'
      : '';
    return (
      <div
        onClick={onClick}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={
          onClick
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onClick();
                }
              }
            : undefined
        }
        className={`group relative overflow-hidden border ${
          darkMode ? 'border-slate-700/70 bg-[#0f2036]' : 'border-slate-200 bg-white'
        } ${interactiveClasses} ${className}`}
      >
        <div className="relative h-44 w-full overflow-hidden">
          {bgImageLayer}
          <div className="relative z-10 flex h-full flex-col justify-between p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-medium tracking-wider text-slate-200/90 uppercase">
                <WilayaLogo size="xs" />
                <span>Wilaya d&apos;Alger</span>
              </div>
              {actions}
            </div>
            <div>
              <p
                dir="rtl"
                className="font-arabic text-2xl font-extrabold leading-tight tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]"
              >
                {arabicTitle}
              </p>
              <p className="mt-1 text-xs font-medium tracking-wide text-slate-200/90">
                {frenchTitle}
              </p>
            </div>
          </div>
        </div>
        {footer && (
          <div
            className={`border-t px-4 py-3 ${
              darkMode
                ? 'border-slate-700/70 bg-[#0b192b] text-slate-200'
                : 'border-slate-200 bg-white text-slate-800'
            }`}
          >
            {footer}
          </div>
        )}
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <section
        className={`relative overflow-hidden border-b ${
          darkMode ? 'border-slate-800' : 'border-slate-300/80'
        } ${className}`}
      >
        {bgImageLayer}
        <div className="relative z-10 mx-auto flex min-h-[7rem] max-w-[1440px] flex-col justify-center gap-3 px-4 py-4 sm:min-h-[7.75rem] sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3.5">
            <WilayaLogo size="sm" className="hidden shrink-0 sm:inline-flex" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h1
                  dir="rtl"
                  className="font-arabic text-2xl font-extrabold leading-none tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)] sm:text-[1.9rem]"
                >
                  {arabicTitle}
                </h1>
                <span className="hidden text-slate-400 sm:inline">·</span>
                <p className="truncate text-sm font-medium text-slate-200/95">
                  {frenchTitle}
                </p>
              </div>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] font-medium text-slate-300/90">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 opacity-80" />
                  {lang === 'ar'
                    ? `${def.communes.length} بلديات`
                    : `${def.communes.length} communes`}
                </span>
                <span aria-hidden="true">·</span>
                <span>{lang === 'ar' ? 'ولاية الجزائر' : "Wilaya d'Alger"}</span>
                {stats && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-white">
                      {stats.untreated}{' '}
                      {lang === 'ar' ? 'غير معالج' : 'non traité(s)'}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>
      </section>
    );
  }

  // Hero variant — monumental architectural bilingual centerpiece
  return (
    <section
      className={`relative overflow-hidden border-b ${
        darkMode ? 'border-slate-800/90' : 'border-slate-300/80'
      } ${className}`}
    >
      {bgImageLayer}
      <div className="relative z-10 mx-auto max-w-[1440px] px-4 py-8 sm:px-6 sm:py-11 lg:px-8 lg:py-12">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2.5 text-[11px] font-semibold tracking-[0.18em] text-slate-200/90 uppercase">
              <WilayaLogo size="sm" />
              <span>
                {lang === 'ar'
                  ? 'ولاية الجزائر · متابعة البيئة والشبكات'
                  : "Wilaya d'Alger · Suivi Environnement & Réseaux"}
              </span>
            </div>

            <div className="mt-5">
              <h1
                dir="rtl"
                className="font-['Cairo','IBM_Plex_Sans_Arabic',sans-serif] text-[clamp(2.35rem,5.4vw,4.35rem)] font-extrabold leading-[1.1] tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.65)]"
              >
                {arabicTitle}
              </h1>
              <div
                aria-hidden="true"
                className="my-3 h-px w-24 opacity-85"
                style={{ backgroundColor: photo.accentHex }}
              />
              <p className="text-[clamp(1.05rem,1.9vw,1.45rem)] font-semibold tracking-[-0.01em] text-slate-100/95">
                {frenchTitle}
              </p>
            </div>

            <p className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-200/85">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 opacity-80" />
                {def.communeDetails
                  .map((c) => (lang === 'ar' ? c.nameAr : c.nameFr))
                  .join(' · ')}
              </span>
            </p>
          </div>

          {actions && <div className="shrink-0">{actions}</div>}
        </div>

        {stats && (
          <div className="mt-8 grid grid-cols-2 border border-white/15 bg-[#07111f]/75 backdrop-blur-sm sm:grid-cols-5">
            <div className="border-b border-e border-white/10 px-4 py-3.5 sm:border-b-0">
              <p className="text-[11px] font-medium tracking-wider text-slate-300/85 uppercase">
                {lang === 'ar' ? 'الإجمالي' : 'Signalements'}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                {stats.total}
              </p>
            </div>
            <div className="border-b border-white/10 px-4 py-3.5 sm:border-b-0 sm:border-e">
              <p className="text-[11px] font-medium tracking-wider text-red-300/90 uppercase">
                {lang === 'ar' ? 'غير معالج' : 'Non traités'}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-red-300">
                {stats.untreated}
              </p>
            </div>
            <div className="border-e border-white/10 px-4 py-3.5">
              <p className="text-[11px] font-medium tracking-wider text-sky-300/90 uppercase">
                {lang === 'ar' ? 'قيد المعالجة' : 'En cours'}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-300">
                {stats.inProgress}
              </p>
            </div>
            <div className="border-white/10 px-4 py-3.5 sm:border-e">
              <p className="text-[11px] font-medium tracking-wider text-emerald-300/90 uppercase">
                {lang === 'ar' ? 'تمت المعالجة' : 'Traités'}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-300">
                {stats.treated}
              </p>
            </div>
            <div className="col-span-2 border-t border-white/10 px-4 py-3.5 sm:col-span-1 sm:border-t-0">
              <p className="text-[11px] font-medium tracking-wider text-slate-300/85 uppercase">
                {lang === 'ar' ? 'نسبة المعالجة' : 'Taux traité'}
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
                {Math.round(stats.rate)}%
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
