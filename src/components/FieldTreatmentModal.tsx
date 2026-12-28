import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import { AnomalyRecord } from '../types/anomaly';
import { api, ApiError, isOfflineNetworkError } from '../utils/api';
import {
  dataUrlToBlob,
  extractExifGps,
  readImageAsCompressedDataUrl,
} from '../utils/imageUpload';
import { enqueueOfflineOp } from '../utils/offlineQueue';
import {
  ALGIERS_CENTER,
  formatOsmStreet,
  isInAlgiers,
  OsmSearchResult,
  reverseGeocodeOsm,
  searchOsmPlaces,
} from '../utils/osm';
import { QUICK_TREATMENT_PRESETS } from './scooter/scooterQuickHelpers';
import { DualPhotoPicker } from './scooter/DualPhotoPicker';
import { OsMap, OsMapHandle, OsMapMarker, OsmTileLayer } from './OsMap';
import { AuthImg, Badge, Button, Modal } from './ui';

interface FieldTreatmentModalProps {
  record: AnomalyRecord | null;
  liveGps?: { lat: number; lng: number } | null;
  liveGpsAt?: string | null;
  onRequestLiveGps?: () => Promise<{ lat: number; lng: number } | null>;
  onClose: () => void;
  onSaved?: () => void | Promise<void>;
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sin1 = Math.sin(dLat / 2);
  const sin2 = Math.sin(dLng / 2);
  const h = sin1 * sin1 + Math.cos(lat1) * Math.cos(lat2) * sin2 * sin2;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

const inputClass =
  'w-full min-h-12 rounded-xl border border-line bg-surface px-3.5 text-sm text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none focus:ring-2 focus:ring-primary-bright/20';

export const FieldTreatmentModal: React.FC<FieldTreatmentModalProps> = ({
  record,
  liveGps = null,
  liveGpsAt = null,
  onRequestLiveGps,
  onClose,
  onSaved,
}) => {
  const { settings } = useAuth();
  const allowOfflineQueue = settings?.allowOfflineQueue ?? true;
  const requireAfterPhoto = settings?.requireAfterPhoto ?? true;
  const requireGpsOnTreatment = settings?.requireGpsOnTreatment ?? false;
  const { lang } = useI18n();
  const isAr = lang === 'ar';
  const mapRef = useRef<OsMapHandle | null>(null);

  const [photoAfter, setPhotoAfter] = useState('');
  const [comment, setComment] = useState('');
  const [coordinates, setCoordinates] = useState<
    { lat: number; lng: number } | undefined
  >(undefined);
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);
  const [street, setStreet] = useState('');
  const [autoFillStreet, setAutoFillStreet] = useState(true);
  const [tileLayer, setTileLayer] = useState<OsmTileLayer>('satellite');
  const [mapSearch, setMapSearch] = useState('');
  const [mapSuggestions, setMapSuggestions] = useState<OsmSearchResult[]>([]);
  const [mapStatus, setMapStatus] = useState<string | null>(null);
  const [showMapAdjust, setShowMapAdjust] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const voice = useVoiceDictation(lang, (spoken) => {
    setComment((prev) => (prev.trim() ? `${prev.trim()} · ${spoken}` : spoken));
  });

  useEffect(() => {
    if (!record) return;
    setPhotoAfter(record.photoAfter ?? '');
    setComment('');
    setCoordinates(record.coordinates);
    setPlaceId(record.placeId);
    setStreet(record.location ?? '');
    setMapStatus(null);
    setMapSuggestions([]);
    setMapSearch('');
    setShowMapAdjust(!record.coordinates);
    setError(null);
  }, [record]);

  useEffect(() => {
    const query = mapSearch.trim();
    if (query.length < 3) {
      setMapSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchOsmPlaces(query, controller.signal)
        .then(setMapSuggestions)
        .catch(() => setMapSuggestions([]));
    }, 280);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [mapSearch]);

