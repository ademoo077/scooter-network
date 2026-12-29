import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Compass,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Megaphone,
  Menu,
  Moon,
  RefreshCw,
  Share2,
  Sun,
  WifiOff,
} from 'lucide-react';
import type {
  AnomalyRecord,
  FleetBroadcastReceiptSummary,
  NotificationRecord,
  ScooterTelemetrySnapshot,
  SocialPageRecord,
} from '../../types/anomaly';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { useRealtimeNotifications } from '../../hooks/useRealtimeNotifications';
import { api, type ScooterLeaderboardItem } from '../../utils/api';
import {
  loadDirectionCache,
  saveDirectionCache,
} from '../../utils/offlineCache';
import { NotificationCenter } from '../NotificationCenter';
import { WilayaLogo } from '../WilayaLogo';
import {
  EMPTY_DATE_FILTER,
  filterAnomaliesByGlobalDate,
  formatGlobalDateFilterLabel,
  GlobalDateFilterBar,
  type GlobalDateFilterState,
} from '../interception/GlobalDateFilterBar';
import { DirectionAnomalyDetailModal } from './DirectionAnomalyDetailModal';
import { DirectionBackdrop } from './DirectionBackdrop';
import { formatShortTime } from './directionHelpers';
import {
  DirectionOverviewScreen,
  type DirectionStatsSummary,
} from './DirectionOverviewScreen';
import type { DirectionCoveragePayload } from './DirectionTerritoryScreen';

const loadTerritoryScreen = () =>
  import('./DirectionTerritoryScreen').then((m) => ({
    default: m.DirectionTerritoryScreen,
  }));
const loadScootersScreen = () =>
  import('./DirectionScootersScreen').then((m) => ({
    default: m.DirectionScootersScreen,
  }));
const loadBroadcastScreen = () =>
  import('./DirectionBroadcastScreen').then((m) => ({
    default: m.DirectionBroadcastScreen,
  }));
const loadPagesScreen = () =>
  import('./DirectionPagesScreen').then((m) => ({
    default: m.DirectionPagesScreen,
  }));
const loadMoreScreen = () =>
  import('./DirectionMoreScreen').then((m) => ({
    default: m.DirectionMoreScreen,
  }));

const DirectionTerritoryScreen = lazy(loadTerritoryScreen);
const DirectionScootersScreen = lazy(loadScootersScreen);
const DirectionBroadcastScreen = lazy(loadBroadcastScreen);
const DirectionPagesScreen = lazy(loadPagesScreen);
const DirectionMoreScreen = lazy(loadMoreScreen);

export type DirectionTab =
  | 'overview'
  | 'territory'
  | 'pages'
  | 'scooters'
  | 'broadcast'
  | 'more';

interface DirectionAppProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onExitPreview?: () => void;
}

interface DirectionCachePayload {
  anomalies: AnomalyRecord[];
  stats: DirectionStatsSummary | null;
  telemetry: ScooterTelemetrySnapshot | null;
  coverage?: DirectionCoveragePayload | null;
  leaderboard?: ScooterLeaderboardItem[];
  socialPages?: SocialPageRecord[];
}

function prefetchTabChunk(tab: DirectionTab): void {
  switch (tab) {
    case 'territory':
      void loadTerritoryScreen();
      break;
    case 'pages':
      void loadPagesScreen();
      break;
    case 'scooters':
      void loadScootersScreen();
      break;
    case 'broadcast':
      void loadBroadcastScreen();
      break;
    case 'more':
      void loadMoreScreen();
      break;
    default:
      break;
  }
}

const TabSkeleton: React.FC<{ isDark: boolean; isMap?: boolean }> = ({
  isDark,
  isMap = false,
}) => {
  const pulse = isDark
    ? 'bg-[#09182b] border border-white/[0.08]'
    : 'bg-white border border-slate-200/90';

  if (isMap) {
    return (
      <div
        className={`h-[calc(100dvh-3.5rem-58px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-4rem)] min-h-[460px] w-full animate-pulse motion-reduce:animate-none ${
          isDark ? 'bg-[#081528]' : 'bg-slate-200/70'
        }`}
        aria-busy="true"
      />
    );
  }

  return (
    <div className="space-y-4" aria-busy="true">
      <div className={`h-14 rounded-2xl animate-pulse motion-reduce:animate-none ${pulse}`} />
      <div className="grid gap-4 lg:grid-cols-12">
        <div className={`h-72 rounded-2xl lg:col-span-5 animate-pulse motion-reduce:animate-none ${pulse}`} />
        <div className={`h-72 rounded-2xl lg:col-span-7 animate-pulse motion-reduce:animate-none ${pulse}`} />
      </div>
    </div>
  );
};

