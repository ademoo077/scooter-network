import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Megaphone,
  PauseCircle,
  PlayCircle,
  Send,
  Trash2,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import {
  CirconscriptionId,
  FleetBroadcastPriority,
  FleetBroadcastRecord,
  FleetBroadcastTargetType,
  SectionRecord,
} from '../types/anomaly';
import { api, ApiError } from '../utils/api';

interface AdminBroadcastsPanelProps {
  sections: SectionRecord[];
}

const PRESET_TEMPLATES: Array<{
  label: string;
  title: string;
  message: string;
  priority: FleetBroadcastPriority;
}> = [
  {
    label: 'Opération spéciale',
    title: 'Opération spéciale terrain',
    message:
      'Mobilisation générale ce jour : priorisez le nettoyage et la remontée des points noirs sur les axes principaux avec photo AVANT/APRÈS et GPS.',
    priority: 'urgent',
  },
  {
    label: 'Zone prioritaire',
    title: 'Zone prioritaire du jour',
    message:
      'Merci de concentrer les tournées matinales sur les signalements ouverts et les interceptions réseaux sociaux de votre secteur.',
    priority: 'normal',
  },
  {
    label: 'Consigne qualité',
    title: 'Rappel qualité des preuves',
    message:
      'Veillez à bien activer la géolocalisation et à cadrer clairement les photos AVANT et APRÈS intervention.',
    priority: 'info',
  },
];

