import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  Crosshair,
  Loader2,
  MapPin,
  Send,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { AnomalyRecord, AppSettings } from '../types/anomaly';
import { api, ApiError } from '../utils/api';
import {
  extractExifGps,
  readImageAsCompressedDataUrl,
} from '../utils/imageUpload';
import {
  formatOsmStreet,
  isInAlgiers,
  reverseGeocodeOsm,
} from '../utils/osm';
import { DualPhotoPicker } from './scooter/DualPhotoPicker';
import { AuthImg } from './ui';

interface QualifyInterceptionModalProps {
  anomaly: AnomalyRecord;
  settings?: AppSettings | null;
  darkMode?: boolean;
  onClose: () => void;
  onQualified: (updated: AnomalyRecord) => void | Promise<void>;
}

export const QualifyInterceptionModal: React.FC<QualifyInterceptionModalProps> = ({
  anomaly,
  settings = null,
  darkMode = false,
  onClose,
  onQualified,
}) => {
  const { lang, dir } = useI18n();
  const isAr = lang === 'ar';
  const requireBeforePhoto = settings?.requireBeforePhoto !== false;

  const existingBeforeUrl =
    anomaly.photosAvant?.[0]?.url || anomaly.photoBefore || '';

  const [photoBefore, setPhotoBefore] = useState<string>('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | undefined>(
    anomaly.coordinates
  );
  const [placeId, setPlaceId] = useState<string | undefined>(anomaly.placeId);
  const [location, setLocation] = useState<string>(anomaly.location || '');
  const [notes, setNotes] = useState<string>('');
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string | null>(
    anomaly.coordinates
      ? `${anomaly.coordinates.lat.toFixed(5)}, ${anomaly.coordinates.lng.toFixed(5)}`
      : null
  );
  const [manualLat, setManualLat] = useState(
    anomaly.coordinates ? String(anomaly.coordinates.lat) : ''
  );
  const [manualLng, setManualLng] = useState(
    anomaly.coordinates ? String(anomaly.coordinates.lng) : ''
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [busy, onClose]);

  const applyCoordinates = async (lat: number, lng: number) => {
    setCoords({ lat, lng });
    setManualLat(lat.toFixed(6));
    setManualLng(lng.toFixed(6));
    setPlaceId(`osm:${lat.toFixed(6)},${lng.toFixed(6)}`);
    setGpsStatus(
      isAr
        ? `تم تحديد GPS (${lat.toFixed(5)}, ${lng.toFixed(5)}) · قراءة العنوان…`
        : `GPS détecté (${lat.toFixed(5)}, ${lng.toFixed(5)}) · lecture de la rue…`
    );
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const street = formatOsmStreet(reverse);
      if (street && !location.trim()) {
        setLocation(street);
      }
      setGpsStatus(
        street
          ? isAr
            ? `GPS جاهز · ${street}`
            : `GPS prêt · ${street}`
          : `${lat.toFixed(5)}, ${lng.toFixed(5)}`
      );
    } catch {
      setGpsStatus(`${lat.toFixed(5)}, ${lng.toFixed(5)}`);
    }
  };

  const handleLocate = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError(
        isAr
          ? 'المتصفح لا يدعم تحديد الموقع GPS.'
          : 'La géolocalisation GPS n’est pas disponible sur cet appareil.'
      );
      return;
    }
    setGpsBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsBusy(false);
        void applyCoordinates(pos.coords.latitude, pos.coords.longitude);
      },
      () => {
        setGpsBusy(false);
        setError(
          isAr
            ? 'تعذر الحصول على موقع GPS. يمكنك إدخال الإحداثيات يدوياً.'
            : 'GPS indisponible. Autorisez la localisation ou saisissez les coordonnées manuellement.'
        );
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  const handleManualApply = () => {
    setError(null);
    const lat = Number.parseFloat(manualLat.replace(',', '.'));
    const lng = Number.parseFloat(manualLng.replace(',', '.'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !isInAlgiers({ lat, lng })) {
      setError(
        isAr
          ? 'يرجى إدخال إحداثيات صالحة داخل ولاية الجزائر.'
          : 'Veuillez saisir des coordonnées valides dans la Wilaya d’Alger.'
      );
      return;
    }
    void applyCoordinates(lat, lng);
  };

  const handleFileSelected = async (file: File) => {
    setError(null);
    try {
      const [compressed, exifGps] = await Promise.all([
        readImageAsCompressedDataUrl(file, 1280, 0.82),
        extractExifGps(file),
      ]);
      setPhotoBefore(compressed);
      if (!coords && exifGps && isInAlgiers(exifGps)) {
        void applyCoordinates(exifGps.lat, exifGps.lng);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر قراءة الصورة.'
            : 'Impossible de lire cette photo.'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (requireBeforePhoto && !photoBefore && !existingBeforeUrl) {
      setError(
        isAr
          ? 'صورة "قبل" إجبارية لتوثيق الرصد.'
          : 'Ajoutez la photo AVANT pour capter cette interception.'
      );
      return;
    }

    let effectiveCoords = coords;
    if (!effectiveCoords && manualLat.trim() && manualLng.trim()) {
      const lat = Number.parseFloat(manualLat.replace(',', '.'));
      const lng = Number.parseFloat(manualLng.replace(',', '.'));
      if (Number.isFinite(lat) && Number.isFinite(lng) && isInAlgiers({ lat, lng })) {
        effectiveCoords = { lat, lng };
      }
    }

    if (!effectiveCoords) {
      setError(
        isAr
          ? 'إحداثيات GPS إجبارية لتحويل الرصد إلى بلاغ.'
          : 'La position GPS est obligatoire pour transformer cette interception en signalement.'
      );
      return;
    }

    setBusy(true);
    try {
      const res = await api.qualifyInterception(anomaly.id, {
        coordinates: effectiveCoords,
        placeId: placeId ?? `osm:${effectiveCoords.lat.toFixed(6)},${effectiveCoords.lng.toFixed(6)}`,
        location: location.trim() || undefined,
        notes: notes.trim() || undefined,
        photoBefore: photoBefore || undefined,
      });
      await onQualified(res.anomaly);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : isAr
              ? 'تعذر تحويل الرصد إلى بلاغ.'
              : 'Impossible de capter cette interception.'
      );
    } finally {
      setBusy(false);
    }
  };

  const panelClass = darkMode
    ? 'border-white/15 bg-[#0b1b33] text-slate-50'
    : 'border-line bg-surface text-ink';
  const subBoxClass = darkMode
    ? 'border-white/10 bg-white/[0.04]'
    : 'border-line bg-canvas-soft';
  const inputClass = darkMode
    ? 'border-white/15 bg-slate-900/70 text-slate-100 placeholder:text-slate-400 focus:border-amber-400'
    : 'border-line bg-surface text-ink placeholder:text-muted/70 focus:border-amber';
  const mutedClass = darkMode ? 'text-slate-400' : 'text-muted';

  return createPortal(
    <div
      dir={dir}
      role="dialog"
      aria-modal="true"
      aria-labelledby="qualify-interception-title"
      className="fixed inset-0 z-[1350] flex items-end justify-center bg-slate-950/65 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className={`flex max-h-[92dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:rounded-2xl ${panelClass}`}
      >
        <header
          className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${
            darkMode ? 'border-white/10' : 'border-line'
          }`}
        >
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-amber-500">
              <Crosshair className="h-3.5 w-3.5" />
              <span>{anomaly.reference}</span>
            </div>
            <h2
              id="qualify-interception-title"
              className="mt-0.5 text-base font-extrabold"
            >
              {isAr ? 'توثيق رصد الشبكات الاجتماعية' : 'Capter l’interception'}
            </h2>
            <p className={`mt-0.5 text-xs ${mutedClass}`}>
              {isAr
                ? 'أضف صورة قبل + GPS لتحويل هذا الرصد إلى بلاغ غير معالج.'
                : 'Ajoutez la photo AVANT et la position GPS pour convertir ce point en signalement non traité.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={isAr ? 'إغلاق' : 'Fermer'}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl hover:bg-amber-500/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-ruby/35 bg-ruby/10 px-3 py-2.5 text-xs font-semibold text-ruby"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Photo AVANT */}
          <div className="space-y-2">
            <label className="flex items-center justify-between gap-2 text-xs font-extrabold">
              <span className="inline-flex items-center gap-1.5">
                <Camera className="h-3.5 w-3.5 text-amber-500" />
                <span>{isAr ? '1. صورة قبل' : '1. Photo AVANT'}</span>
              </span>
              {requireBeforePhoto && !existingBeforeUrl && (
                <span className="text-[11px] font-semibold text-ruby">
                  {isAr ? 'إجبارية' : 'Obligatoire'}
                </span>
              )}
            </label>
            <DualPhotoPicker
              hasPhoto={Boolean(photoBefore || existingBeforeUrl)}
              variant="amber"
              readyText={
                isAr
                  ? 'صورة قبل جاهزة ✓ (اضغط للتغيير)'
                  : 'Photo AVANT prête ✓ (appuyer pour remplacer)'
              }
              cameraLabel={isAr ? 'التقاط صورة' : 'Prendre une photo'}
              galleryLabel={isAr ? 'اختيار ملف' : 'Choisir une image'}
              onFileSelected={(file) => void handleFileSelected(file)}
            />
            {(photoBefore || existingBeforeUrl) && (
              <div className="relative overflow-hidden rounded-xl border border-amber-500/30">
                <AuthImg
                  src={photoBefore || existingBeforeUrl}
                  alt={isAr ? 'معاينة صورة قبل' : 'Aperçu photo AVANT'}
                  className="h-40 w-full object-cover"
                />
                {photoBefore && (
                  <button
                    type="button"
                    onClick={() => setPhotoBefore('')}
                    aria-label={isAr ? 'حذف الصورة' : 'Retirer la photo'}
                    className="absolute end-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-950/75 text-white hover:bg-slate-950 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* GPS & Adresse */}
          <div className={`space-y-2.5 rounded-xl border p-3.5 ${subBoxClass}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                <MapPin className="h-3.5 w-3.5 text-emerald-500" />
                <span>{isAr ? '2. إحداثيات GPS والعنوان' : '2. Position GPS & adresse'}</span>
              </span>
              <button
                type="button"
                onClick={handleLocate}
                disabled={gpsBusy}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-bold text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
              >
                {gpsBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Crosshair className="h-3.5 w-3.5" />
                )}
                <span>{isAr ? 'موقعي الآن' : 'Ma position'}</span>
              </button>
            </div>

            {gpsStatus && (
              <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
                {gpsStatus}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                dir="ltr"
                inputMode="decimal"
                value={manualLat}
                onChange={(e) => setManualLat(e.target.value)}
                onBlur={() => {
                  if (manualLat && manualLng) handleManualApply();
                }}
                placeholder="Latitude (ex. 36.7538)"
                className={`min-h-10 rounded-lg border px-2.5 text-xs focus:outline-none ${inputClass}`}
              />
              <input
                type="text"
                dir="ltr"
                inputMode="decimal"
                value={manualLng}
                onChange={(e) => setManualLng(e.target.value)}
                onBlur={() => {
                  if (manualLat && manualLng) handleManualApply();
                }}
                placeholder="Longitude (ex. 3.0588)"
                className={`min-h-10 rounded-lg border px-2.5 text-xs focus:outline-none ${inputClass}`}
              />
            </div>

            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder={isAr ? 'العنوان / الشارع…' : 'Adresse / repère précis…'}
              className={`min-h-10 w-full rounded-lg border px-3 text-xs focus:outline-none ${inputClass}`}
            />
          </div>

          {/* Note optionnelle */}
          <div>
            <label
              htmlFor="qualify-notes-input"
              className="mb-1 block text-xs font-extrabold"
            >
              {isAr ? 'ملاحظة (اختياري)' : 'Observation (optionnel)'}
            </label>
            <textarea
              id="qualify-notes-input"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isAr
                  ? 'تفاصيل إضافية حول الموقع…'
                  : 'Précisions terrain avant traitement…'
              }
              className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none ${inputClass}`}
            />
          </div>
        </div>

        <footer
          className={`flex items-center justify-end gap-2 border-t px-5 py-3.5 ${
            darkMode ? 'border-white/10' : 'border-line'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className={`min-h-10 rounded-xl border px-4 text-xs font-bold cursor-pointer ${
              darkMode
                ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                : 'border-line bg-canvas-soft text-ink hover:bg-surface'
            }`}
          >
            {isAr ? 'إلغاء' : 'Annuler'}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-extrabold text-white shadow-sm hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>
              {isAr ? 'تحويل إلى بلاغ غير معالج' : 'Capté → Signalement non traité'}
            </span>
          </button>
        </footer>
      </form>
    </div>,
    document.body
  );
};
