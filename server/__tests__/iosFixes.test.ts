import { describe, expect, it, vi } from 'vitest';
import {
  clearGpsWatch,
  formatGeolocationError,
  isInsecureWindowContext,
  requestPositionWithFallback,
  resolvePermissionQueryAction,
} from '../../src/hooks/useScooterTelemetryReporter';
import { runMigrations } from '../db';
import { createMemoryDatabase } from '../memoryDb';
import { MIGRATIONS } from '../migrations/001_initial';
import {
  computeSummary,
  normalizeBatteryLevel,
  type ScooterTelemetryUnit,
  TelemetryHub,
} from '../telemetry';

function makePos(lat: number, lng: number): GeolocationPosition {
  return {
    coords: {
      latitude: lat,
      longitude: lng,
      accuracy: 12,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON() {
        return this;
      },
    },
    timestamp: Date.now(),
    toJSON() {
      return this;
    },
  };
}

function makeGeoErr(code: number): GeolocationPositionError {
  return {
    code,
    message: `geo error ${code}`,
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  };
}

function makeUnit(
  userId: number,
  batteryLevel: number | null
): ScooterTelemetryUnit {
  return {
    userId,
    username: `sc_${userId}`,
    fullName: `Scooter ${userId}`,
    phone: null,
    sectionId: 1,
    sectionName: 'Centre',
    active: true,
    circonscriptions: ['sidi_mhamed'],
    communesCount: 1,
    batteryLevel,
    isCharging: false,
    avgSpeedKmh: 15,
    currentSpeedKmh: 10,
    connectionState: 'online',
    wsConnected: true,
    signalQuality: 'good',
    coordinates: { lat: 36.75, lng: 3.05 },
    gpsStatus: 'granted',
    gpsAccuracyM: 10,
    gpsUpdatedAt: new Date().toISOString(),
    appVersion: null,
    source: 'device',
    lastSeenAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    history: [],
  };
}

describe('BUG 1: iOS Geolocation handling', () => {
  it('never auto-requests GPS on iOS unless permissions.query is granted, and still requests on non-iOS even when denied', () => {
    expect(resolvePermissionQueryAction('denied', true)).toBe('idle');
    expect(resolvePermissionQueryAction('prompt', true)).toBe('idle');
    expect(resolvePermissionQueryAction('unknown', true)).toBe('idle');
    expect(resolvePermissionQueryAction('granted', true)).toBe('request');

    // Non-iOS must not block on permissions.query === 'denied' (only code 1 confirms refusal)
    expect(resolvePermissionQueryAction('denied', false)).toBe('request');
    expect(resolvePermissionQueryAction('prompt', false)).toBe('request');
    expect(resolvePermissionQueryAction('granted', false)).toBe('request');
  });

  it('clears active watch and resets watchIdRef to null on denial (code 1), then succeeds when re-authorized', () => {
    const clearWatch = vi.fn();
    const watchIdRef = { current: 42 as number | null };

    const deniedGeo = {
      getCurrentPosition: vi.fn((_ok, err) => err(makeGeoErr(1))),
    };

    const firstErrors: GeolocationPositionError[] = [];
    requestPositionWithFallback(deniedGeo, {
      onSuccess: () => {
        throw new Error('should not succeed on denial');
      },
      onError: (err) => {
        if (err.code === 1) {
          clearGpsWatch(watchIdRef, { clearWatch });
        }
        firstErrors.push(err);
      },
    });

    expect(firstErrors).toHaveLength(1);
    expect(firstErrors[0].code).toBe(1);
    expect(deniedGeo.getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(clearWatch).toHaveBeenCalledWith(42);
    expect(watchIdRef.current).toBeNull();

    // User subsequently grants permission in iOS Settings and retries
    const allowedGeo = {
      getCurrentPosition: vi.fn((ok) => ok(makePos(36.7681, 3.0532))),
    };
    let resolved: { pos: GeolocationPosition; highAcc: boolean } | null = null;
    requestPositionWithFallback(allowedGeo, {
      onSuccess: (pos, usedHighAccuracy) => {
        resolved = { pos, highAcc: usedHighAccuracy };
      },
      onError: () => {
        throw new Error('should not error after grant');
      },
    });

    expect(resolved).not.toBeNull();
    expect(resolved!.pos.coords.latitude).toBeCloseTo(36.7681, 4);
    expect(resolved!.highAcc).toBe(true);
  });

  it('retries with enableHighAccuracy: false on timeout (code 3) and unavailable (code 2) without marking denied or bloqué', () => {
    for (const errorCode of [2, 3]) {
      const optionsSeen: (PositionOptions | undefined)[] = [];
      let callCount = 0;
      const geo = {
        getCurrentPosition: vi.fn(
          (
            ok: PositionCallback,
            err: PositionErrorCallback,
            opts?: PositionOptions
          ) => {
            optionsSeen.push(opts);
            callCount++;
            if (callCount === 1) {
              err(makeGeoErr(errorCode));
              return;
            }
            ok(makePos(36.75, 3.06));
          }
        ),
      };

      let succeededWithFallback = false;
      requestPositionWithFallback(geo, {
        onSuccess: (_pos, usedHighAccuracy) => {
          succeededWithFallback = !usedHighAccuracy;
        },
        onError: () => {
          throw new Error(`fallback should have succeeded for code ${errorCode}`);
        },
      });

      expect(callCount).toBe(2);
      expect(optionsSeen[0]?.enableHighAccuracy).toBe(true);
      expect(optionsSeen[1]?.enableHighAccuracy).toBe(false);
      expect(succeededWithFallback).toBe(true);

      const formatted = formatGeolocationError(makeGeoErr(errorCode));
      expect(formatted.status).not.toBe('denied');
      expect(formatted.message.toLowerCase()).not.toContain('bloqué');
    }
  });

  it('keeps status prompt (not denied) when both high and low accuracy attempts time out', () => {
    const geo = {
      getCurrentPosition: vi.fn((_ok, err) => err(makeGeoErr(3))),
    };
    let sawFallback = false;
    let code = 0;
    requestPositionWithFallback(geo, {
      onSuccess: () => {
        throw new Error('should not succeed');
      },
      onError: (err, usedFallback) => {
        code = err.code;
        sawFallback = usedFallback;
      },
    });
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(sawFallback).toBe(true);
    expect(code).toBe(3);
    expect(formatGeolocationError(makeGeoErr(code)).status).toBe('prompt');
  });

  it('detects insecure window context accurately', () => {
    const prevWindow = globalThis.window;
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { isSecureContext: false },
    });
    try {
      expect(isInsecureWindowContext()).toBe(true);
    } finally {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: prevWindow,
      });
    }
  });
});