export const AdminBroadcastsPanel: React.FC<AdminBroadcastsPanelProps> = ({
  sections,
}) => {
  const [broadcasts, setBroadcasts] = useState<FleetBroadcastRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [priority, setPriority] = useState<FleetBroadcastPriority>('urgent');
  const [targetType, setTargetType] =
    useState<FleetBroadcastTargetType>('all');
  const [targetSectionId, setTargetSectionId] = useState<string>('');
  const [targetCirconscription, setTargetCirconscription] = useState<string>(
    CIRCONSCRIPTIONS[0]?.id ?? ''
  );
  const [expiresInHours, setExpiresInHours] = useState<string>('24');

  const loadBroadcasts = async () => {
    setLoading(true);
    try {
      const res = await api.listAdminBroadcasts();
      setBroadcasts(res.broadcasts);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'Impossible de charger les consignes flotte.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadBroadcasts();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setBusy(true);
    try {
      const res = await api.createBroadcast({
        title: title.trim(),
        message: message.trim(),
        priority,
        targetType,
        targetSectionId:
          targetType === 'section' && targetSectionId
            ? Number(targetSectionId)
            : null,
        targetCirconscription:
          targetType === 'circonscription' && targetCirconscription
            ? (targetCirconscription as CirconscriptionId)
            : null,
        expiresInHours: expiresInHours ? Number(expiresInHours) : null,
      });
      setBroadcasts((prev) => [res.broadcast, ...prev]);
      setTitle('');
      setMessage('');
      setFeedback({
        type: 'ok',
        text: 'Consigne diffusée en temps réel vers la flotte ciblée.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'Erreur lors de la diffusion.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (item: FleetBroadcastRecord) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.toggleBroadcast(item.id, !item.active);
      setBroadcasts((prev) =>
        prev.map((b) => (b.id === item.id ? res.broadcast : b))
      );
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof ApiError ? err.message : 'Action impossible.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (item: FleetBroadcastRecord) => {
    setBusy(true);
    setFeedback(null);
    try {
      await api.deleteBroadcast(item.id);
      setBroadcasts((prev) => prev.filter((b) => b.id !== item.id));
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof ApiError ? err.message : 'Suppression impossible.',
      });
    } finally {
      setBusy(false);
    }
  };

  const formatTargetLabel = (b: FleetBroadcastRecord): string => {
    if (b.targetType === 'all') return 'Toute la flotte';
    if (b.targetType === 'section') {
      return `Section · ${b.targetSectionName || `#${b.targetSectionId}`}`;
    }
    const circ = CIRCONSCRIPTIONS.find(
      (c) => c.id === b.targetCirconscription
    );
    return `CA · ${circ ? circ.label : b.targetCirconscription || '—'}`;
  };

  const activeCount = broadcasts.filter((b) => {
    if (!b.active) return false;
    if (b.expiresAt && Date.parse(b.expiresAt) <= Date.now()) return false;
    return true;
  }).length;

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="underline cursor-pointer"
          >
            Fermer
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Composer */}
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-xs lg:col-span-5">
          <div className="mb-4 flex items-start justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Megaphone className="h-4 w-4 text-emerald-700" />
                <span>Diffuser une consigne ciblée</span>
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Affichée en bannière prioritaire en haut de l&apos;application mobile scooter.
              </p>
            </div>
          </div>

          {/* Quick templates */}
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-500 mr-1">
              Modèles :
            </span>
            {PRESET_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => {
                  setTitle(tpl.title);
                  setMessage(tpl.message);
                  setPriority(tpl.priority);
                }}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {tpl.label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Titre de la consigne
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. Opération spéciale Bab El Oued"
                className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Message envoyé aux scooters
              </label>
              <textarea
                required
                minLength={5}
                maxLength={800}
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Détaillez l'axe, la zone prioritaire ou la procédure attendue…"
                className="w-full rounded-xl border border-slate-300 p-3 text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Niveau de priorité
                </label>
                <select
                  value={priority}
                  onChange={(e) =>
                    setPriority(e.target.value as FleetBroadcastPriority)
                  }
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-slate-900"
                >
                  <option value="urgent">Urgente (Bannière rouge/alerte)</option>
                  <option value="normal">Prioritaire (Bannière ambre)</option>
                  <option value="info">Information (Bannière bleue)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Durée d&apos;affichage
                </label>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-slate-900"
                >
                  <option value="6">6 heures</option>
                  <option value="12">12 heures</option>
                  <option value="24">24 heures (journée)</option>
                  <option value="48">48 heures</option>
                  <option value="168">7 jours</option>
                  <option value="">Permanente (jusqu&apos;à arrêt)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                Destinataires ciblés
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Toute la flotte' },
                    { id: 'section', label: 'Par section' },
                    { id: 'circonscription', label: 'Par CA' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setTargetType(opt.id)}
                    className={`min-h-10 rounded-xl border px-2.5 text-xs font-semibold transition cursor-pointer ${
                      targetType === opt.id
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-line bg-canvas-soft text-ink hover:bg-surface'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {targetType === 'section' && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Section cible
                </label>
                <select
                  required
                  value={targetSectionId}
                  onChange={(e) => setTargetSectionId(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-slate-900"
                >
                  <option value="">-- Choisir une section --</option>
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetType === 'circonscription' && (
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  Circonscription cible
                </label>
                <select
                  required
                  value={targetCirconscription}
                  onChange={(e) => setTargetCirconscription(e.target.value)}
                  className="w-full min-h-10 rounded-xl border border-slate-300 px-3 text-slate-900"
                >
                  {CIRCONSCRIPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-2 inline-flex w-full min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-4 w-4" />
              <span>Diffuser immédiatement</span>
            </button>
          </form>
        </section>

        {/* Active & History Broadcasts */}
        <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-xs lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-ink">
                Consignes envoyées ({broadcasts.length})
              </h3>
              <p className="text-xs text-muted">
                {activeCount} consigne(s) actuellement active(s) sur les appareils terrain
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadBroadcasts()}
              disabled={loading}
              className="min-h-9 rounded-xl border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
            >
              Actualiser
            </button>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Chargement des consignes…
            </div>
          ) : broadcasts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-xs text-slate-500">
              Aucune consigne diffusée pour le moment. Utilisez le panneau de gauche pour envoyer un message prioritaire aux scooters.
            </div>
          ) : (
            <div className="space-y-3">
              {broadcasts.map((item) => {
                const isExpired =
                  Boolean(item.expiresAt) &&
                  Date.parse(item.expiresAt!) <= Date.now();
                const isLive = item.active && !isExpired;
                return (
                  <article
                    key={item.id}
                    className={`rounded-xl border p-3.5 transition ${
                      isLive
                        ? 'border-slate-200 bg-white'
                        : 'border-slate-200 bg-slate-50 opacity-75'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                              item.priority === 'urgent'
                                ? 'bg-rose-100 text-rose-800'
                                : item.priority === 'normal'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-sky-100 text-sky-800'
                            }`}
                          >
                            {item.priority === 'urgent' ? (
                              <AlertTriangle className="h-3 w-3" />
                            ) : item.priority === 'info' ? (
                              <Info className="h-3 w-3" />
                            ) : (
                              <Megaphone className="h-3 w-3" />
                            )}
                            <span>
                              {item.priority === 'urgent'
                                ? 'Urgente'
                                : item.priority === 'normal'
                                  ? 'Prioritaire'
                                  : 'Info'}
                            </span>
                          </span>
                          <span className="text-slate-600">
                            {formatTargetLabel(item)}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span
                            className={
                              isLive ? 'text-emerald-700' : 'text-slate-500'
                            }
                          >
                            {isExpired
                              ? 'Expirée'
                              : item.active
                                ? 'Active'
                                : 'En pause'}
                          </span>
                        </div>
                        <h4 className="mt-1.5 text-sm font-bold text-slate-900">
                          {item.title}
                        </h4>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {item.message}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                          <span>
                            Par {item.createdByName || 'Admin'} ·{' '}
                            {new Date(item.createdAt).toLocaleString('fr-FR', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </span>
                          {item.expiresAt && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              Expire le{' '}
                              {new Date(item.expiresAt).toLocaleString('fr-FR', {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex w-full sm:w-auto items-center justify-end gap-1.5 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-line/60">
                        {!isExpired && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggle(item)}
                            title={
                              item.active
                                ? 'Mettre en pause'
                                : 'Réactiver la consigne'
                            }
                            className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-[11px] font-semibold text-ink hover:bg-surface cursor-pointer"
                          >
                            {item.active ? (
                              <>
                                <PauseCircle className="h-3.5 w-3.5" />
                                <span>Pause</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="h-3.5 w-3.5 text-emerald-700" />
                                <span>Activer</span>
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(item)}
                          title="Supprimer cette consigne"
                          className="inline-flex min-h-9 items-center justify-center rounded-lg border border-rose-200 px-2.5 text-rose-700 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
