import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowUpDown,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Crosshair,
  ExternalLink,
  Gauge,
  ListChecks,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  Plus,
  Search,
  Send,
  Share2,
  ShieldAlert,
  User,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import { CIRCONSCRIPTIONS, WEEKS } from '../data/anomaliesData';
import {
  getSuggestedPriorityForDomain,
  resolveEpicForDomainAndCirc,
} from '../data/anomalyTaxonomy';
import { useAuth } from '../context/AuthContext';
import { useTaxonomy } from '../context/TaxonomyContext';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useScooterTelemetryReporter } from '../hooks/useScooterTelemetryReporter';
import { useI18n } from '../i18n';
import {
  AnomalyEventRecord,
  AnomalyOrigin,
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
  EpicCode,
  ReportNature,
  SocialPageRecord,
  WeekId,
} from '../types/anomaly';
import { api, ApiError } from '../utils/api';
import {
  extractExifGps,
  readImageAsCompressedDataUrl,
} from '../utils/imageUpload';
import { enqueueOfflineOp } from '../utils/offlineQueue';
import {
  formatOsmStreet,
  isInAlgiers,
  matchAlgiersAdminFromText,
  reverseGeocodeOsm,
} from '../utils/osm';
import { AnomalyLocationPicker } from './AnomalyLocationPicker';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { FieldTreatmentModal } from './FieldTreatmentModal';
import { SatellitePointsNoirsView } from './SatellitePointsNoirsView';
import { ScooterProfileTab } from './scooter/ScooterProfileTab';

export type ScooterTab = 'todo' | 'perimeter' | 'mine' | 'map' | 'profile';
type TodoQuickFilter = 'all' | 'interceptions' | 'ready' | 'urgent' | 'rejected';
type MineValidationFilter = 'all' | 'en_attente' | 'valide' | 'rejete';
type SortMode = 'priority' | 'nearest';

