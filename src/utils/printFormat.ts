export type PrintPaperFormat = 'a4' | 'a5';

export interface PaperDimensions {
  id: PrintPaperFormat;
  label: string;
  cssSize: string;
  dimensionsMm: string;
  widthPx: number;
  minHeightPx: number;
  paddingCss: string;
  gapPx: number;
  printMarginCss: string;
}

export const PAPER_DIMENSIONS: Record<PrintPaperFormat, PaperDimensions> = {
  a4: {
    id: 'a4',
    label: 'A4',
    cssSize: 'A4 portrait',
    dimensionsMm: '210 × 297 mm',
    widthPx: 794,
    minHeightPx: 1123,
    paddingCss: '28px 34px 24px 34px',
    gapPx: 16,
    printMarginCss: '10mm',
  },
  a5: {
    id: 'a5',
    label: 'A5',
    cssSize: 'A5 portrait',
    dimensionsMm: '148 × 210 mm',
    widthPx: 559,
    minHeightPx: 794,
    paddingCss: '18px 20px 16px 20px',
    gapPx: 12,
    printMarginCss: '7mm',
  },
};

export function buildPrintPageStyleCss(format: PrintPaperFormat): string {
  const dims = PAPER_DIMENSIONS[format];
  // Margins live on @page so every printed sheet gets them, not only the first;
  // the sheet itself then fills the printable width.
  return `
@page {
  size: ${dims.cssSize};
  margin: ${dims.printMarginCss};
}
@media print {
  html,
  body {
    width: auto !important;
  }
  .print-only-sheet {
    width: 100% !important;
    max-width: none !important;
    min-height: 0 !important;
    padding: 0 !important;
  }
}
`.trim();
}

export function applyPrintPageStyle(format: PrintPaperFormat): void {
  if (typeof document === 'undefined') return;
  const styleId = 'dynamic-print-page-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = buildPrintPageStyleCss(format);
}
