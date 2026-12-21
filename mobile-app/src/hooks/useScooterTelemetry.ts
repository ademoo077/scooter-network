import * as Battery from 'expo-battery';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import * as Network from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { haversineMeters } from '../constants/referentiel';
import {
  isBackgroundLocationActive,
  startBackgroundLocationUpdates,
  stopBackgroundLocationUpdates,
} from '../services/backgroundLocation';
import {
  AppSettings,
  FleetBroadcastRecord,
  NotificationRecord,
  TelemetryConnectionState,
  TelemetryGpsStatus,
  TelemetrySignalQuality,
} from '../types/anomaly';
import { buildTelemetryWsUrl, mobileApi } from '../utils/api';

type RnWebSocketCtor = new (
  url: string,
  protocols?: string | string[],
  options?: { headers?: Record<string, string> }
) => WebSocket;

export interface TelemetryHookCallbacks {
  onBroadcastNew?: (broadcast: FleetBroadcastRecord) => void;
  onBroadcastUpdated?: () => void;
  onSettingsUpdated?: (settings: AppSettings) => void;
  onNotificationNew?: (
    notification: NotificationRecord,
    unreadCount?: number
  ) => void;
  onNotificationsSync?: (unreadCount: number) => void;
  onAnomalyChanged?: () => void;
}

export interface ScooterTelemetryState {
  isOnline: boolean;
  wsConnected: boolean;
  gpsCoords: { lat: number; lng: number } | null;
  gpsAccuracyM: number | null;
  gpsStatus: TelemetryGpsStatus;
  gpsUpdatedAt: number | null;
  gpsLocating: boolean;
  backgroundTracking: boolean;
  batteryLevel: number | null;
  isCharging: boolean | null;
  currentSpeedKmh: number | null;
  avgSpeedKmh: number | null;
  signalQuality: TelemetrySignalQuality;
  requestGpsNow: () => Promise<{ lat: number; lng: number } | null>;
  toggleBackgroundTracking: () => Promise<boolean>;
}

