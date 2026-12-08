import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react';
import type { NotificationRecord, NotificationSeverity } from '../types/anomaly';
import type { BrowserPushPermission } from '../hooks/useRealtimeNotifications';

interface NotificationCenterProps {
  notifications: NotificationRecord[];
  unreadCount: number;
  toasts: NotificationRecord[];
  pushPermission: BrowserPushPermission;
  onRequestPushPermission: () => Promise<BrowserPushPermission>;
  onMarkAsRead: (id: number) => Promise<void>;
  onMarkAllAsRead: () => Promise<void>;
  onDismissToast: (id: number) => void;
  onNavigate?: (notification: NotificationRecord) => void;
  compact?: boolean;
}

function formatRelativeTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'À l’instant';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `Il y a ${diffHr} h`;
  return new Date(ms).toLocaleDateString('fr-DZ', {
    day: '2-digit',
    month: '2-digit',
  });
}

function severityStyles(severity: NotificationSeverity): {
  badge: string;
  icon: React.ReactNode;
} {
  if (severity === 'urgent') {
    return {
      badge: 'border-ruby/30 bg-ruby/10 text-ruby',
      icon: <AlertTriangle className="h-4 w-4 text-ruby shrink-0" />,
    };
  }
  if (severity === 'warning') {
    return {
      badge: 'border-amber-500/30 bg-amber-500/10 text-amber-700',
      icon: <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />,
    };
  }
  if (severity === 'success') {
    return {
      badge: 'border-emerald/30 bg-emerald/10 text-emerald',
      icon: <CheckCircle2 className="h-4 w-4 text-emerald shrink-0" />,
    };
  }
  return {
    badge: 'border-primary/25 bg-primary/10 text-primary',
    icon: <Info className="h-4 w-4 text-primary shrink-0" />,
  };
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  notifications,
  unreadCount,
  toasts,
  pushPermission,
  onRequestPushPermission,
  onMarkAsRead,
  onMarkAllAsRead,
  onDismissToast,
  onNavigate,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={`Notifications (${unreadCount} non lues)`}
          title="Notifications en temps réel"
          className={`relative inline-flex items-center justify-center border border-line bg-surface text-muted hover:bg-canvas-soft hover:text-primary cursor-pointer transition-colors ${
            compact
              ? 'min-h-11 min-w-11 rounded-xl'
              : 'h-9 w-9 rounded-[var(--radius-control)]'
          }`}
        >
          {unreadCount > 0 ? (
            <BellRing className="h-4 w-4 text-primary" />
          ) : (
            <Bell className="h-4 w-4" />
          )}
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-ruby px-1 font-mono-tabular text-[10px] font-extrabold text-white shadow-sm">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <div className="fixed inset-x-2 top-16 sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 z-50 sm:w-[380px] rounded-2xl border border-line bg-surface shadow-xl overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-line bg-canvas-soft px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-primary" />
                <span className="text-xs font-extrabold text-ink">
                  Notifications temps réel
                </span>
                {unreadCount > 0 && (
                  <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary">
                    {unreadCount} non lue(s)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void onMarkAllAsRead()}
                    title="Tout marquer comme lu"
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>Tout lire</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Fermer"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {pushPermission !== 'unsupported' && pushPermission !== 'granted' && (
              <div className="flex items-center justify-between gap-2 border-b border-line bg-primary/5 px-3.5 py-2 text-[11px]">
                <div className="flex items-center gap-2 text-ink">
                  <BellOff className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span>
                    {pushPermission === 'denied'
                      ? 'Notifications navigateur bloquées dans les réglages.'
                      : 'Activer les alertes push navigateur / mobile'}
                  </span>
                </div>
                {pushPermission === 'default' && (
                  <button
                    type="button"
                    onClick={() => void onRequestPushPermission()}
                    className="shrink-0 rounded-lg bg-primary-solid px-2.5 py-1 text-[11px] font-bold text-white hover:brightness-110 cursor-pointer"
                  >
                    Activer
                  </button>
                )}
              </div>
            )}

            <div className="max-h-[360px] overflow-y-auto divide-y divide-line">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-muted">
                  Aucune notification pour le moment.
                </div>
              ) : (
                notifications.map((item) => {
                  const st = severityStyles(item.severity);
                  const unread = item.readAt === null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (unread) void onMarkAsRead(item.id);
                        onNavigate?.(item);
                        setOpen(false);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 transition-colors hover:bg-canvas-soft cursor-pointer flex items-start gap-2.5 ${
                        unread ? 'bg-primary/[0.04]' : ''
                      }`}
                    >
                      <div className="mt-0.5">{st.icon}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold text-ink">
                            {item.title}
                          </span>
                          <span className="shrink-0 text-[10px] text-muted">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-muted line-clamp-2">
                          {item.body}
                        </p>
                      </div>
                      {unread && (
                        <span
                          aria-hidden="true"
                          className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Live floating toast stack */}
      {toasts.length > 0 && (
        <div className="no-print fixed bottom-16 inset-x-2 sm:inset-x-auto sm:bottom-4 sm:right-4 z-50 flex sm:w-[360px] flex-col gap-2 pointer-events-none">
          {toasts.map((toast) => {
            const st = severityStyles(toast.severity);
            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border bg-surface/95 p-3 shadow-lg backdrop-blur-md ${st.badge}`}
              >
                <div className="mt-0.5">{st.icon}</div>
                <button
                  type="button"
                  onClick={() => {
                    if (!toast.readAt) void onMarkAsRead(toast.id);
                    onNavigate?.(toast);
                    onDismissToast(toast.id);
                  }}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="text-xs font-extrabold text-ink truncate">
                    {toast.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-muted line-clamp-2">
                    {toast.body}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDismissToast(toast.id)}
                  aria-label="Fermer l’alerte"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};
