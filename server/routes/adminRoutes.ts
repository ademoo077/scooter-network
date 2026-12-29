import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { recordAnomalyEvent, writeAuditLog } from '../audit';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  hashPassword,
  requireRole,
  revokeUserSessions,
  validatePasswordStrength,
} from '../auth';
import {
  BackupRestoreError,
  createBackupZipBuffer,
  restoreBackupFromZipBuffer,
} from '../backup';
import { getServerConfig } from '../config';
import {
  asyncHandler,
  getAppSettings,
  saveAppSettings,
  toIso,
  toIsoNullable,
  type AppDatabase,
} from '../db';
import {
  createAndPushNotifications,
  resolveScopedRecipients,
} from '../notifications';
import { saveDataUrlAsPhotoFile } from '../photos';
import { normalizeQualifyAllowedRoles } from '../../src/utils/qualifyPolicy';
import {
  ALL_CIRCONSCRIPTION_IDS,
  CIRCONSCRIPTIONS,
  formatTodayFr,
  getCurrentWeekId,
  getWeekIdForDate,
  isValidCommuneInCirc,
  LEGACY_COMMUNE_MAP,
  normalizeEpicCode,
} from '../referentiel';
import {
  findActiveCaAccountConflict,
  isValidCirconscriptionId,
} from '../caScope';
import { CirconscriptionId } from '../../src/types/anomaly';
import {
  isSafeLoginImageUrl,
  normalizeLoginPageConfig,
} from '../../src/utils/loginPageConfig';
import type { TelemetryHub } from '../telemetry';
import { getMobileApkInfo, resolveApkPath } from '../mobileApk';

const __admin_filename = fileURLToPath(import.meta.url);
const __admin_dirname = path.dirname(__admin_filename);
const ROOT_DIR = path.resolve(__admin_dirname, '..', '..');

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(48)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Identifiant alphanumérique (. _ - autorisés)'),
  fullName: z.string().trim().min(2).max(100),
  role: z.enum([
    'admin',
    'chef_section',
    'scooter',
    'responsable_general',
    'intercepteur_reseaux',
    'responsable_ca',
  ]),
  sectionId: z.number().int().positive().nullable().optional(),
  circonscriptionId: z.string().trim().nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  temporaryPassword: z.string().min(6).max(200).optional(),
});

const patchUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Identifiant trop court (min. 3 caractères).')
    .max(48, 'Identifiant trop long (max. 48 caractères).')
    .regex(/^[a-zA-Z0-9._-]+$/, 'Identifiant alphanumérique (. _ - autorisés)')
    .optional(),
  fullName: z.string().trim().min(2).max(100).optional(),
  role: z
    .enum([
      'admin',
      'chef_section',
      'scooter',
      'responsable_general',
      'intercepteur_reseaux',
      'responsable_ca',
    ])
    .optional(),
  sectionId: z.number().int().positive().nullable().optional(),
  circonscriptionId: z.string().trim().nullable().optional(),
  phone: z.string().trim().max(32).nullable().optional(),
  active: z.boolean().optional(),
});

const assignmentsSchema = z.object({
  items: z.array(
    z.object({
      circonscriptionId: z
        .string()
        .refine((c) => ALL_CIRCONSCRIPTION_IDS.has(c as CirconscriptionId)),
      commune: z.string().trim().min(1).max(80),
      isPrimary: z.boolean().optional(),
    })
  ),
  reason: z.string().trim().min(3).max(300),
  activeFrom: z.string().trim().optional(),
  tempUntil: z.string().trim().nullable().optional(),
  openAnomalyAction: z.enum(['keep', 'reassign', 'unassign']).default('unassign'),
  reassignToUserId: z.number().int().positive().nullable().optional(),
});

const transferAssignmentsSchema = z.object({
  toUserId: z.number().int().positive(),
  reason: z.string().trim().min(3).max(300),
  tempUntil: z.string().trim().nullable().optional(),
  includeOpenAnomalies: z.boolean().default(true),
});

const sectionSchema = z.object({
  name: z.string().trim().min(2).max(120),
  nameAr: z.string().trim().max(120).default(''),
  chefUserId: z.number().int().positive().nullable().optional(),
});

const proposalCreateSchema = z.object({
  userId: z.number().int().positive(),
  communes: z
    .array(
      z.object({
        circonscriptionId: z.string(),
        commune: z.string().trim().min(1),
      })
    )
    .min(1),
  reason: z.string().trim().min(3).max(300),
});

const proposalResolveSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  adminNote: z.string().trim().max(300).optional(),
});

const mobileCustomActionSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    label: z.string().trim().min(1).max(48),
    labelAr: z.string().trim().max(48).optional(),
    kind: z.enum(['tel', 'url', 'note']),
    value: z.string().trim().min(1).max(300),
    enabled: z.boolean(),
  })
  .superRefine((item, ctx) => {
    if (item.kind === 'url') {
      try {
        const parsed = new URL(item.value);
        if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'URL autorisées uniquement en http:// ou https://.',
            path: ['value'],
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'URL invalide pour le bouton personnalisé.',
          path: ['value'],
        });
      }
    } else if (item.kind === 'tel' && !/^[0-9+\-()\s]{4,30}$/.test(item.value)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Numéro de téléphone invalide.',
        path: ['value'],
      });
    }
  });

const mobileChecklistItemSchema = z.object({
  id: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(90),
  labelAr: z.string().trim().max(90).optional(),
  required: z.boolean(),
  enabled: z.boolean(),
});

const settingsSchema = z.object({
  validationRequired: z.boolean().optional(),
  overdueDaysCritique: z.number().int().min(1).max(60).optional(),
  overdueDaysHaute: z.number().int().min(1).max(60).optional(),
  overdueDaysNormale: z.number().int().min(1).max(90).optional(),
  maxPhotoMb: z.number().int().min(1).max(25).optional(),
  minPasswordLength: z.number().int().min(6).max(32).optional(),
  sessionHours: z.number().int().min(1).max(24).optional(),
  scooterCanCreateAnomaly: z.boolean().optional(),
  interceptionModuleEnabled: z.boolean().optional(),
  scooterCanQualifyInterception: z.boolean().optional(),
  scooterCanEditLocation: z.boolean().optional(),
  scooterCanAddSocialPage: z.boolean().optional(),
  scooterRequireVideoLink: z.boolean().optional(),
  scooterRequireGpsOnCreate: z.boolean().optional(),
  qualifyAllowedRoles: z
    .object({
      admin: z.boolean().optional(),
      chef_section: z.boolean().optional(),
      intercepteur_reseaux: z.boolean().optional(),
      responsable_general: z.boolean().optional(),
      responsable_ca: z.boolean().optional(),
      scooter: z.boolean().optional(),
    })
    .optional(),
  requireBeforePhoto: z.boolean().optional(),
  requireAfterPhoto: z.boolean().optional(),
  requireGpsOnTreatment: z.boolean().optional(),
  gpsBounds: z
    .object({
      north: z.number().min(36.5).max(37.2),
      south: z.number().min(36.2).max(36.9),
      west: z.number().min(2.3).max(3.3),
      east: z.number().min(2.9).max(3.9),
    })
    .refine((b) => b.north > b.south && b.east > b.west, {
      message: 'Limites GPS invalides (Nord > Sud et Est > Ouest requis).',
    })
    .optional(),
  enforceGpsBounds: z.boolean().optional(),
  allowOfflineQueue: z.boolean().optional(),
  telemetryEnabled: z.boolean().optional(),
  telemetryIntervalSec: z.number().int().min(10).max(120).optional(),
  lowBatteryAlertPct: z.number().int().min(5).max(50).optional(),
  maxSpeedAlertKmh: z.number().int().min(20).max(120).optional(),
  defaultScooterSort: z.enum(['priority', 'nearest']).optional(),
  mobileShowMapTab: z.boolean().optional(),
  mobileShowPerimeterTab: z.boolean().optional(),
  mobileShowPagesTab: z.boolean().optional(),
  mobileShowHistoryTab: z.boolean().optional(),
  mobileShowGuideButton: z.boolean().optional(),
  mobileShowBroadcastsBanner: z.boolean().optional(),
  mobileEnableBiometrics: z.boolean().optional(),
  mobileEnableVoiceNotes: z.boolean().optional(),
  mobileEnableQuickPresets: z.boolean().optional(),
  mobileEnableXlModeToggle: z.boolean().optional(),
  mobileAppTitle: z.string().trim().min(2).max(36).optional(),
  mobileWelcomeBanner: z.string().trim().max(240).optional(),
  mobileMaintenanceMode: z.boolean().optional(),
  mobileMaintenanceMessage: z.string().trim().max(240).optional(),
  mobileMinAppVersion: z
    .string()
    .trim()
    .regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/, 'Format de version attendu : ex. 1.0.0')
    .optional(),
  mobileCustomActions: z.array(mobileCustomActionSchema).max(10).optional(),
  mobileChecklistItems: z.array(mobileChecklistItemSchema).max(12).optional(),
  loginPageConfig: z
    .object({
      showHeader: z.boolean().optional(),
      showHeaderLogo: z.boolean().optional(),
      brandFr: z.string().trim().max(80).optional(),
      brandAr: z.string().trim().max(80).optional(),
      showPwaButton: z.boolean().optional(),
      showLangToggle: z.boolean().optional(),
      showThemeToggle: z.boolean().optional(),

      showHeroPanel: z.boolean().optional(),
      heroPosition: z.enum(['start', 'end']).optional(),
      heroBackgroundPreset: z
        .enum(['algiers_twilight', 'algiers_day', 'algiers_night', 'gradient_only', 'custom'])
        .optional(),
      heroCustomImageUrl: z
        .string()
        .trim()
        .max(400)
        .refine((v) => isSafeLoginImageUrl(v), {
          message: 'URL d’image invalide (utilisez https://, http:// ou un chemin /...).',
        })
        .optional(),
      heroImageOpacity: z.number().int().min(0).max(100).optional(),
      showHeroEmblem: z.boolean().optional(),
      republicFr: z.string().trim().max(120).optional(),
      republicAr: z.string().trim().max(120).optional(),
      agencyFr: z.string().trim().max(120).optional(),
      agencyAr: z.string().trim().max(120).optional(),
      heroTitleFr: z.string().trim().max(140).optional(),
      heroTitleAr: z.string().trim().max(140).optional(),
      heroDescFr: z.string().trim().max(320).optional(),
      heroDescAr: z.string().trim().max(320).optional(),
      showStatsCards: z.boolean().optional(),
      stats: z
        .array(
          z.object({
            enabled: z.boolean(),
            value: z.string().trim().max(24),
            labelFr: z.string().trim().max(48),
            labelAr: z.string().trim().max(48),
          })
        )
        .max(3)
        .optional(),
      showHeroCaption: z.boolean().optional(),
      heroCaptionFr: z.string().trim().max(120).optional(),
      heroCaptionAr: z.string().trim().max(120).optional(),

      showTopAccentBar: z.boolean().optional(),
      showSecurityBadge: z.boolean().optional(),
      securityBadgeFr: z.string().trim().max(80).optional(),
      securityBadgeAr: z.string().trim().max(80).optional(),
      titleFr: z.string().trim().max(120).optional(),
      titleAr: z.string().trim().max(120).optional(),
      subtitleFr: z.string().trim().max(200).optional(),
      subtitleAr: z.string().trim().max(200).optional(),
      setupTitleFr: z.string().trim().max(120).optional(),
      setupTitleAr: z.string().trim().max(120).optional(),
      setupSubtitleFr: z.string().trim().max(220).optional(),
      setupSubtitleAr: z.string().trim().max(220).optional(),
      submitLabelFr: z.string().trim().max(80).optional(),
      submitLabelAr: z.string().trim().max(80).optional(),
      setupSubmitLabelFr: z.string().trim().max(80).optional(),
      setupSubmitLabelAr: z.string().trim().max(80).optional(),
      showCapsLockWarning: z.boolean().optional(),
      showForgotPassword: z.boolean().optional(),
      forgotHintFr: z.string().trim().max(260).optional(),
      forgotHintAr: z.string().trim().max(260).optional(),
      showSecurityNote: z.boolean().optional(),
      securityNoteFr: z.string().trim().max(260).optional(),
      securityNoteAr: z.string().trim().max(260).optional(),
      showSupportContact: z.boolean().optional(),
      supportPhone: z.string().trim().max(40).optional(),
      supportEmail: z.string().trim().max(100).optional(),
      showSeedDemoCheckbox: z.boolean().optional(),

      bannerEnabled: z.boolean().optional(),
      bannerLevel: z.enum(['info', 'warning', 'urgent', 'success']).optional(),
      bannerTitleFr: z.string().trim().max(100).optional(),
      bannerTitleAr: z.string().trim().max(100).optional(),
      bannerMessageFr: z.string().trim().max(320).optional(),
      bannerMessageAr: z.string().trim().max(320).optional(),
      maintenanceMode: z.boolean().optional(),
      maintenanceBlockNonAdmin: z.boolean().optional(),
      maintenanceMessageFr: z.string().trim().max(320).optional(),
      maintenanceMessageAr: z.string().trim().max(320).optional(),

      showFooter: z.boolean().optional(),
      footerTextFr: z.string().trim().max(140).optional(),
      footerTextAr: z.string().trim().max(140).optional(),
      showPrivacyLink: z.boolean().optional(),
      showTermsLink: z.boolean().optional(),
      showCookieLink: z.boolean().optional(),

      showGlows: z.boolean().optional(),
      layoutDensity: z.enum(['comfortable', 'compact']).optional(),
      defaultColorScheme: z.enum(['system', 'dark', 'light']).optional(),
    })
    .optional(),
});

