import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Sun,
  WifiOff,
} from 'lucide-react';
import type {
  AnomalyRecord,
  FleetBroadcastReceiptSummary,
  ScooterTelemetrySnapshot,
} from '../../types/anomaly';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { api, type ScooterLeaderboardItem } from '../../utils/api';
import {
  loadDirectionCache,
  saveDirectionCache,
} from '../../utils/offlineCache';
import { WilayaLogo } from '../WilayaLogo';
import {
  DirectionOverviewScreen,
  type DirectionStatsSummary,
} from './DirectionOverviewScreen';
import { DirectionBroadcastScreen } from './DirectionBroadcastScreen';
import { DirectionMoreScreen } from './DirectionMoreScreen';
import { DirectionScootersScreen } from './DirectionScootersScreen';
import {
  DirectionTerritoryScreen,
  type DirectionCoveragePayload,
} from './DirectionTerritoryScreen';

export type DirectionTab =
  | 'overview'
  | 'territory'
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
}

export const DirectionApp: React.FC<DirectionAppProps> = ({
  darkMode,
  onToggleTheme,
  onExitPreview,
}) => {
  const { user, logout } = useAuth();
  const { t, lang, toggleLang, dir } = useI18n();
  const online = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<DirectionTab>('overview');
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [stats, setStats] = useState<DirectionStatsSummary | null>(null);
  const [telemetry, setTelemetry] = useState<ScooterTelemetrySnapshot | null>(
    null
  );
  const [coverage, setCoverage] = useState<DirectionCoveragePayload | null>(
    null
  );
  const [leaderboard, setLeaderboard] = useState<ScooterLeaderboardItem[]>([]);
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

  const isPreview = user?.role === 'admin';
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Load cached snapshot immediately so offline/slow opens show last real data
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
        const [anomRes, statsRes, telRes, covRes] = await Promise.all([
          api.listAnomalies(),
          api.getStatsSummary(undefined, period),
          api.getScooterTelemetry().catch(() => null),
          api.getCoverage().catch(() => null),
        ]);

        if (!mountedRef.current) return;
        const nextStats: DirectionStatsSummary = {
          period: statsRes.period,
          week: statsRes.week,
          overdueCount: statsRes.overdueCount,
          pendingValidationCount: statsRes.pendingValidationCount,
        };
        const nextLeaderboard = Array.isArray(statsRes.scooterLeaderboard)
          ? statsRes.scooterLeaderboard
          : [];
        setAnomalies(anomRes.anomalies);
        setStats(nextStats);
        setLeaderboard(nextLeaderboard);
        if (telRes) setTelemetry(telRes);
        if (covRes) setCoverage(covRes);

        const stamp = await saveDirectionCache<DirectionCachePayload>(
          user.id,
          'overview',
          {
            anomalies: anomRes.anomalies,
            stats: nextStats,
            telemetry: telRes,
            coverage: covRes,
            leaderboard: nextLeaderboard,
          }
        );
        if (mountedRef.current) {
          setLastUpdatedAt(stamp);
        }
      } catch (err) {
        if (!mountedRef.current) return;
        const message =
          err instanceof Error
            ? err.message
            : t('directionErrorLoad');
        setError(message);
      } finally {
        if (mountedRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [user, period, t]
  );

  useEffect(() => {
    void fetchDirectionData(false);
  }, [fetchDirectionData]);

  // Real WebSocket live subscription for fleet telemetry & anomaly updates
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
              const broadcastId = msg.payload.broadcastId;
              const receiptSummary = msg.payload
                .receiptSummary as FleetBroadcastReceiptSummary;
              setReceiptUpdateEvent({
                broadcastId,
                receiptSummary,
                seq: Date.now(),
              });
            } else if (
              msg.type === 'telemetry:update' ||
              msg.type === 'anomaly:changed'
            ) {
              scheduleRefresh();
            }
          } catch {
            // ignore malformed socket frame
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

  const formatTimestamp = (iso: string | null) => {
    if (!iso) return t('directionNeverUpdated');
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return t('directionNeverUpdated');
    return `${t('directionLastUpdated')} ${new Intl.DateTimeFormat(
      lang === 'ar' ? 'ar-DZ' : 'fr-FR',
      { hour: '2-digit', minute: '2-digit' }
    ).format(new Date(ms))}`;
  };

  const navItems: Array<{
    id: DirectionTab;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'overview', label: t('directionNavOverview'), icon: LayoutDashboard },
    { id: 'territory', label: t('directionNavTerritory'), icon: Compass },
    { id: 'scooters', label: t('directionNavScooters'), icon: MapIcon },
    { id: 'broadcast', label: t('directionNavBroadcast'), icon: Megaphone },
    { id: 'more', label: t('directionNavMore'), icon: Menu },
  ];

  const shellBg = darkMode
    ? 'bg-[#050d1a] text-slate-50'
    : 'bg-[#f1f5fb] text-slate-950';

  const headerBg = darkMode
    ? 'border-white/10 bg-[#061121]/88 shadow-[0_8px_28px_-14px_rgba(0,0,0,0.65)] backdrop-blur-xl'
    : 'border-slate-200/85 bg-white/88 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.16)] backdrop-blur-xl';

  const navBg = darkMode
    ? 'border-white/10 bg-[#061121]/94 shadow-[0_-10px_32px_-16px_rgba(0,0,0,0.75)] backdrop-blur-xl'
    : 'border-slate-200/85 bg-white/94 shadow-[0_-8px_24px_-14px_rgba(15,23,42,0.14)] backdrop-blur-xl';

  const iconBtnClass = darkMode
    ? 'inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-200 hover:bg-white/10 hover:text-white active:scale-95 transition-all motion-reduce:transition-none cursor-pointer'
    : 'inline-flex h-11 w-11 items-center justify-center rounded-xl text-slate-700 hover:bg-slate-100 hover:text-slate-950 active:scale-95 transition-all motion-reduce:transition-none cursor-pointer';

  const isMapTab = activeTab === 'scooters';

  return (
    <div
      dir={dir}
      className={`min-h-dvh flex flex-col ${shellBg}`}
      style={
        darkMode
          ? {
              backgroundImage:
                'radial-gradient(ellipse 85% 48% at 50% -10%, rgba(11,58,143,0.42), transparent 68%), radial-gradient(ellipse 55% 40% at 92% 95%, rgba(16,185,129,0.08), transparent 72%)',
            }
          : {
              backgroundImage:
                'radial-gradient(ellipse 85% 45% at 50% -10%, rgba(11,58,143,0.11), transparent 68%), radial-gradient(ellipse 55% 38% at 95% 98%, rgba(14,116,144,0.06), transparent 70%)',
            }
      }
    >
      {/* Compact Sticky Top Bar */}
      <header
        className={`sticky top-0 z-30 border-b pt-[env(safe-area-inset-top)] ${headerBg}`}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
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
                <h1 className="truncate text-sm font-bold tracking-tight sm:text-base">
                  {t('directionTitle')}
                </h1>
                {isPreview ? (
                  <span
                    className={`hidden text-[11px] font-medium sm:inline ${
                      darkMode ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                    }`}
                  >
                    · {t('directionPreviewBadge')}
                  </span>
                ) : null}
              </div>
              <p
                className={`flex items-center gap-1.5 truncate text-[11px] ${
                  darkMode ? 'text-slate-300' : 'text-slate-600'
                }`}
              >
                <span>{t('directionSubtitle')}</span>
                <span aria-hidden="true">·</span>
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    wsConnected && online
                      ? darkMode
                        ? 'text-emerald-300'
                        : 'text-emerald-700'
                      : darkMode
                        ? 'text-slate-400'
                        : 'text-slate-500'
                  }`}
                >
                  {wsConnected && online ? (
                    <span className="relative flex h-2 w-2" aria-hidden="true">
                      <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-70 animate-ping motion-reduce:animate-none" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                    </span>
                  ) : (
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span className="tabular-nums">
                    {formatTimestamp(lastUpdatedAt)}
                  </span>
                </span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => void fetchDirectionData(true)}
              aria-label={t('directionRefresh')}
              title={t('directionRefresh')}
              className={iconBtnClass}
            >
              <RefreshCw
                className={`h-5 w-5 ${
                  refreshing ? 'animate-spin motion-reduce:animate-none' : ''
                }`}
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
                <Sun className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Moon className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            {!isPreview ? (
              <button
                type="button"
                onClick={() => void logout()}
                aria-label={t('logout')}
                title={t('logout')}
                className={iconBtnClass}
              >
                <LogOut className="h-5 w-5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* Offline Banner */}
      {!online ? (
        <div
          role="status"
          className={`border-b px-4 py-2 text-center text-xs font-medium ${
            darkMode
              ? 'border-amber-400/30 bg-amber-500/15 text-amber-200'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          {t('directionOfflineBanner')} · {formatTimestamp(lastUpdatedAt)}
        </div>
      ) : null}

      {/* Main Content */}
      <main
        className={
          isMapTab
            ? 'w-full flex-1 pb-[calc(60px+env(safe-area-inset-bottom))]'
            : 'mx-auto w-full max-w-6xl flex-1 px-4 py-5 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6'
        }
      >
        {activeTab === 'overview' ? (
          <DirectionOverviewScreen
            isDark={darkMode}
            period={period}
            onPeriodChange={setPeriod}
            anomalies={anomalies}
            stats={stats}
            telemetry={telemetry}
            loading={loading}
            error={error}
            onRetry={() => void fetchDirectionData(false)}
            onNavigateTab={(tab) => setActiveTab(tab)}
          />
        ) : activeTab === 'territory' ? (
          <DirectionTerritoryScreen
            isDark={darkMode}
            anomalies={anomalies}
            currentWeek={stats?.week ?? ''}
            coverage={coverage}
            loading={loading}
            error={error}
            onRetry={() => void fetchDirectionData(false)}
          />
        ) : activeTab === 'scooters' ? (
          <DirectionScootersScreen
            isDark={darkMode}
            telemetry={telemetry}
            leaderboard={leaderboard}
            loading={loading}
            error={error}
            onRetry={() => void fetchDirectionData(false)}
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
            anomalies={anomalies}
            stats={stats}
            telemetry={telemetry}
            coverage={coverage}
            lastUpdatedAt={lastUpdatedAt}
            onExitPreview={isPreview ? onExitPreview : undefined}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation (5 tabs, 48px+ touch targets, safe area) */}
      <nav
        aria-label={t('directionTitle')}
        className={`fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] ${navBg}`}
      >
        <div className="mx-auto grid max-w-2xl grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 px-1 text-[11px] font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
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
                  className={`absolute top-0 h-0.5 rounded-full transition-all duration-200 motion-reduce:transition-none ${
                    active
                      ? darkMode
                        ? 'w-8 bg-[#7aa7ff]'
                        : 'w-8 bg-[#0b3a8f]'
                      : 'w-0 bg-transparent'
                  }`}
                />
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-xl transition-colors motion-reduce:transition-none ${
                    active
                      ? darkMode
                        ? 'bg-[#0b3a8f]/35'
                        : 'bg-[#0b3a8f]/10'
                      : 'bg-transparent'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
