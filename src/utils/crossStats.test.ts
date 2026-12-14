import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInitialAnomalies } from '../data/initialSeedData';
import {
  buildCrossTabReport,
  createDefaultStatsConfig,
  formatCrossTabCsv,
  formatCrossTabHtml,
  formatCrossTabJson,
} from './crossStats';

test('buildCrossTabReport preserves exact totals across circonscription x epic', () => {
  const s48 = buildInitialAnomalies().filter((a) => a.week === 'S48');
  const result = buildCrossTabReport(s48, createDefaultStatsConfig());

  assert.equal(result.grandTotal.reported, 99);
  assert.equal(result.grandTotal.treated, 26);

  const rowSum = result.rows.reduce((sum, r) => sum + r.reported, 0);
  const colSum = result.columns.reduce((sum, c) => sum + c.reported, 0);
  assert.equal(rowSum, 99);
  assert.equal(colSum, 99);
});

test('buildCrossTabReport handles commune x domaine with overflow bucketing accurately', () => {
  const s48 = buildInitialAnomalies().filter((a) => a.week === 'S48');
  const result = buildCrossTabReport(s48, {
    enabled: true,
    rowDimension: 'commune',
    colDimension: 'domaine',
    metric: 'treated',
    maxRows: 5,
    maxCols: 3,
    showCrossTable: true,
    showCrossChart: true,
  });

  const rowSumTreated = result.rows.reduce((sum, r) => sum + r.treated, 0);
  const colSumTreated = result.columns.reduce((sum, c) => sum + c.treated, 0);
  assert.equal(rowSumTreated, result.grandTotal.treated);
  assert.equal(colSumTreated, result.grandTotal.treated);

  for (const row of result.rows) {
    const cellSum = result.columns.reduce(
      (sum, col) => sum + (row.cells[col.key]?.reported ?? 0),
      0
    );
    assert.equal(cellSum, row.reported);
  }
});

test('cross-tab export formatters produce valid CSV, HTML, and JSON', () => {
  const s48 = buildInitialAnomalies().filter((a) => a.week === 'S48');
  const cross = buildCrossTabReport(s48, {
    ...createDefaultStatsConfig(),
    rowDimension: 'epic',
    colDimension: 'type',
  });

  const csv = formatCrossTabCsv(cross);
  assert.ok(csv.includes('TOTAL GÉNÉRAL'));
  assert.ok(csv.includes(';"99";"26";'));

  const html = formatCrossTabHtml(
    cross,
    'Rapport EPIC x Type',
    'S48 (22 – 28 Novembre 2026)'
  );
  assert.ok(html.includes('<!doctype html>'));
  assert.ok(html.includes('Rapport EPIC x Type'));

  const json = JSON.parse(
    formatCrossTabJson(cross, 'Rapport EPIC x Type', 'S48')
  );
  assert.equal(json.grandTotal.reported, 99);
  assert.equal(json.rowDimension, 'epic');
  assert.equal(json.colDimension, 'type');
});
