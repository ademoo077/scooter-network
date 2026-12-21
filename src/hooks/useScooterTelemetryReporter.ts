import { useCallback, useEffect, useRef, useState } from 'react';
import {
  TelemetryConnectionState,
  TelemetryGpsStatus,
  TelemetrySignalQuality,
} from '../types/anomaly';
import { api } from '../utils/api';
import { getDevicePlatform } from '../utils/platform';

interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}

interface NavigatorWithCapabilities extends Navigator {
  getBattery?: () => Promise<BatteryManagerLike>;
  connection?: {
    effectiveType?: string;
    downlink?: number;
  };
}

export interface LocalScooterDeviceTelemetry {
  batteryLevel: number | null;
  isCharging: boolean | null;
  currentSpeedKmh: number;
  signalQuality: TelemetrySignalQuality;
  lat: number | null;
  lng: number | null;
  accuracyMeters: number | null;
  lastGpsAt: string | null;
  gpsStatus: TelemetryGpsStatus;
  gpsError: string | null;
  gpsRequesting: boolean;
  isInsecureContext: boolean;
  requestGpsNow: () => Promise<{ lat: number; lng: number } | null>;
  getLastGpsError: () => string | null;
}

export function isInsecureWindowContext(): boolean {
  return typeof window !== 'undefined' && window.isSecureContext === false;
}

/**
 * Decides whether to automatically request GPS on mount after permissions.query.
 * - Never trust `denied` from permissions.query: only GeolocationPositionError code 1 confirms refusal.
 * - On iOS, only auto-request if state is explicitly `granted`; otherwise wait for user click.
 */
export function resolvePermissionQueryAction(
  state: PermissionState | 'unknown',
  isIOS: boolean
): 'request' | 'idle' {
  if (state === 'granted') return 'request';
  if (isIOS) return 'idle';
  return 'request';
}

export function clearGpsWatch(
  watchIdRef: { current: number | null },
  geolocation?: Pick<Geolocation, 'clearWatch'> | null
): void {
  if (watchIdRef.current !== null && geolocation) {
    try {
      geolocation.clearWatch(watchIdRef.current);
    } catch {
      // ignore clearWatch errors on unsupported/stale handles
    }
  }
  watchIdRef.current = null;
}

export function formatGeolocationError(err: Pick<GeolocationPositionError, 'code'>): {
  status: TelemetryGpsStatus;
  message: string;
} {
  if (err.code === 1) {
    return {
      status: 'denied',
      message:
        'Permission GPS refusée par le navigateur. Autorisez la localisation dans les paramètres du site pour le suivi en direct.',
    };
  }
  if (err.code === 2) {
    return {
      status: 'prompt',
      message:
        'Signal GPS temporairement indisponible. Vérifiez que la localisation de l’appareil est activée.',
    };
  }
  return {
    status: 'prompt',
    message:
      'Délai de localisation dépassé. Appuyez sur « Activer ma position GPS » pour relancer.',
  };
}