  const markers: OsMapMarker[] = useMemo(
    () =>
      coordinates
        ? [
            {
              id: 'traitement-position',
              lat: coordinates.lat,
              lng: coordinates.lng,
              label: 'Position du traitement',
              color: 'red',
            },
          ]
        : [],
    [coordinates]
  );

  if (!record) return null;

  const applyPosition = async (
    lat: number,
    lng: number,
    displayNameHint?: string
  ) => {
    setCoordinates({ lat, lng });
    setPlaceId(`osm:${lat.toFixed(6)},${lng.toFixed(6)}`);
    setError(null);
    setGeocoding(true);
    setMapStatus(
      isAr ? 'تم تحديد الموقع · قراءة اسم الشارع…' : 'Position prête · lecture de la rue…'
    );
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const detected = formatOsmStreet(reverse);
      if (autoFillStreet && detected) {
        setStreet(detected);
      }
      setMapStatus(
        detected
          ? isAr
            ? `تم العثور على الشارع: ${detected}`
            : `Rue trouvée : ${detected}`
          : isAr
            ? 'تم تسجيل الموقع — يمكنك كتابة اسم الشارع.'
            : 'Position enregistrée — précisez le lieu si besoin.'
      );
      void displayNameHint;
    } catch {
      setMapStatus(
        isAr
          ? 'تم تسجيل الموقع بنجاح.'
          : 'Position enregistrée.'
      );
    } finally {
      setGeocoding(false);
    }
  };

  const handleMapPick = (lat: number, lng: number) => {
    if (!isInAlgiers({ lat, lng })) {
      setMapStatus(
        isAr
          ? 'النقطة خارج ولاية الجزائر (16).'
          : 'Point refusé : doit être dans la Wilaya d’Alger (16).'
      );
      return;
    }
    void applyPosition(lat, lng);
  };

  const handleSuggestionSelect = (result: OsmSearchResult) => {
    setMapSuggestions([]);
    setMapSearch('');
    mapRef.current?.panTo(result.lat, result.lng, 17);
    void applyPosition(result.lat, result.lng, result.displayName);
  };

  const handleGeolocation = () => {
    if (liveGps && isInAlgiers(liveGps)) {
      mapRef.current?.panTo(liveGps.lat, liveGps.lng, 17);
      void applyPosition(liveGps.lat, liveGps.lng);
      const ts = liveGpsAt ? Date.parse(liveGpsAt) : NaN;
      const ageMs = Number.isFinite(ts) ? Math.max(0, Date.now() - ts) : 60_000;
      if (ageMs > 20_000 && onRequestLiveGps) {
        void onRequestLiveGps().then((refined) => {
          if (
            refined &&
            isInAlgiers(refined) &&
            haversineMeters(liveGps, refined) > 20
          ) {
            mapRef.current?.panTo(refined.lat, refined.lng, 17);
            void applyPosition(refined.lat, refined.lng);
          }
        });
      }
      return;
    }

    if (!navigator.geolocation) {
      setMapStatus(
        isAr ? 'GPS غير متوفر في هذا الهاتف.' : 'GPS indisponible sur cet appareil.'
      );
      return;
    }
    setGpsBusy(true);
    setMapStatus(isAr ? 'جاري البحث عن موقعك…' : 'Recherche de votre position GPS…');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsBusy(false);
        const { latitude, longitude } = position.coords;
        if (!isInAlgiers({ lat: latitude, lng: longitude })) {
          setMapStatus(
            isAr
              ? 'موقعك خارج ولاية الجزائر (16).'
              : 'Position hors de la Wilaya d’Alger (16).'
          );
          return;
        }
        mapRef.current?.panTo(latitude, longitude, 17);
        void applyPosition(latitude, longitude);
      },
      () => {
        setGpsBusy(false);
        setMapStatus(
          isAr
            ? 'تعذر الوصول إلى GPS. فعّل الموقع في الهاتف.'
            : 'GPS refusé ou indisponible. Vérifiez le GPS du téléphone.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePhotoChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReadingPhoto(true);
    try {
      const [compressed, exifGps] = await Promise.all([
        readImageAsCompressedDataUrl(file),
        extractExifGps(file),
      ]);
      setPhotoAfter(compressed);
      if (!coordinates && exifGps && isInAlgiers(exifGps)) {
        mapRef.current?.panTo(exifGps.lat, exifGps.lng, 17);
        void applyPosition(exifGps.lat, exifGps.lng);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de lire la photo.'
      );
    } finally {
      setReadingPhoto(false);
    }
  };

  const save = async (markTreated: boolean) => {
    setBusy(true);
    setError(null);
    const hasExistingAfter = Boolean(
      photoAfter ||
        record.photoAfter ||
        (record.photosApres && record.photosApres.length > 0)
    );
    if (markTreated && requireAfterPhoto && !hasExistingAfter) {
      setError(
        isAr
          ? 'يرجى التقاط صورة "بعد" قبل إنهاء المهمة.'
          : 'Prenez d’abord la photo APRÈS nettoyage pour terminer.'
      );
      setBusy(false);
      return;
    }

    const fallbackLiveGps = liveGps && isInAlgiers(liveGps) ? liveGps : undefined;
    const effectiveCoords = coordinates ?? record.coordinates ?? fallbackLiveGps;
    if (markTreated && requireGpsOnTreatment && !effectiveCoords) {
      setError(
        isAr
          ? 'تفرض الإدارة تفعيل موقع GPS لإتمام هذه المعالجة.'
          : 'L’administration exige une position GPS active pour valider ce traitement.'
      );
      setBusy(false);
      return;
    }

    const patch: Parameters<typeof api.patchAnomaly>[1] = {};
    const trimmedStreet = street.trim().slice(0, 240);
    const patchCoords = coordinates ?? (!record.coordinates ? fallbackLiveGps : undefined);
    if (patchCoords) {
      patch.coordinates = patchCoords;
      patch.placeId =
        placeId ?? `osm:${patchCoords.lat.toFixed(6)},${patchCoords.lng.toFixed(6)}`;
      patch.location =
        trimmedStreet ||
        `Position GPS (${patchCoords.lat.toFixed(5)}, ${patchCoords.lng.toFixed(5)})`;
    } else if (trimmedStreet && trimmedStreet !== record.location) {
      patch.location = trimmedStreet;
    }

    const nextStatus =
      markTreated && record.status !== 'treated'
        ? ('treated' as const)
        : !markTreated && comment.trim()
          ? record.status
          : undefined;
    const statusComment =
      markTreated && record.status !== 'treated'
        ? comment.trim() || 'Traitement avec photo et localisation enregistrés.'
        : comment.trim() || undefined;

    const saveOffline = async () => {
      await enqueueOfflineOp({
        kind: 'patch_anomaly',
        anomalyId: record.id,
        patch: Object.keys(patch).length > 0 ? patch : undefined,
        afterPhotoDataUrl: photoAfter.startsWith('data:') ? photoAfter : undefined,
        nextStatus,
        comment: statusComment,
      });
      await onSaved?.();
      onClose();
    };

    try {
      if (!navigator.onLine) {
        if (!allowOfflineQueue) {
          setError(
            isAr
              ? 'العمل دون اتصال معطّل من الإدارة.'
              : 'Le mode hors ligne est désactivé par l’administration.'
          );
          return;
        }
        await saveOffline();
        return;
      }

      if (photoAfter.startsWith('data:')) {
        await api.uploadAnomalyPhoto(
          record.id,
          'apres',
          dataUrlToBlob(photoAfter)
        );
      }

      if (Object.keys(patch).length > 0) {
        await api.patchAnomaly(record.id, patch);
      }

      if (nextStatus) {
        await api.updateAnomalyStatus(record.id, nextStatus, statusComment);
      }

      await onSaved?.();
      onClose();
    } catch (err) {
      if (isOfflineNetworkError(err) && allowOfflineQueue) {
        await saveOffline();
        return;
      }
      setError(
        err instanceof ApiError
          ? err.message
          : isAr
            ? 'تعذر الحفظ. حاول مجدداً.'
            : 'Impossible d’enregistrer le traitement.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={
        isAr
          ? `إنهاء المهمة · ${record.reference}`
          : `Clôturer la mission · ${record.reference}`
      }
      maxWidth="max-w-4xl"
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Button
            variant="ghost"
            onClick={onClose}
            disabled={busy}
            className="min-h-12 w-full sm:w-auto"
          >
            {isAr ? 'إلغاء' : 'Annuler'}
          </Button>
          <Button
            variant="secondary"
            onClick={() => void save(false)}
            disabled={busy}
            className="min-h-12 w-full sm:w-auto"
          >
            <MapPin className="h-4 w-4" strokeWidth={1.75} />
            {isAr ? 'حفظ الموقع فقط' : 'Position seule'}
          </Button>
          <Button
            variant="primary"
            onClick={() => void save(true)}
            disabled={busy}
            className="min-h-12 w-full bg-emerald hover:brightness-110 sm:w-auto"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" strokeWidth={2} />
            )}
            {isAr ? 'تأكيد وإنهاء ✓' : 'Terminer et envoyer ✓'}
          </Button>
        </div>
      }
    >
      <div className="max-h-[72vh] space-y-4 overflow-y-auto pe-1">
        {/* Location Header Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-canvas-soft px-3.5 py-2.5 text-sm">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{record.reference}</Badge>
              <span className="font-bold text-ink">{record.commune}</span>
            </div>
            <p className="mt-1 truncate text-xs text-muted">{record.location}</p>
          </div>
          <Badge tone={record.status === 'treated' ? 'emerald' : 'amber'}>
            {record.status === 'treated'
              ? isAr
                ? 'تمت المعالجة'
                : 'Déjà traitée'
              : isAr
                ? 'المرحلة 2: صورة بعد'
                : 'Étape 2 : Photo APRÈS'}
          </Badge>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-ruby/30 bg-ruby/10 px-3.5 py-2.5 text-sm font-semibold text-ruby"
          >
            {error}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
          {/* Step 1: Giant Photo APRÈS */}
          <div className="space-y-3.5">
            <div className="rounded-2xl border border-emerald/30 bg-emerald/5 p-3.5">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald text-xs font-extrabold text-white">
                    1
                  </span>
                  <span>
                    {requireAfterPhoto
                      ? isAr
                        ? 'التقط صورة بعد التنظيف'
                        : 'Photo APRÈS nettoyage'
                      : isAr
                        ? 'صورة بعد (اختياري)'
                        : 'Photo APRÈS (facultative)'}
                  </span>
                </div>
                {photoAfter && (
                  <span className="text-xs font-bold text-emerald">
                    {isAr ? 'جاهزة ✓' : 'OK ✓'}
                  </span>
                )}
              </div>

              {photoAfter && (
                <div className="relative mb-2.5 overflow-hidden rounded-xl border border-line bg-surface">
                  <AuthImg
                    src={photoAfter}
                    alt="Résultat du traitement"
                    fallbackIconClassName="h-7 w-7 opacity-60"
                    className="h-44 w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setPhotoAfter('')}
                    aria-label="Retirer la photo"
                    className="absolute end-2 top-2 inline-flex min-h-10 min-w-10 items-center justify-center rounded-full bg-ink/80 text-white hover:bg-ink cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {readingPhoto && (
                <div
                  role="status"
                  aria-live="polite"
                  className="mb-2.5 flex items-center gap-2 rounded-xl border border-emerald/30 bg-surface px-3 py-2 text-xs font-semibold text-emerald"
                >
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                  <span>
                    {isAr
                      ? 'جاري تجهيز الصورة وتحويلها…'
                      : 'Préparation et conversion de la photo…'}
                  </span>
                </div>
              )}

              <DualPhotoPicker
                hasPhoto={Boolean(photoAfter)}
                variant="emerald"
                readyText={
                  isAr
                    ? 'الصورة جاهزة ✓'
                    : 'Photo APRÈS prête ✓ (appuyer pour remplacer)'
                }
                cameraLabel={
                  isAr ? 'كاميرا مباشرة' : 'Prendre une photo'
                }
                galleryLabel={
                  isAr ? 'من الهاتف' : 'Choisir dans le téléphone'
                }
                onFileSelected={(file) => handlePhotoChange(file)}
              />
            </div>

            {/* Step 3: 1-Tap Quick Messages + Optional Voice */}
            <div className="rounded-2xl border border-line bg-surface p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-extrabold text-white">
                    3
                  </span>
                  <span>
                    {isAr ? 'رسالة سريعة (اختياري)' : 'Message rapide (sans taper)'}
                  </span>
                </div>
                {voice.supported && (
                  <button
                    type="button"
                    onClick={voice.listening ? voice.stop : voice.start}
                    className={`inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-bold cursor-pointer ${
                      voice.listening
                        ? 'bg-ruby text-white'
                        : 'border border-line bg-canvas-soft text-primary hover:bg-surface'
                    }`}
                  >
                    {voice.listening ? (
                      <MicOff className="h-4 w-4" />
                    ) : (
                      <Mic className="h-4 w-4" />
                    )}
                    <span>
                      {voice.listening
                        ? isAr
                          ? 'إيقاف'
                          : 'Stop'
                        : isAr
                          ? 'تسجيل صوتي'
                          : 'Dicter'}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_TREATMENT_PRESETS.map((preset) => {
                  const text = isAr ? preset.labelAr : preset.labelFr;
                  const active = comment === text;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setComment(active ? '' : text)}
                      className={`min-h-11 rounded-xl border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'border-emerald bg-emerald text-white'
                          : 'border-line bg-canvas-soft text-ink hover:border-primary/40'
                      }`}
                    >
                      {text}
                    </button>
                  );
                })}
              </div>

              <textarea
                id="traitement-commentaire"
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder={
                  isAr
                    ? 'أو اكتب ملاحظة قصيرة هنا…'
                    : 'Ou écrivez une note courte (optionnel)…'
                }
                className={`${inputClass} min-h-16 py-2.5`}
              />
            </div>
          </div>

          {/* Step 2: Position GPS & Rue */}
          <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-ink">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary text-xs font-extrabold text-white">
                  2
                </span>
                <span>{isAr ? 'الموقع والشارع' : 'Position GPS & Rue'}</span>
              </div>
              {coordinates || (liveGps && isInAlgiers(liveGps)) ? (
                <span className="text-xs font-bold text-emerald">
                  {isAr ? 'GPS جاهز ✓' : 'GPS OK ✓'}
                </span>
              ) : requireGpsOnTreatment ? (
                <span className="text-xs font-bold text-amber">
                  {isAr ? 'GPS إجباري' : 'GPS requis'}
                </span>
              ) : null}
            </div>

            <button
              type="button"
              onClick={handleGeolocation}
              disabled={gpsBusy}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-white shadow-xs hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              {gpsBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Navigation className="h-4 w-4" strokeWidth={2} />
              )}
              <span>
                {gpsBusy
                  ? isAr
                    ? 'جاري التحديد…'
                    : 'Recherche GPS…'
                  : isAr
                    ? 'تحديد موقعي الحالي الآن'
                    : 'Utiliser ma position GPS actuelle'}
              </span>
            </button>

            <div>
              <label
                htmlFor="traitement-rue"
                className="mb-1 block text-xs font-bold text-ink"
              >
                {isAr ? 'الشارع / المكان' : 'Rue / repère'}
              </label>
              <input
                id="traitement-rue"
                type="text"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder={
                  isAr
                    ? 'اسم الشارع أو الحي…'
                    : 'Nom de la rue ou quartier…'
                }
                className={inputClass}
              />
            </div>

            <p className="flex min-h-4 items-center gap-1.5 text-xs font-medium text-muted">
              {geocoding && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {mapStatus ||
                (coordinates
                  ? isAr
                    ? 'الموقع مسجّل. يمكنك التعديل على الخريطة إذا لزم الأمر.'
                    : 'Position enregistrée. Ajustez sur la carte uniquement si besoin.'
                  : isAr
                    ? 'اضغط على الزر الأزرق أعلاه أو اختر من الخريطة.'
                    : 'Appuyez sur le bouton bleu ci-dessus ou choisissez sur la carte.')}
            </p>

            <button
              type="button"
              onClick={() => setShowMapAdjust((v) => !v)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-bold text-primary hover:bg-canvas-soft cursor-pointer"
            >
              <Crosshair className="h-4 w-4" />
              <span>
                {showMapAdjust
                  ? isAr
                    ? 'إخفاء الخريطة'
                    : 'Masquer la carte'
                  : isAr
                    ? 'تعديل النقطة على الخريطة'
                    : 'Ajuster sur la carte'}
              </span>
            </button>

            {showMapAdjust && (
              <div className="space-y-2.5 pt-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
                    <input
                      type="text"
                      value={mapSearch}
                      onChange={(e) => setMapSearch(e.target.value)}
                      placeholder={
                        isAr ? 'ابحث عن شارع…' : 'Chercher une rue à Alger…'
                      }
                      className={`${inputClass} min-h-11 ps-9`}
                    />
                    {mapSuggestions.length > 0 && (
                      <ul className="absolute inset-x-0 top-full z-[1100] mt-1 max-h-44 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface shadow-4">
                        {mapSuggestions.map((result) => (
                          <li key={result.placeId}>
                            <button
                              type="button"
                              onClick={() => handleSuggestionSelect(result)}
                              className="min-h-11 w-full px-3 py-2 text-start text-xs hover:bg-canvas-soft cursor-pointer"
                            >
                              <span className="block truncate font-semibold text-ink">
                                {result.shortName}
                              </span>
                              <span className="block truncate text-[11px] text-muted">
                                {result.displayName}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
                    {(
                      [
                        { id: 'plan', label: 'Plan' },
                        { id: 'hybrid', label: 'Hybride' },
                        { id: 'satellite', label: 'Sat' },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => setTileLayer(option.id)}
                        className={`min-h-9 rounded-lg px-2 text-xs font-semibold cursor-pointer ${
                          tileLayer === option.id
                            ? 'bg-primary text-white'
                            : 'text-muted hover:text-primary'
                        }`}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="h-48 overflow-hidden rounded-xl border border-line bg-canvas-soft">
                  <OsMap
                    ref={mapRef}
                    center={
                      coordinates ? [coordinates.lat, coordinates.lng] : ALGIERS_CENTER
                    }
                    zoom={coordinates ? 16 : 12}
                    minZoom={10}
                    markers={markers}
                    pickEnabled
                    onPick={handleMapPick}
                    tileLayer={tileLayer}
                    allowFullscreen
                    className="h-full w-full"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex min-h-10 items-center gap-2 text-xs text-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoFillStreet}
                      onChange={(e) => setAutoFillStreet(e.target.checked)}
                      className="h-4 w-4 accent-[var(--color-primary)]"
                    />
                    {isAr
                      ? 'كتابة الشارع تلقائياً'
                      : 'Remplir la rue automatiquement'}
                  </label>
                  {coordinates && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoordinates(undefined);
                        setPlaceId(undefined);
                        setMapStatus(null);
                      }}
                      className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-ruby hover:underline cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      {isAr ? 'مسح الموقع' : 'Effacer'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
};

