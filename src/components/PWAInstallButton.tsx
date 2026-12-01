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
        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
      >
        <Download className="h-3.5 w-3.5" />
        <span>{t('installApp')}</span>
      </button>

      {showIosTip && (
        <div className="absolute right-0 top-11 z-50 w-64 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700 shadow-lg">
          <div className="mb-1 flex items-center justify-between font-semibold text-slate-900">
            <span>Installation iOS</span>
            <button
              type="button"
              onClick={() => setShowIosTip(false)}
              className="rounded p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="leading-relaxed">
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
}> = ({ pendingCount, isSyncing, onSyncNow }) => {
  const online = useOnlineStatus();
  const { t } = useI18n();

  return (
    <div className="flex items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium ${
          online
            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
            : 'bg-amber-50 text-amber-800 border border-amber-300'
        }`}
      >
        {online ? (
          <Wifi className="h-3 w-3" />
        ) : (
          <WifiOff className="h-3 w-3" />
        )}
        <span className="hidden sm:inline">
          {online ? t('online') : t('offline')}
        </span>
      </span>

      {pendingCount > 0 && (
        <button
          type="button"
          onClick={onSyncNow}
          disabled={!online || isSyncing}
          className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
          title={t('syncPending')}
        >
          <RefreshCw
            className={`h-3 w-3 ${isSyncing ? 'animate-spin' : ''}`}
          />
          <span className="tabular-nums">{pendingCount}</span>
          <span className="hidden md:inline">{t('syncNow')}</span>
        </button>
      )}
    </div>
  );
};
