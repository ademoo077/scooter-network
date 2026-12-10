import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  NotificationRecord,
  NotificationSeverity,
  UserRole,
} from '../types/anomaly';
import { api, getFallbackSessionToken } from '../utils/api';
import { getDevicePlatform } from '../utils/platform';

export type BrowserPushPermission = NotificationPermission | 'unsupported';

const SOUND_PREF_KEY = 'wilaya_notif_sound_v1';

let sharedAudioCtx: AudioContext | null = null;
let audioUnlockAttached = false;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== 'closed') {
    return sharedAudioCtx;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    sharedAudioCtx = new AudioCtx();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function attachIosAudioUnlock(): void {
  if (typeof window === 'undefined' || audioUnlockAttached) return;
  audioUnlockAttached = true;

  const unlock = () => {
    const ctx = getSharedAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });
}

type NotificationSyncPayload =
  | { action: 'read'; id: number; readAt: string; unreadCount: number }
  | { action: 'unread'; id: number; unreadCount: number }
  | { action: 'read-all'; readAt: string; unreadCount: number }
  | { action: 'delete'; id: number; unreadCount: number }
  | { action: 'clear-read'; unreadCount: number };

function readSoundPreference(): boolean {
  try {
    const raw = localStorage.getItem(SOUND_PREF_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // ignore storage errors
  }
  return true;
}

async function playNotificationChime(
  severity: NotificationSeverity
): Promise<void> {
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const tones =
      severity === 'urgent'
        ? [880, 1174.66]
        : severity === 'warning'
          ? [659.25, 783.99]
          : [587.33];

    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.07, now + idx * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.18);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.2);
    });
  } catch {
    // Browser autoplay policies may block audio prior to user gesture
  }
}

function getBrowserPushPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  const plat = getDevicePlatform();
  // On iOS/iPadOS, Notification API only works inside standalone Home Screen PWA (iOS 16.4+)
  if (plat.isIOS && !plat.isStandalone) {
    return 'unsupported';
  }
  return Notification.permission;
}

async function triggerBrowserPushNotification(
  n: NotificationRecord,
  onClick?: (notification: NotificationRecord) => void
): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const title = n.title || 'Env Réseaux · Wilaya 16';
  const options: NotificationOptions = {
    body: n.body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: `wilaya-notif-${n.id}`,
    data: {
      linkTab: n.linkTab,
      entityId: n.entityId,
    },
  };

  // Prefer ServiceWorkerRegistration.showNotification (required on Android PWAs and reliable on iOS 16.4+ PWA)
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return;
      }
    }
  } catch {
    // Fall back to direct Notification constructor below
  }

  try {
    const notif = new Notification(title, options);
    notif.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus restriction
      }
      onClick?.(n);
      notif.close();
    };
  } catch {
    // Browser blocked notification
  }
}

