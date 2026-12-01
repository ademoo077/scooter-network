import crypto from 'crypto';
import path from 'path';

const ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');

export function getServerConfig() {
  const databaseUrl =
    process.env.DATABASE_URL?.trim() ||
    'postgres://postgres:postgres@localhost:5432/untitled';
  const uploadDir = path.resolve(
    process.cwd(),
    process.env.UPLOAD_DIR?.trim() || './data/uploads'
  );
  const legacyUploadDir = process.env.LEGACY_UPLOAD_DIR?.trim()
    ? path.resolve(process.cwd(), process.env.LEGACY_UPLOAD_DIR.trim())
    : 'C:\\Users\\pc\\Desktop\\reseux socieux app\\data\\uploads';
  const jwtSecret = process.env.JWT_SECRET?.trim() || ephemeralJwtSecret;
  const adminInitialPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim() || '';
  const port = Number(process.env.PORT) || 3000;
  const appUrl = process.env.APP_URL?.trim() || '';

  return {
    port,
    databaseUrl,
    uploadDir,
    legacyUploadDir,
    jwtSecret,
    adminInitialPassword,
    appUrl,
  };
}
