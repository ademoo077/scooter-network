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
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <MapPin className="h-4 w-4 text-emerald-700" />
          <span className="text-xs font-bold text-slate-800">
            Localisation sur la carte
          </span>
          {optional && (
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-500">
              Facultatif
            </span>
          )}
        </div>
        <div className="inline-flex items-center gap-1 rounded-lg bg-white p-0.5">
          {(
            [
              { id: 'plan' as const, label: 'Plan' },
              { id: 'satellite' as const, label: 'Satellite' },
            ] as const
          ).map((option) => (
            <button
              key={option.id}
              type="button"
              onClick={() => setTileLayer(option.id)}
              className={`min-h-7 rounded-md px-2 text-[11px] font-semibold ${
                tileLayer === option.id
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 hover:text-emerald-800'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative mt-2 flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={mapSearch}
            onChange={(e) => setMapSearch(e.target.value)}
            placeholder="Rechercher une rue à Alger..."
            className="w-full min-h-10 rounded-xl border border-slate-300 bg-white ps-8 pe-3 text-xs text-slate-800"
          />
          {suggestions.length > 0 && (
            <ul className="absolute inset-x-0 top-full z-[1100] mt-1 max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
              {suggestions.map((result) => (
                <li key={result.placeId}>
                  <button
                    type="button"
                    onClick={() => handleSuggestionSelect(result)}
                    className="w-full px-2.5 py-2 text-start text-[11px] hover:bg-slate-50"
                  >
                    <span className="block truncate font-semibold text-slate-800">
                      {result.shortName}
                    </span>
                    <span className="block truncate text-[10px] text-slate-500">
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
          className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
        >
          <Navigation className="h-3.5 w-3.5 text-emerald-700" />
          Ma position
        </button>
      </div>

      <div
        className={`mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white ${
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
          className="h-full w-full"
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
          <input
            type="checkbox"
            checked={autoFillStreet}
            onChange={(e) => setAutoFillStreet(e.target.checked)}
            className="accent-emerald-700"
          />
          Détecter la rue automatiquement
        </label>
        {value.coordinates && (
          <button
            type="button"
            onClick={clearPosition}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 hover:underline"
          >
            <X className="h-3 w-3" /> Effacer la position
          </button>
        )}
      </div>

      <p className="flex min-h-4 items-center gap-1.5 text-[11px] text-slate-500">
        {busy && <Loader2 className="h-3 w-3 animate-spin" />}
        {status ||
          'Cliquez sur la carte pour placer le point : la rue est détectée automatiquement.'}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <Crosshair className="h-3.5 w-3.5 text-emerald-700" />
          {value.coordinates
            ? `GPS ${value.coordinates.lat.toFixed(5)}, ${value.coordinates.lng.toFixed(5)}`
            : 'Aucun point sélectionné — signalement valide sans coordonnées'}
        </span>
        <span className="inline-flex items-center gap-1">
          <Layers className="h-3.5 w-3.5" />
          Wilaya d’Alger (16)
        </span>
      </div>
    </div>
  );
};
