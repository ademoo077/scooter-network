import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from 'lucide-react';
import {
  ALGIERS_CENTER,
  formatOsmStreet,
  isInAlgiers,
  OsmSearchResult,
  reverseGeocodeOsm,
  searchOsmPlaces,
} from '../utils/osm';
import { OsMap, OsMapHandle, OsMapMarker, OsmTileLayer } from './OsMap';

export interface AnomalyLocationValue {
  coordinates?: { lat: number; lng: number };
  placeId?: string;
  /** Current street / address input. Updated automatically when requested. */
  street?: string;
}

interface AnomalyLocationPickerProps {
  value: AnomalyLocationValue;
  onChange: (next: AnomalyLocationValue) => void;
  optional?: boolean;
  compact?: boolean;
}

/**
 * Optional map-based position picker for anomaly creation.
 * Clicking the map (or using GPS / search) stores coordinates and tries to
 * detect the street via the authenticated reverse-geocoding proxy.
 */
export const AnomalyLocationPicker: React.FC<AnomalyLocationPickerProps> = ({
  value,
  onChange,
  optional = true,
  compact = false,
}) => {
  const mapRef = useRef<OsMapHandle | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;

  const [tileLayer, setTileLayer] = useState<OsmTileLayer>('satellite');
  const [autoFillStreet, setAutoFillStreet] = useState(true);
  const [mapSearch, setMapSearch] = useState('');
  const [suggestions, setSuggestions] = useState<OsmSearchResult[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const markers: OsMapMarker[] = useMemo(
    () =>
      value.coordinates
        ? [
            {
              id: 'anomaly-position',
              lat: value.coordinates.lat,
              lng: value.coordinates.lng,
              label: 'Position du signalement',
              color: 'red',
              badge: 'GPS',
            },
          ]
        : [],
    [value.coordinates]
  );

  useEffect(() => {
    const query = mapSearch.trim();
    if (query.length < 2) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchOsmPlaces(query, controller.signal)
        .then(setSuggestions)
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setSuggestions([]);
        });
    }, 380);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [mapSearch]);

  useEffect(() => {
    if (!value.coordinates) return;
    mapRef.current?.panTo(value.coordinates.lat, value.coordinates.lng, 16);
  }, [value.coordinates?.lat, value.coordinates?.lng]);

  const applyPosition = async (lat: number, lng: number) => {
    const base: AnomalyLocationValue = {
      coordinates: { lat, lng },
      placeId: `osm:${lat.toFixed(6)},${lng.toFixed(6)}`,
      street: valueRef.current.street,
    };
    onChange(base);
    setBusy(true);
    setStatus('Position sélectionnée · lecture automatique de la rue...');
    try {
      const reverse = await reverseGeocodeOsm(lat, lng);
      const detected = formatOsmStreet(reverse);
      if (autoFillStreet && detected) {
        onChange({ ...base, street: detected });
      }
      setStatus(
        detected
          ? `Rue détectée : ${detected}${autoFillStreet ? ' (champ mis à jour)' : ''}`
          : 'Position enregistrée — rue introuvable, saisissez-la manuellement.'
      );
    } catch {
      setStatus(
        'Position enregistrée — rue introuvable, saisissez-la manuellement.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMapPick = (lat: number, lng: number) => {
    if (!isInAlgiers({ lat, lng })) {
      setStatus('Point refusé : la position doit être dans la Wilaya d’Alger (16).');
      return;
    }
    void applyPosition(lat, lng);
  };

  const handleSuggestionSelect = (result: OsmSearchResult) => {
    setSuggestions([]);
    setMapSearch('');
    mapRef.current?.panTo(result.lat, result.lng, 17);
    void applyPosition(result.lat, result.lng);
  };

  const handleGeolocation = () => {
    if (!navigator.geolocation) {
      setStatus('Géolocalisation non disponible sur cet appareil.');
      return;
    }
    setStatus('Lecture de votre position GPS...');
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const { latitude, longitude } = position.coords;
        if (!isInAlgiers({ lat: latitude, lng: longitude })) {
          setStatus('Position hors de la Wilaya d’Alger (16).');
          return;
        }
        mapRef.current?.panTo(latitude, longitude, 17);
        void applyPosition(latitude, longitude);
      },
      () => setStatus('Position GPS refusée ou indisponible.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const clearPosition = () => {
    onChange({
      coordinates: undefined,
      placeId: undefined,
      street: valueRef.current.street,
    });
    setStatus(null);
  };

  return (
    <div className="rounded-2xl border border-line bg-canvas-soft p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MapPin className="h-4 w-4 text-emerald" />
          <span className="text-xs font-bold text-ink">
            Localisation sur la carte
          </span>
          {optional && (
            <span className="text-[11px] font-medium text-muted">
              · Facultatif
            </span>
          )}
        </div>
        <div className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-line bg-surface p-0.5">
          {(
            [
              { id: 'plan' as const, label: 'Plan' },
              { id: 'hybrid' as const, label: 'Hybride' },
              { id: 'satellite' as const, label: 'Sat' },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setTileLayer(option.id)}
              className={`min-h-8 rounded-[var(--radius-control)] px-2 text-[11px] font-semibold cursor-pointer ${
                tileLayer === option.id
                  ? 'bg-emerald text-white'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-2 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={mapSearch}
            onChange={(e) => setMapSearch(e.target.value)}
            placeholder="Rechercher une rue à Alger..."
            className="w-full min-h-11 rounded-xl border border-line bg-surface ps-8 pe-3 text-xs text-ink placeholder:text-muted/70 focus:border-primary-bright focus:outline-none"
          />
          {suggestions.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-[1100] mt-1 max-h-44 divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface shadow-3">
              {suggestions.map((result) => (
                <li key={result.placeId}>
                  <button
                    type="button"
                    onClick={() => handleSuggestionSelect(result)}
                    className="w-full min-h-11 px-3 py-2 text-start text-[11px] hover:bg-canvas-soft cursor-pointer"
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
          className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer whitespace-nowrap"
        >
          <Navigation className="h-3.5 w-3.5 text-emerald" />
          <span>GPS</span>
        </button>
      </div>

      <div
        className={`mt-2 overflow-hidden rounded-xl border border-line bg-surface ${
          compact ? 'h-44' : 'h-56'
        }`}
      >
        <OsMap
          ref={mapRef}
          center={
            value.coordinates ? [value.coordinates.lat, value.coordinates.lng] : ALGIERS_CENTER
          }
          zoom={value.coordinates ? 16 : 12}
          minZoom={10}
          markers={markers}
          pickEnabled
          onPick={handleMapPick}
          tileLayer={tileLayer}
          allowFullscreen
          className="h-full w-full"
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex min-h-9 items-center gap-1.5 text-[11px] text-ink cursor-pointer">
          <input
            type="checkbox"
            checked={autoFillStreet}
            onChange={(e) => setAutoFillStreet(e.target.checked)}
            className="accent-[var(--color-emerald)]"
          />
          Détecter la rue automatiquement
        </label>
        {value.coordinates && (
          <button
            type="button"
            onClick={clearPosition}
            className="inline-flex min-h-9 items-center gap-1 text-[11px] font-semibold text-ruby hover:underline cursor-pointer"
          >
            <X className="h-3 w-3" /> Effacer la position
          </button>
        )}
      </div>

      <p className="flex min-h-4 items-center gap-1.5 text-[11px] text-muted">
        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
        {status ||
          'Touchez la carte pour placer le point : la rue est détectée automatiquement.'}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1 font-mono-tabular">
          <Crosshair className="h-3.5 w-3.5 text-emerald" />
          {value.coordinates
            ? `${value.coordinates.lat.toFixed(5)}, ${value.coordinates.lng.toFixed(5)}`
            : 'Aucun point sélectionné'}
        </span>
        <span className="inline-flex items-center gap-1">
          <Layers className="h-3.5 w-3.5" />
          Wilaya d’Alger (16)
        </span>
      </div>
    </div>
  );
};
