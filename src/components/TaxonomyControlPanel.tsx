import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  CirclePlus,
  Database,
  Edit3,
  GitBranch,
  Layers,
  Loader2,
  RefreshCw,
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
  TaxonomySubTypePayload,
  TaxonomyTypePayload,
} from '../utils/api';
import { AnomalyPriority, CirconscriptionId } from '../types/anomaly';

type TaxonomyTab = 'groups' | 'domains' | 'types' | 'epics';

interface Feedback {
  tone: 'success' | 'error';
  message: string;
}

const inputClass =
  'w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-[#1d4ed8] focus:ring-2 focus:ring-[#1d4ed8]/15';
const labelClass = 'mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500';
const primaryButton =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-[#1d4ed8] px-4 text-sm font-semibold text-white transition hover:bg-[#1e40af] disabled:cursor-not-allowed disabled:opacity-50';
const secondaryButton =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50';
const dangerButton =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-700 transition hover:border-rose-300 hover:bg-rose-100';

function splitLines(value: string): string[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function priorities(): AnomalyPriority[] {
  return ['critique', 'haute', 'normale'];
}

export const TaxonomyControlPanel: React.FC = () => {
  const { refreshTaxonomy } = useTaxonomy();
  const [taxonomy, setTaxonomy] = useState<TaxonomyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<TaxonomyTab>('groups');
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);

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
          err instanceof Error ? err.message : 'Impossible de charger la taxonomie.',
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

  const run = useCallback(
    async (action: () => Promise<{ taxonomy: TaxonomyData }>, message: string) => {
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

  const filteredDomains = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return domains;
    return domains.filter((domain) => {
      const group = groups.find((g) => g.ordre === domain.groupeOrdre);
      return [domain.domaineAr, domain.labelFr ?? '', group?.labelFr ?? '', group?.labelAr ?? '']
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [domains, groups, query]);

  const filteredTypes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return anomalyTypes;
    return anomalyTypes.filter((type) =>
      [type.id, type.labelFr, type.labelAr].join(' ').toLowerCase().includes(needle)
    );
  }, [anomalyTypes, query]);

  const filteredEpics = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return epics;
    return epics.filter((epic) =>
      [epic.code, epic.displayCode, epic.label, epic.fullName]
        .join(' ')
        .toLowerCase()
        .includes(needle)
    );
  }, [epics, query]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-start sm:justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#1d4ed8]">
              Référentiel métier
            </p>
            <h2 className="mt-1 flex items-center gap-2 text-lg font-black text-slate-900">
              <Database className="h-5 w-5 shrink-0 text-[#1d4ed8]" />
              Point de contrôle
            </h2>
            <p className="mt-1 max-w-3xl text-xs leading-relaxed text-slate-500">
              Gérez les groupes, domaines, types d’anomalie et EPIC. Les affectations
              groupe → domaines et domaine → types alimentent directement les formulaires
              de terrain, le registre et les rapports.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading || busy}
            className={`${secondaryButton} w-full sm:w-auto shrink-0`}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Recharger
          </button>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Groupes', value: groups.length, icon: Layers },
            { label: 'Domaines', value: domains.length, icon: GitBranch },
            { label: 'Types d’anomalie', value: anomalyTypes.length, icon: Database },
            { label: 'EPIC', value: epics.length, icon: ShieldCheck },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
              >
                <div className="flex items-center gap-2 text-slate-500">
                  <Icon className="h-4 w-4" />
                  <span className="text-[10px] font-bold uppercase tracking-wide">
                    {stat.label}
                  </span>
                </div>
                <p className="mt-1 text-xl font-black text-slate-900">{stat.value}</p>
              </div>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.tone === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-0.5 hover:bg-black/5"
            aria-label="Fermer le message"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
          {[
            { id: 'groups' as const, label: 'Groupes', icon: Layers },
            { id: 'domains' as const, label: 'Domaines & types', icon: GitBranch },
            { id: 'types' as const, label: 'Types d’anomalie', icon: Database },
            { id: 'epics' as const, label: 'EPIC', icon: ShieldCheck },
          ].map((item) => {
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
                className={`inline-flex shrink-0 whitespace-nowrap min-h-10 items-center gap-2 rounded-xl px-3.5 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#1d4ed8] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {loading && !taxonomy ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Chargement du référentiel…
        </div>
      ) : (
        <>
          {tab === 'groups' && (
            <GroupsPanel
              groups={groups}
              busy={busy}
              onRun={run}
            />
          )}
          {tab === 'domains' && (
            <DomainsPanel
              taxonomy={taxonomy}
              groups={groups}
              domains={filteredDomains}
              anomalyTypes={anomalyTypes}
              epics={epics}
              query={query}
              onQueryChange={setQuery}
              busy={busy}
              onRun={run}
            />
          )}
          {tab === 'types' && (
            <TypesPanel
              types={filteredTypes}
              query={query}
              onQueryChange={setQuery}
              busy={busy}
              onRun={run}
            />
          )}
          {tab === 'epics' && (
            <EpicsPanel
              epics={filteredEpics}
              query={query}
              onQueryChange={setQuery}
              busy={busy}
              onRun={run}
            />
          )}
        </>
      )}
    </div>
  );
};

type RunAction = (
  action: () => Promise<{ taxonomy: TaxonomyData }>,
  message: string
) => Promise<boolean>;

function SectionCard({
  title,
  description,
  icon,
  children,
}: {
  title: string;
  description: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <div className="mb-4 flex items-start gap-2">
        <div className="mt-0.5 rounded-lg bg-[#1d4ed8]/10 p-2 text-[#1d4ed8]">
          {icon}
        </div>
        <div>
          <h3 className="text-sm font-black text-slate-900">{title}</h3>
          <p className="mt-0.5 text-xs text-slate-500">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function GroupsPanel({
  groups,
  busy,
  onRun,
}: {
  groups: TaxonomyData['groups'];
  busy: boolean;
  onRun: RunAction;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [labelFr, setLabelFr] = useState('');
  const [labelAr, setLabelAr] = useState('');

  const reset = () => {
    setEditing(null);
    setLabelFr('');
    setLabelAr('');
  };

  const startEdit = (group: TaxonomyData['groups'][number]) => {
    setEditing(group.ordre);
    setLabelFr(group.labelFr);
    setLabelAr(group.labelAr);
  };

  const submit = async () => {
    if (!labelFr.trim() || !labelAr.trim()) return;
    const payload: TaxonomyGroupPayload = { labelFr, labelAr };
    const action =
      editing === null
        ? () => api.createTaxonomyGroup(payload)
        : () => api.updateTaxonomyGroup(editing, payload);
    const ok = await onRun(
      action,
      editing === null ? 'Groupe ajouté.' : 'Groupe mis à jour.'
    );
    if (ok) reset();
  };

  return (
    <SectionCard
      title="Groupes d’anomalie"
      description="Le groupe est le premier niveau du classement officiel."
      icon={<Layers className="h-4 w-4" />}
    >
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]">
        <div>
          <label className={labelClass}>Libellé français</label>
          <input
            className={inputClass}
            value={labelFr}
            onChange={(e) => setLabelFr(e.target.value)}
            placeholder="Propreté et déchets"
          />
        </div>
        <div>
          <label className={labelClass}>Libellé arabe</label>
          <input
            className={inputClass}
            dir="rtl"
            value={labelAr}
            onChange={(e) => setLabelAr(e.target.value)}
            placeholder="النظافة والنفايات"
          />
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !labelFr.trim() || !labelAr.trim()}
            className={`${primaryButton} w-full sm:w-auto`}
          >
            {editing === null ? (
              <CirclePlus className="h-4 w-4" />
            ) : (
              <Edit3 className="h-4 w-4" />
            )}
            {editing === null ? 'Ajouter' : 'Enregistrer'}
          </button>
          {editing !== null && (
            <button type="button" onClick={reset} className={`${secondaryButton} w-full sm:w-auto`}>
              Annuler
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
        <div className="hidden bg-slate-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500 sm:grid sm:grid-cols-[70px_1fr_1fr_140px]">
          <span>Ordre</span>
          <span>Français</span>
          <span>Arabe</span>
          <span className="text-right">Actions</span>
        </div>
        <div className="max-h-[560px] divide-y divide-slate-100 overflow-y-auto">
          {groups.map((group) => (
            <div
              key={group.ordre}
              className="grid gap-2 px-3 py-2.5 sm:grid-cols-[70px_1fr_1fr_140px] sm:items-center"
            >
              <span className="inline-flex w-fit rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                {group.ordre}
              </span>
              <span className="text-sm font-semibold text-slate-800">
                {group.labelFr}
              </span>
              <span dir="rtl" className="text-sm text-slate-700">
                {group.labelAr}
              </span>
              <div className="flex items-center gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => startEdit(group)}
                  className={secondaryButton}
                >
                  <Edit3 className="h-3.5 w-3.5" /> Modifier
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        `Supprimer le groupe « ${group.labelFr} » ? Les domaines associés doivent être supprimés ou déplacés d’abord.`
                      )
                    ) {
                      return;
                    }
                    void onRun(
                      () => api.deleteTaxonomyGroup(group.ordre),
                      'Groupe supprimé.'
                    );
                  }}
                  className={dangerButton}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
          {groups.length === 0 && (
            <p className="px-3 py-8 text-center text-xs text-slate-500">
              Aucun groupe. Ajoutez le premier niveau de classement.
            </p>
          )}
        </div>
      </div>
    </SectionCard>
  );
}

function DomainsPanel({
  taxonomy,
  groups,
  domains,
  anomalyTypes,
  epics,
  query,
  onQueryChange,
  busy,
  onRun,
}: {
  taxonomy: TaxonomyData | null;
  groups: TaxonomyData['groups'];
  domains: TaxonomyData['domains'];
  anomalyTypes: TaxonomyData['anomalyTypes'];
  epics: TaxonomyData['epics'];
  query: string;
  onQueryChange: (value: string) => void;
  busy: boolean;
  onRun: RunAction;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const [groupeOrdre, setGroupeOrdre] = useState<number>(groups[0]?.ordre ?? 1);
  const [labelFr, setLabelFr] = useState('');
  const [domaineAr, setDomaineAr] = useState('');
  const [macroType, setMacroType] = useState(anomalyTypes[0]?.id ?? '');
  const [suggestedEpic, setSuggestedEpic] = useState(epics[0]?.code ?? '');
  const [priority, setPriority] = useState<AnomalyPriority>('normale');
  const [subDomainOrdre, setSubDomainOrdre] = useState<number | null>(null);
  const [subEditing, setSubEditing] = useState<number | null>(null);
  const [subLabelFr, setSubLabelFr] = useState('');
  const [subLabelAr, setSubLabelAr] = useState('');

  const selectedSubDomain = useMemo(
    () => (taxonomy?.domains ?? []).find((domain) => domain.ordre === subDomainOrdre),
    [taxonomy, subDomainOrdre]
  );

  useEffect(() => {
    if (groups.length > 0 && !groups.some((group) => group.ordre === groupeOrdre)) {
      setGroupeOrdre(groups[0].ordre);
    }
    if (
      anomalyTypes.length > 0 &&
      !anomalyTypes.some((type) => type.id === macroType)
    ) {
      setMacroType(anomalyTypes[0].id);
    }
    if (epics.length > 0 && !epics.some((epic) => epic.code === suggestedEpic)) {
      setSuggestedEpic(epics[0].code);
    }
  }, [groups, anomalyTypes, epics, groupeOrdre, macroType, suggestedEpic]);

  const reset = () => {
    setEditing(null);
    setLabelFr('');
    setDomaineAr('');
    setGroupeOrdre(groups[0]?.ordre ?? 1);
    setMacroType(anomalyTypes[0]?.id ?? '');
    setSuggestedEpic(epics[0]?.code ?? '');
    setPriority('normale');
  };

  const startEdit = (domain: TaxonomyDomain) => {
    setEditing(domain.ordre);
    setGroupeOrdre(domain.groupeOrdre);
    setLabelFr(domain.labelFr ?? '');
    setDomaineAr(domain.domaineAr);
    setMacroType(domain.macroType);
    setSuggestedEpic(domain.suggestedEpic);
    setPriority(domain.priority ?? 'normale');
  };

  const submit = async () => {
    if (!domaineAr.trim() || !macroType || !suggestedEpic) return;
    const payload = {
      groupeOrdre,
      labelFr,
      domaineAr,
      macroType,
      suggestedEpic,
      priority,
    };
    const action =
      editing === null
        ? () => api.createTaxonomyDomain(payload)
        : () => api.updateTaxonomyDomain(editing, payload);
    const ok = await onRun(
      action,
      editing === null ? 'Domaine ajouté.' : 'Domaine mis à jour.'
    );
    if (ok) reset();
  };

  const resetSub = () => {
    setSubEditing(null);
    setSubLabelFr('');
    setSubLabelAr('');
  };

  const submitSub = async () => {
    if (!subDomainOrdre || !subLabelAr.trim()) return;
    const payload: TaxonomySubTypePayload = {
      labelFr: subLabelFr,
      labelAr: subLabelAr,
    };
    const action =
      subEditing === null
        ? () => api.createTaxonomySubtype(subDomainOrdre, payload)
        : () => api.updateTaxonomySubtype(subDomainOrdre, subEditing, payload);
    const ok = await onRun(
      action,
      subEditing === null ? 'Type ajouté au domaine.' : 'Type mis à jour.'
    );
    if (ok) resetSub();
  };

  return (
    <SectionCard
      title="Domaines & types"
      description="Affectez chaque domaine à un groupe, puis chaque type à un domaine."
      icon={<GitBranch className="h-4 w-4" />}
    >
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 lg:grid-cols-3">
        <div>
          <label className={labelClass}>Groupe</label>
          <select
            className={inputClass}
            value={groupeOrdre}
            onChange={(e) => setGroupeOrdre(Number(e.target.value))}
          >
            {groups.map((group) => (
              <option key={group.ordre} value={group.ordre}>
                {group.ordre}. {group.labelFr}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Domaine (arabe)</label>
          <input
            dir="rtl"
            className={inputClass}
            value={domaineAr}
            onChange={(e) => setDomaineAr(e.target.value)}
            placeholder="نفايات منزلية"
          />
        </div>
        <div>
          <label className={labelClass}>Domaine (français, optionnel)</label>
          <input
            className={inputClass}
            value={labelFr}
            onChange={(e) => setLabelFr(e.target.value)}
            placeholder="Déchets ménagers"
          />
        </div>
        <div>
          <label className={labelClass}>Type d’anomalie (catégorie A4)</label>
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
          <label className={labelClass}>EPIC suggéré</label>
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
        <div>
          <label className={labelClass}>Priorité par défaut</label>
          <select
            className={inputClass}
            value={priority}
            onChange={(e) => setPriority(e.target.value as AnomalyPriority)}
          >
            {priorities().map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-end gap-2 lg:col-span-3">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={busy || !domaineAr.trim() || !macroType || !suggestedEpic}
            className={`${primaryButton} w-full sm:w-auto`}
          >
            {editing === null ? (
              <CirclePlus className="h-4 w-4" />
            ) : (
              <Edit3 className="h-4 w-4" />
            )}
            {editing === null ? 'Ajouter le domaine' : 'Enregistrer'}
          </button>
          {editing !== null && (
            <button type="button" onClick={reset} className={`${secondaryButton} w-full sm:w-auto`}>
              Annuler
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2">
        <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className={`${inputClass} pl-9`}
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Rechercher un domaine, un groupe…"
          />
        </div>
        <span className="text-xs font-semibold text-slate-500">
          {domains.length} domaine(s)
        </span>
      </div>

      <div className="mt-3 max-h-[520px] overflow-y-auto rounded-xl border border-slate-200">
        <div className="hidden bg-slate-50 px-3 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500 lg:grid lg:grid-cols-[65px_1fr_1fr_160px_150px_150px]">
          <span>Ordre</span>
          <span>Domaine</span>
          <span>Groupe</span>
          <span>Catégorie / EPIC</span>
          <span>Types</span>
          <span className="text-right">Actions</span>
        </div>
        <div className="divide-y divide-slate-100">
          {domains.map((domain) => {
            const group = groups.find((g) => g.ordre === domain.groupeOrdre);
            const type = anomalyTypes.find((item) => item.id === domain.macroType);
            return (
              <div
                key={domain.ordre}
                className="grid gap-2 px-3 py-2.5 lg:grid-cols-[65px_1fr_1fr_160px_150px_150px] lg:items-center"
              >
                <span className="inline-flex w-fit rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                  {domain.ordre}
                </span>
                <div className="min-w-0">
                  <p dir="rtl" className="text-sm font-semibold text-slate-800 break-words">
                    {domain.domaineAr}
                  </p>
                  {domain.labelFr && (
                    <p className="text-[11px] text-slate-500 break-words">{domain.labelFr}</p>
                  )}
                </div>
                <span className="text-xs text-slate-600 min-w-0 break-words">
                  {group?.labelFr ?? `Groupe ${domain.groupeOrdre}`}
                </span>
                <div className="text-[11px] leading-relaxed text-slate-600 min-w-0">
                  <p className="font-semibold text-slate-700 break-words">{type?.labelFr ?? domain.macroType}</p>
                  <p>{domain.suggestedEpic} · {domain.priority ?? 'normale'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSubDomainOrdre(domain.ordre);
                    resetSub();
                  }}
                  className="inline-flex min-h-9 w-full lg:w-auto items-center justify-center lg:justify-start gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                  {domain.types.length} type(s)
                </button>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(domain)}
                    className={secondaryButton}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Supprimer le domaine « ${domain.domaineAr} » et ses types ?`
                        )
                      ) {
                        return;
                      }
                      void onRun(
                        () => api.deleteTaxonomyDomain(domain.ordre),
                        'Domaine supprimé.'
                      );
                    }}
                    className={dangerButton}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
          {domains.length === 0 && (
            <p className="px-3 py-8 text-center text-xs text-slate-500">
              Aucun domaine ne correspond à la recherche.
            </p>
          )}
        </div>
      </div>

      {selectedSubDomain && (
        <div className="mt-4 rounded-xl border border-[#1d4ed8]/20 bg-[#1d4ed8]/[0.035] p-3">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-[#1d4ed8]">
                Types du domaine #{selectedSubDomain.ordre}
              </p>
              <p dir="rtl" className="text-sm font-semibold text-slate-900">
                {selectedSubDomain.domaineAr}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSubDomainOrdre(null);
                resetSub();
              }}
              className={secondaryButton}
            >
              <X className="h-3.5 w-3.5" /> Fermer
            </button>
          </div>

          <div className="grid gap-2 rounded-lg border border-slate-200 bg-white p-3 sm:grid-cols-[1fr_1fr_auto]">
            <div>
              <label className={labelClass}>Type (français, optionnel)</label>
              <input
                className={inputClass}
                value={subLabelFr}
                onChange={(e) => setSubLabelFr(e.target.value)}
                placeholder="Dépôt sauvage"
              />
            </div>
            <div>
              <label className={labelClass}>Type (arabe)</label>
              <input
                dir="rtl"
                className={inputClass}
                value={subLabelAr}
                onChange={(e) => setSubLabelAr(e.target.value)}
                placeholder="مفرغة عشوائية"
              />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <button
                type="button"
                onClick={() => void submitSub()}
                disabled={busy || !subLabelAr.trim()}
                className={`${primaryButton} w-full sm:w-auto`}
              >
                {subEditing === null ? (
                  <CirclePlus className="h-4 w-4" />
                ) : (
                  <Edit3 className="h-4 w-4" />
                )}
                {subEditing === null ? 'Ajouter' : 'Enregistrer'}
              </button>
              {subEditing !== null && (
                <button type="button" onClick={resetSub} className={`${secondaryButton} w-full sm:w-auto`}>
                  Annuler
                </button>
              )}
            </div>
          </div>

          <div className="mt-2 divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {selectedSubDomain.types.map((subtype) => (
              <div
                key={subtype.ordre}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">
                    {subtype.ordre}
                  </span>
                  <span dir="rtl" className="text-sm text-slate-800 break-words">
                    {subtype.labelAr}
                  </span>
                  {subtype.labelFr && (
                    <span className="text-[11px] text-slate-500 break-words">{subtype.labelFr}</span>
                  )}
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSubEditing(subtype.ordre);
                      setSubLabelFr(subtype.labelFr ?? '');
                      setSubLabelAr(subtype.labelAr);
                    }}
                    className={secondaryButton}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (!window.confirm(`Supprimer le type « ${subtype.labelAr} » ?`)) {
                        return;
                      }
                      void onRun(
                        () =>
                          api.deleteTaxonomySubtype(
                            selectedSubDomain.ordre,
                            subtype.ordre
                          ),
                        'Type supprimé.'
                      );
                    }}
                    className={dangerButton}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {selectedSubDomain.types.length === 0 && (
              <p className="px-3 py-5 text-center text-xs text-slate-500">
                Aucun type dans ce domaine. Ajoutez-en un ci-dessus.
              </p>
            )}
          </div>
        </div>
      )}
    </SectionCard>
  );
}

