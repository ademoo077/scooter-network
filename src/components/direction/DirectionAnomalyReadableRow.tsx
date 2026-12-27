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
import { AuthImg } from '../ui';
import {
  buildAnomalyReadModel,
  getAnomalyBeforeAfterPhotos,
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
 * optional Avant/Après thumbnails (only when images exist), GPS below,
 * and safe clickable links to the anomaly & source.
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
    const { beforeUrl, afterUrl, totalCount: photoCount } = getAnomalyBeforeAfterPhotos(item);
    const hasPhotos = Boolean(beforeUrl || afterUrl);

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
    const thumbFrame = isDark
      ? 'border-white/10 bg-[#050e1c]'
      : 'border-slate-200 bg-slate-100';

    const showSeparateDomain =
      Boolean(readModel.domainLabel) &&
      readModel.domainLabel.toLowerCase() !== readModel.subTypeLabel.toLowerCase();

    const descriptionText = (item.location || '').trim();
    const hasMetaLine =
      Boolean(showCommune && item.commune) ||
      (showDate && readModel.dateLabel !== '—') ||
      photoCount > 0;

    const beforeLabel = isAr ? 'قبل' : 'Avant';
    const afterLabel = isAr ? 'بعد' : 'Après';

    return (
      <div
        className={`group rounded-xl px-2.5 py-3 transition-colors duration-150 ${
          isDark ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-50/95'
        }`}
      >
        {/* Top line: Colored EPIC badge (start) + Status & chevron (end) */}
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              dir="ltr"
              className={`inline-flex shrink-0 items-center rounded-md border px-2 py-0.5 text-[10px] font-bold tracking-wide whitespace-nowrap ${epicColor.badge}`}
            >
              {readModel.epicLabel}
            </span>
            {showCommune && item.commune ? (
              <span
                dir="auto"
                className={`truncate text-[11.5px] font-semibold ${
                  isDark ? 'text-slate-200' : 'text-slate-800'
                }`}
              >
                {item.commune}
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => onSelect?.(item)}
            className="flex shrink-0 items-center gap-1 cursor-pointer"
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

        {/* Main readable content + optional Avant/Après thumbnails (only if images exist) */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start sm:justify-between">
          <button
            type="button"
            onClick={() => onSelect?.(item)}
            className="min-w-0 flex-1 space-y-1 text-start cursor-pointer"
          >
            {/* Domain · Bold Sub-type (isolated bidi spans inside text-start block) */}
            <p className="text-start leading-snug">
              {showSeparateDomain ? (
                <>
                  <span dir="auto" className={`text-xs font-medium ${mutedText}`}>
                    {readModel.domainLabel}
                  </span>
                  <span aria-hidden="true" className={`mx-1.5 text-xs ${subtleText}`}>
                    ·
                  </span>
                </>
              ) : null}
              <span dir="auto" className={`text-[13.5px] font-bold ${primaryText}`}>
                {readModel.subTypeLabel || descriptionText || noLocationLabel}
              </span>
            </p>

            {/* Description / location: aligned with UI direction, inner span preserves natural RTL/LTR words */}
            <p className={`line-clamp-2 text-start text-xs leading-relaxed ${mutedText}`}>
              <span dir="auto">{descriptionText || noLocationLabel}</span>
            </p>

            {/* Metadata row: Date · Photo count */}
            {hasMetaLine ? (
              <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5 text-[11px] ${subtleText}`}>
                {showDate && readModel.dateLabel !== '—' ? (
                  <span className="tabular-nums whitespace-nowrap">
                    {readModel.dateLabel}
                  </span>
                ) : null}
                {photoCount > 0 ? (
                  <>
                    {showDate && readModel.dateLabel !== '—' ? (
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

          {hasPhotos ? (
            <button
              type="button"
              onClick={() => onSelect?.(item)}
              className="flex shrink-0 items-center gap-1.5 self-start cursor-pointer"
              aria-label={
                beforeUrl && afterUrl
                  ? isAr
                    ? 'عرض صور قبل وبعد'
                    : 'Voir les photos avant et après'
                  : beforeUrl
                    ? isAr
                      ? 'عرض صورة قبل'
                      : 'Voir la photo avant'
                    : isAr
                      ? 'عرض صورة بعد'
                      : 'Voir la photo après'
              }
            >
              {beforeUrl ? (
                <div
                  className={`relative overflow-hidden rounded-lg border ${thumbFrame} ${
                    afterUrl ? 'h-14 w-[70px] sm:h-[60px] sm:w-[76px]' : 'h-14 w-[96px] sm:h-[60px] sm:w-[104px]'
                  }`}
                >
                  <AuthImg
                    src={beforeUrl}
                    alt={beforeLabel}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-slate-950/75 px-1 py-0.5 text-center text-[9px] font-bold uppercase tracking-wider text-white">
                    {beforeLabel}
                  </span>
                </div>
              ) : null}
              {afterUrl ? (
                <div
                  className={`relative overflow-hidden rounded-lg border ${thumbFrame} ${
                    beforeUrl ? 'h-14 w-[70px] sm:h-[60px] sm:w-[76px]' : 'h-14 w-[96px] sm:h-[60px] sm:w-[104px]'
                  }`}
                >
                  <AuthImg
                    src={afterUrl}
                    alt={afterLabel}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-emerald-700/90 px-1 py-0.5 text-center text-[9px] font-bold uppercase tracking-wider text-white">
                    {afterLabel}
                  </span>
                </div>
              ) : null}
            </button>
          ) : null}
        </div>

        {/* Clean footer with GPS coordinates + anomaly/source links */}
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
