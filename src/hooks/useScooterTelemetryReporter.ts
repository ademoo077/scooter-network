import { useEffect, useRef } from 'react';
import {
  TelemetryConnectionState,
  TelemetrySignalQuality,
} from '../types/anomaly';
import { api } from '../utils/api';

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
  if (!navigator.onLine) return 'none';
  const nav = navigator as NavigatorWithCapabilities;
  const eff = nav.connection?.effectiveType;
  if (eff === '4g') return 'good';
  if (eff === '3g') return 'fair';
  if (eff === '2g' || eff === 'slow-2g') return 'poor';
  return 'good';
}

export function useScooterTelemetryReporter(enabled: boolean): void {
  const wsRef = useRef<WebSocket | null>(null);
  const stateRef = useRef<{
    batteryLevel: number | null;
    isCharging: boolean | null;
    currentSpeedKmh: number;
    speedSamples: number[];
    lat: number | null;
    lng: number | null;
    lastFix: { lat: number; lng: number; ts: number } | null;
    lastSentAt: number;
  }>({
    batteryLevel: null,
    isCharging: null,
    currentSpeedKmh: 0,
    speedSamples: [],
    lat: null,
    lng: null,
    lastFix: null,
    lastSentAt: 0,
  });

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let keepaliveTimer: number | null = null;
    let backoffMs = 2000;
    let watchId: number | null = null;
    let batteryObj: BatteryManagerLike | null = null;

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
      };
    };

    const sendHeartbeat = (force = false) => {
      if (cancelled) return;
      const now = Date.now();
      if (!force && now - stateRef.current.lastSentAt < 3000) return;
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
      if (navigator.onLine) {
        void api.sendTelemetryHeartbeat(payload).catch(() => {
          // Ignore transient offline errors
        });
      }
    };

    const connectWs = () => {
      if (cancelled) return;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${wsProto}//${window.location.host}/api/telemetry/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        backoffMs = 2000;
        sendHeartbeat(true);
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as { type?: string };
          if (msg.type === 'telemetry:ping_request') {
            sendHeartbeat(true);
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
        reconnectTimer = window.setTimeout(() => {
          backoffMs = Math.min(15000, Math.round(backoffMs * 1.7));
          connectWs();
        }, backoffMs);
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
          sendHeartbeat(true);
        })
        .catch(() => {
          // Browser restricted Battery API
        });
    }

    // Real device Geolocation speed & coordinates
    if ('geolocation' in navigator) {
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude, longitude, speed } = pos.coords;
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
          stateRef.current.lastFix = { lat: latitude, lng: longitude, ts: nowTs };
          stateRef.current.lat = latitude;
          stateRef.current.lng = longitude;
          stateRef.current.currentSpeedKmh = Math.min(130, Math.max(0, speedKmh));
          stateRef.current.speedSamples = [
            ...stateRef.current.speedSamples,
            stateRef.current.currentSpeedKmh,
          ].slice(-24);
          sendHeartbeat(false);
        },
        () => {
          // Permission denied or unavailable; keep connection telemetry active
        },
        { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
      );
    }

    const onVisibilityOrOnline = () => {
      sendHeartbeat(true);
    };
    document.addEventListener('visibilitychange', onVisibilityOrOnline);
    window.addEventListener('online', onVisibilityOrOnline);

    connectWs();
    keepaliveTimer = window.setInterval(() => {
      sendHeartbeat(true);
    }, 25000);

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (keepaliveTimer !== null) window.clearInterval(keepaliveTimer);
      if (watchId !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchId);
      }
      if (batteryObj) {
        batteryObj.removeEventListener('levelchange', onBatteryChange);
        batteryObj.removeEventListener('chargingchange', onBatteryChange);
      }
      document.removeEventListener('visibilitychange', onVisibilityOrOnline);
      window.removeEventListener('online', onVisibilityOrOnline);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [enabled]);
}
