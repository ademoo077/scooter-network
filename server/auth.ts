import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { getServerConfig } from './config';
import { getAppSettings, type QueryableDb } from './db';
import { AuthUser, EffectiveScope, getEffectiveScope } from './scope';

export const BCRYPT_COST = 12;
export const COOKIE_NAME = 'wilaya_session';
export const MAX_LOGIN_FAILURES = 5;
export const LOCKOUT_MINUTES = 15;

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
  authJti?: string;
  authScope?: EffectiveScope;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_COST);
}

export async function verifyPassword(
  plain: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function validatePasswordStrength(
  plain: string,
  minLength = 8
): string | null {
  if (plain.length < minLength) {
    return `Le mot de passe doit contenir au moins ${minLength} caractères.`;
  }
  if (!/[A-Za-z]/.test(plain) || !/[0-9]/.test(plain)) {
    return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  }
  return null;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export async function checkLoginLockout(
  db: QueryableDb,
  username: string,
  ip: string
): Promise<{ locked: boolean; retryAfterSec: number }> {
  const key = `${username.toLowerCase()}|${ip}`;
  const row = await db.get<{ count: number; locked_until: Date | string | null }>(
    'SELECT count, locked_until FROM login_attempts WHERE key = $1',
    [key]
  );

  if (!row || !row.locked_until) {
    return { locked: false, retryAfterSec: 0 };
  }

  const untilMs =
    row.locked_until instanceof Date
      ? row.locked_until.getTime()
      : Date.parse(row.locked_until);
  const nowMs = Date.now();
  if (Number.isFinite(untilMs) && untilMs > nowMs) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((untilMs - nowMs) / 1000)),
    };
  }

  await db.run('DELETE FROM login_attempts WHERE key = $1', [key]);
  return { locked: false, retryAfterSec: 0 };
}

export async function recordLoginFailure(
  db: QueryableDb,
  username: string,
  ip: string
): Promise<{ count: number; locked: boolean }> {
  const key = `${username.toLowerCase()}|${ip}`;
  const existing = await db.get<{ count: number }>(
    'SELECT count FROM login_attempts WHERE key = $1',
    [key]
  );
  const nextCount = (existing?.count ?? 0) + 1;
  const lockedUntil =
    nextCount >= MAX_LOGIN_FAILURES
      ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000).toISOString()
      : null;

  await db.run(
    `INSERT INTO login_attempts (key, count, locked_until, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT(key) DO UPDATE SET count = EXCLUDED.count, locked_until = EXCLUDED.locked_until, updated_at = now()`,
    [key, nextCount, lockedUntil]
  );

  return { count: nextCount, locked: Boolean(lockedUntil) };
}

export async function clearLoginFailures(
  db: QueryableDb,
  username: string,
  ip: string
): Promise<void> {
  const key = `${username.toLowerCase()}|${ip}`;
  await db.run('DELETE FROM login_attempts WHERE key = $1', [key]);
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const fwdProto = req.headers['x-forwarded-proto'];
  if (typeof fwdProto === 'string') {
    const first = fwdProto.split(',')[0].trim().toLowerCase();
    if (first === 'https') return true;
  }
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.startsWith('https://')) {
    return true;
  }
  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.startsWith('https://')) {
    return true;
  }
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost)
    .split(',')[0]
    .trim()
    .toLowerCase();
  const isLocalHost =
    host.startsWith('localhost') || host.startsWith('127.0.0.1');
  if (process.env.NODE_ENV === 'production' && !isLocalHost) {
    return true;
  }
  return false;
}

export async function issueSessionCookie(
  db: QueryableDb,
  req: Request,
  res: Response,
  userId: number,
  existingJti?: string
): Promise<string> {
  const settings = await getAppSettings(db);
  const ttlHours = Math.max(1, Math.min(24, settings.sessionHours || 8));
  const ttlMs = ttlHours * 60 * 60 * 1000;
  const expiresAtIso = new Date(Date.now() + ttlMs).toISOString();
  const jti = existingJti || crypto.randomUUID();

  if (existingJti) {
    await db.run('UPDATE sessions SET expires_at = $1 WHERE jti = $2', [
      expiresAtIso,
      jti,
    ]);
  } else {
    await db.run(
      'INSERT INTO sessions (jti, user_id, expires_at) VALUES ($1, $2, $3)',
      [jti, userId, expiresAtIso]
    );
  }

  const { jwtSecret } = getServerConfig();
  const token = jwt.sign({ sub: String(userId), jti }, jwtSecret, {
    expiresIn: ttlHours * 3600,
  });

  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${ttlHours * 3600}; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.cookie(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: ttlMs,
      path: '/',
    });
  }

  return token;
}

