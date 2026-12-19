import crypto from 'crypto';
import path from 'path';

const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');
const ephemeralAnalyticsSalt = crypto.randomBytes(32).toString('hex');

const KNOWN_WEAK_SECRET_EXAMPLES = new Set([
  'remplacez-par-un-secret-aleatoire-de-64-caracteres',
  'remplacez-par-un-sel-aleatoire-de-64-caracteres',
  'wilaya-alger-lan-secret-change-me-2026',
  'change-me',
  'changeme',
  'secret',
  'jwt_secret',
  'analytics_salt',
  'dev-secret',
  'postgres',
  'dexdexdex1',
]);

export function isWeakOrExampleSecret(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 32) return true;
  const lower = trimmed.toLowerCase();
  if (KNOWN_WEAK_SECRET_EXAMPLES.has(lower)) return true;
  if (lower.startsWith('remplacez-') || lower.includes('change-me')) return true;
  return false;
}

/**
 * Normalise une origine HTTP(S) de configuration.
 *
 * Une valeur vide, relative ou malformee (ex. "https://" lorsque DOMAIN n'est
 * pas defini) est ignoree au lieu de produire des URL publiques cassees dans
 * robots.txt, sitemap.xml ou les metadonnees Open Graph.
 */
export function normalizeHttpOrigin(value: string | undefined | null): string {
  const raw = (value || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    if (!parsed.hostname) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

export function validateProductionConfig(overrideDatabaseUrl?: string): void {
  if (process.env.NODE_ENV !== 'production') return;

  const dbUrl = (
    overrideDatabaseUrl !== undefined
      ? overrideDatabaseUrl
      : process.env.DATABASE_URL
  )?.trim();
  if (!dbUrl) {
    throw new Error(
      '[CONFIG] DATABASE_URL est requis en production (NODE_ENV=production).'
    );
  }

  const rawJwtSecret = process.env.JWT_SECRET?.trim() || '';
  if (!rawJwtSecret || isWeakOrExampleSecret(rawJwtSecret)) {
    throw new Error(
      '[CONFIG] JWT_SECRET absent, trop court (< 32 caractères) ou égal à un exemple connu en production.'
    );
  }

  const rawAnalyticsSalt = process.env.ANALYTICS_SALT?.trim() || '';
  if (!rawAnalyticsSalt || isWeakOrExampleSecret(rawAnalyticsSalt)) {
    throw new Error(
      '[CONFIG] ANALYTICS_SALT absent, trop court (< 32 caractères) ou égal à un exemple connu en production.'
    );
  }
}

export function getServerConfig() {
  const isProd = process.env.NODE_ENV === 'production';
  const databaseUrl =
    process.env.DATABASE_URL?.trim() ||
    (isProd ? '' : 'postgres://postgres:postgres@localhost:5432/untitled');
  const uploadDir = path.resolve(
    process.cwd(),
    process.env.UPLOAD_DIR?.trim() || './data/uploads'
  );
  const legacyUploadDir = process.env.LEGACY_UPLOAD_DIR?.trim()
    ? path.resolve(process.cwd(), process.env.LEGACY_UPLOAD_DIR.trim())
    : '';
  const jwtSecret =
    process.env.JWT_SECRET?.trim() || (isProd ? '' : ephemeralJwtSecret);
  const analyticsSalt =
    process.env.ANALYTICS_SALT?.trim() || (isProd ? '' : ephemeralAnalyticsSalt);
  const adminInitialPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim() || '';
  const port = Number(process.env.PORT) || 3000;
  // Origine canonique valide uniquement (ex. https://scooter.example.org).
  // En cas de valeur invalide, resolvePublicOrigin retombe sur les en-tetes
  // de la requete (reverse proxy) au lieu de fabriquer "https:/...".
  const appUrl = normalizeHttpOrigin(process.env.APP_URL);
  const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => normalizeHttpOrigin(s))
    .filter(Boolean);
  const forceHttpsEnv = process.env.FORCE_HTTPS?.trim().toLowerCase();
  const forceHttps =
    forceHttpsEnv === 'true'
      ? true
      : forceHttpsEnv === 'false'
        ? false
        : null;

  return {
    port,
    databaseUrl,
    uploadDir,
    legacyUploadDir,
    jwtSecret,
    analyticsSalt,
    adminInitialPassword,
    appUrl,
    allowedOrigins,
    forceHttps,
  };
}