function TypesPanel({
  types,
  query,
  onQueryChange,
  busy,
  onRun,
}: {
  types: TaxonomyData['anomalyTypes'];
  query: string;
  onQueryChange: (value: string) => void;
  busy: boolean;
  onRun: RunAction;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [id, setId] = useState('');
  const [labelFr, setLabelFr] = useState('');
  const [labelAr, setLabelAr] = useState('');
  const [shortLabelAr, setShortLabelAr] = useState('');
  const [color, setColor] = useState('#0f766e');

  const reset = () => {
    setEditing(null);
    setId('');
    setLabelFr('');
    setLabelAr('');
    setShortLabelAr('');
    setColor('#0f766e');
  };

  const submit = async () => {
    if (!id.trim() || !labelFr.trim() || !labelAr.trim()) return;
    const payload: TaxonomyTypePayload = {
      labelFr,
      labelAr,
      shortLabelAr: shortLabelAr || labelAr,
      color,
    };
    const action =
      editing === null
        ? () => api.createTaxonomyType({ ...payload, id })
        : () => api.updateTaxonomyType(editing, payload);
    const ok = await onRun(
      action,
      editing === null ? 'Type d’anomalie ajouté.' : 'Type d’anomalie mis à jour.'
    );
    if (ok) reset();
  };

  return (
    <SectionCard
      title="Types d’anomalie"
      description="Ces catégories alimentent la synthèse A4, les filtres et les graphiques."
      icon={<Database className="h-4 w-4" />}
    >
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 lg:grid-cols-3">
        <div>
          <label className={labelClass}>Identifiant technique</label>
          <input
            className={inputClass}
            value={id}
            disabled={editing !== null}
            onChange={(e) => setId(e.target.value.toLowerCase())}
            placeholder="ex: depots_gravats"
          />
          <p className="mt-1 text-[10px] text-slate-500">
            Lettres minuscules, chiffres et underscores uniquement.
          </p>
        </div>
        <div>
          <label className={labelClass}>Libellé français</label>
          <input
            className={inputClass}
            value={labelFr}
            onChange={(e) => setLabelFr(e.target.value)}
            placeholder="Dépôts de gravats"
          />
        </div>
        <div>
          <label className={labelClass}>Libellé arabe</label>
          <input
            dir="rtl"
            className={inputClass}
            value={labelAr}
            onChange={(e) => setLabelAr(e.target.value)}
            placeholder="تراكم الردوم"
          />
        </div>
        <div>
          <label className={labelClass}>Libellé arabe court</label>
          <input
            dir="rtl"
            className={inputClass}
            value={shortLabelAr}
            onChange={(e) => setShortLabelAr(e.target.value)}
            placeholder="الردوم"
          />
        </div>
        <div>
          <label className={labelClass}>Couleur</label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="h-10 w-14 rounded-lg border border-slate-300 bg-white p-1"
            />
            <input
              className={inputClass}
              value={color}
              onChange={(e) => setColor(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={
              busy || !id.trim() || !labelFr.trim() || !labelAr.trim()
            }
            className={`${primaryButton} w-full sm:w-auto`}
          >
            {editing === null ? (
              <CirclePlus className="h-4 w-4" />
            ) : (
              <Edit3 className="h-4 w-4" />
            )}
            {editing === null ? 'Ajouter' : 'Enregistrer'}
          </button>
          {editing !== null && (
            <button type="button" onClick={reset} className={`${secondaryButton} w-full sm:w-auto`}>
              Annuler
            </button>
          )}
        </div>
      </div>

      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className={`${inputClass} pl-9`}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Rechercher un type d’anomalie…"
        />
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {types.map((type) => (
          <div
            key={type.id}
            className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
          >
            <div className="flex items-start gap-2">
              <span
                className="mt-0.5 h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: type.color }}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">
                  {type.labelFr}
                </p>
                <p dir="rtl" className="truncate text-xs text-slate-600">
                  {type.labelAr}
                </p>
                <p className="mt-1 truncate font-mono text-[10px] text-slate-400">
                  {type.id}
                </p>
              </div>
            </div>
            <div className="mt-2 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditing(type.id);
                  setId(type.id);
                  setLabelFr(type.labelFr);
                  setLabelAr(type.labelAr);
                  setShortLabelAr(type.shortLabelAr);
                  setColor(type.color);
                }}
                className={secondaryButton}
              >
                <Edit3 className="h-3.5 w-3.5" /> Modifier
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(`Supprimer le type « ${type.labelFr} » ?`)) return;
                  void onRun(
                    () => api.deleteTaxonomyType(type.id),
                    'Type d’anomalie supprimé.'
                  );
                }}
                className={dangerButton}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
        {types.length === 0 && (
          <p className="col-span-full rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500">
            Aucun type d’anomalie.
          </p>
        )}
      </div>
    </SectionCard>
  );
}

function EpicsPanel({
  epics,
  query,
  onQueryChange,
  busy,
  onRun,
}: {
  epics: TaxonomyData['epics'];
  query: string;
  onQueryChange: (value: string) => void;
  busy: boolean;
  onRun: RunAction;
}) {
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
  const [allowedCustom, setAllowedCustom] = useState('');
  const [noteScope, setNoteScope] = useState('');

  const reset = () => {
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
    setAllowedCustom('');
    setNoteScope('');
  };

  const submit = async () => {
    if (!code.trim() || !displayCode.trim() || !label.trim()) return;
    const allowedCirconscriptions =
      allowedMode === 'all'
        ? 'all'
        : allowedCustom
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    const payload: TaxonomyEpicPayload = {
      displayCode,
      label,
      fullName,
      missionsFr: splitLines(missionsFr),
      missionsAr: splitLines(missionsAr),
      scopeFr,
      scopeAr,
      allowedCirconscriptions: allowedCirconscriptions as
        | 'all'
        | CirconscriptionId[],
      noteScope,
    };
    const action =
      editing === null
        ? () => api.createTaxonomyEpic({ ...payload, code })
        : () => api.updateTaxonomyEpic(editing, payload);
    const ok = await onRun(
      action,
      editing === null ? 'EPIC ajouté.' : 'EPIC mis à jour.'
    );
    if (ok) reset();
  };

  return (
    <SectionCard
      title="EPIC"
      description="Ajoutez ou modifiez les établissements publics et leurs périmètres d’intervention."
      icon={<ShieldCheck className="h-4 w-4" />}
    >
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 lg:grid-cols-3">
        <div>
          <label className={labelClass}>Code technique</label>
          <input
            className={inputClass}
            value={code}
            disabled={editing !== null}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="EXTRANET"
          />
        </div>
        <div>
          <label className={labelClass}>Code affiché</label>
          <input
            className={inputClass}
            value={displayCode}
            onChange={(e) => setDisplayCode(e.target.value)}
            placeholder="EXTRANET"
          />
        </div>
        <div>
          <label className={labelClass}>Libellé</label>
          <input
            className={inputClass}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Propreté"
          />
        </div>
        <div className="lg:col-span-3">
          <label className={labelClass}>Nom complet</label>
          <input
            className={inputClass}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Établissement public de gestion des déchets…"
          />
        </div>
        <div>
          <label className={labelClass}>Missions (français, une par ligne)</label>
          <textarea
            className={`${inputClass} min-h-24 py-2`}
            value={missionsFr}
            onChange={(e) => setMissionsFr(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass}>Missions (arabe, une par ligne)</label>
          <textarea
            dir="rtl"
            className={`${inputClass} min-h-24 py-2`}
            value={missionsAr}
            onChange={(e) => setMissionsAr(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass}>Périmètre affiché (français)</label>
          <textarea
            className={`${inputClass} min-h-24 py-2`}
            value={scopeFr}
            onChange={(e) => setScopeFr(e.target.value)}
          />
          <label className={`${labelClass} mt-2`}>Périmètre affiché (arabe)</label>
          <textarea
            dir="rtl"
            className={`${inputClass} min-h-24 py-2`}
            value={scopeAr}
            onChange={(e) => setScopeAr(e.target.value)}
          />
        </div>
        <div>
          <label className={labelClass}>Circonscriptions autorisées</label>
          <select
            className={inputClass}
            value={allowedMode}
            onChange={(e) => setAllowedMode(e.target.value as 'all' | 'custom')}
          >
            <option value="all">Toute la wilaya</option>
            <option value="custom">Liste personnalisée</option>
          </select>
          {allowedMode === 'custom' && (
            <>
              <input
                className={`${inputClass} mt-2`}
                value={allowedCustom}
                onChange={(e) => setAllowedCustom(e.target.value)}
                placeholder="alger_centre, bab_ezzouar…"
              />
              <p className="mt-1 break-words text-[10px] text-slate-500">
                IDs séparés par des virgules. Disponibles :{' '}
                {CIRCONSCRIPTIONS.map((c) => c.id).join(', ')}
              </p>
            </>
          )}
          <label className={`${labelClass} mt-2`}>Note de périmètre</label>
          <input
            className={inputClass}
            value={noteScope}
            onChange={(e) => setNoteScope(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap items-end gap-2 lg:col-span-3">
          <button
            type="button"
            onClick={() => void submit()}
            disabled={
              busy || !code.trim() || !displayCode.trim() || !label.trim()
            }
            className={`${primaryButton} w-full sm:w-auto`}
          >
            {editing === null ? (
              <CirclePlus className="h-4 w-4" />
            ) : (
              <Edit3 className="h-4 w-4" />
            )}
            {editing === null ? 'Ajouter l’EPIC' : 'Enregistrer'}
          </button>
          {editing !== null && (
            <button type="button" onClick={reset} className={`${secondaryButton} w-full sm:w-auto`}>
              Annuler
            </button>
          )}
        </div>
      </div>

      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          className={`${inputClass} pl-9`}
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Rechercher un EPIC…"
        />
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {epics.map((epic) => (
          <div
            key={epic.code}
            className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-black text-slate-900">{epic.displayCode}</p>
                <p className="truncate text-xs font-semibold text-slate-600">
                  {epic.label}
                </p>
              </div>
              <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-500">
                {epic.code}
              </span>
            </div>
            {epic.fullName && (
              <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">
                {epic.fullName}
              </p>
            )}
            <p className="mt-1 text-[10px] font-semibold text-slate-500">
              {epic.allowedCirconscriptions === 'all'
                ? 'Toute la wilaya'
                : `${epic.allowedCirconscriptions.length} circonscription(s)`}
            </p>
            <div className="mt-2 flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditing(epic.code);
                  setCode(epic.code);
                  setDisplayCode(epic.displayCode);
                  setLabel(epic.label);
                  setFullName(epic.fullName);
                  setMissionsFr(epic.missionsFr.join('\n'));
                  setMissionsAr(epic.missionsAr.join('\n'));
                  setScopeFr(epic.scopeFr);
                  setScopeAr(epic.scopeAr);
                  setAllowedMode(
                    epic.allowedCirconscriptions === 'all' ? 'all' : 'custom'
                  );
                  setAllowedCustom(
                    epic.allowedCirconscriptions === 'all'
                      ? ''
                      : epic.allowedCirconscriptions.join(', ')
                  );
                  setNoteScope(epic.noteScope ?? '');
                }}
                className={secondaryButton}
              >
                <Edit3 className="h-3.5 w-3.5" /> Modifier
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm(`Supprimer l’EPIC « ${epic.label} » ?`)) return;
                  void onRun(
                    () => api.deleteTaxonomyEpic(epic.code),
                    'EPIC supprimé.'
                  );
                }}
                className={dangerButton}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
        {epics.length === 0 && (
          <p className="col-span-full rounded-xl border border-dashed border-slate-300 px-3 py-8 text-center text-xs text-slate-500">
            Aucun EPIC.
          </p>
        )}
      </div>
    </SectionCard>
  );
}
