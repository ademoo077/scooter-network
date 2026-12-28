import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  BarChart3,
  CalendarRange,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Globe,
  HelpCircle,
  KeyRound,
  Loader2,
  LogOut,
  Palette,
  ClipboardList,
  LayoutDashboard,
  ListTodo,
  MapPin,
  Menu,
  Settings,
  Plus,
  Printer,
  Moon,
  RefreshCw,
  Compass,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import type { StandardSectionId } from './components/A4ReportView';
import type { AdminSubTab } from './components/AdminConsoleView';
import type { AnomalyModalTab } from './components/AnomalyDetailModal';
import type { RegistryFilters } from './components/AnomalyRegistryView';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { ScooterLogo } from './components/ScooterLogo';
import { WilayaLogo } from './components/WilayaLogo';
import { CommandHero } from './components/CommandHero';
import { LoginScreen } from './components/LoginScreen';
import type {
  AnomalyModalPrefill,
  CreateAnomalyResult,
} from './components/NewAnomalyModal';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';
import { NotificationCenter } from './components/NotificationCenter';
import {
  PlatformSidebar,
  SidebarNavGroup,
} from './components/PlatformSidebar';
import type { ScooterTab } from './components/ScooterWorkspace';
import { WeeklySummaryCard } from './components/WeeklySummaryCard';
import {
  CookieConsentPreference,
  loadConsentPreference,
  trackAnalyticsEvent,
  updatePageSeoMetadata,
} from './utils/consentAndAnalytics';

const AnomalyDetailModal = lazy(() =>
  import('./components/AnomalyDetailModal').then((m) => ({
    default: m.AnomalyDetailModal,
  }))
);
const CaApp = lazy(() =>
  import('./components/ca/CaApp').then((m) => ({
    default: m.CaApp,
  }))
);
const DrilldownDrawer = lazy(() =>
  import('./components/DrilldownDrawer').then((m) => ({
    default: m.DrilldownDrawer,
  }))
);
const ForcePasswordChangeModal = lazy(() =>
  import('./components/ForcePasswordChangeModal').then((m) => ({
    default: m.ForcePasswordChangeModal,
  }))
);
const NewAnomalyModal = lazy(() =>
  import('./components/NewAnomalyModal').then((m) => ({
    default: m.NewAnomalyModal,
  }))
);
const StatsConfigPanel = lazy(() =>
  import('./components/StatsConfigPanel').then((m) => ({
    default: m.StatsConfigPanel,
  }))
);
const SynthesisCustomizerPanel = lazy(() =>
  import('./components/SynthesisCustomizerPanel').then((m) => ({
    default: m.SynthesisCustomizerPanel,
  }))
);
const A4ReportView = lazy(() =>
  import('./components/A4ReportView').then((m) => ({ default: m.A4ReportView }))
);
const AdminConsoleView = lazy(() =>
  import('./components/AdminConsoleView').then((m) => ({
    default: m.AdminConsoleView,
  }))
);
const AnomalyRegistryView = lazy(() =>
  import('./components/AnomalyRegistryView').then((m) => ({
    default: m.AnomalyRegistryView,
  }))
);
const ChefSectionView = lazy(() =>
  import('./components/ChefSectionView').then((m) => ({
    default: m.ChefSectionView,
  }))
);
const CustomSynthesisView = lazy(() =>
  import('./components/CustomSynthesisView').then((m) => ({
    default: m.CustomSynthesisView,
  }))
);
const EpicPerformanceView = lazy(() =>
  import('./components/EpicPerformanceView').then((m) => ({
    default: m.EpicPerformanceView,
  }))
);
const ExpertWorkspace = lazy(() =>
  import('./components/ExpertWorkspace').then((m) => ({
    default: m.ExpertWorkspace,
  }))
);
const DirectionApp = lazy(() =>
  import('./components/direction/DirectionApp').then((m) => ({
    default: m.DirectionApp,
  }))
);
const InterceptionApp = lazy(() =>
  import('./components/interception/InterceptionApp').then((m) => ({
    default: m.InterceptionApp,
  }))
);
const LegalDocumentView = lazy(() =>
  import('./components/LegalDocumentView').then((m) => ({
    default: m.LegalDocumentView,
  }))
);
const NotFoundView = lazy(() =>
  import('./components/NotFoundView').then((m) => ({
    default: m.NotFoundView,
  }))
);
const SatellitePointsNoirsView = lazy(() =>
  import('./components/SatellitePointsNoirsView').then((m) => ({
    default: m.SatellitePointsNoirsView,
  }))
);
const ScooterWorkspace = lazy(() =>
  import('./components/ScooterWorkspace').then((m) => ({
    default: m.ScooterWorkspace,
  }))
);
const SocialPagesView = lazy(() =>
  import('./components/SocialPagesView').then((m) => ({
    default: m.SocialPagesView,
  }))
);
import { useAuth } from './context/AuthContext';
import { useRealtimeNotifications } from './hooks/useRealtimeNotifications';
import { useI18n } from './i18n';
import {
  AnomalyRecord,
  AnomalyTypeId,
  CirconscriptionId,
  EpicCode,
  FilterDimension,
  NotificationRecord,
  ReportExportFormat,
  ReportSectionKey,
  SocialPageRecord,
  SocialPlatform,
  SynthesisCustomConfig,
  SynthesisPreset,
  WeekId,
} from './types/anomaly';
import {
  applySynthesisScopeFilters,
  CalendarDatePreset,
  computeCustomSynthesis,
  computeReportForDateRange,
  computeReportForWeeks,
  computeWeeklyReport,
  createDefaultCustomSynthesisConfig,
  exportAnomaliesCsv,
  filterRecordsByDateRange,
  getCalendarPresetRange,
  normalizeSynthesisCustomConfig,
  SynthesisScopeFilter,
} from './utils/aggregateReport';
import {
  formatTodayFr,
  getCalendarWeeks,
  getCurrentWeekId,
  isValidWeekId,
} from './utils/weekCalendar';
import { api, ApiError, isOfflineNetworkError } from './utils/api';
import {
  buildCrossTabReport,
  downloadCrossTabReport,
} from './utils/crossStats';
import {
  loadOfflineAnomalies,
  loadOfflineSocialPages,
  saveOfflineAnomalies,
  saveOfflineSocialPages,
} from './utils/offlineCache';
import {
  applyPendingOpsToAnomalies,
  enqueueOfflineOp,
  useOfflineQueue,
} from './utils/offlineQueue';
import {
  applyPrintPageStyle,
  PAPER_DIMENSIONS,
  PrintPaperFormat,
} from './utils/printFormat';

type ActiveTab =
  | 'report'
  | 'satellite'
  | 'registry'
  | 'epic'
  | 'social'
  | 'chef'
  | 'expert'
  | 'admin';

const DEFAULT_FILTERS: RegistryFilters = {
  search: '',
  status: 'all',
  priority: 'all',
  circonscription: 'all',
  commune: 'all',
  groupe: 'all',
  domaine: 'all',
  type: 'all',
  epic: 'all',
  origin: 'all',
  sourcePageId: 'all',
  validationStatus: 'all',
};

