import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  History,
  Image as ImageIcon,
  Info,
  MapPin,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ANOMALY_TYPES } from '../../data/anomaliesData';
import type { AnomalyRecord } from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { BeforeAfterSlider } from '../BeforeAfterSlider';
import { AuthImg } from '../ui';

interface CaTreatmentModalProps {
  record: AnomalyRecord;
  canTreat: boolean;
  canViewHistory?: boolean;
  isPreview?: boolean;
  darkMode: boolean;
  lang: 'fr' | 'ar';
  onClose: () => void;
  onTreated: (updated: AnomalyRecord) => void;
}

interface TimelineEntry {
  id: number | string;
  eventType: string;
  fromStatus: string | null;
  toStatus: string | null;
  note: string | null;
  actorName: string;
  actorRole: string | null;
  createdAt: string;
}

function formatEventLabel(eventType: string, isAr: boolean): string {
  const key = eventType.toLowerCase();
  if (key.includes('treat') || key.includes('resolve') || key.includes('valid')) {
    return isAr ? 'معالجة وتأكيد' : 'Traitement validé';
  }
  if (key.includes('create') || key.includes('report')) {
    return isAr ? 'إنشاء التبليغ' : 'Signalement créé';
  }
  if (key.includes('status')) {
    return isAr ? 'تحديث الحالة' : 'Changement de statut';
  }
  if (key.includes('photo')) {
    return isAr ? 'إضافة صورة' : 'Ajout de photo';
  }
  if (key.includes('comment') || key.includes('note')) {
    return isAr ? 'ملاحظة' : 'Observation ajoutée';
  }
  return eventType.replace(/_/g, ' ');
}