const bulkAssignSchema = z.object({
  anomalyIds: z.array(z.string().trim().min(1).max(120)).min(1).max(200),
  assignedTo: z.number().int().positive().nullable(),
});

const broadcastCommuneTargetSchema = z.object({
  circonscriptionId: z
    .string()
    .trim()
    .refine((c) => ALL_CIRCONSCRIPTION_IDS.has(c as CirconscriptionId), {
      message: 'Circonscription invalide.',
    }),
  commune: z.string().trim().min(1).max(80),
});

const createBroadcastSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    message: z.string().trim().min(5).max(800),
    priority: z.enum(['urgent', 'normal', 'info']).default('normal'),
    targetType: z
      .enum(['all', 'section', 'circonscription', 'commune', 'scooter'])
      .default('all'),
    targetSectionId: z.number().int().positive().nullable().optional(),
    targetCirconscription: z.string().trim().nullable().optional(),
    targetCommunes: z.array(broadcastCommuneTargetSchema).max(60).optional(),
    targetUserIds: z.array(z.number().int().positive()).max(200).optional(),
    expiresInHours: z.number().int().min(1).max(720).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.targetType === 'section' && !data.targetSectionId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Veuillez sélectionner une section cible.',
        path: ['targetSectionId'],
      });
    }
    if (
      data.targetType === 'circonscription' &&
      (!data.targetCirconscription ||
        !ALL_CIRCONSCRIPTION_IDS.has(data.targetCirconscription as CirconscriptionId))
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Veuillez sélectionner une circonscription valide.',
        path: ['targetCirconscription'],
      });
    }
    if (data.targetType === 'commune') {
      if (!data.targetCommunes || data.targetCommunes.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Veuillez sélectionner au moins une commune cible.',
          path: ['targetCommunes'],
        });
      } else {
        for (const item of data.targetCommunes) {
          if (
            !isValidCommuneInCirc(
              item.circonscriptionId as CirconscriptionId,
              item.commune
            )
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `Commune invalide : ${item.commune}.`,
              path: ['targetCommunes'],
            });
            break;
          }
        }
      }
    }
    if (data.targetType === 'scooter') {
      if (!data.targetUserIds || data.targetUserIds.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Veuillez sélectionner au moins un scooter cible.',
          path: ['targetUserIds'],
        });
      }
    }
  });

const toggleBroadcastSchema = z.object({
  active: z.boolean(),
});

