import type { IncomingMessage, Server as HttpServer } from 'http';
import jwt from 'jsonwebtoken';
import type { Duplex } from 'stream';
import { WebSocket, WebSocketServer } from 'ws';
import { COOKIE_NAME, isOriginAllowed } from './auth';
import { getServerConfig } from './config';
import { type AppDatabase, toIso } from './db';
import {
  createAndPushNotifications,
  resolveScopedRecipients,
} from './notifications';

export type TelemetryConnectionState = 'online' | 'charging' | 'idle' | 'offline';
export type TelemetrySignalQuality = 'good' | 'fair' | 'poor' | 'none';
export type TelemetryGpsStatus =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unavailable'
  | 'unknown';

export interface TelemetrySamplePoint {
  ts: string;
  batteryLevel: number | null;
  currentSpeedKmh: number;
  avgSpeedKmh: number;
}

export interface ScooterTelemetryUnit {
  userId: number;
  username: string;
  fullName: string;
  phone: string | null;
  sectionId: number | null;
  sectionName: string | null;
  active: boolean;
  circonscriptions: string[];
  communesCount: number;
  batteryLevel: number | null;
  isCharging: boolean;
  avgSpeedKmh: number;
  currentSpeedKmh: number;
  connectionState: TelemetryConnectionState;
  wsConnected: boolean;
  signalQuality: TelemetrySignalQuality;
  coordinates: { lat: number; lng: number } | null;
  gpsStatus: TelemetryGpsStatus;
  gpsAccuracyM: number | null;
  gpsUpdatedAt: string | null;
  appVersion: string | null;
  source: 'device' | 'fleet';
  lastSeenAt: string;
  updatedAt: string;
  history: TelemetrySamplePoint[];
}

export interface ScooterTelemetrySummary {
  totalFleet: number;
  connectedCount: number;
  onlineCount: number;
  chargingCount: number;
  idleCount: number;
  offlineCount: number;
  avgBatteryLevel: number | null;
  avgSpeedKmh: number;
  lowBatteryCount: number;
}

export interface ScooterTelemetrySnapshot {
  generatedAt: string;
  units: ScooterTelemetryUnit[];
  summary: ScooterTelemetrySummary;
}

export interface HeartbeatInput {
  batteryLevel?: number | null;
  isCharging?: boolean | null;
  currentSpeedKmh?: number | null;
  avgSpeedKmh?: number | null;
  connectionState?: TelemetryConnectionState | null;
  signalQuality?: TelemetrySignalQuality | null;
  lat?: number | null;
  lng?: number | null;
  gpsStatus?: TelemetryGpsStatus | null;
  gpsAccuracyM?: number | null;
  appVersion?: string | null;
  source?: 'device' | 'fleet';
}

interface WsAuthIdentity {
  userId: number;
  username: string;
  fullName: string;
  role: 'admin' | 'chef_section' | 'scooter' | 'responsable_general' | 'responsable_ca';
  sectionId: number | null;
  circonscriptionId?: string | null;
}

interface DashboardSocketClient {
  ws: WebSocket;
  user: WsAuthIdentity;
}

const HISTORY_LIMIT = 20;
const DEVICE_STALE_MS = 90_000;
const STALE_SWEEP_INTERVAL_MS = 15_000;
const META_CACHE_TTL_MS = 15_000;
const WS_PING_INTERVAL_MS = 30_000;
const WS_PATH = '/api/telemetry/ws';
const GPS_TRACK_MIN_DISTANCE_M = 15;
const GPS_TRACK_MIN_INTERVAL_MS = 30_000;
const TELEMETRY_ALERT_COOLDOWN_MS = 15 * 60_000;

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

interface CachedScooterMeta {
  userId: number;
  username: string;
  fullName: string;
  phone: string | null;
  sectionId: number | null;
  sectionName: string | null;
  active: boolean;
  circonscriptions: string[];
  communesCount: number;
  cachedAtMs: number;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

export function normalizeBatteryLevel(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.max(0, Math.min(100, n)));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

const APP_VERSION_RE = /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:-[a-zA-Z0-9.]{1,16})?$/;

