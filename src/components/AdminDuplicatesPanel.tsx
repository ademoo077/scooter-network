import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  GitMerge,
  Link2,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { ANOMALY_TYPES, CIRCONSCRIPTIONS } from '../data/anomaliesData';
import { AnomalyRecord, DuplicateClusterRecord } from '../types/anomaly';
import { api, ApiError } from '../utils/api';
import { isSafeExternalUrl } from '../utils/consentAndAnalytics';
import { AuthImg } from './ui';

interface AdminDuplicatesPanelProps {
  onMerged: () => Promise<void>;
  onOpenAnomalyDetails?: (record: AnomalyRecord) => void;
  onClusterCountChange?: (count: number) => void;
}

export const AdminDuplicatesPanel: React.FC<AdminDuplicatesPanelProps> = ({
  onMerged,
  onOpenAnomalyDetails,
  onClusterCountChange,
}) => {
  const [clusters, setClusters] = useState<DuplicateClusterRecord[]>([]);
  const [scannedCount, setScannedCount] = useState(0);
  const [radiusMeters, setRadiusMeters] = useState(100);
  const [daysWindow, setDaysWindow] = useState(14);
  const [includeTreated, setIncludeTreated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [mergingClusterId, setMergingClusterId] = useState<string | null>(null);
  const [selectedPrimaryByCluster, setSelectedPrimaryByCluster] = useState<
    Record<string, string>
  >({});
  const [excludedByCluster, setExcludedByCluster] = useState<
    Record<string, Set<string>>
  >({});
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  const loadDuplicates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listDuplicateClusters({
        radiusMeters,
        daysWindow,
        includeTreated,
      });
      setClusters(res.clusters);
      setScannedCount(res.scannedCount);
      onClusterCountChange?.(res.clusters.length);
      const defaults: Record<string, string> = {};
      for (const c of res.clusters) {
        defaults[c.clusterId] = c.suggestedPrimaryId;
      }
      setSelectedPrimaryByCluster(defaults);
      setExcludedByCluster({});
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'Erreur lors de la détection des doublons.',
      });
    } finally {
      setLoading(false);
    }
  }, [radiusMeters, daysWindow, includeTreated, onClusterCountChange]);

  useEffect(() => {
    void loadDuplicates();
  }, [loadDuplicates]);

  const toggleIncludeInMerge = (clusterId: string, itemId: string) => {
    setExcludedByCluster((prev) => {
      const next = { ...prev };
      const set = new Set(next[clusterId] ?? []);
      if (set.has(itemId)) set.delete(itemId);
      else set.add(itemId);
      next[clusterId] = set;
      return next;
    });
  };

  const handleMergeCluster = async (cluster: DuplicateClusterRecord) => {
    const primaryId =
      selectedPrimaryByCluster[cluster.clusterId] || cluster.suggestedPrimaryId;
    const excluded = excludedByCluster[cluster.clusterId] ?? new Set<string>();
    const duplicateIds = cluster.items
      .map((i) => i.id)
      .filter((id) => id !== primaryId && !excluded.has(id));

    if (duplicateIds.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Sélectionnez au moins un autre signalement à fusionner dans le principal.',
      });
      return;
    }

    setMergingClusterId(cluster.clusterId);
    setFeedback(null);
    try {
      const res = await api.mergeDuplicateAnomalies(primaryId, duplicateIds);
      setFeedback({
        type: 'ok',
        text: `${res.mergedCount} doublon(s) fusionné(s) dans ${res.anomaly.reference}. Photos, GPS et liens sociaux conservés.`,
      });
      await Promise.all([loadDuplicates(), onMerged()]);
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof ApiError
            ? err.message
            : 'Échec de la fusion des doublons.',
      });
    } finally {
      setMergingClusterId(null);
    }
  };

  return (
    <div className="space-y-4">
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

      {/* Detection criteria bar */}
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
              <GitMerge className="h-4 w-4 text-emerald" />
              <span>
                Détection et fusion des doublons ({clusters.length} groupe
                {clusters.length > 1 ? 's' : ''})
              </span>
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Analyse de {scannedCount} signalement(s) · Même commune, même typologie, proximité GPS et fenêtre temporelle.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs w-full lg:w-auto">
            <label className="flex flex-1 sm:flex-initial items-center justify-between gap-1.5 rounded-xl border border-line bg-canvas-soft px-2.5 py-1.5 font-semibold text-ink">
              <span>Rayon GPS</span>
              <select
                value={radiusMeters}
                onChange={(e) => setRadiusMeters(Number(e.target.value))}
                className="bg-transparent font-bold text-ink focus:outline-none"
              >
                <option value={50}>50 m</option>
                <option value={100}>100 m</option>
                <option value={200}>200 m</option>
                <option value={350}>350 m</option>
              </select>
            </label>

            <label className="flex flex-1 sm:flex-initial items-center justify-between gap-1.5 rounded-xl border border-line bg-canvas-soft px-2.5 py-1.5 font-semibold text-ink">
              <span>Écart max</span>
              <select
                value={daysWindow}
                onChange={(e) => setDaysWindow(Number(e.target.value))}
                className="bg-transparent font-bold text-ink focus:outline-none"
              >
                <option value={7}>7 jours</option>
                <option value={14}>14 jours</option>
                <option value={30}>30 jours</option>
              </select>
            </label>

            <label className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-2.5 py-1.5 font-semibold text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={includeTreated}
                onChange={(e) => setIncludeTreated(e.target.checked)}
                className="h-3.5 w-3.5 accent-emerald-700"
              />
              <span>Inclure traitées</span>
            </label>

            <button
              type="button"
              onClick={() => void loadDuplicates()}
              disabled={loading}
              className="inline-flex w-full sm:w-auto min-h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3 font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              <span>Analyser</span>
            </button>
          </div>
        </div>
      </section>

      {/* Clusters list */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
          Recherche de signalements proches en cours…
        </div>
      ) : clusters.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
          <ShieldCheck className="mx-auto h-9 w-9 text-emerald-600" />
          <p className="mt-2 text-sm font-bold text-slate-900">
            Aucun doublon détecté avec ces critères
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Essayez d&apos;élargir le rayon GPS ou la fenêtre de jours si vous souhaitez vérifier des signalements plus anciens.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {clusters.map((cluster) => {
            const typeMeta = ANOMALY_TYPES.find((t) => t.id === cluster.type);
            const circMeta = CIRCONSCRIPTIONS.find(
              (c) => c.id === cluster.circonscription
            );
            const primaryId =
              selectedPrimaryByCluster[cluster.clusterId] ||
              cluster.suggestedPrimaryId;
            const excluded =
              excludedByCluster[cluster.clusterId] ?? new Set<string>();
            const mergeCount = cluster.items.filter(
              (i) => i.id !== primaryId && !excluded.has(i.id)
            ).length;
            const isMerging = mergingClusterId === cluster.clusterId;

            return (
              <section
                key={cluster.clusterId}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-line pb-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">
                      <span>{cluster.commune}</span>
                      <span className="text-muted">·</span>
                      <span className="text-muted font-semibold">
                        {circMeta?.label || cluster.circonscription}
                      </span>
                      <span className="text-muted">·</span>
                      <span className="text-emerald">
                        {typeMeta?.labelFr || cluster.type}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                      {cluster.items.length} signalements proches ·{' '}
                      {cluster.maxDistanceMeters !== null
                        ? `Distance max ${cluster.maxDistanceMeters} m`
                        : 'Localisation textuelle similaire'}{' '}
                      · Écart {cluster.daySpan} j
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isMerging || mergeCount === 0}
                    onClick={() => void handleMergeCluster(cluster)}
                    className="inline-flex w-full sm:w-auto min-h-10 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <GitMerge className="h-3.5 w-3.5" />
                    <span>
                      {isMerging
                        ? 'Fusion…'
                        : `Fusionner (${mergeCount} → principal)`}
                    </span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {cluster.items.map((item) => {
                    const isPrimary = item.id === primaryId;
                    const isExcluded = !isPrimary && excluded.has(item.id);
                    const totalPhotos =
                      (item.photosAvant?.length ?? 0) +
                      (item.photosApres?.length ?? 0) +
                      (item.photoBefore && !(item.photosAvant?.length ?? 0)
                        ? 1
                        : 0) +
                      (item.photoAfter && !(item.photosApres?.length ?? 0)
                        ? 1
                        : 0);
                    const thumb = item.photoBefore || item.photoAfter;

                    return (
                      <div
                        key={item.id}
                        className={`rounded-xl border p-3 text-xs transition ${
                          isPrimary
                            ? 'border-emerald-600 bg-emerald-50/60'
                            : isExcluded
                              ? 'border-slate-200 bg-slate-50 opacity-55'
                              : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          {thumb ? (
                            <AuthImg
                              src={thumb}
                              alt={`Aperçu ${item.reference}`}
                              loading="lazy"
                              decoding="async"
                              fallbackIconClassName="h-4 w-4 opacity-60"
                              className="h-12 w-12 shrink-0 rounded-lg border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-400">
                              <Camera className="h-4 w-4" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="font-mono font-bold text-slate-900">
                                {item.reference}
                              </span>
                              <div className="flex items-center gap-1">
                                <span
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                                    item.status === 'treated'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : item.status === 'in_progress'
                                        ? 'bg-amber-100 text-amber-800'
                                        : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {item.status === 'treated'
                                    ? 'Traitée'
                                    : item.status === 'in_progress'
                                      ? 'En cours'
                                      : 'Ouverte'}
                                </span>
                                {onOpenAnomalyDetails && (
                                  <button
                                    type="button"
                                    onClick={() => onOpenAnomalyDetails(item)}
                                    title="Voir la fiche complète"
                                    className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>

                            <p className="mt-0.5 truncate font-semibold text-slate-700">
                              {item.location || item.commune}
                            </p>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                              <span>{item.reportedAt || 'Date n/c'}</span>
                              <span>·</span>
                              <span>{totalPhotos} photo(s)</span>
                              {item.coordinates && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <MapPin className="h-3 w-3 text-emerald-700" />
                                    {item.coordinates.lat.toFixed(4)},{' '}
                                    {item.coordinates.lng.toFixed(4)}
                                  </span>
                                </>
                              )}
                              {item.sourceUrl && isSafeExternalUrl(item.sourceUrl) && (
                                <>
                                  <span>·</span>
                                  <a
                                    href={item.sourceUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 font-semibold text-sky-700 hover:underline"
                                  >
                                    <Link2 className="h-3 w-3" />
                                    Lien social
                                  </a>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2">
                          <label className="inline-flex items-center gap-1.5 font-semibold text-slate-800 cursor-pointer">
                            <input
                              type="radio"
                              name={`primary-${cluster.clusterId}`}
                              checked={isPrimary}
                              onChange={() => {
                                setSelectedPrimaryByCluster((prev) => ({
                                  ...prev,
                                  [cluster.clusterId]: item.id,
                                }));
                                setExcludedByCluster((prev) => {
                                  const next = { ...prev };
                                  const s = new Set(next[cluster.clusterId] ?? []);
                                  s.delete(item.id);
                                  next[cluster.clusterId] = s;
                                  return next;
                                });
                              }}
                              className="h-3.5 w-3.5 accent-emerald-700"
                            />
                            <span>
                              {isPrimary
                                ? 'Principal (conservé)'
                                : 'Définir principal'}
                            </span>
                          </label>

                          {!isPrimary && (
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={!isExcluded}
                                onChange={() =>
                                  toggleIncludeInMerge(cluster.clusterId, item.id)
                                }
                                className="h-3.5 w-3.5 accent-emerald-700"
                              />
                              <span>Fusionner ce doublon</span>
                            </label>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
