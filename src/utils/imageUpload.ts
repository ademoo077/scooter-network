import exifr from 'exifr';

/**
 * Extracts GPS coordinates from a camera/gallery photo's EXIF metadata when available.
 */
export async function extractExifGps(
  file: File
): Promise<{ lat: number; lng: number } | null> {
  try {
    const gps = await exifr.gps(file);
    if (
      gps &&
      typeof gps.latitude === 'number' &&
      typeof gps.longitude === 'number' &&
      Number.isFinite(gps.latitude) &&
      Number.isFinite(gps.longitude)
    ) {
      return { lat: gps.latitude, lng: gps.longitude };
    }
    return null;
  } catch {
    return null;
  }
}

function isHeicLikeFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  if (type === 'image/heic' || type === 'image/heif') return true;
  const name = (file.name || '').toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

function drawSourceToJpegDataUrl(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxDimension: number,
  quality: number
): string | null {
  const safeMax = Math.min(maxDimension, 2048);
  const scale = Math.min(1, safeMax / Math.max(width || 1, height || 1));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(source, 0, 0, targetW, targetH);
  try {
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return null;
  }
}

/**
 * Reads an uploaded image File and returns a compressed JPEG data URL
 * so before/after treatment photos fit comfortably in offline storage and uploads
 * across iOS (including 48MP / HEIC via Safari WebKit) and Android.
 */
export async function readImageAsCompressedDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.78
): Promise<string> {
  // Fast low-memory path via createImageBitmap (respects EXIF orientation cleanly)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      try {
        const encoded = drawSourceToJpegDataUrl(
          bitmap,
          bitmap.width,
          bitmap.height,
          maxDimension,
          quality
        );
        if (encoded) return encoded;
      } finally {
        if (typeof bitmap.close === 'function') {
          bitmap.close();
        }
      }
    } catch {
      // Fallback to <img> + object URL / FileReader below
    }
  }

  const canObjectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  if (canObjectUrl) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const encoded = await new Promise<string | null>((resolve) => {
        const img = new Image();
        img.onload = () => {
          resolve(
            drawSourceToJpegDataUrl(
              img,
              img.naturalWidth || img.width,
              img.naturalHeight || img.height,
              maxDimension,
              quality
            )
          );
        };
        img.onerror = () => resolve(null);
        img.src = objectUrl;
      });
      if (encoded) return encoded;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  if (isHeicLikeFile(file)) {
    throw new Error(
      'Photo HEIC non prise en charge sur ce navigateur. Prenez la photo avec l’appareil ou activez « Le plus compatible » (JPEG) dans Réglages iPhone → Appareil photo → Formats.'
    );
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(new Error('Impossible de lire le fichier image.'));
    reader.onload = () => {
      const rawUrl = reader.result;
      if (typeof rawUrl !== 'string') {
        reject(new Error('Format de fichier non pris en charge.'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        const encoded = drawSourceToJpegDataUrl(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          maxDimension,
          quality
        );
        resolve(encoded ?? rawUrl);
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/** Converts a JPEG data URL back to a Blob for multipart photo uploads. */
export function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(',');
  const mimeMatch = meta?.match(/data:([^;]+);base64/);
  const mime = mimeMatch?.[1] ?? 'image/jpeg';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}
