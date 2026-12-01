import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  ListChecks,
  Map as MapIcon,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Wrench,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS, WEEKS } from '../data/anomaliesData';
import {
  getSuggestedPriorityForDomain,
  resolveEpicForDomainAndCirc,
} from '../data/anomalyTaxonomy';
import { useAuth } from '../context/AuthContext';
import { useTaxonomy } from '../context/TaxonomyContext';
import { useI18n } from '../i18n';
import {
  AnomalyEventRecord,
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
  EpicCode,
  ReportNature,
  SocialPageRecord,
  WeekId,
} from '../types/anomaly';
import { api, ApiError } from '../utils/api';
import { readImageAsCompressedDataUrl } from '../utils/imageUpload';
import { enqueueOfflineOp } from '../utils/offlineQueue';
import { AnomalyLocationPicker } from './AnomalyLocationPicker';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { FieldTreatmentModal } from './FieldTreatmentModal';
import { SatellitePointsNoirsView } from './SatellitePointsNoirsView';

export type ScooterTab = 'perimeter' | 'todo' | 'mine' | 'map';

interface ScooterWorkspaceProps {
  anomalies: AnomalyRecord[];
  socialPages: SocialPageRecord[];
  selectedWeek: WeekId;
  onRefresh: () => Promise<void>;
  activeTab?: ScooterTab;
  onTabChange?: (tab: ScooterTab) => void;
}

