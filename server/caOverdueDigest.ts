import { parseAnyDateToIso } from '../src/utils/weekCalendar';
import { hasValidGps } from './caScope';
import { type AppDatabase } from './db';
import { createAndPushNotifications } from './notifications';
import type { TelemetryHub } from './telemetry';

export const CA_OVERDUE_DIGEST_KIND = 'ca_overdue_digest';
export const CA_OVERDUE_DAYS = 7;
const DIGEST_FROM_HOUR = 8;
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const DIGEST_TIME_ZONE = 'Africa/Algiers';

const algiersPartsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: DIGEST_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

export function algiersDateAndHour(at: Date): { isoDate: string; hour: number } {
  const parts = Object.fromEntries(
    algiersPartsFormatter.formatToParts(at).map((p) => [p.type, p.value])
  );
  return {
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
  };
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = Date.parse(`${fromIso}T00:00:00Z`);
  const to = Date.parse(`${toIso}T00:00:00Z`);
  return Math.round((to - from) / 86_400_000);
}

interface OpenSignalementRow {
  id: string;
  circonscription: string;
  reported_at: string | null;
  created_at: Date | string;
  lat: number | null;
  lng: number | null;
  photo_before: string | null;
  photo_before_legacy: string | null;
}

/**
 * Sends each active `responsable_ca` at most one notification per Algiers calendar day,
 * from 08:00, counting the CA-visible signalements of its circonscription left untreated
 * for at least {@link CA_OVERDUE_DAYS} days.
 */
export async function runCaOverdueDigest(
  db: AppDatabase,
  telemetryHub: TelemetryHub | undefined,
  now: Date = new Date()
): Promise<number> {
  const today = algiersDateAndHour(now);
  if (today.hour < DIGEST_FROM_HOUR) return 0;

  const caUsers = await db.all<{ id: number; circonscription_id: string }>(
    `SELECT id, circonscription_id FROM users
      WHERE active = 1 AND role = 'responsable_ca' AND circonscription_id IS NOT NULL`
  );
  if (caUsers.length === 0) return 0;

  const pending: typeof caUsers = [];
  for (const u of caUsers) {
    const last = await db.get<{ created_at: Date | string }>(
      `SELECT created_at FROM notifications
        WHERE user_id = $1 AND kind = $2
        ORDER BY created_at DESC LIMIT 1`,
      [u.id, CA_OVERDUE_DIGEST_KIND]
    );
    if (last && algiersDateAndHour(new Date(last.created_at)).isoDate === today.isoDate) {
      continue;
    }
    pending.push(u);
  }
  if (pending.length === 0) return 0;

  const circs = Array.from(new Set(pending.map((u) => u.circonscription_id)));
  const rows = await db.all<OpenSignalementRow>(
    `SELECT id, circonscription, reported_at, created_at, lat, lng, photo_before, photo_before_legacy
       FROM anomalies
      WHERE deleted_at IS NULL
        AND status <> 'treated'
        AND report_nature = 'signalement'
        AND circonscription = ANY($1::text[])`,
    [circs]
  );

  const overdue = rows.filter((r) => {
    if (!hasValidGps(r.lat, r.lng)) return false;
    const reportedIso =
      parseAnyDateToIso(r.reported_at) ??
      algiersDateAndHour(new Date(r.created_at)).isoDate;
    return daysBetweenIso(reportedIso, today.isoDate) >= CA_OVERDUE_DAYS;
  });

  const needPhotoCheck = overdue
    .filter((r) => !r.photo_before?.trim() && !r.photo_before_legacy?.trim())
    .map((r) => r.id);
  const withAvantPhoto = new Set<string>();
  if (needPhotoCheck.length > 0) {
    const photoRows = await db.all<{ anomaly_id: string }>(
      `SELECT DISTINCT anomaly_id FROM photos WHERE kind = 'avant' AND anomaly_id = ANY($1::text[])`,
      [needPhotoCheck]
    );
    for (const p of photoRows) withAvantPhoto.add(p.anomaly_id);
  }

  const countByCirc = new Map<string, number>();
  for (const r of overdue) {
    const hasPhoto =
      Boolean(r.photo_before?.trim()) ||
      Boolean(r.photo_before_legacy?.trim()) ||
      withAvantPhoto.has(r.id);
    if (!hasPhoto) continue;
    countByCirc.set(r.circonscription, (countByCirc.get(r.circonscription) ?? 0) + 1);
  }

  let sent = 0;
  for (const u of pending) {
    const count = countByCirc.get(u.circonscription_id) ?? 0;
    if (count === 0) continue;
    await createAndPushNotifications(db, telemetryHub, {
      userIds: [u.id],
      kind: CA_OVERDUE_DIGEST_KIND,
      title:
        count === 1
          ? `1 signalement en retard (≥ ${CA_OVERDUE_DAYS} jours)`
          : `${count} signalements en retard (≥ ${CA_OVERDUE_DAYS} jours)`,
      body: 'Non traités depuis au moins 7 jours dans votre circonscription. Ouvrez le registre pour les traiter.',
      severity: 'warning',
      linkTab: 'registry',
    });
    sent += 1;
  }
  return sent;
}

export function startCaOverdueDigestScheduler(
  db: AppDatabase,
  telemetryHub: TelemetryHub | undefined
): () => void {
  const tick = () => {
    void runCaOverdueDigest(db, telemetryHub).catch((err) => {
      console.error('[ca-overdue-digest]', err);
    });
  };
  const firstRun = setTimeout(tick, 60_000);
  const timer = setInterval(tick, CHECK_INTERVAL_MS);
  firstRun.unref();
  timer.unref();
  return () => {
    clearTimeout(firstRun);
    clearInterval(timer);
  };
}
