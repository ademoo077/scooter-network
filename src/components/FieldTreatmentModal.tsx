import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { AnomalyRecord } from '../types/anomaly';
import { api, ApiError } from '../utils/api';
import { dataUrlToBlob, readImageAsCompressedDataUrl } from '../utils/imageUpload';
import {
  ALGIERS_CENTER,
  formatOsmStreet,
  isInAlgiers,
  OsmSearchResult,
  reverseGeocodeOsm,
  searchOsmPlaces,
} from '../utils/osm';
import { OsMap, OsMapHandle, OsMapMarker, OsmTileLayer } from './OsMap';
import { Badge, Button, Modal } from './ui';

interface FieldTreatmentModalProps {
  record: AnomalyRecord | null;
  onClose: () => void;
  onSaved?: () => void | Promise<void>;
}

const inputClass =
  'w-full min-h-10 rounded-[var(--radius-control)] border border-line bg-surface px-3 text-xs text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none focus:ring-2 focus:ring-primary-bright/20';

export const FieldTreatmentModal: React.FC<FieldTreatmentModalProps> = ({
  record,
  onClose,
  onSaved,
}) => {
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
  const [geocoding, setGeocoding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    setMapStatus('Position sélectionnée · lecture automatique de la rue...');
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const detected = formatOsmStreet(reverse);
      if (autoFillStreet && detected) {
        setStreet(detected);
      }
      setMapStatus(
        detected
          ? `Rue détectée : ${detected}${autoFillStreet ? ' (champ mis à jour)' : ''}`
          : 'Position enregistrée — rue introuvable, saisissez-la manuellement.'
      );
      void displayNameHint;
    } catch {
      setMapStatus(
        'Position enregistrée — rue introuvable, saisissez-la manuellement.'
      );
    } finally {
      setGeocoding(false);
    }
  };

  const handleMapPick = (lat: number, lng: number) => {
    if (!isInAlgiers({ lat, lng })) {
      setMapStatus('Point refusé : la position doit être dans la Wilaya d’Alger (16).');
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
    if (!navigator.geolocation) {
      setMapStatus('Géolocalisation non disponible sur cet appareil.');
      return;
    }
    setMapStatus('Lecture de votre position GPS...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (!isInAlgiers({ lat: latitude, lng: longitude })) {
          setMapStatus('Position hors de la Wilaya d’Alger (16).');
          return;
        }
        mapRef.current?.panTo(latitude, longitude, 17);
        void applyPosition(latitude, longitude);
      },
      () => setMapStatus('Position GPS refusée ou indisponible.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handlePhotoChange = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    try {
      setPhotoAfter(await readImageAsCompressedDataUrl(file));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Impossible de lire la photo.'
      );
    }
  };

  const save = async (markTreated: boolean) => {
    setBusy(true);
    setError(null);
    try {
      if (markTreated && !photoAfter) {
        setError('Ajoutez la photo APRÈS traitement avant de clôturer le dossier.');
        setBusy(false);
        return;
      }

      if (photoAfter.startsWith('data:')) {
        await api.uploadAnomalyPhoto(
          record.id,
          'apres',
          dataUrlToBlob(photoAfter)
        );
      }

      const patch: Parameters<typeof api.patchAnomaly>[1] = {};
      const trimmedStreet = street.trim().slice(0, 240);
      if (coordinates) {
        patch.coordinates = coordinates;
        patch.placeId = placeId;
        patch.location =
          trimmedStreet ||
          `Position GPS (${coordinates.lat.toFixed(5)}, ${coordinates.lng.toFixed(5)})`;
      } else if (trimmedStreet && trimmedStreet !== record.location) {
        patch.location = trimmedStreet;
      }
      if (Object.keys(patch).length > 0) {
        await api.patchAnomaly(record.id, patch);
      }

      if (markTreated && record.status !== 'treated') {
        await api.updateAnomalyStatus(
          record.id,
          'treated',
          comment.trim() || 'Traitement avec photo et localisation enregistrés.'
        );
      } else if (!markTreated && comment.trim()) {
        await api.updateAnomalyStatus(
          record.id,
          record.status,
          comment.trim()
        );
      }

      await onSaved?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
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
      title={`Traitement expert · ${record.reference}`}
      maxWidth="max-w-4xl"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button
            variant="secondary"
            onClick={() => void save(false)}
            disabled={busy}
          >
            <MapPin className="h-4 w-4" strokeWidth={1.75} />
            Enregistrer la position
          </Button>
          <Button
            variant="primary"
            onClick={() => void save(true)}
            disabled={busy}
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
            )}
            Valider le traitement
          </Button>
        </>
      }
    >
      <div className="max-h-[72vh] space-y-4 overflow-y-auto pe-1">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-line bg-canvas-soft px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">{record.reference}</Badge>
            <span className="font-semibold text-ink">
              {record.commune} · {record.location}
            </span>
          </div>
          <Badge tone={record.status === 'treated' ? 'emerald' : 'amber'}>
            {record.status === 'treated' ? 'Déjà traitée' : 'En cours de traitement'}
          </Badge>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[var(--radius-control)] border border-ruby/25 bg-ruby/10 px-3 py-2 text-xs font-medium text-ruby"
          >
            {error}
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-[.9fr_1.1fr]">
          {/* Photo + street + comment */}
          <div className="space-y-3">
            <div className="rounded-[var(--radius-control)] border border-line bg-surface p-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold text-ink">
                <Camera className="h-4 w-4 text-emerald" strokeWidth={1.75} />
                Photo APRÈS traitement
              </div>
              <div className="mb-2 flex aspect-[16/10] items-center justify-center overflow-hidden rounded-[var(--radius-control)] border border-dashed border-line bg-canvas-soft">
                {photoAfter ? (
                  <img
                    src={photoAfter}
                    alt="Résultat du traitement"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="px-4 text-center text-[11px] text-muted">
                    Aucune photo après — requise pour clôturer
                  </div>
                )}
              </div>
              <label className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-primary/25 bg-primary/10 px-3 text-xs font-semibold text-primary hover:bg-primary/15">
                <Camera className="h-4 w-4" strokeWidth={1.75} />
                {photoAfter ? 'Remplacer la photo' : 'Capturer / importer la photo'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => void handlePhotoChange(e.target.files?.[0])}
                />
              </label>
              {photoAfter && (
                <button
                  type="button"
                  onClick={() => setPhotoAfter('')}
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-ruby hover:underline cursor-pointer"
                >
                  <X className="h-3 w-3" /> Retirer
                </button>
              )}
            </div>

            <div>
              <label
                htmlFor="traitement-rue"
                className="mb-1.5 block text-xs font-bold text-ink"
              >
                Rue / adresse enregistrée
              </label>
              <input
                id="traitement-rue"
                type="text"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
                placeholder="Renseignée automatiquement depuis la carte"
                className={inputClass}
              />
              <p className="mt-1 text-[10px] text-muted">
                Cette valeur est enregistrée dans la base avec les coordonnées GPS.
              </p>
            </div>

            <div>
              <label
                htmlFor="traitement-commentaire"
                className="mb-1.5 block text-xs font-bold text-ink"
              >
                Commentaire d&apos;intervention (optionnel)
              </label>
              <textarea
                id="traitement-commentaire"
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ex : dépôt évacué, voirie nettoyée…"
                className={`${inputClass} py-2`}
              />
            </div>
          </div>

          {/* Map */}
          <div className="space-y-2.5 rounded-[var(--radius-card)] border border-primary/20 bg-primary/5 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <MapPin className="h-4 w-4 text-primary" strokeWidth={1.75} />
                Localisation du traitement
              </div>
              <div className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-line bg-surface p-0.5">
                {(
                  [
                    { id: 'plan', label: 'Plan' },
                    { id: 'satellite', label: 'Satellite' },
                  ] as const
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setTileLayer(option.id)}
                    className={`min-h-7 rounded-[var(--radius-control)] px-2.5 text-[11px] font-semibold cursor-pointer ${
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

            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={mapSearch}
                  onChange={(e) => setMapSearch(e.target.value)}
                  placeholder="Rechercher une rue à Alger..."
                  className={`${inputClass} ps-8`}
                />
                {mapSuggestions.length > 0 && (
                  <ul className="absolute inset-x-0 top-full z-[1100] mt-1 max-h-44 divide-y divide-line overflow-y-auto rounded-[var(--radius-control)] border border-line bg-surface shadow-4">
                    {mapSuggestions.map((result) => (
                      <li key={result.placeId}>
                        <button
                          type="button"
                          onClick={() => handleSuggestionSelect(result)}
                          className="w-full px-2.5 py-2 text-start text-[11px] hover:bg-canvas-soft cursor-pointer"
                        >
                          <span className="block truncate font-semibold text-ink">
                            {result.shortName}
                          </span>
                          <span className="block truncate text-[10px] text-muted">
                            {result.displayName}
                          </span>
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
                aria-label="Utiliser ma position GPS"
                className="inline-flex min-h-10 items-center gap-1 rounded-[var(--radius-control)] border border-line bg-surface px-2.5 text-[11px] font-semibold text-ink hover:bg-canvas-soft cursor-pointer whitespace-nowrap"
              >
                <Navigation className="h-3.5 w-3.5 text-emerald" strokeWidth={1.75} />
                Ma position
              </button>
            </div>

            <div className="h-56 overflow-hidden rounded-[var(--radius-control)] border border-line bg-canvas-soft">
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
                className="h-full w-full"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[11px] text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoFillStreet}
                  onChange={(e) => setAutoFillStreet(e.target.checked)}
                  className="accent-[var(--color-primary)]"
                />
                Détecter la rue automatiquement
              </label>
              {coordinates && (
                <button
                  type="button"
                  onClick={() => {
                    setCoordinates(undefined);
                    setPlaceId(undefined);
                    setMapStatus(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-ruby hover:underline cursor-pointer"
                >
                  <X className="h-3 w-3" /> Effacer la position
                </button>
              )}
            </div>

            <p className="flex min-h-4 items-center gap-1.5 text-[11px] text-muted">
              {geocoding && <Loader2 className="h-3 w-3 animate-spin" />}
              {mapStatus ||
                'Cliquez sur la carte pour placer le point : la rue est détectée automatiquement via le géocodage inverse.'}
            </p>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
              <span className="inline-flex items-center gap-1">
                <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} />
                {coordinates
                  ? `GPS ${coordinates.lat.toFixed(5)}, ${coordinates.lng.toFixed(5)}`
                  : 'Aucun point sélectionné'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Layers className="h-3.5 w-3.5" strokeWidth={1.75} />
                Wilaya d’Alger (16)
              </span>
              <span className="inline-flex items-center gap-1">
                <Wrench className="h-3.5 w-3.5" strokeWidth={1.75} />
                {record.status === 'treated'
                  ? 'Mise à jour du dossier traité'
                  : 'Clôture après photo'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
};
