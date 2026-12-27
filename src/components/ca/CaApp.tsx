import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileText,
  Globe,
  Languages,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Map as MapIcon,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import type { useRealtimeNotifications } from '../../hooks/useRealtimeNotifications';
import { useI18n } from '../../i18n';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyRecord,
  AnomalyStatus,
  CaPermissions,
  CirconscriptionId,
  NotificationRecord,
} from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { NotificationCenter } from '../NotificationCenter';
import { WilayaLogo } from '../WilayaLogo';
import { CaDashboardView } from './CaDashboardView';
import { CaIdentityBanner } from './CaIdentityBanner';
import { CaRegistryView } from './CaRegistryView';
import { CaSatelliteView } from './CaSatelliteView';
import { CaSocialPagesView } from './CaSocialPagesView';
import { CaSynthesisView } from './CaSynthesisView';
import { CaTreatmentModal } from './CaTreatmentModal';
import {
  EMPTY_CA_PERMISSIONS,
  normalizeCaPermissions,
  useGlobalDarkMode,
} from './caTheme';

export type CaTabId = 'overview' | 'registry' | 'map' | 'synthesis' | 'social';

export interface RegistryJumpFilter {
  commune?: string;
  status?: AnomalyStatus | 'all';
  overdue?: boolean;
  nonce: number;
}

interface CaAppProps {
  /** Optional read-only override used by Admin preview */
  previewCirconscriptionId?: CirconscriptionId;
  previewPermissions?: CaPermissions;
  onExitPreview?: () => void;
  /** Global theme sync passed from App shell (falls back to observing <html>.dark) */
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  /** Realtime notification state owned by the App shell (single WebSocket per session) */
  notifications?: ReturnType<typeof useRealtimeNotifications>;
}

