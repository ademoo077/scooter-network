import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  History,
  Loader2,
  MapPin,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  AppSettings,
  AuditLogRecord,
  GpsBoundsConfig,
  UserRole,
} from '../types/anomaly';
import { api } from '../utils/api';
import { ALGIERS_BOUNDS, isValidGpsBounds } from '../utils/osm';
import {
  ALL_USER_ROLES,
  DEFAULT_QUALIFY_ALLOWED_ROLES,
  normalizeQualifyAllowedRoles,
  QUALIFY_ROLE_LABELS,
} from '../utils/qualifyPolicy';

const GPS_BOUNDS_PRESETS: Array<{
  id: string;
  label: string;
  hint: string;
  bounds: GpsBoundsConfig;
}> = [
  {
    id: 'strict',
    label: 'Strict (historique)',
    hint: 'Est 3.35',
    bounds: { north: 36.86, south: 36.62, west: 2.8, east: 3.35 },
  },
  {
    id: 'border',
    label: 'Frontières recommandées',
    hint: 'Inclut Réghaïa / Boumerdès (Est 3.42)',
    bounds: { north: 36.86, south: 36.62, west: 2.8, east: 3.42 },
  },
  {
    id: 'wide',
    label: 'Élargi (+5 km)',
    hint: 'Marges Boumerdès, Blida, Tipaza',
    bounds: { north: 36.9, south: 36.57, west: 2.74, east: 3.48 },
  },
];

interface AdminOptionsPanelProps {
  settings: AppSettings;
  savedSettings?: AppSettings | null;
  auditLogs?: AuditLogRecord[];
  connectedCount?: number;
  busy: boolean;
  onChange: (next: AppSettings) => void;
  onSave: (e: React.FormEvent) => Promise<void>;
  onPingFleet?: () => Promise<void>;
  onOpenMobileControl?: () => void;
  onNotify?: (msg: string) => void;
}

type CategoryId =
  | 'all'
  | 'mobile'
  | 'proof'
  | 'telemetry'
  | 'sla'
  | 'tools';

type CoreOptionKey =
  | 'validationRequired'
  | 'overdueDaysCritique'
  | 'overdueDaysHaute'
  | 'overdueDaysNormale'
  | 'maxPhotoMb'
  | 'minPasswordLength'
  | 'sessionHours'
  | 'scooterCanCreateAnomaly'
  | 'interceptionModuleEnabled'
  | 'scooterCanQualifyInterception'
  | 'scooterCanEditLocation'
  | 'scooterRequireVideoLink'
  | 'scooterRequireGpsOnCreate'
  | 'requireBeforePhoto'
  | 'requireAfterPhoto'
  | 'requireGpsOnTreatment'
  | 'allowOfflineQueue'
  | 'telemetryEnabled'
  | 'telemetryIntervalSec'
  | 'lowBatteryAlertPct'
  | 'maxSpeedAlertKmh'
  | 'defaultScooterSort';

type CoreOptions = Pick<AppSettings, CoreOptionKey>;

const DEFAULT_CORE_OPTIONS: CoreOptions = {
  validationRequired: false,
  overdueDaysCritique: 2,
  overdueDaysHaute: 5,
  overdueDaysNormale: 7,
  maxPhotoMb: 10,
  minPasswordLength: 8,
  sessionHours: 8,
  scooterCanCreateAnomaly: true,
  interceptionModuleEnabled: false,
  scooterCanQualifyInterception: false,
  scooterCanEditLocation: true,
  scooterRequireVideoLink: true,
  scooterRequireGpsOnCreate: true,
  requireBeforePhoto: true,
  requireAfterPhoto: true,
  requireGpsOnTreatment: false,
  allowOfflineQueue: true,
  telemetryEnabled: true,
  telemetryIntervalSec: 25,
  lowBatteryAlertPct: 20,
  maxSpeedAlertKmh: 75,
  defaultScooterSort: 'priority',
};

const OPTION_LABELS: Record<CoreOptionKey, string> = {
  validationRequired: 'Validation Chef de Section',
  overdueDaysCritique: 'Délai SLA Critique (j)',
  overdueDaysHaute: 'Délai SLA Haute (j)',
  overdueDaysNormale: 'Délai SLA Normale (j)',
  maxPhotoMb: 'Taille max. photo (Mo)',
  minPasswordLength: 'Longueur min. mot de passe',
  sessionHours: 'Durée session mobile (h)',
  scooterCanCreateAnomaly: 'Création signalements mobile',
  interceptionModuleEnabled: 'Module Interception (global)',
  scooterCanQualifyInterception: 'Captation par les scooters',
  scooterCanEditLocation: 'Édition adresse / carte',
  scooterRequireVideoLink: 'Lien vidéo obligatoire (signalement scooter)',
  scooterRequireGpsOnCreate: 'GPS obligatoire (signalement scooter)',
  requireBeforePhoto: 'Photo AVANT obligatoire',
  requireAfterPhoto: 'Photo APRÈS obligatoire',
  requireGpsOnTreatment: 'GPS exigé à la clôture',
  allowOfflineQueue: 'File hors ligne (PWA)',
  telemetryEnabled: 'Télémétrie temps réel',
  telemetryIntervalSec: 'Cadence télémétrie (s)',
  lowBatteryAlertPct: 'Seuil alerte batterie (%)',
  maxSpeedAlertKmh: 'Seuil alerte vitesse (km/h)',
  defaultScooterSort: 'Tri par défaut mobile',
};

const CORE_OPTION_KEYS = Object.keys(DEFAULT_CORE_OPTIONS) as CoreOptionKey[];

const NUMERIC_LIMITS: Partial<Record<CoreOptionKey, [number, number]>> = {
  overdueDaysCritique: [1, 60],
  overdueDaysHaute: [1, 60],
  overdueDaysNormale: [1, 90],
  maxPhotoMb: [1, 25],
  minPasswordLength: [6, 32],
  sessionHours: [1, 24],
  telemetryIntervalSec: [10, 120],
  lowBatteryAlertPct: [5, 50],
  maxSpeedAlertKmh: [20, 120],
};

function formatOptionValue(val: unknown): string {
  if (typeof val === 'boolean') return val ? 'Activé' : 'Désactivé';
  if (val === 'priority') return 'Priorité';
  if (val === 'nearest') return 'Proximité GPS';
  if (val === null || val === undefined) return '—';
  return String(val);
}

