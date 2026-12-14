import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  Send,
  AlertCircle,
  ArrowRightLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Map as MapIcon,
  MapPin,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n';
import {
  AnomalyRecord,
  AssignmentProposalRecord,
  CirconscriptionId,
  UserRecord,
} from '../types/anomaly';
import { api, ApiError, ScooterLeaderboardItem } from '../utils/api';
import { buildMapPinUrl } from '../utils/platform';
import { getCurrentWeekId } from '../utils/weekCalendar';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { FieldTreatmentModal } from './FieldTreatmentModal';
import { ScooterLeaderboardPanel } from './ScooterLeaderboardPanel';
import { AuthImg } from './ui';

interface ChefSectionViewProps {
  anomalies: AnomalyRecord[];
  onRefresh: () => Promise<void>;
  focusRequest?: {
    anomalyId?: string;
    queueFilter?: 'en_attente' | 'rejete' | 'valide';
    seq: number;
  } | null;
}

export const ChefSectionView: React.FC<ChefSectionViewProps> = ({
  anomalies,
  onRefresh,
  focusRequest = null,
}) => {
  const { user, scope } = useAuth();
  const { t, formatStatus } = useI18n();

  const [scooters, setScooters] = useState<UserRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<ScooterLeaderboardItem[]>([]);
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<'week' | 'all'>('all');
  const [proposals, setProposals] = useState<AssignmentProposalRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [queueFilter, setQueueFilter] = useState<'en_attente' | 'rejete' | 'valide'>(
    'en_attente'
  );
  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.queueFilter) {
      setQueueFilter(focusRequest.queueFilter);
    }
    if (focusRequest.anomalyId) {
      setSelectedId(focusRequest.anomalyId);
    }
  }, [focusRequest]);
  const [expertTreatmentId, setExpertTreatmentId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [reassignUserId, setReassignUserId] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const currentWeek = useMemo(() => getCurrentWeekId(), []);

  // Proposal form
  const [propTargetId, setPropTargetId] = useState<number | ''>('');
  const [propCirc, setPropCirc] = useState<CirconscriptionId>('sidi_mhamed');
  const [propCommune, setPropCommune] = useState<string>('Alger-Centre');
  const [propReason, setPropReason] = useState('');

  const loadSectionData = async (period = leaderboardPeriod) => {
    try {
      const [uRes, pRes, stRes] = await Promise.all([
        api.listUsers(),
        api.listProposals(),
        api.getStatsSummary(currentWeek, period),
      ]);
      const sc = uRes.users.filter((u) => u.role === 'scooter');
      setScooters(sc);
      setLeaderboard(stRes.scooterLeaderboard);
      if (sc.length > 0 && propTargetId === '') {
        setPropTargetId(sc[0].id);
      }
      setProposals(pRes.proposals);
    } catch {
      // ignore non-critical load error
    }
  };

  useEffect(() => {
    void loadSectionData(leaderboardPeriod);
  }, [leaderboardPeriod]);

  const pendingValidations = useMemo(
    () =>
      anomalies.filter(
        (a) => a.status === 'treated' && a.validationStatus === 'en_attente'
      ),
    [anomalies]
  );

  const rejectedAnomalies = useMemo(
    () => anomalies.filter((a) => a.validationStatus === 'rejete'),
    [anomalies]
  );

  const validatedAnomalies = useMemo(
    () => anomalies.filter((a) => a.validationStatus === 'valide'),
    [anomalies]
  );

  const queueItems = useMemo(() => {
    if (queueFilter === 'rejete') return rejectedAnomalies;
    if (queueFilter === 'valide') return validatedAnomalies;
    return pendingValidations;
  }, [queueFilter, pendingValidations, rejectedAnomalies, validatedAnomalies]);

  const selectedAnomaly = useMemo(
    () => anomalies.find((a) => a.id === selectedId) || queueItems[0] || null,
    [anomalies, selectedId, queueItems]
  );
  const selectedQueueIndex = selectedAnomaly
    ? queueItems.findIndex((item) => item.id === selectedAnomaly.id)
    : -1;
  const expertTreatmentRecord = useMemo(
    () => anomalies.find((a) => a.id === expertTreatmentId) || null,
    [anomalies, expertTreatmentId]
  );

  const propCommunes = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === propCirc)?.communes || [],
    [propCirc]
  );

  useEffect(() => {
    if (propCommunes.length > 0 && !propCommunes.includes(propCommune)) {
      setPropCommune(propCommunes[0]);
    }
  }, [propCommunes, propCommune]);

  const handleValidate = async (decision: 'valide' | 'rejete') => {
    if (!selectedAnomaly) return;
    setFeedback(null);
    if (decision === 'rejete' && rejectReason.trim().length < 3) {
      setFeedback({
        kind: 'error',
        text: 'Un motif de rejet (min. 3 caractères) est obligatoire.',
      });
      return;
    }

    setBusy(true);
    try {
      await api.validateAnomaly(
        selectedAnomaly.id,
        decision,
        decision === 'rejete' ? rejectReason.trim() : 'Conforme'
      );
      setRejectReason('');
      setSelectedId(null);
      await onRefresh();
      setFeedback({
        kind: 'success',
        text:
          decision === 'valide'
            ? `Anomalie ${selectedAnomaly.reference} validée.`
            : `Anomalie ${selectedAnomaly.reference} renvoyée au scooter.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Erreur de validation.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReassignAnomaly = async () => {
    if (!selectedAnomaly || !reassignUserId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.patchAnomaly(selectedAnomaly.id, {
        assignedTo: Number(reassignUserId),
      });
      await onRefresh();
      setFeedback({
        kind: 'success',
        text: 'Anomalie réaffectée au scooter sélectionné.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Erreur de réaffectation.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!propTargetId || propReason.trim().length < 3) {
      setFeedback({
        kind: 'error',
        text: 'Sélectionnez un scooter et saisissez un motif.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await api.createProposal({
        targetUserId: Number(propTargetId),
        proposedCirconscriptionId: propCirc,
        proposedCommune: propCommune,
        reason: propReason.trim(),
      });
      setPropReason('');
      await loadSectionData();
      setFeedback({
        kind: 'success',
        text: "Proposition d'affectation transmise à l'administrateur.",
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text:
          err instanceof ApiError ? err.message : 'Erreur lors de la proposition.',
      });
    } finally {
      setBusy(false);
    }
  };

  const beforeUrl = selectedAnomaly
    ? selectedAnomaly.photosAvant?.[0]?.url ||
      selectedAnomaly.photoBefore ||
      null
    : null;
  const afterUrl = selectedAnomaly
    ? selectedAnomaly.photosApres?.[0]?.url ||
      selectedAnomaly.photoAfter ||
      null
    : null;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
              Chef de Section · {user?.sectionName || 'Section'}
            </p>
            <h2 className="text-lg font-bold text-slate-900">
              Supervision Section &amp; Équipe Terrain
            </h2>
            <p className="text-xs text-slate-600">
              Périmètre : {scope?.circonscriptions.length || 0} circonscription(s) ·{' '}
              {scope?.communes.length || 0} commune(s) · {scooters.length} scooter(s)
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setQueueFilter('en_attente');
                setSelectedId(null);
              }}
              className={`rounded-xl border px-4 py-2 text-center cursor-pointer transition ${
                queueFilter === 'en_attente'
                  ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-200'
                  : 'border-amber-200 bg-amber-50/60 hover:bg-amber-50'
              }`}
            >
              <div className="text-xl font-bold tabular-nums text-amber-800">
                {pendingValidations.length}
              </div>
              <div className="text-[11px] font-medium text-amber-800">
                À valider
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setQueueFilter('rejete');
                setSelectedId(null);
              }}
              className={`rounded-xl border px-4 py-2 text-center cursor-pointer transition ${
                queueFilter === 'rejete'
                  ? 'border-rose-500 bg-rose-50 ring-2 ring-rose-200'
                  : 'border-rose-200 bg-rose-50/60 hover:bg-rose-50'
              }`}
            >
              <div className="text-xl font-bold tabular-nums text-rose-800">
                {rejectedAnomalies.length}
              </div>
              <div className="text-[11px] font-medium text-rose-800">
                Rejetées
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                setQueueFilter('valide');
                setSelectedId(null);
              }}
              className={`rounded-xl border px-4 py-2 text-center cursor-pointer transition ${
                queueFilter === 'valide'
                  ? 'border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200'
                  : 'border-emerald-200 bg-emerald-50/60 hover:bg-emerald-50'
              }`}
            >
              <div className="text-xl font-bold tabular-nums text-emerald-800">
                {validatedAnomalies.length}
              </div>
              <div className="text-[11px] font-medium text-emerald-800">
                Validées
              </div>
            </button>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-700" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Validation Queue + Slider */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Clock className="h-4 w-4 text-amber-600" />
              <span>
                {queueFilter === 'en_attente'
                  ? `File d'attente de validation (${queueItems.length})`
                  : queueFilter === 'rejete'
                    ? `Dossiers rejetés (${queueItems.length})`
                    : `Dossiers validés (${queueItems.length})`}
              </span>
            </h3>
          </div>

          {queueItems.length === 0 ? (
            <p className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
              {queueFilter === 'en_attente'
                ? 'Aucun dossier en attente de validation.'
                : queueFilter === 'rejete'
                  ? 'Aucun dossier rejeté dans votre section.'
                  : 'Aucun dossier validé pour le moment.'}
            </p>
          ) : (
            <div className="space-y-2 max-h-[480px] overflow-y-auto pr-1">
              {queueItems.map((item) => {
                const active = selectedAnomaly?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/50'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900 tabular-nums">
                        {item.reference}
                      </span>
                      <span className="text-[11px] font-semibold text-amber-700">
                        {item.epic}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-800">
                      {item.commune} · {item.location}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Traité le {item.resolvedAt || item.reportedAt} ·{' '}
                      {item.treatedByName || 'Scooter'}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          {selectedAnomaly ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="text-xs font-bold text-emerald-700 tabular-nums">
                    {selectedAnomaly.reference}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">
                    {selectedAnomaly.commune} — {selectedAnomaly.location}
                  </h3>
                  <p className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span>
                      Statut : {formatStatus(selectedAnomaly.status)} · EPIC{' '}
                      {selectedAnomaly.epic}
                    </span>
                    {selectedAnomaly.coordinates && (
                      <a
                        href={buildMapPinUrl(
                          selectedAnomaly.coordinates.lat,
                          selectedAnomaly.coordinates.lng,
                          selectedAnomaly.reference
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono-tabular font-semibold text-emerald-700 hover:underline"
                      >
                        <MapPin className="h-3 w-3" />
                        {selectedAnomaly.coordinates.lat.toFixed(5)},{' '}
                        {selectedAnomaly.coordinates.lng.toFixed(5)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </p>
                </div>
                {queueItems.length > 1 && selectedQueueIndex >= 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={selectedQueueIndex <= 0}
                      onClick={() =>
                        setSelectedId(queueItems[selectedQueueIndex - 1].id)
                      }
                      aria-label="Dossier précédent"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="text-[11px] font-mono-tabular text-slate-500 px-1">
                      {selectedQueueIndex + 1}/{queueItems.length}
                    </span>
                    <button
                      type="button"
                      disabled={selectedQueueIndex >= queueItems.length - 1}
                      onClick={() =>
                        setSelectedId(queueItems[selectedQueueIndex + 1].id)
                      }
                      aria-label="Dossier suivant"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  selectedAnomaly && setExpertTreatmentId(selectedAnomaly.id)
                }
                className="flex w-full min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-600/10 px-3 text-xs font-bold text-emerald-900 hover:bg-emerald-600/20"
              >
                <MapIcon className="h-4 w-4" />
                Dossier expert : photo APRÈS + localisation sur carte
              </button>

              {beforeUrl && afterUrl ? (
                <BeforeAfterSlider beforeUrl={beforeUrl} afterUrl={afterUrl} />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 p-2">
                    <div className="mb-1 text-[11px] font-semibold text-slate-500">
                      {t('photoBefore')}
                    </div>
                    {beforeUrl ? (
                      <AuthImg
                        src={beforeUrl}
                        alt="Avant"
                        fallbackIconClassName="h-7 w-7 opacity-60"
                        className="h-44 w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-44 items-center justify-center text-xs text-slate-400">
                        Pas de photo avant
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 p-2">
                    <div className="mb-1 text-[11px] font-semibold text-slate-500">
                      {t('photoAfter')}
                    </div>
                    {afterUrl ? (
                      <AuthImg
                        src={afterUrl}
                        alt="Après"
                        fallbackIconClassName="h-7 w-7 opacity-60"
                        className="h-44 w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-44 items-center justify-center text-xs text-slate-400">
                        Pas de photo après
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    'Photo APRÈS floue',
                    'Déchets encore présents',
                    'Hors zone / Repère erroné',
                    'Travaux incomplets',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setRejectReason(chip)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium cursor-pointer transition ${
                        rejectReason === chip
                          ? 'border-rose-400 bg-rose-50 text-rose-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Motif de rejet (obligatoire si rejet)… ex: photo floue / déchets encore présents"
                  className="w-full min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleValidate('valide')}
                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{t('validate')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleValidate('rejete')}
                    className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 text-xs font-bold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" />
                    <span>{t('reject')}</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 border-t border-slate-200 pt-2.5">
                  <select
                    value={reassignUserId}
                    onChange={(e) =>
                      setReassignUserId(
                        e.target.value ? Number(e.target.value) : ''
                      )
                    }
                    className="flex-1 min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                  >
                    <option value="">Réaffecter à un scooter de la section…</option>
                    {scooters.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.fullName} ({sc.username})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={busy || !reassignUserId}
                    onClick={() => void handleReassignAnomaly()}
                    className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    <ArrowRightLeft className="h-3.5 w-3.5" />
                    <span>Réaffecter</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center text-xs text-slate-500">
              Sélectionnez une anomalie pour comparer Avant / Après et valider.
            </div>
          )}
        </section>
      </div>

      {/* Section Ranked Leaderboard */}
      <ScooterLeaderboardPanel
        leaderboard={leaderboard}
        selectedWeek={currentWeek}
        period={leaderboardPeriod}
        onPeriodChange={setLeaderboardPeriod}
        compact
      />

      {/* Section Scooters + Assignment Proposal */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
            <Users className="h-4 w-4 text-emerald" />
            <span>Scooters de la section ({scooters.length})</span>
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-line text-[11px] uppercase text-muted">
                <tr>
                  <th className="py-2 pr-2">Inspecteur</th>
                  <th className="py-2 pr-2">Communes actives</th>
                  <th className="py-2">Statut</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {scooters.map((sc) => (
                  <tr key={sc.id}>
                    <td className="py-2.5 pr-2">
                      <div className="font-semibold text-ink">
                        {sc.fullName}
                      </div>
                      <div className="text-[11px] text-muted">
                        {sc.username}
                      </div>
                    </td>
                    <td className="py-2.5 pr-2 text-ink">
                      {(sc.activeAssignments || [])
                        .map((a) => a.commune)
                        .join(', ') || 'Aucune'}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`text-[11px] font-bold ${
                          sc.active ? 'text-emerald' : 'text-muted'
                        }`}
                      >
                        {sc.active ? 'Actif' : 'Désactivé'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <Send className="h-4 w-4 text-emerald-700" />
            <span>Proposer un changement d&apos;affectation à l&apos;Admin</span>
          </h3>
          <form onSubmit={handleSubmitProposal} className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <select
                value={propTargetId}
                onChange={(e) => setPropTargetId(Number(e.target.value))}
                className="min-h-10 rounded-xl border border-slate-300 px-2.5 text-xs"
              >
                {scooters.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.fullName}
                  </option>
                ))}
              </select>
              <select
                value={propCirc}
                onChange={(e) =>
                  setPropCirc(e.target.value as CirconscriptionId)
                }
                className="min-h-10 rounded-xl border border-slate-300 px-2.5 text-xs"
              >
                {CIRCONSCRIPTIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
              <select
                value={propCommune}
                onChange={(e) => setPropCommune(e.target.value)}
                className="min-h-10 rounded-xl border border-slate-300 px-2.5 text-xs"
              >
                {propCommunes.map((com) => (
                  <option key={com} value={com}>
                    {com}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                required
                placeholder="Motif de la proposition…"
                value={propReason}
                onChange={(e) => setPropReason(e.target.value)}
                className="flex-1 min-h-10 rounded-xl border border-slate-300 px-3 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-10 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Envoyer
              </button>
            </div>
          </form>

          {proposals.length > 0 && (
            <div className="mt-4 space-y-1.5 border-t border-slate-100 pt-3">
              <div className="text-[11px] font-bold uppercase text-slate-500">
                Dernières propositions
              </div>
              {proposals.slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-800">
                      {p.userName || `Scooter #${p.userId}`}
                    </span>{' '}
                    → {p.communes.map((c) => c.commune).join(', ')}
                    <span className="block text-[11px] text-slate-500">
                      {p.reason}
                    </span>
                  </div>
                  <span className="font-semibold uppercase text-[10px] text-slate-700">
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <FieldTreatmentModal
        record={expertTreatmentRecord}
        onClose={() => setExpertTreatmentId(null)}
        onSaved={async () => {
          await onRefresh();
          setFeedback({
            kind: 'success',
            text: 'Dossier expert mis à jour : photo APRÈS, localisation et rue détectée.',
          });
        }}
      />
    </div>
  );
};
