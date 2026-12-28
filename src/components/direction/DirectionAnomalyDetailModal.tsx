import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  FileText,
  History,
  Layers,
  MapPin,
  Maximize2,
  ShieldCheck,
  SlidersHorizontal,
  User,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTaxonomy } from '../../context/TaxonomyContext';
import { useI18n } from '../../i18n';
import type { AnomalyEventRecord, AnomalyRecord } from '../../types/anomaly';
import { api } from '../../utils/api';
import { canRoleQualifyInterception } from '../../utils/qualifyPolicy';
import { BeforeAfterSlider } from '../BeforeAfterSlider';
import { QualifyInterceptionModal } from '../QualifyInterceptionModal';
import { AuthImg } from '../ui';
import {
  buildAnomalyReadModel,
  formatShortDateTime,
  getCirconscriptionLabel,
  getDirectionStatusBucket,
  getEpicColorClasses,
} from './directionHelpers';

interface DirectionAnomalyDetailModalProps {
  anomaly: AnomalyRecord | null;
  isDark: boolean;
  online: boolean;
  onClose: () => void;
  onQualified?: (updated: AnomalyRecord) => void | Promise<void>;
}

interface GalleryPhoto {
  url: string;
  kind: 'avant' | 'apres';
  takenAt?: string | null;
  uploadedAt?: string | null;
  exifLat?: number | null;
  exifLng?: number | null;
}

function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function formatDurationLabel(
  startIso?: string | null,
  endIso?: string | null,
  isAr = false
): string {
  if (!startIso) return '—';
  const start = Date.parse(startIso);
  if (!Number.isFinite(start)) return '—';
  const end = endIso ? Date.parse(endIso) : Date.now();
  if (!Number.isFinite(end) || end < start) return '—';
  const diffHours = Math.max(0, Math.round((end - start) / 3600000));
  if (diffHours < 1) return isAr ? 'أقل من ساعة' : '< 1 h';
  if (diffHours < 24) return isAr ? `${diffHours} ساعة` : `${diffHours} h`;
  const days = Math.floor(diffHours / 24);
  const remH = diffHours % 24;
  if (isAr) {
    return remH > 0 ? `${days} ي ${remH} س` : `${days} يوم`;
  }
  return remH > 0 ? `${days} j ${remH} h` : `${days} j`;
}

function formatEventLabel(event: string, isAr: boolean): string {
  const map: Record<string, { fr: string; ar: string }> = {
    created: { fr: 'Signalement créé', ar: 'تم إنشاء البلاغ' },
    status_changed: { fr: 'Statut modifié', ar: 'تغيير الحالة' },
    status_change: { fr: 'Statut modifié', ar: 'تغيير الحالة' },
    assigned: { fr: 'Affectation terrain', ar: 'إسناد ميداني' },
    reassigned: { fr: 'Réaffectation', ar: 'إعادة إسناد' },
    photo_added: { fr: 'Photo ajoutée', ar: 'إضافة صورة' },
    photo_uploaded: { fr: 'Photo ajoutée', ar: 'إضافة صورة' },
    photo_deleted: { fr: 'Photo supprimée', ar: 'حذف صورة' },
    treated: { fr: 'Intervention clôturée', ar: 'إنهاء التدخل' },
    validated: { fr: 'Dossier validé', ar: 'مصادقة على البلاغ' },
    rejected: { fr: 'Dossier rejeté', ar: 'رفض البلاغ' },
    updated: { fr: 'Mise à jour', ar: 'تحديث البيانات' },
    comment: { fr: 'Observation', ar: 'ملاحظة' },
    merged: { fr: 'Doublon fusionné', ar: 'دمج بلاغ مكرر' },
  };
  const found = map[event];
  if (found) return isAr ? found.ar : found.fr;
  return event.replace(/_/g, ' ');
}

function formatStatusWord(val: string | null | undefined, isAr: boolean): string {
  if (!val) return '';
  const v = val.toLowerCase();
  if (v === 'treated') return isAr ? 'معالج' : 'Traitée';
  if (v === 'in_progress') return isAr ? 'قيد المعالجة' : 'En cours';
  if (v === 'untreated') return isAr ? 'غير معالج' : 'Non traitée';
  if (v === 'valide') return isAr ? 'مصادق عليه' : 'Validée';
  if (v === 'rejete') return isAr ? 'مرفوض' : 'Rejetée';
  if (v === 'en_attente') return isAr ? 'بانتظار المصادقة' : 'En attente';
  return val;
}

