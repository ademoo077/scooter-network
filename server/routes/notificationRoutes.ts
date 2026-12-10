import { Router } from 'express';
import { AuthenticatedRequest, createAuthMiddleware } from '../auth';
import { asyncHandler, type AppDatabase } from '../db';
import {
  mapNotificationRow,
  sendNotificationSync,
  type NotificationRow,
  type NotificationSeverity,
} from '../notifications';
import type { TelemetryHub } from '../telemetry';

const VALID_SEVERITIES = new Set<NotificationSeverity>([
  'urgent',
  'warning',
  'info',
  'success',
]);

async function getNotificationCounts(
  db: AppDatabase,
  userId: number
): Promise<{ unreadCount: number; urgentUnreadCount: number; totalCount: number }> {
  const [unreadRow, urgentRow, totalRow] = await Promise.all([
    db.get<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND read_at IS NULL',
      [userId]
    ),
    db.get<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND read_at IS NULL AND severity = 'urgent'`,
      [userId]
    ),
    db.get<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1',
      [userId]
    ),
  ]);
  return {
    unreadCount: Number(unreadRow?.cnt ?? 0),
    urgentUnreadCount: Number(urgentRow?.cnt ?? 0),
    totalCount: Number(totalRow?.cnt ?? 0),
  };
}

export function createNotificationRouter(
  db: AppDatabase,
  telemetryHub?: TelemetryHub
): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get(
    '/notifications',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const userId = req.authUser!.id;
      const rawLimit = Number(req.query.limit ?? 50);
      const limit = Number.isFinite(rawLimit)
        ? Math.min(100, Math.max(1, Math.trunc(rawLimit)))
        : 50;
      const unreadOnly =
        req.query.unreadOnly === '1' || req.query.unreadOnly === 'true';
      const severityParam =
        typeof req.query.severity === 'string' &&
        VALID_SEVERITIES.has(req.query.severity as NotificationSeverity)
          ? (req.query.severity as NotificationSeverity)
          : null;

      const conditions = ['user_id = $1'];
      const params: unknown[] = [userId];
      if (unreadOnly) {
        conditions.push('read_at IS NULL');
      }
      if (severityParam) {
        params.push(severityParam);
        conditions.push(`severity = $${params.length}`);
      }
      params.push(limit);

      const [rows, counts] = await Promise.all([
        db.all<NotificationRow>(
          `SELECT * FROM notifications
           WHERE ${conditions.join(' AND ')}
           ORDER BY id DESC
           LIMIT $${params.length}`,
          params
        ),
        getNotificationCounts(db, userId),
      ]);

      res.json({
        notifications: rows.map(mapNotificationRow),
        unreadCount: counts.unreadCount,
        urgentUnreadCount: counts.urgentUnreadCount,
        totalCount: counts.totalCount,
      });
    })
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const userId = req.authUser!.id;
      const nowIso = new Date().toISOString();
      const result = await db.run(
        `UPDATE notifications
         SET read_at = $1
         WHERE user_id = $2 AND read_at IS NULL`,
        [nowIso, userId]
      );
      sendNotificationSync(telemetryHub, userId, {
        action: 'read-all',
        readAt: nowIso,
        unreadCount: 0,
      });
      res.json({ ok: true, updatedCount: result.rowCount, unreadCount: 0 });
    })
  );

  router.post(
    '/notifications/:id/read',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }

      const existing = await db.get<{ id: number; user_id: number; read_at: Date | string | null }>(
        'SELECT id, user_id, read_at FROM notifications WHERE id = $1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Notification introuvable.' });
        return;
      }
      if (existing.user_id !== req.authUser!.id) {
        res.status(403).json({ code: 'FORBIDDEN', error: 'Accès interdit.' });
        return;
      }

      const readAt = new Date().toISOString();
      if (existing.read_at === null || existing.read_at === undefined) {
        await db.run(
          'UPDATE notifications SET read_at = $1 WHERE id = $2 AND user_id = $3',
          [readAt, id, req.authUser!.id]
        );
      }

      const counts = await getNotificationCounts(db, req.authUser!.id);
      sendNotificationSync(telemetryHub, req.authUser!.id, {
        action: 'read',
        id,
        readAt,
        unreadCount: counts.unreadCount,
      });
      res.json({ ok: true, unreadCount: counts.unreadCount });
    })
  );

  router.post(
    '/notifications/:id/unread',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }

      const existing = await db.get<{ id: number; user_id: number }>(
        'SELECT id, user_id FROM notifications WHERE id = $1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Notification introuvable.' });
        return;
      }
      if (existing.user_id !== req.authUser!.id) {
        res.status(403).json({ code: 'FORBIDDEN', error: 'Accès interdit.' });
        return;
      }

      await db.run(
        'UPDATE notifications SET read_at = NULL WHERE id = $1 AND user_id = $2',
        [id, req.authUser!.id]
      );

      const counts = await getNotificationCounts(db, req.authUser!.id);
      sendNotificationSync(telemetryHub, req.authUser!.id, {
        action: 'unread',
        id,
        unreadCount: counts.unreadCount,
      });
      res.json({ ok: true, unreadCount: counts.unreadCount });
    })
  );

  // Clear all read notifications for the authenticated user (must precede /:id)
  router.delete(
    '/notifications/clear-read',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const userId = req.authUser!.id;
      const result = await db.run(
        'DELETE FROM notifications WHERE user_id = $1 AND read_at IS NOT NULL',
        [userId]
      );
      const counts = await getNotificationCounts(db, userId);
      sendNotificationSync(telemetryHub, userId, {
        action: 'clear-read',
        unreadCount: counts.unreadCount,
      });
      res.json({
        ok: true,
        deletedCount: result.rowCount,
        unreadCount: counts.unreadCount,
      });
    })
  );

  router.delete(
    '/notifications/:id',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ code: 'INVALID_ID', error: 'Identifiant invalide.' });
        return;
      }

      const existing = await db.get<{ id: number; user_id: number }>(
        'SELECT id, user_id FROM notifications WHERE id = $1',
        [id]
      );
      if (!existing) {
        res.status(404).json({ code: 'NOT_FOUND', error: 'Notification introuvable.' });
        return;
      }
      if (existing.user_id !== req.authUser!.id) {
        res.status(403).json({ code: 'FORBIDDEN', error: 'Accès interdit.' });
        return;
      }

      await db.run(
        'DELETE FROM notifications WHERE id = $1 AND user_id = $2',
        [id, req.authUser!.id]
      );

      const counts = await getNotificationCounts(db, req.authUser!.id);
      sendNotificationSync(telemetryHub, req.authUser!.id, {
        action: 'delete',
        id,
        unreadCount: counts.unreadCount,
      });
      res.json({ ok: true, unreadCount: counts.unreadCount });
    })
  );

  return router;
}
