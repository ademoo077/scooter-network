import type { CSSProperties } from 'react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type { AnomalyRecord, CirconscriptionId } from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';

const dateFormatters = new Map<string, Intl.DateTimeFormat>();

function getFormatter(locale: string, key: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const cacheKey = `${locale}:${key}`;
  let fmt = dateFormatters.get(cacheKey);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    dateFormatters.set(cacheKey, fmt);
  }
  return fmt;
}

export function formatShortDate(iso: string | null | undefined, isAr: boolean): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return getFormatter(isAr ? 'ar-DZ' : 'fr-FR', 'short-date', {
    day: '2-digit',
    month: 'short',
  }).format(new Date(ms));
}

export function formatShortTime(iso: string | null | undefined, isAr: boolean): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return getFormatter(isAr ? 'ar-DZ' : 'fr-FR', 'short-time', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function formatShortDateTime(iso: string | null | undefined, isAr: boolean): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return getFormatter(isAr ? 'ar-DZ' : 'fr-FR', 'short-dt', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export const CIRCONSCRIPTION_BY_ID = new Map<
  string,
  (typeof CIRCONSCRIPTIONS)[number]
>(CIRCONSCRIPTIONS.map((c) => [c.id, c]));

export function getCirconscriptionLabel(
  id: CirconscriptionId | string | null | undefined,
  isAr: boolean
): string {
  if (!id) return '—';
  const found = CIRCONSCRIPTION_BY_ID.get(id);
  if (!found) return id;
  return isAr ? found.labelAr : found.label;
}

export function getDirectionSurfaceClass(isDark: boolean): string {
  return isDark
    ? 'rounded-2xl border border-white/[0.09] bg-[#09182b]/90 shadow-[0_8px_24px_-16px_rgba(0,0,0,0.65)]'
    : 'rounded-2xl border border-slate-200/90 bg-white/90 shadow-[0_4px_18px_-12px_rgba(11,58,143,0.12)]';
}

export function getDirectionInputClass(isDark: boolean): string {
  return isDark
    ? 'min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-white/15 bg-[#061120] px-3.5 text-sm text-white placeholder:text-slate-400 focus:border-[#7aa7ff] focus:outline-none transition-colors duration-150'
    : 'min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-[#0b3a8f] focus:outline-none transition-colors duration-150';
}

export const CONTENT_VISIBILITY_ITEM_STYLE: CSSProperties = {
  contentVisibility: 'auto',
  containIntrinsicSize: '0 68px',
};

export function countAnomalyPhotos(item: {
  photoBefore?: string;
  photoAfter?: string;
  photosAvant?: { url: string }[];
  photosApres?: { url: string }[];
}): number {
  const seen = new Set<string>();
  for (const p of item.photosAvant ?? []) {
    if (p?.url) seen.add(p.url);
  }
  if (item.photoBefore) seen.add(item.photoBefore);
  for (const p of item.photosApres ?? []) {
    if (p?.url) seen.add(p.url);
  }
  if (item.photoAfter) seen.add(item.photoAfter);
  return seen.size;
}

export type DirectionQuickFilter =
  | 'today'
  | 'reported'
  | 'in_progress'
  | 'treated'
  | 'overdue';

export function getLocalTodayParts(): { todayFr: string; todayIso: string } {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    todayFr: `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`,
    todayIso: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
  };
}

export function isReportedTodayFr(
  reportedAt: string | undefined,
  todayFr: string,
  todayIso: string
): boolean {
  if (!reportedAt) return false;
  if (reportedAt === todayFr) return true;
  return parseFrDateToIso(reportedAt) === todayIso;
}

export function isDirectionAnomalyOverdue(
  item: Pick<AnomalyRecord, 'id' | 'status' | 'reportedAt' | 'priority'>,
  overdueIdsSet?: ReadonlySet<string> | null
): boolean {
  if (overdueIdsSet) {
    return overdueIdsSet.has(item.id);
  }
  if (item.status === 'treated') return false;
  const iso = parseFrDateToIso(item.reportedAt);
  if (!iso) return false;
  const ageDays = Math.floor((Date.now() - Date.parse(`${iso}T00:00:00Z`)) / 86400000);
  const limit =
    item.priority === 'critique' ? 2 : item.priority === 'haute' ? 5 : 7;
  return ageDays > limit;
}

export function formatAnomalyTimestamp(
  item: Pick<AnomalyRecord, 'reportedAt' | 'updatedAt'>,
  isAr: boolean,
  todayFr?: string
): string {
  if (item.updatedAt) {
    const ms = Date.parse(item.updatedAt);
    if (Number.isFinite(ms)) {
      return getFormatter(isAr ? 'ar-DZ' : 'fr-FR', 'short-time', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ms));
    }
  }
  return item.reportedAt || todayFr || '—';
}

export function formatAnomalyDateLabel(
  reportedAt: string | undefined,
  isAr: boolean
): string {
  if (!reportedAt) return '—';
  const iso = parseFrDateToIso(reportedAt);
  if (iso) {
    const ms = Date.parse(`${iso}T00:00:00Z`);
    if (Number.isFinite(ms)) {
      return getFormatter(isAr ? 'ar-DZ' : 'fr-FR', 'short-date', {
        day: '2-digit',
        month: 'short',
      }).format(new Date(ms));
    }
  }
  return formatShortDate(reportedAt, isAr);
}


