import L, { LatLngBoundsExpression, Map as LeafletMap } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Check, X, createElement as createLucideSvg, type IconNode } from 'lucide';
import { Maximize2, Minimize2 } from 'lucide-react';
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export type OsmTileLayer = 'plan' | 'hybrid' | 'satellite';

export interface OsMapMarker {
  id: string;
  lat: number;
  lng: number;
  label: string;
  color?: 'red' | 'teal' | 'emerald' | 'blue' | 'amber';
  badge?: string;
  iconUrl?: string;
  glyph?: OsMapMarkerGlyph;
}

export type OsMapMarkerGlyph = 'check' | 'x';

export interface OsMapHeatCircle {
  lat: number;
  lng: number;
  count: number;
  radiusMeters?: number;
}

export interface OsMapHandle {
  panTo: (lat: number, lng: number, zoom?: number) => void;
  fitBounds: (points: { lat: number; lng: number }[]) => void;
  invalidateSize: () => void;
  getMap: () => LeafletMap | null;
}

interface OsMapProps {
  center?: [number, number];
  zoom?: number;
  minZoom?: number;
  maxBounds?: LatLngBoundsExpression;
  markers?: OsMapMarker[];
  selectedMarkerId?: string | null;
  onMarkerClick?: (marker: OsMapMarker) => void;
  pickEnabled?: boolean;
  onPick?: (lat: number, lng: number) => void;
  tileLayer?: OsmTileLayer;
  zoomControl?: boolean;
  accuracyCircle?: { lat: number; lng: number; radiusMeters: number } | null;
  routePoints?: { lat: number; lng: number }[];
  heatCircles?: OsMapHeatCircle[];
  allowFullscreen?: boolean;
  className?: string;
}

const GLYPH_ICONS: Record<OsMapMarkerGlyph, IconNode> = { check: Check, x: X };
const glyphSvgCache = new Map<OsMapMarkerGlyph, string>();

function glyphSvg(glyph: OsMapMarkerGlyph): string {
  let svg = glyphSvgCache.get(glyph);
  if (!svg) {
    svg = createLucideSvg(GLYPH_ICONS[glyph], {
      width: 15,
      height: 15,
      'stroke-width': 3.25,
      'aria-hidden': 'true',
    }).outerHTML;
    glyphSvgCache.set(glyph, svg);
  }
  return svg;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c
  );
}

