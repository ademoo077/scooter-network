import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  History,
  Radio,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Smartphone,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { AppSettings, AuditLogRecord } from '../types/anomaly';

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
  | 'scooterCanQualifyInterception'
  | 'scooterCanEditLocation'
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
  scooterCanQualifyInterception: true,
  scooterCanEditLocation: true,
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
  scooterCanQualifyInterception: 'Capture interceptions',
  scooterCanEditLocation: 'Édition adresse / carte',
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    onChange({
      ...settings,
      validationRequired: false,
      scooterCanCreateAnomaly: true,
      scooterCanQualifyInterception: true,
      scooterCanEditLocation: true,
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
    });
    onNotify?.(
      'Valeurs par défaut restaurées (les réglages de Contrôle App Mobile sont conservés). Pensez à enregistrer.'
    );
  };

  // Live diff against savedSettings
  const pendingDiffs = useMemo(() => {
    if (!savedSettings) return [];
    const diffs: { key: CoreOptionKey; label: string; from: string; to: string }[] = [];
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
    return diffs;
  }, [settings, savedSettings]);

  const isDirty = pendingDiffs.length > 0;

  // SLA coherence validation
  const slaInvalid =
    settings.overdueDaysCritique > settings.overdueDaysHaute ||
    settings.overdueDaysHaute > settings.overdueDaysNormale;

  // Proof count summary
  const proofCount =
    (settings.requireBeforePhoto ? 1 : 0) +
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
    if (slaInvalid) {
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
            {proofCount} / 3
          </div>
          <div className="mt-0.5 text-[11px] text-muted">
            {[
              settings.requireBeforePhoto ? 'Avant' : null,
              settings.requireAfterPhoto ? 'Après' : null,
              settings.requireGpsOnTreatment ? 'GPS' : null,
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
                checked={settings.scooterCanQualifyInterception}
                onChange={(val) =>
                  onChange({ ...settings, scooterCanQualifyInterception: val })
                }
                title="Capture d'interceptions réseaux sociaux"
                description="Autorise le passage d'une interception en signalement non traité (photo AVANT + GPS)."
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
                title="Photo AVANT exigée pour traiter"
                description="Bloque la clôture par le scooter si aucune photo AVANT n'est enregistrée."
              />

              <ToggleOption
                checked={settings.requireAfterPhoto}
                onChange={(val) =>
                  onChange({ ...settings, requireAfterPhoto: val })
                }
                title="Photo APRÈS obligatoire à la clôture"
                description="Exige une photo APRÈS intervention pour marquer un dossier comme traité."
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
