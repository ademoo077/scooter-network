import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BookOpen,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Construction,
  Crosshair,
  Droplets,
  ExternalLink,
  Hammer,
  History,
  Inbox,
  Info,
  Layers,
  Lightbulb,
  ListChecks,
  Loader2,
  Map as MapIcon,
  MapPin,
  Megaphone,
  Mic,
  MicOff,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  Trash2,
  Trees,
  User,
  Waves,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import {
  getSuggestedPriorityForDomain,
  resolveEpicForDomainAndCirc,
} from '../data/anomalyTaxonomy';
import { formatTodayFr, getCurrentWeekId } from '../utils/weekCalendar';
import { useAuth } from '../context/AuthContext';
import { useTaxonomy } from '../context/TaxonomyContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useScooterTelemetryReporter } from '../hooks/useScooterTelemetryReporter';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import { useI18n } from '../i18n';
import {
  AnomalyEventRecord,
  AnomalyOrigin,
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
  EpicCode,
  FleetBroadcastRecord,
  ReportNature,
  SocialPageRecord,
  WeekId,
} from '../types/anomaly';
import { api, ApiError, isOfflineNetworkError } from '../utils/api';
import {
  extractExifGps,
  readImageAsCompressedDataUrl,
} from '../utils/imageUpload';
import { enqueueOfflineOp, useOfflineQueue } from '../utils/offlineQueue';
import { buildDirectionsUrl, getDevicePlatform } from '../utils/platform';
import {
  formatOsmStreet,
  isInAlgiers,
  matchAlgiersAdminFromText,
  resolveGpsLinkOrCoords,
  reverseGeocodeOsm,
} from '../utils/osm';
import { AnomalyLocationPicker } from './AnomalyLocationPicker';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { FieldTreatmentModal } from './FieldTreatmentModal';
import { ScooterLogo } from './ScooterLogo';
import { DualPhotoPicker } from './scooter/DualPhotoPicker';
import { ScooterEditAnomalyModal } from './scooter/ScooterEditAnomalyModal';
import { ScooterGuideModal } from './scooter/ScooterGuideModal';
import { ScooterHistorySection } from './scooter/ScooterHistorySection';
import { ScooterMobileMap } from './scooter/ScooterMobileMap';
import { ScooterProfileTab } from './scooter/ScooterProfileTab';
import { ScooterSocialPagesTab } from './scooter/ScooterSocialPagesTab';
import { AuthImg } from './ui';
import {
  filterSocialPagesForScope,
  getSocialPageCountsForPeriod,
  normalizeSocialPageUrlClient,
} from '../utils/socialPageHelpers';
import {
  canRoleQualifyInterception,
  isValidHttpUrl,
} from '../utils/qualifyPolicy';
import {
  matchQuickCategoryDomain,
  QUICK_TREATMENT_PRESETS,
  QuickCategoryIconKey,
  readScooterXlPreference,
  SCOOTER_QUICK_CATEGORIES,
  writeScooterXlPreference,
} from './scooter/scooterQuickHelpers';

export type ScooterTab = 'todo' | 'perimeter' | 'pages' | 'mine' | 'map' | 'profile';
type ScooterStage = 'captured' | 'reported' | 'treated' | 'history';
type SortMode = 'priority' | 'nearest';

function renderQuickCategoryIcon(icon: QuickCategoryIconKey) {
  switch (icon) {
    case 'trash':
      return Trash2;
    case 'gravats':
      return Hammer;
    case 'decharge':
      return Layers;
    case 'egout':
      return Droplets;
    case 'eau':
      return Waves;
    case 'route':
      return Construction;
    case 'eclairage':
      return Lightbulb;
    case 'arbres':
      return Trees;
  }
}

