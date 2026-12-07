import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowRightLeft,
  CheckCircle2,
  ClipboardList,
  Compass,
  Database,
  Download,
  Eye,
  GitMerge,
  History,
  KeyRound,
  Layers,
  LogOut,
  MapPin,
  Megaphone,
  Pencil,
  Plus,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import {
  AnomalyRecord,
  AppSettings,
  AssignmentProposalRecord,
  AssignmentRecord,
  AuditLogRecord,
  CirconscriptionId,
  ScooterTelemetrySnapshot,
  SectionRecord,
  UserRecord,
  UserRole,
  WeekId,
} from '../types/anomaly';
import { api, ApiError, ScooterLeaderboardItem } from '../utils/api';
import { AdminBroadcastsPanel } from './AdminBroadcastsPanel';
import { AdminDuplicatesPanel } from './AdminDuplicatesPanel';
import { AdminOptionsPanel } from './AdminOptionsPanel';
import { AdminScooterFleetPanel } from './AdminScooterFleetPanel';
import { ScooterLeaderboardPanel } from './ScooterLeaderboardPanel';
import { TaxonomyControlPanel } from './TaxonomyControlPanel';

type AdminSubTab =
  | 'supervision'
  | 'scooters'
  | 'broadcasts'
  | 'duplicates'
  | 'users'
  | 'assignments'
  | 'sections'
  | 'options'
  | 'taxonomy'
  | 'audit';

interface AdminConsoleViewProps {
  selectedWeek: WeekId;
  anomalies?: AnomalyRecord[];
  onRefreshData: () => Promise<void>;
  onOpenExpert?: () => void;
  onInspectRegistryStatus?: (status: 'untreated' | 'treated' | 'all') => void;
  onInspectPendingValidations?: () => void;
  onValidateAnomaly?: (
    id: string,
    decision: 'valide' | 'rejete',
    comment?: string
  ) => Promise<boolean | void>;
  onOpenAnomalyDetails?: (record: AnomalyRecord) => void;
}

