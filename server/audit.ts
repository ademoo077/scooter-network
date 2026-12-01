import type { QueryableDb } from './db';

export async function writeAuditLog(
  db: QueryableDb,
  params: {
    userId?: number | null;
    action: string;
    entity: string;
    entityId?: string | number | null;
    details?: Record<string, unknown>;
    ip?: string | null;
  }
): Promise<void> {
  await db.run(
    `INSERT INTO audit_log (user_id, action, entity, entity_id, details_json, ip)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.userId ?? null,
      params.action,
      params.entity,
      params.entityId !== undefined && params.entityId !== null
        ? String(params.entityId)
        : null,
      JSON.stringify(params.details ?? {}),
      params.ip ?? null,
    ]
  );
}

export async function recordAnomalyEvent(
  db: QueryableDb,
  params: {
    anomalyId: string;
    userId?: number | null;
    event: string;
    fromValue?: string | null;
    toValue?: string | null;
    comment?: string | null;
  }
): Promise<void> {
  await db.run(
    `INSERT INTO anomaly_events (anomaly_id, user_id, event, from_value, to_value, comment)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      params.anomalyId,
      params.userId ?? null,
      params.event,
      params.fromValue ?? null,
      params.toValue ?? null,
      params.comment ?? null,
    ]
  );
}
