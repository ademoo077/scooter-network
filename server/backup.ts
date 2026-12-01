import 'dotenv/config';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { getServerConfig } from './config';
import { openDatabase, type AppDatabase } from './db';

export async function createBackupZipBuffer(
  db: AppDatabase,
  uploadDir: string
): Promise<Buffer> {
  const zip = new JSZip();
  const tables = [
    'sections',
    'users',
    'assignments',
    'assignment_proposals',
    'social_pages',
    'anomalies',
    'photos',
    'anomaly_events',
    'audit_log',
    'app_settings',
  ];

  const snapshot: Record<string, unknown[]> = {};
  for (const tbl of tables) {
    snapshot[tbl] = await db.all(`SELECT * FROM ${tbl}`);
  }

  zip.file('wilaya-postgres-dump.json', JSON.stringify(snapshot, null, 2));
  zip.file(
    'backup-meta.json',
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        engine: 'postgresql',
        version: 2,
      },
      null,
      2
    )
  );

  if (fs.existsSync(uploadDir)) {
    const uploadsFolder = zip.folder('uploads');
    const entries = fs.readdirSync(uploadDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const abs = path.resolve(uploadDir, entry.name);
      if (!abs.startsWith(path.resolve(uploadDir) + path.sep)) continue;
      uploadsFolder?.file(entry.name, fs.readFileSync(abs));
    }
  }

  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
}

async function runCliBackup() {
  const cfg = getServerConfig();
  const db = await openDatabase(cfg.databaseUrl);
  try {
    const buffer = await createBackupZipBuffer(db, cfg.uploadDir);
    const backupsDir = path.resolve(process.cwd(), 'backups');
    fs.mkdirSync(backupsDir, { recursive: true });
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .slice(0, 19);
    const outFile = path.join(backupsDir, `wilaya-backup-${stamp}.zip`);
    fs.writeFileSync(outFile, buffer);
    console.log(`Sauvegarde créée : ${outFile} (${buffer.length} octets)`);
  } finally {
    await db.close();
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]).endsWith(path.join('server', 'backup.ts'));

if (isDirectRun) {
  runCliBackup().catch((err) => {
    console.error('Échec de la sauvegarde :', err);
    process.exit(1);
  });
}
