import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  Archive,
  BarChart3,
  CalendarRange,
  Check,
  Download,
  FileText,
  Globe,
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
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { A4ReportView, StandardSectionId } from './components/A4ReportView';
import { AdminConsoleView } from './components/AdminConsoleView';
import {
  AnomalyDetailModal,
  AnomalyModalTab,
} from './components/AnomalyDetailModal';
import {
  AnomalyRegistryView,
  RegistryFilters,
} from './components/AnomalyRegistryView';
import { ScooterLogo } from './components/ScooterLogo';
import { WilayaLogo } from './components/WilayaLogo';
import { ChefSectionView } from './components/ChefSectionView';
import { CommandHero } from './components/CommandHero';
import { CustomSynthesisView } from './components/CustomSynthesisView';
import { DrilldownDrawer } from './components/DrilldownDrawer';
import { EpicPerformanceView } from './components/EpicPerformanceView';
import { ExpertWorkspace } from './components/ExpertWorkspace';
import { ForcePasswordChangeModal } from './components/ForcePasswordChangeModal';
import { LoginScreen } from './components/LoginScreen';
import {
  AnomalyModalPrefill,
  NewAnomalyModal,
} from './components/NewAnomalyModal';
import {
  OfflineIndicator,
  PWAInstallButton,
} from './components/PWAInstallButton';
import {
  PlatformSidebar,
  SidebarNavGroup,
} from './components/PlatformSidebar';
import { SatellitePointsNoirsView } from './components/SatellitePointsNoirsView';
import {
  ScooterTab,
  ScooterWorkspace,
} from './components/ScooterWorkspace';
import { SocialPagesView } from './components/SocialPagesView';
import { StatsConfigPanel } from './components/StatsConfigPanel';
import { SynthesisCustomizerPanel } from './components/SynthesisCustomizerPanel';
import { WeeklySummaryCard } from './components/WeeklySummaryCard';
import { useAuth } from './context/AuthContext';
import { WEEKS } from './data/anomaliesData';
import { useI18n } from './i18n';
import {
  AnomalyRecord,
  CirconscriptionId,
  EpicCode,
  FilterDimension,
  ReportExportFormat,
  ReportSectionKey,
  SocialPageRecord,
  SocialPlatform,
  SynthesisCustomConfig,
  WeekId,
} from './types/anomaly';
import {
  computeCustomSynthesis,
  computeReportForDateRange,
  computeWeeklyReport,
  createDefaultCustomSynthesisConfig,
  exportAnomaliesCsv,
  filterRecordsByDateRange,
  getPresetDateRange,
} from './utils/aggregateReport';
import { api, ApiError } from './utils/api';
import {
  buildCrossTabReport,
  downloadCrossTabReport,
} from './utils/crossStats';
import { downloadProjectSourceZip } from './utils/exportProjectZip';
import { useOfflineQueue } from './utils/offlineQueue';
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
};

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
    loading: authLoading,
    bootstrapAccounts,
    clearBootstrapAccounts,
    logout,
  } = useAuth();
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
    try {
      localStorage.setItem('wilaya_theme_v1', darkMode ? 'dark' : 'light');
    } catch {
      /* storage may be unavailable in private mode */
    }
  }, [darkMode]);

  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [socialPages, setSocialPages] = useState<SocialPageRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingDuplicateDraft, setPendingDuplicateDraft] = useState<{
    draft: Omit<AnomalyRecord, 'id' | 'reference'>;
    message: string;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('report');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [fieldTab, setFieldTab] = useState<ScooterTab>(() => {
    if (typeof window === 'undefined') return 'todo';
    const param = new URLSearchParams(window.location.search).get('tab');
    if (
      param === 'todo' ||
      param === 'perimeter' ||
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
  const [selectedWeek, setSelectedWeek] = useState<WeekId>('S48');
  const [customSynthesisConfig, setCustomSynthesisConfig] =
    useState<SynthesisCustomConfig>(() =>
      createDefaultCustomSynthesisConfig('S48')
    );
  const [showStatsConfigPanel, setShowStatsConfigPanel] = useState(false);
  const [showStandardCustomizer, setShowStandardCustomizer] = useState(false);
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
  const [zipStatus, setZipStatus] = useState<
    'idle' | 'building' | 'done' | 'error'
  >('idle');
  const [zipError, setZipError] = useState<string | null>(null);

  const refreshData = useCallback(async () => {
    if (!user) return;
    setDataLoading(true);
    try {
      const [anomRes, pagesRes] = await Promise.all([
        api.listAnomalies(),
        api.listSocialPages(),
      ]);
      setAnomalies(anomRes.anomalies);
      setSocialPages(pagesRes.pages);
    } catch (err) {
      if (err instanceof ApiError && err.status !== 401) {
        setActionError(err.message);
      }
    } finally {
      setDataLoading(false);
    }
  }, [user]);

  const { pendingCount, isSyncing, triggerSync } = useOfflineQueue(refreshData);

  useEffect(() => {
    if (user && !user.mustChangePassword) {
      void refreshData();
    } else if (!user) {
      setAnomalies([]);
      setSocialPages([]);
    }
  }, [user, refreshData]);

  useEffect(() => {
    if (user?.role === 'admin' && activeTab === 'chef') {
      setActiveTab('admin');
    } else if (
      user &&
      user.role !== 'admin' &&
      (activeTab === 'expert' || activeTab === 'admin')
    ) {
      setActiveTab('report');
    }
  }, [user?.role, activeTab]);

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

  const metrics = useMemo(() => {
    if (customSynthesisConfig.dateRangeMode === 'custom_dates') {
      return computeReportForDateRange(
        anomalies,
        customSynthesisConfig.dateFrom,
        customSynthesisConfig.dateTo,
        customSynthesisConfig.tableSort
      );
    }
    return computeWeeklyReport(
      anomalies,
      selectedWeek,
      customSynthesisConfig.tableSort
    );
  }, [
    anomalies,
    selectedWeek,
    customSynthesisConfig.dateRangeMode,
    customSynthesisConfig.dateFrom,
    customSynthesisConfig.dateTo,
    customSynthesisConfig.tableSort,
  ]);

  const customMetrics = useMemo(
    () =>
      computeCustomSynthesis(anomalies, socialPages, customSynthesisConfig),
    [anomalies, socialPages, customSynthesisConfig]
  );

  const weekAnomalies = useMemo(() => {
    if (
      activeTab === 'report' &&
      customSynthesisConfig.dateRangeMode === 'custom_dates'
    ) {
      return filterRecordsByDateRange(
        anomalies,
        customSynthesisConfig.dateFrom,
        customSynthesisConfig.dateTo
      );
    }
    return anomalies.filter((a) => a.week === selectedWeek);
  }, [
    anomalies,
    selectedWeek,
    activeTab,
    customSynthesisConfig.dateRangeMode,
    customSynthesisConfig.dateFrom,
    customSynthesisConfig.dateTo,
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
    const nextStatus = item.status === 'treated' ? 'untreated' : 'treated';
    try {
      await api.updateAnomalyStatus(id, nextStatus);
      await refreshData();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'AFTER_PHOTO_REQUIRED' ||
          err.code === 'BEFORE_PHOTO_REQUIRED')
      ) {
        setActionError(
          `${err.message} Veuillez joindre la photo justificative dans la fiche ci-dessous.`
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

  const handleAssignCoordinates = async (
    id: string,
    coordinates: { lat: number; lng: number },
    placeId?: string
  ) => {
    setActionError(null);
    try {
      await api.patchAnomaly(id, { coordinates, placeId });
      await refreshData();
    } catch (err) {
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
    try {
      const current = anomalies.find((a) => a.id === id);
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
      if (Object.keys(patchPayload).length > 0) {
        await api.patchAnomaly(id, patchPayload);
      }

      const targetStatus = updates.markTreated
        ? 'treated'
        : current?.status === 'treated'
          ? 'untreated'
          : current?.status;
      if (targetStatus && targetStatus !== current?.status) {
        await api.updateAnomalyStatus(id, targetStatus);
      }

      await refreshData();
    } catch (err) {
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
  ) => {
    setActionError(null);
    setPendingDuplicateDraft(null);
    try {
      const origin =
        draft.origin ??
        (draft.sourcePageId || draft.sourceUrl ? 'reseaux_sociaux' : 'terrain');
      await api.createAnomaly({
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
      });
      setSelectedWeek(draft.week);
      setModalPrefill(null);
      await refreshData();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 409 ||
          err.code === 'DUPLICATE_SOURCE_URL' ||
          err.code === 'DUPLICATE_PROXIMITY')
      ) {
        setPendingDuplicateDraft({ draft, message: err.message });
      } else {
        setActionError(
          err instanceof ApiError
            ? err.message
            : "Impossible d'enregistrer le signalement."
        );
      }
    }
  };

  const handleCreateAnomaly = (
    draft: Omit<AnomalyRecord, 'id' | 'reference'>
  ) => {
    void createAnomalyWithConfirm(draft, false);
  };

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

  const handleExportProjectZip = async () => {
    if (zipStatus === 'building') return;
    setZipStatus('building');
    setZipError(null);
    try {
      await downloadProjectSourceZip();
      setZipStatus('done');
      window.setTimeout(() => {
        setZipStatus((current) => (current === 'done' ? 'idle' : current));
      }, 2500);
    } catch (err) {
      setZipStatus('error');
      setZipError(
        err instanceof Error
          ? err.message
          : "Une erreur est survenue lors de la création de l'archive ZIP."
      );
    }
  };

  // Gate 1: Auth hydrating
  if (authLoading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-6">
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-6 py-4 shadow-sm text-sm font-semibold text-ink">
          <Loader2 className="h-5 w-5 animate-spin text-emerald" />
          <span>{t('loading')}</span>
        </div>
      </div>
    );
  }

  // Gate 2: Unauthenticated -> Login or First-Run Admin Setup
  if (!user) {
    return <LoginScreen />;
  }

  // Gate 3: Forced password change on first login / admin reset
  if (user.mustChangePassword) {
    return (
      <div className="min-h-screen bg-canvas">
        <ForcePasswordChangeModal />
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
                {acc.username} · {acc.role}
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
                : t('tabProfile');

    return (
      <div className="min-h-dvh bg-canvas text-ink">
        <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
          <div className="mx-auto flex h-[54px] max-w-6xl items-center justify-between gap-2 px-3 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              {canSwitchChefValidation && chefViewMode === 'validation' ? (
                <WilayaLogo size="sm" />
              ) : (
                <ScooterLogo size="sm" />
              )}
              <div className="min-w-0">
                <div className="truncate font-display text-sm font-extrabold leading-tight text-ink">
                  {mobileHeaderTitle}
                </div>
                <div className="truncate text-[11px] leading-tight text-muted">
                  {user.fullName} ·{' '}
                  {scope?.all
                    ? 'Wilaya 16'
                    : `${scope?.communes.length || 0} commune(s)`}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {canSwitchChefValidation && (
                <button
                  type="button"
                  onClick={() =>
                    setChefViewMode((m) =>
                      m === 'field' ? 'validation' : 'field'
                    )
                  }
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-primary/25 bg-primary/10 px-2.5 text-xs font-bold text-primary hover:bg-primary/15 cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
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
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-primary/25 bg-primary/10 px-2.5 text-xs font-bold text-primary hover:bg-primary/15 cursor-pointer"
                >
                  <span>{t('backToAdmin')}</span>
                </button>
              )}

              <OfflineIndicator
                compact
                pendingCount={pendingCount}
                isSyncing={isSyncing}
                onSyncNow={() => void triggerSync()}
              />

              <button
                type="button"
                onClick={() => void refreshData()}
                disabled={dataLoading}
                aria-label="Actualiser les données"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-line bg-surface text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
              >
                <RefreshCw
                  className={`h-4 w-4 ${dataLoading ? 'animate-spin' : ''}`}
                />
              </button>

              <div className="hidden lg:flex items-center gap-1.5">
                <PWAInstallButton />
                <ThemeToggle
                  dark={darkMode}
                  onToggle={() => setDarkMode((v) => !v)}
                  label={t(darkMode ? 'themeLight' : 'themeDark')}
                />
                <button
                  type="button"
                  onClick={toggleLang}
                  aria-label="FR / العربية"
                  className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-xs font-semibold text-muted hover:bg-canvas-soft hover:text-primary cursor-pointer"
                  title="FR / العربية"
                >
                  <Globe className="h-3.5 w-3.5 text-emerald" />
                  <span>{lang === 'fr' ? 'العربية' : 'FR'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  title={t('logout')}
                  className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-xs font-semibold text-ink hover:bg-ruby/10 hover:text-ruby cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{t('logout')}</span>
                </button>
              </div>
            </div>
          </div>
        </header>

        {bootstrapCredentialsBanner}

        <main className="mx-auto max-w-6xl px-3 py-3.5 sm:px-5 sm:py-5">
          {canSwitchChefValidation && chefViewMode === 'validation' ? (
            <ChefSectionView anomalies={anomalies} onRefresh={refreshData} />
          ) : (
            <ScooterWorkspace
              anomalies={anomalies}
              socialPages={socialPages}
              selectedWeek={selectedWeek}
              onRefresh={refreshData}
              activeTab={fieldTab}
              onTabChange={setFieldTab}
              darkMode={darkMode}
              onToggleDarkMode={() => setDarkMode((v) => !v)}
              initialOpenCreate={shortcutNewReport}
              canExitPreview={isAdminPreview}
              onExitPreview={() => setScooterMobileMode(false)}
            />
          )}
        </main>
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
                icon: Sparkles,
              },
              {
                id: 'admin',
                label: t('tabAdmin'),
                icon: Settings,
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
    <div className="min-h-screen bg-canvas text-ink xl:pl-[17rem] print:pl-0">
      <PlatformSidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        title="Plateforme · Wilaya 16"
        subtitle={user.fullName}
        groups={managementSidebarGroups}
        activeId={activeTab}
        onNavigate={(id) => {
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
          <div className="flex flex-wrap items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
            <span className="font-semibold uppercase">{user.role}</span>
            <span className="text-muted">· Alger (16)</span>
          </div>
        }
      />
      {/* Top Navigation Bar */}
      <header className="no-print sticky top-0 z-40 border-b border-line bg-surface/85 backdrop-blur-xl shadow-sm">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Zone 1: Brand Title */}
          <button
            type="button"
            onClick={() => setActiveTab('report')}
            className="font-display text-sm sm:text-base font-extrabold tracking-tight text-ink whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2.5"
          >
            <WilayaLogo size="sm" className="hidden sm:inline-flex" />
            <span className="hidden md:inline">{t('appTitle')}</span>
            <span className="font-mono-tabular text-[11px] font-bold text-primary tabular-nums">
              · {selectedWeek}
            </span>
          </button>

          {/* Zone 2: Clean Nav Links */}
          <nav
            aria-label="Navigation principale"
            className="hidden lg:flex xl:hidden items-center gap-1 h-full overflow-x-auto"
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
          <div className="flex items-center gap-2 shrink-0">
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
            <PWAInstallButton />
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
              onClick={handleExportProjectZip}
              disabled={zipStatus === 'building'}
              aria-live="polite"
              title="Télécharger le code source complet au format ZIP"
              className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-[var(--radius-control)] border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-wait ${
                zipStatus === 'done'
                  ? 'bg-emerald/10 border-emerald/25 text-emerald'
                  : 'bg-surface border-line text-ink hover:bg-canvas-soft'
              }`}
            >
              {zipStatus === 'building' ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Export...
                </>
              ) : zipStatus === 'done' ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  ZIP prêt
                </>
              ) : (
                <>
                  <Archive className="w-3.5 h-3.5" />
                  ZIP
                </>
              )}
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
              title={t('logout')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-[var(--radius-control)] border border-line bg-surface text-muted hover:bg-ruby/10 hover:text-ruby cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {zipStatus === 'error' && zipError && (
          <div
            role="alert"
            className="border-t border-rose-200 bg-rose-50 px-6 py-2 text-xs text-[#be123c] flex items-center justify-between gap-4"
          >
            <span>Échec de l&apos;exportation ZIP : {zipError}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportProjectZip}
                className="font-semibold underline hover:no-underline cursor-pointer"
              >
                Réessayer
              </button>
              <button
                type="button"
                onClick={() => {
                  setZipStatus('idle');
                  setZipError(null);
                }}
                aria-label="Fermer l'alerte"
                className="p-0.5 rounded hover:bg-rose-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

      </header>

      {/* Mobile command bar */}
      <nav
        aria-label="Navigation mobile"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1 backdrop-blur-xl lg:hidden"
      >
        <div className="flex items-center gap-1 overflow-x-auto">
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
            <div className="inline-flex items-center gap-1 p-1 bg-surface border border-line rounded-[var(--radius-control)]">
              {WEEKS.map((w) => {
                const isSelected =
                  customSynthesisConfig.dateRangeMode === 'week' &&
                  selectedWeek === w.id;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setSelectedWeek(w.id);
                      setActiveDrilldown(null);
                      setCustomSynthesisConfig((prev) => ({
                        ...prev,
                        dateRangeMode: 'week',
                        weeks: [w.id],
                      }));
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isSelected
                        ? 'bg-primary text-white'
                        : 'text-muted hover:text-ink hover:bg-canvas-soft'
                    }`}
                  >
                    {w.id} · {w.periodLabel}
                  </button>
                );
              })}
            </div>

            {activeTab === 'report' && (
              <div className="inline-flex items-center gap-1 p-1 bg-surface border border-line rounded-[var(--radius-control)] flex-wrap">
                {(
                  [
                    { days: 2, label: '2 jours' },
                    { days: 3, label: '3 jours' },
                  ] as const
                ).map((preset) => {
                  const target = getPresetDateRange(anomalies, preset.days);
                  const isActive =
                    customSynthesisConfig.dateRangeMode === 'custom_dates' &&
                    customSynthesisConfig.dateFrom === target.dateFrom &&
                    customSynthesisConfig.dateTo === target.dateTo;
                  return (
                    <button
                      key={preset.days}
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
                Style &amp; Détails
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                exportAnomaliesCsv(anomalies, selectedWeek, socialPages)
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
      <div
        className={`px-4 sm:px-6 ${isManagementTab ? 'py-5 pb-24 lg:pb-5' : ''}`}
      >
        {dataLoading && anomalies.length === 0 ? (
          <div className="max-w-[1280px] mx-auto py-16 flex items-center justify-center">
            <div className="flex items-center gap-2.5 text-xs font-semibold text-slate-600">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
              <span>{t('loading')}</span>
            </div>
          </div>
        ) : (
          <motion.div
            key={activeTab}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: [0.2, 0.8, 0.2, 1] }}
            className="w-full"
          >
            {activeTab === 'report' && (
              <>
                <CommandHero
                  metrics={metrics}
                  anomalies={anomalies}
                  weekId={selectedWeek}
                />
                <WeeklySummaryCard
                  metrics={metrics}
                  anomaliesInPeriod={weekAnomalies}
                  accentColor={customSynthesisConfig.appearance.accentColor}
                />
                {!customSynthesisConfig.enabled ? (
                  <>
                    {showStandardCustomizer && (
                      <SynthesisCustomizerPanel
                        config={customSynthesisConfig}
                        allAnomalies={anomalies}
                        socialPages={socialPages}
                        matchedCount={metrics.total}
                        initialTab="style"
                        standardOnly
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
                      onInspectInRegistry={(filter) => {
                        setRegistryFilters({
                          ...DEFAULT_FILTERS,
                          circonscription: filter.circonscription ?? 'all',
                          epic: filter.epic ?? 'all',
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
                socialPages={socialPages}
                filters={registryFilters}
                canDelete={user.role === 'admin'}
                onChangeFilters={setRegistryFilters}
                onToggleStatus={(id) => void handleToggleStatus(id)}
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
              <div className="max-w-[1280px] mx-auto pb-10">
                <ExpertWorkspace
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
                />
              </div>
            )}

            {activeTab === 'admin' && user.role === 'admin' && (
              <div className="max-w-[1280px] mx-auto pb-10">
                <AdminConsoleView
                  selectedWeek={selectedWeek}
                  onRefreshData={refreshData}
                  onOpenExpert={() => setActiveTab('expert')}
                />
              </div>
            )}
          </motion.div>
        )}
      </div>

      {/* Drill-down Drawer */}
      <DrilldownDrawer
        filter={activeDrilldown}
        anomalies={weekAnomalies}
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

      {/* Rich Anomaly Detail & Before/After Evidence Modal */}
      <AnomalyDetailModal
        record={evidenceRecord}
        initialTab={detailModalTab}
        socialPages={socialPages}
        onClose={() => setEvidenceRecordId(null)}
        onSaveEvidence={(id, updates) => void handleSaveEvidence(id, updates)}
        onToggleStatus={(id) => void handleToggleStatus(id)}
        onLocateOnSatellite={(id) => {
          setEvidenceRecordId(null);
          handleLocateOnSatellite(id);
        }}
      />

      {/* New Anomaly Modal */}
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
    </div>
  );
}
