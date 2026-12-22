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
    <div className="w-full min-w-0 max-w-full space-y-4">
      {/* Quick Help Banners */}
      <div className={`grid w-full min-w-0 gap-3 ${onOpenGuide ? 'lg:grid-cols-2' : ''}`}>
        {/* Quick Visual Guide Banner */}
        {onOpenGuide && (
          <button
            type="button"
            onClick={onOpenGuide}
            className="ui-card flex min-h-14 w-full min-w-0 max-w-full items-center justify-between gap-2.5 overflow-hidden border-primary/25 bg-primary/8 px-3.5 py-3 text-start transition-[colors,transform] duration-150 hover:bg-primary/12 active:scale-[0.99] motion-reduce:transition-none sm:px-4 cursor-pointer"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-2xl bg-primary text-white">
                <BookOpen className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="break-words text-sm font-extrabold leading-snug text-ink sm:truncate">
                  {t('scooterGuideTitle')}
                </div>
                <div className="break-words text-xs leading-snug text-muted sm:truncate">
                  {isAr
                    ? 'شرح مصوّر في 3 خطوات لاستعمال التطبيق'
                    : 'Voir les 3 étapes simples : Photo, GPS, Envoyer'}
                </div>
              </div>
            </div>
            <span className="shrink-0 whitespace-nowrap text-xs font-extrabold text-primary">
              {isAr ? 'فتح ←' : 'Ouvrir →'}
            </span>
          </button>
        )}

        {/* Canva Presentation Link */}
        <a
          href="https://canva.link/32j4nrdlrbmjo9u"
          target="_blank"
          rel="noopener noreferrer"
          className="ui-card flex min-h-14 w-full min-w-0 max-w-full items-center justify-between gap-2.5 overflow-hidden border-emerald/25 bg-emerald/8 px-3.5 py-3 text-start transition-[colors,transform] duration-150 hover:bg-emerald/12 active:scale-[0.99] motion-reduce:transition-none sm:px-4"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <span className="inline-flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald text-white">
              <Presentation className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="break-words text-sm font-extrabold leading-snug text-ink sm:truncate">
                {isAr
                  ? 'العرض التقديمي لشرح استعمال التطبيق'
                  : 'Présentation : comment utiliser l’application'}
              </div>
              <div className="break-words text-xs leading-snug text-muted sm:truncate">
                {isAr
                  ? 'فتح الدليل التفاعلي خطوة بخطوة (Canva)'
                  : 'Consulter le support de formation complet (Canva)'}
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center gap-1 text-xs font-extrabold text-emerald">
            <span>{isAr ? 'عرض' : 'Voir'}</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </span>
        </a>
      </div>

      {/* Identity & Personal Activity */}
      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-2">
        {/* Identity & Assigned Perimeter */}
        <section className="ui-card flex min-w-0 max-w-full flex-col justify-between overflow-hidden p-4 sm:p-5">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <ScooterLogo size="lg" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-emerald">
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

          <div className="mt-4 min-w-0 border-t border-line pt-3.5">
            <div className="mb-1.5 flex min-w-0 items-center gap-1.5 text-xs font-bold text-ink">
              <MapPin className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.75} />
              <span className="break-words">{isAr ? 'منطقة العمل المخصّصة لك' : 'Vos communes d’intervention'}</span>
            </div>
            <p className="break-words text-xs text-muted">
              {scope?.all
                ? 'Toutes les circonscriptions (14 CA · 57 communes)'
                : `${circLabels.join(' · ') || 'Aucune CA'} — ${
                    scope?.communes.length || 0
                  } commune(s)`}
            </p>
            {!scope?.all && (scope?.communes.length ?? 0) > 0 && (
              <p className="mt-1.5 break-words text-xs font-medium leading-relaxed text-ink">
                {scope?.communes.join(' · ')}
              </p>
            )}
          </div>
        </section>

        {/* Personal Performance Snapshot */}
        <section className="ui-card flex min-w-0 max-w-full flex-col justify-between overflow-hidden p-4 sm:p-5">
          <h3 className="mb-3 text-sm font-bold text-ink">
            {isAr ? 'حصيلة عملي الميداني' : 'Mon activité terrain'}
          </h3>
          {(() => {
            const showChefCounters =
              Boolean(settings?.validationRequired) ||
              personalStats.pending > 0 ||
              personalStats.rejected > 0;
            return (
              <div
                className={`grid gap-2.5 ${
                  showChefCounters
                    ? 'grid-cols-2 sm:grid-cols-4 lg:grid-cols-2'
                    : 'grid-cols-2'
                }`}
              >
                <div className="rounded-xl border border-line bg-canvas-soft p-3">
                  <div className="font-mono-tabular text-2xl font-extrabold text-ink">
                    {personalStats.treated}
                  </div>
                  <div className="text-xs font-semibold text-muted">
                    {isAr ? 'تم إنهاؤها' : 'Terminées'}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-canvas-soft p-3">
                  <div className="font-mono-tabular text-2xl font-extrabold text-emerald">
                    {personalStats.validated}
                  </div>
                  <div className="text-xs font-semibold text-muted">
                    {isAr ? 'معتمدة' : 'Validées'}
                  </div>
                </div>
                {showChefCounters && (
                  <>
                    <div className="rounded-xl border border-line bg-canvas-soft p-3">
                      <div className="font-mono-tabular text-2xl font-extrabold text-amber">
                        {personalStats.pending}
                      </div>
                      <div className="text-xs font-semibold text-muted">
                        {isAr ? 'قيد المراجعة' : 'En attente'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-line bg-canvas-soft p-3">
                      <div className="font-mono-tabular text-2xl font-extrabold text-ruby">
                        {personalStats.rejected}
                      </div>
                      <div className="text-xs font-semibold text-muted">
                        {isAr ? 'تحتاج إعادة' : 'À refaire'}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })()}
        </section>
      </div>

      {/* Display & Language Preferences (XL Sun Mode + Theme + Language) */}
      <section className="ui-card w-full min-w-0 max-w-full divide-y divide-line overflow-hidden">
        {onToggleXlMode && (
          <button
            type="button"
            role="switch"
            aria-checked={xlMode}
            onClick={onToggleXlMode}
            className="flex min-h-16 w-full min-w-0 items-center justify-between gap-2.5 px-3.5 py-3 text-start transition-colors duration-150 hover:bg-canvas-soft motion-reduce:transition-none sm:px-4 cursor-pointer"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors duration-150 motion-reduce:transition-none ${
                  xlMode
                    ? 'bg-amber text-white'
                    : 'bg-amber/15 text-amber'
                }`}
              >
                <Eye className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="break-words text-sm font-extrabold leading-snug text-ink">
                  {t('scooterXlMode')}
                </div>
                <div className="break-words text-xs leading-snug text-muted">{t('scooterXlDesc')}</div>
              </div>
            </div>
            <span className="flex shrink-0 items-center gap-2">
              <span className={`text-xs font-bold whitespace-nowrap ${xlMode ? 'text-emerald' : 'text-muted'}`}>
                {xlMode ? (isAr ? 'مفعّل' : 'Activé') : isAr ? 'عادي' : 'Normal'}
              </span>
              <span
                aria-hidden="true"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 motion-reduce:transition-none ${
                  xlMode ? 'bg-emerald' : 'bg-line'
                }`}
              >
                <span
                  className={`inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition-transform duration-150 motion-reduce:transition-none ${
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
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleDarkMode}
          className="flex min-h-14 w-full min-w-0 items-center justify-between gap-2.5 px-3.5 py-3 text-start hover:bg-canvas-soft sm:px-4 cursor-pointer"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {darkMode ? (
              <Sun className="h-5 w-5 shrink-0 text-amber" />
            ) : (
              <Moon className="h-5 w-5 shrink-0 text-primary" />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-ink">
                {darkMode
                  ? isAr
                    ? 'الوضع الفاتح (للنهار)'
                    : 'Mode jour / clair'
                  : isAr
                    ? 'الوضع الداكن (للمساء)'
                    : 'Mode nuit / sombre'}
              </div>
              <div className="truncate text-xs text-muted">
                {t(darkMode ? 'themeLight' : 'themeDark')}
              </div>
            </div>
          </div>
          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-primary">
            {darkMode ? (isAr ? 'داكن' : 'Sombre') : isAr ? 'فاتح' : 'Clair'}
          </span>
        </button>

        <button
          type="button"
          onClick={toggleLang}
          className="flex min-h-14 w-full min-w-0 items-center justify-between gap-2.5 px-3.5 py-3 text-start hover:bg-canvas-soft sm:px-4 cursor-pointer"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <Globe className="h-5 w-5 shrink-0 text-emerald" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-ink">
                Langue / اللغة
              </div>
              <div className="truncate text-xs text-muted">
                {lang === 'fr' ? 'Français (LTR)' : 'العربية (RTL)'}
              </div>
            </div>
          </div>
          <span className="shrink-0 whitespace-nowrap text-xs font-bold text-primary">
            {lang === 'fr' ? 'العربية' : 'FR'}
          </span>
        </button>

        {canExitPreview && onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            className="flex min-h-14 w-full min-w-0 items-center justify-between gap-2.5 px-3.5 py-3 text-start hover:bg-canvas-soft sm:px-4 cursor-pointer"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-ink">
                  {t('backToAdmin')}
                </div>
                <div className="truncate text-xs text-muted">
                  Revenir à l&apos;interface de supervision
                </div>
              </div>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={() => void logout()}
          className="flex min-h-14 w-full min-w-0 items-center justify-between gap-2.5 px-3.5 py-3 text-start text-ruby hover:bg-ruby/5 sm:px-4 cursor-pointer"
        >
          <div className="flex min-w-0 items-center gap-3">
            <LogOut className="h-5 w-5 shrink-0" />
            <span className="truncate text-sm font-bold">{t('logout')}</span>
          </div>
        </button>
      </section>

      {/* Offline Queue & GPS Readiness */}
      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-2">
        {/* Offline Queue & Network Sync */}
        <section className="ui-card min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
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
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-ink">
                  {t('offlineQueueTitle')}
                </h3>
                <p className="text-xs text-muted">
                  {online ? t('online') : t('offline')} ·{' '}
                  <span className="font-mono-tabular font-bold text-ink">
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
              className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-white transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-45 motion-reduce:transition-none cursor-pointer"
            >
              <RefreshCw
                className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`}
              />
              <span>{t('syncNow')}</span>
            </button>
          </div>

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
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-line bg-canvas-soft p-3 text-xs">
              <div className="min-w-0">
                <div className="font-bold text-ink">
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
                  <div className="font-mono-tabular text-[11px] text-muted">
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
                className="inline-flex min-h-11 shrink-0 whitespace-nowrap items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-white transition-[filter,transform] duration-150 hover:brightness-110 active:scale-[0.98] disabled:opacity-60 motion-reduce:transition-none cursor-pointer"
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

          <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
            {[
              {
                label: isAr ? 'إرسال تبليغ جديد' : 'Créer un signalement',
                enabled: settings?.scooterCanCreateAnomaly ?? true,
              },
              {
                label: isAr ? 'التقاط صور الميدان' : 'Prendre photos sur place',
                enabled: settings?.scooterCanQualifyInterception ?? true,
              },
              {
                label: isAr ? 'تعديل العنوان يدوياً' : 'Modifier l’adresse',
                enabled: settings?.scooterCanEditLocation ?? true,
              },
              {
                label: isAr ? 'صورة "بعد" إجبارية' : 'Photo APRÈS obligatoire',
                enabled: settings?.requireAfterPhoto ?? true,
              },
            ].map((rule) => (
              <div
                key={rule.label}
                className="flex items-center justify-between gap-2 rounded-xl border border-line bg-canvas-soft px-3 py-2.5"
              >
                <span className="truncate font-medium text-ink">{rule.label}</span>
                <span
                  className={`shrink-0 font-bold whitespace-nowrap ${
                    rule.enabled ? 'text-emerald' : 'text-muted'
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
                    className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 text-xs font-extrabold cursor-pointer ${
                      canInstall
                        ? 'border border-line bg-canvas-soft text-ink hover:bg-surface'
                        : 'flex-1 bg-primary text-white shadow-sm hover:brightness-110'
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

