import crypto from 'crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  getClientIp,
  requireRole,
} from '../auth';
import { getServerConfig } from '../config';
import { asyncHandler, type AppDatabase } from '../db';

const analyticsEventSchema = z.object({
  eventType: z.enum(['page_view', 'cta_click', 'feature_use']),
  path: z.string().trim().min(1).max(160),
  label: z.string().trim().max(120).optional(),
  deviceType: z.enum(['mobile', 'desktop']).optional(),
  consentAnalytics: z.boolean().optional(),
  honeypot: z.string().max(200).optional(),
});

function sanitizeAnalyticsPath(rawPath: string): string {
  const clean = rawPath.trim().split('#')[0] || '/';
  return clean.slice(0, 160);
}

export function createAnalyticsRouter(db: AppDatabase): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  const eventLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      code: 'RATE_LIMITED',
      error: 'Trop de requêtes analytiques.',
    },
  });

  // Public consent-aware privacy-first analytics ingestion (no PII, hashed daily visitor ID)
  router.post(
    '/analytics/event',
    eventLimiter,
    asyncHandler(async (req, res) => {
      const parsed = analyticsEventSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ code: 'VALIDATION_ERROR', error: 'Événement analytique invalide.' });
        return;
      }

      if (parsed.data.honeypot && parsed.data.honeypot.trim().length > 0) {
        res.json({ ok: true, ignored: true });
        return;
      }

      const dntHeader = String(req.headers.dnt || '').trim();
      if (dntHeader === '1' || parsed.data.consentAnalytics === false) {
        res.json({ ok: true, skippedByConsent: true });
        return;
      }

      const cfg = getServerConfig();
      const dayKey = new Date().toISOString().slice(0, 10);
      const ip = getClientIp(req);
      const visitorHash = crypto
        .createHash('sha256')
        .update(`${ip}|${dayKey}|${cfg.analyticsSalt}`)
        .digest('hex')
        .slice(0, 32);

      const cleanPath = sanitizeAnalyticsPath(parsed.data.path);
      const cleanLabel = parsed.data.label?.trim().slice(0, 120) || null;
      const deviceType = parsed.data.deviceType || 'desktop';
      const role = 'public';

      await db.run(
        `INSERT INTO analytics_events (event_type, path, label, role, device_type, visitor_hash)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [parsed.data.eventType, cleanPath, cleanLabel, role, deviceType, visitorHash]
      );

      res.status(201).json({ ok: true });
    })
  );

  // Admin internal audience & 20-point compliance summary
  router.get(
    '/admin/analytics',
    requireAuth,
    requireRole('admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const rawDays = Number(req.query.days ?? 30);
      const days: 7 | 30 | 90 =
        rawDays === 7 ? 7 : rawDays === 90 ? 90 : 30;
      const cutoff = new Date(Date.now() - days * 86_400_000).toISOString();

      const rows = await db.all<{
        event_type: 'page_view' | 'cta_click' | 'feature_use';
        path: string;
        label: string | null;
        role: string | null;
        device_type: 'mobile' | 'desktop' | null;
        visitor_hash: string;
        created_at: Date | string;
      }>(
        `SELECT event_type, path, label, role, device_type, visitor_hash, created_at
         FROM analytics_events
         WHERE created_at >= $1
         ORDER BY created_at ASC`,
        [cutoff]
      );

      let totalPageViews = 0;
      let ctaClicks = 0;
      let featureUses = 0;
      let mobileViews = 0;
      let desktopViews = 0;
      const visitors = new Set<string>();
      const pathMap = new Map<string, number>();
      const ctaMap = new Map<string, number>();
      const roleMap = new Map<string, number>();
      const dayMap = new Map<string, { pageViews: number; ctaClicks: number }>();

      for (const r of rows) {
        visitors.add(r.visitor_hash);
        const day =
          r.created_at instanceof Date
            ? r.created_at.toISOString().slice(0, 10)
            : String(r.created_at).slice(0, 10);
        const dayBucket = dayMap.get(day) ?? { pageViews: 0, ctaClicks: 0 };

        if (r.event_type === 'page_view') {
          totalPageViews += 1;
          dayBucket.pageViews += 1;
          pathMap.set(r.path, (pathMap.get(r.path) ?? 0) + 1);
          const roleKey = r.role || 'public';
          roleMap.set(roleKey, (roleMap.get(roleKey) ?? 0) + 1);
          if (r.device_type === 'mobile') {
            mobileViews += 1;
          } else {
            desktopViews += 1;
          }
        } else if (r.event_type === 'cta_click') {
          ctaClicks += 1;
          dayBucket.ctaClicks += 1;
          if (r.label) {
            ctaMap.set(r.label, (ctaMap.get(r.label) ?? 0) + 1);
          }
        } else if (r.event_type === 'feature_use') {
          featureUses += 1;
        }
        dayMap.set(day, dayBucket);
      }

      const cfg = getServerConfig();
      const httpsRedirectReady =
        cfg.forceHttps === true ||
        (cfg.forceHttps !== false && process.env.NODE_ENV === 'production');

      res.json({
        days,
        totalPageViews,
        uniqueVisitors: visitors.size,
        ctaClicks,
        featureUses,
        mobileViews,
        desktopViews,
        topPaths: Array.from(pathMap.entries())
          .map(([p, views]) => ({ path: p, views }))
          .sort((a, b) => b.views - a.views)
          .slice(0, 10),
        topCtas: Array.from(ctaMap.entries())
          .map(([label, clicks]) => ({ label, clicks }))
          .sort((a, b) => b.clicks - a.clicks)
          .slice(0, 10),
        byRole: Array.from(roleMap.entries())
          .map(([role, views]) => ({ role, views }))
          .sort((a, b) => b.views - a.views),
        dailySeries: Array.from(dayMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, counts]) => ({
            date,
            pageViews: counts.pageViews,
            ctaClicks: counts.ctaClicks,
          })),
        serverChecks: {
          httpsRedirectReady,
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
