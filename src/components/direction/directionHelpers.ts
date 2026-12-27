import type { CSSProperties } from 'react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyDomainMeta,
  AnomalyRecord,
  AnomalyTypeMeta,
  CirconscriptionId,
} from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { getInterceptionVisualState } from '../interception/stateStyles';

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
    : 'rounded-2xl border border-slate-200/90 bg-white/95 shadow-[0_4px_18px_-12px_rgba(11,58,143,0.12)]';
}

export function getDirectionInputClass(isDark: boolean): string {
  return isDark
    ? 'min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-white/15 bg-[#061120] px-3.5 text-sm text-white placeholder:text-slate-400 focus:border-[#7aa7ff] focus:outline-none transition-colors duration-150'
    : 'min-h-[44px] w-full min-w-0 max-w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-[#0b3a8f] focus:outline-none transition-colors duration-150';
}

export const CONTENT_VISIBILITY_ITEM_STYLE: CSSProperties = {
  contentVisibility: 'auto',
  containIntrinsicSize: '0 76px',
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

export function getAnomalyBeforeAfterPhotos(item: {
  photoBefore?: string;
  photoAfter?: string;
  photosAvant?: { url: string }[];
  photosApres?: { url: string }[];
}): { beforeUrl: string | null; afterUrl: string | null; totalCount: number } {
  const beforeUrl =
    (item.photosAvant?.find((p) => Boolean(p?.url))?.url ?? item.photoBefore) || null;
  const afterUrl =
    (item.photosApres?.find((p) => Boolean(p?.url))?.url ?? item.photoAfter) || null;
  return {
    beforeUrl,
    afterUrl,
    totalCount: countAnomalyPhotos(item),
  };
}

export type DirectionQuickFilter =
  | 'today'
  | 'reported'
  | 'untreated'
  | 'treated'
  | 'captured';

export type DirectionStatusBucket = 'treated' | 'captured' | 'untreated';

/**
 * Exact partition matching the Intercepteur Réseaux definition:
 * - 'treated': status === 'treated'
 * - 'captured': pending interception (reportNature === 'interception' and not treated/in_progress)
 * - 'untreated': all remaining open dossiers (so treated + captured + untreated === total)
 */
export function getDirectionStatusBucket(
  item: Pick<AnomalyRecord, 'status' | 'reportNature'>
): DirectionStatusBucket {
  if (item.status === 'treated') return 'treated';
  if (getInterceptionVisualState(item) === 'interception') return 'captured';
  return 'untreated';
}

export function isDirectionCapturedInterception(
  item: Pick<AnomalyRecord, 'status' | 'reportNature'>
): boolean {
  return getDirectionStatusBucket(item) === 'captured';
}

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

export function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function formatGpsCoords(
  coords: AnomalyRecord['coordinates'] | null | undefined
): string | null {
  if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
    return null;
  }
  return `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`;
}

export function getGoogleMapsUrl(
  coords: AnomalyRecord['coordinates'] | null | undefined
): string | null {
  if (!coords || !Number.isFinite(coords.lat) || !Number.isFinite(coords.lng)) {
    return null;
  }
  return `https://www.google.com/maps?q=${encodeURIComponent(`${coords.lat},${coords.lng}`)}`;
}

/**
 * Deterministic high-contrast color coding for EPIC codes (light & dark).
 */