export const ScooterWorkspace: React.FC<ScooterWorkspaceProps> = ({
  anomalies,
  socialPages,
  selectedWeek,
  onRefresh,
  activeTab,
  onTabChange,
}) => {
  const { user, scope } = useAuth();
  const { groups, domains, epics } = useTaxonomy();
  const { lang, t, formatStatus, formatValidation } = useI18n();

  const [internalTab, setInternalTab] = useState<ScooterTab>('perimeter');
  const tab = activeTab ?? internalTab;
  const setTab = (next: ScooterTab) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [search, setSearch] = useState('');
  const [natureFilter, setNatureFilter] = useState<'all' | ReportNature>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [expertTreatmentId, setExpertTreatmentId] = useState<string | null>(null);

  // Detail modal state
  const [events, setEvents] = useState<AnomalyEventRecord[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [afterPreview, setAfterPreview] = useState<string | null>(null);
  const [statusComment, setStatusComment] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Create modal state
  const allowedCircs = useMemo(() => {
    if (!scope || scope.all) return CIRCONSCRIPTIONS;
    return CIRCONSCRIPTIONS.filter((c) => scope.circonscriptions.includes(c.id));
  }, [scope]);

  const [circId, setCircId] = useState<CirconscriptionId>(
    () => allowedCircs[0]?.id || 'sidi_mhamed'
  );

  const allowedCommunes = useMemo(() => {
    const ca = CIRCONSCRIPTIONS.find((c) => c.id === circId);
    if (!ca) return [];
    if (!scope || scope.all) return ca.communes;
    return ca.communes.filter((com) => scope.communes.includes(com));
  }, [circId, scope]);

  const [commune, setCommune] = useState<string>(
    () => allowedCommunes[0] || ''
  );
  const [selectedDomainOrder, setSelectedDomainOrder] = useState<number>(1);
  const [selectedSubTypeOrder, setSelectedSubTypeOrder] = useState<number>(1);
  const [priority, setPriority] = useState<AnomalyPriority>('haute');
  const [epic, setEpic] = useState<EpicCode>('NETCOM');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | undefined>(
    undefined
  );
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);
  const [beforePreview, setBeforePreview] = useState<string | null>(null);
  const [sourcePageId, setSourcePageId] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [createBusy, setCreateBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  useEffect(() => {
    if (allowedCircs.length > 0 && !allowedCircs.some((c) => c.id === circId)) {
      setCircId(allowedCircs[0].id);
    }
  }, [allowedCircs, circId]);

  useEffect(() => {
    if (allowedCommunes.length > 0 && !allowedCommunes.includes(commune)) {
      setCommune(allowedCommunes[0]);
    }
  }, [allowedCommunes, commune]);

  const selectedDomain = useMemo(
    () => domains.find((d) => d.ordre === selectedDomainOrder) ?? domains[0],
    [domains, selectedDomainOrder]
  );
  const selectedSubType = useMemo(
    () =>
      selectedDomain.types.find((t) => t.ordre === selectedSubTypeOrder) ??
      selectedDomain.types[0],
    [selectedDomain, selectedSubTypeOrder]
  );

  useEffect(() => {
    if (domains.length === 0) return;
    if (domains.some((domain) => domain.ordre === selectedDomainOrder)) return;
    const firstDomain = domains[0];
    setSelectedDomainOrder(firstDomain.ordre);
    setSelectedSubTypeOrder(firstDomain.types[0]?.ordre ?? 1);
    setPriority(
      getSuggestedPriorityForDomain(
        firstDomain.groupeOrdre,
        firstDomain.macroType,
        firstDomain.ordre
      )
    );
  }, [domains, selectedDomainOrder]);

  useEffect(() => {
    if (selectedDomain.types.length === 0) return;
    if (
      selectedDomain.types.some((type) => type.ordre === selectedSubTypeOrder)
    ) {
      return;
    }
    setSelectedSubTypeOrder(selectedDomain.types[0].ordre);
  }, [selectedDomain, selectedSubTypeOrder]);

  useEffect(() => {
    setEpic((current) =>
      current === 'NETCOM' || current === 'EXTRANET'
        ? resolveEpicForDomainAndCirc(current, circId)
        : current
    );
  }, [circId]);

  const handleDomainChange = (nextDomainOrder: number) => {
    const next =
      domains.find((d) => d.ordre === nextDomainOrder) ?? selectedDomain;
    setSelectedDomainOrder(next.ordre);
    setSelectedSubTypeOrder(next.types[0]?.ordre ?? 1);
    setPriority(
      getSuggestedPriorityForDomain(next.groupeOrdre, next.macroType, next.ordre)
    );
    setEpic(resolveEpicForDomainAndCirc(next.suggestedEpic, circId));
  };

  const selectedAnomaly = useMemo(
    () => anomalies.find((a) => a.id === selectedId) || null,
    [anomalies, selectedId]
  );
  const expertTreatmentRecord = useMemo(
    () => anomalies.find((a) => a.id === expertTreatmentId) || null,
    [anomalies, expertTreatmentId]
  );

  useEffect(() => {
    if (!selectedAnomaly) {
      setEvents([]);
      setAfterFile(null);
      setAfterPreview(null);
      setStatusComment('');
      setActionMsg(null);
      return;
    }
    setEventsLoading(true);
    api
      .getAnomalyEvents(selectedAnomaly.id)
      .then((res) => setEvents(res.events))
      .catch(() => setEvents([]))
      .finally(() => setEventsLoading(false));
  }, [selectedAnomaly]);

  const rejectedAlerts = useMemo(
    () =>
      anomalies.filter(
        (a) =>
          a.validationStatus === 'rejete' &&
          (a.treatedBy === user?.id || a.assignedTo === user?.id)
      ),
    [anomalies, user?.id]
  );

  const visibleAnomalies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return anomalies.filter((a) => {
      if (tab === 'todo' && a.status === 'treated') return false;
      if (
        natureFilter !== 'all' &&
        (a.reportNature ?? 'signalement') !== natureFilter
      ) {
        return false;
      }
      if (
        tab === 'mine' &&
        a.treatedBy !== user?.id &&
        a.createdBy !== user?.id
      ) {
        return false;
      }
      if (q) {
        const hay = `${a.reference} ${a.commune} ${a.location} ${a.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [anomalies, tab, search, natureFilter, user?.id]);

  const counts = useMemo(() => {
    const total = anomalies.length;
    const todo = anomalies.filter((a) => a.status !== 'treated').length;
    const inProg = anomalies.filter((a) => a.status === 'in_progress').length;
    const treated = anomalies.filter((a) => a.status === 'treated').length;
    return { total, todo, inProg, treated };
  }, [anomalies]);

  const handleBeforeFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await readImageAsCompressedDataUrl(file, 1280, 0.82);
    setBeforePreview(compressed);
  };

  const handleAfterFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAfterFile(file);
    const compressed = await readImageAsCompressedDataUrl(file, 1280, 0.82);
    setAfterPreview(compressed);
  };

  const submitNewAnomaly = async (confirmDuplicate = false) => {
    setCreateError(null);
    setDuplicateWarning(null);
    if (!commune || !location.trim()) {
      setCreateError('Veuillez renseigner la commune et le lieu précis.');
      return;
    }

    const payload = {
      week: selectedWeek || WEEKS[WEEKS.length - 1].id,
      circonscription: circId,
      commune,
      type: selectedDomain.macroType,
      groupeOrdre: selectedDomain.groupeOrdre,
      domaineOrdre: selectedDomain.ordre,
      domaineAr: selectedDomain.domaineAr,
      subTypeOrdre: selectedSubType?.ordre ?? 1,
      subTypeAr: selectedSubType?.labelAr,
      priority,
      epic,
      status: 'untreated' as const,
      location: location.trim(),
      notes: notes.trim() || 'Signalement réseaux sociaux scooter.',
      coordinates: coords,
      placeId,
      origin: 'reseaux_sociaux' as const,
      sourcePageId: sourcePageId || undefined,
      sourceUrl: sourceUrl.trim() || undefined,
      photoBefore: beforePreview || undefined,
      confirmDuplicate,
    };

    setCreateBusy(true);
    try {
      if (!navigator.onLine) {
        await enqueueOfflineOp({ kind: 'create_anomaly', payload });
        setShowCreate(false);
        resetCreateForm();
        setActionMsg('Signalement enregistré hors ligne. Il sera synchronisé dès le retour réseau.');
        return;
      }

      await api.createAnomaly(payload);
      await onRefresh();
      setShowCreate(false);
      resetCreateForm();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.status === 409 ||
          err.code === 'DUPLICATE_SOURCE_URL' ||
          err.code === 'DUPLICATE_PROXIMITY' ||
          err.code === 'DUPLICATE_WARNING')
      ) {
        setDuplicateWarning(err.message);
      } else if (err instanceof ApiError) {
        setCreateError(err.message);
      } else {
        await enqueueOfflineOp({ kind: 'create_anomaly', payload });
        setShowCreate(false);
        resetCreateForm();
        setActionMsg('Réseau instable : signalement placé en file hors ligne.');
      }
    } finally {
      setCreateBusy(false);
    }
  };

  const resetCreateForm = () => {
    setLocation('');
    setNotes('');
    setCoords(undefined);
    setPlaceId(undefined);
    setBeforePreview(null);
    setSourcePageId('');
    setSourceUrl('');
    setDuplicateWarning(null);
    setCreateError(null);
    handleDomainChange(1);
  };

  const handleStatusUpdate = async (nextStatus: AnomalyStatus) => {
    if (!selectedAnomaly) return;
    setActionMsg(null);

    const hasExistingAfter = Boolean(
      selectedAnomaly.photoAfter ||
        (selectedAnomaly.photosApres && selectedAnomaly.photosApres.length > 0)
    );

    if (nextStatus === 'treated' && !hasExistingAfter && !afterFile && !afterPreview) {
      setActionMsg(
        'Une photo APRÈS intervention est obligatoire pour marquer Traitée.'
      );
      return;
    }

    setActionBusy(true);
    try {
      if (!navigator.onLine) {
        await enqueueOfflineOp({
          kind: 'update_status',
          anomalyId: selectedAnomaly.id,
          status: nextStatus,
          comment: statusComment.trim() || undefined,
          afterPhotoDataUrl: afterPreview || undefined,
        });
        setActionMsg('Intervention enregistrée hors ligne (synchronisation auto dès connexion).');
        setSelectedId(null);
        return;
      }

      if (afterFile) {
        await api.uploadAnomalyPhoto(selectedAnomaly.id, 'apres', afterFile);
      }
      await api.updateAnomalyStatus(
        selectedAnomaly.id,
        nextStatus,
        statusComment.trim() || undefined
      );
      await onRefresh();
      setAfterFile(null);
      setAfterPreview(null);
      setStatusComment('');
      setActionMsg(
        nextStatus === 'treated'
          ? 'Anomalie marquée Traitée et envoyée en validation au Chef de Section.'
          : 'Statut mis à jour en En cours.'
      );
    } catch (err) {
      setActionMsg(
        err instanceof ApiError
          ? err.message
          : 'Erreur lors de la mise à jour.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const selectedBeforeUrl =
    selectedAnomaly?.photosAvant?.[0]?.url ||
    selectedAnomaly?.photoBefore ||
    null;
  const selectedAfterUrl =
    afterPreview ||
    selectedAnomaly?.photosApres?.[0]?.url ||
    selectedAnomaly?.photoAfter ||
    null;

  return (
    <div className="mx-auto max-w-4xl pb-24">
      {/* Compact Perimeter Summary Bar */}
      <section className="mb-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Inspecteur Scooter · {user?.username}
            </p>
            <h2 className="text-base font-bold text-slate-900">
              {user?.fullName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              Périmètre :{' '}
              <span className="font-semibold text-slate-800">
                {scope?.circonscriptions.length || 0} CA ·{' '}
                {scope?.communes.length || 0} commune(s)
              </span>{' '}
              ({scope?.communes.slice(0, 4).join(', ')}
              {(scope?.communes.length || 0) > 4 ? '…' : ''})
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" />
            <span>{t('reportNew').replace('+ ', '')}</span>
          </button>
        </div>

        <div className="mt-3 grid grid-cols-4 gap-2 border-t border-slate-100 pt-3 text-center">
          <div className="rounded-xl bg-slate-50 p-2">
            <div className="text-lg font-bold tabular-nums text-slate-900">
              {counts.total}
            </div>
            <div className="text-[11px] text-slate-500">Total</div>
          </div>
          <div className="rounded-xl bg-rose-50 p-2">
            <div className="text-lg font-bold tabular-nums text-rose-700">
              {counts.todo}
            </div>
            <div className="text-[11px] text-rose-700">À traiter</div>
          </div>
          <div className="rounded-xl bg-amber-50 p-2">
            <div className="text-lg font-bold tabular-nums text-amber-700">
              {counts.inProg}
            </div>
            <div className="text-[11px] text-amber-700">En cours</div>
          </div>
          <div className="rounded-xl bg-emerald-50 p-2">
            <div className="text-lg font-bold tabular-nums text-emerald-700">
              {counts.treated}
            </div>
            <div className="text-[11px] text-emerald-700">Traitées</div>
          </div>
        </div>
      </section>

      {/* Rejection Alerts Banner */}
      {rejectedAlerts.length > 0 && (
        <section className="mb-4 rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
          <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
            <ShieldAlert className="h-4 w-4 text-rose-600" />
            <span>
              {rejectedAlerts.length} traitement(s) rejeté(s) par le Chef de
              Section — reprise requise
            </span>
          </div>
          <div className="mt-2 space-y-1.5">
            {rejectedAlerts.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className="flex w-full min-h-11 items-center justify-between rounded-xl border border-rose-200 bg-white px-3 py-2 text-left text-xs hover:bg-rose-50/50"
              >
                <div>
                  <span className="font-bold text-slate-900">
                    {item.reference}
                  </span>{' '}
                  · {item.commune}
                  {item.validationComment && (
                    <span className="block text-[11px] text-rose-700">
                      Motif : {item.validationComment}
                    </span>
                  )}
                </div>
                <span className="font-semibold text-rose-700">Corriger →</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {actionMsg && !selectedAnomaly && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
          {actionMsg}
        </div>
      )}

      {tab === 'map' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
          <SatellitePointsNoirsView
            weekLabel={selectedWeek}
            anomalies={anomalies}
            focusedAnomalyId={selectedId}
            onClearFocusedAnomaly={() => setSelectedId(null)}
            onToggleStatus={(id) => setSelectedId(id)}
            onAssignCoordinates={async (id, nextCoords, placeId) => {
              await api.patchAnomaly(id, { coordinates: nextCoords, placeId });
              await onRefresh();
            }}
            onOpenNewWithLocation={(prefill) => {
              if (prefill.circonscription && allowedCircs.some((c) => c.id === prefill.circonscription)) {
                setCircId(prefill.circonscription);
              }
              if (prefill.commune && allowedCommunes.includes(prefill.commune)) {
                setCommune(prefill.commune);
              }
              if (prefill.location) setLocation(prefill.location);
              if (prefill.coordinates) setCoords(prefill.coordinates);
              setShowCreate(true);
            }}
          />
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher référence, rue, commune…"
                className="w-full min-h-11 rounded-xl border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:flex">
              {(
                [
                  { id: 'all', label: t('natureAll') },
                  { id: 'signalement', label: t('natureSignalement') },
                  { id: 'interception', label: t('natureInterception') },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setNatureFilter(opt.id)}
                  className={`min-h-11 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold ${
                    natureFilter === opt.id
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                      : 'border-slate-300 bg-white text-slate-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5">
            {visibleAnomalies.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
                {t('noAnomalies')}
              </div>
            ) : (
              visibleAnomalies.map((item) => {
                const statusBadge =
                  item.status === 'treated'
                    ? 'bg-emerald-100 text-emerald-800'
                    : item.status === 'in_progress'
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-rose-100 text-rose-800';
                const beforeThumb =
                  item.photosAvant?.[0]?.url || item.photoBefore;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="flex w-full items-stretch gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-xs transition hover:border-emerald-500"
                  >
                    {beforeThumb ? (
                      <img
                        src={beforeThumb}
                        alt={item.reference}
                        className="h-20 w-20 shrink-0 rounded-xl object-cover bg-slate-100"
                      />
                    ) : (
                      <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <Camera className="h-6 w-6" />
                      </div>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="text-xs font-bold text-slate-900 tabular-nums">
                          {item.reference}
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${statusBadge}`}
                        >
                          {formatStatus(item.status)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                        {item.domaineAr
                          ? `${item.domaineAr}${item.subTypeAr ? ` · ${item.subTypeAr}` : ''}`
                          : lang === 'ar'
                            ? item.domaineOrdre || item.type
                            : item.domaineOrdre || item.location}
                      </p>
                      <p className="truncate text-xs text-slate-600">
                        {item.commune} · {item.location}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                        <span>{item.epic}</span>
                        <span>•</span>
                        <span>
                          {item.origin === 'reseaux_sociaux'
                            ? t('originSocial')
                            : t('originTerrain')}
                        </span>
                        <span>•</span>
                        <span
                          className={
                            item.reportNature === 'interception'
                              ? 'font-semibold text-amber-700'
                              : 'font-semibold text-emerald-700'
                          }
                        >
                          {item.reportNature === 'interception'
                            ? t('natureInterception')
                            : t('natureSignalement')}
                        </span>
                        {item.validationStatus &&
                          item.validationStatus !== 'na' && (
                            <>
                              <span>•</span>
                              <span
                                className={
                                  item.validationStatus === 'valide'
                                    ? 'font-semibold text-emerald-700'
                                    : item.validationStatus === 'rejete'
                                      ? 'font-semibold text-rose-700'
                                      : 'font-semibold text-amber-700'
                                }
                              >
                                {formatValidation(item.validationStatus)}
                              </span>
                            </>
                          )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </>
      )}

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Navigation scooter"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm"
      >
        <div className="mx-auto grid max-w-4xl grid-cols-4">
          {[
            { id: 'perimeter' as const, label: t('tabPerimeter'), icon: ListChecks },
            { id: 'todo' as const, label: t('tabTodo'), icon: Clock },
            { id: 'mine' as const, label: t('tabMyDone'), icon: CheckCircle2 },
            { id: 'map' as const, label: t('tabMap'), icon: MapIcon },
          ].map((navItem) => {
            const Icon = navItem.icon;
            const active = tab === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setTab(navItem.id)}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold ${
                  active
                    ? 'text-emerald-700 bg-emerald-50/60'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="truncate">{navItem.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Quick Create Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                Nouveau signalement
              </h3>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="min-h-10 min-w-10 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {createError && (
              <div className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                {createError}
              </div>
            )}

            {duplicateWarning && (
              <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">{duplicateWarning}</p>
                <button
                  type="button"
                  onClick={() => void submitNewAnomaly(true)}
                  className="mt-2 min-h-10 rounded-lg bg-amber-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-800"
                >
                  Confirmer quand même le nouveau signalement
                </button>
              </div>
            )}

            <div className="space-y-3.5">
              {/* Signalement réseaux sociaux (mode terrain retiré) */}
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Page suivie
                  </label>
                  <select
                    value={sourcePageId}
                    onChange={(e) => setSourcePageId(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    <option value="">-- Page source --</option>
                    {socialPages.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.commune})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Lien publication
                  </label>
                  <input
                    type="url"
                    placeholder="https://..."
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Circonscription (périmètre)
                  </label>
                  <select
                    value={circId}
                    onChange={(e) =>
                      setCircId(e.target.value as CirconscriptionId)
                    }
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    {allowedCircs.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Commune (périmètre)
                  </label>
                  <select
                    value={commune}
                    onChange={(e) => setCommune(e.target.value)}
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    {allowedCommunes.map((com) => (
                      <option key={com} value={com}>
                        {com}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {t('anomalyDomain')}
                  </label>
                  <select
                    dir="rtl"
                    value={selectedDomainOrder}
                    onChange={(e) => handleDomainChange(Number(e.target.value))}
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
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
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {t('anomalyType')} ({selectedDomain.domaineAr})
                  </label>
                  <select
                    dir="rtl"
                    value={selectedSubType?.ordre ?? 1}
                    onChange={(e) =>
                      setSelectedSubTypeOrder(Number(e.target.value))
                    }
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    {selectedDomain.types.map((type) => (
                      <option key={type.ordre} value={type.ordre}>
                        {type.labelAr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Priorité
                  </label>
                  <select
                    value={priority}
                    onChange={(e) =>
                      setPriority(e.target.value as AnomalyPriority)
                    }
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    <option value="critique">Critique</option>
                    <option value="haute">Haute</option>
                    <option value="normale">Normale</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    EPIC concerné
                  </label>
                  <select
                    value={epic}
                    onChange={(e) => setEpic(e.target.value as EpicCode)}
                    className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                  >
                    {epics.map((ep) => (
                      <option key={ep.code} value={ep.code}>
                        {ep.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Adresse / Repère précis
                </label>
                <input
                  type="text"
                  required
                  placeholder="Rue, cité, intersection…"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full min-h-11 rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>

              <AnomalyLocationPicker
                value={{ coordinates: coords, placeId, street: location }}
                onChange={(next) => {
                  setCoords(next.coordinates);
                  setPlaceId(next.placeId);
                  if (next.street !== undefined && next.street !== location) {
                    setLocation(next.street);
                  }
                }}
                optional
                compact
              />

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  {t('photoBefore')} (appareil photo terrain)
                </label>
                <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700 hover:border-emerald-600">
                  <Camera className="h-4 w-4 text-emerald-700" />
                  <span>
                    {beforePreview
                      ? 'Photo AVANT prête (cliquer pour remplacer)'
                      : 'Prendre / Joindre photo AVANT'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleBeforeFileChange}
                    className="hidden"
                  />
                </label>
                {beforePreview && (
                  <img
                    src={beforePreview}
                    alt="Aperçu avant"
                    className="mt-2 h-32 w-full rounded-xl object-cover"
                  />
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Observations terrain
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Volume estimé, accessibilité camion…"
                  className="w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
              </div>

              <button
                type="button"
                disabled={createBusy}
                onClick={() => void submitNewAnomaly(false)}
                className="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>
                  {createBusy ? t('loading') : 'Enregistrer le signalement'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Anomaly Detail & Treatment Modal */}
      {selectedAnomaly && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl">
            <div className="mb-3 flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-emerald-700 tabular-nums">
                    {selectedAnomaly.reference}
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                    {formatStatus(selectedAnomaly.status)}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      selectedAnomaly.reportNature === 'interception'
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-emerald-100 text-emerald-900'
                    }`}
                  >
                    {selectedAnomaly.reportNature === 'interception'
                      ? t('natureInterception')
                      : t('natureSignalement')}
                  </span>
                </div>
                <h3 className="mt-1 text-base font-bold text-slate-900">
                  {selectedAnomaly.commune} · {selectedAnomaly.location}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="min-h-10 min-w-10 rounded-lg text-slate-500 hover:bg-slate-100 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedAnomaly.validationStatus === 'rejete' && (
              <div className="mb-3 flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <strong>Rejeté par le Chef de Section :</strong>{' '}
                  {selectedAnomaly.validationComment ||
                    'Veuillez reprendre les photos et soumettre à nouveau.'}
                </div>
              </div>
            )}

            {actionMsg && (
              <div className="mb-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
                {actionMsg}
              </div>
            )}

            {/* Photos / Slider */}
            <div className="mb-4">
              {selectedBeforeUrl && selectedAfterUrl ? (
                <BeforeAfterSlider
                  beforeUrl={selectedBeforeUrl}
                  afterUrl={selectedAfterUrl}
                />
              ) : (
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <div className="mb-1 text-[11px] font-semibold text-slate-600">
                      {t('photoBefore')}
                    </div>
                    {selectedBeforeUrl ? (
                      <img
                        src={selectedBeforeUrl}
                        alt="Avant"
                        className="h-40 w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center text-xs text-slate-400">
                        Aucune photo avant
                      </div>
                    )}
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-2">
                    <div className="mb-1 text-[11px] font-semibold text-slate-600">
                      {t('photoAfter')}
                    </div>
                    {selectedAfterUrl ? (
                      <img
                        src={selectedAfterUrl}
                        alt="Après"
                        className="h-40 w-full rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-40 items-center justify-center text-xs text-slate-400">
                        Requise pour clôturer
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Action Section when not locked by Chef validation */}
            {selectedAnomaly.validationStatus !== 'valide' ? (
              <div className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <button
                  type="button"
                  onClick={() => setExpertTreatmentId(selectedAnomaly.id)}
                  className="flex w-full min-h-12 items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-600/10 px-3 py-2 text-xs font-bold text-emerald-900 hover:bg-emerald-600/20"
                >
                  <MapIcon className="h-4 w-4" />
                  Traitement expert : photo + localisation sur carte
                </button>

                <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-emerald-400 bg-white px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-50">
                  <Camera className="h-4 w-4" />
                  <span>
                    {afterPreview
                      ? 'Photo APRÈS sélectionnée (changer)'
                      : 'Joindre / Capturer photo APRÈS traitement'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleAfterFileChange}
                    className="hidden"
                  />
                </label>

                <input
                  type="text"
                  placeholder="Commentaire d'intervention (optionnel)…"
                  value={statusComment}
                  onChange={(e) => setStatusComment(e.target.value)}
                  className="w-full min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm"
                />

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleStatusUpdate('in_progress')}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                  >
                    <Wrench className="h-4 w-4" />
                    <span>Passer en cours</span>
                  </button>

                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleStatusUpdate('treated')}
                    className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Marquer Traitée</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-900">
                Anomalie validée par le Chef de Section — dossier verrouillé.
              </div>
            )}

            {/* Chronological Timeline */}
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                Historique d&apos;intervention
              </h4>
              {eventsLoading ? (
                <p className="text-xs text-slate-400">{t('loading')}</p>
              ) : events.length === 0 ? (
                <p className="text-xs text-slate-400">Aucun événement enregistré.</p>
              ) : (
                <ul className="space-y-2 border-l-2 border-slate-200 pl-3">
                  {events.map((ev) => (
                    <li key={ev.id} className="text-xs">
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="font-semibold text-slate-800">
                          {ev.userName || 'Système'} · {ev.event}
                        </span>
                        <span className="tabular-nums text-[11px]">
                          {ev.createdAt}
                        </span>
                      </div>
                      {(ev.fromValue || ev.toValue) && (
                        <div className="text-[11px] text-slate-600">
                          {ev.fromValue ? `${ev.fromValue} → ` : ''}
                          {ev.toValue}
                        </div>
                      )}
                      {ev.comment && (
                        <div className="mt-0.5 text-slate-700">{ev.comment}</div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      <FieldTreatmentModal
        record={expertTreatmentRecord}
        onClose={() => setExpertTreatmentId(null)}
        onSaved={async () => {
          await onRefresh();
          setActionMsg(
            'Traitement expert enregistré : photo APRÈS, localisation et rue détectée.'
          );
        }}
      />
    </div>
  );
};
