import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  ExternalLink,
  Flame,
  Layers,
  LocateFixed,
  MapPin,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ANOMALY_TYPES,
  CIRCONSCRIPTIONS,
  getEpicDisplayCode,
} from '../data/anomaliesData';
import { AnomalyRecord, AnomalyStatus, CirconscriptionId } from '../types/anomaly';
import { useI18n } from '../i18n';
import {
  formatTreatmentDateTime,
  formatTreatmentRole,
} from '../utils/treatmentFormat';
import { buildDirectionsUrl } from '../utils/platform';
import {
  ALGIERS_BOUNDS,
  ALGIERS_CENTER,
  CachedOsmPoint,
  formatOsmStreet,
  getActiveAlgiersBounds,
  isInAlgiers,
  loadOsmCache,
  matchAlgiersAdminFromText,
  OsmSearchResult,
  reverseGeocodeOsm,
  saveOsmCacheEntry,
  searchOsmPlaces,
} from '../utils/osm';
import { AnomalyModalPrefill } from './NewAnomalyModal';
import {
  OsMap,
  OsMapHandle,
  OsMapHeatCircle,
  OsMapMarker,
  OsmTileLayer,
} from './OsMap';
import { AuthImg } from './ui';

import {
  getInterceptionVisualState,
  INTERCEPTION_STATE_META,
  INTERCEPTION_STATE_ORDER,
  type InterceptionStateKey,
} from './interception/stateStyles';

interface MarkerClusterSpot {
  key: string;
  position: { lat: number; lng: number };
  items: AnomalyRecord[];
  hasUntreated: boolean;
  pinColor: 'red' | 'amber' | 'blue' | 'emerald' | 'teal';
  label: string;
}

interface SatellitePointsNoirsViewProps {
  weekLabel: string;
  anomalies: AnomalyRecord[];
  focusedAnomalyId?: string | null;
  onClearFocusedAnomaly?: () => void;
  extraMarkers?: OsMapMarker[];
  routePoints?: { lat: number; lng: number }[];
  focusedPoint?: { lat: number; lng: number; zoom?: number; seq: number } | null;
  embedded?: boolean;
  readOnly?: boolean;
  fourStateMode?: boolean;
  darkMode?: boolean;
  isAr?: boolean;
  onInspectAnomaly?: (anomaly: AnomalyRecord) => void;
  onToggleStatus: (id: string) => void;
  onAssignCoordinates: (
    id: string,
    coords: { lat: number; lng: number },
    placeId?: string
  ) => void;
  onOpenNewWithLocation: (prefill: AnomalyModalPrefill) => void;
}

const MAX_BOUNDS = L.latLngBounds(
  [ALGIERS_BOUNDS.south, ALGIERS_BOUNDS.west],
  [ALGIERS_BOUNDS.north, ALGIERS_BOUNDS.east]
);

function spotKey(lat: number, lng: number): string {
  return `${lat.toFixed(5)},${lng.toFixed(5)}`;
}

