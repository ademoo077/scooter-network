import 'dotenv/config';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import { createCipheriv, createDecipheriv, randomBytes, scrypt } from 'crypto';
import { z } from 'zod';
import { getServerConfig } from './config';
import { openDatabase, type AppDatabase, type QueryableDb } from './db';
import { detectImageMimeFromMagicBytes } from './photos';

const CORE_BACKUP_TABLES = [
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
] as const;

const EXTENDED_BACKUP_TABLES = [
  'taxonomy_types',
  'taxonomy_epics',
  'taxonomy_groups',
  'taxonomy_domains',
  'taxonomy_subtypes',
  'fleet_broadcasts',
  'fleet_broadcast_receipts',
  'scooter_gps_tracks',
  'notifications',
  'ca_permissions',
  'mobile_checklist_submissions',
  'scooter_telemetry',
] as const;

export const ALL_BACKUP_TABLES = [...CORE_BACKUP_TABLES, ...EXTENDED_BACKUP_TABLES] as const;

// Runtime-only tables deliberately left out of backups (sessions, rate-limit
// state, caches, migration bookkeeping, anonymous analytics).
export const NON_BACKED_UP_TABLES = new Set([
  'sessions',
  'login_attempts',
  'schema_migrations',
  'ca_ai_summary_cache',
  'analytics_events',
]);

interface TableSpec {
  columns: readonly string[];
  jsonbCols?: ReadonlySet<string>;
  hasSerialId?: boolean;
}

