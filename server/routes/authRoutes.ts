import crypto from 'crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { writeAuditLog } from '../audit';
import {
  AuthenticatedRequest,
  checkLoginLockout,
  clearLoginFailures,
  clearSessionCookie,
  createAuthMiddleware,
  DIRECTION_SESSION_HOURS,
  getClientIp,
  hashPassword,
  issueSessionCookie,
  LOCKOUT_MINUTES,
  recordLoginFailure,
  revokeUserSessions,
  validatePasswordStrength,
  verifyCsrfOrigin,
  verifyPassword,
} from '../auth';
import { getServerConfig } from '../config';
import {
  asyncHandler,
  getAppSettings,
  toIso,
  toIsoNullable,
  type AppDatabase,
} from '../db';
import { getEffectiveCaPermissions } from '../caScope';
import { getEffectiveScope } from '../scope';
import { seedDemoDataset } from '../seedData';
import type { CirconscriptionId } from '../../src/types/anomaly';
import { normalizeLoginPageConfig } from '../../src/utils/loginPageConfig';

const loginSchema = z.object({
  username: z.string().trim().min(2).max(64),
  password: z.string().min(1).max(200),
  website: z.string().max(200).optional(),
  formStartedAt: z.number().finite().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(6).max(200),
});

const bootstrapSchema = z.object({
  username: z.string().trim().min(3).max(40).regex(/^[a-zA-Z0-9._-]+$/),
  fullName: z.string().trim().min(2).max(80),
  password: z.string().min(8).max(200),
  seedDemoTeam: z.boolean().optional(),
  website: z.string().max(200).optional(),
  formStartedAt: z.number().finite().optional(),
});

function isSpamSubmission(website?: string, formStartedAt?: number): boolean {
  if (typeof website === 'string' && website.trim().length > 0) {
    return true;
  }
  if (typeof formStartedAt === 'number' && Number.isFinite(formStartedAt)) {
    const elapsed = Date.now() - formStartedAt;
    if (elapsed >= 0 && elapsed < 350) {
      return true;
    }
  }
  return false;
}

let dummyPasswordHashPromise: Promise<string> | null = null;

function getDummyPasswordHash(): Promise<string> {
  if (!dummyPasswordHashPromise) {
    dummyPasswordHashPromise = hashPassword(crypto.randomBytes(32).toString('hex'));
  }
  return dummyPasswordHashPromise;
}

