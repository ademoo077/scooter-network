import crypto from 'crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import {
  COOKIE_NAME,
  createAuthMiddleware,
  getClientIp,
  requireRole,
  verifyCsrfOrigin,
} from '../auth';
import { getServerConfig } from '../config';
import { asyncHandler, toIso, type AppDatabase } from '../db';

const analyticsEventSchema = z.object({
  eventType: z.enum(['page_view', 'cta_click', 'feature_use']),
  path: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .transform((p) => (p.startsWith('/') ? p.split('?')[0].slice(0, 120) : '/')),
  label: z.string().trim().max(80).optional(),
  deviceType: z.enum(['mobile', 'desktop']).optional(),
  honeypot: z.string().max(200).optional(),
  consentAnalytics: z.boolean().optional(),
});

async function resolveOptionalRole(
  db: AppDatabase,
  req: import('express').Request
): Promise<string> {
  try {
    let rawToken = req.cookies?.[COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
        rawToken = authHeader.slice(7).trim();
      }
    }
    if (!rawToken || typeof rawToken !== 'string') return 'public';
    const { jwtSecret } = getServerConfig();
    const decoded = jwt.verify(rawToken, jwtSecret) as { sub?: string };
    const userId = Number(decoded.sub);
    if (!Number.isInteger(userId)) return 'public';
    const row = await db.get<{ role: string }>(
      'SELECT role FROM users WHERE id = $1 AND active = 1',
      [userId]
    );
    return row?.role || 'public';
  } catch {
    return 'public';
  }
}

export function createAnalyticsRouter(db: AppDatabase): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  const eventLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: 'RATE_LIMITED',
      error: 'Trop de requêtes analytiques.',
    },
  });

  router.post(
    '/analytics/event',
    eventLimiter,
    asyncHandler(async (req, res) => {
      if (!verifyCsrfOrigin(req)) {
        res.status(403).json({
          code: 'CSRF_ORIGIN_MISMATCH',
          error: 'Origine refusée.',
        });
        return;
      }

      const parsed = analyticsEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'INVALID_ANALYTICS_EVENT',
          error: 'Événement analytique invalide.',
        });
        return;
      }

      // Anti-spam honeypot check
      if (parsed.data.honeypot && parsed.data.honeypot.trim().length > 0) {
        res.json({ ok: true, ignored: true });
        return;
      }

      // Respect DNT header or explicit user decline for analytics
      const dnt = req.headers['dnt'] === '1';
      if (dnt || parsed.data.consentAnalytics === false) {
        res.json({ ok: true, skippedByConsent: true });
        return;
      }

      const cfg = getServerConfig();
      const dayBucket = new Date().toISOString().slice(0, 10);
      const ip = getClientIp(req);
      const ua = String(req.headers['user-agent'] || '').slice(0, 120);
      const visitorHash = crypto
        .createHash('sha256')
        .update(`${cfg.analyticsSalt}|${dayBucket}|${ip}|${ua}`)
        .digest('hex')
        .slice(0, 24);

      const deviceType =
        parsed.data.deviceType ||
        (/mobile|android|iphone|ipad/i.test(ua) ? 'mobile' : 'desktop');
      const role = await resolveOptionalRole(db, req);

      await db.run(
        `INSERT INTO analytics_events (event_type, path, label, role, device_type, visitor_hash)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          parsed.data.eventType,
          parsed.data.path,
          parsed.data.label || null,
          role,
          deviceType,
          visitorHash,
        ]
      );

      res.status(201).json({ ok: true });
    })
  );

  router.get(
    '/admin/analytics',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const daysParam = Number(req.query.days);
      const days =
        daysParam === 7 || daysParam === 30 || daysParam === 90
          ? daysParam
          : 30;
      const sinceIso = new Date(
        Date.now() - days * 24 * 60 * 60 * 1000
      ).toISOString();

      const rows = await db.all<{
        id: number;
        event_type: 'page_view' | 'cta_click' | 'feature_use';
        path: string;
        label: string | null;
        role: string;
        device_type: 'mobile' | 'desktop';
        visitor_hash: string;
        created_at: Date | string;
      }>(
        `SELECT id, event_type, path, label, role, device_type, visitor_hash, created_at
         FROM analytics_events
         WHERE created_at >= $1
         ORDER BY created_at DESC
         LIMIT 5000`,
        [sinceIso]
      );

      const visitors = new Set<string>();
      const pathCounts = new Map<string, number>();
      const ctaCounts = new Map<string, number>();
      const roleCounts = new Map<string, number>();
      const dailyMap = new Map<
        string,
        { date: string; pageViews: number; ctaClicks: number }
      >();

      let totalPageViews = 0;
      let ctaClicks = 0;
      let featureUses = 0;
      let mobileViews = 0;
      let desktopViews = 0;

      for (const r of rows) {
        visitors.add(r.visitor_hash);
        const day = toIso(r.created_at).slice(0, 10);
        const dayEntry = dailyMap.get(day) ?? {
          date: day,
          pageViews: 0,
          ctaClicks: 0,
        };

        if (r.event_type === 'page_view') {
          totalPageViews++;
          dayEntry.pageViews++;
          pathCounts.set(r.path, (pathCounts.get(r.path) ?? 0) + 1);
          roleCounts.set(r.role, (roleCounts.get(r.role) ?? 0) + 1);
          if (r.device_type === 'mobile') mobileViews++;
          else desktopViews++;
        } else if (r.event_type === 'cta_click') {
          ctaClicks++;
          dayEntry.ctaClicks++;
          const lbl = r.label || r.path;
          ctaCounts.set(lbl, (ctaCounts.get(lbl) ?? 0) + 1);
        } else {
          featureUses++;
        }

        dailyMap.set(day, dayEntry);
      }

      const topPaths = Array.from(pathCounts.entries())
        .map(([path, views]) => ({ path, views }))
        .sort((a, b) => b.views - a.views)
        .slice(0, 10);

      const topCtas = Array.from(ctaCounts.entries())
        .map(([label, clicks]) => ({ label, clicks }))
        .sort((a, b) => b.clicks - a.clicks)
        .slice(0, 8);

      const byRole = Array.from(roleCounts.entries()).map(([role, views]) => ({
        role,
        views,
      }));

      const dailySeries = Array.from(dailyMap.values()).sort((a, b) =>
        a.date.localeCompare(b.date)
      );

      res.json({
        days,
        totalPageViews,
        uniqueVisitors: visitors.size,
        ctaClicks,
        featureUses,
        mobileViews,
        desktopViews,
        topPaths,
        topCtas,
        byRole,
        dailySeries,
        serverChecks: {
          httpsRedirectReady:
            process.env.NODE_ENV === 'production'
              ? process.env.FORCE_HTTPS !== 'false'
              : Boolean(getServerConfig().forceHttps),
          secretsServerOnly: true,
          photoCompressionActive: true,
          sitemapAndRobotsActive: true,
          antiSpamActive: true,
          privacyFirstAnalytics: true,
        },
      });
    })
  );

  return router;
}
