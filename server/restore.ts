import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { createDecipheriv, scryptSync } from 'crypto';
import JSZip from 'jszip';
import { getServerConfig } from './config';
import { openDatabase } from './db';
import { restoreBackupFromZipBuffer } from './backup';

const args = process.argv.slice(2);
const verifyOnly = args.includes('--verify');
const file = args.find((a) => !a.startsWith('--'));

if (!file || !fs.existsSync(file)) {
  console.error('Usage: tsx server/restore.ts <backup.zip.enc> [--verify]');
  process.exit(1);
}

const backupFile: string = file;

const cfg = getServerConfig();
const password = process.env.BACKUP_ENCRYPTION_KEY || cfg.jwtSecret;
if (!password) {
  console.error('BACKUP_ENCRYPTION_KEY ou JWT_SECRET requis.');
  process.exit(1);
}

const cipher = fs.readFileSync(backupFile);
if (cipher.length < 64) {
  console.error('Archive chiffree invalide (trop petite).');
  process.exit(1);
}
const key = scryptSync(password, Buffer.from('wilaya-backup-encryption-salt-v1'), 32);
const decipher = createDecipheriv('aes-256-gcm', key, cipher.subarray(0, 16));
decipher.setAuthTag(cipher.subarray(16, 32));
const zipBuffer = Buffer.concat([decipher.update(cipher.subarray(32)), decipher.final()]);

async function main() {
  const zip = await JSZip.loadAsync(zipBuffer);
  const files = Object.keys(zip.files);
  if (!zip.file('wilaya-postgres-dump.json')) {
    throw new Error('Dump wilaya-postgres-dump.json absent de la sauvegarde.');
  }
  if (verifyOnly) {
    console.log(`VERIFY_OK ${path.basename(backupFile)} bytes=${zipBuffer.length} entries=${files.length}`);
    return;
  }
  const db = await openDatabase(cfg.databaseUrl);
  try {
    const summary = await restoreBackupFromZipBuffer(db, cfg.uploadDir, zipBuffer);
    console.log('RESTORE_OK ' + JSON.stringify(summary));
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('ECHEC restauration/verification:', err instanceof Error ? err.message : err);
  process.exit(1);
});