export const TABLE_SPECS: Record<string, TableSpec> = {
  sections: {
    columns: ['id', 'name', 'name_ar', 'chef_user_id', 'created_at'],
    hasSerialId: true,
  },
  users: {
    columns: [
      'id',
      'username',
      'password_hash',
      'full_name',
      'role',
      'section_id',
      'circonscription_id',
      'phone',
      'must_change_password',
      'active',
      'last_login_at',
      'created_at',
      'updated_at',
    ],
    hasSerialId: true,
  },
  assignments: {
    columns: [
      'id',
      'user_id',
      'circonscription_id',
      'commune',
      'is_primary',
      'active_from',
      'active_to',
      'assigned_by',
      'reason',
    ],
    hasSerialId: true,
  },
  assignment_proposals: {
    columns: [
      'id',
      'section_id',
      'user_id',
      'proposed_by',
      'status',
      'communes_json',
      'reason',
      'admin_note',
      'created_at',
      'resolved_at',
    ],
    hasSerialId: true,
  },
  social_pages: {
    columns: [
      'id',
      'name',
      'handle',
      'platform',
      'page_url',
      'circonscription',
      'commune',
      'focus',
      'active',
      'created_at',
      'source_project',
      'source',
    ],
    jsonbCols: new Set(['source']),
  },
  anomalies: {
    columns: [
      'id',
      'reference',
      'week',
      'week_id',
      'circonscription',
      'commune',
      'type',
      'groupe_ordre',
      'domaine_ordre',
      'domaine_ar',
      'domaine_fr',
      'sub_type_ordre',
      'sub_type_ar',
      'sub_type_fr',
      'priority',
      'epic',
      'status',
      'reported_at',
      'resolved_at',
      'location',
      'notes',
      'lat',
      'lng',
      'place_id',
      'origin',
      'report_nature',
      'source_page_id',
      'source_platform',
      'source_url',
      'source',
      'photo_before',
      'photo_after',
      'photo_before_legacy',
      'photo_after_legacy',
      'created_by',
      'assigned_to',
      'treated_by',
      'validation_status',
      'validated_by',
      'validation_comment',
      'qualified_at',
      'source_project',
      'deleted_at',
      'created_at',
      'updated_at',
    ],
    jsonbCols: new Set(['source']),
  },
  photos: {
    columns: [
      'id',
      'anomaly_id',
      'kind',
      'file_path',
      'mime',
      'size',
      'taken_at',
      'exif_lat',
      'exif_lng',
      'uploaded_by',
      'uploaded_at',
    ],
    hasSerialId: true,
  },
  anomaly_events: {
    columns: [
      'id',
      'anomaly_id',
      'user_id',
      'event',
      'from_value',
      'to_value',
      'comment',
      'created_at',
    ],
    hasSerialId: true,
  },
  audit_log: {
    columns: [
      'id',
      'user_id',
      'action',
      'entity',
      'entity_id',
      'details_json',
      'ip',
      'created_at',
    ],
    hasSerialId: true,
  },
  app_settings: {
    columns: ['key', 'value_json', 'updated_at'],
  },
  taxonomy_types: {
    columns: [
      'id',
      'label_fr',
      'label_ar',
      'short_label_ar',
      'color',
      'active',
      'created_at',
      'updated_at',
    ],
  },
  taxonomy_epics: {
    columns: [
      'code',
      'display_code',
      'label',
      'full_name',
      'missions_ar',
      'missions_fr',
      'scope_ar',
      'scope_fr',
      'allowed_circonscriptions',
      'note_scope',
      'active',
      'created_at',
      'updated_at',
    ],
    jsonbCols: new Set(['missions_ar', 'missions_fr', 'allowed_circonscriptions']),
  },
  taxonomy_groups: {
    columns: ['ordre', 'label_fr', 'label_ar', 'active', 'created_at', 'updated_at'],
  },
  taxonomy_domains: {
    columns: [
      'ordre',
      'group_ordre',
      'label_fr',
      'domaine_ar',
      'macro_type',
      'suggested_epic',
      'priority',
      'active',
      'created_at',
      'updated_at',
    ],
  },
  taxonomy_subtypes: {
    columns: [
      'ordre',
      'domain_ordre',
      'label_ar',
      'label_fr',
      'active',
      'created_at',
      'updated_at',
    ],
  },
  fleet_broadcasts: {
    columns: [
      'id',
      'title',
      'message',
      'priority',
      'target_type',
      'target_section_id',
      'target_circonscription',
      'target_communes_json',
      'target_user_ids_json',
      'active',
      'expires_at',
      'created_by',
      'created_at',
    ],
    hasSerialId: true,
  },
  fleet_broadcast_receipts: {
    columns: ['broadcast_id', 'user_id', 'received_at', 'read_at'],
  },
  scooter_gps_tracks: {
    columns: [
      'id',
      'user_id',
      'lat',
      'lng',
      'speed_kmh',
      'accuracy_m',
      'battery_level',
      'recorded_at',
    ],
    hasSerialId: true,
  },
  notifications: {
    columns: [
      'id',
      'user_id',
      'kind',
      'title',
      'body',
      'severity',
      'entity_type',
      'entity_id',
      'link_tab',
      'read_at',
      'created_at',
    ],
    hasSerialId: true,
  },
  ca_permissions: {
    columns: [
      'circonscription_id',
      'can_treat',
      'can_registry',
      'can_export',
      'can_bulk_export',
      'can_print_pdf',
      'can_synthesis',
      'can_ai_synthesis',
      'can_customize_synthesis',
      'can_social_pages',
      'can_map',
      'can_view_history',
      'updated_by',
      'updated_at',
    ],
  },
  mobile_checklist_submissions: {
    columns: [
      'id',
      'user_id',
      'submission_date',
      'checked_ids_json',
      'required_count',
      'checked_required_count',
      'all_required_ok',
      'app_version',
      'submitted_at',
    ],
    hasSerialId: true,
  },
  scooter_telemetry: {
    columns: [
      'user_id',
      'battery_level',
      'is_charging',
      'avg_speed_kmh',
      'current_speed_kmh',
      'connection_state',
      'signal_quality',
      'lat',
      'lng',
      'source',
      'last_seen_at',
      'updated_at',
      'app_version',
    ],
  },
};

const MAX_ZIP_ENTRIES = 10_000;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 250 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;

const dumpSchema = z
  .object({
    sections: z.array(z.record(z.string(), z.unknown())),
    users: z.array(z.record(z.string(), z.unknown())).min(1),
    anomalies: z.array(z.record(z.string(), z.unknown())),
  })
  .passthrough();

