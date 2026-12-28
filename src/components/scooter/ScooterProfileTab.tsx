import React, { useMemo } from 'react';
import {
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BookOpen,
  CheckCircle2,
  Cookie,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Gauge,
  Globe,
  LogOut,
  MapPin,
  Moon,
  Presentation,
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
import { canRoleQualifyInterception } from '../../utils/qualifyPolicy';
import { PWAInstallGuideModal } from '../PWAInstallButton';
import { ScooterLogo } from '../ScooterLogo';

interface ScooterProfileTabProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  xlMode?: boolean;
  onToggleXlMode?: () => void;
  onOpenGuide?: () => void;
  onSynced?: () => void;
  canExitPreview?: boolean;
  onExitPreview?: () => void;
  anomalies?: AnomalyRecord[];
  deviceTelemetry?: LocalScooterDeviceTelemetry;
  onOpenLegal?: (kind: 'privacy' | 'terms') => void;
  onOpenCookieSettings?: () => void;
}

export const ScooterProfileTab: React.FC<ScooterProfileTabProps> = ({
  darkMode,
  onToggleDarkMode,
  xlMode = false,
  onToggleXlMode,
  onOpenGuide,
  onSynced,
  canExitPreview = false,
  onExitPreview,
  anomalies = [],
  deviceTelemetry,
  onOpenLegal,
  onOpenCookieSettings,
}) => {
  const { user, scope, settings, logout } = useAuth();
  const { lang, toggleLang, t } = useI18n();
  const isAr = lang === 'ar';
  const online = useOnlineStatus();
  const {
    canInstall,
    isIOS,
    isIOSSafari,
    isInIframe,
    isInstalled,
    install,
  } = usePWAInstall();
  const [installGuideOpen, setInstallGuideOpen] = React.useState(false);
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
    <div className="scooter-panel-in w-full min-w-0 max-w-full space-y-4">
      {/* Quick Help Banners */}
      <div className={`grid w-full min-w-0 gap-3 ${onOpenGuide ? 'lg:grid-cols-2' : ''}`}>
        {/* Quick Visual Guide Banner */}
        {onOpenGuide && (
          <button
            type="button"
            onClick={onOpenGuide}
            className="scooter-tile flex min-h-16 w-full min-w-0 max-w-full items-center justify-between gap-3 overflow-hidden px-4 py-3.5 text-start cursor-pointer"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <span className="scooter-well-blue inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                <BookOpen className="h-5 w-5" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="break-words font-display text-[15px] font-extrabold leading-snug text-ink sm:truncate">
                  {t('scooterGuideTitle')}
                </div>
                <div className="mt-0.5 break-words text-xs font-medium leading-snug text-muted sm:truncate">
                  {isAr
                    ? 'شرح مصوّر في 3 خطوات'
                    : 'Photo, GPS, Envoyer'}
                </div>
              </div>
            </div>
            <span className="shrink-0 whitespace-nowrap text-xs font-extrabold text-ink">
              {isAr ? 'فتح ←' : 'Ouvrir →'}
            </span>
          </button>
        )}

        {/* Canva Presentation Link */}
        <a
          href="https://canva.link/32j4nrdlrbmjo9u"
          target="_blank"
          rel="noopener noreferrer"
          className="scooter-tile flex min-h-16 w-full min-w-0 max-w-full items-center justify-between gap-3 overflow-hidden px-4 py-3.5 text-start"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <span className="scooter-well-mint inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
              <Presentation className="h-5 w-5" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="break-words font-display text-[15px] font-extrabold leading-snug text-ink sm:truncate">
                {isAr
                  ? 'دليل استعمال التطبيق'
                  : "Guide de l'application"}
              </div>
              <div className="mt-0.5 break-words text-xs font-medium leading-snug text-muted sm:truncate">
                {isAr
                  ? 'الدليل التفاعلي خطوة بخطوة (Canva)'
                  : 'Support de formation complet (Canva)'}
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-xs font-extrabold text-emerald">
            <span>{isAr ? 'عرض' : 'Voir'}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </span>
        </a>
      </div>

      {/* Identity & Personal Activity Card */}
      <section className="ui-card w-full min-w-0 max-w-full overflow-hidden p-4.5 sm:p-5 space-y-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <ScooterLogo size="lg" className="h-16 w-16 rounded-2xl ring-1 ring-line" />
          <div className="min-w-0 flex-1 space-y-1">
            <span className="scooter-well-mint inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-extrabold">
              {user?.role === 'admin'
                ? t('roleAdmin')
                : user?.role === 'chef_section'
                  ? t('roleChef')
                  : t('roleScooter')}
            </span>
            <h2 className="truncate font-display text-[20px] font-extrabold leading-tight tracking-tight text-ink">
              {user?.fullName}
            </h2>
            <p className="truncate text-xs font-medium text-muted">
              @{user?.username}
              {user?.sectionName ? ` · ${user.sectionName}` : ''}
            </p>
          </div>
        </div>

        <div className="border-t border-line pt-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex min-w-0 items-center gap-1.5 font-extrabold text-ink">
              <MapPin className="h-4 w-4 shrink-0 text-ink/75" strokeWidth={2} />
              <span>{isAr ? 'بلديات التدخل' : 'Communes d’intervention'}</span>
            </div>
            <span className="tabular-nums text-xs font-semibold text-muted">
              {scope?.all
                ? '14 CA · 57 com.'
                : `${scope?.communes.length || 0} commune(s)`}
            </span>
          </div>

          {!scope?.all && (scope?.communes.length ?? 0) > 0 && (
            <p className="break-words text-xs font-medium leading-relaxed text-muted">
              {circLabels.length > 0 ? `${circLabels.join(' · ')} — ` : ''}
              {scope?.communes.join(' · ')}
            </p>
          )}

          {(() => {
            const showChefCounters =
              Boolean(settings?.validationRequired) ||
              personalStats.pending > 0 ||
              personalStats.rejected > 0;
            return (
              <div
                className={`grid gap-2.5 ${
                  showChefCounters ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2'
                }`}
              >
                <div className="scooter-well-sand rounded-2xl border border-line/80 p-3.5">
                  <div className="font-display text-3xl font-extrabold leading-none tabular-nums text-ink">
                    {personalStats.treated}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-muted">
                    {isAr ? 'تم إنهاؤها' : 'Terminées'}
                  </div>
                </div>
                <div className="scooter-well-mint rounded-2xl border border-emerald/15 p-3.5">
                  <div className="font-display text-3xl font-extrabold leading-none tabular-nums">
                    {personalStats.validated}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold opacity-90">
                    {isAr ? 'معتمدة' : 'Validées'}
                  </div>
                </div>
                {showChefCounters && (
                  <>
                    <div className="scooter-well-amber rounded-2xl border border-amber/15 p-3.5">
                      <div className="font-display text-3xl font-extrabold leading-none tabular-nums">
                        {personalStats.pending}
                      </div>
                      <div className="mt-1.5 text-xs font-semibold opacity-90">
                        {isAr ? 'قيد المراجعة' : 'En attente'}
                      </div>
                    </div>
                    <div className="scooter-well-coral rounded-2xl border border-ruby/15 p-3.5">
                      <div className="font-display text-3xl font-extrabold leading-none tabular-nums">
                        {personalStats.rejected}
                      </div>
                      <div className="mt-1.5 text-xs font-semibold opacity-90">
                        {isAr ? 'تحتاج إعادة' : 'À refaire'}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      </section>

      {/* Display & Language Preferences (XL Sun Mode + Theme + Language) */}
      <section className="ui-card w-full min-w-0 max-w-full divide-y divide-line overflow-hidden">
        {onToggleXlMode && (
          <button
            type="button"
            role="switch"
            aria-checked={xlMode}
            onClick={onToggleXlMode}
            className="flex min-h-16 w-full min-w-0 items-center justify-between gap-3 px-4 py-3.5 text-start transition-colors duration-150 hover:bg-canvas-soft/60 motion-reduce:transition-none cursor-pointer"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <span className="scooter-well-amber inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                <Eye className="h-5 w-5" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="break-words text-sm font-extrabold leading-snug text-ink">
                  {t('scooterXlMode')}
                </div>
                <div className="mt-0.5 break-words text-xs font-medium leading-snug text-muted">
                  {t('scooterXlDesc')}
                </div>
              </div>
            </div>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-150 motion-reduce:transition-none ${
                xlMode ? 'bg-[#08203f] dark:bg-[#2563eb]' : 'bg-line'
              }`}
            >
              <span
                className={`scooter-switch-knob inline-block h-5.5 w-5.5 rounded-full shadow-xs transition-transform duration-150 motion-reduce:transition-none ${
                  xlMode
                    ? isAr
                      ? '-translate-x-5.5'
                      : 'translate-x-5.5'
                    : isAr
                      ? '-translate-x-1'
                      : 'translate-x-1'
                }`}
              />
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleDarkMode}
          className="flex min-h-15 w-full min-w-0 items-center justify-between gap-3 px-4 py-3 text-start transition-colors duration-150 hover:bg-canvas-soft/60 motion-reduce:transition-none cursor-pointer"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <span className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${darkMode ? 'scooter-well-blue' : 'scooter-well-amber'}`}>
              {darkMode ? (
                <Moon className="h-5 w-5" strokeWidth={2} />
              ) : (
                <Sun className="h-5 w-5" strokeWidth={2} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-extrabold text-ink">
                {darkMode
                  ? isAr
                    ? 'الوضع الداكن (مفعّل)'
                    : 'Mode nuit / sombre'
                  : isAr
                    ? 'الوضع الفاتح (مفعّل)'
                    : 'Mode jour / clair'}
              </div>
              <div className="truncate text-xs font-medium text-muted">
                {t(darkMode ? 'themeLight' : 'themeDark')}
              </div>
            </div>
          </div>
          <span className="shrink-0 whitespace-nowrap text-xs font-extrabold text-ink">
            {darkMode ? (isAr ? 'داكن' : 'Sombre') : isAr ? 'فاتح' : 'Clair'}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleLang}
          className="flex min-h-15 w-full min-w-0 items-center justify-between gap-3 px-4 py-3 text-start transition-colors duration-150 hover:bg-canvas-soft/60 motion-reduce:transition-none cursor-pointer"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <span className="scooter-well-mint inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
              <Globe className="h-5 w-5" strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-extrabold text-ink">
                Langue / اللغة
              </div>
              <div className="truncate text-xs font-medium text-muted">
                {lang === 'fr' ? 'Français (LTR)' : 'العربية (RTL)'}
              </div>
            </div>
          </div>
          <span className="shrink-0 whitespace-nowrap text-xs font-extrabold text-ink">
            {lang === 'fr' ? 'العربية' : 'FR'}
          </span>
        </button>

        {canExitPreview && onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            className="flex min-h-15 w-full min-w-0 items-center justify-between gap-3 px-4 py-3 text-start transition-colors duration-150 hover:bg-canvas-soft/60 motion-reduce:transition-none cursor-pointer"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <span className="scooter-well-blue inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
                <ShieldCheck className="h-5 w-5" strokeWidth={2} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-extrabold text-ink">
                  {t('backToAdmin')}
                </div>
                <div className="truncate text-xs font-medium text-muted">
                  Revenir à l&apos;interface de supervision
                </div>
              </div>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => void logout()}
          className="flex min-h-14 w-full min-w-0 items-center gap-3.5 px-4 py-3 text-start text-ruby transition-colors duration-150 hover:bg-ruby/6 motion-reduce:transition-none cursor-pointer"
        >
          <span className="scooter-well-coral inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <LogOut className="h-5 w-5" strokeWidth={2} />
          </span>
          <span className="truncate text-sm font-extrabold">{t('logout')}</span>
        </button>
      </section>

      {/* Offline Queue & GPS Readiness */}
      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-2">
        {/* Offline Queue & Network Sync */}
        <section className="ui-card min-w-0 max-w-full overflow-hidden p-4.5 sm:p-5 space-y-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className={`inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                online ? 'scooter-well-mint' : 'scooter-well-amber'
              }`}
            >
              {online ? (
                <Wifi className="h-5 w-5" strokeWidth={2} />
              ) : (
                <WifiOff className="h-5 w-5" strokeWidth={2} />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[15px] font-extrabold text-ink">
                {t('offlineQueueTitle')}
              </h3>
              <p className="text-xs font-medium text-muted">
                {online ? t('online') : t('offline')} ·{' '}
                <span className="tabular-nums font-bold text-ink">
                  {pendingCount}
                </span>{' '}
                {isAr ? 'في انتظار الإرسال' : 'en attente d’envoi'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!online || isSyncing || pendingCount === 0}
            onClick={() => void triggerSync()}
            className={`inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-sm font-extrabold transition-[colors,transform,opacity] duration-150 active:scale-[0.98] motion-reduce:transition-none cursor-pointer ${
              online && pendingCount > 0
                ? 'scooter-cta-navy'
                : 'scooter-well-sand text-ink/75 disabled:opacity-80 disabled:cursor-default'
            }`}
          >
            <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>{t('syncNow')}</span>
          </button>

          {!allowOffline && (
            <p className="mt-2.5 rounded-xl border border-amber/30 bg-amber/10 px-3 py-2 text-xs font-medium text-amber">
              L’envoi sans connexion est désactivé par l’administration.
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
                    <div className="truncate font-semibold text-ink">
                      {op.kind === 'create_anomaly'
                        ? `Signalement · ${op.payload.commune}`
                        : op.kind === 'qualify_interception'
                          ? `Photo sur place · ${op.anomalyId}`
                          : op.kind === 'patch_anomaly'
                            ? `Mise à jour terrain · ${op.anomalyId}`
                            : `Clôture · ${op.status}`}
                    </div>
                    <div className="truncate text-[11px] text-muted">
                      {op.kind === 'create_anomaly'
                        ? op.payload.location
                        : op.kind === 'qualify_interception'
                          ? op.location || 'Position enregistrée'
                          : op.kind === 'patch_anomaly'
                            ? op.patch?.location || op.comment || 'Position / photos enregistrées'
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
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-line bg-surface text-ruby hover:bg-ruby/10 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* GPS & Active Phone Readiness */}
        <section className="ui-card min-w-0 max-w-full space-y-3 overflow-hidden p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 shrink-0 text-primary" />
              <h3 className="text-sm font-bold text-ink">
                {isAr ? 'حالة الهاتف و GPS' : 'État du téléphone & GPS'}
              </h3>
            </div>
            {deviceTelemetry && (
              <div className="flex items-center gap-2 font-mono-tabular text-xs font-bold">
                {deviceTelemetry.batteryLevel !== null && (
                  <span
                    className={`inline-flex items-center gap-1 whitespace-nowrap ${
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
                  <span className="inline-flex items-center gap-1 whitespace-nowrap text-muted">
                    <Gauge className="h-3.5 w-3.5" />
                    {deviceTelemetry.currentSpeedKmh} km/h
                  </span>
                )}
              </div>
            )}
          </div>

          {deviceTelemetry && (
            <div className="scooter-well-sand space-y-3 rounded-2xl border border-line/80 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold text-ink">
                  {isAr ? 'تحديد الموقع GPS : ' : 'Position GPS : '}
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
                      ? isAr
                        ? 'نشط وجاهز ✓'
                        : 'Prêt et actif ✓'
                      : deviceTelemetry.gpsStatus === 'denied'
                        ? isAr
                          ? 'مرفوض من الهاتف'
                          : 'Autorisation bloquée'
                        : isAr
                          ? 'غير مفعّل'
                          : 'En attente'}
                  </span>
                </div>
                {deviceTelemetry.accuracyMeters !== null && (
                  <span className="tabular-nums text-[11px] font-bold text-muted">
                    ±{deviceTelemetry.accuracyMeters} m
                  </span>
                )}
              </div>
              {deviceTelemetry.gpsError && (
                <div className="text-[11px] font-medium text-ruby">
                  {deviceTelemetry.gpsError}
                </div>
              )}
              <button
                type="button"
                disabled={deviceTelemetry.gpsRequesting}
                onClick={() => void deviceTelemetry.requestGpsNow()}
                className="scooter-cta-navy inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-sm font-extrabold disabled:opacity-60 cursor-pointer"
              >
                <MapPin className="h-4 w-4" />
                <span>
                  {deviceTelemetry.gpsRequesting
                    ? t('gpsLocating')
                    : deviceTelemetry.lat !== null
                      ? isAr
                        ? 'تحديث GPS'
                        : 'Actualiser GPS'
                      : isAr
                        ? 'تفعيل GPS'
                        : 'Activer GPS'}
                </span>
              </button>
            </div>
          )}

          <div className="space-y-2 text-xs">
            {[
              {
                label: isAr ? 'إرسال تبليغ جديد' : 'Créer un signalement',
                enabled: settings?.scooterCanCreateAnomaly ?? true,
              },
              {
                label: isAr ? 'صورة "قبل" إجبارية' : 'Photo AVANT obligatoire',
                enabled: settings?.requireBeforePhoto ?? true,
              },
              {
                label: isAr ? 'رابط الفيديو إجباري' : 'Lien de la vidéo obligatoire',
                enabled: settings?.scooterRequireVideoLink !== false,
              },
              {
                label: isAr ? 'موقع GPS إجباري عند التبليغ' : 'GPS obligatoire au signalement',
                enabled: settings?.scooterRequireGpsOnCreate !== false,
              },
              {
                label: isAr ? 'صورة "بعد" إجبارية' : 'Photo APRÈS obligatoire',
                enabled: settings?.requireAfterPhoto ?? true,
              },
              {
                label: isAr ? 'تعديل العنوان يدوياً' : 'Modifier l’adresse',
                enabled: settings?.scooterCanEditLocation ?? true,
              },
              ...(canRoleQualifyInterception(user?.role, settings)
                ? [
                    {
                      label: isAr
                        ? 'توثيق رصد الشبكات'
                        : 'Capter les interceptions réseaux',
                      enabled: true,
                    },
                  ]
                : []),
            ].map((rule) => (
              <div
                key={rule.label}
                className="scooter-well-sand flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5"
              >
                <span className="truncate font-semibold text-ink">{rule.label}</span>
                <span
                  className={`shrink-0 rounded-full px-3 py-0.5 text-[11px] font-extrabold whitespace-nowrap ${
                    rule.enabled
                      ? 'scooter-well-mint'
                      : 'bg-surface text-muted'
                  }`}
                >
                  {rule.enabled ? (isAr ? 'نعم' : 'Oui') : isAr ? 'لا' : 'Non'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* PWA Mobile Installation (Android & iPhone/iPad) */}
      <section className="ui-card w-full min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald/15 text-emerald">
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
            ) : (
              <div className="mt-2 space-y-2.5">
                <p className="text-xs leading-relaxed text-muted">
                  {isAr
                    ? 'ثبّت التطبيق على الشاشة الرئيسية للفتح السريع بملء الشاشة على أندرويد وآيفون.'
                    : "Ajoutez l'application à votre écran d'accueil pour l'ouvrir en plein écran sur Android et iPhone (iOS)."}
                </p>
                <div className="flex flex-wrap gap-2">
                  {canInstall && (
                    <button
                      type="button"
                      onClick={() => void install()}
                      className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-sm font-extrabold text-white shadow-sm hover:brightness-110 cursor-pointer"
                    >
                      <Download className="h-4 w-4" />
                      <span>{t('installApp')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setInstallGuideOpen(true)}
                    className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-xs font-extrabold cursor-pointer ${
                      canInstall
                        ? 'border border-line bg-canvas-soft text-ink hover:bg-surface'
                        : 'scooter-cta-navy flex-1 shadow-sm'
                    }`}
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {isIOS
                        ? isAr
                          ? 'دليل التثبيت على آيفون (iOS)'
                          : 'Installer sur iPhone / iPad'
                        : isAr
                          ? 'خطوات التثبيت (Android / iOS)'
                          : 'Guide installation Android / iOS'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {(onOpenLegal || onOpenCookieSettings) && (
        <section className="ui-card w-full min-w-0 max-w-full overflow-hidden px-3 py-1.5 text-xs text-muted sm:px-4">
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
            {onOpenLegal && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 px-1.5 font-semibold hover:text-primary cursor-pointer"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald" />
                  <span>{isAr ? 'سياسة الخصوصية' : 'Confidentialité'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 px-1.5 font-semibold hover:text-primary cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  <span>{isAr ? 'الشروط العامة' : 'Conditions générales'}</span>
                </button>
              </>
            )}
            {onOpenCookieSettings && (
              <button
                type="button"
                onClick={onOpenCookieSettings}
                className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 px-1.5 font-semibold hover:text-primary cursor-pointer"
              >
                <Cookie className="h-3.5 w-3.5 text-amber" />
                <span>
                  {isAr ? 'ملفات تعريف الارتباط' : 'Gérer les cookies'}
                </span>
              </button>
            )}
          </div>
        </section>
      )}

      <PWAInstallGuideModal
        open={installGuideOpen}
        onClose={() => setInstallGuideOpen(false)}
        isIOS={isIOS}
        isIOSSafari={isIOSSafari}
        isInIframe={isInIframe}
        canInstall={canInstall}
        onNativeInstall={install}
      />
    </div>
  );
};

