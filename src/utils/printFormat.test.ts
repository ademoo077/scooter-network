import { describe, expect, it } from 'vitest';
import {
  buildPrintPageStyleCss,
  PAPER_DIMENSIONS,
} from './printFormat';

describe('printFormat', () => {
  it('defines exact portrait pixel & mm dimensions for A4 and A5', () => {
    expect(PAPER_DIMENSIONS.a4.widthPx).toBe(794);
    expect(PAPER_DIMENSIONS.a4.minHeightPx).toBe(1123);
    expect(PAPER_DIMENSIONS.a4.cssSize).toBe('A4 portrait');

    expect(PAPER_DIMENSIONS.a5.widthPx).toBe(559);
    expect(PAPER_DIMENSIONS.a5.minHeightPx).toBe(794);
    expect(PAPER_DIMENSIONS.a5.cssSize).toBe('A5 portrait');
  });

  it('outputs proper @page size and media print width for A5 and A4', () => {
    const cssA5 = buildPrintPageStyleCss('a5');
    expect(cssA5).toContain('size: A5 portrait;');
    expect(cssA5).toContain('width: 559px !important;');
    expect(cssA5).toContain('min-height: 794px !important;');

    const cssA4 = buildPrintPageStyleCss('a4');
    expect(cssA4).toContain('size: A4 portrait;');
    expect(cssA4).toContain('width: 794px !important;');
  });
});