export class BackupRestoreError extends Error {
  public readonly code: string;
  public readonly status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export interface RestoreBackupSummary {
  sections: number;
  users: number;
  anomalies: number;
  photos: number;
  gpsTracks: number;
  notifications: number;
  uploadedFiles: number;
}

export async function createBackupZipBuffer(
  db: AppDatabase,
  uploadDir: string
): Promise<Buffer> {
  const zip = new JSZip();

  const snapshot: Record<string, unknown[]> = {};
  for (const tbl of ALL_BACKUP_TABLES) {
    snapshot[tbl] = await db.all(`SELECT * FROM ${tbl}`);
  }

  zip.file('wilaya-postgres-dump.json', JSON.stringify(snapshot, null, 2));
  zip.file(
    'backup-meta.json',
    JSON.stringify(
      {
        createdAt: new Date().toISOString(),
        engine: 'postgresql',
        version: 4,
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

async function insertRestoredTableRows(
  tx: QueryableDb,
  tableName: string,
  rows: Record<string, unknown>[]
): Promise<number> {
  const spec = TABLE_SPECS[tableName];
  if (!spec || rows.length === 0) return 0;

  let inserted = 0;
  for (const rawRow of rows) {
    if (!rawRow || typeof rawRow !== 'object') continue;
    const presentCols = spec.columns.filter((c) => rawRow[c] !== undefined);
    if (presentCols.length === 0) continue;

    const placeholders = presentCols.map((col, idx) =>
      spec.jsonbCols?.has(col) ? `$${idx + 1}::jsonb` : `$${idx + 1}`
    );
    const values = presentCols.map((col) => {
      const v = rawRow[col];
      if (v === undefined) return null;
      // pg returns jsonb already parsed, so a JSON string scalar such as
      // "all" arrives as a bare JS string and must be re-encoded too.
      if (spec.jsonbCols?.has(col)) {
        return v === null ? null : JSON.stringify(v);
      }
      return v;
    });

    await tx.run(
      `INSERT INTO ${tableName} (${presentCols.join(', ')}) VALUES (${placeholders.join(', ')})`,
      values
    );
    inserted++;
  }
  return inserted;
}

export async function restoreBackupFromZipBuffer(
  db: AppDatabase,
  uploadDir: string,
  zipBuffer: Buffer,
  options?: { preserveSessionUserId?: number }
): Promise<RestoreBackupSummary> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBuffer);
  } catch {
    throw new BackupRestoreError(
      'INVALID_BACKUP_ARCHIVE',
      'Archive ZIP invalide ou corrompue.'
    );
  }

  const entryList = Object.values(zip.files);
  if (entryList.length === 0 || entryList.length > MAX_ZIP_ENTRIES) {
    throw new BackupRestoreError(
      'INVALID_BACKUP_ARCHIVE',
      'Archive ZIP vide ou dépassant le nombre maximal d’entrées autorisées.'
    );
  }

  const dumpEntry = zip.file('wilaya-postgres-dump.json');
  if (!dumpEntry || dumpEntry.dir) {
    throw new BackupRestoreError(
      'MISSING_BACKUP_DUMP',
      'Fichier wilaya-postgres-dump.json introuvable dans l’archive.'
    );
  }

  let totalUncompressed = 0;
  const dumpBuffer = await dumpEntry.async('nodebuffer');
  totalUncompressed += dumpBuffer.length;
  if (
    dumpBuffer.length > MAX_SINGLE_FILE_BYTES ||
    totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES
  ) {
    throw new BackupRestoreError(
      'BACKUP_TOO_LARGE',
      'Le contenu décompressé de la sauvegarde dépasse la limite autorisée.'
    );
  }

  let rawDump: unknown;
  try {
    rawDump = JSON.parse(dumpBuffer.toString('utf8'));
  } catch {
    throw new BackupRestoreError(
      'INVALID_BACKUP_JSON',
      'Le fichier wilaya-postgres-dump.json contient un JSON invalide.'
    );
  }

  const parsedDump = dumpSchema.safeParse(rawDump);
  if (!parsedDump.success) {
    throw new BackupRestoreError(
      'INVALID_BACKUP_SCHEMA',
      'Structure de sauvegarde incompatible (sections, users ou anomalies manquants).'
    );
  }

  const snapshot = parsedDump.data as Record<string, unknown>;
  const hasActiveAdmin = parsedDump.data.users.some(
    (u) => u && u.role === 'admin' && Number(u.active ?? 1) === 1
  );
  if (!hasActiveAdmin) {
    throw new BackupRestoreError(
      'MISSING_ADMIN_IN_BACKUP',
      'La sauvegarde doit contenir au moins un compte administrateur actif.'
    );
  }

  // Validate and stage uploaded image entries strictly before touching DB
  const resolvedUploadBase = path.resolve(uploadDir);
  const stagedUploads: { filename: string; absPath: string; buffer: Buffer }[] = [];

  for (const entry of entryList) {
    if (entry.dir) continue;
    const normalized = entry.name.replace(/\\/g, '/');
    if (normalized.includes('..') || normalized.startsWith('/')) {
      throw new BackupRestoreError(
        'UNSAFE_ARCHIVE_PATH',
        `Chemin non sécurisé détecté dans l’archive : ${entry.name}`
      );
    }
    if (
      normalized === 'wilaya-postgres-dump.json' ||
      normalized === 'backup-meta.json'
    ) {
      continue;
    }
    if (!normalized.startsWith('uploads/')) {
      throw new BackupRestoreError(
        'UNSAFE_ARCHIVE_PATH',
        `Entrée non autorisée dans l’archive : ${entry.name}`
      );
    }

    const relName = normalized.slice('uploads/'.length);
    if (!relName || relName.includes('/') || relName.includes('\0')) {
      throw new BackupRestoreError(
        'UNSAFE_UPLOAD_ENTRY',
        `Fichier upload invalide dans l’archive : ${entry.name}`
      );
    }
    if (relName !== path.basename(relName)) {
      throw new BackupRestoreError(
        'UNSAFE_UPLOAD_ENTRY',
        `Nom de fichier upload invalide : ${relName}`
      );
    }

    const buf = await entry.async('nodebuffer');
    totalUncompressed += buf.length;
    if (
      buf.length > MAX_SINGLE_FILE_BYTES ||
      totalUncompressed > MAX_TOTAL_UNCOMPRESSED_BYTES
    ) {
      throw new BackupRestoreError(
        'BACKUP_TOO_LARGE',
        'Volume total des fichiers décompressés supérieur à 250 Mo.'
      );
    }

    if (!detectImageMimeFromMagicBytes(buf)) {
      throw new BackupRestoreError(
        'INVALID_BACKUP_IMAGE',
        `Fichier image corrompu ou format non autorisé dans uploads/ : ${relName}`
      );
    }

    const absPath = path.resolve(resolvedUploadBase, relName);
    if (!absPath.startsWith(resolvedUploadBase + path.sep)) {
      throw new BackupRestoreError(
        'UNSAFE_UPLOAD_ENTRY',
        `Chemin de destination invalide : ${relName}`
      );
    }

    stagedUploads.push({ filename: relName, absPath, buffer: buf });
  }

  const getRows = (tbl: string): Record<string, unknown>[] | null => {
    const val = snapshot[tbl];
    return Array.isArray(val) ? (val as Record<string, unknown>[]) : null;
  };

  // Delete order respects foreign keys (children before parents)
  const deleteOrder = [
    'notifications',
    'mobile_checklist_submissions',
    'scooter_gps_tracks',
    'scooter_telemetry',
    'fleet_broadcast_receipts',
    'fleet_broadcasts',
    'anomaly_events',
    'photos',
    'anomalies',
    'social_pages',
    'assignment_proposals',
    'assignments',
    'audit_log',
    'app_settings',
    'users',
    'sections',
  ];
  const taxonomyDeleteOrder = [
    'taxonomy_subtypes',
    'taxonomy_domains',
    'taxonomy_groups',
    'taxonomy_epics',
    'taxonomy_types',
  ];

  const hasAnyTaxonomyInDump = taxonomyDeleteOrder.some((t) => getRows(t) !== null);

  const counts: RestoreBackupSummary = {
    sections: 0,
    users: 0,
    anomalies: 0,
    photos: 0,
    gpsTracks: 0,
    notifications: 0,
    uploadedFiles: stagedUploads.length,
  };

  await db.transaction(async (tx) => {
    let preservedSessions: {
      jti: string;
      user_id: number;
      expires_at: Date | string;
      revoked_at: Date | string | null;
    }[] = [];
    if (options?.preserveSessionUserId) {
      preservedSessions = await tx.all<{
        jti: string;
        user_id: number;
        expires_at: Date | string;
        revoked_at: Date | string | null;
      }>(
        'SELECT jti, user_id, expires_at, revoked_at FROM sessions WHERE user_id = $1 AND revoked_at IS NULL',
        [options.preserveSessionUserId]
      );
    }

    await tx.run('DELETE FROM sessions');

    for (const tbl of deleteOrder) {
      await tx.run(`DELETE FROM ${tbl}`);
    }
    // Older archives predate ca_permissions; keep current overrides in that case.
    if (getRows('ca_permissions') !== null) {
      await tx.run('DELETE FROM ca_permissions');
    }
    await tx.run('DELETE FROM ca_ai_summary_cache');
    if (hasAnyTaxonomyInDump) {
      for (const tbl of taxonomyDeleteOrder) {
        await tx.run(`DELETE FROM ${tbl}`);
      }
    }

    // Insert order: parents before children
    const taxonomyInsertOrder = [
      'taxonomy_types',
      'taxonomy_epics',
      'taxonomy_groups',
      'taxonomy_domains',
      'taxonomy_subtypes',
    ];
    if (hasAnyTaxonomyInDump) {
      for (const tbl of taxonomyInsertOrder) {
        const rows = getRows(tbl);
        if (rows) {
          await insertRestoredTableRows(tx, tbl, rows);
        }
      }
    }

    const coreAndExtendedInsertOrder = [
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
      'fleet_broadcasts',
      'fleet_broadcast_receipts',
      'scooter_gps_tracks',
      'notifications',
      'ca_permissions',
      'mobile_checklist_submissions',
      'scooter_telemetry',
    ];

    for (const tbl of coreAndExtendedInsertOrder) {
      const rows = getRows(tbl);
      if (!rows) continue;
      const inserted = await insertRestoredTableRows(tx, tbl, rows);
      if (tbl === 'sections') counts.sections = inserted;
      else if (tbl === 'users') counts.users = inserted;
      else if (tbl === 'anomalies') counts.anomalies = inserted;
      else if (tbl === 'photos') counts.photos = inserted;
      else if (tbl === 'scooter_gps_tracks') counts.gpsTracks = inserted;
      else if (tbl === 'notifications') counts.notifications = inserted;
    }

    // Restore preserved admin session only if that user still exists and is active after restore
    if (options?.preserveSessionUserId && preservedSessions.length > 0) {
      const preservedUser = await tx.get<{ id: number; active: number }>(
        'SELECT id, active FROM users WHERE id = $1',
        [options.preserveSessionUserId]
      );
      if (preservedUser && preservedUser.active === 1) {
        for (const sess of preservedSessions) {
          await tx.run(
            `INSERT INTO sessions (jti, user_id, expires_at, revoked_at)
             VALUES ($1, $2, $3, $4)`,
            [sess.jti, sess.user_id, sess.expires_at, sess.revoked_at]
          );
        }
      }
    }

    // Resync PostgreSQL SERIAL sequences after explicit ID inserts
    if (db.pool) {
      for (const [tbl, spec] of Object.entries(TABLE_SPECS)) {
        if (!spec.hasSerialId) continue;
        await tx.run(
          `SELECT setval(
             pg_get_serial_sequence($1, 'id'),
             COALESCE((SELECT MAX(id) FROM ${tbl}), 1),
             EXISTS (SELECT 1 FROM ${tbl})
           )`,
          [tbl]
        );
      }
    }
  });

  if (stagedUploads.length > 0) {
    fs.mkdirSync(resolvedUploadBase, { recursive: true });
    for (const item of stagedUploads) {
      fs.writeFileSync(item.absPath, item.buffer);
    }
  }

  return counts;
}


const BACKUP_ENCRYPTION_KEY_ENV = 'BACKUP_ENCRYPTION_KEY';
const BACKUP_KEY_SALT = Buffer.from('wilaya-backup-encryption-salt-v1', 'utf8');

async function deriveBackupKey(password: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, BACKUP_KEY_SALT, 32, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function encryptBuffer(plaintext: Buffer, key: Buffer): Promise<Buffer> {
  const iv = randomBytes(16);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, encrypted]);
}

export async function decryptBuffer(ciphertext: Buffer, key: Buffer): Promise<Buffer> {
  const iv = ciphertext.subarray(0, 16);
  const authTag = ciphertext.subarray(16, 32);
  const encrypted = ciphertext.subarray(32);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
}

async function getBackupEncryptionKey(): Promise<Buffer> {
  const cfg = getServerConfig();
  const password = process.env[BACKUP_ENCRYPTION_KEY_ENV] || cfg.jwtSecret;
  if (!password) {
    throw new Error('BACKUP_ENCRYPTION_KEY ou JWT_SECRET doit être définie pour chiffrer les sauvegardes.');
  }
  return deriveBackupKey(password);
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
    const encryptionKey = await getBackupEncryptionKey();
    const encryptedBuffer = await encryptBuffer(buffer, encryptionKey);
    const outFile = path.join(backupsDir, `wilaya-backup-${stamp}.zip.enc`);
    fs.writeFileSync(outFile, encryptedBuffer);
    console.log(`Sauvegarde créée (chiffrée) : ${outFile} (${encryptedBuffer.length} octets)`);
  } finally {
    // Fermeture unique (le try ne doit pas fermer le pool une premiere fois,
    // sinon pg-pool leve "Called end on pool more than once" et le CLI sort en erreur).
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
