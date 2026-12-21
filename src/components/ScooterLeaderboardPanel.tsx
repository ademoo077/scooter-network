import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Award,
  Camera,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Info,
  MapPin,
  Radio,
  Search,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import {
  ScooterTelemetrySnapshot,
  ScooterTelemetryUnit,
  SectionRecord,
  WeekId,
} from '../types/anomaly';
import { ScooterLeaderboardItem } from '../utils/api';
import { ScooterLogo } from './ScooterLogo';
import { Button, Modal } from './ui';

type SortKey =
  | 'rank'
  | 'score'
  | 'treatedCount'
  | 'resolutionRate'
  | 'evidenceRate'
  | 'avgDelayDays'
  | 'overdueCount'
  | 'rejectionRate';

interface ScooterLeaderboardPanelProps {
  leaderboard: ScooterLeaderboardItem[];
  selectedWeek: WeekId;
  period: 'week' | 'all';
  onPeriodChange?: (period: 'week' | 'all') => void;
  sections?: SectionRecord[];
  telemetry?: ScooterTelemetrySnapshot | null;
  loading?: boolean;
  compact?: boolean;
  onOpenAssignmentsForUser?: (userId: number) => void;
  onOpenFleetTab?: () => void;
  onOpenExpertMap?: () => void;
}

function scoreToneClass(score: number, hasActivity: boolean): string {
  if (!hasActivity) return 'text-muted';
  if (score >= 80) return 'text-emerald';
  if (score >= 60) return 'text-primary';
  if (score >= 40) return 'text-amber';
  return 'text-ruby';
}

function scoreBarClass(score: number, hasActivity: boolean): string {
  if (!hasActivity) return 'bg-line';
  if (score >= 80) return 'bg-emerald';
  if (score >= 60) return 'bg-primary';
  if (score >= 40) return 'bg-amber';
  return 'bg-ruby';
}

