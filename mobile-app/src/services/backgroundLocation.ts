import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { hydrateAuthStorage } from '../utils/api';

export const BACKGROUND_LOCATION_TASK = 'wilaya-scooter-background-gps';
const BG_LAST_SENT_KEY = 'wilaya_mobile_bg_last_sent_v1';

interface BackgroundLocationTaskData {
  locations?: Location.LocationObject[];
}

if (!TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
  TaskManager.defineTask<BackgroundLocationTaskData>(
    BACKGROUND_LOCATION_TASK,
    async ({ data, error }) => {
      if (error || !data?.locations?.length) return;
      try {
        const latest = data.locations[data.locations.length - 1];
        if (!latest?.coords) return;

        // Throttle background HTTP heartbeats to at most once every 10s
        const now = Date.now();
        const lastRaw = await AsyncStorage.getItem(BG_LAST_SENT_KEY);
        const lastTs = lastRaw ? Number(lastRaw) : 0;
        if (Number.isFinite(lastTs) && now - lastTs < 10_000) {
          return;
        }

        const { serverUrl, sessionToken } = await hydrateAuthStorage();
        if (!serverUrl || !sessionToken) return;

        let batteryLevel: number | null = null;
        let isCharging: boolean | null = null;
        try {
          const [lvl, bState] = await Promise.all([
            Battery.getBatteryLevelAsync(),
            Battery.getBatteryStateAsync(),
          ]);
          if (lvl >= 0 && lvl <= 1) {
            batteryLevel = Math.round(lvl * 100);
          }
          isCharging =
            bState === Battery.BatteryState.CHARGING ||
            bState === Battery.BatteryState.FULL;
        } catch {
          // battery info optional
        }

        const rawSpeedMs = latest.coords.speed;
        const speedKmh =
          typeof rawSpeedMs === 'number' && rawSpeedMs >= 0
            ? Math.round(rawSpeedMs * 3.6 * 10) / 10
            : null;

        await fetch(`${serverUrl}/api/telemetry/heartbeat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Client-Platform': 'mobile-native',
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${sessionToken}`,
          },
          body: JSON.stringify({
            lat: latest.coords.latitude,
            lng: latest.coords.longitude,
            gpsAccuracyM:
              typeof latest.coords.accuracy === 'number'
                ? Math.round(latest.coords.accuracy)
                : null,
            currentSpeedKmh: speedKmh,
            batteryLevel,
            isCharging,
            connectionState: isCharging ? 'charging' : 'online',
            signalQuality: 'good',
            gpsStatus: 'granted',
          }),
        });

        await AsyncStorage.setItem(BG_LAST_SENT_KEY, String(now));
      } catch {
        // Silent in background worker
      }
    }
  );
}

export async function startBackgroundLocationUpdates(
  intervalSec = 20
): Promise<boolean> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return false;

  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return false;

  const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(
    BACKGROUND_LOCATION_TASK
  );
  if (alreadyRunning) return true;

  await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: Math.max(10_000, intervalSec * 1000),
    distanceInterval: 15,
    deferredUpdatesInterval: Math.max(15_000, intervalSec * 1000),
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Env Réseaux · Suivi GPS actif',
      notificationBody:
        'Votre tournée terrain est transmise à la supervision Wilaya 16.',
      notificationColor: '#0b3a8f',
    },
  });

  return true;
}

export async function stopBackgroundLocationUpdates(): Promise<void> {
  try {
    const running = await Location.hasStartedLocationUpdatesAsync(
      BACKGROUND_LOCATION_TASK
    );
    if (running) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK);
    }
  } catch {
    // ignore
  }
}

export async function isBackgroundLocationActive(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(
      BACKGROUND_LOCATION_TASK
    );
  } catch {
    return false;
  }
}