export function useScooterTelemetry(
  enabled: boolean,
  sessionToken: string | null,
  intervalSec: number,
  callbacks: TelemetryHookCallbacks
): ScooterTelemetryState {
  const [isOnline, setIsOnline] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [gpsAccuracyM, setGpsAccuracyM] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<TelemetryGpsStatus>('unknown');
  const [gpsUpdatedAt, setGpsUpdatedAt] = useState<number | null>(null);
  const [gpsLocating, setGpsLocating] = useState(false);
  const [backgroundTracking, setBackgroundTracking] = useState(false);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [isCharging, setIsCharging] = useState<boolean | null>(null);
  const [currentSpeedKmh, setCurrentSpeedKmh] = useState<number | null>(null);
  const [avgSpeedKmh, setAvgSpeedKmh] = useState<number | null>(null);
  const [signalQuality, setSignalQuality] =
    useState<TelemetrySignalQuality>('good');

  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  const wsRef = useRef<WebSocket | null>(null);
  const lastSampleRef = useRef<{ lat: number; lng: number; ts: number } | null>(
    null
  );
  const speedHistoryRef = useRef<number[]>([]);

  const stateSnapshotRef = useRef({
    isOnline: true,
    batteryLevel: null as number | null,
    isCharging: null as boolean | null,
    currentSpeedKmh: null as number | null,
    avgSpeedKmh: null as number | null,
    gpsCoords: null as { lat: number; lng: number } | null,
    gpsAccuracyM: null as number | null,
    gpsStatus: 'unknown' as TelemetryGpsStatus,
    signalQuality: 'good' as TelemetrySignalQuality,
  });

  stateSnapshotRef.current = {
    isOnline,
    batteryLevel,
    isCharging,
    currentSpeedKmh,
    avgSpeedKmh,
    gpsCoords,
    gpsAccuracyM,
    gpsStatus,
    signalQuality,
  };

  const applyLocationObject = useCallback((loc: Location.LocationObject) => {
    const nextCoords = {
      lat: loc.coords.latitude,
      lng: loc.coords.longitude,
    };
    const now = loc.timestamp || Date.now();
    let speedKmh: number | null =
      typeof loc.coords.speed === 'number' && loc.coords.speed >= 0
        ? Math.round(loc.coords.speed * 3.6 * 10) / 10
        : null;

    if (speedKmh === null && lastSampleRef.current) {
      const dtSec = (now - lastSampleRef.current.ts) / 1000;
      if (dtSec >= 2 && dtSec <= 120) {
        const distM = haversineMeters(lastSampleRef.current, nextCoords);
        if (distM >= 4) {
          const calc = Math.round((distM / dtSec) * 3.6 * 10) / 10;
          if (calc <= 120) speedKmh = calc;
        } else {
          speedKmh = 0;
        }
      }
    }

    lastSampleRef.current = { ...nextCoords, ts: now };
    setGpsCoords(nextCoords);
    setGpsAccuracyM(
      typeof loc.coords.accuracy === 'number'
        ? Math.round(loc.coords.accuracy)
        : null
    );
    setGpsUpdatedAt(now);
    setGpsStatus('granted');

    if (speedKmh !== null) {
      setCurrentSpeedKmh(speedKmh);
      if (speedKmh > 1) {
        const hist = [...speedHistoryRef.current.slice(-19), speedKmh];
        speedHistoryRef.current = hist;
        const avg = hist.reduce((s, v) => s + v, 0) / hist.length;
        setAvgSpeedKmh(Math.round(avg * 10) / 10);
      }
    }
    return nextCoords;
  }, []);

  const pushHeartbeat = useCallback(async () => {
    if (!enabled || !sessionToken) return;
    const snap = stateSnapshotRef.current;
    if (!snap.isOnline) return;

    const connectionState: TelemetryConnectionState = snap.isCharging
      ? 'charging'
      : 'online';

    const payload = {
      batteryLevel: snap.batteryLevel,
      isCharging: snap.isCharging,
      currentSpeedKmh: snap.currentSpeedKmh,
      avgSpeedKmh: snap.avgSpeedKmh,
      connectionState,
      signalQuality: snap.signalQuality,
      lat: snap.gpsCoords?.lat ?? null,
      lng: snap.gpsCoords?.lng ?? null,
      gpsStatus: snap.gpsStatus,
      gpsAccuracyM: snap.gpsAccuracyM,
      appVersion: Constants.expoConfig?.version || '1.0.0',
    };

    const ws = wsRef.current;
    if (ws && ws.readyState === 1) {
      try {
        ws.send(
          JSON.stringify({
            type: 'telemetry:heartbeat',
            payload,
          })
        );
        return;
      } catch {
        // Fallback to HTTP below
      }
    }

    try {
      await mobileApi.sendTelemetryHeartbeat(payload);
    } catch {
      // ignore transient network errors during heartbeat
    }
  }, [enabled, sessionToken]);

  const requestGpsNow = useCallback(async (): Promise<{
    lat: number;
    lng: number;
  } | null> => {
    setGpsLocating(true);
    try {
      const services = await Location.hasServicesEnabledAsync();
      if (!services) {
        setGpsStatus('unavailable');
        return null;
      }
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setGpsStatus('denied');
        return null;
      }
      setGpsStatus('granted');
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
      });
      const coords = applyLocationObject(pos);
      void pushHeartbeat();
      return coords;
    } catch {
      return stateSnapshotRef.current.gpsCoords;
    } finally {
      setGpsLocating(false);
    }
  }, [applyLocationObject, pushHeartbeat]);

  const toggleBackgroundTracking = useCallback(async (): Promise<boolean> => {
    if (backgroundTracking) {
      await stopBackgroundLocationUpdates();
      setBackgroundTracking(false);
      return false;
    }
    const ok = await startBackgroundLocationUpdates(intervalSec);
    setBackgroundTracking(ok);
    return ok;
  }, [backgroundTracking, intervalSec]);

  // Network & Battery listeners
  useEffect(() => {
    let mounted = true;
    const updateNet = (net: Network.NetworkState) => {
      if (!mounted) return;
      const connected = Boolean(
        net.isConnected && net.isInternetReachable !== false
      );
      setIsOnline(connected);
      if (!connected) {
        setSignalQuality('none');
      } else if (net.type === Network.NetworkStateType.WIFI) {
        setSignalQuality('good');
      } else if (net.type === Network.NetworkStateType.CELLULAR) {
        setSignalQuality('good');
      } else {
        setSignalQuality('fair');
      }
    };

    void Network.getNetworkStateAsync().then(updateNet);
    const netSub = Network.addNetworkStateListener(updateNet);

    const readBattery = async () => {
      try {
        const [lvl, st] = await Promise.all([
          Battery.getBatteryLevelAsync(),
          Battery.getBatteryStateAsync(),
        ]);
        if (!mounted) return;
        if (lvl >= 0 && lvl <= 1) {
          setBatteryLevel(Math.round(lvl * 100));
        }
        setIsCharging(
          st === Battery.BatteryState.CHARGING || st === Battery.BatteryState.FULL
        );
      } catch {
        // unsupported on some simulators
      }
    };
    void readBattery();
    const batLvlSub = Battery.addBatteryLevelListener(({ batteryLevel: l }) => {
      if (mounted && l >= 0 && l <= 1) {
        setBatteryLevel(Math.round(l * 100));
      }
    });
    const batStateSub = Battery.addBatteryStateListener(({ batteryState }) => {
      if (mounted) {
        setIsCharging(
          batteryState === Battery.BatteryState.CHARGING ||
            batteryState === Battery.BatteryState.FULL
        );
      }
    });

    return () => {
      mounted = false;
      netSub.remove();
      batLvlSub.remove();
      batStateSub.remove();
    };
  }, []);

  // Foreground GPS watcher & background status check
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let watcher: Location.LocationSubscription | null = null;

    void isBackgroundLocationActive().then((running) => {
      if (active) setBackgroundTracking(running);
    });

    (async () => {
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (!active) return;
        if (perm.status !== 'granted') {
          const req = await Location.requestForegroundPermissionsAsync();
          if (!active) return;
          if (req.status !== 'granted') {
            setGpsStatus('denied');
            return;
          }
        }
        setGpsStatus('granted');

        const last = await Location.getLastKnownPositionAsync();
        if (active && last) {
          applyLocationObject(last);
        }

        watcher = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            timeInterval: Math.max(8000, intervalSec * 1000),
            distanceInterval: 10,
          },
          (loc) => {
            if (active) {
              applyLocationObject(loc);
            }
          }
        );
      } catch {
        if (active) setGpsStatus('unavailable');
      }
    })();

    return () => {
      active = false;
      watcher?.remove();
    };
  }, [enabled, intervalSec, applyLocationObject]);

  // Periodic telemetry heartbeat
  useEffect(() => {
    if (!enabled || !sessionToken) return;
    void pushHeartbeat();
    const timer = setInterval(() => {
      void pushHeartbeat();
    }, Math.max(10, intervalSec) * 1000);

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void pushHeartbeat();
      }
    });

    return () => {
      clearInterval(timer);
      appSub.remove();
    };
  }, [enabled, sessionToken, intervalSec, pushHeartbeat]);

  // Authenticated WebSocket connection for real-time notifications, broadcasts, and ping
  useEffect(() => {
    if (!enabled || !sessionToken || !isOnline) {
      setWsConnected(false);
      return;
    }

    const wsUrl = buildTelemetryWsUrl();
    if (!wsUrl) return;

    let closedByCleanup = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;

    const connect = () => {
      if (closedByCleanup) return;
      try {
        const RnWs = WebSocket as unknown as RnWebSocketCtor;
        const ws = new RnWs(wsUrl, undefined, {
          headers: {
            Authorization: `Bearer ${sessionToken}`,
            'X-Client-Platform': 'mobile-native',
          },
        });
        wsRef.current = ws;

        ws.onopen = () => {
          attempt = 0;
          setWsConnected(true);
          void pushHeartbeat();
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              broadcast?: FleetBroadcastRecord;
              payload?: unknown;
              notification?: NotificationRecord;
              unreadCount?: number;
            };
            if (msg.type === 'telemetry:ping_request') {
              void requestGpsNow();
              void pushHeartbeat();
            } else if (msg.type === 'fleet:broadcast') {
              const bc = (msg.broadcast ?? msg.payload) as FleetBroadcastRecord | undefined;
              if (bc && typeof bc === 'object') {
                callbacksRef.current.onBroadcastNew?.(bc);
              }
            } else if (msg.type === 'fleet:broadcast_updated') {
              callbacksRef.current.onBroadcastUpdated?.();
            } else if (msg.type === 'settings:updated' && msg.payload && typeof msg.payload === 'object') {
              callbacksRef.current.onSettingsUpdated?.(msg.payload as AppSettings);
            } else if (msg.type === 'notification:new' && msg.notification) {
              callbacksRef.current.onNotificationNew?.(
                msg.notification,
                msg.unreadCount
              );
            } else if (
              msg.type === 'notifications:sync' &&
              typeof msg.unreadCount === 'number'
            ) {
              callbacksRef.current.onNotificationsSync?.(msg.unreadCount);
            } else if (msg.type === 'anomaly:changed') {
              callbacksRef.current.onAnomalyChanged?.();
            }
          } catch {
            // ignore malformed socket frame
          }
        };

        ws.onerror = () => {
          setWsConnected(false);
        };

        ws.onclose = () => {
          if (wsRef.current === ws) {
            wsRef.current = null;
          }
          setWsConnected(false);
          if (!closedByCleanup) {
            const delay = Math.min(30000, 2000 * Math.pow(1.6, attempt));
            attempt += 1;
            reconnectTimer = setTimeout(connect, delay);
          }
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
      setWsConnected(false);
    };
  }, [enabled, sessionToken, isOnline, pushHeartbeat, requestGpsNow]);

  return {
    isOnline,
    wsConnected,
    gpsCoords,
    gpsAccuracyM,
    gpsStatus,
    gpsUpdatedAt,
    gpsLocating,
    backgroundTracking,
    batteryLevel,
    isCharging,
    currentSpeedKmh,
    avgSpeedKmh,
    signalQuality,
    requestGpsNow,
    toggleBackgroundTracking,
  };
}
