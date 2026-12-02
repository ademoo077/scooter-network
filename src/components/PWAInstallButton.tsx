import React, { useState } from 'react';
import { Download, Wifi, WifiOff, RefreshCw, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useI18n } from '../i18n';

export const PWAInstallButton: React.FC = () => {
  const { canInstall, isIOS, isInstalled, install } = usePWAInstall();
  const { t } = useI18n();
  const [showIosTip, setShowIosTip] = useState(false);

  if (isInstalled || (!canInstall && !isIOS)) return null;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          if (canInstall) {
            void install();
          } else if (isIOS) {
            setShowIosTip((s) => !s);
          }
        }}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-control)] border border-emerald/30 bg-emerald/10 px-2.5 py-1.5 text-xs font-semibold text-emerald hover:bg-emerald/15 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{t('installApp')}</span>
      </button>

      {showIosTip && (
        <div className="absolute end-0 top-12 z-50 w-64 rounded-2xl border border-line bg-surface p-3.5 text-xs text-ink shadow-3">
          <div className="mb-1 flex items-center justify-between font-bold text-ink">
            <span>Installation iOS</span>
            <button
              type="button"
              onClick={() => setShowIosTip(false)}
              aria-label={t('close')}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-canvas-soft hover:text-ink cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="leading-relaxed text-muted">
            Appuyez sur le bouton Partager de Safari puis sélectionnez « Sur
            l&apos;écran d&apos;accueil ».
          </p>
        </div>
      )}
    </div>
  );
};

export const OfflineIndicator: React.FC<{
  pendingCount: number;
  isSyncing: boolean;
  onSyncNow?: () => void;
  compact?: boolean;
}> = ({ pendingCount, isSyncing, onSyncNow, compact = false }) => {
  const online = useOnlineStatus();
  const { t } = useI18n();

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