const EPIC_PALETTE: Array<{
  dark: string;
  light: string;
  dot: string;
}> = [
  {
    dark: 'bg-sky-500/15 text-sky-300 border-sky-400/35',
    light: 'bg-sky-50 text-sky-800 border-sky-300/80',
    dot: 'bg-sky-500',
  },
  {
    dark: 'bg-violet-500/15 text-violet-300 border-violet-400/35',
    light: 'bg-violet-50 text-violet-800 border-violet-300/80',
    dot: 'bg-violet-500',
  },
  {
    dark: 'bg-teal-500/15 text-teal-300 border-teal-400/35',
    light: 'bg-teal-50 text-teal-800 border-teal-300/80',
    dot: 'bg-teal-500',
  },
  {
    dark: 'bg-amber-500/15 text-amber-300 border-amber-400/35',
    light: 'bg-amber-50 text-amber-800 border-amber-300/80',
    dot: 'bg-amber-500',
  },
  {
    dark: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35',
    light: 'bg-indigo-50 text-indigo-800 border-indigo-300/80',
    dot: 'bg-indigo-500',
  },
  {
    dark: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/35',
    light: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-300/80',
    dot: 'bg-fuchsia-500',
  },
  {
    dark: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/35',
    light: 'bg-cyan-50 text-cyan-800 border-cyan-300/80',
    dot: 'bg-cyan-500',
  },
  {
    dark: 'bg-orange-500/15 text-orange-300 border-orange-400/35',
    light: 'bg-orange-50 text-orange-800 border-orange-300/80',
    dot: 'bg-orange-500',
  },
];

const EPIC_FIXED_INDEX: Record<string, number> = {
  DRE_SEAAL: 0,
  ASROUT: 3,
  EDEVAL: 2,
  DTP: 4,
  EXTRANET: 1,
  NETCOM: 6,
  COMMUNES: 7,
  ERMA: 5,
  HU: 0,
  SONELGAZ: 3,
};

export function getEpicColorClasses(
  epic: string | null | undefined,
  isDark: boolean
): { badge: string; dot: string } {
  const key = (epic || '').trim().toUpperCase();
  let idx = EPIC_FIXED_INDEX[key];
  if (idx === undefined) {
    let hash = 0;
    for (let i = 0; i < key.length; i += 1) {
      hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
    }
    idx = hash % EPIC_PALETTE.length;
  }
  const entry = EPIC_PALETTE[idx] ?? EPIC_PALETTE[0];
  return {
    badge: isDark ? entry.dark : entry.light,
    dot: entry.dot,
  };
}

export interface AnomalyReadModel {
  domainLabel: string;
  subTypeLabel: string;
  epicLabel: string;
  gpsLabel: string | null;
  mapsUrl: string | null;
  safeSourceUrl: string | null;
  dateLabel: string;
}

export function buildAnomalyReadModel(
  item: AnomalyRecord,
  domains: AnomalyDomainMeta[],
  anomalyTypes: AnomalyTypeMeta[],
  isAr: boolean
): AnomalyReadModel {
  const domainMeta =
    item.domaineOrdre != null
      ? domains.find((d) => d.ordre === item.domaineOrdre)
      : undefined;
  const typeMeta = anomalyTypes.find((tp) => tp.id === item.type);

  const domainLabel = isAr
    ? item.domaineAr || domainMeta?.domaineAr || domainMeta?.labelFr || typeMeta?.labelAr || typeMeta?.labelFr || ''
    : domainMeta?.labelFr || item.domaineAr || domainMeta?.domaineAr || typeMeta?.labelFr || typeMeta?.labelAr || '';

  const subTypeFromDomain =
    item.subTypeAr && domainMeta
      ? domainMeta.types.find((sub) => sub.labelAr === item.subTypeAr)
      : undefined;

  const subTypeLabel = isAr
    ? item.subTypeAr || typeMeta?.labelAr || typeMeta?.labelFr || item.type || ''
    : subTypeFromDomain?.labelFr || item.subTypeAr || typeMeta?.labelFr || typeMeta?.labelAr || item.type || '';

  return {
    domainLabel: domainLabel.trim(),
    subTypeLabel: subTypeLabel.trim(),
    epicLabel: (item.epic || '—').trim(),
    gpsLabel: formatGpsCoords(item.coordinates),
    mapsUrl: getGoogleMapsUrl(item.coordinates),
    safeSourceUrl: isSafeHttpUrl(item.sourceUrl) ? item.sourceUrl!.trim() : null,
    dateLabel: formatAnomalyDateLabel(item.reportedAt, isAr),
  };
}

