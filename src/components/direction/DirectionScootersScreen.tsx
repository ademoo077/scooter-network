import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Battery,
  BatteryCharging,
  BatteryLow,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Crosshair,
  Gauge,
  Layers,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  Route,
  Search,
  Signal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  ScooterGpsTrackResponse,
  ScooterTelemetrySnapshot,
  ScooterTelemetryUnit,
  TelemetryConnectionState,
} from '../../types/anomaly';
import { api, type ScooterLeaderboardItem } from '../../utils/api';
import { useI18n } from '../../i18n';
import { OsMap, type OsMapHandle, type OsMapMarker, type OsmTileLayer } from '../OsMap';
import { ScooterLogo } from '../ScooterLogo';
import { CONTENT_VISIBILITY_ITEM_STYLE, formatShortTime } from './directionHelpers';

interface DirectionScootersScreenProps {
  isDark: boolean;
  telemetry: ScooterTelemetrySnapshot | null;
  leaderboard: ScooterLeaderboardItem[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

type StatusFilter = 'all' | 'online' | 'offline';
type SheetSnap = 'collapsed' | 'mid' | 'expanded';

const SHEET_HEIGHT_VH: Record<SheetSnap, string> = {
  collapsed: '112px',
  mid: '47%',
  expanded: '82%',
};

function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const DirectionScootersScreen: React.FC<DirectionScootersScreenProps> =
  React.memo(function DirectionScootersScreen({
    isDark,
    telemetry,
    leaderboard,
    loading,
    error,
    onRetry,
  }) {
    const { t, lang, dir } = useI18n();
    const isAr = lang === 'ar';
    const mapRef = useRef<OsMapHandle | null>(null);
    const initialFitDoneRef = useRef(false);

    const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
    const [searchQuery, setSearchQuery] = useState('');
    const deferredSearch = useDeferredValue(searchQuery);
    const [tileLayer, setTileLayer] = useState<OsmTileLayer>(isDark ? 'hybrid' : 'plan');
    const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
    const [sheetSnap, setSheetSnap] = useState<SheetSnap>('mid');

  // Track loading state per selected scooter
  const [trackData, setTrackData] = useState<ScooterGpsTrackResponse | null>(null);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);

  // Drag state for mobile bottom sheet
  const dragStartYRef = useRef<number | null>(null);

  const units = useMemo(() => telemetry?.units ?? [], [telemetry]);

  const leaderboardByUserId = useMemo(() => {
    const map = new Map<number, ScooterLeaderboardItem>();
    for (const item of leaderboard) {
      map.set(item.userId, item);
    }
    return map;
  }, [leaderboard]);

  const filteredUnits = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return [...units]
      .filter((u) => {
        if (statusFilter === 'online') {
          return u.connectionState === 'online' || u.connectionState === 'charging' || u.connectionState === 'idle';
        }
        if (statusFilter === 'offline') {
          return u.connectionState === 'offline';
        }
        return true;
      })
      .filter((u) => {
        if (!q) return true;
        return (
          u.fullName.toLowerCase().includes(q) ||
          u.username.toLowerCase().includes(q) ||
          (u.sectionName ?? '').toLowerCase().includes(q) ||
          u.circonscriptions.some((c) => c.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const order: Record<TelemetryConnectionState, number> = {
          online: 0,
          charging: 1,
          idle: 2,
          offline: 3,
        };
        const diff = order[a.connectionState] - order[b.connectionState];
        if (diff !== 0) return diff;
        return a.fullName.localeCompare(b.fullName);
      });
  }, [units, statusFilter, deferredSearch]);

  const selectedUnit = useMemo(() => {
    if (selectedUserId === null) return null;
    return units.find((u) => u.userId === selectedUserId) ?? null;
  }, [units, selectedUserId]);

  const selectedStats = useMemo(() => {
    if (selectedUserId === null) return null;
    return leaderboardByUserId.get(selectedUserId) ?? null;
  }, [leaderboardByUserId, selectedUserId]);

  // Fit bounds once when coordinates first arrive
  useEffect(() => {
    if (initialFitDoneRef.current) return;
    const pts = units
      .filter((u) => u.coordinates && Number.isFinite(u.coordinates.lat) && Number.isFinite(u.coordinates.lng))
      .map((u) => u.coordinates as { lat: number; lng: number });
    if (pts.length > 0) {
      initialFitDoneRef.current = true;
      window.setTimeout(() => {
        mapRef.current?.fitBounds(pts);
      }, 160);
    }
  }, [units]);

  // Keep Leaflet crisp after viewport/orientation change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [sheetSnap]);

  // Load real daily GPS track when a scooter is selected
  const fetchTrack = useCallback(async (userId: number) => {
    setTrackLoading(true);
    setTrackError(null);
    setTrackData(null);
    try {
      const res = await api.getScooterGpsTracks(userId, getTodayIsoDate(), 400);
      setTrackData(res);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : t('directionScootersTrackError'));
    } finally {
      setTrackLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (selectedUserId === null) {
      setTrackData(null);
      setTrackError(null);
      setTrackLoading(false);
      return;
    }
    void fetchTrack(selectedUserId);
  }, [selectedUserId, fetchTrack]);

  const handleSelectUnit = useCallback((unit: ScooterTelemetryUnit) => {
    setSelectedUserId(unit.userId);
    setSheetSnap('mid');
    if (unit.coordinates) {
      mapRef.current?.panTo(unit.coordinates.lat, unit.coordinates.lng, 15);
    }
  }, []);

  const handleRecenterFleet = useCallback(() => {
    const pts = filteredUnits
      .filter((u) => u.coordinates)
      .map((u) => u.coordinates as { lat: number; lng: number });
    if (pts.length > 0) {
      mapRef.current?.fitBounds(pts);
    } else {
      mapRef.current?.panTo(36.7538, 3.0588, 11);
    }
  }, [filteredUnits]);

  const handleFitTrack = useCallback(() => {
    if (!trackData || trackData.points.length === 0) return;
    mapRef.current?.fitBounds(
      trackData.points.map((p) => ({ lat: p.lat, lng: p.lng }))
    );
    setSheetSnap('collapsed');
  }, [trackData]);

  const cycleLayer = () => {
    setTileLayer((prev) =>
      prev === 'plan' ? 'hybrid' : prev === 'hybrid' ? 'satellite' : 'plan'
    );
  };

  const layerLabel =
    tileLayer === 'plan'
      ? t('directionScootersLayerPlan')
      : tileLayer === 'hybrid'
        ? t('directionScootersLayerHybrid')
        : t('directionScootersLayerSatellite');

  const markers = useMemo<OsMapMarker[]>(() => {
    return filteredUnits
      .filter((u) => u.coordinates && Number.isFinite(u.coordinates.lat) && Number.isFinite(u.coordinates.lng))
      .map((u) => {
        const isLowBatt = u.batteryLevel !== null && u.batteryLevel <= 20;
        let color: OsMapMarker['color'] = 'teal';
        if (u.userId === selectedUserId) color = 'blue';
        else if (u.connectionState === 'offline' || isLowBatt) color = 'red';
        else if (u.connectionState === 'idle') color = 'amber';
        else color = 'teal';

        return {
          id: String(u.userId),
          lat: u.coordinates!.lat,
          lng: u.coordinates!.lng,
          label: u.fullName,
          color,
          iconUrl: '/assets/scooter-badge.jpg',
        };
      });
  }, [filteredUnits, selectedUserId]);

  const routePoints = useMemo(() => {
    if (!trackData || trackData.points.length < 2) return [];
    return trackData.points.map((p) => ({ lat: p.lat, lng: p.lng }));
  }, [trackData]);

  const accuracyCircle = useMemo(() => {
    if (!selectedUnit?.coordinates || !selectedUnit.gpsAccuracyM) return null;
    return {
      lat: selectedUnit.coordinates.lat,
      lng: selectedUnit.coordinates.lng,
      radiusMeters: selectedUnit.gpsAccuracyM,
    };
  }, [selectedUnit]);

  const handleMarkerClick = useCallback(
    (marker: OsMapMarker) => {
      const target = units.find((u) => String(u.userId) === marker.id);
      if (target) handleSelectUnit(target);
    },
    [units, handleSelectUnit]
  );

  // Mobile sheet drag gesture
  const onHandlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragStartYRef.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onHandlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartYRef.current === null) return;
    const deltaY = e.clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    if (Math.abs(deltaY) < 28) {
      setSheetSnap((prev) => (prev === 'collapsed' ? 'mid' : prev === 'mid' ? 'expanded' : 'mid'));
      return;
    }
    if (deltaY < -35) {
      setSheetSnap((prev) => (prev === 'collapsed' ? 'mid' : 'expanded'));
    } else if (deltaY > 35) {
      setSheetSnap((prev) => (prev === 'expanded' ? 'mid' : 'collapsed'));
    }
  };

