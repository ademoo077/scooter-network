import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import type { IncomingHttpHeaders } from 'http';
import jwt from 'jsonwebtoken';
import { getServerConfig } from './config';
import { getAppSettings, type QueryableDb } from './db';
import type { CirconscriptionId } from '../src/types/anomaly';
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
  // Pas de preuve de HTTPS : on reste en cookie non-Secure pour que la
  // connexion fonctionne en HTTP sur le réseau local (LAN). Derrière un
  // reverse proxy HTTPS, req.secure / X-Forwarded-Proto suffisent.
  return false;
}

function isEmbeddedIframeContext(req: Request): boolean {
  const dest = String(req.headers['sec-fetch-dest'] || '').toLowerCase();
  if (dest === 'iframe') return true;
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site === 'cross-site') return true;
  return false;
}

export const DIRECTION_SESSION_HOURS = 24 * 30; // 30-day sliding window for executive PWA

export async function issueSessionCookie(
  db: QueryableDb,
  req: Request,
  res: Response,
  userId: number,
  existingJti?: string,
  options?: { role?: string }
): Promise<string> {
  const settings = await getAppSettings(db);
  let resolvedRole = options?.role;
  if (!resolvedRole) {
    const userRoleRow = await db.get<{ role: string }>(
      'SELECT role FROM users WHERE id = $1',
      [userId]
    );
    resolvedRole = userRoleRow?.role;
  }
  const ttlHours =
    resolvedRole === 'responsable_general'
      ? DIRECTION_SESSION_HOURS
      : Math.max(1, Math.min(24, settings.sessionHours || 8));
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
    const cookieFlags = isEmbeddedIframeContext(req)
      ? 'HttpOnly; Secure; SameSite=None; Partitioned'
      : 'HttpOnly; Secure; SameSite=Lax';
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${ttlHours * 3600}; ${cookieFlags}`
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
    res.append(
      'Set-Cookie',
      `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
    );
    res.append(
      'Set-Cookie',
      `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    );
    res.append(
      'Set-Cookie',
      `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None`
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

export function isOriginAllowed(
  rawOriginOrReferer: string,
  headers: IncomingHttpHeaders,
  options: { allowDevPatterns?: boolean } = {}
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawOriginOrReferer);
  } catch {
    return false;
  }

  const cfg = getServerConfig();
  if (cfg.appUrl) {
    try {
      if (parsed.origin === new URL(cfg.appUrl).origin) {
        return true;
      }
    } catch {
      // ignore invalid APP_URL
    }
  }

  for (const allowed of cfg.allowedOrigins) {
    try {
      if (parsed.origin === new URL(allowed).origin) {
        return true;
      }
    } catch {
      // ignore invalid ALLOWED_ORIGINS entry
    }
  }

  const rawHost = headers['x-forwarded-host'] || headers.host || '';
  const host = (Array.isArray(rawHost) ? rawHost[0] : rawHost)
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (host && parsed.host.toLowerCase() === host) {
    return true;
  }

  if (options.allowDevPatterns && process.env.NODE_ENV !== 'production') {
    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.endsWith('.run.app')
    ) {
      return true;
    }
  }

  return false;
}

export function verifyCsrfOrigin(req: Request): boolean {
  if (
    req.method === 'GET' ||
    req.method === 'HEAD' ||
    req.method === 'OPTIONS'
  ) {
    return true;
  }

  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim()) {
    return isOriginAllowed(origin.trim(), req.headers, { allowDevPatterns: false });
  }

  const referer = req.headers.referer;
  if (typeof referer === 'string' && referer.trim()) {
    return isOriginAllowed(referer.trim(), req.headers, { allowDevPatterns: false });
  }

  const authHeader = req.headers.authorization;
  const hasBearer =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ');
  const rawCookie = req.headers.cookie;
  const hasSessionCookie =
    Boolean(req.cookies?.[COOKIE_NAME]) ||
    (typeof rawCookie === 'string' && rawCookie.includes(`${COOKIE_NAME}=`));

  if (hasBearer && !hasSessionCookie) {
    return true;
  }

  // Native mobile apps (React Native / Expo) do not send browser Origin/Referer headers
  // during initial login before obtaining a Bearer token, and carry no browser session cookie.
  const clientPlatform = String(req.headers['x-client-platform'] || '').toLowerCase();
  if (!hasSessionCookie && clientPlatform === 'mobile-native') {
    return true;
  }

  return false;
}

function collectCandidateTokens(req: Request): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const addCandidate = (value: unknown) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    candidates.push(trimmed);
  };

  // Prefer explicit Authorization: Bearer sent by client JS over potentially stale cookies
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    addCandidate(authHeader.slice(7));
  }

  // Also check all cookie occurrences (handles duplicate Partitioned + legacy cookies)
  const rawCookieHeader = req.headers.cookie;
  if (typeof rawCookieHeader === 'string' && rawCookieHeader) {
    for (const part of rawCookieHeader.split(';')) {
      const eqIdx = part.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = part.slice(0, eqIdx).trim();
      if (name !== COOKIE_NAME) continue;
      const rawVal = part.slice(eqIdx + 1).trim();
      try {
        addCandidate(decodeURIComponent(rawVal));
      } catch {
        addCandidate(rawVal);
      }
    }
  }

  addCandidate(req.cookies?.[COOKIE_NAME]);
  return candidates;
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

    const candidates = collectCandidateTokens(req);
    if (candidates.length === 0) {
      res.status(401).json({
        code: 'UNAUTHENTICATED',
        error: 'Authentification requise.',
      });
      return;
    }

    const { jwtSecret } = getServerConfig();
    let sawExpiredSession = false;
    let sawDisabledAccount = false;

    for (const rawToken of candidates) {
      try {
        const decoded = jwt.verify(rawToken, jwtSecret) as {
          sub?: string;
          jti?: string;
        };
        const userId = Number(decoded.sub);
        const jti = decoded.jti;
        if (!Number.isInteger(userId) || !jti) {
          continue;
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
          sawExpiredSession = true;
          continue;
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
          must_change_password: number;
          active: number;
        }>(
          `SELECT id, username, full_name, role, section_id, circonscription_id, phone, must_change_password, active
           FROM users WHERE id = $1`,
          [userId]
        );

        if (!userRow) {
          continue;
        }
        if (userRow.active !== 1) {
          sawDisabledAccount = true;
          continue;
        }

        const authUser: AuthUser = {
          id: userRow.id,
          username: userRow.username,
          fullName: userRow.full_name,
          role: userRow.role,
          sectionId: userRow.section_id,
          circonscriptionId: userRow.circonscription_id ?? null,
          phone: userRow.phone,
          mustChangePassword: userRow.must_change_password === 1,
          active: userRow.active === 1,
        };

        req.authUser = authUser;
        req.authJti = jti;
        req.authScope = await getEffectiveScope(db, authUser);

        const fullPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '');
        const allowedWhenMustChange =
          fullPath === '/api/auth/me' ||
          fullPath === '/api/auth/logout' ||
          fullPath === '/api/auth/change-password';

        if (authUser.mustChangePassword && !allowedWhenMustChange) {
          res.status(403).json({
            code: 'PASSWORD_CHANGE_REQUIRED',
            error: 'Changement de mot de passe obligatoire avant d’accéder à l’application.',
          });
          return;
        }

        const remainingMs = expiresMs - Date.now();
        if (remainingMs < 4 * 60 * 60 * 1000) {
          await issueSessionCookie(db, req, res, userRow.id, jti, { role: userRow.role });
        }

        next();
        return;
      } catch {
        // Try next candidate token (e.g. valid Bearer after stale cookie)
      }
    }

    clearSessionCookie(req, res);
    if (sawDisabledAccount) {
      res.status(401).json({
        code: 'ACCOUNT_DISABLED',
        error: 'Compte désactivé ou introuvable.',
      });
      return;
    }
    if (sawExpiredSession) {
      res.status(401).json({
        code: 'SESSION_EXPIRED',
        error: 'Session expirée ou révoquée.',
      });
      return;
    }
    res.status(401).json({
      code: 'INVALID_TOKEN',
      error: 'Session expirée ou invalide.',
    });
  };
}

export function requireRole(
  ...roles: (
    | 'admin'
    | 'chef_section'
    | 'scooter'
    | 'responsable_general'
    | 'intercepteur_reseaux'
    | 'responsable_ca'
  )[]
) {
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
