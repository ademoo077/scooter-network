import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CirclePlus,
  Database,
  Edit3,
  FolderTree,
  GitBranch,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import { useTaxonomy } from '../context/TaxonomyContext';
import {
  api,
  ApiError,
  TaxonomyData,
  TaxonomyDomain,
  TaxonomyEpicPayload,
  TaxonomyGroupPayload,
  TaxonomySubType,
  TaxonomySubTypePayload,
  TaxonomyTypePayload,
} from '../utils/api';
import { AnomalyPriority, CirconscriptionId } from '../types/anomaly';

type TaxonomyTab = 'groups' | 'domains' | 'types' | 'epics' | 'tree';
type StatusFilter = 'active' | 'all' | 'archived';

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

interface ConfirmDialogState {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'primary';
  onConfirm: () => Promise<void>;
}

type RunAction = (
  action: () => Promise<{ taxonomy: TaxonomyData }>,
  message: string
) => Promise<boolean>;

const inputClass =
  'w-full min-h-10 rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted/70 outline-none transition-colors duration-150 focus:border-primary-bright focus:ring-2 focus:ring-primary-bright/15 disabled:cursor-not-allowed disabled:bg-canvas-soft disabled:opacity-70';
const labelClass =
  'mb-1.5 block text-[11px] font-semibold uppercase tracking-wide text-muted';
const primaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary-solid px-4 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-primary-solid-bright disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
const secondaryButton =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-canvas-soft disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
const iconActionButton =
  'inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-muted transition-colors duration-150 hover:bg-canvas-soft hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';
const dangerButton =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-ruby/25 bg-ruby/10 px-3 text-xs font-semibold text-ruby whitespace-nowrap shrink-0 transition-colors duration-150 hover:bg-ruby/15 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer';

const PRESET_COLORS = [
  '#0f766e',
  '#0b3a8f',
  '#1d4ed8',
  '#d97706',
  '#be123c',
  '#0369a1',
  '#4f46e5',
  '#475569',
];

const PRIORITY_META: Record<
  AnomalyPriority,
  { label: string; dotClass: string; textClass: string }
> = {
  critique: {
    label: 'Critique',
    dotClass: 'bg-ruby',
    textClass: 'text-ruby',
  },
  haute: {
    label: 'Haute',
    dotClass: 'bg-amber',
    textClass: 'text-amber',
  },
  normale: {
    label: 'Normale',
    dotClass: 'bg-emerald',
    textClass: 'text-emerald',
  },
};

