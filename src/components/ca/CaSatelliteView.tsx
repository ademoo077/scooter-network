import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Crosshair,
  ExternalLink,
  Layers,
  List,
  MapPin,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { ANOMALY_DOMAINS } from '../../data/anomalyTaxonomy';
import type {
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
} from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { BeforeAfterSlider } from '../BeforeAfterSlider';
import { AuthImg } from '../ui';
import {
  buildAnomalyReadModel,
  getEpicColorClasses,
} from '../direction/directionHelpers';

interface CaSatelliteViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies: AnomalyRecord[];
  canTreat: boolean;
  focusRecordId?: string | null;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onTreatRecord: (record: AnomalyRecord) => void;
}

type TileMode = 'hybrid' | 'satellite' | 'plan';

interface ClusterGroup {
  id: string;
  lat: number;
  lng: number;
  items: AnomalyRecord[];
}

const CA_DEFAULT_CENTERS: Record<CirconscriptionId, [number, number]> = {
  sidi_mhamed: [36.7636, 3.0588],
  bab_el_oued: [36.7885, 3.0535],
  hussein_dey: [36.7423, 3.0956],
  bir_mourad_rais: [36.7347, 3.0472],
  el_harrach: [36.7219, 3.1375],
  bouzareah: [36.7897, 3.0169],
  draria: [36.7119, 2.9994],
  birtouta: [36.6458, 2.9972],
  zeralda: [36.7114, 2.8422],
  sidi_abdallah: [36.6833, 2.8667],
  cheraga: [36.7675, 2.9592],
  baraki: [36.6667, 3.0961],
  dar_el_beida: [36.7136, 3.2122],
  rouiba: [36.7381, 3.2806],
};

function isOverdue(rec: AnomalyRecord): boolean {
  if (rec.status === 'treated') return false;
  const iso = parseFrDateToIso(rec.reportedAt);
  if (!iso) return false;
  const ts = new Date(`${iso}T00:00:00Z`).getTime();
  if (!Number.isFinite(ts)) return false;
  const ageDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
  return ageDays >= 7;
}

function buildClusterSvgIcon(group: ClusterGroup): L.DivIcon {
  const untreated = group.items.filter((a) => a.status === 'untreated').length;
  const inProgress = group.items.filter((a) => a.status === 'in_progress').length;
  const treated = group.items.filter((a) => a.status === 'treated').length;
  const total = group.items.length;

  const r = 18;
  const c = 2 * Math.PI * r;
  const lenRed = (untreated / total) * c;
  const lenBlue = (inProgress / total) * c;
  const lenGreen = (treated / total) * c;

  const html = `
    <div class="ca-marker-enter" style="position:relative;width:46px;height:46px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
      <svg width="46" height="46" viewBox="0 0 46 46">
        <circle cx="23" cy="23" r="18" fill="rgba(7,17,31,0.92)" stroke="rgba(148,163,184,0.28)" stroke-width="5"></circle>
        ${untreated > 0 ? `<circle cx="23" cy="23" r="18" fill="none" stroke="#ef4444" stroke-width="5" stroke-dasharray="${lenRed} ${c}" stroke-dashoffset="0" transform="rotate(-90 23 23)"></circle>` : ''}
        ${inProgress > 0 ? `<circle cx="23" cy="23" r="18" fill="none" stroke="#38bdf8" stroke-width="5" stroke-dasharray="${lenBlue} ${c}" stroke-dashoffset="${-lenRed}" transform="rotate(-90 23 23)"></circle>` : ''}
        ${treated > 0 ? `<circle cx="23" cy="23" r="18" fill="none" stroke="#10b981" stroke-width="5" stroke-dasharray="${lenGreen} ${c}" stroke-dashoffset="${-(lenRed + lenBlue)}" transform="rotate(-90 23 23)"></circle>` : ''}
      </svg>
      <span style="position:absolute;color:#fff;font-family:'JetBrains Mono',monospace;font-size:12px;font-weight:800;font-variant-numeric:tabular-nums;">${total}</span>
    </div>
  `;

  return L.divIcon({
    html,
    className: 'ca-map-marker-wrapper',
    iconSize: [46, 46],
    iconAnchor: [23, 23],
  });
}