export function sanitizeAppVersion(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return APP_VERSION_RE.test(trimmed) ? trimmed : null;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const rawVal = part.slice(eq + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

function verifyWsOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  return isOriginAllowed(origin, req.headers, { allowDevPatterns: true });
}

function rejectUpgrade(socket: Duplex, statusCode: number, reason: string): void {
  try {
    socket.write(
      `HTTP/1.1 ${statusCode} ${reason}\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\n${reason}`
    );
  } catch {
    // ignore write errors on closing socket
  }
  socket.destroy();
}

export function computeSummary(units: ScooterTelemetryUnit[]): ScooterTelemetrySummary {
  const totalFleet = units.length;
  let onlineCount = 0;
  let chargingCount = 0;
  let idleCount = 0;
  let offlineCount = 0;
  let batterySum = 0;
  let batteryDivisor = 0;
  let speedSum = 0;
  let speedDivisor = 0;
  let lowBatteryCount = 0;

  for (const u of units) {
    if (u.connectionState === 'online') onlineCount++;
    else if (u.connectionState === 'charging') chargingCount++;
    else if (u.connectionState === 'idle') idleCount++;
    else offlineCount++;

    if (typeof u.batteryLevel === 'number' && Number.isFinite(u.batteryLevel)) {
      batterySum += u.batteryLevel;
      batteryDivisor++;
      if (u.batteryLevel < 25) lowBatteryCount++;
    }

    if (u.connectionState !== 'offline' || u.avgSpeedKmh > 0) {
      speedSum += u.avgSpeedKmh;
      speedDivisor++;
    }
  }

  const connectedCount = onlineCount + chargingCount + idleCount;
  return {
    totalFleet,
    connectedCount,
    onlineCount,
    chargingCount,
    idleCount,
    offlineCount,
    avgBatteryLevel:
      batteryDivisor > 0 ? Math.round(batterySum / batteryDivisor) : null,
    avgSpeedKmh: speedDivisor > 0 ? round1(speedSum / speedDivisor) : 0,
    lowBatteryCount,
  };
}

interface DeviceGpsMeta {
  gpsStatus: TelemetryGpsStatus;
  gpsAccuracyM: number | null;
  gpsUpdatedAt: string | null;
}

export class TelemetryHub {
  private readonly db: AppDatabase;
  private readonly historyByUser = new Map<number, TelemetrySamplePoint[]>();
  private readonly gpsMetaByUser = new Map<number, DeviceGpsMeta>();
  private readonly unitCache = new Map<number, ScooterTelemetryUnit>();
  private readonly userMetaCache = new Map<number, CachedScooterMeta>();
  private readonly lastSavedTrackByUser = new Map<
    number,
    { lat: number; lng: number; savedAtMs: number }
  >();
  private readonly alertCooldownByKey = new Map<string, number>();
  private readonly scooterSockets = new Map<number, Set<WebSocket>>();
  private readonly dashboardClients = new Set<DashboardSocketClient>();
  private readonly wsAlive = new WeakMap<WebSocket, boolean>();
  private wss: WebSocketServer | null = null;
  private sweepTimer: NodeJS.Timeout | null = null;
  private wsPingTimer: NodeJS.Timeout | null = null;

  constructor(db: AppDatabase) {
    this.db = db;
  }

  async init(): Promise<void> {
    if (this.sweepTimer) return;
    // Seed baseline samples into memory history from DB if present
    try {
      const snapshot = await this.getFleetSnapshot();
      for (const unit of snapshot.units) {
        if (!this.historyByUser.has(unit.userId)) {
          this.historyByUser.set(unit.userId, [
            {
              ts: unit.lastSeenAt,
              batteryLevel: unit.batteryLevel,
              currentSpeedKmh: unit.currentSpeedKmh,
              avgSpeedKmh: unit.avgSpeedKmh,
            },
          ]);
        }
      }
    } catch {
      // ignore on cold DB before bootstrap
    }

    this.sweepTimer = setInterval(() => {
      void this.sweepStaleDevices();
    }, STALE_SWEEP_INTERVAL_MS);
    if (typeof this.sweepTimer.unref === 'function') {
      this.sweepTimer.unref();
    }
  }

  attachWebSocketServer(httpServer: HttpServer): void {
    if (this.wss) return;
    const wss = new WebSocketServer({
      noServer: true,
      maxPayload: 32 * 1024,
      perMessageDeflate: false,
    });
    this.wss = wss;

    if (!this.wsPingTimer) {
      this.wsPingTimer = setInterval(() => {
        for (const client of wss.clients) {
          if (this.wsAlive.get(client) === false) {
            client.terminate();
            continue;
          }
          this.wsAlive.set(client, false);
          try {
            client.ping();
          } catch {
            client.terminate();
          }
        }
      }, WS_PING_INTERVAL_MS);
      if (typeof this.wsPingTimer.unref === 'function') {
        this.wsPingTimer.unref();
      }
    }

    httpServer.on('upgrade', (req, socket, head) => {
      const rawUrl = req.url || '/';
      let pathname = rawUrl;
      try {
        pathname = new URL(rawUrl, 'http://localhost').pathname;
      } catch {
        pathname = rawUrl.split('?')[0];
      }

      if (pathname !== WS_PATH) {
        // Leave non-telemetry WebSocket upgrades (e.g. Vite) untouched
        return;
      }

      if (!verifyWsOrigin(req)) {
        rejectUpgrade(socket, 403, 'Forbidden Origin');
        return;
      }

      void this.authenticateUpgrade(req)
        .then((identity) => {
          if (!identity) {
            rejectUpgrade(socket, 401, 'Unauthorized');
            return;
          }
          if (
            identity.role !== 'admin' &&
            identity.role !== 'responsable_general' &&
            identity.role !== 'chef_section' &&
            identity.role !== 'scooter' &&
            identity.role !== 'responsable_ca'
          ) {
            rejectUpgrade(socket, 403, 'Forbidden');
            return;
          }
          wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit('connection', ws, req, identity);
          });
        })
        .catch(() => {
          rejectUpgrade(socket, 401, 'Unauthorized');
        });
    });

    wss.on(
      'connection',
      (ws: WebSocket, _req: IncomingMessage, identity: WsAuthIdentity) => {
        this.wsAlive.set(ws, true);
        ws.on('pong', () => {
          this.wsAlive.set(ws, true);
        });
        if (
          identity.role === 'admin' ||
          identity.role === 'responsable_general' ||
          identity.role === 'chef_section' ||
          identity.role === 'responsable_ca'
        ) {
          this.handleDashboardConnection(ws, identity);
          return;
        }
        if (identity.role === 'scooter') {
          this.handleScooterConnection(ws, identity);
          return;
        }
        ws.close(1008, 'Forbidden');
      }
    );
  }

  close(): void {
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    if (this.wsPingTimer) {
      clearInterval(this.wsPingTimer);
      this.wsPingTimer = null;
    }
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }
  }

  private async authenticateUpgrade(
    req: IncomingMessage
  ): Promise<WsAuthIdentity | null> {
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : '';
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = bearerToken || cookies[COOKIE_NAME];
    if (!rawToken) return null;

    try {
      const { jwtSecret } = getServerConfig();
      const decoded = jwt.verify(rawToken, jwtSecret) as {
        sub?: string;
        jti?: string;
      };
      const userId = Number(decoded.sub);
      const jti = decoded.jti;
      if (!Number.isInteger(userId) || !jti) return null;

      const sessionRow = await this.db.get<{
        jti: string;
        expires_at: Date | string;
        revoked_at: Date | string | null;
      }>(
        'SELECT jti, expires_at, revoked_at FROM sessions WHERE jti = $1 AND user_id = $2',
        [jti, userId]
      );

      if (!sessionRow || sessionRow.revoked_at !== null) return null;
      const expiresMs =
        sessionRow.expires_at instanceof Date
          ? sessionRow.expires_at.getTime()
          : Date.parse(sessionRow.expires_at);
      if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) return null;

      const userRow = await this.db.get<{
        id: number;
        username: string;
        full_name: string;
        role: 'admin' | 'chef_section' | 'scooter' | 'responsable_general' | 'responsable_ca';
        section_id: number | null;
        circonscription_id: string | null;
        must_change_password: number;
        active: number;
      }>(
        'SELECT id, username, full_name, role, section_id, circonscription_id, must_change_password, active FROM users WHERE id = $1',
        [userId]
      );

      if (!userRow || userRow.active !== 1 || userRow.must_change_password === 1) return null;

      return {
        userId: userRow.id,
        username: userRow.username,
        fullName: userRow.full_name,
        role: userRow.role,
        sectionId: userRow.section_id,
        circonscriptionId: userRow.circonscription_id ?? null,
      };
    } catch {
      return null;
    }
  }

  private handleDashboardConnection(ws: WebSocket, user: WsAuthIdentity): void {
    const client: DashboardSocketClient = { ws, user };
    this.dashboardClients.add(client);

    // responsable_ca accounts only receive CA-scoped notifications/events, never scooter fleet telemetry
    if (user.role !== 'responsable_ca') {
      void this.getFleetSnapshot(
        user.role === 'chef_section' ? user.sectionId : null
      ).then((snapshot) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'telemetry:snapshot', payload: snapshot }));
        }
      });
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as { type?: string };
        if (user.role === 'responsable_ca') return;
        if (msg.type === 'telemetry:ping') {
          void this.pingConnectedScooters(user.userId);
        } else if (msg.type === 'telemetry:request_snapshot') {
          void this.getFleetSnapshot(
            user.role === 'chef_section' ? user.sectionId : null
          ).then((snapshot) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({ type: 'telemetry:snapshot', payload: snapshot })
              );
            }
          });
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    ws.on('close', () => {
      this.dashboardClients.delete(client);
    });
    ws.on('error', () => {
      this.dashboardClients.delete(client);
    });
  }

  private handleScooterConnection(ws: WebSocket, user: WsAuthIdentity): void {
    let set = this.scooterSockets.get(user.userId);
    if (!set) {
      set = new Set<WebSocket>();
      this.scooterSockets.set(user.userId, set);
    }
    set.add(ws);

    // Promote connection to active online state immediately on WS handshake
    void this.recordHeartbeat(user.userId, {
      connectionState: 'online',
      source: 'device',
    });

    if (ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'telemetry:connected',
          payload: { userId: user.userId, serverTime: new Date().toISOString() },
        })
      );
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          payload?: Record<string, unknown>;
        };
        if (msg.type === 'telemetry:heartbeat' && msg.payload) {
          const p = msg.payload;
          void this.recordHeartbeat(user.userId, {
            batteryLevel:
              typeof p.batteryLevel === 'number'
                ? p.batteryLevel
                : p.batteryLevel === null
                  ? null
                  : undefined,
            isCharging:
              typeof p.isCharging === 'boolean' ? p.isCharging : undefined,
            currentSpeedKmh:
              typeof p.currentSpeedKmh === 'number' ? p.currentSpeedKmh : undefined,
            avgSpeedKmh:
              typeof p.avgSpeedKmh === 'number' ? p.avgSpeedKmh : undefined,
            connectionState:
              p.connectionState === 'online' ||
              p.connectionState === 'charging' ||
              p.connectionState === 'idle' ||
              p.connectionState === 'offline'
                ? p.connectionState
                : undefined,
            signalQuality:
              p.signalQuality === 'good' ||
              p.signalQuality === 'fair' ||
              p.signalQuality === 'poor' ||
              p.signalQuality === 'none'
                ? p.signalQuality
                : undefined,
            lat: typeof p.lat === 'number' || p.lat === null ? (p.lat as number | null) : undefined,
            lng: typeof p.lng === 'number' || p.lng === null ? (p.lng as number | null) : undefined,
            gpsStatus:
              p.gpsStatus === 'granted' ||
              p.gpsStatus === 'prompt' ||
              p.gpsStatus === 'denied' ||
              p.gpsStatus === 'unavailable' ||
              p.gpsStatus === 'unknown'
                ? p.gpsStatus
                : undefined,
            gpsAccuracyM:
              typeof p.gpsAccuracyM === 'number' && Number.isFinite(p.gpsAccuracyM)
                ? Math.round(p.gpsAccuracyM)
                : p.gpsAccuracyM === null
                  ? null
                  : undefined,
            appVersion: sanitizeAppVersion(p.appVersion) ?? undefined,
            source: 'device',
          });
        }
      } catch {
        // Ignore invalid JSON frames
      }
    });

    const onDisconnect = () => {
      const sockets = this.scooterSockets.get(user.userId);
      if (sockets) {
        sockets.delete(ws);
        if (sockets.size === 0) {
          this.scooterSockets.delete(user.userId);
          void this.markScooterOffline(user.userId);
        }
      }
    };

    ws.on('close', onDisconnect);
    ws.on('error', onDisconnect);
  }

  private async markScooterOffline(userId: number): Promise<void> {
    await this.db.run(
      `UPDATE scooter_telemetry
       SET connection_state = 'offline', current_speed_kmh = 0, updated_at = now()
       WHERE user_id = $1`,
      [userId]
    );
    const cached = this.unitCache.get(userId);
    if (cached) {
      const updatedUnit: ScooterTelemetryUnit = {
        ...cached,
        connectionState: 'offline',
        wsConnected: false,
        currentSpeedKmh: 0,
        signalQuality: 'none',
        updatedAt: new Date().toISOString(),
      };
      this.unitCache.set(userId, updatedUnit);
      this.broadcastUnitUpdateFromCache(updatedUnit);
    } else {
      await this.broadcastUnitUpdate(userId);
    }
  }

  private async sweepStaleDevices(): Promise<void> {
    try {
      const rows = await this.db.all<{
        user_id: number;
        connection_state: string;
        source: string;
        last_seen_at: Date | string;
      }>(
        'SELECT user_id, connection_state, source, last_seen_at FROM scooter_telemetry'
      );

      const now = Date.now();
      for (const row of rows) {
        if (row.source !== 'device') continue;
        if (row.connection_state === 'offline') continue;
        const activeSockets = this.scooterSockets.get(row.user_id)?.size ?? 0;
        if (activeSockets > 0) continue;

        const seenMs =
          row.last_seen_at instanceof Date
            ? row.last_seen_at.getTime()
            : Date.parse(row.last_seen_at);
        if (Number.isFinite(seenMs) && now - seenMs > DEVICE_STALE_MS) {
          await this.markScooterOffline(row.user_id);
        }
      }
    } catch {
      // Ignore sweep failure on shutdown
    }
  }

  private async getOrLoadUserMeta(userId: number): Promise<CachedScooterMeta | null> {
    const cached = this.userMetaCache.get(userId);
    if (cached && Date.now() - cached.cachedAtMs < META_CACHE_TTL_MS) {
      return cached;
    }

    const userRow = await this.db.get<{
      id: number;
      username: string;
      full_name: string;
      phone: string | null;
      section_id: number | null;
      role: string;
      active: number;
    }>(
      'SELECT id, username, full_name, phone, section_id, role, active FROM users WHERE id = $1',
      [userId]
    );
    if (!userRow || userRow.role !== 'scooter' || userRow.active !== 1) {
      this.userMetaCache.delete(userId);
      this.unitCache.delete(userId);
      return null;
    }

    let sectionName: string | null = null;
    if (userRow.section_id !== null) {
      const secRow = await this.db.get<{ name: string }>(
        'SELECT name FROM sections WHERE id = $1',
        [userRow.section_id]
      );
      sectionName = secRow?.name ?? null;
    }

    const assignments = await this.db.all<{
      circonscription_id: string;
    }>(
      'SELECT circonscription_id FROM assignments WHERE user_id = $1 AND active_to IS NULL',
      [userId]
    );
    const circSet = new Set<string>(assignments.map((a) => a.circonscription_id));

    const meta: CachedScooterMeta = {
      userId: userRow.id,
      username: userRow.username,
      fullName: userRow.full_name,
      phone: userRow.phone,
      sectionId: userRow.section_id,
      sectionName,
      active: true,
      circonscriptions: Array.from(circSet),
      communesCount: assignments.length,
      cachedAtMs: Date.now(),
    };
    this.userMetaCache.set(userId, meta);
    return meta;
  }

  async recordHeartbeat(
    userId: number,
    input: HeartbeatInput
  ): Promise<ScooterTelemetryUnit | null> {
    const meta = await this.getOrLoadUserMeta(userId);
    if (!meta) return null;

    const cachedUnit = this.unitCache.get(userId);
    const existing = cachedUnit
      ? {
          battery_level: cachedUnit.batteryLevel,
          is_charging: cachedUnit.isCharging,
          avg_speed_kmh: cachedUnit.avgSpeedKmh,
          current_speed_kmh: cachedUnit.currentSpeedKmh,
          connection_state: cachedUnit.connectionState,
          signal_quality: cachedUnit.signalQuality,
          lat: cachedUnit.coordinates?.lat ?? null,
          lng: cachedUnit.coordinates?.lng ?? null,
          app_version: cachedUnit.appVersion ?? null,
          source: cachedUnit.source,
        }
      : await this.db.get<{
          battery_level: number | null;
          is_charging: boolean;
          avg_speed_kmh: number;
          current_speed_kmh: number;
          connection_state: string;
          signal_quality: string;
          lat: number | null;
          lng: number | null;
          app_version: string | null;
          source: string;
        }>('SELECT * FROM scooter_telemetry WHERE user_id = $1', [userId]);

    const batteryLevel: number | null =
      input.batteryLevel === null
        ? null
        : typeof input.batteryLevel === 'number' && Number.isFinite(input.batteryLevel)
          ? normalizeBatteryLevel(input.batteryLevel)
          : normalizeBatteryLevel(existing?.battery_level);
    const isCharging =
      typeof input.isCharging === 'boolean'
        ? input.isCharging
        : Boolean(existing?.is_charging ?? false);

    const currentSpeedKmh = round1(
      clampNumber(
        input.currentSpeedKmh,
        0,
        140,
        existing?.current_speed_kmh ?? 0
      )
    );

    const history = this.historyByUser.get(userId) ?? [];
    let computedAvg = existing?.avg_speed_kmh ?? 0;
    if (typeof input.avgSpeedKmh === 'number' && Number.isFinite(input.avgSpeedKmh)) {
      computedAvg = round1(clampNumber(input.avgSpeedKmh, 0, 140, computedAvg));
    } else if (typeof input.currentSpeedKmh === 'number') {
      const samples = [...history.map((h) => h.currentSpeedKmh), currentSpeedKmh].filter(
        (v) => Number.isFinite(v)
      );
      if (samples.length > 0) {
        computedAvg = round1(
          samples.reduce((acc, n) => acc + n, 0) / samples.length
        );
      }
    }

    let connectionState: TelemetryConnectionState =
      input.connectionState ??
      ((existing?.connection_state as TelemetryConnectionState) || 'online');
    if (isCharging && connectionState !== 'offline') {
      connectionState = 'charging';
    } else if (!isCharging && connectionState === 'charging') {
      connectionState = 'online';
    }
    const wsConnected = (this.scooterSockets.get(userId)?.size ?? 0) > 0;
    if (
      wsConnected &&
      connectionState === 'offline' &&
      !input.connectionState
    ) {
      connectionState = isCharging ? 'charging' : 'online';
    }

    const signalQuality: TelemetrySignalQuality =
      connectionState === 'offline'
        ? 'none'
        : input.signalQuality ??
          ((existing?.signal_quality as TelemetrySignalQuality) || 'good');

    const hasValidLat =
      typeof input.lat === 'number' &&
      Number.isFinite(input.lat) &&
      input.lat >= -90 &&
      input.lat <= 90;
    const hasValidLng =
      typeof input.lng === 'number' &&
      Number.isFinite(input.lng) &&
      input.lng >= -180 &&
      input.lng <= 180;

    const source: 'device' | 'fleet' = input.source ?? 'device';
    const clearStaleFleetCoords =
      source === 'device' &&
      existing?.source === 'fleet' &&
      input.lat === null &&
      input.lng === null;

    const lat = hasValidLat
      ? input.lat!
      : clearStaleFleetCoords
        ? null
        : existing?.lat ?? null;
    const lng = hasValidLng
      ? input.lng!
      : clearStaleFleetCoords
        ? null
        : existing?.lng ?? null;

    const nowIso = new Date().toISOString();
    const prevGpsMeta = this.gpsMetaByUser.get(userId);
    const nextGpsStatus: TelemetryGpsStatus =
      hasValidLat && hasValidLng
        ? 'granted'
        : input.gpsStatus ?? prevGpsMeta?.gpsStatus ?? (lat !== null && lng !== null ? 'unknown' : 'prompt');
    const nextGpsAccuracy =
      typeof input.gpsAccuracyM === 'number' && Number.isFinite(input.gpsAccuracyM)
        ? Math.max(0, Math.round(input.gpsAccuracyM))
        : hasValidLat && hasValidLng
          ? prevGpsMeta?.gpsAccuracyM ?? null
          : null;
    const nextGpsUpdatedAt =
      hasValidLat && hasValidLng ? nowIso : prevGpsMeta?.gpsUpdatedAt ?? null;
    this.gpsMetaByUser.set(userId, {
      gpsStatus: nextGpsStatus,
      gpsAccuracyM: nextGpsAccuracy,
      gpsUpdatedAt: nextGpsUpdatedAt,
    });

    const nextAppVersion =
      sanitizeAppVersion(input.appVersion) ??
      sanitizeAppVersion(existing?.app_version) ??
      null;

    await this.db.run(
      `INSERT INTO scooter_telemetry (
         user_id, battery_level, is_charging, avg_speed_kmh, current_speed_kmh,
         connection_state, signal_quality, lat, lng, app_version, source, last_seen_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, now(), now())
       ON CONFLICT (user_id) DO UPDATE SET
         battery_level = EXCLUDED.battery_level,
         is_charging = EXCLUDED.is_charging,
         avg_speed_kmh = EXCLUDED.avg_speed_kmh,
         current_speed_kmh = EXCLUDED.current_speed_kmh,
         connection_state = EXCLUDED.connection_state,
         signal_quality = EXCLUDED.signal_quality,
         lat = EXCLUDED.lat,
         lng = EXCLUDED.lng,
         app_version = COALESCE(EXCLUDED.app_version, scooter_telemetry.app_version),
         source = EXCLUDED.source,
         last_seen_at = now(),
         updated_at = now()`,
      [
        userId,
        batteryLevel,
        isCharging,
        computedAvg,
        currentSpeedKmh,
        connectionState,
        signalQuality,
        lat,
        lng,
        nextAppVersion,
        source,
      ]
    );

    const nextHistory = [
      ...history,
      {
        ts: nowIso,
        batteryLevel,
        currentSpeedKmh,
        avgSpeedKmh: computedAvg,
      },
    ].slice(-HISTORY_LIMIT);
    this.historyByUser.set(userId, nextHistory);

    const updatedUnit: ScooterTelemetryUnit = {
      userId: meta.userId,
      username: meta.username,
      fullName: meta.fullName,
      phone: meta.phone,
      sectionId: meta.sectionId,
      sectionName: meta.sectionName,
      active: meta.active,
      circonscriptions: meta.circonscriptions,
      communesCount: meta.communesCount,
      batteryLevel,
      isCharging,
      avgSpeedKmh: computedAvg,
      currentSpeedKmh: connectionState === 'offline' ? 0 : currentSpeedKmh,
      connectionState,
      wsConnected,
      signalQuality,
      coordinates:
        lat !== null && lng !== null ? { lat, lng } : null,
      gpsStatus: nextGpsStatus,
      gpsAccuracyM: nextGpsAccuracy,
      gpsUpdatedAt: nextGpsUpdatedAt,
      appVersion: nextAppVersion,
      source,
      lastSeenAt: nowIso,
      updatedAt: nowIso,
      history: nextHistory,
    };

    // Persist GPS point for real-time route history replay (throttled per scooter)
    if (
      source === 'device' &&
      hasValidLat &&
      hasValidLng &&
      !(Math.abs(lat!) < 0.0001 && Math.abs(lng!) < 0.0001)
    ) {
      const nowMs = Date.now();
      const prevTrack = this.lastSavedTrackByUser.get(userId);
      const movedMeters = prevTrack
        ? haversineDistanceMeters(prevTrack.lat, prevTrack.lng, lat!, lng!)
        : Infinity;
      const elapsedMs = prevTrack ? nowMs - prevTrack.savedAtMs : Infinity;
      if (
        !prevTrack ||
        movedMeters >= GPS_TRACK_MIN_DISTANCE_M ||
        elapsedMs >= GPS_TRACK_MIN_INTERVAL_MS
      ) {
        this.lastSavedTrackByUser.set(userId, {
          lat: lat!,
          lng: lng!,
          savedAtMs: nowMs,
        });
        await this.db.run(
          `INSERT INTO scooter_gps_tracks (user_id, lat, lng, speed_kmh, accuracy_m, battery_level, recorded_at)
           VALUES ($1, $2, $3, $4, $5, $6, now())`,
          [userId, lat!, lng!, currentSpeedKmh, nextGpsAccuracy, batteryLevel]
        );
      }
    }

    // Emit low-battery or overspeed alerts (15-min cooldown per alert type & unit)
    if (source === 'device') {
      if (batteryLevel !== null && batteryLevel < 20 && !isCharging) {
        await this.emitTelemetryAlertIfDue(
          userId,
          'telemetry_low_battery',
          `Batterie faible · ${meta.fullName}`,
          `Niveau batterie critique (${batteryLevel}%) sur le scooter ${meta.fullName}. Recharge recommandée.`,
          'warning',
          meta.sectionId
        );
      }
      if (currentSpeedKmh > 65) {
        await this.emitTelemetryAlertIfDue(
          userId,
          'telemetry_overspeed',
          `Vitesse élevée · ${meta.fullName}`,
          `Vitesse détectée à ${currentSpeedKmh} km/h pour ${meta.fullName}.`,
          'urgent',
          meta.sectionId
        );
      }
    }

    this.unitCache.set(userId, updatedUnit);
    this.broadcastUnitUpdateFromCache(updatedUnit);
    return updatedUnit;
  }

  private async emitTelemetryAlertIfDue(
    scooterUserId: number,
    kind: 'telemetry_low_battery' | 'telemetry_overspeed',
    title: string,
    body: string,
    severity: 'warning' | 'urgent',
    sectionId: number | null
  ): Promise<void> {
    const key = `${scooterUserId}:${kind}`;
    const nowMs = Date.now();
    const lastSent = this.alertCooldownByKey.get(key) ?? 0;
    if (nowMs - lastSent < TELEMETRY_ALERT_COOLDOWN_MS) return;
    this.alertCooldownByKey.set(key, nowMs);

    try {
      const recipients = await resolveScopedRecipients(this.db, {
        sectionId,
        includeAdmins: true,
        includeChefs: sectionId !== null,
        userIds: [scooterUserId],
      });
      await createAndPushNotifications(this.db, this, {
        userIds: recipients,
        kind,
        title,
        body,
        severity,
        entityType: 'scooter',
        entityId: String(scooterUserId),
        linkTab: 'expert',
      });
    } catch {
      // ignore non-critical alert logging error
    }
  }

  sendToUser(userId: number, event: { type: string; payload: unknown }): void {
    const serialized = JSON.stringify(event);
    const scooterSet = this.scooterSockets.get(userId);
    if (scooterSet) {
      for (const ws of scooterSet) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(serialized);
          } catch {
            // ignore transient closed socket
          }
        }
      }
    }
    for (const client of this.dashboardClients) {
      if (client.user.userId === userId && client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  }

  disconnectUserSockets(userId: number, reason = 'Session revoked'): void {
    const scooterSet = this.scooterSockets.get(userId);
    if (scooterSet) {
      for (const ws of scooterSet) {
        try {
          ws.close(1008, reason);
        } catch {
          // ignore
        }
      }
      this.scooterSockets.delete(userId);
    }
    for (const client of Array.from(this.dashboardClients)) {
      if (client.user.userId === userId) {
        this.dashboardClients.delete(client);
        try {
          client.ws.close(1008, reason);
        } catch {
          // ignore
        }
      }
    }
  }

  broadcastAnomalyEvent(
    action: 'created' | 'updated' | 'status' | 'validated' | 'deleted' | 'bulk_assigned',
    info: {
      anomalyId?: string;
      circonscription?: string;
      commune?: string;
      assignedTo?: number | null;
      reportNature?: string | null;
      isCaVisible?: boolean;
    }
  ): void {
    const serialized = JSON.stringify({
      type: 'anomaly:changed',
      payload: {
        action,
        anomalyId: info.anomalyId ?? null,
        circonscription: info.circonscription ?? null,
        commune: info.commune ?? null,
        assignedTo: info.assignedTo ?? null,
        ts: new Date().toISOString(),
      },
    });
    for (const client of this.dashboardClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;
      if (client.user.role === 'responsable_ca') {
        // Never leak interceptions, incomplete signalements, or other CAs over WebSocket
        const allowedForCa =
          info.isCaVisible === true &&
          info.reportNature !== 'interception' &&
          Boolean(client.user.circonscriptionId) &&
          info.circonscription === client.user.circonscriptionId;
        if (!allowedForCa) continue;
      }
      try {
        client.ws.send(serialized);
      } catch {
        // ignore
      }
    }
    for (const sockets of this.scooterSockets.values()) {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(serialized);
          } catch {
            // ignore
          }
        }
      }
    }
  }

  resetCaches(): void {
    this.historyByUser.clear();
    this.gpsMetaByUser.clear();
    this.unitCache.clear();
    this.userMetaCache.clear();
    this.lastSavedTrackByUser.clear();
    this.alertCooldownByKey.clear();
  }

  async pingConnectedScooters(requestedByUserId: number): Promise<{
    pingedSockets: number;
    snapshot: ScooterTelemetrySnapshot;
  }> {
    let pingedSockets = 0;
    const payload = JSON.stringify({
      type: 'telemetry:ping_request',
      payload: {
        requestedAt: new Date().toISOString(),
        requestedByUserId,
      },
    });
    for (const sockets of this.scooterSockets.values()) {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(payload);
          pingedSockets++;
        }
      }
    }
    const snapshot = await this.getFleetSnapshot();
    return { pingedSockets, snapshot };
  }

  notifyFleetBroadcast(eventType: 'fleet:broadcast' | 'fleet:broadcast_updated', payload: unknown): void {
    const serialized = JSON.stringify({
      type: eventType,
      payload,
    });
    for (const sockets of this.scooterSockets.values()) {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(serialized);
          } catch {
            // ignore transient closed socket
          }
        }
      }
    }
    for (const client of this.dashboardClients) {
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  }

  notifyBroadcastReceipt(payload: {
    broadcastId: number;
    userId: number;
    receivedAt: string | null;
    readAt: string | null;
    receiptSummary: {
      totalTargets: number;
      receivedCount: number;
      readCount: number;
    };
  }): void {
    const serialized = JSON.stringify({
      type: 'fleet:broadcast_receipt',
      payload,
    });
    for (const client of this.dashboardClients) {
      if (
        client.ws.readyState === WebSocket.OPEN &&
        (client.user.role === 'admin' ||
          client.user.role === 'responsable_general')
      ) {
        try {
          client.ws.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  }

  notifySettingsUpdated(settings: unknown): void {
    const serialized = JSON.stringify({
      type: 'settings:updated',
      payload: settings,
    });
    for (const sockets of this.scooterSockets.values()) {
      for (const ws of sockets) {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.send(serialized);
          } catch {
            // ignore transient closed socket
          }
        }
      }
    }
    for (const client of this.dashboardClients) {
      if (client.user.role === 'responsable_general') continue;
      if (client.ws.readyState === WebSocket.OPEN) {
        try {
          client.ws.send(serialized);
        } catch {
          // ignore
        }
      }
    }
  }

  private broadcastUnitUpdateFromCache(targetUnit: ScooterTelemetryUnit): void {
    if (this.dashboardClients.size === 0) return;

    const allUnits = Array.from(this.unitCache.values());
    const generatedAt = new Date().toISOString();
    let globalSummary: ScooterTelemetrySummary | null = null;

    for (const client of this.dashboardClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.user.role === 'chef_section') {
        if (targetUnit.sectionId !== client.user.sectionId) continue;
        const scopedUnits = allUnits.filter(
          (u) => u.sectionId === client.user.sectionId
        );
        client.ws.send(
          JSON.stringify({
            type: 'telemetry:update',
            payload: {
              unit: targetUnit,
              summary: computeSummary(scopedUnits),
              generatedAt,
            },
          })
        );
      } else {
        if (!globalSummary) {
          globalSummary = computeSummary(allUnits);
        }
        client.ws.send(
          JSON.stringify({
            type: 'telemetry:update',
            payload: {
              unit: targetUnit,
              summary: globalSummary,
              generatedAt,
            },
          })
        );
      }
    }
  }

  private async broadcastUnitUpdate(userId: number): Promise<void> {
    if (this.dashboardClients.size === 0) return;

    const fullSnapshot = await this.getFleetSnapshot();
    const targetUnit = fullSnapshot.units.find((u) => u.userId === userId);
    if (!targetUnit) return;

    for (const client of this.dashboardClients) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.user.role === 'chef_section') {
        if (targetUnit.sectionId !== client.user.sectionId) continue;
        const scopedUnits = fullSnapshot.units.filter(
          (u) => u.sectionId === client.user.sectionId
        );
        client.ws.send(
          JSON.stringify({
            type: 'telemetry:update',
            payload: {
              unit: targetUnit,
              summary: computeSummary(scopedUnits),
              generatedAt: fullSnapshot.generatedAt,
            },
          })
        );
      } else {
        client.ws.send(
          JSON.stringify({
            type: 'telemetry:update',
            payload: {
              unit: targetUnit,
              summary: fullSnapshot.summary,
              generatedAt: fullSnapshot.generatedAt,
            },
          })
        );
      }
    }
  }

  async getFleetSnapshot(
    sectionFilterId: number | null = null
  ): Promise<ScooterTelemetrySnapshot> {
    const userRows = await this.db.all<{
      id: number;
      username: string;
      full_name: string;
      phone: string | null;
      section_id: number | null;
      active: number;
    }>(
      `SELECT id, username, full_name, phone, section_id, active
       FROM users
       WHERE role = 'scooter'
       ORDER BY id ASC`
    );

    const sectionRows = await this.db.all<{ id: number; name: string }>(
      'SELECT id, name FROM sections'
    );
    const sectionNameById = new Map<number, string>(
      sectionRows.map((s) => [s.id, s.name])
    );

    const telemetryRows = await this.db.all<{
      user_id: number;
      battery_level: number | null;
      is_charging: boolean;
      avg_speed_kmh: number;
      current_speed_kmh: number;
      connection_state: string;
      signal_quality: string;
      lat: number | null;
      lng: number | null;
      app_version: string | null;
      source: string;
      last_seen_at: Date | string;
      updated_at: Date | string;
    }>('SELECT * FROM scooter_telemetry');
    const telemetryByUser = new Map(telemetryRows.map((r) => [r.user_id, r]));

    const assignmentRows = await this.db.all<{
      user_id: number;
      circonscription_id: string;
      commune: string;
    }>(
      'SELECT user_id, circonscription_id, commune FROM assignments WHERE active_to IS NULL'
    );
    const circsByUser = new Map<number, Set<string>>();
    const communesCountByUser = new Map<number, number>();
    for (const a of assignmentRows) {
      let set = circsByUser.get(a.user_id);
      if (!set) {
        set = new Set<string>();
        circsByUser.set(a.user_id, set);
      }
      set.add(a.circonscription_id);
      communesCountByUser.set(
        a.user_id,
        (communesCountByUser.get(a.user_id) ?? 0) + 1
      );
    }

    const nowMs = Date.now();
    const units: ScooterTelemetryUnit[] = [];

    for (const u of userRows) {
      if (sectionFilterId !== null && u.section_id !== sectionFilterId) {
        continue;
      }
      const tel = telemetryByUser.get(u.id);
      const wsConnected = (this.scooterSockets.get(u.id)?.size ?? 0) > 0;
      const source: 'device' | 'fleet' =
        tel?.source === 'device' ? 'device' : 'fleet';

      const lastSeenIso = tel ? toIso(tel.last_seen_at) : new Date().toISOString();
      const updatedIso = tel ? toIso(tel.updated_at) : lastSeenIso;
      const lastSeenMs = Date.parse(lastSeenIso);

      let connectionState: TelemetryConnectionState =
        (tel?.connection_state as TelemetryConnectionState) || 'offline';
      const isCharging = Boolean(tel?.is_charging ?? false);

      if (wsConnected) {
        if (isCharging) connectionState = 'charging';
        else if (connectionState === 'offline') connectionState = 'online';
      } else if (
        source === 'device' &&
        Number.isFinite(lastSeenMs) &&
        nowMs - lastSeenMs > DEVICE_STALE_MS
      ) {
        connectionState = 'offline';
      }

      if (!u.active) {
        connectionState = 'offline';
      }

      const batteryLevel = normalizeBatteryLevel(tel?.battery_level);
      const currentSpeedKmh =
        connectionState === 'offline'
          ? 0
          : round1(clampNumber(Number(tel?.current_speed_kmh ?? 0), 0, 140, 0));
      const avgSpeedKmh = round1(
        clampNumber(Number(tel?.avg_speed_kmh ?? 0), 0, 140, 0)
      );

      const signalQuality: TelemetrySignalQuality =
        connectionState === 'offline'
          ? 'none'
          : (tel?.signal_quality as TelemetrySignalQuality) || 'good';

      const coordinates =
        tel &&
        typeof tel.lat === 'number' &&
        typeof tel.lng === 'number' &&
        Number.isFinite(tel.lat) &&
        Number.isFinite(tel.lng)
          ? { lat: tel.lat, lng: tel.lng }
          : null;

      const history = this.historyByUser.get(u.id) ?? [
        {
          ts: lastSeenIso,
          batteryLevel,
          currentSpeedKmh,
          avgSpeedKmh,
        },
      ];

      const gpsMeta = this.gpsMetaByUser.get(u.id);
      const gpsStatus: TelemetryGpsStatus =
        gpsMeta?.gpsStatus ?? (coordinates ? 'unknown' : 'prompt');

      const unit: ScooterTelemetryUnit = {
        userId: u.id,
        username: u.username,
        fullName: u.full_name,
        phone: u.phone,
        sectionId: u.section_id,
        sectionName:
          u.section_id !== null
            ? sectionNameById.get(u.section_id) ?? null
            : null,
        active: u.active === 1,
        circonscriptions: Array.from(circsByUser.get(u.id) ?? []),
        communesCount: communesCountByUser.get(u.id) ?? 0,
        batteryLevel,
        isCharging,
        avgSpeedKmh,
        currentSpeedKmh,
        connectionState,
        wsConnected,
        signalQuality,
        coordinates,
        gpsStatus,
        gpsAccuracyM: gpsMeta?.gpsAccuracyM ?? null,
        gpsUpdatedAt:
          gpsMeta?.gpsUpdatedAt ??
          (coordinates && source === 'device' ? updatedIso : null),
        appVersion: sanitizeAppVersion(tel?.app_version),
        source,
        lastSeenAt: lastSeenIso,
        updatedAt: updatedIso,
        history,
      };
      units.push(unit);

      if (u.active === 1) {
        this.unitCache.set(u.id, unit);
        this.userMetaCache.set(u.id, {
          userId: u.id,
          username: u.username,
          fullName: u.full_name,
          phone: u.phone,
          sectionId: u.section_id,
          sectionName: unit.sectionName,
          active: true,
          circonscriptions: unit.circonscriptions,
          communesCount: unit.communesCount,
          cachedAtMs: nowMs,
        });
      } else {
        this.unitCache.delete(u.id);
        this.userMetaCache.delete(u.id);
      }
    }

    if (sectionFilterId === null) {
      const validIds = new Set(userRows.map((u) => u.id));
      for (const cachedId of this.unitCache.keys()) {
        if (!validIds.has(cachedId)) {
          this.unitCache.delete(cachedId);
          this.userMetaCache.delete(cachedId);
        }
      }
    }

    return {
      generatedAt: new Date().toISOString(),
      units,
      summary: computeSummary(units),
    };
  }
}
