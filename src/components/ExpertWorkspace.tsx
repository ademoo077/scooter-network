import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Compass,
  Crosshair,
  Eye,
  Layers3,
  MapPin,
  Plus,
  Radio,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  AnomalyRecord,
  ScooterTelemetrySnapshot,
  ScooterTelemetryUnit,
  WeekId,
} from '../types/anomaly';
import {
  ExpertTelemetryPanel,
  type TrackReplayState,
} from './ExpertTelemetryPanel';
import { AnomalyModalPrefill } from './NewAnomalyModal';
import { FieldTreatmentModal } from './FieldTreatmentModal';
import { OsMapMarker } from './OsMap';
import { SatellitePointsNoirsView } from './SatellitePointsNoirsView';
import { Button, Card, StatCard } from './ui';
import { SCOOTER_LOGO_SRC } from './ScooterLogo';
import { WilayaLogo } from './WilayaLogo';

type QueueFilter = 'incomplete' | 'missing_gps' | 'missing_after' | 'untreated' | 'all';

interface ExpertWorkspaceProps {
  weekId: WeekId;
  weekLabel: string;
  anomalies: AnomalyRecord[];
  onRefresh: () => Promise<void>;
  onToggleStatus: (id: string) => void;
  onAssignCoordinates: (
    id: string,
    coords: { lat: number; lng: number },
    placeId?: string
  ) => void;
  onOpenNewWithLocation: (prefill: AnomalyModalPrefill) => void;
  onOpenDetails?: (record: AnomalyRecord) => void;
}

function hasAfterPhoto(a: AnomalyRecord): boolean {
  return Boolean(a.photoAfter || (a.photosApres && a.photosApres.length > 0));
}

