import assert from 'node:assert/strict';
import test from 'node:test';
import { buildInitialAnomalies } from '../data/anomaliesData';
import {
  computeReportForDateRange,
  filterRecordsByDateRange,
  getPresetDateRange,
  parseFrDateToIso,
  sortBreakdownRows,
} from './aggregateReport';

test('parseFrDateToIso converts DD/MM/YYYY and preserves ISO dates', () => {
  assert.equal(parseFrDateToIso('29/11/2026'), '2026-11-29');
  assert.equal(parseFrDateToIso('2026-11-27'), '2026-11-27');
  assert.equal(parseFrDateToIso('invalid'), null);
});

test('getPresetDateRange and filterRecordsByDateRange isolate 2-day and 3-day windows', () => {
  const all = buildInitialAnomalies();
  const range3 = getPresetDateRange(all, 3);
  const range2 = getPresetDateRange(all, 2);

  assert.equal(range3.dateFrom, '2026-11-26');
  assert.equal(range3.dateTo, '2026-11-28');
  assert.equal(range2.dateFrom, '2026-11-27');
  assert.equal(range2.dateTo, '2026-11-28');

  const records3 = filterRecordsByDateRange(all, range3.dateFrom, range3.dateTo);
  const records2 = filterRecordsByDateRange(all, range2.dateFrom, range2.dateTo);

  assert.ok(records3.length > 0 && records3.length < all.length);
  assert.ok(records2.length > 0 && records2.length <= records3.length);
  for (const r of records3) {
    const iso = parseFrDateToIso(r.reportedAt)!;
    assert.ok(iso >= '2026-11-26' && iso <= '2026-11-28');
  }
});

test('computeReportForDateRange aggregates totals consistently and sortBreakdownRows orders correctly', () => {
  const all = buildInitialAnomalies();
  const report = computeReportForDateRange(all, '2026-11-27', '2026-11-29', 'rate_desc');
  assert.equal(report.weekMeta.periodLabel, 'Du 27/11/2026 au 29/11/2026');
  assert.equal(report.treated + report.untreated, report.total);
  assert.ok(report.total > 0);

  const nonZeroCircs = report.byCirconscription.filter((r) => r.reported > 0);
  const sortedAsc = sortBreakdownRows(nonZeroCircs, 'reported_asc');
  for (let i = 1; i < sortedAsc.length; i++) {
    assert.ok(sortedAsc[i].reported >= sortedAsc[i - 1].reported);
  }
});

test('in_progress status is counted separately without altering treatment rate or total invariant', () => {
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
  assert.equal(report.total, 4);
  assert.equal(report.treated, 1);
  assert.equal(report.inProgress, 1);
  assert.equal(report.strictUntreated, 2);
  assert.equal(report.untreated, 3);
  assert.equal(report.treated + report.untreated, report.total);
  assert.equal(report.rate, 25);
});

