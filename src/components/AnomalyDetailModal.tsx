import React, { useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  MapPin,
  Maximize2,
  Navigation,
  Satellite,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { CIRCONSCRIPTIONS, getEpicDisplayCode } from '../data/anomaliesData';
import {
  getDefaultTaxonomyForMacro,
  resolveAnomalyPriority,
} from '../data/anomalyTaxonomy';
import { useAuth } from '../context/AuthContext';
import { useTaxonomy } from '../context/TaxonomyContext';
import { getSocialPlatformLabel } from '../data/socialPagesData';
import { useI18n } from '../i18n';
import {
  AnomalyEventRecord,
  AnomalyPriority,
  AnomalyRecord,
  SocialPageRecord,
  SocialPlatform,
  UserRole,
} from '../types/anomaly';
import { api } from '../utils/api';
import { readImageAsCompressedDataUrl } from '../utils/imageUpload';
import { buildDirectionsUrl, buildMapPinUrl } from '../utils/platform';
import { isSafeExternalUrl } from '../utils/consentAndAnalytics';
import { canRoleQualifyInterception } from '../utils/qualifyPolicy';
import {
  formatTreatmentDateTime,
  formatTreatmentRole,
} from '../utils/treatmentFormat';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { OsMap, OsMapMarker, OsmTileLayer } from './OsMap';
import { QualifyInterceptionModal } from './QualifyInterceptionModal';
import { AuthImg } from './ui';

export type AnomalyModalTab = 'details' | 'edit';

interface AnomalyDetailModalProps {
  record: AnomalyRecord | null;
  initialTab?: AnomalyModalTab;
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
  onToggleStatus?: (id: string) => void;
  onLocateOnSatellite?: (id: string) => void;
  canValidate?: boolean;
  onValidate?: (
    id: string,
    decision: 'valide' | 'rejete',
    comment?: string
  ) => Promise<boolean | void> | boolean | void;
  onQualified?: (updated: AnomalyRecord) => void | Promise<void>;
}

const PRIORITY_META: Record<
  AnomalyPriority,
  { label: string; colorClass: string; dotClass: string }
> = {
  critique: {
    label: 'Urgent',
    colorClass: 'text-ruby',
    dotClass: 'bg-ruby',
  },
  haute: {
    label: 'Modéré',
    colorClass: 'text-amber',
    dotClass: 'bg-amber',
  },
  normale: {
    label: 'Faible',
    colorClass: 'text-emerald',
    dotClass: 'bg-emerald',
  },
};

export const AnomalyDetailModal: React.FC<AnomalyDetailModalProps> = ({
  record,
  initialTab = 'details',
  socialPages,
  onClose,
  onSaveEvidence,
  onToggleStatus,
  onLocateOnSatellite,
  canValidate = false,
  onValidate,
  onQualified,
}) => {
  const { user, settings } = useAuth();
  const { lang, t, formatValidation } = useI18n();
  const { groups, anomalyTypes } = useTaxonomy();
  const reduce = useReducedMotion();

  const [tab, setTab] = useState<AnomalyModalTab>(initialTab);
  const [mapLayer, setMapLayer] = useState<OsmTileLayer>('hybrid');
  const [zoomedPhoto, setZoomedPhoto] = useState<{
    url: string;
    title: string;
  } | null>(null);
  const [qualifyOpen, setQualifyOpen] = useState(false);

  // Evidence edit states
  const [sourcePageId, setSourcePageId] = useState<string>('');
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [photoBefore, setPhotoBefore] = useState<string>('');
  const [photoAfter, setPhotoAfter] = useState<string>('');
  const [markTreated, setMarkTreated] = useState<boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [events, setEvents] = useState<AnomalyEventRecord[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [validationCommentInput, setValidationCommentInput] = useState('');
  const [validationBusy, setValidationBusy] = useState(false);
  const [validationLocalError, setValidationLocalError] = useState<string | null>(
    null
  );

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, record?.id]);

  useEffect(() => {
    if (!record) {
      setEvents([]);
      setZoomedPhoto(null);
      setValidationCommentInput('');
      setValidationLocalError(null);
      return;
    }
    setSourcePageId(record.sourcePageId ?? '');
    setSourceUrl(record.sourceUrl ?? '');
    setPhotoBefore(record.photosAvant?.[0]?.url || record.photoBefore || '');
    setPhotoAfter(record.photosApres?.[0]?.url || record.photoAfter || '');
    setMarkTreated(record.status === 'treated');
    setUploadError(null);
    setZoomedPhoto(null);
    setValidationCommentInput('');
    setValidationLocalError(null);
    setEventsLoading(true);
    api
      .getAnomalyEvents(record.id)
      .then((res) => setEvents(res.events))
      .catch(() => setEvents([]))
      .finally(() => setEventsLoading(false));
  }, [record]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (zoomedPhoto) setZoomedPhoto(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, zoomedPhoto, onClose]);

  const circMeta = useMemo(
    () =>
      record
        ? CIRCONSCRIPTIONS.find((c) => c.id === record.circonscription)
        : undefined,
    [record]
  );

  const communeAr = useMemo(() => {
    if (!record || !circMeta) return undefined;
    return circMeta.communeDetails.find((d) => d.nameFr === record.commune)
      ?.nameAr;
  }, [record, circMeta]);

  const mapMarkers = useMemo<OsMapMarker[]>(() => {
    if (!record?.coordinates) return [];
    return [
      {
        id: record.id,
        lat: record.coordinates.lat,
        lng: record.coordinates.lng,
        label: `${record.reference} · ${record.location}`,
        color: record.status === 'treated' ? 'teal' : 'red',
      },
    ];
  }, [record]);

  if (!record) return null;

  const fallbackTax = getDefaultTaxonomyForMacro(record.type);
  const groupMeta = groups.find(
    (g) => g.ordre === (record.groupeOrdre ?? fallbackTax.groupeOrdre)
  );
  const typeMeta = anomalyTypes.find((tp) => tp.id === record.type);
  const domaineAr = record.domaineAr ?? fallbackTax.domaineAr;
  const subTypeAr = record.subTypeAr ?? fallbackTax.subTypeAr;
  const priority = resolveAnomalyPriority(record);
  const priorityMeta = PRIORITY_META[priority];
  const isTreated = record.status === 'treated';
  const isInterception =
    (record.reportNature ?? 'signalement') === 'interception';
  const canQualifyThis =
    canRoleQualifyInterception(user?.role, settings) &&
    isInterception &&
    !isTreated &&
    (user?.role === 'admin' || record.validationStatus !== 'valide');
  const sourcePage = socialPages.find((p) => p.id === record.sourcePageId);

  const displayBefore = record.photosAvant?.[0]?.url || record.photoBefore || '';
  const displayAfter = record.photosApres?.[0]?.url || record.photoAfter || '';

  const roleLabel = (role?: UserRole | null) => formatTreatmentRole(role, t);
  const formatDateTime = (iso?: string | null) =>
    formatTreatmentDateTime(iso, lang === 'ar' ? 'ar-DZ' : 'fr-FR');

  const treatmentEvents = events.filter(
    (ev) => ev.event === 'status_changed' && ev.toValue === 'treated'
  );
  const lastTreatmentEvent = treatmentEvents[treatmentEvents.length - 1];
  const treatmentName =
    lastTreatmentEvent?.userName || record.treatedByName || null;
  const treatmentRole =
    lastTreatmentEvent?.userRole ?? record.treatedByRole ?? null;
  const treatmentAt =
    lastTreatmentEvent?.createdAt || record.resolvedAt || record.updatedAt || null;

  const handleFileChange = async (
    file: File | undefined,
    target: 'before' | 'after'
  ) => {
    if (!file) return;
    setUploadError(null);
    try {
      const dataUrl = await readImageAsCompressedDataUrl(file);
      if (target === 'before') setPhotoBefore(dataUrl);
      else setPhotoAfter(dataUrl);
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

  const handleValidationAction = async (decision: 'valide' | 'rejete') => {
    if (!onValidate) return;
    setValidationLocalError(null);
    const trimmed = validationCommentInput.trim();
    if (decision === 'rejete' && trimmed.length < 3) {
      setValidationLocalError(
        'Veuillez saisir ou sélectionner un motif de rejet (min. 3 caractères).'
      );
      return;
    }
    setValidationBusy(true);
    try {
      const ok = await onValidate(
        record.id,
        decision,
        decision === 'rejete' ? trimmed : trimmed || 'Conforme'
      );
      if (ok !== false) {
        setValidationCommentInput('');
        onClose();
      }
    } finally {
      setValidationBusy(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[1200] flex items-center justify-center bg-ink/55 p-3 sm:p-5 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="anomaly-detail-modal-title"
    >
      <motion.div
        initial={reduce ? false : { opacity: 0, y: 12, scale: 0.99 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.18, ease: [0.2, 0.8, 0.2, 1] }}
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface text-ink shadow-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <header className="shrink-0 border-b border-line bg-surface px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono-tabular font-extrabold text-ink">
                  {record.reference}
                </span>
                <span className="text-muted">·</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-bold ${priorityMeta.colorClass}`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${priorityMeta.dotClass}`}
                  />
                  {priorityMeta.label}
                </span>
                <span className="text-muted">·</span>
                <span
                  className={`font-bold ${
                    isInterception ? 'text-amber' : 'text-emerald'
                  }`}
                >
                  {isInterception ? t('natureInterception') : t('natureSignalement')}
                </span>
                <span className="text-muted">·</span>
                <span className="font-mono-tabular font-bold text-primary">
                  {getEpicDisplayCode(record.epic)}
                </span>
                <span className="text-muted">·</span>
                <span
                  className={`font-bold ${
                    isTreated ? 'text-emerald' : 'text-ruby'
                  }`}
                >
                  {isTreated ? 'Traité' : 'Non traité'}
                </span>
              </div>

              <h2
                id="anomaly-detail-modal-title"
                className="mt-1 font-display text-base font-extrabold tracking-tight text-ink sm:text-lg"
              >
                {record.commune} — {record.location}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Mode Tabs */}
          <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => setTab('details')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                tab === 'details'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-canvas-soft text-muted hover:text-ink'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Fiche détaillée &amp; Localisation</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('edit')}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors cursor-pointer ${
                tab === 'edit'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-canvas-soft text-muted hover:text-ink'
              }`}
            >
              <Camera className="h-3.5 w-3.5" />
              <span>Modifier preuves Avant / Après &amp; Source</span>
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        {tab === 'details' ? (
          <div className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6">
            {/* Section 1: Before / After Photos & Interactive Slider */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted">
                  <Camera className="h-3.5 w-3.5 text-primary" />
                  <span>Preuves photographiques Avant / Après</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setTab('edit')}
                  className="text-xs font-bold text-primary hover:underline cursor-pointer"
                >
                  Ajouter / modifier les photos
                </button>
              </div>

              {displayBefore && displayAfter && (
                <div className="rounded-xl border border-line bg-canvas-soft p-3">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-muted">
                    <span>Comparaison interactive Avant / Après</span>
                    <span>Glissez le curseur</span>
                  </div>
                  <BeforeAfterSlider
                    beforeUrl={displayBefore}
                    afterUrl={displayAfter}
                  />
                </div>
              )}

              <div className="grid gap-3.5 sm:grid-cols-2">
                {/* Photo Avant */}
                <div className="rounded-xl border border-line bg-canvas-soft p-3">
                  <div className="mb-2 flex items-center justify-between text-xs font-bold">
                    <span className="text-ruby">Photo AVANT traitement</span>
                    {displayBefore && (
                      <button
                        type="button"
                        onClick={() =>
                          setZoomedPhoto({
                            url: displayBefore,
                            title: `${record.reference} — Photo AVANT`,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <Maximize2 className="h-3 w-3" />
                        <span>Agrandir</span>
                      </button>
                    )}
                  </div>
                  <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-line bg-surface">
                    {displayBefore ? (
                      <button
                        type="button"
                        onClick={() =>
                          setZoomedPhoto({
                            url: displayBefore,
                            title: `${record.reference} — Photo AVANT`,
                          })
                        }
                        className="h-full w-full cursor-zoom-in"
                      >
                        <AuthImg
                          src={displayBefore}
                          alt="Anomalie avant traitement"
                          fallbackIconClassName="h-7 w-7 opacity-60"
                          className="h-full w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
                        />
                      </button>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1 text-muted">
                        <ImageIcon className="h-6 w-6 opacity-60" />
                        <span className="text-xs">Aucune photo avant</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Photo Après */}
                <div className="rounded-xl border border-line bg-canvas-soft p-3">
                  <div className="mb-2 flex items-center justify-between text-xs font-bold">
                    <span className="text-emerald">Photo APRÈS traitement</span>
                    {displayAfter && (
                      <button
                        type="button"
                        onClick={() =>
                          setZoomedPhoto({
                            url: displayAfter,
                            title: `${record.reference} — Photo APRÈS`,
                          })
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <Maximize2 className="h-3 w-3" />
                        <span>Agrandir</span>
                      </button>
                    )}
                  </div>
                  <div className="aspect-[16/10] w-full overflow-hidden rounded-lg border border-line bg-surface">
                    {displayAfter ? (
                      <button
                        type="button"
                        onClick={() =>
                          setZoomedPhoto({
                            url: displayAfter,
                            title: `${record.reference} — Photo APRÈS`,
                          })
                        }
                        className="h-full w-full cursor-zoom-in"
                      >
                        <AuthImg
                          src={displayAfter}
                          alt="Résultat après traitement"
                          fallbackIconClassName="h-7 w-7 opacity-60"
                          className="h-full w-full object-cover transition-transform duration-200 hover:scale-[1.02]"
                        />
                      </button>
                    ) : (
                      <div className="flex h-full flex-col items-center justify-center gap-1 text-muted">
                        <ImageIcon className="h-6 w-6 opacity-60" />
                        <span className="text-xs">Aucune photo après</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Section 2: Location Details + Interactive Mini-Map */}
            <section className="rounded-xl border border-line bg-canvas-soft p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted">
                  <MapPin className="h-3.5 w-3.5 text-emerald" />
                  <span>Localisation &amp; Coordonnées GPS</span>
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {record.coordinates && (
                    <>
                      <a
                        href={buildMapPinUrl(
                          record.coordinates.lat,
                          record.coordinates.lng,
                          record.reference
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-canvas-soft"
                      >
                        <ExternalLink className="h-3 w-3 text-primary" />
                        <span>Carte GPS</span>
                      </a>
                      <a
                        href={buildDirectionsUrl({
                          destination: record.coordinates,
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-canvas-soft"
                      >
                        <Navigation className="h-3 w-3 text-emerald" />
                        <span>Itinéraire</span>
                      </a>
                    </>
                  )}
                  {onLocateOnSatellite && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLocateOnSatellite(record.id);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-primary/25 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary hover:bg-primary/15 cursor-pointer"
                    >
                      <Satellite className="h-3 w-3" />
                      <span>Vue Satellite complète</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                <div className="rounded-lg border border-line bg-surface p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Circonscription
                  </div>
                  <div className="mt-0.5 font-bold text-ink">
                    {circMeta?.label ?? record.circonscription}
                  </div>
                  {circMeta?.labelAr && (
                    <div
                      dir="rtl"
                      className="font-arabic text-[11px] text-muted"
                    >
                      {circMeta.labelAr}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-line bg-surface p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Commune
                  </div>
                  <div className="mt-0.5 font-bold text-ink">
                    {record.commune}
                  </div>
                  {communeAr && (
                    <div
                      dir="rtl"
                      className="font-arabic text-[11px] text-muted"
                    >
                      {communeAr}
                    </div>
                  )}
                </div>

                <div className="rounded-lg border border-line bg-surface p-2.5 sm:col-span-2 lg:col-span-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Adresse / Repère
                  </div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {record.location}
                  </div>
                </div>

                <div className="rounded-lg border border-line bg-surface p-2.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-muted">
                    Position GPS
                  </div>
                  <div className="mt-0.5 font-mono-tabular font-bold text-ink">
                    {record.coordinates
                      ? `${record.coordinates.lat.toFixed(5)}, ${record.coordinates.lng.toFixed(5)}`
                      : 'Non géolocalisée'}
                  </div>
                </div>
              </div>

              {record.coordinates ? (
                <div className="space-y-2">
                  <div className="relative h-60 overflow-hidden rounded-xl border border-line bg-surface">
                    <OsMap
                      center={[record.coordinates.lat, record.coordinates.lng]}
                      zoom={16}
                      markers={mapMarkers}
                      selectedMarkerId={record.id}
                      tileLayer={mapLayer}
                      allowFullscreen
                    />
                    <div className="absolute end-2.5 top-2.5 z-[400] inline-flex items-center gap-1 rounded-lg border border-line bg-surface/92 p-0.5 text-[11px] font-semibold shadow-sm backdrop-blur-sm">
                      {(
                        [
                          { id: 'plan', label: 'Plan' },
                          { id: 'hybrid', label: 'Hybride' },
                          { id: 'satellite', label: 'Satellite' },
                        ] as const
                      ).map((layer) => (
                        <button
                          key={layer.id}
                          type="button"
                          onClick={() => setMapLayer(layer.id)}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 cursor-pointer ${
                            mapLayer === layer.id
                              ? 'bg-primary text-white'
                              : 'text-muted hover:text-ink'
                          }`}
                        >
                          <Layers className="h-3 w-3" />
                          <span>{layer.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <a
                      href={buildMapPinUrl(
                        record.coordinates.lat,
                        record.coordinates.lng,
                        record.reference
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft"
                    >
                      <MapPin className="h-3.5 w-3.5 text-emerald" />
                      <span>Ouvrir sur la carte</span>
                    </a>
                    <a
                      href={buildDirectionsUrl({
                        destination: record.coordinates,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald px-3 text-xs font-bold text-white hover:brightness-110"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Itinéraire GPS</span>
                    </a>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-line bg-surface px-4 py-4 text-center text-xs text-muted">
                  Aucune coordonnée GPS enregistrée pour ce dossier. Utilisez
                  « Vue Satellite complète » ou le module Expert pour placer le
                  point.
                </div>
              )}
            </section>

            {/* Section 3: Classification, Observations & Social Origin */}
            <section className="grid gap-3.5 md:grid-cols-2">
              <div className="rounded-xl border border-line bg-surface p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                  Classification &amp; Observations
                </h3>
                <dl className="space-y-2 text-xs">
                  <div>
                    <dt className="text-[11px] font-semibold text-muted">
                      Groupe / Typologie
                    </dt>
                    <dd className="font-semibold text-ink">
                      {groupMeta?.labelFr ?? typeMeta?.labelFr}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold text-muted">
                      Domaine &amp; Sous-type
                    </dt>
                    <dd
                      dir="rtl"
                      style={{ textAlign: 'left' }}
                      className="font-arabic font-bold text-ink"
                    >
                      {domaineAr}
                      {subTypeAr ? ` · ${subTypeAr}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] font-semibold text-muted">
                      Observations terrain
                    </dt>
                    <dd className="mt-0.5 rounded-lg border border-line bg-canvas-soft p-2.5 text-ink">
                      {record.notes || 'Aucune observation complémentaire.'}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-line bg-surface p-4 space-y-2.5">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted">
                  Traçabilité &amp; Origine
                </h3>
                <dl className="space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted inline-flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5" /> Signalée le
                    </dt>
                    <dd className="font-mono-tabular font-bold text-ink">
                      {record.reportedAt} ({record.week})
                    </dd>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted inline-flex items-center gap-1">
                      <Share2 className="h-3.5 w-3.5" /> Source
                    </dt>
                    <dd className="font-semibold text-ink text-end">
                      {sourcePage
                        ? `${sourcePage.name} (${getSocialPlatformLabel(sourcePage.platform)})`
                        : record.origin === 'reseaux_sociaux'
                          ? 'Réseaux sociaux'
                          : 'Constat direct terrain'}
                    </dd>
                  </div>

                  {record.sourceUrl && isSafeExternalUrl(record.sourceUrl) && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">Lien publication</dt>
                      <dd>
                        <a
                          href={record.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                        >
                          <span>Ouvrir le post</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </dd>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-muted inline-flex items-center gap-1">
                      <UserCheck className="h-3.5 w-3.5" /> Créée / Assignée
                    </dt>
                    <dd className="font-semibold text-ink text-end">
                      {record.createdByName || 'Système'}
                      {record.assignedToName
                        ? ` → ${record.assignedToName}`
                        : ''}
                    </dd>
                  </div>

                  {treatmentName && (
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald" />{' '}
                        Traitée par
                      </dt>
                      <dd className="font-semibold text-emerald text-end">
                        {treatmentName}
                        {treatmentRole ? ` · ${roleLabel(treatmentRole)}` : ''}
                        {treatmentAt ? ` · ${formatDateTime(treatmentAt)}` : ''}
                      </dd>
                    </div>
                  )}

                  {record.validationStatus &&
                    record.validationStatus !== 'na' && (
                      <div className="flex items-center justify-between gap-2">
                        <dt className="text-muted inline-flex items-center gap-1">
                          <ShieldCheck className="h-3.5 w-3.5 text-primary" />{' '}
                          Validation
                        </dt>
                        <dd className="font-bold text-ink text-end">
                          {formatValidation(record.validationStatus)}
                          {record.validatedByName
                            ? ` (${record.validatedByName})`
                            : ''}
                        </dd>
                      </div>
                    )}
                </dl>
              </div>
            </section>

            {/* Interactive Validation Panel for Admin & Chef de Section */}
            {canValidate &&
              onValidate &&
              (isTreated ||
                record.validationStatus === 'en_attente' ||
                record.validationStatus === 'rejete') && (
                <section className="rounded-xl border border-primary/25 bg-primary/5 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-ink">
                      <ShieldCheck className="h-4 w-4 text-primary" />
                      <span>Contrôle &amp; Validation du traitement</span>
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${
                        record.validationStatus === 'valide'
                          ? 'bg-emerald/15 text-emerald'
                          : record.validationStatus === 'rejete'
                            ? 'bg-ruby/15 text-ruby'
                            : 'bg-amber/15 text-amber'
                      }`}
                    >
                      {record.validationStatus && record.validationStatus !== 'na'
                        ? formatValidation(record.validationStatus)
                        : 'Prêt pour contrôle'}
                    </span>
                  </div>

                  {record.validationComment && (
                    <div className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink">
                      <span className="font-semibold text-muted">
                        Dernier commentaire :{' '}
                      </span>
                      {record.validationComment}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      'Photo APRÈS floue',
                      'Déchets encore présents',
                      'Localisation imprécise',
                      'Preuve insuffisante',
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setValidationCommentInput(preset);
                          setValidationLocalError(null);
                        }}
                        className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          validationCommentInput === preset
                            ? 'border-ruby bg-ruby/10 text-ruby'
                            : 'border-line bg-surface text-muted hover:text-ink'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={validationCommentInput}
                      onChange={(e) => {
                        setValidationCommentInput(e.target.value);
                        if (validationLocalError) setValidationLocalError(null);
                      }}
                      placeholder="Commentaire de validation ou motif de rejet (obligatoire si rejet)..."
                      className="flex-1 min-h-10 rounded-lg border border-line bg-surface px-3 text-xs text-ink focus:border-primary focus:outline-none"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={
                          validationBusy || record.validationStatus === 'valide'
                        }
                        onClick={() => void handleValidationAction('valide')}
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-emerald px-3.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                      >
                        {validationBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {record.validationStatus === 'valide'
                            ? 'Déjà validée'
                            : 'Valider'}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={validationBusy}
                        onClick={() => void handleValidationAction('rejete')}
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-ruby/35 bg-ruby/10 px-3.5 text-xs font-bold text-ruby hover:bg-ruby/15 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>Rejeter</span>
                      </button>
                    </div>
                  </div>
                  {validationLocalError && (
                    <p className="text-[11px] font-semibold text-ruby">
                      {validationLocalError}
                    </p>
                  )}
                </section>
              )}

            {/* Section 4: Chronological History */}
            <section className="rounded-xl border border-line bg-canvas-soft p-4 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted">
                <span>Historique complet ({events.length})</span>
                {eventsLoading && <span>Chargement…</span>}
              </div>
              {events.length === 0 ? (
                <p className="text-xs text-muted">
                  Aucun événement enregistré dans le journal pour ce dossier.
                </p>
              ) : (
                <div className="max-h-40 space-y-1.5 overflow-y-auto text-xs">
                  {events.map((ev) => (
                    <div
                      key={ev.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2"
                    >
                      <span className="text-ink">
                        <strong>{ev.userName || t('roleSystem')}</strong>
                        {ev.userRole ? ` · ${roleLabel(ev.userRole)}` : ''} ·{' '}
                        <span className="text-muted">{ev.event}</span>
                        {ev.toValue ? (
                          <span className="font-semibold"> ({ev.toValue})</span>
                        ) : null}
                        {ev.comment ? ` — ${ev.comment}` : ''}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-muted">
                        {formatDateTime(ev.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        ) : (
          <form
            onSubmit={handleSave}
            className="flex-1 space-y-5 overflow-y-auto p-5 sm:p-6"
          >
            {/* Social link & Page source */}
            <div className="grid grid-cols-1 gap-4 rounded-xl border border-line bg-canvas-soft p-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink">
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
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-primary focus:outline-none"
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
                <label className="mb-1 block text-xs font-semibold text-ink">
                  Lien de la publication sociale
                </label>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Link2 className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
                    <input
                      type="url"
                      value={sourceUrl}
                      onChange={(e) => setSourceUrl(e.target.value)}
                      placeholder="https://facebook.com/.../posts/..."
                      className="w-full rounded-lg border border-line bg-surface py-2 pe-3 ps-8 text-xs text-ink focus:border-primary focus:outline-none"
                    />
                  </div>
                  {sourceUrl && isSafeExternalUrl(sourceUrl) && (
                    <a
                      href={sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Ouvrir le lien du signalement"
                      className="shrink-0 rounded-lg border border-line bg-surface p-2 text-primary hover:bg-canvas-soft"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            {uploadError && (
              <div className="rounded-lg border border-ruby/30 bg-ruby/10 px-3 py-2 text-xs text-ruby">
                {uploadError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {/* Photo Avant Edit */}
              <div className="space-y-3 rounded-xl border border-ruby/25 bg-ruby/5 p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-ruby">
                    <Camera className="h-4 w-4" />
                    Photo AVANT traitement
                  </span>
                  {photoBefore && (
                    <button
                      type="button"
                      onClick={() => setPhotoBefore('')}
                      className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ruby cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Retirer
                    </button>
                  )}
                </div>

                <div className="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-ruby/30 bg-surface">
                  {photoBefore ? (
                    <AuthImg
                      src={photoBefore}
                      alt="Anomalie avant traitement"
                      fallbackIconClassName="h-7 w-7 opacity-60"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="space-y-1 p-4 text-center text-muted">
                      <ImageIcon className="mx-auto h-7 w-7" />
                      <div className="text-xs">Aucune photo avant</div>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-soft">
                    <Upload className="h-3.5 w-3.5" />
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
                    className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[11px] text-ink focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              {/* Photo Après Edit */}
              <div className="space-y-3 rounded-xl border border-emerald/25 bg-emerald/5 p-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald">
                    <CheckCircle2 className="h-4 w-4" />
                    Photo APRÈS traitement
                  </span>
                  {photoAfter && (
                    <button
                      type="button"
                      onClick={() => setPhotoAfter('')}
                      className="inline-flex items-center gap-1 text-[11px] text-muted hover:text-ruby cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Retirer
                    </button>
                  )}
                </div>

                <div className="flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-emerald/30 bg-surface">
                  {photoAfter ? (
                    <AuthImg
                      src={photoAfter}
                      alt="Résultat après traitement"
                      fallbackIconClassName="h-7 w-7 opacity-60"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="space-y-1 p-4 text-center text-muted">
                      <ImageIcon className="mx-auto h-7 w-7" />
                      <div className="text-xs">Aucune photo après</div>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink transition-colors hover:bg-canvas-soft">
                    <Upload className="h-3.5 w-3.5" />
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
                    className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-[11px] text-ink focus:border-primary focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <label className="flex cursor-pointer select-none items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={markTreated}
                onChange={(e) => setMarkTreated(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--color-emerald)]"
              />
              Marquer ce signalement comme{' '}
              <strong className="text-emerald">Traité (clôturé)</strong>
            </label>

            <div className="flex items-center justify-end gap-3 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setTab('details')}
                className="rounded-lg border border-line bg-surface px-4 py-2 text-xs font-semibold text-muted hover:text-ink cursor-pointer"
              >
                Retour aux détails
              </button>
              <button
                type="submit"
                className="rounded-lg bg-primary px-4 py-2 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
              >
                Enregistrer les preuves
              </button>
            </div>
          </form>
        )}

        {/* Details Tab Sticky Footer */}
        {tab === 'details' && (
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-canvas-soft px-5 py-3 sm:px-6">
            <div className="flex flex-wrap items-center gap-2">
              {onToggleStatus && (
                <button
                  type="button"
                  onClick={() => onToggleStatus(record.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    isTreated
                      ? 'border-emerald/30 bg-emerald/10 text-emerald hover:bg-emerald/15'
                      : 'border-ruby/30 bg-ruby/10 text-ruby hover:bg-ruby/15'
                  }`}
                >
                  {isTreated ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Traité (cliquer pour rouvrir)</span>
                    </>
                  ) : (
                    <>
                      <Clock className="h-3.5 w-3.5" />
                      <span>Marquer comme traité</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {canQualifyThis && (
                <button
                  type="button"
                  onClick={() => setQualifyOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-amber-500 cursor-pointer"
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  <span>{lang === 'ar' ? 'توثيق الرصد' : 'Capter l’interception'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('edit')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5 text-primary" />
                <span>Modifier preuves</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-primary px-4 py-1.5 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </footer>
        )}
      </motion.div>

      {/* Fullscreen Photo Lightbox */}
      {zoomedPhoto && (
        <div
          className="fixed inset-0 z-[1300] flex flex-col items-center justify-center bg-black/90 p-4"
          onClick={(e) => {
            e.stopPropagation();
            setZoomedPhoto(null);
          }}
        >
          <div className="mb-3 flex w-full max-w-5xl items-center justify-between text-white">
            <span className="font-mono-tabular text-xs font-bold">
              {zoomedPhoto.title}
            </span>
            <button
              type="button"
              onClick={() => setZoomedPhoto(null)}
              aria-label="Fermer l'aperçu photo"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <AuthImg
            src={zoomedPhoto.url}
            alt={zoomedPhoto.title}
            onClick={(e) => e.stopPropagation()}
            fallbackIconClassName="h-10 w-10 opacity-70"
            className="max-h-[82dvh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}

      {qualifyOpen && (
        <QualifyInterceptionModal
          anomaly={record}
          settings={settings}
          onClose={() => setQualifyOpen(false)}
          onQualified={async (updated) => {
            setQualifyOpen(false);
            if (onQualified) {
              await onQualified(updated);
            }
          }}
        />
      )}
    </div>
  );
};
