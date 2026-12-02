import React, { useMemo } from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  CheckCircle2,
  Download,
  Gauge,
  Globe,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import type { LocalScooterDeviceTelemetry } from '../../hooks/useScooterTelemetryReporter';
import { useI18n } from '../../i18n';
import type { AnomalyRecord } from '../../types/anomaly';
import { useOfflineQueue } from '../../utils/offlineQueue';
import { ScooterLogo } from '../ScooterLogo';

interface ScooterProfileTabProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSynced?: () => void;
  canExitPreview?: boolean;
  onExitPreview?: () => void;
  anomalies?: AnomalyRecord[];
  deviceTelemetry?: LocalScooterDeviceTelemetry;
}

export const ScooterProfileTab: React.FC<ScooterProfileTabProps> = ({
  darkMode,
  onToggleDarkMode,
  onSynced,
  canExitPreview = false,
  onExitPreview,
  anomalies = [],
  deviceTelemetry,
}) => {
  const { user, scope, settings, logout } = useAuth();
  const { lang, toggleLang, t } = useI18n();
  const online = useOnlineStatus();
  const { canInstall, isIOS, isInstalled, install } = usePWAInstall();
  const { pendingOps, pendingCount, isSyncing, triggerSync, removeOfflineOp } =
    useOfflineQueue(onSynced);

  const circLabels = (scope?.circonscriptions ?? []).map(
    (id) => CIRCONSCRIPTIONS.find((c) => c.id === id)?.label ?? id
  );

  const personalStats = useMemo(() => {
    const mine = anomalies.filter(
      (a) => a.treatedBy === user?.id || a.createdBy === user?.id
    );
    const treated = mine.filter((a) => a.status === 'treated').length;
    const validated = mine.filter((a) => a.validationStatus === 'valide').length;
    const pending = mine.filter(
      (a) => a.status === 'treated' && a.validationStatus === 'en_attente'
    ).length;
    const rejected = mine.filter((a) => a.validationStatus === 'rejete').length;
    return { treated, validated, pending, rejected };
  }, [anomalies, user?.id]);

  const allowOffline = settings?.allowOfflineQueue ?? true;
  const lowBatThreshold = settings?.lowBatteryAlertPct ?? 20;

  return (
    <div className="space-y-4">
      {/* Identity & Assigned Perimeter */}
      <section className="ui-card p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <ScooterLogo size="lg" />
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald">
                {user?.role === 'admin'
                  ? t('roleAdmin')
                  : user?.role === 'chef_section'
                    ? t('roleChef')
                    : t('roleScooter')}
              </p>
              <h2 className="truncate font-display text-base font-extrabold text-ink">
                {user?.fullName}
              </h2>
              <p className="truncate text-xs text-muted">
                @{user?.username}
                {user?.sectionName ? ` · ${user.sectionName}` : ''}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 border-t border-line pt-3.5">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-ink">
            <MapPin className="h-4 w-4 text-primary" strokeWidth={1.75} />
            <span>Périmètre d&apos;intervention</span>
          </div>
          <p className="text-xs text-muted">
            {scope?.all
              ? 'Toutes les circonscriptions (14 CA · 57 communes)'
              : `${circLabels.join(' · ') || 'Aucune CA'} — ${
                  scope?.communes.length || 0
                } commune(s)`}
          </p>
          {!scope?.all && (scope?.communes.length ?? 0) > 0 && (
            <p className="mt-1.5 text-xs leading-relaxed text-ink">
              {scope?.communes.join(' · ')}
            </p>
          )}
        </div>
      </section>

      {/* Personal Performance Snapshot */}
      <section className="ui-card p-4 sm:p-5">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">
          Mon activité terrain
        </h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-line bg-canvas-soft p-3">
            <div className="font-mono-tabular text-xl font-extrabold text-ink">
              {personalStats.treated}
            </div>
            <div className="text-[11px] font-medium text-muted">Traitées</div>
          </div>
          <div className="rounded-xl border border-line bg-canvas-soft p-3">
            <div className="font-mono-tabular text-xl font-extrabold text-emerald">
              {personalStats.validated}
            </div>
            <div className="text-[11px] font-medium text-muted">Validées</div>
          </div>
          <div className="rounded-xl border border-line bg-canvas-soft p-3">
            <div className="font-mono-tabular text-xl font-extrabold text-amber">
              {personalStats.pending}
            </div>
            <div className="text-[11px] font-medium text-muted">En attente</div>
          </div>
          <div className="rounded-xl border border-line bg-canvas-soft p-3">
            <div className="font-mono-tabular text-xl font-extrabold text-ruby">
              {personalStats.rejected}
            </div>
            <div className="text-[11px] font-medium text-muted">Rejetées</div>
          </div>
        </div>
      </section>

      {/* Active Admin Policy & Device Diagnostics */}
      <section className="ui-card p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-primary" />
            <h3 className="text-sm font-bold text-ink">
              Options &amp; Règles Admin actives
            </h3>
          </div>
          {deviceTelemetry && (
            <div className="flex items-center gap-2 text-xs font-mono-tabular font-bold">
              {deviceTelemetry.batteryLevel !== null && (
                <span
                  className={`inline-flex items-center gap-1 ${
                    deviceTelemetry.batteryLevel <= lowBatThreshold &&
                    !deviceTelemetry.isCharging
                      ? 'text-ruby'
                      : 'text-emerald'
                  }`}
                >
                  {deviceTelemetry.isCharging ? (
                    <BatteryCharging className="h-4 w-4 text-primary" />
                  ) : deviceTelemetry.batteryLevel <= lowBatThreshold ? (
                    <BatteryLow className="h-4 w-4" />
                  ) : (
                    <BatteryFull className="h-4 w-4" />
                  )}
                  {deviceTelemetry.batteryLevel}%
                </span>
              )}
              {deviceTelemetry.currentSpeedKmh !== null && (
                <span className="inline-flex items-center gap-1 text-muted">
                  <Gauge className="h-3.5 w-3.5" />
                  {deviceTelemetry.currentSpeedKmh} km/h
                </span>
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
          {[
            {
              label: 'Création de signalements',
              enabled: settings?.scooterCanCreateAnomaly ?? true,
            },
            {
              label: 'Capture des interceptions',
              enabled: settings?.scooterCanQualifyInterception ?? true,
            },
            {
              label: 'Édition manuelle adresse/carte',
              enabled: settings?.scooterCanEditLocation ?? true,
            },
            {
              label: 'Photo APRÈS obligatoire',
              enabled: settings?.requireAfterPhoto ?? true,
            },
            {
              label: 'GPS requis au traitement',
              enabled: settings?.requireGpsOnTreatment ?? false,
            },
            {
              label: 'File hors ligne activée',
              enabled: allowOffline,
            },
          ].map((rule) => (
            <div
              key={rule.label}
              className="flex items-center justify-between rounded-xl border border-line bg-canvas-soft px-3 py-2"
            >
              <span className="text-ink font-medium">{rule.label}</span>
              <span
                className={`font-bold ${
                  rule.enabled ? 'text-emerald' : 'text-muted'
                }`}
              >
                {rule.enabled ? 'Oui' : 'Non'}
              </span>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-muted">
          Télémétrie :{' '}
          {settings?.telemetryEnabled ?? true
            ? `Active (ping toutes les ${settings?.telemetryIntervalSec ?? 25}s · alerte batterie ≤ ${lowBatThreshold}%)`
            : 'Désactivée par l’administration'}{' '}
          · Tri par défaut :{' '}
          {settings?.defaultScooterSort === 'nearest'
            ? 'Proximité GPS'
            : 'Priorité'}
        </p>

        {deviceTelemetry && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-canvas-soft p-3 text-xs">
            <div className="min-w-0">
              <div className="font-bold text-ink">
                Suivi GPS en direct :{' '}
                <span
                  className={
                    deviceTelemetry.lat !== null
                      ? 'text-emerald'
                      : deviceTelemetry.gpsStatus === 'denied'
                        ? 'text-ruby'
                        : 'text-amber'
                  }
                >
                  {deviceTelemetry.lat !== null
                    ? `Actif (${deviceTelemetry.lat.toFixed(5)}, ${deviceTelemetry.lng?.toFixed(5)})`
                    : deviceTelemetry.gpsStatus === 'denied'
                      ? 'Autorisation refusée'
                      : 'En attente de position'}
                </span>
              </div>
              {deviceTelemetry.accuracyMeters !== null && (
                <div className="text-[11px] text-muted">
                  Précision : ±{deviceTelemetry.accuracyMeters} m
                </div>
              )}
              {deviceTelemetry.gpsError && (
                <div className="mt-0.5 text-[11px] text-ruby">
                  {deviceTelemetry.gpsError}
                </div>
              )}
            </div>
            <button
              type="button"
              disabled={deviceTelemetry.gpsRequesting}
              onClick={() => void deviceTelemetry.requestGpsNow()}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-white hover:brightness-110 disabled:opacity-60 cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5" />
              <span>
                {deviceTelemetry.gpsRequesting
                  ? 'Localisation…'
                  : deviceTelemetry.lat !== null
                    ? 'Actualiser GPS'
                    : 'Activer GPS'}
              </span>
            </button>
          </div>
        )}
      </section>

      {/* Offline Queue & Network Sync */}
      <section className="ui-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                online
                  ? 'bg-emerald/10 text-emerald'
                  : 'bg-amber/10 text-amber'
              }`}
            >
              {online ? (
                <Wifi className="h-5 w-5" />
              ) : (
                <WifiOff className="h-5 w-5" />
              )}
            </span>
            <div>
              <h3 className="text-sm font-bold text-ink">
                {t('offlineQueueTitle')}
              </h3>
              <p className="text-xs text-muted">
                {online ? t('online') : t('offline')} ·{' '}
                <span className="font-mono-tabular font-semibold text-ink">
                  {pendingCount}
                </span>{' '}
                opération(s) en attente
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!online || isSyncing || pendingCount === 0}
            onClick={() => void triggerSync()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-white hover:brightness-110 disabled:opacity-45 cursor-pointer"
          >
            <RefreshCw
              className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
            />
            <span>{t('syncNow')}</span>
          </button>
        </div>

        {!allowOffline && (
          <p className="mt-2.5 rounded-xl border border-amber/30 bg-amber/10 px-3 py-2 text-[11px] font-medium text-amber">
            Le mode hors ligne est actuellement restreint par l&apos;administrateur
            pour les nouvelles saisies.
          </p>
        )}

        {pendingOps.length > 0 && (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-canvas-soft">
            {pendingOps.map((op) => (
              <li
                key={op.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-ink truncate">
                    {op.kind === 'create_anomaly'
                      ? `Signalement · ${op.payload.commune}`
                      : op.kind === 'qualify_interception'
                        ? `Capture interception · ${op.anomalyId}`
                        : `Traitement · ${op.status}`}
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {op.kind === 'create_anomaly'
                      ? op.payload.location
                      : op.kind === 'qualify_interception'
                        ? op.location ||
                          `${op.coordinates.lat.toFixed(4)}, ${op.coordinates.lng.toFixed(4)}`
                        : op.comment || op.anomalyId}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono-tabular text-[11px] text-muted">
                    {new Date(op.createdAt).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => void removeOfflineOp(op.id)}
                    title="Supprimer de la file locale"
                    aria-label="Supprimer de la file locale"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ruby hover:bg-ruby/10 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* PWA Mobile Installation */}
      <section className="ui-card p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Smartphone className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-ink">
              {t('pwaInstallTitle')}
            </h3>
            {isInstalled ? (
              <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{t('pwaInstalled')}</span>
              </p>
            ) : canInstall ? (
              <div className="mt-2 space-y-2">
                <p className="text-xs text-muted">
                  Installez l&apos;application sur votre téléphone pour un accès
                  direct en plein écran et le mode hors ligne terrain.
                </p>
                <button
                  type="button"
                  onClick={() => void install()}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-xs font-bold text-white shadow-sm hover:brightness-110 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>{t('installApp')}</span>
                </button>
              </div>
            ) : isIOS ? (
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Sur iPhone / iPad : ouvrez le menu <strong>Partager</strong> de
                Safari puis sélectionnez{' '}
                <strong>« Sur l&apos;écran d&apos;accueil »</strong>.
              </p>
            ) : (
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Utilisez le menu de votre navigateur mobile (« Ajouter à
                l&apos;écran d&apos;accueil ») pour installer l&apos;application
                sur le scooter.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Display & Language Preferences */}
      <section className="ui-card divide-y divide-line overflow-hidden">
        <button
          type="button"
          onClick={onToggleDarkMode}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-canvas-soft cursor-pointer"
        >
          <div className="flex items-center gap-3">
            {darkMode ? (
              <Sun className="h-5 w-5 text-amber" />
            ) : (
              <Moon className="h-5 w-5 text-primary" />
            )}
            <div>
              <div className="text-sm font-semibold text-ink">
                {darkMode ? 'Mode clair' : 'Mode sombre'}
              </div>
              <div className="text-xs text-muted">
                {t(darkMode ? 'themeLight' : 'themeDark')}
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-primary">
            {darkMode ? 'Sombre' : 'Clair'}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleLang}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-canvas-soft cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <Globe className="h-5 w-5 text-emerald" />
            <div>
              <div className="text-sm font-semibold text-ink">
                Langue / اللغة
              </div>
              <div className="text-xs text-muted">
                {lang === 'fr' ? 'Français (LTR)' : 'العربية (RTL)'}
              </div>
            </div>
          </div>
          <span className="text-xs font-bold text-primary">
            {lang === 'fr' ? 'العربية' : 'FR'}
          </span>
        </button>

        {canExitPreview && onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-start hover:bg-canvas-soft cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <div>
                <div className="text-sm font-semibold text-ink">
                  {t('backToAdmin')}
                </div>
                <div className="text-xs text-muted">
                  Revenir à l&apos;interface de supervision
                </div>
              </div>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => void logout()}
          className="flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-start text-ruby hover:bg-ruby/5 cursor-pointer"
        >
          <div className="flex items-center gap-3">
            <LogOut className="h-5 w-5" />
            <span className="text-sm font-bold">{t('logout')}</span>
          </div>
        </button>
      </section>
    </div>
  );
};