function formatStatusName(status: string | null, isAr: boolean): string {
  if (!status) return '';
  if (status === 'treated') return isAr ? 'معالج' : 'Traité';
  if (status === 'in_progress') return isAr ? 'قيد المعالجة' : 'En cours';
  if (status === 'untreated') return isAr ? 'غير معالج' : 'Non traité';
  return status;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export const CaTreatmentModal: React.FC<CaTreatmentModalProps> = ({
  record,
  canTreat,
  canViewHistory = false,
  isPreview = false,
  darkMode,
  lang,
  onClose,
  onTreated,
}) => {
  const isAr = lang === 'ar';
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyItems, setHistoryItems] = useState<TimelineEntry[] | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHistoryOpen(false);
    setHistoryItems(null);
    setHistoryError(null);
  }, [record.id]);

  const loadHistory = async () => {
    if (!canViewHistory || isPreview) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await api.getCaAnomalyHistory(record.id);
      setHistoryItems(res.timeline ?? []);
    } catch (err) {
      setHistoryError(
        err instanceof ApiError
          ? err.message
          : isAr
            ? 'تعذّر تحميل السجل الزمني.'
            : "Impossible de charger l'historique."
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const toggleHistory = () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next && historyItems === null && !historyLoading) {
      void loadHistory();
    }
  };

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

  const typeMeta = ANOMALY_TYPES.find((t) => t.id === record.type);
  const isOpen = record.status === 'untreated' || record.status === 'in_progress';
  const canSubmitTreatment = isOpen && canTreat && !confirmed;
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
              <span className={`font-mono text-[11px] font-bold tracking-wide tabular-nums ${mutedCls}`}>
                {record.reference} · {record.commune} · {record.epic}
              </span>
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
              <p className="mt-0.5 font-medium leading-snug">
                {record.location || '—'}
              </p>
              {mapsUrl && (
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`mt-1 inline-flex items-center gap-1 font-mono text-xs tabular-nums hover:underline ${linkCls}`}
                >
                  <MapPin className="h-3 w-3" />
                  {record.coordinates!.lat.toFixed(5)}, {record.coordinates!.lng.toFixed(5)}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <div>
              <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedCls}`}>
                {isAr ? 'المجال · التاريخ' : 'Domaine · Date'}
              </p>
              <p className="mt-0.5 font-medium leading-snug">
                {isAr
                  ? record.domaineAr || typeMeta?.labelAr || record.type
                  : typeMeta?.labelFr || record.type}
              </p>
              <p className={`mt-0.5 font-mono text-xs tabular-nums ${mutedCls}`}>
                {record.reportedAt} · {record.priority}
              </p>
            </div>
            {record.notes && (
              <div className={`border-t pt-2.5 sm:col-span-2 ${borderCls}`}>
                <p className={`text-[11px] font-semibold uppercase tracking-wide ${mutedCls}`}>
                  {isAr ? 'ملاحظات ميدانية' : 'Observations'}
                </p>
                <p className="mt-0.5 text-sm leading-relaxed opacity-90">{record.notes}</p>
              </div>
            )}
          </div>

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

          {/* Scoped Audit History Timeline */}
          {canViewHistory && !isPreview && (
            <div className={`overflow-hidden rounded-xl border ${subtleCls}`}>
              <button
                type="button"
                onClick={toggleHistory}
                aria-expanded={historyOpen}
                className={`flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-xs font-bold transition-colors ${
                  darkMode ? 'hover:bg-white/[0.04]' : 'hover:bg-slate-100/80'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <History className={`h-4 w-4 ${linkCls}`} />
                  <span>{isAr ? 'سجل الإجراءات والمتابعة' : 'Historique & journal'}</span>
                </span>
                {historyOpen ? (
                  <ChevronUp className="h-4 w-4 opacity-70" />
                ) : (
                  <ChevronDown className="h-4 w-4 opacity-70" />
                )}
              </button>
              {historyOpen && (
                <div className={`border-t px-4 py-3 ${borderCls}`}>
                  {historyLoading ? (
                    <p className={`text-xs ${mutedCls}`}>
                      {isAr ? 'جاري تحميل السجل...' : "Chargement de l'historique..."}
                    </p>
                  ) : historyError ? (
                    <p
                      className={`text-xs font-medium ${
                        darkMode ? 'text-rose-300' : 'text-rose-700'
                      }`}
                    >
                      {historyError}
                    </p>
                  ) : !historyItems || historyItems.length === 0 ? (
                    <p className={`text-xs ${mutedCls}`}>
                      {isAr
                        ? 'لا توجد أحداث مسجلة بعد لهذا التبليغ.'
                        : 'Aucun événement enregistré pour ce signalement.'}
                    </p>
                  ) : (
                    <ol className="relative space-y-3 border-s border-slate-300/70 ps-4 dark:border-slate-700">
                      {historyItems.map((entry) => (
                        <li key={entry.id} className="relative text-xs">
                          <span
                            className={`absolute -start-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 ${
                              darkMode
                                ? 'border-[#0f2036] bg-sky-400'
                                : 'border-slate-50 bg-[#0b3a8f]'
                            }`}
                          />
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-bold">
                              {formatEventLabel(entry.eventType, isAr)}
                            </span>
                            <span className={`font-mono text-[10.5px] tabular-nums ${mutedCls}`}>
                              {new Date(entry.createdAt).toLocaleString(
                                isAr ? 'ar-DZ' : 'fr-FR'
                              )}
                            </span>
                          </div>
                          {(entry.fromStatus || entry.toStatus) && (
                            <p className={`mt-0.5 text-[11px] font-medium ${linkCls}`}>
                              {entry.fromStatus ? formatStatusName(entry.fromStatus, isAr) : '—'}
                              {' → '}
                              {entry.toStatus ? formatStatusName(entry.toStatus, isAr) : '—'}
                            </p>
                          )}
                          <p className={`mt-0.5 text-[11px] ${mutedCls}`}>
                            {entry.actorName}
                            {entry.actorRole ? ` · ${entry.actorRole}` : ''}
                          </p>
                          {entry.note && (
                            <p className="mt-1 rounded-lg bg-slate-200/50 px-2.5 py-1.5 text-[11.5px] leading-relaxed dark:bg-slate-800/70">
                              {entry.note}
                            </p>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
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
