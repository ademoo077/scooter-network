import { useCallback, useEffect, useRef, useState } from 'react';
import type { NotificationRecord, UserRole } from '../types/anomaly';
import { api, getFallbackSessionToken } from '../utils/api';

export type BrowserPushPermission = NotificationPermission | 'unsupported';

function getBrowserPushPermission(): BrowserPushPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

async function triggerBrowserPushNotification(n: NotificationRecord): Promise<void> {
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

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, options);
        return;
      }
    }
  } catch {
    // Fallback to standard Notification constructor
  }

  try {
    new Notification(title, options);
  } catch {
    // Browser blocked notification outside gesture/foreground
  }
}

export function useRealtimeNotifications(options: {
  enabled: boolean;
  userRole: UserRole | null;
  onAnomalyChanged?: () => void;
}) {
  const { enabled, userRole, onAnomalyChanged } = options;
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [toasts, setToasts] = useState<NotificationRecord[]>([]);
  const [pushPermission, setPushPermission] = useState<BrowserPushPermission>(
    getBrowserPushPermission
  );
  const seenIdsRef = useRef<Set<number>>(new Set());
  const onAnomalyChangedRef = useRef(onAnomalyChanged);
  onAnomalyChangedRef.current = onAnomalyChanged;

  const refreshNotifications = useCallback(async () => {
    if (!enabled) return;
    try {
      const res = await api.listNotifications();
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
      for (const n of res.notifications) {
        seenIdsRef.current.add(n.id);
      }
    } catch {
      // Ignore transient network errors
    }
  }, [enabled]);

  const handleIncomingNotification = useCallback((incoming: NotificationRecord) => {
    if (!incoming || typeof incoming.id !== 'number') return;
    if (seenIdsRef.current.has(incoming.id)) return;
    seenIdsRef.current.add(incoming.id);

    setNotifications((prev) => {
      if (prev.some((x) => x.id === incoming.id)) return prev;
      return [incoming, ...prev].slice(0, 50);
    });
    if (!incoming.readAt) {
      setUnreadCount((c) => c + 1);
    }

    setToasts((prev) => [incoming, ...prev].slice(0, 3));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== incoming.id));
    }, incoming.severity === 'urgent' ? 9000 : 5500);

    // Show native/PWA notification when tab is hidden or for urgent/warning alerts
    if (
      typeof document !== 'undefined' &&
      (document.visibilityState !== 'visible' ||
        incoming.severity === 'urgent' ||
        incoming.severity === 'warning')
    ) {
      void triggerBrowserPushNotification(incoming);
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setNotifications([]);
      setUnreadCount(0);
      setToasts([]);
      seenIdsRef.current.clear();
      return;
    }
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

    const onAnomalyEvent = () => {
      onAnomalyChangedRef.current?.();
    };

    window.addEventListener('wilaya:notification-new', onNotifEvent);
    window.addEventListener('wilaya:anomaly-changed', onAnomalyEvent);
    return () => {
      window.removeEventListener('wilaya:notification-new', onNotifEvent);
      window.removeEventListener('wilaya:anomaly-changed', onAnomalyEvent);
    };
  }, [enabled, handleIncomingNotification]);

  // Dashboard roles (admin / chef_section) maintain a lightweight WS listener
  // (scooter role receives these same events via useScooterTelemetryReporter WS)
  useEffect(() => {
    if (!enabled || !userRole || userRole === 'scooter') return;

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
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            payload?: unknown;
          };
          if (msg.type === 'notification:new' && msg.payload) {
            handleIncomingNotification(msg.payload as NotificationRecord);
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

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
  }, [enabled, userRole, handleIncomingNotification]);

  const markAsRead = useCallback(async (id: number) => {
    setNotifications((prev) =>
      prev.map((n) =>
        n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n
      )
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    try {
      await api.markNotificationRead(id);
    } catch {
      void refreshNotifications();
    }
  }, [refreshNotifications]);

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

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const requestPushPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      return 'unsupported' as const;
    }
    try {
      const result = await Notification.requestPermission();
      setPushPermission(result);
      return result;
    } catch {
      return Notification.permission;
    }
  }, []);

  return {
    notifications,
    unreadCount,
    toasts,
    pushPermission,
    requestPushPermission,
    markAsRead,
    markAllAsRead,
    dismissToast,
    refreshNotifications,
  };
}
