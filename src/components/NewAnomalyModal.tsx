import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Info,
  Link2,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../data/anomaliesData';
import {
  getSuggestedPriorityForDomain,
  resolveEpicForDomainAndCirc,
} from '../data/anomalyTaxonomy';
import { useTaxonomy } from '../context/TaxonomyContext';
import { useAuth } from '../context/AuthContext';
import { isInterceptionModuleEnabled } from '../utils/qualifyPolicy';
import { getSocialPlatformLabel } from '../data/socialPagesData';
import {
  AnomalyOrigin,
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  CirconscriptionId,
  EpicCode,
  ReportNature,
  SocialPageRecord,
  SocialPlatform,
  WeekId,
} from '../types/anomaly';
import { formatIsoToFr } from '../utils/aggregateReport';
import {
  extractExifGps,
  readImageAsCompressedDataUrl,
} from '../utils/imageUpload';
import {
  ALGIERS_CENTER,
  formatOsmStreet,
  isInAlgiers,
  looksLikeGpsLinkOrCoords,
  matchAlgiersAdminFromText,
  OsmSearchResult,
  resolveGpsLinkOrCoords,
  reverseGeocodeOsm,
  searchOsmPlaces,
} from '../utils/osm';
import {
  getCalendarWeeks,
  getCurrentWeekId,
  getTodayIso,
  getWeekIdForDate,
  getWeekMeta,
} from '../utils/weekCalendar';
import { OsMap, OsMapHandle, OsmTileLayer, OsMapMarker } from './OsMap';
import { AuthImg } from './ui';

export interface AnomalyModalPrefill {
  location?: string;
  circonscription?: CirconscriptionId;
  commune?: string;
  epic?: EpicCode;
  coordinates?: { lat: number; lng: number };
  placeId?: string;
  sourcePageId?: string;
  sourcePlatform?: SocialPlatform;
  sourceUrl?: string;
}

export interface CreateAnomalyResult {
  ok: boolean;
  reason?: 'duplicate' | 'error';
  message?: string;
}

interface NewAnomalyModalProps {
  isOpen: boolean;
  defaultWeek: WeekId;
  socialPages: SocialPageRecord[];
  initialPrefill?: AnomalyModalPrefill | null;
  allowedCirconscriptions?: CirconscriptionId[];
  allowedCommunes?: string[];
  onClose: () => void;
  onCreate: (
    record: Omit<AnomalyRecord, 'id' | 'reference'>
  ) => Promise<CreateAnomalyResult | void> | CreateAnomalyResult | void;
}

