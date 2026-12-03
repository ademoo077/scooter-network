import { WeekId, WeekMeta } from '../types/anomaly';

const DAY_MS = 86_400_000;
const WEEK_MS = 7 * DAY_MS;

// Wilaya d'Alger reporting weeks run Sunday -> Saturday.
// Anchor: S46 starts on Sunday 08/11/2026.
const ANCHOR_SUNDAY_ISO = '2026-11-08';
const ANCHOR_UTC_MS = Date.UTC(2026, 10, 8);
const ANCHOR_WEEK_NUM = 46;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function firstSundayUtcOfYear(year: number): number {
  const jan1 = Date.UTC(year, 0, 1);
  const dow = new Date(jan1).getUTCDay(); // 0 = Sun ... 6 = Sat
  return jan1 + ((7 - dow) % 7) * DAY_MS;
}

export function getTodayIso(refDate: Date = new Date()): string {
  return `${refDate.getFullYear()}-${pad2(refDate.getMonth() + 1)}-${pad2(
    refDate.getDate()
  )}`;
}

export function isoToFrDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatTodayFr(refDate: Date = new Date()): string {
  return isoToFrDate(getTodayIso(refDate));
}

export function parseAnyDateToIso(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const trimmed = rawDate.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(trimmed);
  if (isoMatch) {
    const yyyy = Number(isoMatch[1]);
    const mm = Number(isoMatch[2]);
    const dd = Number(isoMatch[3]);
    const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
    if (
      dt.getUTCFullYear() !== yyyy ||
      dt.getUTCMonth() !== mm - 1 ||
      dt.getUTCDate() !== dd
    ) {
      return null;
    }
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  const frMatch = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(trimmed);
  if (!frMatch) return null;
  const dd = Number(frMatch[1]);
  const mm = Number(frMatch[2]);
  const yyyy = Number(frMatch[3]);
  const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (
    dt.getUTCFullYear() !== yyyy ||
    dt.getUTCMonth() !== mm - 1 ||
    dt.getUTCDate() !== dd
  ) {
    return null;
  }
  return `${String(yyyy).padStart(4, '0')}-${pad2(mm)}-${pad2(dd)}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return isoDate;
  const dt = new Date(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays)
  );
  return dt.toISOString().slice(0, 10);
}

export function getWeekOffsetFromIso(isoDate: string): number {
  const parsed = parseAnyDateToIso(isoDate) ?? ANCHOR_SUNDAY_ISO;
  const [y, m, d] = parsed.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  return Math.floor((utc - ANCHOR_UTC_MS) / WEEK_MS);
}

export function getWeekIdFromOffset(offset: number): WeekId {
  const startUtc = ANCHOR_UTC_MS + offset * WEEK_MS;
  const startYear = new Date(startUtc).getUTCFullYear();
  if (startYear === 2026) {
    const num = ANCHOR_WEEK_NUM + offset;
    return `S${pad2(num)}`;
  }
  const firstSun = firstSundayUtcOfYear(startYear);
  const weekNum = Math.floor((startUtc - firstSun) / WEEK_MS) + 1;
  return `${startYear}-S${pad2(weekNum)}`;
}

export function parseWeekIdToOffset(weekId: string): number | null {
  const trimmed = weekId.trim().toUpperCase();
  const shortMatch = /^S(\d{1,2})$/.exec(trimmed);
  if (shortMatch) {
    const num = Number(shortMatch[1]);
    if (num < 1 || num > 53) return null;
    return num - ANCHOR_WEEK_NUM;
  }
  const yearMatch = /^(\d{4})-S(\d{1,2})$/.exec(trimmed);
  if (yearMatch) {
    const year = Number(yearMatch[1]);
    const num = Number(yearMatch[2]);
    if (year < 2020 || year > 2100 || num < 1 || num > 53) return null;
    const firstSun = firstSundayUtcOfYear(year);
    const startUtc = firstSun + (num - 1) * WEEK_MS;
    return Math.round((startUtc - ANCHOR_UTC_MS) / WEEK_MS);
  }
  return null;
}

export function isValidWeekId(weekId: string): boolean {
  return parseWeekIdToOffset(weekId) !== null;
}

export function getWeekIdForDate(
  rawDate: string,
  fallbackRefDate: Date = new Date()
): WeekId {
  const iso = parseAnyDateToIso(rawDate) ?? getTodayIso(fallbackRefDate);
  return getWeekIdFromOffset(getWeekOffsetFromIso(iso));
}

export function getCurrentWeekId(refDate: Date = new Date()): WeekId {
  return getWeekIdFromOffset(getWeekOffsetFromIso(getTodayIso(refDate)));
}

export function getWeekMetaByOffset(
  offset: number,
  refDate: Date = new Date()
): WeekMeta {
  const todayIso = getTodayIso(refDate);
  const startDate = addDaysIso(ANCHOR_SUNDAY_ISO, offset * 7);
  const endDate = addDaysIso(startDate, 6);
  const id = getWeekIdFromOffset(offset);
  const startYear = Number(startDate.slice(0, 4));
  const weekNum = id.startsWith('S')
    ? Number(id.slice(1))
    : Number(id.split('-S')[1]);
  const label =
    startYear === 2026 ? `Semaine ${weekNum}` : `Semaine ${weekNum} (${startYear})`;
  const periodLabel = `${isoToFrDate(startDate)} → ${isoToFrDate(endDate)}`;
  const shortPeriodLabel = `${startDate.slice(8, 10)}/${startDate.slice(
    5,
    7
  )}–${endDate.slice(8, 10)}/${endDate.slice(5, 7)}`;
  const isCurrent = todayIso >= startDate && todayIso <= endDate;
  const consolidatedDate = isCurrent
    ? isoToFrDate(todayIso)
    : isoToFrDate(endDate);
  const prevId = offset <= 0 ? null : getWeekIdFromOffset(offset - 1);

  return {
    id,
    label,
    periodLabel,
    shortPeriodLabel,
    startDate,
    endDate,
    isCurrent,
    consolidatedDate,
    previousWeekId: prevId,
    previousWeekLabel: prevId,
  };
}

export function getWeekMeta(
  weekId: WeekId,
  refDate: Date = new Date()
): WeekMeta {
  const offset = parseWeekIdToOffset(weekId);
  if (offset !== null) {
    return getWeekMetaByOffset(offset, refDate);
  }
  const todayIso = getTodayIso(refDate);
  return {
    id: weekId,
    label: weekId,
    periodLabel: weekId,
    shortPeriodLabel: weekId,
    startDate: todayIso,
    endDate: todayIso,
    isCurrent: false,
    consolidatedDate: isoToFrDate(todayIso),
    previousWeekId: null,
    previousWeekLabel: null,
  };
}

export function getWeekDateBounds(weekId: WeekId): {
  dateFrom: string;
  dateTo: string;
} {
  const meta = getWeekMeta(weekId);
  return {
    dateFrom: meta.startDate ?? ANCHOR_SUNDAY_ISO,
    dateTo: meta.endDate ?? getTodayIso(),
  };
}

export function getCurrentWeekMeta(refDate: Date = new Date()): WeekMeta {
  return getWeekMetaByOffset(getWeekOffsetFromIso(getTodayIso(refDate)), refDate);
}

/**
 * Generates all Wilaya reporting weeks from S46 (08/11/2026) up through the current
 * calendar week (and any extra weeks found in records), ordered newest-first.
 */
export function getCalendarWeeks(
  refDate: Date = new Date(),
  extraWeekIds: WeekId[] = []
): WeekMeta[] {
  const currentOffset = getWeekOffsetFromIso(getTodayIso(refDate));
  const maxOffset = Math.max(2, currentOffset);
  const offsetSet = new Set<number>();

  for (let off = 0; off <= maxOffset; off++) {
    offsetSet.add(off);
  }
  for (const wid of extraWeekIds) {
    const off = parseWeekIdToOffset(wid);
    if (off !== null) offsetSet.add(off);
  }

  return Array.from(offsetSet)
    .sort((a, b) => b - a)
    .map((off) => getWeekMetaByOffset(off, refDate));
}
