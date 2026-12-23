import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
} from '../../types/anomaly';
import { parseFrDateToIso } from '../../utils/aggregateReport';
import { BeforeAfterSlider } from '../BeforeAfterSlider';
import { AuthImg } from '../ui';

interface CaSatelliteViewProps {
  circonscriptionId: CirconscriptionId;
  anomalies: AnomalyRecord[];
  canTreat: boolean;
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
        <circle cx="23" cy="23" r="18" fill="rgba(7,17,31,0.9)" stroke="rgba(148,163,184,0.28)" stroke-width="5"></circle>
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
  const size = large ? 40 : 32;
  const ringScale = isSelected ? 'box-shadow:0 0 0 3px #ffffff,0 6px 16px rgba(0,0,0,0.45);' : 'box-shadow:0 4px 12px rgba(0,0,0,0.4);';

  let svg = '';
  if (rec.status === 'treated') {
    svg = `
      <div class="ca-marker-enter" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;border-radius:999px;background:#059669;border:2px solid #ffffff;${ringScale}cursor:pointer;transition:transform 200ms ease;">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      </div>
    `;
  } else if (rec.status === 'in_progress') {
    svg = `
      <div class="ca-marker-enter" style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;border-radius:999px;background:#0284c7;border:2px solid #ffffff;${ringScale}cursor:pointer;transition:transform 200ms ease;">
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
        <svg width="${size}" height="${size}" viewBox="0 0 36 36" style="position:relative;filter:drop-shadow(0 3px 6px rgba(0,0,0,0.45));">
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
  darkMode,
  lang,
  onTreatRecord,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const satelliteLayerRef = useRef<L.TileLayer | null>(null);
  const roadsLayerRef = useRef<L.TileLayer | null>(null);
  const labelsLayerRef = useRef<L.TileLayer | null>(null);
  const planLayerRef = useRef<L.TileLayer | null>(null);

  const [tileMode, setTileMode] = useState<TileMode>('hybrid');
  const [statusFilter, setStatusFilter] = useState<'all' | AnomalyStatus>('all');
  const [communeFilter, setCommuneFilter] = useState<string>('');
  const [critiqueOnly, setCritiqueOnly] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(12);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const didInitialFitRef = useRef(false);

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === circonscriptionId) ?? null,
    [circonscriptionId]
  );

  const filtered = useMemo(() => {
    return anomalies.filter((a) => {
      if (!a.coordinates || !Number.isFinite(a.coordinates.lat) || !Number.isFinite(a.coordinates.lng)) {
        return false;
      }
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (communeFilter && a.commune !== communeFilter) return false;
      if (critiqueOnly && a.priority !== 'critique') return false;
      return true;
    });
  }, [anomalies, statusFilter, communeFilter, critiqueOnly]);

  const selectedRecord = useMemo(
    () => (selectedId ? anomalies.find((a) => a.id === selectedId) ?? null : null),
    [anomalies, selectedId]
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [36.7538, 3.0588],
      zoom: 12,
      minZoom: 9,
      maxZoom: 19,
      zoomControl: true,
      attributionControl: true,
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
    roadsLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
      { maxNativeZoom: 18, maxZoom: 19, pane: 'overlayPane' }
    );
    labelsLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
      { maxNativeZoom: 18, maxZoom: 19, pane: 'overlayPane' }
    );
    planLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        maxNativeZoom: 18,
        maxZoom: 19,
        attribution:
          'Tiles &copy; Esri &mdash; Source: Esri, HERE, Garmin, OpenStreetMap contributors',
      }
    );

    markerLayerRef.current = L.layerGroup().addTo(map);
    L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

    map.on('zoomend', () => {
      setZoomLevel(map.getZoom());
    });

    mapRef.current = map;
    const resizeTimer = window.setTimeout(() => map.invalidateSize(), 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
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

  // Fit bounds to CA points on initial load
  const fitAllPoints = () => {
    const map = mapRef.current;
    if (!map || filtered.length === 0) return;
    if (filtered.length === 1) {
      const p = filtered[0].coordinates!;
      map.setView([p.lat, p.lng], 15, { animate: true });
      return;
    }
    const bounds = L.latLngBounds(
      filtered.map((a) => [a.coordinates!.lat, a.coordinates!.lng] as [number, number])
    );
    map.fitBounds(bounds, { padding: [48, 48], maxZoom: 16, animate: true });
  };

  useEffect(() => {
    if (didInitialFitRef.current) return;
    if (filtered.length > 0 && mapRef.current) {
      didInitialFitRef.current = true;
      fitAllPoints();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered.length]);

  // Zoom-aware pixel proximity clustering & markers render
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
          zIndexOffset: rec.status === 'untreated' ? 200 : rec.status === 'in_progress' ? 100 : 0,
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
          zIndexOffset: rec.status === 'untreated' ? 200 : rec.status === 'in_progress' ? 100 : 0,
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
          map.fitBounds(bounds, { padding: [56, 56], maxZoom: 17, animate: true });
        });
        marker.addTo(layer);
      }
    }
  }, [filtered, zoomLevel, selectedId]);

  const panelCls = darkMode
    ? 'border-slate-800 bg-[#0f2036] text-slate-100'
    : 'border-slate-200 bg-white text-slate-900';
  const inputCls = darkMode
    ? 'border-slate-700 bg-[#07111f] text-slate-100 focus:border-sky-400'
    : 'border-slate-300 bg-white text-slate-900 focus:border-sky-600';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-500';

  const typeMeta = selectedRecord
    ? ANOMALY_TYPES.find((t) => t.id === selectedRecord.type)
    : null;

  return (
    <div className="space-y-4">
      {/* Compact Toolbar */}
      <div className={`flex flex-wrap items-center justify-between gap-3 border p-3.5 ${panelCls}`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className={`flex border ${darkMode ? 'border-slate-700 bg-[#07111f]' : 'border-slate-300 bg-slate-50'}`}>
            {(
              [
                { id: 'all', label: lang === 'ar' ? 'الكل' : 'Tous' },
                { id: 'untreated', label: lang === 'ar' ? 'غير معالج' : 'Non traités' },
                { id: 'in_progress', label: lang === 'ar' ? 'قيد المعالجة' : 'En cours' },
                { id: 'treated', label: lang === 'ar' ? 'معالج' : 'Traités' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-sky-600 text-white'
                    : darkMode
                      ? 'text-slate-300 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={communeFilter}
            onChange={(e) => setCommuneFilter(e.target.value)}
            aria-label={lang === 'ar' ? 'البلدية' : 'Commune'}
            className={`border px-2.5 py-1.5 text-xs focus:outline-none ${inputCls}`}
          >
            <option value="">{lang === 'ar' ? 'كل البلديات' : 'Toutes communes'}</option>
            {(caDef?.communeDetails ?? []).map((c) => (
              <option key={c.nameFr} value={c.nameFr}>
                {lang === 'ar' ? c.nameAr : c.nameFr}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setCritiqueOnly((p) => !p)}
            className={`border px-3 py-1.5 text-xs font-semibold transition-colors ${
              critiqueOnly
                ? 'border-red-500 bg-red-600 text-white'
                : darkMode
                  ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {lang === 'ar' ? 'حرجة فقط' : 'Critiques'}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className={`inline-flex items-center border ${darkMode ? 'border-slate-700 bg-[#07111f]' : 'border-slate-300 bg-slate-50'}`}>
            <Layers className="mx-2 h-3.5 w-3.5 opacity-70" />
            {(
              [
                { id: 'hybrid', label: lang === 'ar' ? 'هجين' : 'Hybride' },
                { id: 'satellite', label: lang === 'ar' ? 'قمر اصطناعي' : 'Satellite' },
                { id: 'plan', label: lang === 'ar' ? 'خريطة' : 'Plan' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setTileMode(m.id)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  tileMode === m.id
                    ? 'bg-slate-700 text-white'
                    : darkMode
                      ? 'text-slate-400 hover:text-white'
                      : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={fitAllPoints}
            className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold ${
              darkMode
                ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {lang === 'ar' ? 'توسيط' : 'Recentrer'}
          </button>
        </div>
      </div>

      {/* Map + Side Inspector Layout */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div
          className={`relative overflow-hidden border ${
            selectedRecord ? 'lg:col-span-8' : 'lg:col-span-12'
          } ${darkMode ? 'border-slate-800' : 'border-slate-300'}`}
        >
          <div
            ref={containerRef}
            className="h-[62vh] min-h-[420px] w-full bg-[#0b1829]"
          />

          {/* Compact Map Legend */}
          <div className="pointer-events-none absolute bottom-3 start-3 z-[400] flex flex-wrap items-center gap-3 border border-white/15 bg-[#07111f]/85 px-3 py-1.5 text-[11px] font-medium text-slate-100 backdrop-blur-sm">
            <span className="inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3 w-3 text-red-400" />
              {lang === 'ar' ? 'غير معالج' : 'Non traité'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3 w-3 text-sky-400" />
              {lang === 'ar' ? 'قيد المعالجة' : 'En cours'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3 w-3 text-emerald-400" />
              {lang === 'ar' ? 'معالج' : 'Traité'}
            </span>
            <span className="font-mono tabular-nums text-slate-300">
              {filtered.length} pt(s)
            </span>
          </div>
        </div>

        {/* Read-only Inspector Panel with BeforeAfterSlider + Direct Treat Action */}
        {selectedRecord && (
          <aside className={`flex flex-col border lg:col-span-4 ${panelCls}`}>
            <div
              className={`flex items-start justify-between gap-2 border-b px-4 py-3.5 ${
                darkMode ? 'border-slate-800' : 'border-slate-200'
              }`}
            >
              <div className="min-w-0">
                <p className="font-mono text-xs font-bold tabular-nums">
                  {selectedRecord.reference} · {selectedRecord.epic}
                </p>
                <p className="mt-0.5 text-sm font-bold">{selectedRecord.commune}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
                className={`border p-1.5 ${
                  darkMode ? 'border-slate-700 hover:bg-slate-800' : 'border-slate-200 hover:bg-slate-100'
                }`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              {selectedRecord.photoBefore && selectedRecord.photoAfter ? (
                <BeforeAfterSlider
                  beforeUrl={selectedRecord.photoBefore}
                  afterUrl={selectedRecord.photoAfter}
                  beforeLabel={lang === 'ar' ? 'قبل' : 'AVANT'}
                  afterLabel={lang === 'ar' ? 'بعد' : 'APRÈS'}
                />
              ) : (
                selectedRecord.photoBefore && (
                  <div className="relative h-52 overflow-hidden bg-slate-950">
                    <AuthImg
                      src={selectedRecord.photoBefore}
                      alt={selectedRecord.reference}
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute start-2 top-2 bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-white uppercase">
                      {lang === 'ar' ? 'قبل' : 'AVANT'}
                    </span>
                  </div>
                )
              )}

              <div className="space-y-2 text-xs">
                <p className="font-medium">{selectedRecord.location}</p>
                <p className={mutedCls}>
                  {lang === 'ar'
                    ? selectedRecord.domaineAr || typeMeta?.labelAr || selectedRecord.type
                    : typeMeta?.labelFr || selectedRecord.type}{' '}
                  · {selectedRecord.reportedAt} · {selectedRecord.priority}
                </p>
                {selectedRecord.coordinates && (
                  <a
                    href={`https://www.google.com/maps?q=${selectedRecord.coordinates.lat},${selectedRecord.coordinates.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-mono text-sky-400 hover:underline"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {selectedRecord.coordinates.lat.toFixed(5)},{' '}
                    {selectedRecord.coordinates.lng.toFixed(5)}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className={`border-t pt-3 ${darkMode ? 'border-slate-800' : 'border-slate-200'}`}>
                {selectedRecord.status === 'untreated' && canTreat ? (
                  <button
                    type="button"
                    onClick={() => onTreatRecord(selectedRecord)}
                    className="inline-flex w-full items-center justify-center gap-2 border border-emerald-500/60 bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {lang === 'ar'
                      ? 'معالجة (إضافة صورة بعد)'
                      : 'Traiter ce signalement'}
                  </button>
                ) : (
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {selectedRecord.status === 'treated' ? (
                      <>
                        <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        <span className="text-emerald-400">
                          {lang === 'ar' ? 'معالج ومعتمد' : 'Traité et validé'}
                        </span>
                      </>
                    ) : selectedRecord.status === 'in_progress' ? (
                      <>
                        <Clock className="h-4 w-4 text-sky-400" />
                        <span className="text-sky-400">
                          {lang === 'ar' ? 'قيد المعالجة' : 'En cours de traitement'}
                        </span>
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="h-4 w-4 text-red-400" />
                        <span className={mutedCls}>
                          {lang === 'ar' ? 'قراءة فقط' : 'Consultation seule'}
                        </span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