interface ScooterWorkspaceProps {
  anomalies: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  selectedWeek: WeekId;
  onRefresh: () => Promise<void>;
  onSocialPageAdded?: (page: SocialPageRecord) => Promise<void> | void;
  activeTab?: ScooterTab;
  onTabChange?: (tab: ScooterTab) => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  initialOpenCreate?: boolean;
  canExitPreview?: boolean;
  onExitPreview?: () => void;
  guideOpen?: boolean;
  onGuideOpenChange?: (open: boolean) => void;
  focusRequest?: {
    anomalyId?: string;
    tab?: ScooterTab;
    seq: number;
  } | null;
  onOpenLegal?: (kind: 'privacy' | 'terms') => void;
  onOpenCookieSettings?: () => void;
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sin1 = Math.sin(dLat / 2);
  const sin2 = Math.sin(dLng / 2);
  const h = sin1 * sin1 + Math.cos(lat1) * Math.cos(lat2) * sin2 * sin2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function priorityRank(item: AnomalyRecord): number {
  if (item.validationStatus === 'rejete') return 0;
  if (item.priority === 'critique') return 1;
  if (item.priority === 'haute') return 2;
  if ((item.reportNature ?? 'signalement') !== 'interception') return 3;
  return 4;
}

export const ScooterWorkspace: React.FC<ScooterWorkspaceProps> = ({
  anomalies,
  socialPages,
  selectedWeek,
  onRefresh,
  onSocialPageAdded,
  activeTab,
  onTabChange,
  darkMode = false,
  onToggleDarkMode,
  initialOpenCreate = false,
  canExitPreview = false,
  onExitPreview,
  guideOpen,
  onGuideOpenChange,
  focusRequest = null,
  onOpenLegal,
  onOpenCookieSettings,
}) => {
  const { user, scope, settings } = useAuth();
  const { groups, domains, epics } = useTaxonomy();
  const { lang, t, formatValidation } = useI18n();
  const isAr = lang === 'ar';
  const online = useOnlineStatus();
  const reduceMotion = useReducedMotion();
  const { pendingCount, isSyncing, triggerSync } = useOfflineQueue(() => {
    void onRefresh();
  });

  const [xlMode, setXlMode] = useState<boolean>(() => readScooterXlPreference());
  const toggleXlMode = () => {
    setXlMode((prev) => {
      const next = !prev;
      writeScooterXlPreference(next);
      return next;
    });
  };

  const [internalGuideOpen, setInternalGuideOpen] = useState(false);
  const showGuide = guideOpen ?? internalGuideOpen;
  const setShowGuide = (next: boolean) => {
    setInternalGuideOpen(next);
    onGuideOpenChange?.(next);
  };

  const canCreate =
    user?.role !== 'scooter' || (settings?.scooterCanCreateAnomaly ?? true);
  const canQualify = canRoleQualifyInterception(user?.role, settings);
  const scooterDirectSignalement = user?.role === 'scooter' && !canQualify;
  const requireBeforePhoto = settings?.requireBeforePhoto ?? true;
  const requireVideoLink = settings?.scooterRequireVideoLink !== false;
  const requireGpsOnCreate = settings?.scooterRequireGpsOnCreate !== false;
  const canEditLocation =
    user?.role !== 'scooter' || (settings?.scooterCanEditLocation ?? true);
  const canAddSocialPage =
    user?.role !== 'responsable_general' &&
    (user?.role !== 'scooter' || settings?.scooterCanAddSocialPage !== false);
  const showPagesTab = settings?.mobileShowPagesTab !== false;
  const canEditAnomaly = (item: AnomalyRecord): boolean => {
    if (item.id.startsWith('offline_')) return false;
    if (user?.role !== 'scooter') return true;
    if (item.validationStatus !== 'valide') return true;
    return (
      item.status === 'treated' &&
      !item.validatedBy &&
      !item.validatedByName &&
      !settings?.validationRequired
    );
  };
  const requireAfterPhoto = settings?.requireAfterPhoto ?? true;
  const requireGpsOnTreatment = settings?.requireGpsOnTreatment ?? false;
  const allowOfflineQueue = settings?.allowOfflineQueue ?? true;
  const lowBatteryAlertPct = settings?.lowBatteryAlertPct ?? 20;

  const platform = useMemo(() => getDevicePlatform(), []);
  const deviceTelemetry = useScooterTelemetryReporter(
    user?.role === 'scooter' && (settings?.telemetryEnabled ?? true),
    settings?.telemetryIntervalSec ?? 25
  );
  const isInsecureGpsContext =
    deviceTelemetry.isInsecureContext ||
    (typeof window !== 'undefined' && window.isSecureContext === false);

  const [internalTab, setInternalTab] = useState<ScooterTab>('todo');
  const tab = activeTab ?? internalTab;
  const setTab = (next: ScooterTab) => {
    setInternalTab(next);
    onTabChange?.(next);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  useEffect(() => {
    if (!showPagesTab && tab === 'pages') {
      setInternalTab('todo');
      onTabChange?.('todo');
    }
  }, [showPagesTab, tab, onTabChange]);

  const scopedSocialPagesForSelect = useMemo(() => {
    const filtered = filterSocialPagesForScope(socialPages, scope);
    return filtered.sort((a, b) => {
      const ca = getSocialPageCountsForPeriod(
        a,
        'all',
        getCurrentWeekId(),
        anomalies
      );
      const cb = getSocialPageCountsForPeriod(
        b,
        'all',
        getCurrentWeekId(),
        anomalies
      );
      return (
        cb.reported - ca.reported ||
        cb.untreated - ca.untreated ||
        a.name.localeCompare(b.name, 'fr')
      );
    });
  }, [socialPages, scope, anomalies]);

  const currentCalendarWeek = getCurrentWeekId();
  const [weekScope, setWeekScope] = useState<'current' | 'all'>('current');
  const [search, setSearch] = useState('');
  const [communeFilter, setCommuneFilter] = useState<string>('all');
  const [natureFilter, setNatureFilter] = useState<'all' | ReportNature>('all');
  const [stage, setStage] = useState<ScooterStage>('reported');
  const stageAutoPickedRef = useRef(false);
  const [reportedUrgentOnly, setReportedUrgentOnly] = useState(false);
  const [treatedMineOnly, setTreatedMineOnly] = useState(false);
  const [sortMode, setSortMode] = useState<SortMode>(
    settings?.defaultScooterSort ?? 'priority'
  );
  const sortInitializedRef = useRef(false);
  const [userGps, setUserGps] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!sortInitializedRef.current && settings?.defaultScooterSort) {
      setSortMode(settings.defaultScooterSort);
      sortInitializedRef.current = true;
    }
  }, [settings?.defaultScooterSort]);

  useEffect(() => {
    if (deviceTelemetry.lat !== null && deviceTelemetry.lng !== null) {
      setUserGps({ lat: deviceTelemetry.lat, lng: deviceTelemetry.lng });
    }
  }, [deviceTelemetry.lat, deviceTelemetry.lng]);

  // Targeted fleet broadcasts (cached offline + live WebSocket updates)
  const BROADCAST_CACHE_KEY = 'wilaya_fleet_broadcasts_cache_v1';
  const BROADCAST_DISMISS_KEY = 'wilaya_fleet_broadcasts_dismissed_v1';

  const [broadcasts, setBroadcasts] = useState<FleetBroadcastRecord[]>(() => {
    try {
      const raw = localStorage.getItem(BROADCAST_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as FleetBroadcastRecord[];
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore invalid cache
    }
    return [];
  });

  const [dismissedBroadcastIds, setDismissedBroadcastIds] = useState<number[]>(
    () => {
      try {
        const raw = localStorage.getItem(BROADCAST_DISMISS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as number[];
          return Array.isArray(parsed) ? parsed : [];
        }
      } catch {
        // ignore
      }
      return [];
    }
  );

  const ackedBroadcastIdsRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    let active = true;
    const loadBroadcasts = async () => {
      if (!navigator.onLine) return;
      try {
        const res = await api.listActiveBroadcasts();
        if (!active) return;
        setBroadcasts(res.broadcasts);
        try {
          localStorage.setItem(
            BROADCAST_CACHE_KEY,
            JSON.stringify(res.broadcasts)
          );
        } catch {
          // ignore storage quota errors
        }
        // Automatically acknowledge delivery for newly received broadcasts
        for (const b of res.broadcasts) {
          if (
            b.active &&
            !b.myReceivedAt &&
            !ackedBroadcastIdsRef.current.has(b.id)
          ) {
            ackedBroadcastIdsRef.current.add(b.id);
            void api.ackBroadcast(b.id).catch(() => {
              ackedBroadcastIdsRef.current.delete(b.id);
            });
          }
        }
      } catch {
        // keep cached broadcasts offline
      }
    };

    void loadBroadcasts();
    const timer = window.setInterval(() => void loadBroadcasts(), 90_000);
    const onWsBroadcast = () => {
      void loadBroadcasts();
    };
    const onOnline = () => {
      void loadBroadcasts();
    };
    window.addEventListener('wilaya:fleet-broadcast', onWsBroadcast);
    window.addEventListener('online', onOnline);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('wilaya:fleet-broadcast', onWsBroadcast);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const visibleBroadcasts = useMemo(() => {
    const nowMs = Date.now();
    return broadcasts.filter((b) => {
      if (!b.active) return false;
      if (b.expiresAt && Date.parse(b.expiresAt) <= nowMs) return false;
      if (dismissedBroadcastIds.includes(b.id)) return false;
      return true;
    });
  }, [broadcasts, dismissedBroadcastIds]);

  const dismissBroadcast = (id: number) => {
    if (navigator.onLine) {
      void api.markBroadcastRead(id).catch(() => {
        // best-effort read receipt
      });
    }
    setDismissedBroadcastIds((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id].slice(-40);
      try {
        localStorage.setItem(BROADCAST_DISMISS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(initialOpenCreate);
  const [expertTreatmentId, setExpertTreatmentId] = useState<string | null>(
    null
  );
  const [editingAnomalyId, setEditingAnomalyId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.tab) {
      setInternalTab(focusRequest.tab);
      onTabChange?.(focusRequest.tab);
    }
    if (focusRequest.anomalyId) {
      setSelectedId(focusRequest.anomalyId);
    }
  }, [focusRequest]);

  // Detail & qualification modal state
  const [events, setEvents] = useState<AnomalyEventRecord[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [afterPreview, setAfterPreview] = useState<string | null>(null);
  const [statusComment, setStatusComment] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Interception qualification state (Photo AVANT + GPS -> Signalement non traité)
  const [qualifyBeforePreview, setQualifyBeforePreview] = useState<string | null>(
    null
  );
  const [qualifyCoords, setQualifyCoords] = useState<
    { lat: number; lng: number } | undefined
  >(undefined);
  const [qualifyPlaceId, setQualifyPlaceId] = useState<string | undefined>(
    undefined
  );
  const [qualifyLocation, setQualifyLocation] = useState('');
  const [qualifyGpsBusy, setQualifyGpsBusy] = useState(false);
  const [qualifyGpsStatus, setQualifyGpsStatus] = useState<string | null>(null);
  const [qualifyShowMap, setQualifyShowMap] = useState(false);

  // Create sheet state
  const allowedCircs = useMemo(() => {
    if (!scope || scope.all) return CIRCONSCRIPTIONS;
    return CIRCONSCRIPTIONS.filter((c) => scope.circonscriptions.includes(c.id));
  }, [scope]);

  const [circId, setCircId] = useState<CirconscriptionId>(
    () => allowedCircs[0]?.id || 'sidi_mhamed'
  );

  const allowedCommunes = useMemo(() => {
    const ca = CIRCONSCRIPTIONS.find((c) => c.id === circId);
    if (!ca) return [];
    if (!scope || scope.all) return ca.communes;
    return ca.communes.filter((com) => scope.communes.includes(com));
  }, [circId, scope]);

  const [commune, setCommune] = useState<string>(
    () => allowedCommunes[0] || ''
  );
  const [selectedDomainOrder, setSelectedDomainOrder] = useState<number>(1);
  const [selectedSubTypeOrder, setSelectedSubTypeOrder] = useState<number>(1);
  const [priority, setPriority] = useState<AnomalyPriority>('haute');
  const [epic, setEpic] = useState<EpicCode>('NETCOM');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | undefined>(
    undefined
  );
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);
  const [showMapPicker, setShowMapPicker] = useState(false);
  const [createGpsBusy, setCreateGpsBusy] = useState(false);
  const [createGpsStatus, setCreateGpsStatus] = useState<string | null>(null);
  const [gpsPasteInput, setGpsPasteInput] = useState('');
  const [gpsPasteBusy, setGpsPasteBusy] = useState(false);
  const [gpsPasteError, setGpsPasteError] = useState<string | null>(null);
  const [gpsOutOfScopeHint, setGpsOutOfScopeHint] = useState<string | null>(null);
  const [beforePreview, setBeforePreview] = useState<string | null>(null);
  const [createOrigin, setCreateOrigin] = useState<AnomalyOrigin>('reseaux_sociaux');
  const [sourcePageId, setSourcePageId] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceUrlChecking, setSourceUrlChecking] = useState(false);
  const [sourceUrlDup, setSourceUrlDup] = useState<{
    reference: string;
    commune: string;
    circonscription: CirconscriptionId;
    status: AnomalyStatus;
    reportNature: ReportNature;
    inScope: boolean;
    id?: string;
    location?: string;
  } | null>(null);
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);
  const [createStep, setCreateStep] = useState<1 | 2>(1);
  const [showAllDomains, setShowAllDomains] = useState(false);
  const [showSocialDetails, setShowSocialDetails] = useState(false);
  const [broadcastsExpanded, setBroadcastsExpanded] = useState(false);
  const [showGpsHelpDetails, setShowGpsHelpDetails] = useState(false);
  const [dismissedWelcomeText, setDismissedWelcomeText] = useState<string>(() => {
    try {
      return localStorage.getItem('wilaya_scooter_dismissed_welcome') || '';
    } catch {
      return '';
    }
  });

  const createAddressVoice = useVoiceDictation(lang, (spoken) => {
    setLocation((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
  });
  const createNotesVoice = useVoiceDictation(lang, (spoken) => {
    setNotes((prev) => (prev.trim() ? `${prev.trim()} · ${spoken}` : spoken));
  });
  const treatCommentVoice = useVoiceDictation(lang, (spoken) => {
    setStatusComment((prev) => (prev.trim() ? `${prev.trim()} · ${spoken}` : spoken));
  });

  useEffect(() => {
    if (initialOpenCreate) {
      setShowCreate(true);
    }
  }, [initialOpenCreate]);

  useEffect(() => {
    if (allowedCircs.length > 0 && !allowedCircs.some((c) => c.id === circId)) {
      setCircId(allowedCircs[0].id);
    }
  }, [allowedCircs, circId]);

  useEffect(() => {
    if (allowedCommunes.length > 0 && !allowedCommunes.includes(commune)) {
      setCommune(allowedCommunes[0]);
    }
  }, [allowedCommunes, commune]);

  const selectedDomain = useMemo(
    () => domains.find((d) => d.ordre === selectedDomainOrder) ?? domains[0],
    [domains, selectedDomainOrder]
  );
  const selectedSubType = useMemo(
    () =>
      selectedDomain?.types.find((tp) => tp.ordre === selectedSubTypeOrder) ??
      selectedDomain?.types[0],
    [selectedDomain, selectedSubTypeOrder]
  );

  useEffect(() => {
    if (domains.length === 0) return;
    if (domains.some((domain) => domain.ordre === selectedDomainOrder)) return;
    const firstDomain = domains[0];
    setSelectedDomainOrder(firstDomain.ordre);
    setSelectedSubTypeOrder(firstDomain.types[0]?.ordre ?? 1);
    setPriority(
      getSuggestedPriorityForDomain(
        firstDomain.groupeOrdre,
        firstDomain.macroType,
        firstDomain.ordre
      )
    );
  }, [domains, selectedDomainOrder]);

  useEffect(() => {
    if (!selectedDomain || selectedDomain.types.length === 0) return;
    if (
      selectedDomain.types.some((type) => type.ordre === selectedSubTypeOrder)
    ) {
      return;
    }
    setSelectedSubTypeOrder(selectedDomain.types[0].ordre);
  }, [selectedDomain, selectedSubTypeOrder]);

  useEffect(() => {
    setEpic((current) =>
      current === 'NETCOM' || current === 'EXTRANET'
        ? resolveEpicForDomainAndCirc(current, circId)
        : current
    );
  }, [circId]);

  const handleDomainChange = (
    nextDomainOrder: number,
    overrideCircId?: CirconscriptionId
  ) => {
    const next =
      domains.find((d) => d.ordre === nextDomainOrder) ?? selectedDomain;
    if (!next) return;
    setSelectedDomainOrder(next.ordre);
    setSelectedSubTypeOrder(next.types[0]?.ordre ?? 1);
    setPriority(
      getSuggestedPriorityForDomain(next.groupeOrdre, next.macroType, next.ordre)
    );
    setEpic(
      resolveEpicForDomainAndCirc(next.suggestedEpic, overrideCircId ?? circId)
    );
  };

  const selectedAnomaly = useMemo(
    () => anomalies.find((a) => a.id === selectedId) || null,
    [anomalies, selectedId]
  );
  const expertTreatmentRecord = useMemo(
    () => anomalies.find((a) => a.id === expertTreatmentId) || null,
    [anomalies, expertTreatmentId]
  );
  const editingAnomaly = useMemo(
    () => anomalies.find((a) => a.id === editingAnomalyId) || null,
    [anomalies, editingAnomalyId]
  );

  useEffect(() => {
    if (!showCreate && !selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (editingAnomalyId || expertTreatmentId || showGuide) return;
      if (showCreate && !createBusy) {
        setShowCreate(false);
      } else if (selectedId && !actionBusy) {
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showCreate,
    createBusy,
    selectedId,
    actionBusy,
    editingAnomalyId,
    expertTreatmentId,
    showGuide,
  ]);

  useEffect(() => {
    if (!selectedAnomaly) {
      setEvents([]);
      setAfterFile(null);
      setAfterPreview(null);
      setStatusComment('');
      setQualifyBeforePreview(null);
      setQualifyCoords(undefined);
      setQualifyPlaceId(undefined);
      setQualifyLocation('');
      setQualifyGpsStatus(null);
      setQualifyShowMap(false);
      return;
    }
    setQualifyBeforePreview(null);
    setQualifyCoords(selectedAnomaly.coordinates);
    setQualifyPlaceId(selectedAnomaly.placeId);
    setQualifyLocation(selectedAnomaly.location || '');
    setQualifyGpsStatus(
      selectedAnomaly.coordinates
        ? `GPS existant : ${selectedAnomaly.coordinates.lat.toFixed(5)}, ${selectedAnomaly.coordinates.lng.toFixed(5)}`
        : null
    );
    setQualifyShowMap(false);
    if (selectedAnomaly.id.startsWith('offline_') || !navigator.onLine) {
      setEvents([]);
      setEventsLoading(false);
      return;
    }
    setEventsLoading(true);
    api
      .getAnomalyEvents(selectedAnomaly.id)
      .then((res) => setEvents(res.events))
      .catch(() => setEvents([]))
      .finally(() => setEventsLoading(false));
  }, [selectedAnomaly?.id]);

  const baseAnomalies = useMemo(
    () =>
      scooterDirectSignalement
        ? anomalies.filter((a) => (a.reportNature ?? 'signalement') !== 'interception')
        : anomalies,
    [anomalies, scooterDirectSignalement]
  );

  const rejectedAlerts = useMemo(
    () =>
      baseAnomalies.filter(
        (a) =>
          a.validationStatus === 'rejete' &&
          (a.treatedBy === user?.id || a.assignedTo === user?.id)
      ),
    [baseAnomalies, user?.id]
  );

  const distanceById = useMemo(() => {
    const map = new Map<string, number>();
    if (!userGps) return map;
    for (const item of baseAnomalies) {
      if (item.coordinates) {
        map.set(item.id, haversineMeters(userGps, item.coordinates));
      }
    }
    return map;
  }, [baseAnomalies, userGps]);

  const availableCommunes = useMemo(() => {
    const set = new Set<string>();
    if (scope && !scope.all) {
      scope.communes.forEach((c) => set.add(c));
    }
    baseAnomalies.forEach((a) => {
      if (a.commune) set.add(a.commune);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [scope, baseAnomalies]);

  const scopedAnomalies = useMemo(() => {
    if (weekScope === 'all') return baseAnomalies;
    return baseAnomalies.filter((a) => a.week === currentCalendarWeek);
  }, [baseAnomalies, weekScope, currentCalendarWeek]);

  const perimeterStats = useMemo(() => {
    return availableCommunes.map((com) => {
      const items = scopedAnomalies.filter((a) => a.commune === com);
      const interceptions = items.filter(
        (a) =>
          (a.reportNature ?? 'signalement') === 'interception' &&
          a.status !== 'treated'
      ).length;
      const ready = items.filter(
        (a) =>
          (a.reportNature ?? 'signalement') !== 'interception' &&
          a.status !== 'treated'
      ).length;
      const treated = items.filter((a) => a.status === 'treated').length;
      const total = items.length;
      const rate = total > 0 ? Math.round((treated / total) * 100) : 100;
      return { commune: com, total, interceptions, ready, treated, rate };
    });
  }, [availableCommunes, scopedAnomalies]);

  const counts = useMemo(() => {
    const total = scopedAnomalies.length;
    const todoList = scopedAnomalies.filter((a) => a.status !== 'treated');
    const todo = todoList.length;
    const interceptions = todoList.filter(
      (a) => (a.reportNature ?? 'signalement') === 'interception'
    ).length;
    const readyTodo = todo - interceptions;
    const treatedList = scopedAnomalies.filter((a) => a.status === 'treated');
    const treated = treatedList.length;
    const myTreated = treatedList.filter(
      (a) => a.treatedBy === user?.id || a.createdBy === user?.id
    ).length;
    const rate = total > 0 ? Math.round((treated / total) * 100) : 0;
    return { total, todo, interceptions, readyTodo, treated, myTreated, rate };
  }, [scopedAnomalies, user?.id]);

  useEffect(() => {
    if (stageAutoPickedRef.current || scopedAnomalies.length === 0) return;
    stageAutoPickedRef.current = true;
    if (counts.readyTodo > 0) {
      setStage('reported');
    } else if (canQualify && counts.interceptions > 0) {
      setStage('captured');
    } else if (counts.treated > 0) {
      setStage('treated');
    }
  }, [
    scopedAnomalies.length,
    counts.readyTodo,
    counts.interceptions,
    counts.treated,
    canQualify,
  ]);

  const effectiveStage: ScooterStage =
    tab === 'mine' && stage !== 'history'
      ? 'treated'
      : !canQualify && stage === 'captured'
        ? 'reported'
        : stage;

  const visibleAnomalies = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = scopedAnomalies.filter((a) => {
      if (communeFilter !== 'all' && a.commune !== communeFilter) return false;

      if (tab === 'todo' || tab === 'mine') {
        const isInterception =
          (a.reportNature ?? 'signalement') === 'interception';
        if (effectiveStage === 'captured') {
          if (a.status === 'treated' || !isInterception) return false;
        } else if (effectiveStage === 'reported') {
          if (a.status === 'treated' || isInterception) return false;
          if (
            reportedUrgentOnly &&
            a.priority !== 'critique' &&
            a.priority !== 'haute'
          ) {
            return false;
          }
        } else if (effectiveStage === 'treated') {
          if (a.status !== 'treated') return false;
          if (
            (treatedMineOnly || tab === 'mine') &&
            a.treatedBy !== user?.id &&
            a.createdBy !== user?.id
          ) {
            return false;
          }
        } else if (effectiveStage === 'history') {
          return false;
        }
      } else if (tab === 'perimeter') {
        if (
          natureFilter !== 'all' &&
          (a.reportNature ?? 'signalement') !== natureFilter
        ) {
          return false;
        }
      }

      if (q) {
        const hay =
          `${a.reference} ${a.commune} ${a.location} ${a.notes} ${a.domaineAr || ''} ${a.treatedByName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (effectiveStage === 'treated') {
        const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
        const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
        if (tb !== ta) return tb - ta;
      }
      if (sortMode === 'nearest' && userGps) {
        const da = distanceById.get(a.id) ?? Number.POSITIVE_INFINITY;
        const db = distanceById.get(b.id) ?? Number.POSITIVE_INFINITY;
        if (da !== db) return da - db;
      }
      const pa = priorityRank(a);
      const pb = priorityRank(b);
      if (pa !== pb) return pa - pb;
      return b.reference.localeCompare(a.reference);
    });
    return sorted;
  }, [
    scopedAnomalies,
    communeFilter,
    tab,
    effectiveStage,
    reportedUrgentOnly,
    treatedMineOnly,
    natureFilter,
    user?.id,
    search,
    sortMode,
    userGps,
    distanceById,
  ]);

  const nextRecommended =
    (tab === 'todo' || tab === 'mine') &&
    (effectiveStage === 'captured' || effectiveStage === 'reported') &&
    visibleAnomalies.length > 0
      ? visibleAnomalies[0]
      : null;

  const activateLiveGps = async (options?: { sortByNearest?: boolean }) => {
    setGpsBusy(true);
    setGpsNotice(null);
    const fix = await deviceTelemetry.requestGpsNow();
    setGpsBusy(false);
    if (fix) {
      setUserGps(fix);
      if (options?.sortByNearest) {
        setSortMode('nearest');
      }
      if (!isInAlgiers(fix)) {
        setGpsNotice(
          'Position détectée hors Wilaya d’Alger — suivi et tri par proximité actifs.'
        );
      }
      return fix;
    }
    const freshError = deviceTelemetry.getLastGpsError();
    setGpsNotice(
      freshError ||
        (isInsecureGpsContext
          ? isAr
            ? 'يتطلب HTTPS لتفعيل تحديد الموقع.'
            : 'HTTPS requis pour activer la géolocalisation.'
          : isAr
            ? 'تعذر الحصول على الموقع حالياً. يرجى المحاولة مجدداً.'
            : 'Impossible d’obtenir la position pour le moment. Réessayez.')
    );
    return null;
  };

  const requestNearestGps = () => {
    void activateLiveGps({ sortByNearest: true });
  };

  const applyDetectedCoordinates = async (
    lat: number,
    lng: number,
    options?: { overwriteLocation?: boolean; fallbackLabel?: string }
  ) => {
    const overwriteLocation = Boolean(options?.overwriteLocation);
    setCoords({ lat, lng });
    setPlaceId(`osm:${lat.toFixed(6)},${lng.toFixed(6)}`);
    setGpsOutOfScopeHint(null);
    if (!navigator.onLine) {
      if (overwriteLocation || !location.trim()) {
        setLocation(
          options?.fallbackLabel?.trim() ||
            `Point GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`
        );
      }
      setCreateGpsStatus(`GPS hors ligne : ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
      return;
    }
    setCreateGpsStatus(
      isAr
        ? 'تم التقاط الموقع · جاري تحديد العنوان…'
        : 'Position GPS détectée · lecture de la rue…'
    );
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const street =
        formatOsmStreet(reverse) || options?.fallbackLabel?.trim() || '';
      if (street && (overwriteLocation || !location.trim())) {
        setLocation(street);
      } else if (!street && (overwriteLocation || !location.trim())) {
        setLocation(`Point GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`);
      }
      const admin = matchAlgiersAdminFromText(
        `${reverse.commune || ''} ${reverse.displayName || ''}`
      );
      if (
        admin.circonscription &&
        allowedCircs.some((c) => c.id === admin.circonscription)
      ) {
        setCircId(admin.circonscription);
      }
      if (admin.commune) {
        const communeAllowed =
          !scope || scope.all || scope.communes.includes(admin.commune);
        if (communeAllowed) {
          setCommune(admin.commune);
        } else {
          setGpsOutOfScopeHint(
            isAr
              ? `هذه الإحداثيات تقع في بلدية ${admin.commune} (خارج نطاق عملك).`
              : `Point situé à ${admin.commune} (hors de votre secteur affecté).`
          );
        }
      }
      setCreateGpsStatus(
        street
          ? `${street} (${lat.toFixed(5)}, ${lng.toFixed(5)})`
          : `GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`
      );
    } catch {
      if (overwriteLocation || !location.trim()) {
        setLocation(
          options?.fallbackLabel?.trim() ||
            `Point GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`
        );
      }
      setCreateGpsStatus(`GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    }
  };

  const detectCoordinatesFromPaste = async (rawOverride?: string) => {
    const raw = (rawOverride ?? gpsPasteInput).trim();
    if (!raw) {
      setGpsPasteError(
        isAr
          ? 'الصق إحداثيات GPS أو رابط خرائط Google.'
          : 'Collez des coordonnées GPS (ex. 36.7538, 3.0588) ou un lien Google Maps.'
      );
      return;
    }
    setGpsPasteError(null);
    setGpsOutOfScopeHint(null);
    setGpsPasteBusy(true);
    try {
      const resolved = await resolveGpsLinkOrCoords(raw);
      if (!isInAlgiers({ lat: resolved.lat, lng: resolved.lng })) {
        setGpsPasteError(
          isAr
            ? 'هذه الإحداثيات خارج ولاية الجزائر (16).'
            : 'Ces coordonnées sont hors de la Wilaya d’Alger (16).'
        );
        return;
      }
      await applyDetectedCoordinates(resolved.lat, resolved.lng, {
        overwriteLocation: true,
        fallbackLabel: resolved.label,
      });
    } catch (err) {
      setGpsPasteError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذّر استخراج الإحداثيات من هذا النص.'
            : 'Impossible de détecter des coordonnées GPS valides.'
      );
    } finally {
      setGpsPasteBusy(false);
    }
  };

  const getFreshLiveGps = (): { lat: number; lng: number; ageMs: number } | null => {
    const lat = deviceTelemetry.lat ?? userGps?.lat ?? null;
    const lng = deviceTelemetry.lng ?? userGps?.lng ?? null;
    if (lat === null || lng === null) return null;
    const ts = deviceTelemetry.lastGpsAt
      ? Date.parse(deviceTelemetry.lastGpsAt)
      : NaN;
    const ageMs = Number.isFinite(ts) ? Math.max(0, Date.now() - ts) : 60_000;
    return { lat, lng, ageMs };
  };

  const locateForCreate = () => {
    const live = getFreshLiveGps();
    if (live && isInAlgiers(live)) {
      void applyDetectedCoordinates(live.lat, live.lng);
      if (live.ageMs > 20_000) {
        void deviceTelemetry.requestGpsNow().then((refined) => {
          if (
            refined &&
            isInAlgiers(refined) &&
            haversineMeters(live, refined) > 20
          ) {
            void applyDetectedCoordinates(refined.lat, refined.lng);
          }
        });
      }
      return;
    }

    if (!navigator.geolocation) {
      setCreateGpsStatus('Géolocalisation indisponible sur cet appareil.');
      return;
    }
    setCreateGpsBusy(true);
    setCreateGpsStatus('Lecture de la position GPS…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setCreateGpsBusy(false);
        if (!isInAlgiers({ lat: latitude, lng: longitude })) {
          setCreateGpsStatus('Position hors Wilaya d’Alger (16).');
          return;
        }
        void applyDetectedCoordinates(latitude, longitude);
      },
      () => {
        setCreateGpsBusy(false);
        setCreateGpsStatus('Position GPS refusée ou indisponible.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleBeforeFileSelected = async (file: File) => {
    try {
      const [compressed, exifGps] = await Promise.all([
        readImageAsCompressedDataUrl(file, 1280, 0.82),
        extractExifGps(file),
      ]);
      setCreateError(null);
      setBeforePreview(compressed);
      if (exifGps && !coords && isInAlgiers(exifGps)) {
        void applyDetectedCoordinates(exifGps.lat, exifGps.lng);
      }
    } catch (err) {
      setCreateError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger cette photo.'
      );
    }
  };

  const handleAfterFileSelected = async (file: File) => {
    try {
      const compressed = await readImageAsCompressedDataUrl(file, 1280, 0.82);
      setActionMsg(null);
      setAfterFile(file);
      setAfterPreview(compressed);
    } catch (err) {
      setActionMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de charger cette photo.'
      );
    }
  };

  const activeCalendarWeek = currentCalendarWeek;
  const hasSocialMeta = Boolean(sourcePageId) || Boolean(sourceUrl.trim());
  const effectiveCreateOrigin: AnomalyOrigin = scooterDirectSignalement
    ? 'reseaux_sociaux'
    : createOrigin === 'reseaux_sociaux' || hasSocialMeta
      ? 'reseaux_sociaux'
      : 'terrain';
  const predictedReportNature: ReportNature = scooterDirectSignalement
    ? 'signalement'
    : effectiveCreateOrigin === 'terrain'
      ? 'signalement'
      : beforePreview && coords
        ? 'signalement'
        : 'interception';

  // Live Wilaya-wide duplicate check for social post URLs
  useEffect(() => {
    if (!showCreate || effectiveCreateOrigin !== 'reseaux_sociaux') {
      setSourceUrlDup(null);
      setSourceUrlChecking(false);
      return;
    }
    const trimmed = sourceUrl.trim();
    const normalized = normalizeSocialPageUrlClient(trimmed);
    if (!trimmed || trimmed.length < 8 || !normalized.includes('.')) {
      setSourceUrlDup(null);
      setSourceUrlChecking(false);
      return;
    }

    let cancelled = false;
    // Instant local match check (works offline too)
    const localMatch = anomalies.find(
      (a) =>
        a.sourceUrl &&
        normalizeSocialPageUrlClient(a.sourceUrl) === normalized
    );
    if (localMatch) {
      setSourceUrlDup({
        id: localMatch.id,
        reference: localMatch.reference,
        commune: localMatch.commune,
        circonscription: localMatch.circonscription,
        status: localMatch.status,
        reportNature: localMatch.reportNature ?? 'signalement',
        location: localMatch.location,
        inScope: true,
      });
      setSourceUrlChecking(false);
      return;
    }

    if (!navigator.onLine) {
      setSourceUrlDup(null);
      setSourceUrlChecking(false);
      return;
    }

    setSourceUrlChecking(true);
    const timer = window.setTimeout(() => {
      void api
        .checkSourceUrlDuplicate(trimmed)
        .then((res) => {
          if (cancelled) return;
          setSourceUrlDup(res.duplicate);
        })
        .catch(() => {
          if (cancelled) return;
          setSourceUrlDup(null);
        })
        .finally(() => {
          if (!cancelled) setSourceUrlChecking(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [showCreate, effectiveCreateOrigin, sourceUrl, anomalies]);

  const resetCreateForm = (targetCircId?: CirconscriptionId) => {
    setLocation('');
    setNotes('');
    setCoords(undefined);
    setPlaceId(undefined);
    setBeforePreview(null);
    setCreateOrigin('reseaux_sociaux');
    setSourcePageId('');
    setSourceUrl('');
    setSourceUrlDup(null);
    setSourceUrlChecking(false);
    setShowMapPicker(false);
    setCreateGpsStatus(null);
    setGpsPasteInput('');
    setGpsPasteError(null);
    setGpsOutOfScopeHint(null);
    setDuplicateWarning(null);
    setCreateError(null);
    setCreateStep(1);
    setShowAllDomains(false);
    setShowSocialDetails(false);
    handleDomainChange(1, targetCircId);
  };

  const openCreateSheet = () => {
    if (!canCreate) {
      setActionMsg(
        isAr
          ? 'إنشاء البلاغات مغلق من طرف الإدارة.'
          : 'La création de signalements par les scooters est désactivée par l’administration.'
      );
      return;
    }
    setCreateStep(1);
    setShowCreate(true);
  };

  const openCreateSheetFromSocialPage = (page: SocialPageRecord) => {
    if (!canCreate) {
      setActionMsg(
        isAr
          ? 'إنشاء البلاغات مغلق من طرف الإدارة.'
          : 'La création de signalements par les scooters est désactivée par l’administration.'
      );
      return;
    }
    const targetCirc =
      page.circonscription &&
      allowedCircs.some((c) => c.id === page.circonscription)
        ? page.circonscription
        : undefined;
    resetCreateForm(targetCirc);
    if (targetCirc) {
      setCircId(targetCirc);
    }
    if (
      page.commune &&
      (!scope || scope.all || scope.communes.includes(page.commune))
    ) {
      setCommune(page.commune);
    }
    setCreateOrigin('reseaux_sociaux');
    setSourcePageId(page.id);
    // Leave sourceUrl empty so the agent pastes the specific post URL (avoids colliding on the page home URL)
    setSourceUrl('');
    setShowSocialDetails(true);
    setCreateStep(1);
    setShowCreate(true);
  };

  const submitNewAnomaly = async (confirmDuplicate = false) => {
    setCreateError(null);
    setDuplicateWarning(null);
    if (!canCreate) {
      setCreateError(
        'La création de signalements par les scooters est désactivée par l’administration.'
      );
      return;
    }
    if (effectiveCreateOrigin === 'reseaux_sociaux' && sourceUrlDup) {
      setCreateError(
        sourceUrlDup.inScope
          ? isAr
            ? `هذا الرابط مسجل مسبقاً (${sourceUrlDup.reference}).`
            : `Ce lien est déjà déclaré (${sourceUrlDup.reference} · ${sourceUrlDup.commune}).`
          : isAr
            ? `هذا الرابط مسجل مسبقاً في بلدية ${sourceUrlDup.commune} (${sourceUrlDup.reference}).`
            : `Ce lien est déjà déclaré dans ${sourceUrlDup.commune} (${sourceUrlDup.reference}, hors de votre secteur).`
      );
      return;
    }
    if (scooterDirectSignalement) {
      if (requireBeforePhoto && !beforePreview) {
        setCreateError(
          isAr
            ? 'صورة "قبل" إجبارية لإنشاء التبليغ.'
            : 'La photo AVANT est obligatoire pour créer un signalement.'
        );
        return;
      }
      const trimmedVideo = sourceUrl.trim();
      if (requireVideoLink && !trimmedVideo) {
        setCreateError(
          isAr
            ? 'رابط الفيديو إجباري (HTTP/HTTPS).'
            : 'Le lien de la vidéo (http:// ou https://) est obligatoire.'
        );
        return;
      }
      if (trimmedVideo && !isValidHttpUrl(trimmedVideo)) {
        setCreateError(
          isAr
            ? 'يرجى إدخال رابط فيديو صالح يبدأ بـ http:// أو https://.'
            : 'Veuillez saisir un lien vidéo HTTP ou HTTPS valide.'
        );
        return;
      }
      if (requireGpsOnCreate && !coords) {
        setCreateError(
          isAr
            ? 'موقع GPS إجباري لإنشاء التبليغ.'
            : 'La position GPS est obligatoire pour créer un signalement.'
        );
        return;
      }
    }
    if (!commune || !location.trim()) {
      setCreateError('Veuillez renseigner la commune et le lieu précis.');
      return;
    }

    const currentWeekId = getCurrentWeekId();
    const payload = {
      week: currentWeekId,
      reportedAt: formatTodayFr(),
      circonscription: circId,
      commune,
      type: selectedDomain.macroType,
      groupeOrdre: selectedDomain.groupeOrdre,
      domaineOrdre: selectedDomain.ordre,
      domaineAr: selectedDomain.domaineAr,
      subTypeOrdre: selectedSubType?.ordre ?? 1,
      subTypeAr: selectedSubType?.labelAr,
      priority,
      epic,
      status: 'untreated' as const,
      location: location.trim(),
      notes:
        notes.trim() ||
        (effectiveCreateOrigin === 'reseaux_sociaux'
          ? 'Signalement réseaux sociaux scooter.'
          : 'Constat terrain scooter.'),
      coordinates: coords,
      placeId,
      origin: effectiveCreateOrigin,
      reportNature: predictedReportNature,
      sourcePageId:
        effectiveCreateOrigin === 'reseaux_sociaux'
          ? sourcePageId || undefined
          : undefined,
      sourceUrl:
        effectiveCreateOrigin === 'reseaux_sociaux'
          ? sourceUrl.trim() || undefined
          : undefined,
      photoBefore: beforePreview || undefined,
      confirmDuplicate,
    };

    setCreateBusy(true);
    try {
      if (!navigator.onLine) {
        if (!allowOfflineQueue) {
          setCreateError(
            'Le mode hors ligne est désactivé par l’administration. Rétablissez la connexion.'
          );
          return;
        }
        await enqueueOfflineOp({ kind: 'create_anomaly', payload });
        setShowCreate(false);
        resetCreateForm();
        setActionMsg(
          predictedReportNature === 'interception'
            ? `Interception enregistrée hors ligne (${currentWeekId}). Synchronisation automatique dès le retour réseau.`
            : `Signalement enregistré hors ligne (${currentWeekId}). Synchronisation automatique dès le retour réseau.`
        );
        return;
      }

      await api.createAnomaly(payload);
      await onRefresh();
      setShowCreate(false);
      resetCreateForm();
      setActionMsg(
        predictedReportNature === 'interception'
          ? `Interception enregistrée dans « À capter » (${currentWeekId}).`
          : `Signalement enregistré dans « Signalés » (${currentWeekId}) et transmis à votre secteur.`
      );
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_SOURCE_URL') {
        const dup = (err.details as { duplicate?: typeof sourceUrlDup } | undefined)
          ?.duplicate;
        if (dup) {
          setSourceUrlDup(dup);
          setCreateStep(1);
        }
        setCreateError(err.message);
      } else if (
        err instanceof ApiError &&
        (err.status === 409 ||
          err.code === 'DUPLICATE_PROXIMITY' ||
          err.code === 'DUPLICATE_WARNING')
      ) {
        setDuplicateWarning(err.message);
      } else if (err instanceof ApiError) {
        setCreateError(err.message);
      } else if (!allowOfflineQueue) {
        setCreateError(
          'Réseau instable et file hors ligne désactivée par l’administration.'
        );
      } else {
        await enqueueOfflineOp({ kind: 'create_anomaly', payload });
        setShowCreate(false);
        resetCreateForm();
        setActionMsg('Réseau instable : signalement placé en file hors ligne.');
      }
    } finally {
      setCreateBusy(false);
    }
  };

  const applyQualifyCoordinates = async (lat: number, lng: number) => {
    setQualifyCoords({ lat, lng });
    setQualifyPlaceId(`osm:${lat.toFixed(6)},${lng.toFixed(6)}`);
    setQualifyGpsStatus('Position GPS détectée · lecture de la rue…');
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const street = formatOsmStreet(reverse);
      if (street) {
        setQualifyLocation(street);
      }
      setQualifyGpsStatus(
        street
          ? `GPS + rue : ${street}`
          : `GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`
      );
    } catch {
      setQualifyGpsStatus(`GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    }
  };

  const locateForQualify = () => {
    const live = getFreshLiveGps();
    if (live && isInAlgiers(live)) {
      void applyQualifyCoordinates(live.lat, live.lng);
      if (live.ageMs > 20_000) {
        void deviceTelemetry.requestGpsNow().then((refined) => {
          if (
            refined &&
            isInAlgiers(refined) &&
            haversineMeters(live, refined) > 20
          ) {
            void applyQualifyCoordinates(refined.lat, refined.lng);
          }
        });
      }
      return;
    }

    if (!navigator.geolocation) {
      setQualifyGpsStatus('Géolocalisation indisponible sur cet appareil.');
      return;
    }
    setQualifyGpsBusy(true);
    setQualifyGpsStatus('Lecture de la position GPS…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setQualifyGpsBusy(false);
        if (!isInAlgiers({ lat: latitude, lng: longitude })) {
          setQualifyGpsStatus('Position hors Wilaya d’Alger (16).');
          return;
        }
        void applyQualifyCoordinates(latitude, longitude);
      },
      () => {
        setQualifyGpsBusy(false);
        setQualifyGpsStatus('Position GPS refusée ou indisponible.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleQualifyBeforeFileSelected = async (file: File) => {
    try {
      const [compressed, exifGps] = await Promise.all([
        readImageAsCompressedDataUrl(file, 1280, 0.82),
        extractExifGps(file),
      ]);
      setActionMsg(null);
      setQualifyBeforePreview(compressed);
      if (exifGps && !qualifyCoords && isInAlgiers(exifGps)) {
        void applyQualifyCoordinates(exifGps.lat, exifGps.lng);
      }
    } catch (err) {
      setActionMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de charger cette photo.'
      );
    }
  };

  const handleQualifySubmit = async () => {
    if (!selectedAnomaly) return;
    setActionMsg(null);
    if (!canQualify) {
      setActionMsg(
        'La capture d’interceptions est désactivée par l’administration.'
      );
      return;
    }
    const hasBefore = Boolean(
      qualifyBeforePreview ||
        selectedAnomaly.photosAvant?.[0]?.url ||
        selectedAnomaly.photoBefore
    );
    if (!hasBefore) {
      setActionMsg(
        'Ajoutez la photo AVANT pour capter cette interception sur le terrain.'
      );
      return;
    }
    if (!qualifyCoords) {
      setActionMsg(
        'Activez ou sélectionnez la position GPS avant de convertir en signalement.'
      );
      return;
    }

    setActionBusy(true);
    const cleanLocation =
      qualifyLocation.trim() ||
      selectedAnomaly.location ||
      `Point GPS (${qualifyCoords.lat.toFixed(5)}, ${qualifyCoords.lng.toFixed(5)})`;
    try {
      if (!navigator.onLine) {
        if (!allowOfflineQueue) {
          setActionMsg(
            'Le mode hors ligne est désactivé par l’administration : connexion requise.'
          );
          return;
        }
        await enqueueOfflineOp({
          kind: 'qualify_interception',
          anomalyId: selectedAnomaly.id,
          coordinates: qualifyCoords,
          placeId: qualifyPlaceId,
          location: cleanLocation,
          beforePhotoDataUrl: qualifyBeforePreview || undefined,
        });
        setActionMsg(
          'Capture d’interception enregistrée hors ligne (sync auto dès le retour réseau).'
        );
        setSelectedId(null);
        return;
      }

      await api.qualifyInterception(selectedAnomaly.id, {
        coordinates: qualifyCoords,
        placeId: qualifyPlaceId,
        location: cleanLocation,
        photoBefore: qualifyBeforePreview || undefined,
      });
      await onRefresh();
      setQualifyBeforePreview(null);
      setActionMsg(
        `Interception captée et classée en Signalement (${getCurrentWeekId()}) ! Vous pouvez maintenant ajouter la photo APRÈS pour traiter.`
      );
    } catch (err) {
      if (isOfflineNetworkError(err) && allowOfflineQueue) {
        await enqueueOfflineOp({
          kind: 'qualify_interception',
          anomalyId: selectedAnomaly.id,
          coordinates: qualifyCoords,
          placeId: qualifyPlaceId,
          location: cleanLocation,
          beforePhotoDataUrl: qualifyBeforePreview || undefined,
        });
        setActionMsg(
          'Réseau instable : capture enregistrée hors ligne (sync auto dès retour réseau).'
        );
        setSelectedId(null);
        return;
      }
      setActionMsg(
        err instanceof ApiError
          ? err.message
          : 'Impossible de convertir cette interception.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusUpdate = async (nextStatus: AnomalyStatus) => {
    if (!selectedAnomaly) return;
    setActionMsg(null);

    if (
      nextStatus === 'treated' &&
      (selectedAnomaly.reportNature ?? 'signalement') === 'interception'
    ) {
      setActionMsg(
        'Captez d’abord l’interception (photo AVANT + GPS) pour la transformer en signalement non traité.'
      );
      return;
    }

    const hasExistingAfter = Boolean(
      selectedAnomaly.photoAfter ||
        (selectedAnomaly.photosApres && selectedAnomaly.photosApres.length > 0)
    );

    if (
      nextStatus === 'treated' &&
      requireAfterPhoto &&
      !hasExistingAfter &&
      !afterFile &&
      !afterPreview
    ) {
      setActionMsg(
        'Une photo APRÈS intervention est obligatoire pour valider le traitement.'
      );
      return;
    }

    const hasGps = Boolean(
      selectedAnomaly.coordinates ||
        userGps ||
        (deviceTelemetry.lat !== null && deviceTelemetry.lng !== null)
    );
    if (nextStatus === 'treated' && requireGpsOnTreatment && !hasGps) {
      setActionMsg(
        'L’administration exige une position GPS active pour valider ce traitement.'
      );
      return;
    }

    setActionBusy(true);
    try {
      if (!navigator.onLine) {
        if (!allowOfflineQueue) {
          setActionMsg(
            'Le mode hors ligne est désactivé par l’administration : connexion requise.'
          );
          return;
        }
        await enqueueOfflineOp({
          kind: 'update_status',
          anomalyId: selectedAnomaly.id,
          status: nextStatus,
          comment: statusComment.trim() || undefined,
          afterPhotoDataUrl: afterPreview || undefined,
        });
        setActionMsg(
          'Traitement enregistré hors ligne (synchronisation auto dès connexion).'
        );
        setSelectedId(null);
        return;
      }

      if (afterFile) {
        await api.uploadAnomalyPhoto(selectedAnomaly.id, 'apres', afterFile);
      }
      await api.updateAnomalyStatus(
        selectedAnomaly.id,
        nextStatus,
        statusComment.trim() || undefined
      );
      await onRefresh();
      setAfterFile(null);
      setAfterPreview(null);
      setStatusComment('');
      setActionMsg(
        settings?.validationRequired
          ? 'Traitement enregistré et transmis au Chef de Section pour validation.'
          : isAr
            ? 'تم تسجيل المعالجة واعتمادها مباشرة ✓'
            : 'Traitement enregistré et validé directement ✓'
      );
    } catch (err) {
      if (isOfflineNetworkError(err) && allowOfflineQueue) {
        await enqueueOfflineOp({
          kind: 'update_status',
          anomalyId: selectedAnomaly.id,
          status: nextStatus,
          comment: statusComment.trim() || undefined,
          afterPhotoDataUrl: afterPreview || undefined,
        });
        setActionMsg(
          'Réseau instable : traitement enregistré hors ligne (sync auto dès retour réseau).'
        );
        setSelectedId(null);
        return;
      }
      setActionMsg(
        err instanceof ApiError
          ? err.message
          : 'Erreur lors de la mise à jour.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const selectedBeforeUrl =
    selectedAnomaly?.photosAvant?.[0]?.url ||
    selectedAnomaly?.photoBefore ||
    null;
  const selectedAfterUrl =
    afterPreview ||
    selectedAnomaly?.photosApres?.[0]?.url ||
    selectedAnomaly?.photoAfter ||
    null;

  const navItems: {
    id: ScooterTab;
    label: string;
    icon: typeof Clock;
    badge?: number;
  }[] = [
    {
      id: 'todo',
      label: t('tabTodo'),
      icon: Clock,
      badge: counts.todo > 0 ? counts.todo : undefined,
    },
    { id: 'perimeter', label: t('tabPerimeter'), icon: ListChecks },
    ...(showPagesTab
      ? [{ id: 'pages' as const, label: t('tabPages'), icon: Share2 }]
      : []),
    { id: 'map', label: t('tabMap'), icon: MapIcon },
    { id: 'profile', label: t('tabProfile'), icon: User },
  ];
  const mobileGridClass =
    navItems.length === 5
      ? 'grid-cols-5'
      : navItems.length === 4
        ? 'grid-cols-4'
        : 'grid-cols-3';

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl overflow-x-clip pb-[calc(6.75rem+env(safe-area-inset-bottom))] lg:pb-8">
      {/* Desktop Top Navigation Bar */}
      <div className="mb-4 hidden lg:flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'todo' as const, label: t('tabTodo'), icon: Clock, badge: counts.todo },
            { id: 'perimeter' as const, label: t('tabPerimeter'), icon: ListChecks },
            ...(showPagesTab
              ? [{ id: 'pages' as const, label: t('tabPages'), icon: Share2 }]
              : []),
            { id: 'mine' as const, label: t('tabMyDone'), icon: CheckCircle2 },
            { id: 'map' as const, label: t('tabMap'), icon: MapIcon },
            { id: 'profile' as const, label: t('tabProfile'), icon: User },
          ].map((item) => {
            const Icon = item.icon;
            const isActive = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setTab(item.id)}
                className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-2 rounded-full px-4 text-xs font-bold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                  isActive
                    ? 'bg-[var(--scooter-nav-pill)] text-[var(--scooter-nav-active-ink)]'
                    : 'text-muted hover:bg-canvas-soft hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2.2 : 1.75} />
                <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="tabular-nums rounded-full bg-ruby/12 px-1.5 py-0.5 text-[10px] font-extrabold text-ruby">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={openCreateSheet}
          disabled={!canCreate}
          className="scooter-fab inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-2 rounded-full px-5 text-xs font-extrabold disabled:opacity-45 cursor-pointer"
        >
          <Camera className="h-4 w-4 shrink-0" strokeWidth={2.1} />
          <span>
            {canCreate
              ? t('reportNew').replace('+ ', '')
              : 'Création verrouillée'}
          </span>
        </button>
      </div>

      {actionMsg && !selectedAnomaly && (
        <div
          role="status"
          aria-live="polite"
          className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-emerald/25 bg-emerald/10 ps-4 pe-1.5 py-2 text-xs font-semibold text-emerald"
        >
          <span>{actionMsg}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            aria-label={t('close')}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl hover:bg-emerald/15 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {settings?.mobileMaintenanceMode && user?.role === 'scooter' && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-3 rounded-2xl border border-ruby/35 bg-ruby/10 p-4 text-sm text-ruby"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="font-bold">Maintenance en cours</div>
            <p className="mt-0.5 text-xs text-ink">
              {settings.mobileMaintenanceMessage?.trim() ||
                "L'application terrain est temporairement en pause par l’administration."}
            </p>
          </div>
        </div>
      )}

      {settings?.mobileWelcomeBanner?.trim() &&
        dismissedWelcomeText !== settings.mobileWelcomeBanner.trim() && (
          <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/8 ps-3.5 pe-1.5 py-2 text-xs font-medium text-ink">
            <span className="min-w-0 truncate">{settings.mobileWelcomeBanner}</span>
            <button
              type="button"
              onClick={() => {
                const msg = settings.mobileWelcomeBanner?.trim() || '';
                setDismissedWelcomeText(msg);
                try {
                  localStorage.setItem('wilaya_scooter_dismissed_welcome', msg);
                } catch {
                  // ignore storage quota errors
                }
              }}
              aria-label={t('close')}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-primary/10 hover:text-ink cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

      {(settings?.mobileCustomActions ?? []).some((a) => a.enabled) && (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {(settings?.mobileCustomActions ?? [])
            .filter((a) => a.enabled)
            .map((act) => {
              const label = lang === 'ar' && act.labelAr ? act.labelAr : act.label;
              if (act.kind === 'tel') {
                const cleaned = act.value.replace(/[^0-9+]/g, '');
                return (
                  <a
                    key={act.id}
                    href={`tel:${cleaned}`}
                    className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft"
                  >
                    <Info className="h-3.5 w-3.5 text-emerald" />
                    <span>{label}</span>
                  </a>
                );
              }
              if (act.kind === 'url' && /^https?:\/\//i.test(act.value)) {
                return (
                  <a
                    key={act.id}
                    href={act.value}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-primary" />
                    <span>{label}</span>
                  </a>
                );
              }
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => setActionMsg(`${label} : ${act.value}`)}
                  className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
                >
                  <Info className="h-3.5 w-3.5 text-amber" />
                  <span>{label}</span>
                </button>
              );
            })}
        </div>
      )}

      {settings?.mobileShowBroadcastsBanner !== false && visibleBroadcasts.length > 0 && (
        <div
          role="region"
          aria-label="Consignes prioritaires de l'administration"
          className="mb-2.5 space-y-1.5"
        >
          {(broadcastsExpanded ? visibleBroadcasts : visibleBroadcasts.slice(0, 1)).map(
            (b) => {
              const isUrgent = b.priority === 'urgent';
              const isInfo = b.priority === 'info';
              return (
                <div
                  key={b.id}
                  className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 ${
                    isUrgent
                      ? 'border-ruby/35 bg-ruby/8 text-ink'
                      : isInfo
                        ? 'border-sky-500/30 bg-sky-500/8 text-ink'
                        : 'border-amber/35 bg-amber/10 text-ink'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2">
                    {isUrgent ? (
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-ruby" />
                    ) : isInfo ? (
                      <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
                    ) : (
                      <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
                    )}
                    <div className="min-w-0 text-xs">
                      <span className="font-bold">{b.title}</span>
                      <span className="mx-1.5 text-muted">·</span>
                      <span className="text-ink/85 leading-snug">{b.message}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => dismissBroadcast(b.id)}
                    aria-label="Masquer cette consigne"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-black/5 hover:text-ink cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            }
          )}
          {visibleBroadcasts.length > 1 && (
            <button
              type="button"
              onClick={() => setBroadcastsExpanded((v) => !v)}
              className="px-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
            >
              {broadcastsExpanded
                ? isAr
                  ? 'إخفاء التنبيهات الإضافية'
                  : 'Réduire les consignes'
                : isAr
                  ? `عرض ${visibleBroadcasts.length - 1} تنبيهات إضافية`
                  : `Voir ${visibleBroadcasts.length - 1} autre(s) consigne(s)`}
            </button>
          )}
        </div>
      )}

      {tab === 'profile' ? (
        <ScooterProfileTab
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode ?? (() => {})}
            xlMode={xlMode}
            onToggleXlMode={toggleXlMode}
            onOpenGuide={() => setShowGuide(true)}
            onSynced={() => void onRefresh()}
            canExitPreview={canExitPreview}
            onExitPreview={onExitPreview}
            anomalies={anomalies}
            deviceTelemetry={deviceTelemetry}
            onOpenLegal={onOpenLegal}
            onOpenCookieSettings={onOpenCookieSettings}
          />
      ) : tab === 'pages' ? (
        <ScooterSocialPagesTab
          socialPages={socialPages}
          anomalies={anomalies}
          scope={scope}
          currentWeek={currentCalendarWeek}
          online={online}
          xlMode={xlMode}
          canCreateAnomaly={canCreate}
          canAddPage={canAddSocialPage}
          onReportFromPage={openCreateSheetFromSocialPage}
          onPageAdded={async (page) => {
            if (onSocialPageAdded) {
              await onSocialPageAdded(page);
            } else {
              await onRefresh();
            }
          }}
        />
      ) : tab === 'map' ? (
        <ScooterMobileMap
          anomalies={baseAnomalies}
          availableCommunes={availableCommunes}
          userGps={
            deviceTelemetry.lat !== null && deviceTelemetry.lng !== null
              ? { lat: deviceTelemetry.lat, lng: deviceTelemetry.lng }
              : userGps
          }
          gpsAccuracyMeters={deviceTelemetry.accuracyMeters}
          gpsBusy={gpsBusy || deviceTelemetry.gpsRequesting}
          gpsStatus={deviceTelemetry.gpsStatus}
          gpsError={deviceTelemetry.gpsError}
          userName={user?.fullName ?? 'Scooter'}
          canCreate={canCreate}
          canEditLocation={canEditLocation}
          canQualify={canQualify}
          onRequestGps={() => activateLiveGps()}
          onOpenAnomaly={(id) => setSelectedId(id)}
          onTreatAnomaly={(id) => setExpertTreatmentId(id)}
          onQuickCapture={openCreateSheet}
          onAssignCoordinates={async (id, nextCoords, nextPlaceId, street) => {
            const target = anomalies.find((a) => a.id === id);
            const shouldFillStreet =
              Boolean(street) && (!target?.location || target.location.trim().length < 4);
            await api.patchAnomaly(id, {
              coordinates: nextCoords,
              placeId: nextPlaceId,
              ...(shouldFillStreet ? { location: street } : {}),
            });
            await onRefresh();
          }}
          onOpenNewWithLocation={(prefill) => {
            const targetCirc =
              prefill.circonscription &&
              allowedCircs.some((c) => c.id === prefill.circonscription)
                ? prefill.circonscription
                : undefined;
            resetCreateForm(targetCirc);
            if (targetCirc) {
              setCircId(targetCirc);
            }
            const targetCircObj = CIRCONSCRIPTIONS.find(
              (c) => c.id === (targetCirc ?? circId)
            );
            const targetAllowedCommunes = targetCircObj
              ? !scope || scope.all
                ? targetCircObj.communes
                : targetCircObj.communes.filter((com) =>
                    scope.communes.includes(com)
                  )
              : allowedCommunes;
            if (
              prefill.commune &&
              targetAllowedCommunes.includes(prefill.commune)
            ) {
              setCommune(prefill.commune);
            } else if (targetCirc && targetAllowedCommunes.length > 0) {
              setCommune(targetAllowedCommunes[0]);
            }
            if (prefill.location) setLocation(prefill.location);
            if (prefill.coordinates) {
              setCoords(prefill.coordinates);
              setPlaceId(
                `osm:${prefill.coordinates.lat.toFixed(6)},${prefill.coordinates.lng.toFixed(6)}`
              );
              setCreateGpsStatus(
                prefill.location
                  ? `GPS + rue : ${prefill.location}`
                  : `GPS ${prefill.coordinates.lat.toFixed(5)}, ${prefill.coordinates.lng.toFixed(5)}`
              );
            }
            setShowCreate(true);
          }}
        />
      ) : (
        <div className={`space-y-3.5 ${xlMode ? 'text-[15px]' : ''}`}>
          {/* Road Safety Speed Notice (Non-blocking) */}
          {deviceTelemetry.currentSpeedKmh !== null &&
            deviceTelemetry.currentSpeedKmh > 12 && (
              <div
                role="status"
                className="flex items-center gap-3 rounded-2xl border border-amber/40 bg-amber/15 px-4 py-3 text-sm font-bold text-ink"
              >
                <AlertTriangle className="h-5 w-5 shrink-0 text-amber" />
                <span>
                  {isAr
                    ? `الدراجة في حركة (${deviceTelemetry.currentSpeedKmh} كم/سا) — توقف قبل استخدام الهاتف.`
                    : `Scooter en mouvement (${deviceTelemetry.currentSpeedKmh} km/h) — arrêtez-vous avant de toucher l’écran.`}
                </span>
              </div>
            )}

          {/* Pending Offline Sync 1-Tap Card */}
          {pendingCount > 0 && (
            <div
              className={`ui-card flex flex-wrap items-center justify-between gap-3 p-3.5 ${
                online
                  ? 'border-primary/35 bg-primary/8'
                  : 'border-amber/35 bg-amber/10'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                    online
                      ? 'scooter-cta-navy'
                      : 'bg-amber/20 text-amber'
                  }`}
                >
                  {online ? (
                    <RefreshCw
                      className={`h-5 w-5 ${isSyncing ? 'animate-spin' : ''}`}
                    />
                  ) : (
                    <WifiOff className="h-5 w-5" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-ink">
                    {isAr
                      ? `${pendingCount} ملفات محفوظة في الهاتف`
                      : `${pendingCount} dossier(s) gardé(s) sur téléphone`}
                  </div>
                  <div className="text-xs text-muted">
                    {online
                      ? isAr
                        ? 'الأنترنت متوفر — اضغط لإرسالها الآن'
                        : 'Connexion revenue — appuyez pour envoyer'
                      : isAr
                        ? 'سيتم الإرسال تلقائياً عند توفر الأنترنت'
                        : 'Envoi automatique dès le retour du réseau'}
                  </div>
                </div>
              </div>
              {online && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void triggerSync()}
                  className="scooter-cta-navy inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold shadow-xs disabled:opacity-60 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  <span>{isAr ? 'إرسال الكل' : 'Envoyer maintenant'}</span>
                </button>
              )}
            </div>
          )}

          {/* Hero Card with Algiers Scooter Photo Background & Lightweight Directional Scrim */}
          <section className="scooter-hero scooter-panel-in">
            <img
              src="/assets/aistudio/Gemini_Generated_Image_5a9bc837dd09042c_7bbc9696.jpeg"
              alt=""
              aria-hidden="true"
              loading="eager"
              decoding="async"
              fetchPriority="high"
              className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[72%_28%]"
            />
            <div
              aria-hidden="true"
              className="scooter-hero-scrim pointer-events-none absolute inset-0"
            />

            <div className="relative z-10 space-y-2.5 p-3.5 sm:space-y-3.5 sm:p-5.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[13px] font-bold tracking-tight text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
                    {isAr ? 'تنظيم العمل الميداني' : 'Organisation terrain'}
                  </div>
                  <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                    <span className="font-display text-[30px] sm:text-[44px] font-extrabold leading-none tracking-tight tabular-nums text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)]">
                      {counts.rate}%
                    </span>
                    <span className="tabular-nums text-[13px] font-semibold text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
                      {isAr
                        ? `${counts.todo} قيد الانتظار · ${counts.treated} منتهية`
                        : `${counts.todo} à faire · ${counts.treated} traités`}
                    </span>
                  </div>
                </div>

                <div
                  role="group"
                  aria-label={isAr ? 'تصفية حسب الأسبوع' : 'Filtrer par semaine'}
                  className="scooter-hero-pill-group inline-flex shrink-0 items-center gap-0.5 rounded-full p-1"
                >
                  <button
                    type="button"
                    aria-pressed={weekScope === 'current'}
                    onClick={() => setWeekScope('current')}
                    className={`min-h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                      weekScope === 'current'
                        ? 'scooter-hero-pill-active'
                        : 'text-white/90 hover:text-white'
                    }`}
                  >
                    {isAr
                      ? currentCalendarWeek.replace(/^S/i, 'أ')
                      : currentCalendarWeek}
                  </button>
                  <button
                    type="button"
                    aria-pressed={weekScope === 'all'}
                    onClick={() => setWeekScope('all')}
                    className={`min-h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                      weekScope === 'all'
                        ? 'scooter-hero-pill-active'
                        : 'text-white/90 hover:text-white'
                    }`}
                  >
                    {isAr ? 'الكل' : 'Tout'}
                  </button>
                </div>
              </div>

              {/* Linear Progress Bar */}
              <div
                role="progressbar"
                aria-valuenow={counts.rate}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 w-full overflow-hidden rounded-full bg-black/30 ring-1 ring-white/15"
              >
                <div
                  className="h-full rounded-full bg-[#34d399] transition-[width] duration-500 ease-out motion-reduce:transition-none"
                  style={{ width: `${Math.max(0, Math.min(100, counts.rate))}%` }}
                />
              </div>

              {/* Compact Readiness Footer inside Hero */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-xs">
                <div className="flex flex-wrap items-center gap-3.5 font-bold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)]">
                  {!online && (
                    <span className="inline-flex items-center gap-1.5 text-[#fcd34d]">
                      <WifiOff className="h-3.5 w-3.5" />
                      {t('offline')}
                    </span>
                  )}

                  <span
                    className={`inline-flex items-center gap-1.5 ${
                      deviceTelemetry.lat !== null || userGps
                        ? 'text-white'
                        : isInsecureGpsContext
                          ? 'text-[#fcd34d]'
                          : deviceTelemetry.gpsStatus === 'denied'
                            ? 'text-[#fca5a5]'
                            : 'text-white/85'
                    }`}
                  >
                    <Compass className="h-3.5 w-3.5 text-[#6ee7b7]" />
                    {deviceTelemetry.lat !== null || userGps
                      ? isAr
                        ? 'GPS جاهز'
                        : 'GPS prêt'
                      : isInsecureGpsContext
                        ? isAr
                          ? 'يتطلب HTTPS'
                          : 'HTTPS requis'
                        : deviceTelemetry.gpsStatus === 'denied'
                          ? isAr
                            ? 'GPS مرفوض'
                            : 'GPS bloqué'
                          : isAr
                            ? 'GPS غير مفعّل'
                            : 'GPS inactif'}
                  </span>

                  {deviceTelemetry.batteryLevel !== null && (
                    <span
                      className={`inline-flex items-center gap-1 tabular-nums ${
                        deviceTelemetry.batteryLevel <= lowBatteryAlertPct &&
                        !deviceTelemetry.isCharging
                          ? 'font-extrabold text-[#fca5a5]'
                          : 'text-white/95'
                      }`}
                    >
                      {deviceTelemetry.isCharging ? (
                        <BatteryCharging className="h-3.5 w-3.5 text-[#93c5fd]" />
                      ) : deviceTelemetry.batteryLevel <= lowBatteryAlertPct ? (
                        <BatteryLow className="h-3.5 w-3.5 text-[#fca5a5]" />
                      ) : (
                        <BatteryFull className="h-3.5 w-3.5 text-[#6ee7b7]" />
                      )}
                      {deviceTelemetry.batteryLevel}%
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void activateLiveGps()}
                  disabled={gpsBusy || deviceTelemetry.gpsRequesting}
                  className="scooter-hero-action inline-flex min-h-8 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3.5 text-xs font-extrabold transition-[background-color,transform] duration-150 active:scale-95 disabled:opacity-60 motion-reduce:transition-none cursor-pointer"
                >
                  <Crosshair className={`h-3.5 w-3.5 ${gpsBusy || deviceTelemetry.gpsRequesting ? 'animate-spin' : ''}`} />
                  <span>
                    {gpsBusy || deviceTelemetry.gpsRequesting
                      ? t('gpsLocating')
                      : isAr
                        ? 'تحديث'
                        : 'Actualiser'}
                  </span>
                </button>
              </div>
            </div>
          </section>

          {/* Bento Stage Cards */}
          <section
            className={`grid gap-2 sm:gap-3 ${
              canQualify
                ? 'grid-cols-4 sm:grid-cols-2 lg:grid-cols-4'
                : 'grid-cols-3 sm:grid-cols-3 lg:grid-cols-3'
            }`}
          >
            {/* 1. Capté réseaux (only visible when role has captation enabled) */}
            {canQualify && (
            <button
              type="button"
              aria-pressed={
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'captured'
              }
              onClick={() => {
                if (tab === 'mine') setTab('todo');
                setStage('captured');
              }}
              className={`scooter-tile flex min-h-[72px] flex-col justify-between p-2.5 text-start cursor-pointer sm:min-h-[124px] sm:p-4 ${
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'captured'
                  ? 'border-amber/60 ring-2 ring-amber/30'
                  : ''
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="scooter-well-amber inline-flex h-7 w-7 shrink-0 sm:h-11 sm:w-11 items-center justify-center rounded-full">
                  <Share2 className="h-3.5 w-3.5 sm:h-[19px] sm:w-[19px]" strokeWidth={2} />
                </span>
                <span className="font-display text-xl font-extrabold leading-none tabular-nums text-ink sm:text-[28px]">
                  {counts.interceptions}
                </span>
              </div>
              <div className="mt-1.5 sm:mt-3">
                <div className="truncate text-[11px] font-extrabold leading-tight text-ink sm:whitespace-normal sm:text-[15px]">
                  <span className="sm:hidden">{isAr ? 'مرصود' : 'Captés'}</span>
                  <span className="hidden sm:inline">{isAr ? 'مرصود الشبكات' : 'Capté réseaux'}</span>
                </div>
                <div className="mt-0.5 hidden text-xs font-medium text-muted sm:block">
                  {isAr ? 'صورة قبل + GPS' : 'À capter sur place'}
                </div>
              </div>
            </button>
            )}

            {/* 2. Signalé */}
            <button
              type="button"
              aria-pressed={
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'reported'
              }
              onClick={() => {
                if (tab === 'mine') setTab('todo');
                setStage('reported');
              }}
              className={`scooter-tile flex min-h-[72px] flex-col justify-between p-2.5 text-start cursor-pointer sm:min-h-[124px] sm:p-4 ${
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'reported'
                  ? 'border-ruby/60 ring-2 ring-ruby/30'
                  : ''
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="scooter-well-coral inline-flex h-7 w-7 shrink-0 sm:h-11 sm:w-11 items-center justify-center rounded-full">
                  <Camera className="h-3.5 w-3.5 sm:h-[19px] sm:w-[19px]" strokeWidth={2} />
                </span>
                <span className="font-display text-xl font-extrabold leading-none tabular-nums text-ink sm:text-[28px]">
                  {counts.readyTodo}
                </span>
              </div>
              <div className="mt-1.5 sm:mt-3">
                <div className="truncate text-[11px] font-extrabold leading-tight text-ink sm:whitespace-normal sm:text-[15px]">
                  <span className="sm:hidden">{isAr ? 'مبلّغ' : 'Signalés'}</span>
                  <span className="hidden sm:inline">{isAr ? 'مبلّغ' : 'Signalé'}</span>
                </div>
                <div className="mt-0.5 hidden text-xs font-medium text-muted sm:block">
                  {isAr ? 'جاهز للمعالجة' : 'Prêt à clôturer'}
                </div>
              </div>
            </button>

            {/* 3. Point traité */}
            <button
              type="button"
              aria-pressed={
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'treated'
              }
              onClick={() => {
                setTreatedMineOnly(false);
                if (tab === 'mine') setTab('todo');
                setStage('treated');
              }}
              className={`scooter-tile flex min-h-[72px] flex-col justify-between p-2.5 text-start cursor-pointer sm:min-h-[124px] sm:p-4 ${
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'treated'
                  ? 'border-emerald/60 ring-2 ring-emerald/30'
                  : ''
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="scooter-well-mint inline-flex h-7 w-7 shrink-0 sm:h-11 sm:w-11 items-center justify-center rounded-full">
                  <CheckCircle2 className="h-3.5 w-3.5 sm:h-[19px] sm:w-[19px]" strokeWidth={2} />
                </span>
                <span className="font-display text-xl font-extrabold leading-none tabular-nums text-ink sm:text-[28px]">
                  {counts.treated}
                </span>
              </div>
              <div className="mt-1.5 sm:mt-3">
                <div className="truncate text-[11px] font-extrabold leading-tight text-ink sm:whitespace-normal sm:text-[15px]">
                  <span className="sm:hidden">{isAr ? 'معالجة' : 'Traités'}</span>
                  <span className="hidden sm:inline">{isAr ? 'نقطة معالجة' : 'Point traité'}</span>
                </div>
                <div className="mt-0.5 hidden text-xs font-medium text-muted sm:block">
                  {isAr ? `${counts.myTreated} من إنجازي` : `${counts.myTreated} par moi`}
                </div>
              </div>
            </button>

            {/* 4. Historique */}
            <button
              type="button"
              aria-pressed={
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'history'
              }
              onClick={() => {
                if (tab === 'mine') setTab('todo');
                setStage('history');
              }}
              className={`scooter-tile flex min-h-[72px] flex-col justify-between p-2.5 text-start cursor-pointer sm:min-h-[124px] sm:p-4 ${
                (tab === 'todo' || tab === 'mine') && effectiveStage === 'history'
                  ? 'border-primary/50 ring-2 ring-primary/25'
                  : ''
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span className="scooter-well-blue inline-flex h-7 w-7 shrink-0 sm:h-11 sm:w-11 items-center justify-center rounded-full">
                  <History className="h-3.5 w-3.5 sm:h-[19px] sm:w-[19px]" strokeWidth={2} />
                </span>
                <ArrowRight className={`h-4 w-4 text-muted sm:h-5 sm:w-5 ${isAr ? 'rotate-180' : ''}`} />
              </div>
              <div className="mt-1.5 sm:mt-3">
                <div className="truncate text-[11px] font-extrabold leading-tight text-ink sm:whitespace-normal sm:text-[15px]">
                  {isAr ? 'السجل' : 'Historique'}
                </div>
                <div className="mt-0.5 hidden text-xs font-medium text-muted sm:block">
                  {isAr ? 'تتبع كل التدخلات' : 'Journal terrain'}
                </div>
              </div>
            </button>
          </section>

          {/* GPS Guidance & Low Battery Notices (only shown when actionable) */}
          {(user?.role === 'scooter' && deviceTelemetry.lat === null && !userGps) ||
          (deviceTelemetry.batteryLevel !== null &&
            !deviceTelemetry.isCharging &&
            deviceTelemetry.batteryLevel <= lowBatteryAlertPct) ? (
            <div className="space-y-2.5">

            {user?.role === 'scooter' &&
              deviceTelemetry.lat === null &&
              !userGps && (
                <div
                  role="region"
                  aria-label="Activation du suivi GPS en direct"
                  className={`rounded-xl border px-3 py-2.5 text-xs ${
                    isInsecureGpsContext
                      ? 'border-amber/30 bg-amber/8'
                      : deviceTelemetry.gpsStatus === 'denied'
                        ? 'border-ruby/30 bg-ruby/8'
                        : 'border-primary/20 bg-primary/6'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <Navigation
                        className={`h-4 w-4 shrink-0 ${
                          isInsecureGpsContext
                            ? 'text-amber'
                            : deviceTelemetry.gpsStatus === 'denied'
                              ? 'text-ruby'
                              : 'text-primary'
                        }`}
                      />
                      <span className="truncate font-semibold text-ink">
                        {isInsecureGpsContext
                          ? isAr
                            ? 'يتطلب HTTPS لتفعيل GPS'
                            : 'HTTPS requis pour le GPS'
                          : deviceTelemetry.gpsStatus === 'denied'
                            ? isAr
                              ? 'GPS مرفوض في الهاتف'
                              : 'GPS bloqué sur le téléphone'
                            : isAr
                              ? 'فعّل GPS لترتيب المهام حسب القرب'
                              : 'Activez le GPS pour trier par proximité'}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {!isInsecureGpsContext && deviceTelemetry.gpsStatus === 'denied' && (
                        <button
                          type="button"
                          onClick={() => setShowGpsHelpDetails((v) => !v)}
                          className="min-h-9 rounded-lg px-2 text-xs font-semibold text-ink/80 underline-offset-2 hover:underline cursor-pointer"
                        >
                          {showGpsHelpDetails
                            ? isAr
                              ? 'إخفاء'
                              : 'Masquer'
                            : isAr
                              ? 'كيف؟'
                              : 'Comment ?'}
                        </button>
                      )}
                      {!isInsecureGpsContext && (
                        <button
                          type="button"
                          onClick={() => void activateLiveGps({ sortByNearest: true })}
                          disabled={gpsBusy || deviceTelemetry.gpsRequesting}
                          className={`inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-bold hover:brightness-110 disabled:opacity-60 cursor-pointer ${
                            deviceTelemetry.gpsStatus === 'denied'
                              ? 'bg-ruby text-white'
                              : 'scooter-cta-navy'
                          }`}
                        >
                          {gpsBusy || deviceTelemetry.gpsRequesting ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Crosshair className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {deviceTelemetry.gpsStatus === 'denied'
                              ? isAr
                                ? 'إعادة'
                                : 'Réessayer'
                              : isAr
                                ? 'تفعيل'
                                : 'Activer'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                  {showGpsHelpDetails &&
                    !isInsecureGpsContext &&
                    deviceTelemetry.gpsStatus === 'denied' && (
                      <div className="mt-2 space-y-1.5 border-t border-ruby/20 pt-2 text-[11px] leading-relaxed text-muted">
                        <p>
                          {platform.isIOS
                            ? isAr
                              ? platform.isStandalone
                                ? 'الإعدادات > الخصوصية والأمن > خدمات الموقع > مواقع Safari (أو تطبيق الشاشة الرئيسية) > « أثناء استخدام التطبيق » + الموقع الدقيق، ثم أعد تحميل التطبيق.'
                                : 'الإعدادات > الخصوصية والأمن > خدمات الموقع > مواقع Safari > « أثناء استخدام التطبيق » + الموقع الدقيق، ثم أعد تحميل الصفحة.'
                              : platform.isStandalone
                                ? 'Réglages > Confidentialité et sécurité > Service de localisation > Sites web Safari (ou app sur l’écran d’accueil) > « Lorsque l’app est active » + Position exacte, puis rechargez.'
                                : 'Réglages > Confidentialité et sécurité > Service de localisation > Sites web Safari > « Lorsque l’app est active » + Position exacte, puis rechargez.'
                            : isAr
                              ? 'اسمح للموقع من إعدادات المتصفح ثم اضغط إعادة المحاولة.'
                              : 'Autorisez la position dans les réglages de votre navigateur puis appuyez sur Réessayer.'}
                        </p>
                        {platform.isIOS && (
                          <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-ruby/35 bg-surface px-3 text-xs font-semibold text-ruby hover:bg-ruby/5 cursor-pointer"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>{isAr ? 'إعادة التحميل' : 'Recharger'}</span>
                          </button>
                        )}
                      </div>
                    )}
                </div>
              )}

            {deviceTelemetry.batteryLevel !== null &&
              !deviceTelemetry.isCharging &&
              deviceTelemetry.batteryLevel <= lowBatteryAlertPct && (
                <div className="flex items-center gap-2 rounded-xl border border-ruby/30 bg-ruby/10 px-3.5 py-2.5 text-xs font-bold text-ruby">
                  <BatteryLow className="h-4 w-4 shrink-0" />
                  <span>
                    {isAr
                      ? `البطارية ضعيفة (${deviceTelemetry.batteryLevel}%) — اشحن الهاتف قريباً.`
                      : `Batterie faible (${deviceTelemetry.batteryLevel}%) — pensez à recharger votre téléphone.`}
                  </span>
                </div>
              )}
            </div>
          ) : null}

          {/* Rejection Alerts Banner */}
          {rejectedAlerts.length > 0 && (
            <section className="rounded-2xl border border-ruby/35 bg-ruby/10 p-3.5">
              <div className="flex items-center gap-2 text-sm font-extrabold text-ruby">
                <ShieldAlert className="h-5 w-5 shrink-0" />
                <span>
                  {isAr
                    ? `${rejectedAlerts.length} مهام مرفوضة — تحتاج إعادة`
                    : `${rejectedAlerts.length} dossier(s) à refaire`}
                </span>
              </div>
              <div className="mt-2 space-y-2">
                {rejectedAlerts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-ruby/25 bg-surface px-3.5 py-2.5 text-start text-xs hover:bg-canvas-soft cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="font-mono-tabular font-bold text-ink">
                        {item.reference}
                      </span>{' '}
                      <span className="font-semibold text-muted">
                        · {item.commune}
                      </span>
                      {item.validationComment && (
                        <span className="block truncate text-xs font-medium text-ruby">
                          {item.validationComment}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 rounded-lg bg-ruby px-2.5 py-1.5 text-xs font-bold text-white">
                      {isAr ? 'تصحيح ←' : 'Corriger →'}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Hero Next Recommended Mission Card */}
          {nextRecommended && !search.trim() && (
            <section className="ui-card border-primary/35 bg-primary/8 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                  <Zap className="h-4 w-4 shrink-0" />
                  <span>
                    {effectiveStage === 'captured'
                      ? isAr
                        ? 'النقطة التالية من الشبكات'
                        : 'Prochain point capté (réseaux)'
                      : isAr
                        ? 'النقطة التالية المبلّغ عنها'
                        : 'Prochain point signalé (non traité)'}
                  </span>
                </div>
                {distanceById.has(nextRecommended.id) && (
                  <span className="font-mono-tabular shrink-0 whitespace-nowrap rounded-lg bg-surface px-2.5 py-1 text-xs font-extrabold text-primary shadow-2xs">
                    {isAr ? 'على بعد ' : 'à '}
                    {formatDistance(distanceById.get(nextRecommended.id)!)}
                  </span>
                )}
              </div>

              <div>
                <div className="text-base font-extrabold text-ink">
                  {nextRecommended.domaineAr || nextRecommended.commune}
                </div>
                <div className="mt-0.5 text-sm font-semibold text-muted">
                  {nextRecommended.commune} · {nextRecommended.location}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {nextRecommended.coordinates && (
                  <a
                    href={buildDirectionsUrl({
                      destination: nextRecommended.coordinates,
                      origin: userGps,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-12 whitespace-nowrap items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 text-sm font-extrabold text-ink transition-[colors,transform] duration-150 hover:bg-canvas-soft active:scale-[0.99] motion-reduce:transition-none"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0 text-primary" />
                    <span>{isAr ? 'اذهب للموقع (GPS)' : 'Y aller (GPS)'}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    if (
                      (nextRecommended.reportNature ?? 'signalement') !==
                      'interception'
                    ) {
                      setExpertTreatmentId(nextRecommended.id);
                    } else {
                      setSelectedId(nextRecommended.id);
                    }
                  }}
                  className={`inline-flex min-h-12 whitespace-nowrap items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-white shadow-xs transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.99] motion-reduce:transition-none cursor-pointer ${
                    (nextRecommended.reportNature ?? 'signalement') ===
                    'interception'
                      ? 'bg-amber'
                      : 'bg-emerald'
                  } ${nextRecommended.coordinates ? '' : 'sm:col-span-2'}`}
                >
                  <Camera className="h-4 w-4 shrink-0" />
                  <span>
                    {(nextRecommended.reportNature ?? 'signalement') ===
                    'interception'
                      ? isAr
                        ? '1. التقط صورة قبل'
                        : '1. Prendre photo sur place'
                      : isAr
                        ? '2. إنهاء (صورة بعد)'
                        : '2. Clôturer (Photo APRÈS)'}
                  </span>
                </button>
              </div>
            </section>
          )}

          {/* Big Pill Search + Sort Nearest + Simple Filter Pills */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isAr ? 'ابحث عن شارع أو بلدية…' : 'Chercher rue, commune…'
                  }
                  className={`w-full min-h-12 rounded-full border border-line bg-surface ps-11 text-sm text-ink shadow-[0_1px_4px_rgba(8,32,63,0.04)] placeholder:text-muted/75 focus:border-primary/50 focus:outline-none ${
                    search ? 'pe-11' : 'pe-4'
                  }`}
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label={isAr ? 'مسح البحث' : 'Effacer la recherche'}
                    className="absolute end-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (sortMode === 'nearest' && userGps) {
                    setSortMode('priority');
                  } else {
                    requestNearestGps();
                  }
                }}
                disabled={gpsBusy}
                className={`inline-flex min-h-12 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-4 text-xs font-extrabold shadow-[0_1px_4px_rgba(8,32,63,0.04)] transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                  sortMode === 'nearest' && userGps
                    ? 'border-emerald bg-emerald text-white'
                    : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                }`}
              >
                {gpsBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : sortMode === 'nearest' && userGps ? (
                  <ArrowUpDown className="h-4 w-4" />
                ) : (
                  <Navigation className="h-3.5 w-3.5 text-emerald" />
                )}
                <span>
                  {gpsBusy
                    ? t('gpsLocating')
                    : sortMode === 'nearest' && userGps
                      ? t('sortNearest')
                      : t('sortPriority')}
                </span>
              </button>
            </div>

            {gpsNotice && (
              <p className="px-1 text-xs font-medium text-amber">{gpsNotice}</p>
            )}

            {/* Context-Aware Sub-Filters per Organized Section */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
              {(tab === 'todo' || tab === 'mine') &&
                effectiveStage === 'reported' && (
                  <>
                    <button
                      type="button"
                      aria-pressed={!reportedUrgentOnly}
                      onClick={() => setReportedUrgentOnly(false)}
                      className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                        !reportedUrgentOnly
                          ? 'scooter-chip-active shadow-xs'
                          : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                      }`}
                    >
                      {isAr
                        ? `الكل (${counts.readyTodo})`
                        : `Tous (${counts.readyTodo})`}
                    </button>
                    <button
                      type="button"
                      aria-pressed={reportedUrgentOnly}
                      onClick={() => setReportedUrgentOnly(true)}
                      className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                        reportedUrgentOnly
                          ? 'border-ruby bg-ruby text-white shadow-xs'
                          : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                      }`}
                    >
                      {isAr ? 'المستعجلة فقط' : 'Urgents'}
                    </button>
                  </>
                )}

              {(tab === 'todo' || tab === 'mine') &&
                effectiveStage === 'treated' && (
                  <>
                    <button
                      type="button"
                      aria-pressed={!treatedMineOnly && tab !== 'mine'}
                      onClick={() => {
                        setTreatedMineOnly(false);
                        if (tab === 'mine') setTab('todo');
                      }}
                      className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                        !treatedMineOnly && tab !== 'mine'
                          ? 'scooter-chip-active shadow-xs'
                          : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                      }`}
                    >
                      {isAr
                        ? `كل المعالجة (${counts.treated})`
                        : `Tous (${counts.treated})`}
                    </button>
                    <button
                      type="button"
                      aria-pressed={treatedMineOnly || tab === 'mine'}
                      onClick={() => setTreatedMineOnly(true)}
                      className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                        treatedMineOnly || tab === 'mine'
                          ? 'border-emerald bg-emerald text-white shadow-xs'
                          : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                      }`}
                    >
                      {isAr
                        ? `معالجاتي (${counts.myTreated})`
                        : `Par moi (${counts.myTreated})`}
                    </button>
                  </>
                )}

              {tab === 'perimeter' &&
                canQualify &&
                (
                  [
                    { id: 'all' as const, label: t('natureAll') },
                    { id: 'signalement' as const, label: t('natureSignalement') },
                    { id: 'interception' as const, label: t('natureInterception') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={natureFilter === opt.id}
                    onClick={() => setNatureFilter(opt.id)}
                    className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                      natureFilter === opt.id
                        ? 'scooter-chip-active shadow-xs'
                        : 'border-line bg-surface text-ink hover:bg-canvas-soft'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
            </div>

            {/* Commune Quick Filter Strip (when assigned to > 1 commune) */}
            {availableCommunes.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                <button
                  type="button"
                  aria-pressed={communeFilter === 'all'}
                  onClick={() => setCommuneFilter('all')}
                  className={`min-h-10 shrink-0 whitespace-nowrap rounded-xl border px-3 text-xs font-bold transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
                    communeFilter === 'all'
                      ? 'border-ink bg-ink text-surface'
                      : 'border-line bg-surface text-muted hover:text-ink'
                  }`}
                >
                  {isAr ? 'كل البلديات' : 'Toutes communes'}
                </button>
                {availableCommunes.map((com) => (
                  <button
                    key={com}
                    type="button"
                    aria-pressed={communeFilter === com}
                    onClick={() =>
                      setCommuneFilter((cur) => (cur === com ? 'all' : com))
                    }
                    className={`min-h-10 shrink-0 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition-colors duration-150 motion-reduce:transition-none cursor-pointer ${
                      communeFilter === com
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {com}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Perimeter Breakdown Cards when tab === 'perimeter' */}
          {tab === 'perimeter' && perimeterStats.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-muted">
                  {isAr
                    ? `البلديات (${perimeterStats.length})`
                    : `Communes du secteur (${perimeterStats.length})`}
                </h3>
                {communeFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCommuneFilter('all')}
                    className="min-h-10 text-xs font-bold text-primary hover:underline cursor-pointer"
                  >
                    {isAr ? 'عرض الكل' : `Réinitialiser (${communeFilter})`}
                  </button>
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {perimeterStats.map((st) => (
                  <div
                    key={st.commune}
                    className="ui-card flex flex-col justify-between gap-2.5 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-extrabold text-ink">
                        {st.commune}
                      </span>
                      <span className="font-mono-tabular text-xs font-extrabold text-emerald">
                        {st.rate}%
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-canvas-soft">
                      <div
                        className="h-full rounded-full bg-emerald transition-all"
                        style={{ width: `${st.rate}%` }}
                      />
                    </div>
                    <div
                      className={`grid gap-1.5 text-center text-[11px] font-mono-tabular ${
                        canQualify ? 'grid-cols-3' : 'grid-cols-2'
                      }`}
                    >
                      {canQualify && (
                        <button
                          type="button"
                          onClick={() => {
                            setCommuneFilter(st.commune);
                            setStage('captured');
                            setTab('todo');
                          }}
                          className="min-h-10 rounded-xl bg-amber/10 px-1.5 py-1 text-amber hover:bg-amber/15 cursor-pointer"
                        >
                          <div className="font-extrabold">{st.interceptions}</div>
                          <div className="font-sans text-[10px]">
                            {isAr ? 'شبكات' : 'Captés'}
                          </div>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCommuneFilter(st.commune);
                          setStage('reported');
                          setTab('todo');
                        }}
                        className="min-h-10 rounded-xl bg-ruby/10 px-1.5 py-1 text-ruby hover:bg-ruby/15 cursor-pointer"
                      >
                        <div className="font-extrabold">{st.ready}</div>
                        <div className="font-sans text-[10px]">
                          {isAr ? 'مبلغ' : 'Signalés'}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCommuneFilter(st.commune);
                          setStage('treated');
                          setTab('todo');
                        }}
                        className="min-h-10 rounded-xl bg-emerald/10 px-1.5 py-1 text-emerald hover:bg-emerald/15 cursor-pointer"
                      >
                        <div className="font-extrabold">{st.treated}</div>
                        <div className="font-sans text-[10px]">
                          {isAr ? 'معالج' : 'Traités'}
                        </div>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Section 4: Chronological Treatment History */}
          {(tab === 'todo' || tab === 'mine') &&
          effectiveStage === 'history' ? (
            <ScooterHistorySection
              anomalies={baseAnomalies}
              userId={user?.id}
              communeFilter={communeFilter}
              search={search}
              xlMode={xlMode}
              initialMineOnly={tab === 'mine'}
              onOpenAnomaly={(id) => setSelectedId(id)}
            />
          ) : visibleAnomalies.length === 0 ? (
            <div className="scooter-panel-in px-5 py-10 text-center space-y-2.5">
              <Inbox className="mx-auto h-9 w-9 text-ink/70" strokeWidth={1.6} />
              <p className="font-display text-lg font-extrabold tracking-tight text-ink">
                {effectiveStage === 'captured'
                  ? isAr
                    ? 'لا توجد نقاط مرصودة من الشبكات'
                    : 'Aucun signalement actif'
                  : effectiveStage === 'reported'
                    ? isAr
                      ? 'لا توجد نقاط مبلغ عنها غير معالجة'
                      : 'Aucun signalement actif'
                    : effectiveStage === 'treated'
                      ? isAr
                        ? 'لا توجد نقاط معالجة بعد'
                        : 'Aucun point traité'
                      : t('noAnomalies')}
              </p>
              <p className="mx-auto max-w-xs text-[13px] font-medium text-muted">
                {effectiveStage === 'treated'
                  ? isAr
                    ? 'ستظهر هنا النقاط التي تم إنهاؤها مع صور قبل/بعد.'
                    : 'Vos interventions clôturées apparaîtront ici.'
                  : isAr
                    ? 'اضغط على التقاط لتسجيل نقطة GPS جديدة.'
                    : 'Appuyez sur Capturer pour enregistrer un point GPS.'}
              </p>
              {weekScope === 'current' && anomalies.length > 0 && (
                <button
                  type="button"
                  onClick={() => setWeekScope('all')}
                  className="mt-2 inline-flex min-h-10 items-center justify-center rounded-full border border-line bg-surface px-4 text-xs font-extrabold text-ink shadow-2xs hover:bg-canvas-soft cursor-pointer"
                >
                  {isAr
                    ? `عرض كل الأسابيع (${anomalies.length})`
                    : `Voir toutes les semaines (${anomalies.length})`}
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {visibleAnomalies.map((item) => {
                const beforeThumb =
                  item.photosAvant?.[0]?.url || item.photoBefore;
                const afterThumb =
                  item.photosApres?.[0]?.url || item.photoAfter;
                const distMeters = distanceById.get(item.id);
                const isInterception =
                  (item.reportNature ?? 'signalement') === 'interception' &&
                  item.status !== 'treated';
                const statusColor =
                  item.status === 'treated'
                    ? 'text-emerald'
                    : isInterception
                      ? 'text-amber'
                      : 'text-ruby';
                const statusLabel =
                  item.status === 'treated'
                    ? isAr
                      ? 'نقطة معالجة ✓'
                      : 'Point traité ✓'
                    : isInterception
                      ? isAr
                        ? 'مرصود من الشبكات · صورة قبل'
                        : 'Capté réseaux · Photo avant'
                      : isAr
                        ? 'مبلّغ (غير معالج)'
                        : 'Signalé (non traité)';
                const canQuickAct =
                  item.validationStatus !== 'valide' &&
                  item.status !== 'treated';

                return (
                  <article
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    role="button"
                    tabIndex={0}
                    aria-label={`${item.commune} · ${item.location} · ${statusLabel}`}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(item.id);
                      }
                    }}
                    style={{
                      contentVisibility: 'auto',
                      containIntrinsicSize: '0 160px',
                    }}
                    className={`ui-card flex flex-col justify-between gap-3 text-start transition-[border-color,transform] duration-150 hover:border-primary/40 active:scale-[0.995] motion-reduce:transition-none cursor-pointer ${
                      xlMode ? 'p-4' : 'p-3.5'
                    }`}
                  >
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      {item.status === 'treated' && beforeThumb && afterThumb ? (
                        <div className="flex shrink-0 gap-1">
                          <AuthImg
                            src={beforeThumb}
                            alt={`${item.reference} avant`}
                            fallbackIconClassName="h-4 w-4 opacity-60"
                            className="h-16 w-10 sm:h-20 sm:w-12 rounded-xl bg-canvas-soft object-cover"
                          />
                          <AuthImg
                            src={afterThumb}
                            alt={`${item.reference} après`}
                            fallbackIconClassName="h-4 w-4 opacity-60"
                            className="h-16 w-10 sm:h-20 sm:w-12 rounded-xl bg-canvas-soft object-cover"
                          />
                        </div>
                      ) : afterThumb || beforeThumb ? (
                        <AuthImg
                          src={(afterThumb || beforeThumb)!}
                          alt={item.reference}
                          fallbackIconClassName="h-5 w-5 opacity-60"
                          className="h-16 w-16 sm:h-20 sm:w-20 shrink-0 rounded-2xl bg-canvas-soft object-cover"
                        />
                      ) : (
                        <div
                          className={`flex h-16 w-16 sm:h-20 sm:w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-2xl border border-dashed ${
                            isInterception
                              ? 'border-amber/50 bg-amber/8 text-amber'
                              : 'border-line bg-canvas-soft text-muted'
                          }`}
                        >
                          <Camera className="h-5 w-5 sm:h-6 sm:w-6" />
                          <span className="text-[10px] sm:text-[11px] font-bold">
                            {isInterception
                              ? isAr
                                ? 'صورة'
                                : 'À prendre'
                              : 'Photo'}
                          </span>
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`truncate text-xs font-extrabold ${statusColor}`}>
                            {statusLabel}
                          </span>
                          {distMeters !== undefined ? (
                            <span className="font-mono-tabular shrink-0 text-xs font-extrabold text-primary">
                              {formatDistance(distMeters)}
                            </span>
                          ) : (
                            <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-muted">
                              {item.reference}
                            </span>
                          )}
                        </div>

                        <p
                          className={`mt-1 line-clamp-2 font-extrabold leading-snug text-ink ${
                            xlMode ? 'text-base' : 'text-sm'
                          }`}
                        >
                          {item.domaineAr
                            ? `${item.domaineAr}${item.subTypeAr ? ` · ${item.subTypeAr}` : ''}`
                            : item.location}
                        </p>

                        <p className="mt-0.5 line-clamp-2 text-xs font-semibold leading-snug text-muted">
                          {item.commune} · {item.location}
                        </p>

                        <p className="mt-1 truncate font-mono-tabular text-[11px] font-medium text-muted">
                          {item.reference} · {item.epic}
                          {item.status === 'treated' && item.resolvedAt
                            ? ` · ${item.resolvedAt}`
                            : ''}
                          {item.status === 'treated' && item.treatedByName
                            ? ` · ${item.treatedByName}`
                            : ''}
                          {item.status !== 'treated' && item.priority === 'critique'
                            ? isAr
                              ? ' · مستعجل جداً'
                              : ' · Urgent'
                            : ''}
                          {item.validationStatus &&
                          item.validationStatus !== 'na' &&
                          (item.validationStatus !== 'valide' ||
                            Boolean(settings?.validationRequired) ||
                            Boolean(item.validatedByName))
                            ? ` · ${formatValidation(item.validationStatus)}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {(canQuickAct ||
                      item.status === 'treated' ||
                      item.coordinates ||
                      (isInterception && item.sourceUrl) ||
                      canEditAnomaly(item)) && (
                      <div
                        className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {item.status === 'treated' && (
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            className="inline-flex min-h-11 min-w-[160px] flex-1 whitespace-nowrap items-center justify-center gap-2 rounded-xl border border-emerald/35 bg-emerald/10 px-3.5 text-xs font-extrabold text-emerald transition-[colors,transform] duration-150 hover:bg-emerald/15 active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                          >
                            <Camera className="h-4 w-4 shrink-0" />
                            <span>
                              {isAr ? 'مقارنة قبل / بعد' : 'Voir Avant / Après'}
                            </span>
                          </button>
                        )}

                        {canQuickAct && isInterception && (
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            className="inline-flex min-h-12 min-w-[170px] flex-1 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-amber px-3.5 text-sm font-extrabold text-white transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                          >
                            <Camera className="h-4 w-4 shrink-0" />
                            <span>
                              {isAr ? '1. صورة قبل + GPS' : '1. Photo avant + GPS'}
                            </span>
                          </button>
                        )}

                        {canQuickAct && !isInterception && (
                          <button
                            type="button"
                            onClick={() => setExpertTreatmentId(item.id)}
                            className="inline-flex min-h-12 min-w-[170px] flex-1 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-emerald px-3.5 text-sm font-extrabold text-white transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                          >
                            <CheckCircle2 className="h-4 w-4 shrink-0" />
                            <span>
                              {isAr ? '2. إنهاء (صورة بعد)' : '2. Clôturer (Photo APRÈS)'}
                            </span>
                          </button>
                        )}

                        {canEditAnomaly(item) && (
                            <button
                              type="button"
                              onClick={() => setEditingAnomalyId(item.id)}
                              className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-bold text-ink hover:bg-surface cursor-pointer"
                            >
                              <Pencil className="h-4 w-4 shrink-0 text-primary" />
                              <span>{isAr ? 'تعديل' : 'Modifier'}</span>
                            </button>
                          )}

                        {isInterception && item.sourceUrl && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-bold text-ink hover:bg-surface"
                          >
                            <Share2 className="h-4 w-4 shrink-0 text-primary" />
                            <span>{isAr ? 'المنشور' : 'Post'}</span>
                          </a>
                        )}

                        {item.coordinates && (
                          <a
                            href={buildDirectionsUrl({
                              destination: item.coordinates,
                              origin: userGps,
                            })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3.5 text-xs font-extrabold text-ink hover:bg-surface"
                          >
                            <ExternalLink className="h-4 w-4 shrink-0 text-primary" />
                            <span>{t('directions')}</span>
                          </a>
                        )}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Floating Terracotta Pill FAB (mobile only, hidden on profile, pages & map) */}
      {tab !== 'profile' && tab !== 'pages' && tab !== 'map' && (
        <button
          type="button"
          onClick={openCreateSheet}
          aria-label={t('quickReport')}
          className={`no-print fixed end-4 bottom-[calc(5.15rem+env(safe-area-inset-bottom))] z-40 inline-flex h-13 items-center gap-2 rounded-full px-5 text-sm font-extrabold cursor-pointer lg:hidden ${
            canCreate
              ? 'scooter-fab'
              : 'bg-muted/80 text-white opacity-80 shadow-md'
          }`}
        >
          <Camera className="h-[19px] w-[19px] shrink-0" strokeWidth={2.2} />
          <span>{isAr ? 'التقاط' : 'Capturer'}</span>
        </button>
      )}

      {/* Mobile Fixed Bottom Thumb-Zone Dock with Active Rounded Pill */}
      <nav
        aria-label="Navigation scooter"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/96 backdrop-blur-md pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div
          className={`mx-auto grid h-[68px] max-w-xl ${mobileGridClass} items-center px-1.5`}
        >
          {navItems.map((navItem) => {
            const Icon = navItem.icon;
            const active = tab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                aria-label={
                  typeof navItem.badge === 'number' && navItem.badge > 0
                    ? `${navItem.label} (${navItem.badge})`
                    : navItem.label
                }
                onClick={() => setTab(navItem.id)}
                className={`relative flex min-w-0 min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-0.5 transition-[colors,transform] duration-150 active:scale-95 motion-reduce:transition-none cursor-pointer ${
                  active
                    ? 'text-[var(--scooter-nav-active-ink)]'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <span
                  className={`relative inline-flex items-center justify-center rounded-full px-4 py-1 transition-colors duration-150 motion-reduce:transition-none ${
                    active ? 'bg-[var(--scooter-nav-pill)]' : ''
                  }`}
                >
                  <Icon
                    className="h-[20px] w-[20px]"
                    strokeWidth={active ? 2.25 : 1.75}
                  />
                  {typeof navItem.badge === 'number' && navItem.badge > 0 && (
                    <span className="tabular-nums absolute -end-0.5 -top-0.5 min-w-[16px] rounded-full bg-ruby px-1 text-[9px] font-extrabold leading-4 text-white">
                      {navItem.badge > 99 ? '99+' : navItem.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`max-w-full truncate text-[11px] leading-none tracking-tight ${
                    active ? 'font-extrabold' : 'font-semibold'
                  }`}
                >
                  {navItem.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Guided 2-Step Mobile Capture Bottom Sheet (Réseaux sociaux uniquement) */}
      {showCreate && (
        <div
          className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !createBusy) setShowCreate(false);
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scooter-create-title"
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            className="flex max-h-[92dvh] w-full max-w-lg min-w-0 flex-col overflow-hidden rounded-t-3xl bg-surface shadow-4 sm:rounded-2xl"
          >
            <div className="min-w-0 space-y-2.5 border-b border-line px-4 pt-3 pb-3 sm:px-5">
              <div className="mx-auto h-1.5 w-10 rounded-full bg-line sm:hidden" />
              <div className="flex min-w-0 items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <h3
                    id="scooter-create-title"
                    className="truncate font-display text-base font-extrabold leading-snug text-ink"
                  >
                    {isAr ? 'تبليغ جديد (دراجة)' : 'Nouveau signalement scooter'}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-muted">
                    <span className="font-mono-tabular font-semibold text-primary">
                      {activeCalendarWeek}
                    </span>
                    <span aria-hidden="true"> · </span>
                    {createStep === 1
                      ? isAr
                        ? 'الخطوة 1/2 · الأصل والصورة والموقع'
                        : 'Étape 1/2 · Origine, Photo & Lieu'
                      : isAr
                        ? 'الخطوة 2/2 · نوع المشكل والإرسال'
                        : 'Étape 2/2 · Problème & Envoi'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={createBusy}
                  onClick={() => setShowCreate(false)}
                  aria-label={t('close')}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* 2-Step Progress Switcher */}
              <div className="grid w-full min-w-0 grid-cols-2 gap-2">
                <button
                  type="button"
                  aria-pressed={createStep === 1}
                  onClick={() => setCreateStep(1)}
                  className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                    createStep === 1
                      ? 'scooter-chip-active'
                      : 'border-line bg-canvas-soft text-ink'
                  }`}
                >
                  <span className="truncate">
                    1. {isAr ? 'الصورة والموقع' : 'Photo & Lieu'}
                  </span>
                  {beforePreview && coords && (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  )}
                </button>
                <button
                  type="button"
                  aria-pressed={createStep === 2}
                  onClick={() => setCreateStep(2)}
                  className={`flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                    createStep === 2
                      ? 'scooter-chip-active'
                      : 'border-line bg-canvas-soft text-ink'
                  }`}
                >
                  <span className="truncate">
                    2. {isAr ? 'المشكل والإرسال' : 'Problème & Envoi'}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-3.5 overflow-x-hidden overflow-y-auto px-4 py-3.5 sm:px-5 sm:py-4">
              {createError && (
                <div
                  role="alert"
                  className="rounded-xl border border-ruby/30 bg-ruby/10 p-3 text-xs font-semibold text-ruby"
                >
                  {createError}
                </div>
              )}

              {duplicateWarning && (
                <div className="rounded-xl border border-amber/35 bg-amber/10 p-3 text-xs text-ink">
                  <p className="font-semibold text-amber">{duplicateWarning}</p>
                  <button
                    type="button"
                    onClick={() => void submitNewAnomaly(true)}
                    className="mt-2 min-h-11 rounded-xl bg-amber px-3.5 py-2 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                  >
                    Confirmer quand même le signalement
                  </button>
                </div>
              )}

              {/* Explicit Origin Switcher (hidden for scooters when captation is disabled -> direct signalement) */}
              {scooterDirectSignalement ? (
                <div className="rounded-xl border border-emerald/35 bg-emerald/8 px-3 py-2.5 text-xs">
                  <div className="font-extrabold text-emerald">
                    {isAr
                      ? 'تبليغ مباشر (غير معالج)'
                      : 'Signalement direct (non traité)'}
                  </div>
                  <p className="mt-0.5 text-[11px] font-medium text-ink/80">
                    {[
                      requireBeforePhoto ? (isAr ? 'صورة قبل' : 'Photo AVANT') : null,
                      requireVideoLink ? (isAr ? 'رابط الفيديو' : 'Lien vidéo') : null,
                      requireGpsOnCreate ? 'GPS' : null,
                    ]
                      .filter(Boolean)
                      .join(' + ') || (isAr ? 'معلومات الموقع' : 'Informations de lieu')}{' '}
                    {isAr ? 'إجبارية.' : 'obligatoire(s).'}
                  </p>
                </div>
              ) : (
              <div className="min-w-0 space-y-2">
                <div className="grid w-full min-w-0 grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={effectiveCreateOrigin === 'reseaux_sociaux'}
                    onClick={() => {
                      setCreateOrigin('reseaux_sociaux');
                      setCreateStep(1);
                    }}
                    className={`flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer sm:px-3 ${
                      effectiveCreateOrigin === 'reseaux_sociaux'
                        ? 'border-amber bg-amber/12 text-amber ring-2 ring-amber/25'
                        : 'border-line bg-canvas-soft text-muted hover:text-ink'
                    }`}
                  >
                    <Share2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t('socialCapture')}</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={effectiveCreateOrigin === 'terrain'}
                    onClick={() => {
                      setCreateOrigin('terrain');
                      setSourcePageId('');
                      setSourceUrl('');
                    }}
                    className={`flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer sm:px-3 ${
                      effectiveCreateOrigin === 'terrain'
                        ? 'border-emerald bg-emerald/12 text-emerald ring-2 ring-emerald/25'
                        : 'border-line bg-canvas-soft text-muted hover:text-ink'
                    }`}
                  >
                    <Compass className="h-4 w-4 shrink-0" />
                    <span className="truncate">{t('terrainCapture')}</span>
                  </button>
                </div>

                {/* Quiet 1-line Live Categorization Hint */}
                <p
                  className={`break-words px-0.5 text-[11px] font-medium leading-snug ${
                    predictedReportNature === 'interception'
                      ? 'text-amber'
                      : 'text-emerald'
                  }`}
                >
                  {predictedReportNature === 'interception'
                    ? isAr
                      ? `اعتراض (${activeCalendarWeek}) · أضف صورة قبل + GPS للتحويل إلى بلاغ.`
                      : `Interception (${activeCalendarWeek}) · Photo AVANT + GPS pour passer en Signalement.`
                    : effectiveCreateOrigin === 'terrain'
                      ? isAr
                        ? `بلاغ ميداني مباشر (${activeCalendarWeek}).`
                        : `Signalement terrain direct (${activeCalendarWeek}).`
                      : isAr
                        ? `بلاغ شبكات التواصل جاهز (${activeCalendarWeek}).`
                        : `Signalement réseaux sociaux prêt (${activeCalendarWeek}).`}
                </p>
              </div>
              )}

              {createStep === 1 ? (
                <>
                  {effectiveCreateOrigin === 'reseaux_sociaux' && (
                    <div className="min-w-0 max-w-full space-y-2.5 overflow-hidden rounded-2xl border border-amber/35 bg-amber/6 p-3 sm:p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="scooter-create-source-url"
                          className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ink"
                        >
                          <Share2 className="h-3.5 w-3.5 text-amber" />
                          <span>
                            1.{' '}
                            {scooterDirectSignalement
                              ? isAr
                                ? 'رابط الفيديو'
                                : 'Lien de la vidéo'
                              : isAr
                                ? 'رابط المنشور (شبكات التواصل)'
                                : 'Lien de la publication'}
                          </span>
                        </label>
                        <span
                          className={`text-[11px] font-semibold ${
                            scooterDirectSignalement && requireVideoLink
                              ? 'text-ruby'
                              : 'text-amber'
                          }`}
                        >
                          {scooterDirectSignalement && requireVideoLink
                            ? isAr
                              ? 'إجباري'
                              : 'Obligatoire'
                            : isAr
                              ? 'أولاً'
                              : 'En premier'}
                        </span>
                      </div>

                      <div className="relative">
                        <input
                          id="scooter-create-source-url"
                          type="url"
                          dir="ltr"
                          placeholder="https://facebook.com/... / https://..."
                          value={sourceUrl}
                          onChange={(e) => {
                            setSourceUrl(e.target.value);
                            if (createError) setCreateError(null);
                          }}
                          className={`w-full min-h-12 rounded-xl border bg-surface px-3.5 pe-10 text-sm text-ink placeholder:text-muted/70 focus:outline-none ${
                            sourceUrlDup
                              ? 'border-ruby focus:border-ruby'
                              : 'border-line focus:border-amber'
                          }`}
                        />
                        {sourceUrlChecking && (
                          <Loader2 className="pointer-events-none absolute end-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted" />
                        )}
                      </div>

                      {sourceUrlDup && (
                        <div
                          role="alert"
                          className="space-y-2 rounded-xl border border-ruby/35 bg-ruby/10 p-3 text-xs"
                        >
                          <div className="flex items-start gap-2 text-ruby">
                            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-bold">
                                {isAr
                                  ? 'هذا الرابط مسجل مسبقاً — تم منع التكرار'
                                  : 'Lien déjà déclaré — doublon bloqué'}
                              </div>
                              <p className="text-ink/85">
                                <span className="font-mono-tabular font-semibold">
                                  {sourceUrlDup.reference}
                                </span>{' '}
                                · {sourceUrlDup.commune} ·{' '}
                                {sourceUrlDup.status === 'treated'
                                  ? isAr
                                    ? 'معالج'
                                    : 'Traité'
                                  : sourceUrlDup.reportNature === 'interception'
                                    ? isAr
                                      ? 'قيد الرصد'
                                      : 'À capter'
                                    : isAr
                                      ? 'قيد المعالجة'
                                      : 'En cours'}
                                {!sourceUrlDup.inScope && (
                                  <span className="text-muted">
                                    {' '}
                                    (
                                    {isAr
                                      ? 'خارج قطاعك'
                                      : 'hors de votre secteur'}
                                    )
                                  </span>
                                )}
                              </p>
                            </div>
                          </div>
                          {sourceUrlDup.inScope && sourceUrlDup.id && (
                            <button
                              type="button"
                              onClick={() => {
                                const targetId = sourceUrlDup.id!;
                                setShowCreate(false);
                                resetCreateForm();
                                setSelectedId(targetId);
                              }}
                              className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-ruby px-3 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                            >
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                              <span>
                                {isAr
                                  ? 'عرض البلاغ الموجود'
                                  : 'Voir le signalement existant'}
                              </span>
                            </button>
                          )}
                        </div>
                      )}

                      <div>
                        <label
                          htmlFor="scooter-create-source-page"
                          className="mb-1 block text-xs font-bold text-ink"
                        >
                          {isAr
                            ? 'الصفحة المتابعة (اختياري)'
                            : 'Page suivie (optionnel)'}
                        </label>
                        <select
                          id="scooter-create-source-page"
                          value={sourcePageId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setSourcePageId(nextId);
                            const chosen = socialPages.find(
                              (p) => p.id === nextId
                            );
                            if (chosen) {
                              if (
                                chosen.circonscription &&
                                allowedCircs.some(
                                  (c) => c.id === chosen.circonscription
                                )
                              ) {
                                setCircId(chosen.circonscription);
                              }
                              if (
                                chosen.commune &&
                                (!scope ||
                                  scope.all ||
                                  scope.communes.includes(chosen.commune))
                              ) {
                                setCommune(chosen.commune);
                              }
                            }
                          }}
                          className="min-h-12 w-full min-w-0 max-w-full truncate rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                        >
                          <option value="">
                            {isAr
                              ? '-- اختيار صفحة (اختياري) --'
                              : '-- Page source (optionnel) --'}
                          </option>
                          {scopedSocialPagesForSelect.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} ({p.commune})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Dual Photo AVANT (Caméra + Galerie téléphone) + Auto EXIF GPS */}
                  <div>
                    <label className="mb-1.5 flex items-center justify-between gap-2 text-xs font-extrabold text-ink">
                      <span>
                        {effectiveCreateOrigin === 'reseaux_sociaux' ? '2.' : '1.'}{' '}
                        {t('photoBefore')}
                      </span>
                      {scooterDirectSignalement && requireBeforePhoto && (
                        <span className="text-[11px] font-semibold text-ruby">
                          {isAr ? 'إجبارية' : 'Obligatoire'}
                        </span>
                      )}
                    </label>
                    <DualPhotoPicker
                      hasPhoto={Boolean(beforePreview)}
                      variant="emerald"
                      readyText={
                        isAr
                          ? 'تم تجهيز الصورة ✓ (اضغط لتغييرها)'
                          : 'Photo prête ✓ (choisissez une source pour remplacer)'
                      }
                      cameraLabel={
                        isAr ? 'التقاط بالكاميرا' : 'Prendre une photo'
                      }
                      galleryLabel={
                        isAr ? 'اختيار من الهاتف' : 'Choisir dans le téléphone'
                      }
                      onFileSelected={(file) => handleBeforeFileSelected(file)}
                    />
                    {beforePreview && (
                      <div className="relative mt-2">
                        <AuthImg
                          src={beforePreview}
                          alt="Aperçu avant"
                          fallbackIconClassName="h-7 w-7 opacity-60"
                          className="h-40 w-full rounded-xl object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setBeforePreview(null)}
                          aria-label="Retirer la photo"
                          className="absolute end-2 top-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full bg-ink/80 text-white hover:bg-ink cursor-pointer"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Instant 1-Tap GPS + Address + Voice */}
                  <div className="min-w-0 max-w-full space-y-2.5 overflow-hidden rounded-2xl border border-line bg-canvas-soft p-3 sm:p-3.5">
                    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <span className="inline-flex items-center gap-2 text-xs font-extrabold text-ink">
                        <span>
                          {effectiveCreateOrigin === 'reseaux_sociaux' ? '3.' : '2.'}{' '}
                          {isAr ? 'أين يوجد المشكل؟' : 'Où est le problème ?'}
                        </span>
                        {scooterDirectSignalement && requireGpsOnCreate && (
                          <span className="text-[11px] font-semibold text-ruby">
                            {isAr ? 'GPS إجباري' : 'GPS obligatoire'}
                          </span>
                        )}
                      </span>
                      <button
                        type="button"
                        onClick={locateForCreate}
                        disabled={createGpsBusy}
                        className="scooter-cta-navy inline-flex min-h-11 w-full min-w-0 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-extrabold shadow-2xs cursor-pointer sm:w-auto sm:shrink-0"
                      >
                        {createGpsBusy ? (
                          <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                        ) : (
                          <Crosshair className="h-4 w-4 shrink-0" />
                        )}
                        <span className="truncate">
                          {isAr ? 'موقعي GPS الآن' : 'Ma position GPS actuelle'}
                        </span>
                      </button>
                    </div>

                    {canEditLocation && (
                      <div className="space-y-1.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <input
                            type="text"
                            dir="ltr"
                            value={gpsPasteInput}
                            onChange={(e) => {
                              setGpsPasteInput(e.target.value);
                              if (gpsPasteError) setGpsPasteError(null);
                            }}
                            onPaste={(e) => {
                              const pasted = e.clipboardData.getData('text').trim();
                              if (!pasted) return;
                              e.preventDefault();
                              setGpsPasteInput(pasted);
                              void detectCoordinatesFromPaste(pasted);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void detectCoordinatesFromPaste();
                              }
                            }}
                            placeholder={
                              isAr
                                ? '36.7538, 3.0588 أو رابط Google Maps'
                                : '36.7538, 3.0588 ou lien Google Maps'
                            }
                            aria-label={
                              isAr
                                ? 'إحداثيات GPS أو رابط Google Maps'
                                : 'Coordonnées GPS ou lien Google Maps'
                            }
                            className="min-h-11 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted/75 focus:border-primary-bright focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={gpsPasteBusy || !gpsPasteInput.trim()}
                            onClick={() => void detectCoordinatesFromPaste()}
                            className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-primary/25 bg-primary/10 px-3 text-xs font-bold text-primary hover:bg-primary/15 disabled:opacity-45 cursor-pointer"
                          >
                            {gpsPasteBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <MapPin className="h-3.5 w-3.5" />
                            )}
                            <span>{isAr ? 'كشف' : 'Détecter'}</span>
                          </button>
                        </div>
                        {gpsPasteError && (
                          <p className="text-[11px] font-semibold text-ruby">
                            {gpsPasteError}
                          </p>
                        )}
                        {gpsOutOfScopeHint && (
                          <p className="text-[11px] font-semibold text-amber">
                            {gpsOutOfScopeHint}
                          </p>
                        )}
                      </div>
                    )}

                    {createGpsStatus && (
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold text-emerald">
                        <span className="min-w-0 truncate">{createGpsStatus}</span>
                        {coords && canEditLocation && (
                          <button
                            type="button"
                            onClick={() => {
                              setCoords(undefined);
                              setPlaceId(undefined);
                              setCreateGpsStatus(null);
                              setGpsPasteInput('');
                              setGpsPasteError(null);
                              setGpsOutOfScopeHint(null);
                            }}
                            className="shrink-0 text-[11px] font-semibold text-muted hover:text-ruby cursor-pointer"
                          >
                            {isAr ? 'مسح' : 'Effacer'}
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        required
                        readOnly={!canEditLocation}
                        placeholder={
                          canEditLocation
                            ? isAr
                              ? 'اسم الشارع أو الحي…'
                              : 'Rue, cité, repère…'
                            : 'Rempli automatiquement via GPS'
                        }
                        value={location}
                        onChange={(e) => {
                          if (canEditLocation) setLocation(e.target.value);
                        }}
                        className={`flex-1 min-h-12 rounded-xl border border-line px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none ${
                          canEditLocation ? 'bg-surface' : 'bg-surface/60 text-muted'
                        }`}
                      />
                      {canEditLocation && createAddressVoice.supported && (
                        <button
                          type="button"
                          onClick={
                            createAddressVoice.listening
                              ? createAddressVoice.stop
                              : createAddressVoice.start
                          }
                          aria-label={isAr ? 'إملاء صوتي' : 'Dicter l’adresse'}
                          className={`inline-flex min-h-12 min-w-12 items-center justify-center rounded-xl border cursor-pointer ${
                            createAddressVoice.listening
                              ? 'border-ruby bg-ruby text-white'
                              : 'border-line bg-surface text-primary hover:bg-canvas-soft'
                          }`}
                        >
                          {createAddressVoice.listening ? (
                            <MicOff className="h-5 w-5" />
                          ) : (
                            <Mic className="h-5 w-5" />
                          )}
                        </button>
                      )}
                    </div>

                    {canEditLocation && (
                      <button
                        type="button"
                        onClick={() => setShowMapPicker((v) => !v)}
                        className="inline-flex min-h-10 items-center gap-1.5 text-xs font-bold text-primary hover:underline cursor-pointer"
                      >
                        <MapIcon className="h-4 w-4" />
                        <span>
                          {showMapPicker
                            ? isAr
                              ? 'إخفاء الخريطة'
                              : 'Masquer la carte'
                            : isAr
                              ? 'تحديد على الخريطة'
                              : 'Choisir sur la carte'}
                        </span>
                      </button>
                    )}

                    {canEditLocation && showMapPicker && (
                      <AnomalyLocationPicker
                        value={{ coordinates: coords, placeId, street: location }}
                        onChange={(next) => {
                          setCoords(next.coordinates);
                          setPlaceId(next.placeId);
                          if (next.street !== undefined && next.street !== location) {
                            setLocation(next.street);
                          }
                        }}
                        optional
                        compact
                      />
                    )}
                  </div>

                  {/* Commune & Circonscription */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">
                        Circonscription
                      </label>
                      <select
                        value={circId}
                        onChange={(e) =>
                          setCircId(e.target.value as CirconscriptionId)
                        }
                        className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink"
                      >
                        {allowedCircs.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-bold text-ink">
                        Commune
                      </label>
                      <select
                        value={commune}
                        onChange={(e) => setCommune(e.target.value)}
                        className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink"
                      >
                        {allowedCommunes.map((com) => (
                          <option key={com} value={com}>
                            {com}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Visual 1-Tap Quick-Category Grid */}
                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <label className="text-xs font-extrabold text-ink">
                        {isAr
                          ? 'اختر نوع المشكل بضغطة واحدة:'
                          : 'Touchez le type de problème :'}
                      </label>
                      {selectedDomain && (
                        <span className="truncate text-xs font-bold text-primary">
                          {selectedDomain.domaineAr}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {SCOOTER_QUICK_CATEGORIES.map((cat) => {
                        const matched = matchQuickCategoryDomain(cat, domains);
                        const Icon = renderQuickCategoryIcon(cat.icon);
                        const active =
                          matched && matched.ordre === selectedDomainOrder;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            aria-pressed={Boolean(active)}
                            onClick={() => {
                              if (matched) handleDomainChange(matched.ordre);
                            }}
                            className={`flex min-h-[74px] items-center gap-2.5 rounded-2xl border p-3 text-start transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                              active
                                ? 'border-primary bg-primary/12 ring-2 ring-primary/30'
                                : 'border-line bg-canvas-soft hover:border-primary/40'
                            }`}
                          >
                            <span
                              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                                active
                                  ? 'scooter-cta-navy'
                                  : 'bg-surface text-primary'
                              }`}
                            >
                              <Icon className="h-5 w-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-extrabold text-ink">
                                {isAr ? cat.labelAr : cat.labelFr}
                              </div>
                              <div className="truncate text-[11px] font-medium text-muted">
                                {isAr ? cat.labelFr : cat.labelAr}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Optional Full Taxonomy Toggle */}
                  <div className="rounded-2xl border border-line bg-canvas-soft overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowAllDomains((v) => !v)}
                      className="flex min-h-12 w-full items-center justify-between gap-2 px-3.5 text-xs font-bold text-ink hover:bg-surface/60 cursor-pointer"
                    >
                      <span>
                        {isAr
                          ? 'نوع آخر (القائمة الكاملة)'
                          : 'Autre catégorie (liste complète)'}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-muted transition-transform ${
                          showAllDomains ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {showAllDomains && selectedDomain && (
                      <div className="space-y-2.5 border-t border-line p-3.5">
                        <div>
                          <label className="mb-1 block text-xs font-bold text-ink">
                            {t('anomalyDomain')}
                          </label>
                          <select
                            dir="rtl"
                            value={selectedDomainOrder}
                            onChange={(e) =>
                              handleDomainChange(Number(e.target.value))
                            }
                            className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                          >
                            {groups.map((group) => (
                              <optgroup key={group.ordre} label={group.labelAr}>
                                {domains
                                  .filter((d) => d.groupeOrdre === group.ordre)
                                  .map((d) => (
                                    <option key={d.ordre} value={d.ordre}>
                                      {d.domaineAr}
                                    </option>
                                  ))}
                              </optgroup>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-bold text-ink">
                            {t('anomalyType')}
                          </label>
                          <select
                            dir="rtl"
                            value={selectedSubType?.ordre ?? 1}
                            onChange={(e) =>
                              setSelectedSubTypeOrder(Number(e.target.value))
                            }
                            className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                          >
                            {selectedDomain.types.map((type) => (
                              <option key={type.ordre} value={type.ordre}>
                                {type.labelAr}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="mb-1 block text-xs font-bold text-ink">
                              Priorité
                            </label>
                            <select
                              value={priority}
                              onChange={(e) =>
                                setPriority(e.target.value as AnomalyPriority)
                              }
                              className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                            >
                              <option value="critique">Critique</option>
                              <option value="haute">Haute</option>
                              <option value="normale">Normale</option>
                            </select>
                          </div>

                          <div>
                            <label className="mb-1 block text-xs font-bold text-ink">
                              EPIC
                            </label>
                            <select
                              value={epic}
                              onChange={(e) => setEpic(e.target.value as EpicCode)}
                              className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                            >
                              {epics.map((ep) => (
                                <option key={ep.code} value={ep.code}>
                                  {ep.code}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Optional Voice Note */}
                  <div className="rounded-2xl border border-line bg-canvas-soft overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowSocialDetails((v) => !v)}
                      className="flex min-h-12 w-full items-center justify-between gap-2 px-3.5 text-xs font-bold text-ink hover:bg-surface/60 cursor-pointer"
                    >
                      <span>
                        {isAr
                          ? 'إضافة ملاحظة قصيرة (اختياري)'
                          : 'Note terrain (optionnel)'}
                      </span>
                      <ChevronDown
                        className={`h-4 w-4 text-muted transition-transform ${
                          showSocialDetails ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {showSocialDetails && (
                      <div className="space-y-2.5 border-t border-line p-3.5">
                        <div>
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <label className="text-xs font-bold text-ink">
                              {isAr ? 'ملاحظة قصيرة' : 'Note terrain'}
                            </label>
                            {createNotesVoice.supported && (
                              <button
                                type="button"
                                onClick={
                                  createNotesVoice.listening
                                    ? createNotesVoice.stop
                                    : createNotesVoice.start
                                }
                                className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl px-3 text-xs font-bold cursor-pointer ${
                                  createNotesVoice.listening
                                    ? 'bg-ruby text-white'
                                    : 'border border-line bg-surface text-primary hover:bg-primary/10'
                                }`}
                              >
                                {createNotesVoice.listening ? (
                                  <MicOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Mic className="h-3.5 w-3.5" />
                                )}
                                <span>
                                  {createNotesVoice.listening
                                    ? 'Stop'
                                    : isAr
                                      ? 'صوت'
                                      : 'Dicter'}
                                </span>
                              </button>
                            )}
                          </div>
                          <textarea
                            rows={2}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Volume estimé, accès camion…"
                            className="w-full rounded-xl border border-line bg-surface p-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            <div className="min-w-0 border-t border-line bg-surface px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-5">
              {createStep === 1 ? (
                <button
                  type="button"
                  disabled={
                    effectiveCreateOrigin === 'reseaux_sociaux' &&
                    Boolean(sourceUrlDup)
                  }
                  onClick={() => {
                    if (
                      effectiveCreateOrigin === 'reseaux_sociaux' &&
                      sourceUrlDup
                    ) {
                      setCreateError(
                        isAr
                          ? 'هذا الرابط مسجل مسبقاً. افتح البلاغ الموجود أو غيّر الرابط.'
                          : 'Ce lien est déjà déclaré. Ouvrez le signalement existant ou modifiez le lien.'
                      );
                      return;
                    }
                    if (scooterDirectSignalement) {
                      const trimmedVideo = sourceUrl.trim();
                      if (requireVideoLink && !trimmedVideo) {
                        setCreateError(
                          isAr
                            ? 'رابط الفيديو إجباري قبل المتابعة.'
                            : 'Le lien de la vidéo (http:// ou https://) est obligatoire.'
                        );
                        return;
                      }
                      if (trimmedVideo && !isValidHttpUrl(trimmedVideo)) {
                        setCreateError(
                          isAr
                            ? 'الرابط غير صالح. يجب أن يبدأ بـ http:// أو https://.'
                            : 'Veuillez saisir un lien vidéo HTTP ou HTTPS valide.'
                        );
                        return;
                      }
                      if (requireBeforePhoto && !beforePreview) {
                        setCreateError(
                          isAr
                            ? 'صورة "قبل" إجبارية قبل المتابعة.'
                            : 'La photo AVANT est obligatoire pour créer un signalement.'
                        );
                        return;
                      }
                      if (requireGpsOnCreate && !coords) {
                        setCreateError(
                          isAr
                            ? 'موقع GPS إجباري قبل المتابعة.'
                            : 'La position GPS est obligatoire pour créer un signalement.'
                        );
                        return;
                      }
                    }
                    if (!commune || !location.trim()) {
                      setCreateError(
                        isAr
                          ? 'يرجى تحديد البلدية والموقع أو الضغط على زر GPS.'
                          : 'Renseignez le lieu ou touchez « Ma position GPS actuelle ».'
                      );
                      return;
                    }
                    setCreateError(null);
                    setCreateStep(2);
                  }}
                  className="scooter-cta-navy flex min-h-12 w-full min-w-0 items-center justify-center gap-2 rounded-full px-4 text-sm font-extrabold shadow-sm disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                >
                  <span className="truncate">
                    {isAr
                      ? 'التالي : اختيار نوع المشكل'
                      : 'Suivant : Choisir le problème'}
                  </span>
                  {isAr ? (
                    <ChevronLeft className="h-5 w-5 shrink-0" />
                  ) : (
                    <ChevronRight className="h-5 w-5 shrink-0" />
                  )}
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCreateStep(1)}
                    className="inline-flex min-h-12 shrink-0 whitespace-nowrap items-center justify-center gap-1 rounded-xl border border-line bg-canvas-soft px-4 text-sm font-bold text-ink transition-[colors,transform] duration-150 hover:bg-surface active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                  >
                    {isAr ? (
                      <ChevronRight className="h-4 w-4 shrink-0" />
                    ) : (
                      <ChevronLeft className="h-4 w-4 shrink-0" />
                    )}
                    <span>{isAr ? 'رجوع' : 'Retour'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={
                      createBusy ||
                      (effectiveCreateOrigin === 'reseaux_sociaux' &&
                        Boolean(sourceUrlDup))
                    }
                    onClick={() => void submitNewAnomaly(false)}
                    className={`flex min-h-12 flex-1 whitespace-nowrap items-center justify-center gap-2 rounded-xl px-4 text-sm font-extrabold text-white shadow-sm transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none cursor-pointer ${
                      predictedReportNature === 'interception'
                        ? 'bg-amber'
                        : 'bg-emerald'
                    }`}
                  >
                    {createBusy ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4 shrink-0" />
                    )}
                    <span className="truncate">
                      {createBusy
                        ? t('loading')
                        : predictedReportNature === 'interception'
                          ? isAr
                            ? 'تسجيل الاعتراض ✓'
                            : 'Enregistrer l’interception ✓'
                          : isAr
                            ? 'إرسال البلاغ ✓'
                            : 'Envoyer le signalement ✓'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}

      {/* Anomaly Detail & Treatment Bottom Sheet */}
      {selectedAnomaly && (
        <div
          className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !actionBusy) setSelectedId(null);
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="scooter-detail-title"
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-3xl bg-surface shadow-4 sm:rounded-2xl"
          >
            <div className="border-b border-line px-5 pt-3 pb-3">
              <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-line sm:hidden" />
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <span className="font-mono-tabular text-emerald">
                      {selectedAnomaly.reference}
                    </span>
                    <span className="text-muted">·</span>
                    <span className="text-ink">
                      {selectedAnomaly.status === 'treated'
                        ? t('statusTreated')
                        : (selectedAnomaly.reportNature ?? 'signalement') ===
                            'interception'
                          ? 'À capter'
                          : t('statusUntreated')}
                    </span>
                    <span className="text-muted">·</span>
                    <span className="text-primary">
                      {selectedAnomaly.reportNature === 'interception'
                        ? t('natureInterception')
                        : t('natureSignalement')}
                    </span>
                  </div>
                  <h3
                    id="scooter-detail-title"
                    className="mt-1 font-display text-base font-extrabold text-ink"
                  >
                    {selectedAnomaly.commune} · {selectedAnomaly.location}
                  </h3>
                </div>
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => setSelectedId(null)}
                  aria-label={t('close')}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {/* Clear Visual Journey Bar (2 steps direct by default, 3 steps if Chef validation enabled) */}
              {(() => {
                const showChefStep =
                  Boolean(settings?.validationRequired) ||
                  selectedAnomaly.validationStatus === 'en_attente' ||
                  selectedAnomaly.validationStatus === 'rejete';
                return (
                  <div
                    className={`grid gap-1.5 rounded-2xl border border-line bg-canvas-soft p-2 text-center text-[11px] font-bold ${
                      showChefStep ? 'grid-cols-3' : 'grid-cols-2'
                    }`}
                  >
                    <div
                      className={`rounded-xl px-2 py-2 ${
                        (selectedAnomaly.reportNature ?? 'signalement') !==
                          'interception' || selectedAnomaly.status === 'treated'
                          ? 'bg-emerald/15 text-emerald'
                          : 'bg-amber/20 text-amber'
                      }`}
                    >
                      {isAr ? '1. صورة قبل' : '1. Photo avant'}
                    </div>
                    <div
                      className={`rounded-xl px-2 py-2 ${
                        selectedAnomaly.status === 'treated'
                          ? showChefStep
                            ? 'bg-emerald/15 text-emerald'
                            : 'bg-emerald text-white'
                          : (selectedAnomaly.reportNature ?? 'signalement') !==
                              'interception'
                            ? 'bg-primary/15 text-primary'
                            : 'text-muted'
                      }`}
                    >
                      {!showChefStep && selectedAnomaly.status === 'treated'
                        ? isAr
                          ? '2. منتهي ومعتمد ✓'
                          : '2. Clôturé & validé ✓'
                        : isAr
                          ? '2. صورة بعد'
                          : '2. Photo après'}
                    </div>
                    {showChefStep && (
                      <div
                        className={`rounded-xl px-2 py-2 ${
                          selectedAnomaly.validationStatus === 'valide'
                            ? 'bg-emerald text-white'
                            : selectedAnomaly.validationStatus === 'rejete'
                              ? 'bg-ruby/15 text-ruby'
                              : 'text-muted'
                        }`}
                      >
                        {selectedAnomaly.validationStatus === 'valide'
                          ? isAr
                            ? '3. مقبول ✓'
                            : '3. Validé ✓'
                          : selectedAnomaly.validationStatus === 'rejete'
                            ? isAr
                              ? '3. مرفوض'
                              : '3. À refaire'
                            : isAr
                              ? '3. المصادقة'
                              : '3. Chef'}
                      </div>
                    )}
                  </div>
                );
              })()}

              {selectedAnomaly.validationStatus === 'rejete' && (
                <div className="flex items-start gap-2 rounded-xl border border-ruby/30 bg-ruby/10 p-3 text-xs text-ruby">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <strong>Rejeté par le Chef de Section :</strong>{' '}
                    {selectedAnomaly.validationComment ||
                      'Veuillez reprendre les photos et soumettre à nouveau.'}
                  </div>
                </div>
              )}

              {actionMsg && (
                <div className="rounded-xl border border-primary/25 bg-primary/10 p-3 text-xs font-medium text-primary">
                  {actionMsg}
                </div>
              )}

              {canEditAnomaly(selectedAnomaly) && (
                  <button
                    type="button"
                    onClick={() => setEditingAnomalyId(selectedAnomaly.id)}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/30 bg-primary/8 px-3 text-xs font-bold text-primary hover:bg-primary/14 cursor-pointer"
                  >
                    <Pencil className="h-4 w-4" />
                    <span>
                      {isAr
                        ? 'تعديل البيانات والصور (قبل / بعد، البلدية، العنوان...)'
                        : 'Modifier les données et photos (AVANT / APRÈS, commune…)'}
                    </span>
                  </button>
                )}

              {selectedAnomaly.sourceUrl && (
                <a
                  href={selectedAnomaly.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-3 text-xs font-bold text-primary hover:bg-primary/10"
                >
                  <Share2 className="h-4 w-4" />
                  <span>Ouvrir la publication réseaux sociaux</span>
                </a>
              )}

              {selectedAnomaly.coordinates && (
                <a
                  href={buildDirectionsUrl({
                    destination: selectedAnomaly.coordinates,
                    origin: userGps,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-bold text-ink hover:bg-surface"
                >
                  <ExternalLink className="h-4 w-4 text-primary" />
                  <span>Ouvrir l&apos;itinéraire GPS vers le site</span>
                </a>
              )}

              {/* Photos / Before-After Slider */}
              <div>
                {(qualifyBeforePreview || selectedBeforeUrl) && selectedAfterUrl ? (
                  <BeforeAfterSlider
                    beforeUrl={(qualifyBeforePreview || selectedBeforeUrl)!}
                    afterUrl={selectedAfterUrl}
                  />
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div className="rounded-xl border border-line bg-canvas-soft p-2">
                      <div className="mb-1 text-[11px] font-semibold text-muted">
                        {t('photoBefore')}
                      </div>
                      {qualifyBeforePreview || selectedBeforeUrl ? (
                        <AuthImg
                          src={(qualifyBeforePreview || selectedBeforeUrl)!}
                          alt="Avant"
                          fallbackIconClassName="h-7 w-7 opacity-60"
                          className="h-40 w-full rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-40 items-center justify-center text-xs text-muted">
                          Aucune photo avant
                        </div>
                      )}
                    </div>
                    <div className="rounded-xl border border-line bg-canvas-soft p-2">
                      <div className="mb-1 text-[11px] font-semibold text-muted">
                        {t('photoAfter')}
                      </div>
                      {selectedAfterUrl ? (
                        <AuthImg
                          src={selectedAfterUrl}
                          alt="Après"
                          fallbackIconClassName="h-7 w-7 opacity-60"
                          className="h-40 w-full rounded-lg object-cover"
                        />
                      ) : (
                        <div className="flex h-40 items-center justify-center text-xs text-muted">
                          {(selectedAnomaly.reportNature ?? 'signalement') ===
                          'interception'
                            ? 'Après qualification en signalement'
                            : 'Requise pour valider le traitement'}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Action Controls: 2-Step Guided Workflow (Zero En cours / Démarrer) */}
              {selectedAnomaly.validationStatus === 'valide' ? (
                <div className="rounded-xl border border-emerald/30 bg-emerald/10 p-3 text-xs font-semibold text-emerald">
                  {selectedAnomaly.validatedByName
                    ? `Anomalie validée par ${selectedAnomaly.validatedByName} — dossier clôturé.`
                    : isAr
                      ? 'تمت المعالجة والاعتماد مباشرة — الملف مغلق ✓'
                      : 'Anomalie traitée et validée directement — dossier clôturé ✓'}
                </div>
              ) : (selectedAnomaly.reportNature ?? 'signalement') ===
                  'interception' && selectedAnomaly.status !== 'treated' ? (
                <div className="space-y-3 rounded-2xl border border-amber/35 bg-amber/5 p-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-amber">
                      <Crosshair className="h-4 w-4 shrink-0" />
                      <span>
                        Étape 1/2 : Capter l&apos;interception sur le terrain
                      </span>
                    </div>
                    <p className="text-[11px] text-muted">
                      Prenez la <strong>photo AVANT</strong> et enregistrez la{' '}
                      <strong>position GPS</strong> exacte pour transformer cette
                      interception en <strong>signalement non traité</strong>.
                      Vous pourrez ensuite ajouter la photo APRÈS.
                    </p>
                  </div>

                  {/* Step 1A: Photo AVANT (Caméra + Galerie téléphone) */}
                  <DualPhotoPicker
                    hasPhoto={Boolean(qualifyBeforePreview || selectedBeforeUrl)}
                    variant="amber"
                    readyText={
                      isAr
                        ? 'تم تجهيز صورة قبل ✓'
                        : 'Photo AVANT capturée ✓ (appuyer pour remplacer)'
                    }
                    cameraLabel={
                      isAr ? '1. التقط صورة قبل' : '1. Prendre photo AVANT'
                    }
                    galleryLabel={
                      isAr ? 'اختيار من الهاتف' : 'Choisir dans le téléphone'
                    }
                    onFileSelected={(file) =>
                      handleQualifyBeforeFileSelected(file)
                    }
                  />

                  {/* Step 1B: GPS + Adresse */}
                  <div className="space-y-2 rounded-xl border border-line bg-surface p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                        <MapPin className="h-3.5 w-3.5 text-emerald" />
                        2. Position GPS du point
                      </span>
                      <button
                        type="button"
                        onClick={locateForQualify}
                        disabled={qualifyGpsBusy}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-emerald/40 bg-emerald/10 px-3 text-xs font-bold text-emerald hover:bg-emerald/15 cursor-pointer"
                      >
                        {qualifyGpsBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Crosshair className="h-3.5 w-3.5" />
                        )}
                        <span>{t('myPosition')}</span>
                      </button>
                    </div>

                    {qualifyGpsStatus && (
                      <p className="text-[11px] font-semibold text-emerald">
                        {qualifyGpsStatus}
                      </p>
                    )}

                    <input
                      type="text"
                      readOnly={!canEditLocation}
                      value={qualifyLocation}
                      onChange={(e) => {
                        if (canEditLocation) setQualifyLocation(e.target.value);
                      }}
                      placeholder="Adresse / repère précis…"
                      className={`w-full min-h-11 rounded-xl border border-line px-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none ${
                        canEditLocation
                          ? 'bg-canvas-soft'
                          : 'bg-canvas-soft/60 text-muted'
                      }`}
                    />

                    {canEditLocation && (
                      <button
                        type="button"
                        onClick={() => setQualifyShowMap((v) => !v)}
                        className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <MapIcon className="h-3.5 w-3.5" />
                        <span>
                          {qualifyShowMap
                            ? 'Masquer la carte'
                            : 'Placer ou ajuster sur la carte'}
                        </span>
                      </button>
                    )}

                    {canEditLocation && qualifyShowMap && (
                      <AnomalyLocationPicker
                        value={{
                          coordinates: qualifyCoords,
                          placeId: qualifyPlaceId,
                          street: qualifyLocation,
                        }}
                        onChange={(next) => {
                          setQualifyCoords(next.coordinates);
                          setQualifyPlaceId(next.placeId);
                          if (next.coordinates) {
                            setQualifyGpsStatus(
                              `GPS ${next.coordinates.lat.toFixed(5)}, ${next.coordinates.lng.toFixed(5)}`
                            );
                          }
                          if (
                            next.street !== undefined &&
                            next.street !== qualifyLocation
                          ) {
                            setQualifyLocation(next.street);
                          }
                        }}
                        optional
                        compact
                      />
                    )}
                  </div>

                  {qualifyBeforePreview && (
                    <button
                      type="button"
                      onClick={() => setQualifyBeforePreview(null)}
                      className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-ruby hover:bg-ruby/10 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Retirer la photo AVANT sélectionnée</span>
                    </button>
                  )}

                  {!canQualify && (
                    <p className="text-[11px] font-semibold text-ruby">
                      Capture des interceptions désactivée par l&apos;administrateur.
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={
                      actionBusy ||
                      !canQualify ||
                      (!qualifyBeforePreview && !selectedBeforeUrl) ||
                      !qualifyCoords
                    }
                    onClick={() => void handleQualifySubmit()}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-amber px-4 text-xs font-bold text-white shadow-sm hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                  >
                    {actionBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span>{t('convertToSignalement')}</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-3 rounded-2xl border border-emerald/30 bg-emerald/5 p-3.5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-emerald">
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        Signalement prêt ·{' '}
                        {requireAfterPhoto
                          ? 'Ajouter la photo APRÈS pour traiter'
                          : 'Photo APRÈS facultative'}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted">
                      Photo AVANT et localisation enregistrées.{' '}
                      {requireAfterPhoto
                        ? 'Ajoutez la photo APRÈS intervention pour clôturer et soumettre.'
                        : 'Vous pouvez joindre une photo APRÈS ou clôturer directement.'}
                      {requireGpsOnTreatment
                        ? ' GPS actif requis par l’administration.'
                        : ''}
                    </p>
                  </div>

                  <DualPhotoPicker
                    hasPhoto={Boolean(afterPreview)}
                    variant="emerald"
                    readyText={
                      isAr
                        ? 'تم اختيار صورة بعد ✓'
                        : 'Photo APRÈS sélectionnée ✓ (appuyer pour changer)'
                    }
                    cameraLabel={
                      isAr ? 'التقاط بالكاميرا' : 'Prendre photo APRÈS'
                    }
                    galleryLabel={
                      isAr ? 'اختيار من الهاتف' : 'Choisir dans le téléphone'
                    }
                    onFileSelected={(file) => handleAfterFileSelected(file)}
                  />

                  {afterPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setAfterFile(null);
                        setAfterPreview(null);
                      }}
                      className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-ruby hover:bg-ruby/10 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Retirer la photo APRÈS sélectionnée</span>
                    </button>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink">
                        {isAr ? 'رسالة سريعة (اختياري):' : 'Message rapide (sans taper) :'}
                      </span>
                      {treatCommentVoice.supported && (
                        <button
                          type="button"
                          onClick={
                            treatCommentVoice.listening
                              ? treatCommentVoice.stop
                              : treatCommentVoice.start
                          }
                          className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl px-3 text-xs font-bold cursor-pointer ${
                            treatCommentVoice.listening
                              ? 'bg-ruby text-white'
                              : 'border border-line bg-surface text-primary hover:bg-primary/10'
                          }`}
                        >
                          {treatCommentVoice.listening ? (
                            <MicOff className="h-3.5 w-3.5" />
                          ) : (
                            <Mic className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {treatCommentVoice.listening
                              ? 'Stop'
                              : isAr
                                ? 'صوت'
                                : 'Dicter'}
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_TREATMENT_PRESETS.map((preset) => {
                        const text = isAr ? preset.labelAr : preset.labelFr;
                        const active = statusComment === text;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setStatusComment(active ? '' : text)
                            }
                            className={`min-h-10 shrink-0 whitespace-nowrap rounded-xl border px-3 py-1.5 text-xs font-semibold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                              active
                                ? 'border-emerald bg-emerald text-white'
                                : 'border-line bg-surface text-ink hover:border-primary/40'
                            }`}
                          >
                            {text}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      placeholder={
                        isAr
                          ? 'أو اكتب ملاحظة قصيرة…'
                          : 'Ou écrire une note courte (optionnel)…'
                      }
                      value={statusComment}
                      onChange={(e) => setStatusComment(e.target.value)}
                      className="w-full min-h-12 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleStatusUpdate('treated')}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-sm font-extrabold text-white shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {actionBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>
                      {isAr
                        ? 'تأكيد وإنهاء المهمة ✓'
                        : 'Terminer et envoyer (Photo APRÈS) ✓'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpertTreatmentId(selectedAnomaly.id)}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas-soft cursor-pointer"
                  >
                    <MapIcon className="h-4 w-4 text-primary" />
                    <span>
                      {isAr
                        ? 'فتح الخريطة + تعديل الموقع'
                        : 'Ouvrir avec carte GPS + photo APRÈS'}
                    </span>
                  </button>
                </div>
              )}

              {/* Chronological Timeline */}
              <div>
                <h4 className="mb-2 text-xs font-bold text-muted">
                  Historique d&apos;intervention
                </h4>
                {eventsLoading ? (
                  <p className="text-xs text-muted">{t('loading')}</p>
                ) : events.length === 0 ? (
                  <p className="text-xs text-muted">
                    Aucun événement enregistré.
                  </p>
                ) : (
                  <ul className="space-y-2 border-s border-line ps-3">
                    {events.map((ev) => (
                      <li key={ev.id} className="text-xs">
                        <div className="flex items-center justify-between gap-2 text-muted">
                          <span className="font-semibold text-ink">
                            {ev.userName || 'Système'} · {ev.event}
                          </span>
                          <span className="font-mono-tabular text-[11px]">
                            {ev.createdAt}
                          </span>
                        </div>
                        {(ev.fromValue || ev.toValue) && (
                          <div className="text-[11px] text-muted">
                            {ev.fromValue ? `${ev.fromValue} → ` : ''}
                            {ev.toValue}
                          </div>
                        )}
                        {ev.comment && (
                          <div className="mt-0.5 text-ink">{ev.comment}</div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}

      <ScooterGuideModal
        open={showGuide}
        onClose={() => setShowGuide(false)}
      />

      <FieldTreatmentModal
        record={expertTreatmentRecord}
        liveGps={
          deviceTelemetry.lat !== null && deviceTelemetry.lng !== null
            ? { lat: deviceTelemetry.lat, lng: deviceTelemetry.lng }
            : userGps
        }
        liveGpsAt={deviceTelemetry.lastGpsAt}
        onRequestLiveGps={() => deviceTelemetry.requestGpsNow()}
        onClose={() => setExpertTreatmentId(null)}
        onSaved={async () => {
          await onRefresh();
          setActionMsg(
            isAr
              ? 'تم تسجيل المعالجة بنجاح.'
              : 'Traitement enregistré : photo APRÈS, localisation et rue détectée.'
          );
        }}
      />

      <ScooterEditAnomalyModal
        anomaly={editingAnomaly}
        scope={scope}
        socialPages={socialPages}
        canEditLocation={canEditLocation}
        allowOfflineQueue={allowOfflineQueue}
        onClose={() => setEditingAnomalyId(null)}
        onSaved={async (mode) => {
          const editedId = editingAnomalyId;
          await onRefresh();
          if (mode === 'online' && editedId && selectedId === editedId) {
            try {
              const evRes = await api.getAnomalyEvents(editedId);
              setEvents(evRes.events);
            } catch {
              // ignore event refresh error
            }
          }
          setActionMsg(
            mode === 'offline'
              ? isAr
                ? 'تم حفظ التعديلات محلياً — ستتم المزامنة عند عودة الإنترنت.'
                : 'Modifications enregistrées hors ligne — synchronisation automatique au retour du réseau.'
              : isAr
                ? 'تم حفظ التعديلات بنجاح ✓'
                : 'Modifications enregistrées ✓'
          );
        }}
      />
    </div>
  );
};
