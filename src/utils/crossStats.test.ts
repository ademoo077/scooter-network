import { describe, expect, it } from 'vitest';
import { buildInitialAnomalies } from '../data/initialSeedData';
import {
  buildCrossTabReport,
  createDefaultStatsConfig,
  formatCrossTabCsv,
  formatCrossTabHtml,
  formatCrossTabJson,
} from './crossStats';

describe('crossStats', () => {
  it('preserves exact totals across circonscription x epic', () => {
    const s48 = buildInitialAnomalies().filter((a) => a.week === 'S48');
    const result = buildCrossTabReport(s48, createDefaultStatsConfig());

    expect(result.grandTotal.reported).toBe(99);
    expect(result.grandTotal.treated).toBe(26);

    const rowSum = result.rows.reduce((sum, r) => sum + r.reported, 0);
    const colSum = result.columns.reduce((sum, c) => sum + c.reported, 0);
    expect(rowSum).toBe(99);
    expect(colSum).toBe(99);
  });

  it('handles commune x domaine with overflow bucketing accurately', () => {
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
    expect(rowSumTreated).toBe(result.grandTotal.treated);
    expect(colSumTreated).toBe(result.grandTotal.treated);

    for (const row of result.rows) {
      const cellSum = result.columns.reduce(
        (sum, col) => sum + (row.cells[col.key]?.reported ?? 0),
        0
      );
      expect(cellSum).toBe(row.reported);
    }
  });

  it('produces valid CSV, HTML, and JSON exports', () => {
    const s48 = buildInitialAnomalies().filter((a) => a.week === 'S48');
    const cross = buildCrossTabReport(s48, {
      ...createDefaultStatsConfig(),
      rowDimension: 'epic',
      colDimension: 'type',
    });

    const csv = formatCrossTabCsv(cross);
    expect(csv).toContain('TOTAL GÉNÉRAL');
    expect(csv).toContain(';"99";"26";');

    const html = formatCrossTabHtml(
      cross,
      'Rapport EPIC x Type',
      'S48 (22 – 28 Novembre 2026)'
    );
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('Rapport EPIC x Type');

    const json = JSON.parse(
      formatCrossTabJson(cross, 'Rapport EPIC x Type', 'S48')
    );
    expect(json.grandTotal.reported).toBe(99);
    expect(json.rowDimension).toBe('epic');
    expect(json.colDimension).toBe('type');
  });
});
