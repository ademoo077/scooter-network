import { describe, expect, it } from 'vitest';
import { buildInitialAnomalies } from '../data/initialSeedData';
import {
  computeReportForDateRange,
  filterRecordsByDateRange,
  getCalendarPresetRange,
  getPresetDateRange,
  parseFrDateToIso,
  sortBreakdownRows,
} from './aggregateReport';
import {
  getCalendarWeeks,
  getCurrentWeekId,
  getWeekIdForDate,
  getWeekMeta,
  isValidWeekId,
} from './weekCalendar';

describe('aggregateReport & weekCalendar', () => {
  it('converts DD/MM/YYYY and preserves ISO dates', () => {
    expect(parseFrDateToIso('29/11/2026')).toBe('2026-11-29');
    expect(parseFrDateToIso('2026-11-27')).toBe('2026-11-27');
    expect(parseFrDateToIso('invalid')).toBeNull();
  });

  it('isolates 2-day and 3-day windows', () => {
    const all = buildInitialAnomalies();
    const range3 = getPresetDateRange(all, 3);
    const range2 = getPresetDateRange(all, 2);

    expect(range3.dateFrom).toBe('2026-11-29');
    expect(range3.dateTo).toBe('2026-12-01');
    expect(range2.dateFrom).toBe('2026-11-30');
    expect(range2.dateTo).toBe('2026-12-01');

    const records3 = filterRecordsByDateRange(all, range3.dateFrom, range3.dateTo);
    const records2 = filterRecordsByDateRange(all, range2.dateFrom, range2.dateTo);

    expect(records3.length).toBeGreaterThan(0);
    expect(records3.length).toBeLessThan(all.length);
    expect(records2.length).toBeGreaterThan(0);
    expect(records2.length).toBeLessThanOrEqual(records3.length);
    for (const r of records3) {
      const iso = parseFrDateToIso(r.reportedAt)!;
      expect(iso >= '2026-11-29' && iso <= '2026-12-01').toBe(true);
    }
  });

  it('aggregates totals consistently and sorts breakdown rows correctly', () => {
    const all = buildInitialAnomalies();
    const report = computeReportForDateRange(all, '2026-11-27', '2026-11-29', 'rate_desc');
    expect(report.weekMeta.periodLabel).toBe('Du 27/11/2026 au 29/11/2026');
    expect(report.treated + report.untreated).toBe(report.total);
    expect(report.total).toBeGreaterThan(0);

    const nonZeroCircs = report.byCirconscription.filter((r) => r.reported > 0);
    const sortedAsc = sortBreakdownRows(nonZeroCircs, 'reported_asc');
    for (let i = 1; i < sortedAsc.length; i++) {
      expect(sortedAsc[i].reported).toBeGreaterThanOrEqual(sortedAsc[i - 1].reported);
    }
  });

  it('counts in_progress separately without altering treatment rate or total invariant', () => {
    const sample = buildInitialAnomalies().slice(0, 4).map((r, idx) => ({
      ...r,
      week: 'S48' as const,
      status:
        idx === 0
          ? ('treated' as const)
          : idx === 1
            ? ('in_progress' as const)
            : ('untreated' as const),
    }));

    const report = computeReportForDateRange(sample, '2026-01-01', '2026-12-31');
    expect(report.total).toBe(4);
    expect(report.treated).toBe(1);
    expect(report.inProgress).toBe(1);
    expect(report.strictUntreated).toBe(2);
    expect(report.untreated).toBe(3);
    expect(report.treated + report.untreated).toBe(report.total);
    expect(report.rate).toBe(25);
  });

  it('handles 03/12/2026 (S49), future weeks, and live presets', () => {
    const ref = new Date(2026, 11, 3, 12, 0, 0);
    expect(getCurrentWeekId(ref)).toBe('S49');
    expect(getWeekIdForDate('03/12/2026')).toBe('S49');
    expect(getWeekIdForDate('2026-11-29')).toBe('S49');
    expect(getWeekIdForDate('2026-11-28')).toBe('S48');
    expect(getWeekIdForDate('2026-12-06')).toBe('S50');
    expect(getWeekIdForDate('2027-01-04')).toBe('2027-S01');

    expect(isValidWeekId('S49')).toBe(true);
    expect(isValidWeekId('2027-S01')).toBe(true);
    expect(isValidWeekId('INVALID')).toBe(false);

    const s49 = getWeekMeta('S49', ref);
    expect(s49.periodLabel).toBe('29/11/2026 → 05/12/2026');
    expect(s49.previousWeekId).toBe('S48');
    expect(s49.isCurrent).toBe(true);
    expect(s49.consolidatedDate).toBe('03/12/2026');

    const weeks = getCalendarWeeks(ref);
    expect(weeks.map((w) => w.id)).toEqual(['S49', 'S48', 'S47', 'S46']);

    const all = buildInitialAnomalies();
    expect(getCalendarPresetRange('today', all, ref)).toEqual({
      dateFrom: '2026-12-03',
      dateTo: '2026-12-03',
    });
    expect(getCalendarPresetRange('last_7_days', all, ref)).toEqual({
      dateFrom: '2026-11-27',
      dateTo: '2026-12-03',
    });
    expect(getCalendarPresetRange('current_month', all, ref)).toEqual({
      dateFrom: '2026-12-01',
      dateTo: '2026-12-03',
    });
    expect(getCalendarPresetRange('previous_month', all, ref)).toEqual({
      dateFrom: '2026-11-01',
      dateTo: '2026-11-30',
    });
  });
});
