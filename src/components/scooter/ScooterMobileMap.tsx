import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  ExternalLink,
  Loader2,
  LocateFixed,
  MapPin,
  Minus,
  Navigation,
  Plus,
  Route,
  Search,
  Share2,
  X,
} from 'lucide-react';
import { useI18n } from '../../i18n';
import { AnomalyRecord, CirconscriptionId } from '../../types/anomaly';
import {
  ALGIERS_CENTER,
  formatOsmStreet,
  isInAlgiers,
  matchAlgiersAdminFromText,
  OsmSearchResult,
  reverseGeocodeOsm,
  searchOsmPlaces,
} from '../../utils/osm';
import type { AnomalyModalPrefill } from '../NewAnomalyModal';
import { buildDirectionsUrl } from '../../utils/platform';
import { isSafeExternalUrl } from '../../utils/consentAndAnalytics';
import { OsMap, OsMapHandle, OsMapMarker, OsmTileLayer } from '../OsMap';
import { SCOOTER_LOGO_SRC } from '../ScooterLogo';
import { AuthImg } from '../ui';

type MapFilterMode = 'todo' | 'interception' | 'signalement' | 'treated' | 'all';
type PickMode = 'none' | 'create' | 'reposition';

interface MapSpot {
  key: string;
  lat: number;
  lng: number;
  items: AnomalyRecord[];
  hasSignalementTodo: boolean;
  hasInterceptionTodo: boolean;
  distanceMeters?: number;
}

