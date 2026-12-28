import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Calendar,
  Crosshair,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  Radio,
  User,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useAuth } from '../../context/AuthContext';
import type {
  AnomalyDomainMeta,
  AnomalyRecord,
  SocialPageRecord,
} from '../../types/anomaly';
import { isSafeExternalUrl } from '../../utils/consentAndAnalytics';
import { canRoleQualifyInterception } from '../../utils/qualifyPolicy';
import { QualifyInterceptionModal } from '../QualifyInterceptionModal';
import {
  formatAnomalyAge,
  formatShortDate,
  formatSocialPlatformLabel,
  getInterceptionVisualState,
  INTERCEPTION_STATE_META,
} from './stateStyles';

interface AnomalySideDrawerProps {
  anomaly: AnomalyRecord | null;
  darkMode: boolean;
  isAr: boolean;
  domains: AnomalyDomainMeta[];
  socialPages: SocialPageRecord[];
  onClose: () => void;
  onQualified?: (updated: AnomalyRecord) => void | Promise<void>;
}

export const AnomalySideDrawer: React.FC<AnomalySideDrawerProps> = ({
  anomaly,
  darkMode,
  isAr,
  domains,
  socialPages,
  onClose,
  onQualified,
}) => {
  const { user, settings } = useAuth();
  const prefersReduced = useReducedMotion();
  const [zoomedPhoto, setZoomedPhoto] = useState<string | null>(null);
  const [qualifyOpen, setQualifyOpen] = useState(false);

  const canQualifyThis = Boolean(
    anomaly &&
      canRoleQualifyInterception(user?.role, settings) &&
      (anomaly.reportNature ?? 'signalement') === 'interception' &&
      anomaly.status !== 'treated' &&
      (user?.role === 'admin' || anomaly.validationStatus !== 'valide')
  );

  useEffect(() => {
    if (!anomaly) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedPhoto) setZoomedPhoto(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [anomaly, zoomedPhoto, onClose]);

  useEffect(() => {
    setZoomedPhoto(null);
    setQualifyOpen(false);
  }, [anomaly?.id]);

  const stateKey = anomaly ? getInterceptionVisualState(anomaly) : 'interception';
  const stateMeta = INTERCEPTION_STATE_META[stateKey];
  const StateIcon = stateMeta.Icon;
  const circMeta = anomaly
    ? CIRCONSCRIPTIONS.find((c) => c.id === anomaly.circonscription)
    : undefined;
  const domainMeta = anomaly
    ? domains.find((d) => d.ordre === anomaly.domaineOrdre)
    : undefined;
  const subTypeMeta =
    anomaly && domainMeta
      ? domainMeta.types.find((t) => t.ordre === anomaly.subTypeOrdre)
      : undefined;
  const pageMeta =
    anomaly && anomaly.sourcePageId
      ? socialPages.find((p) => p.id === anomaly.sourcePageId)
      : undefined;
  const age = anomaly ? formatAnomalyAge(anomaly, isAr) : null;

  const beforePhotos = anomaly
    ? anomaly.photosAvant && anomaly.photosAvant.length > 0
      ? anomaly.photosAvant.map((p) => p.url)
      : anomaly.photoBefore
        ? [anomaly.photoBefore]
        : []
    : [];
  const afterPhotos = anomaly
    ? anomaly.photosApres && anomaly.photosApres.length > 0
      ? anomaly.photosApres.map((p) => p.url)
      : anomaly.photoAfter
        ? [anomaly.photoAfter]
        : []
    : [];

  const surfaceCls = darkMode
    ? 'bg-[#081629] lg:bg-[#081629]/94 lg:backdrop-blur-2xl border-white/[0.12] text-slate-50'
    : 'bg-white lg:bg-white/96 lg:backdrop-blur-2xl border-slate-200 text-slate-950';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-slate-600';
  const cardCls = darkMode
    ? 'rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5'
    : 'rounded-2xl border border-slate-200/80 bg-slate-50/75 p-3.5';

  const priorityLabel = anomaly
    ? anomaly.priority === 'critique'
      ? isAr
        ? 'حرجة'
        : 'Critique'
      : anomaly.priority === 'haute'
        ? isAr
          ? 'عالية'
          : 'Haute'
        : isAr
          ? 'عادية'
          : 'Normale'
    : '';

  const slideOffset = isAr ? '-100%' : '100%';

  return (
    <AnimatePresence>
      {anomaly && (
        <motion.div
          key="anomaly-drawer-root"
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[70] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={anomaly.reference}
        >
          <div
            className="fixed inset-0 bg-slate-950/70 sm:bg-slate-950/60 sm:backdrop-blur-md"
            onClick={onClose}
          />

          <motion.aside
            initial={prefersReduced ? false : { x: slideOffset }}
            animate={{ x: 0 }}
            exit={prefersReduced ? undefined : { x: slideOffset }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={`relative z-10 flex h-full w-full max-w-lg flex-col border-s shadow-2xl ${surfaceCls} ${
              darkMode ? stateMeta.borderStartDark : stateMeta.borderStartLight
            }`}
          >
            <div
              className={`flex items-start justify-between gap-3 border-b px-5 py-4 ${
                darkMode ? 'border-white/[0.09]' : 'border-slate-200/90'
              }`}
            >
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-bold tracking-tight">
                    {anomaly.reference}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-0.5 text-xs font-semibold ${
                      darkMode ? stateMeta.badgeDark : stateMeta.badgeLight
                    }`}
                  >
                    <StateIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{isAr ? stateMeta.labelAr : stateMeta.labelFr}</span>
                  </span>
                </div>
                <div className={`text-xs ${mutedCls}`}>
                  {canQualifyThis
                    ? isAr
                      ? 'قابل للتوثيق · '
                      : 'Captation autorisée · '
                    : isAr
                      ? 'قراءة فقط · '
                      : 'Lecture seule · '}
                  <span className="font-mono tabular-nums">{age?.label}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label={isAr ? 'إغلاق' : 'Fermer'}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border cursor-pointer transition-colors duration-150 ${
                  darkMode
                    ? 'border-white/[0.12] bg-white/[0.05] text-slate-200 hover:bg-white/[0.12]'
                    : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
              {/* Location */}
              <div className={cardCls}>
                <div className={`mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? 'الموقع' : 'Localisation'}</span>
                </div>
                <div className="text-sm font-semibold">{anomaly.location || '—'}</div>
                <div className={`mt-1 text-xs ${mutedCls}`}>
                  {anomaly.commune} ·{' '}
                  {isAr
                    ? circMeta?.labelAr || anomaly.circonscription
                    : circMeta?.label || anomaly.circonscription}
                </div>
                <div className={`mt-1.5 font-mono text-[11px] ${mutedCls}`}>
                  {anomaly.coordinates
                    ? `${anomaly.coordinates.lat.toFixed(5)}, ${anomaly.coordinates.lng.toFixed(5)}`
                    : isAr
                      ? 'بدون إحداثيات GPS (في انتظار المفتش)'
                      : 'Sans coordonnées GPS (en attente du scooter)'}
                </div>
              </div>

              {/* Grid Details */}
              <div className="grid grid-cols-2 gap-3">
                <div className={cardCls}>
                  <div className={`text-[11px] font-medium ${mutedCls}`}>EPIC</div>
                  <div className="mt-1 font-mono text-sm font-bold">
                    {anomaly.epic || '—'}
                  </div>
                </div>
                <div className={cardCls}>
                  <div className={`text-[11px] font-medium ${mutedCls}`}>
                    {isAr ? 'الأولوية' : 'Priorité'}
                  </div>
                  <div className="mt-1 text-sm font-semibold">{priorityLabel}</div>
                </div>
                <div className={cardCls}>
                  <div className={`flex items-center gap-1 text-[11px] font-medium ${mutedCls}`}>
                    <User className="h-3 w-3" aria-hidden="true" />
                    <span>{isAr ? 'المفتش (سكوتر)' : 'Scooter attribué'}</span>
                  </div>
                  <div className="mt-1 text-xs font-semibold">
                    {anomaly.assignedToName ||
                      (isAr ? 'غير مسندة' : 'Non attribuée')}
                  </div>
                </div>
                <div className={cardCls}>
                  <div className={`flex items-center gap-1 text-[11px] font-medium ${mutedCls}`}>
                    <Radio className="h-3 w-3" aria-hidden="true" />
                    <span>{isAr ? 'المصدر' : 'Source'}</span>
                  </div>
                  <div className="mt-1 text-xs font-semibold">
                    {anomaly.origin === 'reseaux_sociaux'
                      ? pageMeta?.name ||
                        formatSocialPlatformLabel(anomaly.sourcePlatform)
                      : isAr
                        ? 'ميداني'
                        : 'Terrain'}
                  </div>
                </div>
              </div>

              {/* Taxonomy */}
              <div className={cardCls}>
                <div className={`mb-1.5 text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                  {isAr ? 'التصنيف' : 'Domaine & Type'}
                </div>
                <div className="text-xs font-semibold">
                  {isAr
                    ? anomaly.domaineAr || domainMeta?.domaineAr || anomaly.type
                    : domainMeta?.labelFr || anomaly.domaineAr || anomaly.type}
                </div>
                {(anomaly.subTypeAr || subTypeMeta) && (
                  <div className={`mt-1 text-xs ${mutedCls}`}>
                    {isAr
                      ? anomaly.subTypeAr || subTypeMeta?.labelAr
                      : subTypeMeta?.labelFr || anomaly.subTypeAr}
                  </div>
                )}
              </div>

              {/* Dates timeline */}
              <div className={cardCls}>
                <div className={`mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? 'التواريخ' : 'Horodatages'}</span>
                </div>
                <dl className="space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className={mutedCls}>
                      {isAr ? 'تاريخ التسجيل' : 'Déclaré le'}
                    </dt>
                    <dd className="font-mono tabular-nums">
                      {formatShortDate(anomaly.createdAt || anomaly.reportedAt, isAr)}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className={mutedCls}>
                      {isAr ? 'تحويل إلى بلاغ' : 'Qualifié en signalement'}
                    </dt>
                    <dd className="font-mono tabular-nums">
                      {anomaly.qualifiedAt
                        ? formatShortDate(anomaly.qualifiedAt, isAr)
                        : '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className={mutedCls}>
                      {isAr ? 'تاريخ المعالجة' : 'Traité le'}
                    </dt>
                    <dd className="font-mono tabular-nums">
                      {anomaly.resolvedAt
                        ? formatShortDate(anomaly.resolvedAt, isAr)
                        : '—'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Source Link */}
              {anomaly.sourceUrl && isSafeExternalUrl(anomaly.sourceUrl) && (
                <div className={cardCls}>
                  <div className={`mb-1.5 text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                    {isAr ? 'رابط المنشور' : 'Lien source'}
                  </div>
                  <a
                    href={anomaly.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`inline-flex max-w-full items-center gap-1.5 text-xs font-medium underline underline-offset-2 break-all ${
                      darkMode
                        ? 'text-[#7aa7ff] hover:text-white'
                        : 'text-[#0b3a8f] hover:text-slate-950'
                    }`}
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">{anomaly.sourceUrl}</span>
                  </a>
                </div>
              )}

              {/* Notes */}
              {anomaly.notes && (
                <div className={cardCls}>
                  <div className={`mb-1.5 text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                    {isAr ? 'ملاحظات' : 'Notes'}
                  </div>
                  <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                    {anomaly.notes}
                  </p>
                </div>
              )}

              {/* Photos */}
              <div className={cardCls}>
                <div className={`mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider ${mutedCls}`}>
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isAr ? 'الصور' : 'Photos'}</span>
                </div>
                {beforePhotos.length === 0 && afterPhotos.length === 0 ? (
                  <p className={`text-xs ${mutedCls}`}>
                    {isAr
                      ? 'لا توجد صور مرفقة حالياً.'
                      : 'Aucune photo enregistrée pour le moment.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className={`mb-1.5 text-[11px] font-semibold ${mutedCls}`}>
                        {isAr ? 'قبل' : 'AVANT'}
                      </div>
                      {beforePhotos.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setZoomedPhoto(beforePhotos[0])}
                          className="group block w-full overflow-hidden rounded-xl border border-white/15 cursor-pointer"
                        >
                          <img
                            src={beforePhotos[0]}
                            alt={isAr ? 'صورة قبل' : 'Photo AVANT'}
                            className="h-32 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </button>
                      ) : (
                        <div
                          className={`flex h-32 items-center justify-center rounded-xl border border-dashed text-[11px] ${
                            darkMode
                              ? 'border-white/15 text-slate-500'
                              : 'border-slate-300 text-slate-500'
                          }`}
                        >
                          {isAr ? 'غير متوفرة' : 'En attente'}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className={`mb-1.5 text-[11px] font-semibold ${mutedCls}`}>
                        {isAr ? 'بعد' : 'APRÈS'}
                      </div>
                      {afterPhotos.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setZoomedPhoto(afterPhotos[0])}
                          className="group block w-full overflow-hidden rounded-xl border border-emerald-500/35 cursor-pointer"
                        >
                          <img
                            src={afterPhotos[0]}
                            alt={isAr ? 'صورة بعد' : 'Photo APRÈS'}
                            className="h-32 w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                        </button>
                      ) : (
                        <div
                          className={`flex h-32 items-center justify-center rounded-xl border border-dashed text-[11px] ${
                            darkMode
                              ? 'border-white/15 text-slate-500'
                              : 'border-slate-300 text-slate-500'
                          }`}
                        >
                          {isAr ? 'غير متوفرة' : 'Aucune'}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {canQualifyThis && anomaly && (
              <div
                className={`border-t px-5 py-3.5 ${
                  darkMode ? 'border-white/[0.09]' : 'border-slate-200/90'
                }`}
              >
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
              </div>
            )}
          </motion.aside>

          {qualifyOpen && anomaly && (
            <QualifyInterceptionModal
              anomaly={anomaly}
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

          <AnimatePresence>
            {zoomedPhoto && (
              <motion.div
                initial={prefersReduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReduced ? undefined : { opacity: 0 }}
                className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-md"
                onClick={() => setZoomedPhoto(null)}
              >
                <motion.img
                  initial={prefersReduced ? false : { scale: 0.92, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={prefersReduced ? undefined : { scale: 0.94, opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 32 }}
                  src={zoomedPhoto}
                  alt={anomaly.reference}
                  className="max-h-[90vh] max-w-[90vw] rounded-2xl object-contain shadow-2xl"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
