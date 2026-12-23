import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Upload,
  X,
  AlertCircle,
} from 'lucide-react';
import { ANOMALY_TYPES } from '../../data/anomaliesData';
import type { AnomalyRecord } from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { BeforeAfterSlider } from '../BeforeAfterSlider';
import { AuthImg } from '../ui';

interface CaTreatmentModalProps {
  record: AnomalyRecord;
  canTreat: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onClose: () => void;
  onTreated: (updated: AnomalyRecord) => void;
}

export const CaTreatmentModal: React.FC<CaTreatmentModalProps> = ({
  record,
  canTreat,
  darkMode,
  lang,
  onClose,
  onTreated,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChosen = (file: File | null | undefined) => {
    setErrorMsg(null);
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى اختيار ملف صورة صالح (JPEG, PNG, WebP).'
          : 'Veuillez sélectionner une image valide (JPEG, PNG ou WebP).'
      );
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleClearFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setErrorMsg(
        lang === 'ar'
          ? 'الصورة بعد المعالجة إلزامية لتأكيد الإنهاء.'
          : 'La photo APRÈS traitement est obligatoire.'
      );
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await api.treatAnomalyCa(record.id, selectedFile, comment);
      setConfirmed(true);
      onTreated(res.anomaly);
      window.setTimeout(() => {
        onClose();
      }, 900);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          lang === 'ar'
            ? 'تعذّر تسجيل المعالجة. يرجى المحاولة مجدداً.'
            : "Impossible d'enregistrer le traitement. Veuillez réessayer."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const typeMeta = ANOMALY_TYPES.find((t) => t.id === record.type);
  const canSubmitTreatment = record.status === 'untreated' && canTreat && !confirmed;
  const isTreated = record.status === 'treated' || confirmed;

  const mapsUrl = record.coordinates
    ? `https://www.google.com/maps?q=${record.coordinates.lat},${record.coordinates.lng}`
    : null;

  const surfaceCls = darkMode
    ? 'bg-[#0b1829] text-slate-100 border-slate-700/80'
    : 'bg-white text-slate-900 border-slate-200';
  const subtleCls = darkMode
    ? 'bg-[#0f2036] border-slate-700/70'
    : 'bg-slate-50 border-slate-200';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-500';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#040a14]/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ca-treat-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        dir={lang === 'ar' ? 'rtl' : 'ltr'}
        className={`flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden border shadow-2xl ${surfaceCls}`}
      >
        {/* Header */}
        <div
          className={`flex items-start justify-between gap-4 border-b px-5 py-4 ${
            darkMode ? 'border-slate-700/80' : 'border-slate-200'
          }`}
        >
          <div className="min-w-0">
            <p className={`font-mono text-[11px] font-semibold tracking-wider uppercase ${mutedCls}`}>
              {record.reference} · {record.commune} · {record.epic}
            </p>
            <h2 id="ca-treat-title" className="mt-1 text-lg font-bold tracking-tight">
              {isTreated
                ? lang === 'ar'
                  ? 'تفاصيل التبليغ المعالج'
                  : 'Détail du signalement traité'
                : record.status === 'untreated' && canTreat
                  ? lang === 'ar'
                    ? 'معالجة التبليغ (الصورة بعد المعالجة)'
                    : 'Traiter le signalement'
                  : lang === 'ar'
                    ? 'عرض التبليغ (قراءة فقط)'
                    : 'Consultation du signalement'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Fermer'}
            className={`border p-2 transition-colors ${
              darkMode
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Read-only metadata */}
          <div className={`grid gap-3 border p-4 text-sm sm:grid-cols-2 ${subtleCls}`}>
            <div>
              <p className={`text-[11px] font-medium uppercase ${mutedCls}`}>
                {lang === 'ar' ? 'الموقع' : 'Localisation'}
              </p>
              <p className="mt-0.5 font-medium">{record.location}</p>
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex items-center gap-1 font-mono text-xs text-sky-400 hover:underline"
                >
                  <MapPin className="h-3 w-3" />
                  {record.coordinates!.lat.toFixed(5)}, {record.coordinates!.lng.toFixed(5)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <div>
              <p className={`text-[11px] font-medium uppercase ${mutedCls}`}>
                {lang === 'ar' ? 'المجال / التاريخ' : 'Domaine · Date'}
              </p>
              <p className="mt-0.5 font-medium">
                {lang === 'ar'
                  ? record.domaineAr || typeMeta?.labelAr || record.type
                  : typeMeta?.labelFr || record.type}
              </p>
              <p className={`mt-0.5 font-mono text-xs tabular-nums ${mutedCls}`}>
                {record.reportedAt} · {record.priority}
              </p>
            </div>
            {record.notes && (
              <div className="sm:col-span-2">
                <p className={`text-[11px] font-medium uppercase ${mutedCls}`}>
                  {lang === 'ar' ? 'ملاحظات ميدانية' : 'Observations'}
                </p>
                <p className="mt-0.5 text-sm leading-relaxed opacity-90">{record.notes}</p>
              </div>
            )}
          </div>

          {/* Confirmed banner */}
          {confirmed && (
            <div className="flex items-center gap-2.5 border border-emerald-500/50 bg-emerald-500/15 px-4 py-3 text-sm font-medium text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'تم تسجيل المعالجة واعتمادها نهائياً.'
                  : 'Traitement enregistré et validé définitivement.'}
              </span>
            </div>
          )}

          {/* Already treated view (read-only Before/After) */}
          {record.status === 'treated' && !confirmed && (
            <div className="space-y-3">
              {record.photoBefore && record.photoAfter ? (
                <BeforeAfterSlider
                  beforeUrl={record.photoBefore}
                  afterUrl={record.photoAfter}
                  beforeLabel={lang === 'ar' ? 'قبل' : 'AVANT'}
                  afterLabel={lang === 'ar' ? 'بعد' : 'APRÈS'}
                />
              ) : (
                record.photoBefore && (
                  <div className="relative h-56 overflow-hidden border border-slate-700/60 bg-slate-950">
                    <AuthImg
                      src={record.photoBefore}
                      alt="Photo AVANT"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )
              )}
              <div className={`border px-4 py-3 text-sm ${subtleCls}`}>
                <div className="flex items-center gap-2 font-semibold text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>
                    {lang === 'ar'
                      ? 'تمت المعالجة والاعتماد'
                      : 'Traité et validé'}
                  </span>
                </div>
                <p className={`mt-1 text-xs ${mutedCls}`}>
                  {record.resolvedAt ? `${record.resolvedAt}` : ''}
                  {record.treatedByName ? ` · ${record.treatedByName}` : ''}
                </p>
                {record.validationComment && (
                  <p className="mt-2 text-sm opacity-90">{record.validationComment}</p>
                )}
              </div>
            </div>
          )}

          {/* In-progress read-only notice */}
          {record.status === 'in_progress' && (
            <div className="space-y-3">
              {record.photoBefore && (
                <div className="relative h-56 overflow-hidden border border-slate-700/60 bg-slate-950">
                  <AuthImg
                    src={record.photoBefore}
                    alt="Photo AVANT"
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute start-2.5 top-2.5 bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                    {lang === 'ar' ? 'قبل' : 'AVANT'}
                  </span>
                </div>
              )}
              <div className="flex items-start gap-2.5 border border-sky-500/40 bg-sky-500/10 px-4 py-3 text-xs leading-relaxed text-sky-300">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {lang === 'ar'
                    ? 'هذا التبليغ قيد المعالجة من طرف الفرق الميدانية. لا يمكن غلقه عبر فضاء المقاطعة (المعالجة تخص التبليغات غير المعالجة فقط).'
                    : 'Ce signalement est actuellement en cours de prise en charge. Le traitement direct depuis l’espace CA s’applique uniquement aux signalements non traités.'}
                </span>
              </div>
            </div>
          )}

          {/* Read-only untreated (when canTreat is false) */}
          {record.status === 'untreated' && !canTreat && record.photoBefore && (
            <div className="relative h-56 overflow-hidden border border-slate-700/60 bg-slate-950">
              <AuthImg
                src={record.photoBefore}
                alt="Photo AVANT"
                className="h-full w-full object-cover"
              />
              <span className="absolute start-2.5 top-2.5 bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                {lang === 'ar' ? 'قبل' : 'AVANT'}
              </span>
            </div>
          )}

          {/* Treatment Form (strictly untreated + canTreat) */}
          {canSubmitTreatment && (
            <form id="ca-treat-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {/* Show Before/After slider live once photo APRÈS is chosen; otherwise show Photo AVANT */}
              {record.photoBefore && previewUrl ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-semibold uppercase ${mutedCls}`}>
                      {lang === 'ar'
                        ? 'معاينة قبل / بعد'
                        : 'Aperçu comparatif AVANT / APRÈS'}
                    </span>
                    <button
                      type="button"
                      onClick={handleClearFile}
                      className="text-xs font-medium text-sky-400 hover:underline"
                    >
                      {lang === 'ar' ? 'تغيير الصورة' : 'Changer la photo'}
                    </button>
                  </div>
                  <BeforeAfterSlider
                    beforeUrl={record.photoBefore}
                    afterUrl={previewUrl}
                    beforeLabel={lang === 'ar' ? 'قبل' : 'AVANT'}
                    afterLabel={lang === 'ar' ? 'بعد' : 'APRÈS'}
                  />
                </div>
              ) : (
                <>
                  {record.photoBefore && (
                    <div className="relative h-52 overflow-hidden border border-slate-700/60 bg-slate-950">
                      <AuthImg
                        src={record.photoBefore}
                        alt="Photo AVANT"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute start-2.5 top-2.5 bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                        {lang === 'ar' ? 'الصورة قبل (للقراءة فقط)' : 'Photo AVANT (lecture seule)'}
                      </span>
                    </div>
                  )}

                  {/* Upload / Camera Dropzone */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragging(true);
                    }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragging(false);
                      handleFileChosen(e.dataTransfer.files?.[0]);
                    }}
                    className={`border border-dashed p-5 text-center transition-colors ${
                      isDragging
                        ? 'border-emerald-400 bg-emerald-500/10'
                        : darkMode
                          ? 'border-slate-600 bg-[#0f2036]/70'
                          : 'border-slate-300 bg-slate-50'
                    }`}
                  >
                    <Upload className={`mx-auto h-6 w-6 ${mutedCls}`} />
                    <p className="mt-2 text-sm font-semibold">
                      {lang === 'ar'
                        ? 'أضف الصورة بعد المعالجة (إلزامية) *'
                        : 'Ajouter la photo APRÈS traitement (obligatoire) *'}
                    </p>
                    <p className={`mt-1 text-xs ${mutedCls}`}>
                      {lang === 'ar'
                        ? 'صيغ مقبولة: JPEG, PNG, WebP'
                        : 'Formats acceptés : JPEG, PNG, WebP — validation immédiate'}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="inline-flex items-center gap-2 border border-emerald-500/60 bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500"
                      >
                        <Camera className="h-3.5 w-3.5" />
                        {lang === 'ar' ? 'التقاط صورة' : 'Prendre une photo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`inline-flex items-center gap-2 border px-3.5 py-2 text-xs font-semibold transition-colors ${
                          darkMode
                            ? 'border-slate-600 bg-slate-800/80 text-slate-100 hover:bg-slate-700'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <Upload className="h-3.5 w-3.5" />
                        {lang === 'ar' ? 'اختيار من الجهاز' : 'Importer une image'}
                      </button>
                    </div>
                  </div>
                </>
              )}

              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleFileChosen(e.target.files?.[0])}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleFileChosen(e.target.files?.[0])}
              />

              {/* Optional Comment */}
              <div>
                <label
                  htmlFor="ca-treat-comment"
                  className={`block text-xs font-semibold uppercase ${mutedCls}`}
                >
                  {lang === 'ar'
                    ? 'تعليق (اختياري)'
                    : 'Commentaire (facultatif)'}
                </label>
                <textarea
                  id="ca-treat-comment"
                  rows={2}
                  maxLength={500}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={
                    lang === 'ar'
                      ? 'تفاصيل التدخل المنجز...'
                      : "Précisions sur l'intervention réalisée..."
                  }
                  className={`mt-1.5 w-full border px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none ${
                    darkMode
                      ? 'border-slate-700 bg-[#0f2036] text-slate-100 placeholder:text-slate-500'
                      : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>

              {errorMsg && (
                <div className="flex items-start gap-2 border border-red-500/50 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </form>
          )}
        </div>

        {/* Footer */}
        <div
          className={`flex items-center justify-end gap-2.5 border-t px-5 py-3.5 ${
            darkMode
              ? 'border-slate-700/80 bg-[#081322]'
              : 'border-slate-200 bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={`border px-4 py-2 text-xs font-semibold transition-colors ${
              darkMode
                ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
            }`}
          >
            {lang === 'ar' ? 'إغلاق' : 'Fermer'}
          </button>
          {canSubmitTreatment && (
            <button
              type="submit"
              form="ca-treat-form"
              disabled={!selectedFile || submitting}
              className="inline-flex items-center gap-2 border border-emerald-500/60 bg-emerald-600 px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting
                ? lang === 'ar'
                  ? 'جاري التسجيل...'
                  : 'Enregistrement...'
                : lang === 'ar'
                  ? 'تأكيد المعالجة'
                  : 'Marquer traité'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