export const CaApp: React.FC<CaAppProps> = ({
  previewCirconscriptionId,
  previewPermissions,
  onExitPreview,
  darkMode: controlledDarkMode,
  onToggleDarkMode,
  notifications,
}) => {
  const { user, caPermissions, logout, refreshMe } = useAuth();
  const { lang, toggleLang } = useI18n();
  const online = useOnlineStatus();
  const [observedDark, setObservedDark] = useGlobalDarkMode();

  const darkMode =
    controlledDarkMode !== undefined ? controlledDarkMode : observedDark;
  const handleToggleDark = () => {
    if (onToggleDarkMode) {
      onToggleDarkMode();
    } else {
      setObservedDark((prev) => !prev);
    }
  };

  const [activeTab, setActiveTab] = useState<CaTabId>('overview');
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<AnomalyRecord | null>(null);
  const [registryJump, setRegistryJump] = useState<RegistryJumpFilter | null>(null);
  const [focusMapRecordId, setFocusMapRecordId] = useState<string | null>(null);

  const effectiveCircId = (previewCirconscriptionId ??
    user?.circonscriptionId ??
    null) as CirconscriptionId | null;

  const isPreview = Boolean(previewCirconscriptionId && onExitPreview);

  // In preview mode mirror the CA's real effective permissions while strictly disabling mutations.
  const perms: CaPermissions = useMemo(() => {
    if (isPreview) {
      const base = previewPermissions
        ? normalizeCaPermissions(previewPermissions)
        : normalizeCaPermissions({
            canTreat: false,
            canRegistry: true,
            canExport: true,
            canBulkExport: true,
            canPrintPdf: true,
            canSynthesis: true,
            canAiSynthesis: true,
            canCustomizeSynthesis: true,
            canSocialPages: true,
            canMap: true,
            canViewHistory: true,
          });
      return { ...base, canTreat: false };
    }
    return caPermissions
      ? normalizeCaPermissions(caPermissions)
      : { ...EMPTY_CA_PERMISSIONS };
  }, [isPreview, previewPermissions, caPermissions]);

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === effectiveCircId) ?? null,
    [effectiveCircId]
  );

  const loadData = useCallback(
    async (silent = false) => {
      if (!effectiveCircId) {
        setAnomalies([]);
        setLoading(false);
        return;
      }
      if (silent) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const res = await api.listAnomalies();
        const scoped = res.anomalies.filter((a) => {
          if (a.circonscription !== effectiveCircId) return false;
          if (!isPreview) return true;
          const isSignalement = (a.reportNature ?? 'signalement') === 'signalement';
          const hasAvant =
            Boolean(a.photoBefore && a.photoBefore.trim().length > 0) ||
            Boolean(a.photosAvant && a.photosAvant.length > 0);
          const lat = a.coordinates?.lat;
          const lng = a.coordinates?.lng;
          const hasGps =
            typeof lat === 'number' &&
            Number.isFinite(lat) &&
            typeof lng === 'number' &&
            Number.isFinite(lng) &&
            !(lat === 0 && lng === 0);
          return isSignalement && hasAvant && hasGps;
        });
        setAnomalies(scoped);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          void refreshMe();
          return;
        }
        setErrorMsg(
          lang === 'ar'
            ? 'تعذّر تحميل التبليغات حالياً.'
            : 'Impossible de charger les signalements pour le moment.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [effectiveCircId, isPreview, lang, refreshMe]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Live refresh via WebSocket (server strictly filters CA visibility)
  useEffect(() => {
    if (!effectiveCircId || isPreview) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let refreshTimer: number | null = null;
    let closed = false;

    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void loadData(true);
      }, 650);
    };

    const connect = () => {
      if (closed) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/api/telemetry/ws`);
        ws.onclose = () => {
          if (closed) return;
          reconnectTimer = window.setTimeout(connect, 6000);
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as { type?: string };
            if (msg.type === 'anomaly:event' || msg.type === 'notification:new') {
              scheduleRefresh();
            }
          } catch {
            // ignore non-JSON frames
          }
        };
      } catch {
        // ignore WS constructor errors
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      ws?.close();
    };
  }, [effectiveCircId, isPreview, loadData]);

  const stats = useMemo(() => {
    const total = anomalies.length;
    const untreated = anomalies.filter((a) => a.status === 'untreated').length;
    const inProgress = anomalies.filter((a) => a.status === 'in_progress').length;
    const treated = anomalies.filter((a) => a.status === 'treated').length;
    const rate = total > 0 ? (treated / total) * 100 : 0;
    return { total, untreated, inProgress, treated, rate };
  }, [anomalies]);

  useEffect(() => {
    if (activeTab === 'registry' && !perms.canRegistry) setActiveTab('overview');
    if (activeTab === 'map' && !perms.canMap) setActiveTab('overview');
    if (activeTab === 'synthesis' && !perms.canSynthesis) setActiveTab('overview');
    if (activeTab === 'social' && !perms.canSocialPages) setActiveTab('overview');
  }, [
    activeTab,
    perms.canRegistry,
    perms.canMap,
    perms.canSynthesis,
    perms.canSocialPages,
  ]);

  const handleRecordTreated = (updated: AnomalyRecord) => {
    setAnomalies((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setSelectedRecord(updated);
  };

  const handleOpenRegistry = useCallback(
    (commune?: string, status?: AnomalyStatus | 'all') => {
      if (!perms.canRegistry) return;
      setRegistryJump({ commune, status, nonce: Date.now() });
      setActiveTab('registry');
    },
    [perms.canRegistry]
  );

  const handleNotificationNavigate = useCallback(
    (notif: NotificationRecord) => {
      if (notif.entityType === 'anomaly' && notif.entityId) {
        const rec = anomalies.find((a) => a.id === notif.entityId);
        if (rec) {
          setSelectedRecord(rec);
          return;
        }
      }
      if (!perms.canRegistry) return;
      setRegistryJump({
        status: 'all',
        overdue: notif.kind === 'ca_overdue_digest',
        nonce: Date.now(),
      });
      setActiveTab('registry');
    },
    [anomalies, perms.canRegistry]
  );

  useEffect(() => {
    const onOpen = (ev: Event) => {
      const notif = (ev as CustomEvent<NotificationRecord>).detail;
      if (notif) handleNotificationNavigate(notif);
    };
    window.addEventListener('wilaya:ca-notification-open', onOpen);
    return () => window.removeEventListener('wilaya:ca-notification-open', onOpen);
  }, [handleNotificationNavigate]);

  const handleFocusOnMap = useCallback(
    (recordId: string) => {
      if (!perms.canMap) return;
      setFocusMapRecordId(recordId);
      setActiveTab('map');
    },
    [perms.canMap]
  );

  const navItems = useMemo(() => {
    const items: {
      id: CaTabId;
      label: string;
      shortLabel: string;
      icon: React.FC<{ className?: string }>;
      count?: number;
      show: boolean;
    }[] = [
      {
        id: 'overview',
        label: lang === 'ar' ? 'نظرة عامة' : "Vue d'ensemble",
        shortLabel: lang === 'ar' ? 'الرئيسية' : 'Accueil',
        icon: LayoutDashboard,
        show: true,
      },
      {
        id: 'registry',
        label: lang === 'ar' ? 'السجل' : 'Registre',
        shortLabel: lang === 'ar' ? 'السجل' : 'Registre',
        icon: ListChecks,
        count: stats.untreated > 0 ? stats.untreated : undefined,
        show: perms.canRegistry,
      },
      {
        id: 'map',
        label: lang === 'ar' ? 'الخريطة' : 'Carte',
        shortLabel: lang === 'ar' ? 'الخريطة' : 'Carte',
        icon: MapIcon,
        show: perms.canMap,
      },
      {
        id: 'synthesis',
        label: lang === 'ar' ? 'الحصيلة' : 'Synthèse',
        shortLabel: lang === 'ar' ? 'الحصيلة' : 'Synthèse',
        icon: FileText,
        show: perms.canSynthesis,
      },
      {
        id: 'social',
        label: lang === 'ar' ? 'الصفحات' : 'Pages sociales',
        shortLabel: lang === 'ar' ? 'الصفحات' : 'Pages',
        icon: Globe,
        show: perms.canSocialPages,
      },
    ];
    return items.filter((item) => item.show);
  }, [
    lang,
    stats.untreated,
    perms.canRegistry,
    perms.canMap,
    perms.canSynthesis,
    perms.canSocialPages,
  ]);

  const mobileGridColsCls =
    navItems.length === 5
      ? 'grid-cols-5'
      : navItems.length === 4
        ? 'grid-cols-4'
        : navItems.length === 3
          ? 'grid-cols-3'
          : navItems.length === 2
            ? 'grid-cols-2'
            : 'grid-cols-1';

  if (!effectiveCircId || !caDef) {
    return (
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className={`flex min-h-screen items-center justify-center px-6 ${
          darkMode
            ? 'bg-[#07111f] text-slate-100'
            : 'ca-light-mode bg-[#f4f6fa] text-[#0a192f]'
        }`}
      >
        <div
          className={`max-w-md rounded-2xl border p-8 text-center shadow-sm ${
            darkMode
              ? 'border-slate-700/80 bg-[#0d1c30]'
              : 'border-[#e1e7f0] bg-white'
          }`}
        >
          <WilayaLogo size="md" className="mx-auto" />
          <h1 className="mt-5 text-lg font-extrabold tracking-tight">
            {lang === 'ar' ? 'النطاق غير مخصص' : 'Périmètre non attribué'}
          </h1>
          <p
            className={`mt-2 text-sm leading-relaxed ${
              darkMode ? 'text-slate-300' : 'text-[#42536b]'
            }`}
          >
            {lang === 'ar'
              ? 'لا توجد مقاطعة إدارية مرتبطة بهذا الحساب حالياً.'
              : "Aucune Circonscription Administrative n'est associée à ce compte."}
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className={`mt-6 inline-flex min-h-10 cursor-pointer items-center justify-center rounded-xl border px-5 text-xs font-bold transition-colors ${
              darkMode
                ? 'border-slate-600 bg-[#132640] text-slate-100 hover:bg-slate-800'
                : 'border-[#cbd5e5] bg-[#f4f6fa] text-[#0a192f] hover:bg-[#e3e9f2]'
            }`}
          >
            {lang === 'ar' ? 'تسجيل الخروج' : 'Se déconnecter'}
          </button>
        </div>
      </div>
    );
  }

  const canvasCls = darkMode
    ? 'bg-[#07111f] text-slate-100'
    : 'ca-light-mode bg-[#f4f6fa] text-[#0a192f]';
  const navCls = darkMode
    ? 'border-slate-800/80 bg-[#07111f]/88 text-slate-100 shadow-[0_4px_24px_rgba(2,8,20,0.45)]'
    : 'border-[#e1e7f0] bg-white/88 text-[#0a192f] shadow-[0_4px_20px_rgba(11,58,143,0.06)]';
  const panelCls = darkMode
    ? 'border-slate-800/90 bg-[#0d1c30] text-slate-100'
    : 'border-[#e1e7f0] bg-white text-[#0a192f]';

  const navTabCls = (isActive: boolean) =>
    `relative inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold transition-all duration-200 ${
      isActive
        ? darkMode
          ? 'bg-sky-500/18 text-white ring-1 ring-sky-400/35'
          : 'bg-[#0b3a8f] text-white shadow-[0_4px_12px_rgba(11,58,143,0.22)]'
        : darkMode
          ? 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
          : 'text-[#42536b] hover:bg-[#eef3fa] hover:text-[#0a192f]'
    }`;

  const iconBtnCls = darkMode
    ? 'inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-700/80 bg-[#0d1c30] text-slate-200 transition-colors hover:border-sky-400/60 hover:bg-[#132640] hover:text-white'
    : 'inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#dce4f0] bg-white text-[#22344f] transition-colors hover:border-[#0b3a8f]/45 hover:bg-[#eef3fa] hover:text-[#0b3a8f]';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`ca-print-root min-h-screen overflow-x-clip transition-colors duration-200 print:min-h-0 print:overflow-visible print:bg-white print:text-slate-900 ${canvasCls}`}
    >
      {/* Subtle read-only preview context bar for Admin */}
      {isPreview && (
        <div
          className={`border-b px-3 py-1.5 text-xs font-semibold sm:px-4 sm:py-2 print:hidden ${
            darkMode
              ? 'border-amber-500/35 bg-amber-500/12 text-amber-200'
              : 'border-amber-300 bg-amber-50 text-amber-950'
          }`}
        >
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-2">
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="truncate text-[11px] sm:text-xs">
                {lang === 'ar'
                  ? `معاينة — ${caDef.labelAr}`
                  : `Aperçu lecture seule — ${caDef.label}`}
              </span>
            </span>
            <button
              type="button"
              onClick={onExitPreview}
              className={`min-h-8 shrink-0 cursor-pointer rounded-lg border px-2.5 text-[11px] font-bold whitespace-nowrap transition-colors sm:px-3 ${
                darkMode
                  ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                  : 'border-amber-400 bg-white text-amber-950 hover:bg-amber-100'
              }`}
            >
              <span className="sm:hidden">{lang === 'ar' ? 'إنهاء' : 'Quitter'}</span>
              <span className="hidden sm:inline">
                {lang === 'ar' ? 'إنهاء المعاينة' : "Quitter l'aperçu"}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Executive Frosted Glass Navigation Bar */}
      <header
        className={`sticky top-0 z-30 border-b backdrop-blur-xl print:hidden ${navCls}`}
      >
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6 lg:h-16 lg:gap-3 lg:px-8">
          <div className="flex min-w-0 items-center gap-3 lg:gap-5">
            <div className="flex min-w-0 shrink-0 items-center gap-2.5 sm:gap-3">
              <WilayaLogo size="xs" />
              <div className="min-w-0 leading-tight">
                <p
                  className={`truncate text-xs font-extrabold tracking-wide ${
                    darkMode ? 'text-white' : 'text-[#0a192f]'
                  }`}
                >
                  {lang === 'ar' ? 'ولاية الجزائر' : "Wilaya d'Alger"}
                </p>
                <p
                  className={`max-w-[190px] truncate text-[11px] font-medium ${
                    darkMode ? 'text-slate-400' : 'text-[#5b6b82]'
                  }`}
                >
                  {lang === 'ar' ? caDef.labelAr : caDef.label}
                </p>
              </div>
            </div>

            {/* Desktop single-line primary navigation */}
            <nav
              className="hidden items-center gap-1 lg:flex"
              aria-label="Navigation CA"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={navTabCls(active)}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                    {item.count !== undefined && (
                      <span
                        className={`ms-0.5 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none tabular-nums ${
                          active
                            ? 'bg-white/22 text-white'
                            : darkMode
                              ? 'bg-rose-500/20 text-rose-300'
                              : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              title={lang === 'ar' ? 'تحديث البيانات' : 'Actualiser les données'}
              aria-label={lang === 'ar' ? 'تحديث' : 'Actualiser'}
              className={iconBtnCls}
            >
              <RefreshCw
                className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>
            {notifications && !isPreview && (
              <div
                className={`inline-flex shrink-0 items-center justify-center rounded-xl border ${
                  darkMode ? 'border-slate-700/80 bg-[#0d1c30]' : 'border-[#dce4f0] bg-white'
                }`}
              >
                <NotificationCenter
                  compact
                  notifications={notifications.notifications}
                  unreadCount={notifications.unreadCount}
                  toasts={notifications.toasts}
                  pushPermission={notifications.pushPermission}
                  soundEnabled={notifications.soundEnabled}
                  onToggleSound={notifications.toggleSound}
                  onRequestPushPermission={notifications.requestPushPermission}
                  onMarkAsRead={notifications.markAsRead}
                  onMarkAsUnread={notifications.markAsUnread}
                  onMarkAllAsRead={notifications.markAllAsRead}
                  onDeleteNotification={notifications.deleteNotification}
                  onClearRead={notifications.clearReadNotifications}
                  onDismissToast={notifications.dismissToast}
                  onNavigate={handleNotificationNavigate}
                />
              </div>
            )}
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Changer de langue FR/AR"
              className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-bold whitespace-nowrap transition-colors ${
                darkMode
                  ? 'border-slate-700/80 bg-[#0d1c30] text-slate-100 hover:border-sky-400/60 hover:bg-[#132640]'
                  : 'border-[#dce4f0] bg-white text-[#0a192f] hover:border-[#0b3a8f]/45 hover:bg-[#eef3fa]'
              }`}
            >
              <Languages className="h-4 w-4" />
              <span>{lang === 'fr' ? 'AR' : 'FR'}</span>
            </button>
            <button
              type="button"
              onClick={handleToggleDark}
              title={darkMode ? 'Passer en mode clair' : 'Passer en mode sombre'}
              aria-label={
                darkMode ? 'Passer en thème clair' : 'Passer en thème sombre'
              }
              className={iconBtnCls}
            >
              {darkMode ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            {!isPreview && (
              <button
                type="button"
                onClick={() => void logout()}
                aria-label={lang === 'ar' ? 'تسجيل الخروج' : 'Se déconnecter'}
                className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold whitespace-nowrap transition-colors ${
                  darkMode
                    ? 'border-slate-700/80 bg-[#0d1c30] text-slate-200 hover:border-rose-500/50 hover:bg-rose-500/10 hover:text-rose-300'
                    : 'border-[#dce4f0] bg-white text-[#22344f] hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700'
                }`}
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden md:inline">
                  {lang === 'ar' ? 'خروج' : 'Déconnexion'}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Offline resilience banner (borrowed from Direction console) */}
      {!online && (
        <div
          role="status"
          className={`flex items-center justify-center gap-2 border-b px-4 py-1.5 text-center text-xs font-semibold print:hidden ${
            darkMode
              ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
              : 'border-amber-300 bg-amber-50 text-amber-900'
          }`}
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>
            {lang === 'ar'
              ? 'أنت غير متصل بالإنترنت — قد لا تُرسل الصور والتحديثات مؤقتاً.'
              : "Hors ligne — l'envoi des photos et les mises à jour reprendront dès le retour du réseau."}
          </span>
        </div>
      )}

      {/* Architectural Identity Header (hidden on synthesis, full-screen map, and print) */}
      {activeTab !== 'synthesis' && activeTab !== 'map' && (
        <div className="print:hidden">
          <CaIdentityBanner
            circonscriptionId={effectiveCircId}
            variant={activeTab === 'overview' ? 'hero' : 'compact'}
            lang={lang}
            darkMode={darkMode}
            stats={stats}
          />
        </div>
      )}

      {/* Main Content */}
      <main
        className={
          activeTab === 'map'
            ? 'relative w-full pb-[calc(58px+env(safe-area-inset-bottom))] lg:pb-0 print:m-0 print:max-w-none print:p-0'
            : activeTab === 'overview'
              ? 'mx-auto max-w-[1440px] px-3 pt-0 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-8 lg:px-8 lg:pb-10 print:m-0 print:max-w-none print:p-0'
              : 'mx-auto max-w-[1440px] px-3 py-4 pb-[calc(5.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-6 lg:px-8 lg:pb-8 print:m-0 print:max-w-none print:p-0'
        }
      >
        {errorMsg && activeTab !== 'map' && (
          <div
            className={`mb-5 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold ${
              activeTab === 'overview' ? 'relative z-20 mt-4' : ''
            } ${
              darkMode
                ? 'border-rose-500/45 bg-rose-500/12 text-rose-200'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div
            className={
              activeTab === 'map'
                ? `flex h-[calc(100dvh-4rem)] items-center justify-center text-sm ${panelCls}`
                : activeTab === 'overview'
                  ? 'ca-enter relative z-20 -mt-12 space-y-5 sm:-mt-14'
                  : 'ca-enter space-y-5'
            }
          >
            {activeTab === 'map' ? (
              <span className="font-medium">
                {lang === 'ar'
                  ? 'جاري تحميل الخريطة...'
                  : 'Chargement de la carte...'}
              </span>
            ) : (
              <>
                <div className={`h-44 animate-pulse rounded-2xl border ${panelCls}`} />
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`h-24 animate-pulse rounded-2xl border ${panelCls}`}
                    />
                  ))}
                </div>
                <div className={`h-64 animate-pulse rounded-2xl border ${panelCls}`} />
              </>
            )}
          </div>
        ) : (
          <div key={activeTab} className="ca-tab-panel">
            {activeTab === 'overview' ? (
              <CaDashboardView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canTreat={perms.canTreat}
                canRegistry={perms.canRegistry}
                darkMode={darkMode}
                lang={lang}
                onOpenRecord={(rec) => setSelectedRecord(rec)}
                onOpenRegistry={handleOpenRegistry}
              />
            ) : activeTab === 'registry' && perms.canRegistry ? (
              <CaRegistryView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canTreat={perms.canTreat}
                canExport={perms.canExport}
                canBulkExport={perms.canExport && perms.canBulkExport}
                canPrintPdf={perms.canPrintPdf}
                canMap={perms.canMap}
                initialFilter={registryJump}
                darkMode={darkMode}
                lang={lang}
                onOpenRecord={(rec) => setSelectedRecord(rec)}
                onFocusMap={handleFocusOnMap}
              />
            ) : activeTab === 'map' && perms.canMap ? (
              <CaSatelliteView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canTreat={perms.canTreat}
                focusRecordId={focusMapRecordId}
                darkMode={darkMode}
                lang={lang}
                onTreatRecord={(rec) => setSelectedRecord(rec)}
              />
            ) : activeTab === 'synthesis' && perms.canSynthesis ? (
              <CaSynthesisView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canExport={perms.canExport}
                canAiSynthesis={perms.canSynthesis && perms.canAiSynthesis}
                canCustomizeSynthesis={
                  perms.canSynthesis && perms.canCustomizeSynthesis
                }
                canPrintPdf={perms.canPrintPdf}
                isPreview={isPreview}
                darkMode={darkMode}
                lang={lang}
                onOpenRecord={(rec) => setSelectedRecord(rec)}
                onOpenRegistry={() => handleOpenRegistry()}
              />
            ) : activeTab === 'social' && perms.canSocialPages ? (
              <CaSocialPagesView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                isPreview={isPreview}
                darkMode={darkMode}
                lang={lang}
              />
            ) : null}
          </div>
        )}
      </main>

      {/* Mobile & Tablet Fixed Bottom Tab Bar (thumb-zone ergonomic nav, borrowed from DirectionApp) */}
      <nav
        aria-label="Navigation mobile CA"
        className={`fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden print:hidden ${
          darkMode
            ? 'border-slate-800/90 bg-[#07111f]/94 text-slate-300'
            : 'border-[#dce4f0] bg-white/94 text-[#42536b] shadow-[0_-6px_22px_rgba(11,58,143,0.08)]'
        }`}
      >
        <div className={`mx-auto grid max-w-2xl ${mobileGridColsCls}`}>
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[58px] cursor-pointer flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold transition-colors duration-150 sm:text-[11px] ${
                  active
                    ? darkMode
                      ? 'text-[#7aa7ff]'
                      : 'text-[#0b3a8f]'
                    : darkMode
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-[#5b6b82] hover:text-[#0a192f]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute top-0 h-0.5 rounded-full transition-all duration-150 ${
                    active
                      ? darkMode
                        ? 'w-8 bg-[#7aa7ff]'
                        : 'w-8 bg-[#0b3a8f]'
                      : 'w-0 bg-transparent'
                  }`}
                />
                <span className="relative inline-flex">
                  <Icon className="h-[20px] w-[20px]" aria-hidden="true" />
                  {item.count !== undefined && (
                    <span className="absolute -end-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[9px] font-bold leading-4 text-white tabular-nums">
                      {item.count > 99 ? '99+' : item.count}
                    </span>
                  )}
                </span>
                <span className="max-w-full truncate whitespace-nowrap">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {selectedRecord && (
        <CaTreatmentModal
          record={selectedRecord}
          canTreat={perms.canTreat}
          canViewHistory={perms.canViewHistory}
          isPreview={isPreview}
          darkMode={darkMode}
          lang={lang}
          onClose={() => setSelectedRecord(null)}
          onTreated={handleRecordTreated}
        />
      )}
    </div>
  );
};
