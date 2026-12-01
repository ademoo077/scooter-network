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
  },
};

export function buildPrintPageStyleCss(format: PrintPaperFormat): string {
  const dims = PAPER_DIMENSIONS[format];
  return `
@page {
  size: ${dims.cssSize};
  margin: 0;
}
@media print {
  html,
  body {
    width: ${dims.widthPx}px !important;
  }
  .print-only-sheet {
    width: ${dims.widthPx}px !important;
    min-height: ${dims.minHeightPx}px !important;
    padding: ${dims.paddingCss} !important;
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