export function useRealtimeNotifications(options: {
  enabled: boolean;
  userRole: UserRole | null;
  hasExternalWsListener?: boolean;
  onAnomalyChanged?: () => void;
  onNavigateNotification?: (notification: NotificationRecord) => void;
}) {
  const {
    enabled,
    userRole,
    hasExternalWsListener = false,
    onAnomalyChanged,
    onNavigateNotification,
  } = options;
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<NotificationRecord[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(readSoundPreference);
  const [pushPermission, setPushPermission] = useState<BrowserPushPermission>(
    getBrowserPushPermission
  );

  const seenIdsRef = useRef<Set<number>>(new Set());
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const onAnomalyChangedRef = useRef(onAnomalyChanged);
  onAnomalyChangedRef.current = onAnomalyChanged;
  const onNavigateRef = useRef(onNavigateNotification);
  onNavigateRef.current = onNavigateNotification;

  const refreshNotifications = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await api.listNotifications({ limit: 80 });
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
      seenIdsRef.current = new Set(res.notifications.map((n) => n.id));
    } catch {
      // Ignore transient network errors
    }
  }, [enabled]);

  const applySyncEvent = useCallback(
    (sync: NotificationSyncPayload) => {
      if (!sync || typeof sync.action !== 'string') return;
      if (sync.action === 'read') {
        setNotifications((prev) =>
          prev.map((n) => (n.id === sync.id ? { ...n, readAt: sync.readAt } : n))
        );
        setUnreadCount(sync.unreadCount);
      } else if (sync.action === 'unread') {
        setNotifications((prev) =>
          prev.map((n) => (n.id === sync.id ? { ...n, readAt: null } : n))
        );
        setUnreadCount(sync.unreadCount);
      } else if (sync.action === 'read-all') {
        setNotifications((prev) =>
          prev.map((n) => (n.readAt ? n : { ...n, readAt: sync.readAt }))
        );
        setUnreadCount(0);
      } else if (sync.action === 'delete') {
        setNotifications((prev) => prev.filter((n) => n.id !== sync.id));
        setToasts((prev) => prev.filter((t) => t.id !== sync.id));
        seenIdsRef.current.delete(sync.id);
        setUnreadCount(sync.unreadCount);
      } else if (sync.action === 'clear-read') {
        setNotifications((prev) => prev.filter((n) => n.readAt === null));
        setUnreadCount(sync.unreadCount);
      }
    },
    []
  );

  const markAsRead = useCallback(
    async (id: number) => {
      let didTransition = false;
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((n) => {
          if (n.id === id && !n.readAt) {
            didTransition = true;
            return { ...n, readAt: nowIso };
          }
          return n;
        })
      );
      if (didTransition) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      try {
        const res = await api.markNotificationRead(id);
        if (typeof res.unreadCount === 'number') {
          setUnreadCount(res.unreadCount);
        }
      } catch {
        void refreshNotifications();
      }
    },
    [refreshNotifications]
  );

  const markAsUnread = useCallback(
    async (id: number) => {
      let didTransition = false;
      setNotifications((prev) =>
        prev.map((n) => {
          if (n.id === id && n.readAt) {
            didTransition = true;
            return { ...n, readAt: null };
          }
          return n;
        })
      );
      if (didTransition) {
        setUnreadCount((c) => c + 1);
      }
      try {
        const res = await api.markNotificationUnread(id);
        if (typeof res.unreadCount === 'number') {
          setUnreadCount(res.unreadCount);
        }
      } catch {
        void refreshNotifications();
      }
    },
    [refreshNotifications]
  );

  const markAllAsRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    setNotifications((prev) =>
      prev.map((n) => (n.readAt ? n : { ...n, readAt: nowIso }))
    );
    setUnreadCount(0);
    try {
      await api.markAllNotificationsRead();
    } catch {
      void refreshNotifications();
    }
  }, [refreshNotifications]);

  const deleteNotification = useCallback(
    async (id: number) => {
      let wasUnread = false;
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        wasUnread = Boolean(target && !target.readAt);
        return prev.filter((n) => n.id !== id);
      });
      setToasts((prev) => prev.filter((t) => t.id !== id));
      seenIdsRef.current.delete(id);
      if (wasUnread) {
        setUnreadCount((c) => Math.max(0, c - 1));
      }
      try {
        const res = await api.deleteNotification(id);
        if (typeof res.unreadCount === 'number') {
          setUnreadCount(res.unreadCount);
        }
      } catch {
        void refreshNotifications();
      }
    },
    [refreshNotifications]
  );

  const clearReadNotifications = useCallback(async () => {
    setNotifications((prev) => prev.filter((n) => n.readAt === null));
    try {
      const res = await api.clearReadNotifications();
      if (typeof res.unreadCount === 'number') {
        setUnreadCount(res.unreadCount);
      }
    } catch {
      void refreshNotifications();
    }
  }, [refreshNotifications]);

  const handleIncomingNotification = useCallback(
    (incoming: NotificationRecord) => {
      if (!incoming || typeof incoming.id !== 'number') return;
      if (seenIdsRef.current.has(incoming.id)) return;
      seenIdsRef.current.add(incoming.id);

      setNotifications((prev) => {
        if (prev.some((x) => x.id === incoming.id)) return prev;
        return [incoming, ...prev].slice(0, 80);
      });
      if (!incoming.readAt) {
        setUnreadCount((c) => c + 1);
      }

      setToasts((prev) => [incoming, ...prev].slice(0, 3));
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== incoming.id));
      }, incoming.severity === 'urgent' ? 9000 : 5500);

      if (soundEnabledRef.current) {
        void playNotificationChime(incoming.severity);
      }

      if (
        typeof document !== 'undefined' &&
        (document.visibilityState !== 'visible' ||
          incoming.severity === 'urgent' ||
          incoming.severity === 'warning')
      ) {
        void triggerBrowserPushNotification(incoming, (clicked) => {
          if (!clicked.readAt) void markAsRead(clicked.id);
          onNavigateRef.current?.(clicked);
        });
      }
    },
    [markAsRead]
  );

  useEffect(() => {
    if (!enabled) {
      setNotifications([]);
      setUnreadCount(0);
      setToasts([]);
      seenIdsRef.current.clear();
      return;
    }
    attachIosAudioUnlock();
    void refreshNotifications();
  }, [enabled, refreshNotifications]);

  useEffect(() => {
    if (!enabled) return;

    const onNotifEvent = (ev: Event) => {
      const custom = ev as CustomEvent<NotificationRecord>;
      if (custom.detail) {
        handleIncomingNotification(custom.detail);
      }
    };

    const onSyncEvent = (ev: Event) => {
      const custom = ev as CustomEvent<NotificationSyncPayload>;
      if (custom.detail) {
        applySyncEvent(custom.detail);
      }
    };

    const onWsReconnected = () => {
      void refreshNotifications();
    };

    const onAnomalyEvent = () => {
      onAnomalyChangedRef.current?.();
    };

    const onResume = () => {
      if (document.visibilityState === 'visible') {
        setPushPermission(getBrowserPushPermission());
        void refreshNotifications();
      }
    };

    window.addEventListener('wilaya:notification-new', onNotifEvent);
    window.addEventListener('wilaya:notification-sync', onSyncEvent);
    window.addEventListener('wilaya:ws-reconnected', onWsReconnected);
    window.addEventListener('wilaya:anomaly-changed', onAnomalyEvent);
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('pageshow', onResume);
    return () => {
      window.removeEventListener('wilaya:notification-new', onNotifEvent);
      window.removeEventListener('wilaya:notification-sync', onSyncEvent);
      window.removeEventListener('wilaya:ws-reconnected', onWsReconnected);
      window.removeEventListener('wilaya:anomaly-changed', onAnomalyEvent);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('pageshow', onResume);
    };
  }, [
    enabled,
    handleIncomingNotification,
    applySyncEvent,
    refreshNotifications,
  ]);

  // Open lightweight WS listener unless useScooterTelemetryReporter already maintains one
  useEffect(() => {
    if (!enabled || !userRole || hasExternalWsListener) return;

    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let backoffMs = 2000;

    const connect = () => {
      if (cancelled || typeof window === 'undefined') return;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const fallbackToken = getFallbackSessionToken();
      const qs = fallbackToken
        ? `?token=${encodeURIComponent(fallbackToken)}`
        : '';
      const url = `${wsProto}//${window.location.host}/api/telemetry/ws${qs}`;

      try {
        ws = new WebSocket(url);
      } catch {
        return;
      }

      ws.addEventListener('open', () => {
        backoffMs = 2000;
        // Re-sync missed notifications and anomaly data after reconnect
        void refreshNotifications();
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            payload?: unknown;
          };
          if (msg.type === 'notification:new' && msg.payload) {
            handleIncomingNotification(msg.payload as NotificationRecord);
          } else if (msg.type === 'notifications:sync' && msg.payload) {
            applySyncEvent(msg.payload as NotificationSyncPayload);
          } else if (msg.type === 'anomaly:changed') {
            window.dispatchEvent(
              new CustomEvent('wilaya:anomaly-changed', { detail: msg.payload })
            );
          } else if (
            msg.type === 'fleet:broadcast' ||
            msg.type === 'fleet:broadcast_updated'
          ) {
            window.dispatchEvent(
              new CustomEvent('wilaya:fleet-broadcast', { detail: msg })
            );
          }
        } catch {
          // ignore malformed WS frames
        }
      });

      ws.addEventListener('close', () => {
        if (ws && ws.readyState !== WebSocket.OPEN) {
          ws = null;
        }
        if (cancelled) return;
        const jitter = Math.round(Math.random() * 1200);
        reconnectTimer = window.setTimeout(() => {
          backoffMs = Math.min(20000, Math.round(backoffMs * 1.6));
          connect();
        }, backoffMs + jitter);
      });

      ws.addEventListener('error', () => {
        try {
          ws?.close();
        } catch {
          // ignore
        }
      });
    };

    const ensureWsOnResume = () => {
      if (cancelled) return;
      if (
        navigator.onLine &&
        document.visibilityState === 'visible' &&
        (!ws ||
          ws.readyState === WebSocket.CLOSED ||
          ws.readyState === WebSocket.CLOSING)
      ) {
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        backoffMs = 2000;
        connect();
      }
    };

    connect();
    document.addEventListener('visibilitychange', ensureWsOnResume);
    window.addEventListener('pageshow', ensureWsOnResume);
    window.addEventListener('online', ensureWsOnResume);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', ensureWsOnResume);
      window.removeEventListener('pageshow', ensureWsOnResume);
      window.removeEventListener('online', ensureWsOnResume);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [
    enabled,
    userRole,
    hasExternalWsListener,
    handleIncomingNotification,
    applySyncEvent,
    refreshNotifications,
  ]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SOUND_PREF_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      if (next) {
        void playNotificationChime('info');
      }
      return next;
    });
  }, []);

  const requestPushPermission = useCallback(async () => {
    const current = getBrowserPushPermission();
    if (current === 'unsupported') {
      setPushPermission('unsupported');
      return 'unsupported' as const;
    }
    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
      return result;
    } catch {
      return getBrowserPushPermission();
    }
  }, []);

  return {
    notifications,
    unreadCount,
    toasts,
    pushPermission,
    soundEnabled,
    toggleSound,
    requestPushPermission,
    markAsRead,
    markAsUnread,
    markAllAsRead,
    deleteNotification,
    clearReadNotifications,
    dismissToast,
    refreshNotifications,
  };
}