interface ScooterMobileMapProps {
  anomalies: AnomalyRecord[];
  availableCommunes: string[];
  userGps: { lat: number; lng: number } | null;
  gpsAccuracyMeters: number | null;
  gpsBusy: boolean;
  gpsStatus: string;
  gpsError: string | null;
  userName: string;
  canCreate: boolean;
  canEditLocation: boolean;
  canQualify: boolean;
  onRequestGps: () => Promise<{ lat: number; lng: number } | null>;
  onOpenAnomaly: (id: string) => void;
  onTreatAnomaly: (id: string) => void;
  onAssignCoordinates: (
    id: string,
    coords: { lat: number; lng: number },
    placeId?: string,
    street?: string
  ) => Promise<void>;
  onOpenNewWithLocation: (prefill: AnomalyModalPrefill) => void;
  onQuickCapture?: () => void;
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

function spotKeyFor(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

export const ScooterMobileMap: React.FC<ScooterMobileMapProps> = ({
  anomalies,
  availableCommunes,
  userGps,
  gpsAccuracyMeters,
  gpsBusy,
  gpsStatus,
  gpsError,
  userName,
  canCreate,
  canEditLocation,
  canQualify,
  onRequestGps,
  onOpenAnomaly,
  onTreatAnomaly,
  onAssignCoordinates,
  onOpenNewWithLocation,
  onQuickCapture,
}) => {
  const { lang, t } = useI18n();
  const isAr = lang === 'ar';
  const mapRef = useRef<OsMapHandle | null>(null);
  const initialFitDoneRef = useRef(false);
  const noticeTimerRef = useRef<number | null>(null);

  const tileLayer: OsmTileLayer = 'satellite';
  const [tourActive, setTourActive] = useState(false);
  const [filterMode, setFilterMode] = useState<MapFilterMode>('todo');
  const [communeFilter, setCommuneFilter] = useState<string>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [osmSuggestions, setOsmSuggestions] = useState<OsmSearchResult[]>([]);
  const [searchedPin, setSearchedPin] = useState<{
    lat: number;
    lng: number;
    label: string;
  } | null>(null);

  const [selectedSpotKey, setSelectedSpotKey] = useState<string | null>(null);
  const [selectedSpotIndex, setSelectedSpotIndex] = useState(0);
  const [carouselCollapsed, setCarouselCollapsed] = useState(false);
  const [showNoGpsDrawer, setShowNoGpsDrawer] = useState(false);
  const [showCreateMenu, setShowCreateMenu] = useState(false);

  const [pickMode, setPickMode] = useState<PickMode>('none');
  const [repositionTarget, setRepositionTarget] =
    useState<AnomalyRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [createGpsWorking, setCreateGpsWorking] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const pushToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      noticeTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  // Nominatim place search when search drawer is open
  useEffect(() => {
    const q = searchQuery.trim();
    if (!searchOpen || q.length < 3) {
      setOsmSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchOsmPlaces(q, controller.signal)
        .then((res) => setOsmSuggestions(res.slice(0, 4)))
        .catch(() => setOsmSuggestions([]));
    }, 350);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchOpen, searchQuery]);

  const counts = useMemo(() => {
    let todo = 0;
    let interceptions = 0;
    let signalements = 0;
    let treated = 0;
    for (const a of anomalies) {
      if (a.status === 'treated') {
        treated += 1;
      } else {
        todo += 1;
        if ((a.reportNature ?? 'signalement') === 'interception') {
          interceptions += 1;
        } else {
          signalements += 1;
        }
      }
    }
    return {
      total: anomalies.length,
      todo,
      interceptions,
      signalements,
      treated,
    };
  }, [anomalies]);

  const filteredAnomalies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const effectiveFilterMode =
      !canQualify && filterMode === 'interception' ? 'todo' : filterMode;
    return anomalies.filter((a) => {
      if (communeFilter !== 'all' && a.commune !== communeFilter) return false;
      const isInterception =
        (a.reportNature ?? 'signalement') === 'interception';
      if (effectiveFilterMode === 'todo' && a.status === 'treated') return false;
      if (
        effectiveFilterMode === 'interception' &&
        (a.status === 'treated' || !isInterception)
      ) {
        return false;
      }
      if (
        effectiveFilterMode === 'signalement' &&
        (a.status === 'treated' || isInterception)
      ) {
        return false;
      }
      if (effectiveFilterMode === 'treated' && a.status !== 'treated') return false;

      if (q) {
        const hay = `${a.reference} ${a.commune} ${a.location} ${a.domaineAr || ''} ${a.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [anomalies, canQualify, communeFilter, filterMode, searchQuery]);

  const { geolocatedItems, ungeolocatedItems } = useMemo(() => {
    const geo: AnomalyRecord[] = [];
    const noGeo: AnomalyRecord[] = [];
    for (const item of filteredAnomalies) {
      if (
        item.coordinates &&
        Number.isFinite(item.coordinates.lat) &&
        Number.isFinite(item.coordinates.lng)
      ) {
        geo.push(item);
      } else {
        noGeo.push(item);
      }
    }
    return { geolocatedItems: geo, ungeolocatedItems: noGeo };
  }, [filteredAnomalies]);

  const spots = useMemo<MapSpot[]>(() => {
    const grouped = new Map<string, MapSpot>();
    for (const item of geolocatedItems) {
      const coords = item.coordinates!;
      const key = spotKeyFor(coords.lat, coords.lng);
      let entry = grouped.get(key);
      if (!entry) {
        entry = {
          key,
          lat: coords.lat,
          lng: coords.lng,
          items: [],
          hasSignalementTodo: false,
          hasInterceptionTodo: false,
          distanceMeters: userGps ? haversineMeters(userGps, coords) : undefined,
        };
        grouped.set(key, entry);
      }
      entry.items.push(item);
      if (item.status !== 'treated') {
        if ((item.reportNature ?? 'signalement') === 'interception') {
          entry.hasInterceptionTodo = true;
        } else {
          entry.hasSignalementTodo = true;
        }
      }
    }

    const list = Array.from(grouped.values());
    list.sort((a, b) => {
      if (
        a.distanceMeters !== undefined &&
        b.distanceMeters !== undefined &&
        a.distanceMeters !== b.distanceMeters
      ) {
        return a.distanceMeters - b.distanceMeters;
      }
      const rankA = a.hasSignalementTodo ? 0 : a.hasInterceptionTodo ? 1 : 2;
      const rankB = b.hasSignalementTodo ? 0 : b.hasInterceptionTodo ? 1 : 2;
      if (rankA !== rankB) return rankA - rankB;
      return b.items.length - a.items.length;
    });
    return list;
  }, [geolocatedItems, userGps]);

  const selectedSpot = useMemo(
    () => spots.find((s) => s.key === selectedSpotKey) ?? null,
    [spots, selectedSpotKey]
  );

  useEffect(() => {
    setSelectedSpotIndex(0);
  }, [selectedSpotKey]);

  const activeSpotAnomaly = useMemo(() => {
    if (!selectedSpot || selectedSpot.items.length === 0) return null;
    const idx = Math.min(selectedSpotIndex, selectedSpot.items.length - 1);
    return selectedSpot.items[idx];
  }, [selectedSpot, selectedSpotIndex]);

  // Fit bounds once on mount around scooter's assigned anomalies + GPS
  useEffect(() => {
    if (initialFitDoneRef.current) return;
    const pts: { lat: number; lng: number }[] = spots.map((s) => ({
      lat: s.lat,
      lng: s.lng,
    }));
    if (userGps) pts.push(userGps);
    if (pts.length > 0 && mapRef.current) {
      initialFitDoneRef.current = true;
      window.setTimeout(() => {
        if (pts.length === 1) {
          mapRef.current?.panTo(pts[0].lat, pts[0].lng, 15);
        } else {
          mapRef.current?.fitBounds(pts);
        }
      }, 150);
    }
  }, [spots, userGps]);

  const markers = useMemo<OsMapMarker[]>(() => {
    const out: OsMapMarker[] = spots.map((spot) => {
      const lead = spot.items[0];
      const distText =
        spot.distanceMeters !== undefined
          ? ` · ${formatDistance(spot.distanceMeters)}`
          : '';
      return {
        id: `spot:${spot.key}`,
        lat: spot.lat,
        lng: spot.lng,
        label:
          spot.items.length > 1
            ? `${spot.items.length} points · ${lead.commune}${distText}`
            : `${lead.reference} · ${lead.location}${distText}`,
        color: spot.hasSignalementTodo
          ? 'red'
          : spot.hasInterceptionTodo
            ? 'amber'
            : 'emerald',
        glyph:
          spot.hasSignalementTodo || spot.hasInterceptionTodo ? 'x' : 'check',
        badge: spot.items.length > 1 ? String(spot.items.length) : undefined,
      };
    });

    if (userGps) {
      out.push({
        id: 'scooter-self',
        lat: userGps.lat,
        lng: userGps.lng,
        label: `${isAr ? 'موقعي الحالي' : 'Ma position'} (${userName})${
          gpsAccuracyMeters ? ` · ±${gpsAccuracyMeters} m` : ''
        }`,
        color: 'blue',
        badge: 'MOI',
        iconUrl: SCOOTER_LOGO_SRC,
      });
    }

    if (searchedPin) {
      out.push({
        id: 'searched-pin',
        lat: searchedPin.lat,
        lng: searchedPin.lng,
        label: searchedPin.label,
        color: 'blue',
      });
    }

    return out;
  }, [spots, userGps, userName, gpsAccuracyMeters, searchedPin, isAr]);

  const handleCenterOnMe = async () => {
    setShowCreateMenu(false);
    const fix = await onRequestGps();
    if (fix) {
      mapRef.current?.panTo(fix.lat, fix.lng, 16);
      pushToast(
        isAr
          ? 'تم التمركز على موقعك الحالي'
          : `Centré sur votre position${
              gpsAccuracyMeters ? ` (±${gpsAccuracyMeters} m)` : ''
            }`
      );
    } else if (userGps) {
      mapRef.current?.panTo(userGps.lat, userGps.lng, 16);
    } else {
      pushToast(
        gpsError ||
          (isAr
            ? 'تعذّر تحديد الموقع — تأكد من تفعيل GPS.'
            : 'Activez le GPS du téléphone pour vous localiser.')
      );
    }
  };

  const handleFitAll = () => {
    setShowCreateMenu(false);
    const pts: { lat: number; lng: number }[] = spots.map((s) => ({
      lat: s.lat,
      lng: s.lng,
    }));
    if (userGps) pts.push(userGps);
    if (pts.length === 0) {
      mapRef.current?.panTo(ALGIERS_CENTER[0], ALGIERS_CENTER[1], 12);
      return;
    }
    if (pts.length === 1) {
      mapRef.current?.panTo(pts[0].lat, pts[0].lng, 16);
      return;
    }
    mapRef.current?.fitBounds(pts);
  };

  const handleStartCreateAtCurrentGps = async () => {
    setShowCreateMenu(false);
    setCreateGpsWorking(true);
    const fix = userGps ?? (await onRequestGps());
    if (!fix) {
      setCreateGpsWorking(false);
      pushToast(
        isAr
          ? 'الموقع غير متاح — اختر نقطة باللمس على الخريطة.'
          : 'GPS indisponible — touchez un point sur la carte.'
      );
      setPickMode('create');
      return;
    }
    let street = '';
    let admin: { circonscription?: CirconscriptionId; commune?: string } = {};
    try {
      const rev = await reverseGeocodeOsm(fix.lat, fix.lng);
      street = formatOsmStreet(rev);
      admin = matchAlgiersAdminFromText(rev.displayName);
    } catch {
      // Fallback to coordinates only
    }
    setCreateGpsWorking(false);
    onOpenNewWithLocation({
      coordinates: fix,
      location: street || undefined,
      circonscription: admin.circonscription,
      commune: admin.commune,
    });
  };

  const handleAssignCurrentGpsToTarget = async (target: AnomalyRecord) => {
    setBusyId(target.id);
    const fix = userGps ?? (await onRequestGps());
    if (!fix) {
      setBusyId(null);
      pushToast(
        isAr
          ? 'تعذّر قراءة GPS — اضغط على الخريطة لتحديد الموقع.'
          : 'GPS indisponible — placez plutôt le point sur la carte.'
      );
      return;
    }
    try {
      const placeId = `osm:${fix.lat.toFixed(6)},${fix.lng.toFixed(6)}`;
      let street: string | undefined;
      try {
        const rev = await reverseGeocodeOsm(fix.lat, fix.lng);
        street = formatOsmStreet(rev) || undefined;
      } catch {
        // optional street lookup
      }
      await onAssignCoordinates(target.id, fix, placeId, street);
      const nextKey = spotKeyFor(fix.lat, fix.lng);
      setSelectedSpotKey(nextKey);
      setShowNoGpsDrawer(false);
      mapRef.current?.panTo(fix.lat, fix.lng, 16);
      pushToast(
        isAr
          ? `تم حفظ موقع ${target.reference}`
          : `Position enregistrée pour ${target.reference}`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMapPick = async (lat: number, lng: number) => {
    if (pickMode === 'none') return;
    if (!isInAlgiers({ lat, lng })) {
      pushToast(
        isAr
          ? 'النقطة خارج إقليم ولاية الجزائر (16).'
          : 'Ce point est hors périmètre Wilaya d’Alger (16).'
      );
      return;
    }

    const pickedCoords = { lat, lng };
    const placeId = `osm:${lat.toFixed(6)},${lng.toFixed(6)}`;

    if (pickMode === 'reposition' && repositionTarget) {
      const target = repositionTarget;
      setPickMode('none');
      setRepositionTarget(null);
      setBusyId(target.id);
      try {
        let street: string | undefined;
        try {
          const rev = await reverseGeocodeOsm(lat, lng);
          street = formatOsmStreet(rev) || undefined;
        } catch {
          // optional street lookup
        }
        await onAssignCoordinates(target.id, pickedCoords, placeId, street);
        setSelectedSpotKey(spotKeyFor(lat, lng));
        mapRef.current?.panTo(lat, lng, 16);
        pushToast(
          isAr
            ? `تم تحديث موقع ${target.reference}`
            : `Point ${target.reference} déplacé sur la carte`
        );
      } finally {
        setBusyId(null);
      }
      return;
    }

    if (pickMode === 'create') {
      setPickMode('none');
      let street = '';
      let admin: { circonscription?: CirconscriptionId; commune?: string } = {};
      try {
        const rev = await reverseGeocodeOsm(lat, lng);
        street = formatOsmStreet(rev);
        admin = matchAlgiersAdminFromText(rev.displayName);
      } catch {
        // proceed with coordinates
      }
      onOpenNewWithLocation({
        coordinates: pickedCoords,
        location: street || undefined,
        circonscription: admin.circonscription,
        commune: admin.commune,
      });
    }
  };

  const focusSpot = (spot: MapSpot) => {
    setSelectedSpotKey(spot.key);
    setShowNoGpsDrawer(false);
    setShowCreateMenu(false);
    mapRef.current?.panTo(spot.lat, spot.lng, 16);
  };

  const runPrimaryAction = (item: AnomalyRecord) => {
    const isInterception =
      (item.reportNature ?? 'signalement') === 'interception' &&
      item.status !== 'treated';
    if (isInterception) {
      onOpenAnomaly(item.id);
    } else if (item.status !== 'treated') {
      onTreatAnomaly(item.id);
    } else {
      onOpenAnomaly(item.id);
    }
  };

  const filterChips: {
    id: MapFilterMode;
    label: string;
    count: number;
    activeClass: string;
    icon?: typeof X;
  }[] = [
    {
      id: 'todo',
      icon: X,
      label: isAr ? 'للمعالجة' : 'À faire',
      count: counts.todo,
      activeClass: 'scooter-chip-active shadow-xs',
    },
    ...(canQualify
      ? [
          {
            id: 'interception' as const,
            icon: X,
            label: isAr ? 'مرصود' : 'Captés',
            count: counts.interceptions,
            activeClass: 'border-amber bg-amber text-white',
          },
        ]
      : []),
    {
      id: 'signalement',
      icon: X,
      label: isAr ? 'مبلّغ' : 'Signalés',
      count: counts.signalements,
      activeClass: 'border-ruby bg-ruby text-white',
    },
    {
      id: 'treated',
      icon: Check,
      label: isAr ? 'معالج' : 'Traités',
      count: counts.treated,
      activeClass: 'border-emerald bg-emerald text-white',
    },
    {
      id: 'all',
      label: isAr ? 'الكل' : 'Tout',
      count: counts.total,
      activeClass: 'border-ink bg-ink text-surface',
    },
  ];

  const liveGpsActive = gpsStatus === 'granted' && Boolean(userGps);

  // Optimized nearest-neighbor route across open spots (up to 10 stops)
  const tourPlan = useMemo(() => {
    if (!tourActive) return null;
    const openSpots = spots.filter((s) =>
      s.items.some((i) => i.status !== 'treated')
    );
    if (openSpots.length === 0) return null;

    const remaining = [...openSpots];
    const ordered: MapSpot[] = [];
    let currentPos: { lat: number; lng: number } =
      userGps ?? { lat: remaining[0].lat, lng: remaining[0].lng };
    let totalMeters = 0;

    while (remaining.length > 0 && ordered.length < 10) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineMeters(currentPos, {
          lat: remaining[i].lat,
          lng: remaining[i].lng,
        });
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const next = remaining.splice(bestIdx, 1)[0];
      totalMeters += bestDist;
      ordered.push(next);
      currentPos = { lat: next.lat, lng: next.lng };
    }

    const points: { lat: number; lng: number }[] = [
      ...(userGps ? [userGps] : []),
      ...ordered.map((s) => ({ lat: s.lat, lng: s.lng })),
    ];

    const last = ordered[ordered.length - 1];
    const googleMapsUrl = buildDirectionsUrl({
      destination: { lat: last.lat, lng: last.lng },
      origin: userGps,
      waypoints: ordered.slice(0, -1).map((s) => ({ lat: s.lat, lng: s.lng })),
    });

    return {
      ordered,
      points,
      totalMeters,
      googleMapsUrl,
    };
  }, [tourActive, spots, userGps]);

  useEffect(() => {
    if (tourActive && tourPlan && tourPlan.points.length >= 2) {
      mapRef.current?.fitBounds(tourPlan.points);
    }
  }, [tourActive, tourPlan]);

  return (
    <div className="scooter-panel-in relative h-[calc(100dvh-154px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[420px] w-full overflow-hidden rounded-[24px] border border-line bg-canvas-soft shadow-[var(--scooter-card-shadow)] sm:h-[calc(100dvh-172px)] lg:h-[660px]">
      {/* Full-Canvas Interactive Leaflet Map */}
      <OsMap
        ref={mapRef}
        center={userGps ? [userGps.lat, userGps.lng] : ALGIERS_CENTER}
        zoom={userGps ? 14 : 12}
        tileLayer={tileLayer}
        zoomControl={false}
        markers={markers}
        routePoints={tourPlan?.points ?? []}
        allowFullscreen
        selectedMarkerId={
          selectedSpotKey ? `spot:${selectedSpotKey}` : undefined
        }
        accuracyCircle={
          userGps && gpsAccuracyMeters
            ? {
                lat: userGps.lat,
                lng: userGps.lng,
                radiusMeters: gpsAccuracyMeters,
              }
            : null
        }
        pickEnabled={pickMode !== 'none'}
        onPick={(lat, lng) => void handleMapPick(lat, lng)}
        onMarkerClick={(marker) => {
          if (marker.id.startsWith('spot:')) {
            const key = marker.id.slice(5);
            const found = spots.find((s) => s.key === key);
            if (found) focusSpot(found);
          } else if (marker.id === 'scooter-self' && userGps) {
            mapRef.current?.panTo(userGps.lat, userGps.lng, 16);
          }
        }}
        className="h-full w-full"
      />

      {/* Top Compact Floating Overlay (Filters + Search/Commune) */}
      <div className="pointer-events-none absolute inset-x-2.5 top-2.5 z-10 flex flex-col gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {filterChips.map((chip) => {
            const active = filterMode === chip.id;
            const ChipIcon = chip.icon;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setFilterMode(chip.id);
                  setSelectedSpotKey(null);
                }}
                className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-3.5 text-xs font-extrabold shadow-[0_3px_10px_rgba(8,32,63,0.12)] backdrop-blur-md transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                  active
                    ? chip.activeClass
                    : 'border-line/90 bg-surface/95 text-ink hover:bg-surface'
                }`}
              >
                {ChipIcon && (
                  <ChipIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
                )}
                <span>{chip.label}</span>
                <span
                  className={`tabular-nums text-[11px] ${
                    active ? 'opacity-90' : 'text-muted'
                  }`}
                >
                  {chip.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Second compact utility row: rounded pills */}
        <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <button
            type="button"
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((v) => !v)}
            aria-label={isAr ? 'بحث' : 'Chercher'}
            className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold shadow-[0_3px_10px_rgba(8,32,63,0.12)] backdrop-blur-md transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
              searchOpen || searchQuery.trim()
                ? 'scooter-chip-active'
                : 'border-line/90 bg-surface/95 text-ink hover:bg-surface'
            }`}
          >
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="max-w-[120px] truncate">
              {searchQuery.trim()
                ? searchQuery.trim()
                : isAr
                  ? 'بحث'
                  : 'Chercher'}
            </span>
          </button>

          {availableCommunes.length > 1 && (
            <select
              aria-label={isAr ? 'البلدية' : 'Commune'}
              value={communeFilter}
              onChange={(e) => {
                setCommuneFilter(e.target.value);
                setSelectedSpotKey(null);
              }}
              className="min-h-10 max-w-[170px] shrink-0 rounded-full border border-line/90 bg-surface/95 px-3 text-xs font-bold text-ink shadow-[0_3px_10px_rgba(8,32,63,0.12)] backdrop-blur-md focus:border-primary focus:outline-none"
            >
              <option value="all">
                {isAr
                  ? `كل البلديات (${availableCommunes.length})`
                  : `Mes communes (${availableCommunes.length})`}
              </option>
              {availableCommunes.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}

          {ungeolocatedItems.length > 0 && (
            <button
              type="button"
              aria-pressed={showNoGpsDrawer}
              onClick={() => {
                setSelectedSpotKey(null);
                setShowCreateMenu(false);
                setShowNoGpsDrawer((v) => !v);
              }}
              className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-3.5 text-xs font-extrabold shadow-[0_3px_10px_rgba(8,32,63,0.12)] backdrop-blur-md transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                showNoGpsDrawer
                  ? 'border-amber bg-amber text-white'
                  : 'border-amber/40 bg-surface/95 text-amber hover:bg-surface'
              }`}
            >
              <MapPin className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isAr
                  ? `بدون GPS (${ungeolocatedItems.length})`
                  : `Sans GPS (${ungeolocatedItems.length})`}
              </span>
            </button>
          )}

          {counts.todo > 0 && (
            <button
              type="button"
              aria-pressed={tourActive}
              onClick={() => setTourActive((v) => !v)}
              className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full border px-3.5 text-xs font-extrabold shadow-[0_3px_10px_rgba(8,32,63,0.12)] backdrop-blur-md transition-[colors,transform] duration-150 active:scale-[0.97] motion-reduce:transition-none cursor-pointer ${
                tourActive
                  ? 'border-emerald bg-emerald text-white'
                  : 'border-line/90 bg-surface/95 text-ink hover:bg-surface'
              }`}
            >
              <Route className="h-3.5 w-3.5 shrink-0" />
              <span>{isAr ? 'مسار الجولة' : 'Tournée GPS'}</span>
            </button>
          )}
        </div>

        {tourActive && tourPlan && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald/40 bg-surface/96 px-3 py-2 text-xs shadow-3 backdrop-blur-md">
            <div className="font-mono-tabular font-bold text-ink">
              <span className="text-emerald">
                {tourPlan.ordered.length} arrêt{tourPlan.ordered.length > 1 ? 's' : ''}
              </span>{' '}
              · {formatDistance(tourPlan.totalMeters)} estimés
            </div>
            <div className="flex items-center gap-1.5">
              <a
                href={tourPlan.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-emerald px-3 text-xs font-bold text-white transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] motion-reduce:transition-none"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Lancer Google Maps</span>
              </a>
              <button
                type="button"
                onClick={() => setTourActive(false)}
                aria-label="Fermer la tournée"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Collapsible Search Input + Street Autocomplete */}
        {searchOpen && (
          <div className="pointer-events-auto relative max-w-md rounded-2xl border border-line bg-surface/96 p-2 shadow-3 backdrop-blur-md">
            <div className="flex items-center gap-1.5">
              <Search className="ms-2 h-4 w-4 shrink-0 text-muted" />
              <input
                type="search"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isAr
                    ? 'ابحث عن شارع، بلدية أو مرجع…'
                    : 'Rue, commune, quartier ou référence…'
                }
                className="min-h-10 flex-1 bg-transparent px-1 text-sm text-ink placeholder:text-muted/70 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchedPin(null);
                    setOsmSuggestions([]);
                  }}
                  aria-label="Effacer"
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {osmSuggestions.length > 0 && (
              <ul className="mt-1.5 divide-y divide-line border-t border-line pt-1">
                {osmSuggestions.map((place) => (
                  <li key={place.placeId}>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchedPin({
                          lat: place.lat,
                          lng: place.lng,
                          label: place.shortName,
                        });
                        setSearchOpen(false);
                        mapRef.current?.panTo(place.lat, place.lng, 16);
                      }}
                      className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2.5 py-2 text-start text-xs hover:bg-canvas-soft cursor-pointer"
                    >
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <div className="min-w-0">
                        <div className="truncate font-bold text-ink">
                          {place.shortName}
                        </div>
                        <div className="truncate text-[11px] text-muted">
                          {place.displayName}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Active Pick-Mode Banner */}
        {pickMode !== 'none' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber bg-surface/96 px-3.5 py-2.5 shadow-3 backdrop-blur-md">
            <div className="flex items-center gap-2 text-xs font-extrabold text-ink">
              <Crosshair className="h-4 w-4 shrink-0 text-amber" />
              <span>
                {pickMode === 'create'
                  ? isAr
                    ? 'المس النقطة على الخريطة لوضع التبليغ'
                    : 'Touchez l’endroit exact sur la carte'
                  : isAr
                    ? `المس الخريطة لتحديث موقع ${repositionTarget?.reference ?? ''}`
                    : `Touchez la carte pour placer ${repositionTarget?.reference ?? ''}`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              {pickMode === 'reposition' && repositionTarget && (
                <button
                  type="button"
                  onClick={() => {
                    const tTarget = repositionTarget;
                    setPickMode('none');
                    setRepositionTarget(null);
                    void handleAssignCurrentGpsToTarget(tTarget);
                  }}
                  className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-emerald px-3 text-xs font-bold text-white cursor-pointer"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>{isAr ? 'موقعي' : 'Mon GPS'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPickMode('none');
                  setRepositionTarget(null);
                }}
                className="inline-flex min-h-10 items-center rounded-xl border border-line bg-canvas-soft px-3 text-xs font-bold text-ink cursor-pointer"
              >
                {t('cancel')}
              </button>
            </div>
          </div>
        )}

        {/* Status Toast Notice */}
        {toastMsg && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex items-center justify-between gap-2 self-start rounded-xl border border-emerald/35 bg-surface/95 ps-3 pe-1 py-1 text-xs font-bold text-emerald shadow-2 backdrop-blur-md"
          >
            <span>{toastMsg}</span>
            <button
              type="button"
              onClick={() => setToastMsg(null)}
              aria-label={t('close')}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-emerald/10 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Right-Edge One-Handed Thumb Action Rail (matches mobile mockup) */}
      <div
        className={`pointer-events-auto absolute end-3 z-[15] flex flex-col items-end gap-2.5 transition-[bottom,top] duration-150 motion-reduce:transition-none ${
          selectedSpot || showNoGpsDrawer
            ? 'hidden sm:flex sm:top-28'
            : carouselCollapsed
              ? 'bottom-[74px]'
              : 'bottom-48 sm:bottom-52'
        }`}
      >
        {/* Green Navigation Circle (Center on Scooter GPS) */}
        <button
          type="button"
          onClick={() => void handleCenterOnMe()}
          disabled={gpsBusy}
          title={isAr ? 'موقعي الحالي' : 'Ma position GPS'}
          aria-label={isAr ? 'موقعي الحالي' : 'Ma position GPS'}
          className={`inline-flex h-12 w-12 items-center justify-center rounded-full shadow-[0_6px_16px_rgba(8,32,63,0.22)] transition-[colors,transform] duration-150 active:scale-95 motion-reduce:transition-none cursor-pointer ${
            liveGpsActive
              ? 'bg-[#0c6e4d] text-white dark:bg-[#10b981]'
              : 'bg-[#0c6e4d] text-white hover:brightness-110 dark:bg-[#059669]'
          }`}
        >
          {gpsBusy ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Navigation className="h-5 w-5" />
          )}
        </button>

        {/* Crosshair / Fit All Circle */}
        <button
          type="button"
          onClick={handleFitAll}
          title={isAr ? 'عرض كل النقاط' : 'Voir tout mon secteur'}
          aria-label={isAr ? 'عرض كل النقاط' : 'Voir tout mon secteur'}
          className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-line/90 bg-surface/96 text-ink shadow-[0_6px_16px_rgba(8,32,63,0.16)] backdrop-blur-md transition-[colors,transform] duration-150 hover:bg-surface active:scale-95 motion-reduce:transition-none cursor-pointer"
        >
          <LocateFixed className="h-5 w-5" />
        </button>

        {/* Desktop quick zoom controls (mobile uses natural pinch-to-zoom) */}
        <div className="hidden sm:flex flex-col overflow-hidden rounded-full border border-line/90 bg-surface/96 shadow-2 backdrop-blur-md">
          <button
            type="button"
            onClick={() => mapRef.current?.getMap()?.zoomIn()}
            aria-label="Zoom +"
            className="inline-flex h-10 w-11 items-center justify-center border-b border-line text-ink hover:bg-canvas-soft cursor-pointer"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.getMap()?.zoomOut()}
            aria-label="Zoom -"
            className="inline-flex h-10 w-11 items-center justify-center text-ink hover:bg-canvas-soft cursor-pointer"
          >
            <Minus className="h-4 w-4" />
          </button>
        </div>

        {/* Terracotta Signaler Pill FAB & Quick 2-option Menu */}
        {canCreate && (
          <div className="relative flex flex-col items-end gap-2">
            {showCreateMenu && (
              <div className="flex max-w-[calc(100vw-2rem)] flex-col gap-1.5 rounded-2xl border border-line bg-surface/98 p-2 shadow-4 backdrop-blur-md">
                <button
                  type="button"
                  disabled={createGpsWorking}
                  onClick={() => void handleStartCreateAtCurrentGps()}
                  className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl bg-emerald px-3.5 text-xs font-extrabold text-white transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 motion-reduce:transition-none cursor-pointer"
                >
                  {createGpsWorking ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Navigation className="h-4 w-4" />
                  )}
                  <span>
                    {isAr ? 'تبليغ في موقعي الحالي' : 'Signaler à ma position GPS'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateMenu(false);
                    setSelectedSpotKey(null);
                    setShowNoGpsDrawer(false);
                    setPickMode('create');
                  }}
                  className="inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-xl border border-line bg-canvas-soft px-3.5 text-xs font-extrabold text-ink transition-[colors,transform] duration-150 hover:bg-surface active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                >
                  <Crosshair className="h-4 w-4 text-primary" />
                  <span>
                    {isAr ? 'اختيار نقطة على الخريطة' : 'Toucher la carte pour placer'}
                  </span>
                </button>
              </div>
            )}

            <button
              type="button"
              aria-expanded={showCreateMenu}
              onClick={() => setShowCreateMenu((v) => !v)}
              aria-label={isAr ? 'تبليغ جديد من الخريطة' : 'Signaler sur carte'}
              className="scooter-fab inline-flex h-12 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-extrabold cursor-pointer"
            >
              {showCreateMenu ? (
                <X className="h-4 w-4" />
              ) : (
                <MapPin className="h-4 w-4" strokeWidth={2.2} />
              )}
              <span>{isAr ? 'تبليغ' : 'Signaler'}</span>
            </button>
          </div>
        )}
      </div>

      {/* Un-geolocated Points Quick Pinning Drawer */}
      {showNoGpsDrawer && (
        <div
          role="region"
          aria-label={isAr ? 'نقاط بدون GPS' : 'Points sans GPS'}
          className="absolute inset-x-0 bottom-0 z-[25] flex max-h-[68%] flex-col rounded-t-3xl border-t border-line bg-surface/98 pb-[env(safe-area-inset-bottom)] shadow-4 backdrop-blur-md"
        >
          <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div>
              <h3 className="font-display text-sm font-extrabold text-ink">
                {isAr
                  ? `نقاط بدون GPS (${ungeolocatedItems.length})`
                  : `Points sans GPS (${ungeolocatedItems.length})`}
              </h3>
              <p className="text-[11px] text-muted">
                {isAr
                  ? 'ثبّت موقعها بضغطة واحدة أو افتحها مباشرة.'
                  : 'Localisez-les en 1 appui avec votre GPS ou sur la carte.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNoGpsDrawer(false)}
              aria-label={t('close')}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
            {ungeolocatedItems.map((item) => {
              const isBusy = busyId === item.id;
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-line bg-canvas-soft p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-tabular font-extrabold text-amber">
                      {item.reference}
                    </span>
                    <span className="text-[11px] font-semibold text-muted">
                      {item.commune}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-sm font-extrabold text-ink">
                    {item.domaineAr || item.location}
                  </div>
                  <div className="truncate text-xs text-muted">
                    {item.location}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {canEditLocation && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleAssignCurrentGpsToTarget(item)}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald px-3 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Navigation className="h-3.5 w-3.5" />
                          )}
                          <span>{isAr ? 'موقعي هنا' : 'Mon GPS ici'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setShowNoGpsDrawer(false);
                            setRepositionTarget(item);
                            setPickMode('reposition');
                          }}
                          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-extrabold text-ink hover:bg-canvas-soft cursor-pointer"
                        >
                          <Crosshair className="h-3.5 w-3.5 text-primary" />
                          <span>{isAr ? 'على الخريطة' : 'Sur carte'}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenAnomaly(item.id)}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-xs font-bold text-primary hover:bg-canvas-soft cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      <span>{isAr ? 'فتح' : 'Ouvrir'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Selected Spot Action Bottom Sheet */}
      {selectedSpot && activeSpotAnomaly && !showNoGpsDrawer && (
        <div
          role="region"
          aria-label={activeSpotAnomaly.reference}
          className="absolute inset-x-0 bottom-0 z-20 max-h-[66%] overflow-y-auto rounded-t-3xl border-t border-line bg-surface/98 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-4 backdrop-blur-md"
        >
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-line" />

          {/* Multi-anomaly cluster selector */}
          {selectedSpot.items.length > 1 && (
            <div className="mb-2.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {selectedSpot.items.map((spotItem, idx) => (
                <button
                  key={spotItem.id}
                  type="button"
                  aria-pressed={idx === selectedSpotIndex}
                  onClick={() => setSelectedSpotIndex(idx)}
                  className={`min-h-10 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-extrabold cursor-pointer ${
                    idx === selectedSpotIndex
                      ? 'scooter-chip-active'
                      : 'border-line bg-canvas-soft text-ink'
                  }`}
                >
                  #{idx + 1} · {spotItem.reference}
                </button>
              ))}
            </div>
          )}

          {(() => {
            const item = activeSpotAnomaly;
            const isInterception =
              (item.reportNature ?? 'signalement') === 'interception' &&
              item.status !== 'treated';
            const beforeThumb = item.photosAvant?.[0]?.url || item.photoBefore;
            const afterThumb = item.photosApres?.[0]?.url || item.photoAfter;
            const previewUrl = afterThumb || beforeThumb;
            const isBusy = busyId === item.id;

            return (
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  {previewUrl ? (
                    <AuthImg
                      src={previewUrl}
                      alt={item.reference}
                      fallbackIconClassName="h-5 w-5 opacity-60"
                      className="h-16 w-16 shrink-0 rounded-2xl bg-canvas-soft object-cover"
                    />
                  ) : (
                    <div
                      className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-dashed ${
                        isInterception
                          ? 'border-amber/50 bg-amber/10 text-amber'
                          : 'border-line bg-canvas-soft text-muted'
                      }`}
                    >
                      <Camera className="h-6 w-6" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-extrabold ${
                          item.status === 'treated'
                            ? 'text-emerald'
                            : isInterception
                              ? 'text-amber'
                              : 'text-ruby'
                        }`}
                      >
                        {item.status === 'treated'
                          ? isAr
                            ? 'نقطة معالجة ✓'
                            : 'Traité ✓'
                          : isInterception
                            ? isAr
                              ? 'مرصود من الشبكات'
                              : 'Capté réseaux'
                            : isAr
                              ? 'مبلّغ (غير معالج)'
                              : 'Signalé (non traité)'}
                      </span>
                      <span className="font-mono-tabular text-xs font-extrabold text-primary">
                        {selectedSpot.distanceMeters !== undefined
                          ? formatDistance(selectedSpot.distanceMeters)
                          : item.reference}
                      </span>
                    </div>

                    <h3 className="mt-0.5 truncate font-display text-base font-extrabold text-ink">
                      {item.domaineAr
                        ? `${item.domaineAr}${item.subTypeAr ? ` · ${item.subTypeAr}` : ''}`
                        : item.location}
                    </h3>
                    <p className="truncate text-xs font-semibold text-muted">
                      {item.commune} · {item.location}
                    </p>
                    <p className="mt-0.5 truncate text-[11px] text-muted">
                      {item.reference} · {item.epic}
                      {item.status !== 'treated' && item.priority === 'critique'
                        ? isAr
                          ? ' · مستعجل'
                          : ' · Critique'
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedSpotKey(null)}
                    aria-label={t('close')}
                    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                {/* Big 1-Tap Field Action Row */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <a
                    href={buildDirectionsUrl({
                      destination: { lat: selectedSpot.lat, lng: selectedSpot.lng },
                      origin: userGps,
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-12 whitespace-nowrap items-center justify-center gap-2 rounded-xl border border-line bg-canvas-soft px-4 text-sm font-extrabold text-ink transition-[colors,transform] duration-150 hover:bg-surface active:scale-[0.98] motion-reduce:transition-none"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0 text-primary" />
                    <span>{isAr ? 'الذهاب للموقع' : 'Y aller (GPS)'}</span>
                  </a>

                  {item.status === 'treated' ? (
                    <button
                      type="button"
                      onClick={() => onOpenAnomaly(item.id)}
                      className="inline-flex min-h-12 whitespace-nowrap items-center justify-center gap-2 rounded-xl border border-emerald/35 bg-emerald/12 px-4 text-sm font-extrabold text-emerald transition-[colors,transform] duration-150 hover:bg-emerald/18 active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                    >
                      <Camera className="h-4 w-4 shrink-0" />
                      <span>{isAr ? 'عرض الصور' : 'Voir Avant / Après'}</span>
                    </button>
                  ) : isInterception ? (
                    <button
                      type="button"
                      disabled={!canQualify}
                      onClick={() => onOpenAnomaly(item.id)}
                      className="inline-flex min-h-12 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-amber px-4 text-sm font-extrabold text-white shadow-sm transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none cursor-pointer"
                    >
                      <Camera className="h-4 w-4 shrink-0" />
                      <span>
                        {isAr ? '1. صورة قبل + GPS' : '1. Photo avant + GPS'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => runPrimaryAction(item)}
                      className="inline-flex min-h-12 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-sm font-extrabold text-white shadow-sm transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0" />
                      <span>
                        {isAr ? '2. إنهاء (صورة بعد)' : '2. Clôturer (Photo APRÈS)'}
                      </span>
                    </button>
                  )}
                </div>

                {/* Optional quick adjust GPS & social link */}
                {(item.sourceUrl ||
                  (canEditLocation && item.status !== 'treated')) && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-line pt-2.5">
                    {canEditLocation && item.status !== 'treated' && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleAssignCurrentGpsToTarget(item)
                          }
                          className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-bold text-ink hover:bg-surface disabled:opacity-50 cursor-pointer"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Navigation className="h-3.5 w-3.5 text-emerald" />
                          )}
                          <span>
                            {isAr ? 'ضبط بموقعي الحالي' : 'Caler sur mon GPS'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRepositionTarget(item);
                            setSelectedSpotKey(null);
                            setPickMode('reposition');
                          }}
                          className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-bold text-ink hover:bg-surface cursor-pointer"
                        >
                          <Crosshair className="h-3.5 w-3.5 text-primary" />
                          <span>
                            {isAr ? 'نقل على الخريطة' : 'Déplacer le point'}
                          </span>
                        </button>
                      </>
                    )}
                    {item.sourceUrl && isSafeExternalUrl(item.sourceUrl) && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-bold text-primary hover:bg-surface"
                      >
                        <Share2 className="h-3.5 w-3.5" />
                        <span>{isAr ? 'المنشور' : 'Voir le post'}</span>
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* Bottom Swipeable Nearest Mission Carousel + Deep Navy Camera Shortcut */}
      {!selectedSpot && !showNoGpsDrawer && pickMode === 'none' && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 flex flex-col items-stretch gap-2">
          <div className="flex items-end justify-between gap-2">
            <button
              type="button"
              aria-expanded={!carouselCollapsed}
              onClick={() => setCarouselCollapsed((v) => !v)}
              className="pointer-events-auto inline-flex min-h-11 whitespace-nowrap items-center gap-2 rounded-full border border-line/90 bg-surface/96 px-4 text-xs font-extrabold text-ink shadow-[0_6px_18px_rgba(8,32,63,0.16)] backdrop-blur-md cursor-pointer"
            >
              {carouselCollapsed ? (
                <ChevronUp className="h-4 w-4 text-muted" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted" />
              )}
              <span>
                {spots.length === 0
                  ? isAr
                    ? 'لا توجد نقاط مموضعة'
                    : 'Aucun point géolocalisé'
                  : isAr
                    ? `${spots.length} نقاط على الخريطة`
                    : `${spots.length} point${spots.length > 1 ? 's' : ''} sur la carte`}
              </span>
            </button>

            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  if (onQuickCapture) {
                    onQuickCapture();
                  } else {
                    onOpenNewWithLocation({});
                  }
                }}
                aria-label={isAr ? 'التقاط صورة جديدة' : 'Capturer'}
                title={isAr ? 'التقاط صورة جديدة' : 'Capturer'}
                className="scooter-cta-navy pointer-events-auto inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl shadow-[0_8px_20px_rgba(8,32,63,0.32)] cursor-pointer"
              >
                <Camera className="h-5 w-5" strokeWidth={2} />
              </button>
            )}
          </div>

          {!carouselCollapsed && spots.length > 0 && (
            <div className="pointer-events-auto flex w-full snap-x snap-mandatory gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
              {spots.slice(0, 20).map((spot) => {
                const lead = spot.items[0];
                const isInterception =
                  (lead.reportNature ?? 'signalement') === 'interception' &&
                  lead.status !== 'treated';
                const statusLabel =
                  lead.status === 'treated'
                    ? isAr
                      ? 'معالج ✓'
                      : 'Traité ✓'
                    : isInterception
                      ? isAr
                        ? 'مرصود'
                        : 'Capté réseaux'
                      : isAr
                        ? 'مبلّغ'
                        : 'Signalé';
                const statusColor =
                  lead.status === 'treated'
                    ? 'text-emerald'
                    : isInterception
                      ? 'text-amber'
                      : 'text-ruby';

                return (
                  <div
                    key={spot.key}
                    className="w-[min(276px,calc(100vw-2.25rem))] shrink-0 snap-start rounded-2xl border border-line bg-surface/96 p-3 shadow-3 backdrop-blur-md"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className={`font-extrabold ${statusColor}`}>
                        {statusLabel}
                        {spot.items.length > 1 ? ` (×${spot.items.length})` : ''}
                      </span>
                      <span className="font-mono-tabular font-extrabold text-primary">
                        {spot.distanceMeters !== undefined
                          ? formatDistance(spot.distanceMeters)
                          : lead.reference}
                      </span>
                    </div>

                    <div className="mt-1 truncate text-sm font-extrabold text-ink">
                      {lead.domaineAr || lead.location}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {lead.commune} · {lead.location}
                    </div>

                    <div className="mt-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => focusSpot(spot)}
                        className="inline-flex min-h-11 flex-1 whitespace-nowrap items-center justify-center gap-1 rounded-xl border border-line bg-canvas-soft px-2.5 text-xs font-extrabold text-ink transition-[colors,transform] duration-150 hover:bg-surface active:scale-[0.98] motion-reduce:transition-none cursor-pointer"
                      >
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                        <span>{isAr ? 'عرض' : 'Voir'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => runPrimaryAction(lead)}
                        className={`inline-flex min-h-11 flex-1 whitespace-nowrap items-center justify-center gap-1 rounded-xl px-2.5 text-xs font-extrabold transition-[filter,transform] duration-150 hover:brightness-105 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                          lead.status === 'treated'
                            ? 'scooter-cta-navy'
                            : isInterception
                              ? 'bg-amber text-white'
                              : 'bg-emerald text-white'
                        }`}
                      >
                        <Camera className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {lead.status === 'treated'
                            ? isAr
                              ? 'الملف'
                              : 'Dossier'
                            : isInterception
                              ? isAr
                                ? 'التقاط'
                                : 'Capturer'
                              : isAr
                                ? 'إنهاء'
                                : 'Clôturer'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
