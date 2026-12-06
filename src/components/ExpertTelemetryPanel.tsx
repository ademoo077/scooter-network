import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  Gauge,
  MapPin,
  Radio,
  RefreshCw,
  Search,
  Signal,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import {
  ScooterTelemetrySnapshot,
  ScooterTelemetryUnit,
  TelemetryConnectionState,
  TelemetrySamplePoint,
} from '../types/anomaly';
import { api, getFallbackSessionToken } from '../utils/api';
import { ScooterLogo } from './ScooterLogo';
import { Button, Card, StatCard } from './ui';

interface ExpertTelemetryPanelProps {
  onFocusScooter?: (unit: ScooterTelemetryUnit) => void;
  onSnapshotChange?: (snapshot: ScooterTelemetrySnapshot) => void;
  onFilterByScooter?: (unit: ScooterTelemetryUnit) => void;
  openCountByUserId?: Record<number, number>;
}

type StateFilter =
  | 'all'
  | 'connected'
  | 'low_battery'
  | TelemetryConnectionState;

type SortMode = 'status' | 'battery_asc' | 'speed_desc' | 'name';

const STATE_META: Record<
  TelemetryConnectionState,
  {
    label: string;
    tone: 'emerald' | 'primary' | 'amber' | 'neutral';
    dotClass: string;
  }
> = {
  online: {
    label: 'En ligne',
    tone: 'emerald',
    dotClass: 'bg-emerald',
  },
  charging: {
    label: 'En charge',
    tone: 'primary',
    dotClass: 'bg-primary',
  },
  idle: {
    label: 'En veille',
    tone: 'amber',
    dotClass: 'bg-amber',
  },
  offline: {
    label: 'Hors ligne',
    tone: 'neutral',
    dotClass: 'bg-muted/60',
  },
};

function formatRelativeSeen(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 10) return 'À l’instant';
  if (diffSec < 60) return `Il y a ${diffSec}s`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  return `Il y a ${diffH} h`;
}

function BatteryStatusIcon({
  level,
  charging,
  className = 'h-4 w-4',
}: {
  level: number;
  charging: boolean;
  className?: string;
}) {
  if (charging) return <BatteryCharging className={`${className} text-primary`} />;
  if (level < 25) return <BatteryLow className={`${className} text-ruby`} />;
  if (level < 60) return <BatteryMedium className={`${className} text-amber`} />;
  return <BatteryFull className={`${className} text-emerald`} />;
}

