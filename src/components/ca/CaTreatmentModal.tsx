import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Image as ImageIcon,
  Info,
  MapPin,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES } from '../../data/anomaliesData';
import { ANOMALY_DOMAINS } from '../../data/anomalyTaxonomy';
import { useAuth } from '../../context/AuthContext';
import type { AnomalyRecord } from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { canRoleQualifyInterception } from '../../utils/qualifyPolicy';
import { BeforeAfterSlider } from '../BeforeAfterSlider';
import { QualifyInterceptionModal } from '../QualifyInterceptionModal';
import { AuthImg } from '../ui';
import { buildAnomalyReadModel, getEpicColorClasses } from '../direction/directionHelpers';

interface CaTreatmentModalProps {
  record: AnomalyRecord;
  canTreat: boolean;
  canViewHistory?: boolean;
  isPreview?: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onClose: () => void;
  onTreated: (updated: AnomalyRecord) => void;
  onQualified?: (updated: AnomalyRecord) => void | Promise<void>;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export const CaTreatmentModal: React.FC<CaTreatmentModalProps> = ({
  record,
  canTreat,
  isPreview = false,
  darkMode,
  lang,
  onClose,
  onTreated,
  onQualified,
}) => {
  const { user, settings } = useAuth();
  const isAr = lang === 'ar';
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [qualifyOpen, setQualifyOpen] = useState(false);

  const canQualifyThis = Boolean(
    canRoleQualifyInterception(user?.role, settings) &&
      (record.reportNature ?? 'signalement') === 'interception' &&
      record.status !== 'treated' &&
      (user?.role === 'admin' || record.validationStatus !== 'valide')
  );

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
        isAr
          ? 'يرجى اختيار ملف صورة صالح (JPEG، PNG، WebP).'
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
        isAr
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
      }, 950);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          isAr
            ? 'تعذّر تسجيل المعالجة. يرجى المحاولة مجدداً.'
            : "Impossible d'enregistrer le traitement. Veuillez réessayer."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const readModel = buildAnomalyReadModel(record, ANOMALY_DOMAINS, ANOMALY_TYPES, isAr);
  const epicTone = getEpicColorClasses(record.epic, darkMode);
  const isOpen = record.status === 'untreated' || record.status === 'in_progress';
  const canSubmitTreatment = isOpen && canTreat && !confirmed;
  const isTreated = record.status === 'treated' || confirmed;

  const mapsUrl = readModel.mapsUrl;

  const surfaceCls = darkMode
    ? 'bg-[#0b1829] text-slate-100 border-slate-700/80'
    : 'bg-white text-slate-900 border-slate-200';
  const subtleCls = darkMode
    ? 'bg-[#0f2036] border-slate-700/70'
    : 'bg-slate-50 border-slate-200';
  const borderCls = darkMode ? 'border-slate-700/80' : 'border-[#e1e7f0]';
  const photoFrameCls = darkMode
    ? 'border-slate-700/70 bg-slate-950'
    : 'border-[#dce4f0] bg-[#eef2f8]';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-500';
  const linkCls = darkMode
    ? 'text-sky-400 hover:text-sky-300'
    : 'text-[#0b3a8f] hover:text-sky-800';

  const statusBadge = () => {
    if (record.status === 'treated' || confirmed) {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            darkMode
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800'
          }`}
        >
          <CheckCircle2 className="h-3 w-3" />
          {isAr ? 'معالج' : 'Traité'}
        </span>
      );
    }
    if (record.status === 'in_progress') {
      return (
        <span
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            darkMode
              ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
              : 'border-sky-200 bg-sky-50 text-sky-800'
          }`}
        >
          <Clock className="h-3 w-3" />
          {isAr ? 'قيد المعالجة' : 'En cours'}
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
          darkMode
            ? 'border-red-500/40 bg-red-500/15 text-red-300'
            : 'border-red-200 bg-red-50 text-red-700'
        }`}
      >
        <AlertCircle className="h-3 w-3" />
        {isAr ? 'غير معالج' : 'Non traité'}
      </span>
    );
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="ca-backdrop-in fixed inset-0 z-[110] flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ca-treat-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className={`ca-enter flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border shadow-2xl sm:rounded-2xl ${surfaceCls}`}
      >
        {/* Header */}
        <div className={`flex items-start justify-between gap-4 border-b px-5 py-4 ${borderCls}`}>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wide ${epicTone.badge}`}
              >
                {readModel.epicLabel}
              </span>
              <span className={`text-xs font-semibold ${mutedCls}`}>{record.commune}</span>
              {statusBadge()}
            </div>
            <h2 id="ca-treat-title" className="text-lg font-bold tracking-tight">
              {isTreated
                ? isAr
                  ? 'تفاصيل التبليغ المعالج'
                  : 'Détail du signalement traité'
                : canSubmitTreatment
                  ? isAr
                    ? 'معالجة التبليغ وإضافة صورة بعد التدخل'
                    : 'Traiter le signalement'
                  : isAr
                    ? 'عرض التبليغ (قراءة فقط)'
                    : 'Consultation du signalement'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label={isAr ? 'إغلاق' : 'Fermer'}
            className={`cursor-pointer rounded-lg border p-2 transition-colors ${
              darkMode
                ? 'border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-white'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {/* Preview read-only notice */}
          {isPreview && isOpen && (
            <div
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed ${
                darkMode
                  ? 'border-amber-400/40 bg-amber-500/10 text-amber-200'
                  : 'border-amber-300 bg-amber-50 text-amber-900'
              }`}
            >
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                {isAr
                  ? 'وضع المعاينة الإداري (قراءة فقط). يمكن لمسؤول المقاطعة الإدارية إضافة صورة بعد المعالجة وإغلاق هذا التبليغ.'
                  : "Mode aperçu administrateur (lecture seule). Le compte Responsable CA peut ajouter la photo APRÈS et clôturer ce signalement."}
              </span>
            </div>
          )}

          {/* Read-only metadata */}
          <div className={`grid gap-3 rounded-xl border p-4 text-sm sm:grid-cols-2 ${subtleCls}`}>
            <div>
              <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedCls}`}>
                {isAr ? 'الموقع' : 'Localisation'}
              </p>
              <p dir="auto" className="mt-0.5 font-medium leading-snug">
                {record.location || '—'}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                {mapsUrl && readModel.gpsLabel && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className={`inline-flex items-center gap-1 font-mono text-xs tabular-nums hover:underline ${linkCls}`}
                  >
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    {readModel.gpsLabel}
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                )}
                {readModel.safeSourceUrl && (
                  <a
                    href={readModel.safeSourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex items-center gap-1 text-xs font-semibold hover:underline ${linkCls}`}
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>{isAr ? 'رابط المنشور' : 'Lien source'}</span>
                  </a>
                )}
              </div>
            </div>
            <div>
              <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedCls}`}>
                {isAr ? 'المجال · النوع الفرعي' : 'Domaine · Sous-type'}
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-sm leading-snug">
                <span dir="auto" className={mutedCls}>
                  {readModel.domainLabel}
                </span>
                {readModel.subTypeLabel && (
                  <>
                    <span aria-hidden="true" className={mutedCls}>·</span>
                    <span dir="auto" className="font-bold">
                      {readModel.subTypeLabel}
                    </span>
                  </>
                )}
              </div>
              <p className={`mt-1 text-xs tabular-nums ${mutedCls}`}>
                <span>{readModel.dateLabel}</span>
                {record.priority && (
                  <>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span
                      className={`font-semibold uppercase ${
                        record.priority === 'critique'
                          ? darkMode
                            ? 'text-rose-400'
                            : 'text-rose-700'
                          : record.priority === 'haute'
                            ? darkMode
                              ? 'text-amber-400'
                              : 'text-amber-700'
                            : ''
                      }`}
                    >
                      {record.priority}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          {canQualifyThis && (
            <>
              <button
                type="button"
                onClick={() => setQualifyOpen(true)}
                className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-extrabold text-white shadow-sm hover:bg-amber-500 cursor-pointer"
              >
                <Crosshair className="h-4 w-4 shrink-0" />
                <span>
                  {isAr ? 'توثيق الرصد (صورة قبل + GPS)' : 'Capter l’interception'}
                </span>
              </button>
              {qualifyOpen && (
                <QualifyInterceptionModal
                  anomaly={record}
                  settings={settings}
                  darkMode={darkMode}
                  onClose={() => setQualifyOpen(false)}
                  onQualified={async (updated) => {
                    setQualifyOpen(false);
                    if (onQualified) {
                      await onQualified(updated);
                    }
                  }}
                />
              )}
            </>
          )}

          {/* Confirmed banner */}
          {confirmed && (
            <div
              className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-semibold ${
                darkMode
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>
                {isAr
                  ? 'تم تسجيل المعالجة واعتمادها نهائياً.'
                  : 'Traitement enregistré et validé définitivement.'}
              </span>
            </div>
          )}

          {/* Already treated view (read-only Before/After) */}
          {record.status === 'treated' && !confirmed && (
            <div className="space-y-3">
              {record.photoBefore && record.photoAfter ? (
                <div className={`overflow-hidden rounded-xl border ${photoFrameCls}`}>
                  <BeforeAfterSlider
                    beforeUrl={record.photoBefore}
                    afterUrl={record.photoAfter}
                    beforeLabel={isAr ? 'قبل' : 'AVANT'}
                    afterLabel={isAr ? 'بعد' : 'APRÈS'}
                  />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {record.photoBefore && (
                    <div className={`relative h-52 overflow-hidden rounded-xl border ${photoFrameCls}`}>
                      <AuthImg
                        src={record.photoBefore}
                        alt="Photo AVANT"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute start-2.5 top-2.5 rounded bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                        {isAr ? 'قبل' : 'AVANT'}
                      </span>
                    </div>
                  )}
                  {record.photoAfter && (
                    <div className={`relative h-52 overflow-hidden rounded-xl border ${photoFrameCls}`}>
                      <AuthImg
                        src={record.photoAfter}
                        alt="Photo APRÈS"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute start-2.5 top-2.5 rounded bg-emerald-700/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                        {isAr ? 'بعد' : 'APRÈS'}
                      </span>
                    </div>
                  )}
                </div>
              )}
              <div className={`rounded-xl border px-4 py-3 text-sm ${subtleCls}`}>
                <div
                  className={`flex items-center gap-2 font-semibold ${
                    darkMode ? 'text-emerald-400' : 'text-emerald-700'
                  }`}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{isAr ? 'تمت المعالجة والاعتماد' : 'Traité et validé'}</span>
                </div>
                <p className={`mt-1 text-xs ${mutedCls}`}>
                  {record.resolvedAt ? `${record.resolvedAt}` : ''}
                  {record.treatedByName ? ` · ${record.treatedByName}` : ''}
                </p>
                {record.validationComment && (
                  <p className="mt-2 text-sm leading-relaxed opacity-90">
                    {record.validationComment}
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Read-only open record (when canTreat is false) */}
          {isOpen && !canTreat && record.photoBefore && (
            <div className={`relative h-56 overflow-hidden rounded-xl border ${photoFrameCls}`}>
              <AuthImg
                src={record.photoBefore}
                alt="Photo AVANT"
                className="h-full w-full object-cover"
              />
              <span className="absolute start-2.5 top-2.5 rounded bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                {isAr ? 'قبل' : 'AVANT'}
              </span>
            </div>
          )}

          {/* Treatment Form (untreated OR in_progress + canTreat) */}
          {canSubmitTreatment && (
            <form
              id="ca-treat-form"
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4"
            >
              {/* 2-step compact indicator */}
              <div className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs ${subtleCls}`}>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                      selectedFile
                        ? 'bg-emerald-600 text-white'
                        : darkMode
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-[#0b3a8f] text-white'
                    }`}
                  >
                    {selectedFile ? '✓' : '1'}
                  </span>
                  <span className="font-semibold">
                    {isAr ? 'إضافة صورة بعد المعالجة' : 'Photo APRÈS'}
                  </span>
                </div>
                <div className={`h-px flex-1 ${darkMode ? 'bg-slate-700' : 'bg-slate-300'}`} />
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold ${
                      selectedFile
                        ? darkMode
                          ? 'bg-emerald-500/25 text-emerald-300'
                          : 'bg-emerald-600 text-white'
                        : darkMode
                          ? 'bg-slate-800 text-slate-400'
                          : 'bg-slate-200 text-slate-500'
                    }`}
                  >
                    2
                  </span>
                  <span className={`font-semibold ${selectedFile ? '' : mutedCls}`}>
                    {isAr ? 'تأكيد وإغلاق' : 'Validation immédiate'}
                  </span>
                </div>
              </div>

              {/* Chosen Preview (fixed: renders even when photoBefore is missing!) */}
              {previewUrl && selectedFile ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`text-xs font-semibold uppercase tracking-wide ${mutedCls}`}>
                      {record.photoBefore
                        ? isAr
                          ? 'معاينة قبل / بعد'
                          : 'Aperçu comparatif AVANT / APRÈS'
                        : isAr
                          ? 'معاينة الصورة بعد المعالجة'
                          : 'Aperçu de la photo APRÈS'}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                          darkMode
                            ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <RefreshCw className="h-3 w-3" />
                        {isAr ? 'تغيير' : 'Remplacer'}
                      </button>
                      <button
                        type="button"
                        onClick={handleClearFile}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                          darkMode
                            ? 'border-red-500/40 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                            : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                        }`}
                      >
                        <Trash2 className="h-3 w-3" />
                        {isAr ? 'حذف' : 'Retirer'}
                      </button>
                    </div>
                  </div>

                  {record.photoBefore ? (
                    <div className={`overflow-hidden rounded-xl border ${photoFrameCls}`}>
                      <BeforeAfterSlider
                        beforeUrl={record.photoBefore}
                        afterUrl={previewUrl}
                        beforeLabel={isAr ? 'قبل' : 'AVANT'}
                        afterLabel={isAr ? 'بعد' : 'APRÈS'}
                      />
                    </div>
                  ) : (
                    <div
                      className={`relative h-60 overflow-hidden rounded-xl border ${
                        darkMode
                          ? 'border-emerald-500/40 bg-slate-950'
                          : 'border-emerald-300 bg-[#eef2f8]'
                      }`}
                    >
                      <img
                        src={previewUrl}
                        alt={isAr ? 'الصورة بعد المعالجة' : 'Aperçu photo APRÈS'}
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute start-2.5 top-2.5 rounded bg-emerald-700/90 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                        {isAr ? 'بعد' : 'APRÈS'}
                      </span>
                    </div>
                  )}

                  <div
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs ${
                      darkMode
                        ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    }`}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2 font-medium">
                      <ImageIcon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{selectedFile.name}</span>
                    </span>
                    <span className="shrink-0 font-mono tabular-nums opacity-80">
                      {formatFileSize(selectedFile.size)}
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  {record.photoBefore && (
                    <div className={`relative h-48 overflow-hidden rounded-xl border ${photoFrameCls}`}>
                      <AuthImg
                        src={record.photoBefore}
                        alt="Photo AVANT"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute start-2.5 top-2.5 rounded bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase">
                        {isAr ? 'الصورة قبل (للقراءة فقط)' : 'Photo AVANT'}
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
                    className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                      isDragging
                        ? darkMode
                          ? 'border-emerald-400 bg-emerald-500/10'
                          : 'border-emerald-600 bg-emerald-50'
                        : darkMode
                          ? 'border-slate-600 bg-[#0f2036]/70 hover:border-slate-500'
                          : 'border-slate-300 bg-slate-50 hover:border-slate-400'
                    }`}
                  >
                    <div
                      className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full ${
                        darkMode ? 'bg-slate-800 text-emerald-400' : 'bg-white text-emerald-700 shadow-xs'
                      }`}
                    >
                      <Camera className="h-5 w-5" />
                    </div>
                    <p className="mt-3 text-sm font-bold">
                      {isAr
                        ? 'أضف الصورة بعد المعالجة (إلزامية) *'
                        : 'Ajouter la photo APRÈS traitement *'}
                    </p>
                    <p className={`mt-1 text-xs ${mutedCls}`}>
                      {isAr
                        ? 'اسحب وأفلت الصورة هنا أو اختر أحد الخيارات (JPEG، PNG، WebP)'
                        : 'Glissez-déposez une image ici ou utilisez un bouton ci-dessous (JPEG, PNG, WebP)'}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => cameraInputRef.current?.click()}
                        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white transition-colors hover:bg-emerald-500"
                      >
                        <Camera className="h-4 w-4" />
                        {isAr ? 'التقاط صورة' : 'Prendre une photo'}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-4 text-xs font-semibold transition-colors ${
                          darkMode
                            ? 'border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700'
                            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-100'
                        }`}
                      >
                        <Upload className="h-4 w-4" />
                        {isAr ? 'اختيار من الجهاز' : 'Importer une image'}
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
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="ca-treat-comment"
                    className={`text-xs font-semibold uppercase tracking-wide ${mutedCls}`}
                  >
                    {isAr ? 'تعليق (اختياري)' : 'Commentaire (facultatif)'}
                  </label>
                  <span className={`font-mono text-[10px] tabular-nums ${mutedCls}`}>
                    {comment.length}/500
                  </span>
                </div>
                <textarea
                  id="ca-treat-comment"
                  rows={2}
                  maxLength={500}
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder={
                    isAr
                      ? 'تفاصيل التدخل المنجز...'
                      : "Précisions sur l'intervention réalisée..."
                  }
                  className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm transition focus:border-emerald-500 focus:outline-none ${
                    darkMode
                      ? 'border-slate-700 bg-[#0f2036] text-slate-100 placeholder:text-slate-500'
                      : 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400'
                  }`}
                />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                    darkMode
                      ? 'border-red-500/50 bg-red-500/10 text-red-300'
                      : 'border-red-200 bg-red-50 text-red-700'
                  }`}
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </form>
          )}

        </div>

        {/* Footer */}
        <div
          className={`flex items-center justify-end gap-2.5 border-t px-5 py-3.5 ${borderCls} ${
            darkMode ? 'bg-[#081322]' : 'bg-slate-50'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={`min-h-10 cursor-pointer rounded-lg border px-4 text-xs font-semibold transition-colors ${
              darkMode
                ? 'border-slate-700 text-slate-200 hover:bg-slate-800'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            {isAr ? 'إغلاق' : 'Fermer'}
          </button>
          {canSubmitTreatment && (
            <button
              type="submit"
              form="ca-treat-form"
              disabled={!selectedFile || submitting}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-5 text-xs font-bold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" />
              {submitting
                ? isAr
                  ? 'جاري التسجيل...'
                  : 'Enregistrement...'
                : isAr
                  ? 'تأكيد المعالجة'
                  : 'Marquer traité'}
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
