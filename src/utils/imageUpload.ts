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

const HEIC_MIMES = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
]);

const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'hevc',
  'hevx',
  'heim',
  'heis',
  'hevm',
  'hevs',
  'mif1',
  'msf1',
]);

function isHeicByMeta(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  if (HEIC_MIMES.has(type)) return true;
  const name = (file.name || '').toLowerCase();
  return name.endsWith('.heic') || name.endsWith('.heif');
}

async function isHeicFile(file: File): Promise<boolean> {
  if (isHeicByMeta(file)) return true;
  try {
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    if (head.length < 12) return false;
    const ftyp = String.fromCharCode(head[4], head[5], head[6], head[7]);
    if (ftyp !== 'ftyp') return false;
    const brand = String.fromCharCode(head[8], head[9], head[10], head[11]).toLowerCase();
    return HEIC_BRANDS.has(brand);
  } catch {
    return false;
  }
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

async function decodeBlobToJpegDataUrl(
  blob: Blob,
  maxDimension: number,
  quality: number
): Promise<string | null> {
  // Fast low-memory path via createImageBitmap (respects EXIF orientation cleanly)
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(blob, {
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
      // Fallback to <img> + object URL below
    }
  }

  const canObjectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
  if (canObjectUrl) {
    const objectUrl = URL.createObjectURL(blob);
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

  return null;
}

async function convertHeicToJpegBlob(
  file: Blob,
  quality: number
): Promise<Blob> {
  const mod = await import('heic2any');
  const converter =
    typeof mod.default === 'function'
      ? mod.default
      : (mod as unknown as typeof mod.default);
  const converted = await converter({
    blob: file,
    toType: 'image/jpeg',
    quality: Math.min(0.92, Math.max(0.6, quality)),
  });
  return Array.isArray(converted) ? converted[0] : converted;
}

/**
 * Reads an uploaded image File and returns a compressed JPEG data URL
 * so before/after treatment photos fit comfortably in offline storage and uploads
 * across iOS (including 48MP / HEIC on both Safari and non-Safari browsers) and Android.
 */
export async function readImageAsCompressedDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.78
): Promise<string> {
  const nativeEncoded = await decodeBlobToJpegDataUrl(
    file,
    maxDimension,
    quality
  );
  if (nativeEncoded) return nativeEncoded;

  // Automatic client-side HEIC/HEIF -> JPEG conversion (works offline & on Chrome/Android/Firefox/Desktop)
  if (await isHeicFile(file)) {
    try {
      const jpegBlob = await convertHeicToJpegBlob(file, quality);
      const encoded = await decodeBlobToJpegDataUrl(
        jpegBlob,
        maxDimension,
        quality
      );
      if (encoded) return encoded;
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () =>
          reject(new Error('Impossible de lire la photo convertie.'));
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            resolve(reader.result);
          } else {
            reject(new Error('Format de fichier non pris en charge.'));
          }
        };
        reader.readAsDataURL(jpegBlob);
      });
    } catch {
      throw new Error(
        'Impossible de convertir cette photo HEIC. Réessayez avec une autre photo ou activez « Le plus compatible » (JPEG) dans Réglages iPhone → Appareil photo → Formats.'
      );
    }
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