function parsePositiveInt(raw: unknown): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function createAdminRouter(
  db: AppDatabase,
  telemetryHub?: TelemetryHub
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  const apkUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 120 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
      const name = (file.originalname || '').toLowerCase();
      const okMime = file.mimetype === 'application/vnd.android.package-archive' || file.mimetype === 'application/octet-stream' || file.mimetype === '';
      if (!name.endsWith('.apk') || !okMime) {
        cb(new Error('Seuls les fichiers .apk sont autorisés.'));
        return;
      }
      cb(null, true);
    },
  });

  function signApkTicket(userId: number, role: string): string {
    const exp = Date.now() + 5 * 60_000;
    const payload = Buffer.from(
      JSON.stringify({ uid: userId, role, exp, purpose: 'apk_dl' }),
      'utf8'
    ).toString('base64url');
    const sig = crypto
      .createHmac('sha256', getServerConfig().jwtSecret)
      .update(payload)
      .digest('base64url');
    return `${payload}.${sig}`;
  }

  function verifyApkTicket(rawTicket: string): { uid: number; role: string } | null {
    const parts = rawTicket.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    if (!payload || !sig) return null;
    const expected = crypto
      .createHmac('sha256', getServerConfig().jwtSecret)
      .update(payload)
      .digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
        uid?: unknown;
        role?: unknown;
        exp?: unknown;
        purpose?: unknown;
      };
      if (data.purpose !== 'apk_dl') return null;
      if (typeof data.uid !== 'number' || !Number.isInteger(data.uid) || data.uid <= 0) return null;
      if (data.role !== 'admin' && data.role !== 'scooter') return null;
      if (typeof data.exp !== 'number' || data.exp <= Date.now()) return null;
      return { uid: data.uid, role: data.role };
    } catch {
      return null;
    }
  }

  function getAlgiersTodayDate(): string {
    return new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
  }

  router.get(
    '/admin/mobile-apk/info',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.json(getMobileApkInfo(ROOT_DIR));
    })
  );

  router.post(
    '/admin/mobile-apk',
    requireAuth,
    requireRole('admin'),
    (req, res, next) => {
      apkUpload.single('apk')(req, res, (err: unknown) => {
        if (!err) { next(); return; }
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          res.status(413).json({ code: 'APK_TOO_LARGE', error: 'APK trop volumineux (max 120 Mo).' });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Téléversement APK invalide.';
        res.status(400).json({ code: 'APK_UPLOAD_ERROR', error: msg });
      });
    },
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const file = (req as AuthenticatedRequest & { file?: Express.Multer.File }).file;
      if (!file?.buffer || file.buffer.length === 0) {
        res.status(400).json({ code: 'APK_REQUIRED', error: 'Fichier APK requis.' });
        return;
      }
      const apkDir = path.resolve(ROOT_DIR, 'data', 'apk');
      fs.mkdirSync(apkDir, { recursive: true });
      const target = path.join(apkDir, 'env-reseaux-scooter.apk');
      const tmp = `${target}.tmp`;
      fs.writeFileSync(tmp, file.buffer);
      fs.renameSync(tmp, target);
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'MOBILE_APK_UPLOADED',
        entity: 'mobile_apk',
        entityId: 'env-reseaux-scooter.apk',
        details: { filename: file.originalname, sizeBytes: file.size },
        ip: req.ip ?? null,
      });
      res.setHeader('Cache-Control', 'no-cache');
      res.json({ ok: true, ...getMobileApkInfo(ROOT_DIR) });
    })
  );

  router.get(
    '/mobile/apk/info',
    requireAuth,
    requireRole('admin', 'scooter'),
    (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.json(getMobileApkInfo(ROOT_DIR));
    }
  );

  router.post(
    '/mobile/apk/download-ticket',
    requireAuth,
    requireRole('admin', 'scooter'),
    (req: AuthenticatedRequest, res) => {
      const apkPath = resolveApkPath(ROOT_DIR);
      if (!apkPath) {
        res.status(404).json({ code: 'APK_NOT_FOUND', error: "Aucun APK mobile n'est disponible pour le moment." });
        return;
      }
      const ticket = signApkTicket(req.authUser!.id, req.authUser!.role);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        downloadUrl: `/api/mobile/apk/download?ticket=${encodeURIComponent(ticket)}`,
        expiresInSec: 300,
      });
    }
  );

  router.get(
    '/mobile/apk/download',
    asyncHandler(async (req, res) => {
      const rawTicket = typeof req.query.ticket === 'string' ? req.query.ticket : '';
      const verified = verifyApkTicket(rawTicket);
      if (!verified) {
        res.status(401).json({ code: 'INVALID_DOWNLOAD_TICKET', error: 'Lien de téléchargement expiré ou invalide.' });
        return;
      }
      const userRow = await db.get<{ active: number; role: string }>(
        'SELECT active, role FROM users WHERE id = $1',
        [verified.uid]
      );
      if (!userRow || userRow.active !== 1 || (userRow.role !== 'admin' && userRow.role !== 'scooter')) {
        res.status(401).json({ code: 'INVALID_DOWNLOAD_TICKET', error: 'Compte inactif ou non autorisé.' });
        return;
      }
      const apkPath = resolveApkPath(ROOT_DIR);
      if (!apkPath) {
        res.status(404).json({ code: 'APK_NOT_FOUND', error: "Aucun APK mobile n'est disponible pour le moment." });
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.download(apkPath, 'env-reseaux-scooter.apk');
    })
  );

  router.get(
    '/mobile/apk',
    requireAuth,
    requireRole('admin', 'scooter'),
    (_req, res) => {
      const apkPath = resolveApkPath(ROOT_DIR);
      if (!apkPath) {
        res.status(404).json({ code: 'APK_NOT_FOUND', error: "Aucun APK mobile n'est disponible pour le moment." });
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.download(apkPath, 'env-reseaux-scooter.apk');
    }
  );

  const checklistSubmissionSchema = z.object({
    checkedIds: z.array(z.string().trim().min(1).max(64)).max(24),
    appVersion: z
      .string()
      .trim()
      .regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-[a-zA-Z0-9.]{1,16})?$/)
      .nullable()
      .optional(),
  });

  router.get(
    '/mobile/checklist-submissions/today',
    requireAuth,
    requireRole('scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const today = getAlgiersTodayDate();
      const row = await db.get<{
        submission_date: string;
        checked_ids_json: string;
        required_count: number;
        checked_required_count: number;
        all_required_ok: boolean;
        app_version: string | null;
        submitted_at: Date | string;
      }>(
        `SELECT submission_date, checked_ids_json, required_count, checked_required_count,
                all_required_ok, app_version, submitted_at
         FROM mobile_checklist_submissions
         WHERE user_id = $1 AND submission_date = $2`,
        [req.authUser!.id, today]
      );
      if (!row) {
        res.json({ submission: null });
        return;
      }
      let checkedIds: string[] = [];
      try {
        const parsed = JSON.parse(row.checked_ids_json);
        if (Array.isArray(parsed)) checkedIds = parsed.filter((x): x is string => typeof x === 'string');
      } catch {
        checkedIds = [];
      }
      res.json({
        submission: {
          submissionDate: row.submission_date,
          checkedIds,
          requiredCount: Number(row.required_count ?? 0),
          checkedRequiredCount: Number(row.checked_required_count ?? 0),
          allRequiredOk: Boolean(row.all_required_ok),
          appVersion: row.app_version ?? null,
          submittedAt: toIso(row.submitted_at),
        },
      });
    })
  );

  router.post(
    '/mobile/checklist-submissions',
    requireAuth,
    requireRole('scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = checklistSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Format de checklist invalide.',
        });
        return;
      }
      const settings = await getAppSettings(db);
      const activeItems = (settings.mobileChecklistItems ?? []).filter((c) => c.enabled);
      const allowedIds = new Set(activeItems.map((c) => c.id));
      const checkedUnique = Array.from(
        new Set(parsed.data.checkedIds.filter((id) => allowedIds.has(id)))
      );
      const checkedSet = new Set(checkedUnique);
      const requiredItems = activeItems.filter((c) => c.required);
      const checkedRequiredCount = requiredItems.filter((c) => checkedSet.has(c.id)).length;
      const allRequiredOk = checkedRequiredCount === requiredItems.length;

      if (!allRequiredOk) {
        res.status(400).json({
          code: 'REQUIRED_CHECKLIST_MISSING',
          error: 'Veuillez cocher tous les points obligatoires avant de valider le départ.',
          requiredCount: requiredItems.length,
          checkedRequiredCount,
        });
        return;
      }

      const today = getAlgiersTodayDate();
      const appVersion = parsed.data.appVersion ?? null;

      await db.run(
        `INSERT INTO mobile_checklist_submissions (
           user_id, submission_date, checked_ids_json, required_count,
           checked_required_count, all_required_ok, app_version, submitted_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, now())
         ON CONFLICT (user_id, submission_date) DO UPDATE SET
           checked_ids_json = EXCLUDED.checked_ids_json,
           required_count = EXCLUDED.required_count,
           checked_required_count = EXCLUDED.checked_required_count,
           all_required_ok = EXCLUDED.all_required_ok,
           app_version = COALESCE(EXCLUDED.app_version, mobile_checklist_submissions.app_version),
           submitted_at = now()`,
        [
          req.authUser!.id,
          today,
          JSON.stringify(checkedUnique),
          requiredItems.length,
          checkedRequiredCount,
          allRequiredOk,
          appVersion,
        ]
      );

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'MOBILE_CHECKLIST_SUBMITTED',
        entity: 'mobile_checklist',
        entityId: `${req.authUser!.id}:${today}`,
        details: {
          checkedCount: checkedUnique.length,
          requiredCount: requiredItems.length,
          appVersion,
        },
        ip: getClientIp(req),
      });

      res.json({
        ok: true,
        submission: {
          submissionDate: today,
          checkedIds: checkedUnique,
          requiredCount: requiredItems.length,
          checkedRequiredCount,
          allRequiredOk,
          appVersion,
          submittedAt: new Date().toISOString(),
        },
      });
    })
  );

  router.get(
    '/admin/mobile-checklists',
    requireAuth,
    requireRole('admin', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const rawDate =
        typeof req.query.date === 'string' && req.query.date.trim()
          ? req.query.date.trim()
          : getAlgiersTodayDate();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        res.status(400).json({ code: 'INVALID_DATE', error: 'Format de date attendu : YYYY-MM-DD.' });
        return;
      }

      const rows = await db.all<{
        user_id: number;
        username: string;
        full_name: string;
        section_id: number | null;
        section_name: string | null;
        submission_date: string;
        checked_ids_json: string;
        required_count: number;
        checked_required_count: number;
        all_required_ok: boolean;
        app_version: string | null;
        submitted_at: Date | string;
      }>(
        `SELECT m.user_id, u.username, u.full_name, u.section_id, s.name AS section_name,
                m.submission_date, m.checked_ids_json, m.required_count,
                m.checked_required_count, m.all_required_ok, m.app_version, m.submitted_at
         FROM mobile_checklist_submissions m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN sections s ON s.id = u.section_id
         WHERE m.submission_date = $1
         ORDER BY m.submitted_at DESC`,
        [rawDate]
      );

      const user = req.authUser!;
      const scopedRows =
        user.role === 'chef_section'
          ? rows.filter((r) => r.section_id === user.sectionId)
          : rows;

      res.json({
        date: rawDate,
        submissions: scopedRows.map((r) => {
          let checkedIds: string[] = [];
          try {
            const parsed = JSON.parse(r.checked_ids_json);
            if (Array.isArray(parsed)) checkedIds = parsed.filter((x): x is string => typeof x === 'string');
          } catch {
            checkedIds = [];
          }
          return {
            userId: r.user_id,
            username: r.username,
            fullName: r.full_name,
            sectionId: r.section_id,
            sectionName: r.section_name,
            submissionDate: r.submission_date,
            checkedIds,
            requiredCount: Number(r.required_count ?? 0),
            checkedRequiredCount: Number(r.checked_required_count ?? 0),
            allRequiredOk: Boolean(r.all_required_ok),
            appVersion: r.app_version ?? null,
            submittedAt: toIso(r.submitted_at),
          };
        }),
      });
    })
  );

  // List users: admin sees all; chef_section sees scooters in their section
  router.get(
    '/users',
    requireAuth,
    requireRole('admin', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      let rows = await db.all<{
        id: number;
        username: string;
        full_name: string;
        role:
          | 'admin'
          | 'chef_section'
          | 'scooter'
          | 'responsable_general'
          | 'intercepteur_reseaux'
          | 'responsable_ca';
        section_id: number | null;
        circonscription_id: CirconscriptionId | null;
        phone: string | null;
        must_change_password: number;
        active: number;
        last_login_at: Date | string | null;
        created_at: Date | string;
        updated_at: Date | string;
        section_name: string | null;
        section_name_ar: string | null;
      }>(
        `SELECT u.id, u.username, u.full_name, u.role, u.section_id, u.circonscription_id, u.phone,
                u.must_change_password, u.active, u.last_login_at, u.created_at, u.updated_at,
                s.name AS section_name, s.name_ar AS section_name_ar
         FROM users u
         LEFT JOIN sections s ON s.id = u.section_id
         ORDER BY u.role ASC, u.full_name ASC`
      );

      if (user.role === 'chef_section') {
        rows = rows.filter(
          (r) => r.role === 'scooter' && r.section_id === user.sectionId
        );
      }

      const activeAssignments = await db.all<{
        id: number;
        user_id: number;
        circonscription_id: CirconscriptionId;
        commune: string;
        is_primary: number;
        active_from: Date | string;
        active_to: Date | string | null;
        reason: string | null;
      }>(
        `SELECT id, user_id, circonscription_id, commune, is_primary, active_from, active_to, reason
         FROM assignments WHERE active_to IS NULL ORDER BY circonscription_id, commune`
      );

      const assignByUser = new Map<number, typeof activeAssignments>();
      for (const a of activeAssignments) {
        const list = assignByUser.get(a.user_id) ?? [];
        list.push(a);
        assignByUser.set(a.user_id, list);
      }

      const openCounts = new Map<number, number>();
      const treatedCounts = new Map<number, number>();
      const statsRows = await db.all<{
        assigned_to: number;
        status: string;
        cnt: number;
      }>(
        `SELECT assigned_to, status, COUNT(*)::int AS cnt
         FROM anomalies
         WHERE deleted_at IS NULL AND assigned_to IS NOT NULL
         GROUP BY assigned_to, status`
      );
      for (const sr of statsRows) {
        if (sr.status === 'treated') {
          treatedCounts.set(sr.assigned_to, sr.cnt);
        } else {
          openCounts.set(
            sr.assigned_to,
            (openCounts.get(sr.assigned_to) ?? 0) + sr.cnt
          );
        }
      }

      res.json({
        users: rows.map((r) => ({
          id: r.id,
          username: r.username,
          fullName: r.full_name,
          role: r.role,
          sectionId: r.section_id,
          circonscriptionId: r.circonscription_id ?? null,
          sectionName: r.section_name,
          sectionNameAr: r.section_name_ar,
          phone: r.phone,
          mustChangePassword: r.must_change_password === 1,
          active: r.active === 1,
          lastLoginAt: toIsoNullable(r.last_login_at),
          createdAt: toIso(r.created_at),
          updatedAt: toIso(r.updated_at),
          openAssignedCount: openCounts.get(r.id) ?? 0,
          treatedCount: treatedCounts.get(r.id) ?? 0,
          activeAssignments: (assignByUser.get(r.id) ?? []).map((a) => ({
            id: a.id,
            userId: a.user_id,
            circonscriptionId: a.circonscription_id,
            commune: a.commune,
            isPrimary: a.is_primary === 1,
            activeFrom: toIso(a.active_from),
            activeTo: toIsoNullable(a.active_to),
            reason: a.reason,
          })),
        })),
      });
    })
  );

  // Create user (admin only)
  router.post(
    '/users',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = createUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message || 'Données utilisateur invalides.',
        });
        return;
      }

      const d = parsed.data;
      const username = d.username.toLowerCase();
      const exists = await db.get<{ id: number }>(
        'SELECT id FROM users WHERE lower(username) = $1',
        [username]
      );
      if (exists) {
        res.status(409).json({
          code: 'USERNAME_TAKEN',
          error: 'Cet identifiant existe déjà.',
        });
        return;
      }

      if (d.sectionId !== undefined && d.sectionId !== null) {
        const sec = await db.get<{ id: number }>(
          'SELECT id FROM sections WHERE id = $1',
          [d.sectionId]
        );
        if (!sec) {
          res.status(400).json({
            code: 'INVALID_SECTION',
            error: 'Section introuvable.',
          });
          return;
        }
      }

      const settings = await getAppSettings(db);
      const rawPassword =
        d.temporaryPassword?.trim() ||
        `Alg16!${crypto.randomBytes(4).toString('hex')}`;
      const pwdErr = validatePasswordStrength(
        rawPassword,
        settings.minPasswordLength
      );
      if (pwdErr) {
        res.status(400).json({ code: 'WEAK_PASSWORD', error: pwdErr });
        return;
      }

      const effectiveSectionId =
        d.role === 'responsable_general' ||
        d.role === 'intercepteur_reseaux' ||
        d.role === 'responsable_ca'
          ? null
          : (d.sectionId ?? null);

      const effectiveCircId =
        d.role === 'responsable_ca'
          ? d.circonscriptionId?.trim() || null
          : null;

      if (d.role === 'responsable_ca') {
        if (!effectiveCircId || !isValidCirconscriptionId(effectiveCircId)) {
          res.status(400).json({
            code: 'CIRCONSCRIPTION_REQUIRED',
            error:
              'Une circonscription administrative valide est obligatoire pour le rôle responsable_ca.',
          });
          return;
        }
        const conflict = await findActiveCaAccountConflict(db, effectiveCircId);
        if (conflict) {
          res.status(409).json({
            code: 'CA_ACCOUNT_ALREADY_ACTIVE',
            error: `Un compte actif existe déjà pour cette circonscription (${conflict.username}).`,
          });
          return;
        }
      }

      const hash = await hashPassword(rawPassword);
      let inserted: { id: number } | undefined;
      try {
        inserted = await db.get<{ id: number }>(
          `INSERT INTO users (username, full_name, role, section_id, circonscription_id, phone, password_hash, must_change_password, active)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 1, 1)
           RETURNING id`,
          [
            username,
            d.fullName,
            d.role,
            effectiveSectionId,
            effectiveCircId,
            d.phone ?? null,
            hash,
          ]
        );
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23505') {
          res.status(409).json({
            code: 'CA_ACCOUNT_ALREADY_ACTIVE',
            error:
              'Un compte actif existe déjà pour cette circonscription ou cet identifiant est déjà utilisé.',
          });
          return;
        }
        throw err;
      }

      const newId = inserted!.id;
      if (d.role === 'chef_section' && effectiveSectionId) {
        await db.run('UPDATE sections SET chef_user_id = $1 WHERE id = $2', [
          newId,
          effectiveSectionId,
        ]);
      }

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_USER',
        entity: 'user',
        entityId: newId,
        details: {
          username,
          role: d.role,
          sectionId: effectiveSectionId,
          circonscriptionId: effectiveCircId,
        },
        ip: getClientIp(req),
      });

      res.status(201).json({
        user: {
          id: newId,
          username,
          fullName: d.fullName,
          role: d.role,
          sectionId: effectiveSectionId,
          circonscriptionId: effectiveCircId,
          phone: d.phone ?? null,
          mustChangePassword: true,
          active: true,
        },
        temporaryPassword: rawPassword,
      });
    })
  );

  // Update user / soft deactivate (admin only)
  router.patch(
    '/users/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetId = parsePositiveInt(req.params.id);
      if (!targetId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant utilisateur invalide.' });
        return;
      }
      const existing = await db.get<{
        id: number;
        username: string;
        full_name: string;
        role: string;
        section_id: number | null;
        circonscription_id: string | null;
        phone: string | null;
        active: number;
      }>('SELECT * FROM users WHERE id = $1', [targetId]);
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Compte introuvable.' });
        return;
      }

      const parsed = patchUserSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message || 'Données invalides.',
        });
        return;
      }

      const d = parsed.data;
      if (targetId === req.authUser!.id && d.active === false) {
        res.status(400).json({
          code: 'SELF_DEACTIVATE',
          error: 'Vous ne pouvez pas désactiver votre propre compte administrateur.',
        });
        return;
      }

      const nextUsername =
        d.username !== undefined ? d.username.toLowerCase() : existing.username;
      const usernameChanged = nextUsername !== existing.username.toLowerCase();
      if (usernameChanged) {
        const taken = await db.get<{ id: number }>(
          'SELECT id FROM users WHERE lower(username) = $1 AND id <> $2',
          [nextUsername, targetId]
        );
        if (taken) {
          res.status(409).json({
            code: 'USERNAME_TAKEN',
            error: 'Cet identifiant existe déjà.',
          });
          return;
        }
      }

      if (d.sectionId !== undefined && d.sectionId !== null) {
        const sec = await db.get<{ id: number }>(
          'SELECT id FROM sections WHERE id = $1',
          [d.sectionId]
        );
        if (!sec) {
          res.status(400).json({ code: 'INVALID_SECTION', error: 'Section introuvable.' });
          return;
        }
      }

      const nextActive =
        d.active !== undefined ? (d.active ? 1 : 0) : existing.active;
      const nextRole = d.role ?? existing.role;
      const nextSectionId =
        nextRole === 'responsable_general' ||
        nextRole === 'intercepteur_reseaux' ||
        nextRole === 'responsable_ca'
          ? null
          : d.sectionId !== undefined
            ? d.sectionId
            : existing.section_id;

      const nextCircId =
        nextRole === 'responsable_ca'
          ? d.circonscriptionId !== undefined
            ? d.circonscriptionId?.trim() || null
            : existing.circonscription_id
          : null;

      if (nextRole === 'responsable_ca') {
        if (!nextCircId || !isValidCirconscriptionId(nextCircId)) {
          res.status(400).json({
            code: 'CIRCONSCRIPTION_REQUIRED',
            error:
              'Une circonscription administrative valide est obligatoire pour le rôle responsable_ca.',
          });
          return;
        }
        if (nextActive === 1) {
          const conflict = await findActiveCaAccountConflict(
            db,
            nextCircId,
            targetId
          );
          if (conflict) {
            res.status(409).json({
              code: 'CA_ACCOUNT_ALREADY_ACTIVE',
              error: `Un compte actif existe déjà pour cette circonscription (${conflict.username}).`,
            });
            return;
          }
        }
      }

      try {
        await db.run(
          `UPDATE users
           SET username = $1, full_name = $2, role = $3, section_id = $4, circonscription_id = $5, phone = $6, active = $7, updated_at = now()
           WHERE id = $8`,
          [
            nextUsername,
            d.fullName ?? existing.full_name,
            nextRole,
            nextSectionId,
            nextCircId,
            d.phone !== undefined ? d.phone : existing.phone,
            nextActive,
            targetId,
          ]
        );
        if (existing.role === 'chef_section' && nextRole !== 'chef_section') {
          await db.run(
            'UPDATE sections SET chef_user_id = NULL WHERE chef_user_id = $1',
            [targetId]
          );
        }
      } catch (err) {
        const pgErr = err as { code?: string };
        if (pgErr?.code === '23505') {
          res.status(409).json({
            code: usernameChanged ? 'USERNAME_TAKEN' : 'CA_ACCOUNT_ALREADY_ACTIVE',
            error: usernameChanged
              ? 'Cet identifiant existe déjà.'
              : 'Un compte actif existe déjà pour cette circonscription.',
          });
          return;
        }
        throw err;
      }

      const scopeChanged =
        nextRole !== existing.role || nextCircId !== existing.circonscription_id;
      if (nextActive === 0 || scopeChanged) {
        await revokeUserSessions(db, targetId);
        telemetryHub?.disconnectUserSockets(
          targetId,
          nextActive === 0 ? 'account_suspended' : 'scope_changed'
        );
      }

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action:
          nextActive === 0 && existing.active === 1
            ? 'DEACTIVATE_USER'
            : 'UPDATE_USER',
        entity: 'user',
        entityId: targetId,
        details: usernameChanged
          ? { ...d, username: nextUsername, previousUsername: existing.username }
          : d,
        ip: getClientIp(req),
      });

      res.json({ ok: true, username: nextUsername, circonscriptionId: nextCircId });
    })
  );

  // Hard-delete a user account (admin only, with safety guards)
  router.delete(
    '/users/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }
      if (targetId === req.authUser!.id) {
        res.status(400).json({
          code: 'SELF_DELETE',
          error: 'Vous ne pouvez pas supprimer votre propre compte administrateur.',
        });
        return;
      }

      const target = await db.get<{
        id: number;
        username: string;
        role: string;
      }>('SELECT id, username, role FROM users WHERE id = $1', [targetId]);
      if (!target) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Compte introuvable.' });
        return;
      }

      if (target.role === 'admin') {
        const activeAdmins = await db.get<{ cnt: number }>(
          "SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin' AND active = 1"
        );
        if ((activeAdmins?.cnt ?? 0) <= 1) {
          res.status(400).json({
            code: 'LAST_ADMIN',
            error: 'Impossible de supprimer le dernier administrateur actif.',
          });
          return;
        }
      }

      await revokeUserSessions(db, targetId);
      telemetryHub?.disconnectUserSockets(targetId, 'account_deleted');
      await db.transaction(async (tx) => {
        await tx.run('UPDATE sections SET chef_user_id = NULL WHERE chef_user_id = $1', [
          targetId,
        ]);
        await tx.run('DELETE FROM users WHERE id = $1', [targetId]);
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_USER',
        entity: 'user',
        entityId: targetId,
        details: { username: target.username, role: target.role },
        ip: getClientIp(req),
      });

      res.json({ ok: true });
    })
  );

  // Reset user password -> returns temporary password ONCE and revokes sessions
  router.post(
    '/users/:id/reset-password',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetId = parsePositiveInt(req.params.id);
      if (!targetId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant utilisateur invalide.' });
        return;
      }
      const user = await db.get<{ id: number; username: string }>(
        'SELECT id, username FROM users WHERE id = $1',
        [targetId]
      );
      if (!user) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Compte introuvable.' });
        return;
      }

      const tempPwd = `Alg16!${crypto.randomBytes(4).toString('hex')}`;
      const hash = await hashPassword(tempPwd);
      await db.run(
        'UPDATE users SET password_hash = $1, must_change_password = 1, updated_at = now() WHERE id = $2',
        [hash, targetId]
      );

      await revokeUserSessions(db, targetId);
      telemetryHub?.disconnectUserSockets(targetId, 'password_reset');

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'RESET_PASSWORD',
        entity: 'user',
        entityId: targetId,
        details: { username: user.username },
        ip: getClientIp(req),
      });

      res.json({ temporaryPassword: tempPwd });
    })
  );

  // Revoke all active mobile/web sessions for a user (admin only)
  router.post(
    '/users/:id/revoke-sessions',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetId = parsePositiveInt(req.params.id);
      if (!targetId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant utilisateur invalide.' });
        return;
      }
      const user = await db.get<{ id: number; username: string }>(
        'SELECT id, username FROM users WHERE id = $1',
        [targetId]
      );
      if (!user) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Compte introuvable.' });
        return;
      }

      await revokeUserSessions(db, targetId);
      telemetryHub?.disconnectUserSockets(targetId, 'session_revoked');

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'REVOKE_SESSIONS',
        entity: 'user',
        entityId: targetId,
        details: { username: user.username },
        ip: getClientIp(req),
      });

      res.json({ ok: true });
    })
  );

  // Active assignments for a user
  router.get(
    '/users/:id/assignments',
    requireAuth,
    requireRole('admin', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetId = parsePositiveInt(req.params.id);
      if (!targetId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant utilisateur invalide.' });
        return;
      }
      if (
        req.authUser!.role === 'chef_section' &&
        !req.authScope!.sectionScooterIds.has(targetId)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Agent introuvable.' });
        return;
      }
      const rows = await db.all<{
        id: number;
        user_id: number;
        circonscription_id: CirconscriptionId;
        commune: string;
        is_primary: number;
        active_from: Date | string;
        active_to: Date | string | null;
        assigned_by: number | null;
        assigned_by_name: string | null;
        reason: string | null;
      }>(
        `SELECT a.*, u.full_name AS assigned_by_name
         FROM assignments a
         LEFT JOIN users u ON u.id = a.assigned_by
         WHERE a.user_id = $1 AND a.active_to IS NULL
         ORDER BY a.circonscription_id, a.commune`,
        [targetId]
      );

      res.json({
        assignments: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          circonscriptionId: r.circonscription_id,
          commune: r.commune,
          isPrimary: r.is_primary === 1,
          activeFrom: toIso(r.active_from),
          activeTo: toIsoNullable(r.active_to),
          assignedBy: r.assigned_by,
          assignedByName: r.assigned_by_name,
          reason: r.reason,
        })),
      });
    })
  );

  // Replace active assignments for a scooter (archives old ones with active_to = now)
  router.put(
    '/users/:id/assignments',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetId = parsePositiveInt(req.params.id);
      if (!targetId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant utilisateur invalide.' });
        return;
      }
      const targetUser = await db.get<{
        id: number;
        username: string;
        role: string;
      }>('SELECT id, username, role FROM users WHERE id = $1', [targetId]);
      if (!targetUser) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Utilisateur introuvable.' });
        return;
      }

      const parsed = assignmentsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message || 'Affectation invalide.',
        });
        return;
      }

      const d = parsed.data;
      const seen = new Set<string>();
      const validItems: {
        circonscriptionId: CirconscriptionId;
        commune: string;
        isPrimary: boolean;
      }[] = [];

      for (const item of d.items) {
        const circ = item.circonscriptionId as CirconscriptionId;
        if (!isValidCommuneInCirc(circ, item.commune)) {
          res.status(400).json({
            code: 'INVALID_TERRITORY',
            error: `Commune "${item.commune}" invalide pour ${circ}.`,
          });
          return;
        }
        const key = `${circ}::${item.commune}`;
        if (seen.has(key)) continue;
        seen.add(key);
        validItems.push({
          circonscriptionId: circ,
          commune: item.commune,
          isPrimary: item.isPrimary ?? true,
        });
      }

      const previousRows = await db.all<{
        circonscription_id: string;
        commune: string;
      }>(
        'SELECT circonscription_id, commune FROM assignments WHERE user_id = $1 AND active_to IS NULL',
        [targetId]
      );

      const newKeys = new Set(
        validItems.map((i) => `${i.circonscriptionId}::${i.commune}`)
      );
      const removedCommunes = previousRows.filter(
        (p) => !newKeys.has(`${p.circonscription_id}::${p.commune}`)
      );

      const nowIso = d.activeFrom?.trim() || new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.run(
          'UPDATE assignments SET active_to = $1 WHERE user_id = $2 AND active_to IS NULL',
          [nowIso, targetId]
        );

        for (const item of validItems) {
          await tx.run(
            `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from, active_to, assigned_by, reason)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              targetId,
              item.circonscriptionId,
              item.commune,
              item.isPrimary ? 1 : 0,
              nowIso,
              d.tempUntil ?? null,
              req.authUser!.id,
              d.reason,
            ]
          );
        }

        if (removedCommunes.length > 0 && d.openAnomalyAction !== 'keep') {
          const nextAssignee =
            d.openAnomalyAction === 'reassign' && d.reassignToUserId
              ? d.reassignToUserId
              : null;
          for (const rem of removedCommunes) {
            await tx.run(
              `UPDATE anomalies
               SET assigned_to = $1, updated_at = now()
               WHERE assigned_to = $2 AND circonscription = $3 AND commune = $4 AND status != 'treated' AND deleted_at IS NULL`,
              [nextAssignee, targetId, rem.circonscription_id, rem.commune]
            );
          }
        }
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_ASSIGNMENTS',
        entity: 'user',
        entityId: targetId,
        details: {
          username: targetUser.username,
          previousCount: previousRows.length,
          nextCount: validItems.length,
          reason: d.reason,
          openAnomalyAction: d.openAnomalyAction,
        },
        ip: getClientIp(req),
      });

      if (targetId !== req.authUser!.id) {
        await createAndPushNotifications(db, telemetryHub, {
          userIds: [targetId],
          kind: 'assignments_updated',
          title: 'Périmètre terrain mis à jour',
          body: `${validItems.length} commune(s) active(s) assignée(s) · ${d.reason}`,
          severity: 'info',
          entityType: 'user',
          entityId: String(targetId),
          linkTab: 'scooter',
        });
      }

      res.json({
        ok: true,
        count: validItems.length,
        removedCount: removedCommunes.length,
      });
    })
  );

  // Assignment history for a scooter
  router.get(
    '/users/:id/assignments/history',
    requireAuth,
    requireRole('admin', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetId = parsePositiveInt(req.params.id);
      if (!targetId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant utilisateur invalide.' });
        return;
      }
      if (
        req.authUser!.role === 'chef_section' &&
        !req.authScope!.sectionScooterIds.has(targetId)
      ) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Agent introuvable.' });
        return;
      }
      const rows = await db.all<{
        id: number;
        user_id: number;
        circonscription_id: CirconscriptionId;
        commune: string;
        is_primary: number;
        active_from: Date | string;
        active_to: Date | string | null;
        assigned_by: number | null;
        assigned_by_name: string | null;
        reason: string | null;
      }>(
        `SELECT a.*, u.full_name AS assigned_by_name
         FROM assignments a
         LEFT JOIN users u ON u.id = a.assigned_by
         WHERE a.user_id = $1
         ORDER BY a.active_from DESC, a.id DESC`,
        [targetId]
      );

      res.json({
        history: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          circonscriptionId: r.circonscription_id,
          commune: r.commune,
          isPrimary: r.is_primary === 1,
          activeFrom: toIso(r.active_from),
          activeTo: toIsoNullable(r.active_to),
          assignedBy: r.assigned_by,
          assignedByName: r.assigned_by_name,
          reason: r.reason,
        })),
      });
    })
  );

  // Bulk transfer perimeter from scooter A to scooter B (leave / replacement)
  router.post(
    '/users/:id/transfer-assignments',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const fromUserId = parsePositiveInt(req.params.id);
      if (!fromUserId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant utilisateur invalide.' });
        return;
      }
      const parsed = transferAssignmentsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Paramètres de transfert invalides.' });
        return;
      }

      const { toUserId, reason, tempUntil, includeOpenAnomalies } = parsed.data;
      if (fromUserId === toUserId) {
        res.status(400).json({ code: 'SAME_USER', error: 'Sélectionnez un scooter destinataire différent.' });
        return;
      }

      const targetUser = await db.get<{ id: number; active: number }>(
        'SELECT id, active FROM users WHERE id = $1',
        [toUserId]
      );
      if (!targetUser || targetUser.active !== 1) {
        res.status(404).json({
          code: 'TARGET_NOT_FOUND',
          error: 'Compte destinataire introuvable ou désactivé.',
        });
        return;
      }

      const sourceAssignments = await db.all<{
        circonscription_id: string;
        commune: string;
        is_primary: number;
      }>(
        'SELECT circonscription_id, commune, is_primary FROM assignments WHERE user_id = $1 AND active_to IS NULL',
        [fromUserId]
      );

      if (sourceAssignments.length === 0) {
        res.status(400).json({
          code: 'NO_ASSIGNMENTS',
          error: 'Ce scooter n’a aucune affectation active à transférer.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      await db.transaction(async (tx) => {
        if (!tempUntil) {
          await tx.run(
            'UPDATE assignments SET active_to = $1 WHERE user_id = $2 AND active_to IS NULL',
            [nowIso, fromUserId]
          );
        }

        const existingTargetRows = await tx.all<{
          circonscription_id: string;
          commune: string;
        }>(
          'SELECT circonscription_id, commune FROM assignments WHERE user_id = $1 AND active_to IS NULL',
          [toUserId]
        );
        const existingTarget = new Set(
          existingTargetRows.map((r) => `${r.circonscription_id}::${r.commune}`)
        );

        for (const a of sourceAssignments) {
          if (existingTarget.has(`${a.circonscription_id}::${a.commune}`)) continue;
          await tx.run(
            `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from, active_to, assigned_by, reason)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [
              toUserId,
              a.circonscription_id,
              a.commune,
              tempUntil ? 0 : a.is_primary,
              nowIso,
              tempUntil ?? null,
              req.authUser!.id,
              `Transfert depuis #${fromUserId} : ${reason}`,
            ]
          );
        }

        if (includeOpenAnomalies) {
          await tx.run(
            `UPDATE anomalies
             SET assigned_to = $1, updated_at = now()
             WHERE assigned_to = $2 AND status != 'treated' AND deleted_at IS NULL`,
            [toUserId, fromUserId]
          );
        }
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'TRANSFER_ASSIGNMENTS',
        entity: 'user',
        entityId: fromUserId,
        details: {
          fromUserId,
          toUserId,
          transferredCommunes: sourceAssignments.length,
          tempUntil: tempUntil ?? null,
          reason,
        },
        ip: getClientIp(req),
      });

      if (toUserId !== req.authUser!.id) {
        await createAndPushNotifications(db, telemetryHub, {
          userIds: [toUserId],
          kind: 'assignments_updated',
          title: 'Nouveau périmètre transféré',
          body: `${sourceAssignments.length} commune(s) ajoutée(s) à votre secteur · ${reason}`,
          severity: 'warning',
          entityType: 'user',
          entityId: String(toUserId),
          linkTab: 'scooter',
        });
      }

      if (fromUserId !== req.authUser!.id && !tempUntil) {
        await createAndPushNotifications(db, telemetryHub, {
          userIds: [fromUserId],
          kind: 'assignments_updated',
          title: 'Périmètre transféré',
          body: `${sourceAssignments.length} commune(s) transférée(s) · ${reason}`,
          severity: 'info',
          entityType: 'user',
          entityId: String(fromUserId),
          linkTab: 'scooter',
        });
      }

      res.json({ ok: true, transferredCount: sourceAssignments.length });
    })
  );

  // Inverse territorial coverage view: 14 CA -> 57 communes -> covering scooters + alerts
  router.get(
    '/assignments/coverage',
    requireAuth,
    requireRole('admin', 'responsable_general', 'chef_section'),
    asyncHandler(async (_req, res) => {
      const rows = await db.all<{
        circonscription_id: CirconscriptionId;
        commune: string;
        is_primary: number;
        user_id: number;
        username: string;
        full_name: string;
        section_id: number | null;
      }>(
        `SELECT a.circonscription_id, a.commune, a.is_primary, u.id AS user_id, u.username, u.full_name, u.section_id
         FROM assignments a
         JOIN users u ON u.id = a.user_id
         WHERE a.active_to IS NULL AND u.active = 1 AND u.role = 'scooter'
         ORDER BY u.full_name ASC`
      );

      const map = new Map<
        string,
        {
          userId: number;
          username: string;
          fullName: string;
          sectionId: number | null;
          isPrimary: boolean;
        }[]
      >();
      for (const r of rows) {
        const key = `${r.circonscription_id}::${r.commune}`;
        const list = map.get(key) ?? [];
        list.push({
          userId: r.user_id,
          username: r.username,
          fullName: r.full_name,
          sectionId: r.section_id,
          isPrimary: r.is_primary === 1,
        });
        map.set(key, list);
      }

      const coverage = CIRCONSCRIPTIONS.map((circ) => ({
        circonscriptionId: circ.id,
        label: circ.label,
        labelAr: circ.labelAr,
        communes: circ.communeDetails.map((com) => {
          const scooters = map.get(`${circ.id}::${com.nameFr}`) ?? [];
          return {
            commune: com.nameFr,
            communeAr: com.nameAr,
            scooters,
            status:
              scooters.length === 0
                ? 'uncovered'
                : scooters.length > 1
                ? 'overcovered'
                : 'covered',
          };
        }),
      }));

      res.json({ coverage });
    })
  );

  // Sections CRUD
  router.get(
    '/sections',
    requireAuth,
    requireRole('admin', 'responsable_general', 'chef_section'),
    asyncHandler(async (_req, res) => {
      const rows = await db.all<{
        id: number;
        name: string;
        name_ar: string;
        chef_user_id: number | null;
        chef_name: string | null;
        chef_username: string | null;
        created_at: Date | string;
        scooter_count: number;
      }>(
        `SELECT s.*, u.full_name AS chef_name, u.username AS chef_username,
                (SELECT COUNT(*)::int FROM users sc WHERE sc.section_id = s.id AND sc.role = 'scooter' AND sc.active = 1) AS scooter_count
         FROM sections s
         LEFT JOIN users u ON u.id = s.chef_user_id
         ORDER BY s.id ASC`
      );

      res.json({
        sections: rows.map((r) => ({
          id: r.id,
          name: r.name,
          nameAr: r.name_ar,
          chefUserId: r.chef_user_id,
          chefName: r.chef_name,
          chefUsername: r.chef_username,
          createdAt: toIso(r.created_at),
          scooterCount: r.scooter_count,
        })),
      });
    })
  );

  router.post(
    '/sections',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = sectionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Données section invalides.' });
        return;
      }

      const d = parsed.data;
      const inserted = await db.get<{ id: number }>(
        'INSERT INTO sections (name, name_ar, chef_user_id) VALUES ($1, $2, $3) RETURNING id',
        [d.name, d.nameAr, d.chefUserId ?? null]
      );

      const sectionId = inserted!.id;
      if (d.chefUserId) {
        await db.run('UPDATE users SET section_id = $1 WHERE id = $2', [
          sectionId,
          d.chefUserId,
        ]);
      }

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CREATE_SECTION',
        entity: 'section',
        entityId: sectionId,
        details: d,
        ip: getClientIp(req),
      });

      res.status(201).json({ id: sectionId });
    })
  );

  router.patch(
    '/sections/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const sectionId = parsePositiveInt(req.params.id);
      if (!sectionId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant de section invalide.' });
        return;
      }
      const existing = await db.get<{
        id: number;
        name: string;
        name_ar: string;
        chef_user_id: number | null;
      }>('SELECT * FROM sections WHERE id = $1', [sectionId]);
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Section introuvable.' });
        return;
      }

      const parsed = sectionSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Données invalides.' });
        return;
      }

      const d = parsed.data;
      const nextChef =
        d.chefUserId !== undefined ? d.chefUserId : existing.chef_user_id;
      await db.run(
        'UPDATE sections SET name = $1, name_ar = $2, chef_user_id = $3 WHERE id = $4',
        [
          d.name ?? existing.name,
          d.nameAr !== undefined ? d.nameAr : existing.name_ar,
          nextChef,
          sectionId,
        ]
      );

      if (nextChef) {
        await db.run('UPDATE users SET section_id = $1 WHERE id = $2', [
          sectionId,
          nextChef,
        ]);
      }

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_SECTION',
        entity: 'section',
        entityId: sectionId,
        details: d,
        ip: getClientIp(req),
      });

      res.json({ ok: true });
    })
  );

  // Delete a section safely (unlinks users first)
  router.delete(
    '/sections/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const sectionId = parsePositiveInt(req.params.id);
      if (!sectionId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant de section invalide.' });
        return;
      }
      const existing = await db.get<{ id: number; name: string }>(
        'SELECT id, name FROM sections WHERE id = $1',
        [sectionId]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Section introuvable.' });
        return;
      }

      await db.transaction(async (tx) => {
        await tx.run('UPDATE users SET section_id = NULL WHERE section_id = $1', [
          sectionId,
        ]);
        await tx.run('DELETE FROM sections WHERE id = $1', [sectionId]);
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'DELETE_SECTION',
        entity: 'section',
        entityId: sectionId,
        details: { name: existing.name },
        ip: getClientIp(req),
      });

      res.json({ ok: true });
    })
  );

  // Assignment proposals (chef_section proposes, admin approves/rejects)
  router.get(
    '/assignment-proposals',
    requireAuth,
    requireRole('admin', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      let rows = await db.all<{
        id: number;
        section_id: number;
        section_name: string;
        user_id: number;
        user_name: string;
        proposed_by: number;
        proposed_by_name: string;
        status: 'pending' | 'approved' | 'rejected';
        communes_json: string;
        reason: string;
        admin_note: string | null;
        created_at: Date | string;
        resolved_at: Date | string | null;
      }>(
        `SELECT p.*, s.name AS section_name, u.full_name AS user_name, pb.full_name AS proposed_by_name
         FROM assignment_proposals p
         JOIN sections s ON s.id = p.section_id
         JOIN users u ON u.id = p.user_id
         JOIN users pb ON pb.id = p.proposed_by
         ORDER BY p.created_at DESC`
      );

      if (user.role === 'chef_section') {
        rows = rows.filter((r) => r.section_id === user.sectionId);
      }

      res.json({
        proposals: rows.map((r) => ({
          id: r.id,
          sectionId: r.section_id,
          sectionName: r.section_name,
          userId: r.user_id,
          userName: r.user_name,
          proposedBy: r.proposed_by,
          proposedByName: r.proposed_by_name,
          status: r.status,
          communes: JSON.parse(r.communes_json),
          reason: r.reason,
          adminNote: r.admin_note,
          createdAt: toIso(r.created_at),
          resolvedAt: toIsoNullable(r.resolved_at),
        })),
      });
    })
  );

  router.post(
    '/assignment-proposals',
    requireAuth,
    requireRole('chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = proposalCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Proposition invalide.' });
        return;
      }

      const chef = req.authUser!;
      if (
        !chef.sectionId ||
        !req.authScope!.sectionScooterIds.has(parsed.data.userId)
      ) {
        res.status(403).json({
          code: 'OUT_OF_SECTION',
          error: 'Ce scooter ne relève pas de votre section.',
        });
        return;
      }

      const inserted = await db.get<{ id: number }>(
        `INSERT INTO assignment_proposals (section_id, user_id, proposed_by, communes_json, reason)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [
          chef.sectionId,
          parsed.data.userId,
          chef.id,
          JSON.stringify(parsed.data.communes),
          parsed.data.reason,
        ]
      );

      await writeAuditLog(db, {
        userId: chef.id,
        action: 'PROPOSE_ASSIGNMENT',
        entity: 'assignment_proposal',
        entityId: inserted!.id,
        details: parsed.data,
        ip: getClientIp(req),
      });

      const admins = await resolveScopedRecipients(db, {
        includeAdmins: true,
        excludeUserId: chef.id,
      });
      await createAndPushNotifications(db, telemetryHub, {
        userIds: admins,
        kind: 'proposal_created',
        title: `Proposition d’affectation · Section`,
        body: `${chef.fullName} propose ${parsed.data.communes.length} commune(s) : ${parsed.data.reason}`,
        severity: 'info',
        entityType: 'assignment_proposal',
        entityId: String(inserted!.id),
        linkTab: 'admin',
      });

      res.status(201).json({ id: inserted!.id });
    })
  );

  router.patch(
    '/assignment-proposals/:id',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const proposalId = parsePositiveInt(req.params.id);
      if (!proposalId) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant de proposition invalide.' });
        return;
      }
      const parsed = proposalResolveSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Décision invalide.' });
        return;
      }

      const proposal = await db.get<{
        id: number;
        user_id: number;
        status: string;
        communes_json: string;
        reason: string;
      }>('SELECT * FROM assignment_proposals WHERE id = $1', [proposalId]);
      if (!proposal || proposal.status !== 'pending') {
        res.status(404).json({
          code: 'NOT_FOUND',
          error: 'Proposition introuvable ou déjà traitée.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx.run(
          `UPDATE assignment_proposals SET status = $1, admin_note = $2, resolved_at = $3 WHERE id = $4`,
          [
            parsed.data.decision,
            parsed.data.adminNote ?? null,
            nowIso,
            proposalId,
          ]
        );

        if (parsed.data.decision === 'approved') {
          const communes = JSON.parse(proposal.communes_json) as {
            circonscriptionId: CirconscriptionId;
            commune: string;
          }[];
          await tx.run(
            'UPDATE assignments SET active_to = $1 WHERE user_id = $2 AND active_to IS NULL',
            [nowIso, proposal.user_id]
          );

          for (const item of communes) {
            if (!isValidCommuneInCirc(item.circonscriptionId, item.commune)) continue;
            await tx.run(
              `INSERT INTO assignments (user_id, circonscription_id, commune, is_primary, active_from, assigned_by, reason)
               VALUES ($1, $2, $3, 1, $4, $5, $6)`,
              [
                proposal.user_id,
                item.circonscriptionId,
                item.commune,
                nowIso,
                req.authUser!.id,
                `Proposition chef validée : ${proposal.reason}`,
              ]
            );
          }
        }
      });

      const proposalDetail = await db.get<{ proposed_by: number; user_id: number }>(
        'SELECT proposed_by, user_id FROM assignment_proposals WHERE id = $1',
        [proposalId]
      );

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: `PROPOSAL_${parsed.data.decision.toUpperCase()}`,
        entity: 'assignment_proposal',
        entityId: proposalId,
        ip: getClientIp(req),
      });

      if (proposalDetail) {
        const recipients = await resolveScopedRecipients(db, {
          userIds:
            parsed.data.decision === 'approved'
              ? [proposalDetail.proposed_by, proposalDetail.user_id]
              : [proposalDetail.proposed_by],
          excludeUserId: req.authUser!.id,
        });
        await createAndPushNotifications(db, telemetryHub, {
          userIds: recipients,
          kind:
            parsed.data.decision === 'approved'
              ? 'proposal_approved'
              : 'proposal_rejected',
          title:
            parsed.data.decision === 'approved'
              ? 'Proposition d’affectation approuvée'
              : 'Proposition d’affectation refusée',
          body: parsed.data.adminNote
            ? parsed.data.adminNote
            : proposal.reason,
          severity: parsed.data.decision === 'approved' ? 'success' : 'warning',
          entityType: 'assignment_proposal',
          entityId: String(proposalId),
          linkTab: 'chef',
        });
      }

      res.json({ ok: true });
    })
  );

  // Audit log (admin only) + CSV export
  router.get(
    '/audit',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const userIdFilter = req.query.userId ? Number(req.query.userId) : null;
      const actionFilter =
        typeof req.query.action === 'string' && req.query.action.trim()
          ? req.query.action.trim()
          : null;
      const dateFrom =
        typeof req.query.dateFrom === 'string' && req.query.dateFrom.trim()
          ? req.query.dateFrom.trim()
          : null;
      const dateTo =
        typeof req.query.dateTo === 'string' && req.query.dateTo.trim()
          ? req.query.dateTo.trim()
          : null;

      const conditions: string[] = [];
      const params: unknown[] = [];

      if (userIdFilter && Number.isInteger(userIdFilter)) {
        params.push(userIdFilter);
        conditions.push(`a.user_id = $${params.length}`);
      }
      if (actionFilter) {
        params.push(actionFilter);
        conditions.push(`a.action = $${params.length}`);
      }
      if (dateFrom) {
        params.push(dateFrom);
        conditions.push(`a.created_at::date >= $${params.length}::date`);
      }
      if (dateTo) {
        params.push(dateTo);
        conditions.push(`a.created_at::date <= $${params.length}::date`);
      }

      const whereSql =
        conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const rows = await db.all<{
        id: number;
        user_id: number | null;
        username: string | null;
        full_name: string | null;
        action: string;
        entity: string;
        entity_id: string | null;
        details_json: string;
        ip: string | null;
        created_at: Date | string;
      }>(
        `SELECT a.*, u.username, u.full_name
         FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id
         ${whereSql}
         ORDER BY a.id DESC
         LIMIT 500`,
        params
      );

      if (req.query.format === 'csv') {
        const escape = (v: string) => `"${v.replace(/"/g, '""')}"`;
        const header = [
          'ID',
          'Date',
          'Utilisateur',
          'Action',
          'Entité',
          'ID Entité',
          'IP',
          'Détails',
        ]
          .map(escape)
          .join(';');
        const lines = rows.map((r) =>
          [
            String(r.id),
            toIso(r.created_at),
            r.username || 'système',
            r.action,
            r.entity,
            r.entity_id || '',
            r.ip || '',
            r.details_json,
          ]
            .map(escape)
            .join(';')
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="audit_wilaya_alger.csv"'
        );
        res.send('\uFEFF' + [header, ...lines].join('\n'));
        return;
      }

      res.json({
        logs: rows.map((r) => ({
          id: r.id,
          userId: r.user_id,
          username: r.username,
          fullName: r.full_name,
          action: r.action,
          entity: r.entity,
          entityId: r.entity_id,
          details: JSON.parse(r.details_json || '{}'),
          ip: r.ip,
          createdAt: toIso(r.created_at),
        })),
      });
    })
  );

  // Settings
  router.get(
    '/settings',
    requireAuth,
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      res.json({ settings: await getAppSettings(db) });
    })
  );

  router.patch(
    '/settings',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = settingsSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message || 'Paramètres invalides.',
        });
        return;
      }
      const current = await getAppSettings(db);
      const {
        loginPageConfig: patchLoginCfg,
        qualifyAllowedRoles: patchQualifyRoles,
        ...restSettings
      } = parsed.data;
      const currentRoles = normalizeQualifyAllowedRoles(current);
      const nextQualifyRoles = normalizeQualifyAllowedRoles({
        qualifyAllowedRoles: {
          ...currentRoles,
          ...(patchQualifyRoles ?? {}),
          ...(patchQualifyRoles?.scooter === undefined &&
          restSettings.scooterCanQualifyInterception !== undefined
            ? { scooter: restSettings.scooterCanQualifyInterception }
            : {}),
        },
      });
      const merged = {
        ...current,
        ...restSettings,
        qualifyAllowedRoles: nextQualifyRoles,
        scooterCanQualifyInterception: nextQualifyRoles.scooter,
        loginPageConfig: normalizeLoginPageConfig({
          ...current.loginPageConfig,
          ...(patchLoginCfg ?? {}),
        }),
      };
      if (
        merged.overdueDaysCritique > merged.overdueDaysHaute ||
        merged.overdueDaysHaute > merged.overdueDaysNormale
      ) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error:
            'Les délais SLA doivent respecter l’ordre : Critique ≤ Haute ≤ Normale.',
        });
        return;
      }
      const saved = await saveAppSettings(db, merged);
      telemetryHub?.notifySettingsUpdated(saved);
      const changedKeys: string[] = [];
      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const key of Object.keys(saved) as Array<keyof typeof saved>) {
        if (JSON.stringify(current[key]) !== JSON.stringify(saved[key])) {
          changedKeys.push(key);
          changes[key] = { from: current[key], to: saved[key] };
        }
      }
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'UPDATE_SETTINGS',
        entity: 'settings',
        details: {
          changedKeys,
          changes,
          ...(saved as unknown as Record<string, unknown>),
        },
        ip: getClientIp(req),
      });
      res.json({ settings: saved });
    })
  );

  // Bulk assign/unassign open anomalies to a scooter (admin dispatch)
  router.post(
    '/admin/anomalies/bulk-assign',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = bulkAssignSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message || 'Données de réaffectation invalides.',
        });
        return;
      }

      const { anomalyIds, assignedTo } = parsed.data;
      if (assignedTo !== null) {
        const target = await db.get<{ id: number; role: string; active: number }>(
          'SELECT id, role, active FROM users WHERE id = $1',
          [assignedTo]
        );
        if (!target || target.active !== 1) {
          res.status(404).json({
            code: 'TARGET_NOT_FOUND',
            error: 'Scooter destinataire introuvable ou inactif.',
          });
          return;
        }
      }

      let updatedCount = 0;
      await db.transaction(async (tx) => {
        for (const anomalyId of anomalyIds) {
          const result = await tx.run(
            `UPDATE anomalies
             SET assigned_to = $1, updated_at = now()
             WHERE id = $2 AND deleted_at IS NULL AND status != 'treated'`,
            [assignedTo, anomalyId]
          );
          if (result.rowCount > 0) updatedCount++;
        }
      });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'BULK_ASSIGN_ANOMALIES',
        entity: 'anomaly',
        details: {
          assignedTo,
          requestedCount: anomalyIds.length,
          updatedCount,
        },
        ip: getClientIp(req),
      });

      if (assignedTo !== null && updatedCount > 0 && assignedTo !== req.authUser!.id) {
        await createAndPushNotifications(db, telemetryHub, {
          userIds: [assignedTo],
          kind: 'anomaly_assigned',
          title: `${updatedCount} dossier(s) assigné(s)`,
          body: `${updatedCount} signalement(s) vous ont été affectés pour intervention.`,
          severity: 'info',
          entityType: 'anomaly',
          entityId: anomalyIds[0] ?? null,
          linkTab: 'scooter',
        });
      }
      if (updatedCount > 0) {
        telemetryHub?.broadcastAnomalyEvent('bulk_assigned', { assignedTo });
      }

      res.json({ ok: true, updatedCount });
    })
  );

  // Preview legacy open interceptions eligible for automatic conversion to signalement
  const loadConvertibleInterceptions = async () => {
    const rows = await db.all<{
      id: string;
      lat: number | null;
      lng: number | null;
      photo_before: string | null;
      photo_before_legacy: string | null;
      qualified_at: Date | string | null;
    }>(
      `SELECT id, lat, lng, photo_before, photo_before_legacy, qualified_at
       FROM anomalies
       WHERE deleted_at IS NULL
         AND report_nature = 'interception'
         AND status != 'treated'`
    );
    const avantRows = await db.all<{ anomaly_id: string }>(
      `SELECT DISTINCT anomaly_id FROM photos WHERE kind = 'avant'`
    );
    const avantSet = new Set(avantRows.map((p) => p.anomaly_id));
    const enriched = rows.map((r) => {
      const hasBeforePhoto =
        avantSet.has(r.id) ||
        Boolean(r.photo_before_legacy && r.photo_before_legacy.trim()) ||
        Boolean(r.photo_before && r.photo_before.trim());
      const hasGps =
        typeof r.lat === 'number' &&
        Number.isFinite(r.lat) &&
        typeof r.lng === 'number' &&
        Number.isFinite(r.lng);
      return { ...r, hasBeforePhoto, hasGps };
    });
    return {
      totalInterceptions: enriched.length,
      withBeforePhotoAndGps: enriched.filter((r) => r.hasBeforePhoto && r.hasGps),
      withBeforePhotoOnly: enriched.filter((r) => r.hasBeforePhoto),
    };
  };

  router.get(
    '/admin/anomalies/convert-interceptions/preview',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      const summary = await loadConvertibleInterceptions();
      res.json({
        totalInterceptions: summary.totalInterceptions,
        withBeforePhotoAndGps: summary.withBeforePhotoAndGps.length,
        withBeforePhotoOnly: summary.withBeforePhotoOnly.length,
      });
    })
  );

  const convertInterceptionsSchema = z.object({
    requireGps: z.boolean().optional().default(true),
  });

  router.post(
    '/admin/anomalies/convert-interceptions',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = convertInterceptionsSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Paramètres de conversion invalides.',
        });
        return;
      }

      const { requireGps } = parsed.data;
      const summary = await loadConvertibleInterceptions();
      const targets = requireGps
        ? summary.withBeforePhotoAndGps
        : summary.withBeforePhotoOnly;
      const convertedIds: string[] = [];
      const nowIso = new Date().toISOString();

      if (targets.length > 0) {
        await db.transaction(async (tx) => {
          for (const row of targets) {
            const qualifiedAtIso = row.qualified_at ? row.qualified_at : nowIso;
            const result = await tx.run(
              `UPDATE anomalies
               SET report_nature = 'signalement',
                   qualified_at = $1,
                   updated_at = now()
               WHERE id = $2
                 AND deleted_at IS NULL
                 AND report_nature = 'interception'
                 AND status != 'treated'`,
              [qualifiedAtIso, row.id]
            );
            if (result.rowCount > 0) {
              convertedIds.push(row.id);
              await recordAnomalyEvent(tx, {
                anomalyId: row.id,
                userId: req.authUser!.id,
                event: 'qualified_signalement',
                fromValue: 'interception',
                toValue: 'signalement',
                comment: requireGps
                  ? 'Conversion groupée Admin (photo AVANT + GPS existants) → Signalement non traité'
                  : 'Conversion groupée Admin (photo AVANT existante) → Signalement non traité',
              });
            }
          }
        });

        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'BULK_CONVERT_INTERCEPTIONS',
          entity: 'anomaly',
          details: {
            requireGps,
            convertedCount: convertedIds.length,
          },
          ip: getClientIp(req),
        });

        if (convertedIds.length > 0) {
          telemetryHub?.broadcastAnomalyEvent('updated', {
            reportNature: 'signalement',
          });
        }
      }

      const after = await loadConvertibleInterceptions();
      res.json({
        ok: true,
        converted: convertedIds.length,
        convertedIds,
        remainingInterceptions: after.totalInterceptions,
        withBeforePhotoAndGps: after.withBeforePhotoAndGps.length,
        withBeforePhotoOnly: after.withBeforePhotoOnly.length,
      });
    })
  );

  // Full backup ZIP download (PostgreSQL JSON dump + uploads/)
  router.post(
    '/admin/backup',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const buffer = await createBackupZipBuffer(db, getServerConfig().uploadDir);
      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'EXPORT_BACKUP',
        entity: 'backup',
        details: { sizeBytes: buffer.length },
        ip: getClientIp(req),
      });
      const stamp = new Date().toISOString().slice(0, 10);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="wilaya-backup-${stamp}.zip"`
      );
      res.send(buffer);
    })
  );

  const restoreUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 100 * 1024 * 1024 },
  });

  // Restore full ZIP backup (admin only)
  router.post(
    '/admin/restore',
    requireAuth,
    requireRole('admin'),
    restoreUpload.single('backup'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      if (!req.file || req.file.buffer.length === 0) {
        res.status(400).json({
          code: 'BACKUP_FILE_MISSING',
          error: 'Aucun fichier archive ZIP fourni.',
        });
        return;
      }

      try {
        const summary = await restoreBackupFromZipBuffer(
          db,
          getServerConfig().uploadDir,
          req.file.buffer,
          { preserveSessionUserId: req.authUser!.id }
        );
        telemetryHub?.resetCaches();
        await writeAuditLog(db, {
          userId: req.authUser!.id,
          action: 'RESTORE_BACKUP',
          entity: 'backup',
          details: summary as unknown as Record<string, unknown>,
          ip: getClientIp(req),
        });
        res.json({ ok: true, summary });
      } catch (err) {
        if (err instanceof BackupRestoreError) {
          res.status(err.status).json({
            code: err.code,
            error: err.message,
          });
          return;
        }
        throw err;
      }
    })
  );

  // Import legacy localStorage / JSON anomalies & social pages without data loss
  router.post(
    '/admin/import-legacy',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const anomaliesRaw = Array.isArray(req.body?.anomalies)
        ? req.body.anomalies
        : [];
      const pagesRaw = Array.isArray(req.body?.socialPages)
        ? req.body.socialPages
        : [];

      const cfg = getServerConfig();
      let importedPages = 0;
      let importedAnomalies = 0;

      const sanitizeHttpUrl = (raw: unknown): string | null => {
        if (typeof raw !== 'string') return null;
        const trimmed = raw.trim();
        if (!trimmed || trimmed.length > 500) return null;
        try {
          const parsed = new URL(trimmed);
          if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null;
          }
          return trimmed;
        } catch {
          return null;
        }
      };

      for (const rawPage of pagesRaw) {
        if (!rawPage || typeof rawPage !== 'object') continue;
        const p = rawPage as Record<string, unknown>;
        if (!p.id || !p.name || !p.pageUrl) continue;
        const validPageUrl = sanitizeHttpUrl(p.pageUrl);
        if (!validPageUrl) continue;
        const rawCommune = String(p.commune || '');
        const commune = LEGACY_COMMUNE_MAP[rawCommune] ?? rawCommune;
        const circ =
          commune === 'Mahelma' || commune === 'Rahmania'
            ? 'sidi_abdallah'
            : String(p.circonscription || 'sidi_mhamed');

        const info = await db.run(
          `INSERT INTO social_pages (id, name, handle, platform, page_url, circonscription, commune, focus, active, created_at, source_project)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'scooter')
           ON CONFLICT (id) DO NOTHING`,
          [
            String(p.id),
            String(p.name),
            p.handle ? String(p.handle) : null,
            String(p.platform || 'autre'),
            validPageUrl,
            circ,
            commune,
            p.focus ? String(p.focus) : null,
            p.active !== false,
            String(p.createdAt || '01/11/2026'),
          ]
        );
        if (info.rowCount > 0) importedPages++;
      }

      for (const rawItem of anomaliesRaw) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const item = rawItem as Record<string, unknown>;
        if (!item.id || !item.reference) continue;

        const rawCommune = String(item.commune || '');
        const commune = LEGACY_COMMUNE_MAP[rawCommune] ?? rawCommune;
        const circonscription =
          commune === 'Mahelma' || commune === 'Rahmania'
            ? 'sidi_abdallah'
            : String(item.circonscription || 'sidi_mhamed');
        const epic = normalizeEpicCode(String(item.epic || 'ASROUT'));
        const coords =
          item.coordinates && typeof item.coordinates === 'object'
            ? (item.coordinates as { lat?: number; lng?: number })
            : undefined;
        const validSourceUrl = sanitizeHttpUrl(item.sourceUrl);
        const isSocial = Boolean(item.sourcePageId || validSourceUrl);
        const rawBefore =
          typeof item.photoBefore === 'string' ? item.photoBefore : '';
        const rawAfter =
          typeof item.photoAfter === 'string' ? item.photoAfter : '';

        const storedBefore = rawBefore.startsWith('data:')
          ? await saveDataUrlAsPhotoFile(rawBefore, cfg.uploadDir).catch(() => null)
          : null;
        const storedAfter = rawAfter.startsWith('data:')
          ? await saveDataUrlAsPhotoFile(rawAfter, cfg.uploadDir).catch(() => null)
          : null;
        const validLegacyBefore = sanitizeHttpUrl(rawBefore);
        const validLegacyAfter = sanitizeHttpUrl(rawAfter);
        const hasBeforePhoto = Boolean(storedBefore) || Boolean(validLegacyBefore);
        const reportNature =
          item.reportNature === 'interception' ||
          (Boolean(validSourceUrl) && !hasBeforePhoto)
            ? 'interception'
            : 'signalement';

        const info = await db.run(
          `INSERT INTO anomalies (
            id, reference, week, circonscription, commune, type,
            groupe_ordre, domaine_ordre, domaine_ar, sub_type_ordre, sub_type_ar,
            priority, epic, status, reported_at, resolved_at, location, notes,
            lat, lng, place_id, origin, report_nature, source_page_id, source_platform, source_url,
            photo_before_legacy, photo_after_legacy, created_by, validation_status, source_project
          ) VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10, $11,
            $12, $13, $14, $15, $16, $17, $18,
            $19, $20, $21, $22, $23, $24, $25, $26,
            $27, $28, $29, $30, 'scooter'
          )
          ON CONFLICT (id) DO NOTHING`,
          [
            String(item.id),
            String(item.reference),
            String(
              item.week ||
                (item.reportedAt
                  ? getWeekIdForDate(String(item.reportedAt))
                  : getCurrentWeekId())
            ),
            circonscription,
            commune,
            String(item.type || 'dechets_menagers'),
            typeof item.groupeOrdre === 'number' ? item.groupeOrdre : null,
            typeof item.domaineOrdre === 'number' ? item.domaineOrdre : null,
            item.domaineAr ? String(item.domaineAr) : null,
            typeof item.subTypeOrdre === 'number' ? item.subTypeOrdre : null,
            item.subTypeAr ? String(item.subTypeAr) : null,
            String(item.priority || 'normale'),
            epic,
            item.status === 'treated' || item.status === 'in_progress'
              ? item.status
              : 'untreated',
            String(item.reportedAt || formatTodayFr()),
            item.resolvedAt ? String(item.resolvedAt) : null,
            String(item.location || commune),
            String(item.notes || ''),
            typeof coords?.lat === 'number' ? coords.lat : null,
            typeof coords?.lng === 'number' ? coords.lng : null,
            item.placeId ? String(item.placeId) : null,
            isSocial ? 'reseaux_sociaux' : 'terrain',
            reportNature,
            item.sourcePageId ? String(item.sourcePageId) : null,
            item.sourcePlatform ? String(item.sourcePlatform) : null,
            validSourceUrl,
            !storedBefore && validLegacyBefore ? validLegacyBefore : null,
            !storedAfter && validLegacyAfter ? validLegacyAfter : null,
            req.authUser!.id,
            item.status === 'treated' ? 'valide' : 'na',
          ]
        );

        if (info.rowCount > 0) {
          importedAnomalies++;
          if (storedBefore) {
            await db.run(
              `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, uploaded_by)
               VALUES ($1, 'avant', $2, $3, $4, $5)`,
              [
                String(item.id),
                storedBefore.relativeFilePath,
                storedBefore.mime,
                storedBefore.size,
                req.authUser!.id,
              ]
            );
          }
          if (storedAfter) {
            await db.run(
              `INSERT INTO photos (anomaly_id, kind, file_path, mime, size, uploaded_by)
               VALUES ($1, 'apres', $2, $3, $4, $5)`,
              [
                String(item.id),
                storedAfter.relativeFilePath,
                storedAfter.mime,
                storedAfter.size,
                req.authUser!.id,
              ]
            );
          }
        }
      }

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'IMPORT_LEGACY_DATA',
        entity: 'system',
        details: { importedAnomalies, importedPages },
        ip: getClientIp(req),
      });

      res.json({ importedAnomalies, importedPages });
    })
  );

  // ── Fleet Broadcasts (consignes ciblées vers les scooters) ──
  type BroadcastTargetType =
    | 'all'
    | 'section'
    | 'circonscription'
    | 'commune'
    | 'scooter';

  interface BroadcastRow {
    id: number;
    title: string;
    message: string;
    priority: 'urgent' | 'normal' | 'info';
    target_type: BroadcastTargetType;
    target_section_id: number | null;
    target_section_name?: string | null;
    target_circonscription: string | null;
    target_communes_json?: string | null;
    target_user_ids_json?: string | null;
    active: boolean;
    expires_at: Date | string | null;
    created_by: number | null;
    created_by_name?: string | null;
    created_at: Date | string;
  }

  const parseTargetCommunes = (
    raw: string | null | undefined
  ): { circonscriptionId: CirconscriptionId; commune: string }[] => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (item): item is { circonscriptionId: CirconscriptionId; commune: string } =>
          Boolean(
            item &&
              typeof item.circonscriptionId === 'string' &&
              typeof item.commune === 'string'
          )
      );
    } catch {
      return [];
    }
  };

  const parseTargetUserIds = (raw: string | null | undefined): number[] => {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return Array.from(
        new Set(
          parsed
            .map((v) => Number(v))
            .filter((n) => Number.isInteger(n) && n > 0)
        )
      );
    } catch {
      return [];
    }
  };

  const loadReceiptSummaryMap = async (broadcastIds: number[]) => {
    const map = new Map<
      number,
      { totalTargets: number; receivedCount: number; readCount: number }
    >();
    if (broadcastIds.length === 0) return map;
    for (const id of broadcastIds) {
      map.set(id, { totalTargets: 0, receivedCount: 0, readCount: 0 });
    }
    const rows = await db.all<{
      broadcast_id: number;
      received_at: Date | string | null;
      read_at: Date | string | null;
    }>(
      `SELECT broadcast_id, received_at, read_at
       FROM fleet_broadcast_receipts
       WHERE broadcast_id = ANY($1::int[])`,
      [broadcastIds]
    );
    for (const r of rows) {
      const bucket = map.get(Number(r.broadcast_id));
      if (!bucket) continue;
      bucket.totalTargets += 1;
      if (r.received_at) bucket.receivedCount += 1;
      if (r.read_at) bucket.readCount += 1;
    }
    return map;
  };

  const getBroadcastReceiptSummary = async (broadcastId: number) => {
    const map = await loadReceiptSummaryMap([broadcastId]);
    return (
      map.get(broadcastId) ?? {
        totalTargets: 0,
        receivedCount: 0,
        readCount: 0,
      }
    );
  };

  const isBroadcastRowTargetingUser = (
    r: BroadcastRow,
    user: { id: number; role: string; sectionId: number | null },
    scope: { circonscriptions: Set<CirconscriptionId>; communes: Set<string> },
    userCommuneKeys: Set<string>,
    receiptBroadcastIds?: Set<number>
  ): boolean => {
    if (user.role === 'admin' || user.role === 'responsable_general') return true;
    if (receiptBroadcastIds?.has(r.id)) return true;
    if (r.target_type === 'all') return true;
    if (r.target_type === 'section') {
      return (
        r.target_section_id !== null && user.sectionId === r.target_section_id
      );
    }
    if (r.target_type === 'circonscription') {
      return (
        Boolean(r.target_circonscription) &&
        scope.circonscriptions.has(r.target_circonscription as CirconscriptionId)
      );
    }
    if (r.target_type === 'commune') {
      const targets = parseTargetCommunes(r.target_communes_json);
      return targets.some((t) =>
        userCommuneKeys.has(`${t.circonscriptionId}::${t.commune}`)
      );
    }
    if (r.target_type === 'scooter') {
      const targetIds = parseTargetUserIds(r.target_user_ids_json);
      return targetIds.includes(user.id);
    }
    return false;
  };

  const mapBroadcastRow = (
    r: BroadcastRow,
    extras?: {
      receiptSummary?: {
        totalTargets: number;
        receivedCount: number;
        readCount: number;
      };
      myReceivedAt?: string | null;
      myReadAt?: string | null;
    }
  ) => ({
    id: r.id,
    title: r.title,
    message: r.message,
    priority: r.priority,
    targetType: r.target_type,
    targetSectionId: r.target_section_id ?? null,
    targetSectionName: r.target_section_name ?? null,
    targetCirconscription:
      (r.target_circonscription as CirconscriptionId | null) ?? null,
    targetCommunes: parseTargetCommunes(r.target_communes_json),
    targetUserIds: parseTargetUserIds(r.target_user_ids_json),
    active: Boolean(r.active),
    expiresAt: toIsoNullable(r.expires_at),
    createdBy: r.created_by ?? null,
    createdByName: r.created_by_name ?? null,
    createdAt: toIso(r.created_at),
    ...(extras?.receiptSummary ? { receiptSummary: extras.receiptSummary } : {}),
    ...(extras?.myReceivedAt !== undefined
      ? { myReceivedAt: extras.myReceivedAt }
      : {}),
    ...(extras?.myReadAt !== undefined ? { myReadAt: extras.myReadAt } : {}),
  });

  // Active targeted broadcasts visible to current authenticated user
  router.get(
    '/broadcasts',
    requireAuth,
    requireRole('admin', 'responsable_general', 'chef_section', 'scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const scope = req.authScope!;
      const rows = await db.all<BroadcastRow>(
        `SELECT fb.*, s.name AS target_section_name, u.full_name AS created_by_name
         FROM fleet_broadcasts fb
         LEFT JOIN sections s ON s.id = fb.target_section_id
         LEFT JOIN users u ON u.id = fb.created_by
         ORDER BY fb.created_at DESC`
      );

      const userAssignments =
        user.role === 'admin' || user.role === 'responsable_general'
          ? []
          : await db.all<{ circonscription_id: string; commune: string }>(
              'SELECT circonscription_id, commune FROM assignments WHERE user_id = $1 AND active_to IS NULL',
              [user.id]
            );
      const userCommuneKeys = new Set(
        userAssignments.map((a) => `${a.circonscription_id}::${a.commune}`)
      );

      const myReceipts =
        user.role === 'scooter'
          ? await db.all<{
              broadcast_id: number;
              received_at: Date | string | null;
              read_at: Date | string | null;
            }>(
              'SELECT broadcast_id, received_at, read_at FROM fleet_broadcast_receipts WHERE user_id = $1',
              [user.id]
            )
          : [];
      const myReceiptMap = new Map(
        myReceipts.map((mr) => [Number(mr.broadcast_id), mr])
      );

      const nowMs = Date.now();
      const filteredRows = rows.filter((r) => {
        if (!r.active) return false;
        if (r.expires_at) {
          const expMs =
            r.expires_at instanceof Date
              ? r.expires_at.getTime()
              : Date.parse(String(r.expires_at));
          if (Number.isFinite(expMs) && expMs <= nowMs) return false;
        }
        return isBroadcastRowTargetingUser(
          r,
          user,
          scope,
          userCommuneKeys,
          new Set(myReceiptMap.keys())
        );
      });

      const receiptSummaryMap =
        user.role === 'admin' || user.role === 'responsable_general'
          ? await loadReceiptSummaryMap(filteredRows.map((r) => r.id))
          : new Map<
              number,
              { totalTargets: number; receivedCount: number; readCount: number }
            >();

      const filtered = filteredRows.map((r) => {
        const mr = myReceiptMap.get(r.id);
        return mapBroadcastRow(r, {
          receiptSummary: receiptSummaryMap.get(r.id),
          myReceivedAt: mr ? toIsoNullable(mr.received_at) : null,
          myReadAt: mr ? toIsoNullable(mr.read_at) : null,
        });
      });

      const priorityRank: Record<'urgent' | 'normal' | 'info', number> = {
        urgent: 0,
        normal: 1,
        info: 2,
      };
      filtered.sort((a, b) => {
        const pd = priorityRank[a.priority] - priorityRank[b.priority];
        if (pd !== 0) return pd;
        return Date.parse(b.createdAt) - Date.parse(a.createdAt);
      });

      res.json({ broadcasts: filtered });
    })
  );

  // Scooter: acknowledge delivery (received) or read of a targeted broadcast
  const recordBroadcastReceipt = async (
    req: AuthenticatedRequest,
    res: import('express').Response,
    mode: 'ack' | 'read'
  ) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
      return;
    }

    const row = await db.get<BroadcastRow>(
      'SELECT * FROM fleet_broadcasts WHERE id = $1',
      [id]
    );
    if (!row) {
      res.status(404).json({ code: 'NOT_FOUND', error: 'Consigne introuvable.' });
      return;
    }

    const user = req.authUser!;
    const scope = req.authScope!;

    const existingReceipt = await db.get<{
      broadcast_id: number;
      user_id: number;
      received_at: Date | string | null;
      read_at: Date | string | null;
    }>(
      'SELECT broadcast_id, user_id, received_at, read_at FROM fleet_broadcast_receipts WHERE broadcast_id = $1 AND user_id = $2',
      [id, user.id]
    );

    const userAssignments = await db.all<{
      circonscription_id: string;
      commune: string;
    }>(
      'SELECT circonscription_id, commune FROM assignments WHERE user_id = $1 AND active_to IS NULL',
      [user.id]
    );
    const userCommuneKeys = new Set(
      userAssignments.map((a) => `${a.circonscription_id}::${a.commune}`)
    );

    const receiptSet = existingReceipt ? new Set([id]) : new Set<number>();
    if (
      !isBroadcastRowTargetingUser(row, user, scope, userCommuneKeys, receiptSet)
    ) {
      res.status(403).json({
        code: 'FORBIDDEN',
        error: 'Cette consigne ne vous est pas destinée.',
      });
      return;
    }

    const now = new Date();
    if (!existingReceipt) {
      await db.run(
        `INSERT INTO fleet_broadcast_receipts (broadcast_id, user_id, received_at, read_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (broadcast_id, user_id) DO NOTHING`,
        [id, user.id, now, mode === 'read' ? now : null]
      );
    } else if (mode === 'ack') {
      await db.run(
        `UPDATE fleet_broadcast_receipts
         SET received_at = COALESCE(received_at, $1)
         WHERE broadcast_id = $2 AND user_id = $3`,
        [now, id, user.id]
      );
    } else {
      await db.run(
        `UPDATE fleet_broadcast_receipts
         SET received_at = COALESCE(received_at, $1),
             read_at = COALESCE(read_at, $1)
         WHERE broadcast_id = $2 AND user_id = $3`,
        [now, id, user.id]
      );
    }

    const updated = await db.get<{
      received_at: Date | string | null;
      read_at: Date | string | null;
    }>(
      'SELECT received_at, read_at FROM fleet_broadcast_receipts WHERE broadcast_id = $1 AND user_id = $2',
      [id, user.id]
    );

    const receiptSummary = await getBroadcastReceiptSummary(id);
    const receivedAt = toIsoNullable(updated?.received_at ?? null);
    const readAt = toIsoNullable(updated?.read_at ?? null);

    telemetryHub?.notifyBroadcastReceipt({
      broadcastId: id,
      userId: user.id,
      receivedAt,
      readAt,
      receiptSummary,
    });

    res.json({ ok: true, receivedAt, readAt, receiptSummary });
  };

  router.post(
    '/broadcasts/:id/ack',
    requireAuth,
    requireRole('scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      await recordBroadcastReceipt(req, res, 'ack');
    })
  );

  router.post(
    '/broadcasts/:id/read',
    requireAuth,
    requireRole('scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      await recordBroadcastReceipt(req, res, 'read');
    })
  );

  // Admin & Direction: list all broadcasts (active, inactive, expired) with receipt summaries
  router.get(
    '/admin/broadcasts',
    requireAuth,
    requireRole('admin', 'responsable_general'),
    asyncHandler(async (_req: AuthenticatedRequest, res) => {
      const rows = await db.all<BroadcastRow>(
        `SELECT fb.*, s.name AS target_section_name, u.full_name AS created_by_name
         FROM fleet_broadcasts fb
         LEFT JOIN sections s ON s.id = fb.target_section_id
         LEFT JOIN users u ON u.id = fb.created_by
         ORDER BY fb.created_at DESC`
      );
      const summaryMap = await loadReceiptSummaryMap(rows.map((r) => r.id));
      res.json({
        broadcasts: rows.map((r) =>
          mapBroadcastRow(r, {
            receiptSummary: summaryMap.get(r.id) ?? {
              totalTargets: 0,
              receivedCount: 0,
              readCount: 0,
            },
          })
        ),
      });
    })
  );

  // Admin & Direction: per-scooter receipt details for a broadcast
  router.get(
    '/admin/broadcasts/:id/receipts',
    requireAuth,
    requireRole('admin', 'responsable_general'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }

      const exists = await db.get<{ id: number }>(
        'SELECT id FROM fleet_broadcasts WHERE id = $1',
        [id]
      );
      if (!exists) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Consigne introuvable.' });
        return;
      }

      const rows = await db.all<{
        broadcast_id: number;
        user_id: number;
        username: string;
        full_name: string;
        section_id: number | null;
        section_name: string | null;
        received_at: Date | string | null;
        read_at: Date | string | null;
      }>(
        `SELECT r.broadcast_id, r.user_id, u.username, u.full_name, u.section_id,
                s.name AS section_name, r.received_at, r.read_at
         FROM fleet_broadcast_receipts r
         JOIN users u ON u.id = r.user_id
         LEFT JOIN sections s ON s.id = u.section_id
         WHERE r.broadcast_id = $1
         ORDER BY u.full_name ASC`,
        [id]
      );

      const summary = {
        totalTargets: rows.length,
        receivedCount: rows.filter((r) => Boolean(r.received_at)).length,
        readCount: rows.filter((r) => Boolean(r.read_at)).length,
      };

      res.json({
        broadcastId: id,
        receiptSummary: summary,
        receipts: rows.map((r) => ({
          broadcastId: Number(r.broadcast_id),
          userId: Number(r.user_id),
          username: r.username,
          fullName: r.full_name,
          sectionId: r.section_id ?? null,
          sectionName: r.section_name ?? null,
          receivedAt: toIsoNullable(r.received_at),
          readAt: toIsoNullable(r.read_at),
        })),
      });
    })
  );

  // Admin & Direction: create a targeted broadcast, snapshot scooter receipts, & push via WebSocket
  router.post(
    '/admin/broadcasts',
    requireAuth,
    requireRole('admin', 'responsable_general'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = createBroadcastSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: parsed.error.issues[0]?.message || 'Consigne invalide.',
        });
        return;
      }

      const d = parsed.data;
      let targetSectionId: number | null = null;
      let targetCirconscription: string | null = null;
      let targetCommunes: { circonscriptionId: CirconscriptionId; commune: string }[] = [];
      let targetUserIds: number[] = [];

      if (d.targetType === 'section') {
        targetSectionId = d.targetSectionId ?? null;
        const secRow = await db.get<{ id: number }>(
          'SELECT id FROM sections WHERE id = $1',
          [targetSectionId]
        );
        if (!secRow) {
          res.status(404).json({
            code: 'SECTION_NOT_FOUND',
            error: 'Section cible introuvable.',
          });
          return;
        }
      } else if (d.targetType === 'circonscription') {
        targetCirconscription = d.targetCirconscription ?? null;
      } else if (d.targetType === 'commune') {
        const seen = new Set<string>();
        for (const c of d.targetCommunes ?? []) {
          const key = `${c.circonscriptionId}::${c.commune}`;
          if (seen.has(key)) continue;
          seen.add(key);
          targetCommunes.push({
            circonscriptionId: c.circonscriptionId as CirconscriptionId,
            commune: c.commune,
          });
        }
      } else if (d.targetType === 'scooter') {
        const requestedIds = Array.from(new Set(d.targetUserIds ?? []));
        const validRows = await db.all<{ id: number }>(
          `SELECT id FROM users
           WHERE id = ANY($1::int[]) AND role = 'scooter' AND active = 1`,
          [requestedIds]
        );
        if (validRows.length === 0) {
          res.status(404).json({
            code: 'SCOOTER_NOT_FOUND',
            error: 'Aucun scooter actif valide sélectionné.',
          });
          return;
        }
        targetUserIds = validRows.map((r) => Number(r.id));
      }

      const expiresAt =
        typeof d.expiresInHours === 'number' && d.expiresInHours > 0
          ? new Date(Date.now() + d.expiresInHours * 3600 * 1000)
          : null;

      const inserted = await db.get<{ id: number }>(
        `INSERT INTO fleet_broadcasts (
           title, message, priority, target_type, target_section_id, target_circonscription,
           target_communes_json, target_user_ids_json, active, expires_at, created_by
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9, $10)
         RETURNING id`,
        [
          d.title,
          d.message,
          d.priority,
          d.targetType,
          targetSectionId,
          targetCirconscription,
          targetCommunes.length > 0 ? JSON.stringify(targetCommunes) : null,
          targetUserIds.length > 0 ? JSON.stringify(targetUserIds) : null,
          expiresAt,
          req.authUser!.id,
        ]
      );

      // Snapshot exact targeted active scooter IDs for accurate X/Y receipt tracking
      const snapshotScooterIds =
        d.targetType === 'scooter'
          ? targetUserIds
          : await resolveScopedRecipients(db, {
              includeScooters: true,
              includeChefs: false,
              sectionId: d.targetType === 'section' ? targetSectionId : null,
              circonscription:
                d.targetType === 'circonscription' ? targetCirconscription : null,
              communes: d.targetType === 'commune' ? targetCommunes : null,
            });

      for (const scooterId of Array.from(new Set(snapshotScooterIds))) {
        await db.run(
          `INSERT INTO fleet_broadcast_receipts (broadcast_id, user_id, received_at, read_at)
           VALUES ($1, $2, NULL, NULL)
           ON CONFLICT (broadcast_id, user_id) DO NOTHING`,
          [inserted!.id, scooterId]
        );
      }

      const fullRow = await db.get<BroadcastRow>(
        `SELECT fb.*, s.name AS target_section_name, u.full_name AS created_by_name
         FROM fleet_broadcasts fb
         LEFT JOIN sections s ON s.id = fb.target_section_id
         LEFT JOIN users u ON u.id = fb.created_by
         WHERE fb.id = $1`,
        [inserted!.id]
      );

      const receiptSummary = {
        totalTargets: new Set(snapshotScooterIds).size,
        receivedCount: 0,
        readCount: 0,
      };
      const broadcast = mapBroadcastRow(fullRow!, { receiptSummary });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'FLEET_BROADCAST_CREATED',
        entity: 'fleet_broadcast',
        entityId: String(broadcast.id),
        details: {
          title: broadcast.title,
          priority: broadcast.priority,
          targetType: broadcast.targetType,
          targetSectionId: broadcast.targetSectionId,
          targetCirconscription: broadcast.targetCirconscription,
          targetCommunesCount: targetCommunes.length,
          targetScootersCount: snapshotScooterIds.length,
        },
        ip: getClientIp(req),
      });

      telemetryHub?.notifyFleetBroadcast('fleet:broadcast', broadcast);

      const broadcastRecipients =
        broadcast.targetType === 'scooter'
          ? targetUserIds
          : await resolveScopedRecipients(db, {
              includeScooters: true,
              includeChefs: true,
              sectionId:
                broadcast.targetType === 'section'
                  ? broadcast.targetSectionId
                  : null,
              circonscription:
                broadcast.targetType === 'circonscription'
                  ? broadcast.targetCirconscription
                  : null,
              communes:
                broadcast.targetType === 'commune' ? targetCommunes : null,
              excludeUserId: req.authUser!.id,
            });
      await createAndPushNotifications(db, telemetryHub, {
        userIds: broadcastRecipients,
        kind: 'fleet_broadcast',
        title:
          broadcast.priority === 'urgent'
            ? `Consigne urgente · ${broadcast.title}`
            : `Consigne flotte · ${broadcast.title}`,
        body: broadcast.message,
        severity: broadcast.priority === 'urgent' ? 'urgent' : 'info',
        entityType: 'fleet_broadcast',
        entityId: String(broadcast.id),
        linkTab: 'scooter',
      });

      res.status(201).json({ broadcast });
    })
  );

  // Admin & Direction: toggle broadcast active state
  router.patch(
    '/admin/broadcasts/:id',
    requireAuth,
    requireRole('admin', 'responsable_general'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }

      const parsed = toggleBroadcastSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Statut invalide.' });
        return;
      }

      const existing = await db.get<{ id: number }>(
        'SELECT id FROM fleet_broadcasts WHERE id = $1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Consigne introuvable.' });
        return;
      }

      await db.run('UPDATE fleet_broadcasts SET active = $1 WHERE id = $2', [
        parsed.data.active,
        id,
      ]);

      const fullRow = await db.get<BroadcastRow>(
        `SELECT fb.*, s.name AS target_section_name, u.full_name AS created_by_name
         FROM fleet_broadcasts fb
         LEFT JOIN sections s ON s.id = fb.target_section_id
         LEFT JOIN users u ON u.id = fb.created_by
         WHERE fb.id = $1`,
        [id]
      );

      const receiptSummary = await getBroadcastReceiptSummary(id);
      const broadcast = mapBroadcastRow(fullRow!, { receiptSummary });

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'FLEET_BROADCAST_TOGGLED',
        entity: 'fleet_broadcast',
        entityId: String(id),
        details: { active: parsed.data.active },
        ip: getClientIp(req),
      });

      telemetryHub?.notifyFleetBroadcast('fleet:broadcast_updated', broadcast);

      res.json({ broadcast });
    })
  );

  // Admin & Direction: delete broadcast
  router.delete(
    '/admin/broadcasts/:id',
    requireAuth,
    requireRole('admin', 'responsable_general'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }

      const existing = await db.get<{ id: number; title: string }>(
        'SELECT id, title FROM fleet_broadcasts WHERE id = $1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Consigne introuvable.' });
        return;
      }

      await db.run('DELETE FROM fleet_broadcasts WHERE id = $1', [id]);

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'FLEET_BROADCAST_DELETED',
        entity: 'fleet_broadcast',
        entityId: String(id),
        details: { title: existing.title },
        ip: getClientIp(req),
      });

      telemetryHub?.notifyFleetBroadcast('fleet:broadcast_updated', { id, deleted: true });

      res.json({ ok: true });
    })
  );

  return router;
}