function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function slugifyTypeId(label: string): string {
  return label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

function isActiveItem(item: { active?: boolean }): boolean {
  return item.active !== false;
}

function matchesStatus(item: { active?: boolean }, status: StatusFilter): boolean {
  if (status === 'all') return true;
  if (status === 'active') return isActiveItem(item);
  return !isActiveItem(item);
}

function priorities(): AnomalyPriority[] {
  return ['critique', 'haute', 'normale'];
}

export const TaxonomyControlPanel: React.FC = () => {
  const { refreshTaxonomy } = useTaxonomy();
  const [taxonomy, setTaxonomy] = useState<TaxonomyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<TaxonomyTab>('domains');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [query, setQuery] = useState('');
  const [domainGroupFilter, setDomainGroupFilter] = useState<number | 'all'>('all');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const payload = await api.getTaxonomy();
      setTaxonomy(payload.taxonomy);
      setFeedback(null);
    } catch (err) {
      setFeedback({
        tone: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Impossible de charger la taxonomie.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const applyTaxonomy = useCallback(
    (next: TaxonomyData, message: string) => {
      setTaxonomy(next);
      setFeedback({ tone: 'success', message });
      void refreshTaxonomy();
    },
    [refreshTaxonomy]
  );

  const run: RunAction = useCallback(
    async (action, message) => {
      setBusy(true);
      setFeedback(null);
      try {
        const result = await action();
        applyTaxonomy(result.taxonomy, message);
        return true;
      } catch (err) {
        setFeedback({
          tone: 'error',
          message:
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Opération impossible.',
        });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [applyTaxonomy]
  );

  const groups = taxonomy?.groups ?? [];
  const domains = taxonomy?.domains ?? [];
  const anomalyTypes = taxonomy?.anomalyTypes ?? [];
  const epics = taxonomy?.epics ?? [];

  const counts = useMemo(() => {
    const activeGroups = groups.filter(isActiveItem).length;
    const activeDomains = domains.filter(isActiveItem).length;
    const activeSubtypes = domains.reduce(
      (acc, d) => acc + d.types.filter(isActiveItem).length,
      0
    );
    const activeTypes = anomalyTypes.filter(isActiveItem).length;
    const activeEpics = epics.filter(isActiveItem).length;
    const archivedCount =
      groups.filter((g) => !isActiveItem(g)).length +
      domains.filter((d) => !isActiveItem(d)).length +
      domains.reduce((acc, d) => acc + d.types.filter((t) => !isActiveItem(t)).length, 0) +
      anomalyTypes.filter((t) => !isActiveItem(t)).length +
      epics.filter((e) => !isActiveItem(e)).length;

    return {
      activeGroups,
      activeDomains,
      activeSubtypes,
      activeTypes,
      activeEpics,
      archivedCount,
    };
  }, [groups, domains, anomalyTypes, epics]);

  const domainCountsByGroup = useMemo(() => {
    const map = new Map<number, number>();
    for (const domain of domains) {
      if (statusFilter === 'active' && !isActiveItem(domain)) continue;
      if (statusFilter === 'archived' && isActiveItem(domain)) continue;
      map.set(domain.groupeOrdre, (map.get(domain.groupeOrdre) ?? 0) + 1);
    }
    return map;
  }, [domains, statusFilter]);

  const domainCountsByType = useMemo(() => {
    const map = new Map<string, number>();
    for (const domain of domains) {
      if (!isActiveItem(domain)) continue;
      map.set(domain.macroType, (map.get(domain.macroType) ?? 0) + 1);
    }
    return map;
  }, [domains]);

  const domainCountsByEpic = useMemo(() => {
    const map = new Map<string, number>();
    for (const domain of domains) {
      if (!isActiveItem(domain)) continue;
      map.set(domain.suggestedEpic, (map.get(domain.suggestedEpic) ?? 0) + 1);
    }
    return map;
  }, [domains]);

  const filteredGroups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return groups.filter((group) => {
      if (!matchesStatus(group, statusFilter)) return false;
      if (!needle) return true;
      return [String(group.ordre), group.labelFr, group.labelAr]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [groups, query, statusFilter]);

  const filteredTypes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return anomalyTypes.filter((type) => {
      if (!matchesStatus(type, statusFilter)) return false;
      if (!needle) return true;
      return [type.id, type.labelFr, type.labelAr, type.shortLabelAr]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [anomalyTypes, query, statusFilter]);

  const filteredEpics = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return epics.filter((epic) => {
      if (!matchesStatus(epic, statusFilter)) return false;
      if (!needle) return true;
      return [epic.code, epic.displayCode, epic.label, epic.fullName, epic.scopeFr]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [epics, query, statusFilter]);

  const jumpToGroupDomains = useCallback((groupOrdre: number) => {
    setDomainGroupFilter(groupOrdre);
    setQuery('');
    setTab('domains');
  }, []);

  const navTabs: Array<{
    id: TaxonomyTab;
    label: string;
    count: number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'domains', label: 'Domaines & sous-types', count: counts.activeDomains, icon: GitBranch },
    { id: 'groups', label: 'Groupes', count: counts.activeGroups, icon: Layers },
    { id: 'types', label: 'Types d’anomalie', count: counts.activeTypes, icon: Database },
    { id: 'epics', label: 'EPIC', count: counts.activeEpics, icon: ShieldCheck },
    { id: 'tree', label: 'Arbre complet', count: counts.activeSubtypes, icon: FolderTree },
  ];

  return (
    <div className="space-y-4">
      {/* Top Workspace Header — single flat surface, clean typographic summary */}
      <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
              Référentiel métier · Classification officielle
            </p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-extrabold text-ink sm:text-xl">
              <Database className="h-5 w-5 shrink-0 text-primary" />
              Point de contrôle
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-muted">
              Pilotez les groupes, domaines, sous-types terrain, catégories A4 et périmètres
              EPIC. Chaque mise à jour synchronise immédiatement la saisie terrain, le registre
              et les synthèses.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div
              className="inline-flex rounded-xl border border-line bg-canvas-soft p-1"
              role="group"
              aria-label="Filtre de statut"
            >
              {(
                [
                  { id: 'active', label: 'Actifs' },
                  { id: 'all', label: 'Tous' },
                  {
                    id: 'archived',
                    label:
                      counts.archivedCount > 0
                        ? `Archivés (${counts.archivedCount})`
                        : 'Archivés',
                  },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStatusFilter(item.id)}
                  className={`min-h-8 rounded-lg px-2.5 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                    statusFilter === item.id
                      ? 'bg-surface text-ink shadow-xs'
                      : 'text-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void load()}
              disabled={loading || busy}
              className={secondaryButton}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Recharger
            </button>
          </div>
        </div>

        {/* Unboxed summary strip (tabular figures, subtle hairline dividers) */}
        <dl className="mt-4 grid grid-cols-2 divide-y divide-line border-t border-line pt-3 sm:grid-cols-5 sm:divide-x sm:divide-y-0">
          {[
            { label: 'Groupes actifs', value: counts.activeGroups, target: 'groups' as const },
            { label: 'Domaines actifs', value: counts.activeDomains, target: 'domains' as const },
            { label: 'Sous-types terrain', value: counts.activeSubtypes, target: 'tree' as const },
            { label: 'Catégories A4', value: counts.activeTypes, target: 'types' as const },
            { label: 'EPIC configurés', value: counts.activeEpics, target: 'epics' as const },
          ].map((stat, idx) => (
            <div
              key={stat.label}
              className={`py-2 sm:py-0 ${idx > 0 ? 'sm:pl-4' : ''} ${idx < 4 ? 'sm:pr-4' : ''}`}
            >
              <dt className="text-[11px] font-medium text-muted">{stat.label}</dt>
              <dd className="mt-0.5 flex items-baseline justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setTab(stat.target)}
                  className="font-mono-tabular text-xl font-bold text-ink transition-colors hover:text-primary cursor-pointer"
                >
                  {stat.value}
                </button>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.tone === 'success'
              ? 'border-emerald/30 bg-emerald/10 text-emerald'
              : 'border-ruby/30 bg-ruby/10 text-ruby'
          }`}
        >
          <div className="flex items-start gap-2">
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded-lg p-1 opacity-75 hover:opacity-100 cursor-pointer"
            aria-label="Fermer le message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Segmented Section Tabs */}
      <nav
        aria-label="Sections du point de contrôle"
        className="rounded-2xl border border-line bg-surface p-1.5"
      >
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar sm:flex-wrap">
          {navTabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setQuery('');
                }}
                className={`inline-flex shrink-0 whitespace-nowrap min-h-10 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                  active
                    ? 'bg-primary-solid text-white'
                    : 'text-muted hover:bg-canvas-soft hover:text-ink'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
                <span
                  className={`font-mono-tabular text-[11px] ${
                    active ? 'text-white/80' : 'text-muted'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {loading && !taxonomy ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-surface py-16 text-sm text-muted">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
          Chargement du référentiel…
        </div>
      ) : (
        <>
          {tab === 'domains' && (
            <DomainsPanel
              taxonomy={taxonomy}
              groups={groups}
              anomalyTypes={anomalyTypes}
              epics={epics}
              query={query}
              onQueryChange={setQuery}
              groupFilter={domainGroupFilter}
              onGroupFilterChange={setDomainGroupFilter}
              statusFilter={statusFilter}
              busy={busy}
              onRun={run}
              onConfirm={setConfirmState}
            />
          )}

          {tab === 'groups' && (
            <GroupsPanel
              groups={filteredGroups}
              domainCounts={domainCountsByGroup}
              query={query}
              onQueryChange={setQuery}
              statusFilter={statusFilter}
              busy={busy}
              onRun={run}
              onConfirm={setConfirmState}
              onInspectDomains={jumpToGroupDomains}
            />
          )}

          {tab === 'types' && (
            <TypesPanel
              types={filteredTypes}
              domainCounts={domainCountsByType}
              query={query}
              onQueryChange={setQuery}
              statusFilter={statusFilter}
              busy={busy}
              onRun={run}
              onConfirm={setConfirmState}
            />
          )}

          {tab === 'epics' && (
            <EpicsPanel
              epics={filteredEpics}
              domainCounts={domainCountsByEpic}
              query={query}
              onQueryChange={setQuery}
              statusFilter={statusFilter}
              busy={busy}
              onRun={run}
              onConfirm={setConfirmState}
            />
          )}

          {tab === 'tree' && (
            <HierarchyTreePanel
              groups={groups}
              domains={domains}
              anomalyTypes={anomalyTypes}
              epics={epics}
              query={query}
              onQueryChange={setQuery}
              statusFilter={statusFilter}
              onJumpToDomain={(groupOrdre) => jumpToGroupDomains(groupOrdre)}
            />
          )}
        </>
      )}

      {confirmState && (
        <ConfirmDialog
          state={confirmState}
          busy={busy}
          onClose={() => setConfirmState(null)}
        />
      )}
    </div>
  );
};

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
  footer,
  maxWidth = 'max-w-xl',
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-3 backdrop-blur-xs sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={`flex max-h-[90dvh] w-full ${maxWidth} flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-xl`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-ink">{title}</h3>
            {subtitle && (
              <p className="mt-0.5 text-xs text-muted">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={iconActionButton}
            aria-label="Fermer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-4 py-4 sm:px-5">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-canvas-soft px-4 py-3 sm:px-5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

function ConfirmDialog({
  state,
  busy,
  onClose,
}: {
  state: ConfirmDialogState;
  busy: boolean;
  onClose: () => void;
}) {
  const handleConfirm = async () => {
    await state.onConfirm();
    onClose();
  };

  return (
    <ModalShell
      title={state.title}
      onClose={onClose}
      maxWidth="max-w-md"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className={secondaryButton}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={busy}
            className={
              state.tone === 'danger'
                ? 'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-ruby px-4 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer'
                : primaryButton
            }
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {state.confirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm leading-relaxed text-muted">{state.description}</p>
    </ModalShell>
  );
}

function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-canvas-soft/50 px-4 py-12 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface text-muted">
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-xs text-muted">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={`${primaryButton} mt-4`}
        >
          <CirclePlus className="h-4 w-4" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

function StatusDot({ active }: { active: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
      <span
        className={`h-2 w-2 rounded-full ${active ? 'bg-emerald' : 'bg-amber'}`}
      />
      {active ? 'Actif' : 'Archivé'}
    </span>
  );
}

/* ============================================================================
 * 1. GROUPES PANEL
 * ========================================================================== */
function GroupsPanel({
  groups,
  domainCounts,
  query,
  onQueryChange,
  statusFilter,
  busy,
  onRun,
  onConfirm,
  onInspectDomains,
}: {
  groups: TaxonomyData['groups'];
  domainCounts: Map<number, number>;
  query: string;
  onQueryChange: (val: string) => void;
  statusFilter: StatusFilter;
  busy: boolean;
  onRun: RunAction;
  onConfirm: (state: ConfirmDialogState) => void;
  onInspectDomains: (groupOrdre: number) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  const [labelFr, setLabelFr] = useState('');
  const [labelAr, setLabelAr] = useState('');

  const openCreate = () => {
    setEditing(null);
    setLabelFr('');
    setLabelAr('');
    setModalOpen(true);
  };

  const openEdit = (group: TaxonomyData['groups'][number]) => {
    setEditing(group.ordre);
    setLabelFr(group.labelFr);
    setLabelAr(group.labelAr);
    setModalOpen(true);
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!labelFr.trim() || !labelAr.trim()) return;
    const payload: TaxonomyGroupPayload = {
      labelFr: labelFr.trim(),
      labelAr: labelAr.trim(),
    };
    const action =
      editing === null
        ? () => api.createTaxonomyGroup(payload)
        : () => api.updateTaxonomyGroup(editing, payload);
    const ok = await onRun(
      action,
      editing === null ? 'Groupe ajouté au référentiel.' : 'Groupe mis à jour.'
    );
    if (ok) setModalOpen(false);
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-ink">
            Groupes d’anomalie · Niveau 1
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Structure de premier niveau. Cliquez sur le compteur de domaines pour gérer les
            domaines associés.
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryButton}>
          <CirclePlus className="h-4 w-4" />
          Nouveau groupe
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            className={`${inputClass} pl-9`}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Filtrer par ordre, libellé FR ou AR…"
          />
        </div>
        <span className="font-mono-tabular text-xs font-medium text-muted">
          {groups.length} groupe(s) affiché(s)
        </span>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-line">
        <div className="hidden bg-canvas-soft px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted sm:grid sm:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)_130px_96px_150px] sm:gap-3">
          <span>Ordre</span>
          <span>Libellé français</span>
          <span>Libellé arabe</span>
          <span>Domaines</span>
          <span>Statut</span>
          <span className="text-right">Actions</span>
        </div>

        <div className="divide-y divide-line">
          {groups.map((group) => {
            const active = isActiveItem(group);
            const domainCount = domainCounts.get(group.ordre) ?? 0;
            return (
              <div
                key={group.ordre}
                className={`grid gap-2 px-4 py-3 transition-colors duration-150 hover:bg-canvas-soft/60 sm:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)_130px_96px_150px] sm:items-center sm:gap-3 ${
                  !active ? 'opacity-70' : ''
                }`}
              >
                <div className="flex items-center justify-between sm:block">
                  <span className="font-mono-tabular inline-flex items-center rounded-lg border border-line bg-canvas-soft px-2 py-0.5 text-xs font-bold text-ink">
                    #{group.ordre}
                  </span>
                  <div className="sm:hidden">
                    <StatusDot active={active} />
                  </div>
                </div>

                <p className="text-sm font-semibold text-ink break-words">
                  {group.labelFr}
                </p>

                <p
                  dir="rtl"
                  className="font-arabic text-sm text-ink break-words sm:text-right"
                >
                  {group.labelAr}
                </p>

                <div>
                  <button
                    type="button"
                    onClick={() => onInspectDomains(group.ordre)}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-canvas-soft px-2.5 text-xs font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-surface cursor-pointer"
                  >
                    <span className="font-mono-tabular">{domainCount}</span>
                    <span>domaine{domainCount > 1 ? 's' : ''}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="hidden sm:block">
                  <StatusDot active={active} />
                </div>

                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(group)}
                    className={iconActionButton}
                    title="Modifier le groupe"
                    aria-label={`Modifier ${group.labelFr}`}
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  {!active ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onRun(
                          () => api.updateTaxonomyGroup(group.ordre, { active: true }),
                          `Groupe « ${group.labelFr} » réactivé.`
                        )
                      }
                      className={secondaryButton}
                      title="Réactiver le groupe"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Réactiver
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onConfirm({
                          title:
                            domainCount > 0
                              ? `Archiver le groupe #${group.ordre} ?`
                              : `Supprimer le groupe #${group.ordre} ?`,
                          description:
                            domainCount > 0
                              ? `Le groupe « ${group.labelFr} » contient ${domainCount} domaine(s). Il sera archivé avec ses domaines pour préserver l’historique des signalements et pourra être réactivé ultérieurement.`
                              : `Le groupe « ${group.labelFr} » n’a aucun domaine rattaché et sera supprimé définitivement.`,
                          confirmLabel: domainCount > 0 ? 'Archiver' : 'Supprimer',
                          tone: 'danger',
                          onConfirm: async () => {
                            await onRun(
                              () => api.deleteTaxonomyGroup(group.ordre),
                              domainCount > 0
                                ? 'Groupe et domaines associés archivés.'
                                : 'Groupe supprimé.'
                            );
                          },
                        })
                      }
                      className={iconActionButton}
                      title={domainCount > 0 ? 'Archiver le groupe' : 'Supprimer le groupe'}
                      aria-label={`Supprimer ${group.labelFr}`}
                    >
                      {domainCount > 0 ? (
                        <Archive className="h-4 w-4 text-amber" />
                      ) : (
                        <Trash2 className="h-4 w-4 text-ruby" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {groups.length === 0 && (
          <div className="p-4">
            <EmptyState
              icon={Layers}
              title={
                statusFilter === 'archived'
                  ? 'Aucun groupe archivé'
                  : 'Aucun groupe trouvé'
              }
              description={
                query
                  ? 'Aucun groupe ne correspond à votre recherche.'
                  : 'Ajoutez un premier groupe de classification.'
              }
              actionLabel={statusFilter !== 'archived' ? 'Nouveau groupe' : undefined}
              onAction={statusFilter !== 'archived' ? openCreate : undefined}
            />
          </div>
        )}
      </div>

      {modalOpen && (
        <ModalShell
          title={
            editing === null
              ? 'Nouveau groupe d’anomalie'
              : `Modifier le groupe #${editing}`
          }
          subtitle="Saisissez le libellé officiel en français et en arabe."
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className={secondaryButton}
              >
                Annuler
              </button>
              <button
                type="submit"
                form="group-form"
                disabled={busy || !labelFr.trim() || !labelAr.trim()}
                className={primaryButton}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing === null ? 'Créer le groupe' : 'Enregistrer'}
              </button>
            </>
          }
        >
          <form id="group-form" onSubmit={(e) => void submit(e)} className="space-y-4">
            <div>
              <label className={labelClass}>Libellé français *</label>
              <input
                className={inputClass}
                value={labelFr}
                onChange={(e) => setLabelFr(e.target.value)}
                placeholder="ex: Propreté et déchets"
                autoFocus
                required
              />
            </div>
            <div>
              <label className={labelClass}>Libellé arabe *</label>
              <input
                className={`${inputClass} font-arabic`}
                dir="rtl"
                value={labelAr}
                onChange={(e) => setLabelAr(e.target.value)}
                placeholder="مثال: النظافة والنفايات"
                required
              />
            </div>
          </form>
        </ModalShell>
      )}
    </section>
  );
}

/* ============================================================================
 * 2. DOMAINES & SOUS-TYPES PANEL (MASTER-DETAIL WORKSPACE)
 * ========================================================================== */
function DomainsPanel({
  taxonomy,
  groups,
  anomalyTypes,
  epics,
  query,
  onQueryChange,
  groupFilter,
  onGroupFilterChange,
  statusFilter,
  busy,
  onRun,
  onConfirm,
}: {
  taxonomy: TaxonomyData | null;
  groups: TaxonomyData['groups'];
  anomalyTypes: TaxonomyData['anomalyTypes'];
  epics: TaxonomyData['epics'];
  query: string;
  onQueryChange: (value: string) => void;
  groupFilter: number | 'all';
  onGroupFilterChange: (value: number | 'all') => void;
  statusFilter: StatusFilter;
  busy: boolean;
  onRun: RunAction;
  onConfirm: (state: ConfirmDialogState) => void;
}) {
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [epicFilter, setEpicFilter] = useState<string>('all');
  const [selectedOrdre, setSelectedOrdre] = useState<number | null>(null);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  // Domain create/edit modal state
  const [domainModalOpen, setDomainModalOpen] = useState(false);
  const [editingDomainOrdre, setEditingDomainOrdre] = useState<number | null>(null);
  const [groupeOrdre, setGroupeOrdre] = useState<number>(groups[0]?.ordre ?? 1);
  const [labelFr, setLabelFr] = useState('');
  const [domaineAr, setDomaineAr] = useState('');
  const [macroType, setMacroType] = useState(anomalyTypes[0]?.id ?? '');
  const [suggestedEpic, setSuggestedEpic] = useState(epics[0]?.code ?? '');
  const [priority, setPriority] = useState<AnomalyPriority>('normale');

  // Subtype inline editor state inside inspector
  const [subEditing, setSubEditing] = useState<number | null>(null);
  const [subLabelFr, setSubLabelFr] = useState('');
  const [subLabelAr, setSubLabelAr] = useState('');

  const allDomains = taxonomy?.domains ?? [];

  const filteredDomains = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return allDomains.filter((domain) => {
      if (!matchesStatus(domain, statusFilter)) return false;
      if (groupFilter !== 'all' && domain.groupeOrdre !== groupFilter) return false;
      if (typeFilter !== 'all' && domain.macroType !== typeFilter) return false;
      if (epicFilter !== 'all' && domain.suggestedEpic !== epicFilter) return false;
      if (!needle) return true;
      const group = groups.find((g) => g.ordre === domain.groupeOrdre);
      const subtypeText = domain.types
        .map((t) => `${t.labelAr} ${t.labelFr ?? ''}`)
        .join(' ');
      return [
        String(domain.ordre),
        domain.domaineAr,
        domain.labelFr ?? '',
        group?.labelFr ?? '',
        group?.labelAr ?? '',
        domain.suggestedEpic,
        subtypeText,
      ]
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [allDomains, groups, query, statusFilter, groupFilter, typeFilter, epicFilter]);

  useEffect(() => {
    if (
      selectedOrdre !== null &&
      allDomains.some((d) => d.ordre === selectedOrdre)
    ) {
      return;
    }
    if (filteredDomains.length > 0) {
      setSelectedOrdre(filteredDomains[0].ordre);
    } else {
      setSelectedOrdre(null);
    }
  }, [filteredDomains, allDomains, selectedOrdre]);

  const selectedDomain = useMemo(
    () => allDomains.find((d) => d.ordre === selectedOrdre) ?? null,
    [allDomains, selectedOrdre]
  );

  useEffect(() => {
    setSubEditing(null);
    setSubLabelFr('');
    setSubLabelAr('');
  }, [selectedOrdre]);

  const activeGroups = useMemo(() => groups.filter(isActiveItem), [groups]);
  const activeTypes = useMemo(
    () => anomalyTypes.filter(isActiveItem),
    [anomalyTypes]
  );
  const activeEpics = useMemo(() => epics.filter(isActiveItem), [epics]);

  const openCreateDomain = () => {
    setEditingDomainOrdre(null);
    setGroupeOrdre(
      groupFilter !== 'all'
        ? groupFilter
        : activeGroups[0]?.ordre ?? groups[0]?.ordre ?? 1
    );
    setLabelFr('');
    setDomaineAr('');
    setMacroType(
      typeFilter !== 'all'
        ? typeFilter
        : activeTypes[0]?.id ?? anomalyTypes[0]?.id ?? ''
    );
    setSuggestedEpic(
      epicFilter !== 'all'
        ? epicFilter
        : activeEpics[0]?.code ?? epics[0]?.code ?? ''
    );
    setPriority('normale');
    setDomainModalOpen(true);
  };

  const openEditDomain = (domain: TaxonomyDomain) => {
    setEditingDomainOrdre(domain.ordre);
    setGroupeOrdre(domain.groupeOrdre);
    setLabelFr(domain.labelFr ?? '');
    setDomaineAr(domain.domaineAr);
    setMacroType(domain.macroType);
    setSuggestedEpic(domain.suggestedEpic);
    setPriority(domain.priority ?? 'normale');
    setDomainModalOpen(true);
  };

  const submitDomain = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!domaineAr.trim() || !macroType || !suggestedEpic) return;
    const payload = {
      groupeOrdre,
      labelFr: labelFr.trim(),
      domaineAr: domaineAr.trim(),
      macroType,
      suggestedEpic,
      priority,
    };
    const action =
      editingDomainOrdre === null
        ? () => api.createTaxonomyDomain(payload)
        : () => api.updateTaxonomyDomain(editingDomainOrdre, payload);
    const ok = await onRun(
      action,
      editingDomainOrdre === null ? 'Domaine créé.' : 'Domaine mis à jour.'
    );
    if (ok) setDomainModalOpen(false);
  };

  const resetSub = () => {
    setSubEditing(null);
    setSubLabelFr('');
    setSubLabelAr('');
  };

  const submitSub = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!selectedDomain || !subLabelAr.trim()) return;
    const payload: TaxonomySubTypePayload = {
      labelFr: subLabelFr.trim(),
      labelAr: subLabelAr.trim(),
    };
    const action =
      subEditing === null
        ? () => api.createTaxonomySubtype(selectedDomain.ordre, payload)
        : () =>
            api.updateTaxonomySubtype(selectedDomain.ordre, subEditing, payload);
    const ok = await onRun(
      action,
      subEditing === null ? 'Sous-type ajouté.' : 'Sous-type mis à jour.'
    );
    if (ok) resetSub();
  };

  const clearFilters = () => {
    onQueryChange('');
    onGroupFilterChange('all');
    setTypeFilter('all');
    setEpicFilter('all');
  };

  const hasActiveFilters =
    Boolean(query.trim()) ||
    groupFilter !== 'all' ||
    typeFilter !== 'all' ||
    epicFilter !== 'all';

  const inspectorBody = selectedDomain ? (
    <DomainInspector
      domain={selectedDomain}
      group={groups.find((g) => g.ordre === selectedDomain.groupeOrdre)}
      typeMeta={anomalyTypes.find((t) => t.id === selectedDomain.macroType)}
      epicMeta={epics.find((e) => e.code === selectedDomain.suggestedEpic)}
      statusFilter={statusFilter}
      busy={busy}
      subEditing={subEditing}
      subLabelFr={subLabelFr}
      subLabelAr={subLabelAr}
      onSubLabelFrChange={setSubLabelFr}
      onSubLabelArChange={setSubLabelAr}
      onSubmitSub={submitSub}
      onResetSub={resetSub}
      onStartEditSub={(sub) => {
        setSubEditing(sub.ordre);
        setSubLabelFr(sub.labelFr ?? '');
        setSubLabelAr(sub.labelAr);
      }}
      onToggleDomainActive={() =>
        void onRun(
          () =>
            api.updateTaxonomyDomain(selectedDomain.ordre, {
              active: !isActiveItem(selectedDomain),
            }),
          isActiveItem(selectedDomain) ? 'Domaine archivé.' : 'Domaine réactivé.'
        )
      }
      onEditDomain={() => openEditDomain(selectedDomain)}
      onDeleteDomain={() =>
        onConfirm({
          title: `Supprimer ou archiver le domaine #${selectedDomain.ordre} ?`,
          description: `Si des signalements utilisent déjà « ${selectedDomain.domaineAr} », il sera archivé sans perte d’historique. Sinon, il sera supprimé définitivement avec ses sous-types.`,
          confirmLabel: 'Confirmer',
          tone: 'danger',
          onConfirm: async () => {
            await onRun(
              () => api.deleteTaxonomyDomain(selectedDomain.ordre),
              'Domaine mis à jour.'
            );
          },
        })
      }
      onToggleSubtypeActive={(sub) =>
        void onRun(
          () =>
            api.updateTaxonomySubtype(selectedDomain.ordre, sub.ordre, {
              active: !isActiveItem(sub),
            }),
          isActiveItem(sub) ? 'Sous-type archivé.' : 'Sous-type réactivé.'
        )
      }
      onDeleteSubtype={(sub) =>
        onConfirm({
          title: `Supprimer le sous-type #${sub.ordre} ?`,
          description: `Le sous-type « ${sub.labelAr} » sera archivé s’il est lié à des signalements existants, ou supprimé s’il n’a jamais été utilisé.`,
          confirmLabel: 'Confirmer',
          tone: 'danger',
          onConfirm: async () => {
            await onRun(
              () => api.deleteTaxonomySubtype(selectedDomain.ordre, sub.ordre),
              'Sous-type supprimé ou archivé.'
            );
          },
        })
      }
    />
  ) : (
    <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-canvas-soft/40 p-6 text-center">
      <GitBranch className="h-6 w-6 text-muted" />
      <p className="mt-3 text-sm font-semibold text-ink">
        Sélectionnez un domaine
      </p>
      <p className="mt-1 max-w-xs text-xs text-muted">
        Cliquez sur une ligne à gauche pour inspecter ses paramètres et gérer ses
        sous-types terrain sans quitter la liste.
      </p>
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <section className="rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-ink">
              Domaines & sous-types · Niveaux 2 et 3
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Sélectionnez un domaine pour gérer ses sous-types en direct dans l’inspecteur.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateDomain}
            className={primaryButton}
          >
            <CirclePlus className="h-4 w-4" />
            Nouveau domaine
          </button>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              className={`${inputClass} pl-9`}
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Domaine, sous-type, #ordre…"
            />
          </div>

          <select
            className={inputClass}
            value={groupFilter === 'all' ? 'all' : String(groupFilter)}
            onChange={(e) =>
              onGroupFilterChange(
                e.target.value === 'all' ? 'all' : Number(e.target.value)
              )
            }
            aria-label="Filtrer par groupe"
          >
            <option value="all">Tous les groupes ({groups.length})</option>
            {groups.map((g) => (
              <option key={g.ordre} value={g.ordre}>
                #{g.ordre} · {g.labelFr}
              </option>
            ))}
          </select>

          <select
            className={inputClass}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filtrer par catégorie A4"
          >
            <option value="all">Toutes les catégories A4</option>
            {anomalyTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.labelFr}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              className={inputClass}
              value={epicFilter}
              onChange={(e) => setEpicFilter(e.target.value)}
              aria-label="Filtrer par EPIC"
            >
              <option value="all">Tous les EPIC</option>
              {epics.map((ep) => (
                <option key={ep.code} value={ep.code}>
                  {ep.displayCode} · {ep.label}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className={iconActionButton}
                title="Réinitialiser les filtres"
                aria-label="Réinitialiser les filtres"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-2.5 flex items-center justify-between text-xs text-muted">
          <span className="font-mono-tabular">
            {filteredDomains.length} domaine(s) affiché(s)
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Tout afficher
            </button>
          )}
        </div>
      </section>

      {/* Split Master-Detail Workspace */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px] xl:items-start">
        {/* Left: Domain list */}
        <section className="overflow-hidden rounded-2xl border border-line bg-surface">
          <div className="hidden bg-canvas-soft px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted md:grid md:grid-cols-[56px_minmax(0,1.4fr)_minmax(0,1fr)_120px_86px] md:gap-3">
            <span>#</span>
            <span>Domaine</span>
            <span>Groupe · Catégorie</span>
            <span>EPIC · Priorité</span>
            <span className="text-right">Sous-types</span>
          </div>

          <div className="max-h-[680px] divide-y divide-line overflow-y-auto">
            {filteredDomains.map((domain) => {
              const group = groups.find((g) => g.ordre === domain.groupeOrdre);
              const type = anomalyTypes.find((t) => t.id === domain.macroType);
              const prio = PRIORITY_META[domain.priority ?? 'normale'];
              const active = isActiveItem(domain);
              const selected = selectedDomain?.ordre === domain.ordre;
              const visibleSubtypeCount = domain.types.filter((sub) =>
                matchesStatus(sub, statusFilter)
              ).length;

              return (
                <div
                  key={domain.ordre}
                  onClick={() => {
                    setSelectedOrdre(domain.ordre);
                    setMobileInspectorOpen(true);
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedOrdre(domain.ordre);
                      setMobileInspectorOpen(true);
                    }
                  }}
                  className={`grid cursor-pointer gap-2 px-4 py-3 text-left transition-colors duration-150 md:grid-cols-[56px_minmax(0,1.4fr)_minmax(0,1fr)_120px_86px] md:items-center md:gap-3 ${
                    selected
                      ? 'bg-primary-bright/8 ring-1 ring-inset ring-primary-bright/25'
                      : 'hover:bg-canvas-soft/65'
                  } ${!active ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-center justify-between md:block">
                    <span className="font-mono-tabular inline-flex items-center rounded-lg border border-line bg-canvas-soft px-2 py-0.5 text-xs font-bold text-ink">
                      {domain.ordre}
                    </span>
                    <span className="font-mono-tabular text-xs font-semibold text-primary md:hidden">
                      {visibleSubtypeCount} sous-type(s)
                    </span>
                  </div>

                  <div className="min-w-0">
                    <p
                      dir="rtl"
                      className="font-arabic text-sm font-semibold text-ink break-words text-right md:text-right"
                    >
                      {domain.domaineAr}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {domain.labelFr || 'Libellé FR non renseigné'}
                      {!active && ' · Archivé'}
                    </p>
                  </div>

                  <div className="min-w-0 text-xs">
                    <p className="truncate font-medium text-ink">
                      {group?.labelFr ?? `Groupe #${domain.groupeOrdre}`}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-muted">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: type?.color ?? '#64748b' }}
                      />
                      <span className="truncate">{type?.labelFr ?? domain.macroType}</span>
                    </p>
                  </div>

                  <div className="text-xs">
                    <p className="font-mono-tabular font-semibold text-ink">
                      {domain.suggestedEpic}
                    </p>
                    <p className={`mt-0.5 flex items-center gap-1.5 font-medium ${prio.textClass}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${prio.dotClass}`} />
                      {prio.label}
                    </p>
                  </div>

                  <div className="hidden items-center justify-end gap-1.5 md:flex">
                    <span
                      className={`font-mono-tabular inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold ${
                        selected
                          ? 'border-primary-bright/35 bg-primary-bright/10 text-primary'
                          : 'border-line bg-canvas-soft text-ink'
                      }`}
                    >
                      {visibleSubtypeCount}
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {filteredDomains.length === 0 && (
            <div className="p-4">
              <EmptyState
                icon={GitBranch}
                title="Aucun domaine correspondant"
                description="Modifiez vos filtres ou ajoutez un nouveau domaine métier."
                actionLabel={
                  statusFilter !== 'archived' ? 'Nouveau domaine' : undefined
                }
                onAction={
                  statusFilter !== 'archived' ? openCreateDomain : undefined
                }
              />
            </div>
          )}
        </section>

        {/* Right: Sticky Desktop Inspector */}
        <aside className="hidden xl:block xl:sticky xl:top-4">
          {inspectorBody}
        </aside>
      </div>

      {/* Mobile / Tablet Inspector Drawer Modal */}
      {mobileInspectorOpen && selectedDomain && (
        <div className="xl:hidden">
          <ModalShell
            title={`Domaine #${selectedDomain.ordre}`}
            subtitle={selectedDomain.labelFr || selectedDomain.domaineAr}
            onClose={() => setMobileInspectorOpen(false)}
            maxWidth="max-w-2xl"
          >
            {inspectorBody}
          </ModalShell>
        </div>
      )}

      {/* Create / Edit Domain Modal */}
      {domainModalOpen && (
        <ModalShell
          title={
            editingDomainOrdre === null
              ? 'Nouveau domaine métier'
              : `Modifier le domaine #${editingDomainOrdre}`
          }
          subtitle="Associez le domaine à un groupe, une catégorie A4, un EPIC suggéré et une priorité."
          onClose={() => setDomainModalOpen(false)}
          maxWidth="max-w-2xl"
          footer={
            <>
              <button
                type="button"
                onClick={() => setDomainModalOpen(false)}
                className={secondaryButton}
              >
                Annuler
              </button>
              <button
                type="submit"
                form="domain-form"
                disabled={busy || !domaineAr.trim() || !macroType || !suggestedEpic}
                className={primaryButton}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingDomainOrdre === null ? 'Créer le domaine' : 'Enregistrer'}
              </button>
            </>
          }
        >
          <form
            id="domain-form"
            onSubmit={(e) => void submitDomain(e)}
            className="grid gap-4 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">
              <label className={labelClass}>Groupe parent *</label>
              <select
                className={inputClass}
                value={groupeOrdre}
                onChange={(e) => setGroupeOrdre(Number(e.target.value))}
              >
                {groups.map((group) => (
                  <option key={group.ordre} value={group.ordre}>
                    #{group.ordre} · {group.labelFr}
                    {!isActiveItem(group) ? ' (archivé)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Libellé arabe *</label>
              <input
                dir="rtl"
                className={`${inputClass} font-arabic`}
                value={domaineAr}
                onChange={(e) => setDomaineAr(e.target.value)}
                placeholder="مثال: نفايات منزلية"
                autoFocus
                required
              />
            </div>

            <div>
              <label className={labelClass}>Libellé français (optionnel)</label>
              <input
                className={inputClass}
                value={labelFr}
                onChange={(e) => setLabelFr(e.target.value)}
                placeholder="ex: Déchets ménagers"
              />
            </div>

            <div>
              <label className={labelClass}>Catégorie A4 *</label>
              <select
                className={inputClass}
                value={macroType}
                onChange={(e) => setMacroType(e.target.value)}
              >
                {anomalyTypes.map((type) => (
                  <option key={type.id} value={type.id}>
                    {type.labelFr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>EPIC suggéré *</label>
              <select
                className={inputClass}
                value={suggestedEpic}
                onChange={(e) => setSuggestedEpic(e.target.value)}
              >
                {epics.map((epic) => (
                  <option key={epic.code} value={epic.code}>
                    {epic.displayCode} · {epic.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Priorité par défaut</label>
              <div className="grid grid-cols-3 gap-2">
                {priorities().map((p) => {
                  const meta = PRIORITY_META[p];
                  const selected = priority === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`flex min-h-10 items-center justify-center gap-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-primary-bright bg-primary-bright/10 text-ink'
                          : 'border-line bg-surface text-muted hover:text-ink'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </form>
        </ModalShell>
      )}
    </div>
  );
}

function DomainInspector({
  domain,
  group,
  typeMeta,
  epicMeta,
  statusFilter,
  busy,
  subEditing,
  subLabelFr,
  subLabelAr,
  onSubLabelFrChange,
  onSubLabelArChange,
  onSubmitSub,
  onResetSub,
  onStartEditSub,
  onToggleDomainActive,
  onEditDomain,
  onDeleteDomain,
  onToggleSubtypeActive,
  onDeleteSubtype,
}: {
  domain: TaxonomyDomain;
  group?: TaxonomyData['groups'][number];
  typeMeta?: TaxonomyData['anomalyTypes'][number];
  epicMeta?: TaxonomyData['epics'][number];
  statusFilter: StatusFilter;
  busy: boolean;
  subEditing: number | null;
  subLabelFr: string;
  subLabelAr: string;
  onSubLabelFrChange: (val: string) => void;
  onSubLabelArChange: (val: string) => void;
  onSubmitSub: (e?: React.FormEvent) => Promise<void>;
  onResetSub: () => void;
  onStartEditSub: (sub: TaxonomySubType) => void;
  onToggleDomainActive: () => void;
  onEditDomain: () => void;
  onDeleteDomain: () => void;
  onToggleSubtypeActive: (sub: TaxonomySubType) => void;
  onDeleteSubtype: (sub: TaxonomySubType) => void;
}) {
  const active = isActiveItem(domain);
  const prio = PRIORITY_META[domain.priority ?? 'normale'];
  const visibleSubtypes = domain.types.filter((sub) =>
    matchesStatus(sub, statusFilter)
  );

  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      {/* Inspector Header */}
      <div className="flex items-start justify-between gap-2 border-b border-line pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono-tabular rounded-lg border border-line bg-canvas-soft px-2 py-0.5 text-xs font-bold text-ink">
              Domaine #{domain.ordre}
            </span>
            <StatusDot active={active} />
          </div>
          <h4 dir="rtl" className="font-arabic mt-2 text-base font-bold text-ink">
            {domain.domaineAr}
          </h4>
          {domain.labelFr && (
            <p className="mt-0.5 text-xs font-medium text-muted">{domain.labelFr}</p>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onEditDomain}
            className={iconActionButton}
            title="Modifier ce domaine"
            aria-label="Modifier ce domaine"
          >
            <Edit3 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onToggleDomainActive}
            className={iconActionButton}
            title={active ? 'Archiver le domaine' : 'Réactiver le domaine'}
            aria-label={active ? 'Archiver le domaine' : 'Réactiver le domaine'}
          >
            {active ? (
              <Archive className="h-4 w-4 text-amber" />
            ) : (
              <RotateCcw className="h-4 w-4 text-emerald" />
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDeleteDomain}
            className={iconActionButton}
            title="Supprimer ou archiver"
            aria-label="Supprimer le domaine"
          >
            <Trash2 className="h-4 w-4 text-ruby" />
          </button>
        </div>
      </div>

      {/* Metadata Grid — clean unboxed typography */}
      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 border-b border-line pb-3 text-xs">
        <div>
          <dt className="text-[11px] text-muted">Groupe</dt>
          <dd className="mt-0.5 font-semibold text-ink truncate">
            {group?.labelFr ?? `#${domain.groupeOrdre}`}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Catégorie A4</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 font-semibold text-ink truncate">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: typeMeta?.color ?? '#64748b' }}
            />
            <span className="truncate">{typeMeta?.labelFr ?? domain.macroType}</span>
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">EPIC suggéré</dt>
          <dd className="font-mono-tabular mt-0.5 font-semibold text-ink">
            {epicMeta ? `${epicMeta.displayCode} · ${epicMeta.label}` : domain.suggestedEpic}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted">Priorité par défaut</dt>
          <dd className={`mt-0.5 flex items-center gap-1.5 font-semibold ${prio.textClass}`}>
            <span className={`h-2 w-2 rounded-full ${prio.dotClass}`} />
            {prio.label}
          </dd>
        </div>
      </dl>

      {/* Level 3: Subtypes Management */}
      <div className="mt-3">
        <div className="flex items-center justify-between gap-2">
          <h5 className="text-xs font-bold uppercase tracking-wide text-ink">
            Sous-types terrain ({visibleSubtypes.length})
          </h5>
          {subEditing !== null && (
            <button
              type="button"
              onClick={onResetSub}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Annuler l’édition
            </button>
          )}
        </div>

        {/* Quick Inline Subtype Form */}
        <form
          onSubmit={(e) => void onSubmitSub(e)}
          className="mt-2.5 space-y-2 rounded-xl border border-line bg-canvas-soft p-3"
        >
          <div className="grid gap-2">
            <input
              dir="rtl"
              className={`${inputClass} font-arabic`}
              value={subLabelAr}
              onChange={(e) => onSubLabelArChange(e.target.value)}
              placeholder="Libellé arabe du sous-type (requis) *"
              required
            />
            <div className="flex gap-2">
              <input
                className={inputClass}
                value={subLabelFr}
                onChange={(e) => onSubLabelFrChange(e.target.value)}
                placeholder="Libellé français (optionnel)"
              />
              <button
                type="submit"
                disabled={busy || !subLabelAr.trim()}
                className={primaryButton}
              >
                {subEditing === null ? (
                  <>
                    <CirclePlus className="h-4 w-4" />
                    Ajouter
                  </>
                ) : (
                  <>
                    <Check className="h-4 w-4" />
                    OK
                  </>
                )}
              </button>
            </div>
          </div>
        </form>

        {/* Subtypes list */}
        <div className="mt-2.5 max-h-[340px] divide-y divide-line overflow-y-auto rounded-xl border border-line">
          {visibleSubtypes.map((sub) => {
            const subActive = isActiveItem(sub);
            const isBeingEdited = subEditing === sub.ordre;
            return (
              <div
                key={sub.ordre}
                className={`flex items-start justify-between gap-2 px-3 py-2.5 transition-colors ${
                  isBeingEdited ? 'bg-primary-bright/8' : 'hover:bg-canvas-soft/60'
                } ${!subActive ? 'opacity-60' : ''}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-tabular text-[11px] font-bold text-muted">
                      #{sub.ordre}
                    </span>
                    <p
                      dir="rtl"
                      className="font-arabic text-sm font-medium text-ink break-words"
                    >
                      {sub.labelAr}
                    </p>
                  </div>
                  {(sub.labelFr || !subActive) && (
                    <p className="mt-0.5 text-[11px] text-muted">
                      {sub.labelFr}
                      {!subActive ? (sub.labelFr ? ' · Archivé' : 'Archivé') : ''}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStartEditSub(sub)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink cursor-pointer"
                    title="Modifier ce sous-type"
                    aria-label="Modifier ce sous-type"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  {!subActive ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onToggleSubtypeActive(sub)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-emerald hover:bg-surface cursor-pointer"
                      title="Réactiver"
                      aria-label="Réactiver ce sous-type"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onDeleteSubtype(sub)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ruby hover:bg-surface cursor-pointer"
                      title="Supprimer ou archiver"
                      aria-label="Supprimer ce sous-type"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {visibleSubtypes.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-muted">
              Aucun sous-type dans ce domaine. Ajoutez-en un ci-dessus.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. TYPES D'ANOMALIE (CATEGORIES A4) PANEL
 * ========================================================================== */
function TypesPanel({
  types,
  domainCounts,
  query,
  onQueryChange,
  statusFilter,
  busy,
  onRun,
  onConfirm,
}: {
  types: TaxonomyData['anomalyTypes'];
  domainCounts: Map<string, number>;
  query: string;
  onQueryChange: (value: string) => void;
  statusFilter: StatusFilter;
  busy: boolean;
  onRun: RunAction;
  onConfirm: (state: ConfirmDialogState) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [id, setId] = useState('');
  const [idTouched, setIdTouched] = useState(false);
  const [labelFr, setLabelFr] = useState('');
  const [labelAr, setLabelAr] = useState('');
  const [shortLabelAr, setShortLabelAr] = useState('');
  const [color, setColor] = useState('#0f766e');

  const openCreate = () => {
    setEditing(null);
    setId('');
    setIdTouched(false);
    setLabelFr('');
    setLabelAr('');
    setShortLabelAr('');
    setColor('#0f766e');
    setModalOpen(true);
  };

  const openEdit = (type: TaxonomyData['anomalyTypes'][number]) => {
    setEditing(type.id);
    setId(type.id);
    setIdTouched(true);
    setLabelFr(type.labelFr);
    setLabelAr(type.labelAr);
    setShortLabelAr(type.shortLabelAr);
    setColor(type.color || '#0f766e');
    setModalOpen(true);
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanId = id.trim().toLowerCase();
    if (!cleanId || !labelFr.trim() || !labelAr.trim()) return;
    const payload: TaxonomyTypePayload = {
      labelFr: labelFr.trim(),
      labelAr: labelAr.trim(),
      shortLabelAr: shortLabelAr.trim() || labelAr.trim(),
      color: color.trim() || '#0f766e',
    };
    const action =
      editing === null
        ? () => api.createTaxonomyType({ ...payload, id: cleanId })
        : () => api.updateTaxonomyType(editing, payload);
    const ok = await onRun(
      action,
      editing === null
        ? 'Catégorie A4 ajoutée.'
        : 'Catégorie A4 mise à jour.'
    );
    if (ok) setModalOpen(false);
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-ink">
            Types d’anomalie · Catégories A4
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Catégories macro utilisées pour les graphiques de synthèse A4/A5, filtres
            statistiques et codes couleur.
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryButton}>
          <CirclePlus className="h-4 w-4" />
          Nouveau type
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            className={`${inputClass} pl-9`}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Rechercher un type ou un identifiant…"
          />
        </div>
        <span className="font-mono-tabular text-xs font-medium text-muted">
          {types.length} catégorie(s)
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {types.map((type) => {
          const active = isActiveItem(type);
          const linkedDomains = domainCounts.get(type.id) ?? 0;
          return (
            <div
              key={type.id}
              className={`flex flex-col justify-between rounded-xl border border-line bg-surface p-3.5 transition-colors hover:bg-canvas-soft/50 ${
                !active ? 'opacity-65' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/10"
                      style={{ backgroundColor: type.color }}
                    />
                    <h4 className="truncate text-sm font-bold text-ink">
                      {type.labelFr}
                    </h4>
                  </div>
                  <StatusDot active={active} />
                </div>

                <p
                  dir="rtl"
                  className="font-arabic mt-1.5 text-sm text-ink text-right"
                >
                  {type.labelAr}
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[11px] text-muted">
                  <span className="font-mono-tabular truncate">{type.id}</span>
                  <span className="font-mono-tabular shrink-0">
                    {linkedDomains} domaine{linkedDomains > 1 ? 's' : ''}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(type)}
                  className={secondaryButton}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Modifier
                </button>
                {!active ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onRun(
                        () => api.updateTaxonomyType(type.id, { active: true }),
                        `Type « ${type.labelFr} » réactivé.`
                      )
                    }
                    className={secondaryButton}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Réactiver
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onConfirm({
                        title: `Supprimer ou archiver « ${type.labelFr} » ?`,
                        description:
                          linkedDomains > 0
                            ? `Ce type est utilisé par ${linkedDomains} domaine(s). Il sera archivé avec ces domaines afin de préserver les statistiques existantes.`
                            : `Ce type n’est lié à aucun domaine et sera supprimé s’il n’apparaît dans aucun signalement.`,
                        confirmLabel: linkedDomains > 0 ? 'Archiver' : 'Supprimer',
                        tone: 'danger',
                        onConfirm: async () => {
                          await onRun(
                            () => api.deleteTaxonomyType(type.id),
                            'Type d’anomalie mis à jour.'
                          );
                        },
                      })
                    }
                    className={dangerButton}
                    aria-label={`Supprimer ${type.labelFr}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {types.length === 0 && (
          <div className="col-span-full">
            <EmptyState
              icon={Database}
              title={
                statusFilter === 'archived'
                  ? 'Aucune catégorie archivée'
                  : 'Aucune catégorie trouvée'
              }
              description="Ajoutez une catégorie A4 ou élargissez votre recherche."
              actionLabel={statusFilter !== 'archived' ? 'Nouveau type' : undefined}
              onAction={statusFilter !== 'archived' ? openCreate : undefined}
            />
          </div>
        )}
      </div>

      {modalOpen && (
        <ModalShell
          title={
            editing === null
              ? 'Nouveau type d’anomalie'
              : `Modifier « ${editing} »`
          }
          subtitle="Définissez le libellé bilingue, l’identifiant technique et la couleur de graphique."
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className={secondaryButton}
              >
                Annuler
              </button>
              <button
                type="submit"
                form="type-form"
                disabled={busy || !id.trim() || !labelFr.trim() || !labelAr.trim()}
                className={primaryButton}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing === null ? 'Créer le type' : 'Enregistrer'}
              </button>
            </>
          }
        >
          <form
            id="type-form"
            onSubmit={(e) => void submit(e)}
            className="space-y-4"
          >
            <div>
              <label className={labelClass}>Libellé français *</label>
              <input
                className={inputClass}
                value={labelFr}
                onChange={(e) => {
                  const val = e.target.value;
                  setLabelFr(val);
                  if (editing === null && !idTouched) {
                    setId(slugifyTypeId(val));
                  }
                }}
                placeholder="ex: Dépôts de gravats"
                autoFocus
                required
              />
            </div>

            <div>
              <label className={labelClass}>Identifiant technique *</label>
              <input
                className={`${inputClass} font-mono-tabular`}
                value={id}
                disabled={editing !== null}
                onChange={(e) => {
                  setIdTouched(true);
                  setId(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                }}
                placeholder="depots_gravats"
                required
              />
              <p className="mt-1 text-[11px] text-muted">
                Lettres minuscules, chiffres et underscores uniquement (généré automatiquement).
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Libellé arabe *</label>
                <input
                  dir="rtl"
                  className={`${inputClass} font-arabic`}
                  value={labelAr}
                  onChange={(e) => setLabelAr(e.target.value)}
                  placeholder="تراكم الردوم"
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Libellé arabe court</label>
                <input
                  dir="rtl"
                  className={`${inputClass} font-arabic`}
                  value={shortLabelAr}
                  onChange={(e) => setShortLabelAr(e.target.value)}
                  placeholder="الردوم"
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Couleur de représentation</label>
              <div className="flex flex-wrap items-center gap-2">
                {PRESET_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setColor(hex)}
                    className={`h-8 w-8 rounded-lg border transition-transform cursor-pointer ${
                      color.toLowerCase() === hex
                        ? 'scale-110 border-ink ring-2 ring-primary-bright/30'
                        : 'border-line'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Choisir la couleur ${hex}`}
                  />
                ))}
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="h-8 w-10 cursor-pointer rounded-lg border border-line bg-surface p-0.5"
                  aria-label="Couleur personnalisée"
                />
                <input
                  className={`${inputClass} w-28 font-mono-tabular`}
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                />
              </div>
            </div>
          </form>
        </ModalShell>
      )}
    </section>
  );
}

/* ============================================================================
 * 4. EPIC PANEL (WITH INTERACTIVE CIRCONSCRIPTION PICKER)
 * ========================================================================== */
function EpicsPanel({
  epics,
  domainCounts,
  query,
  onQueryChange,
  statusFilter,
  busy,
  onRun,
  onConfirm,
}: {
  epics: TaxonomyData['epics'];
  domainCounts: Map<string, number>;
  query: string;
  onQueryChange: (value: string) => void;
  statusFilter: StatusFilter;
  busy: boolean;
  onRun: RunAction;
  onConfirm: (state: ConfirmDialogState) => void;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [displayCode, setDisplayCode] = useState('');
  const [label, setLabel] = useState('');
  const [fullName, setFullName] = useState('');
  const [missionsFr, setMissionsFr] = useState('');
  const [missionsAr, setMissionsAr] = useState('');
  const [scopeFr, setScopeFr] = useState('');
  const [scopeAr, setScopeAr] = useState('');
  const [allowedMode, setAllowedMode] = useState<'all' | 'custom'>('all');
  const [selectedCircs, setSelectedCircs] = useState<CirconscriptionId[]>([]);
  const [noteScope, setNoteScope] = useState('');

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setDisplayCode('');
    setLabel('');
    setFullName('');
    setMissionsFr('');
    setMissionsAr('');
    setScopeFr('');
    setScopeAr('');
    setAllowedMode('all');
    setSelectedCircs([]);
    setNoteScope('');
    setModalOpen(true);
  };

  const openEdit = (epic: TaxonomyData['epics'][number]) => {
    setEditing(epic.code);
    setCode(epic.code);
    setDisplayCode(epic.displayCode);
    setLabel(epic.label);
    setFullName(epic.fullName);
    setMissionsFr(epic.missionsFr.join('\n'));
    setMissionsAr(epic.missionsAr.join('\n'));
    setScopeFr(epic.scopeFr);
    setScopeAr(epic.scopeAr);
    if (epic.allowedCirconscriptions === 'all') {
      setAllowedMode('all');
      setSelectedCircs([]);
    } else {
      setAllowedMode('custom');
      setSelectedCircs(epic.allowedCirconscriptions);
    }
    setNoteScope(epic.noteScope ?? '');
    setModalOpen(true);
  };

  const toggleCirc = (id: CirconscriptionId) => {
    setSelectedCircs((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode || !displayCode.trim() || !label.trim()) return;
    if (allowedMode === 'custom' && selectedCircs.length === 0) return;

    const payload: TaxonomyEpicPayload = {
      displayCode: displayCode.trim(),
      label: label.trim(),
      fullName: fullName.trim(),
      missionsFr: splitLines(missionsFr),
      missionsAr: splitLines(missionsAr),
      scopeFr: scopeFr.trim(),
      scopeAr: scopeAr.trim(),
      allowedCirconscriptions:
        allowedMode === 'all' ? 'all' : selectedCircs,
      noteScope: noteScope.trim(),
    };
    const action =
      editing === null
        ? () => api.createTaxonomyEpic({ ...payload, code: cleanCode })
        : () => api.updateTaxonomyEpic(editing, payload);
    const ok = await onRun(
      action,
      editing === null ? 'EPIC ajouté.' : 'EPIC mis à jour.'
    );
    if (ok) setModalOpen(false);
  };

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-ink">
            Établissements publics · EPIC
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Gérez les EPIC, leurs missions bilingues et leurs circonscriptions d’intervention.
          </p>
        </div>
        <button type="button" onClick={openCreate} className={primaryButton}>
          <CirclePlus className="h-4 w-4" />
          Nouvel EPIC
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            className={`${inputClass} pl-9`}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Rechercher un EPIC, sigle ou mission…"
          />
        </div>
        <span className="font-mono-tabular text-xs font-medium text-muted">
          {epics.length} EPIC affiché(s)
        </span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {epics.map((epic) => {
          const active = isActiveItem(epic);
          const linkedDomains = domainCounts.get(epic.code) ?? 0;
          const circLabel =
            epic.allowedCirconscriptions === 'all'
              ? 'Toute la wilaya (14 CA)'
              : `${epic.allowedCirconscriptions.length} circonscription(s)`;

          return (
            <div
              key={epic.code}
              className={`flex flex-col justify-between rounded-xl border border-line bg-surface p-4 transition-colors hover:bg-canvas-soft/50 ${
                !active ? 'opacity-65' : ''
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-sm font-extrabold text-primary">
                        {epic.displayCode}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-muted">
                        · {epic.code}
                      </span>
                    </div>
                    <h4 className="mt-0.5 truncate text-sm font-bold text-ink">
                      {epic.label}
                    </h4>
                  </div>
                  <StatusDot active={active} />
                </div>

                {epic.fullName && (
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted">
                    {epic.fullName}
                  </p>
                )}

                <div className="mt-3 space-y-1.5 border-t border-line pt-2.5 text-xs text-muted">
                  <p className="flex items-center gap-1.5 text-ink">
                    <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="truncate font-medium">{circLabel}</span>
                  </p>
                  <p className="font-mono-tabular">
                    {epic.missionsFr.length} mission(s) · {linkedDomains} domaine(s) lié(s)
                  </p>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => openEdit(epic)}
                  className={secondaryButton}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Modifier
                </button>
                {!active ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onRun(
                        () => api.updateTaxonomyEpic(epic.code, { active: true }),
                        `EPIC « ${epic.displayCode} » réactivé.`
                      )
                    }
                    className={secondaryButton}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Réactiver
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      onConfirm({
                        title: `Supprimer ou archiver l’EPIC « ${epic.displayCode} » ?`,
                        description:
                          linkedDomains > 0
                            ? `Cet EPIC est affecté à ${linkedDomains} domaine(s). Il sera archivé avec ces domaines afin de préserver les dossiers existants.`
                            : `Cet EPIC sera archivé s’il possède des signalements historiques, ou supprimé s’il n’est jamais référencé.`,
                        confirmLabel: linkedDomains > 0 ? 'Archiver' : 'Supprimer',
                        tone: 'danger',
                        onConfirm: async () => {
                          await onRun(
                            () => api.deleteTaxonomyEpic(epic.code),
                            'EPIC mis à jour.'
                          );
                        },
                      })
                    }
                    className={dangerButton}
                    aria-label={`Supprimer ${epic.displayCode}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {epics.length === 0 && (
          <div className="col-span-full">
            <EmptyState
              icon={ShieldCheck}
              title={
                statusFilter === 'archived'
                  ? 'Aucun EPIC archivé'
                  : 'Aucun EPIC trouvé'
              }
              description="Ajoutez un établissement public ou modifiez votre recherche."
              actionLabel={statusFilter !== 'archived' ? 'Nouvel EPIC' : undefined}
              onAction={statusFilter !== 'archived' ? openCreate : undefined}
            />
          </div>
        )}
      </div>

      {modalOpen && (
        <ModalShell
          title={editing === null ? 'Nouvel EPIC' : `Modifier « ${editing} »`}
          subtitle="Configurez l’identité, les missions et les circonscriptions autorisées."
          onClose={() => setModalOpen(false)}
          maxWidth="max-w-3xl"
          footer={
            <>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className={secondaryButton}
              >
                Annuler
              </button>
              <button
                type="submit"
                form="epic-form"
                disabled={
                  busy ||
                  !code.trim() ||
                  !displayCode.trim() ||
                  !label.trim() ||
                  (allowedMode === 'custom' && selectedCircs.length === 0)
                }
                className={primaryButton}
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {editing === null ? 'Créer l’EPIC' : 'Enregistrer'}
              </button>
            </>
          }
        >
          <form
            id="epic-form"
            onSubmit={(e) => void submit(e)}
            className="space-y-4"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className={labelClass}>Code technique *</label>
                <input
                  className={`${inputClass} font-mono-tabular`}
                  value={code}
                  disabled={editing !== null}
                  onChange={(e) =>
                    setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, ''))
                  }
                  placeholder="EXTRANET"
                  autoFocus
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Code affiché *</label>
                <input
                  className={inputClass}
                  value={displayCode}
                  onChange={(e) => setDisplayCode(e.target.value)}
                  placeholder="EXTRANET"
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Libellé court *</label>
                <input
                  className={inputClass}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Propreté"
                  required
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Dénomination complète</label>
              <input
                className={inputClass}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Établissement public de gestion…"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Missions FR (une par ligne)</label>
                <textarea
                  className={`${inputClass} min-h-24 py-2`}
                  value={missionsFr}
                  onChange={(e) => setMissionsFr(e.target.value)}
                  placeholder="Collecte des déchets&#10;Balayage des artères"
                />
              </div>
              <div>
                <label className={labelClass}>Missions AR (une par ligne)</label>
                <textarea
                  dir="rtl"
                  className={`${inputClass} font-arabic min-h-24 py-2`}
                  value={missionsAr}
                  onChange={(e) => setMissionsAr(e.target.value)}
                  placeholder="جمع النفايات المنزلية"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Périmètre affiché (FR)</label>
                <input
                  className={inputClass}
                  value={scopeFr}
                  onChange={(e) => setScopeFr(e.target.value)}
                  placeholder="26 communes · Centre et Ouest"
                />
              </div>
              <div>
                <label className={labelClass}>Périmètre affiché (AR)</label>
                <input
                  dir="rtl"
                  className={`${inputClass} font-arabic`}
                  value={scopeAr}
                  onChange={(e) => setScopeAr(e.target.value)}
                />
              </div>
            </div>

            {/* Interactive Circonscription Selector */}
            <div className="rounded-xl border border-line bg-canvas-soft p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className={`${labelClass} mb-0`}>
                  Circonscriptions autorisées
                </label>
                <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
                  <button
                    type="button"
                    onClick={() => setAllowedMode('all')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      allowedMode === 'all'
                        ? 'bg-primary-solid text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Toute la wilaya
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllowedMode('custom')}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      allowedMode === 'custom'
                        ? 'bg-primary-solid text-white'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    Sélection ciblée ({selectedCircs.length})
                  </button>
                </div>
              </div>

              {allowedMode === 'custom' && (
                <div className="mt-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] text-muted">
                    <span>Cochez les circonscriptions couvertes par cet EPIC :</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedCircs(CIRCONSCRIPTIONS.map((c) => c.id))
                        }
                        className="font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Tout cocher
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedCircs([])}
                        className="font-semibold text-muted hover:text-ink cursor-pointer"
                      >
                        Vider
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {CIRCONSCRIPTIONS.map((circ) => {
                      const checked = selectedCircs.includes(circ.id);
                      return (
                        <button
                          key={circ.id}
                          type="button"
                          onClick={() => toggleCirc(circ.id)}
                          className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                            checked
                              ? 'border-primary-bright bg-primary-bright/10 font-semibold text-ink'
                              : 'border-line bg-surface text-muted hover:text-ink'
                          }`}
                        >
                          <span className="truncate">{circ.label}</span>
                          <span className="font-arabic text-[11px] opacity-80 shrink-0">
                            {circ.labelAr}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {selectedCircs.length === 0 && (
                    <p className="mt-2 text-[11px] font-medium text-ruby">
                      Sélectionnez au moins une circonscription ou passez sur « Toute la wilaya ».
                    </p>
                  )}
                </div>
              )}
            </div>

            <div>
              <label className={labelClass}>Note de périmètre</label>
              <input
                className={inputClass}
                value={noteScope}
                onChange={(e) => setNoteScope(e.target.value)}
                placeholder="Observations ou cas particuliers…"
              />
            </div>
          </form>
        </ModalShell>
      )}
    </section>
  );
}

/* ============================================================================
 * 5. ARBRE HIÉRARCHIQUE COMPLET (VUE DE CONTRÔLE 3 NIVEAUX)
 * ========================================================================== */
function HierarchyTreePanel({
  groups,
  domains,
  anomalyTypes,
  epics,
  query,
  onQueryChange,
  statusFilter,
  onJumpToDomain,
}: {
  groups: TaxonomyData['groups'];
  domains: TaxonomyData['domains'];
  anomalyTypes: TaxonomyData['anomalyTypes'];
  epics: TaxonomyData['epics'];
  query: string;
  onQueryChange: (val: string) => void;
  statusFilter: StatusFilter;
  onJumpToDomain: (groupOrdre: number) => void;
}) {
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const needle = query.trim().toLowerCase();

  const toggleGroup = (ordre: number) => {
    setCollapsed((prev) => ({ ...prev, [ordre]: !prev[ordre] }));
  };

  const visibleGroups = useMemo(() => {
    return groups
      .filter((group) => matchesStatus(group, statusFilter))
      .map((group) => {
        const groupDomains = domains.filter((domain) => {
          if (domain.groupeOrdre !== group.ordre) return false;
          if (!matchesStatus(domain, statusFilter)) return false;
          if (!needle) return true;
          const subText = domain.types
            .map((t) => `${t.labelAr} ${t.labelFr ?? ''}`)
            .join(' ');
          return [
            group.labelFr,
            group.labelAr,
            domain.domaineAr,
            domain.labelFr ?? '',
            domain.suggestedEpic,
            subText,
          ]
            .join(' ')
            .toLowerCase()
            .includes(needle);
        });
        return { group, domains: groupDomains };
      })
      .filter(
        ({ group, domains: groupDomains }) =>
          groupDomains.length > 0 ||
          (!needle && matchesStatus(group, statusFilter)) ||
          (needle &&
            [group.labelFr, group.labelAr]
              .join(' ')
              .toLowerCase()
              .includes(needle))
      );
  }, [groups, domains, needle, statusFilter]);

  return (
    <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-ink">
            Arbre complet du référentiel
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            Vue consolidée Groupe → Domaine → Sous-types terrain avec affectation EPIC et
            catégorie A4.
          </p>
        </div>
        <div className="relative w-full sm:w-80">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            className={`${inputClass} pl-9`}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Rechercher dans toute l’arborescence…"
          />
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {visibleGroups.map(({ group, domains: groupDomains }) => {
          const isCollapsed = Boolean(collapsed[group.ordre]) && !needle;
          const subtypeTotal = groupDomains.reduce(
            (sum, d) => sum + d.types.filter((t) => matchesStatus(t, statusFilter)).length,
            0
          );

          return (
            <div
              key={group.ordre}
              className="overflow-hidden rounded-xl border border-line bg-surface"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 bg-canvas-soft px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.ordre)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                  ) : (
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
                  )}
                  <span className="font-mono-tabular text-xs font-bold text-primary">
                    #{group.ordre}
                  </span>
                  <span className="truncate text-sm font-bold text-ink">
                    {group.labelFr}
                  </span>
                  <span
                    dir="rtl"
                    className="font-arabic hidden truncate text-xs text-muted md:inline"
                  >
                    · {group.labelAr}
                  </span>
                </button>

                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono-tabular text-xs text-muted">
                    {groupDomains.length} domaine(s) · {subtypeTotal} sous-type(s)
                  </span>
                  <button
                    type="button"
                    onClick={() => onJumpToDomain(group.ordre)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Gérer
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {!isCollapsed && (
                <div className="divide-y divide-line">
                  {groupDomains.map((domain) => {
                    const typeMeta = anomalyTypes.find(
                      (t) => t.id === domain.macroType
                    );
                    const epicMeta = epics.find(
                      (e) => e.code === domain.suggestedEpic
                    );
                    const subs = domain.types.filter((sub) =>
                      matchesStatus(sub, statusFilter)
                    );

                    return (
                      <div key={domain.ordre} className="px-4 py-3">
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="font-mono-tabular text-xs font-semibold text-muted">
                              D#{domain.ordre}
                            </span>
                            <span
                              dir="rtl"
                              className="font-arabic text-sm font-semibold text-ink"
                            >
                              {domain.domaineAr}
                            </span>
                            {domain.labelFr && (
                              <span className="truncate text-xs text-muted">
                                · {domain.labelFr}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{
                                  backgroundColor: typeMeta?.color ?? '#64748b',
                                }}
                              />
                              {typeMeta?.labelFr ?? domain.macroType}
                            </span>
                            <span className="font-mono-tabular font-semibold text-ink">
                              {epicMeta?.displayCode ?? domain.suggestedEpic}
                            </span>
                          </div>
                        </div>

                        {subs.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-6 text-xs text-muted">
                            {subs.map((sub) => (
                              <span
                                key={sub.ordre}
                                className="inline-flex items-center gap-1.5"
                              >
                                <span className="font-mono-tabular text-[10px] text-muted/80">
                                  {sub.ordre}.
                                </span>
                                <span dir="rtl" className="font-arabic text-ink">
                                  {sub.labelAr}
                                </span>
                                {sub.labelFr && (
                                  <span className="text-[11px]">
                                    ({sub.labelFr})
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {groupDomains.length === 0 && (
                    <p className="px-4 py-4 text-xs text-muted">
                      Aucun domaine actif dans ce groupe.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {visibleGroups.length === 0 && (
          <EmptyState
            icon={FolderTree}
            title="Aucun élément trouvé"
            description="Aucun groupe ou domaine ne correspond à votre filtre actuel."
          />
        )}
      </div>
    </section>
  );
}
