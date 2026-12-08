import { Router } from 'express';
import { AuthenticatedRequest, createAuthMiddleware } from '../auth';
import { asyncHandler, type AppDatabase } from '../db';
import { mapNotificationRow, type NotificationRow } from '../notifications';

export function createNotificationRouter(db: AppDatabase): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get(
    '/notifications',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const userId = req.authUser!.id;
      const rows = await db.all<NotificationRow>(
        `SELECT * FROM notifications
         WHERE user_id = $1
         ORDER BY id DESC
         LIMIT 50`,
        [userId]
      );
      const notifications = rows.map(mapNotificationRow);
      const unreadCount = notifications.filter((n) => n.readAt === null).length;
      res.json({ notifications, unreadCount });
    })
  );

  router.post(
    '/notifications/read-all',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const userId = req.authUser!.id;
      await db.run(
        `UPDATE notifications
         SET read_at = now()
         WHERE user_id = $1 AND read_at IS NULL`,
        [userId]
      );
      res.json({ ok: true });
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
        'UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2',
        [id, req.authUser!.id]
      );
      res.json({ ok: true });
    })
  );

  return router;
}
