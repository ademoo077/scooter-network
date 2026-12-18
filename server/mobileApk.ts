import fs from 'fs';
import path from 'path';

export interface MobileApkInfo {
  available: boolean;
  filename: string;
  version: string | null;
  sizeBytes: number | null;
  updatedAt: string | null;
  downloadUrl: string;
}

const APK_FILENAME = 'env-reseaux-scooter.apk';

export function getApkCandidates(rootDir: string): string[] {
  return [
    path.resolve(rootDir, 'data', 'apk', APK_FILENAME),
    path.resolve(rootDir, 'public', 'downloads', APK_FILENAME),
  ];
}

export function resolveApkPath(rootDir: string): string | null {
  for (const candidate of getApkCandidates(rootDir)) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // ignore
    }
  }
  return null;
}

function readVersionFromAppJson(rootDir: string): string | null {
  try {
    const raw = fs.readFileSync(path.resolve(rootDir, 'mobile-app', 'app.json'), 'utf-8');
    const parsed = JSON.parse(raw) as { expo?: { version?: string } };
    const v = parsed?.expo?.version;
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

export function getMobileApkInfo(rootDir: string): MobileApkInfo {
  const apkPath = resolveApkPath(rootDir);
  const version = readVersionFromAppJson(rootDir);
  if (!apkPath) {
    return {
      available: false,
      filename: APK_FILENAME,
      version,
      sizeBytes: null,
      updatedAt: null,
      downloadUrl: '/api/mobile/apk',
    };
  }
  const stat = fs.statSync(apkPath);
  return {
    available: true,
    filename: APK_FILENAME,
    version,
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    downloadUrl: '/api/mobile/apk',
  };
}