interface ScooterWorkspaceProps {
  anomalies: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  selectedWeek: WeekId;
  onRefresh: () => Promise<void>;
  activeTab?: ScooterTab;
  onTabChange?: (tab: ScooterTab) => void;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
  initialOpenCreate?: boolean;
  canExitPreview?: boolean;
  onExitPreview?: () => void;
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
  activeTab,
  onTabChange,
  darkMode = false,
  onToggleDarkMode,
  initialOpenCreate = false,
  canExitPreview = false,
  onExitPreview,
}) => {
  const { user, scope, settings } = useAuth();
  const { groups, domains, epics } = useTaxonomy();
  const { lang, t, formatValidation } = useI18n();
  const online = useOnlineStatus();
  const reduceMotion = useReducedMotion();

  const canCreate =
    user?.role !== 'scooter' || (settings?.scooterCanCreateAnomaly ?? true);
  const canQualify =
    user?.role !== 'scooter' ||
    (settings?.scooterCanQualifyInterception ?? true);
  const canEditLocation =
    user?.role !== 'scooter' || (settings?.scooterCanEditLocation ?? true);
  const requireBeforePhoto = settings?.requireBeforePhoto ?? true;
  const requireAfterPhoto = settings?.requireAfterPhoto ?? true;
  const requireGpsOnTreatment = settings?.requireGpsOnTreatment ?? false;
  const allowOfflineQueue = settings?.allowOfflineQueue ?? true;
  const lowBatteryAlertPct = settings?.lowBatteryAlertPct ?? 20;

  const deviceTelemetry = useScooterTelemetryReporter(
    user?.role === 'scooter' && (settings?.telemetryEnabled ?? true),
    settings?.telemetryIntervalSec ?? 25
  );

  const [internalTab, setInternalTab] = useState<ScooterTab>('todo');
  const tab = activeTab ?? internalTab;
  const setTab = (next: ScooterTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };

  const [search, setSearch] = useState('');
  const [communeFilter, setCommuneFilter] = useState<string>('all');
  const [natureFilter, setNatureFilter] = useState<'all' | ReportNature>('all');
  const [quickFilter, setQuickFilter] = useState<TodoQuickFilter>('all');
  const [mineStatusFilter, setMineStatusFilter] =
    useState<MineValidationFilter>('all');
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

  const [mapFocusPoint, setMapFocusPoint] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(initialOpenCreate);
  const [expertTreatmentId, setExpertTreatmentId] = useState<string | null>(
    null
  );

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
  const [captureOrigin, setCaptureOrigin] = useState<AnomalyOrigin>('terrain');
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
  const [beforePreview, setBeforePreview] = useState<string | null>(null);
  const [sourcePageId, setSourcePageId] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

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

  const handleDomainChange = (nextDomainOrder: number) => {
    const next =
      domains.find((d) => d.ordre === nextDomainOrder) ?? selectedDomain;
    if (!next) return;
    setSelectedDomainOrder(next.ordre);
    setSelectedSubTypeOrder(next.types[0]?.ordre ?? 1);
    setPriority(
      getSuggestedPriorityForDomain(next.groupeOrdre, next.macroType, next.ordre)
    );
    setEpic(resolveEpicForDomainAndCirc(next.suggestedEpic, circId));
  };

  const selectedAnomaly = useMemo(
    () => anomalies.find((a) => a.id === selectedId) || null,
    [anomalies, selectedId]
  );
  const expertTreatmentRecord = useMemo(
    () => anomalies.find((a) => a.id === expertTreatmentId) || null,
    [anomalies, expertTreatmentId]
  );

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
    setEventsLoading(true);
    api
      .getAnomalyEvents(selectedAnomaly.id)
      .then((res) => setEvents(res.events))
      .catch(() => setEvents([]))
      .finally(() => setEventsLoading(false));
  }, [selectedAnomaly?.id]);

  const rejectedAlerts = useMemo(
    () =>
      anomalies.filter(
        (a) =>
          a.validationStatus === 'rejete' &&
          (a.treatedBy === user?.id || a.assignedTo === user?.id)
      ),
    [anomalies, user?.id]
  );

  const distanceById = useMemo(() => {
    const map = new Map<string, number>();
    if (!userGps) return map;
    for (const item of anomalies) {
      if (item.coordinates) {
        map.set(item.id, haversineMeters(userGps, item.coordinates));
      }
    }
    return map;
  }, [anomalies, userGps]);

  const availableCommunes = useMemo(() => {
    const set = new Set<string>();
    if (scope && !scope.all) {
      scope.communes.forEach((c) => set.add(c));
    }
    anomalies.forEach((a) => {
      if (a.commune) set.add(a.commune);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [scope, anomalies]);

  const perimeterStats = useMemo(() => {
    return availableCommunes.map((com) => {
      const items = anomalies.filter((a) => a.commune === com);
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
  }, [availableCommunes, anomalies]);

  const mineStats = useMemo(() => {
    const mine = anomalies.filter(
      (a) => a.treatedBy === user?.id || a.createdBy === user?.id
    );
    return {
      total: mine.length,
      pending: mine.filter((a) => a.validationStatus === 'en_attente').length,
      validated: mine.filter((a) => a.validationStatus === 'valide').length,
      rejected: mine.filter((a) => a.validationStatus === 'rejete').length,
    };
  }, [anomalies, user?.id]);

  const visibleAnomalies = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = anomalies.filter((a) => {
      if (communeFilter !== 'all' && a.commune !== communeFilter) return false;
      if (tab === 'todo' && a.status === 'treated') return false;
      if (tab === 'todo' && quickFilter === 'interceptions') {
        if ((a.reportNature ?? 'signalement') !== 'interception') return false;
      } else if (tab === 'todo' && quickFilter === 'ready') {
        if ((a.reportNature ?? 'signalement') === 'interception') return false;
      } else if (tab === 'todo' && quickFilter === 'urgent') {
        if (a.priority !== 'critique' && a.priority !== 'haute') return false;
      } else if (tab === 'todo' && quickFilter === 'rejected') {
        if (a.validationStatus !== 'rejete') return false;
      }

      if (
        natureFilter !== 'all' &&
        (a.reportNature ?? 'signalement') !== natureFilter
      ) {
        return false;
      }
      if (tab === 'mine') {
        if (a.treatedBy !== user?.id && a.createdBy !== user?.id) return false;
        if (
          mineStatusFilter !== 'all' &&
          a.validationStatus !== mineStatusFilter
        ) {
          return false;
        }
      }
      if (q) {
        const hay =
          `${a.reference} ${a.commune} ${a.location} ${a.notes} ${a.domaineAr || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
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
    anomalies,
    communeFilter,
    tab,
    quickFilter,
    mineStatusFilter,
    natureFilter,
    user?.id,
    search,
    sortMode,
    userGps,
    distanceById,
  ]);

  const counts = useMemo(() => {
    const total = anomalies.length;
    const todoList = anomalies.filter((a) => a.status !== 'treated');
    const todo = todoList.length;
    const interceptions = todoList.filter(
      (a) => (a.reportNature ?? 'signalement') === 'interception'
    ).length;
    const readyTodo = todo - interceptions;
    const treated = anomalies.filter((a) => a.status === 'treated').length;
    const rate = total > 0 ? Math.round((treated / total) * 100) : 0;
    return { total, todo, interceptions, readyTodo, treated, rate };
  }, [anomalies]);

  const nextRecommended =
    tab === 'todo' && visibleAnomalies.length > 0 ? visibleAnomalies[0] : null;

  const activateLiveGps = async (options?: {
    sortByNearest?: boolean;
    focusMap?: boolean;
  }) => {
    setGpsBusy(true);
    setGpsNotice(null);
    const fix = await deviceTelemetry.requestGpsNow();
    setGpsBusy(false);
    if (fix) {
      setUserGps(fix);
      if (options?.sortByNearest) {
        setSortMode('nearest');
      }
      if (options?.focusMap) {
        setMapFocusPoint((prev) => ({
          lat: fix.lat,
          lng: fix.lng,
          zoom: 16,
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
      if (!isInAlgiers(fix)) {
        setGpsNotice(
          'Position détectée hors Wilaya d’Alger — suivi et tri par proximité actifs.'
        );
      }
      return fix;
    }
    setGpsNotice(
      deviceTelemetry.gpsError || 'Accès GPS refusé ou indisponible.'
    );
    return null;
  };

  const requestNearestGps = () => {
    void activateLiveGps({ sortByNearest: true });
  };

  const applyDetectedCoordinates = async (lat: number, lng: number) => {
    setCoords({ lat, lng });
    setPlaceId(`osm:${lat.toFixed(6)},${lng.toFixed(6)}`);
    setCreateGpsStatus('Position GPS détectée · lecture de la rue…');
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const street = formatOsmStreet(reverse);
      if (street && !location.trim()) {
        setLocation(street);
      }
      const admin = matchAlgiersAdminFromText(reverse.displayName);
      if (
        admin.circonscription &&
        allowedCircs.some((c) => c.id === admin.circonscription)
      ) {
        setCircId(admin.circonscription);
      }
      if (admin.commune && (!scope || scope.all || scope.communes.includes(admin.commune))) {
        setCommune(admin.commune);
      }
      setCreateGpsStatus(
        street ? `GPS + rue : ${street}` : `GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`
      );
    } catch {
      setCreateGpsStatus(`GPS ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    }
  };

  const locateForCreate = () => {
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

  const handleBeforeFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const [compressed, exifGps] = await Promise.all([
      readImageAsCompressedDataUrl(file, 1280, 0.82),
      extractExifGps(file),
    ]);
    setBeforePreview(compressed);
    if (exifGps && !coords && isInAlgiers(exifGps)) {
      void applyDetectedCoordinates(exifGps.lat, exifGps.lng);
    }
  };

  const handleAfterFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAfterFile(file);
    const compressed = await readImageAsCompressedDataUrl(file, 1280, 0.82);
    setAfterPreview(compressed);
  };

  const resetCreateForm = () => {
    setLocation('');
    setNotes('');
    setCoords(undefined);
    setPlaceId(undefined);
    setBeforePreview(null);
    setSourcePageId('');
    setSourceUrl('');
    setCaptureOrigin('terrain');
    setShowMapPicker(false);
    setCreateGpsStatus(null);
    setDuplicateWarning(null);
    setCreateError(null);
    handleDomainChange(1);
  };

  const openCreateSheet = () => {
    if (!canCreate) {
      setActionMsg(
        'La création de signalements par les scooters est désactivée par l’administration.'
      );
      return;
    }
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
    if (!commune || !location.trim()) {
      setCreateError('Veuillez renseigner la commune et le lieu précis.');
      return;
    }
    if (requireBeforePhoto && captureOrigin === 'terrain' && !beforePreview) {
      setCreateError(
        'La photo AVANT est requise par les règles de l’administration.'
      );
      return;
    }

    const payload = {
      week: selectedWeek || WEEKS[WEEKS.length - 1].id,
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
        (captureOrigin === 'reseaux_sociaux'
          ? 'Signalement réseaux sociaux scooter.'
          : 'Constat terrain inspecteur scooter.'),
      coordinates: coords,
      placeId,
      origin: captureOrigin,
      sourcePageId:
        captureOrigin === 'reseaux_sociaux' ? sourcePageId || undefined : undefined,
      sourceUrl:
        captureOrigin === 'reseaux_sociaux'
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
          'Signalement enregistré hors ligne. Synchronisation automatique dès le retour réseau.'
        );
        return;
      }

      await api.createAnomaly(payload);
      await onRefresh();
      setShowCreate(false);
      resetCreateForm();
      setActionMsg('Signalement enregistré et transmis à votre secteur.');
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 409 ||
          err.code === 'DUPLICATE_SOURCE_URL' ||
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

  const handleQualifyBeforeFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const [compressed, exifGps] = await Promise.all([
      readImageAsCompressedDataUrl(file, 1280, 0.82),
      extractExifGps(file),
    ]);
    setQualifyBeforePreview(compressed);
    if (exifGps && !qualifyCoords && isInAlgiers(exifGps)) {
      void applyQualifyCoordinates(exifGps.lat, exifGps.lng);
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
    try {
      const cleanLocation =
        qualifyLocation.trim() || selectedAnomaly.location || '';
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
        'Interception captée et enregistrée comme Signalement non traité ! Vous pouvez maintenant ajouter la photo APRÈS pour traiter.'
      );
    } catch (err) {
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
        'Traitement enregistré et transmis au Chef de Section pour validation.'
      );
    } catch (err) {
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

  const ringRadius = 18;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (counts.rate / 100) * ringCircumference;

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
    { id: 'map', label: t('tabMap'), icon: MapIcon },
    { id: 'profile', label: t('tabProfile'), icon: User },
  ];

  return (
    <div className="mx-auto max-w-6xl pb-24 lg:pb-8">
      {/* Desktop Top Navigation Bar (hidden on mobile; mobile uses fixed 5-slot thumb dock) */}
      <div className="mb-4 hidden lg:flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-xs">
        <div className="flex items-center gap-1.5">
          {[
            { id: 'todo' as const, label: t('tabTodo'), icon: Clock, badge: counts.todo },
            { id: 'perimeter' as const, label: t('tabPerimeter'), icon: ListChecks },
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
                onClick={() => setTab(item.id)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted hover:bg-canvas-soft hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} />
                <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="font-mono-tabular text-[11px] font-bold text-ruby">
                    ({item.badge})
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
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-gradient-to-br from-emerald to-primary-solid-bright px-4 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-45 cursor-pointer"
        >
          <Plus className="h-4 w-4" strokeWidth={2} />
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
          className="mb-3 flex items-center justify-between gap-2 rounded-2xl border border-emerald/25 bg-emerald/10 px-4 py-3 text-xs font-semibold text-emerald"
        >
          <span>{actionMsg}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            aria-label={t('close')}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-emerald/15 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {tab === 'profile' ? (
        <ScooterProfileTab
          darkMode={darkMode}
          onToggleDarkMode={onToggleDarkMode ?? (() => {})}
          onSynced={() => void onRefresh()}
          canExitPreview={canExitPreview}
          onExitPreview={onExitPreview}
          anomalies={anomalies}
          deviceTelemetry={deviceTelemetry}
        />
      ) : tab === 'map' ? (
        <div className="space-y-3">
          <div className="ui-card flex flex-wrap items-center justify-between gap-2.5 p-3">
            <div className="flex items-center gap-2 text-xs">
              <Compass
                className={`h-4 w-4 shrink-0 ${
                  deviceTelemetry.lat !== null || userGps
                    ? 'text-emerald'
                    : deviceTelemetry.gpsStatus === 'denied'
                      ? 'text-ruby'
                      : 'text-amber'
                }`}
              />
              <div>
                <div className="font-bold text-ink">
                  {deviceTelemetry.lat !== null && deviceTelemetry.lng !== null
                    ? `Position en direct active${
                        deviceTelemetry.accuracyMeters
                          ? ` (±${deviceTelemetry.accuracyMeters} m)`
                          : ''
                      }`
                    : userGps
                      ? 'Position GPS mémorisée'
                      : deviceTelemetry.gpsStatus === 'denied'
                        ? 'Permission GPS bloquée par le navigateur'
                        : 'Position GPS requise pour localiser votre scooter'}
                </div>
                {(deviceTelemetry.lat !== null || userGps) && (
                  <div className="font-mono-tabular text-[11px] text-muted">
                    {(deviceTelemetry.lat ?? userGps!.lat).toFixed(5)},{' '}
                    {(deviceTelemetry.lng ?? userGps!.lng).toFixed(5)}
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void activateLiveGps({ focusMap: true })}
              disabled={gpsBusy || deviceTelemetry.gpsRequesting}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              {gpsBusy || deviceTelemetry.gpsRequesting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Navigation className="h-3.5 w-3.5" />
              )}
              <span>
                {deviceTelemetry.lat !== null || userGps
                  ? 'Centrer sur ma position'
                  : 'Activer ma position GPS'}
              </span>
            </button>
          </div>

          <div className="ui-card overflow-hidden p-2 sm:p-3">
            <SatellitePointsNoirsView
              weekLabel={selectedWeek}
              anomalies={anomalies}
              focusedAnomalyId={selectedId}
              onClearFocusedAnomaly={() => setSelectedId(null)}
              extraMarkers={
                deviceTelemetry.lat !== null && deviceTelemetry.lng !== null
                  ? [
                      {
                        id: `scooter-self-${user?.id ?? 'me'}`,
                        lat: deviceTelemetry.lat,
                        lng: deviceTelemetry.lng,
                        label: `Ma position (${user?.fullName ?? 'Scooter'})${
                          deviceTelemetry.accuracyMeters
                            ? ` · ±${deviceTelemetry.accuracyMeters} m`
                            : ''
                        }`,
                        color: 'blue',
                        badge: 'MOI',
                      },
                    ]
                  : userGps
                    ? [
                        {
                          id: `scooter-self-${user?.id ?? 'me'}`,
                          lat: userGps.lat,
                          lng: userGps.lng,
                          label: `Ma position (${user?.fullName ?? 'Scooter'})`,
                          color: 'blue',
                          badge: 'MOI',
                        },
                      ]
                    : []
              }
              focusedPoint={mapFocusPoint}
              onToggleStatus={(id) => setSelectedId(id)}
              onAssignCoordinates={async (id, nextCoords, nextPlaceId) => {
                await api.patchAnomaly(id, {
                  coordinates: nextCoords,
                  placeId: nextPlaceId,
                });
                await onRefresh();
              }}
              onOpenNewWithLocation={(prefill) => {
                if (
                  prefill.circonscription &&
                  allowedCircs.some((c) => c.id === prefill.circonscription)
                ) {
                  setCircId(prefill.circonscription);
                }
                if (prefill.commune && allowedCommunes.includes(prefill.commune)) {
                  setCommune(prefill.commune);
                }
                if (prefill.location) setLocation(prefill.location);
                if (prefill.coordinates) setCoords(prefill.coordinates);
                setShowCreate(true);
              }}
            />
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {/* Compact Stat, Progress Ring & Live Device Strip */}
          <section className="ui-card p-3.5 sm:p-4 space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <button
                type="button"
                onClick={() => {
                  setTab('todo');
                  setQuickFilter('all');
                }}
                className="flex items-center gap-3 rounded-xl bg-canvas-soft p-2.5 text-start transition hover:bg-canvas-soft/80 cursor-pointer"
              >
                <div className="relative flex h-11 w-11 shrink-0 items-center justify-center">
                  <svg className="h-11 w-11 -rotate-90" viewBox="0 0 44 44">
                    <circle
                      cx="22"
                      cy="22"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      className="text-line"
                    />
                    <circle
                      cx="22"
                      cy="22"
                      r={ringRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                      className="text-emerald transition-[stroke-dashoffset] duration-500"
                    />
                  </svg>
                  <span className="font-mono-tabular absolute text-[11px] font-bold text-ink">
                    {counts.rate}%
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="font-mono-tabular text-lg font-extrabold leading-tight text-ink">
                    {counts.total}
                  </div>
                  <div className="truncate text-[11px] font-medium text-muted">
                    Secteur · {scope?.communes.length || 0} com.
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('todo');
                  setQuickFilter('interceptions');
                }}
                className={`rounded-xl p-2.5 text-start transition cursor-pointer ${
                  tab === 'todo' && quickFilter === 'interceptions'
                    ? 'bg-amber/20 ring-2 ring-amber/40'
                    : 'bg-amber/10 hover:bg-amber/15'
                }`}
              >
                <div className="font-mono-tabular text-xl font-extrabold leading-tight text-amber">
                  {counts.interceptions}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold text-amber">
                  Interceptions · à capter
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab('todo');
                  setQuickFilter('ready');
                }}
                className={`rounded-xl p-2.5 text-start transition cursor-pointer ${
                  tab === 'todo' && quickFilter === 'ready'
                    ? 'bg-ruby/20 ring-2 ring-ruby/40'
                    : 'bg-ruby/10 hover:bg-ruby/15'
                }`}
              >
                <div className="font-mono-tabular text-xl font-extrabold leading-tight text-ruby">
                  {counts.readyTodo}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold text-ruby">
                  À traiter · prêts
                </div>
              </button>

              <button
                type="button"
                onClick={() => setTab('mine')}
                className={`rounded-xl p-2.5 text-start transition cursor-pointer ${
                  tab === 'mine'
                    ? 'bg-emerald/20 ring-2 ring-emerald/40'
                    : 'bg-emerald/10 hover:bg-emerald/15'
                }`}
              >
                <div className="font-mono-tabular text-xl font-extrabold leading-tight text-emerald">
                  {counts.treated}
                </div>
                <div className="mt-0.5 text-[11px] font-semibold text-emerald">
                  Traitées
                </div>
              </button>
            </div>

            {/* Live Device & Field Readiness Strip (scrollable, keeps sticky chrome <15%) */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2.5 text-[11px] text-muted">
              <div className="flex flex-wrap items-center gap-3 font-mono-tabular font-semibold">
                <span
                  className={`inline-flex items-center gap-1 ${
                    online ? 'text-emerald' : 'text-amber'
                  }`}
                >
                  {online ? (
                    <Wifi className="h-3.5 w-3.5" />
                  ) : (
                    <WifiOff className="h-3.5 w-3.5" />
                  )}
                  {online ? 'En ligne' : 'Hors ligne'}
                </span>

                {deviceTelemetry.batteryLevel !== null && (
                  <span
                    className={`inline-flex items-center gap-1 ${
                      deviceTelemetry.batteryLevel <= lowBatteryAlertPct &&
                      !deviceTelemetry.isCharging
                        ? 'text-ruby'
                        : 'text-ink'
                    }`}
                  >
                    {deviceTelemetry.isCharging ? (
                      <BatteryCharging className="h-3.5 w-3.5 text-primary" />
                    ) : deviceTelemetry.batteryLevel <= lowBatteryAlertPct ? (
                      <BatteryLow className="h-3.5 w-3.5 text-ruby" />
                    ) : (
                      <BatteryFull className="h-3.5 w-3.5 text-emerald" />
                    )}
                    {deviceTelemetry.batteryLevel}%
                  </span>
                )}

                <span
                  className={`inline-flex items-center gap-1 ${
                    deviceTelemetry.lat !== null || userGps
                      ? 'text-emerald'
                      : deviceTelemetry.gpsStatus === 'denied'
                        ? 'text-ruby'
                        : 'text-amber'
                  }`}
                >
                  <Compass className="h-3.5 w-3.5" />
                  {deviceTelemetry.lat !== null && deviceTelemetry.lng !== null
                    ? `GPS actif${
                        deviceTelemetry.accuracyMeters
                          ? ` (±${deviceTelemetry.accuracyMeters} m)`
                          : ''
                      }`
                    : userGps
                      ? 'GPS actif'
                      : deviceTelemetry.gpsStatus === 'denied'
                        ? 'GPS refusé'
                        : 'GPS en attente'}
                </span>

                {(deviceTelemetry.lat !== null && deviceTelemetry.lng !== null) && (
                  <span className="hidden sm:inline text-muted">
                    {deviceTelemetry.lat.toFixed(4)}, {deviceTelemetry.lng.toFixed(4)}
                  </span>
                )}

                {deviceTelemetry.currentSpeedKmh !== null && (
                  <span className="inline-flex items-center gap-1 text-ink">
                    <Gauge className="h-3.5 w-3.5 text-primary" />
                    {deviceTelemetry.currentSpeedKmh} km/h
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => void activateLiveGps()}
                disabled={gpsBusy || deviceTelemetry.gpsRequesting}
                className="font-bold text-primary hover:underline cursor-pointer"
              >
                {gpsBusy || deviceTelemetry.gpsRequesting
                  ? 'Localisation…'
                  : deviceTelemetry.lat !== null || userGps
                    ? 'Actualiser GPS'
                    : 'Activer GPS en direct'}
              </button>
            </div>

            {user?.role === 'scooter' &&
              deviceTelemetry.lat === null &&
              !userGps && (
                <div
                  role="region"
                  aria-label="Activation du suivi GPS en direct"
                  className={`flex flex-col gap-2.5 rounded-xl border p-3 sm:flex-row sm:items-center sm:justify-between ${
                    deviceTelemetry.gpsStatus === 'denied'
                      ? 'border-ruby/30 bg-ruby/10'
                      : 'border-primary/25 bg-primary/8'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <Navigation
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        deviceTelemetry.gpsStatus === 'denied'
                          ? 'text-ruby'
                          : 'text-primary'
                      }`}
                    />
                    <div className="text-xs">
                      <div className="font-bold text-ink">
                        {deviceTelemetry.gpsStatus === 'denied'
                          ? 'Accès GPS bloqué sur ce terminal'
                          : 'Localisation GPS requise pour votre suivi en direct'}
                      </div>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
                        {deviceTelemetry.gpsStatus === 'denied'
                          ? 'Autorisez la géolocalisation dans les paramètres du navigateur (icône cadenas / localisation) puis appuyez sur Réessayer.'
                          : 'Activez votre position GPS pour transmettre votre localisation exacte au poste de pilotage et trier les points noirs les plus proches.'}
                      </p>
                      {deviceTelemetry.gpsError &&
                        deviceTelemetry.gpsStatus !== 'denied' && (
                          <p className="mt-1 text-[11px] font-semibold text-amber">
                            {deviceTelemetry.gpsError}
                          </p>
                        )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void activateLiveGps({ sortByNearest: true })}
                    disabled={gpsBusy || deviceTelemetry.gpsRequesting}
                    className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl px-4 text-xs font-bold text-white shadow-xs transition hover:brightness-110 disabled:opacity-60 cursor-pointer ${
                      deviceTelemetry.gpsStatus === 'denied'
                        ? 'bg-ruby'
                        : 'bg-primary'
                    }`}
                  >
                    {gpsBusy || deviceTelemetry.gpsRequesting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Crosshair className="h-4 w-4" />
                    )}
                    <span>
                      {deviceTelemetry.gpsStatus === 'denied'
                        ? 'Réessayer le GPS'
                        : 'Activer ma position GPS'}
                    </span>
                  </button>
                </div>
              )}

            {deviceTelemetry.batteryLevel !== null &&
              !deviceTelemetry.isCharging &&
              deviceTelemetry.batteryLevel <= lowBatteryAlertPct && (
                <div className="flex items-center gap-2 rounded-xl border border-ruby/30 bg-ruby/10 px-3 py-2 text-[11px] font-bold text-ruby">
                  <BatteryLow className="h-4 w-4 shrink-0" />
                  <span>
                    Batterie faible ({deviceTelemetry.batteryLevel}%) — pensez à
                    synchroniser vos dossiers et recharger l&apos;appareil.
                  </span>
                </div>
              )}
          </section>

          {/* Rejection Alerts Banner */}
          {rejectedAlerts.length > 0 && (
            <section className="rounded-2xl border border-ruby/30 bg-ruby/10 p-3.5">
              <div className="flex items-center gap-2 text-xs font-bold text-ruby">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  {rejectedAlerts.length} traitement(s) rejeté(s) — reprise
                  requise
                </span>
              </div>
              <div className="mt-2 space-y-1.5">
                {rejectedAlerts.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-ruby/25 bg-surface px-3 py-2 text-start text-xs hover:bg-canvas-soft cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="font-mono-tabular font-bold text-ink">
                        {item.reference}
                      </span>{' '}
                      <span className="text-muted">· {item.commune}</span>
                      {item.validationComment && (
                        <span className="block truncate text-[11px] text-ruby">
                          Motif : {item.validationComment}
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 font-bold text-ruby">
                      Corriger →
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Search + GPS Proximity + Quick Filters */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Référence, rue, commune…"
                  className="w-full min-h-11 rounded-xl border border-line bg-surface ps-9 pe-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none"
                />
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
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors cursor-pointer ${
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
                  <Navigation className="h-4 w-4 text-emerald" />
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
              <p className="text-[11px] font-medium text-amber">{gpsNotice}</p>
            )}

            {/* Quick horizontal filter strip (NO En cours) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {tab === 'todo' &&
                (
                  [
                    { id: 'all' as const, label: `Toutes (${counts.todo})` },
                    {
                      id: 'interceptions' as const,
                      label: `Interceptions (${counts.interceptions})`,
                    },
                    {
                      id: 'ready' as const,
                      label: `À traiter (${counts.readyTodo})`,
                    },
                    { id: 'urgent' as const, label: 'Urgentes' },
                    ...(rejectedAlerts.length > 0
                      ? [
                          {
                            id: 'rejected' as const,
                            label: `Rejetées (${rejectedAlerts.length})`,
                          },
                        ]
                      : []),
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setQuickFilter(chip.id)}
                    className={`min-h-11 shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      quickFilter === chip.id
                        ? 'border-primary bg-primary text-white'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}

              {tab === 'mine' &&
                (
                  [
                    { id: 'all' as const, label: `Toutes (${mineStats.total})` },
                    {
                      id: 'en_attente' as const,
                      label: `En attente (${mineStats.pending})`,
                    },
                    {
                      id: 'valide' as const,
                      label: `Validées (${mineStats.validated})`,
                    },
                    {
                      id: 'rejete' as const,
                      label: `Rejetées (${mineStats.rejected})`,
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMineStatusFilter(opt.id)}
                    className={`min-h-11 shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      mineStatusFilter === opt.id
                        ? 'border-emerald bg-emerald text-white'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}

              {tab === 'perimeter' &&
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
                    onClick={() => setNatureFilter(opt.id)}
                    className={`min-h-11 shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer ${
                      natureFilter === opt.id
                        ? 'border-primary bg-primary text-white'
                        : 'border-line bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}

              <button
                type="button"
                onClick={() => setTab(tab === 'mine' ? 'todo' : 'mine')}
                className={`min-h-11 shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer lg:hidden ${
                  tab === 'mine'
                    ? 'border-emerald bg-emerald text-white'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {t('tabMyDone')}
              </button>
            </div>

            {/* Commune Quick Filter Strip (when assigned to > 1 commune) */}
            {availableCommunes.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setCommuneFilter('all')}
                  className={`min-h-9 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
                    communeFilter === 'all'
                      ? 'border-ink bg-ink text-surface'
                      : 'border-line bg-surface text-muted hover:text-ink'
                  }`}
                >
                  Toutes communes
                </button>
                {availableCommunes.map((com) => (
                  <button
                    key={com}
                    type="button"
                    onClick={() =>
                      setCommuneFilter((cur) => (cur === com ? 'all' : com))
                    }
                    className={`min-h-9 shrink-0 rounded-lg border px-2.5 text-[11px] font-semibold transition cursor-pointer ${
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
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                  Couverture par commune ({perimeterStats.length})
                </h3>
                {communeFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCommuneFilter('all')}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Réinitialiser ({communeFilter})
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
                      <span className="text-sm font-bold text-ink">
                        {st.commune}
                      </span>
                      <span className="font-mono-tabular text-xs font-bold text-emerald">
                        {st.rate}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-canvas-soft">
                      <div
                        className="h-full rounded-full bg-emerald transition-all"
                        style={{ width: `${st.rate}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted font-mono-tabular">
                      <span>
                        {st.interceptions} int. · {st.ready} prêts · {st.treated}{' '}
                        traités
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCommuneFilter(st.commune);
                          setTab('todo');
                        }}
                        className="font-sans font-bold text-primary hover:underline cursor-pointer"
                      >
                        Ouvrir →
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Next Recommended Intervention Focus Card */}
          {nextRecommended && tab === 'todo' && !search.trim() && (
            <section className="ui-card border-primary/30 bg-primary/5 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                    <Zap className="h-3.5 w-3.5" />
                    <span>Prochaine intervention recommandée</span>
                    {distanceById.has(nextRecommended.id) && (
                      <span className="font-mono-tabular text-ink">
                        · {formatDistance(distanceById.get(nextRecommended.id)!)}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 truncate text-sm font-extrabold text-ink">
                    {nextRecommended.reference} · {nextRecommended.commune} ·{' '}
                    {nextRecommended.location}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {nextRecommended.coordinates && (
                    <a
                      href={`https://www.google.com/maps/dir/?api=1&destination=${nextRecommended.coordinates.lat},${nextRecommended.coordinates.lng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-ink hover:bg-canvas-soft"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-primary" />
                      <span>Itinéraire</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedId(nextRecommended.id)}
                    className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                  >
                    <span>
                      {(nextRecommended.reportNature ?? 'signalement') ===
                      'interception'
                        ? 'Capter'
                        : 'Intervenir'}
                    </span>
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Anomaly Cards Feed */}
          {visibleAnomalies.length === 0 ? (
            <div className="ui-card p-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald" />
              <p className="text-sm font-semibold text-ink">
                {tab === 'todo' ? t('allClear') : t('noAnomalies')}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {visibleAnomalies.map((item) => {
                const beforeThumb =
                  item.photosAvant?.[0]?.url || item.photoBefore;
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
                    ? t('statusTreated')
                    : isInterception
                      ? 'Interception · À capter'
                      : 'Signalement · À traiter';
                const canQuickAct =
                  item.validationStatus !== 'valide' &&
                  item.status !== 'treated';

                return (
                  <article
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(item.id);
                      }
                    }}
                    className="ui-card flex flex-col justify-between gap-2.5 p-3.5 text-start transition hover:border-primary/40 cursor-pointer"
                  >
                    <div className="flex items-start gap-3">
                      {beforeThumb ? (
                        <img
                          src={beforeThumb}
                          alt={item.reference}
                          className="h-20 w-20 shrink-0 rounded-xl bg-canvas-soft object-cover"
                        />
                      ) : (
                        <div
                          className={`flex h-20 w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed ${
                            isInterception
                              ? 'border-amber/50 bg-amber/5 text-amber'
                              : 'border-line bg-canvas-soft text-muted'
                          }`}
                        >
                          <Camera className="h-5 w-5" />
                          <span className="text-[10px] font-bold">
                            {isInterception ? 'À capter' : 'Photo'}
                          </span>
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular text-xs font-bold text-ink">
                            {item.reference}
                          </span>
                          <div className="flex items-center gap-2 text-[11px] font-bold">
                            {distMeters !== undefined && (
                              <span className="font-mono-tabular text-primary">
                                {formatDistance(distMeters)}
                              </span>
                            )}
                            <span className={statusColor}>{statusLabel}</span>
                          </div>
                        </div>

                        <p className="mt-1 truncate text-sm font-bold text-ink">
                          {item.domaineAr
                            ? `${item.domaineAr}${item.subTypeAr ? ` · ${item.subTypeAr}` : ''}`
                            : lang === 'ar'
                              ? item.domaineOrdre || item.type
                              : item.domaineOrdre || item.location}
                        </p>

                        <p className="truncate text-xs text-muted">
                          {item.commune} · {item.location}
                        </p>

                        <p className="mt-1.5 truncate text-[11px] font-medium text-muted">
                          {item.epic}
                          {' · '}
                          {item.origin === 'reseaux_sociaux'
                            ? t('originSocial')
                            : t('originTerrain')}
                          {' · '}
                          {item.coordinates ? 'GPS ok' : 'Sans GPS'}
                          {item.priority === 'critique' ? ' · Critique' : ''}
                          {item.validationStatus &&
                          item.validationStatus !== 'na'
                            ? ` · ${formatValidation(item.validationStatus)}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    {(canQuickAct || item.coordinates || (isInterception && item.sourceUrl)) && (
                      <div
                        className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {canQuickAct && isInterception && (
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber px-3 text-xs font-bold text-white hover:brightness-105 cursor-pointer"
                          >
                            <Crosshair className="h-4 w-4" />
                            <span>Capter (Photo AVANT + GPS)</span>
                          </button>
                        )}

                        {canQuickAct && !isInterception && (
                          <button
                            type="button"
                            onClick={() => setExpertTreatmentId(item.id)}
                            className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald px-3 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                          >
                            <Camera className="h-4 w-4" />
                            <span>Traiter (Photo APRÈS)</span>
                          </button>
                        )}

                        {isInterception && item.sourceUrl && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface"
                          >
                            <Share2 className="h-3.5 w-3.5 text-primary" />
                            <span>Voir post</span>
                          </a>
                        )}

                        {item.coordinates && (
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${item.coordinates.lat},${item.coordinates.lng}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-primary" />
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

      {/* Mobile Fixed 5-Slot Bottom Thumb-Zone Dock (strictly <= 15% combined sticky height) */}
      <nav
        aria-label="Navigation scooter"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <div className="mx-auto grid h-16 max-w-xl grid-cols-5 items-center px-1">
          {navItems.slice(0, 2).map((navItem) => {
            const Icon = navItem.icon;
            const active = tab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setTab(navItem.id)}
                className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                  active ? 'text-primary' : 'text-muted'
                }`}
              >
                <div className="relative">
                  <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.75} />
                  {typeof navItem.badge === 'number' && navItem.badge > 0 && (
                    <span className="font-mono-tabular absolute -end-2.5 -top-1 rounded-full bg-ruby px-1 text-[9px] font-bold leading-4 text-white">
                      {navItem.badge > 99 ? '99+' : navItem.badge}
                    </span>
                  )}
                </div>
                <span className="truncate text-[10px] font-semibold tracking-tight">
                  {navItem.label}
                </span>
              </button>
            );
          })}

          {/* Elevated Primary Action CTA in Center Thumb Zone */}
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={openCreateSheet}
              aria-label={t('quickReport')}
              className={`flex h-12 w-12 items-center justify-center rounded-2xl text-white shadow-md active:scale-95 transition-transform cursor-pointer ${
                canCreate
                  ? 'bg-gradient-to-br from-emerald to-primary-solid-bright'
                  : 'bg-muted/60 opacity-75'
              }`}
            >
              <Camera className="h-5 w-5" strokeWidth={2} />
            </button>
          </div>

          {navItems.slice(2).map((navItem) => {
            const Icon = navItem.icon;
            const active = tab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setTab(navItem.id)}
                className={`relative flex min-h-12 flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
                  active ? 'text-primary' : 'text-muted'
                }`}
              >
                <Icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.2 : 1.75} />
                <span className="truncate text-[10px] font-semibold tracking-tight">
                  {navItem.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Streamlined Mobile Capture Bottom Sheet */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowCreate(false);
          }}
        >
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl bg-surface shadow-4 sm:rounded-2xl"
          >
            <div className="px-5 pt-3 pb-3 border-b border-line">
              <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-line sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-extrabold text-ink">
                  Nouveau signalement scooter
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  aria-label={t('close')}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
              {createError && (
                <div
                  role="alert"
                  className="rounded-xl border border-ruby/30 bg-ruby/10 p-3 text-xs font-medium text-ruby"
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

              {/* Origin Selector */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-canvas-soft p-1">
                {(
                  [
                    { id: 'terrain' as const, label: t('terrainCapture') },
                    { id: 'reseaux_sociaux' as const, label: t('socialCapture') },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCaptureOrigin(opt.id)}
                    className={`min-h-11 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                      captureOrigin === opt.id
                        ? 'bg-surface text-primary shadow-xs'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Camera Photo AVANT + Auto EXIF GPS */}
              <div>
                <label className="mb-1.5 block text-xs font-bold text-ink">
                  {t('photoBefore')} (caméra terrain + GPS auto)
                </label>
                <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-emerald/40 bg-emerald/5 px-4 py-3 text-xs font-bold text-emerald hover:bg-emerald/10">
                  <Camera className="h-5 w-5" />
                  <span>
                    {beforePreview
                      ? 'Photo AVANT capturée (appuyer pour changer)'
                      : 'Prendre / Joindre photo AVANT'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={(e) => void handleBeforeFileChange(e)}
                    className="hidden"
                  />
                </label>
                {beforePreview && (
                  <div className="relative mt-2">
                    <img
                      src={beforePreview}
                      alt="Aperçu avant"
                      className="h-36 w-full rounded-xl object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setBeforePreview(null)}
                      aria-label="Retirer la photo"
                      className="absolute end-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-ink/75 text-white hover:bg-ink cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Instant GPS + Address */}
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-ink">
                    Adresse / Repère précis
                  </label>
                  <button
                    type="button"
                    onClick={locateForCreate}
                    disabled={createGpsBusy}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-[11px] font-bold text-emerald hover:bg-surface cursor-pointer"
                  >
                    {createGpsBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Crosshair className="h-3.5 w-3.5" />
                    )}
                    <span>{t('myPosition')}</span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  readOnly={!canEditLocation}
                  placeholder={
                    canEditLocation
                      ? 'Rue, cité, intersection…'
                      : 'Rempli automatiquement via GPS (édition verrouillée)'
                  }
                  value={location}
                  onChange={(e) => {
                    if (canEditLocation) setLocation(e.target.value);
                  }}
                  className={`w-full min-h-11 rounded-xl border border-line px-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none ${
                    canEditLocation ? 'bg-surface' : 'bg-canvas-soft text-muted'
                  }`}
                />
                {createGpsStatus && (
                  <p className="mt-1 text-[11px] font-medium text-emerald">
                    {createGpsStatus}
                  </p>
                )}
                {canEditLocation && (
                  <button
                    type="button"
                    onClick={() => setShowMapPicker((v) => !v)}
                    className="mt-2 inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    <span>
                      {showMapPicker
                        ? 'Masquer la carte'
                        : 'Ajuster manuellement sur la carte'}
                    </span>
                  </button>
                )}
              </div>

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

              {captureOrigin === 'reseaux_sociaux' && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-ink">
                      Page suivie
                    </label>
                    <select
                      value={sourcePageId}
                      onChange={(e) => setSourcePageId(e.target.value)}
                      className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                    >
                      <option value="">-- Page source --</option>
                      {socialPages.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.commune})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-bold text-ink">
                      Lien publication
                    </label>
                    <input
                      type="url"
                      placeholder="https://..."
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">
                    Circonscription
                  </label>
                  <select
                    value={circId}
                    onChange={(e) =>
                      setCircId(e.target.value as CirconscriptionId)
                    }
                    className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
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
                    className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                  >
                    {allowedCommunes.map((com) => (
                      <option key={com} value={com}>
                        {com}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedDomain && (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-ink">
                      {t('anomalyDomain')}
                    </label>
                    <select
                      dir="rtl"
                      value={selectedDomainOrder}
                      onChange={(e) => handleDomainChange(Number(e.target.value))}
                      className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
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
                      className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                    >
                      {selectedDomain.types.map((type) => (
                        <option key={type.ordre} value={type.ordre}>
                          {type.labelAr}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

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
                    className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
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
                    className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                  >
                    {epics.map((ep) => (
                      <option key={ep.code} value={ep.code}>
                        {ep.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-ink">
                  Observations terrain
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Volume estimé, accessibilité camion…"
                  className="w-full rounded-xl border border-line bg-surface p-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-line bg-surface px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={createBusy}
                onClick={() => void submitNewAnomaly(false)}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-sm font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
              >
                {createBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                <span>
                  {createBusy
                    ? t('loading')
                    : captureOrigin === 'reseaux_sociaux' &&
                        (!coords || !beforePreview)
                      ? "Enregistrer l'interception"
                      : 'Enregistrer le signalement'}
                </span>
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* Anomaly Detail & Treatment Bottom Sheet */}
      {selectedAnomaly && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 backdrop-blur-sm sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedId(null);
          }}
        >
          <motion.div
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
                  <h3 className="mt-1 font-display text-base font-extrabold text-ink">
                    {selectedAnomaly.commune} · {selectedAnomaly.location}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label={t('close')}
                  className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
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
                  href={`https://www.google.com/maps/dir/?api=1&destination=${selectedAnomaly.coordinates.lat},${selectedAnomaly.coordinates.lng}`}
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
                        <img
                          src={(qualifyBeforePreview || selectedBeforeUrl)!}
                          alt="Avant"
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
                        <img
                          src={selectedAfterUrl}
                          alt="Après"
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
                  Anomalie validée par le Chef de Section — dossier verrouillé.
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

                  {/* Step 1A: Photo AVANT */}
                  <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-amber/50 bg-surface px-3 py-2.5 text-xs font-bold text-amber hover:bg-amber/10">
                    <Camera className="h-4 w-4" />
                    <span>
                      {qualifyBeforePreview || selectedBeforeUrl
                        ? 'Photo AVANT capturée (appuyer pour changer)'
                        : '1. Prendre la photo AVANT (+ GPS EXIF auto)'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handleQualifyBeforeFileChange(e)}
                      className="hidden"
                    />
                  </label>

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
                      className="inline-flex min-h-9 items-center gap-1 text-[11px] font-semibold text-ruby hover:underline cursor-pointer"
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

                  <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-emerald/45 bg-surface px-3 py-2 text-xs font-bold text-emerald hover:bg-emerald/10">
                    <Camera className="h-4 w-4" />
                    <span>
                      {afterPreview
                        ? 'Photo APRÈS sélectionnée (appuyer pour changer)'
                        : 'Capturer / Joindre la photo APRÈS'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handleAfterFileChange(e)}
                      className="hidden"
                    />
                  </label>

                  {afterPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setAfterFile(null);
                        setAfterPreview(null);
                      }}
                      className="inline-flex min-h-9 items-center gap-1 text-[11px] font-semibold text-ruby hover:underline cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Retirer la photo APRÈS sélectionnée</span>
                    </button>
                  )}

                  <input
                    type="text"
                    placeholder="Commentaire d'intervention (optionnel)…"
                    value={statusComment}
                    onChange={(e) => setStatusComment(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none"
                  />

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleStatusUpdate('treated')}
                    className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
                  >
                    {actionBusy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    <span>Valider le traitement (Photo APRÈS)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExpertTreatmentId(selectedAnomaly.id)}
                    className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
                  >
                    <MapIcon className="h-4 w-4 text-primary" />
                    <span>Ouvrir avec carte GPS + photo APRÈS</span>
                  </button>
                </div>
              )}

              {/* Chronological Timeline */}
              <div>
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-muted">
                  Historique d&apos;intervention
                </h4>
                {eventsLoading ? (
                  <p className="text-xs text-muted">{t('loading')}</p>
                ) : events.length === 0 ? (
                  <p className="text-xs text-muted">
                    Aucun événement enregistré.
                  </p>
                ) : (
                  <ul className="space-y-2 border-s-2 border-line ps-3">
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

      <FieldTreatmentModal
        record={expertTreatmentRecord}
        onClose={() => setExpertTreatmentId(null)}
        onSaved={async () => {
          await onRefresh();
          setActionMsg(
            'Traitement enregistré : photo APRÈS, localisation et rue détectée.'
          );
        }}
      />
    </div>
  );
};
