import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Camera,
  ChevronDown,
  Compass,
  Loader2,
  Mic,
  MicOff,
  Pencil,
  RotateCcw,
  Save,
  Share2,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { resolveEpicForDomainAndCirc } from '../../data/anomalyTaxonomy';
import { useTaxonomy } from '../../context/TaxonomyContext';
import { useVoiceDictation } from '../../hooks/useVoiceDictation';
import { useI18n } from '../../i18n';
import {
  AnomalyOrigin,
  AnomalyPriority,
  AnomalyRecord,
  CirconscriptionId,
  EpicCode,
  SocialPageRecord,
} from '../../types/anomaly';
import { api, ApiError, isOfflineNetworkError, PatchAnomalyPayload } from '../../utils/api';
import {
  dataUrlToBlob,
  readImageAsCompressedDataUrl,
} from '../../utils/imageUpload';
import { enqueueOfflineOp } from '../../utils/offlineQueue';
import { AuthImg } from '../ui';
import { DualPhotoPicker } from './DualPhotoPicker';

interface ScopeLike {
  all: boolean;
  circonscriptions: CirconscriptionId[];
  communes: string[];
}

interface ScooterEditAnomalyModalProps {
  anomaly: AnomalyRecord | null;
  scope: ScopeLike | null;
  socialPages: SocialPageRecord[];
  canEditLocation: boolean;
  allowOfflineQueue: boolean;
  onClose: () => void;
  onSaved: (mode: 'online' | 'offline') => Promise<void> | void;
}

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const ScooterEditAnomalyModal: React.FC<ScooterEditAnomalyModalProps> = ({
  anomaly,
  scope,
  socialPages,
  canEditLocation,
  allowOfflineQueue,
  onClose,
  onSaved,
}) => {
  const { lang } = useI18n();
  const isAr = lang === 'ar';
  const reduceMotion = useReducedMotion();
  const { groups, domains, epics } = useTaxonomy();

  const [origin, setOrigin] = useState<AnomalyOrigin>('reseaux_sociaux');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourcePageId, setSourcePageId] = useState('');
  const [circId, setCircId] = useState<CirconscriptionId>('sidi_mhamed');
  const [commune, setCommune] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<AnomalyPriority>('normale');
  const [epic, setEpic] = useState<EpicCode>('NETCOM');
  const [domainOrder, setDomainOrder] = useState<number | null>(null);
  const [subTypeOrder, setSubTypeOrder] = useState<number | null>(null);
  const [showTaxonomy, setShowTaxonomy] = useState(false);
  const [taxonomyTouched, setTaxonomyTouched] = useState(false);
  const [newBeforeDataUrl, setNewBeforeDataUrl] = useState<string | null>(null);
  const [newAfterDataUrl, setNewAfterDataUrl] = useState<string | null>(null);
  const [processingPhotoKind, setProcessingPhotoKind] = useState<
    'avant' | 'apres' | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locationVoice = useVoiceDictation(lang, (spoken) => {
    setLocation((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
  });
  const notesVoice = useVoiceDictation(lang, (spoken) => {
    setNotes((prev) => (prev.trim() ? `${prev.trim()} · ${spoken}` : spoken));
  });

  const allowedCircs = useMemo(() => {
    if (!scope || scope.all) return CIRCONSCRIPTIONS;
    const filtered = CIRCONSCRIPTIONS.filter((c) =>
      scope.circonscriptions.includes(c.id)
    );
    if (
      anomaly &&
      !filtered.some((c) => c.id === anomaly.circonscription)
    ) {
      const currentCirc = CIRCONSCRIPTIONS.find(
        (c) => c.id === anomaly.circonscription
      );
      return currentCirc ? [currentCirc, ...filtered] : filtered;
    }
    return filtered;
  }, [scope, anomaly]);

  const allowedCommunes = useMemo(() => {
    const ca = CIRCONSCRIPTIONS.find((c) => c.id === circId);
    if (!ca) return [];
    const filtered =
      !scope || scope.all
        ? ca.communes
        : ca.communes.filter((com) => scope.communes.includes(com));
    if (
      anomaly &&
      anomaly.circonscription === circId &&
      !filtered.includes(anomaly.commune)
    ) {
      return [anomaly.commune, ...filtered];
    }
    return filtered;
  }, [circId, scope, anomaly]);

  useEffect(() => {
    if (!anomaly) return;
    setOrigin(anomaly.origin ?? 'terrain');
    setSourceUrl(anomaly.sourceUrl ?? '');
    setSourcePageId(anomaly.sourcePageId ?? '');
    setCircId(anomaly.circonscription);
    setCommune(anomaly.commune);
    setLocation(anomaly.location ?? '');
    setNotes(anomaly.notes ?? '');
    setPriority(anomaly.priority ?? 'normale');
    setEpic(anomaly.epic);
    setDomainOrder(anomaly.domaineOrdre ?? null);
    setSubTypeOrder(anomaly.subTypeOrdre ?? null);
    setShowTaxonomy(false);
    setTaxonomyTouched(false);
    setNewBeforeDataUrl(null);
    setNewAfterDataUrl(null);
    setProcessingPhotoKind(null);
    setError(null);
  }, [anomaly]);

  useEffect(() => {
    if (!anomaly) return;
    if (allowedCommunes.length > 0 && !allowedCommunes.includes(commune)) {
      setCommune(allowedCommunes[0]);
    }
  }, [allowedCommunes, commune, anomaly]);

  useEffect(() => {
    if (!anomaly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anomaly, saving, onClose]);

  const totalAllowedCommunes = useMemo(() => {
    if (!scope || scope.all) return 57;
    return scope.communes.length;
  }, [scope]);

  const selectedDomain = useMemo(() => {
    if (domainOrder === null) return domains[0] ?? null;
    return domains.find((d) => d.ordre === domainOrder) ?? domains[0] ?? null;
  }, [domains, domainOrder]);

  const selectedSubType = useMemo(() => {
    if (!selectedDomain) return null;
    if (subTypeOrder === null) return selectedDomain.types[0] ?? null;
    return (
      selectedDomain.types.find((t) => t.ordre === subTypeOrder) ??
      selectedDomain.types[0] ??
      null
    );
  }, [selectedDomain, subTypeOrder]);

  if (!anomaly) return null;

  const isInterception =
    (anomaly.reportNature ?? 'signalement') === 'interception';

  const handleDomainSelect = (nextDomainOrder: number) => {
    const next = domains.find((d) => d.ordre === nextDomainOrder);
    if (!next) return;
    setDomainOrder(next.ordre);
    setSubTypeOrder(next.types[0]?.ordre ?? null);
    setTaxonomyTouched(true);
    setEpic(resolveEpicForDomainAndCirc(next.suggestedEpic, circId));
  };

  const handlePhotoFileSelected = async (
    kind: 'avant' | 'apres',
    file: File
  ) => {
    setError(null);
    setProcessingPhotoKind(kind);
    try {
      const compressed = await readImageAsCompressedDataUrl(file);
      if (kind === 'avant') {
        setNewBeforeDataUrl(compressed);
      } else {
        setNewAfterDataUrl(compressed);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذرت قراءة الصورة المحددة. يرجى اختيار صورة صالحة.'
            : 'Impossible de lire l’image sélectionnée.'
      );
    } finally {
      setProcessingPhotoKind(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUrl = sourceUrl.trim();
    if (trimmedUrl && !isValidHttpUrl(trimmedUrl)) {
      setError(
        isAr
          ? 'رابط المنشور غير صالح. يجب أن يبدأ بـ http:// أو https://'
          : 'Lien invalide. Il doit commencer par http:// ou https://.'
      );
      return;
    }

    const trimmedLocation = location.trim();
    if (canEditLocation && trimmedLocation.length < 2) {
      setError(
        isAr
          ? 'يرجى إدخال العنوان أو المعلم الميداني (حرفان على الأقل).'
          : 'Veuillez saisir une adresse ou un repère terrain (2 caractères min.).'
      );
      return;
    }

    const patch: PatchAnomalyPayload = {};

    if (circId !== anomaly.circonscription) {
      patch.circonscription = circId;
    }
    if (commune && commune !== anomaly.commune) {
      patch.commune = commune;
    }
    if (origin !== (anomaly.origin ?? 'terrain')) {
      patch.origin = origin;
    }

    const prevUrl = (anomaly.sourceUrl ?? '').trim();
    if (trimmedUrl !== prevUrl) {
      patch.sourceUrl = trimmedUrl ? trimmedUrl : null;
      // If a link is added on a report previously marked as terrain, mark it as social automatically.
      if (trimmedUrl && origin === 'terrain') {
        patch.origin = 'reseaux_sociaux';
      }
    }

    const prevPageId = anomaly.sourcePageId ?? '';
    if (sourcePageId !== prevPageId) {
      patch.sourcePageId = sourcePageId ? sourcePageId : null;
      const chosenPage = socialPages.find((p) => p.id === sourcePageId);
      if (chosenPage?.platform) {
        patch.sourcePlatform = chosenPage.platform;
      } else if (!sourcePageId) {
        patch.sourcePlatform = null;
      }
    }

    if (canEditLocation && trimmedLocation !== (anomaly.location ?? '').trim()) {
      patch.location = trimmedLocation;
    }

    const trimmedNotes = notes.trim();
    if (trimmedNotes !== (anomaly.notes ?? '').trim()) {
      patch.notes = trimmedNotes;
    }

    if (priority !== (anomaly.priority ?? 'normale')) {
      patch.priority = priority;
    }

    if (epic !== anomaly.epic) {
      patch.epic = epic;
    }

    if (taxonomyTouched && selectedDomain) {
      patch.type = selectedDomain.macroType;
      patch.groupeOrdre = selectedDomain.groupeOrdre;
      patch.domaineOrdre = selectedDomain.ordre;
      patch.domaineAr = selectedDomain.domaineAr;
      if (selectedSubType) {
        patch.subTypeOrdre = selectedSubType.ordre;
        patch.subTypeAr = selectedSubType.labelAr;
      }
    }

    const hasFieldChanges = Object.keys(patch).length > 0;
    const hasPhotoChanges = Boolean(newBeforeDataUrl || newAfterDataUrl);

    if (!hasFieldChanges && !hasPhotoChanges) {
      onClose();
      return;
    }

    setSaving(true);
    let uploadedBefore = false;
    let uploadedAfter = false;
    try {
      if (newBeforeDataUrl) {
        await api.uploadAnomalyPhoto(
          anomaly.id,
          'avant',
          dataUrlToBlob(newBeforeDataUrl)
        );
        uploadedBefore = true;
      }
      if (newAfterDataUrl) {
        await api.uploadAnomalyPhoto(
          anomaly.id,
          'apres',
          dataUrlToBlob(newAfterDataUrl)
        );
        uploadedAfter = true;
      }
      if (hasFieldChanges) {
        await api.patchAnomaly(anomaly.id, patch);
      }
      await onSaved('online');
      onClose();
    } catch (err) {
      if (allowOfflineQueue && isOfflineNetworkError(err)) {
        try {
          await enqueueOfflineOp({
            kind: 'patch_anomaly',
            anomalyId: anomaly.id,
            patch: hasFieldChanges ? patch : undefined,
            beforePhotoDataUrl:
              !uploadedBefore && newBeforeDataUrl
                ? newBeforeDataUrl
                : undefined,
            afterPhotoDataUrl:
              !uploadedAfter && newAfterDataUrl ? newAfterDataUrl : undefined,
          });
          await onSaved('offline');
          onClose();
          return;
        } catch {
          // fall through to show error below
        }
      }
      setError(
        err instanceof ApiError
          ? err.message
          : isAr
            ? 'تعذر حفظ التعديلات. تحقق من الاتصال ثم أعد المحاولة.'
            : 'Impossible d’enregistrer les modifications. Vérifiez votre connexion.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1300] flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <motion.form
        role="dialog"
        aria-modal="true"
        aria-labelledby="scooter-edit-title"
        onSubmit={handleSubmit}
        initial={reduceMotion ? false : { opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-3xl bg-surface shadow-4 sm:rounded-2xl"
      >
        {/* Header */}
        <div className="border-b border-line px-5 pt-3 pb-3">
          <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-line sm:hidden" />
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold">
                <Pencil className="h-3.5 w-3.5 text-primary" />
                <span className="text-primary">
                  {isAr ? 'تعديل البيانات' : 'Modifier les données'}
                </span>
                <span className="text-muted">·</span>
                <span className="font-mono-tabular text-emerald">
                  {anomaly.reference}
                </span>
                <span className="text-muted">·</span>
                <span className={isInterception ? 'text-amber' : 'text-ink'}>
                  {isInterception
                    ? isAr
                      ? 'اعتراض'
                      : 'Interception'
                    : isAr
                      ? 'بلاغ'
                      : 'Signalement'}
                </span>
              </div>
              <h3
                id="scooter-edit-title"
                className="mt-1 truncate font-display text-base font-extrabold text-ink"
              >
                {anomaly.commune} · {anomaly.location}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label={isAr ? 'إغلاق' : 'Fermer'}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-ruby/30 bg-ruby/10 p-3 text-xs font-semibold text-ruby"
            >
              {error}
            </div>
          )}

          {/* Photos Avant / Après modification */}
          <div className="space-y-3 rounded-2xl border border-line bg-canvas-soft p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ink">
                <Camera className="h-4 w-4 text-primary" />
                <span>
                  {isAr
                    ? 'تعديل الصور (قبل / بعد المعالجة)'
                    : 'Modifier les photos (AVANT / APRÈS)'}
                </span>
              </div>
              {processingPhotoKind && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-primary">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{isAr ? 'جاري التجهيز...' : 'Préparation…'}</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {/* Photo AVANT */}
              {(() => {
                const existingBeforeUrl =
                  anomaly.photosAvant?.[0]?.url || anomaly.photoBefore || null;
                const previewUrl = newBeforeDataUrl || existingBeforeUrl;
                return (
                  <div className="space-y-2 rounded-xl border border-amber/30 bg-surface p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-amber">
                        {isAr ? 'صورة قبل' : 'Photo AVANT'}
                      </span>
                      {newBeforeDataUrl && (
                        <button
                          type="button"
                          onClick={() => setNewBeforeDataUrl(null)}
                          className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg px-2 text-xs font-bold text-ruby hover:bg-ruby/10 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{isAr ? 'تراجع' : 'Annuler'}</span>
                        </button>
                      )}
                    </div>
                    {previewUrl ? (
                      <div className="relative overflow-hidden rounded-lg border border-line bg-canvas-soft">
                        {newBeforeDataUrl ? (
                          <img
                            src={newBeforeDataUrl}
                            alt={isAr ? 'صورة قبل الجديدة' : 'Nouvelle photo AVANT'}
                            className="h-32 w-full object-cover"
                          />
                        ) : (
                          <AuthImg
                            src={previewUrl}
                            alt={isAr ? 'صورة قبل الحالية' : 'Photo AVANT actuelle'}
                            className="h-32 w-full object-cover"
                          />
                        )}
                        {newBeforeDataUrl && (
                          <span className="absolute start-1.5 top-1.5 rounded bg-amber px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                            {isAr ? 'جديدة' : 'Nouvelle'}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-amber/40 bg-amber/5 text-[11px] font-semibold text-amber">
                        {isAr ? 'لا توجد صورة قبل' : 'Aucune photo AVANT'}
                      </div>
                    )}
                    <DualPhotoPicker
                      hasPhoto={Boolean(newBeforeDataUrl)}
                      variant="amber"
                      cameraLabel={isAr ? 'التقاط' : 'Caméra'}
                      galleryLabel={isAr ? 'المعرض' : 'Galerie'}
                      readyText={
                        isAr
                          ? 'تم اختيار صورة قبل جديدة — اضغط حفظ ✓'
                          : 'Nouvelle photo AVANT prête — cliquez sur Enregistrer ✓'
                      }
                      onFileSelected={(file) =>
                        handlePhotoFileSelected('avant', file)
                      }
                    />
                  </div>
                );
              })()}

              {/* Photo APRÈS */}
              {(() => {
                const existingAfterUrl =
                  anomaly.photosApres?.[0]?.url || anomaly.photoAfter || null;
                const previewUrl = newAfterDataUrl || existingAfterUrl;
                return (
                  <div className="space-y-2 rounded-xl border border-emerald/30 bg-surface p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-emerald">
                        {isAr ? 'صورة بعد' : 'Photo APRÈS'}
                      </span>
                      {newAfterDataUrl && (
                        <button
                          type="button"
                          onClick={() => setNewAfterDataUrl(null)}
                          className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center gap-1 rounded-lg px-2 text-xs font-bold text-ruby hover:bg-ruby/10 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{isAr ? 'تراجع' : 'Annuler'}</span>
                        </button>
                      )}
                    </div>
                    {previewUrl ? (
                      <div className="relative overflow-hidden rounded-lg border border-line bg-canvas-soft">
                        {newAfterDataUrl ? (
                          <img
                            src={newAfterDataUrl}
                            alt={isAr ? 'صورة بعد الجديدة' : 'Nouvelle photo APRÈS'}
                            className="h-32 w-full object-cover"
                          />
                        ) : (
                          <AuthImg
                            src={previewUrl}
                            alt={isAr ? 'صورة بعد الحالية' : 'Photo APRÈS actuelle'}
                            className="h-32 w-full object-cover"
                          />
                        )}
                        {newAfterDataUrl && (
                          <span className="absolute start-1.5 top-1.5 rounded bg-emerald px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                            {isAr ? 'جديدة' : 'Nouvelle'}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="flex h-20 items-center justify-center rounded-lg border border-dashed border-emerald/40 bg-emerald/5 text-[11px] font-semibold text-emerald">
                        {isAr ? 'لا توجد صورة بعد' : 'Aucune photo APRÈS'}
                      </div>
                    )}
                    <DualPhotoPicker
                      hasPhoto={Boolean(newAfterDataUrl)}
                      variant="emerald"
                      cameraLabel={isAr ? 'التقاط' : 'Caméra'}
                      galleryLabel={isAr ? 'المعرض' : 'Galerie'}
                      readyText={
                        isAr
                          ? 'تم اختيار صورة بعد جديدة — اضغط حفظ ✓'
                          : 'Nouvelle photo APRÈS prête — cliquez sur Enregistrer ✓'
                      }
                      onFileSelected={(file) =>
                        handlePhotoFileSelected('apres', file)
                      }
                    />
                  </div>
                );
              })()}
            </div>
          </div>

          {/* Origin switcher */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={origin === 'reseaux_sociaux'}
              onClick={() => setOrigin('reseaux_sociaux')}
              className={`flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                origin === 'reseaux_sociaux'
                  ? 'border-amber bg-amber/12 text-amber ring-2 ring-amber/20'
                  : 'border-line bg-canvas-soft text-muted hover:text-ink'
              }`}
            >
              <Share2 className="h-4 w-4 shrink-0" />
              <span>{isAr ? 'شبكات التواصل' : 'Réseaux sociaux'}</span>
            </button>
            <button
              type="button"
              aria-pressed={origin === 'terrain'}
              onClick={() => setOrigin('terrain')}
              className={`flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border px-3 text-xs font-extrabold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                origin === 'terrain'
                  ? 'border-emerald bg-emerald/12 text-emerald ring-2 ring-emerald/20'
                  : 'border-line bg-canvas-soft text-muted hover:text-ink'
              }`}
            >
              <Compass className="h-4 w-4 shrink-0" />
              <span>{isAr ? 'معاينة ميدانية' : 'Constat terrain'}</span>
            </button>
          </div>

          {/* Social link & page (always accessible to easily fix a forgotten link) */}
          <div className="space-y-2.5 rounded-2xl border border-amber/35 bg-amber/6 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="scooter-edit-source-url"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-ink"
              >
                <Share2 className="h-3.5 w-3.5 text-amber" />
                <span>
                  {isAr
                    ? 'رابط المنشور (شبكات التواصل)'
                    : 'Lien de la publication'}
                </span>
              </label>
              {sourceUrl.trim() && (
                <button
                  type="button"
                  onClick={() => setSourceUrl('')}
                  className="inline-flex min-h-9 shrink-0 whitespace-nowrap items-center rounded-lg px-2 text-xs font-bold text-ruby hover:bg-ruby/10 cursor-pointer"
                >
                  {isAr ? 'مسح الرابط' : 'Effacer'}
                </button>
              )}
            </div>

            <input
              id="scooter-edit-source-url"
              type="url"
              inputMode="url"
              placeholder="https://facebook.com/... / https://..."
              value={sourceUrl}
              onChange={(e) => {
                setSourceUrl(e.target.value);
                if (e.target.value.trim() && origin === 'terrain') {
                  setOrigin('reseaux_sociaux');
                }
              }}
              className="w-full min-h-12 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-amber focus:outline-none"
            />

            <div>
              <label
                htmlFor="scooter-edit-source-page"
                className="mb-1 block text-xs font-bold text-ink"
              >
                {isAr
                  ? 'الصفحة المتابعة (اختياري)'
                  : 'Page suivie (optionnel)'}
              </label>
              <select
                id="scooter-edit-source-page"
                value={sourcePageId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setSourcePageId(nextId);
                  const chosen = socialPages.find((p) => p.id === nextId);
                  if (chosen) {
                    setOrigin('reseaux_sociaux');
                    if (!sourceUrl.trim() && chosen.pageUrl) {
                      setSourceUrl(chosen.pageUrl);
                    }
                  }
                }}
                className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
              >
                <option value="">
                  {isAr
                    ? '-- بدون صفحة محددة --'
                    : '-- Aucune page sélectionnée --'}
                </option>
                {socialPages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.commune || 'Wilaya'})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Circonscription & Commune */}
          <div className="space-y-2 rounded-2xl border border-line bg-canvas-soft p-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="scooter-edit-circ"
                  className="mb-1 block text-xs font-bold text-ink"
                >
                  {isAr ? 'الدائرة الإدارية' : 'Circonscription'}
                </label>
                <select
                  id="scooter-edit-circ"
                  value={circId}
                  onChange={(e) => {
                    const nextCirc = e.target.value as CirconscriptionId;
                    setCircId(nextCirc);
                    setEpic((current) =>
                      resolveEpicForDomainAndCirc(current, nextCirc)
                    );
                  }}
                  className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink"
                >
                  {allowedCircs.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isAr ? c.labelAr : c.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="scooter-edit-commune"
                  className="mb-1 block text-xs font-bold text-ink"
                >
                  {isAr ? 'البلدية' : 'Commune'}
                </label>
                <select
                  id="scooter-edit-commune"
                  value={commune}
                  onChange={(e) => setCommune(e.target.value)}
                  className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm font-semibold text-ink"
                >
                  {allowedCommunes.map((com) => (
                    <option key={com} value={com}>
                      {com}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {totalAllowedCommunes <= 1 && (
              <p className="text-[11px] text-muted">
                {isAr
                  ? 'يمكنك فقط اختيار البلديات المسندة لك. لتغيير خارج نطاقك، تواصل مع رئيس الفرع.'
                  : 'Seules vos communes assignées sont sélectionnables. Pour un transfert hors secteur, contactez votre chef de section.'}
              </p>
            )}
          </div>

          {/* Location / Address */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="scooter-edit-location"
                className="text-xs font-bold text-ink"
              >
                {isAr ? 'العنوان / المعلم الميداني' : 'Adresse / repère terrain'}
              </label>
              {canEditLocation && locationVoice.supported && (
                <button
                  type="button"
                  onClick={
                    locationVoice.listening
                      ? locationVoice.stop
                      : locationVoice.start
                  }
                  className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                    locationVoice.listening
                      ? 'bg-ruby text-white'
                      : 'border border-line bg-canvas-soft text-primary hover:bg-primary/10'
                  }`}
                >
                  {locationVoice.listening ? (
                    <MicOff className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {locationVoice.listening ? 'Stop' : isAr ? 'صوت' : 'Dicter'}
                  </span>
                </button>
              )}
            </div>
            <input
              id="scooter-edit-location"
              type="text"
              readOnly={!canEditLocation}
              value={location}
              onChange={(e) => {
                if (canEditLocation) setLocation(e.target.value);
              }}
              className={`w-full min-h-12 rounded-xl border border-line px-3.5 text-sm text-ink ${
                canEditLocation ? 'bg-surface' : 'bg-canvas-soft text-muted'
              }`}
            />
          </div>

          {/* Priority & EPIC */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="scooter-edit-priority"
                className="mb-1 block text-xs font-bold text-ink"
              >
                {isAr ? 'الأولوية' : 'Priorité'}
              </label>
              <select
                id="scooter-edit-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as AnomalyPriority)}
                className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
              >
                <option value="critique">{isAr ? 'حرجة' : 'Critique'}</option>
                <option value="haute">{isAr ? 'عالية' : 'Haute'}</option>
                <option value="normale">{isAr ? 'عادية' : 'Normale'}</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="scooter-edit-epic"
                className="mb-1 block text-xs font-bold text-ink"
              >
                EPIC
              </label>
              <select
                id="scooter-edit-epic"
                value={epic}
                onChange={(e) => setEpic(e.target.value as EpicCode)}
                className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
              >
                {epics.map((ep) => (
                  <option key={ep.code} value={ep.code}>
                    {ep.code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Collapsible Category / Domain / Subtype */}
          <div className="overflow-hidden rounded-2xl border border-line bg-canvas-soft">
            <button
              type="button"
              onClick={() => setShowTaxonomy((v) => !v)}
              className="flex min-h-12 w-full items-center justify-between gap-2 px-3.5 text-xs font-bold text-ink hover:bg-surface/60 cursor-pointer"
            >
              <span className="truncate">
                {isAr
                  ? `نوع المشكل : ${taxonomyTouched ? selectedDomain?.domaineAr : anomaly.domaineAr || selectedDomain?.domaineAr || ''}`
                  : `Catégorie : ${taxonomyTouched ? selectedDomain?.domaineAr : anomaly.domaineAr || selectedDomain?.domaineAr || ''}`}
              </span>
              <ChevronDown
                className={`h-4 w-4 shrink-0 text-muted transition-transform ${
                  showTaxonomy ? 'rotate-180' : ''
                }`}
              />
            </button>

            {showTaxonomy && selectedDomain && (
              <div className="space-y-2.5 border-t border-line p-3.5">
                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">
                    {isAr ? 'المجال' : 'Domaine'}
                  </label>
                  <select
                    dir="rtl"
                    value={selectedDomain.ordre}
                    onChange={(e) => handleDomainSelect(Number(e.target.value))}
                    className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                  >
                    {groups.map((group) => (
                      <optgroup key={group.ordre} label={group.labelAr}>
                        {domains
                          .filter((d) => d.groupeOrdre === group.ordre)
                          .map((d) => (
                            <option key={d.ordre} value={d.ordre}>
                              {d.domaineAr}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-bold text-ink">
                    {isAr ? 'النوع الفرعي' : 'Type de domaine'}
                  </label>
                  <select
                    dir="rtl"
                    value={selectedSubType?.ordre ?? ''}
                    onChange={(e) => {
                      setSubTypeOrder(Number(e.target.value));
                      setTaxonomyTouched(true);
                    }}
                    className="w-full min-h-12 rounded-xl border border-line bg-surface px-3 text-sm text-ink"
                  >
                    {selectedDomain.types.map((type) => (
                      <option key={type.ordre} value={type.ordre}>
                        {type.labelAr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label
                htmlFor="scooter-edit-notes"
                className="text-xs font-bold text-ink"
              >
                {isAr ? 'ملاحظة ميدانية (اختياري)' : 'Note terrain (optionnel)'}
              </label>
              {notesVoice.supported && (
                <button
                  type="button"
                  onClick={
                    notesVoice.listening ? notesVoice.stop : notesVoice.start
                  }
                  className={`inline-flex min-h-10 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-[colors,transform] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
                    notesVoice.listening
                      ? 'bg-ruby text-white'
                      : 'border border-line bg-canvas-soft text-primary hover:bg-primary/10'
                  }`}
                >
                  {notesVoice.listening ? (
                    <MicOff className="h-3.5 w-3.5" />
                  ) : (
                    <Mic className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {notesVoice.listening ? 'Stop' : isAr ? 'صوت' : 'Dicter'}
                  </span>
                </button>
              )}
            </div>
            <textarea
              id="scooter-edit-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isAr
                  ? 'تفاصيل إضافية...'
                  : 'Précisions complémentaires...'
              }
              className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-2.5 border-t border-line px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="inline-flex min-h-12 flex-1 whitespace-nowrap items-center justify-center rounded-xl border border-line bg-canvas-soft px-4 text-sm font-bold text-ink transition-[colors,transform] duration-150 hover:bg-surface active:scale-[0.98] disabled:opacity-60 motion-reduce:transition-none cursor-pointer"
          >
            {isAr ? 'إلغاء' : 'Annuler'}
          </button>
          <button
            type="submit"
            disabled={saving || Boolean(processingPhotoKind)}
            className="inline-flex min-h-12 flex-1 whitespace-nowrap items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-extrabold text-white shadow-xs transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 motion-reduce:transition-none cursor-pointer"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>
              {saving
                ? isAr
                  ? 'جاري الحفظ...'
                  : 'Enregistrement...'
                : isAr
                  ? 'حفظ التعديلات'
                  : 'Enregistrer'}
            </span>
          </button>
        </div>
      </motion.form>
    </div>
  );
};