export function requestPositionWithFallback(
  geolocation: Pick<Geolocation, 'getCurrentPosition'>,
  callbacks: {
    onSuccess: (pos: GeolocationPosition, usedHighAccuracy: boolean) => void;
    onError: (err: GeolocationPositionError, usedFallback: boolean) => void;
  }
): void {
  geolocation.getCurrentPosition(
    (pos) => callbacks.onSuccess(pos, true),
    (err) => {
      if (err.code === 2 || err.code === 3) {
        geolocation.getCurrentPosition(
          (fallbackPos) => callbacks.onSuccess(fallbackPos, false),
          (fallbackErr) => callbacks.onError(fallbackErr, true),
          { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 }
        );
        return;
      }
      callbacks.onError(err, false);
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 }
  );
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const aLat1 = (lat1 * Math.PI) / 180;
  const aLat2 = (lat2 * Math.PI) / 180;
  const sin1 = Math.sin(dLat / 2);
  const sin2 = Math.sin(dLng / 2);
  const h = sin1 * sin1 + Math.cos(aLat1) * Math.cos(aLat2) * sin2 * sin2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function detectSignalQuality(): TelemetrySignalQuality {
  if (typeof navigator === 'undefined' || !navigator.onLine) return 'none';
  const nav = navigator as NavigatorWithCapabilities;
  const eff = nav.connection?.effectiveType;
  if (eff === '4g') return 'good';
  if (eff === '3g') return 'fair';
  if (eff === '2g' || eff === 'slow-2g') return 'poor';
  return 'good';
}

export function useScooterTelemetryReporter(
  enabled: boolean,
  intervalSec = 25
): LocalScooterDeviceTelemetry {
  const wsRef = useRef<WebSocket | null>(null);
  const clampedIntervalMs =
    Math.max(10, Math.min(120, Math.round(intervalSec || 25))) * 1000;

  const isInsecureContext = isInsecureWindowContext();
  const initialGpsStatus: TelemetryGpsStatus = isInsecureContext
    ? 'unavailable'
    : typeof navigator !== 'undefined' && 'geolocation' in navigator
      ? 'prompt'
      : 'unavailable';
  const initialGpsError = isInsecureContext
    ? 'HTTPS requis pour activer la géolocalisation.'
    : null;

  const [deviceSnapshot, setDeviceSnapshot] = useState<
    Omit<LocalScooterDeviceTelemetry, 'requestGpsNow' | 'getLastGpsError'>
  >({
    batteryLevel: null,
    isCharging: null,
    currentSpeedKmh: 0,
    signalQuality: detectSignalQuality(),
    lat: null,
    lng: null,
    accuracyMeters: null,
    lastGpsAt: null,
    gpsStatus: initialGpsStatus,
    gpsError: initialGpsError,
    gpsRequesting: false,
    isInsecureContext,
  });

  const stateRef = useRef<{
    batteryLevel: number | null;
    isCharging: boolean | null;
    currentSpeedKmh: number;
    speedSamples: number[];
    lat: number | null;
    lng: number | null;
    accuracyMeters: number | null;
    lastGpsAt: string | null;
    gpsStatus: TelemetryGpsStatus;
    gpsError: string | null;
    gpsRequesting: boolean;
    isInsecureContext: boolean;
    lastFix: { lat: number; lng: number; ts: number } | null;
    lastSentAt: number;
  }>({
    batteryLevel: null,
    isCharging: null,
    currentSpeedKmh: 0,
    speedSamples: [],
    lat: null,
    lng: null,
    accuracyMeters: null,
    lastGpsAt: null,
    gpsStatus: initialGpsStatus,
    gpsError: initialGpsError,
    gpsRequesting: false,
    isInsecureContext,
    lastFix: null,
    lastSentAt: 0,
  });

  const watchIdRef = useRef<number | null>(null);
  const sendHeartbeatRef = useRef<(force?: boolean) => void>(() => {});
  const syncLocalStateRef = useRef<() => void>(() => {});

  const stopWatch = useCallback(() => {
    clearGpsWatch(
      watchIdRef,
      typeof navigator !== 'undefined' && 'geolocation' in navigator
        ? navigator.geolocation
        : null
    );
  }, []);

  const ingestPosition = useCallback((pos: GeolocationPosition, forcePush = false) => {
    const { latitude, longitude, speed, accuracy } = pos.coords;
    const nowTs = pos.timestamp || Date.now();
    let speedKmh = 0;
    if (typeof speed === 'number' && Number.isFinite(speed) && speed >= 0) {
      speedKmh = speed * 3.6;
    } else if (stateRef.current.lastFix) {
      const dtSec = (nowTs - stateRef.current.lastFix.ts) / 1000;
      if (dtSec >= 1 && dtSec <= 120) {
        const distMeters = haversineMeters(
          stateRef.current.lastFix.lat,
          stateRef.current.lastFix.lng,
          latitude,
          longitude
        );
        const candidate = (distMeters / dtSec) * 3.6;
        if (candidate <= 130) speedKmh = candidate;
      }
    }

    const hadCoordsBefore =
      stateRef.current.lat !== null && stateRef.current.lng !== null;
    const movedMeters = stateRef.current.lastFix
      ? haversineMeters(
          stateRef.current.lastFix.lat,
          stateRef.current.lastFix.lng,
          latitude,
          longitude
        )
      : 0;

    stateRef.current.lastFix = { lat: latitude, lng: longitude, ts: nowTs };
    stateRef.current.lat = latitude;
    stateRef.current.lng = longitude;
    stateRef.current.accuracyMeters =
      typeof accuracy === 'number' && Number.isFinite(accuracy)
        ? Math.round(accuracy)
        : null;
    stateRef.current.lastGpsAt = new Date(nowTs).toISOString();
    stateRef.current.gpsStatus = 'granted';
    stateRef.current.gpsError = null;
    stateRef.current.gpsRequesting = false;
    stateRef.current.currentSpeedKmh = Math.min(130, Math.max(0, speedKmh));
    stateRef.current.speedSamples = [
      ...stateRef.current.speedSamples,
      stateRef.current.currentSpeedKmh,
    ].slice(-24);

    syncLocalStateRef.current();
    sendHeartbeatRef.current(forcePush || !hadCoordsBefore || movedMeters >= 15);
  }, []);

  const startWatchIfNeeded = useCallback(
    (enableHighAccuracy = true) => {
      if (isInsecureWindowContext()) return;
      if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;
      if (watchIdRef.current !== null) return;
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => ingestPosition(pos, false),
        (err) => {
          if (err.code === 1) {
            stopWatch();
            const formatted = formatGeolocationError(err);
            stateRef.current.gpsStatus = formatted.status;
            stateRef.current.gpsError = formatted.message;
            stateRef.current.gpsRequesting = false;
            syncLocalStateRef.current();
            sendHeartbeatRef.current(false);
            return;
          }
          if ((err.code === 2 || err.code === 3) && enableHighAccuracy) {
            stopWatch();
            startWatchIfNeeded(false);
            return;
          }
          const formatted = formatGeolocationError(err);
          stateRef.current.gpsStatus =
            stateRef.current.lat !== null ? 'granted' : formatted.status;
          stateRef.current.gpsError = formatted.message;
          stateRef.current.gpsRequesting = false;
          syncLocalStateRef.current();
          sendHeartbeatRef.current(false);
        },
        {
          enableHighAccuracy,
          maximumAge: enableHighAccuracy ? 5000 : 60000,
          timeout: enableHighAccuracy ? 15000 : 20000,
        }
      );
    },
    [ingestPosition, stopWatch]
  );

  const requestGpsNow = useCallback((): Promise<{
    lat: number;
    lng: number;
  } | null> => {
    if (isInsecureWindowContext()) {
      stopWatch();
      stateRef.current.isInsecureContext = true;
      stateRef.current.gpsStatus = 'unavailable';
      stateRef.current.gpsError = 'HTTPS requis pour activer la géolocalisation.';
      stateRef.current.gpsRequesting = false;
      syncLocalStateRef.current();
      return Promise.resolve(null);
    }

    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      stateRef.current.gpsStatus = 'unavailable';
      stateRef.current.gpsError =
        'Géolocalisation indisponible sur cet appareil.';
      syncLocalStateRef.current();
      return Promise.resolve(null);
    }

    stateRef.current.gpsRequesting = true;
    stateRef.current.gpsError = null;
    syncLocalStateRef.current();

    return new Promise((resolve) => {
      requestPositionWithFallback(navigator.geolocation, {
        onSuccess: (pos, usedHighAccuracy) => {
          ingestPosition(pos, true);
          startWatchIfNeeded(usedHighAccuracy);
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          });
        },
        onError: (err) => {
          if (err.code === 1) {
            stopWatch();
          }
          const formatted = formatGeolocationError(err);
          stateRef.current.gpsStatus =
            err.code === 1
              ? 'denied'
              : stateRef.current.lat !== null
                ? 'granted'
                : 'prompt';
          stateRef.current.gpsError = formatted.message;
          stateRef.current.gpsRequesting = false;
          syncLocalStateRef.current();
          sendHeartbeatRef.current(true);
          resolve(null);
        },
      });
    });
  }, [ingestPosition, startWatchIfNeeded, stopWatch]);

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let keepaliveTimer: number | null = null;
    let backoffMs = 2000;
    let batteryObj: BatteryManagerLike | null = null;
    let permissionStatus: PermissionStatus | null = null;

    const syncLocalState = () => {
      if (cancelled) return;
      const s = stateRef.current;
      setDeviceSnapshot({
        batteryLevel: s.batteryLevel,
        isCharging: s.isCharging,
        currentSpeedKmh: Math.round(s.currentSpeedKmh * 10) / 10,
        signalQuality: detectSignalQuality(),
        lat: s.lat,
        lng: s.lng,
        accuracyMeters: s.accuracyMeters,
        lastGpsAt: s.lastGpsAt,
        gpsStatus: s.gpsStatus,
        gpsError: s.gpsError,
        gpsRequesting: s.gpsRequesting,
        isInsecureContext: s.isInsecureContext,
      });
    };
    syncLocalStateRef.current = syncLocalState;

    const buildPayload = () => {
      const s = stateRef.current;
      const avgSpeedKmh =
        s.speedSamples.length > 0
          ? Math.round(
              (s.speedSamples.reduce((a, b) => a + b, 0) / s.speedSamples.length) *
                10
            ) / 10
          : 0;
      const connectionState: TelemetryConnectionState = s.isCharging
        ? 'charging'
        : document.visibilityState === 'hidden'
          ? 'idle'
          : 'online';
      return {
        batteryLevel: s.batteryLevel,
        isCharging: s.isCharging,
        currentSpeedKmh: Math.round(s.currentSpeedKmh * 10) / 10,
        avgSpeedKmh,
        connectionState,
        signalQuality: detectSignalQuality(),
        lat: s.lat,
        lng: s.lng,
        gpsStatus: s.gpsStatus,
        gpsAccuracyM: s.accuracyMeters,
      };
    };

    const sendHeartbeat = (force = false) => {
      if (cancelled) return;
      const now = Date.now();
      if (!force && now - stateRef.current.lastSentAt < 2500) return;
      stateRef.current.lastSentAt = now;

      const payload = buildPayload();
      const ws = wsRef.current;
      if (ws && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: 'telemetry:heartbeat', payload }));
          return;
        } catch {
          // fallback to HTTP below
        }
      }
      if (ws && ws.readyState === WebSocket.CONNECTING) {
        return;
      }
      if (navigator.onLine) {
        void api.sendTelemetryHeartbeat(payload).catch(() => {
          // Ignore transient offline errors
        });
      }
    };
    sendHeartbeatRef.current = sendHeartbeat;

    const connectWs = () => {
      if (cancelled) return;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${wsProto}//${window.location.host}/api/telemetry/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        backoffMs = 2000;
        sendHeartbeat(true);
        window.dispatchEvent(new CustomEvent('wilaya:ws-reconnected'));
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            payload?: unknown;
          };
          if (msg.type === 'telemetry:ping_request') {
            if (stateRef.current.lat === null) {
              void requestGpsNow();
            } else {
              sendHeartbeat(true);
            }
          } else if (
            msg.type === 'fleet:broadcast' ||
            msg.type === 'fleet:broadcast_updated'
          ) {
            window.dispatchEvent(
              new CustomEvent('wilaya:fleet-broadcast', { detail: msg })
            );
          } else if (msg.type === 'notification:new' && msg.payload) {
            window.dispatchEvent(
              new CustomEvent('wilaya:notification-new', { detail: msg.payload })
            );
          } else if (msg.type === 'notifications:sync' && msg.payload) {
            window.dispatchEvent(
              new CustomEvent('wilaya:notification-sync', { detail: msg.payload })
            );
          } else if (msg.type === 'anomaly:changed' && msg.payload) {
            window.dispatchEvent(
              new CustomEvent('wilaya:anomaly-changed', { detail: msg.payload })
            );
          }
        } catch {
          // ignore malformed messages
        }
      });

      ws.addEventListener('close', () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (cancelled) return;
        const jitterMs = Math.round(Math.random() * 1500);
        reconnectTimer = window.setTimeout(() => {
          backoffMs = Math.min(15000, Math.round(backoffMs * 1.7));
          connectWs();
        }, backoffMs + jitterMs);
      });

      ws.addEventListener('error', () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    };

    // Real device Battery Status API
    const nav = navigator as NavigatorWithCapabilities;
    const onBatteryChange = () => {
      if (!batteryObj) return;
      stateRef.current.batteryLevel = Math.round(batteryObj.level * 100);
      stateRef.current.isCharging = batteryObj.charging;
      syncLocalState();
      sendHeartbeat(false);
    };

    if (typeof nav.getBattery === 'function') {
      void nav
        .getBattery()
        .then((bat) => {
          if (cancelled) return;
          batteryObj = bat;
          stateRef.current.batteryLevel = Math.round(bat.level * 100);
          stateRef.current.isCharging = bat.charging;
          bat.addEventListener('levelchange', onBatteryChange);
          bat.addEventListener('chargingchange', onBatteryChange);
          syncLocalState();
          sendHeartbeat(true);
        })
        .catch(() => {
          // Browser restricted Battery API
        });
    }

    // Monitor Geolocation permission state cleanly across iOS Safari, iOS PWA, and Android.
    // Never mark gpsStatus as 'denied' from permissions.query: only error code 1 from the
    // Geolocation API confirms refusal. On iOS, do not auto-prompt on mount unless 'granted'.
    const { isIOS } = getDevicePlatform();
    const onPermissionChange = () => {
      if (!permissionStatus || cancelled || isInsecureWindowContext()) return;
      const st = permissionStatus.state;
      if (st === 'granted') {
        stateRef.current.gpsStatus = 'granted';
        stateRef.current.gpsError = null;
        syncLocalState();
        void requestGpsNow();
      } else if (st === 'prompt') {
        stateRef.current.gpsStatus = stateRef.current.lat !== null ? 'granted' : 'prompt';
        syncLocalState();
      }
      // Intentionally ignore st === 'denied' here: only a real Geolocation error code 1 confirms refusal.
    };

    if (isInsecureWindowContext()) {
      stateRef.current.isInsecureContext = true;
      stateRef.current.gpsStatus = 'unavailable';
      stateRef.current.gpsError = 'HTTPS requis pour activer la géolocalisation.';
      syncLocalState();
    } else if ('geolocation' in navigator) {
      if (navigator.permissions && typeof navigator.permissions.query === 'function') {
        void navigator.permissions
          .query({ name: 'geolocation' })
          .then((status) => {
            if (cancelled) return;
            permissionStatus = status;
            const action = resolvePermissionQueryAction(status.state, isIOS);
            if (status.state === 'granted') {
              stateRef.current.gpsStatus = 'granted';
              stateRef.current.gpsError = null;
              syncLocalState();
              void requestGpsNow();
            } else {
              stateRef.current.gpsStatus = 'prompt';
              stateRef.current.gpsError = null;
              syncLocalState();
              if (action === 'request') {
                void requestGpsNow();
              }
            }
            if (typeof status.addEventListener === 'function') {
              status.addEventListener('change', onPermissionChange);
            }
          })
          .catch(() => {
            if (!isIOS) {
              void requestGpsNow();
            }
          });
      } else if (!isIOS) {
        void requestGpsNow();
      }
    } else {
      stateRef.current.gpsStatus = 'unavailable';
      stateRef.current.gpsError =
        'Géolocalisation indisponible sur cet appareil.';
      syncLocalState();
    }

    const onVisibilityOrOnline = (event?: Event) => {
      if (cancelled) return;
      const isVisible = document.visibilityState === 'visible';
      const isForegroundEvent =
        event?.type === 'visibilitychange' || event?.type === 'pageshow';
      const ws = wsRef.current;
      if (
        navigator.onLine &&
        isVisible &&
        (!ws ||
          ws.readyState === WebSocket.CLOSED ||
          ws.readyState === WebSocket.CLOSING)
      ) {
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        backoffMs = 2000;
        connectWs();
      }
      if (
        isForegroundEvent &&
        isVisible &&
        stateRef.current.gpsStatus === 'denied' &&
        !stateRef.current.gpsRequesting &&
        !isInsecureWindowContext()
      ) {
        void requestGpsNow();
      }
      syncLocalState();
      sendHeartbeat(true);
    };
    document.addEventListener('visibilitychange', onVisibilityOrOnline);
    window.addEventListener('pageshow', onVisibilityOrOnline);
    window.addEventListener('online', onVisibilityOrOnline);
    window.addEventListener('offline', syncLocalState);

    connectWs();
    keepaliveTimer = window.setInterval(() => {
      sendHeartbeat(true);
    }, clampedIntervalMs);

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (keepaliveTimer !== null) window.clearInterval(keepaliveTimer);
      stopWatch();
      if (permissionStatus && typeof permissionStatus.removeEventListener === 'function') {
        permissionStatus.removeEventListener('change', onPermissionChange);
      }
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', onBatteryChange);
        batteryObj.removeEventListener('chargingchange', onBatteryChange);
      }
      document.removeEventListener('visibilitychange', onVisibilityOrOnline);
      window.removeEventListener('pageshow', onVisibilityOrOnline);
      window.removeEventListener('online', onVisibilityOrOnline);
      window.removeEventListener('offline', syncLocalState);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [enabled, clampedIntervalMs, requestGpsNow, startWatchIfNeeded, stopWatch]);

  const getLastGpsError = useCallback(() => stateRef.current.gpsError, []);

  return {
    ...deviceSnapshot,
    requestGpsNow,
    getLastGpsError,
  };
}
