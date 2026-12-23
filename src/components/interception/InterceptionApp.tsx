import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import {
  BarChart3,
  Bell,
  FileText,
  Home,
  KeyRound,
  LogOut,
  Map as MapIcon,
  Menu,
  Moon,
  Plus,
  Radio,
  RefreshCw,
  Share2,
  Sun,
  Table2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import type {
  AnomalyDomainMeta,
  AnomalyGroupMeta,
  AnomalyRecord,
  AnomalyTypeMeta,
  EpicMeta,
  NotificationRecord,
  SocialPageRecord,
  WeekMeta,
} from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { getCalendarWeeks, getCurrentWeekId } from '../../utils/weekCalendar';
import { DirectionBackdrop } from '../direction/DirectionBackdrop';
import { SocialPagesView } from '../SocialPagesView';
import { AnomalySideDrawer } from './AnomalySideDrawer';
import {
  InterceptionFormView,
  type InterceptionPrefill,
} from './InterceptionFormView';
import { InterceptionHomeView } from './InterceptionHomeView';
import { InterceptionMapView } from './InterceptionMapView';
import {
  InterceptionRegistryView,
  type RegistryStateFilter,
} from './InterceptionRegistryView';
import { InterceptionStatsView } from './InterceptionStatsView';
import { InterceptionSynthesisView } from './InterceptionSynthesisView';
import {
  getInterceptInputClass,
  getInterceptionVisualState,
} from './stateStyles';

type InterceptionTab =
  | 'home'
  | 'stats'
  | 'registry'
  | 'map'
  | 'synthesis'
  | 'pages';

interface InterceptionAppProps {
  darkMode: boolean;
  onToggleTheme: () => void;
  onExitPreview?: () => void;
}

export const InterceptionApp: React.FC<InterceptionAppProps> = ({
  darkMode,
  onToggleTheme,
  onExitPreview,
}) => {
  const { user, logout } = useAuth();
  const { t, lang, setLang, dir } = useI18n();
  const isAr = lang === 'ar';
  const prefersReduced = useReducedMotion();

  const [activeTab, setActiveTab] = useState<InterceptionTab>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search);
      const hasStatParam = Array.from(p.keys()).some((k) => k.startsWith('stat_'));
      if (hasStatParam) return 'stats';
    }
    return 'home';
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [socialPages, setSocialPages] = useState<SocialPageRecord[]>([]);
  const [groups, setGroups] = useState<AnomalyGroupMeta[]>([]);
  const [domains, setDomains] = useState<AnomalyDomainMeta[]>([]);
  const [anomalyTypes, setAnomalyTypes] = useState<AnomalyTypeMeta[]>([]);
  const [epics, setEpics] = useState<EpicMeta[]>([]);
  const [weeks, setWeeks] = useState<WeekMeta[]>([]);

  const [selectedAnomaly, setSelectedAnomaly] = useState<AnomalyRecord | null>(
    null
  );
  const [registryStateFilter, setRegistryStateFilter] =
    useState<RegistryStateFilter>('all');
  const [registryPageIdFilter, setRegistryPageIdFilter] = useState('');
  const [registryUnlocatedOnly, setRegistryUnlocatedOnly] = useState(false);

  // Floating blurred modal for "Nouvelle interception"
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [formPrefill, setFormPrefill] = useState<InterceptionPrefill | null>(
    null
  );

  // Notifications popover
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Mobile "Plus" drawer
  const [moreOpen, setMoreOpen] = useState(false);

  // Password modal
  const [pwdOpen, setPwdOpen] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdError, setPwdError] = useState<string | null>(null);
  const [pwdBusy, setPwdBusy] = useState(false);

  const showToast = useCallback(
    (kind: 'success' | 'error', text: string) => {
      setToast({ kind, text });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Body scroll lock & Escape key for floating modals
  useEffect(() => {
    if (!createModalOpen && !pwdOpen && !moreOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (createModalOpen) setCreateModalOpen(false);
        else if (pwdOpen) setPwdOpen(false);
        else if (moreOpen) setMoreOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [createModalOpen, pwdOpen, moreOpen]);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      const [anomRes, pagesRes, refRes, notifRes] = await Promise.all([
        api.listAnomalies(),
        api.listSocialPages(),
        api.getReferentiel(),
        api.listNotifications({ limit: 25 }).catch(() => ({
          notifications: [],
          unreadCount: 0,
        })),
      ]);
      setAnomalies(anomRes.anomalies);
      setSocialPages(pagesRes.pages);
      setGroups((refRes.groups || []) as AnomalyGroupMeta[]);
      setDomains((refRes.domains || []) as unknown as AnomalyDomainMeta[]);
      setAnomalyTypes((refRes.anomalyTypes || []) as unknown as AnomalyTypeMeta[]);
      setEpics((refRes.epics || []) as unknown as EpicMeta[]);
      const extraWeekIds = Array.from(
        new Set([
          ...(refRes.weeks || []).map((w) => w.id),
          ...anomRes.anomalies.map((a) => a.week).filter(Boolean),
        ])
      );
      setWeeks(getCalendarWeeks(new Date(), extraWeekIds));
      setNotifications(notifRes.notifications || []);
      setUnreadCount(notifRes.unreadCount || 0);
    } catch (err) {
      setLoadError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de charger les données.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const currentWeekId = useMemo(
    () => weeks.find((w) => w.isCurrent)?.id || getCurrentWeekId(),
    [weeks]
  );

  const currentWeekLabel = useMemo(
    () => weeks.find((w) => w.isCurrent)?.label || currentWeekId,
    [weeks, currentWeekId]
  );

  const pendingInterceptionCount = useMemo(
    () =>
      anomalies.filter(
        (a) => getInterceptionVisualState(a) === 'interception'
      ).length,
    [anomalies]
  );

  const openCreateModal = useCallback((prefill?: InterceptionPrefill | null) => {
    if (prefill) setFormPrefill(prefill);
    setMoreOpen(false);
    setNotifOpen(false);
    setCreateModalOpen(true);
  }, []);

  const handleAddSocialPage = async (
    page: Omit<SocialPageRecord, 'id' | 'createdAt'>
  ) => {
    try {
      await api.createSocialPage(page);
      showToast(
        'success',
        isAr
          ? 'تمت إضافة الصفحة الاجتماعية بنجاح.'
          : 'Page sociale ajoutée avec succès.'
      );
      await loadData(true);
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError
          ? err.message
          : isAr
            ? 'تعذرت إضافة الصفحة.'
            : "Impossible d'ajouter la page sociale."
      );
    }
  };

  const handleOpenNotifPanel = async () => {
    setNotifOpen((prev) => !prev);
    if (!notifOpen) {
      try {
        const res = await api.listNotifications({ limit: 25 });
        setNotifications(res.notifications || []);
        setUnreadCount(res.unreadCount || 0);
      } catch {
        // ignore transient refresh errors
      }
    }
  };

  const handleMarkNotifRead = async (id: number) => {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, readAt: new Date().toISOString() } : n
        )
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdBusy(true);
    try {
      await api.changePassword(currentPwd, newPwd);
      setPwdOpen(false);
      setCurrentPwd('');
      setNewPwd('');
      showToast(
        'success',
        isAr
          ? 'تم تحديث كلمة المرور بنجاح.'
          : 'Mot de passe mis à jour avec succès.'
      );
    } catch (err) {
      setPwdError(
        err instanceof ApiError
          ? err.message
          : isAr
            ? 'تعذر تغيير كلمة المرور.'
            : 'Impossible de changer le mot de passe.'
      );
    } finally {
      setPwdBusy(false);
    }
  };

  // Statistics placed FIRST right after Accueil per user request
  const navItems: Array<{
    id: InterceptionTab;
    labelFr: string;
    labelAr: string;
    Icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'home', labelFr: 'Accueil', labelAr: 'الاستقبال', Icon: Home },
    {
      id: 'stats',
      labelFr: 'Statistiques',
      labelAr: 'الإحصائيات',
      Icon: BarChart3,
    },
    {
      id: 'registry',
      labelFr: 'Registre',
      labelAr: 'السجل',
      Icon: Table2,
      badge: pendingInterceptionCount > 0 ? pendingInterceptionCount : undefined,
    },
    { id: 'map', labelFr: 'Carte', labelAr: 'الخريطة', Icon: MapIcon },
    { id: 'synthesis', labelFr: 'Synthèse', labelAr: 'الملخص', Icon: FileText },
    {
      id: 'pages',
      labelFr: 'Pages sociales',
      labelAr: 'الصفحات الاجتماعية',
      Icon: Share2,
    },
  ];

  const activeNavMeta =
    navItems.find((item) => item.id === activeTab) || navItems[0];

  const sidebarCls = darkMode
    ? 'border-white/[0.08] bg-[#061121]/82 backdrop-blur-xl text-slate-50'
    : 'border-slate-200/90 bg-white/86 backdrop-blur-xl text-slate-950';
  const headerCls = darkMode
    ? 'border-white/[0.08] bg-[#061121]/78 backdrop-blur-xl'
    : 'border-slate-200/90 bg-white/84 backdrop-blur-xl';
  const mobileBarCls = darkMode
    ? 'border-white/[0.1] bg-[#061121]/90 backdrop-blur-xl'
    : 'border-slate-200/90 bg-white/92 backdrop-blur-xl';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const iconBtnCls = darkMode
    ? 'border-white/[0.12] bg-white/[0.04] text-slate-200 hover:bg-white/[0.1] hover:border-white/[0.22]'
    : 'border-slate-200/90 bg-white/90 text-slate-700 hover:bg-slate-100';

  const navigateTab = useCallback((tab: InterceptionTab) => {
    setActiveTab(tab);
    setMoreOpen(false);
    setNotifOpen(false);
    if (tab !== 'registry') {
      setRegistryPageIdFilter('');
      setRegistryUnlocatedOnly(false);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div
        dir={dir}
        className={`relative isolate flex min-h-dvh w-full min-w-0 overflow-x-clip ${
          darkMode ? 'text-slate-50' : 'text-slate-950'
        }`}
      >
        <DirectionBackdrop isDark={darkMode} />

        {/* Desktop Glass Sidebar */}
        <aside
          className={`sticky top-0 hidden h-dvh border-e lg:flex lg:w-[268px] lg:shrink-0 lg:flex-col ${sidebarCls}`}
        >
          <div
            className={`flex items-center gap-3 border-b px-4 py-4 ${
              darkMode ? 'border-white/[0.08]' : 'border-slate-200/90'
            }`}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#7aa7ff]/35 bg-gradient-to-br from-[#0b3a8f]/45 to-amber-500/20 text-[#a8c8ff] shadow-[0_0_24px_-8px_rgba(122,167,255,0.65)]">
              <Radio className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold tracking-tight">
                {t('roleIntercepteurReseaux')}
              </div>
              <div className={`truncate text-[11px] ${mutedCls}`}>
                {isAr ? 'ولاية الجزائر (16)' : "Wilaya d'Alger (16)"}
              </div>
            </div>
          </div>

          {/* Persistent primary CTA opens floating blurred modal */}
          <div className="px-3.5 pt-4 pb-2.5">
            <motion.button
              type="button"
              whileHover={prefersReduced ? undefined : { y: -1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              onClick={() => openCreateModal(null)}
              className="group relative flex min-h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 px-3 text-xs font-bold text-white shadow-[0_10px_24px_-10px_rgba(245,158,11,0.75)] transition-all duration-150 hover:brightness-110 cursor-pointer"
            >
              <Plus className="h-4 w-4 transition-transform duration-200 group-hover:rotate-90" aria-hidden="true" />
              <span>{isAr ? 'اعتراض جديد' : 'Nouvelle interception'}</span>
            </motion.button>
          </div>

          <nav
            aria-label={isAr ? 'التنقل الرئيسي' : 'Navigation principale'}
            className="flex-1 overflow-y-auto px-3 py-2 space-y-1"
          >
            {navItems.map((item) => {
              const Icon = item.Icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex w-full items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold cursor-pointer transition-colors duration-150 motion-reduce:transition-none ${
                    active
                      ? darkMode
                        ? 'text-white'
                        : 'text-[#0b3a8f]'
                      : darkMode
                        ? 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-950'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="interceptNavPill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className={`absolute inset-0 -z-10 rounded-xl border ${
                        darkMode
                          ? 'border-[#7aa7ff]/30 bg-[linear-gradient(120deg,rgba(11,58,143,0.42)_0%,rgba(122,167,255,0.12)_100%)] shadow-[0_6px_20px_-10px_rgba(122,167,255,0.45)]'
                          : 'border-[#0b3a8f]/20 bg-[#0b3a8f]/[0.08]'
                      }`}
                      aria-hidden="true"
                    />
                  )}
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active
                          ? darkMode
                            ? 'text-[#7aa7ff]'
                            : 'text-[#0b3a8f]'
                          : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate">
                      {isAr ? item.labelAr : item.labelFr}
                    </span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`shrink-0 rounded-lg px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums leading-none ${
                        darkMode
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Bottom user section */}
          <div
            className={`border-t p-3 space-y-2.5 ${
              darkMode ? 'border-white/[0.08]' : 'border-slate-200/90'
            }`}
          >
            <div className="px-2">
              <div className="truncate text-xs font-semibold">
                {user?.fullName || '—'}
              </div>
              <div className={`truncate font-mono text-[11px] ${mutedCls}`}>
                @{user?.username}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setLang(isAr ? 'fr' : 'ar')}
                className={`min-h-9 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${iconBtnCls}`}
              >
                {isAr ? 'FR' : 'AR'}
              </button>
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isAr ? 'تبديل المظهر' : 'Changer de thème'}
                className={`flex min-h-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${iconBtnCls}`}
              >
                {darkMode ? (
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPwdError(null);
                  setPwdOpen(true);
                }}
                aria-label={isAr ? 'تغيير كلمة المرور' : 'Changer le mot de passe'}
                className={`flex min-h-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${iconBtnCls}`}
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className={`w-full min-h-9 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${iconBtnCls}`}
              >
                {isAr ? 'العودة للإدارة' : 'Retour Admin'}
              </button>
            )}

            <button
              type="button"
              onClick={() => void logout()}
              className={`flex w-full min-h-9 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                darkMode
                  ? 'border-white/[0.12] bg-white/[0.03] text-slate-300 hover:border-rose-500/45 hover:bg-rose-500/10 hover:text-rose-200'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700'
              }`}
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isAr ? 'تسجيل الخروج' : 'Déconnexion'}</span>
            </button>
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Glass Header */}
          <header
            className={`sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b px-4 sm:px-5 lg:h-16 lg:px-6 ${headerCls}`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#7aa7ff]/35 bg-[#0b3a8f]/35 text-[#a8c8ff] lg:hidden">
                <Radio className="h-4 w-4" aria-hidden="true" />
              </div>
              <h1 className="truncate text-sm font-bold tracking-tight sm:text-base">
                {isAr ? activeNavMeta.labelAr : activeNavMeta.labelFr}
              </h1>
              <span
                className={`hidden whitespace-nowrap rounded-lg border px-2 py-0.5 font-mono text-[11px] sm:inline-flex ${
                  darkMode
                    ? 'border-white/[0.1] bg-white/[0.04] text-slate-300'
                    : 'border-slate-200 bg-slate-100/80 text-slate-600'
                }`}
              >
                {currentWeekLabel}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {pendingInterceptionCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRegistryStateFilter('interception');
                    setRegistryPageIdFilter('');
                    setRegistryUnlocatedOnly(false);
                    navigateTab('registry');
                  }}
                  className={`hidden xl:inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                    darkMode
                      ? 'border-amber-500/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
                      : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{pendingInterceptionCount}</span>
                  <span>{isAr ? 'بانتظار الدراجة' : 'en attente'}</span>
                </button>
              )}

              {/* Mobile & Tablet primary floating-modal trigger */}
              <button
                type="button"
                onClick={() => openCreateModal(null)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 px-3 text-xs font-bold text-white shadow-[0_6px_18px_-8px_rgba(245,158,11,0.7)] hover:brightness-110 active:scale-95 transition-all cursor-pointer lg:hidden"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">
                  {isAr ? 'اعتراض' : 'Interception'}
                </span>
              </button>

              <button
                type="button"
                disabled={refreshing}
                onClick={() => void loadData(true)}
                aria-label={isAr ? 'تحديث' : 'Actualiser'}
                className={`flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${iconBtnCls}`}
              >
                <RefreshCw
                  className={`h-4 w-4 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {/* Notifications bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => void handleOpenNotifPanel()}
                  aria-label={isAr ? 'الإشعارات' : 'Notifications'}
                  className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors cursor-pointer ${iconBtnCls}`}
                >
                  <Bell className="h-4 w-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 font-mono text-[10px] font-bold text-white shadow">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {notifOpen && (
                    <motion.div
                      initial={prefersReduced ? false : { opacity: 0, y: 6, scale: 0.97 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={prefersReduced ? undefined : { opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                      className={`absolute end-0 top-11 z-40 w-80 max-w-[90vw] overflow-hidden rounded-2xl border shadow-2xl backdrop-blur-xl ${
                        darkMode
                          ? 'border-white/[0.12] bg-[#08172b]/94 text-slate-100'
                          : 'border-slate-200 bg-white/96 text-slate-950'
                      }`}
                    >
                      <div
                        className={`flex items-center justify-between border-b px-4 py-3 ${
                          darkMode ? 'border-white/[0.08]' : 'border-slate-200'
                        }`}
                      >
                        <span className="text-xs font-bold">
                          {isAr ? 'الإشعارات' : 'Notifications'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          aria-label={isAr ? 'إغلاق' : 'Fermer'}
                          className={`rounded-lg p-1 ${mutedCls} hover:bg-white/10 cursor-pointer`}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="max-h-80 overflow-y-auto">
                        {notifications.length === 0 ? (
                          <p className={`px-4 py-7 text-center text-xs ${mutedCls}`}>
                            {isAr ? 'لا توجد إشعارات.' : 'Aucune notification.'}
                          </p>
                        ) : (
                          <ul
                            className={`divide-y ${
                              darkMode ? 'divide-white/[0.07]' : 'divide-slate-200/80'
                            }`}
                          >
                            {notifications.map((n) => (
                              <li key={n.id}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (!n.readAt) void handleMarkNotifRead(n.id);
                                    if (n.entityId) {
                                      const match = anomalies.find(
                                        (a) => a.id === n.entityId
                                      );
                                      if (match) {
                                        setSelectedAnomaly(match);
                                        setNotifOpen(false);
                                      }
                                    }
                                  }}
                                  className={`block w-full px-4 py-3 text-start text-xs transition-colors cursor-pointer ${
                                    !n.readAt
                                      ? darkMode
                                        ? 'bg-[#7aa7ff]/10 hover:bg-[#7aa7ff]/15'
                                        : 'bg-sky-50/80 hover:bg-sky-50'
                                      : darkMode
                                        ? 'hover:bg-white/[0.04]'
                                        : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="font-semibold">{n.title}</div>
                                  <div className={`mt-0.5 text-[11px] ${mutedCls}`}>
                                    {n.body}
                                  </div>
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </header>

          {/* Main View */}
          <main className="flex-1 px-3.5 py-5 pb-24 sm:px-5 lg:px-6 lg:py-6 lg:pb-10">
            <div className="mx-auto max-w-7xl space-y-4">
              <AnimatePresence>
                {toast && (
                  <motion.div
                    initial={prefersReduced ? false : { opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
                    transition={{ duration: 0.18 }}
                    role="status"
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold backdrop-blur-md shadow-lg ${
                      toast.kind === 'success'
                        ? darkMode
                          ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                          : 'border-emerald-300 bg-emerald-50/95 text-emerald-900'
                        : darkMode
                          ? 'border-rose-400/35 bg-rose-500/15 text-rose-200'
                          : 'border-rose-300 bg-rose-50/95 text-rose-900'
                    }`}
                  >
                    <span>{toast.text}</span>
                    <button
                      type="button"
                      onClick={() => setToast(null)}
                      className="cursor-pointer opacity-75 hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              {loadError && (
                <div
                  role="alert"
                  className={`rounded-2xl border px-4 py-3 text-xs backdrop-blur-md ${
                    darkMode
                      ? 'border-rose-400/40 bg-rose-500/12 text-rose-200'
                      : 'border-rose-300 bg-rose-50 text-rose-900'
                  }`}
                >
                  {loadError}
                </div>
              )}

              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                >
                  {activeTab === 'home' && (
                    <InterceptionHomeView
                      anomalies={anomalies}
                      weeks={weeks}
                      currentUserId={user?.id || 0}
                      darkMode={darkMode}
                      isAr={isAr}
                      loading={loading}
                      onSelectAnomaly={setSelectedAnomaly}
                      onGoToCreate={() => openCreateModal(null)}
                      onGoToTab={(tab) => navigateTab(tab)}
                      onGoToRegistryWithState={(state) => {
                        setRegistryStateFilter(state);
                        setRegistryPageIdFilter('');
                        setRegistryUnlocatedOnly(false);
                        navigateTab('registry');
                      }}
                    />
                  )}

                  {activeTab === 'stats' && (
                    <InterceptionStatsView
                      anomalies={anomalies}
                      weeks={weeks}
                      domains={domains}
                      anomalyTypes={anomalyTypes}
                      epics={epics}
                      socialPages={socialPages}
                      darkMode={darkMode}
                      isAr={isAr}
                      onSelectAnomaly={setSelectedAnomaly}
                      onGoToRegistry={() => {
                        setRegistryStateFilter('all');
                        setRegistryPageIdFilter('');
                        setRegistryUnlocatedOnly(false);
                        navigateTab('registry');
                      }}
                    />
                  )}

                  {activeTab === 'registry' && (
                    <InterceptionRegistryView
                      anomalies={anomalies}
                      domains={domains}
                      epics={epics}
                      socialPages={socialPages}
                      currentUserId={user?.id || 0}
                      darkMode={darkMode}
                      isAr={isAr}
                      loading={loading}
                      initialStateFilter={registryStateFilter}
                      initialPageIdFilter={registryPageIdFilter}
                      initialUnlocatedOnly={registryUnlocatedOnly}
                      onSelectAnomaly={setSelectedAnomaly}
                    />
                  )}

                  {activeTab === 'map' && (
                    <InterceptionMapView
                      anomalies={anomalies}
                      weeks={weeks}
                      domains={domains}
                      anomalyTypes={anomalyTypes}
                      epics={epics}
                      darkMode={darkMode}
                      isAr={isAr}
                      onSelectAnomaly={setSelectedAnomaly}
                      onInspectUnlocatedInterceptions={() => {
                        setRegistryStateFilter('interception');
                        setRegistryPageIdFilter('');
                        setRegistryUnlocatedOnly(true);
                        navigateTab('registry');
                      }}
                    />
                  )}

                  {activeTab === 'synthesis' && (
                    <InterceptionSynthesisView
                      anomalies={anomalies}
                      socialPages={socialPages}
                      weeks={weeks}
                      darkMode={darkMode}
                      isAr={isAr}
                      onSelectAnomaly={setSelectedAnomaly}
                      onGoToRegistry={() => {
                        setRegistryStateFilter('all');
                        setRegistryPageIdFilter('');
                        setRegistryUnlocatedOnly(false);
                        navigateTab('registry');
                      }}
                    />
                  )}

                  {activeTab === 'pages' && (
                    <SocialPagesView
                      weekLabel={currentWeekLabel}
                      pages={socialPages}
                      weekAnomalies={anomalies}
                      onAddPage={(page) => void handleAddSocialPage(page)}
                      onUpdatePage={() => {
                        // Reserved to admin
                      }}
                      onDeletePage={() => {
                        // Reserved to admin
                      }}
                      onCreateAnomalyFromPage={(prefill) => {
                        openCreateModal({
                          sourcePageId: prefill.sourcePageId,
                          sourcePlatform: prefill.sourcePlatform,
                          sourceUrl: prefill.sourceUrl,
                          circonscription: prefill.circonscription,
                          commune: prefill.commune,
                        });
                      }}
                      onInspectPageInRegistry={(pageId) => {
                        setRegistryStateFilter('all');
                        setRegistryPageIdFilter(pageId);
                        setRegistryUnlocatedOnly(false);
                        navigateTab('registry');
                      }}
                      readOnlyActions
                      darkMode={darkMode}
                      showInterceptionStats
                      createActionLabel={isAr ? 'اعتراض' : 'Interception'}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            </div>
          </main>
        </div>

        {/* Mobile Bottom Navigation Bar — Stats right beside Accueil + center floating modal CTA */}
        <nav
          aria-label={isAr ? 'شريط التنقل السفلي' : 'Navigation mobile'}
          className={`fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] lg:hidden ${mobileBarCls}`}
        >
          {(
            [
              { id: 'home', Icon: Home, fr: 'Accueil', ar: 'الرئيسية' },
              { id: 'stats', Icon: BarChart3, fr: 'Stats', ar: 'إحصائيات' },
            ] as const
          ).map((item) => {
            const Icon = item.Icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                  active
                    ? darkMode
                      ? 'text-[#7aa7ff]'
                      : 'text-[#0b3a8f]'
                    : mutedCls
                }`}
              >
                {active && (
                  <span
                    className={`absolute top-0 h-0.5 w-8 rounded-full ${
                      darkMode ? 'bg-[#7aa7ff]' : 'bg-[#0b3a8f]'
                    }`}
                    aria-hidden="true"
                  />
                )}
                <Icon className="h-[19px] w-[19px]" aria-hidden="true" />
                <span>{isAr ? item.ar : item.fr}</span>
              </button>
            );
          })}

          {/* Center floating "+ Interception" modal button */}
          <button
            type="button"
            onClick={() => openCreateModal(null)}
            aria-label={isAr ? 'اعتراض جديد' : 'Nouvelle interception'}
            className="flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-amber-500 cursor-pointer"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow-[0_6px_16px_-6px_rgba(245,158,11,0.85)]">
              <Plus className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => navigateTab('registry')}
            className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
              activeTab === 'registry'
                ? darkMode
                  ? 'text-[#7aa7ff]'
                  : 'text-[#0b3a8f]'
                : mutedCls
            }`}
          >
            {activeTab === 'registry' && (
              <span
                className={`absolute top-0 h-0.5 w-8 rounded-full ${
                  darkMode ? 'bg-[#7aa7ff]' : 'bg-[#0b3a8f]'
                }`}
                aria-hidden="true"
              />
            )}
            <Table2 className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>{isAr ? 'السجل' : 'Registre'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex min-h-[58px] flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${mutedCls}`}
          >
            <Menu className="h-[19px] w-[19px]" aria-hidden="true" />
            <span>{isAr ? 'المزيد' : 'Plus'}</span>
          </button>
        </nav>

        {/* FLOATING BLURRED MODAL: Nouvelle Interception */}
        <AnimatePresence>
          {createModalOpen && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0 }}
              transition={{ duration: 0.18 }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="intercept-modal-title"
              onClick={(e) => {
                if (e.target === e.currentTarget) setCreateModalOpen(false);
              }}
              className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-md sm:items-center sm:p-4"
            >
              <motion.div
                initial={
                  prefersReduced
                    ? false
                    : { opacity: 0, scale: 0.94, y: 20 }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  prefersReduced
                    ? undefined
                    : { opacity: 0, scale: 0.95, y: 14 }
                }
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                className={`flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-3xl border shadow-[0_28px_80px_-20px_rgba(0,0,0,0.75)] sm:rounded-3xl ${
                  darkMode
                    ? 'border-white/[0.14] bg-[#081629]/92 backdrop-blur-2xl text-slate-50'
                    : 'border-slate-200 bg-white/95 backdrop-blur-2xl text-slate-950'
                }`}
              >
                <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
                  <span
                    className={`h-1 w-10 rounded-full ${
                      darkMode ? 'bg-white/25' : 'bg-slate-300'
                    }`}
                  />
                </div>
                <InterceptionFormView
                  anomalies={anomalies}
                  socialPages={socialPages}
                  groups={groups}
                  domains={domains}
                  anomalyTypes={anomalyTypes}
                  epics={epics}
                  currentWeekId={currentWeekId}
                  prefill={formPrefill}
                  darkMode={darkMode}
                  isAr={isAr}
                  inModal
                  onClose={() => setCreateModalOpen(false)}
                  onCreated={async () => {
                    showToast(
                      'success',
                      isAr
                        ? 'تم تسجيل الاعتراض وإشعار المفتش.'
                        : 'Interception enregistrée et scooter notifié.'
                    );
                    await loadData(true);
                  }}
                  onViewInRegistry={(anomaly) => {
                    setCreateModalOpen(false);
                    setSelectedAnomaly(anomaly);
                    setRegistryStateFilter('interception');
                    navigateTab('registry');
                  }}
                  onClearPrefill={() => setFormPrefill(null)}
                />
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Mobile More Drawer (blurred glass sheet) */}
        <AnimatePresence>
          {moreOpen && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0 }}
              className="fixed inset-0 z-50 flex items-end lg:hidden"
            >
              <div
                className="fixed inset-0 bg-slate-950/60 backdrop-blur-md"
                onClick={() => setMoreOpen(false)}
              />
              <motion.div
                initial={prefersReduced ? false : { y: '100%' }}
                animate={{ y: 0 }}
                exit={prefersReduced ? undefined : { y: '100%' }}
                transition={{ type: 'spring', stiffness: 360, damping: 34 }}
                className={`relative z-10 w-full rounded-t-3xl border-t p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] space-y-2 backdrop-blur-2xl ${
                  darkMode
                    ? 'border-white/[0.12] bg-[#081629]/95 text-slate-100'
                    : 'border-slate-200 bg-white/95 text-slate-950'
                }`}
              >
                <div className="mx-auto mb-1 h-1 w-10 rounded-full bg-slate-400/40" aria-hidden="true" />
                <div className="flex items-center justify-between pb-2">
                  <span className="text-sm font-bold">
                    {user?.fullName || t('roleIntercepteurReseaux')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMoreOpen(false)}
                    className="rounded-xl p-2 cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {(
                  [
                    { id: 'map', Icon: MapIcon, fr: 'Carte satellite', ar: 'الخريطة' },
                    { id: 'synthesis', Icon: FileText, fr: 'Synthèse', ar: 'الملخص' },
                    { id: 'pages', Icon: Share2, fr: 'Pages sociales', ar: 'الصفحات الاجتماعية' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTab(item.id)}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 text-xs font-semibold cursor-pointer ${
                      darkMode ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-100'
                    }`}
                  >
                    <item.Icon className="h-4 w-4 text-[#7aa7ff]" aria-hidden="true" />
                    <span>{isAr ? item.ar : item.fr}</span>
                  </button>
                ))}
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setLang(isAr ? 'fr' : 'ar')}
                    className={`min-h-10 rounded-xl border text-xs font-bold cursor-pointer ${iconBtnCls}`}
                  >
                    {isAr ? 'FR' : 'AR'}
                  </button>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className={`flex min-h-10 items-center justify-center rounded-xl border cursor-pointer ${iconBtnCls}`}
                  >
                    {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      setPwdOpen(true);
                    }}
                    className={`flex min-h-10 items-center justify-center rounded-xl border cursor-pointer ${iconBtnCls}`}
                  >
                    <KeyRound className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-semibold text-rose-400 cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>{isAr ? 'تسجيل الخروج' : 'Déconnexion'}</span>
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Read-only Detail Side Drawer */}
        <AnomalySideDrawer
          anomaly={selectedAnomaly}
          darkMode={darkMode}
          isAr={isAr}
          domains={domains}
          socialPages={socialPages}
          onClose={() => setSelectedAnomaly(null)}
        />

        {/* Change Password Modal (blurred glass) */}
        <AnimatePresence>
          {pwdOpen && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReduced ? undefined : { opacity: 0 }}
              className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md"
              role="dialog"
              aria-modal="true"
              onClick={(e) => {
                if (e.target === e.currentTarget) setPwdOpen(false);
              }}
            >
              <motion.form
                initial={prefersReduced ? false : { opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, scale: 0.95, y: 8 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                onSubmit={handleChangePassword}
                className={`relative z-10 w-full max-w-sm rounded-3xl border p-6 space-y-4 backdrop-blur-2xl shadow-2xl ${
                  darkMode
                    ? 'border-white/[0.14] bg-[#081629]/94 text-slate-100'
                    : 'border-slate-200 bg-white/96 text-slate-950'
                }`}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">
                    {isAr ? 'تغيير كلمة المرور' : 'Changer le mot de passe'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setPwdOpen(false)}
                    className="rounded-lg p-1.5 cursor-pointer hover:bg-white/10"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    {isAr ? 'كلمة المرور الحالية' : 'Mot de passe actuel'}
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPwd}
                    onChange={(e) => setCurrentPwd(e.target.value)}
                    className={`w-full ${getInterceptInputClass(darkMode)}`}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium">
                    {isAr ? 'كلمة المرور الجديدة' : 'Nouveau mot de passe'}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPwd}
                    onChange={(e) => setNewPwd(e.target.value)}
                    className={`w-full ${getInterceptInputClass(darkMode)}`}
                  />
                </div>
                {pwdError && (
                  <p className="text-xs text-rose-400">{pwdError}</p>
                )}
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="w-full min-h-10 rounded-xl bg-gradient-to-r from-[#0b3a8f] to-[#1d4ed8] text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  {pwdBusy
                    ? isAr
                      ? 'جارٍ التحديث...'
                      : 'Mise à jour...'
                    : isAr
                      ? 'حفظ'
                      : 'Enregistrer'}
                </button>
              </motion.form>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
};
