import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Gauge,
  KeyRound,
  LogOut,
  MapPin,
  Pencil,
  Radio,
  Search,
  UserCheck,
  UserX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  AnomalyRecord,
  AppSettings,
  AssignmentRecord,
  ScooterTelemetrySnapshot,
  ScooterTelemetryUnit,
  SectionRecord,
  UserRecord,
  UserRole,
} from '../types/anomaly';
import { api, ApiError, ScooterLeaderboardItem } from '../utils/api';
import { buildMapPinUrl } from '../utils/platform';
import { ScooterLogo } from './ScooterLogo';

interface AdminScooterFleetPanelProps {
  users: (UserRecord & { activeAssignments: AssignmentRecord[] })[];
  sections: SectionRecord[];
  leaderboard: ScooterLeaderboardItem[];
  telemetry: ScooterTelemetrySnapshot | null;
  settings: AppSettings | null;
  busy: boolean;
  onRefreshAll: () => Promise<void>;
  onOpenAssignmentsForUser: (userId: number) => void;
  onResetPassword: (u: UserRecord) => Promise<void>;
  onToggleUserActive: (u: UserRecord) => Promise<void>;
  onRevokeSessions: (u: UserRecord) => Promise<void>;
  onPingFleet: () => Promise<void>;
  onNotify: (msg: string) => void;
}