export const AdminConsoleView: React.FC<AdminConsoleViewProps> = ({
  selectedWeek,
  anomalies = [],
  onRefreshData,
  onOpenExpert,
  onInspectRegistryStatus,
  onInspectPendingValidations,
  onValidateAnomaly,
  onOpenAnomalyDetails,
}) => {
  const { user: currentUser, refreshMe } = useAuth();
  const [subTab, setSubTab] = useState<AdminSubTab>('supervision');
  const [duplicateClusterCount, setDuplicateClusterCount] = useState<number | null>(null);
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<'week' | 'all'>('all');
  const [validatingId, setValidatingId] = useState<string | null>(null);
  const proposalsSectionRef = useRef<HTMLElement | null>(null);
  const [users, setUsers] = useState<
    (UserRecord & { activeAssignments: AssignmentRecord[] })[]
  >([]);
  const [sections, setSections] = useState<SectionRecord[]>([]);
  const [proposals, setProposals] = useState<AssignmentProposalRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<ScooterLeaderboardItem[]>([]);
  const [overdueCount, setOverdueCount] = useState(0);
  const [pendingValidationCount, setPendingValidationCount] = useState(0);
  const [coverage, setCoverage] = useState<{
    totalCommunes: number;
    coveredCommunes: number;
    uncoveredCount: number;
    coverage: {
      circonscriptionId: CirconscriptionId;
      circonscriptionName: string;
      commune: string;
      assignedScooters: {
        userId: number;
        username: string;
        fullName: string;
        isPrimary: boolean;
      }[];
    }[];
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [auditFilter, setAuditFilter] = useState('');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [telemetry, setTelemetry] = useState<ScooterTelemetrySnapshot | null>(null);

  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<{
    username: string;
    password: string;
  } | null>(null);

  // Create user state
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('scooter');
  const [newSectionId, setNewSectionId] = useState<string>('');
  const [newPhone, setNewPhone] = useState('');

  // Users filter & edit modal state
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [editingAccount, setEditingAccount] = useState<UserRecord | null>(null);
  const [accFullName, setAccFullName] = useState('');
  const [accPhone, setAccPhone] = useState('');
  const [accRole, setAccRole] = useState<UserRole>('scooter');
  const [accSectionId, setAccSectionId] = useState('');
  const [accActive, setAccActive] = useState(true);

  // Assignments editor state
  const [editUserId, setEditUserId] = useState<number | ''>('');
  const [selectedPairs, setSelectedPairs] = useState<Set<string>>(new Set());
  const [assignReason, setAssignReason] = useState('');
  const [historyRows, setHistoryRows] = useState<AssignmentRecord[]>([]);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  // Transfer state
  const [transferFromId, setTransferFromId] = useState<number | ''>('');
  const [transferToId, setTransferToId] = useState<number | ''>('');
  const [transferReason, setTransferReason] = useState('');

  // Section create & edit state
  const [secName, setSecName] = useState('');
  const [secNameAr, setSecNameAr] = useState('');
  const [secChefId, setSecChefId] = useState<string>('');
  const [editingSection, setEditingSection] = useState<SectionRecord | null>(null);
  const [editSecName, setEditSecName] = useState('');
  const [editSecNameAr, setEditSecNameAr] = useState('');
  const [editSecChefId, setEditSecChefId] = useState('');

  const loadAll = async (period = leaderboardPeriod) => {
    try {
      const [uRes, sRes, pRes, stRes, covRes, setRes, audRes, telRes] =
        await Promise.all([
          api.listUsers(),
          api.listSections(),
          api.listProposals(),
          api.getStatsSummary(selectedWeek, period),
          api.getCoverage(),
          api.getSettings(),
          api.listAuditLogs({ limit: 80 }),
          api.getScooterTelemetry().catch(() => null),
        ]);
      setUsers(uRes.users);
      setSections(sRes.sections);
      setProposals(pRes.proposals);
      setLeaderboard(stRes.scooterLeaderboard);
      setOverdueCount(stRes.overdueCount);
      setPendingValidationCount(stRes.pendingValidationCount);
      setCoverage(covRes);
      setSettings(setRes.settings);
      setAuditLogs(audRes.logs);
      if (telRes) setTelemetry(telRes);

      const editableUsers = uRes.users.filter(
        (u) => u.role === 'scooter' || u.role === 'chef_section'
      );
      if (editableUsers.length > 0 && editUserId === '') {
        const first = editableUsers[0];
        setEditUserId(first.id);
        setSelectedPairs(
          new Set(
            (first.activeAssignments || []).map(
              (a) => `${a.circonscriptionId}::${a.commune}`
            )
          )
        );
      }
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Erreur de chargement admin.'
      );
    }
  };

  useEffect(() => {
    void loadAll(leaderboardPeriod);
  }, [selectedWeek, leaderboardPeriod]);

  const scooters = useMemo(
    () => users.filter((u) => u.role === 'scooter'),
    [users]
  );
  const chefs = useMemo(
    () => users.filter((u) => u.role === 'chef_section'),
    [users]
  );
  const assignableUsers = useMemo(
    () =>
      users.filter(
        (u) => u.role === 'scooter' || u.role === 'chef_section'
      ),
    [users]
  );

  const selectUserForEdit = (id: number) => {
    setEditUserId(id);
    const sc = assignableUsers.find((s) => s.id === id);
    setSelectedPairs(
      new Set(
        (sc?.activeAssignments || []).map(
          (a) => `${a.circonscriptionId}::${a.commune}`
        )
      )
    );
  };

  const toggleCommunePair = (circId: CirconscriptionId, commune: string) => {
    const key = `${circId}::${commune}`;
    setSelectedPairs((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleWholeCirc = (circId: CirconscriptionId, communes: string[]) => {
    setSelectedPairs((prev) => {
      const next = new Set(prev);
      const allSelected = communes.every((c) => next.has(`${circId}::${c}`));
      for (const c of communes) {
        const k = `${circId}::${c}`;
        if (allSelected) next.delete(k);
        else next.add(k);
      }
      return next;
    });
  };

  const handleSaveAssignments = async () => {
    if (!editUserId || assignReason.trim().length < 3) {
      setBanner(
        'Sélectionnez un inspecteur ou un chef de section et saisissez un motif (min. 3 car.).'
      );
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const items = Array.from(selectedPairs).map((k) => {
        const [circonscriptionId, commune] = k.split('::');
        return {
          circonscriptionId: circonscriptionId as CirconscriptionId,
          commune,
          isPrimary: true,
        };
      });
      await api.replaceUserAssignments(
        Number(editUserId),
        items,
        assignReason.trim()
      );
      setAssignReason('');
      await Promise.all([loadAll(), onRefreshData()]);
      setBanner(
        'Affectations mises à jour avec prise d’effet immédiate et archivage historique.'
      );
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Erreur d’affectation.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpenHistory = async (userId: number) => {
    setBusy(true);
    try {
      const res = await api.getUserAssignmentsHistory(userId);
      setHistoryRows(res.history);
      setShowHistoryModal(true);
    } catch {
      setBanner("Impossible de charger l'historique.");
    } finally {
      setBusy(false);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!transferFromId || !transferToId || transferReason.trim().length < 3) {
      setBanner('Choisissez les 2 scooters et saisissez le motif du transfert.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.transferAssignments(
        Number(transferFromId),
        Number(transferToId),
        transferReason.trim()
      );
      setTransferReason('');
      await Promise.all([loadAll(), onRefreshData()]);
      setBanner(`${res.transferredCount} affectation(s) transférée(s).`);
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Échec du transfert.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await api.createUser({
        username: newUsername.trim(),
        fullName: newFullName.trim(),
        role: newRole,
        sectionId: newSectionId ? Number(newSectionId) : null,
        phone: newPhone.trim() || null,
      });
      setOneTimeSecret({
        username: res.user.username,
        password: res.temporaryPassword,
      });
      setNewUsername('');
      setNewFullName('');
      setNewPhone('');
      await loadAll();
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Impossible de créer le compte.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleToggleUserActive = async (u: UserRecord) => {
    setBusy(true);
    try {
      await api.patchUser(u.id, { active: !u.active });
      await loadAll();
      setBanner(
        u.active
          ? `Compte ${u.username} désactivé (sessions révoquées).`
          : `Compte ${u.username} réactivé.`
      );
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Modification impossible.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResetPwd = async (u: UserRecord) => {
    setBusy(true);
    try {
      const res = await api.resetUserPassword(u.id);
      setOneTimeSecret({
        username: u.username,
        password: res.temporaryPassword,
      });
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Réinitialisation impossible.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (u: UserRecord) => {
    if (u.id === currentUser?.id) {
      setBanner('Vous ne pouvez pas supprimer votre propre compte.');
      return;
    }
    const confirmed = window.confirm(
      `Supprimer définitivement le compte "${u.username}" (${u.fullName}) ?\n\n` +
        'Ses affectations et sessions seront supprimées. Les anomalies traitées conservent un historique anonymisé.'
    );
    if (!confirmed) return;
    setBusy(true);
    try {
      await api.deleteUser(u.id);
      await Promise.all([loadAll(), onRefreshData()]);
      setBanner(`Compte ${u.username} supprimé définitivement.`);
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Suppression impossible.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSessions = async (u: UserRecord) => {
    setBusy(true);
    try {
      await api.revokeUserSessions(u.id);
      setBanner(
        `Toutes les sessions actives de ${u.username} ont été révoquées.`
      );
      await loadAll();
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Révocation impossible.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePingFleet = async () => {
    setBusy(true);
    try {
      const res = await api.pingScooterTelemetry();
      setTelemetry(res.snapshot);
      setBanner(
        `Télémétrie flotte actualisée (${res.pingedSockets} appareil(s) sollicité(s)).`
      );
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Actualisation impossible.'
      );
    } finally {
      setBusy(false);
    }
  };

  const openAccountEditModal = (u: UserRecord) => {
    setEditingAccount(u);
    setAccFullName(u.fullName);
    setAccPhone(u.phone || '');
    setAccRole(u.role);
    setAccSectionId(u.sectionId ? String(u.sectionId) : '');
    setAccActive(u.active);
  };

  const handleSaveAccountEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setBusy(true);
    try {
      await api.patchUser(editingAccount.id, {
        fullName: accFullName.trim(),
        phone: accPhone.trim() || null,
        role: accRole,
        sectionId: accSectionId ? Number(accSectionId) : null,
        active: accActive,
      });
      setEditingAccount(null);
      await Promise.all([loadAll(), onRefreshData()]);
      setBanner(`Compte ${editingAccount.username} mis à jour.`);
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Mise à jour impossible.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDecideProposal = async (
    id: number,
    decision: 'approved' | 'rejected'
  ) => {
    setBusy(true);
    try {
      await api.decideProposal(id, decision);
      await Promise.all([loadAll(), onRefreshData()]);
      setBanner(
        decision === 'approved'
          ? 'Proposition approuvée et appliquée.'
          : 'Proposition refusée.'
      );
    } catch (err) {
      setBanner(err instanceof ApiError ? err.message : 'Erreur décision.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSection = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createSection({
        name: secName.trim(),
        nameAr: secNameAr.trim() || undefined,
        chefUserId: secChefId ? Number(secChefId) : null,
      });
      setSecName('');
      setSecNameAr('');
      setSecChefId('');
      await loadAll();
      setBanner('Section créée.');
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Erreur création section.'
      );
    } finally {
      setBusy(false);
    }
  };

  const openSectionEdit = (s: SectionRecord) => {
    setEditingSection(s);
    setEditSecName(s.name);
    setEditSecNameAr(s.nameAr || '');
    setEditSecChefId(s.chefUserId ? String(s.chefUserId) : '');
  };

  const handleSaveSectionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSection) return;
    setBusy(true);
    try {
      await api.patchSection(editingSection.id, {
        name: editSecName.trim(),
        nameAr: editSecNameAr.trim() || null,
        chefUserId: editSecChefId ? Number(editSecChefId) : null,
      });
      setEditingSection(null);
      await loadAll();
      setBanner('Section mise à jour.');
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Erreur modification section.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSection = async (s: SectionRecord) => {
    if (
      !window.confirm(
        `Supprimer la section "${s.name}" ? Les utilisateurs rattachés seront simplement détachés de cette section.`
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await api.deleteSection(s.id);
      await loadAll();
      setBanner(`Section "${s.name}" supprimée.`);
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Erreur suppression section.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setBusy(true);
    try {
      const res = await api.updateSettings(settings);
      setSettings(res.settings);
      await refreshMe();
      setBanner(
        'Options & paramètres système enregistrés et appliqués immédiatement à la flotte.'
      );
    } catch (err) {
      setBanner(
        err instanceof ApiError ? err.message : 'Erreur sauvegarde paramètres.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleImportLocalStorage = async () => {
    setBusy(true);
    try {
      const rawAnos = localStorage.getItem('wilaya_alger_anomalies_v4');
      const rawPages = localStorage.getItem('wilaya_alger_social_pages_v1');
      const anomalies = rawAnos ? (JSON.parse(rawAnos) as unknown[]) : [];
      const socialPages = rawPages ? (JSON.parse(rawPages) as unknown[]) : [];
      if (anomalies.length === 0 && socialPages.length === 0) {
        setBanner(
          'Aucune donnée legacy trouvée dans localStorage sur ce navigateur.'
        );
        return;
      }
      const res = await api.importLegacyData(anomalies, socialPages);
      await onRefreshData();
      setBanner(
        `Import terminé : ${res.importedAnomalies} anomalie(s) et ${res.importedPages} page(s) importée(s).`
      );
    } catch (err) {
      setBanner(err instanceof ApiError ? err.message : 'Échec de l’import.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async () => {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/backup', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (!res.ok) {
        throw new Error('Échec du téléchargement de la sauvegarde ZIP.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `wilaya-backup-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBanner('Sauvegarde ZIP téléchargée.');
    } catch (err) {
      setBanner(
        err instanceof Error
          ? err.message
          : 'Erreur lors de la génération de la sauvegarde.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleImportJsonFile = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as
        | unknown[]
        | { anomalies?: unknown[]; socialPages?: unknown[] };
      const anomalies = Array.isArray(parsed)
        ? parsed
        : parsed.anomalies || [];
      const socialPages = Array.isArray(parsed)
        ? []
        : parsed.socialPages || [];
      const res = await api.importLegacyData(anomalies, socialPages);
      await onRefreshData();
      setBanner(
        `Fichier JSON importé : ${res.importedAnomalies} anomalie(s), ${res.importedPages} page(s).`
      );
    } catch {
      setBanner('Fichier JSON invalide.');
    } finally {
      setBusy(false);
    }
  };

  const pendingProposals = proposals.filter((p) => p.status === 'pending');

  const pendingValidations = useMemo(
    () =>
      anomalies.filter(
        (a) => a.status === 'treated' && a.validationStatus === 'en_attente'
      ),
    [anomalies]
  );
  const displayedPendingValidationCount = Math.max(
    pendingValidationCount,
    pendingValidations.length
  );

  const handleQuickValidate = async (id: string) => {
    if (!onValidateAnomaly) return;
    setValidatingId(id);
    try {
      await onValidateAnomaly(id, 'valide');
      await loadAll(leaderboardPeriod);
    } finally {
      setValidatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-surface p-2 shadow-xs">
        {[
          {
            id: 'supervision' as const,
            label: 'Supervision & Classement',
            icon: Activity,
          },
          {
            id: 'scooters' as const,
            label: `Flotte Scooters (${scooters.length})`,
            icon: Radio,
          },
          {
            id: 'broadcasts' as const,
            label: 'Consignes Flotte',
            icon: Megaphone,
          },
          {
            id: 'duplicates' as const,
            label:
              duplicateClusterCount !== null && duplicateClusterCount > 0
                ? `Doublons (${duplicateClusterCount})`
                : 'Doublons',
            icon: GitMerge,
          },
          { id: 'users' as const, label: 'Comptes', icon: Users },
          {
            id: 'assignments' as const,
            label: 'Affectations (14 CA / 57)',
            icon: MapPin,
          },
          { id: 'sections' as const, label: 'Sections', icon: Layers },
          {
            id: 'options' as const,
            label: 'Options & Contrôle',
            icon: SlidersHorizontal,
          },
          {
            id: 'taxonomy' as const,
            label: 'Point de contrôle',
            icon: Database,
          },
          {
            id: 'audit' as const,
            label: 'Audit, Import & Sauvegarde',
            icon: Settings,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-primary text-white shadow-xs'
                  : 'text-muted hover:bg-canvas-soft hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
        {onOpenExpert && (
          <button
            type="button"
            onClick={onOpenExpert}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-emerald/35 bg-emerald/10 px-3.5 py-2 text-xs font-bold text-emerald hover:bg-emerald/15 cursor-pointer whitespace-nowrap"
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Nav Expert</span>
          </button>
        )}
      </div>

      {banner && (
        <div className="flex items-center justify-between rounded-xl border border-emerald/25 bg-emerald/10 px-4 py-3 text-xs font-medium text-emerald">
          <span>{banner}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-emerald hover:opacity-75 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {oneTimeSecret && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-amber-950">
                Mot de passe temporaire généré (affichage unique)
              </h4>
              <p className="mt-1 text-xs text-amber-900">
                Identifiant :{' '}
                <code className="rounded bg-white px-1.5 py-0.5 font-bold">
                  {oneTimeSecret.username}
                </code>{' '}
                · Mot de passe :{' '}
                <code className="rounded bg-white px-2 py-0.5 font-bold text-rose-700">
                  {oneTimeSecret.password}
                </code>
              </p>
              <p className="mt-1 text-[11px] text-amber-800">
                Transmettez-le immédiatement : il ne sera plus jamais affiché, et
                l’utilisateur devra le changer à sa première connexion.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOneTimeSecret(null)}
              className="rounded-lg bg-amber-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
            >
              J&apos;ai noté
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: SUPERVISION */}
      {subTab === 'supervision' && (
        <div className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setSubTab('assignments')}
              className="group rounded-2xl border border-line bg-surface p-4 text-start transition hover:border-primary/45 hover:shadow-2 cursor-pointer"
            >
              <div className="text-xs font-semibold text-muted">
                Couverture 57 communes
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-ink">
                {coverage
                  ? `${coverage.coveredCommunes} / ${coverage.totalCommunes}`
                  : '—'}
              </div>
              <div
                className={`mt-1 text-xs font-semibold ${
                  coverage && coverage.uncoveredCount > 0
                    ? 'text-ruby'
                    : 'text-emerald'
                }`}
              >
                {coverage && coverage.uncoveredCount > 0
                  ? `${coverage.uncoveredCount} commune(s) non couverte(s)`
                  : 'Couverture intégrale · Gérer →'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                if (
                  (displayedPendingValidationCount > 0 ||
                    settings?.validationRequired) &&
                  onInspectPendingValidations
                ) {
                  onInspectPendingValidations();
                } else if (
                  settings?.validationRequired &&
                  onInspectRegistryStatus
                ) {
                  onInspectRegistryStatus('treated');
                } else {
                  setSubTab('options');
                }
              }}
              className="group rounded-2xl border border-line bg-surface p-4 text-start transition hover:border-primary/45 hover:shadow-2 cursor-pointer"
            >
              <div className="text-xs font-semibold text-muted">
                {settings?.validationRequired
                  ? 'En attente de validation'
                  : 'Validation des traitements'}
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-amber">
                {displayedPendingValidationCount}
              </div>
              <div className="mt-1 text-xs text-muted group-hover:text-primary">
                {displayedPendingValidationCount > 0
                  ? `${displayedPendingValidationCount} dossier(s) à valider →`
                  : settings?.validationRequired
                    ? 'Aucun dossier en attente →'
                    : 'Validation directe · Configurer →'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                if (onInspectRegistryStatus) {
                  onInspectRegistryStatus('untreated');
                } else {
                  setSubTab('options');
                }
              }}
              className="group rounded-2xl border border-line bg-surface p-4 text-start transition hover:border-primary/45 hover:shadow-2 cursor-pointer"
            >
              <div className="text-xs font-semibold text-muted">
                Anomalies hors délai
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-ruby">
                {overdueCount}
              </div>
              <div className="mt-1 text-xs text-muted group-hover:text-primary">
                {overdueCount > 0
                  ? 'Voir les dossiers ouverts →'
                  : 'Aucun dépassement SLA'}
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                if (pendingProposals.length > 0) {
                  proposalsSectionRef.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center',
                  });
                } else {
                  setSubTab('assignments');
                }
              }}
              className="group rounded-2xl border border-line bg-surface p-4 text-start transition hover:border-primary/45 hover:shadow-2 cursor-pointer"
            >
              <div className="text-xs font-semibold text-muted">
                Propositions d&apos;affectation
              </div>
              <div className="mt-1 text-2xl font-bold tabular-nums text-ink">
                {pendingProposals.length}
              </div>
              <div className="mt-1 text-xs text-muted group-hover:text-primary">
                {pendingProposals.length > 0
                  ? 'En attente d’approbation →'
                  : 'Ouvrir les affectations →'}
              </div>
            </button>
          </div>

          {pendingProposals.length > 0 && (
            <section
              ref={proposalsSectionRef}
              className="rounded-2xl border border-amber/35 bg-surface p-5 shadow-xs"
            >
              <h3 className="mb-3 text-sm font-bold text-ink">
                Propositions de changement d&apos;affectation (Chefs de Section)
              </h3>
              <div className="space-y-2">
                {pendingProposals.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas-soft p-3 text-xs"
                  >
                    <div>
                      <span className="font-bold text-ink">
                        {p.userName || `Scooter #${p.userId}`}
                      </span>{' '}
                      →{' '}
                      <span className="font-semibold text-emerald">
                        {p.communes
                          .map((c) => `${c.commune} (${c.circonscriptionId})`)
                          .join(', ')}
                      </span>
                      <div className="text-[11px] text-muted">
                        Proposé par {p.proposedByName} · Motif : {p.reason}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecideProposal(p.id, 'approved')}
                        className="rounded-lg bg-emerald px-3 py-1.5 font-semibold text-white hover:brightness-110 cursor-pointer"
                      >
                        Approuver
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDecideProposal(p.id, 'rejected')}
                        className="rounded-lg border border-ruby/35 bg-surface px-3 py-1.5 font-semibold text-ruby hover:bg-ruby/10 cursor-pointer"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {pendingValidations.length > 0 && (
            <section className="rounded-2xl border border-amber/35 bg-surface p-5 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-amber-600" />
                  <h3 className="text-sm font-bold text-ink">
                    File de validation rapide ({pendingValidations.length})
                  </h3>
                </div>
                {onInspectPendingValidations && (
                  <button
                    type="button"
                    onClick={onInspectPendingValidations}
                    className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    Voir tout dans le registre →
                  </button>
                )}
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {pendingValidations.slice(0, 6).map((item) => {
                  const thumb = item.photoAfter || item.photoBefore;
                  const isItemBusy = validatingId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between gap-2.5 rounded-xl border border-line bg-canvas-soft p-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5">
                        {thumb && (
                          <img
                            src={thumb}
                            alt={item.reference}
                            className="h-12 w-12 shrink-0 rounded-lg border border-line object-cover"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-primary">
                              {item.reference}
                            </span>
                            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                              À valider
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-bold text-ink">
                            {item.commune}
                          </div>
                          <div className="truncate text-[11px] text-muted">
                            {item.location}
                          </div>
                          {item.treatedByName && (
                            <div className="mt-0.5 truncate text-[10.5px] text-emerald-700 font-medium">
                              Traité par {item.treatedByName}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 pt-1 border-t border-line/70">
                        {onValidateAnomaly && (
                          <button
                            type="button"
                            disabled={isItemBusy || busy}
                            onClick={() => void handleQuickValidate(item.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>{isItemBusy ? 'Validation…' : 'Valider'}</span>
                          </button>
                        )}
                        {onOpenAnomalyDetails && (
                          <button
                            type="button"
                            onClick={() => onOpenAnomalyDetails(item)}
                            className="inline-flex items-center justify-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-canvas cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>Inspecter</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <ScooterLeaderboardPanel
            leaderboard={leaderboard}
            selectedWeek={selectedWeek}
            period={leaderboardPeriod}
            onPeriodChange={setLeaderboardPeriod}
            sections={sections}
            telemetry={telemetry}
            loading={busy}
            onOpenAssignmentsForUser={(uid) => {
              selectUserForEdit(uid);
              setSubTab('assignments');
            }}
            onOpenFleetTab={() => setSubTab('scooters')}
            onOpenExpertMap={onOpenExpert}
          />
        </div>
      )}

      {/* TAB 1B: FLOTTE SCOOTERS */}
      {subTab === 'scooters' && (
        <AdminScooterFleetPanel
          users={users}
          sections={sections}
          leaderboard={leaderboard}
          telemetry={telemetry}
          settings={settings}
          busy={busy}
          onRefreshAll={async () => {
            await Promise.all([loadAll(), onRefreshData()]);
          }}
          onOpenAssignmentsForUser={(userId) => {
            selectUserForEdit(userId);
            setSubTab('assignments');
          }}
          onResetPassword={handleResetPwd}
          onToggleUserActive={handleToggleUserActive}
          onRevokeSessions={handleRevokeSessions}
          onPingFleet={handlePingFleet}
          onNotify={(msg) => setBanner(msg)}
        />
      )}

      {/* TAB 2: USERS */}
      {subTab === 'users' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <Plus className="h-4 w-4 text-emerald-700" />
              <span>Créer un compte</span>
            </h3>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Identifiant (ex: scooter.bab)"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Nom complet"
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as UserRole)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              >
                <option value="scooter">Inspecteur Scooter</option>
                <option value="chef_section">Chef de Section</option>
                <option value="admin">Administrateur</option>
              </select>
              <select
                value={newSectionId}
                onChange={(e) => setNewSectionId(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              >
                <option value="">-- Section (optionnel) --</option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Téléphone"
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-10 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Créer avec mot de passe temporaire
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">
                Comptes utilisateurs ({users.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Rechercher…"
                    className="min-h-9 rounded-lg border border-slate-300 pl-8 pr-2.5 text-xs"
                  />
                </div>
                <select
                  value={userRoleFilter}
                  onChange={(e) =>
                    setUserRoleFilter(e.target.value as 'all' | UserRole)
                  }
                  className="min-h-9 rounded-lg border border-slate-300 px-2.5 text-xs"
                >
                  <option value="all">Tous rôles</option>
                  <option value="scooter">Scooters</option>
                  <option value="chef_section">Chefs de section</option>
                  <option value="admin">Admins</option>
                </select>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-2">Compte</th>
                    <th className="py-2 pr-2">Rôle & Section</th>
                    <th className="py-2 pr-2">Périmètre</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users
                    .filter((u) => {
                      if (userRoleFilter !== 'all' && u.role !== userRoleFilter)
                        return false;
                      const q = userSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${u.fullName} ${u.username} ${u.phone || ''} ${u.sectionName || ''}`
                        .toLowerCase()
                        .includes(q);
                    })
                    .map((u) => (
                    <tr key={u.id} className={!u.active ? 'opacity-60' : ''}>
                      <td className="py-2.5 pr-2">
                        <div className="font-semibold text-slate-900">
                          {u.fullName}
                          {!u.active && (
                            <span className="ml-1.5 text-[10px] font-bold text-rose-600">
                              (Désactivé)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {u.username} {u.phone ? `· ${u.phone}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 pr-2">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase text-slate-700">
                          {u.role}
                        </span>
                        {u.sectionName && (
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {u.sectionName}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 text-slate-600">
                        {u.role === 'admin'
                          ? '14 CA / 57 communes'
                          : u.role === 'scooter' ||
                              u.role === 'chef_section'
                            ? (() => {
                                const assignments = u.activeAssignments || [];
                                const caCount = new Set(
                                  assignments.map((a) => a.circonscriptionId)
                                ).size;
                                return `${caCount} CA · ${assignments.length} commune(s)${
                                  u.role === 'chef_section' && u.sectionName
                                    ? ` · ${u.sectionName}`
                                    : ''
                                }`;
                              })()
                            : 'Section complète'}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openAccountEditModal(u)}
                            title="Modifier le profil"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleResetPwd(u)}
                            title="Réinitialiser mot de passe"
                            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRevokeSessions(u)}
                            title="Déconnecter les sessions actives"
                            className="rounded-lg border border-slate-200 p-1.5 text-amber-700 hover:bg-amber-50 cursor-pointer"
                          >
                            <LogOut className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleToggleUserActive(u)}
                            title={u.active ? 'Désactiver' : 'Réactiver'}
                            className={`rounded-lg border p-1.5 cursor-pointer ${
                              u.active
                                ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                            }`}
                          >
                            {u.active ? (
                              <UserX className="h-3.5 w-3.5" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busy || u.id === currentUser?.id}
                            onClick={() => void handleDeleteUser(u)}
                            title={
                              u.id === currentUser?.id
                                ? 'Votre propre compte ne peut pas être supprimé'
                                : 'Supprimer définitivement le compte'
                            }
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50 disabled:opacity-40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: ASSIGNMENTS */}
      {subTab === 'assignments' && (
        <div className="space-y-5">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Éditeur d&apos;affectations — Inspecteurs &amp; Chefs de
                  Section (effet immédiat)
                </h3>
                <p className="text-xs text-slate-500">
                  Sélectionnez un inspecteur ou un chef de section, puis cochez
                  ses communes ou circonscriptions entières. Les anciennes
                  affectations sont archivées dans l&apos;historique.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={editUserId}
                  onChange={(e) => selectUserForEdit(Number(e.target.value))}
                  className="min-h-10 rounded-xl border border-slate-300 px-3 text-xs font-semibold"
                >
                  {assignableUsers.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.fullName} ({sc.username}) ·{' '}
                      {sc.role === 'chef_section' ? 'Chef de section' : 'Inspecteur'}
                    </option>
                  ))}
                </select>
                {editUserId && (
                  <button
                    type="button"
                    onClick={() => void handleOpenHistory(Number(editUserId))}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <History className="h-3.5 w-3.5" />
                    <span>Historique</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {CIRCONSCRIPTIONS.map((ca) => {
                const countInCa = ca.communes.filter((com) =>
                  selectedPairs.has(`${ca.id}::${com}`)
                ).length;
                return (
                  <div
                    key={ca.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                  >
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">
                        {ca.label} ({countInCa}/{ca.communes.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleWholeCirc(ca.id, ca.communes)}
                        className="text-[11px] font-semibold text-emerald-700 hover:underline"
                      >
                        {countInCa === ca.communes.length
                          ? 'Tout décocher'
                          : 'Toute la CA'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ca.communes.map((com) => {
                        const checked = selectedPairs.has(`${ca.id}::${com}`);
                        return (
                          <label
                            key={com}
                            className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                              checked
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleCommunePair(ca.id, com)}
                              className="h-3 w-3 accent-emerald-700"
                            />
                            <span>{com}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
              <input
                type="text"
                placeholder="Motif du changement d'affectation (obligatoire)…"
                value={assignReason}
                onChange={(e) => setAssignReason(e.target.value)}
                className="flex-1 min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveAssignments()}
                className="min-h-10 rounded-xl bg-emerald-700 px-5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                Enregistrer ({selectedPairs.size} commune(s))
              </button>
            </div>
          </section>

          {/* Bulk Transfer */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <ArrowRightLeft className="h-4 w-4 text-emerald-700" />
              <span>Transfert complet de portefeuille entre deux scooters</span>
            </h3>
            <form
              onSubmit={handleTransfer}
              className="grid gap-2.5 sm:grid-cols-4"
            >
              <select
                value={transferFromId}
                onChange={(e) =>
                  setTransferFromId(
                    e.target.value ? Number(e.target.value) : ''
                  )
                }
                className="min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              >
                <option value="">Depuis le scooter…</option>
                {scooters.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.fullName}
                  </option>
                ))}
              </select>
              <select
                value={transferToId}
                onChange={(e) =>
                  setTransferToId(e.target.value ? Number(e.target.value) : '')
                }
                className="min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              >
                <option value="">Vers le scooter…</option>
                {scooters.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.fullName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="Motif (congé, panne, renfort)…"
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                className="min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-10 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800"
              >
                Transférer
              </button>
            </form>
          </section>

          {/* Inverse Coverage Matrix */}
          {coverage && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Matrice de couverture territoriale (57 communes)
                </h3>
                {coverage.uncoveredCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {coverage.uncoveredCount} sans scooter actif
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    57/57 communes couvertes
                  </span>
                )}
              </div>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-white border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Circonscription</th>
                      <th className="py-2 pr-3">Commune</th>
                      <th className="py-2">Scooters affectés</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {coverage.coverage.map((row) => (
                      <tr
                        key={`${row.circonscriptionId}-${row.commune}`}
                        className={
                          row.assignedScooters.length === 0 ? 'bg-rose-50/70' : ''
                        }
                      >
                        <td className="py-2 pr-3 text-slate-600">
                          {row.circonscriptionName}
                        </td>
                        <td className="py-2 pr-3 font-semibold text-slate-900">
                          {row.commune}
                        </td>
                        <td className="py-2">
                          {row.assignedScooters.length === 0 ? (
                            <span className="font-bold text-rose-700">
                              Aucun scooter actif
                            </span>
                          ) : (
                            row.assignedScooters
                              .map((s) => `${s.fullName} (${s.username})`)
                              .join(', ')
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </div>
      )}

      {/* TAB 4: SECTIONS */}
      {subTab === 'sections' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Nouvelle Section
            </h3>
            <form onSubmit={handleCreateSection} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Nom de section (FR)"
                value={secName}
                onChange={(e) => setSecName(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <input
                type="text"
                placeholder="Nom arabe (optionnel)"
                value={secNameAr}
                onChange={(e) => setSecNameAr(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <select
                value={secChefId}
                onChange={(e) => setSecChefId(e.target.value)}
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              >
                <option value="">-- Chef de section --</option>
                {chefs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.username})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-10 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800"
              >
                Créer la section
              </button>
            </form>
          </section>

          <section className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h3 className="mb-3 text-sm font-bold text-slate-900">
              Sections opérationnelles ({sections.length})
            </h3>
            <div className="space-y-2.5">
              {sections.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900">{s.name}</div>
                    {s.nameAr && (
                      <div className="text-[11px] text-slate-500">
                        {s.nameAr}
                      </div>
                    )}
                    <div className="mt-1 text-slate-600">
                      Chef :{' '}
                      <span className="font-semibold">
                        {s.chefName || 'Non assigné'}
                      </span>{' '}
                      · {s.scooterCount ?? 0} scooter(s)
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openSectionEdit(s)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Éditer</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteSection(s)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 4B: OPTIONS & CONTROLE */}
      {subTab === 'options' && settings && (
        <AdminOptionsPanel
          settings={settings}
          busy={busy}
          onChange={setSettings}
          onSave={handleSaveSettings}
        />
      )}

      {/* TAB 5: AUDIT, BACKUP & IMPORT */}
      {subTab === 'audit' && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Quick link to full Options & Contrôle center */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col justify-between gap-4">
              <div>
                <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900">
                  <SlidersHorizontal className="h-4 w-4 text-emerald-700" />
                  <span>Options &amp; Contrôle Flotte Scooters</span>
                </h3>
                <p className="text-xs leading-relaxed text-slate-600">
                  Gérez les permissions des inspecteurs (création, capture
                  d&apos;interceptions, modification carte/adresse, mode hors
                  ligne), les preuves photo/GPS obligatoires, la télémétrie en
                  direct, les seuils batterie/vitesse et les délais SLA.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSubTab('options')}
                className="inline-flex min-h-10 w-fit items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Ouvrir Options &amp; Contrôle</span>
              </button>
            </section>

            {/* Backup & Legacy Import */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Database className="h-4 w-4 text-emerald-700" />
                  <span>Sauvegarde & Migration de données</span>
                </h3>
                <p className="text-xs text-slate-500">
                  Téléchargez une archive ZIP complète (base SQLite + photos
                  stockées) ou importez d&apos;anciennes données localStorage/JSON.
                </p>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDownloadBackup()}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Archive className="h-4 w-4" />
                <span>Télécharger Sauvegarde ZIP (SQLite + Photos)</span>
              </button>

              <div className="border-t border-slate-100 pt-3 space-y-2">
                <div className="text-xs font-semibold text-slate-700">
                  Importer l&apos;existant (migration depuis v1 localStorage)
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleImportLocalStorage()}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Importer depuis ce navigateur</span>
                  </button>

                  <label className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    <span>Importer un fichier JSON</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleImportJsonFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
            </section>
          </div>

          {/* Audit Log */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ClipboardList className="h-4 w-4 text-emerald-700" />
                <span>Journal d&apos;audit système ({auditLogs.length})</span>
              </h3>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Filtrer par action…"
                  value={auditFilter}
                  onChange={(e) => setAuditFilter(e.target.value)}
                  className="min-h-9 rounded-lg border border-slate-300 px-2.5 text-xs"
                />
                <a
                  href="/api/audit?format=csv"
                  className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export CSV</span>
                </a>
              </div>
            </div>
            <div className="max-h-96 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-white border-b border-slate-200 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Horodatage</th>
                    <th className="py-2 pr-3">Acteur</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Entité</th>
                    <th className="py-2">Détails</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {auditLogs
                    .filter((l) =>
                      auditFilter.trim()
                        ? l.action
                            .toLowerCase()
                            .includes(auditFilter.trim().toLowerCase())
                        : true
                    )
                    .map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 tabular-nums text-slate-500">
                          {log.createdAt}
                        </td>
                        <td className="py-2 pr-3 font-semibold text-slate-800">
                          {log.fullName || log.username || 'Système'}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-emerald-800">
                          {log.action}
                        </td>
                        <td className="py-2 pr-3 text-slate-600">
                          {log.entity}
                          {log.entityId ? `#${log.entityId}` : ''}
                        </td>
                        <td className="py-2 text-[11px] text-slate-500 max-w-xs truncate">
                          {log.details && Object.keys(log.details).length > 0
                            ? JSON.stringify(log.details)
                            : '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* TAB 6: TAXONOMY CONTROL PANEL */}
      {subTab === 'taxonomy' && <TaxonomyControlPanel />}

      {/* TAB 7: FLEET BROADCASTS */}
      {subTab === 'broadcasts' && <AdminBroadcastsPanel sections={sections} />}

      {/* TAB 8: DUPLICATES DETECTION & MERGE */}
      {subTab === 'duplicates' && (
        <AdminDuplicatesPanel
          onMerged={onRefreshData}
          onOpenAnomalyDetails={onOpenAnomalyDetails}
          onClusterCountChange={setDuplicateClusterCount}
        />
      )}

      {/* Assignment History Modal */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Historique des affectations
              </h3>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-2">CA / Commune</th>
                  <th className="py-2 pr-2">Début</th>
                  <th className="py-2 pr-2">Fin</th>
                  <th className="py-2">Motif</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {historyRows.map((h) => (
                  <tr key={h.id}>
                    <td className="py-2 pr-2 font-semibold text-slate-900">
                      {h.commune} ({h.circonscriptionId})
                    </td>
                    <td className="py-2 pr-2 tabular-nums text-slate-600">
                      {h.activeFrom}
                    </td>
                    <td className="py-2 pr-2 tabular-nums">
                      {h.activeTo ? (
                        <span className="text-slate-500">{h.activeTo}</span>
                      ) : (
                        <span className="font-bold text-emerald-700">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-slate-600">{h.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Account Edit Modal */}
      {editingAccount && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditingAccount(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Modifier le compte
                </h3>
                <p className="text-[11px] text-slate-500">
                  @{editingAccount.username}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAccount(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveAccountEdit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Nom complet
                </label>
                <input
                  type="text"
                  required
                  value={accFullName}
                  onChange={(e) => setAccFullName(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Téléphone
                </label>
                <input
                  type="text"
                  value={accPhone}
                  onChange={(e) => setAccPhone(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Rôle
                  </label>
                  <select
                    value={accRole}
                    onChange={(e) => setAccRole(e.target.value as UserRole)}
                    className="w-full min-h-10 rounded-xl border border-slate-300 px-3"
                  >
                    <option value="scooter">Inspecteur Scooter</option>
                    <option value="chef_section">Chef de Section</option>
                    <option value="admin">Administrateur</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    Section
                  </label>
                  <select
                    value={accSectionId}
                    onChange={(e) => setAccSectionId(e.target.value)}
                    className="w-full min-h-10 rounded-xl border border-slate-300 px-3"
                  >
                    <option value="">Aucune</option>
                    {sections.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 p-2.5">
                <input
                  type="checkbox"
                  checked={accActive}
                  onChange={(e) => setAccActive(e.target.checked)}
                  className="h-4 w-4 accent-emerald-700"
                />
                <span className="font-semibold text-slate-800">
                  Compte actif
                </span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAccount(null)}
                  className="min-h-10 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-emerald-700 px-4 font-bold text-white hover:bg-emerald-800"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Section Edit Modal */}
      {editingSection && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setEditingSection(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                Modifier la section
              </h3>
              <button
                type="button"
                onClick={() => setEditingSection(null)}
                className="rounded-lg p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveSectionEdit} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Nom (FR)
                </label>
                <input
                  type="text"
                  required
                  value={editSecName}
                  onChange={(e) => setEditSecName(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Nom arabe
                </label>
                <input
                  type="text"
                  value={editSecNameAr}
                  onChange={(e) => setEditSecNameAr(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Chef de section
                </label>
                <select
                  value={editSecChefId}
                  onChange={(e) => setEditSecChefId(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3"
                >
                  <option value="">-- Aucun --</option>
                  {chefs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName} ({c.username})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSection(null)}
                  className="min-h-10 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-10 rounded-xl bg-emerald-700 px-4 font-bold text-white hover:bg-emerald-800"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
