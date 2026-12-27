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

  it('outputs @page size and margins so every printed sheet has margins', () => {
    const cssA5 = buildPrintPageStyleCss('a5');
    expect(cssA5).toContain('size: A5 portrait;');
    expect(cssA5).toContain('margin: 7mm;');
    expect(cssA5).toContain('min-height: 0 !important;');

    const cssA4 = buildPrintPageStyleCss('a4');
    expect(cssA4).toContain('size: A4 portrait;');
    expect(cssA4).toContain('margin: 10mm;');
    expect(cssA4).toContain('width: 100% !important;');
  });
});