export const DirectionAnomalyDetailModal: React.FC<DirectionAnomalyDetailModalProps> =
  React.memo(function DirectionAnomalyDetailModal({
    anomaly,
    isDark,
    online,
    onClose,
    onQualified,
  }) {
    const { user, settings } = useAuth();
    const { t, lang, dir } = useI18n();
    const isAr = lang === 'ar';
    const { anomalyTypes, domains } = useTaxonomy();

    const [photoMode, setPhotoMode] = useState<'compare' | 'gallery'>('compare');
    const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
    const [copiedCoords, setCopiedCoords] = useState(false);
    const [events, setEvents] = useState<AnomalyEventRecord[]>([]);
    const [eventsLoading, setEventsLoading] = useState(false);
    const [qualifyOpen, setQualifyOpen] = useState(false);

    const canQualifyThis = Boolean(
      anomaly &&
        canRoleQualifyInterception(user?.role, settings) &&
        (anomaly.reportNature ?? 'signalement') === 'interception' &&
        anomaly.status !== 'treated' &&
        (user?.role === 'admin' || anomaly.validationStatus !== 'valide')
    );

    // Collect deduplicated before & after photos
    const { avantPhotos, apresPhotos, allPhotos } = useMemo(() => {
      if (!anomaly) {
        return {
          avantPhotos: [] as GalleryPhoto[],
          apresPhotos: [] as GalleryPhoto[],
          allPhotos: [] as GalleryPhoto[],
        };
      }
      const avant: GalleryPhoto[] = [];
      const apres: GalleryPhoto[] = [];
      const seen = new Set<string>();

      for (const p of anomaly.photosAvant ?? []) {
        if (p?.url && !seen.has(p.url)) {
          seen.add(p.url);
          avant.push({
            url: p.url,
            kind: 'avant',
            takenAt: p.takenAt,
            uploadedAt: p.uploadedAt,
            exifLat: p.exifLat,
            exifLng: p.exifLng,
          });
        }
      }
      if (anomaly.photoBefore && !seen.has(anomaly.photoBefore)) {
        seen.add(anomaly.photoBefore);
        avant.push({ url: anomaly.photoBefore, kind: 'avant' });
      }

      for (const p of anomaly.photosApres ?? []) {
        if (p?.url && !seen.has(p.url)) {
          seen.add(p.url);
          apres.push({
            url: p.url,
            kind: 'apres',
            takenAt: p.takenAt,
            uploadedAt: p.uploadedAt,
            exifLat: p.exifLat,
            exifLng: p.exifLng,
          });
        }
      }
      if (anomaly.photoAfter && !seen.has(anomaly.photoAfter)) {
        seen.add(anomaly.photoAfter);
        apres.push({ url: anomaly.photoAfter, kind: 'apres' });
      }

      return { avantPhotos: avant, apresPhotos: apres, allPhotos: [...avant, ...apres] };
    }, [anomaly]);

    const hasComparePair = avantPhotos.length > 0 && apresPhotos.length > 0;

    // Reset local view state when anomaly changes
    useEffect(() => {
      setLightboxIdx(null);
      setCopiedCoords(false);
      setPhotoMode(hasComparePair ? 'compare' : 'gallery');
    }, [anomaly?.id, hasComparePair]);

    // Lock body scroll while modal is open
    useEffect(() => {
      if (!anomaly) return;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }, [anomaly]);

    // Keyboard shortcuts (Escape / Arrow navigation in lightbox)
    useEffect(() => {
      if (!anomaly) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (lightboxIdx !== null) setLightboxIdx(null);
          else onClose();
        } else if (lightboxIdx !== null && allPhotos.length > 1) {
          if (e.key === 'ArrowRight') {
            setLightboxIdx((idx) =>
              idx === null ? null : (idx + (isAr ? -1 : 1) + allPhotos.length) % allPhotos.length
            );
          } else if (e.key === 'ArrowLeft') {
            setLightboxIdx((idx) =>
              idx === null ? null : (idx + (isAr ? 1 : -1) + allPhotos.length) % allPhotos.length
            );
          }
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [anomaly, lightboxIdx, allPhotos.length, isAr, onClose]);

    // Load timeline events lazily when online
    useEffect(() => {
      if (!anomaly || !online) {
        setEvents([]);
        setEventsLoading(false);
        return;
      }
      let cancelled = false;
      setEventsLoading(true);
      setEvents([]);
      void api
        .getAnomalyEvents(anomaly.id)
        .then((res) => {
          if (!cancelled) setEvents(res.events ?? []);
        })
        .catch(() => {
          if (!cancelled) setEvents([]);
        })
        .finally(() => {
          if (!cancelled) setEventsLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [anomaly, online]);

    if (!anomaly) return null;

    const categoryMeta = anomalyTypes.find((tp) => tp.id === anomaly.type);
    const categoryLabel = categoryMeta
      ? isAr
        ? categoryMeta.labelAr || categoryMeta.labelFr
        : categoryMeta.labelFr
      : anomaly.type;

    const caLabel = getCirconscriptionLabel(anomaly.circonscription, isAr);

    const readModel = buildAnomalyReadModel(anomaly, domains, anomalyTypes, isAr);
    const epicColorCls = getEpicColorClasses(readModel.epicLabel, isDark);
    const statusBucket = getDirectionStatusBucket(anomaly);

    const statusMeta =
      statusBucket === 'treated'
        ? {
            label: t('directionKpiTreated'),
            cls: isDark
              ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800',
            Icon: CheckCircle2,
          }
        : statusBucket === 'captured'
          ? {
              label: t('directionKpiCaptured'),
              cls: isDark
                ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
                : 'border-amber-200 bg-amber-50 text-amber-800',
              Icon: Clock,
            }
          : {
              label: t('directionKpiUntreated'),
              cls: isDark
                ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
                : 'border-red-200 bg-red-50 text-red-800',
              Icon: AlertTriangle,
            };

    const priorityLabel =
      anomaly.priority === 'critique'
        ? t('directionPriorityCritique')
        : anomaly.priority === 'haute'
          ? t('directionPriorityHaute')
          : t('directionPriorityNormale');

    const priorityCls =
      anomaly.priority === 'critique'
        ? isDark
          ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
          : 'border-red-200 bg-red-50 text-red-700'
        : anomaly.priority === 'haute'
          ? isDark
            ? 'border-amber-400/35 bg-amber-500/15 text-amber-300'
            : 'border-amber-200 bg-amber-50 text-amber-700'
          : isDark
            ? 'border-white/15 bg-white/5 text-slate-300'
            : 'border-slate-200 bg-slate-100 text-slate-700';

    const validationMeta =
      anomaly.validationStatus && anomaly.validationStatus !== 'na'
        ? anomaly.validationStatus === 'valide'
          ? {
              label: isAr ? 'مصادق عليه' : 'Validée',
              cls: isDark
                ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700',
            }
          : anomaly.validationStatus === 'rejete'
            ? {
                label: isAr ? 'مرفوضة' : 'Rejetée',
                cls: isDark
                  ? 'border-rose-400/30 bg-rose-500/10 text-rose-300'
                  : 'border-red-200 bg-red-50 text-red-700',
              }
            : {
                label: isAr ? 'بانتظار المصادقة' : 'En attente de validation',
                cls: isDark
                  ? 'border-[#7aa7ff]/35 bg-[#0b3a8f]/25 text-[#9bc0ff]'
                  : 'border-[#0b3a8f]/25 bg-[#0b3a8f]/10 text-[#0b3a8f]',
              }
        : null;

    const coords =
      anomaly.coordinates &&
      Number.isFinite(anomaly.coordinates.lat) &&
      Number.isFinite(anomaly.coordinates.lng)
        ? anomaly.coordinates
        : null;

    const coordsText = coords
      ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
      : null;

    const mapsUrl = coords
      ? `https://www.google.com/maps?q=${encodeURIComponent(`${coords.lat},${coords.lng}`)}`
      : null;

    const handleCopyCoords = async () => {
      if (!coordsText) return;
      try {
        await navigator.clipboard.writeText(coordsText);
        setCopiedCoords(true);
        window.setTimeout(() => setCopiedCoords(false), 1800);
      } catch {
        // clipboard unavailable
      }
    };

    const primaryText = isDark ? 'text-white' : 'text-slate-950';
    const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
    const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
    const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';
    const subCardClass = isDark
      ? 'rounded-xl border border-white/[0.08] bg-white/[0.03]'
      : 'rounded-xl border border-slate-200/90 bg-slate-50/70';

    const StatusIcon = statusMeta.Icon;

    const stakeholders = [
      anomaly.createdByName
        ? {
            role: isAr ? 'المُبلّغ' : 'Signalé par',
            name: anomaly.createdByName,
          }
        : null,
      anomaly.assignedToName
        ? {
            role: isAr ? 'المُسند إليه' : 'Affecté à',
            name: anomaly.assignedToName,
          }
        : null,
      anomaly.treatedByName
        ? {
            role: isAr ? 'المُعالِج' : 'Traité par',
            name: anomaly.treatedByName,
          }
        : null,
      anomaly.validatedByName
        ? {
            role: isAr ? 'المصادق' : 'Validé par',
            name: anomaly.validatedByName,
          }
        : null,
    ].filter((s): s is { role: string; name: string } => s !== null);

    const activeLightboxPhoto =
      lightboxIdx !== null ? allPhotos[lightboxIdx] ?? null : null;

    const beforeLabel = isAr ? 'قبل' : 'AVANT';
    const afterLabel = isAr ? 'بعد' : 'APRÈS';

    return (
      <>
        {/* Main Detail Modal / Bottom Sheet */}
        <div
          dir={dir}
          role="dialog"
          aria-modal="true"
          aria-labelledby="dir-anomaly-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[700] flex items-end justify-center bg-slate-950/72 backdrop-blur-sm sm:items-center sm:p-4"
        >
          <div
            className={`flex max-h-[92dvh] w-full min-w-0 max-w-4xl flex-col overflow-hidden rounded-t-3xl border shadow-2xl sm:max-h-[90dvh] sm:rounded-2xl ${
              isDark
                ? 'border-white/15 bg-[#081526] text-slate-50'
                : 'border-slate-200 bg-white text-slate-950'
            }`}
          >
            {/* Mobile Grab Handle */}
            <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
              <span
                className={`h-1 w-10 rounded-full ${
                  isDark ? 'bg-white/25' : 'bg-slate-300'
                }`}
              />
            </div>

            {/* Header */}
            <header
              className={`flex shrink-0 items-start justify-between gap-3 border-b px-4 py-3.5 sm:px-6 sm:py-4 ${dividerClass}`}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${epicColorCls}`}
                  >
                    {readModel.epicLabel}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${statusMeta.cls}`}
                  >
                    <StatusIcon className="h-3 w-3 shrink-0" aria-hidden="true" />
                    {statusMeta.label}
                  </span>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${priorityCls}`}
                  >
                    {priorityLabel}
                  </span>
                  {validationMeta ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${validationMeta.cls}`}
                    >
                      <ShieldCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
                      {validationMeta.label}
                    </span>
                  ) : null}
                </div>

                {readModel.domainLabel ? (
                  <p dir="auto" className={`break-words text-xs font-medium ${mutedText}`}>
                    {readModel.domainLabel}
                  </p>
                ) : null}
                <h2
                  id="dir-anomaly-modal-title"
                  dir="auto"
                  className={`break-words text-base font-bold tracking-tight sm:text-lg ${primaryText}`}
                >
                  {readModel.subTypeLabel || `${anomaly.commune} · ${caLabel}`}
                </h2>
                <p dir="auto" className={`break-words text-xs font-medium ${subtleText}`}>
                  {anomaly.commune} · {caLabel}
                </p>
                {anomaly.location ? (
                  <p
                    dir="auto"
                    className={`flex items-start gap-1.5 break-words text-xs ${mutedText}`}
                  >
                    <MapPin
                      className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                        isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{anomaly.location}</span>
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={t('directionBroadcastClose')}
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-white/[0.06] text-slate-200 hover:bg-white/15'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>

            {/* Scrollable Body: Stacked on mobile, crisp 2-col split on desktop */}
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:py-5">
              <div className="grid min-w-0 gap-5 lg:grid-cols-12">
                {/* LEFT COLUMN: Photos & Before/After Comparison */}
                <section className="min-w-0 space-y-3 lg:col-span-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3
                      className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider ${mutedText}`}
                    >
                      <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {isAr ? 'الصور والإثباتات' : 'Photos & preuves'} ({allPhotos.length})
                      </span>
                    </h3>

                    {hasComparePair ? (
                      <div
                        role="group"
                        aria-label={isAr ? 'طريقة عرض الصور' : 'Mode d’affichage des photos'}
                        className={`inline-flex rounded-lg border p-0.5 ${
                          isDark
                            ? 'border-white/12 bg-[#050e1c]'
                            : 'border-slate-200 bg-slate-100'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setPhotoMode('compare')}
                          aria-pressed={photoMode === 'compare'}
                          className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                            photoMode === 'compare'
                              ? 'bg-[#0b3a8f] text-white'
                              : mutedText
                          }`}
                        >
                          <SlidersHorizontal className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {isAr ? 'مقارنة' : 'Comparer'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhotoMode('gallery')}
                          aria-pressed={photoMode === 'gallery'}
                          className={`inline-flex min-h-[32px] items-center gap-1 rounded-md px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                            photoMode === 'gallery'
                              ? 'bg-[#0b3a8f] text-white'
                              : mutedText
                          }`}
                        >
                          <Layers className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {isAr ? 'المعرض' : 'Galerie'}
                        </button>
                      </div>
                    ) : null}
                  </div>

                  {allPhotos.length === 0 ? (
                    <div
                      className={`flex aspect-[16/10] w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed text-center ${
                        isDark
                          ? 'border-white/15 bg-white/[0.02] text-slate-400'
                          : 'border-slate-300 bg-slate-50 text-slate-500'
                      }`}
                    >
                      <Camera className="h-8 w-8 opacity-55" aria-hidden="true" />
                      <p className="text-xs font-medium">
                        {isAr ? 'لا توجد صور مرفقة لهذا البلاغ' : 'Aucune photo jointe à ce signalement'}
                      </p>
                    </div>
                  ) : hasComparePair && photoMode === 'compare' ? (
                    <div className="space-y-2.5">
                      <div dir="ltr" className="min-w-0">
                        <BeforeAfterSlider
                          beforeUrl={avantPhotos[0].url}
                          afterUrl={apresPhotos[0].url}
                          beforeLabel={beforeLabel}
                          afterLabel={afterLabel}
                        />
                      </div>
                      {/* Thumbnail strip to open any photo fullscreen */}
                      <div className="flex flex-wrap items-center gap-2">
                        {allPhotos.map((p, idx) => (
                          <button
                            key={p.url}
                            type="button"
                            onClick={() => setLightboxIdx(idx)}
                            className={`group relative h-14 w-14 overflow-hidden rounded-lg border transition-transform hover:scale-105 cursor-pointer ${
                              p.kind === 'apres'
                                ? isDark
                                  ? 'border-emerald-400/50'
                                  : 'border-emerald-500/60'
                                : isDark
                                  ? 'border-white/20'
                                  : 'border-slate-300'
                            }`}
                            aria-label={`${p.kind === 'avant' ? beforeLabel : afterLabel} ${idx + 1}`}
                          >
                            <AuthImg
                              src={p.url}
                              alt={`${p.kind === 'avant' ? beforeLabel : afterLabel} ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                            <span
                              className={`absolute inset-x-0 bottom-0 px-1 py-0.5 text-center text-[9px] font-bold text-white ${
                                p.kind === 'apres'
                                  ? 'bg-emerald-700/85'
                                  : 'bg-slate-950/75'
                              }`}
                            >
                              {p.kind === 'apres' ? afterLabel : beforeLabel}
                            </span>
                          </button>
                        ))}
                        <span className={`text-[11px] ${subtleText}`}>
                          {isAr ? 'اضغط للتكبير' : 'Appuyez pour agrandir'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={`grid gap-2.5 ${
                        allPhotos.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                      }`}
                    >
                      {allPhotos.map((p, idx) => (
                        <button
                          key={p.url}
                          type="button"
                          onClick={() => setLightboxIdx(idx)}
                          className={`group relative overflow-hidden rounded-xl border text-start cursor-pointer ${
                            allPhotos.length === 1
                              ? 'aspect-[4/3] sm:aspect-[16/10]'
                              : 'aspect-[4/3]'
                          } ${
                            isDark
                              ? 'border-white/15 bg-slate-900'
                              : 'border-slate-200 bg-slate-100'
                          }`}
                        >
                          <AuthImg
                            src={p.url}
                            alt={`${p.kind === 'avant' ? beforeLabel : afterLabel} ${idx + 1}`}
                            fallbackIconClassName="h-7 w-7 opacity-60"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                          />
                          <span
                            className={`absolute start-2 top-2 rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide text-white shadow ${
                              p.kind === 'apres'
                                ? 'bg-emerald-700/90'
                                : 'bg-slate-950/75'
                            }`}
                          >
                            {p.kind === 'apres' ? afterLabel : beforeLabel}
                          </span>
                          <span
                            aria-hidden="true"
                            className="absolute bottom-2 end-2 inline-flex h-7 w-7 items-center justify-center rounded-lg bg-slate-950/65 text-white opacity-90 transition-opacity group-hover:opacity-100"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quick photo EXIF metadata summary */}
                  {allPhotos.length > 0 &&
                  allPhotos.some((p) => p.takenAt || p.uploadedAt) ? (
                    <div
                      className={`flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums ${subtleText}`}
                    >
                      {avantPhotos[0]?.takenAt || avantPhotos[0]?.uploadedAt ? (
                        <span>
                          {beforeLabel}:{' '}
                          {formatShortDateTime(
                            avantPhotos[0].takenAt || avantPhotos[0].uploadedAt,
                            isAr
                          )}
                        </span>
                      ) : null}
                      {apresPhotos[0]?.takenAt || apresPhotos[0]?.uploadedAt ? (
                        <span>
                          {afterLabel}:{' '}
                          {formatShortDateTime(
                            apresPhotos[0].takenAt || apresPhotos[0].uploadedAt,
                            isAr
                          )}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Location & Map actions */}
                  {coords && mapsUrl ? (
                    <div className={`${subCardClass} flex flex-wrap items-center justify-between gap-2 p-3`}>
                      <div className="min-w-0 space-y-0.5">
                        <p className={`text-[11px] font-medium ${subtleText}`}>
                          {isAr ? 'الإحداثيات الجغرافية (GPS)' : 'Coordonnées GPS'}
                        </p>
                        <p className={`truncate font-mono text-xs font-semibold tabular-nums ${primaryText}`}>
                          {coordsText}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyCoords()}
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold cursor-pointer ${
                            isDark
                              ? 'border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {copiedCoords ? (
                            <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>
                            {copiedCoords
                              ? isAr
                                ? 'تم النسخ'
                                : 'Copié'
                              : isAr
                                ? 'نسخ'
                                : 'Copier'}
                          </span>
                        </button>
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0b3a8f] px-3 text-[11px] font-semibold text-white hover:bg-[#134cb5]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Maps</span>
                        </a>
                      </div>
                    </div>
                  ) : null}
                </section>

                {/* RIGHT COLUMN: Metadata, Notes, Stakeholders, Timeline */}
                <section className="min-w-0 space-y-4 lg:col-span-6">
                  {/* Structured Info Grid */}
                  <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3">
                    <div className={`${subCardClass} min-w-0 p-2.5`}>
                      <p className={`text-[10px] font-medium uppercase tracking-wide ${subtleText}`}>
                        EPIC
                      </p>
                      <p className={`mt-0.5 truncate text-xs font-bold ${primaryText}`}>
                        {anomaly.epic || '—'}
                      </p>
                    </div>
                    <div className={`${subCardClass} min-w-0 p-2.5`}>
                      <p className={`text-[10px] font-medium uppercase tracking-wide ${subtleText}`}>
                        {isAr ? 'الفئة' : 'Catégorie'}
                      </p>
                      <p dir="auto" className={`mt-0.5 truncate text-xs font-bold ${primaryText}`} title={categoryLabel}>
                        {categoryLabel || '—'}
                      </p>
                    </div>
                    <div className={`${subCardClass} min-w-0 p-2.5`}>
                      <p className={`text-[10px] font-medium uppercase tracking-wide ${subtleText}`}>
                        {anomaly.status === 'treated'
                          ? isAr
                            ? 'مدة المعالجة'
                            : 'Délai'
                          : isAr
                            ? 'مفتوح منذ'
                            : 'Ancienneté'}
                      </p>
                      <p className={`mt-0.5 truncate text-xs font-bold tabular-nums ${primaryText}`}>
                        {formatDurationLabel(
                          anomaly.reportedAt,
                          anomaly.status === 'treated' ? anomaly.resolvedAt : null,
                          isAr
                        )}
                      </p>
                    </div>
                    <div className={`${subCardClass} min-w-0 p-2.5`}>
                      <p className={`text-[10px] font-medium uppercase tracking-wide ${subtleText}`}>
                        {isAr ? 'المصدر' : 'Origine'}
                      </p>
                      <p className={`mt-0.5 truncate text-xs font-semibold ${primaryText}`}>
                        {anomaly.origin === 'reseaux_sociaux'
                          ? isAr
                            ? 'شبكات اجتماعية'
                            : 'Réseaux sociaux'
                          : isAr
                            ? 'ميداني'
                            : 'Terrain'}
                      </p>
                    </div>
                    <div className={`${subCardClass} min-w-0 p-2.5`}>
                      <p className={`text-[10px] font-medium uppercase tracking-wide ${subtleText}`}>
                        {isAr ? 'الطبيعة' : 'Nature'}
                      </p>
                      <p className={`mt-0.5 truncate text-xs font-semibold ${primaryText}`}>
                        {anomaly.reportNature === 'interception'
                          ? isAr
                            ? 'معالجة فورية'
                            : 'Interception'
                          : isAr
                            ? 'بلاغ'
                            : 'Signalement'}
                      </p>
                    </div>
                    <div className={`${subCardClass} min-w-0 p-2.5`}>
                      <p className={`text-[10px] font-medium uppercase tracking-wide ${subtleText}`}>
                        {isAr ? 'الأسبوع' : 'Semaine'}
                      </p>
                      <p className={`mt-0.5 truncate text-xs font-semibold tabular-nums ${primaryText}`}>
                        {anomaly.week || '—'}
                      </p>
                    </div>
                  </div>

                  {canQualifyThis && (
                    <button
                      type="button"
                      onClick={() => setQualifyOpen(true)}
                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-xs font-extrabold text-white shadow-sm hover:bg-amber-500 cursor-pointer"
                    >
                      <Crosshair className="h-4 w-4 shrink-0" />
                      <span>
                        {isAr
                          ? 'توثيق الرصد (صورة قبل + GPS)'
                          : 'Capter l’interception'}
                      </span>
                    </button>
                  )}

                  {/* Detailed Domain / Subtype */}
                  {anomaly.domaineAr || anomaly.subTypeAr ? (
                    <div className={`${subCardClass} p-3 space-y-1`}>
                      <p className={`text-[11px] font-medium ${subtleText}`}>
                        {isAr ? 'المجال ونوع الخلل' : 'Domaine & sous-type'}
                      </p>
                      {anomaly.domaineAr ? (
                        <p dir="auto" className={`break-words text-xs font-bold ${primaryText}`}>
                          {anomaly.domaineAr}
                        </p>
                      ) : null}
                      {anomaly.subTypeAr ? (
                        <p dir="auto" className={`break-words text-xs ${mutedText}`}>
                          {anomaly.subTypeAr}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Notes & Source URL */}
                  {anomaly.notes || isSafeHttpUrl(anomaly.sourceUrl) ? (
                    <div className={`${subCardClass} p-3 space-y-2`}>
                      <h4
                        className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${subtleText}`}
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {isAr ? 'ملاحظات وتفاصيل' : 'Observations'}
                      </h4>
                      {anomaly.notes ? (
                        <p
                          dir="auto"
                          className={`whitespace-pre-wrap break-words text-xs leading-relaxed ${mutedText}`}
                        >
                          {anomaly.notes}
                        </p>
                      ) : null}
                      {isSafeHttpUrl(anomaly.sourceUrl) ? (
                        <a
                          href={anomaly.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold hover:underline ${
                            isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'
                          }`}
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {isAr ? 'فتح رابط المصدر' : 'Ouvrir le lien source'}
                            {anomaly.sourcePlatform ? ` (${anomaly.sourcePlatform})` : ''}
                          </span>
                        </a>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Validation Comment */}
                  {anomaly.validationComment ? (
                    <div
                      className={`rounded-xl border p-3 space-y-1 ${
                        anomaly.validationStatus === 'rejete'
                          ? isDark
                            ? 'border-rose-400/25 bg-rose-500/10'
                            : 'border-red-200 bg-red-50'
                          : isDark
                            ? 'border-emerald-400/25 bg-emerald-500/10'
                            : 'border-emerald-200 bg-emerald-50'
                      }`}
                    >
                      <p className={`text-[11px] font-bold ${primaryText}`}>
                        {isAr ? 'تعليق المصادقة' : 'Commentaire de validation'}
                      </p>
                      <p dir="auto" className={`break-words text-xs ${mutedText}`}>
                        {anomaly.validationComment}
                      </p>
                    </div>
                  ) : null}

                  {/* Dates & Stakeholders */}
                  <div className={`${subCardClass} p-3 space-y-3`}>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="flex items-start gap-2">
                        <Calendar
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${subtleText}`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0">
                          <p className={`text-[10px] font-medium ${subtleText}`}>
                            {isAr ? 'تاريخ التبليغ' : 'Signalé le'}
                          </p>
                          <p className={`text-xs font-semibold tabular-nums ${primaryText}`}>
                            {formatShortDateTime(anomaly.reportedAt, isAr)}
                          </p>
                        </div>
                      </div>
                      {anomaly.resolvedAt ? (
                        <div className="flex items-start gap-2">
                          <CheckCircle2
                            className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                              isDark ? 'text-emerald-400' : 'text-emerald-600'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className={`text-[10px] font-medium ${subtleText}`}>
                              {isAr ? 'تاريخ المعالجة' : 'Traité le'}
                            </p>
                            <p className={`text-xs font-semibold tabular-nums ${primaryText}`}>
                              {formatShortDateTime(anomaly.resolvedAt, isAr)}
                            </p>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    {stakeholders.length > 0 ? (
                      <div className={`border-t pt-2.5 space-y-1.5 ${dividerClass}`}>
                        <p
                          className={`inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider ${subtleText}`}
                        >
                          <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                          {isAr ? 'المتدخلون' : 'Intervenants'}
                        </p>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {stakeholders.map((s) => (
                            <div
                              key={`${s.role}-${s.name}`}
                              className="flex items-center gap-1.5 text-xs min-w-0"
                            >
                              <User
                                className={`h-3 w-3 shrink-0 ${subtleText}`}
                                aria-hidden="true"
                              />
                              <span className={`shrink-0 text-[11px] ${subtleText}`}>
                                {s.role}:
                              </span>
                              <span className={`truncate font-semibold ${primaryText}`}>
                                {s.name}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>

                  {/* Chronological Events Timeline */}
                  <div className={`${subCardClass} p-3 space-y-2.5`}>
                    <h4
                      className={`inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${subtleText}`}
                    >
                      <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {isAr ? 'سجل التتبع' : 'Chronologie'}
                    </h4>
                    {!online ? (
                      <p className={`text-xs ${subtleText}`}>
                        {isAr
                          ? 'سجل التتبع غير متاح بدون اتصال.'
                          : 'Chronologie indisponible hors ligne.'}
                      </p>
                    ) : eventsLoading ? (
                      <div className="space-y-2" aria-busy="true">
                        {[0, 1].map((i) => (
                          <div
                            key={i}
                            className={`h-8 rounded-lg animate-pulse motion-reduce:animate-none ${
                              isDark ? 'bg-white/5' : 'bg-slate-200/70'
                            }`}
                          />
                        ))}
                      </div>
                    ) : events.length === 0 ? (
                      <p className={`text-xs ${subtleText}`}>
                        {isAr ? 'لا توجد أحداث إضافية مسجلة.' : 'Aucun événement enregistré.'}
                      </p>
                    ) : (
                      <ol className={`relative space-y-2.5 border-s ps-4 ${dividerClass}`}>
                        {events.map((ev) => (
                          <li key={ev.id} className="relative min-w-0 space-y-0.5">
                            <span
                              aria-hidden="true"
                              className={`absolute -start-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 ${
                                isDark
                                  ? 'border-[#081526] bg-[#7aa7ff]'
                                  : 'border-slate-50 bg-[#0b3a8f]'
                              }`}
                            />
                            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                              <span className={`text-xs font-semibold ${primaryText}`}>
                                {formatEventLabel(ev.event, isAr)}
                              </span>
                              <span className={`text-[10px] tabular-nums ${subtleText}`}>
                                {formatShortDateTime(ev.createdAt, isAr)}
                              </span>
                            </div>
                            {ev.userName ? (
                              <p className={`text-[11px] ${subtleText}`}>{ev.userName}</p>
                            ) : null}
                            {ev.fromValue || ev.toValue ? (
                              <p className={`text-[11px] ${mutedText}`}>
                                {ev.fromValue ? formatStatusWord(ev.fromValue, isAr) : ''}
                                {ev.fromValue && ev.toValue ? ' → ' : ''}
                                {ev.toValue ? formatStatusWord(ev.toValue, isAr) : ''}
                              </p>
                            ) : null}
                            {ev.comment ? (
                              <p dir="auto" className={`break-words text-[11px] ${mutedText}`}>
                                {ev.comment}
                              </p>
                            ) : null}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </div>
        </div>

        {qualifyOpen && (
          <QualifyInterceptionModal
            anomaly={anomaly}
            settings={settings}
            darkMode={isDark}
            onClose={() => setQualifyOpen(false)}
            onQualified={async (updated) => {
              setQualifyOpen(false);
              if (onQualified) {
                await onQualified(updated);
              }
            }}
          />
        )}

        {/* Fullscreen Responsive Photo Lightbox */}
        {activeLightboxPhoto ? (
          <div
            dir={dir}
            role="dialog"
            aria-modal="true"
            aria-label={isAr ? 'معاينة الصورة' : 'Aperçu photo'}
            onClick={(e) => {
              if (e.target === e.currentTarget) setLightboxIdx(null);
            }}
            className="fixed inset-0 z-[800] flex flex-col bg-slate-950/95 backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] text-white">
              <div className="flex min-w-0 items-center gap-2">
                <span
                  className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                    activeLightboxPhoto.kind === 'apres'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white/20 text-white'
                  }`}
                >
                  {activeLightboxPhoto.kind === 'apres' ? afterLabel : beforeLabel}
                </span>
                <span className="truncate text-xs tabular-nums text-slate-300">
                  {(lightboxIdx ?? 0) + 1} / {allPhotos.length}
                  {activeLightboxPhoto.takenAt || activeLightboxPhoto.uploadedAt
                    ? ` · ${formatShortDateTime(
                        activeLightboxPhoto.takenAt || activeLightboxPhoto.uploadedAt,
                        isAr
                      )}`
                    : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                aria-label={t('directionBroadcastClose')}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="relative flex min-h-0 flex-1 items-center justify-center p-3 sm:p-6">
              {allPhotos.length > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx((idx) =>
                      idx === null
                        ? null
                        : (idx - 1 + allPhotos.length) % allPhotos.length
                    )
                  }
                  aria-label={isAr ? 'الصورة السابقة' : 'Photo précédente'}
                  className="absolute start-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-slate-900/75 text-white ring-1 ring-white/20 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronLeft
                    className={`h-6 w-6 ${isAr ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              ) : null}

              <AuthImg
                src={activeLightboxPhoto.url}
                alt={`${activeLightboxPhoto.kind === 'apres' ? afterLabel : beforeLabel}`}
                fallbackIconClassName="h-12 w-12 text-slate-400"
                className="max-h-full max-w-full rounded-xl object-contain shadow-2xl"
              />

              {allPhotos.length > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setLightboxIdx((idx) =>
                      idx === null ? null : (idx + 1) % allPhotos.length
                    )
                  }
                  aria-label={isAr ? 'الصورة التالية' : 'Photo suivante'}
                  className="absolute end-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full bg-slate-900/75 text-white ring-1 ring-white/20 hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronRight
                    className={`h-6 w-6 ${isAr ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              ) : null}
            </div>

            {allPhotos.length > 1 ? (
              <div className="flex justify-center gap-2 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2 overflow-x-auto no-scrollbar">
                {allPhotos.map((p, idx) => (
                  <button
                    key={p.url}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    aria-label={`${p.kind === 'apres' ? afterLabel : beforeLabel} ${idx + 1}`}
                    className={`h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition-opacity cursor-pointer ${
                      idx === lightboxIdx
                        ? 'border-white opacity-100'
                        : 'border-transparent opacity-55 hover:opacity-90'
                    }`}
                  >
                    <AuthImg
                      src={p.url}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </>
    );
  });