export const NewAnomalyModal: React.FC<NewAnomalyModalProps> = ({
  isOpen,
  defaultWeek,
  socialPages,
  initialPrefill,
  allowedCirconscriptions,
  allowedCommunes,
  onClose,
  onCreate,
}) => {
  const { groups, domains, epics } = useTaxonomy();
  const { user, settings } = useAuth();
  const interceptionAllowed =
    user?.role === 'admin' || isInterceptionModuleEnabled(settings);
  const availableCircs = useMemo(
    () =>
      allowedCirconscriptions && allowedCirconscriptions.length > 0
        ? CIRCONSCRIPTIONS.filter((c) => allowedCirconscriptions.includes(c.id))
        : CIRCONSCRIPTIONS,
    [allowedCirconscriptions]
  );

  const availableWeeks = useMemo(() => getCalendarWeeks(), [isOpen]);
  const [week, setWeek] = useState<WeekId>(defaultWeek || getCurrentWeekId());
  const [reportedAtIso, setReportedAtIso] = useState<string>(() => getTodayIso());
  const [circonscription, setCirconscription] = useState<CirconscriptionId>(
    availableCircs[0]?.id ?? 'sidi_mhamed'
  );
  const [commune, setCommune] = useState<string>(
    availableCircs[0]?.communes[0] ?? CIRCONSCRIPTIONS[0].communes[0]
  );

  const filteredSocialPages = useMemo(() => {
    return (socialPages || []).filter((p) => {
      if (p.circonscription !== circonscription) return false;
      if (!p.commune) return true;
      return p.commune === commune;
    });
  }, [socialPages, circonscription, commune]);
  const [groupeOrdre, setGroupeOrdre] = useState<number>(1);
  const [domaineOrdre, setDomaineOrdre] = useState<number>(1);
  const [subTypeOrdre, setSubTypeOrdre] = useState<number>(1);
  const [epic, setEpic] = useState<EpicCode>('NETCOM');
  const [priority, setPriority] = useState<AnomalyPriority>('normale');
  const [status, setStatus] = useState<AnomalyStatus>('untreated');
  const [location, setLocation] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [sourcePageId, setSourcePageId] = useState<string>('');
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [origin, setOrigin] = useState<AnomalyOrigin>('reseaux_sociaux');

  useEffect(() => {
    if (!isOpen || !sourcePageId) return;
    const stillVisible = filteredSocialPages.some((p) => p.id === sourcePageId);
    if (!stillVisible) setSourcePageId('');
  }, [isOpen, filteredSocialPages, sourcePageId]);
  const [photoBefore, setPhotoBefore] = useState<string>('');
  const [photoAfter, setPhotoAfter] = useState<string>('');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [coordinates, setCoordinates] = useState<
    { lat: number; lng: number } | undefined
  >(undefined);
  const [placeId, setPlaceId] = useState<string | undefined>(undefined);
  const [autoFillStreet, setAutoFillStreet] = useState(true);
  const [mapSearch, setMapSearch] = useState('');
  const [mapSuggestions, setMapSuggestions] = useState<OsmSearchResult[]>([]);
  const [mapStatus, setMapStatus] = useState<string | null>(null);
  const [mapTileLayer, setMapTileLayer] = useState<OsmTileLayer>('satellite');
  const [isGeocoding, setIsGeocoding] = useState(false);
  const [gpsLinkInput, setGpsLinkInput] = useState('');
  const [gpsLinkMessage, setGpsLinkMessage] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isResolvingGpsLink, setIsResolvingGpsLink] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mapRef = React.useRef<OsMapHandle | null>(null);
  const lastResolvedInputRef = React.useRef<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const todayIso = getTodayIso();
    const targetWeek = defaultWeek || getCurrentWeekId();
    const meta = getWeekMeta(targetWeek);
    setWeek(targetWeek);
    if (
      meta.startDate &&
      meta.endDate &&
      todayIso >= meta.startDate &&
      todayIso <= meta.endDate
    ) {
      setReportedAtIso(todayIso);
    } else if (meta.endDate) {
      setReportedAtIso(meta.endDate < todayIso ? meta.endDate : todayIso);
    } else {
      setReportedAtIso(todayIso);
    }
  }, [defaultWeek, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (initialPrefill) {
      if (initialPrefill.circonscription) {
        setCirconscription(initialPrefill.circonscription);
      }
      if (initialPrefill.commune) {
        setCommune(initialPrefill.commune);
      }
      if (initialPrefill.epic) {
        setEpic(initialPrefill.epic);
      }
      if (initialPrefill.location !== undefined) {
        setLocation(initialPrefill.location);
      }
      setSourcePageId(initialPrefill.sourcePageId ?? '');
      setSourceUrl(initialPrefill.sourceUrl ?? '');
      setOrigin('reseaux_sociaux');
      setCoordinates(initialPrefill.coordinates);
      setPlaceId(initialPrefill.placeId);
    } else {
      setSourcePageId('');
      setSourceUrl('');
      setOrigin('reseaux_sociaux');
      setCoordinates(undefined);
      setPlaceId(undefined);
    }
    setMapSearch('');
    setMapSuggestions([]);
    setMapStatus(null);
    setGpsLinkInput('');
    setGpsLinkMessage(null);
    setIsResolvingGpsLink(false);
    setIsSubmitting(false);
    setError(null);
    lastResolvedInputRef.current = '';
    setPhotoBefore('');
    setPhotoAfter('');
    setPhotoError(null);
  }, [isOpen, initialPrefill]);

  const effectiveOrigin: AnomalyOrigin =
    origin === 'reseaux_sociaux' ||
    Boolean(sourcePageId) ||
    Boolean(sourceUrl.trim())
      ? 'reseaux_sociaux'
      : 'terrain';
  const hasGps = Boolean(coordinates);
  const hasBeforePhoto = Boolean(photoBefore.trim());
  const reportNature: ReportNature =
    !interceptionAllowed || status === 'treated'
      ? 'signalement'
      : effectiveOrigin === 'reseaux_sociaux' && (!hasGps || !hasBeforePhoto)
        ? 'interception'
        : 'signalement';

  useEffect(() => {
    const firstAllowed = availableCircs[0];
    if (firstAllowed && !availableCircs.some((c) => c.id === circonscription)) {
      setCirconscription(firstAllowed.id);
      return;
    }
    const circMeta = CIRCONSCRIPTIONS.find((c) => c.id === circonscription);
    if (circMeta) {
      const validCommunes =
        allowedCommunes && allowedCommunes.length > 0
          ? circMeta.communes.filter((com) => allowedCommunes.includes(com))
          : circMeta.communes;
      if (validCommunes.length > 0 && !validCommunes.includes(commune)) {
        setCommune(validCommunes[0]);
      }
    }
  }, [circonscription, commune, availableCircs, allowedCommunes]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Autocomplete for the optional map search (OpenStreetMap / Nominatim).
  useEffect(() => {
    const query = mapSearch.trim();
    if (!isOpen || query.length < 2) {
      setMapSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchOsmPlaces(query, controller.signal)
        .then(setMapSuggestions)
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setMapSuggestions([]);
        });
    }, 380);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, mapSearch]);

  // Keep the map centred on a prefilled position (e.g. from the points-noirs view).
  useEffect(() => {
    if (!isOpen || !coordinates) return;
    const map = mapRef.current?.getMap();
    if (map) mapRef.current?.panTo(coordinates.lat, coordinates.lng, 16);
  }, [isOpen, coordinates]);

  // Automatically detect coordinates when a GPS/Google Maps link or coordinates are typed/pasted.
  useEffect(() => {
    const trimmed = gpsLinkInput.trim();
    if (!isOpen || !trimmed || trimmed === lastResolvedInputRef.current) return;
    if (!looksLikeGpsLinkOrCoords(trimmed)) return;
    const timer = window.setTimeout(() => {
      lastResolvedInputRef.current = trimmed;
      void handleResolveGpsLink(trimmed);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [isOpen, gpsLinkInput]);

  const domainsInGroup = useMemo(
    () => domains.filter((d) => d.groupeOrdre === groupeOrdre),
    [domains, groupeOrdre]
  );

  const selectedDomain = useMemo(
    () => domainsInGroup.find((d) => d.ordre === domaineOrdre) ?? domainsInGroup[0] ?? domains[0],
    [domainsInGroup, domaineOrdre, domains]
  );

  const selectedSubType = useMemo(
    () =>
      selectedDomain?.types?.find((t) => t.ordre === subTypeOrdre) ??
      selectedDomain?.types?.[0],
    [selectedDomain, subTypeOrdre]
  );

  useEffect(() => {
    if (!isOpen || groups.length === 0) return;
    if (groups.some((group) => group.ordre === groupeOrdre)) return;
    const firstGroup = groups[0];
    setGroupeOrdre(firstGroup.ordre);
    const firstDomain =
      domains.find((domain) => domain.groupeOrdre === firstGroup.ordre) ??
      domains[0];
    if (firstDomain) {
      setDomaineOrdre(firstDomain.ordre);
      setSubTypeOrdre(firstDomain.types[0]?.ordre ?? 1);
    }
  }, [isOpen, groups, domains, groupeOrdre]);

  useEffect(() => {
    if (!isOpen || domains.length === 0) return;
    const groupDomains = domains.filter(
      (domain) => domain.groupeOrdre === groupeOrdre
    );
    if (groupDomains.length === 0) return;
    if (groupDomains.some((domain) => domain.ordre === domaineOrdre)) return;
    setDomaineOrdre(groupDomains[0].ordre);
    setSubTypeOrdre(groupDomains[0].types[0]?.ordre ?? 1);
  }, [isOpen, domains, groupeOrdre, domaineOrdre]);

  useEffect(() => {
    if (!isOpen || !selectedDomain?.types?.length) return;
    if (selectedDomain.types.some((type) => type.ordre === subTypeOrdre)) return;
    setSubTypeOrdre(selectedDomain.types[0].ordre);
  }, [isOpen, selectedDomain, subTypeOrdre]);

  if (!isOpen) return null;

  const activeCirc =
    CIRCONSCRIPTIONS.find((c) => c.id === circonscription) ||
    availableCircs[0] ||
    CIRCONSCRIPTIONS[0];
  const weekMeta = getWeekMeta(week);
  const selectedEpicMeta = epics.find((ep) => ep.code === epic) ?? epics[0] ?? {
    code: 'NETCOM' as EpicCode,
    displayCode: 'NETCOM',
    label: 'NETCOM',
    scopeFr: '',
    scopeAr: '',
    missionsFr: [],
    missionsAr: [],
    allowedCirconscriptions: 'all' as const,
  };

  const isOutOfScope =
    selectedEpicMeta.allowedCirconscriptions !== 'all' &&
    !selectedEpicMeta.allowedCirconscriptions.includes(circonscription);

  const suggestedWasteEpic = isOutOfScope
    ? epics.find(
        (ep) =>
          (ep.code === 'NETCOM' || ep.code === 'EXTRANET') &&
          ep.allowedCirconscriptions !== 'all' &&
          ep.allowedCirconscriptions.includes(circonscription)
      )
    : undefined;

  const showErmaSidiAbdellahNote =
    selectedEpicMeta.code === 'ERMA' && circonscription === 'sidi_abdallah';

  const handleGroupChange = (nextGroupOrdre: number) => {
    setGroupeOrdre(nextGroupOrdre);
    const firstDomain =
      domains.find((d) => d.groupeOrdre === nextGroupOrdre) ?? domains[0];
    setDomaineOrdre(firstDomain.ordre);
    setSubTypeOrdre(firstDomain.types[0]?.ordre ?? 1);
    setPriority(
      getSuggestedPriorityForDomain(
        firstDomain.groupeOrdre,
        firstDomain.macroType,
        firstDomain.ordre
      )
    );
    if (!initialPrefill?.epic) {
      setEpic(
        resolveEpicForDomainAndCirc(firstDomain.suggestedEpic, circonscription)
      );
    }
  };

  const handleDomainChange = (nextDomainOrdre: number) => {
    setDomaineOrdre(nextDomainOrdre);
    const nextDomain =
      domains.find((d) => d.ordre === nextDomainOrdre) ?? selectedDomain;
    setSubTypeOrdre(nextDomain.types[0]?.ordre ?? 1);
    setPriority(
      getSuggestedPriorityForDomain(
        nextDomain.groupeOrdre,
        nextDomain.macroType,
        nextDomain.ordre
      )
    );
    if (!initialPrefill?.epic) {
      setEpic(
        resolveEpicForDomainAndCirc(nextDomain.suggestedEpic, circonscription)
      );
    }
  };

  const handleCircChange = (nextCirc: CirconscriptionId) => {
    setCirconscription(nextCirc);
    if (epic === 'NETCOM' || epic === 'EXTRANET') {
      setEpic(resolveEpicForDomainAndCirc(epic, nextCirc));
    }
  };

  const applyAdminMatch = (
    admin: { circonscription?: CirconscriptionId; commune?: string },
    fallbackCirc: CirconscriptionId
  ) => {
    const nextCirc = admin.circonscription ?? fallbackCirc;
    const circAllowed =
      !allowedCirconscriptions ||
      allowedCirconscriptions.length === 0 ||
      allowedCirconscriptions.includes(nextCirc);
    if (circAllowed) {
      setCirconscription(nextCirc);
    }
    if (admin.commune) {
      const meta = CIRCONSCRIPTIONS.find((c) => c.id === nextCirc);
      const communeAllowed =
        !allowedCommunes ||
        allowedCommunes.length === 0 ||
        allowedCommunes.includes(admin.commune);
      if (meta?.communes.includes(admin.commune) && communeAllowed) {
        setCommune(admin.commune);
      }
    }
  };

  const applyMapPosition = async (
    lat: number,
    lng: number,
    displayNameHint?: string
  ) => {
    const point = { lat, lng };
    setCoordinates(point);
    setPlaceId(`osm:${lat.toFixed(6)},${lng.toFixed(6)}`);
    setError(null);
    setIsGeocoding(true);
    setMapStatus('Position sélectionnée · lecture de l’adresse OpenStreetMap...');
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const street = formatOsmStreet(reverse);
      if (autoFillStreet && street) {
        setLocation(street);
      }
      applyAdminMatch(
        matchAlgiersAdminFromText(`${displayNameHint ?? ''} ${reverse.displayName}`),
        circonscription
      );
      setMapStatus(
        autoFillStreet && street
          ? `Adresse renseignée automatiquement : ${street}`
          : 'Position enregistrée — complétez l’adresse manuellement si besoin.'
      );
    } catch {
      setMapStatus(
        'Position enregistrée — adresse introuvable, saisissez la rue manuellement.'
      );
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleMapPick = (lat: number, lng: number) => {
    if (!isInAlgiers({ lat, lng })) {
      setMapStatus('Point refusé : la position doit être dans la Wilaya d’Alger (16).');
      return;
    }
    void applyMapPosition(lat, lng);
  };

  const handleMapSuggestionSelect = (result: OsmSearchResult) => {
    setMapSuggestions([]);
    setMapSearch('');
    mapRef.current?.panTo(result.lat, result.lng, 17);
    void applyMapPosition(result.lat, result.lng, result.displayName);
  };

  const handleGeolocation = () => {
    if (!navigator.geolocation) {
      setMapStatus('Géolocalisation non disponible sur cet appareil.');
      return;
    }
    setMapStatus('Lecture de votre position...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (!isInAlgiers({ lat: latitude, lng: longitude })) {
          setMapStatus('Position hors de la Wilaya d’Alger (16).');
          return;
        }
        mapRef.current?.panTo(latitude, longitude, 17);
        void applyMapPosition(latitude, longitude);
      },
      () => setMapStatus('Position GPS refusée ou indisponible.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const clearMapPosition = () => {
    setCoordinates(undefined);
    setPlaceId(undefined);
    setMapStatus(null);
    setMapSearch('');
    setMapSuggestions([]);
    setGpsLinkInput('');
    setGpsLinkMessage(null);
    lastResolvedInputRef.current = '';
  };

  const handleResolveGpsLink = async (rawValue: string, showEmptyError = false) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      if (showEmptyError) {
        setGpsLinkMessage({
          kind: 'error',
          text: 'Collez un lien Google Maps (ex. https://maps.app.goo.gl/...) ou des coordonnées GPS.',
        });
      }
      return;
    }

    lastResolvedInputRef.current = trimmed;
    setIsResolvingGpsLink(true);
    setGpsLinkMessage(null);
    setError(null);

    try {
      const resolved = await resolveGpsLinkOrCoords(trimmed);
      if (!isInAlgiers({ lat: resolved.lat, lng: resolved.lng })) {
        setGpsLinkMessage({
          kind: 'error',
          text: `Position détectée (${resolved.lat.toFixed(5)}, ${resolved.lng.toFixed(5)}) hors de la Wilaya d’Alger (16).`,
        });
        return;
      }

      mapRef.current?.panTo(resolved.lat, resolved.lng, 17);
      await applyMapPosition(resolved.lat, resolved.lng, resolved.label);
      setGpsLinkMessage({
        kind: 'success',
        text: `Position détectée automatiquement : ${resolved.lat.toFixed(5)}, ${resolved.lng.toFixed(5)}`,
      });
    } catch (err) {
      setGpsLinkMessage({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Impossible de détecter la position depuis ce lien GPS.',
      });
    } finally {
      setIsResolvingGpsLink(false);
    }
  };

  const mapMarkers: OsMapMarker[] = coordinates
    ? [
        {
          id: 'anomaly-position',
          lat: coordinates.lat,
          lng: coordinates.lng,
          label: 'Position du signalement',
          color: 'red',
        },
      ]
    : [];

  const handleSocialPageSelect = (nextPageId: string) => {
    setSourcePageId(nextPageId);
    const page = socialPages.find((p) => p.id === nextPageId);
    if (page) {
      if (page.circonscription) {
        handleCircChange(page.circonscription);
      }
      if (page.commune) {
        setCommune(page.commune);
      }
      if (!sourceUrl) {
        setSourceUrl(page.pageUrl);
      }
    }
  };

  const handlePhotoUpload = async (
    file: File | undefined,
    target: 'before' | 'after'
  ) => {
    if (!file) return;
    setPhotoError(null);
    try {
      const [dataUrl, exifGps] = await Promise.all([
        readImageAsCompressedDataUrl(file),
        target === 'before' ? extractExifGps(file) : Promise.resolve(null),
      ]);
      if (target === 'before') {
        setPhotoBefore(dataUrl);
        if (exifGps && !coordinates && isInAlgiers(exifGps)) {
          mapRef.current?.panTo(exifGps.lat, exifGps.lng, 17);
          void applyMapPosition(exifGps.lat, exifGps.lng);
        }
      } else {
        setPhotoAfter(dataUrl);
      }
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger la photo sélectionnée.'
      );
    }
  };

  const resetFormFields = () => {
    setLocation('');
    setNotes('');
    setSourcePageId('');
    setSourceUrl('');
    setOrigin('reseaux_sociaux');
    setPhotoBefore('');
    setPhotoAfter('');
    setPhotoError(null);
    setCoordinates(undefined);
    setPlaceId(undefined);
    setMapSearch('');
    setMapSuggestions([]);
    setMapStatus(null);
    setGpsLinkInput('');
    setGpsLinkMessage(null);
    lastResolvedInputRef.current = '';
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!selectedDomain) {
      setError('Veuillez sélectionner un domaine valide.');
      return;
    }
    const trimmedLoc = location.trim();
    if (!trimmedLoc && !coordinates) {
      setError(
        'Veuillez saisir une adresse, coller un lien GPS ou placer la position du signalement sur la carte.'
      );
      return;
    }
    const finalLocation =
      trimmedLoc ||
      `Position GPS (${coordinates!.lat.toFixed(5)}, ${coordinates!.lng.toFixed(5)})`;

    const chosenPage = socialPages.find((p) => p.id === sourcePageId);
    const effectiveStatus: AnomalyStatus =
      reportNature === 'interception' ? 'untreated' : status;

    const formattedDate = formatIsoToFr(reportedAtIso || getTodayIso());

    setIsSubmitting(true);
    setError(null);
    try {
      const result = await onCreate({
        week,
        circonscription,
        commune,
        type: selectedDomain.macroType,
        groupeOrdre: selectedDomain.groupeOrdre,
        domaineOrdre: selectedDomain.ordre,
        domaineAr: selectedDomain.domaineAr,
        subTypeOrdre: selectedSubType?.ordre ?? 1,
        subTypeAr: selectedSubType?.labelAr,
        priority,
        epic,
        status: effectiveStatus,
        reportedAt: formattedDate || weekMeta.consolidatedDate,
        resolvedAt:
          effectiveStatus === 'treated'
            ? formattedDate || weekMeta.consolidatedDate
            : undefined,
        location: finalLocation.includes(commune)
          ? finalLocation
          : `${finalLocation}, ${commune}`,
        notes:
          notes.trim() ||
          (effectiveOrigin === 'reseaux_sociaux'
            ? 'Anomalie captée via veille réseaux sociaux.'
            : 'Signalement enregistré via la Cellule Technique de Numérisation.'),
        coordinates,
        placeId,
        origin: effectiveOrigin,
        sourcePageId: sourcePageId || undefined,
        sourcePlatform: chosenPage?.platform ?? initialPrefill?.sourcePlatform,
        sourceUrl: sourceUrl.trim() || undefined,
        reportNature,
        photoBefore: photoBefore.trim() || undefined,
        photoAfter: photoAfter.trim() || undefined,
      });

      if (result && !result.ok) {
        if (result.reason === 'duplicate') {
          resetFormFields();
          onClose();
        } else {
          setError(result.message || "Impossible d'enregistrer le signalement.");
        }
        return;
      }

      resetFormFields();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-[1200] flex items-center justify-center p-4 bg-slate-900/35 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-anomaly-title"
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div>
            <h2
              id="new-anomaly-title"
              className="font-display text-base font-bold text-slate-900"
            >
              Signaler une anomalie environnementale
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Classification officielle (9 groupes · 70 domaines) intégrée en direct aux indicateurs.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Date du signalement
              </label>
              <input
                type="date"
                value={reportedAtIso}
                onChange={(e) => {
                  const nextIso = e.target.value;
                  setReportedAtIso(nextIso);
                  if (nextIso) {
                    setWeek(getWeekIdForDate(nextIso));
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Semaine de suivi
              </label>
              <select
                value={week}
                onChange={(e) => {
                  const nextWeek = e.target.value as WeekId;
                  setWeek(nextWeek);
                  const nextMeta = getWeekMeta(nextWeek);
                  const todayIso = getTodayIso();
                  if (
                    nextMeta.startDate &&
                    nextMeta.endDate &&
                    (reportedAtIso < nextMeta.startDate ||
                      reportedAtIso > nextMeta.endDate)
                  ) {
                    setReportedAtIso(
                      todayIso >= nextMeta.startDate && todayIso <= nextMeta.endDate
                        ? todayIso
                        : nextMeta.endDate < todayIso
                          ? nextMeta.endDate
                          : nextMeta.startDate
                    );
                  }
                }}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {(availableWeeks.some((w) => w.id === week)
                  ? availableWeeks
                  : [weekMeta, ...availableWeeks]
                ).map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.id} · {w.periodLabel}
                    {w.isCurrent ? ' (En cours)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Statut initial
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AnomalyStatus)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                <option value="untreated">Non traité (signalé)</option>
                <option value="in_progress">En cours d&apos;intervention</option>
                <option value="treated">Traité (clôturé)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Circonscription Administrative
              </label>
              <select
                value={circonscription}
                onChange={(e) =>
                  handleCircChange(e.target.value as CirconscriptionId)
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {availableCircs.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label} — {c.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Commune
              </label>
              <select
                value={commune}
                onChange={(e) => setCommune(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {activeCirc.communeDetails
                  .filter((com) =>
                    allowedCommunes && allowedCommunes.length > 0
                      ? allowedCommunes.includes(com.nameFr)
                      : true
                  )
                  .map((com) => (
                    <option key={com.nameFr} value={com.nameFr}>
                      {com.nameFr} — {com.nameAr}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          {/* 3-level official taxonomy: Groupe -> Domaine -> Type d'anomalie */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Groupe ({groups.length})
              </label>
              <select
                value={groupeOrdre}
                onChange={(e) => handleGroupChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {groups.map((g) => (
                  <option key={g.ordre} value={g.ordre}>
                    {g.ordre}. {g.labelFr} — {g.labelAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Domaine ({domainsInGroup.length})
              </label>
              <select
                dir="rtl"
                value={selectedDomain?.ordre ?? 0}
                onChange={(e) => handleDomainChange(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-arabic bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {domainsInGroup.map((d) => (
                  <option key={d.ordre} value={d.ordre}>
                    {d.domaineAr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Type d&apos;anomalie ({selectedDomain?.types?.length ?? 0})
              </label>
              <select
                dir="rtl"
                value={selectedSubType?.ordre ?? 1}
                onChange={(e) => setSubTypeOrdre(Number(e.target.value))}
                className="w-full px-2.5 py-2 text-xs font-arabic bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {(selectedDomain?.types ?? []).map((t) => (
                  <option key={t.ordre} value={t.ordre}>
                    {t.labelAr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                EPIC / Organisme assigné
              </label>
              <select
                value={epic}
                onChange={(e) => setEpic(e.target.value as EpicCode)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                {epics.map((ep) => (
                  <option key={ep.code} value={ep.code}>
                    {ep.displayCode} — {ep.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Priorité / Criticité
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as AnomalyPriority)
                }
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
              >
                <option value="critique">Critique (urgence / sécurité)</option>
                <option value="haute">Haute (intervention rapide)</option>
                <option value="normale">Normale (planifiée)</option>
              </select>
            </div>
          </div>

          {/* Territorial Scope & Missions Guidance */}
          {isOutOfScope && suggestedWasteEpic && (
            <div
              role="alert"
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">Compétence territoriale :</span>{' '}
                  La circonscription de <strong>{activeCirc.label}</strong> relève de{' '}
                  <strong>{suggestedWasteEpic.displayCode}</strong> (et non de{' '}
                  {selectedEpicMeta.displayCode}).
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEpic(suggestedWasteEpic.code)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-amber-900 text-white hover:bg-amber-800 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Basculer vers {suggestedWasteEpic.displayCode}
              </button>
            </div>
          )}

          {showErmaSidiAbdellahNote && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-950 flex items-start gap-2">
              <Info className="w-4 h-4 text-[#1d4ed8] shrink-0 mt-0.5" />
              <span>
                <strong>Exception Sidi Abdallah :</strong> ERMA intervient dans toute la Wilaya d&apos;Alger{' '}
                <em>sauf les cités AADL de Sidi Abdellah</em>.
              </span>
            </div>
          )}

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-700">
                Missions · {selectedEpicMeta.displayCode}
              </span>
              <span className="text-slate-500 truncate">
                {selectedEpicMeta.scopeFr}
              </span>
            </div>
            <ul className="space-y-1 max-h-24 overflow-y-auto pr-1 text-[11px] text-slate-600">
              {selectedEpicMeta.missionsFr.map((m, idx) => (
                <li key={idx} className="flex items-baseline justify-between gap-2">
                  <span>• {m}</span>
                  {selectedEpicMeta.missionsAr[idx] && (
                    <span
                      dir="rtl"
                      className="font-arabic text-[10.5px] text-slate-400 shrink-0 max-w-[44%] truncate"
                    >
                      {selectedEpicMeta.missionsAr[idx]}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Adresse ou point de repère
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ex. Boulevard Mohamed V, face au n°14"
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
            />
            {error && <p className="text-xs text-[#be123c] mt-1">{error}</p>}
          </div>

          {/* Optional map position — satellite by default, no API key required */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-700" />
                <span className="text-xs font-bold text-slate-800">
                  Position de l&apos;anomalie (optionnel)
                </span>
                <span className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-[10px] font-semibold text-emerald-700">
                  sans clé API
                </span>
              </div>
              <div className="inline-flex items-center gap-1 p-0.5 bg-white border border-emerald-200 rounded-lg">
                {(
                  [
                    { id: 'plan', label: 'Plan' },
                    { id: 'hybrid', label: 'Hybride' },
                    { id: 'satellite', label: 'Satellite' },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setMapTileLayer(option.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer transition-colors ${
                      mapTileLayer === option.id
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600 hover:bg-emerald-50'
                    }`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Coller un lien GPS (Google Maps / maps.app.goo.gl / coordonnées) */}
            <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-1.5">
              <label
                htmlFor="gps-link-input"
                className="block text-[11px] font-semibold text-slate-700"
              >
                Lien GPS ou coordonnées (détection automatique)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Link2 className="w-3.5 h-3.5 text-emerald-700 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="gps-link-input"
                    type="text"
                    value={gpsLinkInput}
                    onChange={(e) => {
                      setGpsLinkInput(e.target.value);
                      if (gpsLinkMessage) setGpsLinkMessage(null);
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData.getData('text').trim();
                      if (pasted && looksLikeGpsLinkOrCoords(pasted)) {
                        e.preventDefault();
                        setGpsLinkInput(pasted);
                        lastResolvedInputRef.current = pasted;
                        void handleResolveGpsLink(pasted);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleResolveGpsLink(gpsLinkInput, true);
                      }
                    }}
                    placeholder="Collez un lien https://maps.app.goo.gl/... ou 36.7538, 3.0588"
                    className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleResolveGpsLink(gpsLinkInput, true)}
                  disabled={isResolvingGpsLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  {isResolvingGpsLink ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <MapPin className="w-3.5 h-3.5" />
                  )}
                  Détecter
                </button>
              </div>
              {gpsLinkMessage && (
                <p
                  className={`text-[11px] font-medium flex items-center gap-1.5 ${
                    gpsLinkMessage.kind === 'success'
                      ? 'text-emerald-700'
                      : 'text-[#be123c]'
                  }`}
                >
                  {gpsLinkMessage.kind === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{gpsLinkMessage.text}</span>
                </p>
              )}
            </div>

            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={mapSearch}
                  onChange={(e) => setMapSearch(e.target.value)}
                  placeholder="Rechercher une rue à Alger..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
                {mapSuggestions.length > 0 && (
                  <ul className="absolute left-0 right-0 top-full mt-1 z-[1100] bg-white border border-slate-200 rounded-lg shadow-lg max-h-44 overflow-y-auto divide-y divide-slate-100">
                    {mapSuggestions.map((result) => (
                      <li key={result.placeId}>
                        <button
                          type="button"
                          onClick={() => handleMapSuggestionSelect(result)}
                          className="w-full text-left px-2.5 py-2 text-[11px] hover:bg-emerald-50 cursor-pointer"
                        >
                          <div className="font-medium text-slate-900 truncate">
                            {result.shortName}
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {result.displayName}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <button
                type="button"
                onClick={handleGeolocation}
                title="Utiliser ma position GPS"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 bg-white border border-emerald-200 rounded-lg hover:bg-emerald-50 cursor-pointer whitespace-nowrap"
              >
                <Navigation className="w-3.5 h-3.5" />
                Ma position
              </button>
            </div>

            <div className="h-56 rounded-lg overflow-hidden border border-slate-300 bg-slate-100">
              <OsMap
                ref={mapRef}
                center={coordinates ? [coordinates.lat, coordinates.lng] : ALGIERS_CENTER}
                zoom={coordinates ? 16 : 12}
                minZoom={10}
                markers={mapMarkers}
                pickEnabled
                onPick={handleMapPick}
                tileLayer={mapTileLayer}
                allowFullscreen
                className="w-full h-full"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFillStreet}
                  onChange={(e) => setAutoFillStreet(e.target.checked)}
                  className="accent-emerald-700"
                />
                Remplir automatiquement la rue depuis la carte
              </label>
              {coordinates && (
                <button
                  type="button"
                  onClick={clearMapPosition}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:text-rose-900 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  Effacer la position
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-600 flex items-center gap-1.5 min-h-4">
              {isGeocoding && <Loader2 className="w-3 h-3 animate-spin" />}
              {mapStatus ||
                'Cliquez sur la carte pour placer le signalement : la rue sera renseignée automatiquement si elle est connue d’OpenStreetMap.'}
            </p>
            {coordinates && (
              <div className="text-[11px] font-mono-tabular text-emerald-700">
                GPS : {coordinates.lat.toFixed(5)}, {coordinates.lng.toFixed(5)}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Observations de terrain (optionnel)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Précisions sur l'intervention requise..."
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
            />
          </div>

          {/* Origine & qualification automatique Interception vs Signalement */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                Origine de la capture
              </span>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                  reportNature === 'interception'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-emerald-100 text-emerald-900'
                }`}
              >
                {reportNature === 'interception'
                  ? 'Interception (à capter par le scooter)'
                  : 'Signalement (prêt pour traitement)'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setOrigin('reseaux_sociaux')}
                className={`min-h-10 rounded-lg border px-3 text-xs font-semibold cursor-pointer transition-colors ${
                  effectiveOrigin === 'reseaux_sociaux'
                    ? 'border-[#1d4ed8] bg-blue-50 text-[#1d4ed8]'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Réseaux sociaux
              </button>
              <button
                type="button"
                onClick={() => setOrigin('terrain')}
                className={`min-h-10 rounded-lg border px-3 text-xs font-semibold cursor-pointer transition-colors ${
                  effectiveOrigin === 'terrain'
                    ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Constat terrain
              </button>
            </div>

            {reportNature === 'interception' ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                <strong>Interception réseaux sociaux :</strong>{' '}
                {!hasGps && !hasBeforePhoto
                  ? 'sans position GPS ni photo AVANT.'
                  : !hasGps
                    ? 'position GPS manquante.'
                    : 'photo AVANT manquante.'}{' '}
                Le scooter ira capter la <strong>photo AVANT + GPS</strong> sur
                place pour la convertir en signalement non traité avant
                intervention.
              </div>
            ) : effectiveOrigin === 'reseaux_sociaux' ? (
              <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-950">
                <strong>Signalement prêt :</strong> position GPS et photo AVANT
                fournies. Le scooter pourra traiter directement et joindre la
                photo APRÈS.
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">
                Constat terrain enregistré comme signalement opérationnel pour le
                secteur concerné.
              </p>
            )}
          </div>

          {/* Origine Réseau Social & Photos Avant / Après */}
          <div className="rounded-lg border border-blue-200/80 bg-blue-50/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Share2 className="w-3.5 h-3.5 text-[#1d4ed8]" />
                Source Réseau Social &amp; Preuves Photo
              </span>
              <span className="text-[10.5px] text-slate-500">
                Lien + Photo Avant / Après traitement
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Lien de la publication sociale
                </label>
                <div className="relative">
                  <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://facebook.com/.../posts/..."
                    className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Page source (Base Réseaux Sociaux)
                </label>
                <select
                  value={sourcePageId}
                  onChange={(e) => handleSocialPageSelect(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]"
                >
                  <option value="">Signalement direct (sans page)</option>
                  {filteredSocialPages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({getSocialPlatformLabel(p.platform)}
                      {p.commune ? ` · ${p.commune}` : ''})
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[10px] text-slate-500">
                  Pages filtrées selon la circonscription/commune sélectionnée.
                </p>
              </div>
            </div>

            {photoError && (
              <p className="text-xs text-[#be123c]">{photoError}</p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Photo Avant */}
              <div className="bg-white border border-rose-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#be123c] inline-flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    Photo AVANT traitement
                  </span>
                  {photoBefore && (
                    <button
                      type="button"
                      onClick={() => setPhotoBefore('')}
                      className="text-slate-400 hover:text-[#be123c] cursor-pointer"
                      aria-label="Retirer photo avant"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {photoBefore && (
                  <AuthImg
                    src={photoBefore}
                    alt="Aperçu avant traitement"
                    fallbackIconClassName="h-6 w-6 opacity-60"
                    className="w-full h-24 object-cover rounded border border-slate-200"
                  />
                )}
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer whitespace-nowrap">
                    <Upload className="w-3 h-3" />
                    Importer
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        void handlePhotoUpload(e.target.files?.[0], 'before')
                      }
                    />
                  </label>
                  <input
                    type="url"
                    value={photoBefore.startsWith('data:') ? '' : photoBefore}
                    onChange={(e) => setPhotoBefore(e.target.value)}
                    placeholder="Ou URL image avant..."
                    className="flex-1 min-w-0 px-2 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#1d4ed8]"
                  />
                </div>
              </div>

              {/* Photo Après */}
              <div className="bg-white border border-teal-200 rounded-lg p-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#0f766e] inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Photo APRÈS traitement
                  </span>
                  {photoAfter && (
                    <button
                      type="button"
                      onClick={() => setPhotoAfter('')}
                      className="text-slate-400 hover:text-[#be123c] cursor-pointer"
                      aria-label="Retirer photo après"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                {photoAfter && (
                  <AuthImg
                    src={photoAfter}
                    alt="Aperçu après traitement"
                    fallbackIconClassName="h-6 w-6 opacity-60"
                    className="w-full h-24 object-cover rounded border border-slate-200"
                  />
                )}
                <div className="flex items-center gap-2">
                  <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded cursor-pointer whitespace-nowrap">
                    <Upload className="w-3 h-3" />
                    Importer
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) =>
                        void handlePhotoUpload(e.target.files?.[0], 'after')
                      }
                    />
                  </label>
                  <input
                    type="url"
                    value={photoAfter.startsWith('data:') ? '' : photoAfter}
                    onChange={(e) => setPhotoAfter(e.target.value)}
                    placeholder="Ou URL image après..."
                    className="flex-1 min-w-0 px-2 py-1.5 text-[11px] bg-slate-50 border border-slate-200 rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#1d4ed8]"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1d4ed8] hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isSubmitting ? 'Enregistrement...' : "Enregistrer l'anomalie"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
