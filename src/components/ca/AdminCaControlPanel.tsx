import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  KeyRound,
  LogOut,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import type {
  CaPermissionOverrides,
  CaPermissions,
  CirconscriptionId,
} from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { CaApp } from './CaApp';
import { CaIdentityBanner } from './CaIdentityBanner';

type CaOverviewItem = {
  id: CirconscriptionId;
  label: string;
  labelAr: string;
  communesCount: number;
  total: number;
  treated: number;
  inProgress: number;
  untreated: number;
  rate: number;
  rank: number;
  activeAccount: {
    id: number;
    username: string;
    fullName: string;
    phone: string;
    active: boolean;
    mustChangePassword: boolean;
  } | null;
  inactiveAccounts: {
    id: number;
    username: string;
    fullName: string;
    active: boolean;
  }[];
  overrides: CaPermissionOverrides;
  effectivePermissions: CaPermissions;
  lastActivityAt: string | null;
};

type ActivityEntry = {
  id: number;
  action: string;
  entity: string;
  entityId: string | null;
  circonscriptionId: string | null;
  actorName: string;
  actorUsername: string | null;
  details: Record<string, unknown>;
  createdAt: string;
};

const PERMISSION_META: {
  key: keyof CaPermissions;
  label: string;
  description: string;
}[] = [
  {
    key: 'canTreat',
    label: 'Traitement',
    description: 'Marquer traité avec photo APRÈS',
  },
  {
    key: 'canExport',
    label: 'Exports',
    description: 'Export CSV et impression A4',
  },
  {
    key: 'canSynthesis',
    label: 'Synthèse & IA',
    description: 'Rapport structuré et résumé IA',
  },
  {
    key: 'canSocialPages',
    label: 'Pages sociales',
    description: 'Consultation des pages de la CA',
  },
  {
    key: 'canMap',
    label: 'Carte satellite',
    description: 'Vue cartographique des signalements',
  },
];

const ACTION_LABELS: Record<string, string> = {
  CA_GLOBAL_PERMISSIONS_UPDATED: 'Permissions globales CA modifiées',
  CA_PERMISSIONS_UPDATED: 'Permissions spécifiques CA modifiées',
  ANOMALY_TREATED: 'Signalement marqué traité',
  ANOMALY_TREATED_CA: 'Signalement traité par la CA',
  USER_CREATED: 'Compte responsable CA créé',
  USER_UPDATED: 'Compte responsable CA mis à jour',
  USER_DEACTIVATED: 'Compte responsable CA suspendu',
  USER_PASSWORD_RESET: 'Mot de passe réinitialisé',
  USER_SESSIONS_REVOKED: 'Sessions révoquées',
  LOGIN_SUCCESS: 'Connexion réussie',
  LOGIN_FAILURE: 'Échec de connexion',
  PASSWORD_CHANGED: 'Mot de passe modifié',
};

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function hasAnyOverride(overrides: CaPermissionOverrides): boolean {
  return PERMISSION_META.some(
    (p) => overrides[p.key] !== null && overrides[p.key] !== undefined
  );
}

function countOverrides(overrides: CaPermissionOverrides): number {
  return PERMISSION_META.filter(
    (p) => overrides[p.key] !== null && overrides[p.key] !== undefined
  ).length;
}

function describeAuditDetails(entry: ActivityEntry): string {
  const d = entry.details || {};
  if (entry.action === 'ANOMALY_TREATED_CA' || entry.action === 'ANOMALY_TREATED') {
    const ref = typeof d.reference === 'string' ? d.reference : entry.entityId;
    return ref ? `Dossier ${ref}` : 'Traitement enregistré';
  }
  if (entry.action === 'CA_GLOBAL_PERMISSIONS_UPDATED') {
    const enabled = PERMISSION_META.filter((p) => d[p.key] === true).length;
    return `${enabled}/5 modules actifs par défaut`;
  }
  if (entry.action === 'CA_PERMISSIONS_UPDATED') {
    const ov = (d.overrides ?? {}) as Record<string, unknown>;
    const custom = PERMISSION_META.filter(
      (p) => ov[p.key] === true || ov[p.key] === false
    );
    if (custom.length === 0) return 'Retour au profil global';
    return custom
      .map((p) => `${p.label}: ${ov[p.key] === true ? 'on' : 'off'}`)
      .join(' · ');
  }
  if (entry.entityId) return `${entry.entity} · ${entry.entityId}`;
  return entry.entity;
}

