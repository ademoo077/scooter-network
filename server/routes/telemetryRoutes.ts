import { Router } from 'express';
import { z } from 'zod';
import {
  AuthenticatedRequest,
  createAuthMiddleware,
  requireRole,
} from '../auth';
import { asyncHandler, type AppDatabase } from '../db';
import type { TelemetryHub } from '../telemetry';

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
});

export function createTelemetryRouter(
  db: AppDatabase,
  telemetryHub: TelemetryHub
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get(
    '/telemetry/scooters',
    requireAuth,
    requireRole('admin', 'chef_section'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const sectionFilter =
        req.authUser?.role === 'chef_section'
          ? req.authUser.sectionId ?? -1
          : null;
      const snapshot = await telemetryHub.getFleetSnapshot(sectionFilter);
      res.json(snapshot);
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
    requireRole('admin', 'chef_section'),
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