describe('BUG 2: nullable battery_level and alert suppression', () => {
  it('normalizes missing/null battery values to null instead of 0 or 100', () => {
    expect(normalizeBatteryLevel(null)).toBeNull();
    expect(normalizeBatteryLevel(undefined)).toBeNull();
    expect(normalizeBatteryLevel('')).toBeNull();
    expect(normalizeBatteryLevel(Number.NaN)).toBeNull();
    expect(normalizeBatteryLevel(0)).toBe(0);
    expect(normalizeBatteryLevel(47.6)).toBe(48);
    expect(normalizeBatteryLevel(140)).toBe(100);
  });

  it('excludes null battery levels from computeSummary average and lowBatteryCount', () => {
    const allNull = computeSummary([makeUnit(1, null), makeUnit(2, null)]);
    expect(allNull.avgBatteryLevel).toBeNull();
    expect(allNull.lowBatteryCount).toBe(0);

    const mixed = computeSummary([
      makeUnit(1, null),
      makeUnit(2, 80),
      makeUnit(3, 20),
    ]);
    expect(mixed.avgBatteryLevel).toBe(50);
    expect(mixed.lowBatteryCount).toBe(1);
  });

  it('migration 010 clears legacy scooter_telemetry battery_level values to NULL', async () => {
    const db = createMemoryDatabase();
    // Apply migrations 1..9 first
    await db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);
    for (const m of MIGRATIONS.filter((m) => m.version < 10)) {
      await m.up(db);
      await db.run('INSERT INTO schema_migrations (version, name) VALUES ($1, $2)', [
        m.version,
        m.name,
      ]);
    }
    await db.run(
      `INSERT INTO scooter_telemetry (user_id, battery_level, is_charging, avg_speed_kmh, current_speed_kmh, connection_state, signal_quality, source)
       VALUES ($1, $2, false, 0, 0, 'online', 'good', 'device')`,
      [1, 0]
    );

    await runMigrations(db);

    const row = await db.get<{ battery_level: number | null }>(
      'SELECT battery_level FROM scooter_telemetry WHERE user_id = $1',
      [1]
    );
    expect(row?.battery_level).toBeNull();
  });

  it('keeps batteryLevel null through getFleetSnapshot cache and recordHeartbeat with NO critical battery alert', async () => {
    const db = createMemoryDatabase();
    await runMigrations(db);

    const insertedUser = await db.get<{ id: number }>(
      `INSERT INTO users (username, full_name, role, section_id, password_hash, must_change_password, active)
       VALUES ('ios_scooter', 'Scooter iPhone', 'scooter', NULL, 'hash', 0, 1)
       RETURNING id`
    );
    const scooterId = insertedUser!.id;

    const hub = new TelemetryHub(db);

    // 1. Cold fleet snapshot must represent missing telemetry battery as null (NOT 0)
    const initialSnapshot = await hub.getFleetSnapshot();
    const initialUnit = initialSnapshot.units.find((u) => u.userId === scooterId);
    expect(initialUnit?.batteryLevel).toBeNull();
    expect(initialSnapshot.summary.avgBatteryLevel).toBeNull();
    expect(initialSnapshot.summary.lowBatteryCount).toBe(0);

    // 2. Heartbeat omitting batteryLevel after snapshot cache must stay null and emit NO alert
    const afterOmitted = await hub.recordHeartbeat(scooterId, {
      connectionState: 'online',
      currentSpeedKmh: 18,
      lat: 36.7538,
      lng: 3.0588,
      source: 'device',
    });
    expect(afterOmitted?.batteryLevel).toBeNull();

    // 3. Explicit null batteryLevel (iOS without navigator.getBattery) must stay null and emit NO alert
    const afterNull = await hub.recordHeartbeat(scooterId, {
      batteryLevel: null,
      isCharging: null,
      connectionState: 'online',
      currentSpeedKmh: 22,
      source: 'device',
    });
    expect(afterNull?.batteryLevel).toBeNull();

    const alertsAfterNull = await db.all<{ kind: string; body: string }>(
      "SELECT kind, body FROM notifications WHERE kind = 'telemetry_low_battery'"
    );
    expect(alertsAfterNull).toHaveLength(0);

    // 4. Real low battery (15%, not charging) MUST emit an alert
    await hub.recordHeartbeat(scooterId, {
      batteryLevel: 15,
      isCharging: false,
      connectionState: 'online',
      source: 'device',
    });
    const alertsAfterRealLow = await db.all<{ kind: string; body: string }>(
      "SELECT kind, body FROM notifications WHERE kind = 'telemetry_low_battery'"
    );
    expect(alertsAfterRealLow).toHaveLength(1);
    expect(alertsAfterRealLow[0].body).toContain('15%');
  });
});
