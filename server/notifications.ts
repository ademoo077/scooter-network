import { type AppDatabase, toIso, toIsoNullable } from './db';
import type { TelemetryHub } from './telemetry';

export type NotificationSeverity = 'urgent' | 'warning' | 'info' | 'success';

export interface NotificationRecord {
  id: number;
  userId: number;
  kind: string;
  title: string;
  body: string;
  severity: NotificationSeverity;
  entityType: string | null;
  entityId: string | null;
  linkTab: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationRow {
  id: number;
  user_id: number;
  kind: string;
  title: string;
  body: string;
  severity: NotificationSeverity;
  entity_type: string | null;
  entity_id: string | null;
  link_tab: string | null;
  read_at: Date | string | null;
  created_at: Date | string;
}

export function mapNotificationRow(row: NotificationRow): NotificationRecord {
  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    title: row.title,
    body: row.body,
    severity: row.severity,
    entityType: row.entity_type ?? null,
    entityId: row.entity_id ?? null,
    linkTab: row.link_tab ?? null,
    readAt: toIsoNullable(row.read_at),
    createdAt: toIso(row.created_at),
  };
}

export async function resolveScopedRecipients(
  db: AppDatabase,
  options: {
    circonscription?: string | null;
    commune?: string | null;
    communes?: { circonscriptionId: string; commune: string }[] | null;
    sectionId?: number | null;
    includeAdmins?: boolean;
    includeResponsableGeneral?: boolean;
    includeChefs?: boolean;
    includeScooters?: boolean;
    includeResponsableCa?: boolean;
    userIds?: (number | null | undefined)[];
    excludeUserId?: number | null;
  }
): Promise<number[]> {
  const recipientIds = new Set<number>();

  for (const uid of options.userIds ?? []) {
    if (typeof uid === 'number' && Number.isInteger(uid) && uid > 0) {
      recipientIds.add(uid);
    }
  }

  const allActiveUsers = await db.all<{
    id: number;
    role: string;
    section_id: number | null;
    circonscription_id: string | null;
  }>('SELECT id, role, section_id, circonscription_id FROM users WHERE active = 1');

  const activeById = new Map(allActiveUsers.map((u) => [u.id, u]));
  // Filter any explicit userIds to active users only
  for (const uid of Array.from(recipientIds)) {
    if (!activeById.has(uid)) {
      recipientIds.delete(uid);
    }
  }

  if (options.includeAdmins) {
    for (const u of allActiveUsers) {
      if (u.role === 'admin') {
        recipientIds.add(u.id);
      }
    }
  }

  if (options.includeResponsableGeneral) {
    for (const u of allActiveUsers) {
      if (u.role === 'responsable_general') {
        recipientIds.add(u.id);
      }
    }
  }

  const communeTargets =
    options.communes && options.communes.length > 0
      ? new Set(options.communes.map((c) => `${c.circonscriptionId}::${c.commune}`))
      : null;

  const hasTerritoryFilter = Boolean(options.circonscription || communeTargets);
  const activeAssignments =
    hasTerritoryFilter && (options.includeChefs || options.includeScooters)
      ? await db.all<{
          user_id: number;
          circonscription_id: string;
          commune: string;
        }>(
          'SELECT user_id, circonscription_id, commune FROM assignments WHERE active_to IS NULL'
        )
      : [];

  const assignmentMatches = (a: { circonscription_id: string; commune: string }) => {
    if (communeTargets) {
      return communeTargets.has(`${a.circonscription_id}::${a.commune}`);
    }
    if (options.circonscription) {
      if (a.circonscription_id !== options.circonscription) return false;
      if (options.commune && a.commune !== options.commune) return false;
      return true;
    }
    return false;
  };

  if (options.includeChefs) {
    const matchingSectionIds = new Set<number>();
    if (typeof options.sectionId === 'number' && Number.isInteger(options.sectionId)) {
      matchingSectionIds.add(options.sectionId);
    }
    if (hasTerritoryFilter) {
      for (const a of activeAssignments) {
        if (!assignmentMatches(a)) continue;
        const assignedUser = activeById.get(a.user_id);
        if (assignedUser?.section_id !== null && assignedUser?.section_id !== undefined) {
          matchingSectionIds.add(assignedUser.section_id);
        }
      }
    }

    for (const u of allActiveUsers) {
      if (u.role !== 'chef_section') continue;
      if (matchingSectionIds.size === 0 && !hasTerritoryFilter && options.sectionId == null) {
        recipientIds.add(u.id);
      } else if (u.section_id !== null && matchingSectionIds.has(u.section_id)) {
        recipientIds.add(u.id);
      }
    }
  }

  if (options.includeScooters) {
    if (hasTerritoryFilter) {
      for (const a of activeAssignments) {
        if (!assignmentMatches(a)) continue;
        const u = activeById.get(a.user_id);
        if (u && u.role === 'scooter') {
          recipientIds.add(u.id);
        }
      }
    } else if (typeof options.sectionId === 'number' && Number.isInteger(options.sectionId)) {
      for (const u of allActiveUsers) {
        if (u.role === 'scooter' && u.section_id === options.sectionId) {
          recipientIds.add(u.id);
        }
      }
    } else {
      for (const u of allActiveUsers) {
        if (u.role === 'scooter') {
          recipientIds.add(u.id);
        }
      }
    }
  }

  if (options.includeResponsableCa && options.circonscription) {
    for (const u of allActiveUsers) {
      if (
        u.role === 'responsable_ca' &&
        u.circonscription_id === options.circonscription
      ) {
        recipientIds.add(u.id);
      }
    }
  }

  if (typeof options.excludeUserId === 'number') {
    recipientIds.delete(options.excludeUserId);
  }

  return Array.from(recipientIds);
}

export async function createAndPushNotifications(
  db: AppDatabase,
  telemetryHub: TelemetryHub | undefined,
  input: {
    userIds: number[];
    kind: string;
    title: string;
    body: string;
    severity?: NotificationSeverity;
    entityType?: string | null;
    entityId?: string | null;
    linkTab?: string | null;
  }
): Promise<NotificationRecord[]> {
  const uniqueIds = Array.from(
    new Set(input.userIds.filter((id) => Number.isInteger(id) && id > 0))
  );
  if (uniqueIds.length === 0) return [];

  const severity: NotificationSeverity = input.severity ?? 'info';
  const title = input.title.slice(0, 160);
  const body = input.body.slice(0, 500);
  const created: NotificationRecord[] = [];

  for (const userId of uniqueIds) {
    const row = await db.get<NotificationRow>(
      `INSERT INTO notifications (
         user_id, kind, title, body, severity, entity_type, entity_id, link_tab
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        userId,
        input.kind,
        title,
        body,
        severity,
        input.entityType ?? null,
        input.entityId ?? null,
        input.linkTab ?? null,
      ]
    );
    if (row) {
      const mapped = mapNotificationRow(row);
      created.push(mapped);
      telemetryHub?.sendToUser(userId, {
        type: 'notification:new',
        payload: mapped,
      });
    }
  }

  return created;
}

export type NotificationSyncPayload =
  | { action: 'read'; id: number; readAt: string; unreadCount: number }
  | { action: 'unread'; id: number; unreadCount: number }
  | { action: 'read-all'; readAt: string; unreadCount: number }
  | { action: 'delete'; id: number; unreadCount: number }
  | { action: 'clear-read'; unreadCount: number };

export function sendNotificationSync(
  telemetryHub: TelemetryHub | undefined,
  userId: number,
  payload: NotificationSyncPayload
): void {
  telemetryHub?.sendToUser(userId, {
    type: 'notifications:sync',
    payload,
  });
}

