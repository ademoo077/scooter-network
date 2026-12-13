import crypto from 'crypto';
import exifr from 'exifr';
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import sharp from 'sharp';

export type AllowedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

export function detectImageMimeFromMagicBytes(
  buf: Buffer
): AllowedImageMime | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  return null;
}

export interface StoredPhotoResult {
  relativeFilePath: string;
  mime: string;
  size: number;
  takenAt: string | null;
  exifLat: number | null;
  exifLng: number | null;
}

export async function processAndSavePhoto(
  rawBuffer: Buffer,
  uploadBaseDir: string
): Promise<StoredPhotoResult> {
  const detectedMime = detectImageMimeFromMagicBytes(rawBuffer);
  if (!detectedMime) {
    throw new Error(
      'Format image invalide : seuls JPEG, PNG et WebP authentiques sont acceptés.'
    );
  }

  let takenAt: string | null = null;
  let exifLat: number | null = null;
  let exifLng: number | null = null;

  try {
    const exif = await exifr.parse(rawBuffer, {
      gps: true,
      exif: true,
    });
    if (exif && typeof exif === 'object') {
      if (
        typeof exif.latitude === 'number' &&
        Number.isFinite(exif.latitude) &&
        typeof exif.longitude === 'number' &&
        Number.isFinite(exif.longitude)
      ) {
        exifLat = exif.latitude;
        exifLng = exif.longitude;
      }
      const rawDate = exif.DateTimeOriginal || exif.CreateDate;
      if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
        takenAt = rawDate.toISOString();
      } else if (typeof rawDate === 'string' && rawDate.trim()) {
        takenAt = rawDate.trim();
      }
    }
  } catch {
    // EXIF optional; ignore malformed EXIF blocks safely
  }

  await fs.mkdir(uploadBaseDir, { recursive: true });
  const filename = `${crypto.randomUUID()}.jpg`;
  const targetAbsPath = path.resolve(uploadBaseDir, filename);
  const resolvedBase = path.resolve(uploadBaseDir);
  if (!targetAbsPath.startsWith(resolvedBase + path.sep)) {
    throw new Error('Chemin de stockage photo invalide.');
  }

  const processed = await sharp(rawBuffer)
    .rotate()
    .resize({
      width: 1600,
      height: 1600,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  await fs.writeFile(targetAbsPath, processed);

  return {
    relativeFilePath: filename,
    mime: 'image/jpeg',
    size: processed.length,
    takenAt,
    exifLat,
    exifLng,
  };
}

export async function saveDataUrlAsPhotoFile(
  dataUrl: string,
  uploadBaseDir: string
): Promise<StoredPhotoResult | null> {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
    dataUrl.trim()
  );
  if (!match) return null;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length === 0) return null;
  return processAndSavePhoto(buf, uploadBaseDir);
}

export function resolveSafeUploadPath(
  uploadBaseDir: string,
  relativeFilePath: string
): string | null {
  const base = path.resolve(uploadBaseDir);
  const resolved = path.resolve(base, path.basename(relativeFilePath));
  if (!resolved.startsWith(base + path.sep)) {
    return null;
  }
  return resolved;
}

export function uploadPathExists(absPath: string): boolean {
  try {
    fsSync.accessSync(absPath);
    return true;
  } catch {
    return false;
  }
}