export interface MonthlyBucket {
  key: string; // YYYY-MM
  label: string; // e.g., "oct." or "oct. 26"
  fullLabel: string; // e.g., "octobre 2026"
  reported: number;
  treated: number;
  untreated: number;
  captured: number;
  rate: number;
}

export function buildMonthlyBuckets(
  anomalies: AnomalyRecord[],
  isAr: boolean,
  maxMonths = 12
): MonthlyBucket[] {
  const map = new Map<
    string,
    { reported: number; treated: number; untreated: number; captured: number }
  >();

  for (const a of anomalies) {
    const iso =
      parseFrDateToIso(a.reportedAt) ??
      (a.createdAt ? parseFrDateToIso(a.createdAt.slice(0, 10)) : null);
    if (!iso || iso.length < 7) continue;
    const monthKey = iso.slice(0, 7);
    let bucket = map.get(monthKey);
    if (!bucket) {
      bucket = { reported: 0, treated: 0, untreated: 0, captured: 0 };
      map.set(monthKey, bucket);
    }
    bucket.reported += 1;
    const state = getDirectionStatusBucket(a);
    if (state === 'treated') bucket.treated += 1;
    else if (state === 'captured') bucket.captured += 1;
    else bucket.untreated += 1;
  }

  const locale = isAr ? 'ar-DZ' : 'fr-FR';
  const shortFmt = getFormatter(locale, 'month-short', {
    month: 'short',
  });
  const fullFmt = getFormatter(locale, 'month-full', {
    month: 'long',
    year: 'numeric',
  });

  const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
  const sliced = sortedKeys.slice(-maxMonths);
  const yearsCount = new Set(sliced.map((k) => k.slice(0, 4))).size;

  return sliced.map((key) => {
    const [y, m] = key.split('-').map(Number);
    const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, 15));
    const entry = map.get(key)!;
    const shortName = shortFmt.format(dt);
    const label = yearsCount > 1 ? `${shortName} ${String(y).slice(-2)}` : shortName;
    const fullLabel = fullFmt.format(dt);
    return {
      key,
      label,
      fullLabel,
      reported: entry.reported,
      treated: entry.treated,
      untreated: entry.untreated,
      captured: entry.captured,
      rate: entry.reported > 0 ? Math.round((entry.treated / entry.reported) * 100) : 0,
    };
  });
}

export function buildDailyBuckets(
  anomalies: AnomalyRecord[],
  isAr: boolean,
  maxDays = 14
): MonthlyBucket[] {
  const map = new Map<
    string,
    { reported: number; treated: number; untreated: number; captured: number }
  >();

  for (const a of anomalies) {
    const iso =
      parseFrDateToIso(a.reportedAt) ??
      (a.createdAt ? parseFrDateToIso(a.createdAt.slice(0, 10)) : null);
    if (!iso || iso.length < 10) continue;
    const dayKey = iso.slice(0, 10);
    let bucket = map.get(dayKey);
    if (!bucket) {
      bucket = { reported: 0, treated: 0, untreated: 0, captured: 0 };
      map.set(dayKey, bucket);
    }
    bucket.reported += 1;
    const state = getDirectionStatusBucket(a);
    if (state === 'treated') bucket.treated += 1;
    else if (state === 'captured') bucket.captured += 1;
    else bucket.untreated += 1;
  }

  const locale = isAr ? 'ar-DZ' : 'fr-FR';
  const shortFmt = getFormatter(locale, 'day-short', {
    day: 'numeric',
    month: 'short',
  });
  const fullFmt = getFormatter(locale, 'day-full', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
  const sliced = sortedKeys.slice(-maxDays);

  return sliced.map((key) => {
    const [y, m, d] = key.split('-').map(Number);
    const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
    const entry = map.get(key)!;
    return {
      key,
      label: shortFmt.format(dt),
      fullLabel: fullFmt.format(dt),
      reported: entry.reported,
      treated: entry.treated,
      untreated: entry.untreated,
      captured: entry.captured,
      rate: entry.reported > 0 ? Math.round((entry.treated / entry.reported) * 100) : 0,
    };
  });
}