export const ExpertWorkspace: React.FC<ExpertWorkspaceProps> = ({
  weekId,
  weekLabel,
  anomalies,
  onRefresh,
  onToggleStatus,
  onAssignCoordinates,
  onOpenNewWithLocation,
  onOpenDetails,
}) => {
  const [scopeMode, setScopeMode] = useState<'week' | 'all'>('week');
  const [refreshing, setRefreshing] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [treatmentId, setTreatmentId] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('incomplete');
  const [queueSearch, setQueueSearch] = useState('');
  const [scooterFilterUser, setScooterFilterUser] = useState<{
    userId: number;
    fullName: string;
  } | null>(null);
  const [showAllQueue, setShowAllQueue] = useState(false);

  const [fleetSnapshot, setFleetSnapshot] =
    useState<ScooterTelemetrySnapshot | null>(null);
  const [trackReplay, setTrackReplay] = useState<TrackReplayState | null>(null);
  const [focusedPoint, setFocusedPoint] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);

  const mapSectionRef = useRef<HTMLDivElement | null>(null);
  const queueSectionRef = useRef<HTMLDivElement | null>(null);

  const scopedAnomalies = useMemo(
    () =>
      scopeMode === 'week'
        ? anomalies.filter((a) => a.week === weekId)
        : anomalies,
    [anomalies, scopeMode, weekId]
  );

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleFocusScooter = useCallback((unit: ScooterTelemetryUnit) => {
    if (!unit.coordinates) return;
    setFocusedPoint((prev) => ({
      lat: unit.coordinates!.lat,
      lng: unit.coordinates!.lng,
      zoom: 15,
      seq: (prev?.seq ?? 0) + 1,
    }));
    mapSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const handleFilterByScooter = useCallback((unit: ScooterTelemetryUnit) => {
    setScooterFilterUser({ userId: unit.userId, fullName: unit.fullName });
    setQueueFilter('all');
    setShowAllQueue(true);
    queueSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, []);

  const openCountByUserId = useMemo(() => {
    const counts: Record<number, number> = {};
    for (const a of scopedAnomalies) {
      if (a.status === 'treated') continue;
      if (a.assignedTo) {
        counts[a.assignedTo] = (counts[a.assignedTo] ?? 0) + 1;
      }
    }
    return counts;
  }, [scopedAnomalies]);

  const activeRoutePoints = useMemo(() => {
    if (!trackReplay?.visible || trackReplay.points.length < 2) return undefined;
    return trackReplay.points.map((pt) => ({ lat: pt.lat, lng: pt.lng }));
  }, [trackReplay]);

  const scooterMapMarkers = useMemo<OsMapMarker[]>(() => {
    const markers: OsMapMarker[] = [];
    if (fleetSnapshot) {
      for (const u of fleetSnapshot.units) {
        if (!u.coordinates) continue;
        markers.push({
          id: `scooter-${u.userId}`,
          lat: u.coordinates.lat,
          lng: u.coordinates.lng,
          label: `Scooter ${u.fullName} · ${u.batteryLevel !== null ? `${u.batteryLevel}%` : '—'} · ${u.avgSpeedKmh.toFixed(1)} km/h${
            u.gpsAccuracyM ? ` · GPS ±${u.gpsAccuracyM} m` : ''
          }`,
          color: u.connectionState === 'offline' ? 'amber' : 'blue',
          badge: 'S',
          iconUrl: SCOOTER_LOGO_SRC,
        });
      }
    }

    if (trackReplay?.visible && trackReplay.points.length > 0) {
      const first = trackReplay.points[0];
      const last = trackReplay.points[trackReplay.points.length - 1];
      markers.push({
        id: `track-start-${trackReplay.userId}`,
        lat: first.lat,
        lng: first.lng,
        label: `Départ trajet · ${trackReplay.scooterName} (${new Date(first.recordedAt).toLocaleTimeString('fr-DZ', { hour: '2-digit', minute: '2-digit' })})`,
        color: 'teal',
        badge: 'D',
      });
      if (trackReplay.points.length > 1) {
        markers.push({
          id: `track-end-${trackReplay.userId}`,
          lat: last.lat,
          lng: last.lng,
          label: `Fin trajet · ${trackReplay.scooterName} (${new Date(last.recordedAt).toLocaleTimeString('fr-DZ', { hour: '2-digit', minute: '2-digit' })})`,
          color: 'red',
          badge: 'F',
        });
      }
      if (
        trackReplay.activeIndex !== null &&
        trackReplay.points[trackReplay.activeIndex]
      ) {
        const cur = trackReplay.points[trackReplay.activeIndex];
        markers.push({
          id: `track-cursor-${trackReplay.userId}`,
          lat: cur.lat,
          lng: cur.lng,
          label: `Relecture · ${trackReplay.scooterName} · ${new Date(cur.recordedAt).toLocaleTimeString('fr-DZ', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} · ${cur.speedKmh.toFixed(1)} km/h`,
          color: 'blue',
          badge: '▶',
        });
      }
    }

    return markers;
  }, [fleetSnapshot, trackReplay]);

  const stats = useMemo(() => {
    const total = scopedAnomalies.length;
    const withGps = scopedAnomalies.filter((a) => Boolean(a.coordinates)).length;
    const withAfter = scopedAnomalies.filter((a) => hasAfterPhoto(a)).length;
    const withoutAfter = total - withAfter;
    const gpsPct = total > 0 ? Math.round((withGps / total) * 100) : 100;
    const afterPct = total > 0 ? Math.round((withAfter / total) * 100) : 100;
    return {
      total,
      withGps,
      withoutGps: total - withGps,
      withAfter,
      withoutAfter,
      gpsPct,
      afterPct,
    };
  }, [scopedAnomalies]);

  const filteredQueue = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    const list = scopedAnomalies.filter((a) => {
      if (
        scooterFilterUser &&
        a.assignedTo !== scooterFilterUser.userId &&
        a.treatedBy !== scooterFilterUser.userId
      ) {
        return false;
      }
      const missingGps = !a.coordinates;
      const missingAfter = !hasAfterPhoto(a);
      if (queueFilter === 'incomplete' && !missingGps && !missingAfter) {
        return false;
      }
      if (queueFilter === 'missing_gps' && !missingGps) return false;
      if (queueFilter === 'missing_after' && !missingAfter) return false;
      if (queueFilter === 'untreated' && a.status === 'treated') return false;
      if (q) {
        const hay = `${a.reference} ${a.commune} ${a.location} ${a.epic} ${a.assignedToName || ''} ${a.treatedByName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const aMissing = (a.coordinates ? 0 : 2) + (hasAfterPhoto(a) ? 0 : 1);
      const bMissing = (b.coordinates ? 0 : 2) + (hasAfterPhoto(b) ? 0 : 1);
      if (bMissing !== aMissing) return bMissing - aMissing;
      return b.reference.localeCompare(a.reference);
    });
    return sorted;
  }, [scopedAnomalies, scooterFilterUser, queueFilter, queueSearch]);

  const visibleQueue = showAllQueue
    ? filteredQueue
    : filteredQueue.slice(0, 30);

  const treatmentRecord = useMemo(
    () => anomalies.find((a) => a.id === treatmentId) || null,
    [anomalies, treatmentId]
  );

  const activePeriodLabel =
    scopeMode === 'week'
      ? weekLabel
      : `Toutes les semaines (${anomalies.length} dossiers)`;

  return (
    <div className="space-y-5">
      {/* Hero Banner with high-contrast white typography */}
      <section className="ui-hero relative overflow-hidden rounded-[var(--radius-card)] p-4 sm:p-6 text-white shadow-3">
        <div className="pointer-events-none absolute -end-16 -top-20 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <WilayaLogo size="md" className="hidden sm:inline-flex mt-0.5 ring-white/30" />
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white/75">
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span>Nav Expert · Supervision terrain &amp; télémétrie</span>
              </div>
              <h2 className="mt-1 font-display text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Localisation, preuves &amp; flotte en direct
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-white/80">
                Complétez la position sur carte (détection automatique de la rue),
                ajoutez la photo APRÈS et pilotez les scooters sur le terrain.{' '}
                <span className="font-semibold text-white">
                  Périmètre : {activePeriodLabel}.
                </span>
              </p>
            </div>
          </div>

          <div className="flex w-full lg:w-auto flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-white/20 bg-white/10 p-1 backdrop-blur-xs"
              role="group"
              aria-label="Périmètre temporel Nav Expert"
            >
              <button
                type="button"
                onClick={() => setScopeMode('week')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  scopeMode === 'week'
                    ? 'bg-white text-primary-solid shadow-xs'
                    : 'text-white/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                Semaine {weekId}
              </button>
              <button
                type="button"
                onClick={() => setScopeMode('all')}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  scopeMode === 'all'
                    ? 'bg-white text-primary-solid shadow-xs'
                    : 'text-white/85 hover:bg-white/10 hover:text-white'
                }`}
              >
                Tout ({anomalies.length})
              </button>
            </div>

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshing}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-white/25 bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/20 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>Actualiser</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenNewWithLocation({})}
              className="inline-flex w-full sm:w-auto justify-center min-h-9 items-center gap-1.5 rounded-[var(--radius-control)] bg-white px-3.5 text-xs font-bold text-primary-solid shadow-sm hover:bg-white/90 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Nouveau signalement</span>
            </button>
          </div>
        </div>

        <div className="relative mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-white/15 pt-2.5 text-[11px] text-white/75">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Layers3 className="h-3.5 w-3.5 text-white/90" />
            CARTO + Esri · OpenStreetMap Alger (16)
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            Couverture GPS : <strong className="text-white">{stats.gpsPct}%</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">
            Photos APRÈS : <strong className="text-white">{stats.afterPct}%</strong>
          </span>
        </div>
      </section>

      {/* Interactive KPI Cards that filter queue or jump to map */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={
            scopeMode === 'week'
              ? `Dossiers · ${weekId}`
              : 'Dossiers · Tous cumulés'
          }
          value={stats.total}
          hint="Afficher tous les dossiers dans la file"
          icon={<Radio className="h-4 w-4" />}
          tone="primary"
          delay={0.02}
          active={queueFilter === 'all' && !scooterFilterUser}
          onClick={() => {
            setScooterFilterUser(null);
            setQueueFilter('all');
            queueSectionRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'nearest',
            });
          }}
        />
        <StatCard
          label="Position GPS renseignée"
          value={stats.withGps}
          hint={`${stats.gpsPct}% cartographiables`}
          icon={<Crosshair className="h-4 w-4" />}
          tone="emerald"
          progress={stats.gpsPct}
          delay={0.06}
          onClick={() => {
            mapSectionRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'start',
            });
          }}
        />
        <StatCard
          label="Sans coordonnées GPS"
          value={stats.withoutGps}
          hint="Filtrer la file : à placer sur carte"
          icon={<MapPin className="h-4 w-4" />}
          tone={stats.withoutGps > 0 ? 'amber' : 'emerald'}
          delay={0.1}
          active={queueFilter === 'missing_gps'}
          onClick={() => {
            setQueueFilter((prev) =>
              prev === 'missing_gps' ? 'incomplete' : 'missing_gps'
            );
            queueSectionRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'nearest',
            });
          }}
        />
        <StatCard
          label="Photo APRÈS présente"
          value={stats.withAfter}
          hint={`${stats.withoutAfter} dossier(s) sans photo APRÈS`}
          icon={<Camera className="h-4 w-4" />}
          tone="primary"
          progress={stats.afterPct}
          delay={0.14}
          active={queueFilter === 'missing_after'}
          onClick={() => {
            setQueueFilter((prev) =>
              prev === 'missing_after' ? 'incomplete' : 'missing_after'
            );
            queueSectionRef.current?.scrollIntoView({
              behavior: 'smooth',
              block: 'nearest',
            });
          }}
        />
      </section>

      <ExpertTelemetryPanel
        onSnapshotChange={setFleetSnapshot}
        onFocusScooter={handleFocusScooter}
        onFilterByScooter={handleFilterByScooter}
        onTrackReplayChange={setTrackReplay}
        openCountByUserId={openCountByUserId}
      />

      {/* Map + Completion Queue without nested double-cards */}
      <div
        ref={mapSectionRef}
        className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px] items-start"
      >
        <div className="min-w-0">
          <SatellitePointsNoirsView
            embedded
            weekLabel={activePeriodLabel}
            anomalies={scopedAnomalies}
            focusedAnomalyId={focusedId}
            onClearFocusedAnomaly={() => setFocusedId(null)}
            extraMarkers={scooterMapMarkers}
            routePoints={activeRoutePoints}
            focusedPoint={focusedPoint}
            onToggleStatus={onToggleStatus}
            onAssignCoordinates={onAssignCoordinates}
            onOpenNewWithLocation={onOpenNewWithLocation}
          />
        </div>

        <Card ref={queueSectionRef} className="min-w-0 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                <Crosshair className="h-4 w-4 text-primary" />
                <span>File de complétion</span>
              </h3>
              <p className="text-[11px] text-muted">
                {filteredQueue.length} dossier(s) affiché(s)
              </p>
            </div>
            <span
              className={`font-mono-tabular text-xs font-bold ${
                filteredQueue.length > 0 ? 'text-amber' : 'text-emerald'
              }`}
            >
              {filteredQueue.length > 0 ? `${filteredQueue.length}` : 'À jour'}
            </span>
          </div>

          {scooterFilterUser && (
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-primary/30 bg-primary/8 px-2.5 py-1.5 text-[11px] font-semibold text-primary">
              <span className="truncate">
                Scooter : {scooterFilterUser.fullName}
              </span>
              <button
                type="button"
                onClick={() => setScooterFilterUser(null)}
                aria-label="Retirer le filtre scooter"
                className="rounded p-0.5 hover:bg-primary/15 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Queue Search & Filter Tabs */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={queueSearch}
                onChange={(e) => setQueueSearch(e.target.value)}
                placeholder="Référence, commune, rue…"
                className="w-full min-h-9 rounded-[var(--radius-control)] border border-line bg-canvas-soft pe-3 ps-8 text-xs text-ink placeholder:text-muted focus:border-primary focus:bg-surface focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar sm:flex-wrap">
              {(
                [
                  { id: 'incomplete', label: 'À compléter' },
                  { id: 'missing_gps', label: 'Sans GPS' },
                  { id: 'missing_after', label: 'Sans photo APRÈS' },
                  { id: 'untreated', label: 'Ouverts' },
                  { id: 'all', label: 'Tous' },
                ] as { id: QueueFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQueueFilter(tab.id)}
                  className={`shrink-0 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    queueFilter === tab.id
                      ? 'border-primary bg-primary text-white'
                      : 'border-line bg-canvas-soft text-muted hover:text-ink'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredQueue.length === 0 ? (
            <div className="rounded-[var(--radius-control)] border border-emerald/25 bg-emerald/10 p-4 text-center text-xs font-semibold text-emerald">
              <CheckCircle2 className="mx-auto mb-1.5 h-5 w-5" />
              Aucun dossier ne correspond à ce filtre.
            </div>
          ) : (
            <>
              <ul className="max-h-[520px] space-y-2 overflow-y-auto pe-1">
                {visibleQueue.map((item) => {
                  const missingGps = !item.coordinates;
                  const missingAfter = !hasAfterPhoto(item);
                  const isFocused = focusedId === item.id;
                  return (
                    <li
                      key={item.id}
                      className={`rounded-[var(--radius-control)] border p-2.5 transition ${
                        isFocused
                          ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/30'
                          : 'border-line bg-surface hover:border-primary/35'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-mono-tabular text-xs font-bold text-ink">
                          {item.reference}
                        </span>
                        <span className="flex items-center gap-2 text-[11px] font-semibold">
                          {missingGps && (
                            <span className="text-amber">GPS manquant</span>
                          )}
                          {missingAfter && (
                            <span className="text-ruby">Photo APRÈS</span>
                          )}
                          {!missingGps && !missingAfter && (
                            <span className="text-emerald">Complet</span>
                          )}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-ink">
                        {item.commune} · {item.location}
                      </p>
                      <p className="mt-0.5 truncate text-[10px] text-muted">
                        {item.epic} ·{' '}
                        {item.status === 'treated' ? 'Traité' : 'Non traité'}
                        {item.assignedToName ? ` · ${item.assignedToName}` : ''}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => setTreatmentId(item.id)}
                        >
                          <Camera className="h-3.5 w-3.5" />
                          <span>Compléter</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setFocusedId(item.id);
                            mapSectionRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                          }}
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          <span>Carte</span>
                        </Button>
                        {onOpenDetails && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onOpenDetails(item)}
                            title="Ouvrir la fiche complète"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Détails</span>
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>

              {filteredQueue.length > 30 && (
                <button
                  type="button"
                  onClick={() => setShowAllQueue((v) => !v)}
                  className="w-full rounded-[var(--radius-control)] border border-line bg-canvas-soft py-2 text-xs font-semibold text-primary hover:bg-surface cursor-pointer"
                >
                  {showAllQueue
                    ? 'Réduire la liste (30 max)'
                    : `Afficher tous les dossiers (${filteredQueue.length})`}
                </button>
              )}
            </>
          )}
        </Card>
      </div>

      <FieldTreatmentModal
        record={treatmentRecord}
        onClose={() => setTreatmentId(null)}
        onSaved={() => onRefresh()}
      />
    </div>
  );
};