const SYNTHESIS_CONFIG_STORAGE_KEY = 'wilaya_synthesis_config_v1';
const SYNTHESIS_PRESETS_STORAGE_KEY = 'wilaya_synthesis_presets_v1';

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(',');
  const mimeMatch = meta?.match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(b64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

function ThemeToggle({
  dark,
  onToggle,
  label,
}: {
  dark: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      title={label}
      className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-line bg-surface text-muted hover:bg-canvas-soft hover:text-primary cursor-pointer transition-colors"
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}

export default function App() {
  const {
    user,
    scope,
    settings,
    loading: authLoading,
    bootstrapAccounts,
    clearBootstrapAccounts,
    logout,
  } = useAuth();
  const allowOfflineQueue = settings?.allowOfflineQueue ?? true;
  const { lang, toggleLang, t } = useI18n();
  const reduceMotion = useReducedMotion();
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('wilaya_theme_v1');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    const themeColor = darkMode ? '#07111f' : '#0f766e';
    document
      .querySelectorAll('meta[name="theme-color"]')
      .forEach((meta) => meta.setAttribute('content', themeColor));
    try {
      localStorage.setItem('wilaya_theme_v1', darkMode ? 'dark' : 'light');
    } catch {
      /* storage may be unavailable in private mode */
    }
  }, [darkMode]);

  const normalizeRoutePath = (raw: string): string => {
    const cleaned = raw.replace(/\/+$/, '') || '/';
    return cleaned === '/index.html' ? '/' : cleaned;
  };

  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined'
      ? normalizeRoutePath(window.location.pathname)
      : '/'
  );

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizeRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigatePath = useCallback((targetPath: string) => {
    const next = normalizeRoutePath(targetPath);
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    setPathname(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const [consentPref, setConsentPref] = useState<CookieConsentPreference | null>(
    () => (typeof window !== 'undefined' ? loadConsentPreference() : null)
  );
  const [consentBannerOpen, setConsentBannerOpen] = useState<boolean>(
    () => typeof window !== 'undefined' && loadConsentPreference() === null
  );

  const isPrivacyRoute = pathname === '/confidentialite';
  const isTermsRoute = pathname === '/conditions';
  const isDirectionRoute = pathname === '/direction';
  const isInterceptionRoute = pathname === '/interception';
  const isCaRoute = pathname === '/ca';
  const isKnownPublicRoute =
    pathname === '/' ||
    isPrivacyRoute ||
    isTermsRoute ||
    isDirectionRoute ||
    isInterceptionRoute ||
    isCaRoute;

  useEffect(() => {
    const isAr = lang === 'ar';
    if (isPrivacyRoute) {
      updatePageSeoMetadata({
        title: isAr
          ? 'سياسة الخصوصية وحماية البيانات · Env Réseaux ولاية الجزائر (16)'
          : "Politique de confidentialité · Env Réseaux Wilaya d'Alger (16)",
        description: isAr
          ? 'سياسة حماية البيانات الشخصية، وملفات تعريف الارتباط التقنية الآمنة، وقياس الاستخدام الداخلي المجهول الهوية على منصة Env Réseaux ولاية الجزائر (16).'
          : "Protection des données, cookies de session sécurisés et mesure d'audience interne sans traceur tiers sur la plateforme Env Réseaux Wilaya d'Alger (16).",
        robots: 'index, follow',
      });
    } else if (isTermsRoute) {
      updatePageSeoMetadata({
        title: isAr
          ? 'الشروط العامة للاستخدام · Env Réseaux ولاية الجزائر (16)'
          : "Conditions générales · Env Réseaux Wilaya d'Alger (16)",
        description: isAr
          ? 'الشروط العامة للولوج، ونطاق المسؤوليات، وضوابط التبليغ وتوثيق الاختلالات البيئية عبر منصة Env Réseaux ولاية الجزائر (16).'
          : "Conditions générales d'accès, périmètres de responsabilité et authenticité des signalements environnementaux de la Wilaya d'Alger (16).",
        robots: 'index, follow',
      });
    } else if (!isKnownPublicRoute) {
      updatePageSeoMetadata({
        title: isAr
          ? 'الصفحة غير موجودة (404) · Env Réseaux ولاية الجزائر (16)'
          : "Page introuvable (404) · Env Réseaux Wilaya d'Alger (16)",
        description: isAr
          ? 'الصفحة المطلوبة غير متوفرة على منصة متابعة البيئة لولاية الجزائر (16).'
          : "La page demandée n'existe pas sur la plateforme de suivi environnemental de la Wilaya d'Alger (16).",
        robots: 'noindex, nofollow',
      });
    } else {
      updatePageSeoMetadata({
        title: isAr
          ? 'Env Réseaux · ولاية الجزائر (16) — المتابعة البيئية والميدانية'
          : "Env Réseaux · Wilaya d'Alger (16) — Pilotage environnemental & terrain",
        description: isAr
          ? 'المنصة الرسمية لمتابعة الاختلالات البيئية وتحديد مواقعها وإعداد الحوصلة الأسبوعية لبلديات ولاية الجزائر (57 بلدية).'
          : "Plateforme officielle de suivi, géolocalisation et synthèse hebdomadaire des anomalies environnementales des 57 communes de la Wilaya d'Alger (16).",
        robots: 'index, follow',
      });
    }
  }, [isPrivacyRoute, isTermsRoute, isKnownPublicRoute, lang]);

  const [serverAnomalies, setServerAnomalies] = useState<AnomalyRecord[]>([]);
  const [socialPages, setSocialPages] = useState<SocialPageRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<{
    message: string;
    location: string;
    coordinates?: { lat: number; lng: number };
    queuedOffline?: boolean;
  } | null>(null);
  const [pendingDuplicateDraft, setPendingDuplicateDraft] = useState<{
    draft: Omit<AnomalyRecord, 'id' | 'reference'>;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!actionSuccess) return;
    const timer = window.setTimeout(() => setActionSuccess(null), 12000);
    return () => window.clearTimeout(timer);
  }, [actionSuccess]);

  const [activeTab, setActiveTab] = useState<ActiveTab>('report');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    const trackedPath =
      pathname === '/' && user ? `/?tab=${activeTab}` : pathname;
    trackAnalyticsEvent({
      eventType: 'page_view',
      path: trackedPath,
    });
  }, [pathname, activeTab, user, consentPref?.analytics]);
  const [fieldTab, setFieldTab] = useState<ScooterTab>(() => {
    if (typeof window === 'undefined') return 'todo';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (
      param === 'todo' ||
      param === 'perimeter' ||
      param === 'pages' ||
      param === 'mine' ||
      param === 'map' ||
      param === 'profile'
    ) {
      return param;
    }
    return 'todo';
  });
  const [shortcutNewReport, setShortcutNewReport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      new URLSearchParams(window.location.search).get('action') === 'new-report'
    );
  });
  const [scooterMobileMode, setScooterMobileMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return (
      new URLSearchParams(window.location.search).get('mode') === 'scooter'
    );
  });
  const [chefViewMode, setChefViewMode] = useState<'field' | 'validation'>(
    'field'
  );
  const [scooterGuideOpen, setScooterGuideOpen] = useState(false);
  const [customSynthesisConfig, setCustomSynthesisConfig] =
    useState<SynthesisCustomConfig>(() => {
      const currentWeek = getCurrentWeekId();
      try {
        const raw = localStorage.getItem(SYNTHESIS_CONFIG_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<SynthesisCustomConfig>;
          const isStaleStaticDefault =
            !parsed.enabled &&
            parsed.dateRangeMode === 'week' &&
            parsed.dateFrom === '2026-11-22' &&
            parsed.dateTo === '2026-11-28' &&
            Array.isArray(parsed.weeks) &&
            parsed.weeks.length === 1 &&
            parsed.weeks[0] === 'S48' &&
            currentWeek !== 'S48';
          if (isStaleStaticDefault) {
            return createDefaultCustomSynthesisConfig(currentWeek);
          }
          return normalizeSynthesisCustomConfig(parsed, currentWeek);
        }
      } catch {
        /* ignore malformed localStorage */
      }
      return createDefaultCustomSynthesisConfig(currentWeek);
    });
  const [selectedWeek, setSelectedWeek] = useState<WeekId>(() => {
    const currentWeek = getCurrentWeekId();
    if (
      customSynthesisConfig.weeks.length === 1 &&
      isValidWeekId(customSynthesisConfig.weeks[0])
    ) {
      return customSynthesisConfig.weeks[0];
    }
    return currentWeek;
  });
  const [synthesisPresets, setSynthesisPresets] = useState<SynthesisPreset[]>(
    () => {
      const currentWeek = getCurrentWeekId();
      try {
        const raw = localStorage.getItem(SYNTHESIS_PRESETS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            return parsed.map((p) => ({
              ...p,
              config: normalizeSynthesisCustomConfig(p?.config, currentWeek),
            }));
          }
        }
      } catch {
        /* ignore malformed localStorage */
      }
      return [];
    }
  );
  const [showStatsConfigPanel, setShowStatsConfigPanel] = useState(false);
  const [showStandardCustomizer, setShowStandardCustomizer] = useState(false);

  useEffect(() => {
    if (
      customSynthesisConfig.dateRangeMode === 'week' &&
      customSynthesisConfig.weeks.length === 1 &&
      customSynthesisConfig.weeks[0] !== selectedWeek
    ) {
      setSelectedWeek(customSynthesisConfig.weeks[0]);
    }
  }, [
    customSynthesisConfig.dateRangeMode,
    customSynthesisConfig.weeks,
    selectedWeek,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SYNTHESIS_CONFIG_STORAGE_KEY,
        JSON.stringify(customSynthesisConfig)
      );
    } catch {
      /* ignore storage errors */
    }
  }, [customSynthesisConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SYNTHESIS_PRESETS_STORAGE_KEY,
        JSON.stringify(synthesisPresets)
      );
    } catch {
      /* ignore storage errors */
    }
  }, [synthesisPresets]);

  const handleSavePreset = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const preset: SynthesisPreset = {
      id: `preset_${Date.now()}`,
      name: clean,
      updatedAt: new Date().toISOString(),
      config: normalizeSynthesisCustomConfig(customSynthesisConfig, selectedWeek),
    };
    setSynthesisPresets((prev) => [preset, ...prev]);
  };

  const handleApplyPreset = (preset: SynthesisPreset) => {
    const normalized = normalizeSynthesisCustomConfig(preset.config, selectedWeek);
    setCustomSynthesisConfig((prev) => ({
      ...normalized,
      enabled: prev.enabled,
    }));
  };

  const handleDeletePreset = (id: string) => {
    setSynthesisPresets((prev) => prev.filter((p) => p.id !== id));
  };
  const [paperFormat, setPaperFormat] = useState<PrintPaperFormat>('a4');
  const [activeDrilldown, setActiveDrilldown] =
    useState<FilterDimension | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);
  const [modalPrefill, setModalPrefill] =
    useState<AnomalyModalPrefill | null>(null);
  const [evidenceRecordId, setEvidenceRecordId] = useState<string | null>(null);
  const [detailModalTab, setDetailModalTab] =
    useState<AnomalyModalTab>('details');
  const [focusedSatelliteId, setFocusedSatelliteId] = useState<string | null>(
    null
  );
  const [registryFilters, setRegistryFilters] =
    useState<RegistryFilters>(DEFAULT_FILTERS);

  const hasAutoSelectedWeekRef = useRef(false);
  // Read through a ref so auto-selecting the latest week does not recreate
  // refreshData and trigger a second full reload.
  const customSynthesisConfigRef = useRef(customSynthesisConfig);
  customSynthesisConfigRef.current = customSynthesisConfig;

  const refreshData = useCallback(async () => {
    if (
      !user ||
      user.role === 'responsable_general' ||
      user.role === 'intercepteur_reseaux'
    ) {
      return;
    }
    setDataLoading(true);
    try {
      const [anomRes, pagesRes] = await Promise.all([
        api.listAnomalies(),
        api.listSocialPages(),
      ]);
      setServerAnomalies(anomRes.anomalies);
      setSocialPages(pagesRes.pages);
      void saveOfflineAnomalies(user.id, anomRes.anomalies);
      void saveOfflineSocialPages(user.id, pagesRes.pages);

      if (
        !hasAutoSelectedWeekRef.current &&
        anomRes.anomalies.length > 0 &&
        user.role !== 'scooter' &&
        !scooterMobileMode
      ) {
        hasAutoSelectedWeekRef.current = true;
        const weeksWithData = getCalendarWeeks(
          new Date(),
          anomRes.anomalies.map((a) => a.week)
        ).filter((w) => anomRes.anomalies.some((a) => a.week === w.id));
        const latestPopulatedWeek = weeksWithData[0];
        const synthesisConfig = customSynthesisConfigRef.current;

        if (
          latestPopulatedWeek &&
          synthesisConfig.dateRangeMode === 'week' &&
          synthesisConfig.weeks.length === 1
        ) {
          const currentSelected = synthesisConfig.weeks[0];
          const hasDataInCurrent = anomRes.anomalies.some(
            (a) => a.week === currentSelected
          );
          if (!hasDataInCurrent) {
            setSelectedWeek(latestPopulatedWeek.id);
            setCustomSynthesisConfig((prev) =>
              prev.dateRangeMode === 'week' &&
              prev.weeks.length === 1 &&
              prev.weeks[0] === currentSelected
                ? {
                    ...prev,
                    weeks: [latestPopulatedWeek.id],
                    dateFrom: latestPopulatedWeek.startDate || prev.dateFrom,
                    dateTo: latestPopulatedWeek.endDate || prev.dateTo,
                  }
                : prev
            );
          }
        }
      }
    } catch (err) {
      if (!isOfflineNetworkError(err) && err instanceof ApiError && err.status !== 401) {
        setActionError(err.message);
      }
    } finally {
      setDataLoading(false);
    }
  }, [user, scooterMobileMode]);

  const { pendingOps, pendingCount, isSyncing, triggerSync } =
    useOfflineQueue(refreshData);

  const [adminFocusSubTab, setAdminFocusSubTab] = useState<{
    subTab: AdminSubTab;
    seq: number;
  } | null>(null);
  const [scooterFocusRequest, setScooterFocusRequest] = useState<{
    anomalyId?: string;
    tab?: ScooterTab;
    seq: number;
  } | null>(null);
  const [chefFocusRequest, setChefFocusRequest] = useState<{
    anomalyId?: string;
    queueFilter?: 'en_attente' | 'rejete' | 'valide';
    seq: number;
  } | null>(null);
  const navigateNotifRef = useRef<(notif: NotificationRecord) => void>(() => {});

  const realtimeNotifications = useRealtimeNotifications({
    enabled: Boolean(user && !user.mustChangePassword),
    userRole: user?.role ?? null,
    hasExternalWsListener: Boolean(
      user?.role === 'scooter' && (settings?.telemetryEnabled ?? true)
    ),
    onAnomalyChanged: () => {
      void refreshData();
    },
    onNavigateNotification: (notif) => {
      navigateNotifRef.current(notif);
    },
  });

  const handleNotificationNavigate = useCallback(
    (notif: NotificationRecord) => {
      if (!user) return;
      if (user.role === 'responsable_ca') {
        window.dispatchEvent(
          new CustomEvent<NotificationRecord>('wilaya:ca-notification-open', { detail: notif })
        );
        return;
      }
      const seq = Date.now();
      const targetAnomaly =
        notif.entityType === 'anomaly' && notif.entityId
          ? serverAnomalies.find((a) => a.id === notif.entityId) ?? null
          : null;

      if (
        notif.entityType === 'anomaly' &&
        notif.entityId &&
        !targetAnomaly
      ) {
        void refreshData();
      }

      if (
        user.role === 'scooter' ||
        user.role === 'chef_section' ||
        scooterMobileMode
      ) {
        if (user.role === 'chef_section' && notif.linkTab === 'chef') {
          setChefViewMode('validation');
          setChefFocusRequest({
            anomalyId: notif.entityId ?? undefined,
            queueFilter:
              notif.kind === 'anomaly_rejected'
                ? 'rejete'
                : notif.kind === 'anomaly_validated'
                  ? 'valide'
                  : 'en_attente',
            seq,
          });
          return;
        }
        if (notif.kind === 'assignments_updated') {
          setChefViewMode('field');
          setFieldTab('perimeter');
          return;
        }
        if (
          notif.linkTab === 'scooter' ||
          notif.linkTab === 'registry' ||
          notif.entityType === 'anomaly' ||
          notif.entityType === 'fleet_broadcast'
        ) {
          setChefViewMode('field');
          const nextTab: ScooterTab =
            notif.kind === 'anomaly_validated' ||
            targetAnomaly?.status === 'treated'
              ? 'mine'
              : 'todo';
          setFieldTab(nextTab);
          if (notif.entityType === 'anomaly' && notif.entityId) {
            setScooterFocusRequest({
              anomalyId: notif.entityId,
              tab: nextTab,
              seq,
            });
          }
        }
        return;
      }

      if (notif.entityType === 'anomaly' && notif.entityId && targetAnomaly) {
        setDetailModalTab('details');
        setEvidenceRecordId(notif.entityId);
        return;
      }
      if (notif.linkTab === 'admin') {
        const subTab: AdminSubTab =
          notif.entityType === 'assignment_proposal'
            ? 'assignments'
            : notif.entityType === 'fleet_broadcast'
              ? 'broadcasts'
              : notif.entityType === 'user'
                ? 'users'
                : 'supervision';
        setActiveTab('admin');
        setAdminFocusSubTab({ subTab, seq });
        return;
      }
      if (
        notif.linkTab === 'report' ||
        notif.linkTab === 'satellite' ||
        notif.linkTab === 'registry' ||
        notif.linkTab === 'social' ||
        notif.linkTab === 'epic' ||
        notif.linkTab === 'expert'
      ) {
        setActiveTab(notif.linkTab as ActiveTab);
      }
    },
    [user, scooterMobileMode, serverAnomalies, refreshData]
  );

  navigateNotifRef.current = handleNotificationNavigate;

  const anomalies = useMemo(
    () => applyPendingOpsToAnomalies(serverAnomalies, pendingOps, user),
    [serverAnomalies, pendingOps, user]
  );

  useEffect(() => {
    if (
      user &&
      !user.mustChangePassword &&
      user.role !== 'responsable_general' &&
      user.role !== 'intercepteur_reseaux' &&
      user.role !== 'responsable_ca'
    ) {
      let active = true;
      void Promise.all([
        loadOfflineAnomalies(user.id),
        loadOfflineSocialPages(user.id),
      ]).then(([cachedAnomalies, cachedPages]) => {
        if (!active) return;
        if (cachedAnomalies.length > 0) {
          setServerAnomalies((prev) => (prev.length > 0 ? prev : cachedAnomalies));
        }
        if (cachedPages.length > 0) {
          setSocialPages((prev) => (prev.length > 0 ? prev : cachedPages));
        }
      });
      void refreshData();
      return () => {
        active = false;
      };
    } else if (!user) {
      hasAutoSelectedWeekRef.current = false;
      setServerAnomalies([]);
      setSocialPages([]);
    }
  }, [user, refreshData]);

  useEffect(() => {
    if (!user) return;
    if (
      user.role === 'intercepteur_reseaux' &&
      !isInterceptionRoute &&
      !isPrivacyRoute &&
      !isTermsRoute
    ) {
      if (window.location.pathname !== '/interception') {
        window.history.replaceState({}, '', '/interception');
      }
      setPathname('/interception');
      return;
    }
    if (
      isInterceptionRoute &&
      user.role !== 'intercepteur_reseaux' &&
      user.role !== 'admin'
    ) {
      const target =
        user.role === 'responsable_general'
          ? '/direction'
          : user.role === 'responsable_ca'
            ? '/ca'
            : '/';
      if (window.location.pathname !== target) {
        window.history.replaceState({}, '', target);
      }
      setPathname(target);
      return;
    }
    if (
      user.role === 'responsable_general' &&
      !isDirectionRoute &&
      !isPrivacyRoute &&
      !isTermsRoute
    ) {
      if (window.location.pathname !== '/direction') {
        window.history.replaceState({}, '', '/direction');
      }
      setPathname('/direction');
      return;
    }
    if (
      isDirectionRoute &&
      user.role !== 'responsable_general' &&
      user.role !== 'admin'
    ) {
      const target =
        user.role === 'intercepteur_reseaux'
          ? '/interception'
          : user.role === 'responsable_ca'
            ? '/ca'
            : '/';
      if (window.location.pathname !== target) {
        window.history.replaceState({}, '', target);
      }
      setPathname(target);
      return;
    }
    if (
      user.role === 'responsable_ca' &&
      !isCaRoute &&
      !isPrivacyRoute &&
      !isTermsRoute
    ) {
      if (window.location.pathname !== '/ca') {
        window.history.replaceState({}, '', '/ca');
      }
      setPathname('/ca');
      return;
    }
    if (
      isCaRoute &&
      user.role !== 'responsable_ca' &&
      user.role !== 'admin'
    ) {
      const target =
        user.role === 'responsable_general'
          ? '/direction'
          : user.role === 'intercepteur_reseaux'
            ? '/interception'
            : '/';
      if (window.location.pathname !== target) {
        window.history.replaceState({}, '', target);
      }
      setPathname(target);
      return;
    }
    if (user.role === 'admin' && activeTab === 'chef') {
      setActiveTab('admin');
    } else if (
      user.role !== 'admin' &&
      (activeTab === 'expert' || activeTab === 'admin')
    ) {
      setActiveTab('report');
    }
  }, [
    user,
    activeTab,
    isDirectionRoute,
    isInterceptionRoute,
    isCaRoute,
    isPrivacyRoute,
    isTermsRoute,
  ]);

  useEffect(() => {
    applyPrintPageStyle(paperFormat);
  }, [paperFormat]);

  const handlePrintWithFormat = (format: PrintPaperFormat) => {
    setPaperFormat(format);
    applyPrintPageStyle(format);
    window.requestAnimationFrame(() => {
      window.print();
    });
  };

  const standardScopeFilter = useMemo<SynthesisScopeFilter>(
    () => ({
      circonscriptions: customSynthesisConfig.circonscriptions,
      communes: customSynthesisConfig.communes,
      groupes: customSynthesisConfig.groupes,
      domaines: customSynthesisConfig.domaines,
      macroTypes: customSynthesisConfig.macroTypes,
      epics: customSynthesisConfig.epics,
      priorities: customSynthesisConfig.priorities,
      statuses: customSynthesisConfig.statuses,
      socialFilter: customSynthesisConfig.socialFilter,
      sourcePageIds: customSynthesisConfig.sourcePageIds,
    }),
    [
      customSynthesisConfig.circonscriptions,
      customSynthesisConfig.communes,
      customSynthesisConfig.groupes,
      customSynthesisConfig.domaines,
      customSynthesisConfig.macroTypes,
      customSynthesisConfig.epics,
      customSynthesisConfig.priorities,
      customSynthesisConfig.statuses,
      customSynthesisConfig.socialFilter,
      customSynthesisConfig.sourcePageIds,
    ]
  );

  const metrics = useMemo(() => {
    if (customSynthesisConfig.dateRangeMode === 'custom_dates') {
      return computeReportForDateRange(
        anomalies,
        customSynthesisConfig.dateFrom,
        customSynthesisConfig.dateTo,
        customSynthesisConfig.tableSort,
        standardScopeFilter
      );
    }
    return computeReportForWeeks(
      anomalies,
      customSynthesisConfig.weeks,
      customSynthesisConfig.tableSort,
      standardScopeFilter
    );
  }, [
    anomalies,
    customSynthesisConfig.dateRangeMode,
    customSynthesisConfig.weeks,
    customSynthesisConfig.dateFrom,
    customSynthesisConfig.dateTo,
    customSynthesisConfig.tableSort,
    standardScopeFilter,
  ]);

  const customMetrics = useMemo(
    () =>
      computeCustomSynthesis(anomalies, socialPages, customSynthesisConfig),
    [anomalies, socialPages, customSynthesisConfig]
  );

  const calendarWeeks = useMemo(
    () =>
      getCalendarWeeks(
        new Date(),
        anomalies.map((a) => a.week)
      ),
    [anomalies]
  );

  const weekAnomalies = useMemo(() => {
    if (activeTab === 'report') {
      if (customSynthesisConfig.dateRangeMode === 'custom_dates') {
        return filterRecordsByDateRange(
          anomalies,
          customSynthesisConfig.dateFrom,
          customSynthesisConfig.dateTo
        );
      }
      if (customSynthesisConfig.weeks.length === 0) {
        return anomalies;
      }
      const weekSet = new Set(customSynthesisConfig.weeks);
      return anomalies.filter((a) => weekSet.has(a.week));
    }
    return anomalies.filter((a) => a.week === selectedWeek);
  }, [
    anomalies,
    selectedWeek,
    activeTab,
    customSynthesisConfig.dateRangeMode,
    customSynthesisConfig.weeks,
    customSynthesisConfig.dateFrom,
    customSynthesisConfig.dateTo,
  ]);

  const reportAnomalies = useMemo(() => {
    if (customSynthesisConfig.enabled) {
      return customMetrics.matchingRecords;
    }
    return applySynthesisScopeFilters(weekAnomalies, standardScopeFilter);
  }, [
    customSynthesisConfig.enabled,
    customMetrics.matchingRecords,
    weekAnomalies,
    standardScopeFilter,
  ]);

  const standardSectionOrder = useMemo<StandardSectionId[]>(() => {
    const filtered = customSynthesisConfig.sectionOrder.filter(
      (k): k is StandardSectionId =>
        k === 'circonscriptions' || k === 'types' || k === 'epics'
    );
    return filtered.length === 3
      ? filtered
      : ['circonscriptions', 'types', 'epics'];
  }, [customSynthesisConfig.sectionOrder]);

  const handleReorderStandardSections = (nextStd: StandardSectionId[]) => {
    setCustomSynthesisConfig((prev) => {
      const extras = prev.sectionOrder.filter(
        (k): k is Exclude<ReportSectionKey, StandardSectionId> =>
          k === 'communes' || k === 'socialAndPhotos'
      );
      return {
        ...prev,
        sectionOrder: [...nextStd, ...extras],
      };
    });
  };

  const evidenceRecord = useMemo(
    () =>
      evidenceRecordId
        ? anomalies.find((a) => a.id === evidenceRecordId) ?? null
        : null,
    [anomalies, evidenceRecordId]
  );

  const handleToggleStatus = async (id: string) => {
    const item = anomalies.find((a) => a.id === id);
    if (!item) return;
    setActionError(null);
    setActionSuccess(null);
    const nextStatus = item.status === 'treated' ? 'untreated' : 'treated';
    if (!navigator.onLine) {
      if (!allowOfflineQueue) {
        setActionError('Mode hors ligne désactivé par l’administration.');
        return;
      }
      await enqueueOfflineOp({
        kind: 'update_status',
        anomalyId: id,
        status: nextStatus,
      });
      setActionSuccess({
        message:
          nextStatus === 'treated'
            ? `Statut « Traité » mis en file hors ligne (${item.reference}).`
            : `Réouverture mise en file hors ligne (${item.reference}).`,
        location: item.location,
        coordinates: item.coordinates,
        queuedOffline: true,
      });
      return;
    }
    try {
      await api.updateAnomalyStatus(id, nextStatus);
      await refreshData();
      setActionSuccess({
        message:
          nextStatus === 'treated'
            ? `L’anomalie ${item.reference} (${item.commune}) est marquée traitée.`
            : `L’anomalie ${item.reference} (${item.commune}) a été rouverte.`,
        location: item.location,
        coordinates: item.coordinates,
      });
    } catch (err) {
      if (isOfflineNetworkError(err) && allowOfflineQueue) {
        await enqueueOfflineOp({
          kind: 'update_status',
          anomalyId: id,
          status: nextStatus,
        });
        setActionSuccess({
          message:
            nextStatus === 'treated'
              ? `Statut « Traité » mis en file hors ligne (${item.reference}).`
              : `Réouverture mise en file hors ligne (${item.reference}).`,
          location: item.location,
          coordinates: item.coordinates,
          queuedOffline: true,
        });
        return;
      }
      if (
        err instanceof ApiError &&
        (err.code === 'AFTER_PHOTO_REQUIRED' ||
          err.code === 'BEFORE_PHOTO_REQUIRED' ||
          err.code === 'GPS_REQUIRED_FOR_TREATMENT' ||
          err.code === 'INTERCEPTION_QUALIFICATION_REQUIRED')
      ) {
        setActionError(
          `${err.message} Veuillez compléter la fiche ci-dessous.`
        );
        setDetailModalTab('edit');
        setEvidenceRecordId(id);
      } else {
        setActionError(
          err instanceof ApiError
            ? err.message
            : 'Impossible de modifier le statut.'
        );
      }
    }
  };

  const handleValidateAnomaly = async (
    id: string,
    decision: 'valide' | 'rejete',
    comment?: string
  ): Promise<boolean> => {
    const item = anomalies.find((a) => a.id === id);
    setActionError(null);
    setActionSuccess(null);
    try {
      await api.validateAnomaly(id, decision, comment);
      await refreshData();
      setActionSuccess({
        message:
          decision === 'valide'
            ? `L’anomalie ${item?.reference ?? id} (${item?.commune ?? ''}) a été validée.`
            : `L’anomalie ${item?.reference ?? id} (${item?.commune ?? ''}) a été renvoyée pour reprise.`,
        location: item?.location || 'Position non renseignée',
        coordinates: item?.coordinates,
      });
      return true;
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Impossible d’enregistrer la décision de validation.'
      );
      return false;
    }
  };

  const handleAssignCoordinates = async (
    id: string,
    coordinates: { lat: number; lng: number },
    placeId?: string
  ) => {
    setActionError(null);
    if (!navigator.onLine) {
      if (!allowOfflineQueue) {
        setActionError('Mode hors ligne désactivé par l’administration.');
        return;
      }
      await enqueueOfflineOp({
        kind: 'patch_anomaly',
        anomalyId: id,
        patch: { coordinates, placeId },
      });
      return;
    }
    try {
      await api.patchAnomaly(id, { coordinates, placeId });
      await refreshData();
    } catch (err) {
      if (isOfflineNetworkError(err) && allowOfflineQueue) {
        await enqueueOfflineOp({
          kind: 'patch_anomaly',
          anomalyId: id,
          patch: { coordinates, placeId },
        });
        return;
      }
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de mettre à jour les coordonnées.'
      );
    }
  };

  const handleSaveEvidence = async (
    id: string,
    updates: {
      sourcePageId?: string;
      sourcePlatform?: SocialPlatform;
      sourceUrl?: string;
      photoBefore?: string;
      photoAfter?: string;
      markTreated?: boolean;
    }
  ) => {
    setActionError(null);
    const current = anomalies.find((a) => a.id === id);
    const patchPayload: Parameters<typeof api.patchAnomaly>[1] = {};
    if (updates.sourcePageId !== current?.sourcePageId) {
      patchPayload.sourcePageId = updates.sourcePageId || undefined;
    }
    if (updates.sourcePlatform !== current?.sourcePlatform) {
      patchPayload.sourcePlatform = updates.sourcePlatform;
    }
    if (updates.sourceUrl !== current?.sourceUrl) {
      patchPayload.sourceUrl = updates.sourceUrl || undefined;
    }
    if (updates.sourcePageId || updates.sourceUrl) {
      patchPayload.origin = 'reseaux_sociaux';
    }
    const targetStatus = updates.markTreated
      ? 'treated'
      : current?.status === 'treated'
        ? 'untreated'
        : current?.status;

    const enqueueEvidenceOffline = async () => {
      await enqueueOfflineOp({
        kind: 'patch_anomaly',
        anomalyId: id,
        patch: Object.keys(patchPayload).length > 0 ? patchPayload : undefined,
        beforePhotoDataUrl: updates.photoBefore?.startsWith('data:')
          ? updates.photoBefore
          : undefined,
        afterPhotoDataUrl: updates.photoAfter?.startsWith('data:')
          ? updates.photoAfter
          : undefined,
        nextStatus:
          targetStatus && targetStatus !== current?.status
            ? targetStatus
            : undefined,
      });
    };

    if (!navigator.onLine) {
      if (!allowOfflineQueue) {
        setActionError('Mode hors ligne désactivé par l’administration.');
        return;
      }
      await enqueueEvidenceOffline();
      return;
    }

    try {
      if (updates.photoBefore && updates.photoBefore.startsWith('data:')) {
        await api.uploadAnomalyPhoto(
          id,
          'avant',
          dataUrlToBlob(updates.photoBefore)
        );
      }
      if (updates.photoAfter && updates.photoAfter.startsWith('data:')) {
        await api.uploadAnomalyPhoto(
          id,
          'apres',
          dataUrlToBlob(updates.photoAfter)
        );
      }

      if (Object.keys(patchPayload).length > 0) {
        await api.patchAnomaly(id, patchPayload);
      }

      if (targetStatus && targetStatus !== current?.status) {
        await api.updateAnomalyStatus(id, targetStatus);
      }

      await refreshData();
    } catch (err) {
      if (isOfflineNetworkError(err) && allowOfflineQueue) {
        await enqueueEvidenceOffline();
        return;
      }
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Impossible d'enregistrer les preuves."
      );
    }
  };

  const createAnomalyWithConfirm = async (
    draft: Omit<AnomalyRecord, 'id' | 'reference'>,
    confirmDuplicate = false
  ): Promise<CreateAnomalyResult> => {
    setActionError(null);
    setActionSuccess(null);
    setPendingDuplicateDraft(null);
    const origin = draft.origin ?? 'reseaux_sociaux';
    const payload = {
      week: draft.week,
      circonscription: draft.circonscription,
      commune: draft.commune,
      type: draft.type,
      groupeOrdre: draft.groupeOrdre,
      domaineOrdre: draft.domaineOrdre,
      domaineAr: draft.domaineAr,
      subTypeOrdre: draft.subTypeOrdre,
      subTypeAr: draft.subTypeAr,
      priority: draft.priority || 'normale',
      epic: draft.epic,
      status: draft.status,
      reportedAt: draft.reportedAt,
      location: draft.location,
      notes: draft.notes,
      coordinates: draft.coordinates,
      placeId: draft.placeId,
      origin,
      reportNature: draft.reportNature,
      sourcePageId: draft.sourcePageId,
      sourcePlatform: draft.sourcePlatform,
      sourceUrl: draft.sourceUrl,
      photoBefore: draft.photoBefore,
      photoAfter: draft.photoAfter,
      confirmDuplicate,
    };

    const setCreatedConfirmation = (
      reference?: string,
      coords?: { lat: number; lng: number },
      queuedOffline = false
    ) => {
      const refText = reference ? `${reference} · ` : '';
      setActionSuccess({
        message: queuedOffline
          ? `L’anomalie (${draft.commune}) a été enregistrée hors ligne et sera synchronisée automatiquement.`
          : `L’anomalie ${refText}(${draft.commune}) a bien été ajoutée.`,
        location: draft.location,
        coordinates: coords,
        queuedOffline,
      });
    };

    if (!navigator.onLine) {
      if (!allowOfflineQueue) {
        const msg = 'Mode hors ligne désactivé par l’administration.';
        setActionError(msg);
        return { ok: false, reason: 'error', message: msg };
      }
      await enqueueOfflineOp({ kind: 'create_anomaly', payload });
      setSelectedWeek(draft.week);
      setModalPrefill(null);
      setCreatedConfirmation(undefined, draft.coordinates, true);
      return { ok: true };
    }

    try {
      const created = await api.createAnomaly(payload);
      setSelectedWeek(draft.week);
      setModalPrefill(null);
      await refreshData();
      setCreatedConfirmation(
        created.anomaly?.reference,
        created.anomaly?.coordinates ?? draft.coordinates,
        false
      );
      return { ok: true };
    } catch (err) {
      if (isOfflineNetworkError(err) && allowOfflineQueue) {
        await enqueueOfflineOp({ kind: 'create_anomaly', payload });
        setSelectedWeek(draft.week);
        setModalPrefill(null);
        setCreatedConfirmation(undefined, draft.coordinates, true);
        return { ok: true };
      }
      if (
        err instanceof ApiError &&
        (err.status === 409 ||
          err.code === 'DUPLICATE_SOURCE_URL' ||
          err.code === 'DUPLICATE_PROXIMITY')
      ) {
        setPendingDuplicateDraft({ draft, message: err.message });
        return { ok: false, reason: 'duplicate', message: err.message };
      }
      const msg =
        err instanceof ApiError
          ? err.message
          : "Impossible d'enregistrer le signalement.";
      setActionError(msg);
      return { ok: false, reason: 'error', message: msg };
    }
  };

  const handleCreateAnomaly = (
    draft: Omit<AnomalyRecord, 'id' | 'reference'>
  ) => createAnomalyWithConfirm(draft, false);

  const handleDeleteRecord = async (id: string) => {
    setActionError(null);
    try {
      await api.deleteAnomaly(id);
      await refreshData();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Suppression impossible (réservée à l’administrateur).'
      );
    }
  };

  const handleAddSocialPage = async (
    pageDraft: Omit<SocialPageRecord, 'id' | 'createdAt'>
  ) => {
    setActionError(null);
    try {
      await api.createSocialPage(pageDraft);
      await refreshData();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : "Impossible d'ajouter la page."
      );
    }
  };

  const handleUpdateSocialPage = async (updated: SocialPageRecord) => {
    setActionError(null);
    try {
      await api.updateSocialPage(updated.id, updated);
      await refreshData();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de modifier la page.'
      );
    }
  };

  const handleDeleteSocialPage = async (id: string) => {
    setActionError(null);
    try {
      await api.deleteSocialPage(id);
      await refreshData();
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de supprimer la page.'
      );
    }
  };

  const handleOpenInRegistry = (filter: FilterDimension) => {
    const next: RegistryFilters = { ...DEFAULT_FILTERS };
    if (filter.kind === 'circonscription') {
      next.circonscription = filter.value;
    } else if (filter.kind === 'type') {
      next.type = filter.value;
    } else if (filter.kind === 'domain') {
      next.domaine = filter.value;
    } else if (filter.kind === 'group') {
      next.groupe = filter.value;
    } else if (filter.kind === 'subtype') {
      const [domStr, subLabel] = filter.value.split('::');
      const domNum = Number(domStr);
      if (Number.isFinite(domNum) && domNum > 0) next.domaine = domNum;
      if (subLabel) next.search = subLabel;
    } else if (filter.kind === 'epic') {
      next.epic = filter.value;
    } else if (filter.kind === 'status') {
      next.status = filter.value;
    }
    setRegistryFilters(next);
    setActiveDrilldown(null);
    setActiveTab('registry');
  };

  const handleLocateOnSatellite = (id: string) => {
    setActiveDrilldown(null);
    setFocusedSatelliteId(id);
    setActiveTab('satellite');
  };

  const handleInspectEpic = (epic: EpicCode) => {
    setRegistryFilters({ ...DEFAULT_FILTERS, epic });
    setActiveTab('registry');
  };

  const handleInspectMatrixCell = (
    circ: CirconscriptionId,
    epic: EpicCode
  ) => {
    setRegistryFilters({
      ...DEFAULT_FILTERS,
      circonscription: circ,
      epic,
    });
    setActiveTab('registry');
  };



  const routeFallback = (
    <div className="min-h-dvh bg-canvas flex items-center justify-center p-6">
      <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-4 shadow-sm text-sm font-semibold text-ink">
        <Loader2 className="h-5 w-5 animate-spin text-emerald" />
        <span>{t('loading')}</span>
      </div>
    </div>
  );

  const cookieBannerNode = (
    <CookieConsentBanner
      open={consentBannerOpen}
      initialAnalytics={consentPref?.analytics ?? true}
      onSave={(nextPref) => {
        setConsentPref(nextPref);
        setConsentBannerOpen(false);
        if (nextPref.analytics) {
          trackAnalyticsEvent({
            eventType: 'page_view',
            path: pathname,
            label: 'consent_granted',
          });
        }
      }}
      onDismiss={() => setConsentBannerOpen(false)}
      onOpenPrivacy={() => {
        setConsentBannerOpen(false);
        navigatePath('/confidentialite');
      }}
    />
  );

  // Public Legal & Custom 404 routes (accessible authenticated or unauthenticated)
  if (isPrivacyRoute || isTermsRoute) {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <LegalDocumentView
            kind={isPrivacyRoute ? 'privacy' : 'terms'}
            onNavigateHome={() => navigatePath('/')}
            onSwitchDoc={(next) =>
              navigatePath(next === 'privacy' ? '/confidentialite' : '/conditions')
            }
            onOpenCookieSettings={() => setConsentBannerOpen(true)}
          />
        </Suspense>
        {cookieBannerNode}
      </>
    );
  }

  if (!isKnownPublicRoute) {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <NotFoundView
            requestedPath={pathname}
            onNavigateHome={() => navigatePath('/')}
            onNavigateLegal={(kind) =>
              navigatePath(kind === 'privacy' ? '/confidentialite' : '/conditions')
            }
          />
        </Suspense>
        {cookieBannerNode}
      </>
    );
  }

  // Gate 1: Auth hydrating
  if (authLoading) {
    return (
      <>
        {routeFallback}
        {cookieBannerNode}
      </>
    );
  }

  // Gate 2: Unauthenticated -> Login or First-Run Admin Setup
  if (!user) {
    return (
      <>
        <LoginScreen
          darkMode={darkMode}
          onToggleTheme={() => setDarkMode((prev) => !prev)}
          onApplyDefaultTheme={(scheme) => setDarkMode(scheme === 'dark')}
          onOpenLegal={(kind) =>
            navigatePath(kind === 'privacy' ? '/confidentialite' : '/conditions')
          }
          onOpenCookieSettings={() => setConsentBannerOpen(true)}
        />
        {cookieBannerNode}
      </>
    );
  }

  // Gate 3: Forced password change on first login / admin reset
  if (user.mustChangePassword) {
    return (
      <div className="min-h-dvh bg-canvas">
        <Suspense fallback={routeFallback}>
          <ForcePasswordChangeModal />
        </Suspense>
        {cookieBannerNode}
      </div>
    );
  }

  const bootstrapCredentialsBanner = bootstrapAccounts.length > 0 && (
    <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 pt-4">
      <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <KeyRound className="h-5 w-5 text-amber-800 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-amber-950">
                Comptes initiaux générés (affichage unique)
              </h2>
              <p className="text-xs text-amber-900">
                Notez ou distribuez ces mots de passe temporaires. Chaque agent
                devra changer son mot de passe à sa première connexion.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={clearBootstrapAccounts}
            className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-950 cursor-pointer"
          >
            J&apos;ai noté
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {bootstrapAccounts.map((acc) => (
            <div
              key={acc.username}
              className="rounded-xl border border-amber-200 bg-white px-3 py-2 text-xs"
            >
              <div className="font-bold text-slate-900">{acc.fullName}</div>
              <div className="text-[11px] text-slate-500">
                {acc.username} ·{' '}
                {acc.role === 'responsable_general'
                  ? 'Direction (/direction)'
                  : acc.role}
              </div>
              {acc.temporaryPassword && (
                <div className="mt-1 font-mono text-xs font-bold text-rose-700 select-all">
                  {acc.temporaryPassword}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  // Gate 3.4: Social Network Interceptor Workspace (/interception)
  if (
    user.role === 'intercepteur_reseaux' ||
    (isInterceptionRoute && user.role === 'admin')
  ) {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <InterceptionApp
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode((prev) => !prev)}
            onExitPreview={
              user.role === 'admin' ? () => navigatePath('/') : undefined
            }
          />
        </Suspense>
        {cookieBannerNode}
      </>
    );
  }

  // Gate 3.5: Direction Command-Center Mobile PWA (/direction)
  if (
    user.role === 'responsable_general' ||
    (isDirectionRoute && user.role === 'admin')
  ) {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <DirectionApp
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode((prev) => !prev)}
            onExitPreview={
              user.role === 'admin' ? () => navigatePath('/') : undefined
            }
          />
        </Suspense>
        {cookieBannerNode}
      </>
    );
  }

  // Gate 3.6: Dedicated Circonscription Administrative workspace (/ca)
  if (user.role === 'responsable_ca') {
    return (
      <>
        <Suspense fallback={routeFallback}>
          <CaApp
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((prev) => !prev)}
            notifications={realtimeNotifications}
          />
        </Suspense>
        {cookieBannerNode}
      </>
    );
  }

  // Gate 4: Dedicated Mobile Scooter App Shell (for scooter, chef_section, or admin preview)
  if (
    user.role === 'scooter' ||
    user.role === 'chef_section' ||
    scooterMobileMode
  ) {
    const canSwitchChefValidation = user.role === 'chef_section';
    const isAdminPreview = user.role === 'admin' && scooterMobileMode;
    const mobileHeaderTitle =
      canSwitchChefValidation && chefViewMode === 'validation'
        ? t('tabChef')
        : fieldTab === 'todo'
          ? t('tabTodo')
          : fieldTab === 'perimeter'
            ? t('tabPerimeter')
            : fieldTab === 'mine'
              ? t('tabMyDone')
              : fieldTab === 'map'
                ? t('tabMap')
                : fieldTab === 'pages'
                  ? t('tabPages')
                  : t('tabProfile');

    return (
      <div className="scooter-shell min-h-dvh w-full min-w-0 overflow-x-clip bg-canvas text-ink transition-colors duration-200 motion-reduce:transition-none">
        <header className="no-print sticky top-0 z-40 border-b border-line/70 bg-canvas/92 backdrop-blur-md pt-[env(safe-area-inset-top)] transition-colors duration-200 motion-reduce:transition-none">
          <div className="mx-auto flex h-[60px] max-w-6xl items-center justify-between gap-2.5 px-3.5 sm:px-5">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
              <div className="relative shrink-0">
                {canSwitchChefValidation && chefViewMode === 'validation' ? (
                  <WilayaLogo size="md" className="shrink-0" />
                ) : (
                  <ScooterLogo
                    size="sm"
                    shape="circle"
                    className="h-10 w-10 ring-1 ring-line"
                  />
                )}
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full border-2 border-canvas bg-emerald"
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[20px] font-extrabold tracking-tight leading-tight text-ink sm:text-[22px]">
                  {mobileHeaderTitle}
                </div>
                <div className="hidden truncate text-[11px] font-medium leading-tight text-muted sm:block">
                  {user.fullName} ·{' '}
                  {scope?.all
                    ? 'Wilaya 16'
                    : `${scope?.communes.length || 0} com.`}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {canSwitchChefValidation && (
                <button
                  type="button"
                  onClick={() =>
                    setChefViewMode((m) =>
                      m === 'field' ? 'validation' : 'field'
                    )
                  }
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink shadow-2xs hover:bg-canvas-soft cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald" />
                  <span className="sm:hidden">
                    {chefViewMode === 'field' ? 'Chef' : 'Terrain'}
                  </span>
                  <span className="hidden sm:inline">
                    {chefViewMode === 'field'
                      ? t('tabChef')
                      : t('modeMobileScooter')}
                  </span>
                </button>
              )}

              {isAdminPreview && (
                <button
                  type="button"
                  onClick={() => setScooterMobileMode(false)}
                  className="inline-flex h-10 items-center gap-1 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink shadow-2xs hover:bg-canvas-soft cursor-pointer"
                >
                  <span className="sm:hidden">Admin</span>
                  <span className="hidden sm:inline">{t('backToAdmin')}</span>
                </button>
              )}

              <OfflineIndicator
                compact
                hideWhenOnline
                pendingCount={pendingCount}
                isSyncing={isSyncing}
                onSyncNow={() => void triggerSync()}
              />

              {(!canSwitchChefValidation || chefViewMode === 'field') && (
                <button
                  type="button"
                  onClick={() => setScooterGuideOpen(true)}
                  aria-label={t('scooterGuideTitle')}
                  title={t('scooterGuideTitle')}
                  className="hidden sm:inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-2xs transition-[colors,transform] duration-150 hover:bg-canvas-soft active:scale-95 motion-reduce:transition-none cursor-pointer"
                >
                  <HelpCircle className="h-4.5 w-4.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => void refreshData()}
                disabled={dataLoading}
                aria-label="Actualiser les données"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-2xs transition-[colors,transform] duration-150 hover:bg-canvas-soft active:scale-95 motion-reduce:transition-none cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${dataLoading ? 'animate-spin' : ''}`}
                />
              </button>

              <div className="inline-flex items-center justify-center rounded-full border border-line bg-surface shadow-2xs">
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
              </div>

              <div className="hidden sm:block">
                <PWAInstallButton compactOnMobile />
              </div>

              <div className="hidden lg:flex items-center gap-1.5">
                <ThemeToggle
                  dark={darkMode}
                  onToggle={() => setDarkMode((v) => !v)}
                  label={t(darkMode ? 'themeLight' : 'themeDark')}
                />
                <button
                  type="button"
                  onClick={toggleLang}
                  aria-label="FR / العربية"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ink shadow-2xs hover:bg-canvas-soft cursor-pointer"
                  title="FR / العربية"
                >
                  <Globe className="h-3.5 w-3.5 text-emerald" />
                  <span>{lang === 'fr' ? 'العربية' : 'FR'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  title={t('logout')}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-ruby shadow-2xs hover:bg-ruby/10 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('logout')}</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        {bootstrapCredentialsBanner}

        <main className="mx-auto w-full min-w-0 max-w-6xl px-3 py-3 sm:px-5 sm:py-5">
          <Suspense fallback={routeFallback}>
            {canSwitchChefValidation && chefViewMode === 'validation' ? (
              <ChefSectionView
                anomalies={anomalies}
                onRefresh={refreshData}
                focusRequest={chefFocusRequest}
              />
            ) : (
              <ScooterWorkspace
                anomalies={anomalies}
                socialPages={socialPages}
                selectedWeek={selectedWeek}
                onRefresh={refreshData}
                onSocialPageAdded={async (createdPage) => {
                  setSocialPages((prev) => {
                    const next = prev.some((p) => p.id === createdPage.id)
                      ? prev
                      : [createdPage, ...prev];
                    if (user?.id) {
                      void saveOfflineSocialPages(user.id, next).catch(
                        () => undefined
                      );
                    }
                    return next;
                  });
                  await refreshData();
                }}
                activeTab={fieldTab}
                onTabChange={setFieldTab}
                darkMode={darkMode}
                onToggleDarkMode={() => setDarkMode((v) => !v)}
                initialOpenCreate={shortcutNewReport}
                canExitPreview={isAdminPreview}
                onExitPreview={() => setScooterMobileMode(false)}
                guideOpen={scooterGuideOpen}
                onGuideOpenChange={setScooterGuideOpen}
                focusRequest={scooterFocusRequest}
                onOpenLegal={(kind) =>
                  navigatePath(
                    kind === 'privacy' ? '/confidentialite' : '/conditions'
                  )
                }
                onOpenCookieSettings={() => setConsentBannerOpen(true)}
              />
            )}
          </Suspense>
        </main>
        {cookieBannerNode}
      </div>
    );
  }

  // Gate 5: Administrateur Institutional Workspace
  const navTabs: { id: ActiveTab; label: string }[] = [
    { id: 'report', label: t('tabReport') },
    { id: 'satellite', label: t('tabSatellite') },
    { id: 'registry', label: t('tabRegistry') },
    { id: 'social', label: t('tabSocial') },
    { id: 'epic', label: t('tabEpic') },
    ...(user.role === 'admin'
      ? [
          { id: 'expert' as const, label: t('tabExpert') },
          { id: 'admin' as const, label: t('tabAdmin') },
        ]
      : []),
  ];

  const isManagementTab =
    activeTab === 'chef' || activeTab === 'expert' || activeTab === 'admin';

  const managementSidebarGroups: SidebarNavGroup[] = [
    {
      title: 'Pilotage',
      items: [
        { id: 'report', label: t('tabReport'), icon: BarChart3 },
        { id: 'satellite', label: t('tabSatellite'), icon: MapPin },
        { id: 'registry', label: t('tabRegistry'), icon: ClipboardList },
        { id: 'social', label: t('tabSocial'), icon: Users },
        { id: 'epic', label: t('tabEpic'), icon: LayoutDashboard },
      ],
    },
    ...(user.role === 'admin'
      ? [
          {
            title: 'Administration',
            items: [
              {
                id: 'expert',
                label: t('tabExpert'),
                icon: Compass,
              },
              {
                id: 'admin',
                label: t('tabAdmin'),
                icon: Settings,
              },
              {
                id: 'direction_mobile',
                label: t('modeDirection'),
                icon: LayoutDashboard,
              },
              {
                id: 'scooter_mobile',
                label: t('modeMobileScooter'),
                icon: Smartphone,
              },
            ],
          },
        ]
      : []),
  ];

  return (
    <div className="min-h-dvh overflow-x-clip bg-canvas text-ink xl:pl-[17rem] print:pl-0">
      <PlatformSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        title="Env Réseaux · Wilaya 16"
        subtitle={user.fullName}
        groups={managementSidebarGroups}
        activeId={activeTab}
        onNavigate={(id) => {
          if (id === 'direction_mobile') {
            navigatePath('/direction');
            return;
          }
          if (id === 'scooter_mobile') {
            setScooterMobileMode(true);
            return;
          }
          setActiveTab(id as ActiveTab);
        }}
        quickAction={{
          label: t('reportNew'),
          icon: Plus,
          onClick: () => {
            setModalPrefill(null);
            setIsNewModalOpen(true);
          },
        }}
        footer={
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              <span className="font-semibold uppercase">{user.role}</span>
              <span className="text-muted">· Alger (16)</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px]">
              <button
                type="button"
                onClick={() => navigatePath('/confidentialite')}
                className="font-semibold text-muted hover:text-primary cursor-pointer"
              >
                Confidentialité
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => navigatePath('/conditions')}
                className="font-semibold text-muted hover:text-primary cursor-pointer"
              >
                Conditions
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => setConsentBannerOpen(true)}
                className="font-semibold text-muted hover:text-primary cursor-pointer"
              >
                Cookies
              </button>
            </div>
          </div>
        }
      />
      {/* Top Navigation Bar */}
      <header className="no-print sticky top-0 z-40 border-b border-line bg-surface/85 backdrop-blur-xl shadow-sm">
        <div className="max-w-[1280px] mx-auto px-2.5 sm:px-6 h-14 flex items-center justify-between gap-1.5 sm:gap-3">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className="font-display text-sm sm:text-base font-extrabold tracking-tight text-ink whitespace-nowrap min-w-0 cursor-pointer flex items-center gap-2"
          >
            <WilayaLogo size="sm" className="hidden sm:inline-flex shrink-0" />
            <span className="hidden md:inline truncate">{t('appTitle')}</span>
            <span className="font-mono-tabular text-[11px] font-bold text-primary tabular-nums shrink-0">
              {selectedWeek}
            </span>
          </button>

          {/* Zone 2: Clean Nav Links */}
          <nav
            aria-label="Navigation principale"
            className="hidden lg:flex xl:hidden items-center gap-1 h-full overflow-x-auto no-scrollbar"
          >
            {navTabs.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative h-full inline-flex items-center px-2.5 text-xs xl:text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isActive
                      ? 'text-primary'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <motion.span
                      layoutId="nav-active-desktop"
                      className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gradient-to-r from-primary to-primary-bright"
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 34 }
                      }
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Top Bar Actions */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Ouvrir la navigation de la plateforme"
              title="Navigation de la plateforme"
              className="inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius-control)] border border-line bg-surface text-muted hover:bg-canvas-soft hover:text-primary xl:hidden cursor-pointer"
            >
              <Menu className="h-4 w-4" />
            </button>
            <OfflineIndicator
              pendingCount={pendingCount}
              isSyncing={isSyncing}
              onSyncNow={() => void triggerSync()}
            />
            <NotificationCenter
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
            <PWAInstallButton compactOnMobile />
            <ThemeToggle
              dark={darkMode}
              onToggle={() => setDarkMode((v) => !v)}
              label={t(darkMode ? 'themeLight' : 'themeDark')}
            />
            <button
              type="button"
              onClick={toggleLang}
              aria-label="FR / العربية"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-[var(--radius-control)] border border-line bg-surface text-muted hover:bg-canvas-soft hover:text-primary cursor-pointer whitespace-nowrap"
              title="FR / العربية"
            >
              <Globe className="w-3.5 h-3.5 text-emerald" />
              <span>{lang === 'fr' ? 'AR' : 'FR'}</span>
            </button>



            <button
              type="button"
              onClick={() => {
                setModalPrefill(null);
                setIsNewModalOpen(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-gradient-to-br from-primary-solid to-primary-solid-bright rounded-[var(--radius-control)] shadow-sm hover:brightness-110 transition-[filter] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Signaler</span>
            </button>

            <div className="hidden xl:flex items-center gap-1.5 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-2.5 py-1 text-xs">
              <UserCheck className="h-3.5 w-3.5 text-emerald" />
              <span className="font-semibold text-ink max-w-[110px] truncate">
                {user.fullName}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void logout()}
              aria-label={t('logout')}
              title={t('logout')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-[var(--radius-control)] border border-line bg-surface text-muted hover:bg-ruby/10 hover:text-ruby cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>



      </header>

      {/* Mobile command bar */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur-xl lg:hidden"
      >
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {navTabs.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative inline-flex min-h-11 shrink-0 items-center px-3 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                  isActive ? 'text-primary' : 'text-muted'
                }`}
              >
                {item.label}
                {isActive && (
                  <motion.span
                    layoutId="nav-active-mobile"
                    className="absolute inset-x-2 bottom-1 h-0.5 rounded-full bg-gradient-to-r from-primary to-primary-bright"
                    transition={
                      reduceMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 420, damping: 34 }
                    }
                  />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {bootstrapCredentialsBanner}

      {actionSuccess && (
        <div className="no-print fixed inset-x-2.5 top-[calc(4rem+env(safe-area-inset-top))] sm:inset-x-auto sm:end-4 sm:w-[440px] z-[1340]">
          <div
            role="status"
            aria-live="polite"
            className="flex items-start justify-between gap-3 rounded-2xl border border-emerald/35 bg-surface px-4 py-3 text-xs text-ink shadow-4"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald mt-0.5" />
              <div className="space-y-1 min-w-0">
                <p className="font-bold text-ink">
                  {actionSuccess.message}
                </p>
                <p className="text-[11px] text-muted flex items-start gap-1.5">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald mt-0.5" />
                  <span className="break-words">
                    Position :{' '}
                    <span className="font-medium text-ink">{actionSuccess.location}</span>
                    {actionSuccess.coordinates ? (
                      <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded bg-canvas-soft border border-line font-mono-tabular text-[10.5px] font-semibold text-emerald">
                        GPS : {actionSuccess.coordinates.lat.toFixed(5)},{' '}
                        {actionSuccess.coordinates.lng.toFixed(5)}
                      </span>
                    ) : (
                      <span className="ml-1 text-emerald">
                        (sans coordonnées GPS)
                      </span>
                    )}
                  </span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActionSuccess(null)}
              aria-label="Fermer la confirmation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 pt-3">
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-900"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{actionError}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Fermer l'alerte"
              className="rounded p-1 hover:bg-rose-100 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {pendingDuplicateDraft && (
        <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
            <span className="font-semibold">{pendingDuplicateDraft.message}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void createAnomalyWithConfirm(
                    pendingDuplicateDraft.draft,
                    true
                  )
                }
                className="rounded-lg bg-amber-800 px-3 py-1.5 font-semibold text-white hover:bg-amber-900 cursor-pointer"
              >
                Confirmer quand même
              </button>
              <button
                type="button"
                onClick={() => setPendingDuplicateDraft(null)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Workspace Toolbar (Week Switcher / Date Range + Report Actions) */}
      {!isManagementTab && (
        <div className="no-print max-w-[1280px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 bg-surface border border-line rounded-[var(--radius-control)] flex-wrap">
              {calendarWeeks.slice(0, 3).map((w) => {
                const isSelected =
                  activeTab === 'report'
                    ? customSynthesisConfig.dateRangeMode === 'week' &&
                      customSynthesisConfig.weeks.length === 1 &&
                      customSynthesisConfig.weeks[0] === w.id
                    : selectedWeek === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    title={`${w.label} : ${w.periodLabel}`}
                    onClick={() => {
                      setSelectedWeek(w.id);
                      setActiveDrilldown(null);
                      setCustomSynthesisConfig((prev) => ({
                        ...prev,
                        dateRangeMode: 'week',
                        weeks: [w.id],
                      }));
                    }}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-primary text-white'
                        : 'text-muted hover:text-ink hover:bg-canvas-soft'
                    }`}
                  >
                    <span>
                      {w.id} · {w.shortPeriodLabel ?? w.periodLabel}
                    </span>
                    {w.isCurrent && (
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                          isSelected
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        En cours
                      </span>
                    )}
                  </button>
                );
              })}

              {calendarWeeks.length > 3 && (
                <select
                  aria-label="Semaines précédentes"
                  value={
                    calendarWeeks
                      .slice(3)
                      .some(
                        (w) =>
                          (activeTab === 'report'
                            ? customSynthesisConfig.dateRangeMode === 'week' &&
                              customSynthesisConfig.weeks.length === 1 &&
                              customSynthesisConfig.weeks[0] === w.id
                            : selectedWeek === w.id)
                      )
                      ? selectedWeek
                      : ''
                  }
                  onChange={(e) => {
                    const wid = e.target.value;
                    if (!wid) return;
                    setSelectedWeek(wid);
                    setActiveDrilldown(null);
                    setCustomSynthesisConfig((prev) => ({
                      ...prev,
                      dateRangeMode: 'week',
                      weeks: [wid],
                    }));
                  }}
                  className="px-2 py-1.5 text-xs font-medium rounded-md bg-canvas-soft border border-line text-ink cursor-pointer"
                >
                  <option value="">Plus…</option>
                  {calendarWeeks.slice(3).map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.id} · {w.shortPeriodLabel ?? w.periodLabel}
                    </option>
                  ))}
                </select>
              )}

              {activeTab === 'report' && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveDrilldown(null);
                    setCustomSynthesisConfig((prev) => ({
                      ...prev,
                      dateRangeMode: 'week',
                      weeks: [],
                    }));
                  }}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    customSynthesisConfig.dateRangeMode === 'week' &&
                    customSynthesisConfig.weeks.length === 0
                      ? 'bg-primary text-white'
                      : 'text-muted hover:text-ink hover:bg-canvas-soft'
                  }`}
                >
                  Toutes
                </button>
              )}
            </div>

            {activeTab === 'report' && (
              <div className="inline-flex items-center gap-1 p-1 bg-surface border border-line rounded-[var(--radius-control)] flex-wrap">
                {(
                  [
                    { id: 'today', label: `Aujourd'hui (${formatTodayFr().slice(0, 5)})` },
                    { id: 'last_7_days', label: '7 jours' },
                    { id: 'current_month', label: 'Ce mois' },
                    { id: 'previous_month', label: 'Mois préc.' },
                  ] as { id: CalendarDatePreset; label: string }[]
                ).map((preset) => {
                  const target = getCalendarPresetRange(preset.id, anomalies);
                  const isActive =
                    customSynthesisConfig.dateRangeMode === 'custom_dates' &&
                    customSynthesisConfig.dateFrom === target.dateFrom &&
                    customSynthesisConfig.dateTo === target.dateTo;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setActiveDrilldown(null);
                        setCustomSynthesisConfig((prev) => ({
                          ...prev,
                          dateRangeMode: 'custom_dates',
                          dateFrom: target.dateFrom,
                          dateTo: target.dateTo,
                        }));
                      }}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? 'bg-primary text-white'
                          : 'text-muted hover:text-ink hover:bg-canvas-soft'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setActiveDrilldown(null);
                    setCustomSynthesisConfig((prev) => ({
                      ...prev,
                      dateRangeMode:
                        prev.dateRangeMode === 'custom_dates'
                          ? 'week'
                          : 'custom_dates',
                    }));
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    customSynthesisConfig.dateRangeMode === 'custom_dates'
                      ? 'bg-ink text-surface'
                      : 'text-muted hover:text-ink hover:bg-canvas-soft'
                  }`}
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  Plage libre
                </button>

                {customSynthesisConfig.dateRangeMode === 'custom_dates' && (
                  <div className="flex items-center gap-1 pl-1 pr-1 text-xs">
                    <input
                      type="date"
                      aria-label="Date début"
                      value={customSynthesisConfig.dateFrom}
                      onChange={(e) =>
                        setCustomSynthesisConfig((prev) => ({
                          ...prev,
                          dateRangeMode: 'custom_dates',
                          dateFrom: e.target.value,
                        }))
                      }
                      className="px-1.5 py-1 text-[11px] border border-line rounded bg-canvas-soft text-ink"
                    />
                    <span className="text-muted">→</span>
                    <input
                      type="date"
                      aria-label="Date fin"
                      value={customSynthesisConfig.dateTo}
                      onChange={(e) =>
                        setCustomSynthesisConfig((prev) => ({
                          ...prev,
                          dateRangeMode: 'custom_dates',
                          dateTo: e.target.value,
                        }))
                      }
                      className="px-1.5 py-1 text-[11px] border border-line rounded bg-canvas-soft text-ink"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {activeTab === 'report' && (
              <div className="inline-flex items-center gap-1 p-1 bg-surface border border-line rounded-[var(--radius-control)]">
                <button
                  type="button"
                  onClick={() => {
                    setShowStatsConfigPanel(false);
                    setCustomSynthesisConfig((prev) => ({
                      ...prev,
                      enabled: false,
                    }));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    !customSynthesisConfig.enabled
                      ? 'bg-primary text-white'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Standard A4
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowStatsConfigPanel(false);
                    setShowStandardCustomizer(false);
                    setCustomSynthesisConfig((prev) => ({
                      ...prev,
                      enabled: true,
                    }));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    customSynthesisConfig.enabled && !showStatsConfigPanel
                      ? 'bg-[#1d4ed8] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Synthèse Personnalisable
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowStatsConfigPanel(true);
                    setShowStandardCustomizer(false);
                    setCustomSynthesisConfig((prev) => ({
                      ...prev,
                      enabled: true,
                      statsConfig: {
                        ...prev.statsConfig,
                        enabled: true,
                      },
                    }));
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    customSynthesisConfig.enabled && showStatsConfigPanel
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-700 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  Configuration des Statistiques
                </button>
              </div>
            )}
            {activeTab === 'report' && !customSynthesisConfig.enabled && (
              <button
                type="button"
                onClick={() => setShowStandardCustomizer((s) => !s)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  showStandardCustomizer
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Palette className="w-3.5 h-3.5" />
                Personnaliser la synthèse
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                activeTab === 'report'
                  ? exportAnomaliesCsv(reportAnomalies, 'ALL', socialPages)
                  : exportAnomaliesCsv(anomalies, selectedWeek, socialPages)
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Exporter CSV
            </button>
            {activeTab === 'report' && (
              <div className="flex items-center gap-2 flex-wrap">
                <div
                  className="inline-flex items-center gap-0.5 p-1 bg-white border border-slate-200 rounded-lg"
                  role="group"
                  aria-label="Format de page"
                >
                  {(['a4', 'a5'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setPaperFormat(fmt)}
                      aria-pressed={paperFormat === fmt}
                      title={`Aperçu format ${fmt.toUpperCase()} (${PAPER_DIMENSIONS[fmt].dimensionsMm})`}
                      className={`px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer uppercase ${
                        paperFormat === fmt
                          ? 'bg-slate-900 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {fmt.toUpperCase()}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handlePrintWithFormat('a4')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimer A4
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintWithFormat('a5')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#1d4ed8] bg-[#eff6ff] border border-blue-200 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimer A5
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main
        className={`px-3 sm:px-6 ${isManagementTab ? 'py-4 sm:py-5 pb-24 lg:pb-8' : 'pb-20 lg:pb-6'}`}
      >
        {dataLoading && anomalies.length === 0 ? (
          <div className="max-w-[1280px] mx-auto py-16 flex items-center justify-center">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              <span>{t('loading')}</span>
            </div>
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="max-w-[1280px] mx-auto py-16 flex items-center justify-center">
                <div className="flex items-center gap-2.5 text-xs font-semibold text-muted">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald" />
                  <span>{t('loading')}</span>
                </div>
              </div>
            }
          >
          <motion.div
            key={activeTab}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className="w-full"
          >
            {activeTab === 'report' && (
              <>
                {customSynthesisConfig.appearance.showHeroBanner !== false && (
                  <CommandHero
                    metrics={metrics}
                    anomalies={anomalies}
                    weekId={selectedWeek}
                    onInspectStatus={(status) => {
                      setRegistryFilters({
                        ...DEFAULT_FILTERS,
                        status,
                      });
                      setActiveTab('registry');
                    }}
                    onOpenPerformance={() => setActiveTab('epic')}
                    onOpenNewAnomaly={() => {
                      trackAnalyticsEvent({
                        eventType: 'cta_click',
                        path: '/?tab=report',
                        label: 'hero_new_anomaly',
                      });
                      setModalPrefill(null);
                      setIsNewModalOpen(true);
                    }}
                  />
                )}
                {customSynthesisConfig.appearance.showNarrativeSummary !== false && (
                  <WeeklySummaryCard
                    metrics={metrics}
                    anomaliesInPeriod={reportAnomalies}
                    accentColor={customSynthesisConfig.appearance.accentColor}
                  />
                )}
                {!customSynthesisConfig.enabled ? (
                  <>
                    {showStandardCustomizer && (
                      <SynthesisCustomizerPanel
                        config={customSynthesisConfig}
                        allAnomalies={anomalies}
                        socialPages={socialPages}
                        matchedCount={metrics.total}
                        initialTab="scope"
                        standardOnly
                        presets={synthesisPresets}
                        onSavePreset={handleSavePreset}
                        onApplyPreset={handleApplyPreset}
                        onDeletePreset={handleDeletePreset}
                        onChange={setCustomSynthesisConfig}
                        onReset={() =>
                          setCustomSynthesisConfig(
                            createDefaultCustomSynthesisConfig(selectedWeek)
                          )
                        }
                      />
                    )}
                    <A4ReportView
                      metrics={metrics}
                      paperFormat={paperFormat}
                      activeDrilldown={activeDrilldown}
                      onDrilldown={(dim) => setActiveDrilldown(dim)}
                      appearance={customSynthesisConfig.appearance}
                      charts={customSynthesisConfig.charts}
                      sectionOrder={standardSectionOrder}
                      tableSort={customSynthesisConfig.tableSort}
                      showKpis={customSynthesisConfig.showSections.kpis}
                      customConfig={customSynthesisConfig}
                      onUpdateConfig={setCustomSynthesisConfig}
                      onChangeCharts={(nextCharts) =>
                        setCustomSynthesisConfig((prev) => ({
                          ...prev,
                          charts: nextCharts,
                        }))
                      }
                      onReorderSections={handleReorderStandardSections}
                      onOpenCustomizer={() =>
                        setShowStandardCustomizer((s) => !s)
                      }
                      onQuickSwitchPeriod={(action) => {
                        setActiveDrilldown(null);
                        if (action === 'new_anomaly') {
                          setModalPrefill(null);
                          setIsNewModalOpen(true);
                          return;
                        }
                        if (action === 'prev_week' && metrics.weekMeta.previousWeekId) {
                          const prevId = metrics.weekMeta.previousWeekId;
                          setSelectedWeek(prevId);
                          setCustomSynthesisConfig((prev) => ({
                            ...prev,
                            dateRangeMode: 'week',
                            weeks: [prevId],
                          }));
                          return;
                        }
                        if (action === 'all_weeks') {
                          setCustomSynthesisConfig((prev) => ({
                            ...prev,
                            dateRangeMode: 'week',
                            weeks: [],
                          }));
                          return;
                        }
                        if (action === 'last_30_days') {
                          const range = getCalendarPresetRange('last_30_days', anomalies);
                          setCustomSynthesisConfig((prev) => ({
                            ...prev,
                            dateRangeMode: 'custom_dates',
                            dateFrom: range.dateFrom,
                            dateTo: range.dateTo,
                          }));
                        }
                      }}
                    />
                  </>
                ) : (
                  <>
                    {showStatsConfigPanel ? (
                      <StatsConfigPanel
                        config={customSynthesisConfig.statsConfig}
                        matchedCount={customMetrics.total}
                        onChange={(nextStats) =>
                          setCustomSynthesisConfig((prev) => ({
                            ...prev,
                            statsConfig: nextStats,
                          }))
                        }
                        onExportReport={(format: ReportExportFormat) => {
                          const crossTab = buildCrossTabReport(
                            customMetrics.matchingRecords,
                            customSynthesisConfig.statsConfig
                          );
                          downloadCrossTabReport(
                            crossTab,
                            format,
                            customMetrics.title,
                            customMetrics.periodSummary
                          );
                        }}
                        onPrint={() => handlePrintWithFormat('a4')}
                        onPrintA5={() => handlePrintWithFormat('a5')}
                      />
                    ) : (
                      <SynthesisCustomizerPanel
                        config={customSynthesisConfig}
                        allAnomalies={anomalies}
                        socialPages={socialPages}
                        matchedCount={customMetrics.total}
                        presets={synthesisPresets}
                        onSavePreset={handleSavePreset}
                        onApplyPreset={handleApplyPreset}
                        onDeletePreset={handleDeletePreset}
                        onChange={setCustomSynthesisConfig}
                        onReset={() =>
                          setCustomSynthesisConfig({
                            ...createDefaultCustomSynthesisConfig(selectedWeek),
                            enabled: true,
                          })
                        }
                      />
                    )}
                    <CustomSynthesisView
                      metrics={customMetrics}
                      config={customSynthesisConfig}
                      paperFormat={paperFormat}
                      onUpdateConfig={setCustomSynthesisConfig}
                      onDrilldown={(dim) => setActiveDrilldown(dim)}
                      onInspectInRegistry={(filter) => {
                        setRegistryFilters({
                          ...DEFAULT_FILTERS,
                          circonscription: filter.circonscription ?? 'all',
                          epic: filter.epic ?? 'all',
                          domaine: filter.domaine ?? 'all',
                          groupe: filter.groupe ?? 'all',
                          type: filter.type ?? 'all',
                        });
                        setActiveTab('registry');
                      }}
                      onOpenEvidence={(id) => {
                        setDetailModalTab('details');
                        setEvidenceRecordId(id);
                      }}
                    />
                  </>
                )}
              </>
            )}

            {activeTab === 'satellite' && (
              <SatellitePointsNoirsView
                weekLabel={`${metrics.weekMeta.label} (${metrics.weekMeta.periodLabel})`}
                anomalies={weekAnomalies}
                focusedAnomalyId={focusedSatelliteId}
                onClearFocusedAnomaly={() => setFocusedSatelliteId(null)}
                onToggleStatus={(id) => void handleToggleStatus(id)}
                onAssignCoordinates={(id, coords, placeId) =>
                  void handleAssignCoordinates(id, coords, placeId)
                }
                onOpenNewWithLocation={(prefill) => {
                  setModalPrefill(prefill);
                  setIsNewModalOpen(true);
                }}
              />
            )}

            {activeTab === 'registry' && (
              <AnomalyRegistryView
                weekLabel={`${metrics.weekMeta.label} (${metrics.weekMeta.periodLabel})`}
                anomalies={weekAnomalies}
                allAnomalies={anomalies}
                socialPages={socialPages}
                filters={registryFilters}
                canDelete={user.role === 'admin'}
                canValidate={
                  user.role === 'admin' || user.role === 'chef_section'
                }
                onChangeFilters={setRegistryFilters}
                onToggleStatus={(id) => void handleToggleStatus(id)}
                onValidate={(id, decision, comment) =>
                  void handleValidateAnomaly(id, decision, comment)
                }
                onDeleteRecord={(id) => void handleDeleteRecord(id)}
                onOpenNewModal={() => {
                  setModalPrefill(null);
                  setIsNewModalOpen(true);
                }}
                onOpenDetails={(rec) => {
                  setDetailModalTab('details');
                  setEvidenceRecordId(rec.id);
                }}
                onOpenEvidence={(rec) => {
                  setDetailModalTab('edit');
                  setEvidenceRecordId(rec.id);
                }}
                onExportCsv={() =>
                  exportAnomaliesCsv(anomalies, selectedWeek, socialPages)
                }
                onLocateOnSatellite={handleLocateOnSatellite}
              />
            )}

            {activeTab === 'social' && (
              <SocialPagesView
                weekLabel={`${metrics.weekMeta.label} (${metrics.weekMeta.periodLabel})`}
                pages={socialPages}
                weekAnomalies={weekAnomalies}
                onAddPage={(p) => void handleAddSocialPage(p)}
                onUpdatePage={(p) => void handleUpdateSocialPage(p)}
                onDeletePage={(id) => void handleDeleteSocialPage(id)}
                onCreateAnomalyFromPage={(prefill) => {
                  setModalPrefill(prefill);
                  setIsNewModalOpen(true);
                }}
                onInspectPageInRegistry={(pageId) => {
                  setRegistryFilters({
                    ...DEFAULT_FILTERS,
                    origin: 'social',
                    sourcePageId: pageId,
                  });
                  setActiveTab('registry');
                }}
              />
            )}

            {activeTab === 'epic' && (
              <EpicPerformanceView
                metrics={metrics}
                weekAnomalies={weekAnomalies}
                onInspectEpic={handleInspectEpic}
                onInspectCell={handleInspectMatrixCell}
                onCreateForEpic={(epic) => {
                  setModalPrefill({ epic });
                  setIsNewModalOpen(true);
                }}
              />
            )}

            {activeTab === 'expert' && user.role === 'admin' && (
              <div className="max-w-[1280px] mx-auto pb-2">
                <ExpertWorkspace
                  weekId={selectedWeek}
                  weekLabel={`${metrics.weekMeta.label} (${metrics.weekMeta.periodLabel})`}
                  anomalies={anomalies}
                  onRefresh={refreshData}
                  onToggleStatus={(id) => void handleToggleStatus(id)}
                  onAssignCoordinates={(id, coords, placeId) =>
                    void handleAssignCoordinates(id, coords, placeId)
                  }
                  onOpenNewWithLocation={(prefill) => {
                    setModalPrefill(prefill);
                    setIsNewModalOpen(true);
                  }}
                  onOpenDetails={(rec) => {
                    setDetailModalTab('details');
                    setEvidenceRecordId(rec.id);
                  }}
                />
              </div>
            )}

            {activeTab === 'admin' && user.role === 'admin' && (
              <div className="max-w-[1280px] mx-auto pb-2">
                <AdminConsoleView
                  selectedWeek={selectedWeek}
                  anomalies={anomalies}
                  onRefreshData={refreshData}
                  onOpenExpert={() => setActiveTab('expert')}
                  onInspectRegistryStatus={(status) => {
                    setRegistryFilters({
                      ...DEFAULT_FILTERS,
                      status,
                    });
                    setActiveTab('registry');
                  }}
                  onInspectPendingValidations={() => {
                    setRegistryFilters({
                      ...DEFAULT_FILTERS,
                      validationStatus: 'en_attente',
                    });
                    setActiveTab('registry');
                  }}
                  onValidateAnomaly={handleValidateAnomaly}
                  onOpenAnomalyDetails={(rec) => {
                    setDetailModalTab('details');
                    setEvidenceRecordId(rec.id);
                  }}
                  focusSubTabRequest={adminFocusSubTab}
                />
              </div>
            )}
          </motion.div>
          </Suspense>
        )}
      </main>

      {/* Drill-down Drawer */}
      {activeDrilldown && (
        <Suspense fallback={null}>
          <DrilldownDrawer
            filter={activeDrilldown}
            anomalies={activeTab === 'report' ? reportAnomalies : weekAnomalies}
            socialPages={socialPages}
            onClose={() => setActiveDrilldown(null)}
            onToggleStatus={(id) => void handleToggleStatus(id)}
            onOpenInRegistry={handleOpenInRegistry}
            onLocateOnSatellite={handleLocateOnSatellite}
            onOpenEvidence={(rec) => {
              setDetailModalTab('details');
              setEvidenceRecordId(rec.id);
            }}
          />
        </Suspense>
      )}

      {/* Rich Anomaly Detail & Before/After Evidence Modal */}
      {evidenceRecord && (
        <Suspense fallback={null}>
          <AnomalyDetailModal
            record={evidenceRecord}
            initialTab={detailModalTab}
            socialPages={socialPages}
            canValidate={user.role === 'admin' || user.role === 'chef_section'}
            onValidate={handleValidateAnomaly}
            onClose={() => setEvidenceRecordId(null)}
            onSaveEvidence={(id, updates) => void handleSaveEvidence(id, updates)}
            onToggleStatus={(id) => void handleToggleStatus(id)}
            onLocateOnSatellite={(id) => {
              setEvidenceRecordId(null);
              handleLocateOnSatellite(id);
            }}
            onQualified={() => void refreshData()}
          />
        </Suspense>
      )}

      {/* New Anomaly Modal */}
      {isNewModalOpen && (
        <Suspense fallback={null}>
          <NewAnomalyModal
            isOpen={isNewModalOpen}
            defaultWeek={selectedWeek}
            socialPages={socialPages}
            initialPrefill={modalPrefill}
            allowedCirconscriptions={
              scope?.all ? undefined : scope?.circonscriptions
            }
            allowedCommunes={scope?.all ? undefined : scope?.communes}
            onClose={() => {
              setIsNewModalOpen(false);
              setModalPrefill(null);
            }}
            onCreate={handleCreateAnomaly}
          />
        </Suspense>
      )}

      {cookieBannerNode}
    </div>
  );
}
