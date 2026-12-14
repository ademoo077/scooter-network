import { PrintPaperFormat } from './printFormat';

export interface ExportPdfOptions {
  filename: string;
  paperFormat: PrintPaperFormat;
  backgroundColor?: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Renders the printable report DOM sheet to a clean multi-page PDF using
 * html-to-image (Tailwind v4 oklch safe) and jsPDF without opening the
 * system print dialog.
 */
export async function exportElementToPdf(
  element: HTMLElement,
  options: ExportPdfOptions
): Promise<void> {
  const [{ toPng }, { jsPDF }] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
  ]);
  const { filename, paperFormat, backgroundColor = '#ffffff' } = options;

  const dataUrl = await toPng(element, {
    pixelRatio: 2,
    backgroundColor,
    cacheBust: true,
    skipFonts: true,
    fontEmbedCSS: '/* pdf-export */',
    filter: (node) => {
      if (node instanceof HTMLElement && node.classList.contains('no-print')) {
        return false;
      }
      return true;
    },
  });

  const img = await loadImage(dataUrl);
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: paperFormat,
    compress: true,
  });

  const pageWidthMm = pdf.internal.pageSize.getWidth();
  const pageHeightMm = pdf.internal.pageSize.getHeight();
  const totalRenderedHeightMm = (img.height * pageWidthMm) / img.width;

  if (totalRenderedHeightMm <= pageHeightMm + 0.5) {
    pdf.addImage(
      dataUrl,
      'PNG',
      0,
      0,
      pageWidthMm,
      totalRenderedHeightMm,
      undefined,
      'FAST'
    );
  } else {
    // Slice vertically into crisp page-sized canvases so multi-page reports never distort
    const pageCanvasHeightPx = Math.floor(
      (img.width * pageHeightMm) / pageWidthMm
    );
    let offsetY = 0;
    let pageIndex = 0;

    while (offsetY < img.height) {
      const sliceHeightPx = Math.min(pageCanvasHeightPx, img.height - offsetY);
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = sliceHeightPx;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Impossible d’initialiser le contexte canvas PDF.');
      }
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(
        img,
        0,
        offsetY,
        img.width,
        sliceHeightPx,
        0,
        0,
        img.width,
        sliceHeightPx
      );

      if (pageIndex > 0) {
        pdf.addPage(paperFormat, 'portrait');
      }
      const sliceHeightMm = (sliceHeightPx * pageWidthMm) / img.width;
      pdf.addImage(
        canvas.toDataURL('image/png'),
        'PNG',
        0,
        0,
        pageWidthMm,
        sliceHeightMm,
        undefined,
        'FAST'
      );

      offsetY += sliceHeightPx;
      pageIndex += 1;
    }
  }

  const safeName = filename.toLowerCase().endsWith('.pdf')
    ? filename
    : `${filename}.pdf`;
  pdf.save(safeName);
}
