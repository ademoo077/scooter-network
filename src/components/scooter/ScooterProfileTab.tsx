import React from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useAuth } from '../../context/AuthContext';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { useI18n } from '../../i18n';
import { useOfflineQueue } from '../../utils/offlineQueue';

interface ScooterProfileTabProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onSynced?: () => void;
  canExitPreview?: boolean;
  onExitPreview?: () => void;
}

export const ScooterProfileTab: React.FC<ScooterProfileTabProps> = ({
  darkMode,
  onToggleDarkMode,
  onSynced,
  canExitPreview = false,
  onExitPreview,
}) => {
  const { user, scope, logout } = useAuth();
  const { lang, toggleLang, t } = useI18n();
  const online = useOnlineStatus();
  const { canInstall, isIOS, isInstalled, install } = usePWAInstall();
  const { pendingOps, pendingCount, isSyncing, triggerSync } =
    useOfflineQueue(onSynced);

  const circLabels = (scope?.circonscriptions ?? []).map(
    (id) => CIRCONSCRIPTIONS.find((c) => c.id === id)?.label ?? id
  );

  return (
    <div className="space-y-4">
      {/* Identity & Assigned Perimeter */}
      <section className="ui-card p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-solid to-primary-solid-bright text-white shadow-sm">
              <ShieldCheck className="h-6 w-6" strokeWidth={1.75} />
            </div>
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

        {pendingOps.length > 0 && (
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-canvas-soft">
            {pendingOps.map((op) => (
              <li
                key={op.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-ink truncate">
                    {op.kind === 'create_anomaly'
                      ? `Signalement · ${op.payload.commune}`
                      : `Clôture / Statut · ${op.status}`}
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {op.kind === 'create_anomaly'
                      ? op.payload.location
                      : op.comment || op.anomalyId}
                  </div>
                </div>
                <span className="shrink-0 font-mono-tabular text-[11px] text-muted">
                  {new Date(op.createdAt).toLocaleTimeString('fr-FR', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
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