export const DirectionApp: React.FC<DirectionAppProps> = ({
  darkMode,
  onToggleTheme,
  onExitPreview,
}) => {
  const { user, logout } = useAuth();
  const { t, lang, toggleLang, dir } = useI18n();
  const isAr = lang === 'ar';
  const online = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<DirectionTab>('overview');
  const [period, setPeriod] = useState<'week' | 'all'>('all');
  const [globalDateFilter, setGlobalDateFilter] = useState<GlobalDateFilterState>(() => {
    if (typeof window === 'undefined') return EMPTY_DATE_FILTER;
    try {
      const sp = new URLSearchParams(window.location.search);
      const from = sp.get('date_from') || '';
      const to = sp.get('date_to') || '';
      const isoRe = /^\d{4}-\d{2}-\d{2}$/;
      return {
        dateFrom: isoRe.test(from) ? from : '',
        dateTo: isoRe.test(to) ? to : '',
      };
    } catch {
      return EMPTY_DATE_FILTER;
    }
  });
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [stats, setStats] = useState<DirectionStatsSummary | null>(null);
  const [telemetry, setTelemetry] = useState<ScooterTelemetrySnapshot | null>(null);
  const [coverage, setCoverage] = useState<DirectionCoveragePayload | null>(null);
  const [leaderboard, setLeaderboard] = useState<ScooterLeaderboardItem[]>([]);
  const [socialPages, setSocialPages] = useState<SocialPageRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [receiptUpdateEvent, setReceiptUpdateEvent] = useState<{
    broadcastId: number;
    receiptSummary: FleetBroadcastReceiptSummary;
    seq: number;
  } | null>(null);
  const [selectedAnomaly, setSelectedAnomaly] = useState<AnomalyRecord | null>(null);

  const isPreview = user?.role === 'admin';
  const mountedRef = useRef(true);
  const periodRef = useRef(period);
  periodRef.current = period;
  const hasInitialLoadedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Hydrate immediately from IndexedDB/local cache for instant first paint
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void loadDirectionCache<DirectionCachePayload>(user.id, 'overview').then(
      (cached) => {
        if (cancelled || !cached) return;
        setAnomalies((prev) =>
          prev.length === 0 ? cached.value.anomalies : prev
        );
        setStats((prev) => prev ?? cached.value.stats);
        setTelemetry((prev) => prev ?? cached.value.telemetry);
        setCoverage((prev) => prev ?? cached.value.coverage ?? null);
        setLeaderboard((prev) =>
          prev.length === 0 ? (cached.value.leaderboard ?? []) : prev
        );
        setSocialPages((prev) =>
          prev.length === 0 ? (cached.value.socialPages ?? []) : prev
        );
        setLastUpdatedAt((prev) => prev ?? cached.updatedAt);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [user]);

  const fetchDirectionData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (silent) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const [anomRes, statsRes, telRes, covRes, pagesRes] = await Promise.all([
          api.listAnomalies(),
          api.getStatsSummary(undefined, periodRef.current),
          api.getScooterTelemetry().catch(() => null),
          api.getCoverage().catch(() => null),
          api.listSocialPages().catch(() => ({ pages: [] as SocialPageRecord[] })),
        ]);

        if (!mountedRef.current) return;
        const nextStats: DirectionStatsSummary = {
          period: statsRes.period,
          week: statsRes.week,
          overdueCount: statsRes.overdueCount,
          overdueIds: statsRes.overdueIds,
          pendingValidationCount: statsRes.pendingValidationCount,
        };
        const nextLeaderboard = Array.isArray(statsRes.scooterLeaderboard)
          ? statsRes.scooterLeaderboard
          : [];
        const nextPages = Array.isArray(pagesRes?.pages) ? pagesRes.pages : [];
        setAnomalies(anomRes.anomalies);
        setStats(nextStats);
        setLeaderboard(nextLeaderboard);
        setSocialPages(nextPages);
        if (telRes) setTelemetry(telRes);
        if (covRes) setCoverage(covRes);
        hasInitialLoadedRef.current = true;

        const stamp = await saveDirectionCache<DirectionCachePayload>(
          user.id,
          'overview',
          {
            anomalies: anomRes.anomalies,
            stats: nextStats,
            telemetry: telRes,
            coverage: covRes,
            leaderboard: nextLeaderboard,
            socialPages: nextPages,
          }
        );
        if (mountedRef.current) {
          setLastUpdatedAt(stamp);
        }
      } catch (err) {
        if (!mountedRef.current) return;
        setError(err instanceof Error ? err.message : t('directionErrorLoad'));
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [user, t]
  );

  // Initial full fetch (runs once per user)
  useEffect(() => {
    void fetchDirectionData(false);
  }, [fetchDirectionData]);

  // Sync global free date filter to URL for shareability & reload persistence
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const url = new URL(window.location.href);
      if (globalDateFilter.dateFrom) url.searchParams.set('date_from', globalDateFilter.dateFrom);
      else url.searchParams.delete('date_from');
      if (globalDateFilter.dateTo) url.searchParams.set('date_to', globalDateFilter.dateTo);
      else url.searchParams.delete('date_to');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors inside restricted iframes
    }
  }, [globalDateFilter]);

  const hasGlobalDateFilter = Boolean(globalDateFilter.dateFrom || globalDateFilter.dateTo);
  const dateFilteredAnomalies = useMemo(
    () => filterAnomaliesByGlobalDate(anomalies, globalDateFilter),
    [anomalies, globalDateFilter]
  );
  const globalDateLabel = useMemo(
    () => formatGlobalDateFilterLabel(globalDateFilter, isAr),
    [globalDateFilter, isAr]
  );

  // Period change only refreshes lightweight stats summary — never wipes screen or re-downloads anomalies
  const handlePeriodChange = useCallback(
    async (next: 'week' | 'all') => {
      setPeriod(next);
      if (next === 'week' && (globalDateFilter.dateFrom || globalDateFilter.dateTo)) {
        setGlobalDateFilter(EMPTY_DATE_FILTER);
      }
      if (!user || !hasInitialLoadedRef.current) return;
      try {
        const statsRes = await api.getStatsSummary(undefined, next);
        if (!mountedRef.current) return;
        setStats({
          period: statsRes.period,
          week: statsRes.week,
          overdueCount: statsRes.overdueCount,
          overdueIds: statsRes.overdueIds,
          pendingValidationCount: statsRes.pendingValidationCount,
        });
        if (Array.isArray(statsRes.scooterLeaderboard)) {
          setLeaderboard(statsRes.scooterLeaderboard);
        }
      } catch {
        // Keep current visible stats on transient error
      }
    },
    [user, globalDateFilter.dateFrom, globalDateFilter.dateTo]
  );

  const handleGlobalDateChange = useCallback((next: GlobalDateFilterState) => {
    setGlobalDateFilter(next);
    if (next.dateFrom || next.dateTo) {
      setPeriod('all');
    }
  }, []);

  const handleRefreshSilent = useCallback(() => {
    void fetchDirectionData(true);
  }, [fetchDirectionData]);

  const handleRetry = useCallback(() => {
    void fetchDirectionData(false);
  }, [fetchDirectionData]);

  const handleNavigateTab = useCallback((tab: DirectionTab) => {
    setActiveTab(tab);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleLogout = useCallback(() => {
    void logout();
  }, [logout]);

  const handleSelectAnomaly = useCallback((item: AnomalyRecord) => {
    setSelectedAnomaly(item);
  }, []);

  const handleCloseAnomaly = useCallback(() => {
    setSelectedAnomaly(null);
  }, []);

  const anomaliesRef = useRef<AnomalyRecord[]>(anomalies);
  anomaliesRef.current = anomalies;

  const handleNotificationNavigate = useCallback(
    (notif: NotificationRecord) => {
      if (notif.entityType === 'anomaly' && notif.entityId) {
        const local = anomaliesRef.current.find((a) => a.id === notif.entityId);
        if (local) {
          setSelectedAnomaly(local);
          return;
        }
        void api
          .listAnomalies()
          .then((res) => {
            if (!mountedRef.current) return;
            setAnomalies(res.anomalies);
            const found = res.anomalies.find((a) => a.id === notif.entityId);
            if (found) setSelectedAnomaly(found);
          })
          .catch(() => {
            setActiveTab('overview');
          });
        return;
      }
      if (notif.linkTab === 'broadcast' || notif.entityType === 'broadcast') {
        setActiveTab('broadcast');
        return;
      }
      setActiveTab('overview');
    },
    []
  );

  const realtimeNotifications = useRealtimeNotifications({
    enabled: Boolean(user),
    userRole: user?.role ?? null,
    hasExternalWsListener: true,
    onAnomalyChanged: handleRefreshSilent,
    onNavigateNotification: handleNotificationNavigate,
  });

  // Idle prefetch of Territory & Fleet chunks after first paint for snappy navigation
  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const prefetch = () => {
      void loadTerritoryScreen();
      void loadBroadcastScreen();
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(prefetch, { timeout: 2200 });
      return () => {
        if (typeof win.cancelIdleCallback === 'function') win.cancelIdleCallback(id);
      };
    }
    const timer = window.setTimeout(prefetch, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // WebSocket live subscription for fleet telemetry & anomaly updates
  useEffect(() => {
    if (!user || !online) {
      setWsConnected(false);
      return;
    }

    let ws: WebSocket | null = null;
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;
    let refreshDebounce: number | null = null;

    const scheduleRefresh = () => {
      if (refreshDebounce !== null) window.clearTimeout(refreshDebounce);
      refreshDebounce = window.setTimeout(() => {
        void fetchDirectionData(true);
      }, 900);
    };

    const connect = () => {
      if (closedByCleanup) return;
      try {
        const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${wsProto}//${window.location.host}/api/telemetry/ws`);
        ws.onopen = () => {
          if (!closedByCleanup) setWsConnected(true);
        };
        ws.onclose = () => {
          if (closedByCleanup) return;
          setWsConnected(false);
          reconnectTimer = window.setTimeout(connect, 5000);
        };
        ws.onerror = () => {
          if (!closedByCleanup) setWsConnected(false);
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as {
              type?: string;
              payload?: Record<string, unknown>;
            };
            if (msg.type === 'telemetry:snapshot' && msg.payload) {
              setTelemetry(msg.payload as unknown as ScooterTelemetrySnapshot);
              setLastUpdatedAt(new Date().toISOString());
            } else if (
              msg.type === 'fleet:broadcast_receipt' &&
              msg.payload &&
              typeof msg.payload.broadcastId === 'number' &&
              msg.payload.receiptSummary
            ) {
              setReceiptUpdateEvent({
                broadcastId: msg.payload.broadcastId,
                receiptSummary: msg.payload.receiptSummary as FleetBroadcastReceiptSummary,
                seq: Date.now(),
              });
            } else if (msg.type === 'notification:new' && msg.payload) {
              window.dispatchEvent(
                new CustomEvent('wilaya:notification-new', { detail: msg.payload })
              );
            } else if (msg.type === 'notifications:sync' && msg.payload) {
              window.dispatchEvent(
                new CustomEvent('wilaya:notification-sync', { detail: msg.payload })
              );
            } else if (
              msg.type === 'telemetry:update' ||
              msg.type === 'anomaly:changed'
            ) {
              scheduleRefresh();
            }
          } catch {
            // ignore malformed frame
          }
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();

    return () => {
      closedByCleanup = true;
      setWsConnected(false);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (refreshDebounce !== null) window.clearTimeout(refreshDebounce);
      if (ws) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
    };
  }, [user, online, fetchDirectionData]);

  const timestampLabel = useMemo(() => {
    if (!lastUpdatedAt) return t('directionNeverUpdated');
    const time = formatShortTime(lastUpdatedAt, isAr);
    return time === '—' ? t('directionNeverUpdated') : `${t('directionLastUpdated')} ${time}`;
  }, [lastUpdatedAt, isAr, t]);

  const navItems = useMemo<
    Array<{
      id: DirectionTab;
      label: string;
      icon: React.FC<{ className?: string }>;
    }>
  >(
    () => [
      { id: 'overview', label: t('directionNavOverview'), icon: LayoutDashboard },
      { id: 'territory', label: t('directionNavTerritory'), icon: Compass },
      { id: 'pages', label: isAr ? 'الصفحات' : 'Pages', icon: Share2 },
      { id: 'scooters', label: t('directionNavScooters'), icon: MapIcon },
      { id: 'broadcast', label: t('directionNavBroadcast'), icon: Megaphone },
      { id: 'more', label: t('directionNavMore'), icon: Menu },
    ],
    [t, isAr]
  );

  const shellBg = darkMode
    ? 'bg-[#050e1c] text-slate-50'
    : 'bg-[#f4f7fc] text-slate-950';

  const headerBg = darkMode
    ? 'border-white/[0.08] bg-[#061121]/92 backdrop-blur-md'
    : 'border-slate-200/90 bg-white/95 backdrop-blur-md';

  const navBg = darkMode
    ? 'border-white/[0.08] bg-[#061121]/96 backdrop-blur-md'
    : 'border-slate-200/90 bg-white/96 backdrop-blur-md';

  const iconBtnClass = darkMode
    ? 'inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 hover:text-white active:scale-95 transition-colors duration-150 motion-reduce:transition-none cursor-pointer'
    : 'inline-flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 hover:text-slate-950 active:scale-95 transition-colors duration-150 motion-reduce:transition-none cursor-pointer';

  const isMapTab = activeTab === 'scooters';

  return (
    <div
      dir={dir}
      className={`relative isolate min-h-dvh w-full min-w-0 overflow-x-clip flex flex-col ${
        isMapTab ? shellBg : darkMode ? 'text-slate-50' : 'text-slate-950'
      }`}
    >
      {!isMapTab ? <DirectionBackdrop isDark={darkMode} /> : null}
      {/* Responsive Sticky Top Bar: 3 clean zones on desktop (lg:), compact bar on mobile */}
      <header className={`sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)] ${headerBg}`}>
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-2.5 sm:gap-3 sm:px-5 lg:h-16 lg:gap-8 lg:px-6">
          {/* Zone 1: Brand + Context */}
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-2.5 lg:flex-initial">
            {isPreview && onExitPreview ? (
              <button
                type="button"
                onClick={onExitPreview}
                aria-label={t('directionBackToAdmin')}
                title={t('directionBackToAdmin')}
                className={iconBtnClass}
              >
                <ArrowLeft
                  className={`h-5 w-5 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            ) : null}
            <WilayaLogo size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate whitespace-nowrap text-sm font-bold tracking-tight sm:text-base">
                  {t('directionTitle')}
                </h1>
                {isPreview ? (
                  <span
                    className={`hidden whitespace-nowrap text-[11px] font-medium sm:inline ${
                      darkMode ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                    }`}
                  >
                    · {t('directionPreviewBadge')}
                  </span>
                ) : null}
              </div>
              <p
                className={`flex items-center gap-1.5 truncate text-[11px] lg:hidden ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                {!online ? (
                  <WifiOff className="h-3 w-3 shrink-0 text-amber-400" aria-hidden="true" />
                ) : null}
                <span className="truncate tabular-nums">{timestampLabel}</span>
              </p>
            </div>
          </div>

          {/* Zone 2: Desktop Single-Line Navigation Tabs */}
          <nav
            aria-label={t('directionTitle')}
            className="hidden h-full items-center gap-1 lg:flex"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateTab(item.id)}
                  onMouseEnter={() => prefetchTabChunk(item.id)}
                  onFocus={() => prefetchTabChunk(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative inline-flex h-full items-center gap-2 whitespace-nowrap shrink-0 px-3.5 text-sm font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
                    active
                      ? darkMode
                        ? 'text-white'
                        : 'text-[#0b3a8f]'
                      : darkMode
                        ? 'text-slate-400 hover:text-slate-100'
                        : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-3 bottom-0 h-0.5 rounded-t-full transition-opacity duration-150 motion-reduce:transition-none ${
                      active
                        ? darkMode
                          ? 'bg-[#7aa7ff] opacity-100'
                          : 'bg-[#0b3a8f] opacity-100'
                        : 'opacity-0'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Live status (desktop) & quick controls */}
          <div className="flex shrink-0 items-center gap-1">
            <span
              className={`hidden items-center gap-1.5 pe-2 text-[11px] font-medium tabular-nums xl:inline-flex ${
                wsConnected && online
                  ? darkMode
                    ? 'text-emerald-300'
                    : 'text-emerald-700'
                  : darkMode
                    ? 'text-slate-400'
                    : 'text-slate-500'
              }`}
              title={timestampLabel}
            >
              {wsConnected && online ? (
                <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span className="whitespace-nowrap">{timestampLabel}</span>
            </span>

            <NotificationCenter
              compact
              notifications={realtimeNotifications.notifications}
              unreadCount={realtimeNotifications.unreadCount}
              toasts={realtimeNotifications.toasts}
              pushPermission={realtimeNotifications.pushPermission}
              soundEnabled={realtimeNotifications.soundEnabled}
              onToggleSound={realtimeNotifications.toggleSound}
              onRequestPushPermission={realtimeNotifications.requestPushPermission}
              onMarkAsRead={realtimeNotifications.markAsRead}
              onMarkAsUnread={realtimeNotifications.markAsUnread}
              onMarkAllAsRead={realtimeNotifications.markAllAsRead}
              onDeleteNotification={realtimeNotifications.deleteNotification}
              onClearRead={realtimeNotifications.clearReadNotifications}
              onDismissToast={realtimeNotifications.dismissToast}
              onNavigate={handleNotificationNavigate}
            />

            <button
              type="button"
              onClick={handleRefreshSilent}
              aria-label={t('directionRefresh')}
              title={t('directionRefresh')}
              className={iconBtnClass}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={toggleLang}
              aria-label={t('loginLangAria')}
              title={t('loginLangAria')}
              className={`${iconBtnClass} text-xs font-bold`}
            >
              {lang === 'fr' ? 'AR' : 'FR'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={darkMode ? t('themeLight') : t('themeDark')}
              title={darkMode ? t('themeLight') : t('themeDark')}
              className={iconBtnClass}
            >
              {darkMode ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            {!isPreview ? (
              <button
                type="button"
                onClick={handleLogout}
                aria-label={t('logout')}
                title={t('logout')}
                className={iconBtnClass}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Offline Banner */}
      {!online ? (
        <div
          role="status"
          className={`border-b px-4 py-1.5 text-center text-xs font-medium ${
            darkMode
              ? 'border-amber-400/30 bg-amber-500/15 text-amber-200'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          {t('directionOfflineBanner')} · {timestampLabel}
        </div>
      ) : null}

      {/* Main Content */}
      <main
        className={
          isMapTab
            ? 'w-full min-w-0 flex-1 pb-[calc(58px+env(safe-area-inset-bottom))] lg:pb-0'
            : 'mx-auto w-full min-w-0 max-w-7xl flex-1 px-3 py-2.5 pb-[calc(4.75rem+env(safe-area-inset-bottom))] sm:px-5 sm:py-5 lg:px-6 lg:py-5 lg:pb-8'
        }
      >
        {/* Shared Free Date Filter Bar across Direction analytics views */}
        {activeTab === 'overview' || activeTab === 'territory' || activeTab === 'pages' || activeTab === 'more' ? (
          <div className="mb-2.5 flex items-center justify-between gap-2 sm:mb-3.5">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
              {hasGlobalDateFilter ? (
                <>
                  <span className={`hidden font-medium sm:inline ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {isAr ? 'الفترة :' : 'Période :'}
                  </span>
                  <span className={`truncate font-bold ${darkMode ? 'text-blue-300' : 'text-[#0b3a8f]'}`}>
                    {globalDateLabel}
                  </span>
                  <span className={`shrink-0 text-[11px] font-medium tabular-nums ${darkMode ? 'text-slate-400' : 'text-slate-500'}`}>
                    {dateFilteredAnomalies.length}/{anomalies.length}
                  </span>
                </>
              ) : (
                <span className={`truncate font-medium tabular-nums ${darkMode ? 'text-slate-300' : 'text-slate-600'}`}>
                  {anomalies.length} {isAr ? 'بلاغ' : 'signalements'}
                </span>
              )}
            </div>
            <div className="shrink-0">
              <GlobalDateFilterBar
                value={globalDateFilter}
                onChange={handleGlobalDateChange}
                totalCount={anomalies.length}
                matchedCount={dateFilteredAnomalies.length}
                allAnomalies={anomalies}
                darkMode={darkMode}
                isAr={isAr}
              />
            </div>
          </div>
        ) : null}

        <Suspense fallback={<TabSkeleton isDark={darkMode} isMap={isMapTab} />}>
          {activeTab === 'overview' ? (
            <DirectionOverviewScreen
              isDark={darkMode}
              period={period}
              onPeriodChange={handlePeriodChange}
              anomalies={dateFilteredAnomalies}
              allAnomalies={anomalies}
              hasDateFilter={hasGlobalDateFilter}
              dateFilterLabel={globalDateLabel}
              stats={stats}
              loading={loading}
              error={error}
              onRetry={handleRetry}
              onNavigateTab={handleNavigateTab}
              onSelectAnomaly={handleSelectAnomaly}
            />
          ) : activeTab === 'territory' ? (
            <DirectionTerritoryScreen
              isDark={darkMode}
              anomalies={dateFilteredAnomalies}
              coverage={coverage}
              loading={loading}
              error={error}
              onRetry={handleRetry}
              onSelectAnomaly={handleSelectAnomaly}
            />
          ) : activeTab === 'pages' ? (
            <DirectionPagesScreen
              isDark={darkMode}
              pages={socialPages}
              anomalies={dateFilteredAnomalies}
              loading={loading}
              error={error}
              onRetry={handleRetry}
              hasDateFilter={hasGlobalDateFilter}
              dateFilterLabel={globalDateLabel}
              onResetDateFilter={() => setGlobalDateFilter(EMPTY_DATE_FILTER)}
            />
          ) : activeTab === 'scooters' ? (
            <DirectionScootersScreen
              isDark={darkMode}
              telemetry={telemetry}
              leaderboard={leaderboard}
              anomalies={dateFilteredAnomalies}
              loading={loading}
              error={error}
              onRetry={handleRetry}
            />
          ) : activeTab === 'broadcast' ? (
            <DirectionBroadcastScreen
              isDark={darkMode}
              online={online}
              telemetry={telemetry}
              coverage={coverage}
              receiptUpdateEvent={receiptUpdateEvent}
            />
          ) : (
            <DirectionMoreScreen
              isDark={darkMode}
              online={online}
              onToggleTheme={onToggleTheme}
              anomalies={dateFilteredAnomalies}
              hasDateFilter={hasGlobalDateFilter}
              dateFilterLabel={globalDateLabel}
              stats={stats}
              coverage={coverage}
              lastUpdatedAt={lastUpdatedAt}
              onExitPreview={isPreview ? onExitPreview : undefined}
            />
          )}
        </Suspense>
      </main>

      {/* Mobile & Tablet Fixed Bottom Navigation (hidden on lg: desktop where top nav lives) */}
      <nav
        aria-label={t('directionTitle')}
        className={`fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] lg:hidden ${navBg}`}
      >
        <div className="mx-auto grid max-w-2xl grid-cols-6">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigateTab(item.id)}
                onTouchStart={() => prefetchTabChunk(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer sm:text-[11px] ${
                  active
                    ? darkMode
                      ? 'text-[#7aa7ff]'
                      : 'text-[#0b3a8f]'
                    : darkMode
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 h-0.5 rounded-full transition-all duration-150 motion-reduce:transition-none ${
                    active
                      ? darkMode
                        ? 'w-8 bg-[#7aa7ff]'
                        : 'w-8 bg-[#0b3a8f]'
                      : 'w-0 bg-transparent'
                  }`}
                />
                <Icon className="h-[20px] w-[20px]" aria-hidden="true" />
                <span className="max-w-full truncate whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Responsive Read-Only Anomaly Detail & Photo Viewer */}
      <DirectionAnomalyDetailModal
        anomaly={selectedAnomaly}
        isDark={darkMode}
        online={online}
        onClose={handleCloseAnomaly}
        onQualified={(updated) => {
          setAnomalies((prev) =>
            prev.map((a) => (a.id === updated.id ? updated : a))
          );
        }}
      />
    </div>
  );
};