function ToggleOption({
  checked,
  onChange,
  title,
  description,
  badge,
  badgeTone = 'neutral',
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  title: string;
  description: string;
  badge?: string;
  badgeTone?: 'neutral' | 'amber' | 'emerald';
}) {
  const badgeClass =
    badgeTone === 'amber'
      ? 'border-amber/35 bg-amber/10 text-amber'
      : badgeTone === 'emerald'
        ? 'border-emerald/35 bg-emerald/10 text-emerald'
        : 'border-line bg-surface text-muted';

  return (
    <label className="flex items-start justify-between gap-3 rounded-xl border border-line bg-canvas-soft/60 p-3 cursor-pointer hover:bg-canvas-soft transition">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-ink">
          <span>{title}</span>
          {badge && (
            <span
              className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}
            >
              {badge}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-[11px] leading-relaxed text-muted">
          {description}
        </div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-5 w-5 sm:h-4 sm:w-4 shrink-0 accent-emerald cursor-pointer"
      />
    </label>
  );
}

function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export const AdminOptionsPanel: React.FC<AdminOptionsPanelProps> = ({
  settings,
  savedSettings,
  auditLogs = [],
  connectedCount,
  busy,
  onChange,
  onSave,
  onPingFleet,
  onOpenMobileControl,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<CategoryId>('all');
  const [showDiff, setShowDiff] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [gpsTestInput, setGpsTestInput] = useState('36.750286, 3.354873');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [convertPreview, setConvertPreview] = useState<{
    totalInterceptions: number;
    withBeforePhotoAndGps: number;
    withBeforePhotoOnly: number;
  } | null>(null);
  const [convertLoading, setConvertLoading] = useState(false);
  const [convertBusy, setConvertBusy] = useState(false);
  const [convertRequireGps, setConvertRequireGps] = useState(true);
  const [convertConfirm, setConvertConfirm] = useState(false);
  const [convertMessage, setConvertMessage] = useState<string | null>(null);

  const loadConvertPreview = useCallback(async () => {
    setConvertLoading(true);
    try {
      const data = await api.previewConvertInterceptions();
      setConvertPreview(data);
    } catch {
      setConvertPreview(null);
    } finally {
      setConvertLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConvertPreview();
  }, [loadConvertPreview]);

  const handleBulkConvert = async () => {
    setConvertBusy(true);
    setConvertMessage(null);
    try {
      const res = await api.convertInterceptions(convertRequireGps);
      setConvertPreview({
        totalInterceptions: res.remainingInterceptions,
        withBeforePhotoAndGps: res.withBeforePhotoAndGps,
        withBeforePhotoOnly: res.withBeforePhotoOnly,
      });
      setConvertConfirm(false);
      const msg =
        res.converted > 0
          ? `${res.converted} ancien(s) point(s) capté(s) converti(s) en signalements non traités.`
          : 'Aucun ancien point éligible à convertir.';
      setConvertMessage(msg);
      onNotify?.(msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Impossible de convertir les anciens points captés.';
      setConvertMessage(msg);
      onNotify?.(msg);
    } finally {
      setConvertBusy(false);
    }
  };

  const q = search.trim().toLowerCase();
  const matchesText = (...parts: string[]) =>
    !q || parts.some((p) => p.toLowerCase().includes(q));

  // Merge presets safely so remote mobile-control settings (mobile*) are NEVER wiped
  const applyStrictPreset = () => {
    onChange({
      ...settings,
      validationRequired: false,
      requireBeforePhoto: true,
      requireAfterPhoto: true,
      requireGpsOnTreatment: true,
      scooterCanEditLocation: true,
      telemetryEnabled: true,
      telemetryIntervalSec: 15,
      lowBatteryAlertPct: 25,
    });
    onNotify?.('Profil « Contrôle Strict » chargé. Pensez à enregistrer.');
  };

  const applyFastFieldPreset = () => {
    const roles = normalizeQualifyAllowedRoles(settings);
    onChange({
      ...settings,
      validationRequired: false,
      scooterCanCreateAnomaly: true,
      scooterCanQualifyInterception: false,
      qualifyAllowedRoles: { ...roles, scooter: false },
      scooterCanEditLocation: true,
      scooterRequireVideoLink: true,
      scooterRequireGpsOnCreate: true,
      requireBeforePhoto: true,
      requireAfterPhoto: true,
      requireGpsOnTreatment: false,
      allowOfflineQueue: true,
      defaultScooterSort: 'nearest',
      telemetryIntervalSec: 30,
    });
    onNotify?.('Profil « Terrain Rapide » chargé. Pensez à enregistrer.');
  };

  const applyEcoBatteryPreset = () => {
    onChange({
      ...settings,
      allowOfflineQueue: true,
      telemetryEnabled: true,
      telemetryIntervalSec: 60,
      lowBatteryAlertPct: 30,
      maxSpeedAlertKmh: 75,
    });
    onNotify?.('Profil « Économie Batterie » chargé. Pensez à enregistrer.');
  };

  const applyDefaultPreset = () => {
    onChange({
      ...settings,
      ...DEFAULT_CORE_OPTIONS,
      qualifyAllowedRoles: { ...DEFAULT_QUALIFY_ALLOWED_ROLES },
    });
    onNotify?.(
      'Valeurs par défaut restaurées (les réglages de Contrôle App Mobile sont conservés). Pensez à enregistrer.'
    );
  };

  const currentQualifyRoles = useMemo(
    () => normalizeQualifyAllowedRoles(settings),
    [settings]
  );

  const toggleQualifyRole = (role: UserRole, enabled: boolean) => {
    const nextRoles = {
      ...currentQualifyRoles,
      [role]: enabled,
    };
    onChange({
      ...settings,
      qualifyAllowedRoles: nextRoles,
      scooterCanQualifyInterception: nextRoles.scooter,
    });
  };

  // Live diff against savedSettings
  const pendingDiffs = useMemo(() => {
    if (!savedSettings) return [];
    const diffs: { key: string; label: string; from: string; to: string }[] = [];
    for (const key of CORE_OPTION_KEYS) {
      if (settings[key] !== savedSettings[key]) {
        diffs.push({
          key,
          label: OPTION_LABELS[key],
          from: formatOptionValue(savedSettings[key]),
          to: formatOptionValue(settings[key]),
        });
      }
    }
    const savedRoles = normalizeQualifyAllowedRoles(savedSettings);
    for (const role of ALL_USER_ROLES) {
      if (role === 'scooter') continue; // already covered by scooterCanQualifyInterception diff
      if (currentQualifyRoles[role] !== savedRoles[role]) {
        diffs.push({
          key: `qualifyAllowedRoles.${role}`,
          label: `Capté · ${QUALIFY_ROLE_LABELS[role].fr}`,
          from: savedRoles[role] ? 'Oui' : 'Non',
          to: currentQualifyRoles[role] ? 'Oui' : 'Non',
        });
      }
    }
    const savedEnforceGps = savedSettings.enforceGpsBounds !== false;
    const currEnforceGps = settings.enforceGpsBounds !== false;
    if (currEnforceGps !== savedEnforceGps) {
      diffs.push({
        key: 'enforceGpsBounds',
        label: 'Contrôle strict zone GPS',
        from: savedEnforceGps ? 'Oui' : 'Non',
        to: currEnforceGps ? 'Oui' : 'Non',
      });
    }
    const savedBounds = isValidGpsBounds(savedSettings.gpsBounds)
      ? savedSettings.gpsBounds
      : ALGIERS_BOUNDS;
    const currBounds = isValidGpsBounds(settings.gpsBounds)
      ? settings.gpsBounds
      : ALGIERS_BOUNDS;
    if (
      savedBounds.north !== currBounds.north ||
      savedBounds.south !== currBounds.south ||
      savedBounds.west !== currBounds.west ||
      savedBounds.east !== currBounds.east
    ) {
      diffs.push({
        key: 'gpsBounds',
        label: 'Limites GPS (N/S/O/E)',
        from: `${savedBounds.north}/${savedBounds.south}/${savedBounds.west}/${savedBounds.east}`,
        to: `${currBounds.north}/${currBounds.south}/${currBounds.west}/${currBounds.east}`,
      });
    }
    return diffs;
  }, [settings, savedSettings, currentQualifyRoles]);

  const isDirty = pendingDiffs.length > 0;

  const activeGpsBounds: GpsBoundsConfig = isValidGpsBounds(settings.gpsBounds)
    ? settings.gpsBounds
    : { ...ALGIERS_BOUNDS };
  const gpsBoundsEnforced = settings.enforceGpsBounds !== false;
  const gpsBoundsInvalid =
    settings.gpsBounds !== undefined && !isValidGpsBounds(settings.gpsBounds);

  // SLA coherence validation
  const slaInvalid =
    settings.overdueDaysCritique > settings.overdueDaysHaute ||
    settings.overdueDaysHaute > settings.overdueDaysNormale;

  // Proof count summary
  const requireVideoLink = settings.scooterRequireVideoLink !== false;
  const requireGpsOnCreate = settings.scooterRequireGpsOnCreate !== false;
  const proofCount =
    (settings.requireBeforePhoto ? 1 : 0) +
    (requireVideoLink ? 1 : 0) +
    (requireGpsOnCreate ? 1 : 0) +
    (settings.requireAfterPhoto ? 1 : 0) +
    (settings.requireGpsOnTreatment ? 1 : 0);

  // Recent UPDATE_SETTINGS audit entries
  const recentSettingsLogs = useMemo(
    () => auditLogs.filter((l) => l.action === 'UPDATE_SETTINGS').slice(0, 5),
    [auditLogs]
  );

  // Visibility helpers
  const showMobileSection =
    (category === 'all' || category === 'mobile') &&
    matchesText(
      'droits ergonomie mobile scooter creation signalement interception capture adresse carte hors ligne pwa tri defaut priorite proximite'
    );
  const showProofSection =
    (category === 'all' || category === 'proof') &&
    matchesText(
      'preuves terrain validation hierarchique chef section photo avant apres gps cloture taille maximale mo'
    );
  const showTelemetrySection =
    (category === 'all' || category === 'telemetry') &&
    matchesText(
      'telemetrie seuils alerte flotte temps reel cadence sec batterie vitesse kmh ping'
    );
  const showSlaSection =
    (category === 'all' || category === 'sla') &&
    matchesText(
      'delais sla securite sessions critique haute normale mot de passe longueur session mobile heures'
    );
  const showToolsSection =
    (category === 'all' || category === 'tools') &&
    matchesText('profil json export import historique modifications audit sauvegarder restaurer');

  const noResults =
    !showMobileSection &&
    !showProofSection &&
    !showTelemetrySection &&
    !showSlaSection &&
    !showToolsSection;

  const handleExportProfile = () => {
    const corePayload: Partial<CoreOptions> = {};
    for (const key of CORE_OPTION_KEYS) {
      (corePayload as Record<string, unknown>)[key] = settings[key];
    }
    const blob = new Blob([JSON.stringify(corePayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `env-reseaux-options-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('Profil d’options exporté en JSON.');
  };

  const handleImportProfile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const raw = JSON.parse(text) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('Format JSON invalide.');
      }
      const next: AppSettings = { ...settings };
      let appliedCount = 0;

      for (const key of CORE_OPTION_KEYS) {
        if (!(key in raw)) continue;
        const val = raw[key];
        const limits = NUMERIC_LIMITS[key];
        if (limits && typeof val === 'number' && Number.isFinite(val)) {
          (next as unknown as Record<string, unknown>)[key] = Math.max(
            limits[0],
            Math.min(limits[1], Math.round(val))
          );
          appliedCount++;
        } else if (
          key === 'defaultScooterSort' &&
          (val === 'priority' || val === 'nearest')
        ) {
          next.defaultScooterSort = val;
          appliedCount++;
        } else if (
          typeof DEFAULT_CORE_OPTIONS[key] === 'boolean' &&
          typeof val === 'boolean'
        ) {
          (next as unknown as Record<string, unknown>)[key] = val;
          appliedCount++;
        }
      }

      if (appliedCount === 0) {
        onNotify?.('Aucune option valide trouvée dans ce fichier JSON.');
        return;
      }

      onChange(next);
      onNotify?.(
        `${appliedCount} option(s) importée(s) dans le brouillon. Vérifiez les changements puis enregistrez.`
      );
    } catch {
      onNotify?.('Fichier JSON invalide ou illisible.');
    }
  };

  const handleTriggerPing = async () => {
    if (!onPingFleet || pinging || busy) return;
    setPinging(true);
    try {
      await onPingFleet();
    } finally {
      setPinging(false);
    }
  };

  const handleResetUnsaved = () => {
    if (!savedSettings) return;
    onChange({ ...savedSettings });
    setShowDiff(false);
    onNotify?.('Modifications locales annulées.');
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    if (slaInvalid || gpsBoundsInvalid) {
      e.preventDefault();
      return;
    }
    void onSave(e);
  };

  const categories: { id: CategoryId; label: string }[] = [
    { id: 'all', label: 'Toutes' },
    { id: 'mobile', label: 'Droits terrain' },
    { id: 'proof', label: 'Preuves' },
    { id: 'telemetry', label: 'Télémétrie' },
    { id: 'sla', label: 'SLA & Sécurité' },
    { id: 'tools', label: 'Profil & Historique' },
  ];

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4 sm:space-y-5">
      {/* Header & Quick Presets */}
      <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-ink">
              Centre de contrôle — Options Scooter &amp; Règles métier
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Pilotez en direct les droits terrain, les preuves obligatoires, la
              télémétrie, les délais SLA et la sécurité des sessions.
            </p>
          </div>
          {onOpenMobileControl && (
            <button
              type="button"
              onClick={onOpenMobileControl}
              className="inline-flex w-full sm:w-auto min-h-10 sm:min-h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 text-xs font-bold text-primary hover:bg-primary/15 cursor-pointer"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span>Contrôle App Mobile →</span>
            </button>
          )}
        </div>

        {/* Presets */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 border-t border-line pt-3">
          <button
            type="button"
            onClick={applyStrictPreset}
            className="min-h-10 sm:min-h-9 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
          >
            Contrôle Strict
          </button>
          <button
            type="button"
            onClick={applyFastFieldPreset}
            className="min-h-10 sm:min-h-9 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
          >
            Terrain Rapide
          </button>
          <button
            type="button"
            onClick={applyEcoBatteryPreset}
            className="min-h-10 sm:min-h-9 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
          >
            Économie Batterie
          </button>
          <button
            type="button"
            onClick={applyDefaultPreset}
            className="inline-flex min-h-10 sm:min-h-9 items-center justify-center gap-1 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-muted hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Défaut</span>
          </button>
        </div>
      </div>

      {/* Live Enforcement Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-muted">Validation</div>
          <div
            className={`mt-1 text-base sm:text-lg font-extrabold ${
              settings.validationRequired ? 'text-amber' : 'text-emerald'
            }`}
          >
            {settings.validationRequired ? 'Chef requis' : 'Directe'}
          </div>
          <div className="mt-0.5 text-[11px] text-muted">
            {settings.validationRequired
              ? 'Contrôle hiérarchique actif'
              : 'Clôture scooter immédiate'}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-muted">
            Preuves exigées
          </div>
          <div className="mt-1 font-mono-tabular text-base sm:text-lg font-extrabold text-ink">
            {proofCount} / 5
          </div>
          <div className="mt-0.5 text-[11px] text-muted">
            {[
              settings.requireBeforePhoto ? 'Avant' : null,
              requireVideoLink ? 'Vidéo' : null,
              requireGpsOnCreate ? 'GPS création' : null,
              settings.requireAfterPhoto ? 'Après' : null,
              settings.requireGpsOnTreatment ? 'GPS clôture' : null,
            ]
              .filter(Boolean)
              .join(' · ') || 'Aucune'}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-muted">Télémétrie</div>
          <div
            className={`mt-1 font-mono-tabular text-base sm:text-lg font-extrabold ${
              settings.telemetryEnabled ? 'text-primary' : 'text-muted'
            }`}
          >
            {settings.telemetryEnabled
              ? `ON · ${settings.telemetryIntervalSec}s`
              : 'OFF'}
          </div>
          <div className="mt-0.5 text-[11px] text-muted">
            Batterie ≤ {settings.lowBatteryAlertPct}% · Vmax{' '}
            {settings.maxSpeedAlertKmh} km/h
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-surface p-3.5 sm:p-4">
          <div className="text-[11px] font-semibold text-muted">
            Appareils connectés
          </div>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="font-mono-tabular text-base sm:text-lg font-extrabold text-ink">
              {typeof connectedCount === 'number' ? connectedCount : '—'}
            </span>
            {onPingFleet && (
              <button
                type="button"
                disabled={pinging || busy}
                onClick={() => void handleTriggerPing()}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2 text-[11px] font-semibold text-ink hover:bg-surface disabled:opacity-50 cursor-pointer"
              >
                <Activity
                  className={`h-3 w-3 text-emerald ${pinging ? 'animate-pulse' : ''}`}
                />
                <span>{pinging ? 'Ping…' : 'Ping'}</span>
              </button>
            )}
          </div>
          <div className="mt-0.5 text-[11px] text-muted">
            Session {settings.sessionHours}h · MDP ≥ {settings.minPasswordLength}
          </div>
        </div>
      </div>

      {/* Search & Category Filter */}
      <div className="rounded-2xl border border-line bg-surface p-3 sm:p-4 space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher une option (ex : GPS, batterie, SLA, photo, hors ligne…)"
            className="w-full min-h-11 sm:min-h-10 rounded-xl border border-line bg-canvas-soft ps-9 pe-9 text-base sm:text-xs text-ink"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Effacer la recherche"
              className="absolute end-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:bg-surface hover:text-ink cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x sm:flex-wrap">
          {categories.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`shrink-0 snap-start min-h-9 sm:min-h-8 rounded-lg border px-3 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border-primary bg-primary text-white'
                    : 'border-line bg-canvas-soft text-muted hover:text-ink'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Master Reversible Interception Module Control */}
      {(() => {
        const interceptionOn = settings.interceptionModuleEnabled === true;
        return (
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Radio
                    className={`h-4 w-4 shrink-0 ${
                      interceptionOn ? 'text-amber' : 'text-muted'
                    }`}
                  />
                  <h3 className="text-sm font-bold text-ink">
                    Module Interception (réversible)
                  </h3>
                  <span
                    className={`text-xs font-semibold ${
                      interceptionOn ? 'text-amber' : 'text-emerald'
                    }`}
                  >
                    {interceptionOn
                      ? '· Activé sur toute la plateforme'
                      : '· Désactivé (signalements unifiés)'}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-muted">
                  {interceptionOn
                    ? "Les interceptions, statistiques dédiées et actions de captation sont actuellement visibles pour les rôles autorisés."
                    : "Les statistiques et options d'interception sont masquées pour tous les rôles sauf l'administrateur. Les anciens points captés restent intacts en base et sont affichés comme signalements non traités. Réactivez cet interrupteur à tout moment si la consigne change."}
                </p>
                {convertPreview && (
                  <p className="text-[11px] font-medium text-muted tabular-nums">
                    Points historiques préservés en base :{' '}
                    <strong className="text-ink">
                      {convertPreview.totalInterceptions}
                    </strong>
                    {' · '}
                    <span className="text-ink">
                      Aucun enregistrement supprimé
                    </span>
                  </p>
                )}
              </div>
              <label className="inline-flex shrink-0 items-center gap-2.5 self-start rounded-xl border border-line bg-canvas-soft px-3.5 py-2.5 text-xs font-bold text-ink cursor-pointer hover:bg-surface transition">
                <input
                  type="checkbox"
                  checked={interceptionOn}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      interceptionModuleEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-amber cursor-pointer"
                />
                <span className="whitespace-nowrap">
                  {interceptionOn ? 'Désactiver le module' : 'Activer le module'}
                </span>
              </label>
            </div>
          </section>
        );
      })()}

      {/* GPS Perimeter & Border Tolerance Control (Alger / Boumerdes / Blida / Tipaza) */}
      {(category === 'all' || category === 'mobile' || category === 'proof') &&
        matchesText('gps frontiere zone alger boumerdes reghaia blida tipaza limite coordonnee') && (() => {
          const updateBound = (key: keyof GpsBoundsConfig, raw: string) => {
            const num = Number.parseFloat(raw);
            const next: GpsBoundsConfig = {
              ...activeGpsBounds,
              [key]: Number.isFinite(num) ? Number(num.toFixed(6)) : activeGpsBounds[key],
            };
            onChange({
              ...settings,
              gpsBounds: next,
            });
          };

          const parsedTest = (() => {
            const m = gpsTestInput
              .trim()
              .match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
            if (!m) return null;
            const lat = Number.parseFloat(m[1]);
            const lng = Number.parseFloat(m[2]);
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
            const issues: string[] = [];
            if (lat > activeGpsBounds.north) issues.push(`au nord de ${activeGpsBounds.north}`);
            if (lat < activeGpsBounds.south) issues.push(`au sud de ${activeGpsBounds.south}`);
            if (lng > activeGpsBounds.east) issues.push(`à l'est de ${activeGpsBounds.east}`);
            if (lng < activeGpsBounds.west) issues.push(`à l'ouest de ${activeGpsBounds.west}`);
            return {
              lat,
              lng,
              accepted: !gpsBoundsEnforced || issues.length === 0,
              issues,
            };
          })();

          return (
            <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-primary" />
                    <h3 className="text-sm font-bold text-ink">
                      Zone GPS autorisée — Frontières Wilaya d&apos;Alger (16)
                    </h3>
                    <span
                      className={`text-xs font-semibold ${
                        gpsBoundsEnforced ? 'text-primary' : 'text-amber'
                      }`}
                    >
                      {gpsBoundsEnforced
                        ? '· Filtrage actif'
                        : '· Filtrage désactivé (toute position valide acceptée)'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-muted">
                    Ajustez les limites géographiques pour accepter les positions frontalières (ex. Réghaïa / Boumerdès autour de 3.35–3.42), ou désactivez temporairement le blocage.
                  </p>
                </div>
                <label className="inline-flex shrink-0 items-center gap-2.5 self-start rounded-xl border border-line bg-canvas-soft px-3.5 py-2.5 text-xs font-bold text-ink cursor-pointer hover:bg-surface transition">
                  <input
                    type="checkbox"
                    checked={gpsBoundsEnforced}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        enforceGpsBounds: e.target.checked,
                      })
                    }
                    className="h-4 w-4 accent-primary cursor-pointer"
                  />
                  <span className="whitespace-nowrap">
                    Bloquer hors zone
                  </span>
                </label>
              </div>

              {/* 1-click border presets */}
              <div className="flex flex-wrap items-center gap-2">
                {GPS_BOUNDS_PRESETS.map((preset) => {
                  const isActive =
                    activeGpsBounds.north === preset.bounds.north &&
                    activeGpsBounds.south === preset.bounds.south &&
                    activeGpsBounds.west === preset.bounds.west &&
                    activeGpsBounds.east === preset.bounds.east;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onChange({
                          ...settings,
                          gpsBounds: { ...preset.bounds },
                          enforceGpsBounds: true,
                        })
                      }
                      className={`rounded-xl border px-3 py-1.5 text-left transition cursor-pointer ${
                        isActive
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-line bg-canvas-soft text-ink hover:bg-surface'
                      }`}
                    >
                      <div className="text-xs font-bold">{preset.label}</div>
                      <div className="text-[10px] text-muted">{preset.hint}</div>
                    </button>
                  );
                })}
              </div>

              {/* 4 coordinate limits */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {(
                  [
                    { key: 'north', label: 'Nord (lat max)', min: 36.5, max: 37.2 },
                    { key: 'south', label: 'Sud (lat min)', min: 36.2, max: 36.9 },
                    { key: 'west', label: 'Ouest (lng min)', min: 2.3, max: 3.3 },
                    { key: 'east', label: 'Est (lng max)', min: 2.9, max: 3.9 },
                  ] as const
                ).map((field) => (
                  <div
                    key={field.key}
                    className="rounded-xl border border-line bg-canvas-soft/60 p-2.5"
                  >
                    <label
                      htmlFor={`gps-bound-${field.key}`}
                      className="mb-1 block text-[11px] font-semibold text-muted"
                    >
                      {field.label}
                    </label>
                    <input
                      id={`gps-bound-${field.key}`}
                      type="number"
                      step="0.005"
                      min={field.min}
                      max={field.max}
                      value={activeGpsBounds[field.key]}
                      disabled={!gpsBoundsEnforced}
                      onChange={(e) => updateBound(field.key, e.target.value)}
                      className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink disabled:opacity-50"
                    />
                  </div>
                ))}
              </div>

              {gpsBoundsInvalid && (
                <p role="alert" className="text-xs font-semibold text-ruby">
                  Limites invalides : Nord doit être supérieur à Sud, et Est supérieur à Ouest.
                </p>
              )}

              {/* Quick coordinate tester */}
              <div className="flex flex-col gap-2 rounded-xl border border-line bg-canvas-soft/50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <label
                    htmlFor="gps-bounds-tester"
                    className="shrink-0 text-[11px] font-semibold text-muted"
                  >
                    Tester :
                  </label>
                  <input
                    id="gps-bounds-tester"
                    type="text"
                    value={gpsTestInput}
                    onChange={(e) => setGpsTestInput(e.target.value)}
                    placeholder="36.750286, 3.354873"
                    className="w-full max-w-[240px] rounded-lg border border-line bg-surface px-2.5 py-1.5 font-mono-tabular text-xs text-ink"
                  />
                </div>
                {parsedTest ? (
                  <span
                    className={`text-xs font-semibold ${
                      parsedTest.accepted ? 'text-emerald' : 'text-ruby'
                    }`}
                  >
                    {parsedTest.accepted
                      ? '✓ Acceptée par les règles actuelles'
                      : `✗ Rejetée (${parsedTest.issues.join(', ')})`}
                  </span>
                ) : (
                  <span className="text-[11px] text-muted">
                    Format : latitude, longitude
                  </span>
                )}
              </div>
            </section>
          );
        })()}

      {/* Inline SLA Error Banner */}
      {slaInvalid && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-ruby/35 bg-ruby/10 p-3.5 text-xs font-semibold text-ruby"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Délais SLA incohérents : respectez l’ordre{' '}
            <strong>
              Critique ({settings.overdueDaysCritique}j) ≤ Haute (
              {settings.overdueDaysHaute}j) ≤ Normale (
              {settings.overdueDaysNormale}j)
            </strong>
            . Corrigez avant d’enregistrer.
          </span>
        </div>
      )}

      {noResults ? (
        <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center text-xs text-muted">
          Aucune option ne correspond à « {search} ».
        </div>
      ) : (
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
          {/* 1. Mobile Scooter Permissions */}
          {showMobileSection && (
            <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                <Smartphone className="h-4 w-4 text-primary" />
                <span>Droits &amp; Ergonomie Mobile Scooter</span>
              </div>

              <ToggleOption
                checked={settings.scooterCanCreateAnomaly}
                onChange={(val) =>
                  onChange({ ...settings, scooterCanCreateAnomaly: val })
                }
                title="Création de signalements sur mobile"
                description="Autorise les inspecteurs scooter à déclarer de nouvelles anomalies depuis le terrain."
              />

              <ToggleOption
                checked={currentQualifyRoles.scooter}
                onChange={(val) => toggleQualifyRole('scooter', val)}
                title="Capture d'interceptions par les scooters"
                badge={currentQualifyRoles.scooter ? 'Actif' : 'Désactivé'}
                badgeTone={currentQualifyRoles.scooter ? 'amber' : 'emerald'}
                description="Désactivé par défaut : masque les interceptions et les stats de captation aux scooters. Synchronisé avec la matrice par rôle ci-dessous."
              />

              <ToggleOption
                checked={settings.scooterCanEditLocation}
                onChange={(val) =>
                  onChange({ ...settings, scooterCanEditLocation: val })
                }
                title="Édition manuelle de l'adresse et carte"
                description="Permet au scooter d'ajuster manuellement la rue ou le marqueur sur la carte."
              />

              <ToggleOption
                checked={settings.allowOfflineQueue}
                onChange={(val) =>
                  onChange({ ...settings, allowOfflineQueue: val })
                }
                title="File d'attente hors ligne (PWA)"
                badge={settings.allowOfflineQueue ? 'Recommandé' : undefined}
                badgeTone="emerald"
                description="Autorise la sauvegarde locale en zone blanche avec synchronisation automatique."
              />

              <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
                <label className="mb-1.5 block text-xs font-bold text-ink">
                  Tri par défaut de la liste mobile
                </label>
                <select
                  value={settings.defaultScooterSort}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      defaultScooterSort: e.target.value as 'priority' | 'nearest',
                    })
                  }
                  className="w-full min-h-11 sm:min-h-10 rounded-lg border border-line bg-surface px-3 text-base sm:text-xs font-semibold text-ink"
                >
                  <option value="priority">Priorité &amp; Rejets d&apos;abord</option>
                  <option value="nearest">
                    Proximité GPS (plus proche d&apos;abord)
                  </option>
                </select>
              </div>
            </section>
          )}

          {/* 2. Field Proof & Validation Rules */}
          {showProofSection && (
            <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                <ShieldCheck className="h-4 w-4 text-emerald" />
                <span>Preuves terrain &amp; Validation hiérarchique</span>
              </div>

              <ToggleOption
                checked={settings.validationRequired}
                onChange={(val) =>
                  onChange({ ...settings, validationRequired: val })
                }
                title="Exiger la validation du Chef de Section"
                badge={settings.validationRequired ? 'Strict' : 'Directe'}
                badgeTone={settings.validationRequired ? 'amber' : 'emerald'}
                description="Désactivé par défaut : les traitements scooter sont validés directement sans attente du Chef de Section."
              />

              <ToggleOption
                checked={settings.requireBeforePhoto}
                onChange={(val) =>
                  onChange({ ...settings, requireBeforePhoto: val })
                }
                title="Photo AVANT obligatoire"
                badge={settings.requireBeforePhoto ? 'Requis' : undefined}
                badgeTone="emerald"
                description="Exigée à la création d'un signalement scooter (photo avant + lien vidéo + GPS) et avant clôture."
              />

              <ToggleOption
                checked={requireVideoLink}
                onChange={(val) =>
                  onChange({ ...settings, scooterRequireVideoLink: val })
                }
                title="Lien de la vidéo obligatoire (signalement scooter)"
                badge={requireVideoLink ? 'Requis' : undefined}
                badgeTone="emerald"
                description="Accepte tout lien HTTP ou HTTPS valide. Bloquant lors de la déclaration par un scooter."
              />

              <ToggleOption
                checked={requireGpsOnCreate}
                onChange={(val) =>
                  onChange({ ...settings, scooterRequireGpsOnCreate: val })
                }
                title="Position GPS obligatoire (signalement scooter)"
                badge={requireGpsOnCreate ? 'Requis' : undefined}
                badgeTone="emerald"
                description="Exige des coordonnées GPS valides dès la création du signalement pour qu'il devienne directement non traité."
              />

              <ToggleOption
                checked={settings.requireAfterPhoto}
                onChange={(val) =>
                  onChange({ ...settings, requireAfterPhoto: val })
                }
                title="Photo APRÈS obligatoire à la clôture"
                badge={settings.requireAfterPhoto ? 'Requis' : undefined}
                badgeTone="emerald"
                description="Pour traiter un signalement, l'inspecteur ajoute simplement la photo APRÈS intervention."
              />

              <ToggleOption
                checked={settings.requireGpsOnTreatment}
                onChange={(val) =>
                  onChange({ ...settings, requireGpsOnTreatment: val })
                }
                title="Position GPS exigée pour clôturer"
                badge={settings.requireGpsOnTreatment ? 'Strict' : undefined}
                badgeTone="amber"
                description="Impose que le dossier dispose de coordonnées GPS vérifiées avant traitement."
              />

              {/* 2b. Role-based Captation Control */}
              <div className="pt-2 border-t border-line space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-ink">
                    <Radio className="h-3.5 w-3.5 text-amber" />
                    <span>Contrôle de la fonction « Capté » par rôle</span>
                  </div>
                  <span className="text-[11px] font-semibold text-muted">
                    {ALL_USER_ROLES.filter((r) => currentQualifyRoles[r]).length} / {ALL_USER_ROLES.length} actifs
                  </span>
                </div>
                <p className="text-[11px] text-muted">
                  Définit quels rôles peuvent transformer une interception réseaux sociaux en signalement non traité (photo AVANT + GPS).
                </p>
                {settings.interceptionModuleEnabled !== true && (
                  <p className="rounded-xl border border-amber/35 bg-amber/10 px-3 py-2 text-[11px] font-medium text-ink">
                    Le module Interception global est actuellement <strong>désactivé</strong> : ces autorisations sont suspendues pour les rôles non-admin jusqu&apos;à sa réactivation ci-dessus.
                  </p>
                )}
                <div className={`space-y-2 ${settings.interceptionModuleEnabled !== true ? 'opacity-60' : ''}`}>
                  {ALL_USER_ROLES.map((role) => {
                    const meta = QUALIFY_ROLE_LABELS[role];
                    const enabled = currentQualifyRoles[role];
                    return (
                      <ToggleOption
                        key={role}
                        checked={enabled}
                        onChange={(val) => toggleQualifyRole(role, val)}
                        title={meta.fr}
                        badge={
                          role === 'scooter' && !enabled
                            ? 'Retiré'
                            : enabled
                              ? 'Autorisé'
                              : undefined
                        }
                        badgeTone={
                          role === 'scooter' && !enabled
                            ? 'emerald'
                            : enabled
                              ? 'amber'
                              : undefined
                        }
                        description={meta.descFr}
                      />
                    );
                  })}
                </div>
              </div>

              {/* 2c. Bulk Migration of Legacy Interceptions */}
              <div className="pt-2 border-t border-line space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-ink">
                    <RefreshCw className="h-3.5 w-3.5 text-emerald" />
                    <span>Migration des anciens points captés</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadConvertPreview()}
                    disabled={convertLoading || convertBusy}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-[11px] font-semibold text-ink hover:bg-surface disabled:opacity-50 cursor-pointer"
                  >
                    {convertLoading ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    <span>Actualiser</span>
                  </button>
                </div>
                <p className="text-[11px] text-muted">
                  Convertit en <strong>signalements non traités</strong> les anciennes interceptions déjà dotées d&apos;une photo AVANT (les rendant visibles et clôturables par les scooters avec une simple photo APRÈS).
                </p>

                {convertPreview && (
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg border border-line bg-canvas-soft p-2">
                      <div className="font-mono-tabular text-sm font-extrabold text-ink">
                        {convertPreview.totalInterceptions}
                      </div>
                      <div className="text-[10px] font-medium text-muted">
                        Interceptions ouvertes
                      </div>
                    </div>
                    <div className="rounded-lg border border-emerald/30 bg-emerald/8 p-2">
                      <div className="font-mono-tabular text-sm font-extrabold text-emerald">
                        {convertPreview.withBeforePhotoAndGps}
                      </div>
                      <div className="text-[10px] font-medium text-emerald">
                        Photo AVANT + GPS
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber/30 bg-amber/8 p-2">
                      <div className="font-mono-tabular text-sm font-extrabold text-amber">
                        {convertPreview.withBeforePhotoOnly}
                      </div>
                      <div className="text-[10px] font-medium text-amber">
                        Photo AVANT seule
                      </div>
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2 rounded-lg border border-line bg-canvas-soft/60 px-3 py-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={convertRequireGps}
                    onChange={(e) => {
                      setConvertRequireGps(e.target.checked);
                      setConvertConfirm(false);
                    }}
                    className="h-4 w-4 accent-emerald"
                  />
                  <span className="font-semibold">
                    Exiger aussi la position GPS (recommandé)
                  </span>
                </label>

                {convertMessage && (
                  <div className="rounded-lg border border-emerald/30 bg-emerald/10 px-3 py-2 text-[11px] font-semibold text-emerald">
                    {convertMessage}
                  </div>
                )}

                {(() => {
                  const eligibleCount = convertPreview
                    ? convertRequireGps
                      ? convertPreview.withBeforePhotoAndGps
                      : convertPreview.withBeforePhotoOnly
                    : 0;
                  if (convertConfirm && eligibleCount > 0) {
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber/40 bg-amber/10 p-3 text-xs">
                        <span className="font-semibold text-ink">
                          Confirmer la conversion de <strong>{eligibleCount}</strong> point(s) en signalements ?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={convertBusy}
                            onClick={() => setConvertConfirm(false)}
                            className="min-h-9 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-canvas-soft cursor-pointer"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={convertBusy}
                            onClick={() => void handleBulkConvert()}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald px-3 text-xs font-bold text-white hover:brightness-110 disabled:opacity-50 cursor-pointer"
                          >
                            {convertBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                            <span>Confirmer</span>
                          </button>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <button
                      type="button"
                      disabled={convertBusy || convertLoading || eligibleCount === 0}
                      onClick={() => setConvertConfirm(true)}
                      className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-xs font-bold text-white shadow-xs hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {eligibleCount > 0
                          ? `Convertir ${eligibleCount} point(s) en signalements`
                          : 'Aucun ancien point prêt à convertir'}
                      </span>
                    </button>
                  );
                })()}
              </div>

              <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
                <label className="mb-1 block text-xs font-bold text-ink">
                  Taille maximale par photo (Mo) · 1 à 25
                </label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={settings.maxPhotoMb}
                  onChange={(e) =>
                    onChange({
                      ...settings,
                      maxPhotoMb: clampInt(
                        e.target.value,
                        1,
                        25,
                        settings.maxPhotoMb
                      ),
                    })
                  }
                  className="w-full min-h-11 sm:min-h-10 rounded-lg border border-line bg-surface px-3 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                />
              </div>
            </section>
          )}

          {/* 3. Telemetry & Fleet Alerts */}
          {showTelemetrySection && (
            <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Radio className="h-4 w-4 text-primary" />
                  <span>Télémétrie &amp; Seuils d&apos;alerte flotte</span>
                </div>
                {onPingFleet && settings.telemetryEnabled && (
                  <button
                    type="button"
                    disabled={pinging || busy}
                    onClick={() => void handleTriggerPing()}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-primary/30 bg-primary/10 px-2.5 text-[11px] font-bold text-primary hover:bg-primary/15 disabled:opacity-50 cursor-pointer"
                  >
                    <Activity className="h-3 w-3" />
                    <span>{pinging ? 'Sollicitation…' : 'Ping flotte'}</span>
                  </button>
                )}
              </div>

              <ToggleOption
                checked={settings.telemetryEnabled}
                onChange={(val) =>
                  onChange({ ...settings, telemetryEnabled: val })
                }
                title="Remontée télémétrie temps réel"
                badge={settings.telemetryEnabled ? 'Active' : 'En pause'}
                badgeTone={settings.telemetryEnabled ? 'emerald' : 'amber'}
                description="Active l'envoi continu batterie, vitesse et géolocalisation vers le poste Expert & Admin."
              />

              {!settings.telemetryEnabled && (
                <div className="rounded-xl border border-amber/35 bg-amber/10 px-3 py-2 text-[11px] font-medium text-amber">
                  Le suivi temps réel et les alertes batterie/vitesse sont
                  suspendus tant que la télémétrie est désactivée.
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Cadence (10–120 s)
                  </label>
                  <input
                    type="number"
                    min={10}
                    max={120}
                    value={settings.telemetryIntervalSec}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        telemetryIntervalSec: clampInt(
                          e.target.value,
                          10,
                          120,
                          settings.telemetryIntervalSec
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>

                <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Batterie (5–50 %)
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={50}
                    value={settings.lowBatteryAlertPct}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        lowBatteryAlertPct: clampInt(
                          e.target.value,
                          5,
                          50,
                          settings.lowBatteryAlertPct
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>

                <div className="col-span-2 sm:col-span-1 rounded-xl border border-line bg-canvas-soft/60 p-3">
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Vitesse (20–120 km/h)
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={120}
                    value={settings.maxSpeedAlertKmh}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        maxSpeedAlertKmh: clampInt(
                          e.target.value,
                          20,
                          120,
                          settings.maxSpeedAlertKmh
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 4. SLA & Access Security */}
          {showSlaSection && (
            <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Clock className="h-4 w-4 text-amber" />
                  <span>Délais SLA &amp; Sécurité des sessions</span>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold ${
                    slaInvalid
                      ? 'border-ruby/35 bg-ruby/10 text-ruby'
                      : 'border-emerald/35 bg-emerald/10 text-emerald'
                  }`}
                >
                  {slaInvalid ? (
                    <>
                      <AlertTriangle className="h-3 w-3" />
                      <span>Incohérent</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-3 w-3" />
                      <span>Cohérent</span>
                    </>
                  )}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div
                  className={`rounded-xl border p-3 ${
                    slaInvalid
                      ? 'border-ruby/45 bg-ruby/5'
                      : 'border-line bg-canvas-soft/60'
                  }`}
                >
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Critique (j)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={settings.overdueDaysCritique}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        overdueDaysCritique: clampInt(
                          e.target.value,
                          1,
                          60,
                          settings.overdueDaysCritique
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    slaInvalid
                      ? 'border-ruby/45 bg-ruby/5'
                      : 'border-line bg-canvas-soft/60'
                  }`}
                >
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Haute (j)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={settings.overdueDaysHaute}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        overdueDaysHaute: clampInt(
                          e.target.value,
                          1,
                          60,
                          settings.overdueDaysHaute
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>

                <div
                  className={`col-span-2 sm:col-span-1 rounded-xl border p-3 ${
                    slaInvalid
                      ? 'border-ruby/45 bg-ruby/5'
                      : 'border-line bg-canvas-soft/60'
                  }`}
                >
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Normale (j)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={90}
                    value={settings.overdueDaysNormale}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        overdueDaysNormale: clampInt(
                          e.target.value,
                          1,
                          90,
                          settings.overdueDaysNormale
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    MDP min. (6–32)
                  </label>
                  <input
                    type="number"
                    min={6}
                    max={32}
                    value={settings.minPasswordLength}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        minPasswordLength: clampInt(
                          e.target.value,
                          6,
                          32,
                          settings.minPasswordLength
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>

                <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
                  <label className="mb-1 block text-[11px] font-semibold text-muted">
                    Session (1–24 h)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    value={settings.sessionHours}
                    onChange={(e) =>
                      onChange({
                        ...settings,
                        sessionHours: clampInt(
                          e.target.value,
                          1,
                          24,
                          settings.sessionHours
                        ),
                      })
                    }
                    className="w-full min-h-11 sm:min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-base sm:text-xs font-bold text-ink"
                  />
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* 5. Profile Export/Import & Recent Changes History */}
      {showToolsSection && (
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <Download className="h-4 w-4 text-primary" />
              <span>Profil de configuration (JSON)</span>
            </h4>
            <p className="text-xs text-muted">
              Sauvegardez ce profil d’options ou importez un fichier pour
              pré-remplir le brouillon (vérifiable avant enregistrement).
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={handleExportProfile}
                className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-4 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Exporter les options</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex w-full sm:w-auto min-h-11 sm:min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-4 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Importer un JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportProfile(e)}
                className="hidden"
              />
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-4 sm:p-5 space-y-3">
            <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
              <History className="h-4 w-4 text-emerald" />
              <span>Dernières modifications enregistrées</span>
            </h4>
            {recentSettingsLogs.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line p-3 text-xs text-muted">
                Aucune modification récente dans le journal d’audit.
              </p>
            ) : (
              <div className="space-y-2">
                {recentSettingsLogs.map((log) => {
                  const rawKeys = Array.isArray(log.details?.changedKeys)
                    ? (log.details.changedKeys as string[])
                    : [];
                  const labels = rawKeys
                    .slice(0, 4)
                    .map((k) =>
                      k in OPTION_LABELS ? OPTION_LABELS[k as CoreOptionKey] : k
                    );
                  return (
                    <div
                      key={log.id}
                      className="rounded-xl border border-line bg-canvas-soft/60 px-3 py-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <span className="font-bold text-ink">
                          {log.fullName || log.username || 'Administrateur'}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-muted">
                          {log.createdAt}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {rawKeys.length > 0
                          ? `${rawKeys.length} modifié(s) : ${labels.join(', ')}${rawKeys.length > 4 ? '…' : ''}`
                          : 'Mise à jour des paramètres'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Sticky Save & Live Diff Bar */}
      <div
        className={`sticky bottom-2 z-20 rounded-2xl border p-3 sm:p-4 shadow-md backdrop-blur-sm transition ${
          isDirty
            ? 'border-amber/45 bg-surface/95'
            : 'border-line bg-surface/92'
        }`}
      >
        {isDirty && showDiff && (
          <div className="mb-3 max-h-44 overflow-y-auto rounded-xl border border-line bg-canvas-soft/70 p-2.5 text-xs space-y-1.5">
            {pendingDiffs.map((d) => (
              <div
                key={d.key}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 pb-1 last:border-b-0 last:pb-0"
              >
                <span className="font-semibold text-ink">{d.label}</span>
                <span className="font-mono-tabular text-[11px]">
                  <span className="text-muted line-through">{d.from}</span>
                  <span className="mx-1.5 text-muted">→</span>
                  <span className="font-bold text-emerald">{d.to}</span>
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {isDirty ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber/40 bg-amber/10 px-2.5 py-1 font-bold text-amber">
                  <span>{pendingDiffs.length} modification(s) en attente</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowDiff((v) => !v)}
                  className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-line bg-canvas-soft px-2.5 text-[11px] font-semibold text-ink hover:bg-surface cursor-pointer"
                >
                  <span>{showDiff ? 'Masquer détails' : 'Voir changements'}</span>
                  {showDiff ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-muted font-medium">
                <CheckCircle2 className="h-4 w-4 text-emerald" />
                <span>Toutes les options sont synchronisées avec la flotte.</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {isDirty && savedSettings && (
              <button
                type="button"
                disabled={busy}
                onClick={handleResetUnsaved}
                className="inline-flex flex-1 sm:flex-initial min-h-11 sm:min-h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-canvas-soft px-4 text-xs font-semibold text-ink hover:bg-surface disabled:opacity-50 cursor-pointer"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>Annuler</span>
              </button>
            )}
            <button
              type="submit"
              disabled={busy || slaInvalid}
              className="inline-flex flex-1 sm:flex-initial min-h-11 sm:min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald px-5 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              <span>
                {busy
                  ? 'Diffusion…'
                  : isDirty
                    ? 'Enregistrer & diffuser'
                    : 'Enregistrer toutes les options'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </form>
  );
};
