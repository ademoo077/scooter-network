import { Router } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  requireRole,
} from '../auth';
import { asyncHandler, toIso, type AppDatabase } from '../db';
import {
  haversineDistanceMeters,
  type TelemetryHub,
} from '../telemetry';

const heartbeatSchema = z.object({
  batteryLevel: z.number().min(0).max(100).nullable().optional(),
  isCharging: z.boolean().nullable().optional(),
  currentSpeedKmh: z.number().min(0).max(140).nullable().optional(),
  avgSpeedKmh: z.number().min(0).max(140).nullable().optional(),
  connectionState: z
    .enum(['online', 'charging', 'idle', 'offline'])
    .nullable()
    .optional(),
  signalQuality: z
    .enum(['good', 'fair', 'poor', 'none'])
    .nullable()
    .optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  gpsStatus: z
    .enum(['granted', 'prompt', 'denied', 'unavailable', 'unknown'])
    .nullable()
    .optional(),
  gpsAccuracyM: z.number().min(0).max(50000).nullable().optional(),
  appVersion: z
    .string()
    .trim()
    .regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-[a-zA-Z0-9.]{1,16})?$/)
    .nullable()
    .optional(),
});

function getAlgiersTodayDateStr(): string {
  const nowAlgiersMs = Date.now() + 3600_000;
  return new Date(nowAlgiersMs).toISOString().slice(0, 10);
}

