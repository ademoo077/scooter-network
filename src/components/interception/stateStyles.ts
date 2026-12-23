import type { CSSProperties } from 'react';
import type { AnomalyRecord } from '../../types/anomaly';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Radio,
  type LucideIcon,
} from 'lucide-react';

export type InterceptionStateKey =
  | 'treated'
  | 'signalement_untreated'
  | 'interception'
  | 'in_progress';

export interface InterceptionStateMeta {
  key: InterceptionStateKey;
  labelFr: string;
  labelAr: string;
  shortFr: string;
  shortAr: string;
  Icon: LucideIcon;
  hex: string;
  borderStartDark: string;
  borderStartLight: string;
  badgeDark: string;
  badgeLight: string;
  dotClass: string;
  barClass: string;
  textDark: string;
  textLight: string;
  activeChipDark: string;
  activeChipLight: string;
}

export const INTERCEPTION_STATE_ORDER: InterceptionStateKey[] = [
  'interception',
  'signalement_untreated',
  'in_progress',
  'treated',
];

export const INTERCEPTION_STATE_META: Record<
  InterceptionStateKey,
  InterceptionStateMeta
> = {
  treated: {
    key: 'treated',
    labelFr: 'Traité',
    labelAr: 'تمت المعالجة',
    shortFr: 'Traités',
    shortAr: 'معالجة',
    Icon: CheckCircle2,
    hex: '#10b981',
    borderStartDark: 'border-s-4 border-s-emerald-500',
    borderStartLight: 'border-s-4 border-s-emerald-600',
    badgeDark:
      'border border-emerald-500/35 bg-emerald-500/12 text-emerald-300',
    badgeLight:
      'border border-emerald-300 bg-emerald-50 text-emerald-800',
    dotClass: 'bg-emerald-500',
    barClass: 'bg-emerald-500',
    textDark: 'text-emerald-400',
    textLight: 'text-emerald-700',
    activeChipDark:
      'border-emerald-500/60 bg-emerald-500/15 text-emerald-200',
    activeChipLight:
      'border-emerald-600 bg-emerald-50 text-emerald-900',
  },
  signalement_untreated: {
    key: 'signalement_untreated',
    labelFr: 'Signalement non traité',
    labelAr: 'بلاغ غير معالج',
    shortFr: 'Non traités',
    shortAr: 'غير معالجة',
    Icon: AlertCircle,
    hex: '#f43f5e',
    borderStartDark: 'border-s-4 border-s-rose-500',
    borderStartLight: 'border-s-4 border-s-rose-600',
    badgeDark: 'border border-rose-500/35 bg-rose-500/12 text-rose-300',
    badgeLight: 'border border-rose-300 bg-rose-50 text-rose-800',
    dotClass: 'bg-rose-500',
    barClass: 'bg-rose-500',
    textDark: 'text-rose-400',
    textLight: 'text-rose-700',
    activeChipDark: 'border-rose-500/60 bg-rose-500/15 text-rose-200',
    activeChipLight: 'border-rose-600 bg-rose-50 text-rose-900',
  },
  interception: {
    key: 'interception',
    labelFr: 'Interception',
    labelAr: 'اعتراض',
    shortFr: 'Interceptions',
    shortAr: 'اعتراضات',
    Icon: Radio,
    hex: '#f59e0b',
    borderStartDark: 'border-s-4 border-s-amber-500',
    borderStartLight: 'border-s-4 border-s-amber-500',
    badgeDark: 'border border-amber-500/35 bg-amber-500/12 text-amber-300',
    badgeLight: 'border border-amber-300 bg-amber-50 text-amber-800',
    dotClass: 'bg-amber-500',
    barClass: 'bg-amber-500',
    textDark: 'text-amber-400',
    textLight: 'text-amber-700',
    activeChipDark: 'border-amber-500/60 bg-amber-500/15 text-amber-200',
    activeChipLight: 'border-amber-600 bg-amber-50 text-amber-900',
  },
  in_progress: {
    key: 'in_progress',
    labelFr: 'En cours',
    labelAr: 'قيد المعالجة',
    shortFr: 'En cours',
    shortAr: 'قيد المعالجة',
    Icon: Clock,
    hex: '#38bdf8',
    borderStartDark: 'border-s-4 border-s-sky-500',
    borderStartLight: 'border-s-4 border-s-sky-600',
    badgeDark: 'border border-sky-500/35 bg-sky-500/12 text-sky-300',
    badgeLight: 'border border-sky-300 bg-sky-50 text-sky-800',
    dotClass: 'bg-sky-500',
    barClass: 'bg-sky-500',
    textDark: 'text-sky-400',
    textLight: 'text-sky-700',
    activeChipDark: 'border-sky-500/60 bg-sky-500/15 text-sky-200',
    activeChipLight: 'border-sky-600 bg-sky-50 text-sky-900',
  },
};