  const formatTime = (iso?: string | null) => formatShortTime(iso, isAr);

  const formatDuration = (minutes: number) => {
    if (!Number.isFinite(minutes) || minutes <= 0) return '—';
    if (minutes < 60) return `${Math.round(minutes)} min`;
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    return `${h}h${m > 0 ? String(m).padStart(2, '0') : ''}`;
  };

  const getStatusMeta = (state: TelemetryConnectionState) => {
    if (state === 'online') {
      return {
        label: t('directionScootersStatusOnline'),
        color: isDark ? 'text-emerald-300' : 'text-emerald-700',
        dot: isDark ? 'bg-emerald-400' : 'bg-emerald-600',
      };
    }
    if (state === 'charging') {
      return {
        label: t('directionScootersStatusCharging'),
        color: isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]',
        dot: isDark ? 'bg-[#7aa7ff]' : 'bg-[#0b3a8f]',
      };
    }
    if (state === 'idle') {
      return {
        label: t('directionScootersStatusIdle'),
        color: isDark ? 'text-amber-300' : 'text-amber-700',
        dot: isDark ? 'bg-amber-400' : 'bg-amber-500',
      };
    }
    return {
      label: t('directionScootersStatusOffline'),
      color: isDark ? 'text-red-300' : 'text-red-700',
      dot: isDark ? 'bg-red-400' : 'bg-red-600',
    };
  };

  const getBatteryMeta = (unit: ScooterTelemetryUnit) => {
    if (unit.batteryLevel === null || !Number.isFinite(unit.batteryLevel)) {
      return {
        text: '—',
        color: isDark ? 'text-slate-400' : 'text-slate-500',
        Icon: Battery,
      };
    }
    const level = Math.round(unit.batteryLevel);
    if (unit.isCharging) {
      return {
        text: `${level}%`,
        color: isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]',
        Icon: BatteryCharging,
      };
    }
    if (level <= 20) {
      return {
        text: `${level}%`,
        color: isDark ? 'text-red-300' : 'text-red-700',
        Icon: BatteryLow,
      };
    }
    if (level <= 45) {
      return {
        text: `${level}%`,
        color: isDark ? 'text-amber-300' : 'text-amber-700',
        Icon: Battery,
      };
    }
    return {
      text: `${level}%`,
      color: isDark ? 'text-emerald-300' : 'text-emerald-700',
      Icon: Battery,
    };
  };

  const getSignalLabel = (quality: ScooterTelemetryUnit['signalQuality']) => {
    if (quality === 'good') return t('directionScootersSignalGood');
    if (quality === 'fair') return t('directionScootersSignalFair');
    if (quality === 'poor') return t('directionScootersSignalPoor');
    return t('directionScootersSignalNone');
  };

  const summary = telemetry?.summary ?? null;
  const onlineOrActiveCount = summary
    ? summary.onlineCount + summary.chargingCount + summary.idleCount
    : 0;

  const glassPanel = isDark
    ? 'bg-[#081528]/95 text-slate-50 border-white/12 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.75)] backdrop-blur-md'
    : 'bg-white/96 text-slate-950 border-slate-200 shadow-[0_14px_34px_-16px_rgba(15,23,42,0.2)] backdrop-blur-md';

  const floatingBtn = isDark
    ? 'bg-[#081528]/92 text-slate-100 border-white/15 hover:bg-[#0f2442] shadow-md backdrop-blur-md'
    : 'bg-white/95 text-slate-800 border-slate-200 hover:bg-slate-50 shadow-md backdrop-blur-md';

  const primaryText = isDark ? 'text-white' : 'text-slate-950';
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
  const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
  const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

  const renderPanelContent = () => {
    if (loading && !telemetry) {
      return (
        <div className="space-y-3 p-4" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`h-16 rounded-xl animate-pulse motion-reduce:animate-none ${
                isDark ? 'bg-white/5' : 'bg-slate-100'
              }`}
            />
          ))}
        </div>
      );
    }

    if (error && !telemetry) {
      return (
        <div className="p-6 text-center space-y-3" role="alert">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-red-500/15 text-red-500">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className={`text-sm font-semibold ${primaryText}`}>
            {t('directionErrorLoad')}
          </p>
          <p className={`text-xs ${mutedText}`}>{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0b3a8f] px-4 text-xs font-semibold text-white cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('directionRetry')}
          </button>
        </div>
      );
    }

    if (units.length === 0) {
      return (
        <div className="p-6 text-center space-y-2">
          <Navigation className={`mx-auto h-7 w-7 ${subtleText}`} aria-hidden="true" />
          <p className={`text-sm font-semibold ${primaryText}`}>
            {t('directionScootersEmptyTitle')}
          </p>
          <p className={`text-xs ${mutedText}`}>
            {t('directionScootersEmptyBody')}
          </p>
        </div>
      );
    }

    // DETAIL VIEW
    if (selectedUnit) {
      const status = getStatusMeta(selectedUnit.connectionState);
      const battery = getBatteryMeta(selectedUnit);
      const BattIcon = battery.Icon;
      const gpsTime = selectedUnit.gpsUpdatedAt || selectedUnit.lastSeenAt;

      return (
        <div className="flex h-full flex-col">
          {/* Header */}
          <div className={`border-b px-4 py-3 space-y-3 ${dividerClass}`}>
            <button
              type="button"
              onClick={() => {
                setSelectedUserId(null);
                setTrackData(null);
              }}
              className={`inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold cursor-pointer ${
                isDark ? 'text-[#7aa7ff] hover:text-white' : 'text-[#0b3a8f] hover:text-slate-950'
              }`}
            >
              <ArrowLeft
                className={`h-4 w-4 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
              {t('directionScootersBackToList')}
            </button>

            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <ScooterLogo size="md" shape="circle" />
                <div className="min-w-0">
                  <h3 className={`truncate text-base font-bold tracking-tight ${primaryText}`}>
                    {selectedUnit.fullName}
                  </h3>
                  <p className={`truncate text-xs ${subtleText}`}>
                    {selectedUnit.sectionName || selectedUnit.username}
                    {' · '}
                    <span className={`font-semibold ${status.color}`}>
                      {status.label}
                    </span>
                  </p>
                </div>
              </div>

              {selectedUnit.phone ? (
                <a
                  href={`tel:${selectedUnit.phone}`}
                  aria-label={t('directionScootersCall')}
                  title={t('directionScootersCall')}
                  className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-colors motion-reduce:transition-none ${
                    isDark
                      ? 'border-white/15 bg-white/5 text-emerald-300 hover:bg-white/10'
                      : 'border-slate-200 bg-slate-50 text-emerald-700 hover:bg-slate-100'
                  }`}
                >
                  <Phone className="h-4 w-4" aria-hidden="true" />
                </a>
              ) : null}
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-2 sm:flex-nowrap">
              <button
                type="button"
                disabled={!selectedUnit.coordinates}
                onClick={() => {
                  if (selectedUnit.coordinates) {
                    mapRef.current?.panTo(
                      selectedUnit.coordinates.lat,
                      selectedUnit.coordinates.lng,
                      16
                    );
                    setSheetSnap('collapsed');
                  }
                }}
                className={`inline-flex min-h-[44px] flex-1 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors motion-reduce:transition-none disabled:opacity-40 cursor-pointer ${
                  isDark
                    ? 'bg-[#0b3a8f] text-white hover:bg-[#134cb5]'
                    : 'bg-[#0b3a8f] text-white hover:bg-[#092f75]'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('directionScootersCenterScooter')}
              </button>
              <button
                type="button"
                disabled={!trackData || trackData.points.length === 0}
                onClick={handleFitTrack}
                className={`inline-flex min-h-[44px] flex-1 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors motion-reduce:transition-none disabled:opacity-40 cursor-pointer ${
                  isDark
                    ? 'border-white/15 bg-white/5 text-slate-100 hover:bg-white/10'
                    : 'border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Route className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('directionScootersFitTrack')}
              </button>
            </div>
          </div>

          {/* Scrollable Body */}
          <div className={`flex-1 overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-0 divide-y ${dividerClass}`}>
            {/* Telemetry metrics */}
            <div className="grid grid-cols-3 gap-3 px-4 py-3.5">
              <div className="space-y-0.5">
                <span className={`inline-flex items-center gap-1 text-[11px] ${subtleText}`}>
                  <BattIcon className={`h-3.5 w-3.5 ${battery.color}`} aria-hidden="true" />
                  {t('directionScootersBattery')}
                </span>
                <p className={`text-lg font-bold tabular-nums ${battery.color}`}>
                  {battery.text}
                </p>
              </div>
              <div className="space-y-0.5">
                <span className={`inline-flex items-center gap-1 text-[11px] ${subtleText}`}>
                  <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('directionScootersSpeed')}
                </span>
                <p className={`text-lg font-bold tabular-nums ${primaryText}`}>
                  {Math.round(selectedUnit.currentSpeedKmh)}
                  <span className={`text-[11px] font-medium ${subtleText}`}> km/h</span>
                </p>
              </div>
              <div className="space-y-0.5">
                <span className={`inline-flex items-center gap-1 text-[11px] ${subtleText}`}>
                  <Signal className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('directionScootersSignal')}
                </span>
                <p className={`text-sm font-bold pt-1 ${primaryText}`}>
                  {getSignalLabel(selectedUnit.signalQuality)}
                </p>
              </div>
            </div>

            {/* Last GPS position */}
            <div className="px-4 py-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${primaryText}`}>
                  <MapPin
                    className={`h-3.5 w-3.5 ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                    aria-hidden="true"
                  />
                  {t('directionScootersLastPosition')}
                </span>
                <span className={`inline-flex items-center gap-1 text-[11px] tabular-nums ${subtleText}`}>
                  <Clock className="h-3 w-3" aria-hidden="true" />
                  {formatTime(gpsTime)}
                </span>
              </div>
              {selectedUnit.coordinates ? (
                <p className={`text-xs tabular-nums ${mutedText}`}>
                  {selectedUnit.coordinates.lat.toFixed(5)},{' '}
                  {selectedUnit.coordinates.lng.toFixed(5)}
                  {selectedUnit.gpsAccuracyM
                    ? ` · ${t('directionScootersAccuracy')} ±${Math.round(selectedUnit.gpsAccuracyM)}m`
                    : ''}
                  {selectedUnit.avgSpeedKmh > 0
                    ? ` · ${t('directionScootersAvgSpeed')} ${Math.round(selectedUnit.avgSpeedKmh)} km/h`
                    : ''}
                </p>
              ) : (
                <p className={`text-xs ${subtleText}`}>
                  {t('directionScootersNoGps')}
                </p>
              )}
            </div>

            {/* Daily GPS Track */}
            <div className="px-4 py-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${primaryText}`}>
                  <Route
                    className={`h-3.5 w-3.5 ${isDark ? 'text-emerald-400' : 'text-emerald-700'}`}
                    aria-hidden="true"
                  />
                  {t('directionScootersDailyTrack')}
                </span>
                {trackData?.date ? (
                  <span className={`text-[11px] tabular-nums ${subtleText}`}>
                    {trackData.date}
                  </span>
                ) : null}
              </div>

              {trackLoading ? (
                <p className={`text-xs ${subtleText}`}>
                  {t('directionScootersTrackLoading')}
                </p>
              ) : trackError ? (
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-xs ${isDark ? 'text-red-300' : 'text-red-700'}`}>
                    {trackError}
                  </p>
                  <button
                    type="button"
                    onClick={() => void fetchTrack(selectedUnit.userId)}
                    className={`text-xs font-semibold cursor-pointer ${
                      isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                    }`}
                  >
                    {t('directionRetry')}
                  </button>
                </div>
              ) : !trackData || trackData.stats.pointCount === 0 ? (
                <p className={`text-xs ${subtleText}`}>
                  {t('directionScootersTrackEmpty')}
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
                  <div>
                    <div className={`text-[11px] ${subtleText}`}>
                      {t('directionScootersTrackDistance')}
                    </div>
                    <div className={`text-sm font-bold tabular-nums ${primaryText}`}>
                      {trackData.stats.totalDistanceKm.toFixed(1)} km
                    </div>
                  </div>
                  <div>
                    <div className={`text-[11px] ${subtleText}`}>
                      {t('directionScootersTrackDuration')}
                    </div>
                    <div className={`text-sm font-bold tabular-nums ${primaryText}`}>
                      {formatDuration(trackData.stats.durationMinutes)}
                    </div>
                  </div>
                  <div>
                    <div className={`text-[11px] ${subtleText}`}>
                      {t('directionScootersTrackMaxSpeed')}
                    </div>
                    <div className={`text-sm font-bold tabular-nums ${primaryText}`}>
                      {Math.round(trackData.stats.maxSpeedKmh)} km/h
                    </div>
                  </div>
                  <div>
                    <div className={`text-[11px] ${subtleText}`}>
                      {t('directionScootersTrackPoints')}
                    </div>
                    <div className={`text-sm font-bold tabular-nums ${primaryText}`}>
                      {trackData.stats.pointCount}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Missions treated (from real statsSummary.scooterLeaderboard) */}
            <div className="px-4 py-3.5 space-y-2.5">
              <span className={`text-xs font-semibold ${primaryText}`}>
                {t('directionScootersMissions')}
              </span>
              {selectedStats ? (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <div className={`text-[11px] ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {t('directionScootersTreated')}
                    </div>
                    <div className={`text-lg font-bold tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {selectedStats.treatedCount}
                    </div>
                  </div>
                  <div>
                    <div className={`text-[11px] ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                      {t('directionScootersInProgress')}
                    </div>
                    <div className={`text-lg font-bold tabular-nums ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                      {selectedStats.inProgressCount}
                    </div>
                  </div>
                  <div>
                    <div className={`text-[11px] ${subtleText}`}>
                      {t('directionScootersOpen')}
                    </div>
                    <div className={`text-lg font-bold tabular-nums ${primaryText}`}>
                      {selectedStats.openCount}
                    </div>
                  </div>
                  <div>
                    <div className={`text-[11px] ${selectedStats.overdueCount > 0 ? (isDark ? 'text-red-300' : 'text-red-700') : subtleText}`}>
                      {t('directionScootersOverdue')}
                    </div>
                    <div className={`text-lg font-bold tabular-nums ${selectedStats.overdueCount > 0 ? (isDark ? 'text-red-300' : 'text-red-700') : primaryText}`}>
                      {selectedStats.overdueCount}
                    </div>
                  </div>
                </div>
              ) : (
                <p className={`text-xs ${subtleText}`}>
                  {t('directionScootersNoMissionsData')}
                </p>
              )}
            </div>

            {/* Assigned communes / CAs */}
            <div className="px-4 py-3.5 space-y-1.5">
              <span className={`text-xs font-semibold ${primaryText}`}>
                {t('directionScootersCommunes')}
              </span>
              {selectedStats && selectedStats.assignedCommunes.length > 0 ? (
                <p className={`text-xs leading-relaxed ${mutedText}`}>
                  {selectedStats.assignedCommunes.join(' · ')}
                </p>
              ) : selectedUnit.circonscriptions.length > 0 ? (
                <p className={`text-xs leading-relaxed ${mutedText}`}>
                  {selectedUnit.circonscriptions.join(' · ')}
                </p>
              ) : (
                <p className={`text-xs ${subtleText}`}>
                  {t('directionScootersNoCommunes')}
                </p>
              )}
            </div>
          </div>
        </div>
      );
    }

    // FLEET LIST VIEW
    return (
      <div className="flex h-full flex-col">
        <div className={`border-b px-4 py-2.5 space-y-2 ${dividerClass}`}>
          <div className="relative">
            <Search
              className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 start-3 ${subtleText}`}
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('directionScootersSearch')}
              aria-label={t('directionScootersSearch')}
              className={`min-h-[42px] w-full rounded-xl border ps-9 pe-3 text-xs focus:outline-none ${
                isDark
                  ? 'border-white/12 bg-white/[0.04] text-white placeholder:text-slate-400 focus:border-[#7aa7ff]'
                  : 'border-slate-200 bg-slate-50 text-slate-950 placeholder:text-slate-400 focus:border-[#0b3a8f]'
              }`}
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))] lg:pb-0">
          {filteredUnits.length === 0 ? (
            <p className={`p-6 text-center text-xs ${subtleText}`}>
              {t('directionScootersNoMatches')}
            </p>
          ) : (
            <ul className={`divide-y ${dividerClass}`}>
              {filteredUnits.map((unit) => {
                const status = getStatusMeta(unit.connectionState);
                const battery = getBatteryMeta(unit);
                const BattIcon = battery.Icon;
                const lb = leaderboardByUserId.get(unit.userId);
                return (
                  <li key={unit.userId} style={CONTENT_VISIBILITY_ITEM_STYLE}>
                    <button
                      type="button"
                      onClick={() => handleSelectUnit(unit)}
                      className={`flex min-h-[70px] w-full items-center gap-3 px-4 py-3 text-start transition-colors motion-reduce:transition-none cursor-pointer ${
                        isDark ? 'hover:bg-white/[0.06]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <ScooterLogo size="sm" shape="circle" />
                        <span
                          className={`absolute -bottom-0.5 -end-0.5 h-3 w-3 rounded-full ring-2 ${
                            isDark ? 'ring-[#081528]' : 'ring-white'
                          } ${status.dot}`}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`truncate text-sm font-semibold ${primaryText}`}>
                            {unit.fullName}
                          </span>
                          <span className={`shrink-0 text-[11px] font-semibold ${status.color}`}>
                            {status.label}
                          </span>
                        </div>
                        <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] tabular-nums ${subtleText}`}>
                          <span className={`inline-flex items-center gap-1 font-medium ${battery.color}`}>
                            <BattIcon className="h-3 w-3" aria-hidden="true" />
                            {battery.text}
                          </span>
                          <span>·</span>
                          <span>{Math.round(unit.currentSpeedKmh)} km/h</span>
                          <span>·</span>
                          <span>{formatTime(unit.gpsUpdatedAt || unit.lastSeenAt)}</span>
                          {lb ? (
                            <>
                              <span>·</span>
                              <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                                {lb.treatedCount} {t('directionScootersTreated').toLowerCase()}
                              </span>
                            </>
                          ) : null}
                        </div>
                      </div>

                      <ChevronRight
                        className={`h-4 w-4 shrink-0 ${subtleText} ${
                          dir === 'rtl' ? 'rotate-180' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="relative h-[calc(100dvh-3.5rem-58px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] lg:h-[calc(100dvh-4rem)] min-h-[460px] w-full overflow-hidden">
      {/* Full-Screen Live Map */}
      <OsMap
        ref={mapRef}
        center={[36.7538, 3.0588]}
        zoom={11}
        markers={markers}
        selectedMarkerId={selectedUserId !== null ? String(selectedUserId) : null}
        onMarkerClick={handleMarkerClick}
        tileLayer={tileLayer}
        zoomControl={false}
        accuracyCircle={accuracyCircle}
        routePoints={routePoints}
        className="h-full w-full"
      />

      {/* Top Floating HUD Strip (compact, single-row, translucent) */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[500] flex items-center justify-between gap-2 lg:start-[420px] lg:end-4">
        <div
          className={`no-scrollbar pointer-events-auto flex min-w-0 max-w-full flex-nowrap items-center gap-1 overflow-x-auto rounded-2xl border p-1 ${floatingBtn}`}
          role="group"
          aria-label={t('directionNavScooters')}
        >
          {(
            [
              {
                id: 'all' as const,
                label: t('directionScootersFilterAll'),
                count: summary?.totalFleet ?? units.length,
                icon: Navigation,
              },
              {
                id: 'online' as const,
                label: t('directionScootersFilterOnline'),
                count: onlineOrActiveCount,
                icon: Wifi,
              },
              {
                id: 'offline' as const,
                label: t('directionScootersFilterOffline'),
                count: summary?.offlineCount ?? 0,
                icon: WifiOff,
              },
            ]
          ).map((item) => {
            const active = statusFilter === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setStatusFilter(item.id)}
                aria-pressed={active}
                className={`inline-flex min-h-[38px] whitespace-nowrap shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                  active
                    ? 'bg-[#0b3a8f] text-white shadow-sm'
                    : isDark
                      ? 'text-slate-200 hover:bg-white/10'
                      : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">{item.label}</span>
                <span className="tabular-nums">{item.count}</span>
              </button>
            );
          })}
        </div>

        {/* Map Utility Controls */}
        <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={cycleLayer}
            title={layerLabel}
            aria-label={layerLabel}
            className={`inline-flex h-11 items-center gap-1.5 rounded-2xl border px-3 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${floatingBtn}`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">{layerLabel}</span>
          </button>
          <button
            type="button"
            onClick={handleRecenterFleet}
            title={t('directionScootersRecenter')}
            aria-label={t('directionScootersRecenter')}
            className={`inline-flex h-11 w-11 items-center justify-center rounded-2xl border transition-colors motion-reduce:transition-none cursor-pointer ${floatingBtn}`}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Desktop Floating Glass Side Panel */}
      <aside
        aria-label={t('directionNavScooters')}
        className={`hidden lg:flex lg:flex-col absolute start-4 top-3 bottom-4 z-[550] w-[388px] overflow-hidden rounded-2xl border ${glassPanel}`}
      >
        <div className={`flex items-center justify-between border-b px-4 py-3 ${dividerClass}`}>
          <div>
            <h2 className={`text-sm font-bold tracking-tight ${primaryText}`}>
              {t('directionNavScooters')}
            </h2>
            <p className={`text-[11px] tabular-nums ${subtleText}`}>
              {onlineOrActiveCount}/{summary?.totalFleet ?? units.length}{' '}
              {t('directionScootersFilterOnline').toLowerCase()}
              {summary?.lowBatteryCount
                ? ` · ${summary.lowBatteryCount} ${t('directionFleetLowBattery').toLowerCase()}`
                : ''}
            </p>
          </div>
          {summary?.avgBatteryLevel !== null && summary?.avgBatteryLevel !== undefined ? (
            <span className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums ${mutedText}`}>
              <Battery className="h-3.5 w-3.5" aria-hidden="true" />
              {Math.round(summary.avgBatteryLevel)}%
            </span>
          ) : null}
        </div>
        <div className="min-h-0 flex-1">{renderPanelContent()}</div>
      </aside>

      {/* Mobile Tactile Sliding Bottom Sheet */}
      <section
        aria-label={t('directionNavScooters')}
        style={{ height: SHEET_HEIGHT_VH[sheetSnap] }}
        className={`lg:hidden flex flex-col absolute inset-x-0 bottom-0 z-[550] overflow-hidden rounded-t-3xl border-t transition-[height] duration-300 ease-out motion-reduce:transition-none ${glassPanel}`}
      >
        {/* Drag Handle & Summary Header */}
        <div
          onPointerDown={onHandlePointerDown}
          onPointerUp={onHandlePointerUp}
          className={`flex shrink-0 touch-none flex-col items-center border-b px-4 pt-2 pb-2.5 select-none cursor-grab active:cursor-grabbing ${dividerClass}`}
        >
          <span
            className={`mb-2 h-1 w-10 rounded-full ${
              isDark ? 'bg-white/25' : 'bg-slate-300'
            }`}
            aria-hidden="true"
          />
          <div className="flex w-full items-center justify-between gap-2">
            <div className="min-w-0">
              <p className={`truncate text-sm font-bold tracking-tight ${primaryText}`}>
                {selectedUnit ? selectedUnit.fullName : t('directionNavScooters')}
              </p>
              <p className={`text-[11px] tabular-nums ${subtleText}`}>
                {onlineOrActiveCount}/{summary?.totalFleet ?? units.length}{' '}
                {t('directionScootersFilterOnline').toLowerCase()}
                {summary?.avgBatteryLevel !== null && summary?.avgBatteryLevel !== undefined
                  ? ` · ${Math.round(summary.avgBatteryLevel)}%`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSheetSnap((prev) =>
                  prev === 'collapsed' ? 'mid' : prev === 'mid' ? 'expanded' : 'collapsed'
                );
              }}
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              aria-label={
                sheetSnap === 'expanded'
                  ? t('directionScootersCollapsePanel')
                  : t('directionScootersExpandPanel')
              }
              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl cursor-pointer ${
                isDark ? 'bg-white/8 text-slate-200' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {sheetSnap === 'expanded' ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">{renderPanelContent()}</div>
      </section>
    </div>
  );
});