function Sparkline({
  points,
  maxValue,
  strokeClass,
  fillClass,
}: {
  points: number[];
  maxValue: number;
  strokeClass: string;
  fillClass: string;
}) {
  const width = 220;
  const height = 48;
  const pad = 4;
  const safePoints = points.length >= 2 ? points : [points[0] ?? 0, points[0] ?? 0];
  const denom = Math.max(1, maxValue);
  const coords = safePoints.map((v, idx) => {
    const x =
      pad + (idx / Math.max(1, safePoints.length - 1)) * (width - pad * 2);
    const y =
      height - pad - (Math.max(0, Math.min(denom, v)) / denom) * (height - pad * 2);
    return { x, y };
  });
  const linePath = coords
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - pad} L ${coords[0].x.toFixed(1)} ${height - pad} Z`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-12 w-full overflow-visible"
      aria-hidden="true"
    >
      <path d={areaPath} className={fillClass} />
      <path
        d={linePath}
        fill="none"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={strokeClass}
      />
    </svg>
  );
}

export const ExpertTelemetryPanel: React.FC<ExpertTelemetryPanelProps> = ({
  onFocusScooter,
  onSnapshotChange,
  onFilterByScooter,
  openCountByUserId,
}) => {
  const [snapshot, setSnapshot] = useState<ScooterTelemetrySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [wsLive, setWsLive] = useState(false);
  const [pingBusy, setPingBusy] = useState(false);
  const [pingFeedback, setPingFeedback] = useState<string | null>(null);
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('status');
  const [search, setSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [, setTick] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const onSnapshotChangeRef = useRef(onSnapshotChange);
  onSnapshotChangeRef.current = onSnapshotChange;

  const circLabelById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of CIRCONSCRIPTIONS) {
      map[c.id] = c.shortLabel || c.label;
    }
    return map;
  }, []);

  const applySnapshot = useCallback((next: ScooterTelemetrySnapshot) => {
    setSnapshot(next);
    setError(null);
    setLoading(false);
    onSnapshotChangeRef.current?.(next);
  }, []);

  const fetchInitial = useCallback(async () => {
    try {
      const data = await api.getScooterTelemetry();
      applySnapshot(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger la télémétrie flotte.'
      );
      setLoading(false);
    }
  }, [applySnapshot]);

  // Initial load + real-time WebSocket stream with auto-reconnect
  useEffect(() => {
    void fetchInitial();

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let backoffMs = 2000;

    const connect = () => {
      if (cancelled) return;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const fallbackToken = getFallbackSessionToken();
      const qs = fallbackToken
        ? `?token=${encodeURIComponent(fallbackToken)}`
        : '';
      const ws = new WebSocket(`${wsProto}//${window.location.host}/api/telemetry/ws${qs}`);
      wsRef.current = ws;

      ws.addEventListener('open', () => {
        if (cancelled) return;
        backoffMs = 2000;
        setWsLive(true);
      });

      ws.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type?: string;
            payload?: unknown;
          };
          if (msg.type === 'telemetry:snapshot' && msg.payload) {
            applySnapshot(msg.payload as ScooterTelemetrySnapshot);
          } else if (msg.type === 'telemetry:update' && msg.payload) {
            const update = msg.payload as {
              unit: ScooterTelemetryUnit;
              summary: ScooterTelemetrySnapshot['summary'];
              generatedAt: string;
            };
            setSnapshot((prev) => {
              if (!prev) return prev;
              const exists = prev.units.some(
                (u) => u.userId === update.unit.userId
              );
              const nextUnits = exists
                ? prev.units.map((u) =>
                    u.userId === update.unit.userId ? update.unit : u
                  )
                : [...prev.units, update.unit];
              const merged: ScooterTelemetrySnapshot = {
                generatedAt: update.generatedAt,
                units: nextUnits,
                summary: update.summary,
              };
              onSnapshotChangeRef.current?.(merged);
              return merged;
            });
          }
        } catch {
          // ignore malformed frames
        }
      });

      ws.addEventListener('close', () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (cancelled) return;
        setWsLive(false);
        reconnectTimer = window.setTimeout(() => {
          backoffMs = Math.min(15000, Math.round(backoffMs * 1.6));
          connect();
        }, backoffMs);
      });

      ws.addEventListener('error', () => {
        try {
          ws.close();
        } catch {
          // ignore
        }
      });
    };

    connect();

    // Fallback HTTP poll when WebSocket is unavailable (e.g. strict iframe cookie settings)
    const pollTimer = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        void fetchInitial();
      }
    }, 6000);

    // Update relative timestamps every 15s
    const tickTimer = window.setInterval(() => setTick((n) => n + 1), 15000);

    return () => {
      cancelled = true;
      window.clearInterval(pollTimer);
      window.clearInterval(tickTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch {
          // ignore
        }
        wsRef.current = null;
      }
    };
  }, [applySnapshot, fetchInitial]);

  const handlePingFleet = async () => {
    setPingBusy(true);
    setPingFeedback(null);
    try {
      const res = await api.pingScooterTelemetry();
      applySnapshot(res.snapshot);
      setPingFeedback(
        res.pingedSockets > 0
          ? `Relevé demandé à ${res.pingedSockets} scooter(s) actif(s).`
          : 'Relevé actualisé (aucun terminal mobile connecté en direct).'
      );
    } catch (err) {
      setPingFeedback(
        err instanceof Error ? err.message : 'Erreur lors du ping flotte.'
      );
    } finally {
      setPingBusy(false);
    }
  };

  const units = snapshot?.units ?? [];
  const summary = snapshot?.summary;

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = units.filter((u) => {
      if (stateFilter === 'connected' && u.connectionState === 'offline') {
        return false;
      }
      if (stateFilter === 'low_battery' && u.batteryLevel >= 25) {
        return false;
      }
      if (
        stateFilter !== 'all' &&
        stateFilter !== 'connected' &&
        stateFilter !== 'low_battery' &&
        u.connectionState !== stateFilter
      ) {
        return false;
      }
      if (!q) return true;
      const sectorText = u.circonscriptions
        .map((c) => circLabelById[c] || c)
        .join(' ')
        .toLowerCase();
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        sectorText.includes(q) ||
        (u.sectionName || '').toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    const stateWeight: Record<TelemetryConnectionState, number> = {
      online: 0,
      charging: 1,
      idle: 2,
      offline: 3,
    };
    sorted.sort((a, b) => {
      if (sortMode === 'battery_asc') {
        return a.batteryLevel - b.batteryLevel;
      }
      if (sortMode === 'speed_desc') {
        return b.currentSpeedKmh - a.currentSpeedKmh;
      }
      if (sortMode === 'name') {
        return a.fullName.localeCompare(b.fullName, 'fr');
      }
      const sa = stateWeight[a.connectionState] ?? 9;
      const sb = stateWeight[b.connectionState] ?? 9;
      if (sa !== sb) return sa - sb;
      return b.batteryLevel - a.batteryLevel;
    });
    return sorted;
  }, [units, stateFilter, sortMode, search, circLabelById]);

  const selectedUnit = useMemo(() => {
    if (selectedUserId !== null) {
      const found = units.find((u) => u.userId === selectedUserId);
      if (found) return found;
    }
    return filteredUnits[0] ?? units[0] ?? null;
  }, [units, filteredUnits, selectedUserId]);

  const historyPoints: TelemetrySamplePoint[] = selectedUnit?.history ?? [];

  return (
    <section className="space-y-4" aria-label="Tableau de bord télémétrie scooters">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex items-center gap-2 text-base font-extrabold text-ink">
                <Activity className="h-4 w-4 text-primary" />
                Télémétrie flotte scooters en temps réel
              </h3>
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                  wsLive ? 'text-emerald' : 'text-amber'
                }`}
              >
                {wsLive ? (
                  <>
                    <Wifi className="h-3.5 w-3.5" /> Flux en direct
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5" /> Reconnexion…
                  </>
                )}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              Suivi en direct du niveau de batterie, de la vitesse moyenne et de l’état de connexion des terminaux terrain.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pingFeedback && (
              <span className="text-[11px] font-medium text-muted">
                {pingFeedback}
              </span>
            )}
            <Button
              size="sm"
              variant="secondary"
              disabled={pingBusy}
              onClick={() => void handlePingFleet()}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${pingBusy ? 'animate-spin' : ''}`}
              />
              {pingBusy ? 'Actualisation…' : 'Actualiser relevés'}
            </Button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Scooters connectés"
            value={`${summary?.connectedCount ?? 0} / ${summary?.totalFleet ?? 0}`}
            hint={`${summary?.onlineCount ?? 0} en tournée · ${summary?.chargingCount ?? 0} en charge`}
            icon={<Radio className="h-4 w-4" />}
            tone="emerald"
            active={stateFilter === 'connected'}
            onClick={() =>
              setStateFilter((prev) =>
                prev === 'connected' ? 'all' : 'connected'
              )
            }
          />
          <StatCard
            label="Batterie moyenne"
            value={`${summary?.avgBatteryLevel ?? 0}%`}
            hint="Moyenne de la flotte active"
            icon={<BatteryFull className="h-4 w-4" />}
            tone={
              (summary?.avgBatteryLevel ?? 0) < 30 ? 'amber' : 'primary'
            }
            active={sortMode === 'battery_asc'}
            onClick={() =>
              setSortMode((prev) =>
                prev === 'battery_asc' ? 'status' : 'battery_asc'
              )
            }
          />
          <StatCard
            label="Vitesse moyenne"
            value={`${(summary?.avgSpeedKmh ?? 0).toFixed(1)} km/h`}
            hint="Vitesse GPS de déplacement"
            icon={<Gauge className="h-4 w-4" />}
            tone="primary"
            active={sortMode === 'speed_desc'}
            onClick={() =>
              setSortMode((prev) =>
                prev === 'speed_desc' ? 'status' : 'speed_desc'
              )
            }
          />
          <StatCard
            label="Alertes batterie (< 25%)"
            value={summary?.lowBatteryCount ?? 0}
            hint={
              (summary?.lowBatteryCount ?? 0) > 0
                ? 'Recharge recommandée rapidement'
                : 'Autonomie nominale sur la flotte'
            }
            icon={<AlertTriangle className="h-4 w-4" />}
            tone={(summary?.lowBatteryCount ?? 0) > 0 ? 'ruby' : 'emerald'}
            active={stateFilter === 'low_battery'}
            onClick={() =>
              setStateFilter((prev) =>
                prev === 'low_battery' ? 'all' : 'low_battery'
              )
            }
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Tous (${units.length})` },
                {
                  id: 'connected',
                  label: `Connectés (${summary?.connectedCount ?? 0})`,
                },
                {
                  id: 'online',
                  label: `En ligne (${summary?.onlineCount ?? 0})`,
                },
                {
                  id: 'charging',
                  label: `En charge (${summary?.chargingCount ?? 0})`,
                },
                {
                  id: 'idle',
                  label: `En veille (${summary?.idleCount ?? 0})`,
                },
                {
                  id: 'offline',
                  label: `Hors ligne (${summary?.offlineCount ?? 0})`,
                },
                {
                  id: 'low_battery',
                  label: `Batterie < 25% (${summary?.lowBatteryCount ?? 0})`,
                },
              ] as { id: StateFilter; label: string }[]
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStateFilter(chip.id)}
                className={`cursor-pointer rounded-[var(--radius-control)] border px-2.5 py-1 text-[11px] font-semibold transition whitespace-nowrap ${
                  stateFilter === chip.id
                    ? 'border-primary bg-primary text-white'
                    : 'border-line bg-surface text-muted hover:text-ink'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Trier la flotte"
              className="min-h-8 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-xs font-semibold text-ink cursor-pointer"
            >
              <option value="status">Tri : Connectés d&apos;abord</option>
              <option value="battery_asc">Tri : Batterie croissante</option>
              <option value="speed_desc">Tri : Vitesse décroissante</option>
              <option value="name">Tri : Nom A→Z</option>
            </select>

            <div className="relative min-w-[200px]">
              <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher scooter ou secteur…"
                className="w-full rounded-[var(--radius-control)] border border-line bg-surface py-1.5 pe-3 ps-8 text-xs text-ink placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-3 rounded-[var(--radius-control)] border border-ruby/30 bg-ruby/10 px-3 py-2 text-xs font-semibold text-ruby">
            {error}
          </div>
        )}

        <div className="mt-4 grid gap-4 xl:grid-cols-[1.45fr_.85fr]">
          <div className="overflow-hidden rounded-[var(--radius-control)] border border-line bg-surface">
            {loading ? (
              <div className="p-6 text-center text-xs text-muted">
                Chargement de la télémétrie flotte…
              </div>
            ) : filteredUnits.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted">
                Aucun scooter ne correspond aux filtres sélectionnés.
              </div>
            ) : (
              <div className="divide-y divide-line">
                {filteredUnits.map((unit) => {
                  const meta = STATE_META[unit.connectionState];
                  const isSelected = selectedUnit?.userId === unit.userId;
                  const batColor =
                    unit.isCharging
                      ? 'bg-primary'
                      : unit.batteryLevel < 25
                        ? 'bg-ruby'
                        : unit.batteryLevel < 60
                          ? 'bg-amber'
                          : 'bg-emerald';
                  return (
                    <div
                      key={unit.userId}
                      onClick={() => setSelectedUserId(unit.userId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedUserId(unit.userId);
                        }
                      }}
                      className={`cursor-pointer p-3 transition ${
                        isSelected
                          ? 'bg-primary/5 ring-1 ring-inset ring-primary/30'
                          : 'hover:bg-canvas-soft'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <ScooterLogo size="sm" shape="circle" />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`}
                              />
                              <span className="truncate text-sm font-bold text-ink">
                                {unit.fullName}
                              </span>
                              <span className="font-mono text-[11px] text-muted">
                                @{unit.username}
                              </span>
                              <span className="text-[11px] font-semibold text-muted">
                                · {meta.label}
                              </span>
                              {unit.wsConnected && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald">
                                  <Smartphone className="h-3 w-3" /> Direct
                                </span>
                              )}
                              {openCountByUserId &&
                                (openCountByUserId[unit.userId] ?? 0) > 0 && (
                                  <span className="font-mono-tabular text-[11px] font-bold text-amber">
                                    · {openCountByUserId[unit.userId]} ouv.
                                  </span>
                                )}
                            </div>
                          <p className="mt-1 truncate text-[11px] text-muted">
                            {unit.circonscriptions.length > 0
                              ? unit.circonscriptions
                                  .map((c) => circLabelById[c] || c)
                                  .join(' · ')
                              : 'Secteur non affecté'}{' '}
                            · {unit.communesCount} commune(s) ·{' '}
                            <span
                              className={
                                unit.coordinates
                                  ? 'font-semibold text-emerald'
                                  : unit.gpsStatus === 'denied'
                                    ? 'font-semibold text-ruby'
                                    : 'text-amber'
                              }
                            >
                              {unit.coordinates
                                ? `GPS actif${unit.gpsAccuracyM ? ` (±${unit.gpsAccuracyM} m)` : ''}`
                                : unit.gpsStatus === 'denied'
                                  ? 'GPS refusé'
                                  : 'GPS en attente'}
                            </span>
                          </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="w-32">
                            <div className="flex items-center justify-between text-[11px] font-bold tabular-nums">
                              <span className="inline-flex items-center gap-1 text-ink">
                                <BatteryStatusIcon
                                  level={unit.batteryLevel}
                                  charging={unit.isCharging}
                                  className="h-3.5 w-3.5"
                                />
                                {unit.batteryLevel}%
                              </span>
                              <span className="text-[10px] font-medium text-muted">
                                {unit.isCharging ? 'Charge' : 'Batterie'}
                              </span>
                            </div>
                            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-line">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${batColor}`}
                                style={{ width: `${unit.batteryLevel}%` }}
                              />
                            </div>
                          </div>

                          <div className="min-w-[86px] text-end tabular-nums">
                            <div className="text-xs font-extrabold text-ink">
                              {unit.avgSpeedKmh.toFixed(1)} km/h
                            </div>
                            <div className="text-[10px] text-muted">
                              Actuelle : {unit.currentSpeedKmh.toFixed(1)} km/h
                            </div>
                          </div>

                          {unit.coordinates && onFocusScooter && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedUserId(unit.userId);
                                onFocusScooter(unit);
                              }}
                              title="Centrer la carte sur ce scooter"
                            >
                              <MapPin className="h-3.5 w-3.5" />
                              Carte
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-[var(--radius-control)] border border-line bg-canvas-soft p-4">
            {selectedUnit ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ScooterLogo size="md" shape="circle" />
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                        Unité sélectionnée
                      </div>
                      <h4 className="mt-0.5 truncate text-sm font-extrabold text-ink">
                        {selectedUnit.fullName}
                      </h4>
                      <div className="truncate text-[11px] text-muted">
                        {selectedUnit.sectionName || 'Wilaya d’Alger'} ·{' '}
                        {selectedUnit.phone || 'Sans téléphone'}
                      </div>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ink">
                    <span
                      className={`h-2 w-2 rounded-full ${STATE_META[selectedUnit.connectionState].dotClass}`}
                    />
                    {STATE_META[selectedUnit.connectionState].label}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-[var(--radius-control)] border border-line bg-surface p-2.5">
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>Batterie</span>
                      <BatteryStatusIcon
                        level={selectedUnit.batteryLevel}
                        charging={selectedUnit.isCharging}
                        className="h-3.5 w-3.5"
                      />
                    </div>
                    <div className="mt-1 text-lg font-extrabold tabular-nums text-ink">
                      {selectedUnit.batteryLevel}%
                    </div>
                    <div className="text-[10px] text-muted">
                      {selectedUnit.isCharging
                        ? 'En charge secteur'
                        : selectedUnit.batteryLevel < 25
                          ? 'Niveau critique'
                          : 'Autonomie correcte'}
                    </div>
                  </div>

                  <div className="rounded-[var(--radius-control)] border border-line bg-surface p-2.5">
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>Vitesse moyenne</span>
                      <Gauge className="h-3.5 w-3.5 text-primary" />
                    </div>
                    <div className="mt-1 text-lg font-extrabold tabular-nums text-ink">
                      {selectedUnit.avgSpeedKmh.toFixed(1)} km/h
                    </div>
                    <div className="text-[10px] text-muted">
                      Instantanée : {selectedUnit.currentSpeedKmh.toFixed(1)} km/h
                    </div>
                  </div>
                </div>

                <div className="space-y-3 rounded-[var(--radius-control)] border border-line bg-surface p-3">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-muted">
                        Historique batterie ({historyPoints.length} relevés)
                      </span>
                      <span className="tabular-nums text-ink">
                        {selectedUnit.batteryLevel}%
                      </span>
                    </div>
                    <Sparkline
                      points={historyPoints.map((p) => p.batteryLevel)}
                      maxValue={100}
                      strokeClass="stroke-emerald"
                      fillClass="fill-emerald/15"
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
                      <span className="text-muted">
                        Courbe vitesse (km/h)
                      </span>
                      <span className="tabular-nums text-ink">
                        Moy. {selectedUnit.avgSpeedKmh.toFixed(1)} km/h
                      </span>
                    </div>
                    <Sparkline
                      points={historyPoints.map((p) => p.currentSpeedKmh)}
                      maxValue={70}
                      strokeClass="stroke-primary"
                      fillClass="fill-primary/15"
                    />
                  </div>
                </div>

                <div className="space-y-1.5 text-[11px] text-muted">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1">
                      <Signal className="h-3.5 w-3.5" /> Signal &amp; source
                    </span>
                    <span className="font-semibold text-ink">
                      {selectedUnit.wsConnected
                        ? 'Terminal mobile connecté'
                        : selectedUnit.source === 'device'
                          ? 'Dernier relevé mobile'
                          : 'Relevé flotte'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Dernier contact</span>
                    <span className="font-semibold text-ink">
                      {formatRelativeSeen(selectedUnit.lastSeenAt)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Position GPS</span>
                    <span className="font-mono text-[10px] font-semibold text-ink">
                      {selectedUnit.coordinates
                        ? `${selectedUnit.coordinates.lat.toFixed(5)}, ${selectedUnit.coordinates.lng.toFixed(5)}${selectedUnit.gpsAccuracyM ? ` (±${selectedUnit.gpsAccuracyM} m)` : ''}`
                        : selectedUnit.gpsStatus === 'denied'
                          ? 'Permission refusée'
                          : 'En attente de signal'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {selectedUnit.coordinates && onFocusScooter && (
                    <Button
                      size="sm"
                      variant="primary"
                      className="flex-1"
                      onClick={() => onFocusScooter(selectedUnit)}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Localiser sur carte
                    </Button>
                  )}
                  {onFilterByScooter && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="flex-1"
                      onClick={() => onFilterByScooter(selectedUnit)}
                    >
                      Filtrer ses dossiers
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-muted">
                Sélectionnez un scooter dans la liste pour afficher le détail télémétrique.
              </div>
            )}
          </div>
        </div>
      </Card>
    </section>
  );
};