function buildSingleMarkerIcon(rec: AnomalyRecord, isSelected: boolean): L.DivIcon {
  const large = rec.status === 'untreated' && (rec.priority === 'critique' || isOverdue(rec));
  const size = isSelected ? Math.max(38, large ? 44 : 38) : large ? 40 : 32;
  const ringScale = isSelected
    ? 'box-shadow:0 0 0 3px #ffffff,0 0 0 6px rgba(14,165,233,0.75),0 6px 18px rgba(0,0,0,0.48);'
    : 'box-shadow:0 4px 12px rgba(0,0,0,0.4);';

  let svg = '';
  if (rec.status === 'treated') {
    svg = `
      <div class="ca-marker-enter" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;border-radius:999px;background:#059669;border:2px solid #ffffff;${ringScale}cursor:pointer;transition:transform 180ms ease;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </div>
    `;
  } else if (rec.status === 'in_progress') {
    svg = `
      <div class="ca-marker-enter" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;border-radius:999px;background:#0284c7;border:2px solid #ffffff;${ringScale}cursor:pointer;transition:transform 180ms ease;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="9"></circle>
          <polyline points="12 7 12 12 15 14"></polyline>
        </svg>
      </div>
    `;
  } else {
    svg = `
      <div class="ca-marker-enter" style="position:relative;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;cursor:pointer;">
        <span class="ca-alert-pulse-ring" style="position:absolute;inset:2px;border-radius:999px;background:rgba(239,68,68,0.45);pointer-events:none;"></span>
        <svg width="${size}" height="${size}" viewBox="0 0 36 36" style="position:relative;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.48));">
          <path d="M18 3 L34 31 L2 31 Z" fill="#dc2626" stroke="${isSelected ? '#fde047' : '#ffffff'}" stroke-width="2.4" stroke-linejoin="round"></path>
          <line x1="18" y1="13" x2="18" y2="21" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round"></line>
          <circle cx="18" cy="26" r="1.8" fill="#ffffff"></circle>
        </svg>
      </div>
    `;
  }

  return L.divIcon({
    html: svg,
    className: 'ca-map-marker-wrapper',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export const CaSatelliteView: React.FC<CaSatelliteViewProps> = ({
  circonscriptionId,
  anomalies,
  canTreat,
  focusRecordId = null,
  darkMode,
  lang,
  onTreatRecord,
}) => {
  const isAr = lang === 'ar';
  const rootRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);
  const roadsLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const planLayerRef = useRef<L.TileLayer | null>(null);

  const [tileMode, setTileMode] = useState<TileMode>('hybrid');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AnomalyStatus>('all');
  const [communeFilter, setCommuneFilter] = useState<string>('');
  const [epicFilter, setEpicFilter] = useState<string>('');
  const [critiqueOnly, setCritiqueOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true
  );
  const [listOpen, setListOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(12);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const didInitialFitRef = useRef(false);

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId) ?? null,
    [circonscriptionId]
  );

  const geoAnomalies = useMemo(
    () =>
      anomalies.filter(
        (a) =>
          Boolean(a.coordinates) &&
          Number.isFinite(a.coordinates!.lat) &&
          Number.isFinite(a.coordinates!.lng) &&
          !(a.coordinates!.lat === 0 && a.coordinates!.lng === 0)
      ),
    [anomalies]
  );

  const unlocatedCount = anomalies.length - geoAnomalies.length;

  const availableEpics = useMemo(() => {
    const set = new Set<string>();
    for (const a of geoAnomalies) {
      if (a.epic) set.add(a.epic);
    }
    return Array.from(set).sort();
  }, [geoAnomalies]);

  const statusCounts = useMemo(() => {
    const untreated = geoAnomalies.filter((a) => a.status === 'untreated').length;
    const inProgress = geoAnomalies.filter((a) => a.status === 'in_progress').length;
    const treated = geoAnomalies.filter((a) => a.status === 'treated').length;
    return {
      all: geoAnomalies.length,
      untreated,
      in_progress: inProgress,
      treated,
    };
  }, [geoAnomalies]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return geoAnomalies.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (communeFilter && a.commune !== communeFilter) return false;
      if (epicFilter && a.epic !== epicFilter) return false;
      if (critiqueOnly && a.priority !== 'critique') return false;
      if (q) {
        const rm = buildAnomalyReadModel(a, ANOMALY_DOMAINS, ANOMALY_TYPES, isAr);
        const hay = `${rm.domainLabel} ${rm.subTypeLabel} ${a.commune} ${a.location ?? ''} ${a.epic} ${a.domaineAr ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [geoAnomalies, statusFilter, communeFilter, epicFilter, critiqueOnly, searchQuery, isAr]);

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (communeFilter ? 1 : 0) +
    (epicFilter ? 1 : 0) +
    (critiqueOnly ? 1 : 0) +
    (searchQuery.trim() ? 1 : 0);

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCommuneFilter('');
    setEpicFilter('');
    setCritiqueOnly(false);
  };

  const selectedIndex = useMemo(
    () => (selectedId ? filtered.findIndex((a) => a.id === selectedId) : -1),
    [filtered, selectedId]
  );

  const selectedRecord = useMemo(
    () => (selectedId ? anomalies.find((a) => a.id === selectedId) ?? null : null),
    [anomalies, selectedId]
  );

  const focusOnRecord = useCallback((rec: AnomalyRecord) => {
    setSelectedId(rec.id);
    if (mapRef.current && rec.coordinates) {
      const targetZoom = Math.max(mapRef.current.getZoom(), 16);
      mapRef.current.flyTo([rec.coordinates.lat, rec.coordinates.lng], targetZoom, {
        duration: 0.45,
      });
    }
  }, []);

  // Auto-focus a specific record jumped to from the CA Registry
  useEffect(() => {
    if (!focusRecordId) return;
    const target = geoAnomalies.find((a) => a.id === focusRecordId);
    if (!target) return;
    didInitialFitRef.current = true;
    const timer = window.setTimeout(() => {
      focusOnRecord(target);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [focusRecordId, geoAnomalies, focusOnRecord]);

  const handleNavigate = (dir: -1 | 1) => {
    if (filtered.length === 0) return;
    const nextIdx =
      selectedIndex < 0
        ? 0
        : (selectedIndex + dir + filtered.length) % filtered.length;
    focusOnRecord(filtered[nextIdx]);
  };

  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      window.setTimeout(() => mapRef.current?.invalidateSize(), 150);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter = CA_DEFAULT_CENTERS[circonscriptionId] ?? [36.7538, 3.0588];
    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 13,
      minZoom: 9,
      maxZoom: 19,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

    satelliteLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxNativeZoom: 18,
        maxZoom: 19,
        attribution:
          'Imagery &copy; Esri, Maxar, Earthstar Geographics, GIS User Community',
      }
    );
    roadsLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      { maxNativeZoom: 18, maxZoom: 19, pane: 'overlayPane' }
    );
    labelsLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxNativeZoom: 18, maxZoom: 19, pane: 'overlayPane' }
    );
    planLayerRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });

    markerLayerRef.current = L.layerGroup().addTo(map);

    map.on('zoomend', () => {
      setZoomLevel(map.getZoom());
    });

    mapRef.current = map;

    let disposed = false;
    const safeInvalidate = () => {
      if (disposed || !mapRef.current) return;
      const el = mapRef.current.getContainer?.();
      if (!el || !el.isConnected) return;
      mapRef.current.invalidateSize({ animate: false });
    };

    const resizeObserver = new ResizeObserver(safeInvalidate);
    resizeObserver.observe(containerRef.current);
    const resizeTimer = window.setTimeout(safeInvalidate, 180);

    return () => {
      disposed = true;
      window.clearTimeout(resizeTimer);
      resizeObserver.disconnect();
      mapRef.current = null;
      const internalMap = map as L.Map & {
        _animatingZoom?: boolean;
        _mapPane?: HTMLElement;
        _proxy?: HTMLElement;
      };
      internalMap._animatingZoom = false;
      try {
        map.stop();
        map.off();
      } catch {
        // Ignore teardown races if map pane was already detached
      }
      if (internalMap._proxy?.parentNode) {
        internalMap._proxy.parentNode.removeChild(internalMap._proxy);
      }
      if (internalMap._mapPane) {
        try {
          map.remove();
        } catch {
          // Ignore teardown races
        }
      }
      markerLayerRef.current = null;
      satelliteLayerRef.current = null;
      roadsLayerRef.current = null;
      labelsLayerRef.current = null;
      planLayerRef.current = null;
    };
  }, []);

  // Switch tile layers
  useEffect(() => {
    const map = mapRef.current;
    const sat = satelliteLayerRef.current;
    const roads = roadsLayerRef.current;
    const labels = labelsLayerRef.current;
    const plan = planLayerRef.current;
    if (!map || !sat || !roads || !labels || !plan) return;

    [sat, roads, labels, plan].forEach((layer) => {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    });

    if (tileMode === 'satellite') {
      sat.addTo(map);
    } else if (tileMode === 'hybrid') {
      sat.addTo(map);
      roads.addTo(map);
      labels.addTo(map);
    } else {
      plan.addTo(map);
    }
  }, [tileMode]);

  const fitAllPoints = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    if (filtered.length === 0) {
      const center = CA_DEFAULT_CENTERS[circonscriptionId] ?? [36.7538, 3.0588];
      map.setView(center, 13, { animate: true });
      return;
    }
    if (filtered.length === 1) {
      const p = filtered[0].coordinates!;
      map.setView([p.lat, p.lng], 16, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(
      filtered.map((a) => [a.coordinates!.lat, a.coordinates!.lng] as [number, number])
    );
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    const paddingTopLeft: [number, number] = isMobile
      ? [28, 128]
      : isAr
        ? [56, 68]
        : [344, 68];
    const paddingBottomRight: [number, number] = isMobile
      ? [28, 88]
      : isAr
        ? [344, 84]
        : [56, 84];
    map.fitBounds(bounds, {
      paddingTopLeft,
      paddingBottomRight,
      maxZoom: 16,
      animate: true,
    });
  }, [filtered, isAr, circonscriptionId]);

  useEffect(() => {
    if (didInitialFitRef.current) return;
    if (filtered.length > 0 && mapRef.current) {
      didInitialFitRef.current = true;
      fitAllPoints();
    }
  }, [filtered.length, fitAllPoints]);

  // Render zoom-aware clusters and markers
  useEffect(() => {
    const map = mapRef.current;
    const layer = markerLayerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const shouldCluster = zoomLevel < 16 && filtered.length > 1;

    if (!shouldCluster) {
      for (const rec of filtered) {
        const pos = rec.coordinates!;
        const marker = L.marker([pos.lat, pos.lng], {
          icon: buildSingleMarkerIcon(rec, rec.id === selectedId),
          zIndexOffset:
            rec.id === selectedId
              ? 400
              : rec.status === 'untreated'
                ? 200
                : rec.status === 'in_progress'
                  ? 100
                  : 0,
        });
        marker.on('click', () => {
          setSelectedId(rec.id);
        });
        marker.addTo(layer);
      }
      return;
    }

    const groups: ClusterGroup[] = [];
    const radiusPx = 44;
    for (const rec of filtered) {
      const pt = map.latLngToContainerPoint([rec.coordinates!.lat, rec.coordinates!.lng]);
      let target: ClusterGroup | null = null;
      for (const g of groups) {
        const gPt = map.latLngToContainerPoint([g.lat, g.lng]);
        const dist = Math.hypot(pt.x - gPt.x, pt.y - gPt.y);
        if (dist <= radiusPx) {
          target = g;
          break;
        }
      }
      if (target) {
        const n = target.items.length;
        target.lat = (target.lat * n + rec.coordinates!.lat) / (n + 1);
        target.lng = (target.lng * n + rec.coordinates!.lng) / (n + 1);
        target.items.push(rec);
      } else {
        groups.push({
          id: rec.id,
          lat: rec.coordinates!.lat,
          lng: rec.coordinates!.lng,
          items: [rec],
        });
      }
    }

    for (const g of groups) {
      if (g.items.length === 1) {
        const rec = g.items[0];
        const marker = L.marker([g.lat, g.lng], {
          icon: buildSingleMarkerIcon(rec, rec.id === selectedId),
          zIndexOffset:
            rec.id === selectedId
              ? 400
              : rec.status === 'untreated'
                ? 200
                : rec.status === 'in_progress'
                  ? 100
                  : 0,
        });
        marker.on('click', () => setSelectedId(rec.id));
        marker.addTo(layer);
      } else {
        const marker = L.marker([g.lat, g.lng], {
          icon: buildClusterSvgIcon(g),
          zIndexOffset: 250,
        });
        marker.on('click', () => {
          const bounds = L.latLngBounds(
            g.items.map((a) => [a.coordinates!.lat, a.coordinates!.lng] as [number, number])
          );
          map.fitBounds(bounds, { padding: [72, 72], maxZoom: 17, animate: true });
        });
        marker.addTo(layer);
      }
    }
  }, [filtered, zoomLevel, selectedId]);

  const glassCls = darkMode
    ? 'border-white/15 bg-[#07111f]/82 text-slate-100 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.65)] backdrop-blur-md'
    : 'border-slate-300/80 bg-white/88 text-[#0b1b33] shadow-[0_12px_28px_-10px_rgba(11,27,51,0.28)] backdrop-blur-md';
  const inputCls = darkMode
    ? 'border-slate-700/80 bg-[#0d1d31]/90 text-slate-100 placeholder:text-slate-400 focus:border-sky-400'
    : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-[#0b3a8f]';
  const dividerCls = darkMode ? 'border-white/10' : 'border-slate-200';
  const mutedCls = darkMode ? 'text-slate-300/80' : 'text-slate-600';
  const btnIdleCls = darkMode
    ? 'border-slate-700/80 bg-[#0d1d31]/75 text-slate-200 hover:bg-slate-800/90 hover:text-white'
    : 'border-slate-200 bg-white/90 text-slate-700 hover:bg-slate-100 hover:text-slate-900';

  const typeMeta = selectedRecord
    ? ANOMALY_TYPES.find((t) => t.id === selectedRecord.type)
    : null;

  return (
    <div
      ref={rootRef}
      dir={isAr ? 'rtl' : 'ltr'}
      className={`relative w-full overflow-hidden ${
        darkMode ? 'bg-[#0b1829]' : 'bg-[#e8edf5]'
      } ${
        isFullscreen
          ? 'h-screen'
          : 'h-[calc(100dvh-3.5rem-58px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[440px] lg:h-[calc(100dvh-4rem)]'
      }`}
    >
      {/* Edge-to-edge full-screen Leaflet Map */}
      <div ref={containerRef} className="h-full w-full" />

      {/* UNIFIED FLOATING TOP HUD: stacks cleanly on mobile (< sm), opposite corners on desktop */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-[400] flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        {/* TOP-START: CA Title + Collapsible Filter Panel */}
        <div className="flex w-full flex-col gap-2 sm:w-[320px] sm:shrink-0">
          <div className={`pointer-events-auto rounded-2xl border ${glassCls}`}>
            {/* Compact header bar */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-extrabold tracking-tight">
                  {caDef?.label ?? circonscriptionId}
                </p>
                <p className={`text-[11px] font-medium tabular-nums ${mutedCls}`}>
                  {filtered.length}/{geoAnomalies.length}{' '}
                  {isAr ? 'نقطة محددة' : 'point(s) géolocalisé(s)'}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    title={isAr ? 'إعادة ضبط' : 'Réinitialiser'}
                    className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-semibold transition ${
                      darkMode
                        ? 'border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                        : 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span className="tabular-nums">{activeFilterCount}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFiltersOpen((v) => !v)}
                  aria-expanded={filtersOpen}
                  aria-label={isAr ? 'تصفية الخريطة' : 'Afficher ou masquer les filtres'}
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${btnIdleCls}`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span className="sm:inline">{isAr ? 'تصفية' : 'Filtres'}</span>
                  {filtersOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>

          {/* Collapsible Floating Filter Body */}
          {filtersOpen && (
            <div className={`space-y-2.5 border-t px-3.5 py-3 ${dividerCls}`}>
              {/* Search */}
              <div className="relative">
                <Search className={`pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedCls}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    isAr
                      ? 'بحث (مرجع، بلدية، موقع...)'
                      : 'Rechercher (réf., commune, lieu...)'
                  }
                  className={`w-full rounded-lg border py-1.5 pe-7 ps-8 text-xs focus:outline-none ${inputCls}`}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={isAr ? 'مسح' : 'Effacer'}
                    className={`absolute end-2 top-1/2 -translate-y-1/2 cursor-pointer ${mutedCls} hover:opacity-100`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Status segmented grid with counts */}
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      id: 'all',
                      label: isAr ? 'الكل' : 'Tous',
                      count: statusCounts.all,
                      activeCls: 'border-sky-500 bg-sky-600 text-white',
                    },
                    {
                      id: 'untreated',
                      label: isAr ? 'غير معالج' : 'Non traités',
                      count: statusCounts.untreated,
                      activeCls: 'border-red-500 bg-red-600 text-white',
                    },
                    {
                      id: 'in_progress',
                      label: isAr ? 'قيد المعالجة' : 'En cours',
                      count: statusCounts.in_progress,
                      activeCls: 'border-sky-500 bg-sky-700 text-white',
                    },
                    {
                      id: 'treated',
                      label: isAr ? 'معالج' : 'Traités',
                      count: statusCounts.treated,
                      activeCls: 'border-emerald-500 bg-emerald-600 text-white',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setStatusFilter(opt.id)}
                    className={`flex cursor-pointer items-center justify-between gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                      statusFilter === opt.id ? opt.activeCls : btnIdleCls
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    <span className="font-mono text-[10.5px] tabular-nums opacity-90">
                      {opt.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Commune & EPIC dropdowns */}
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={communeFilter}
                  onChange={(e) => setCommuneFilter(e.target.value)}
                  aria-label={isAr ? 'البلدية' : 'Commune'}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium focus:outline-none ${inputCls}`}
                >
                  <option value="">{isAr ? 'كل البلديات' : 'Communes'}</option>
                  {(caDef?.communeDetails ?? []).map((c) => (
                    <option key={c.nameFr} value={c.nameFr}>
                      {isAr ? c.nameAr : c.nameFr}
                    </option>
                  ))}
                </select>
                <select
                  value={epicFilter}
                  onChange={(e) => setEpicFilter(e.target.value)}
                  aria-label="EPIC"
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium focus:outline-none ${inputCls}`}
                >
                  <option value="">{isAr ? 'كل الهيئات' : 'Tous EPIC'}</option>
                  {availableEpics.map((ep) => (
                    <option key={ep} value={ep}>
                      {ep}
                    </option>
                  ))}
                </select>
              </div>

              {/* Critical toggle + quick list button */}
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCritiqueOnly((p) => !p)}
                  className={`flex-1 cursor-pointer rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    critiqueOnly
                      ? 'border-red-500 bg-red-600 text-white'
                      : btnIdleCls
                  }`}
                >
                  {isAr ? 'حرجة فقط' : 'Critiques uniquement'}
                </button>
                <button
                  type="button"
                  onClick={() => setListOpen((p) => !p)}
                  className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                    listOpen
                      ? 'border-sky-500 bg-sky-600 text-white'
                      : btnIdleCls
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  <span>{isAr ? 'القائمة' : 'Liste'}</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Floating Quick Jump List */}
        {listOpen && (
          <div className={`pointer-events-auto max-h-[42dvh] overflow-hidden rounded-2xl border ${glassCls}`}>
            <div className={`flex items-center justify-between border-b px-3.5 py-2 ${dividerCls}`}>
              <span className="text-[11px] font-bold">
                {isAr ? `النقاط الظاهرة (${filtered.length})` : `Points affichés (${filtered.length})`}
              </span>
              <button
                type="button"
                onClick={() => setListOpen(false)}
                aria-label={isAr ? 'إغلاق القائمة' : 'Fermer la liste'}
                className={`cursor-pointer rounded p-1 ${mutedCls} hover:opacity-100`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div
              className={`max-h-[34dvh] divide-y overflow-y-auto ${
                darkMode ? 'divide-white/10' : 'divide-slate-200/80'
              }`}
            >
              {filtered.length === 0 ? (
                <p className={`px-3.5 py-6 text-center text-xs ${mutedCls}`}>
                  {isAr ? 'لا توجد نقاط مطابقة.' : 'Aucun point correspondant.'}
                </p>
              ) : (
                filtered.map((rec) => {
                  const active = rec.id === selectedId;
                  const rm = buildAnomalyReadModel(rec, ANOMALY_DOMAINS, ANOMALY_TYPES, isAr);
                  const epicTone = getEpicColorClasses(rec.epic, darkMode);
                  return (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => focusOnRecord(rec)}
                      className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-start transition ${
                        active
                          ? darkMode
                            ? 'bg-sky-500/20'
                            : 'bg-sky-50'
                          : darkMode
                            ? 'hover:bg-white/5'
                            : 'hover:bg-slate-100/80'
                      }`}
                    >
                      <span
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                          rec.status === 'treated'
                            ? 'bg-emerald-500'
                            : rec.status === 'in_progress'
                              ? 'bg-sky-500'
                              : 'bg-red-500'
                        }`}
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`inline-flex shrink-0 items-center rounded border px-1.5 py-0.5 text-[9.5px] font-bold tracking-wide ${epicTone.badge}`}
                          >
                            {rm.epicLabel}
                          </span>
                          <span dir="auto" className="truncate text-[11px] font-bold">
                            {rm.subTypeLabel || rm.domainLabel || rec.commune}
                          </span>
                        </div>
                        <p dir="auto" className={`truncate text-[11px] ${mutedCls}`}>
                          {rec.commune}
                          {rec.location ? ` — ${rec.location}` : ''}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

        {/* TOP-END: Layer Switcher + Recenter + Fullscreen */}
        <div className="pointer-events-auto flex w-full items-center justify-between gap-1.5 sm:w-auto sm:justify-end">
          <div className={`inline-flex items-center overflow-hidden rounded-xl border p-0.5 ${glassCls}`}>
            <Layers className="mx-1.5 hidden h-3.5 w-3.5 opacity-70 sm:block" />
            {(
              [
                { id: 'hybrid', label: isAr ? 'هجين' : 'Hybride' },
                { id: 'satellite', label: isAr ? 'قمر' : 'Satellite' },
                { id: 'plan', label: isAr ? 'خريطة' : 'Plan' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setTileMode(m.id)}
                className={`min-h-8 cursor-pointer rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition ${
                  tileMode === m.id
                    ? 'bg-sky-600 text-white'
                    : darkMode
                      ? 'text-slate-300 hover:bg-white/10 hover:text-white'
                      : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={fitAllPoints}
              title={isAr ? 'توسيط على كل النقاط' : 'Recentrer sur tous les points'}
              aria-label={isAr ? 'توسيط' : 'Recentrer'}
              className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition ${glassCls}`}
            >
              <Crosshair className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
              aria-label={isFullscreen ? 'Quitter le plein écran' : 'Plein écran'}
              className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border transition ${glassCls}`}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* FLOATING BOTTOM-START LEGEND */}
      <div
        className={`pointer-events-none absolute bottom-4 start-3 z-[400] hidden flex-wrap items-center gap-3 rounded-xl border px-3 py-1.5 text-[11px] font-semibold sm:flex ${glassCls}`}
      >
        <span className="inline-flex items-center gap-1.5">
          <AlertTriangle className="h-3 w-3 text-red-500" />
          {isAr ? 'غير معالج' : 'Non traité'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-3 w-3 text-sky-500" />
          {isAr ? 'قيد المعالجة' : 'En cours'}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
          {isAr ? 'معالج' : 'Traité'}
        </span>
        {unlocatedCount > 0 && (
          <span className={`font-mono text-[10.5px] tabular-nums ${mutedCls}`}>
            · +{unlocatedCount} {isAr ? 'دون إحداثيات' : 'sans GPS'}
          </span>
        )}
      </div>

      {/* Empty state floating notice */}
      {filtered.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[390] flex -translate-y-1/2 justify-center px-4">
          <div className={`pointer-events-auto max-w-sm rounded-2xl border px-5 py-4 text-center ${glassCls}`}>
            <p className="text-sm font-bold">
              {isAr
                ? 'لا توجد نقاط مطابقة للتصفية'
                : 'Aucun signalement géolocalisé'}
            </p>
            <p className={`mt-1 text-xs ${mutedCls}`}>
              {isAr
                ? 'جرّب تعديل معايير البحث أو إعادة ضبط التصفية.'
                : 'Ajustez vos filtres ou réinitialisez la vue pour afficher tous les points.'}
            </p>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={resetFilters}
                className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isAr ? 'إعادة ضبط الفلاتر' : 'Réinitialiser les filtres'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* FLOATING OVERLAY INSPECTOR (never resizes/squishes the map) */}
      {selectedRecord && (
        <aside
          className={`ca-enter absolute inset-x-3 bottom-3 z-[450] flex max-h-[60dvh] flex-col overflow-hidden rounded-2xl border sm:inset-x-auto sm:bottom-auto sm:end-3 sm:top-16 sm:max-h-[calc(100%-5rem)] sm:w-[356px] ${glassCls}`}
        >
          <div className={`flex items-start justify-between gap-2 border-b px-4 py-3 ${dividerCls}`}>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10.5px] font-bold tracking-wide ${getEpicColorClasses(selectedRecord.epic, darkMode).badge}`}
                >
                  {selectedRecord.epic || '—'}
                </span>
                {selectedIndex >= 0 && filtered.length > 1 && (
                  <span className={`font-mono text-[10.5px] tabular-nums ${mutedCls}`}>
                    {selectedIndex + 1}/{filtered.length}
                  </span>
                )}
              </div>
              <p className="mt-1 truncate text-sm font-bold">{selectedRecord.commune}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {filtered.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => handleNavigate(-1)}
                    aria-label={isAr ? 'السابق' : 'Précédent'}
                    className={`cursor-pointer rounded-lg border p-1.5 transition ${btnIdleCls}`}
                  >
                    <ChevronLeft className={`h-3.5 w-3.5 ${isAr ? 'rotate-180' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate(1)}
                    aria-label={isAr ? 'التالي' : 'Suivant'}
                    className={`cursor-pointer rounded-lg border p-1.5 transition ${btnIdleCls}`}
                  >
                    <ChevronRight className={`h-3.5 w-3.5 ${isAr ? 'rotate-180' : ''}`} />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label={isAr ? 'إغلاق' : 'Fermer'}
                className={`cursor-pointer rounded-lg border p-1.5 transition ${btnIdleCls}`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {selectedRecord.photoBefore && selectedRecord.photoAfter ? (
              <div
                className={`overflow-hidden rounded-xl border ${
                  darkMode ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <BeforeAfterSlider
                  beforeUrl={selectedRecord.photoBefore}
                  afterUrl={selectedRecord.photoAfter}
                  beforeLabel={isAr ? 'قبل' : 'AVANT'}
                  afterLabel={isAr ? 'بعد' : 'APRÈS'}
                />
              </div>
            ) : (
              selectedRecord.photoBefore && (
                <div
                  className={`relative h-44 overflow-hidden rounded-xl border ${
                    darkMode
                      ? 'border-white/10 bg-slate-950'
                      : 'border-slate-200 bg-[#eef2f8]'
                  }`}
                >
                  <AuthImg
                    src={selectedRecord.photoBefore}
                    alt={selectedRecord.commune}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute start-2 top-2 rounded bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                    {isAr ? 'قبل' : 'AVANT'}
                  </span>
                </div>
              )
            )}

            {(() => {
              const selRm = buildAnomalyReadModel(
                selectedRecord,
                ANOMALY_DOMAINS,
                ANOMALY_TYPES,
                isAr
              );
              return (
                <div className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-snug">
                    {selRm.domainLabel && (
                      <span dir="auto" className={mutedCls}>
                        {selRm.domainLabel}
                      </span>
                    )}
                    {selRm.domainLabel && selRm.subTypeLabel && (
                      <span aria-hidden="true" className={mutedCls}>·</span>
                    )}
                    <span dir="auto" className="font-bold">
                      {selRm.subTypeLabel || typeMeta?.labelFr || selectedRecord.type}
                    </span>
                  </div>
                  <p dir="auto" className="font-medium leading-snug">
                    {selectedRecord.location}
                  </p>
                  <p className={`tabular-nums ${mutedCls}`}>
                    {selRm.dateLabel} · {selectedRecord.priority}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                    {selRm.mapsUrl && selRm.gpsLabel && (
                      <a
                        href={selRm.mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        dir="ltr"
                        className={`inline-flex items-center gap-1 font-mono tabular-nums hover:underline ${
                          darkMode ? 'text-sky-400' : 'text-[#0b3a8f]'
                        }`}
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        {selRm.gpsLabel}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {selRm.safeSourceUrl && (
                      <a
                        href={selRm.safeSourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`inline-flex items-center gap-1 font-semibold hover:underline ${
                          darkMode ? 'text-sky-400' : 'text-[#0b3a8f]'
                        }`}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {isAr ? 'رابط المنشور' : 'Lien source'}
                      </a>
                    )}
                  </div>
                </div>
              );
            })()}

            <div className={`border-t pt-3 ${dividerCls}`}>
              {(selectedRecord.status === 'untreated' ||
                selectedRecord.status === 'in_progress') &&
              canTreat ? (
                <button
                  type="button"
                  onClick={() => onTreatRecord(selectedRecord)}
                  className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {isAr
                    ? 'معالجة (إضافة صورة بعد)'
                    : 'Traiter (ajouter photo APRÈS)'}
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                  {selectedRecord.status === 'treated' ? (
                    <span
                      className={`inline-flex items-center gap-1.5 ${
                        darkMode ? 'text-emerald-400' : 'text-emerald-700'
                      }`}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {isAr ? 'معالج ومعتمد' : 'Traité et validé'}
                    </span>
                  ) : selectedRecord.status === 'in_progress' ? (
                    <span
                      className={`inline-flex items-center gap-1.5 ${
                        darkMode ? 'text-sky-400' : 'text-sky-700'
                      }`}
                    >
                      <Clock className="h-4 w-4" />
                      {isAr ? 'قيد المعالجة' : 'En cours'}
                    </span>
                  ) : (
                    <span className={`inline-flex items-center gap-1.5 ${mutedCls}`}>
                      <AlertTriangle className="h-4 w-4 text-red-500" />
                      {isAr ? 'قراءة فقط' : 'Consultation seule'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onTreatRecord(selectedRecord)}
                    className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${btnIdleCls}`}
                  >
                    {isAr ? 'تفاصيل' : 'Détails'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
};