type FleetFilter = 'all' | 'online' | 'low_battery' | 'offline' | 'inactive';

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Jamais';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 15) return 'À l’instant';
  if (diffSec < 60) return `Il y a ${diffSec}s`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `Il y a ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `Il y a ${diffH} h`;
  return new Date(ms).toLocaleDateString('fr-FR');
}

function BatteryIndicator({
  level,
  charging,
  lowThreshold,
}: {
  level: number | null;
  charging: boolean;
  lowThreshold: number;
}) {
  if (charging) return <BatteryCharging className="h-4 w-4 text-primary" />;
  if (level === null) return <BatteryMedium className="h-4 w-4 text-muted" />;
  if (level <= lowThreshold) return <BatteryLow className="h-4 w-4 text-ruby" />;
  if (level < 60) return <BatteryMedium className="h-4 w-4 text-amber" />;
  return <BatteryFull className="h-4 w-4 text-emerald" />;
}

export const AdminScooterFleetPanel: React.FC<AdminScooterFleetPanelProps> = ({
  users,
  sections,
  leaderboard,
  telemetry,
  settings,
  busy,
  onRefreshAll,
  onOpenAssignmentsForUser,
  onResetPassword,
  onToggleUserActive,
  onRevokeSessions,
  onPingFleet,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FleetFilter>('all');
  const [sectionFilter, setSectionFilter] = useState<string>('all');

  // Edit Scooter Modal
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editSectionId, setEditSectionId] = useState<string>('');
  const [editRole, setEditRole] = useState<UserRole>('scooter');
  const [editActive, setEditActive] = useState(true);
  const [editBusy, setEditBusy] = useState(false);

  // Dispatch / Assigned Anomalies Modal
  const [dispatchUser, setDispatchUser] = useState<
    (UserRecord & { activeAssignments: AssignmentRecord[] }) | null
  >(null);
  const [dispatchAnomalies, setDispatchAnomalies] = useState<AnomalyRecord[]>([]);
  const [dispatchLoading, setDispatchLoading] = useState(false);
  const [selectedAnomalyIds, setSelectedAnomalyIds] = useState<Set<string>>(
    new Set()
  );
  const [dispatchBusy, setDispatchBusy] = useState(false);

  const lowBatteryThreshold = settings?.lowBatteryAlertPct ?? 20;
  const maxSpeedThreshold = settings?.maxSpeedAlertKmh ?? 75;

  const scooters = useMemo(
    () => users.filter((u) => u.role === 'scooter'),
    [users]
  );

  const telemetryByUserId = useMemo(() => {
    const map = new Map<number, ScooterTelemetryUnit>();
    for (const unit of telemetry?.units ?? []) {
      map.set(unit.userId, unit);
    }
    return map;
  }, [telemetry]);

  const statsByUserId = useMemo(() => {
    const map = new Map<number, ScooterLeaderboardItem>();
    for (const row of leaderboard) {
      map.set(row.userId, row);
    }
    return map;
  }, [leaderboard]);

  const fleetSummary = useMemo(() => {
    let activeCount = 0;
    let onlineCount = 0;
    let lowBatteryCount = 0;
    let openWorkCount = 0;
    for (const u of scooters) {
      if (u.active) activeCount++;
      const tel = telemetryByUserId.get(u.id);
      if (tel && tel.connectionState !== 'offline') onlineCount++;
      if (
        tel &&
        tel.batteryLevel !== null &&
        tel.batteryLevel <= lowBatteryThreshold
      ) {
        lowBatteryCount++;
      }
      openWorkCount += u.openAssignedCount ?? 0;
    }
    return {
      total: scooters.length,
      activeCount,
      onlineCount,
      lowBatteryCount,
      openWorkCount,
    };
  }, [scooters, telemetryByUserId, lowBatteryThreshold]);

  const filteredScooters = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scooters.filter((u) => {
      const tel = telemetryByUserId.get(u.id);
      const isOnline = Boolean(tel && tel.connectionState !== 'offline');
      const isLowBattery = Boolean(
        tel && tel.batteryLevel !== null && tel.batteryLevel <= lowBatteryThreshold
      );

      if (filter === 'online' && !isOnline) return false;
      if (filter === 'offline' && isOnline) return false;
      if (filter === 'low_battery' && !isLowBattery) return false;
      if (filter === 'inactive' && u.active) return false;

      if (
        sectionFilter !== 'all' &&
        String(u.sectionId ?? '') !== sectionFilter
      ) {
        return false;
      }

      if (q) {
        const communesStr = (u.activeAssignments || [])
          .map((a) => a.commune)
          .join(' ');
        const hay =
          `${u.fullName} ${u.username} ${u.phone || ''} ${u.sectionName || ''} ${communesStr}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scooters, telemetryByUserId, lowBatteryThreshold, filter, sectionFilter, search]);

  const openEditModal = (u: UserRecord) => {
    setEditingUser(u);
    setEditFullName(u.fullName);
    setEditPhone(u.phone || '');
    setEditSectionId(u.sectionId ? String(u.sectionId) : '');
    setEditRole(u.role);
    setEditActive(u.active);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditBusy(true);
    try {
      await api.patchUser(editingUser.id, {
        fullName: editFullName.trim(),
        phone: editPhone.trim() || null,
        sectionId: editSectionId ? Number(editSectionId) : null,
        role: editRole,
        active: editActive,
      });
      setEditingUser(null);
      await onRefreshAll();
      onNotify(`Fiche scooter « ${editFullName.trim()} » mise à jour.`);
    } catch (err) {
      onNotify(
        err instanceof ApiError
          ? err.message
          : 'Impossible de modifier le compte scooter.'
      );
    } finally {
      setEditBusy(false);
    }
  };

  const openDispatchModal = async (
    u: UserRecord & { activeAssignments: AssignmentRecord[] }
  ) => {
    setDispatchUser(u);
    setSelectedAnomalyIds(new Set());
    setDispatchLoading(true);
    try {
      const res = await api.listAnomalies({ status: 'untreated' });
      const userCommunes = new Set(
        (u.activeAssignments || []).map(
          (a) => `${a.circonscriptionId}::${a.commune}`
        )
      );
      const relevant = res.anomalies.filter(
        (a) =>
          a.assignedTo === u.id ||
          userCommunes.has(`${a.circonscription}::${a.commune}`)
      );
      setDispatchAnomalies(relevant);
    } catch (err) {
      onNotify(
        err instanceof ApiError
          ? err.message
          : 'Impossible de charger les anomalies du secteur.'
      );
      setDispatchAnomalies([]);
    } finally {
      setDispatchLoading(false);
    }
  };

  const toggleSelectAnomaly = (id: string) => {
    setSelectedAnomalyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkDispatch = async (assignToTarget: boolean) => {
    if (!dispatchUser || selectedAnomalyIds.size === 0) return;
    setDispatchBusy(true);
    try {
      const res = await api.bulkAssignAnomalies(
        Array.from(selectedAnomalyIds),
        assignToTarget ? dispatchUser.id : null
      );
      await onRefreshAll();
      await openDispatchModal(dispatchUser);
      onNotify(
        assignToTarget
          ? `${res.updatedCount} dossier(s) assigné(s) à ${dispatchUser.fullName}.`
          : `${res.updatedCount} dossier(s) libéré(s) du portefeuille de ${dispatchUser.fullName}.`
      );
    } catch (err) {
      onNotify(
        err instanceof ApiError
          ? err.message
          : 'Impossible de réaffecter les dossiers.'
      );
    } finally {
      setDispatchBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* KPI Fleet Summary */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="text-xs font-semibold text-muted">Flotte Scooters</div>
          <div className="mt-1 font-mono-tabular text-2xl font-extrabold text-ink">
            {fleetSummary.activeCount} / {fleetSummary.total}
          </div>
          <div className="mt-1 text-xs text-muted">
            {fleetSummary.onlineCount} connecté(s) en direct
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="text-xs font-semibold text-muted">
            Batterie moyenne flotte
          </div>
          <div className="mt-1 font-mono-tabular text-2xl font-extrabold text-ink">
            {telemetry && telemetry.summary.avgBatteryLevel !== null
              ? `${telemetry.summary.avgBatteryLevel}%`
              : '—'}
          </div>
          <div
            className={`mt-1 text-xs font-semibold ${
              fleetSummary.lowBatteryCount > 0
                ? 'text-ruby'
                : telemetry?.summary.avgBatteryLevel === null
                  ? 'text-muted'
                  : 'text-emerald'
            }`}
          >
            {fleetSummary.lowBatteryCount > 0
              ? `${fleetSummary.lowBatteryCount} scooter(s) ≤ ${lowBatteryThreshold}%`
              : telemetry?.summary.avgBatteryLevel === null
                ? 'Aucune mesure batterie reçue'
                : `Tous au-dessus de ${lowBatteryThreshold}%`}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="text-xs font-semibold text-muted">Vitesse moyenne</div>
          <div className="mt-1 font-mono-tabular text-2xl font-extrabold text-ink">
            {telemetry ? `${telemetry.summary.avgSpeedKmh} km/h` : '—'}
          </div>
          <div className="mt-1 text-xs text-muted">
            Seuil alerte : {maxSpeedThreshold} km/h
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-4">
          <div className="text-xs font-semibold text-muted">
            Anomalies ouvertes affectées
          </div>
          <div className="mt-1 font-mono-tabular text-2xl font-extrabold text-amber">
            {fleetSummary.openWorkCount}
          </div>
          <div className="mt-1 text-xs text-muted">
            Portefeuille actif terrain
          </div>
        </div>
      </div>

      {/* Controls & Filters */}
      <section className="rounded-2xl border border-line bg-surface p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2.5">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher scooter, identifiant, commune, téléphone…"
              className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft ps-9 pe-3 text-base sm:text-xs text-ink focus:border-primary focus:outline-none"
            />
          </div>

          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value)}
            className="w-full sm:w-auto min-h-11 sm:min-h-10 rounded-xl border border-line bg-surface px-3 text-base sm:text-xs font-semibold text-ink"
          >
            <option value="all">Toutes les sections</option>
            {sections.map((s) => (
              <option key={s.id} value={String(s.id)}>
                {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={busy}
            onClick={() => void onPingFleet()}
            className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-10 items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>Ping télémétrie flotte</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x sm:flex-wrap">
          {(
            [
              { id: 'all' as const, label: `Tous (${scooters.length})` },
              {
                id: 'online' as const,
                label: `Connectés (${fleetSummary.onlineCount})`,
              },
              {
                id: 'low_battery' as const,
                label: `Batterie faible (${fleetSummary.lowBatteryCount})`,
              },
              { id: 'offline' as const, label: 'Hors ligne' },
              { id: 'inactive' as const, label: 'Comptes suspendus' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`shrink-0 snap-start min-h-10 sm:min-h-9 rounded-lg px-3 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab.id
                  ? 'bg-ink text-surface'
                  : 'bg-canvas-soft text-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </section>

      {/* Scooter Fleet Cards Grid */}
      {filteredScooters.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-8 text-center text-xs text-muted">
          Aucun scooter ne correspond à ces filtres.
        </div>
      ) : (
        <div className="grid gap-3.5 lg:grid-cols-2">
          {filteredScooters.map((u) => {
            const tel = telemetryByUserId.get(u.id);
            const stats = statsByUserId.get(u.id);
            const assignments = u.activeAssignments || [];
            const caCount = new Set(assignments.map((a) => a.circonscriptionId))
              .size;
            const isOnline = Boolean(tel && tel.connectionState !== 'offline');
            const speedAlert = Boolean(
              tel && tel.currentSpeedKmh > maxSpeedThreshold
            );

            return (
              <article
                key={u.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-surface p-4"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <ScooterLogo size="md" shape="circle" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {stats && stats.hasActivity && (
                          <span className="font-mono-tabular font-extrabold text-primary">
                            #{stats.rank}
                          </span>
                        )}
                        <span className="font-display text-sm font-extrabold text-ink">
                          {u.fullName}
                        </span>
                        <span className="text-muted">·</span>
                        <span className="font-mono-tabular text-muted">
                          @{u.username}
                        </span>
                      </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-muted">
                      <span>{u.sectionName || 'Sans section'}</span>
                      {stats && stats.hasActivity && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular font-bold text-ink">
                            Score {stats.score}/100
                          </span>
                        </>
                      )}
                      {u.phone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">{u.phone}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span
                        className={
                          u.active
                            ? 'font-semibold text-emerald'
                            : 'font-semibold text-ruby'
                        }
                      >
                        {u.active ? 'Compte actif' : 'Suspendu'}
                      </span>
                    </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 text-xs font-semibold">
                    {isOnline ? (
                      <span className="inline-flex items-center gap-1 text-emerald">
                        <Wifi className="h-3.5 w-3.5" />
                        <span>
                          {tel?.connectionState === 'charging'
                            ? 'En charge'
                            : 'En ligne'}
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-muted">
                        <WifiOff className="h-3.5 w-3.5" />
                        <span>Hors ligne</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Live Telemetry & Workload Strip */}
                <div className="grid grid-cols-2 gap-2 border-y border-line py-2.5 sm:grid-cols-4">
                  <div className="flex items-center gap-2">
                    <BatteryIndicator
                      level={tel?.batteryLevel ?? null}
                      charging={Boolean(tel?.isCharging)}
                      lowThreshold={lowBatteryThreshold}
                    />
                    <div>
                      <div className="font-mono-tabular text-xs font-bold text-ink">
                        {tel && tel.batteryLevel !== null
                          ? `${tel.batteryLevel}%`
                          : '—'}
                      </div>
                      <div className="text-[10px] text-muted">Batterie</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Gauge
                      className={`h-4 w-4 ${
                        speedAlert ? 'text-ruby' : 'text-primary'
                      }`}
                    />
                    <div>
                      <div
                        className={`font-mono-tabular text-xs font-bold ${
                          speedAlert ? 'text-ruby' : 'text-ink'
                        }`}
                      >
                        {tel ? `${tel.currentSpeedKmh} km/h` : '—'}
                      </div>
                      <div className="text-[10px] text-muted">
                        Moy. {tel ? `${tel.avgSpeedKmh} km/h` : '—'}
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="font-mono-tabular text-xs font-bold text-ink">
                      {u.openAssignedCount ?? stats?.openCount ?? 0} ouv. /{' '}
                      <span className="text-emerald">
                        {u.treatedCount ?? stats?.treatedCount ?? 0} trait.
                      </span>
                    </div>
                    <div className="text-[10px] text-muted">
                      Rejet : {stats ? `${stats.rejectionRate}%` : '0%'}
                    </div>
                  </div>

                  <div>
                    <div className="font-mono-tabular text-xs font-bold text-ink">
                      {caCount} CA · {assignments.length} com.
                    </div>
                    <div className="text-[10px] text-muted">
                      Vu : {formatRelativeTime(tel?.lastSeenAt || u.lastLoginAt)}
                    </div>
                  </div>
                </div>

                {/* Perimeter & Live GPS */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <p className="min-w-0 flex-1 truncate">
                    {assignments.length > 0
                      ? assignments.map((a) => a.commune).join(', ')
                      : 'Aucune commune affectée'}
                  </p>
                  {tel?.coordinates ? (
                    <a
                      href={buildMapPinUrl(
                        tel.coordinates.lat,
                        tel.coordinates.lng,
                        u.fullName
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-emerald hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      <span>
                        GPS{tel.gpsAccuracyM ? ` (±${tel.gpsAccuracyM}m)` : ''}
                      </span>
                    </a>
                  ) : (
                    <span
                      className={`shrink-0 text-[11px] font-semibold ${
                        tel?.gpsStatus === 'denied' ? 'text-ruby' : 'text-muted'
                      }`}
                    >
                      {tel?.gpsStatus === 'denied' ? 'GPS refusé' : 'GPS inactif'}
                    </span>
                  )}
                </div>

                {/* Admin Direct Action Controls */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditModal(u)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5 text-primary" />
                    <span>Éditer</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onOpenAssignmentsForUser(u.id)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    <MapPin className="h-3.5 w-3.5 text-emerald" />
                    <span>Communes</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void openDispatchModal(u)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    <ClipboardList className="h-3.5 w-3.5 text-amber" />
                    <span>Dossiers</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRevokeSessions(u)}
                    title="Déconnecter les sessions actives du scooter"
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5 text-muted" />
                    <span>Déconnecter</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onResetPassword(u)}
                    title="Générer un nouveau mot de passe temporaire"
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-muted" />
                    <span>MDP</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onToggleUserActive(u)}
                    className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold cursor-pointer ${
                      u.active
                        ? 'border-ruby/30 text-ruby hover:bg-ruby/10'
                        : 'border-emerald/30 text-emerald hover:bg-emerald/10'
                    }`}
                  >
                    {u.active ? (
                      <>
                        <UserX className="h-3.5 w-3.5" />
                        <span>Suspendre</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>Réactiver</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Edit Scooter Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 p-0 sm:p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditingUser(null);
          }}
        >
          <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-line bg-surface p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-line pb-3">
              <h3 className="text-sm font-bold text-ink truncate">
                Modifier le scooter @{editingUser.username}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5 sm:h-4 sm:w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-ink">
                  Nom complet
                </label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-ink">
                  Téléphone terrain
                </label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="0550..."
                  className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-ink">
                    Section
                  </label>
                  <select
                    value={editSectionId}
                    onChange={(e) => setEditSectionId(e.target.value)}
                    className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
                  >
                    <option value="">-- Sans section --</option>
                    {sections.map((s) => (
                      <option key={s.id} value={String(s.id)}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block font-semibold text-ink">
                    Rôle
                  </label>
                  <select
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft px-3 text-base sm:text-xs text-ink"
                  >
                    <option value="scooter">Inspecteur Scooter</option>
                    <option value="chef_section">Chef de Section</option>
                    <option value="admin">Administrateur</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-xl border border-line bg-canvas-soft p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editActive}
                  onChange={(e) => setEditActive(e.target.checked)}
                  className="h-4 w-4 accent-emerald"
                />
                <span className="font-semibold text-ink">
                  Compte autorisé à se connecter
                </span>
              </label>

              <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="w-full sm:w-auto min-h-11 sm:min-h-10 rounded-xl border border-line px-4 font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="w-full sm:w-auto min-h-11 sm:min-h-10 rounded-xl bg-emerald px-4 font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dispatch / Assign Open Anomalies Modal */}
      {dispatchUser && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/50 p-0 sm:p-4 backdrop-blur-xs"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDispatchUser(null);
          }}
        >
          <div className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-line bg-surface pb-[env(safe-area-inset-bottom)] shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3 sm:px-5 sm:py-3.5">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Dossiers du secteur — {dispatchUser.fullName}
                </h3>
                <p className="text-[11px] text-muted">
                  Assignez directement des anomalies ouvertes de ses communes ou
                  désassignez-les.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDispatchUser(null)}
                className="inline-flex h-11 w-11 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
                aria-label="Fermer"
              >
                <X className="h-5 w-5 sm:h-4 sm:w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2">
              {dispatchLoading ? (
                <p className="py-6 text-center text-xs text-muted">
                  Chargement des dossiers…
                </p>
              ) : dispatchAnomalies.length === 0 ? (
                <div className="py-8 text-center text-xs text-muted">
                  <CheckCircle2 className="mx-auto mb-2 h-6 w-6 text-emerald" />
                  Aucune anomalie ouverte dans les communes de ce scooter.
                </div>
              ) : (
                dispatchAnomalies.map((a) => {
                  const isAssignedHere = a.assignedTo === dispatchUser.id;
                  const checked = selectedAnomalyIds.has(a.id);
                  return (
                    <label
                      key={a.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-xs cursor-pointer ${
                        checked
                          ? 'border-primary bg-primary/5'
                          : 'border-line bg-canvas-soft/60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSelectAnomaly(a.id)}
                          className="h-4 w-4 accent-primary"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-ink truncate">
                            <span className="font-mono-tabular">
                              {a.reference}
                            </span>{' '}
                            · {a.commune} · {a.location}
                          </div>
                          <div className="text-[11px] text-muted">
                            {(a.reportNature ?? 'signalement') === 'interception'
                              ? 'Interception à capter'
                              : 'Signalement prêt'}{' '}
                            · {a.epic} ·{' '}
                            {isAssignedHere ? (
                              <span className="font-semibold text-emerald">
                                Assigné à ce scooter
                              </span>
                            ) : a.assignedToName ? (
                              <span>Assigné à {a.assignedToName}</span>
                            ) : (
                              <span className="text-amber">Non assigné</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </label>
                  );
                })
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-line px-4 py-3 sm:px-5">
              <span className="text-xs text-muted">
                {selectedAnomalyIds.size} sélectionné(s)
              </span>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={dispatchBusy || selectedAnomalyIds.size === 0}
                  onClick={() => void handleBulkDispatch(false)}
                  className="w-full sm:w-auto min-h-10 rounded-xl border border-line px-3.5 text-xs font-semibold text-ink hover:bg-canvas-soft disabled:opacity-45 cursor-pointer"
                >
                  Retirer l&apos;assignation
                </button>
                <button
                  type="button"
                  disabled={dispatchBusy || selectedAnomalyIds.size === 0}
                  onClick={() => void handleBulkDispatch(true)}
                  className="w-full sm:w-auto min-h-10 rounded-xl bg-emerald px-4 text-xs font-bold text-white hover:brightness-110 disabled:opacity-45 cursor-pointer"
                >
                  Assigner à {dispatchUser.fullName}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
