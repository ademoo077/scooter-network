import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCheck,
  CheckCircle2,
  Info,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { NotificationRecord, NotificationSeverity } from '../types/anomaly';
import type { BrowserPushPermission } from '../hooks/useRealtimeNotifications';
import { getDevicePlatform } from '../utils/platform';

interface NotificationCenterProps {
  notifications: NotificationRecord[];
  unreadCount: number;
  toasts: NotificationRecord[];
  pushPermission: BrowserPushPermission;
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onRequestPushPermission: () => Promise<BrowserPushPermission>;
  onMarkAsRead: (id: number) => Promise<void>;
  onMarkAsUnread?: (id: number) => Promise<void>;
  onMarkAllAsRead: () => Promise<void>;
  onDeleteNotification?: (id: number) => Promise<void>;
  onClearRead?: () => Promise<void>;
  onDismissToast: (id: number) => void;
  onNavigate?: (notification: NotificationRecord) => void;
  compact?: boolean;
}

type FilterMode = 'all' | 'unread' | 'urgent';

interface PopoverAnchor {
  top: number;
  right?: number;
  left?: number;
}

function formatRelativeTime(iso: string, _tick: number): string {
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
  border: string;
  accentBar: string;
  tintBg: string;
  labelCls: string;
  label: string;
  icon: React.ReactNode;
} {
  if (severity === 'urgent') {
    return {
      border: 'border-ruby/35',
      accentBar: 'bg-ruby',
      tintBg: 'bg-ruby/12',
      labelCls: 'text-ruby',
      label: 'Critique',
      icon: <AlertTriangle className="h-4 w-4 text-ruby shrink-0" />,
    };
  }
  if (severity === 'warning') {
    return {
      border: 'border-amber/35',
      accentBar: 'bg-amber',
      tintBg: 'bg-amber/12',
      labelCls: 'text-amber',
      label: 'Capté / Attention',
      icon: <AlertTriangle className="h-4 w-4 text-amber shrink-0" />,
    };
  }
  if (severity === 'success') {
    return {
      border: 'border-emerald/35',
      accentBar: 'bg-emerald',
      tintBg: 'bg-emerald/12',
      labelCls: 'text-emerald',
      label: 'Traité',
      icon: <CheckCircle2 className="h-4 w-4 text-emerald shrink-0" />,
    };
  }
  return {
    border: 'border-primary/30',
    accentBar: 'bg-primary',
    tintBg: 'bg-primary/12',
    labelCls: 'text-primary',
    label: 'Nouveau',
    icon: <Info className="h-4 w-4 text-primary shrink-0" />,
  };
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  notifications,
  unreadCount,
  toasts,
  pushPermission,
  soundEnabled = true,
  onToggleSound,
  onRequestPushPermission,
  onMarkAsRead,
  onMarkAsUnread,
  onMarkAllAsRead,
  onDeleteNotification,
  onClearRead,
  onDismissToast,
  onNavigate,
  compact = false,
}) => {
  const [open, setOpen] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [pushBannerDismissed, setPushBannerDismissed] = useState(false);
  const [clockTick, setClockTick] = useState(0);
  const [popoverAnchor, setPopoverAnchor] = useState<PopoverAnchor | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const updateAnchor = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const isRtl = document.documentElement.dir === 'rtl';
    const top = Math.min(rect.bottom + 8, window.innerHeight - 240);
    if (isRtl) {
      setPopoverAnchor({
        top,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 360)),
      });
    } else {
      setPopoverAnchor({
        top,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    updateAnchor();

    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        buttonRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onViewportChange = () => updateAnchor();
    const interval = window.setInterval(() => {
      setClockTick((t) => t + 1);
    }, 30_000);

    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
      window.clearInterval(interval);
    };
  }, [open, updateAnchor]);

  const urgentCount = useMemo(
    () =>
      notifications.filter((n) => n.severity === 'urgent' && n.readAt === null)
        .length,
    [notifications]
  );

  const hasReadItems = useMemo(
    () => notifications.some((n) => n.readAt !== null),
    [notifications]
  );

  const filteredNotifications = useMemo(() => {
    if (filterMode === 'unread') {
      return notifications.filter((n) => n.readAt === null);
    }
    if (filterMode === 'urgent') {
      return notifications.filter((n) => n.severity === 'urgent');
    }
    return notifications;
  }, [notifications, filterMode]);

  const canPortal = typeof document !== 'undefined';

  const panelNode =
    open && canPortal
      ? createPortal(
          <>
            {/* Mobile backdrop for clean tap-outside dismissal */}
            <div
              className="no-print fixed inset-0 z-[1290] bg-ink/35 backdrop-blur-xs sm:hidden"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div
              ref={panelRef}
              role="dialog"
              aria-label="Centre de notifications"
              style={
                typeof window !== 'undefined' &&
                window.innerWidth >= 640 &&
                popoverAnchor
                  ? {
                      top: `${popoverAnchor.top}px`,
                      ...(popoverAnchor.right !== undefined
                        ? { right: `${popoverAnchor.right}px` }
                        : {}),
                      ...(popoverAnchor.left !== undefined
                        ? { left: `${popoverAnchor.left}px` }
                        : {}),
                    }
                  : undefined
              }
              className="no-print fixed inset-x-2.5 top-[calc(3.75rem+env(safe-area-inset-top))] z-[1300] flex max-h-[calc(100dvh-7.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-4 sm:inset-x-auto sm:w-[400px] sm:max-w-[calc(100vw-1rem)] sm:max-h-[calc(100dvh-5.5rem)]"
            >
              {/* Header */}
              <div className="flex items-center justify-between gap-2 border-b border-line bg-canvas-soft px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <BellRing className="h-4 w-4 text-primary shrink-0" />
                  <span className="truncate text-sm font-extrabold text-ink">
                    Notifications
                  </span>
                  {unreadCount > 0 && (
                    <span className="font-mono-tabular rounded-md bg-primary/12 px-1.5 py-0.5 text-[11px] font-bold text-primary shrink-0">
                      {unreadCount} non lue{unreadCount > 1 ? 's' : ''}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {onToggleSound && (
                    <button
                      type="button"
                      onClick={onToggleSound}
                      title={
                        soundEnabled
                          ? 'Couper le son des alertes'
                          : 'Activer le son des alertes'
                      }
                      aria-label={
                        soundEnabled
                          ? 'Couper le son des alertes'
                          : 'Activer le son des alertes'
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-surface hover:text-ink cursor-pointer"
                    >
                      {soundEnabled ? (
                        <Volume2 className="h-4 w-4 text-primary" />
                      ) : (
                        <VolumeX className="h-4 w-4" />
                      )}
                    </button>
                  )}
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void onMarkAllAsRead()}
                      title="Tout marquer comme lu"
                      aria-label="Tout marquer comme lu"
                      className="inline-flex min-h-9 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-primary hover:bg-primary/10 cursor-pointer"
                    >
                      <CheckCheck className="h-4 w-4" />
                      <span className="hidden xs:inline sm:inline">Tout lire</span>
                    </button>
                  )}
                  {hasReadItems && onClearRead && (
                    <button
                      type="button"
                      onClick={() => void onClearRead()}
                      title="Effacer les notifications déjà lues"
                      aria-label="Effacer les notifications déjà lues"
                      className="inline-flex h-9 w-9 sm:w-auto sm:px-2.5 items-center justify-center gap-1 rounded-xl text-xs font-semibold text-muted hover:bg-surface hover:text-ruby cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Effacer lues</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Fermer"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted hover:bg-surface hover:text-ink cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Filter tabs */}
              <div className="flex items-center gap-1.5 border-b border-line bg-surface px-3 py-2">
                {(
                  [
                    {
                      id: 'all',
                      label: `Toutes`,
                      count: notifications.length,
                    },
                    {
                      id: 'unread',
                      label: `Non lues`,
                      count: unreadCount,
                    },
                    {
                      id: 'urgent',
                      label: `Urgentes`,
                      count: urgentCount,
                    },
                  ] as { id: FilterMode; label: string; count: number }[]
                ).map((tabItem) => {
                  const active = filterMode === tabItem.id;
                  return (
                    <button
                      key={tabItem.id}
                      type="button"
                      onClick={() => setFilterMode(tabItem.id)}
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-primary/12 text-primary'
                          : 'text-muted hover:bg-canvas-soft hover:text-ink'
                      }`}
                    >
                      <span>{tabItem.label}</span>
                      <span className="font-mono-tabular text-[11px] opacity-80">
                        {tabItem.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Push permission banner */}
              {(() => {
                const plat = getDevicePlatform();
                const showIosInstallHint =
                  !pushBannerDismissed &&
                  pushPermission === 'unsupported' &&
                  plat.isIOS &&
                  !plat.isStandalone;
                const showStandardBanner =
                  !pushBannerDismissed &&
                  pushPermission !== 'unsupported' &&
                  pushPermission !== 'granted';

                if (!showIosInstallHint && !showStandardBanner) return null;

                return (
                  <div className="flex items-center justify-between gap-2 border-b border-line bg-primary/6 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center gap-2 text-ink min-w-0">
                      <BellOff className="h-4 w-4 text-primary shrink-0" />
                      <span className="leading-snug">
                        {showIosInstallHint
                          ? 'Sur iPhone/iPad, installez l’app (Partager → Sur l’écran d’accueil) pour activer les notifications iOS.'
                          : pushPermission === 'denied'
                            ? 'Notifications bloquées : autorisez-les via l’icône cadenas du navigateur.'
                            : 'Activer les alertes push navigateur / mobile'}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!showIosInstallHint && pushPermission === 'default' && (
                        <button
                          type="button"
                          onClick={() => void onRequestPushPermission()}
                          className="min-h-8 rounded-lg bg-primary-solid px-2.5 text-xs font-bold text-white hover:bg-primary-solid-bright cursor-pointer"
                        >
                          Activer
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPushBannerDismissed(true)}
                        aria-label="Masquer"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Notification list */}
              <div className="dir-scroll min-h-0 flex-1 overflow-y-auto divide-y divide-line">
                {filteredNotifications.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-muted">
                    {filterMode === 'unread'
                      ? 'Toutes vos notifications ont été lues.'
                      : filterMode === 'urgent'
                        ? 'Aucune alerte urgente.'
                        : 'Aucune notification pour le moment.'}
                  </div>
                ) : (
                  filteredNotifications.map((item) => {
                    const st = severityStyles(item.severity);
                    if (item.kind === 'ca_overdue_digest') st.label = 'En retard';
                    const unread = item.readAt === null;
                    return (
                      <div
                        key={item.id}
                        className={`group flex items-start gap-2 px-3.5 py-3 transition-colors hover:bg-canvas-soft ${
                          unread ? st.tintBg : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (unread) void onMarkAsRead(item.id);
                            onNavigate?.(item);
                            setOpen(false);
                          }}
                          className="flex min-w-0 flex-1 items-start gap-2.5 text-start cursor-pointer"
                        >
                          <div className={`relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${st.tintBg}`}>
                            {st.icon}
                            {unread && (
                              <span
                                className={`absolute -end-0.5 -top-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${st.accentBar}`}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className={`text-[10px] font-bold uppercase tracking-wide ${st.labelCls}`}>
                                {st.label}
                              </span>
                              <span className="font-mono-tabular shrink-0 text-[10px] text-muted">
                                {formatRelativeTime(item.createdAt, clockTick)}
                              </span>
                            </div>
                            <p
                              className={`mt-0.5 truncate text-xs ${
                                unread
                                  ? 'font-extrabold text-ink'
                                  : 'font-semibold text-ink'
                              }`}
                            >
                              {item.title}
                            </p>
                            <p className="mt-0.5 text-xs leading-snug text-muted line-clamp-2">
                              <span dir="auto">{item.body}</span>
                            </p>
                          </div>
                        </button>

                        <div className="flex shrink-0 items-center gap-1">
                          {unread ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onMarkAsRead(item.id);
                              }}
                              title="Marquer comme lu"
                              aria-label="Marquer comme lu"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-primary hover:bg-primary/12 cursor-pointer"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                          ) : (
                            onMarkAsUnread && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onMarkAsUnread(item.id);
                                }}
                                title="Marquer non lu"
                                aria-label="Marquer non lu"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted sm:opacity-0 sm:group-hover:opacity-100 hover:bg-surface hover:text-ink cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                              </button>
                            )
                          )}
                          {onDeleteNotification && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void onDeleteNotification(item.id);
                              }}
                              title="Supprimer cette notification"
                              aria-label="Supprimer cette notification"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-muted sm:opacity-0 sm:group-hover:opacity-100 hover:bg-ruby/10 hover:text-ruby cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>,
          document.body
        )
      : null;

  const toastNode =
    toasts.length > 0 && canPortal
      ? createPortal(
          <div className="no-print pointer-events-none fixed inset-x-2.5 top-[calc(3.85rem+env(safe-area-inset-top))] z-[1350] flex flex-col gap-2 sm:inset-x-auto sm:top-auto sm:bottom-5 sm:end-5 sm:w-[380px]">
            {toasts.map((toast) => {
              const st = severityStyles(toast.severity);
              return (
                <div
                  key={toast.id}
                  role="status"
                  className={`pointer-events-auto flex items-stretch gap-2.5 rounded-2xl border bg-surface p-3 shadow-4 ${st.border}`}
                >
                  <span
                    className={`w-1 shrink-0 rounded-full ${st.accentBar}`}
                    aria-hidden="true"
                  />
                  <div className="mt-0.5 shrink-0">{st.icon}</div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!toast.readAt) void onMarkAsRead(toast.id);
                      onNavigate?.(toast);
                      onDismissToast(toast.id);
                    }}
                    className="min-w-0 flex-1 text-start cursor-pointer"
                  >
                    <div className="truncate text-xs font-extrabold text-ink">
                      {toast.title}
                    </div>
                    <div className="mt-0.5 text-xs leading-snug text-muted line-clamp-3">
                      {toast.body}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissToast(toast.id)}
                    aria-label="Fermer l’alerte"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div className="relative">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={`Notifications (${unreadCount} non lues)`}
          title="Notifications en temps réel"
          className={`relative inline-flex items-center justify-center border border-line bg-surface text-muted hover:bg-canvas-soft hover:text-primary cursor-pointer transition-colors ${
            compact
              ? 'h-10 w-10 sm:min-h-11 sm:min-w-11 rounded-xl'
              : 'h-9 w-9 rounded-[var(--radius-control)]'
          }`}
        >
          {unreadCount > 0 ? (
            <BellRing
              className={`h-4 w-4 ${urgentCount > 0 ? 'text-ruby' : 'text-primary'}`}
            />
          ) : (
            <Bell className="h-4 w-4" />
          )}
          {unreadCount > 0 && (
            <span
              className={`absolute -end-1 -top-1 inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 font-mono-tabular text-[10px] font-extrabold text-white shadow-sm ${
                urgentCount > 0 ? 'bg-ruby' : 'bg-primary-solid'
              }`}
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>
      {panelNode}
      {toastNode}
    </>
  );
};
