import React from 'react';
import {
  Camera,
  ChevronRight,
  ExternalLink,
  MapPin,
} from 'lucide-react';
import type {
  AnomalyDomainMeta,
  AnomalyRecord,
  AnomalyTypeMeta,
} from '../../types/anomaly';
import {
  buildAnomalyReadModel,
  countAnomalyPhotos,
  getDirectionStatusBucket,
  getEpicColorClasses,
} from './directionHelpers';

interface DirectionAnomalyReadableRowProps {
  item: AnomalyRecord;
  domains: AnomalyDomainMeta[];
  anomalyTypes: AnomalyTypeMeta[];
  isDark: boolean;
  isAr: boolean;
  dir: 'ltr' | 'rtl';
  treatedLabel: string;
  untreatedLabel: string;
  capturedLabel: string;
  criticalLabel: string;
  noLocationLabel: string;
  openLinkLabel: string;
  sourceLinkLabel: string;
  showCommune?: boolean;
  showDate?: boolean;
  forceCriticalBadge?: boolean;
  onSelect?: (item: AnomalyRecord) => void;
}

/**
 * Shared readable anomaly row for Direction views (Overview critical alerts,
 * Daily feed, Territory communes). Intentionally omits raw technical IDs
 * (ANM-...) and highlights: Domain, bold Sub-type, color-coded EPIC,
 * GPS coordinates below, and safe clickable links to the anomaly & source.
 */
export const DirectionAnomalyReadableRow: React.FC<DirectionAnomalyReadableRowProps> =
  React.memo(function DirectionAnomalyReadableRow({
    item,
    domains,
    anomalyTypes,
    isDark,
    isAr,
    dir,
    treatedLabel,
    untreatedLabel,
    capturedLabel,
    criticalLabel,
    noLocationLabel,
    openLinkLabel,
    sourceLinkLabel,
    showCommune = false,
    showDate = true,
    forceCriticalBadge = false,
    onSelect,
  }) {
    const readModel = buildAnomalyReadModel(item, domains, anomalyTypes, isAr);
    const epicColor = getEpicColorClasses(readModel.epicLabel, isDark);
    const bucket = getDirectionStatusBucket(item);
    const photoCount = countAnomalyPhotos(item);

    const statusMeta = forceCriticalBadge
      ? {
          label: criticalLabel,
          cls: isDark ? 'text-rose-300' : 'text-red-700',
        }
      : bucket === 'treated'
        ? {
            label: treatedLabel,
            cls: isDark ? 'text-emerald-300' : 'text-emerald-700',
          }
        : bucket === 'captured'
          ? {
              label: capturedLabel,
              cls: isDark ? 'text-amber-300' : 'text-amber-700',
            }
          : {
              label: untreatedLabel,
              cls: isDark ? 'text-rose-300' : 'text-red-700',
            };

    const primaryText = isDark ? 'text-white' : 'text-slate-950';
    const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
    const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
    const linkText = isDark ? 'text-[#7aa7ff] hover:text-white' : 'text-[#0b3a8f] hover:text-slate-950';

    const showSeparateDomain =
      Boolean(readModel.domainLabel) &&
      readModel.domainLabel.toLowerCase() !== readModel.subTypeLabel.toLowerCase();

    const descriptionText = (item.location || '').trim();
    const hasMetaLine = Boolean(showCommune && item.commune) || (showDate && readModel.dateLabel !== '—') || photoCount > 0;

    return (
      <div
        className={`group rounded-xl px-2.5 py-3 transition-colors duration-150 ${
          isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-50/95'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          {/* Primary readable content (opens detail modal) */}
          <button
            type="button"
            onClick={() => onSelect?.(item)}
            className="min-w-0 flex-1 space-y-1.5 text-start cursor-pointer"
          >
            {/* Line 1: Domain · Bold Sub-type · Colored EPIC */}
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              {showSeparateDomain ? (
                <>
                  <span dir="auto" className={`inline-block text-xs font-medium ${mutedText}`}>
                    {readModel.domainLabel}
                  </span>
                  <span aria-hidden="true" className={`text-xs ${subtleText}`}>
                    ·
                  </span>
                </>
              ) : null}
              <span
                dir="auto"
                className={`inline-block text-[13.5px] font-bold leading-snug ${primaryText}`}
              >
                {readModel.subTypeLabel || (descriptionText || noLocationLabel)}
              </span>
              <span
                dir="ltr"
                className={`ms-1 inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10px] font-bold tracking-wide whitespace-nowrap ${epicColor.badge}`}
              >
                {readModel.epicLabel}
              </span>
            </div>

            {/* Line 2: Isolated description / location text (prevents Arabic/French bidi scramble) */}
            <p
              dir="auto"
              className={`line-clamp-2 text-xs leading-relaxed ${mutedText}`}
            >
              {descriptionText || noLocationLabel}
            </p>

            {/* Line 3: Bidi-safe metadata row (Commune · Date · Photos) */}
            {hasMetaLine ? (
              <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] ${subtleText}`}>
                {showCommune && item.commune ? (
                  <span dir="auto" className={`font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    {item.commune}
                  </span>
                ) : null}
                {showCommune && item.commune && showDate && readModel.dateLabel !== '—' ? (
                  <span aria-hidden="true">·</span>
                ) : null}
                {showDate && readModel.dateLabel !== '—' ? (
                  <span dir="auto" className="tabular-nums whitespace-nowrap">
                    {readModel.dateLabel}
                  </span>
                ) : null}
                {photoCount > 0 ? (
                  <>
                    {(Boolean(showCommune && item.commune) || (showDate && readModel.dateLabel !== '—')) ? (
                      <span aria-hidden="true">·</span>
                    ) : null}
                    <span
                      className="inline-flex shrink-0 items-center gap-1 font-medium tabular-nums"
                      aria-label={`${photoCount} photos`}
                    >
                      <Camera className="h-3 w-3" aria-hidden="true" />
                      {photoCount}
                    </span>
                  </>
                ) : null}
              </div>
            ) : null}
          </button>

          {/* Right status & chevron */}
          <button
            type="button"
            onClick={() => onSelect?.(item)}
            className="flex shrink-0 items-center gap-1 self-start pt-0.5 cursor-pointer"
            aria-label={openLinkLabel}
          >
            <span className={`whitespace-nowrap text-[11px] font-bold ${statusMeta.cls}`}>
              {statusMeta.label}
            </span>
            <ChevronRight
              className={`h-4 w-4 shrink-0 ${subtleText} ${
                dir === 'rtl' ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>
        </div>

        {/* Line 4: Clean footer with GPS coordinates + anomaly/source links */}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          {readModel.gpsLabel && readModel.mapsUrl ? (
            <a
              href={readModel.mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 font-mono tabular-nums underline-offset-2 hover:underline ${subtleText}`}
            >
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span dir="ltr">{readModel.gpsLabel}</span>
            </a>
          ) : null}

          <button
            type="button"
            onClick={() => onSelect?.(item)}
            className={`inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline cursor-pointer ${linkText}`}
          >
            <span>{openLinkLabel}</span>
          </button>

          {readModel.safeSourceUrl ? (
            <a
              href={readModel.safeSourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 font-semibold underline-offset-2 hover:underline ${linkText}`}
            >
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{sourceLinkLabel}</span>
            </a>
          ) : null}
        </div>
      </div>
    );
  });
