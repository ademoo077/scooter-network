import React from 'react';
import {
  Clock,
  Radio,
  RotateCcw,
  Save,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { AppSettings } from '../types/anomaly';
import { AdminMobileApkPanel } from './MobileApkCard';

interface AdminOptionsPanelProps {
  settings: AppSettings;
  busy: boolean;
  onChange: (next: AppSettings) => void;
  onSave: (e: React.FormEvent) => Promise<void>;
}

const DEFAULT_PRESET: AppSettings = {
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

function ToggleOption({
  checked,
  onChange,
  title,
  description,
}: {
  checked: boolean;
  onChange: (val: boolean) => void;
  title: string;
  description: string;
}) {
  return (
    <label className="flex items-start justify-between gap-3 rounded-xl border border-line bg-canvas-soft/60 p-3 cursor-pointer hover:bg-canvas-soft">
      <div className="min-w-0">
        <div className="text-xs font-bold text-ink">{title}</div>
        <div className="mt-0.5 text-[11px] leading-relaxed text-muted">
          {description}
        </div>
      </div>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-emerald"
      />
    </label>
  );
}

export const AdminOptionsPanel: React.FC<AdminOptionsPanelProps> = ({
  settings,
  busy,
  onChange,
  onSave,
}) => {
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
  };

  return (
    <>
    <form onSubmit={(e) => void onSave(e)} className="space-y-5">
      {/* Header & Quick Presets */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-4">
        <div>
          <h3 className="text-sm font-bold text-ink">
            Centre de contrôle des options Scooter & Règles métier
          </h3>
          <p className="text-xs text-muted">
            Ces options pilotent en direct les droits de l&apos;application
            mobile scooter, les preuves requises et la télémétrie.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={applyStrictPreset}
            className="flex-1 sm:flex-initial min-h-9 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
          >
            Mode Contrôle Strict
          </button>
          <button
            type="button"
            onClick={applyFastFieldPreset}
            className="flex-1 sm:flex-initial min-h-9 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-ink hover:bg-surface cursor-pointer"
          >
            Mode Terrain Rapide
          </button>
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_PRESET })}
            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-line bg-canvas-soft px-3 text-xs font-semibold text-muted hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Défaut</span>
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* 1. Mobile Scooter Permissions */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Smartphone className="h-4 w-4 text-primary" />
            <span>Droits & Ergonomie Mobile Scooter</span>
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
              className="w-full min-h-10 rounded-lg border border-line bg-surface px-3 text-xs font-semibold text-ink"
            >
              <option value="priority">Priorité & Rejets d&apos;abord</option>
              <option value="nearest">Proximité GPS (plus proche d&apos;abord)</option>
            </select>
          </div>
        </section>

        {/* 2. Field Proof & Validation Rules */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <ShieldCheck className="h-4 w-4 text-emerald" />
            <span>Preuves terrain & Validation hiérarchique</span>
          </div>

          <ToggleOption
            checked={settings.validationRequired}
            onChange={(val) =>
              onChange({ ...settings, validationRequired: val })
            }
            title="Exiger la validation du Chef de Section"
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
            description="Impose que le dossier dispose de coordonnées GPS vérifiées avant traitement."
          />

          <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
            <label className="mb-1 block text-xs font-bold text-ink">
              Taille maximale par photo (Mo)
            </label>
            <input
              type="number"
              min={1}
              max={25}
              value={settings.maxPhotoMb}
              onChange={(e) =>
                onChange({ ...settings, maxPhotoMb: Number(e.target.value) })
              }
              className="w-full min-h-10 rounded-lg border border-line bg-surface px-3 font-mono-tabular text-xs font-bold text-ink"
            />
          </div>
        </section>

        {/* 3. Telemetry & Fleet Alerts */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Radio className="h-4 w-4 text-primary" />
            <span>Télémétrie & Seuils d&apos;alerte flotte</span>
          </div>

          <ToggleOption
            checked={settings.telemetryEnabled}
            onChange={(val) => onChange({ ...settings, telemetryEnabled: val })}
            title="Remontée télémétrie temps réel"
            description="Active l'envoi continu batterie, vitesse et géolocalisation vers le poste Expert & Admin."
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Cadence (sec)
              </label>
              <input
                type="number"
                min={10}
                max={120}
                value={settings.telemetryIntervalSec}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    telemetryIntervalSec: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>

            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Alerte batterie (%)
              </label>
              <input
                type="number"
                min={5}
                max={50}
                value={settings.lowBatteryAlertPct}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    lowBatteryAlertPct: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>

            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Alerte vitesse (km/h)
              </label>
              <input
                type="number"
                min={20}
                max={120}
                value={settings.maxSpeedAlertKmh}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    maxSpeedAlertKmh: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>
          </div>
        </section>

        {/* 4. SLA & Access Security */}
        <section className="rounded-2xl border border-line bg-surface p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-ink">
            <Clock className="h-4 w-4 text-amber" />
            <span>Délais SLA & Sécurité des sessions</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Délai Critique (j)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={settings.overdueDaysCritique}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    overdueDaysCritique: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>

            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Délai Haute (j)
              </label>
              <input
                type="number"
                min={1}
                max={60}
                value={settings.overdueDaysHaute}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    overdueDaysHaute: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>

            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Délai Normale (j)
              </label>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.overdueDaysNormale}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    overdueDaysNormale: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Longueur min. mot de passe
              </label>
              <input
                type="number"
                min={6}
                max={32}
                value={settings.minPasswordLength}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    minPasswordLength: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>

            <div className="rounded-xl border border-line bg-canvas-soft/60 p-3">
              <label className="mb-1 block text-[11px] font-semibold text-muted">
                Durée session mobile (h)
              </label>
              <input
                type="number"
                min={1}
                max={24}
                value={settings.sessionHours}
                onChange={(e) =>
                  onChange({
                    ...settings,
                    sessionHours: Number(e.target.value),
                  })
                }
                className="w-full min-h-9 rounded-lg border border-line bg-surface px-2.5 font-mono-tabular text-xs font-bold text-ink"
              />
            </div>
          </div>
        </section>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex w-full sm:w-auto min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald px-5 text-xs font-bold text-white shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
        >
          <Save className="h-4 w-4" />
          <span>Enregistrer toutes les options</span>
        </button>
      </div>
    </form>

      <AdminMobileApkPanel />
    </>
  );
};