export function createAuthRouter(db: AppDatabase): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  const loginIpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 300,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: 'RATE_LIMITED',
      error: 'Trop de requêtes de connexion. Réessayez plus tard.',
    },
  });

  const bootstrapIpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: 'RATE_LIMITED',
      error: 'Trop de tentatives d’initialisation. Réessayez plus tard.',
    },
  });

  // Check whether first-run admin setup is needed
  router.get(
    '/bootstrap-status',
    asyncHandler(async (_req, res) => {
      const row = await db.get<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin' AND active = 1"
      );
      const adminCount = row?.cnt ?? 0;
      const cfg = getServerConfig();
      res.json({
        needsSetup: adminCount === 0 && !cfg.adminInitialPassword,
        hasEnvAdminPassword: Boolean(cfg.adminInitialPassword),
      });
    })
  );

  // Public read-only sanitized configuration for rendering the login/setup screen
  router.get(
    '/login-config',
    asyncHandler(async (_req, res) => {
      const settings = await getAppSettings(db);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        loginPageConfig: normalizeLoginPageConfig(settings.loginPageConfig),
      });
    })
  );

  // One-time first-run admin setup when no admin exists and ADMIN_INITIAL_PASSWORD is unset
  router.post(
    '/bootstrap',
    bootstrapIpLimiter,
    asyncHandler(async (req, res) => {
      if (!verifyCsrfOrigin(req)) {
        res.status(403).json({ code: 'CSRF_ORIGIN_MISMATCH', error: 'Origine refusée.' });
        return;
      }

      const cfg = getServerConfig();
      const countRow = await db.get<{ cnt: number }>(
        "SELECT COUNT(*)::int AS cnt FROM users WHERE role = 'admin' AND active = 1"
      );
      const adminCount = countRow?.cnt ?? 0;

      if (adminCount > 0 || cfg.adminInitialPassword) {
        res.status(403).json({
          code: 'BOOTSTRAP_LOCKED',
          error: "L'administrateur initial est déjà configuré.",
        });
        return;
      }

      const parsed = bootstrapSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'VALIDATION_ERROR',
          error: 'Identifiant ou mot de passe invalide (min. 8 caractères).',
        });
        return;
      }
      if (isSpamSubmission(parsed.data.website, parsed.data.formStartedAt)) {
        res.status(400).json({
          code: 'SPAM_DETECTED',
          error: 'Soumission automatisée bloquée par la protection anti-spam.',
        });
        return;
      }

      const settings = await getAppSettings(db);
      const pwdErr = validatePasswordStrength(
        parsed.data.password,
        settings.minPasswordLength
      );
      if (pwdErr) {
        res.status(400).json({ code: 'WEAK_PASSWORD', error: pwdErr });
        return;
      }

      const hash = await hashPassword(parsed.data.password);
      const inserted = await db.get<{ id: number }>(
        `INSERT INTO users (username, full_name, role, section_id, phone, password_hash, must_change_password, active)
         VALUES ($1, $2, 'admin', NULL, NULL, $3, 0, 1)
         RETURNING id`,
        [parsed.data.username.toLowerCase(), parsed.data.fullName, hash]
      );

      const adminId = inserted!.id;

      let seededAccounts: Awaited<ReturnType<typeof seedDemoDataset>> = [];
      if (parsed.data.seedDemoTeam && process.env.NODE_ENV !== 'production') {
        seededAccounts = await seedDemoDataset(db, cfg.uploadDir, {
          assignedByAdminId: adminId,
          includeBaselineAnomalies: true,
        });
      }

      await writeAuditLog(db, {
        userId: adminId,
        action: 'BOOTSTRAP_ADMIN',
        entity: 'user',
        entityId: adminId,
        details: {
          username: parsed.data.username,
          seedDemoTeam: Boolean(parsed.data.seedDemoTeam),
        },
        ip: getClientIp(req),
      });

      const sessionToken = await issueSessionCookie(db, req, res, adminId);

      res.status(201).json({
        user: {
          id: adminId,
          username: parsed.data.username.toLowerCase(),
          fullName: parsed.data.fullName,
          role: 'admin',
          sectionId: null,
          mustChangePassword: false,
        },
        scope: {
          all: true,
          circonscriptions: [],
          communes: [],
        },
        settings,
        seededAccounts,
        sessionToken,
      });
    })
  );

  router.post(
    '/login',
    loginIpLimiter,
    asyncHandler(async (req, res) => {
      if (!verifyCsrfOrigin(req)) {
        res.status(403).json({ code: 'CSRF_ORIGIN_MISMATCH', error: 'Origine refusée.' });
        return;
      }

      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'INVALID_INPUT',
          error: 'Identifiant et mot de passe requis.',
        });
        return;
      }
      if (isSpamSubmission(parsed.data.website, parsed.data.formStartedAt)) {
        res.status(400).json({
          code: 'SPAM_DETECTED',
          error: 'Soumission automatisée bloquée par la protection anti-spam.',
        });
        return;
      }

      const username = parsed.data.username.toLowerCase();
      const ip = getClientIp(req);

      const lockout = await checkLoginLockout(db, username, ip);
      if (lockout.locked) {
        res.setHeader('Retry-After', String(lockout.retryAfterSec));
        res.status(429).json({
          code: 'ACCOUNT_LOCKED',
          retryAfterSec: lockout.retryAfterSec,
          error: `Compte temporairement bloqué après 5 échecs. Réessayez dans ${Math.ceil(lockout.retryAfterSec / 60)} min.`,
        });
        return;
      }

      const cfg = getServerConfig();
      if (cfg.adminInitialPassword && username === 'admin') {
        const existingAdmin = await db.get<{ id: number }>(
          "SELECT id FROM users WHERE username = 'admin'"
        );
        if (!existingAdmin) {
          const hash = await hashPassword(cfg.adminInitialPassword);
          await db.run(
            `INSERT INTO users (username, full_name, role, password_hash, must_change_password, active)
             VALUES ('admin', 'Administrateur Wilaya', 'admin', $1, 1, 1)`,
            [hash]
          );
        }
      }

      const userRow = await db.get<{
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
        password_hash: string;
        must_change_password: number;
        active: number;
      }>(
        `SELECT id, username, full_name, role, section_id, circonscription_id, phone, password_hash, must_change_password, active
         FROM users WHERE lower(username) = $1`,
        [username]
      );

      if (!userRow) {
        // Constant-cost comparison so unknown accounts match valid-account response timing
        await verifyPassword(parsed.data.password, await getDummyPasswordHash());
        const fail = await recordLoginFailure(db, username, ip);
        await writeAuditLog(db, {
          userId: null,
          action: 'LOGIN_FAILED',
          entity: 'auth',
          details: { username, attempt: fail.count, locked: fail.locked, reason: 'unknown_user' },
          ip,
        });
        const retryAfterSec = LOCKOUT_MINUTES * 60;
        if (fail.locked) {
          res.setHeader('Retry-After', String(retryAfterSec));
        }
        res.status(fail.locked ? 429 : 401).json({
          code: fail.locked ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
          ...(fail.locked ? { retryAfterSec } : {}),
          error: fail.locked
            ? 'Trop de tentatives échouées (5). Compte bloqué 15 minutes.'
            : 'Identifiant ou mot de passe incorrect.',
        });
        return;
      }

      const ok = await verifyPassword(parsed.data.password, userRow.password_hash);
      if (userRow.active !== 1 || !ok) {
        const fail = await recordLoginFailure(db, username, ip);
        await writeAuditLog(db, {
          userId: userRow.id,
          action: userRow.active !== 1 ? 'LOGIN_BLOCKED_DISABLED' : 'LOGIN_FAILED',
          entity: 'auth',
          details: {
            username,
            attempt: fail.count,
            locked: fail.locked,
            ...(userRow.active !== 1 ? { reason: 'disabled_user', passwordMatched: ok } : {}),
          },
          ip,
        });
        const retryAfterSec = LOCKOUT_MINUTES * 60;
        if (fail.locked) {
          res.setHeader('Retry-After', String(retryAfterSec));
        }
        res.status(fail.locked ? 429 : 401).json({
          code: fail.locked ? 'ACCOUNT_LOCKED' : 'INVALID_CREDENTIALS',
          ...(fail.locked ? { retryAfterSec } : {}),
          error: fail.locked
            ? 'Trop de tentatives échouées (5). Compte bloqué 15 minutes.'
            : 'Identifiant ou mot de passe incorrect.',
        });
        return;
      }

      // Check maintenance mode after verifying credentials to avoid leaking account roles
      const settings = await getAppSettings(db);
      const loginCfg = normalizeLoginPageConfig(settings.loginPageConfig);
      if (
        loginCfg.maintenanceMode &&
        loginCfg.maintenanceBlockNonAdmin &&
        userRow.role !== 'admin'
      ) {
        await writeAuditLog(db, {
          userId: userRow.id,
          action: 'LOGIN_BLOCKED_MAINTENANCE',
          entity: 'auth',
          details: { role: userRow.role },
          ip,
        });
        res.status(503).json({
          code: 'MAINTENANCE_MODE',
          error:
            loginCfg.maintenanceMessageFr ||
            'Plateforme temporairement en maintenance. Seuls les administrateurs peuvent se connecter.',
        });
        return;
      }

      await clearLoginFailures(db, username, ip);
      await db.run(
        'UPDATE users SET last_login_at = now(), updated_at = now() WHERE id = $1',
        [userRow.id]
      );

      const sessionToken = await issueSessionCookie(db, req, res, userRow.id, undefined, {
        role: userRow.role,
      });

      await writeAuditLog(db, {
        userId: userRow.id,
        action: 'LOGIN_SUCCESS',
        entity: 'auth',
        entityId: userRow.id,
        details: { role: userRow.role },
        ip,
      });

      const scope = await getEffectiveScope(db, {
        id: userRow.id,
        role: userRow.role,
        sectionId: userRow.section_id,
        circonscriptionId: userRow.circonscription_id,
      });

      const isCa = userRow.role === 'responsable_ca';
      const caPermissions = isCa
        ? await getEffectiveCaPermissions(db, userRow.circonscription_id)
        : undefined;

      res.json({
        user: {
          id: userRow.id,
          username: userRow.username,
          fullName: userRow.full_name,
          role: userRow.role,
          sectionId: userRow.section_id,
          circonscriptionId: userRow.circonscription_id ?? null,
          phone: userRow.phone,
          mustChangePassword: userRow.must_change_password === 1,
          active: true,
        },
        scope: {
          all: scope.all,
          circonscriptions: Array.from(scope.circonscriptions),
          communes: Array.from(scope.communes),
        },
        settings:
          userRow.role === 'responsable_general' ||
          userRow.role === 'intercepteur_reseaux' ||
          isCa
            ? null
            : await getAppSettings(db),
        ...(caPermissions ? { caPermissions } : {}),
        sessionToken,
      });
    })
  );

  router.post(
    '/logout',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      if (req.authJti) {
        await db.run('UPDATE sessions SET revoked_at = now() WHERE jti = $1', [
          req.authJti,
        ]);
      }
      await writeAuditLog(db, {
        userId: req.authUser?.id,
        action: 'LOGOUT',
        entity: 'auth',
        entityId: req.authUser?.id,
        ip: getClientIp(req),
      });
      clearSessionCookie(req, res);
      res.json({ ok: true });
    })
  );

  router.post(
    '/change-password',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = changePasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'INVALID_INPUT',
          error: 'Mot de passe actuel et nouveau mot de passe requis.',
        });
        return;
      }

      const settings = await getAppSettings(db);
      const pwdErr = validatePasswordStrength(
        parsed.data.newPassword,
        settings.minPasswordLength
      );
      if (pwdErr) {
        res.status(400).json({ code: 'WEAK_PASSWORD', error: pwdErr });
        return;
      }

      const userRow = await db.get<{ id: number; password_hash: string }>(
        'SELECT id, password_hash FROM users WHERE id = $1',
        [req.authUser!.id]
      );

      if (!userRow) {
        res.status(404).json({ code: 'USER_NOT_FOUND', error: 'Utilisateur introuvable.' });
        return;
      }

      const validCurrent = await verifyPassword(
        parsed.data.currentPassword,
        userRow.password_hash
      );
      if (!validCurrent) {
        res.status(400).json({
          code: 'INVALID_CURRENT_PASSWORD',
          error: 'Le mot de passe actuel est incorrect.',
        });
        return;
      }

      const sameAsOld = await verifyPassword(
        parsed.data.newPassword,
        userRow.password_hash
      );
      if (sameAsOld) {
        res.status(400).json({
          code: 'PASSWORD_REUSE',
          error: 'Le nouveau mot de passe doit être différent de l’ancien.',
        });
        return;
      }

      const nextHash = await hashPassword(parsed.data.newPassword);
      await db.run(
        'UPDATE users SET password_hash = $1, must_change_password = 0, updated_at = now() WHERE id = $2',
        [nextHash, req.authUser!.id]
      );

      await revokeUserSessions(db, req.authUser!.id);
      const sessionToken = await issueSessionCookie(
        db,
        req,
        res,
        req.authUser!.id,
        undefined,
        { role: req.authUser!.role }
      );

      await writeAuditLog(db, {
        userId: req.authUser!.id,
        action: 'CHANGE_PASSWORD',
        entity: 'user',
        entityId: req.authUser!.id,
        ip: getClientIp(req),
      });

      res.json({ ok: true, sessionToken });
    })
  );

  // Sliding session renewal: extends active HttpOnly cookie & in-memory token without forcing re-login
  router.post(
    '/refresh',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const sessionToken = await issueSessionCookie(
        db,
        req,
        res,
        user.id,
        req.authJti,
        { role: user.role }
      );
      const expiresInHours =
        user.role === 'responsable_general'
          ? DIRECTION_SESSION_HOURS
          : Math.max(1, Math.min(24, (await getAppSettings(db)).sessionHours || 8));
      res.json({ ok: true, sessionToken, expiresInHours });
    })
  );

  router.get(
    '/me',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.authUser!;
      const scope = req.authScope!;
      const section = user.sectionId
        ? await db.get<{ id: number; name: string; name_ar: string }>(
            'SELECT id, name, name_ar FROM sections WHERE id = $1',
            [user.sectionId]
          )
        : undefined;

      const assignments = await db.all<{
        id: number;
        user_id: number;
        circonscription_id: string;
        commune: string;
        is_primary: number;
        active_from: Date | string;
        active_to: Date | string | null;
        reason: string | null;
      }>(
        `SELECT id, user_id, circonscription_id, commune, is_primary, active_from, active_to, reason
         FROM assignments
         WHERE user_id = $1 AND active_to IS NULL
         ORDER BY circonscription_id, commune`,
        [user.id]
      );

      const isCa = user.role === 'responsable_ca';
      const caPermissions = isCa
        ? await getEffectiveCaPermissions(db, user.circonscriptionId)
        : undefined;

      res.json({
        user: {
          ...user,
          sectionName: section?.name ?? null,
          sectionNameAr: section?.name_ar ?? null,
          activeAssignments: assignments.map((a) => ({
            id: a.id,
            userId: a.user_id,
            circonscriptionId: a.circonscription_id,
            commune: a.commune,
            isPrimary: a.is_primary === 1,
            activeFrom: toIso(a.active_from),
            activeTo: toIsoNullable(a.active_to),
            reason: a.reason,
          })),
        },
        scope: {
          all: scope.all,
          circonscriptions: Array.from(scope.circonscriptions),
          communes: Array.from(scope.communes),
        },
        settings:
          user.role === 'responsable_general' ||
          user.role === 'intercepteur_reseaux' ||
          isCa
            ? null
            : await getAppSettings(db),
        ...(caPermissions ? { caPermissions } : {}),
      });
    })
  );

  return router;
}