export const OsMap = forwardRef<OsMapHandle, OsMapProps>(function OsMap(
  {
    center = [36.7538, 3.0588],
    zoom = 11,
    minZoom = 5,
    maxBounds,
    markers = [],
    selectedMarkerId = null,
    onMarkerClick,
    pickEnabled = false,
    onPick,
    tileLayer = 'hybrid',
    zoomControl = true,
    accuracyCircle = null,
    routePoints = [],
    heatCircles = [],
    allowFullscreen = false,
    className = '',
  },
  ref
) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const heatLayerRef = useRef<L.LayerGroup | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const planLayerRef = useRef<L.TileLayer | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);
  const roadsOverlayRef = useRef<L.TileLayer | null>(null);
  const labelsOverlayRef = useRef<L.TileLayer | null>(null);
  const onPickRef = useRef(onPick);
  const pickEnabledRef = useRef(pickEnabled);
  const onMarkerClickRef = useRef(onMarkerClick);
  const initialViewRef = useRef({ center, zoom });
  const [isFullscreen, setIsFullscreen] = useState(false);

  onPickRef.current = onPick;
  pickEnabledRef.current = pickEnabled;
  onMarkerClickRef.current = onMarkerClick;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: initialViewRef.current.center,
      zoom: initialViewRef.current.zoom,
      minZoom,
      maxBounds,
      maxBoundsViscosity: 0.85,
      zoomControl,
      attributionControl: true,
      worldCopyJump: false,
    });

    planLayerRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    satelliteLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        maxNativeZoom: 18,
        maxZoom: 19,
        attribution:
          'Imagery &copy; Esri, Maxar, Earthstar Geographics, GIS User Community',
      }
    );
    roadsOverlayRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      {
        maxNativeZoom: 18,
        maxZoom: 19,
        pane: 'overlayPane',
      }
    );
    labelsOverlayRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      {
        maxNativeZoom: 18,
        maxZoom: 19,
        pane: 'overlayPane',
      }
    );

    L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

    map.on('click', (event: L.LeafletMouseEvent) => {
      if (!pickEnabledRef.current) return;
      onPickRef.current?.(event.latlng.lat, event.latlng.lng);
    });

    heatLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    let disposed = false;
    const safeInvalidate = () => {
      if (disposed || !mapRef.current) return;
      const el = mapRef.current.getContainer?.();
      if (!el || !el.isConnected) return;
      mapRef.current.invalidateSize({ animate: false });
    };

    const timer = window.setTimeout(safeInvalidate, 120);
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(safeInvalidate)
        : null;
    observer?.observe(containerRef.current);

    return () => {
      disposed = true;
      window.clearTimeout(timer);
      observer?.disconnect();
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
      routeLayerRef.current = null;
      heatLayerRef.current = null;
      accuracyCircleRef.current = null;
      planLayerRef.current = null;
      satelliteLayerRef.current = null;
      roadsOverlayRef.current = null;
      labelsOverlayRef.current = null;
    };
    // The map is created once; later prop changes are applied via dedicated effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const plan = planLayerRef.current;
    const satellite = satelliteLayerRef.current;
    const roads = roadsOverlayRef.current;
    const labels = labelsOverlayRef.current;
    if (!map || !plan || !satellite || !roads || !labels) return;

    if (tileLayer === 'satellite') {
      if (!map.hasLayer(satellite)) map.addLayer(satellite);
      if (map.hasLayer(plan)) map.removeLayer(plan);
      if (map.hasLayer(roads)) map.removeLayer(roads);
      if (map.hasLayer(labels)) map.removeLayer(labels);
    } else if (tileLayer === 'hybrid') {
      if (!map.hasLayer(satellite)) map.addLayer(satellite);
      if (!map.hasLayer(roads)) map.addLayer(roads);
      if (!map.hasLayer(labels)) map.addLayer(labels);
      if (map.hasLayer(plan)) map.removeLayer(plan);
    } else {
      if (!map.hasLayer(plan)) map.addLayer(plan);
      if (map.hasLayer(satellite)) map.removeLayer(satellite);
      if (map.hasLayer(roads)) map.removeLayer(roads);
      if (map.hasLayer(labels)) map.removeLayer(labels);
    }
  }, [tileLayer]);

  useEffect(() => {
    const layer = heatLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const h of heatCircles) {
      const intensity = Math.min(1, Math.max(0.25, h.count / 5));
      const outerRadius = h.radiusMeters ?? Math.min(450, 140 + h.count * 35);
      L.circle([h.lat, h.lng], {
        radius: outerRadius,
        color: '#e11d48',
        weight: 0,
        fillColor: h.count >= 3 ? '#e11d48' : '#f59e0b',
        fillOpacity: 0.16 + intensity * 0.22,
        interactive: false,
      }).addTo(layer);
      L.circle([h.lat, h.lng], {
        radius: Math.round(outerRadius * 0.45),
        weight: 0,
        fillColor: '#e11d48',
        fillOpacity: 0.28 + intensity * 0.25,
        interactive: false,
      }).addTo(layer);
    }
  }, [heatCircles]);

  useEffect(() => {
    const layer = routeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (routePoints.length >= 2) {
      const latlngs = routePoints.map((p) => [p.lat, p.lng] as [number, number]);
      L.polyline(latlngs, {
        color: '#ffffff',
        weight: 6,
        opacity: 0.75,
        interactive: false,
      }).addTo(layer);
      L.polyline(latlngs, {
        color: '#0f766e',
        weight: 3.5,
        opacity: 0.95,
        dashArray: '8 6',
        interactive: false,
      }).addTo(layer);
    }
  }, [routePoints]);

  useEffect(() => {
    const layer = markerLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const marker of markers) {
      const isSelected = marker.id === selectedMarkerId;
      const icon = marker.iconUrl
        ? L.divIcon({
            className: 'osm-pin-wrapper',
            html: `<div class="osm-pin-avatar osm-pin-avatar--${marker.color ?? 'blue'}${isSelected ? ' osm-pin-avatar--selected' : ''}"><img src="${escapeHtml(marker.iconUrl)}" alt="${escapeHtml(marker.label)}" /></div>`,
            iconSize: [34, 34],
            iconAnchor: [17, 17],
            tooltipAnchor: [0, -18],
          })
        : marker.glyph
          ? L.divIcon({
            className: 'osm-pin-wrapper',
            html: `<div class="osm-pin-stack"><div class="osm-pin osm-pin--${marker.color ?? 'red'}${isSelected ? ' osm-pin--selected' : ''}"><span class="osm-pin-glyph">${glyphSvg(marker.glyph)}</span></div>${marker.badge ? `<span class="osm-pin-count">${escapeHtml(String(marker.badge))}</span>` : ''}</div>`,
            iconSize: [30, 38],
            iconAnchor: [15, 36],
            tooltipAnchor: [0, -26],
          })
          : L.divIcon({
            className: 'osm-pin-wrapper',
            html: `<div class="osm-pin osm-pin--${marker.color ?? 'red'}${isSelected ? ' osm-pin--selected' : ''}">${marker.badge ? `<span>${escapeHtml(String(marker.badge))}</span>` : ''}</div>`,
            iconSize: [30, 38],
            iconAnchor: [15, 36],
            tooltipAnchor: [0, -26],
          });
      const leafletMarker = L.marker([marker.lat, marker.lng], { icon });
      leafletMarker.bindTooltip(escapeHtml(marker.label), {
        direction: 'top',
        offset: [0, -6],
        opacity: 1,
      });
      leafletMarker.on('click', () => onMarkerClickRef.current?.(marker));
      layer.addLayer(leafletMarker);
    }
  }, [markers, selectedMarkerId]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (accuracyCircleRef.current) {
      accuracyCircleRef.current.remove();
      accuracyCircleRef.current = null;
    }
    if (accuracyCircle && accuracyCircle.radiusMeters > 0) {
      accuracyCircleRef.current = L.circle(
        [accuracyCircle.lat, accuracyCircle.lng],
        {
          radius: Math.min(Math.max(accuracyCircle.radiusMeters, 12), 400),
          color: '#1d4ed8',
          weight: 1.5,
          opacity: 0.55,
          fillColor: '#3b82f6',
          fillOpacity: 0.14,
          interactive: false,
        }
      ).addTo(map);
    }
  }, [accuracyCircle]);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.style.cursor = pickEnabled ? 'crosshair' : '';
    }
  }, [pickEnabled]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      mapRef.current?.invalidateSize();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isFullscreen]);

  useImperativeHandle(
    ref,
    () => ({
      panTo: (lat, lng, nextZoom) => {
        const map = mapRef.current;
        if (!map) return;
        map.panTo([lat, lng], { animate: true });
        if (typeof nextZoom === 'number') map.setZoom(nextZoom);
      },
      fitBounds: (points) => {
        const map = mapRef.current;
        if (!map || points.length === 0) return;
        const bounds = L.latLngBounds(
          points.map((p) => [p.lat, p.lng] as [number, number])
        );
        map.fitBounds(bounds.pad(0.25), { maxZoom: 17 });
      },
      invalidateSize: () => mapRef.current?.invalidateSize(),
      getMap: () => mapRef.current,
    }),
    []
  );

  return (
    <div
      ref={wrapperRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-[9500] h-dvh w-screen bg-slate-900'
          : `relative z-0 h-full w-full ${className}`
      }
    >
      <div ref={containerRef} className="osm-map h-full w-full" />
      {allowFullscreen && (
        <button
          type="button"
          onClick={() => setIsFullscreen((v) => !v)}
          title={isFullscreen ? 'Réduire la carte' : 'Agrandir la carte'}
          aria-label={isFullscreen ? 'Réduire la carte' : 'Agrandir la carte'}
          className={`absolute end-2.5 z-[600] inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface/92 text-ink shadow-md backdrop-blur-sm hover:bg-surface cursor-pointer ${
            isFullscreen
              ? 'bottom-[calc(2rem+env(safe-area-inset-bottom))]'
              : 'bottom-8'
          }`}
        >
          {isFullscreen ? (
            <Minimize2 className="h-4 w-4" />
          ) : (
            <Maximize2 className="h-4 w-4" />
          )}
        </button>
      )}
    </div>
  );
});
