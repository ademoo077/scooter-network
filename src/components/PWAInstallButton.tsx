import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useI18n } from '../i18n';

interface PWAInstallGuideModalProps {
  open: boolean;
  onClose: () => void;
  isIOS: boolean;
  isIOSSafari: boolean;
  isInIframe: boolean;
  canInstall: boolean;
  onNativeInstall: () => Promise<boolean>;
}

export const PWAInstallGuideModal: React.FC<PWAInstallGuideModalProps> = ({
  open,
  onClose,
  isIOS,
  isIOSSafari,
  isInIframe,
  canInstall,
  onNativeInstall,
}) => {
  const { lang, t } = useI18n();
  const isAr = lang === 'ar';
  const [platformTab, setPlatformTab] = useState<'ios' | 'android'>(
    isIOS ? 'ios' : 'android'
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-ink/55 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl border border-line bg-surface p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-4 sm:rounded-2xl">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-line sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald/15 text-emerald">
              <Smartphone className="h-5 w-5" />
            </span>
            <div>
              <h3 className="font-display text-base font-extrabold text-ink">
                {isAr
                  ? 'تثبيت التطبيق على الهاتف'
                  : "Installer l'application mobile"}
              </h3>
              <p className="text-xs text-muted">
                {isAr
                  ? 'يعمل بملء الشاشة مثل تطبيق أندرويد وآيفون'
                  : 'Accès direct en plein écran sur Android et iPhone'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Platform Switcher */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-line bg-canvas-soft p-1">
          <button
            type="button"
            onClick={() => setPlatformTab('android')}
            className={`min-h-10 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              platformTab === 'android'
                ? 'bg-emerald text-white shadow-2xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            Android (Chrome / Edge)
          </button>
          <button
            type="button"
            onClick={() => setPlatformTab('ios')}
            className={`min-h-10 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              platformTab === 'ios'
                ? 'bg-primary text-white shadow-2xs'
                : 'text-muted hover:text-ink'
            }`}
          >
            iPhone / iPad (iOS)
          </button>
        </div>

        {isInIframe && (
          <div className="mt-3 rounded-xl border border-amber/35 bg-amber/10 px-3 py-2.5 text-xs text-ink">
            {isAr
              ? 'ملاحظة: للتثبيت المباشر، افتح الرابط مباشرة في متصفح الهاتف (Chrome أو Safari) خارج إطار المعاينة.'
              : 'Astuce : si l’installation directe n’apparaît pas dans cet aperçu intégré, ouvrez d’abord le lien directement dans Chrome (Android) ou Safari (iPhone).'}
          </div>
        )}

        {platformTab === 'android' ? (
          <div className="mt-4 space-y-3">
            {canInstall && (
              <button
                type="button"
                onClick={async () => {
                  const ok = await onNativeInstall();
                  if (ok) onClose();
                }}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald px-4 text-sm font-extrabold text-white shadow-sm hover:brightness-110 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>
                  {isAr ? 'تثبيت الآن (ضغطة واحدة)' : 'Installer maintenant (1 clic)'}
                </span>
              </button>
            )}

            <ol className="space-y-2.5 text-xs text-ink">
              <li className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas-soft p-3">
                <span className="font-mono-tabular inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald/15 text-xs font-extrabold text-emerald">
                  1
                </span>
                <div className="leading-relaxed">
                  {isAr ? (
                    <>
                      افتح التطبيق في <strong>Google Chrome</strong> واضغط على قائمة{' '}
                      <MoreVertical className="inline h-3.5 w-3.5" /> أعلى الشاشة.
                    </>
                  ) : (
                    <>
                      Ouvrez l&apos;application dans <strong>Chrome</strong> puis touchez le
                      menu <MoreVertical className="inline h-3.5 w-3.5" /> en haut à droite.
                    </>
                  )}
                </div>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas-soft p-3">
                <span className="font-mono-tabular inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald/15 text-xs font-extrabold text-emerald">
                  2
                </span>
                <div className="leading-relaxed">
                  {isAr ? (
                    <>
                      اختر <strong>« تثبيت التطبيق »</strong> أو{' '}
                      <strong>« إضافة إلى الشاشة الرئيسية »</strong>.
                    </>
                  ) : (
                    <>
                      Sélectionnez <strong>« Installer l&apos;application »</strong> ou{' '}
                      <strong>« Ajouter à l&apos;écran d&apos;accueil »</strong>.
                    </>
                  )}
                </div>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas-soft p-3">
                <span className="font-mono-tabular inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-emerald/15 text-xs font-extrabold text-emerald">
                  3
                </span>
                <div className="leading-relaxed">
                  {isAr ? (
                    <>
                      أكّد بالضغط على <strong>تثبيت</strong>. ستظهر أيقونة{' '}
                      <strong>Env Réseaux</strong> مع تطبيقات الهاتف.
                    </>
                  ) : (
                    <>
                      Confirmez <strong>Installer</strong>. L&apos;icône{' '}
                      <strong>Env Réseaux</strong> s&apos;ajoute à votre écran Android.
                    </>
                  )}
                </div>
              </li>
            </ol>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {!isIOSSafari && (
              <div className="rounded-xl border border-primary/25 bg-primary/10 px-3 py-2 text-xs font-medium text-primary">
                {isAr
                  ? 'على آيفون وآيباد، يُفضّل استخدام متصفح Safari لإضافة التطبيق إلى الشاشة الرئيسية.'
                  : 'Sur iPhone / iPad, ouvrez cette page dans Safari pour l’installation complète.'}
              </div>
            )}

            <ol className="space-y-2.5 text-xs text-ink">
              <li className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas-soft p-3">
                <span className="font-mono-tabular inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-extrabold text-primary">
                  1
                </span>
                <div className="leading-relaxed">
                  {isAr ? (
                    <>
                      في متصفح <strong>Safari</strong>، اضغط على زر{' '}
                      <strong>المشاركة</strong> <Share className="inline h-3.5 w-3.5" /> في
                      أسفل الشاشة.
                    </>
                  ) : (
                    <>
                      Dans <strong>Safari</strong>, touchez le bouton{' '}
                      <strong>Partager</strong> <Share className="inline h-3.5 w-3.5" /> en
                      bas (ou en haut sur iPad).
                    </>
                  )}
                </div>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas-soft p-3">
                <span className="font-mono-tabular inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-extrabold text-primary">
                  2
                </span>
                <div className="leading-relaxed">
                  {isAr ? (
                    <>
                      مرّر للأسفل واختر{' '}
                      <strong>« إضافة إلى الشاشة الرئيسية »</strong>{' '}
                      <PlusSquare className="inline h-3.5 w-3.5" />.
                    </>
                  ) : (
                    <>
                      Faites défiler et touchez{' '}
                      <strong>« Sur l&apos;écran d&apos;accueil »</strong>{' '}
                      <PlusSquare className="inline h-3.5 w-3.5" />.
                    </>
                  )}
                </div>
              </li>
              <li className="flex items-start gap-2.5 rounded-xl border border-line bg-canvas-soft p-3">
                <span className="font-mono-tabular inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-xs font-extrabold text-primary">
                  3
                </span>
                <div className="leading-relaxed">
                  {isAr ? (
                    <>
                      اضغط على <strong>إضافة</strong> أعلى اليمين. سيفتح التطبيق بملء
                      الشاشة مثل أي تطبيق عادي.
                    </>
                  ) : (
                    <>
                      Touchez <strong>Ajouter</strong> en haut à droite. L&apos;app se
                      lancera ensuite en plein écran sans barre Safari.
                    </>
                  )}
                </div>
              </li>
            </ol>
          </div>
        )}

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {isAr ? 'يدعم العمل بدون إنترنت' : 'Mode terrain hors ligne actif'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-10 rounded-xl border border-line px-3.5 text-xs font-bold text-ink hover:bg-canvas-soft cursor-pointer"
          >
            {isAr ? 'حسناً' : 'Compris'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC<{ compactOnMobile?: boolean; onDark?: boolean }> = ({
  compactOnMobile = false,
  onDark = false,
}) => {
  const {
    canInstall,
    isIOS,
    isIOSSafari,
    isAndroid,
    isMobile,
    isInIframe,
    isInstalled,
    install,
  } = usePWAInstall();
  const { t } = useI18n();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || (!canInstall && !isIOS && !isAndroid && !isMobile)) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canInstall) {
            void install();
          } else {
            setShowGuide(true);
          }
        }}
        title={t('installApp')}
        aria-label={t('installApp')}
        className={`inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] border text-xs font-bold cursor-pointer ${
          onDark
            ? 'min-h-10 border-white/25 bg-white/12 text-white backdrop-blur-sm hover:bg-white/20'
            : 'min-h-11 border-emerald/35 bg-emerald/12 text-emerald hover:bg-emerald/18'
        } ${
          compactOnMobile ? 'min-w-11 px-2 sm:px-2.5' : 'px-3'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className={compactOnMobile ? 'hidden sm:inline' : ''}>
          {t('installApp')}
        </span>
      </button>

      <PWAInstallGuideModal
        open={showGuide}
        onClose={() => setShowGuide(false)}
        isIOS={isIOS}
        isIOSSafari={isIOSSafari}
        isInIframe={isInIframe}
        canInstall={canInstall}
        onNativeInstall={install}
      />
    </>
  );
};

export const OfflineIndicator: React.FC<{
  pendingCount: number;
  isSyncing: boolean;
  onSyncNow?: () => void;
  compact?: boolean;
  hideWhenOnline?: boolean;
}> = ({
  pendingCount,
  isSyncing,
  onSyncNow,
  compact = false,
  hideWhenOnline = false,
}) => {
  const online = useOnlineStatus();
  const { t } = useI18n();

  if (hideWhenOnline && online && pendingCount === 0) {
    return null;
  }

  return (
    <div className="flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 rounded-[var(--radius-control)] border px-2 py-1 text-[11px] font-semibold ${
          online
            ? 'border-emerald/25 bg-emerald/10 text-emerald'
            : 'border-amber/30 bg-amber/10 text-amber'
        }`}
      >
        {online ? (
          <Wifi className="h-3 w-3 shrink-0" />
        ) : (
          <WifiOff className="h-3 w-3 shrink-0" />
        )}
        {!compact && (
          <span className="hidden sm:inline">
            {online ? t('online') : t('offline')}
          </span>
        )}
      </span>

      {pendingCount > 0 && (
        <button
          type="button"
          onClick={onSyncNow}
          disabled={!online || isSyncing}
          className="inline-flex min-h-9 items-center gap-1 rounded-[var(--radius-control)] border border-primary/25 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/15 disabled:opacity-50 cursor-pointer"
          title={t('syncPending')}
        >
          <RefreshCw
            className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`}
          />
          <span className="tabular-nums">{pendingCount}</span>
          {!compact && (
            <span className="hidden md:inline">{t('syncNow')}</span>
          )}
        </button>
      )}
    </div>
  );
};