export function createTelemetryRouter(
  db: AppDatabase,
  telemetryHub: TelemetryHub
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get(
    '/telemetry/scooters',
    requireAuth,
    requireRole('admin', 'responsable_general', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const sectionFilter =
        req.authUser?.role === 'chef_section'
          ? req.authUser.sectionId ?? -1
          : null;
      const snapshot = await telemetryHub.getFleetSnapshot(sectionFilter);
      res.json(snapshot);
    })
  );

  router.get(
    '/telemetry/scooters/:userId/tracks',
    requireAuth,
    requireRole('admin', 'responsable_general', 'chef_section', 'scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const targetUserId = Number(req.params.userId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
        res.status(400).json({
          code: 'INVALID_USER_ID',
          error: 'Identifiant scooter invalide.',
        });
        return;
      }

      const authUser = req.authUser!;
      if (authUser.role === 'scooter' && authUser.id !== targetUserId) {
        res.status(403).json({
          code: 'FORBIDDEN',
          error: 'Accès interdit aux trajets d’un autre agent.',
        });
        return;
      }

      const targetUser = await db.get<{
        id: number;
        full_name: string;
        role: string;
        section_id: number | null;
      }>('SELECT id, full_name, role, section_id FROM users WHERE id = $1', [
        targetUserId,
      ]);

      if (!targetUser || targetUser.role !== 'scooter') {
        res.status(404).json({
          code: 'SCOOTER_NOT_FOUND',
          error: 'Agent scooter introuvable.',
        });
        return;
      }

      if (
        authUser.role === 'chef_section' &&
        targetUser.section_id !== authUser.sectionId
      ) {
        res.status(403).json({
          code: 'FORBIDDEN',
          error: 'Accès interdit hors de votre section.',
        });
        return;
      }

      const rawDate =
        typeof req.query.date === 'string' && req.query.date.trim()
          ? req.query.date.trim()
          : getAlgiersTodayDateStr();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        res.status(400).json({
          code: 'INVALID_DATE',
          error: 'Format de date invalide (YYYY-MM-DD attendu).',
        });
        return;
      }

      const startDate = new Date(`${rawDate}T00:00:00+01:00`);
      const endDate = new Date(`${rawDate}T23:59:59.999+01:00`);
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
        res.status(400).json({
          code: 'INVALID_DATE',
          error: 'Date invalide.',
        });
        return;
      }

      const rawLimit = Number(req.query.limit ?? 2000);
      const limit = Number.isFinite(rawLimit)
        ? Math.max(1, Math.min(5000, Math.round(rawLimit)))
        : 2000;

      const rows = await db.all<{
        id: number;
        user_id: number;
        lat: number;
        lng: number;
        speed_kmh: number;
        accuracy_m: number | null;
        battery_level: number | null;
        recorded_at: Date | string;
      }>(
        `SELECT id, user_id, lat, lng, speed_kmh, accuracy_m, battery_level, recorded_at
         FROM scooter_gps_tracks
         WHERE user_id = $1 AND recorded_at >= $2 AND recorded_at <= $3
         ORDER BY recorded_at ASC
         LIMIT $4`,
        [targetUserId, startDate, endDate, limit]
      );

      const points = rows.map((r) => ({
        id: r.id,
        lat: Number(r.lat),
        lng: Number(r.lng),
        speedKmh: Number(r.speed_kmh ?? 0),
        accuracyM:
          r.accuracy_m !== null && r.accuracy_m !== undefined
            ? Number(r.accuracy_m)
            : null,
        batteryLevel:
          r.battery_level !== null &&
          r.battery_level !== undefined &&
          Number.isFinite(Number(r.battery_level))
            ? Number(r.battery_level)
            : null,
        recordedAt: toIso(r.recorded_at),
      }));

      let totalMeters = 0;
      let maxSpeedKmh = 0;
      let speedSum = 0;
      for (let i = 0; i < points.length; i++) {
        const pt = points[i];
        if (pt.speedKmh > maxSpeedKmh) maxSpeedKmh = pt.speedKmh;
        speedSum += pt.speedKmh;
        if (i > 0) {
          const prev = points[i - 1];
          const seg = haversineDistanceMeters(prev.lat, prev.lng, pt.lat, pt.lng);
          // Ignore obvious GPS teleport glitches (> 5 km in a single sample)
          if (seg < 5000) {
            totalMeters += seg;
          }
        }
      }

      const startedAt = points[0]?.recordedAt ?? null;
      const endedAt = points[points.length - 1]?.recordedAt ?? null;
      const durationMinutes =
        startedAt && endedAt
          ? Math.max(
              0,
              Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60_000)
            )
          : 0;

      res.json({
        userId: targetUser.id,
        scooterName: targetUser.full_name,
        date: rawDate,
        points,
        stats: {
          totalDistanceKm: Math.round((totalMeters / 1000) * 100) / 100,
          pointCount: points.length,
          maxSpeedKmh: Math.round(maxSpeedKmh * 10) / 10,
          avgSpeedKmh:
            points.length > 0
              ? Math.round((speedSum / points.length) * 10) / 10
              : 0,
          durationMinutes,
          startedAt,
          endedAt,
        },
      });
    })
  );

  router.post(
    '/telemetry/heartbeat',
    requireAuth,
    requireRole('scooter'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const parsed = heartbeatSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          code: 'INVALID_TELEMETRY_PAYLOAD',
          error: 'Données de télémétrie invalides.',
        });
        return;
      }

      const unit = await telemetryHub.recordHeartbeat(req.authUser!.id, {
        ...parsed.data,
        source: 'device',
      });
      if (!unit) {
        res.status(404).json({
          code: 'SCOOTER_NOT_FOUND',
          error: 'Compte scooter introuvable.',
        });
        return;
      }

      res.json({ ok: true, unit });
    })
  );

  router.post(
    '/telemetry/ping',
    requireAuth,
    requireRole('admin', 'responsable_general', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const result = await telemetryHub.pingConnectedScooters(req.authUser!.id);
      const snapshot =
        req.authUser?.role === 'chef_section'
          ? await telemetryHub.getFleetSnapshot(req.authUser.sectionId ?? -1)
          : result.snapshot;
      res.json({
        ok: true,
        pingedSockets: result.pingedSockets,
        snapshot,
      });
    })
  );

  return router;
}

