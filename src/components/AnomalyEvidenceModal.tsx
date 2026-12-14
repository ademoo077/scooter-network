import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS, getEpicDisplayCode } from '../data/anomaliesData';
import { getSocialPlatformLabel } from '../data/socialPagesData';
import {
  AnomalyEventRecord,
  AnomalyRecord,
  SocialPageRecord,
  SocialPlatform,
  UserRole,
} from '../types/anomaly';
import { useI18n } from '../i18n';
import { api } from '../utils/api';
import { readImageAsCompressedDataUrl } from '../utils/imageUpload';
import { isSafeExternalUrl } from '../utils/consentAndAnalytics';
import {
  formatTreatmentDateTime,
  formatTreatmentRole,
} from '../utils/treatmentFormat';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { AuthImg } from './ui';

interface AnomalyEvidenceModalProps {
  record: AnomalyRecord | null;
  socialPages: SocialPageRecord[];
  onClose: () => void;
  onSaveEvidence: (
    id: string,
    updates: {
      sourcePageId?: string;
      sourcePlatform?: SocialPlatform;
      sourceUrl?: string;
      photoBefore?: string;
      photoAfter?: string;
      markTreated?: boolean;
    }
  ) => void;
}

export const AnomalyEvidenceModal: React.FC<AnomalyEvidenceModalProps> = ({
  record,
  socialPages,
  onClose,
  onSaveEvidence,
}) => {
  const { lang, t } = useI18n();
  const [sourcePageId, setSourcePageId] = useState<string>('');
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [photoBefore, setPhotoBefore] = useState<string>('');
  const [photoAfter, setPhotoAfter] = useState<string>('');
  const [markTreated, setMarkTreated] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [events, setEvents] = useState<AnomalyEventRecord[]>([]);

  useEffect(() => {
    if (!record) {
      setEvents([]);
      return;
    }
    setSourcePageId(record.sourcePageId ?? '');
    setSourceUrl(record.sourceUrl ?? '');
    setPhotoBefore(record.photoBefore ?? '');
    setPhotoAfter(record.photoAfter ?? '');
    setMarkTreated(record.status === 'treated');
    setUploadError(null);
    api
      .getAnomalyEvents(record.id)
      .then((res) => setEvents(res.events))
      .catch(() => setEvents([]));
  }, [record]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!record) return null;

  const circLabel =
    CIRCONSCRIPTIONS.find((c) => c.id === record.circonscription)?.label ??
    record.circonscription;

  const roleLabel = (role?: UserRole | null) => formatTreatmentRole(role, t);
  const formatDateTime = (iso?: string | null) =>
    formatTreatmentDateTime(iso, lang === 'ar' ? 'ar-DZ' : 'fr-FR');

  const treatmentEvents = events.filter(
    (ev) => ev.event === 'status_changed' && ev.toValue === 'treated'
  );
  const lastTreatmentEvent = treatmentEvents[treatmentEvents.length - 1];
  const treatmentName = lastTreatmentEvent?.userName || record.treatedByName || '—';
  const treatmentRole = lastTreatmentEvent?.userRole ?? null;
  const treatmentAt =
    lastTreatmentEvent?.createdAt || record.updatedAt || record.resolvedAt || null;

  const handleFileChange = async (
    file: File | undefined,
    target: 'before' | 'after'
  ) => {
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await readImageAsCompressedDataUrl(file);
      if (target === 'before') {
        setPhotoBefore(dataUrl);
      } else {
        setPhotoAfter(dataUrl);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger la photo sélectionnée.'
      );
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const chosenPage = socialPages.find((p) => p.id === sourcePageId);
    onSaveEvidence(record.id, {
      sourcePageId: sourcePageId || undefined,
      sourcePlatform: chosenPage?.platform ?? record.sourcePlatform,
      sourceUrl: sourceUrl.trim() || undefined,
      photoBefore: photoBefore.trim() || undefined,
      photoAfter: photoAfter.trim() || undefined,
      markTreated,
    });
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="evidence-modal-title"
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono-tabular font-bold text-slate-900">
                {record.reference}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {circLabel} ({record.commune})
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#1d4ed8]">
                {getEpicDisplayCode(record.epic)}
              </span>
            </div>
            <h2
              id="evidence-modal-title"
              className="font-display text-base font-bold text-slate-900 mt-0.5"
            >
              Preuves terrain &amp; Source Réseau Social — Avant / Après traitement
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-5 overflow-y-auto">
          {record.status === 'treated' && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-800">
                <CheckCircle2 className="w-4 h-4" />
                {t('treatmentRecorded')}
              </div>
              <dl className="mt-2 grid gap-1.5 text-xs text-emerald-950 sm:grid-cols-3">
                <div>
                  <dt className="font-semibold text-emerald-800">{t('treatedBy')}</dt>
                  <dd className="font-bold">{treatmentName}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-emerald-800">{t('role')}</dt>
                  <dd className="font-bold">{roleLabel(treatmentRole)}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-emerald-800">{t('treatedAt')}</dt>
                  <dd className="font-bold tabular-nums">{formatDateTime(treatmentAt)}</dd>
                </div>
              </dl>
            </div>
          )}

          {/* Social link & Page source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-lg p-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Page source (Base Réseaux Sociaux)
              </label>
              <select
                value={sourcePageId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSourcePageId(nextId);
                  if (!sourceUrl && nextId) {
                    const found = socialPages.find((p) => p.id === nextId);
                    if (found) setSourceUrl(found.pageUrl);
                  }
                }}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                <option value="">Signalement direct (sans page sociale)</option>
                {socialPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({getSocialPlatformLabel(p.platform)}
                    {p.commune ? ` · ${p.commune}` : ''})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Lien de la publication sociale
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://facebook.com/.../posts/..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                  />
                </div>
                {sourceUrl && isSafeExternalUrl(sourceUrl) && (
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Ouvrir le lien du signalement"
                    className="p-2 text-[#1d4ed8] bg-white border border-slate-300 hover:bg-blue-50 rounded-lg shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>

          {uploadError && (
            <div className="text-xs text-[#be123c] bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
              {uploadError}
            </div>
          )}

          {photoBefore && photoAfter && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-slate-700">
                Comparaison interactive Avant / Après
              </div>
              <BeforeAfterSlider beforeUrl={photoBefore} afterUrl={photoAfter} />
            </div>
          )}

          {/* Before / After Photos Side-by-Side Comparison */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Photo Avant */}
            <div className="border border-rose-200 bg-rose-50/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#be123c]">
                  <Camera className="w-4 h-4" />
                  Photo AVANT traitement
                </span>
                {photoBefore && (
                  <button
                    type="button"
                    onClick={() => setPhotoBefore('')}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#be123c] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Retirer
                  </button>
                )}
              </div>

              <div className="aspect-[16/10] w-full rounded-lg border border-dashed border-rose-200 bg-white overflow-hidden flex items-center justify-center">
                {photoBefore ? (
                  <AuthImg
                    src={photoBefore}
                    alt="Anomalie avant traitement"
                    fallbackIconClassName="h-7 w-7 opacity-60"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center p-4 space-y-1 text-slate-400">
                    <ImageIcon className="w-7 h-7 mx-auto" />
                    <div className="text-xs">Aucune photo avant traitement</div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  Importer photo avant
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleFileChange(e.target.files?.[0], 'before')
                    }
                  />
                </label>
                <input
                  type="url"
                  value={photoBefore.startsWith('data:') ? '' : photoBefore}
                  onChange={(e) => setPhotoBefore(e.target.value)}
                  placeholder="Ou coller URL photo avant..."
                  className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>
            </div>

            {/* Photo Après */}
            <div className="border border-teal-200 bg-teal-50/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0f766e]">
                  <CheckCircle2 className="w-4 h-4" />
                  Photo APRÈS traitement
                </span>
                {photoAfter && (
                  <button
                    type="button"
                    onClick={() => setPhotoAfter('')}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-[#be123c] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Retirer
                  </button>
                )}
              </div>

              <div className="aspect-[16/10] w-full rounded-lg border border-dashed border-teal-200 bg-white overflow-hidden flex items-center justify-center">
                {photoAfter ? (
                  <AuthImg
                    src={photoAfter}
                    alt="Résultat après traitement"
                    fallbackIconClassName="h-7 w-7 opacity-60"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="text-center p-4 space-y-1 text-slate-400">
                    <ImageIcon className="w-7 h-7 mx-auto" />
                    <div className="text-xs">Aucune photo après traitement</div>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  Importer photo après
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) =>
                      void handleFileChange(e.target.files?.[0], 'after')
                    }
                  />
                </label>
                <input
                  type="url"
                  value={photoAfter.startsWith('data:') ? '' : photoAfter}
                  onChange={(e) => setPhotoAfter(e.target.value)}
                  placeholder="Ou coller URL photo après..."
                  className="w-full px-2.5 py-1.5 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                />
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={markTreated}
              onChange={(e) => setMarkTreated(e.target.checked)}
              className="rounded border-slate-300 text-[#0d9488] focus:ring-[#0d9488]"
            />
            Marquer ce signalement comme <strong className="text-[#0f766e]">Traité (clôturé)</strong>
          </label>

          {events.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Historique d&apos;intervention ({events.length})
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1 text-xs">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-2 text-slate-700"
                  >
                    <span>
                      <strong>{ev.userName || t('roleSystem')}</strong>
                      {ev.userRole ? ` · ${roleLabel(ev.userRole)}` : ''} · {ev.event}
                      {ev.toValue ? ` (${ev.toValue})` : ''}
                      {ev.comment ? ` — ${ev.comment}` : ''}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {formatDateTime(ev.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1d4ed8] hover:bg-blue-800 rounded-lg cursor-pointer"
            >
              Enregistrer les preuves
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