export function clearSessionCookie(req: Request, res: Response): void {
  if (isHttpsRequest(req)) {
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
  } else {
    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    });
  }
}

export async function revokeUserSessions(
  db: QueryableDb,
  userId: number
): Promise<void> {
  await db.run(
    'UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
    [userId]
  );
}

export function verifyCsrfOrigin(req: Request): boolean {
  if (
    req.method === 'GET' ||
    req.method === 'HEAD' ||
    req.method === 'OPTIONS'
  ) {
    return true;
  }

  const requestedWith = req.headers['x-requested-with'];
  if (requestedWith === 'XMLHttpRequest') {
    return true;
  }

  const origin = req.headers.origin;
  if (!origin) {
    return true;
  }

  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost)
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host.toLowerCase() === host;
  } catch {
    return false;
  }
}

export function createAuthMiddleware(db: QueryableDb) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => {
    if (!verifyCsrfOrigin(req)) {
      res.status(403).json({
        code: 'CSRF_ORIGIN_MISMATCH',
        error: 'Requête refusée : origine non autorisée.',
      });
      return;
    }

    let rawToken = req.cookies?.[COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        rawToken = authHeader.slice(7).trim();
      }
    }
    if (!rawToken || typeof rawToken !== 'string') {
      res.status(401).json({
        code: 'UNAUTHENTICATED',
        error: 'Authentification requise.',
      });
      return;
    }

    try {
      const { jwtSecret } = getServerConfig();
      const decoded = jwt.verify(rawToken, jwtSecret) as {
        sub?: string;
        jti?: string;
      };
      const userId = Number(decoded.sub);
      const jti = decoded.jti;
      if (!Number.isInteger(userId) || !jti) {
        res.status(401).json({ code: 'INVALID_TOKEN', error: 'Session invalide.' });
        return;
      }

      const sessionRow = await db.get<{
        jti: string;
        expires_at: Date | string;
        revoked_at: Date | string | null;
      }>(
        'SELECT jti, expires_at, revoked_at FROM sessions WHERE jti = $1 AND user_id = $2',
        [jti, userId]
      );

      const expiresMs = sessionRow
        ? sessionRow.expires_at instanceof Date
          ? sessionRow.expires_at.getTime()
          : Date.parse(sessionRow.expires_at)
        : 0;

      if (!sessionRow || sessionRow.revoked_at !== null || expiresMs <= Date.now()) {
        clearSessionCookie(req, res);
        res.status(401).json({
          code: 'SESSION_EXPIRED',
          error: 'Session expirée ou révoquée.',
        });
        return;
      }

      const userRow = await db.get<{
        id: number;
        username: string;
        full_name: string;
        role: 'admin' | 'chef_section' | 'scooter';
        section_id: number | null;
        phone: string | null;
        must_change_password: number;
        active: number;
      }>(
        `SELECT id, username, full_name, role, section_id, phone, must_change_password, active
         FROM users WHERE id = $1`,
        [userId]
      );

      if (!userRow || userRow.active !== 1) {
        clearSessionCookie(req, res);
        res.status(401).json({
          code: 'ACCOUNT_DISABLED',
          error: 'Compte désactivé ou introuvable.',
        });
        return;
      }

      const authUser: AuthUser = {
        id: userRow.id,
        username: userRow.username,
        fullName: userRow.full_name,
        role: userRow.role,
        sectionId: userRow.section_id,
        phone: userRow.phone,
        mustChangePassword: userRow.must_change_password === 1,
        active: userRow.active === 1,
      };

      req.authUser = authUser;
      req.authJti = jti;
      req.authScope = await getEffectiveScope(db, authUser);

      const remainingMs = expiresMs - Date.now();
      if (remainingMs < 4 * 60 * 60 * 1000) {
        await issueSessionCookie(db, req, res, userRow.id, jti);
      }

      next();
    } catch {
      clearSessionCookie(req, res);
      res.status(401).json({
        code: 'INVALID_TOKEN',
        error: 'Session expirée ou invalide.',
      });
    }
  };
}

export function requireRole(...roles: ('admin' | 'chef_section' | 'scooter')[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser) {
      res.status(401).json({
        code: 'UNAUTHENTICATED',
        error: 'Authentification requise.',
      });
      return;
    }
    if (!roles.includes(req.authUser.role)) {
      res.status(403).json({
        code: 'FORBIDDEN',
        error: 'Accès non autorisé pour votre rôle.',
      });
      return;
    }
    next();
  };
}