export const ScooterLeaderboardPanel: React.FC<ScooterLeaderboardPanelProps> = ({
  leaderboard,
  selectedWeek,
  period,
  onPeriodChange,
  sections = [],
  telemetry = null,
  loading = false,
  compact = false,
  onOpenAssignmentsForUser,
  onOpenFleetTab,
  onOpenExpertMap,
}) => {
  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [onlyActive, setOnlyActive] = useState(true);
  const [sortKey, setSortKey] = useState<SortKey>('rank');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [showFormula, setShowFormula] = useState(false);
  const [inspectedUserId, setInspectedUserId] = useState<number | null>(null);

  const telemetryByUser = useMemo(() => {
    const map = new Map<number, ScooterTelemetryUnit>();
    for (const u of telemetry?.units ?? []) {
      map.set(u.userId, u);
    }
    return map;
  }, [telemetry]);

  const topThree = useMemo(() => {
    return leaderboard
      .filter((r) => r.active && r.hasActivity)
      .slice(0, 3);
  }, [leaderboard]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = leaderboard.filter((row) => {
      if (onlyActive && !row.active) return false;
      if (
        sectionFilter !== 'all' &&
        String(row.sectionId ?? '') !== sectionFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${row.fullName} ${row.username} ${row.sectionName || ''} ${row.assignedCommunes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      switch (sortKey) {
        case 'rank':
          return (a.rank - b.rank) * mul;
        case 'score':
          return (a.score - b.score) * mul;
        case 'treatedCount':
          return (a.treatedCount - b.treatedCount) * mul;
        case 'resolutionRate':
          return (a.resolutionRate - b.resolutionRate) * mul;
        case 'evidenceRate':
          return (a.evidenceRate - b.evidenceRate) * mul;
        case 'overdueCount':
          return (a.overdueCount - b.overdueCount) * mul;
        case 'rejectionRate':
          return (a.rejectionRate - b.rejectionRate) * mul;
        case 'avgDelayDays': {
          const da = a.avgDelayDays ?? 9999;
          const db = b.avgDelayDays ?? 9999;
          return (da - db) * mul;
        }
      }
    });
    return sorted;
  }, [leaderboard, onlyActive, sectionFilter, search, sortKey, sortDir]);

  const inspected = useMemo(
    () =>
      inspectedUserId !== null
        ? leaderboard.find((r) => r.userId === inspectedUserId) ?? null
        : null,
    [leaderboard, inspectedUserId]
  );

  const inspectedTelemetry = inspected
    ? telemetryByUser.get(inspected.userId) ?? null
    : null;

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
      return;
    }
    setSortKey(key);
    setSortDir(
      key === 'rank' || key === 'avgDelayDays' || key === 'overdueCount' || key === 'rejectionRate'
        ? 'asc'
        : 'desc'
    );
  };

  const handleExportCsv = () => {
    const header = [
      'Rang',
      'Inspecteur',
      'Identifiant',
      'Section',
      'Statut',
      'Score (/100)',
      'Affectees',
      'Traitees',
      'Ouvertes',
      'Hors delai',
      'Taux resolution (%)',
      'SLA a temps (%)',
      'Preuves GPS+Photo (%)',
      'Delai moyen (j)',
      'Taux rejet (%)',
      'Communes',
    ];
    const escape = (val: string | number | null) =>
      `"${String(val ?? '').replace(/"/g, '""')}"`;

    const lines = [
      header.map(escape).join(';'),
      ...filteredRows.map((r) =>
        [
          r.rank,
          r.fullName,
          r.username,
          r.sectionName || '',
          r.active ? 'Actif' : 'Suspendu',
          r.hasActivity ? r.score : 0,
          r.assignedCount,
          r.treatedCount,
          r.openCount,
          r.overdueCount,
          r.resolutionRate,
          r.onTimeRate,
          r.evidenceRate,
          r.avgDelayDays ?? '',
          r.rejectionRate,
          r.assignedCommunes.join(', '),
        ]
          .map(escape)
          .join(';')
      ),
    ];

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `classement-scooters-${period === 'week' ? selectedWeek : 'global'}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="h-3 w-3 opacity-45" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-primary" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary" />
    );
  };

  return (
    <section className="ui-card p-4 sm:p-5 space-y-4" aria-label="Classement opérationnel des scooters">
      {/* Header + Period Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-2 text-sm font-extrabold text-ink">
              <Trophy className="h-4 w-4 text-amber" />
              <span>
                Classement opérationnel des Scooters ·{' '}
                {period === 'week' ? `Semaine ${selectedWeek}` : 'Cumul global'}
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowFormula((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                showFormula
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-line bg-canvas-soft text-muted hover:text-ink'
              }`}
            >
              <Info className="h-3 w-3" />
              <span>Barème /100</span>
            </button>
          </div>
          <p className="mt-1 text-xs text-muted">
            Score pondéré calculé en temps réel sur les dossiers assignés et traités :
            résolution, respect des délais SLA, complétude GPS + photo APRÈS, validation et volume.
          </p>
        </div>

        <div className="flex w-full sm:w-auto flex-wrap items-center gap-2">
          {onPeriodChange && (
            <div
              className="inline-flex flex-1 sm:flex-initial items-center gap-1 rounded-[var(--radius-control)] border border-line bg-canvas-soft p-1"
              role="group"
              aria-label="Période du classement"
            >
              <button
                type="button"
                onClick={() => onPeriodChange('week')}
                className={`flex-1 sm:flex-initial rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  period === 'week'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Semaine {selectedWeek}
              </button>
              <button
                type="button"
                onClick={() => onPeriodChange('all')}
                className={`flex-1 sm:flex-initial rounded-md px-2.5 py-1 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  period === 'all'
                    ? 'bg-primary text-white shadow-xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Cumul global
              </button>
            </div>
          )}

          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </Button>
        </div>
      </div>

      {/* Transparent Scoring Formula */}
      {showFormula && (
        <div className="grid gap-2 rounded-[var(--radius-control)] border border-primary/25 bg-primary/[0.04] p-3.5 text-xs sm:grid-cols-2 lg:grid-cols-5">
          {[
            {
              title: 'Résolution · 35 pts',
              desc: 'Part des anomalies affectées clôturées.',
            },
            {
              title: 'Respect SLA · 25 pts',
              desc: 'Traitement dans les délais par priorité (−2,5 pts / retard ouvert).',
            },
            {
              title: 'Preuves terrain · 20 pts',
              desc: 'Dossiers traités avec GPS + photo APRÈS.',
            },
            {
              title: 'Qualité · 10 pts',
              desc: 'Faible taux de rejet après vérification.',
            },
            {
              title: 'Volume traité · 10 pts',
              desc: 'Contribution relative au meilleur volume de la flotte.',
            },
          ].map((crit) => (
            <div
              key={crit.title}
              className="rounded-lg border border-line bg-surface p-2.5"
            >
              <div className="font-bold text-ink">{crit.title}</div>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">
                {crit.desc}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Top 3 Podium Strip */}
      {!compact && topThree.length >= 2 && (
        <div className="grid gap-3 md:grid-cols-3">
          {topThree.map((item, idx) => {
            const tel = telemetryByUser.get(item.userId);
            const isOnline = Boolean(tel && tel.connectionState !== 'offline');
            const podiumAccent =
              idx === 0
                ? 'border-amber/40 bg-amber/[0.06]'
                : idx === 1
                  ? 'border-primary/30 bg-primary/[0.04]'
                  : 'border-emerald/30 bg-emerald/[0.04]';
            const rankTextColor =
              idx === 0
                ? 'text-amber'
                : idx === 1
                  ? 'text-primary'
                  : 'text-emerald';
            return (
              <button
                key={item.userId}
                type="button"
                onClick={() => setInspectedUserId(item.userId)}
                className={`group flex flex-col justify-between gap-2.5 rounded-[var(--radius-control)] border p-3.5 text-start transition hover:shadow-2 cursor-pointer ${podiumAccent}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`font-mono-tabular text-lg font-extrabold ${rankTextColor}`}
                    >
                      #{item.rank}
                    </span>
                    <ScooterLogo size="sm" shape="circle" />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-ink group-hover:text-primary">
                        {item.fullName}
                      </div>
                      <div className="truncate text-[11px] text-muted">
                        {item.sectionName || 'Wilaya d’Alger'}
                        {isOnline ? ' · En ligne' : ''}
                      </div>
                    </div>
                  </div>
                  <div className="text-end shrink-0">
                    <div
                      className={`font-mono-tabular text-xl font-extrabold leading-none ${scoreToneClass(
                        item.score,
                        item.hasActivity
                      )}`}
                    >
                      {item.score}
                    </div>
                    <div className="text-[10px] font-semibold text-muted">
                      / 100 pts
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-line/70 pt-2 text-[11px] text-muted font-mono-tabular">
                  <span>
                    <strong className="text-ink">{item.treatedCount}</strong>/{item.assignedCount} traitées ({item.resolutionRate}%)
                  </span>
                  <span>
                    Preuves <strong className="text-ink">{item.evidenceRate}%</strong>
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 border-t border-line pt-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:flex-1 sm:max-w-xs min-w-0">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher scooter, commune, section…"
              className="w-full min-h-9 rounded-[var(--radius-control)] border border-line bg-canvas-soft pe-3 ps-8 text-xs text-ink placeholder:text-muted focus:border-primary focus:bg-surface focus:outline-none"
            />
          </div>

          {sections.length > 0 && (
            <select
              value={sectionFilter}
              onChange={(e) => setSectionFilter(e.target.value)}
              aria-label="Filtrer par section"
              className="w-full sm:w-auto min-h-9 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-xs font-semibold text-ink cursor-pointer"
            >
              <option value="all">Toutes sections ({sections.length})</option>
              {sections.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-muted cursor-pointer">
          <input
            type="checkbox"
            checked={onlyActive}
            onChange={(e) => setOnlyActive(e.target.checked)}
            className="h-3.5 w-3.5 accent-primary cursor-pointer"
          />
          <span>Comptes actifs uniquement</span>
        </label>
      </div>

      {/* Leaderboard Mobile Cards + Desktop Table */}
      {loading && leaderboard.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted">
          Calcul du classement en cours…
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="rounded-[var(--radius-control)] border border-line bg-canvas-soft p-6 text-center text-xs text-muted">
          Aucun scooter trouvé pour ces filtres.
        </div>
      ) : (
        <>
          <div className="space-y-2.5 sm:hidden">
            {filteredRows.map((row) => {
              const tel = telemetryByUser.get(row.userId);
              const isOnline = Boolean(tel && tel.connectionState !== 'offline');
              return (
                <button
                  key={row.userId}
                  type="button"
                  onClick={() => setInspectedUserId(row.userId)}
                  className="w-full rounded-[var(--radius-control)] border border-line bg-surface p-3 text-start transition hover:border-primary/40 cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`font-mono-tabular text-sm font-extrabold shrink-0 ${
                          row.rank === 1 && row.hasActivity
                            ? 'text-amber'
                            : row.rank <= 3 && row.hasActivity
                              ? 'text-primary'
                              : 'text-muted'
                        }`}
                      >
                        #{row.rank}
                      </span>
                      <ScooterLogo size="sm" shape="circle" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-ink">
                            {row.fullName}
                          </span>
                          {isOnline && (
                            <span
                              title="Connecté en télémétrie"
                              className="h-2 w-2 shrink-0 rounded-full bg-emerald"
                            />
                          )}
                        </div>
                        <div className="truncate text-[11px] text-muted">
                          {row.sectionName || `@${row.username}`}
                          {row.assignedCommunes.length > 0
                            ? ` · ${row.assignedCommunes.length} commune(s)`
                            : ' · Aucune commune'}
                        </div>
                      </div>
                    </div>
                    <div className="text-end shrink-0">
                      <span
                        className={`font-mono-tabular text-base font-extrabold ${scoreToneClass(
                          row.score,
                          row.hasActivity
                        )}`}
                      >
                        {row.hasActivity ? row.score : '—'}
                      </span>
                      <span className="block text-[10px] text-muted">/ 100</span>
                    </div>
                  </div>

                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                    <div
                      className={`h-full rounded-full ${scoreBarClass(
                        row.score,
                        row.hasActivity
                      )}`}
                      style={{ width: `${row.hasActivity ? row.score : 0}%` }}
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-1.5 rounded-lg border border-line bg-canvas-soft px-2 py-1.5 text-center font-mono-tabular text-[11px]">
                    <div>
                      <span className="block text-[9px] font-sans text-muted">Traitées</span>
                      <strong className="text-ink">{row.treatedCount}</strong>/{row.assignedCount}
                    </div>
                    <div>
                      <span className="block text-[9px] font-sans text-muted">Résol.</span>
                      <strong className="text-ink">
                        {row.hasActivity ? `${row.resolutionRate}%` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[9px] font-sans text-muted">Preuves</span>
                      <strong className="text-ink">
                        {row.hasActivity ? `${row.evidenceRate}%` : '—'}
                      </strong>
                    </div>
                    <div>
                      <span className="block text-[9px] font-sans text-muted">Retards</span>
                      <strong className={row.overdueCount > 0 ? 'text-ruby' : 'text-ink'}>
                        {row.overdueCount}
                      </strong>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-line text-[11px] font-bold uppercase tracking-wider text-muted">
              <tr>
                <th className="py-2.5 pe-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('rank')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Rang</span>
                    {renderSortIcon('rank')}
                  </button>
                </th>
                <th className="py-2.5 pe-3">Inspecteur &amp; périmètre</th>
                <th className="py-2.5 pe-3">
                  <button
                    type="button"
                    onClick={() => toggleSort('score')}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Score</span>
                    {renderSortIcon('score')}
                  </button>
                </th>
                <th className="py-2.5 pe-3 text-end">
                  <button
                    type="button"
                    onClick={() => toggleSort('treatedCount')}
                    className="inline-flex items-center justify-end gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Traitées / Aff.</span>
                    {renderSortIcon('treatedCount')}
                  </button>
                </th>
                <th className="py-2.5 pe-3 text-end">
                  <button
                    type="button"
                    onClick={() => toggleSort('resolutionRate')}
                    className="inline-flex items-center justify-end gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Résolution</span>
                    {renderSortIcon('resolutionRate')}
                  </button>
                </th>
                <th className="py-2.5 pe-3 text-end">
                  <button
                    type="button"
                    onClick={() => toggleSort('evidenceRate')}
                    className="inline-flex items-center justify-end gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Preuves</span>
                    {renderSortIcon('evidenceRate')}
                  </button>
                </th>
                <th className="py-2.5 pe-3 text-end">
                  <button
                    type="button"
                    onClick={() => toggleSort('avgDelayDays')}
                    className="inline-flex items-center justify-end gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Délai / SLA</span>
                    {renderSortIcon('avgDelayDays')}
                  </button>
                </th>
                <th className="py-2.5 pe-3 text-end">
                  <button
                    type="button"
                    onClick={() => toggleSort('overdueCount')}
                    className="inline-flex items-center justify-end gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Retards</span>
                    {renderSortIcon('overdueCount')}
                  </button>
                </th>
                <th className="py-2.5 pe-3 text-end">
                  <button
                    type="button"
                    onClick={() => toggleSort('rejectionRate')}
                    className="inline-flex items-center justify-end gap-1 hover:text-ink cursor-pointer"
                  >
                    <span>Rejet</span>
                    {renderSortIcon('rejectionRate')}
                  </button>
                </th>
                <th className="py-2.5 text-end">Détail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              {filteredRows.map((row) => {
                const tel = telemetryByUser.get(row.userId);
                const isOnline = Boolean(tel && tel.connectionState !== 'offline');
                return (
                  <tr
                    key={row.userId}
                    onClick={() => setInspectedUserId(row.userId)}
                    className="group cursor-pointer transition-colors hover:bg-canvas-soft/75"
                  >
                    <td className="py-2.5 pe-3">
                      <span
                        className={`font-mono-tabular inline-flex min-w-[2.2rem] items-center font-extrabold ${
                          row.rank === 1 && row.hasActivity
                            ? 'text-amber'
                            : row.rank <= 3 && row.hasActivity
                              ? 'text-primary'
                              : 'text-muted'
                        }`}
                      >
                        #{row.rank}
                      </span>
                    </td>
                    <td className="py-2.5 pe-3">
                      <div className="flex items-center gap-2.5">
                        <ScooterLogo size="sm" shape="circle" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-ink group-hover:text-primary truncate">
                              {row.fullName}
                            </span>
                            {isOnline && (
                              <span
                                title="Connecté en télémétrie"
                                className="h-2 w-2 shrink-0 rounded-full bg-emerald"
                              />
                            )}
                            {!row.active && (
                              <span className="text-[10px] font-bold text-ruby">
                                (Suspendu)
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[11px] text-muted max-w-[240px]">
                            {row.sectionName || `@${row.username}`}
                            {row.assignedCommunes.length > 0
                              ? ` · ${row.assignedCommunes.slice(0, 2).join(', ')}${
                                  row.assignedCommunes.length > 2
                                    ? ` +${row.assignedCommunes.length - 2}`
                                    : ''
                                }`
                              : ' · Aucune commune'}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pe-3">
                      <div className="flex items-center gap-2 min-w-[100px]">
                        <span
                          className={`font-mono-tabular w-8 font-extrabold ${scoreToneClass(
                            row.score,
                            row.hasActivity
                          )}`}
                        >
                          {row.hasActivity ? row.score : '—'}
                        </span>
                        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-line">
                          <div
                            className={`h-full rounded-full ${scoreBarClass(
                              row.score,
                              row.hasActivity
                            )}`}
                            style={{ width: `${row.hasActivity ? row.score : 0}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pe-3 text-end font-mono-tabular">
                      <span className="font-bold text-emerald">{row.treatedCount}</span>
                      <span className="text-muted"> / {row.assignedCount}</span>
                    </td>
                    <td className="py-2.5 pe-3 text-end font-mono-tabular font-bold text-ink">
                      {row.hasActivity ? `${row.resolutionRate}%` : '—'}
                    </td>
                    <td className="py-2.5 pe-3 text-end font-mono-tabular">
                      <span
                        className={
                          row.evidenceRate >= 80
                            ? 'font-bold text-emerald'
                            : row.evidenceRate >= 50
                              ? 'font-semibold text-amber'
                              : 'text-muted'
                        }
                      >
                        {row.hasActivity ? `${row.evidenceRate}%` : '—'}
                      </span>
                    </td>
                    <td className="py-2.5 pe-3 text-end font-mono-tabular">
                      <div className="font-semibold text-ink">
                        {row.avgDelayDays !== null ? `${row.avgDelayDays} j` : '—'}
                      </div>
                      {row.treatedCount > 0 && (
                        <div className="text-[10px] text-muted">
                          SLA {row.onTimeRate}%
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 pe-3 text-end font-mono-tabular">
                      {row.overdueCount > 0 ? (
                        <span className="font-bold text-ruby">
                          {row.overdueCount}
                        </span>
                      ) : (
                        <span className="text-muted">0</span>
                      )}
                    </td>
                    <td className="py-2.5 pe-3 text-end font-mono-tabular">
                      <span
                        className={`font-semibold ${
                          row.rejectionRate > 15 ? 'text-ruby' : 'text-muted'
                        }`}
                      >
                        {row.rejectionRate}%
                      </span>
                    </td>
                    <td className="py-2.5 text-end">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedUserId(row.userId);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-line bg-canvas-soft px-2 py-1 text-[11px] font-semibold text-ink hover:border-primary hover:text-primary cursor-pointer"
                      >
                        <span>Voir</span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </>
      )}

      {/* Interactive Scooter Performance Detail Modal */}
      <Modal
        open={Boolean(inspected)}
        onClose={() => setInspectedUserId(null)}
        title={
          inspected
            ? `Fiche performance #${inspected.rank} — ${inspected.fullName}`
            : 'Performance Scooter'
        }
        maxWidth="max-w-xl"
        footer={
          inspected && (
            <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2 w-full">
              <div className="flex flex-wrap items-center gap-2">
                {onOpenAssignmentsForUser && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      const uid = inspected.userId;
                      setInspectedUserId(null);
                      onOpenAssignmentsForUser(uid);
                    }}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Gérer communes
                  </Button>
                )}
                {onOpenFleetTab && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setInspectedUserId(null);
                      onOpenFleetTab();
                    }}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Flotte &amp; Dossiers
                  </Button>
                )}
                {onOpenExpertMap && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setInspectedUserId(null);
                      onOpenExpertMap();
                    }}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Nav Expert
                  </Button>
                )}
              </div>
              <Button
                size="sm"
                variant="primary"
                className="w-full sm:w-auto justify-center"
                onClick={() => setInspectedUserId(null)}
              >
                Fermer
              </Button>
            </div>
          )
        }
      >
        {inspected && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-line bg-canvas-soft p-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <ScooterLogo size="md" shape="circle" />
                <div className="min-w-0">
                  <div className="font-bold text-sm text-ink truncate">
                    {inspected.fullName}
                  </div>
                  <div className="text-[11px] text-muted">
                    @{inspected.username} · {inspected.sectionName || 'Sans section'} ·{' '}
                    {inspected.active ? 'Compte actif' : 'Suspendu'}
                  </div>
                </div>
              </div>
              <div className="text-end">
                <div
                  className={`font-mono-tabular text-2xl font-extrabold leading-none ${scoreToneClass(
                    inspected.score,
                    inspected.hasActivity
                  )}`}
                >
                  {inspected.hasActivity ? `${inspected.score} / 100` : '—'}
                </div>
                <div className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                  Indice de performance
                </div>
              </div>
            </div>

            {/* Score Breakdown */}
            <div className="space-y-2 rounded-[var(--radius-control)] border border-line p-3.5">
              <div className="flex items-center justify-between font-bold text-ink">
                <span className="inline-flex items-center gap-1.5">
                  <Award className="h-3.5 w-3.5 text-primary" />
                  Décomposition du score
                </span>
                <span className="font-mono-tabular text-muted">
                  {period === 'week' ? `Semaine ${selectedWeek}` : 'Cumul global'}
                </span>
              </div>
              {[
                {
                  label: 'Taux de résolution',
                  pts: inspected.scoreBreakdown.resolutionPts,
                  max: 35,
                  detail: `${inspected.resolutionRate}% (${inspected.treatedCount}/${inspected.assignedCount})`,
                },
                {
                  label: 'Respect délais SLA',
                  pts: inspected.scoreBreakdown.slaPts,
                  max: 25,
                  detail: `${inspected.onTimeRate}% à temps · ${inspected.overdueCount} retard(s)`,
                },
                {
                  label: 'Preuves terrain (GPS + Photo APRÈS)',
                  pts: inspected.scoreBreakdown.evidencePts,
                  max: 20,
                  detail: `${inspected.evidenceRate}% conformes`,
                },
                {
                  label: 'Qualité & validation',
                  pts: inspected.scoreBreakdown.qualityPts,
                  max: 10,
                  detail: `${inspected.rejectionRate}% rejet`,
                },
                {
                  label: 'Volume traité (vs leader flotte)',
                  pts: inspected.scoreBreakdown.volumePts,
                  max: 10,
                  detail: `${inspected.treatedCount} clôturée(s) · ${inspected.criticalTreatedCount} prioritaire(s)`,
                },
              ].map((b) => {
                const pct = Math.min(100, Math.round((b.pts / b.max) * 100));
                return (
                  <div key={b.label} className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                      <span className="font-semibold text-ink">{b.label}</span>
                      <span className="font-mono-tabular text-muted">
                        <strong className="text-ink">{b.pts}</strong> / {b.max} pts · {b.detail}
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                      <div
                        className="h-full rounded-full bg-primary"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Operational Counters & Live Telemetry */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-line bg-canvas-soft p-2.5">
                <div className="flex items-center gap-1 text-[10px] text-muted">
                  <CheckCircle2 className="h-3 w-3 text-emerald" /> Traitées (S{selectedWeek.replace('S', '')})
                </div>
                <div className="mt-1 font-mono-tabular text-base font-extrabold text-ink">
                  {inspected.weekTreatedCount}
                </div>
              </div>
              <div className="rounded-lg border border-line bg-canvas-soft p-2.5">
                <div className="flex items-center gap-1 text-[10px] text-muted">
                  <Clock className="h-3 w-3 text-amber" /> Ouvertes
                </div>
                <div className="mt-1 font-mono-tabular text-base font-extrabold text-ink">
                  {inspected.openCount}
                </div>
              </div>
              <div className="rounded-lg border border-line bg-canvas-soft p-2.5">
                <div className="flex items-center gap-1 text-[10px] text-muted">
                  <AlertTriangle className="h-3 w-3 text-ruby" /> Hors délai
                </div>
                <div className="mt-1 font-mono-tabular text-base font-extrabold text-ruby">
                  {inspected.overdueCount}
                </div>
              </div>
              <div className="rounded-lg border border-line bg-canvas-soft p-2.5">
                <div className="flex items-center gap-1 text-[10px] text-muted">
                  <Camera className="h-3 w-3 text-primary" /> Preuves GPS+Photo
                </div>
                <div className="mt-1 font-mono-tabular text-base font-extrabold text-ink">
                  {inspected.evidenceRate}%
                </div>
              </div>
            </div>

            <div className="rounded-[var(--radius-control)] border border-line bg-canvas-soft p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
                  Communes affectées ({inspected.assignedCommunes.length})
                </span>
                {inspectedTelemetry && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                    <Radio className="h-3 w-3" />
                    {inspectedTelemetry.connectionState === 'offline'
                      ? 'Hors ligne'
                      : `En ligne · ${inspectedTelemetry.batteryLevel !== null ? `${inspectedTelemetry.batteryLevel}%` : '—'}`}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-muted leading-relaxed">
                {inspected.assignedCommunes.length > 0
                  ? inspected.assignedCommunes.join(' · ')
                  : 'Aucune commune actuellement affectée.'}
              </p>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
};