export const AdminCaControlPanel: React.FC = () => {
  const [globalDefaults, setGlobalDefaults] = useState<CaPermissions>({
    canTreat: true,
    canExport: true,
    canSynthesis: true,
    canSocialPages: true,
    canMap: true,
  });
  const [items, setItems] = useState<CaOverviewItem[]>([]);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [activityFilter, setActivityFilter] = useState<CirconscriptionId | ''>('');
  const [loading, setLoading] = useState(true);
  const [activityLoading, setActivityLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState<'all' | 'active' | 'missing'>('all');

  const [bannerMsg, setBannerMsg] = useState<{
    tone: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [busyGlobalKey, setBusyGlobalKey] = useState<keyof CaPermissions | null>(null);

  const [selectedCircId, setSelectedCircId] = useState<CirconscriptionId | null>(null);
  const [previewCircId, setPreviewCircId] = useState<CirconscriptionId | null>(null);

  // Modal local state
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalBusy, setModalBusy] = useState(false);
  const [busyPermKey, setBusyPermKey] = useState<keyof CaPermissions | null>(null);
  const [oneTimePassword, setOneTimePassword] = useState<{
    username: string;
    password: string;
    kind: 'created' | 'reset';
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  // Create account form state inside modal
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedCircId) ?? null,
    [items, selectedCircId]
  );

  const loadOverview = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await api.getAdminCaOverview();
      setGlobalDefaults(res.globalDefaults);
      setItems(res.items);
    } catch (err) {
      setBannerMsg({
        tone: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Impossible de charger la vue de contrôle des 14 CA.',
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadActivity = useCallback(async (circId: CirconscriptionId | '') => {
    setActivityLoading(true);
    try {
      const res = await api.getAdminCaActivity({
        circonscriptionId: circId || undefined,
        limit: 80,
      });
      setActivity(res.entries);
    } catch {
      // Non-blocking error for activity log
    } finally {
      setActivityLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  useEffect(() => {
    void loadActivity(activityFilter);
  }, [activityFilter, loadActivity]);

  // Escape closes modal or preview
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewCircId) {
          setPreviewCircId(null);
        } else if (selectedCircId) {
          setSelectedCircId(null);
          setOneTimePassword(null);
          setModalError(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewCircId, selectedCircId]);

  const openManageModal = (item: CaOverviewItem) => {
    setSelectedCircId(item.id);
    setModalError(null);
    setOneTimePassword(null);
    setCopiedPwd(false);
    setNewUsername(`ca_${item.id}`);
    setNewFullName(`Circonscription Administrative ${item.label}`);
    setNewPhone('');
    setNewPassword('');
  };

  const closeManageModal = () => {
    setSelectedCircId(null);
    setModalError(null);
    setOneTimePassword(null);
    setCopiedPwd(false);
  };

  const handleToggleGlobal = async (key: keyof CaPermissions) => {
    const nextValue = !globalDefaults[key];
    setBusyGlobalKey(key);
    setBannerMsg(null);
    try {
      const res = await api.updateAdminCaGlobalPermissions({ [key]: nextValue });
      setGlobalDefaults(res.globalDefaults);
      await Promise.all([loadOverview(true), loadActivity(activityFilter)]);
      const meta = PERMISSION_META.find((p) => p.key === key);
      setBannerMsg({
        tone: 'ok',
        text: `Permission globale « ${meta?.label ?? key} » ${
          nextValue ? 'activée' : 'désactivée'
        } pour les 14 CA (hors surcharges individuelles).`,
      });
    } catch (err) {
      setBannerMsg({
        tone: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Échec de mise à jour des permissions globales.',
      });
    } finally {
      setBusyGlobalKey(null);
    }
  };

  const handleSetOverride = async (
    circId: CirconscriptionId,
    key: keyof CaPermissions,
    value: boolean | null
  ) => {
    setBusyPermKey(key);
    setModalError(null);
    try {
      await api.updateAdminCaPermissions(circId, { [key]: value });
      await Promise.all([loadOverview(true), loadActivity(activityFilter)]);
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de modifier la surcharge de permission.'
      );
    } finally {
      setBusyPermKey(null);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    const username = newUsername.trim();
    const fullName = newFullName.trim();
    if (!username || !fullName) {
      setModalError('Le nom d’utilisateur et le nom complet sont obligatoires.');
      return;
    }
    setModalBusy(true);
    setModalError(null);
    setOneTimePassword(null);
    setCopiedPwd(false);
    try {
      const res = await api.createUser({
        username,
        fullName,
        role: 'responsable_ca',
        circonscriptionId: selectedItem.id,
        phone: newPhone.trim() || null,
        temporaryPassword: newPassword.trim() || undefined,
      });
      setOneTimePassword({
        username: res.user.username,
        password: res.temporaryPassword,
        kind: 'created',
      });
      setNewPassword('');
      await Promise.all([loadOverview(true), loadActivity(activityFilter)]);
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Échec de création du compte responsable CA.'
      );
    } finally {
      setModalBusy(false);
    }
  };

  const handleSuspendAccount = async (userId: number) => {
    setModalBusy(true);
    setModalError(null);
    try {
      await api.patchUser(userId, { active: false });
      await Promise.all([loadOverview(true), loadActivity(activityFilter)]);
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de suspendre ce compte.'
      );
    } finally {
      setModalBusy(false);
    }
  };

  const handleReactivateAccount = async (userId: number) => {
    setModalBusy(true);
    setModalError(null);
    try {
      await api.patchUser(userId, { active: true });
      await Promise.all([loadOverview(true), loadActivity(activityFilter)]);
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de réactiver ce compte (vérifiez qu’aucun autre compte actif n’existe pour cette CA).'
      );
    } finally {
      setModalBusy(false);
    }
  };

  const handleResetPassword = async (userId: number, username: string) => {
    setModalBusy(true);
    setModalError(null);
    setCopiedPwd(false);
    try {
      const res = await api.resetUserPassword(userId);
      setOneTimePassword({
        username,
        password: res.temporaryPassword,
        kind: 'reset',
      });
      await loadActivity(activityFilter);
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Échec de la réinitialisation du mot de passe.'
      );
    } finally {
      setModalBusy(false);
    }
  };

  const handleRevokeSessions = async (userId: number) => {
    setModalBusy(true);
    setModalError(null);
    try {
      await api.revokeUserSessions(userId);
      setBannerMsg({
        tone: 'ok',
        text: 'Sessions actives révoquées avec succès.',
      });
      await loadActivity(activityFilter);
    } catch (err) {
      setModalError(
        err instanceof ApiError
          ? err.message
          : 'Impossible de révoquer les sessions.'
      );
    } finally {
      setModalBusy(false);
    }
  };

  const handleCopyPassword = async () => {
    if (!oneTimePassword) return;
    try {
      await navigator.clipboard.writeText(oneTimePassword.password);
      setCopiedPwd(true);
      window.setTimeout(() => setCopiedPwd(false), 2500);
    } catch {
      // clipboard unavailable
    }
  };

  const totals = useMemo(() => {
    const activeAccounts = items.filter((i) => i.activeAccount !== null).length;
    const total = items.reduce((s, i) => s + i.total, 0);
    const treated = items.reduce((s, i) => s + i.treated, 0);
    const untreated = items.reduce((s, i) => s + i.untreated, 0);
    const rate = total > 0 ? Math.round((treated / total) * 1000) / 10 : 0;
    const overridesCount = items.filter((i) => hasAnyOverride(i.overrides)).length;
    return { activeAccounts, total, treated, untreated, rate, overridesCount };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (accountFilter === 'active' && !item.activeAccount) return false;
      if (accountFilter === 'missing' && item.activeAccount) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.labelAr.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q) ||
        (item.activeAccount?.username.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, searchQuery, accountFilter]);

  const rankedItems = useMemo(
    () => [...items].sort((a, b) => a.rank - b.rank),
    [items]
  );

  const labelByCircId = useMemo(() => {
    const m = new Map<string, string>();
    for (const item of items) m.set(item.id, item.label);
    return m;
  }, [items]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-28 animate-pulse border border-line bg-surface" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 animate-pulse border border-line bg-surface"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header & Summary KPI Strip */}
      <section className="overflow-hidden border border-slate-800 bg-[#07111f] text-slate-100">
        <div className="flex flex-col gap-4 border-b border-slate-800 px-5 py-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-sky-300/90 uppercase">
              Wilaya d&apos;Alger · Supervision territoriale
            </p>
            <h2 className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xl font-bold tracking-tight text-white sm:text-2xl">
              <span>Contrôle des 14 Circonscriptions Administratives</span>
              <span
                dir="rtl"
                className="font-arabic text-lg font-extrabold text-sky-300/95 sm:text-xl"
              >
                المقاطعات الإدارية الـ 14
              </span>
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Un seul compte actif par CA · Permissions globales et surcharges immédiates · Aperçu strictement en lecture seule (aucune interception visible).
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void loadOverview(true);
              void loadActivity(activityFilter);
            }}
            disabled={refreshing}
            className="inline-flex min-h-10 shrink-0 cursor-pointer items-center justify-center gap-2 border border-slate-700 bg-[#0f2036] px-4 py-2 text-xs font-semibold text-slate-100 transition hover:border-sky-400/60 hover:text-white disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>

        <div className="grid grid-cols-2 divide-y divide-slate-800 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Comptes actifs
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
              {totals.activeAccounts}
              <span className="text-base font-normal text-slate-500"> / 14</span>
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Signalements visibles CA
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-white">
              {totals.total}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400 tabular-nums">
              {totals.treated} traités · {totals.untreated} non traités
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Taux global traité
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-300">
              {totals.rate}%
            </p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              Profils surchargés
            </p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-sky-300">
              {totals.overridesCount}
              <span className="text-base font-normal text-slate-500"> / 14</span>
            </p>
          </div>
        </div>
      </section>

      {totals.total === 0 && (
        <div
          role="note"
          className="flex items-start gap-2.5 border border-amber-500/40 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-950 dark:bg-amber-950/30 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p>
            <strong className="font-semibold">Pourquoi tous les compteurs affichent 0 :</strong>{' '}
            conformément à la règle de visibilité stricte des CA, seuls les dossiers de type{' '}
            <em>signalement</em> disposant à la fois d&apos;une <strong>photo AVANT</strong> et
            de <strong>coordonnées GPS valides</strong> sont visibles ici (les interceptions sont
            toujours exclues). Les données initiales de démonstration ne contiennent aucune photo
            AVANT ; dès qu&apos;un nouveau signalement terrain est envoyé avec photo AVANT et GPS,
            il apparaît automatiquement dans la CA concernée.
          </p>
        </div>
      )}

      {bannerMsg && (
        <div
          role={bannerMsg.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-start justify-between gap-3 border px-4 py-3 text-xs font-medium ${
            bannerMsg.tone === 'ok'
              ? 'border-emerald-500/40 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-red-500/40 bg-red-50 text-red-900 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {bannerMsg.tone === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{bannerMsg.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="cursor-pointer opacity-70 hover:opacity-100"
            aria-label="Fermer la notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Global Default Permissions Bar */}
      <section className="border border-line bg-surface p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              <span>Permissions globales par défaut (toutes les CA)</span>
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Appliquées immédiatement à toute CA ne disposant pas d&apos;une surcharge explicite.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {PERMISSION_META.map((perm) => {
            const enabled = globalDefaults[perm.key];
            const busy = busyGlobalKey === perm.key;
            return (
              <button
                key={perm.key}
                type="button"
                role="switch"
                aria-checked={enabled}
                disabled={busy}
                onClick={() => void handleToggleGlobal(perm.key)}
                className={`flex cursor-pointer items-center justify-between gap-3 border px-3.5 py-3 text-left transition disabled:opacity-60 ${
                  enabled
                    ? 'border-emerald-500/45 bg-emerald-500/10 text-ink'
                    : 'border-line bg-canvas-soft text-muted hover:text-ink'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-ink">
                    {perm.label}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">
                    {perm.description}
                  </p>
                </div>
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center transition ${
                    enabled ? 'bg-emerald-500' : 'bg-slate-400/50 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform bg-white transition ${
                      enabled ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Filter Bar + 14-CA Architectural Photo Card Gallery */}
      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-bold text-ink">
              Galerie des 14 Circonscriptions ({filteredItems.length})
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher CA ou compte..."
                className="min-h-9 w-full border border-line bg-surface pr-3 pl-8 text-xs text-ink placeholder:text-muted focus:border-primary focus:outline-none"
              />
            </div>
            <select
              value={accountFilter}
              onChange={(e) =>
                setAccountFilter(e.target.value as 'all' | 'active' | 'missing')
              }
              aria-label="Filtrer par état du compte"
              className="min-h-9 border border-line bg-surface px-2.5 text-xs text-ink focus:border-primary focus:outline-none"
            >
              <option value="all">Toutes (14)</option>
              <option value="active">Avec compte actif ({totals.activeAccounts})</option>
              <option value="missing">
                Sans compte actif ({14 - totals.activeAccounts})
              </option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredItems.map((item) => {
            const overrideQty = countOverrides(item.overrides);
            return (
              <CaIdentityBanner
                key={item.id}
                circonscriptionId={item.id}
                variant="card"
                darkMode={true}
                actions={
                  <span className="border border-white/20 bg-[#07111f]/75 px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums text-white backdrop-blur-xs">
                    #{item.rank}
                  </span>
                }
                footer={
                  <div className="space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] tabular-nums text-slate-300">
                      <span className="font-semibold text-white">{item.total}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-emerald-300">{item.treated} traités</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-red-300">{item.untreated} non tr.</span>
                      <span className="text-slate-500">·</span>
                      <span className="font-semibold text-sky-300">{item.rate}%</span>
                    </div>

                    <div className="h-1 w-full overflow-hidden bg-slate-800">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, item.rate))}%` }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex min-w-0 items-center gap-1.5 truncate">
                        {item.activeAccount ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                            <span className="truncate font-mono text-slate-200">
                              {item.activeAccount.username}
                            </span>
                          </>
                        ) : (
                          <>
                            <UserX className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                            <span className="truncate text-slate-400">
                              Aucun compte actif
                            </span>
                          </>
                        )}
                      </span>
                      {overrideQty > 0 && (
                        <span className="shrink-0 font-mono text-[10px] font-semibold text-sky-300">
                          {overrideQty} surcharge{overrideQty > 1 ? 's' : ''}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => setPreviewCircId(item.id)}
                        className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 border border-slate-700 bg-[#07111f] px-2.5 text-[11px] font-semibold text-slate-200 transition hover:border-sky-400/60 hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Aperçu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openManageModal(item)}
                        className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 border border-sky-500/50 bg-sky-500/15 px-2.5 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-500/25 hover:text-white"
                      >
                        <SlidersHorizontal className="h-3.5 w-3.5" />
                        <span>Gérer</span>
                      </button>
                    </div>
                  </div>
                }
              />
            );
          })}
        </div>
      </section>

      {/* Performance Ranking Table */}
      <section className="overflow-hidden border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-5">
          <div>
            <h3 className="text-sm font-bold text-ink">
              Classement de performance des 14 CA
            </h3>
            <p className="text-xs text-muted">
              Trié par taux de traitement décroissant, puis volume traité.
            </p>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-muted">
            {totals.total} signalements visibles
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[780px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-canvas-soft text-[11px] font-semibold tracking-wider text-muted uppercase">
                <th className="px-4 py-2.5">Rang</th>
                <th className="px-4 py-2.5">Circonscription</th>
                <th className="px-4 py-2.5 text-right">Total</th>
                <th className="px-4 py-2.5 text-right">Traités</th>
                <th className="px-4 py-2.5 text-right">Non traités</th>
                <th className="px-4 py-2.5">Taux</th>
                <th className="px-4 py-2.5">Compte actif</th>
                <th className="px-4 py-2.5">Dernière activité</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rankedItems.map((item) => (
                <tr key={item.id} className="hover:bg-canvas-soft/60">
                  <td className="px-4 py-2.5 font-mono font-bold tabular-nums text-ink">
                    #{item.rank}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold text-ink">{item.label}</span>
                      <span
                        dir="rtl"
                        className="font-arabic text-xs font-bold text-muted"
                      >
                        {item.labelAr}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-ink">
                    {item.total}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                    {item.treated}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-600 dark:text-red-400">
                    {item.untreated}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 w-20 overflow-hidden bg-slate-200 dark:bg-slate-800">
                        <div
                          className="h-full bg-emerald-500"
                          style={{ width: `${Math.min(100, Math.max(0, item.rate))}%` }}
                        />
                      </div>
                      <span className="font-mono text-[11px] font-semibold tabular-nums text-ink">
                        {item.rate}%
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-ink">
                    {item.activeAccount ? item.activeAccount.username : '—'}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] tabular-nums text-muted">
                    {formatDateTime(item.lastActivityAt)}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreviewCircId(item.id)}
                        className="cursor-pointer border border-line px-2 py-1 text-[11px] font-medium text-ink hover:bg-canvas-soft"
                        title="Voir comme cette CA"
                      >
                        Aperçu
                      </button>
                      <button
                        type="button"
                        onClick={() => openManageModal(item)}
                        className="cursor-pointer border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
                      >
                        Gérer
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Filterable Activity Log */}
      <section className="overflow-hidden border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Activity className="h-4 w-4 text-primary" />
              <span>Journal d&apos;activité des CA</span>
            </h3>
            <p className="text-xs text-muted">
              Traitements, modifications de permissions et cycle de vie des comptes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={activityFilter}
              onChange={(e) =>
                setActivityFilter(e.target.value as CirconscriptionId | '')
              }
              aria-label="Filtrer le journal par CA"
              className="min-h-9 border border-line bg-surface px-2.5 text-xs text-ink focus:border-primary focus:outline-none"
            >
              <option value="">Toutes les CA</option>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadActivity(activityFilter)}
              disabled={activityLoading}
              className="inline-flex min-h-9 cursor-pointer items-center justify-center border border-line px-2.5 text-xs text-ink hover:bg-canvas-soft disabled:opacity-60"
              aria-label="Actualiser le journal"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${activityLoading ? 'animate-spin' : ''}`}
              />
            </button>
          </div>
        </div>
        {activity.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-muted">
            Aucune activité enregistrée pour ce filtre.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-line bg-canvas-soft text-[11px] font-semibold tracking-wider text-muted uppercase">
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">CA</th>
                  <th className="px-4 py-2.5">Acteur</th>
                  <th className="px-4 py-2.5">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {activity.map((entry) => (
                  <tr key={entry.id} className="hover:bg-canvas-soft/50">
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[11px] tabular-nums text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <Clock className="h-3 w-3 opacity-70" />
                        {formatDateTime(entry.createdAt)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-ink">
                      {ACTION_LABELS[entry.action] ?? entry.action}
                    </td>
                    <td className="px-4 py-2.5 text-muted">
                      {entry.circonscriptionId
                        ? (labelByCircId.get(entry.circonscriptionId) ??
                          entry.circonscriptionId)
                        : 'Global'}
                    </td>
                    <td className="px-4 py-2.5 text-ink">
                      {entry.actorName}
                      {entry.actorUsername && (
                        <span className="ms-1.5 font-mono text-[11px] text-muted">
                          ({entry.actorUsername})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-muted">
                      {describeAuditDetails(entry)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Per-CA Management Modal */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[#07111f]/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeManageModal();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Gestion de la CA ${selectedItem.label}`}
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden border border-slate-700 bg-[#0b192b] text-slate-100 shadow-2xl"
          >
            <div className="shrink-0">
              <CaIdentityBanner
                circonscriptionId={selectedItem.id}
                variant="compact"
                darkMode={true}
                stats={{
                  total: selectedItem.total,
                  untreated: selectedItem.untreated,
                  inProgress: selectedItem.inProgress,
                  treated: selectedItem.treated,
                  rate: selectedItem.rate,
                }}
                actions={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const id = selectedItem.id;
                        closeManageModal();
                        setPreviewCircId(id);
                      }}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-white/25 bg-[#07111f]/75 px-3 text-xs font-semibold text-white backdrop-blur-xs hover:border-sky-400"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>Voir comme cette CA</span>
                    </button>
                    <button
                      type="button"
                      onClick={closeManageModal}
                      className="inline-flex h-9 w-9 cursor-pointer items-center justify-center border border-white/20 bg-[#07111f]/75 text-white hover:border-white/50"
                      aria-label="Fermer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                }
              />
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {modalError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 border border-red-500/50 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200"
                >
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              {oneTimePassword && (
                <div className="space-y-2 border border-amber-400/50 bg-amber-950/40 p-4 text-xs">
                  <p className="font-semibold text-amber-200">
                    {oneTimePassword.kind === 'created'
                      ? `Compte « ${oneTimePassword.username} » créé avec succès`
                      : `Mot de passe réinitialisé pour « ${oneTimePassword.username} »`}
                  </p>
                  <p className="text-amber-100/80">
                    Mot de passe temporaire affiché une seule fois (changement imposé à la première connexion). Copiez-le maintenant :
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 border border-amber-400/40 bg-[#07111f] px-3 py-2 font-mono text-sm font-bold tracking-wide text-amber-200 select-all">
                      {oneTimePassword.password}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyPassword()}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-amber-400/60 bg-amber-500/20 px-3 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
                    >
                      {copiedPwd ? (
                        <>
                          <Check className="h-3.5 w-3.5" />
                          <span>Copié</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          <span>Copier</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Section 1: Single Active Account Lifecycle */}
              <div className="space-y-3 border border-slate-700/80 bg-[#07111f]/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold tracking-wider text-sky-300 uppercase">
                    Compte responsable (1 actif max par CA)
                  </h4>
                  <span className="font-mono text-[11px] text-slate-400">
                    {selectedItem.activeAccount ? 'Actif' : 'Vacant'}
                  </span>
                </div>

                {selectedItem.activeAccount ? (
                  <div className="space-y-3">
                    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <p className="text-sm font-semibold text-white">
                          {selectedItem.activeAccount.fullName}
                        </p>
                        <p className="mt-0.5 font-mono text-xs text-slate-400">
                          {selectedItem.activeAccount.username}
                          {selectedItem.activeAccount.phone
                            ? ` · ${selectedItem.activeAccount.phone}`
                            : ''}
                          {selectedItem.activeAccount.mustChangePassword
                            ? ' · MDP à changer'
                            : ''}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() =>
                          void handleResetPassword(
                            selectedItem.activeAccount!.id,
                            selectedItem.activeAccount!.username
                          )
                        }
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-slate-600 bg-[#0f2036] px-3 text-xs font-semibold text-slate-100 hover:border-sky-400 disabled:opacity-60"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                        <span>Réinitialiser MDP</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() =>
                          void handleRevokeSessions(selectedItem.activeAccount!.id)
                        }
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-slate-600 bg-[#0f2036] px-3 text-xs font-semibold text-slate-100 hover:border-amber-400 disabled:opacity-60"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Déconnecter</span>
                      </button>
                      <button
                        type="button"
                        disabled={modalBusy}
                        onClick={() =>
                          void handleSuspendAccount(selectedItem.activeAccount!.id)
                        }
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-red-500/50 bg-red-950/50 px-3 text-xs font-semibold text-red-200 hover:bg-red-900/50 disabled:opacity-60"
                      >
                        <UserX className="h-3.5 w-3.5" />
                        <span>Suspendre</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleCreateAccount} className="space-y-3">
                    <p className="text-xs text-slate-400">
                      Aucun compte actif pour cette circonscription. Créez le compte unique de la CA ci-dessous :
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-slate-300">
                          Identifiant *
                        </span>
                        <input
                          type="text"
                          required
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          className="min-h-9 w-full border border-slate-700 bg-[#0f2036] px-3 font-mono text-xs text-white focus:border-sky-400 focus:outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-slate-300">
                          Nom complet *
                        </span>
                        <input
                          type="text"
                          required
                          value={newFullName}
                          onChange={(e) => setNewFullName(e.target.value)}
                          className="min-h-9 w-full border border-slate-700 bg-[#0f2036] px-3 text-xs text-white focus:border-sky-400 focus:outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-slate-300">
                          Téléphone (optionnel)
                        </span>
                        <input
                          type="text"
                          value={newPhone}
                          onChange={(e) => setNewPhone(e.target.value)}
                          placeholder="05 / 06 / 07..."
                          className="min-h-9 w-full border border-slate-700 bg-[#0f2036] px-3 text-xs text-white focus:border-sky-400 focus:outline-none"
                        />
                      </label>
                      <label className="block space-y-1">
                        <span className="text-[11px] font-medium text-slate-300">
                          Mot de passe temporaire (auto si vide)
                        </span>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Généré automatiquement"
                          autoComplete="new-password"
                          className="min-h-9 w-full border border-slate-700 bg-[#0f2036] px-3 text-xs text-white focus:border-sky-400 focus:outline-none"
                        />
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={modalBusy}
                      className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 border border-sky-400/60 bg-sky-500/20 px-4 text-xs font-semibold text-sky-100 hover:bg-sky-500/30 disabled:opacity-60"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      <span>Créer le compte CA</span>
                    </button>
                  </form>
                )}

                {selectedItem.inactiveAccounts.length > 0 && (
                  <div className="border-t border-slate-800 pt-3">
                    <p className="mb-2 text-[11px] font-semibold text-slate-400 uppercase">
                      Comptes suspendus ({selectedItem.inactiveAccounts.length})
                    </p>
                    <div className="space-y-1.5">
                      {selectedItem.inactiveAccounts.map((acc) => (
                        <div
                          key={acc.id}
                          className="flex items-center justify-between gap-2 border border-slate-800 bg-[#0f2036]/60 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono text-slate-300">
                              {acc.username}
                            </span>
                            <span className="mx-1.5 text-slate-600">·</span>
                            <span className="text-slate-400">{acc.fullName}</span>
                          </div>
                          <button
                            type="button"
                            disabled={modalBusy}
                            onClick={() => void handleReactivateAccount(acc.id)}
                            className="shrink-0 cursor-pointer border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-60"
                          >
                            Réactiver
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Section 2: Per-CA Permission Overrides */}
              <div className="space-y-3 border border-slate-700/80 bg-[#07111f]/70 p-4">
                <div>
                  <h4 className="text-xs font-bold tracking-wider text-sky-300 uppercase">
                    Surcharges de permissions pour {selectedItem.label}
                  </h4>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Choisissez « Défaut » pour suivre la configuration globale, ou forcez l&apos;activation / désactivation uniquement pour cette CA.
                  </p>
                </div>
                <div className="divide-y divide-slate-800">
                  {PERMISSION_META.map((perm) => {
                    const currentVal = selectedItem.overrides[perm.key] ?? null;
                    const effective = selectedItem.effectivePermissions[perm.key];
                    const globalVal = globalDefaults[perm.key];
                    const isBusy = busyPermKey === perm.key;
                    return (
                      <div
                        key={perm.key}
                        className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-xs font-semibold text-white">
                            {perm.label}{' '}
                            <span
                              className={`ms-1.5 font-mono text-[10px] font-normal ${
                                effective ? 'text-emerald-300' : 'text-red-300'
                              }`}
                            >
                              · effectif : {effective ? 'activé' : 'désactivé'}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {perm.description}
                          </p>
                        </div>
                        <div className="inline-flex shrink-0 border border-slate-700 bg-[#0f2036] text-[11px] font-semibold">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSetOverride(selectedItem.id, perm.key, null)
                            }
                            className={`cursor-pointer px-2.5 py-1.5 transition disabled:opacity-60 ${
                              currentVal === null
                                ? 'bg-slate-600 text-white'
                                : 'text-slate-400 hover:text-white'
                            }`}
                          >
                            Défaut ({globalVal ? 'on' : 'off'})
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSetOverride(selectedItem.id, perm.key, true)
                            }
                            className={`cursor-pointer border-x border-slate-700 px-2.5 py-1.5 transition disabled:opacity-60 ${
                              currentVal === true
                                ? 'bg-emerald-600 text-white'
                                : 'text-slate-400 hover:text-emerald-300'
                            }`}
                          >
                            Activé
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleSetOverride(selectedItem.id, perm.key, false)
                            }
                            className={`cursor-pointer px-2.5 py-1.5 transition disabled:opacity-60 ${
                              currentVal === false
                                ? 'bg-red-600 text-white'
                                : 'text-slate-400 hover:text-red-300'
                            }`}
                          >
                            Désactivé
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Read-only "Voir comme cette CA" Full-Screen Preview */}
      {previewCircId && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#07111f]">
          <CaApp
            previewCirconscriptionId={previewCircId}
            onExitPreview={() => setPreviewCircId(null)}
          />
        </div>
      )}
    </div>
  );
};
