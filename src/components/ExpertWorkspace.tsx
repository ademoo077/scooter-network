import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  Layers3,
  MapPin,
  Radio,
  Sparkles,
} from 'lucide-react';
import {
  AnomalyRecord,
  ScooterTelemetrySnapshot,
  ScooterTelemetryUnit,
} from '../types/anomaly';
import { ExpertTelemetryPanel } from './ExpertTelemetryPanel';
import { AnomalyModalPrefill } from './NewAnomalyModal';
import { FieldTreatmentModal } from './FieldTreatmentModal';
import { OsMapMarker } from './OsMap';
import { SatellitePointsNoirsView } from './SatellitePointsNoirsView';
import { Button, Card, StatCard } from './ui';
import { SCOOTER_LOGO_SRC } from './ScooterLogo';
import { WilayaLogo } from './WilayaLogo';

interface ExpertWorkspaceProps {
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
}

export const ExpertWorkspace: React.FC<ExpertWorkspaceProps> = ({
  weekLabel,
  anomalies,
  onRefresh,
  onToggleStatus,
  onAssignCoordinates,
  onOpenNewWithLocation,
}) => {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [treatmentId, setTreatmentId] = useState<string | null>(null);
  const [fleetSnapshot, setFleetSnapshot] =
    useState<ScooterTelemetrySnapshot | null>(null);
  const [focusedPoint, setFocusedPoint] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    seq: number;
  } | null>(null);
  const mapCardRef = useRef<HTMLDivElement | null>(null);

  const handleFocusScooter = useCallback((unit: ScooterTelemetryUnit) => {
    if (!unit.coordinates) return;
    setFocusedPoint((prev) => ({
      lat: unit.coordinates!.lat,
      lng: unit.coordinates!.lng,
      zoom: 15,
      seq: (prev?.seq ?? 0) + 1,
    }));
    mapCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  const scooterMapMarkers = useMemo<OsMapMarker[]>(() => {
    if (!fleetSnapshot) return [];
    return fleetSnapshot.units
      .filter((u) => u.coordinates !== null)
      .map((u) => ({
        id: `scooter-${u.userId}`,
        lat: u.coordinates!.lat,
        lng: u.coordinates!.lng,
        label: `Scooter ${u.fullName} · ${u.batteryLevel}% · ${u.avgSpeedKmh.toFixed(1)} km/h${
          u.gpsAccuracyM ? ` · GPS ±${u.gpsAccuracyM} m` : ''
        }`,
        color: u.connectionState === 'offline' ? 'amber' : 'blue',
        badge: 'S',
        iconUrl: SCOOTER_LOGO_SRC,
      }));
  }, [fleetSnapshot]);

  const stats = useMemo(() => {
    const withGps = anomalies.filter((a) => a.coordinates).length;
    const withAfter = anomalies.filter(
      (a) => a.photoAfter || (a.photosApres && a.photosApres.length > 0)
    ).length;
    return {
      total: anomalies.length,
      withGps,
      withoutGps: anomalies.length - withGps,
      withAfter,
    };
  }, [anomalies]);

  const queue = useMemo(
    () =>
      anomalies
        .filter((a) => !a.coordinates || !a.photoAfter)
        .sort((a, b) => {
          const aScore = (a.coordinates ? 0 : 2) + (a.photoAfter ? 0 : 1);
          const bScore = (b.coordinates ? 0 : 2) + (b.photoAfter ? 0 : 1);
          return bScore - aScore;
        })
        .slice(0, 12),
    [anomalies]
  );

  const treatmentRecord = useMemo(
    () => anomalies.find((a) => a.id === treatmentId) || null,
    [anomalies, treatmentId]
  );

  return (
    <div className="space-y-5">
      <section className="ui-hero relative overflow-hidden p-5 sm:p-6">
        <div className="pointer-events-none absolute -end-16 -top-20 h-56 w-56 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <WilayaLogo size="md" className="hidden sm:inline-flex mt-0.5" />
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary">
                <Sparkles className="h-3.5 w-3.5" /> Supervision terrain &amp; télémétrie
              </div>
              <h2 className="mt-1 text-xl font-extrabold tracking-tight text-ink sm:text-2xl">
                Localisation &amp; preuves renforcées
              </h2>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted">
                Complétez la position sur carte (détection automatique de la rue),
                ajoutez la photo APRÈS et suivez la flotte scooter en direct.
                Période : {weekLabel}.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Layers3 className="h-3.5 w-3.5 text-primary" /> CARTO + Esri · OpenStreetMap
            </span>
          </div>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Dossiers de la semaine"
          value={stats.total}
          hint="Toutes localités confondues"
          icon={<Radio className="h-4 w-4" />}
          tone="primary"
          delay={0.02}
        />
        <StatCard
          label="Position GPS renseignée"
          value={stats.withGps}
          hint="Cartographiables immédiatement"
          icon={<Crosshair className="h-4 w-4" />}
          tone="emerald"
          delay={0.06}
        />
        <StatCard
          label="Sans coordonnées"
          value={stats.withoutGps}
          hint="À placer sur la carte"
          icon={<MapPin className="h-4 w-4" />}
          tone="amber"
          delay={0.1}
        />
        <StatCard
          label="Photo APRÈS présente"
          value={stats.withAfter}
          hint="Preuve de traitement enregistrée"
          icon={<Camera className="h-4 w-4" />}
          tone="primary"
          delay={0.14}
        />
      </section>

      <ExpertTelemetryPanel
        onSnapshotChange={setFleetSnapshot}
        onFocusScooter={handleFocusScooter}
      />

      <div ref={mapCardRef} className="grid gap-5 xl:grid-cols-[1.55fr_.85fr]">
        <Card className="p-0 overflow-hidden">
          <SatellitePointsNoirsView
            weekLabel={weekLabel}
            anomalies={anomalies}
            focusedAnomalyId={focusedId}
            onClearFocusedAnomaly={() => setFocusedId(null)}
            extraMarkers={scooterMapMarkers}
            focusedPoint={focusedPoint}
            onToggleStatus={onToggleStatus}
            onAssignCoordinates={onAssignCoordinates}
            onOpenNewWithLocation={onOpenNewWithLocation}
          />
        </Card>

        <Card>
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-ink">
                <Crosshair className="h-4 w-4 text-primary" />
                File de complétion
              </h3>
              <p className="text-[11px] text-muted">
                {queue.length} dossier(s) nécessitent une position ou une photo.
              </p>
            </div>
            <span
              className={`text-xs font-bold tabular-nums ${
                queue.length > 0 ? 'text-amber' : 'text-emerald'
              }`}
            >
              {queue.length > 0 ? `${queue.length} à compléter` : 'À jour'}
            </span>
          </div>

          {queue.length === 0 ? (
            <div className="rounded-[var(--radius-control)] border border-emerald/20 bg-emerald/10 p-4 text-center text-xs font-semibold text-emerald">
              Tous les dossiers ont une position et une photo après.
            </div>
          ) : (
            <ul className="max-h-[640px] space-y-2 overflow-y-auto pe-1">
              {queue.map((item) => (
                <li
                  key={item.id}
                  className="rounded-[var(--radius-control)] border border-line bg-surface p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-bold tabular-nums text-ink">
                      {item.reference}
                    </span>
                    <span className="flex items-center gap-2 text-[11px] font-semibold">
                      {!item.coordinates && (
                        <span className="text-amber">GPS manquant</span>
                      )}
                      {!item.photoAfter && (
                        <span className="text-ruby">Photo APRÈS</span>
                      )}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {item.commune} · {item.location}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => setTreatmentId(item.id)}
                    >
                      <Camera className="h-3.5 w-3.5" /> Compléter
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setFocusedId(item.id)}
                    >
                      <MapPin className="h-3.5 w-3.5" /> Voir sur carte
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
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