export function getInterceptionVisualState(
  anomaly: Pick<AnomalyRecord, 'status' | 'reportNature'>
): InterceptionStateKey {
  if (anomaly.status === 'treated') return 'treated';
  if (anomaly.status === 'in_progress') return 'in_progress';
  if (anomaly.reportNature === 'interception') return 'interception';
  return 'signalement_untreated';
}

export function parseAnomalyTimestampMs(
  anomaly: Pick<AnomalyRecord, 'createdAt' | 'reportedAt' | 'updatedAt'>
): number | null {
  if (anomaly.createdAt) {
    const ms = Date.parse(anomaly.createdAt);
    if (Number.isFinite(ms)) return ms;
  }
  const raw = anomaly.reportedAt?.trim();
  if (raw) {
    // Support DD/MM/YYYY
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
    if (m) {
      const d = Number(m[1]);
      const mo = Number(m[2]) - 1;
      const y = Number(m[3]);
      const dt = new Date(y, mo, d, 12, 0, 0);
      if (Number.isFinite(dt.getTime())) return dt.getTime();
    }
    const iso = Date.parse(raw);
    if (Number.isFinite(iso)) return iso;
  }
  if (anomaly.updatedAt) {
    const ms = Date.parse(anomaly.updatedAt);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

export function formatAnomalyAge(
  anomaly: Pick<AnomalyRecord, 'createdAt' | 'reportedAt' | 'updatedAt'>,
  isAr: boolean,
  nowMs: number = Date.now()
): { label: string; hours: number; days: number } {
  const ts = parseAnomalyTimestampMs(anomaly);
  if (ts === null) return { label: '—', hours: 0, days: 0 };
  const diffMs = Math.max(0, nowMs - ts);
  const hours = diffMs / (1000 * 60 * 60);
  const days = Math.floor(hours / 24);
  if (hours < 1) {
    const mins = Math.max(1, Math.round(diffMs / 60000));
    return {
      label: isAr ? `${mins} د` : `${mins} min`,
      hours,
      days: 0,
    };
  }
  if (hours < 24) {
    const h = Math.floor(hours);
    return {
      label: isAr ? `${h} س` : `${h} h`,
      hours,
      days: 0,
    };
  }
  return {
    label: isAr ? `${days} ي` : `${days} j`,
    hours,
    days,
  };
}

export function formatShortDate(
  raw: string | null | undefined,
  isAr: boolean
): string {
  if (!raw) return '—';
  const trimmed = raw.trim();
  const frMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (frMatch) {
    return `${frMatch[1].padStart(2, '0')}/${frMatch[2].padStart(2, '0')}/${frMatch[3]}`;
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return trimmed;
  return new Date(ms).toLocaleDateString(isAr ? 'ar-DZ' : 'fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatSocialPlatformLabel(platform?: string): string {
  switch (platform) {
    case 'facebook':
      return 'Facebook';
    case 'instagram':
      return 'Instagram';
    case 'tiktok':
      return 'TikTok';
    case 'x':
      return 'X';
    case 'autre':
      return 'Autre';
    default:
      return 'Réseau social';
  }
}

export function normalizeSocialUrlClient(raw: string): string {
  try {
    const u = new URL(raw.trim());
    const host = u.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const path = u.pathname.replace(/\/+$/, '');
    const keepParams = new URLSearchParams();
    for (const key of ['story_fbid', 'fbid', 'id', 'v']) {
      const val = u.searchParams.get(key);
      if (val) keepParams.set(key, val);
    }
    const q = keepParams.toString();
    return `${host}${path}${q ? `?${q}` : ''}`.toLowerCase();
  } catch {
    return raw.trim().toLowerCase().replace(/\/+$/, '');
  }
}

/**
 * Shared Direction-inspired glass surface & control classes for /interception.
 * Uses crisp solid surfaces on mobile (fast GPU compositing) and glass backdrop-blur on desktop (lg:).
 */
export const INTERCEPT_CARD_CONTENT_VISIBILITY: CSSProperties = {
  contentVisibility: 'auto',
  containIntrinsicSize: '0 84px',
};

export function getInterceptSurfaceClass(darkMode: boolean, interactive = false): string {
  const base = darkMode
    ? 'rounded-2xl border border-white/[0.09] bg-[#09182b] lg:bg-[#09182b]/84 lg:backdrop-blur-md shadow-[0_8px_24px_-16px_rgba(0,0,0,0.7)] text-slate-50'
    : 'rounded-2xl border border-slate-200/90 bg-white lg:bg-white/90 lg:backdrop-blur-md shadow-[0_6px_20px_-14px_rgba(11,58,143,0.14)] text-slate-950';
  if (!interactive) return base;
  return `${base} transition-colors duration-150 ease-out motion-reduce:transition-none ${
    darkMode
      ? 'hover:border-[#7aa7ff]/35 hover:bg-[#0c2038] lg:hover:bg-[#0c2038]/90'
      : 'hover:border-[#0b3a8f]/35 hover:bg-slate-50/60 lg:hover:bg-white'
  }`;
}

export function getInterceptInputClass(darkMode: boolean): string {
  return darkMode
    ? 'min-h-10 rounded-xl border border-white/[0.14] bg-[#050f1e]/85 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-400/80 focus:border-[#7aa7ff] focus:outline-none focus:ring-2 focus:ring-[#7aa7ff]/25 transition-all duration-150'
    : 'min-h-10 rounded-xl border border-slate-300/90 bg-white/95 px-3 py-2 text-sm text-slate-950 placeholder:text-slate-400 focus:border-[#0b3a8f] focus:outline-none focus:ring-2 focus:ring-[#0b3a8f]/15 transition-all duration-150';
}

export function getInterceptSelectClass(darkMode: boolean): string {
  return darkMode
    ? 'min-h-9 rounded-xl border border-white/[0.13] bg-[#050f1e]/85 px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-[#7aa7ff] focus:outline-none focus:ring-2 focus:ring-[#7aa7ff]/25 transition-all duration-150'
    : 'min-h-9 rounded-xl border border-slate-300/90 bg-white/95 px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-[#0b3a8f] focus:outline-none focus:ring-2 focus:ring-[#0b3a8f]/15 transition-all duration-150';
}

export function parseExactIsoTimestampMs(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}/.test(trimmed)) return null;
  const ms = Date.parse(trimmed);
  return Number.isFinite(ms) ? ms : null;
}

export function formatAvgDelayLabel(avgHours: number, isAr: boolean): string {
  if (avgHours < 1) {
    const mins = Math.max(1, Math.round(avgHours * 60));
    return isAr ? `${mins} د` : `${mins} min`;
  }
  if (avgHours < 48) {
    return isAr
      ? `${avgHours.toFixed(1).replace('.', ',')} س`
      : `${avgHours.toFixed(1).replace('.', ',')} h`;
  }
  const days = avgHours / 24;
  return isAr
    ? `${days.toFixed(1).replace('.', ',')} ي`
    : `${days.toFixed(1).replace('.', ',')} j`;
}