export const SatellitePointsNoirsView: React.FC<SatellitePointsNoirsViewProps> = ({
  weekLabel,
  anomalies,
  focusedAnomalyId,
  onClearFocusedAnomaly,
  extraMarkers = [],
  routePoints,
  focusedPoint = null,
  embedded = false,
  readOnly = false,
  fourStateMode = false,
  darkMode = false,
  isAr = false,
  onInspectAnomaly,
  onToggleStatus,
  onAssignCoordinates,
  onOpenNewWithLocation,
}) => {
  const { lang, t } = useI18n();
  const mapRef = useRef<OsMapHandle | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const [tileLayer, setTileLayer] = useState<OsmTileLayer>('hybrid');
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [socialOnly, setSocialOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | AnomalyStatus>('untreated');
  const [fourStateFilter, setFourStateFilter] = useState<'all' | InterceptionStateKey>('all');
  const [circFilter, setCircFilter] = useState<'all' | CirconscriptionId>('all');
  const [geoCache, setGeoCache] = useState<Record<string, CachedOsmPoint>>(() =>
    loadOsmCache()
  );
  const [selectedSpotKey, setSelectedSpotKey] = useState<string | null>(null);
  const [selectedSpotIndex, setSelectedSpotIndex] = useState(0);
  const [pickMode, setPickMode] = useState<'none' | 'create' | 'reposition'>('none');
  const [repositionTargetId, setRepositionTargetId] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState<string | null>(null);
  const [perimeterNotice, setPerimeterNotice] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<OsmSearchResult[]>([]);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchedPlace, setSearchedPlace] = useState<{
    name: string;
    address: string;
    position: { lat: number; lng: number };
    placeId?: string;
    circonscription?: CirconscriptionId;
    commune?: string;
  } | null>(null);

  const showPerimeterBlocked = useCallback((message: string) => {
    setPerimeterNotice(message);
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setPerimeterNotice(null);
      noticeTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const circById = useMemo(() => {
    const rec: Record<string, string> = {};
    for (const c of CIRCONSCRIPTIONS) rec[c.id] = c.label;
    return rec;
  }, []);

  const typeById = useMemo(() => {
    const rec: Record<string, { labelFr: string; labelAr: string }> = {};
    for (const t of ANOMALY_TYPES) rec[t.id] = { labelFr: t.labelFr, labelAr: t.labelAr };
    return rec;
  }, []);

  const totalCommunesCount = useMemo(
    () => CIRCONSCRIPTIONS.reduce((sum, c) => sum + c.communes.length, 0),
    []
  );

  // Nominatim autocomplete, bounded to the Wilaya d'Alger.
  useEffect(() => {
    const query = searchInput.trim();
    if (query.length < 2) {
      setSuggestions([]);
      setSearchError(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchOsmPlaces(query, controller.signal)
        .then((results) => {
          setSuggestions(results);
          setSearchError(results.length === 0 ? 'Aucun résultat dans la Wilaya d’Alger.' : null);
        })
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setSuggestions([]);
          setSearchError('Recherche OpenStreetMap indisponible.');
        });
    }, 380);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchInput]);

  const rememberPoint = useCallback((key: string, point: CachedOsmPoint) => {
    setGeoCache((prev) => {
      const next = { ...prev, [key]: point };
      saveOsmCacheEntry(key, point);
      return next;
    });
  }, []);

  const resolveLocationQuery = useCallback(
    async (key: string, text: string): Promise<CachedOsmPoint | null> => {
      const cached = geoCache[key];
      if (cached && isInAlgiers(cached)) return cached;
      try {
        const results = await searchOsmPlaces(text);
        const first = results[0];
        if (!first) return null;
        const point: CachedOsmPoint = {
          lat: first.lat,
          lng: first.lng,
          formattedAddress: first.displayName,
          placeId: first.placeId,
          cachedAt: Date.now(),
        };
        rememberPoint(key, point);
        return point;
      } catch {
        return null;
      }
    },
    [geoCache, rememberPoint]
  );

  const filteredAnomalies = useMemo(() => {
    return anomalies.filter((item) => {
      if (fourStateMode) {
        if (fourStateFilter !== 'all' && getInterceptionVisualState(item) !== fourStateFilter) {
          return false;
        }
      } else {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      }
      if (circFilter !== 'all' && item.circonscription !== circFilter) return false;
      if (urgentOnly && item.priority !== 'critique') return false;
      if (socialOnly && item.origin !== 'reseaux_sociaux') return false;
      return true;
    });
  }, [anomalies, fourStateMode, fourStateFilter, statusFilter, circFilter, urgentOnly, socialOnly]);

  const getResolvedPoint = useCallback(
    (item: AnomalyRecord): { lat: number; lng: number } | null => {
      if (item.coordinates && isInAlgiers(item.coordinates)) return item.coordinates;
      // Never invent or guess coordinates from cache in read-only 4-state mode
      if (readOnly && fourStateMode) return null;
      const cached = geoCache[`loc:${item.location}`];
      if (cached && isInAlgiers(cached)) return { lat: cached.lat, lng: cached.lng };
      return null;
    },
    [geoCache, readOnly, fourStateMode]
  );

  const markerSpots = useMemo<MarkerClusterSpot[]>(() => {
    const pickPinColor = (item: AnomalyRecord): 'red' | 'amber' | 'blue' | 'emerald' | 'teal' => {
      if (!fourStateMode) return item.status !== 'treated' ? 'red' : 'teal';
      const s = getInterceptionVisualState(item);
      if (s === 'signalement_untreated') return 'red';
      if (s === 'interception') return 'amber';
      if (s === 'in_progress') return 'blue';
      return 'emerald';
    };
    const priorityRank: Record<MarkerClusterSpot['pinColor'], number> = {
      red: 4,
      amber: 3,
      blue: 2,
      emerald: 1,
      teal: 1,
    };

    const grouped: Record<string, MarkerClusterSpot> = {};
    for (const item of filteredAnomalies) {
      const point = getResolvedPoint(item);
      if (!point) continue;
      const key = spotKey(point.lat, point.lng);
      const nextColor = pickPinColor(item);
      if (!grouped[key]) {
        grouped[key] = {
          key,
          position: point,
          items: [item],
          hasUntreated: item.status !== 'treated',
          pinColor: nextColor,
          label: item.location,
        };
      } else {
        grouped[key].items.push(item);
        if (item.status !== 'treated') grouped[key].hasUntreated = true;
        if (priorityRank[nextColor] > priorityRank[grouped[key].pinColor]) {
          grouped[key].pinColor = nextColor;
        }
      }
    }
    return Object.values(grouped);
  }, [filteredAnomalies, getResolvedPoint, fourStateMode]);

  const mapMarkers = useMemo<OsMapMarker[]>(() => {
    const spots: OsMapMarker[] = markerSpots.map((spot) => ({
      id: spot.key,
      lat: spot.position.lat,
      lng: spot.position.lng,
      label: `${spot.label} · ${spot.items.length} signalement(s)`,
      color: fourStateMode ? spot.pinColor : spot.hasUntreated ? 'red' : 'teal',
      badge: spot.items.length > 1 ? String(spot.items.length) : undefined,
    }));
    if (searchedPlace) {
      spots.push({
        id: 'searched-place',
        lat: searchedPlace.position.lat,
        lng: searchedPlace.position.lng,
        label: searchedPlace.name,
        color: 'blue',
      });
    }
    if (extraMarkers.length > 0) {
      spots.push(...extraMarkers);
    }
    return spots;
  }, [markerSpots, searchedPlace, extraMarkers]);

  const geolocatedCount = useMemo(
    () => filteredAnomalies.filter((a) => getResolvedPoint(a) !== null).length,
    [filteredAnomalies, getResolvedPoint]
  );

  const heatCircles = useMemo<OsMapHeatCircle[]>(() => {
    if (!showHeatmap) return [];
    const cells = new Map<
      string,
      { latSum: number; lngSum: number; count: number }
    >();
    for (const spot of markerSpots) {
      const cellKey = `${spot.position.lat.toFixed(3)}:${spot.position.lng.toFixed(3)}`;
      const entry = cells.get(cellKey) ?? { latSum: 0, lngSum: 0, count: 0 };
      entry.latSum += spot.position.lat * spot.items.length;
      entry.lngSum += spot.position.lng * spot.items.length;
      entry.count += spot.items.length;
      cells.set(cellKey, entry);
    }
    return Array.from(cells.values()).map((c) => ({
      lat: c.latSum / c.count,
      lng: c.lngSum / c.count,
      count: c.count,
      radiusMeters: Math.min(480, 140 + c.count * 45),
    }));
  }, [showHeatmap, markerSpots]);

  const selectedSpot = useMemo(
    () => markerSpots.find((s) => s.key === selectedSpotKey) ?? null,
    [markerSpots, selectedSpotKey]
  );

  useEffect(() => {
    setSelectedSpotIndex(0);
  }, [selectedSpotKey]);

  const focusAnomalyOnSatellite = useCallback(
    async (item: AnomalyRecord) => {
      let point = getResolvedPoint(item);
      if (!point && !(readOnly && fourStateMode)) {
        setIsLocating(true);
        setLocationMessage(`Localisation de « ${item.location} »...`);
        const resolved = await resolveLocationQuery(
          `loc:${item.location}`,
          `${item.location}, Wilaya d'Alger, Algérie`
        );
        setIsLocating(false);
        setLocationMessage(null);
        if (resolved) point = { lat: resolved.lat, lng: resolved.lng };
      }
      if (point) {
        mapRef.current?.panTo(point.lat, point.lng, 18);
        setSelectedSpotKey(spotKey(point.lat, point.lng));
      } else if (readOnly && fourStateMode) {
        onInspectAnomaly?.(item);
      } else {
        setLocationMessage(
          `Adresse introuvable sur OpenStreetMap. Utilisez « Ajuster GPS » pour placer ${item.reference} manuellement.`
        );
      }
    },
    [getResolvedPoint, resolveLocationQuery, readOnly, fourStateMode, onInspectAnomaly]
  );

  // Deep link from the registry / drilldown drawer.
  useEffect(() => {
    if (!focusedAnomalyId || !mapRef.current?.getMap()) return;
    const target = anomalies.find((a) => a.id === focusedAnomalyId);
    if (target) {
      if (target.status === 'treated' && statusFilter === 'untreated') {
        setStatusFilter('all');
      }
      void focusAnomalyOnSatellite(target);
      onClearFocusedAnomaly?.();
    }
  }, [focusedAnomalyId, anomalies, statusFilter, focusAnomalyOnSatellite, onClearFocusedAnomaly]);

  useEffect(() => {
    if (!focusedPoint || !mapRef.current?.getMap()) return;
    mapRef.current.panTo(
      focusedPoint.lat,
      focusedPoint.lng,
      focusedPoint.zoom ?? 15
    );
  }, [focusedPoint]);

  const handleSelectSuggestion = (suggestion: OsmSearchResult) => {
    const position = { lat: suggestion.lat, lng: suggestion.lng };
    const matched = matchAlgiersAdminFromText(suggestion.displayName);
    setSearchedPlace({
      name: suggestion.shortName,
      address: suggestion.displayName,
      position,
      placeId: suggestion.placeId,
      circonscription: matched.circonscription,
      commune: matched.commune,
    });
    setSuggestions([]);
    setSearchInput('');
    mapRef.current?.panTo(position.lat, position.lng, 17);
  };

  const handleCircFilterChange = async (nextCirc: 'all' | CirconscriptionId) => {
    setCircFilter(nextCirc);
    if (nextCirc === 'all') return;
    const points = anomalies
      .filter((a) => a.circonscription === nextCirc)
      .map((a) => getResolvedPoint(a))
      .filter((p): p is { lat: number; lng: number } => p !== null);
    if (points.length > 0) {
      mapRef.current?.fitBounds(points);
      return;
    }
    const circMeta = CIRCONSCRIPTIONS.find((c) => c.id === nextCirc);
    if (!circMeta) return;
    setIsLocating(true);
    setLocationMessage(`Centrage sur ${circMeta.label} (Wilaya d'Alger)...`);
    const hub = await resolveLocationQuery(
      `circ:${circMeta.id}`,
      `${circMeta.label}, Alger, Algérie`
    );
    setIsLocating(false);
    setLocationMessage(null);
    if (hub) mapRef.current?.panTo(hub.lat, hub.lng, 14);
  };

  const handleLocateVisibleBatch = async () => {
    if (isLocating) return;
    const distinctToResolve: AnomalyRecord[] = [];
    const seen: Record<string, boolean> = {};
    for (const item of filteredAnomalies) {
      if (getResolvedPoint(item)) continue;
      if (seen[item.location]) continue;
      seen[item.location] = true;
      distinctToResolve.push(item);
      if (distinctToResolve.length >= 6) break;
    }
    if (distinctToResolve.length === 0) {
      if (markerSpots.length > 0) {
        mapRef.current?.fitBounds(markerSpots.map((s) => s.position));
      }
      return;
    }
    setIsLocating(true);
    setLocationMessage(
      `Géolocalisation OpenStreetMap de ${distinctToResolve.length} points noirs...`
    );
    const collected = markerSpots.map((spot) => spot.position);
    let added = 0;
    for (const item of distinctToResolve) {
      const point = await resolveLocationQuery(
        `loc:${item.location}`,
        `${item.location}, Wilaya d'Alger, Algérie`
      );
      if (point) {
        collected.push({ lat: point.lat, lng: point.lng });
        added++;
      }
    }
    setIsLocating(false);
    setLocationMessage(
      added > 0
        ? `${added} emplacement${added > 1 ? 's' : ''} géolocalisé${added > 1 ? 's' : ''} sur OpenStreetMap.`
        : 'Aucune adresse trouvée. Placez les points manuellement avec « Ajuster GPS ».'
    );
    if (collected.length > 0) mapRef.current?.fitBounds(collected);
  };

  // Auto-geocode an initial batch when the map opens with anomalies that have
  // no GPS coordinates (e.g. imported data), so markers appear without requiring
  // the user to click "Localiser (+6)" manually.
  const autoGeocodedRef = useRef(false);
  useEffect(() => {
    if (readOnly) return;
    if (autoGeocodedRef.current) return;
    if (filteredAnomalies.length === 0 || isLocating) return;
    const needsGeocoding = filteredAnomalies.some((a) => !getResolvedPoint(a));
    if (!needsGeocoding) return;
    autoGeocodedRef.current = true;
    const timer = window.setTimeout(() => {
      void handleLocateVisibleBatch();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [readOnly, filteredAnomalies, getResolvedPoint, isLocating, handleLocateVisibleBatch]);

  const handleFitAlgiers = () => {
    setPerimeterNotice(null);
    const bounds = getActiveAlgiersBounds();
    mapRef.current?.fitBounds([
      { lat: bounds.south, lng: bounds.west },
      { lat: bounds.north, lng: bounds.east },
    ]);
  };

  const handleMapPick = async (lat: number, lng: number) => {
    if (!isInAlgiers({ lat, lng })) {
      showPerimeterBlocked(
        "Pointage refusé : cet emplacement est en dehors de la Wilaya d'Alger (16)."
      );
      return;
    }
    if (pickMode === 'none') return;

    if (pickMode === 'reposition' && repositionTargetId) {
      onAssignCoordinates(repositionTargetId, { lat, lng }, `osm:${lat.toFixed(6)},${lng.toFixed(6)}`);
      setPickMode('none');
      setRepositionTargetId(null);
      setSelectedSpotKey(spotKey(lat, lng));
      setLocationMessage('Position mise à jour sur la carte OpenStreetMap.');
      return;
    }

    if (pickMode === 'create') {
      setPickMode('none');
      const matched = matchAlgiersAdminFromText(`${lat}, ${lng}`);
      let location = `Position GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      try {
        const reverse = await reverseGeocodeOsm(lat, lng);
        const street = formatOsmStreet(reverse);
        if (street) location = street;
        const admin = matchAlgiersAdminFromText(reverse.displayName);
        if (admin.circonscription) matched.circonscription = admin.circonscription;
        if (admin.commune) matched.commune = admin.commune;
      } catch {
        // Keep GPS coordinates as fallback address.
      }
      onOpenNewWithLocation({
        location,
        circonscription:
          circFilter === 'all' ? matched.circonscription ?? 'sidi_mhamed' : circFilter,
        commune: matched.commune,
        coordinates: { lat, lng },
        placeId: `osm:${lat.toFixed(6)},${lng.toFixed(6)}`,
      });
    }
  };

  return (
    <div className={embedded ? 'space-y-4' : 'max-w-[1280px] mx-auto space-y-4 pb-10'}>
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border p-4 ${
          darkMode
            ? 'border-slate-800 bg-[#0f2036] text-slate-100'
            : 'border-line bg-surface shadow-1'
        }`}
      >
        <div>
          <h2
            className={`font-display text-lg font-bold ${
              darkMode ? 'text-slate-100' : 'text-ink'
            }`}
          >
            {isAr
              ? `خريطة النقاط السوداء · ${weekLabel}`
              : `Carte des Points Noirs · Vue satellite · ${weekLabel}`}
          </h2>
          <p
            className={`text-xs mt-0.5 tabular-nums flex flex-wrap items-center gap-1.5 ${
              darkMode ? 'text-slate-400' : 'text-muted'
            }`}
          >
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-500">
              <ShieldCheck className="w-3.5 h-3.5" />
              {isAr ? 'ولاية الجزائر (16)' : "Périmètre : Wilaya d'Alger (16)"}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {CIRCONSCRIPTIONS.length} {isAr ? 'مقاطعات' : 'circonscriptions'} /{' '}
              {totalCommunesCount} {isAr ? 'بلدية' : 'communes'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              {geolocatedCount} / {filteredAnomalies.length}{' '}
              {isAr ? 'بإحداثيات GPS' : 'localisées sur carte'}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`inline-flex items-center gap-1 p-1 rounded-lg border ${
              darkMode ? 'bg-[#07111f] border-slate-700' : 'bg-canvas-soft border-line'
            }`}
          >
            {(
              [
                { id: 'plan', label: isAr ? 'خريطة' : 'Plan' },
                { id: 'hybrid', label: isAr ? 'هجين' : 'Hybride' },
                { id: 'satellite', label: isAr ? 'قمر صناعي' : 'Satellite' },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setTileLayer(option.id)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  tileLayer === option.id
                    ? darkMode
                      ? 'bg-[#0f2036] text-white'
                      : 'bg-surface text-ink shadow-sm'
                    : darkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-muted hover:text-ink'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                {option.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowHeatmap((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              showHeatmap
                ? 'bg-amber-600 border-amber-600 text-white'
                : darkMode
                  ? 'bg-[#07111f] border-slate-700 text-slate-200 hover:bg-slate-800'
                  : 'bg-surface border-line text-ink hover:bg-canvas-soft'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>{isAr ? 'مناطق ساخنة' : 'Zones chaudes'}</span>
          </button>

          {!readOnly && (
            <button
              type="button"
              onClick={() => {
                setRepositionTargetId(null);
                setPickMode((mode) => (mode === 'create' ? 'none' : 'create'));
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                pickMode === 'create'
                  ? 'bg-ruby border-ruby text-white'
                  : 'bg-surface border-line text-ink hover:bg-canvas-soft'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              {pickMode === 'create' ? 'Cliquez sur la carte...' : 'Pointer un point noir'}
            </button>
          )}

          <button
            type="button"
            onClick={handleFitAlgiers}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border rounded-lg cursor-pointer ${
              darkMode
                ? 'text-slate-200 bg-[#07111f] border-slate-700 hover:bg-slate-800'
                : 'text-ink bg-surface border-line hover:bg-canvas-soft'
            }`}
          >
            <LocateFixed className="w-3.5 h-3.5" />
            {isAr ? 'عرض الولاية' : "Vue Wilaya d'Alger"}
          </button>
        </div>
      </div>

      <div
        className={`grid grid-cols-1 gap-4 items-stretch ${
          embedded ? 'lg:grid-cols-[290px_1fr]' : 'lg:grid-cols-[380px_1fr]'
        }`}
      >
        <aside
          className={`flex flex-col overflow-hidden rounded-[var(--radius-card)] border ${
            darkMode
              ? 'border-slate-800 bg-[#0f2036] text-slate-100'
              : 'ui-glass shadow-2'
          } ${embedded ? 'h-[560px]' : 'h-[620px]'}`}
        >
          <div className={`p-3.5 border-b space-y-2.5 ${darkMode ? 'border-slate-800' : 'border-line'}`}>
            <div className="relative">
              <Search className="w-4 h-4 text-muted absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Rechercher une rue ou commune d'Alger (OSM)..."
                className="w-full rounded-[var(--radius-control)] border border-line bg-canvas-soft py-2 ps-9 pe-3 text-xs text-ink placeholder:text-muted focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary-bright/25"
              />
              {suggestions.length > 0 && (
                <ul className="absolute inset-x-0 top-full z-[1000] mt-1 max-h-52 overflow-y-auto divide-y divide-line rounded-[var(--radius-control)] border border-line bg-surface shadow-4">
                  {suggestions.map((suggestion) => (
                    <li key={suggestion.placeId}>
                      <button
                        type="button"
                        onClick={() => handleSelectSuggestion(suggestion)}
                        className="w-full px-3 py-2 text-start text-xs hover:bg-canvas-soft cursor-pointer"
                      >
                        <div className="font-medium text-ink truncate">
                          {suggestion.shortName}
                        </div>
                        <div className="text-[10px] text-muted truncate">
                          {suggestion.displayName}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {searchError && (
                <p className="text-[10px] text-muted mt-1">{searchError}</p>
              )}
            </div>

            {searchedPlace && !readOnly && (
              <div className="bg-emerald/10 border border-emerald/25 rounded-lg p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-ink truncate">
                    {searchedPlace.name}
                  </div>
                  <div className="text-[10px] font-mono-tabular text-muted">
                    {searchedPlace.position.lat.toFixed(5)},{' '}
                    {searchedPlace.position.lng.toFixed(5)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onOpenNewWithLocation({
                      location: searchedPlace.address,
                      circonscription:
                        searchedPlace.circonscription ??
                        (circFilter === 'all' ? undefined : circFilter),
                      commune: searchedPlace.commune,
                      coordinates: searchedPlace.position,
                      placeId: searchedPlace.placeId,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald hover:brightness-110 rounded-md cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Signaler ici
                </button>
              </div>
            )}

            {fourStateMode ? (
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setFourStateFilter('all')}
                  className={`px-2 py-1 text-[10px] font-semibold rounded-md border cursor-pointer ${
                    fourStateFilter === 'all'
                      ? darkMode
                        ? 'bg-slate-700 border-slate-500 text-white'
                        : 'bg-ink border-ink text-white'
                      : darkMode
                        ? 'bg-[#07111f] border-slate-700 text-slate-300'
                        : 'bg-canvas-soft border-line text-muted'
                  }`}
                >
                  {isAr ? 'الكل' : 'Tous'}
                </button>
                {INTERCEPTION_STATE_ORDER.map((k) => {
                  const meta = INTERCEPTION_STATE_META[k];
                  const Icon = meta.Icon;
                  const active = fourStateFilter === k;
                  return (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setFourStateFilter(k)}
                      className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-semibold rounded-md border cursor-pointer ${
                        active
                          ? darkMode
                            ? meta.activeChipDark
                            : meta.activeChipLight
                          : darkMode
                            ? 'bg-[#07111f] border-slate-700 text-slate-300'
                            : 'bg-canvas-soft border-line text-muted'
                      }`}
                    >
                      <Icon className="w-3 h-3 shrink-0" />
                      <span>{isAr ? meta.shortAr : meta.shortFr}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-1 p-1 bg-canvas-soft rounded-lg border border-line">
                {(
                  [
                    { id: 'untreated', label: 'Points noirs' },
                    { id: 'all', label: 'Tous' },
                    { id: 'treated', label: 'Traités' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`flex-1 px-2 py-1.5 text-[11px] font-medium rounded-md cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-surface text-ink shadow-sm'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setUrgentOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  urgentOnly
                    ? 'border-ruby bg-ruby text-white'
                    : 'border-line bg-canvas-soft text-ink hover:bg-surface'
                }`}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>Urgentes</span>
              </button>
              <button
                type="button"
                onClick={() => setSocialOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                  socialOnly
                    ? 'border-primary bg-primary text-white'
                    : 'border-line bg-canvas-soft text-ink hover:bg-surface'
                }`}
              >
                <Share2 className="w-3 h-3" />
                <span>Réseaux sociaux</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={circFilter}
                onChange={(e) =>
                  void handleCircFilterChange(
                    e.target.value as 'all' | CirconscriptionId
                  )
                }
                aria-label="Filtrer par circonscription"
                className="flex-1 px-2.5 py-1.5 text-xs bg-surface text-ink border border-line rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald"
              >
                <option value="all">
                  Toutes circonscriptions ({CIRCONSCRIPTIONS.length})
                </option>
                {CIRCONSCRIPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} ({c.communes.length} comm.)
                  </option>
                ))}
              </select>
              {!readOnly && (
                <button
                  type="button"
                  disabled={isLocating}
                  onClick={() => void handleLocateVisibleBatch()}
                  className="px-2.5 py-1.5 text-[11px] font-semibold text-emerald bg-emerald/10 hover:bg-emerald/15 border border-emerald/25 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isLocating ? 'Localisation...' : 'Localiser (+6)'}
                </button>
              )}
            </div>

            {locationMessage && (
              <div className="text-[11px] text-muted bg-canvas-soft border border-line rounded px-2.5 py-1.5">
                {locationMessage}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-line">
            {filteredAnomalies.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-xs font-medium text-ink">
                  Aucune anomalie enregistrée pour ce filtre.
                </p>
                {circFilter !== 'all' && !readOnly && (
                  <button
                    type="button"
                    onClick={() => onOpenNewWithLocation({ circonscription: circFilter })}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-semibold text-white bg-emerald hover:brightness-110 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Signaler dans {circById[circFilter]}
                  </button>
                )}
              </div>
            ) : (
              filteredAnomalies.map((item) => {
                const point = getResolvedPoint(item);
                const typeMeta = typeById[item.type];
                const isTreated = item.status === 'treated';
                const visualState = getInterceptionVisualState(item);
                const stateMeta = INTERCEPTION_STATE_META[visualState];
                const StateIcon = stateMeta.Icon;
                const key = point ? spotKey(point.lat, point.lng) : null;
                const isActive = key !== null && key === selectedSpotKey;
                return (
                  <div
                    key={item.id}
                    className={`p-3 transition-colors ${
                      fourStateMode
                        ? darkMode
                          ? stateMeta.borderStartDark
                          : stateMeta.borderStartLight
                        : 'border-s-[3px] border-s-transparent'
                    } ${
                      isActive
                        ? darkMode
                          ? 'bg-slate-800/70'
                          : 'bg-emerald/10'
                        : darkMode
                          ? 'hover:bg-slate-800/40'
                          : 'hover:bg-canvas-soft/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => void focusAnomalyOnSatellite(item)}
                        className="text-start min-w-0 flex-1 cursor-pointer"
                      >
                        <div className={`flex items-center gap-1.5 text-[11px] ${darkMode ? 'text-slate-400' : 'text-muted'}`}>
                          <span className={`font-mono-tabular font-semibold ${darkMode ? 'text-slate-100' : 'text-ink'}`}>
                            {item.reference}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            dir={item.epic === 'COMMUNES' ? 'rtl' : undefined}
                            className={`${
                              item.epic === 'COMMUNES' ? 'font-arabic' : 'font-mono-tabular'
                            } font-semibold text-emerald-500`}
                          >
                            {getEpicDisplayCode(item.epic)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{circById[item.circonscription]}</span>
                        </div>
                        <div className={`text-xs font-semibold mt-0.5 ${darkMode ? 'text-slate-100' : 'text-ink'}`}>
                          {item.location}
                        </div>
                        <div className={`text-[11px] mt-0.5 flex flex-wrap items-center gap-1.5 ${darkMode ? 'text-slate-400' : 'text-muted'}`}>
                          <span className="truncate">
                            {item.domaineAr
                              ? `${item.domaineAr}${item.subTypeAr ? ` · ${item.subTypeAr}` : ''}`
                              : typeMeta?.labelFr}
                          </span>
                          {point ? (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular text-emerald-500">
                                {point.lat.toFixed(4)}, {point.lng.toFixed(4)}
                              </span>
                            </>
                          ) : readOnly && fourStateMode ? (
                            <span className="text-amber-500 font-medium">
                              · {isAr ? 'بدون GPS' : 'Sans GPS'}
                            </span>
                          ) : (
                            <span className="text-muted/70">· Cliquer pour localiser</span>
                          )}
                        </div>
                        {isTreated && item.treatedByName && (
                          <div className="text-[11px] font-medium text-emerald-500 mt-0.5">
                            {t('treatedBy')} : {item.treatedByName} ·{' '}
                            {formatTreatmentRole(item.treatedByRole, t)} ·{' '}
                            {formatTreatmentDateTime(
                              item.updatedAt,
                              lang === 'ar' ? 'ar-DZ' : 'fr-FR'
                            )}
                          </div>
                        )}
                      </button>

                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {readOnly ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border ${
                              fourStateMode
                                ? darkMode
                                  ? stateMeta.badgeDark
                                  : stateMeta.badgeLight
                                : isTreated
                                  ? 'bg-emerald/10 border-emerald/25 text-emerald'
                                  : 'bg-ruby/10 border-ruby/25 text-ruby'
                            }`}
                          >
                            <StateIcon className="w-3 h-3" />
                            <span>{fourStateMode ? (isAr ? stateMeta.shortAr : stateMeta.shortFr) : isTreated ? 'Traité' : 'Point noir'}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleStatus(item.id)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                              isTreated
                                ? 'bg-emerald/10 border-emerald/25 text-emerald'
                                : 'bg-ruby/10 border-ruby/25 text-ruby'
                            }`}
                          >
                            {isTreated ? (
                              <>
                                <CheckCircle2 className="w-3 h-3" />
                                Traité
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                Point noir
                              </>
                            )}
                          </button>
                        )}
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => {
                              setRepositionTargetId(item.id);
                              setPickMode('reposition');
                            }}
                            className="inline-flex items-center gap-1 text-[10px] font-medium text-muted hover:text-emerald cursor-pointer"
                            title="Placer la position exacte sur la carte OpenStreetMap"
                          >
                            <MapPin className="w-3 h-3" />
                            {repositionTargetId === item.id && pickMode === 'reposition'
                              ? 'Cliquer carte...'
                              : 'Ajuster GPS'}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        <div
          className={`relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-slate-900 shadow-2 ${
            embedded ? 'h-[560px]' : 'h-[620px]'
          }`}
        >
          <OsMap
            ref={mapRef}
            center={ALGIERS_CENTER}
            zoom={11}
            minZoom={10}
            maxBounds={MAX_BOUNDS}
            markers={mapMarkers}
            routePoints={routePoints}
            selectedMarkerId={selectedSpotKey}
            onMarkerClick={(marker) => {
              if (marker.id !== 'searched-place') setSelectedSpotKey(marker.id);
            }}
            pickEnabled={pickMode !== 'none'}
            onPick={(lat, lng) => void handleMapPick(lat, lng)}
            tileLayer={tileLayer}
            heatCircles={heatCircles}
            allowFullscreen
            className="w-full h-full"
          />

          {perimeterNotice && (
            <div
              role="alert"
              className="absolute top-3 left-1/2 -translate-x-1/2 z-[25] max-w-[90%] bg-amber-950/95 text-amber-50 px-3.5 py-2 rounded-lg shadow-lg border border-amber-500/60 flex items-center gap-2.5 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{perimeterNotice}</span>
              <button
                type="button"
                onClick={() => setPerimeterNotice(null)}
                aria-label="Fermer l'alerte périmètre"
                className="p-0.5 rounded hover:bg-amber-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {pickMode !== 'none' && !perimeterNotice && (
            <div className="absolute start-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-3 rtl:translate-x-1/2 rounded-[var(--radius-control)] border border-white/15 bg-primary-solid/90 px-4 py-2 text-xs text-white shadow-4 backdrop-blur-md">
              <span>
                {pickMode === 'create'
                  ? "Cliquez dans la Wilaya d'Alger pour signaler un point noir."
                  : "Cliquez dans la Wilaya d'Alger pour repositionner cette anomalie."}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPickMode('none');
                  setRepositionTargetId(null);
                }}
                className="px-2 py-0.5 bg-slate-700 hover:bg-slate-600 rounded text-[11px] font-semibold cursor-pointer"
              >
                Annuler
              </button>
            </div>
          )}

          {selectedSpot && selectedSpot.items.length > 0 && (() => {
            const safeIdx = Math.min(selectedSpotIndex, selectedSpot.items.length - 1);
            const item = selectedSpot.items[safeIdx];
            const thumb = item.photosAvant?.[0]?.url || item.photoBefore || item.photoAfter;
            const isTreated = item.status === 'treated';
            return (
              <div className="absolute bottom-14 start-3 end-3 sm:start-auto sm:end-3 z-[15] sm:w-[340px] rounded-2xl border border-line bg-surface/95 p-3 shadow-4 backdrop-blur-md">
                {selectedSpot.items.length > 1 && (
                  <div className="mb-2 flex items-center justify-between border-b border-line pb-1.5 text-[11px] font-bold text-ink">
                    <span>
                      {selectedSpot.items.length} dossiers sur ce point ({safeIdx + 1}/
                      {selectedSpot.items.length})
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedSpotIndex(
                            (safeIdx - 1 + selectedSpot.items.length) %
                              selectedSpot.items.length
                          )
                        }
                        aria-label="Précédent"
                        className="rounded border border-line p-1 hover:bg-canvas-soft cursor-pointer"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedSpotIndex(
                            (safeIdx + 1) % selectedSpot.items.length
                          )
                        }
                        aria-label="Suivant"
                        className="rounded border border-line p-1 hover:bg-canvas-soft cursor-pointer"
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex items-start gap-2.5">
                  {thumb ? (
                    <AuthImg
                      src={thumb}
                      alt={item.reference}
                      fallbackIconClassName="h-5 w-5 opacity-60"
                      className="h-14 w-14 shrink-0 rounded-xl border border-line object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas-soft text-muted">
                      <MapPin className="h-5 w-5" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="font-mono-tabular font-bold text-ink">
                        {item.reference} · {getEpicDisplayCode(item.epic)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelectedSpotKey(null)}
                        aria-label="Fermer l'aperçu"
                        className="rounded p-0.5 text-muted hover:text-ink cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-bold text-ink">
                      {item.location}
                    </p>
                    <p className="truncate text-[11px] text-muted">
                      {item.commune} · {circById[item.circonscription]}
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {readOnly ? (
                    <button
                      type="button"
                      onClick={() => onInspectAnomaly?.(item)}
                      className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg bg-amber-600 hover:bg-amber-700 px-2.5 text-[11px] font-bold text-white cursor-pointer"
                    >
                      <span>{isAr ? 'عرض التفاصيل' : 'Voir le détail'}</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onToggleStatus(item.id)}
                        className={`inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded-lg px-2.5 text-[11px] font-bold text-white cursor-pointer ${
                          isTreated
                            ? 'bg-slate-700 hover:bg-slate-800'
                            : 'bg-emerald hover:brightness-110'
                        }`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{isTreated ? 'Rouvrir' : 'Marquer traité'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRepositionTargetId(item.id);
                          setPickMode('reposition');
                        }}
                        className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-[11px] font-semibold text-ink hover:bg-surface cursor-pointer"
                      >
                        <MapPin className="h-3 w-3" />
                        <span>GPS</span>
                      </button>
                    </>
                  )}
                  <a
                    href={buildDirectionsUrl({
                      destination: {
                        lat: selectedSpot.position.lat,
                        lng: selectedSpot.position.lng,
                      },
                    })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-[11px] font-semibold text-ink hover:bg-surface"
                  >
                    <ExternalLink className="h-3 w-3 text-primary" />
                    <span>Maps</span>
                  </a>
                </div>
              </div>
            );
          })()}

          <div
            className={`absolute bottom-3 start-3 z-10 flex flex-wrap items-center gap-3.5 rounded-[var(--radius-control)] border px-3 py-2 text-[11px] shadow-3 backdrop-blur-md ${
              darkMode
                ? 'border-slate-700 bg-[#0f2036]/95 text-slate-100'
                : 'border-line bg-surface/90 text-ink'
            }`}
          >
            {fourStateMode ? (
              <>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#059669]" />
                  {isAr ? 'معالج' : 'Traité'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#e11d48]" />
                  {isAr ? 'بلاغ غير معالج' : 'Signalement non traité'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#d97706]" />
                  {isAr ? 'اعتراض' : 'Interception'}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1d4ed8]" />
                  {isAr ? 'قيد المعالجة' : 'En cours'}
                </span>
              </>
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#e11d48]" />
                  Point noir non traité
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#0d9488]" />
                  Traité / Résolu
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#1d4ed8]" />
                  {extraMarkers.length > 0 ? 'Scooter GPS / Lieu' : 'Lieu recherché'}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
