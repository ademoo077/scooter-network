import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  FileText,
  Globe,
  Languages,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Map as MapIcon,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import type {
  AnomalyRecord,
  CaPermissions,
  CirconscriptionId,
} from '../../types/anomaly';
import { api, ApiError } from '../../utils/api';
import { WilayaLogo } from '../WilayaLogo';
import { CaDashboardView } from './CaDashboardView';
import { CaIdentityBanner } from './CaIdentityBanner';
import { CaRegistryView } from './CaRegistryView';
import { CaSatelliteView } from './CaSatelliteView';
import { CaSocialPagesView } from './CaSocialPagesView';
import { CaSynthesisView } from './CaSynthesisView';
import { CaTreatmentModal } from './CaTreatmentModal';

export type CaTabId = 'overview' | 'registry' | 'map' | 'synthesis' | 'social';

const CA_DARK_PREF_KEY = 'wilaya_ca_dark_mode_v1';
const CA_LANG_PREF_KEY = 'wilaya_ca_lang_v1';

const FALLBACK_CA_PERMS: CaPermissions = {
  canTreat: false,
  canExport: false,
  canSynthesis: false,
  canSocialPages: false,
  canMap: false,
};

interface CaAppProps {
  /** Optional read-only override used by Admin preview in Phase 4 */
  previewCirconscriptionId?: CirconscriptionId;
  onExitPreview?: () => void;
}

export const CaApp: React.FC<CaAppProps> = ({
  previewCirconscriptionId,
  onExitPreview,
}) => {
  const { user, caPermissions, logout, refreshMe } = useAuth();

  // Dark mode by default (#07111f) on /ca as requested
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(CA_DARK_PREF_KEY);
      if (saved === '0') return false;
    } catch {
      // ignore storage errors
    }
    return true;
  });

  const [lang, setLang] = useState<'fr' | 'ar'>(() => {
    try {
      return window.localStorage.getItem(CA_LANG_PREF_KEY) === 'ar' ? 'ar' : 'fr';
    } catch {
      return 'fr';
    }
  });

  const [activeTab, setActiveTab] = useState<CaTabId>('overview');
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedRecord, setSelectedRecord] = useState<AnomalyRecord | null>(null);

  const effectiveCircId = (previewCirconscriptionId ??
    user?.circonscriptionId ??
    null) as CirconscriptionId | null;

  const isPreview = Boolean(previewCirconscriptionId && onExitPreview);
  const perms: CaPermissions = isPreview
    ? {
        canTreat: false,
        canExport: true,
        canSynthesis: true,
        canSocialPages: true,
        canMap: true,
      }
    : (caPermissions ?? FALLBACK_CA_PERMS);

  const caDef = useMemo(
    () => CIRCONSCRIPTIONS.find((c) => c.id === effectiveCircId) ?? null,
    [effectiveCircId]
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(CA_DARK_PREF_KEY, darkMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [darkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CA_LANG_PREF_KEY, lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const loadData = useCallback(
    async (silent = false) => {
      if (!effectiveCircId) {
        setAnomalies([]);
        setLoading(false);
        return;
      }
      if (silent) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const res = await api.listAnomalies();
        const scoped = res.anomalies.filter((a) => {
          if (a.circonscription !== effectiveCircId) return false;
          if (!isPreview) return true;
          const isSignalement = (a.reportNature ?? 'signalement') === 'signalement';
          const hasAvant =
            Boolean(a.photoBefore && a.photoBefore.trim().length > 0) ||
            Boolean(a.photosAvant && a.photosAvant.length > 0);
          const lat = a.coordinates?.lat;
          const lng = a.coordinates?.lng;
          const hasGps =
            typeof lat === 'number' &&
            Number.isFinite(lat) &&
            typeof lng === 'number' &&
            Number.isFinite(lng) &&
            !(lat === 0 && lng === 0);
          return isSignalement && hasAvant && hasGps;
        });
        setAnomalies(scoped);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          void refreshMe();
          return;
        }
        setErrorMsg(
          lang === 'ar'
            ? 'تعذّر تحميل التبليغات حالياً.'
            : 'Impossible de charger les signalements pour le moment.'
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [effectiveCircId, isPreview, lang, refreshMe]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  // Live refresh via WebSocket (server strictly filters CA visibility)
  useEffect(() => {
    if (!effectiveCircId || isPreview) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let refreshTimer: number | null = null;
    let closed = false;

    const scheduleRefresh = () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        void loadData(true);
      }, 650);
    };

    const connect = () => {
      if (closed) return;
      try {
        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        ws = new WebSocket(`${proto}//${window.location.host}/api/telemetry/ws`);
        ws.onclose = () => {
          if (closed) return;
          reconnectTimer = window.setTimeout(connect, 6000);
        };
        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(String(event.data)) as { type?: string };
            if (msg.type === 'anomaly:event' || msg.type === 'notification:new') {
              scheduleRefresh();
            }
          } catch {
            // ignore non-JSON frames
          }
        };
      } catch {
        // ignore WS constructor errors
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      ws?.close();
    };
  }, [effectiveCircId, isPreview, loadData]);

  const stats = useMemo(() => {
    const total = anomalies.length;
    const untreated = anomalies.filter((a) => a.status === 'untreated').length;
    const inProgress = anomalies.filter((a) => a.status === 'in_progress').length;
    const treated = anomalies.filter((a) => a.status === 'treated').length;
    const rate = total > 0 ? (treated / total) * 100 : 0;
    return { total, untreated, inProgress, treated, rate };
  }, [anomalies]);

  useEffect(() => {
    if (activeTab === 'map' && !perms.canMap) setActiveTab('overview');
    if (activeTab === 'synthesis' && !perms.canSynthesis) setActiveTab('overview');
    if (activeTab === 'social' && !perms.canSocialPages) setActiveTab('overview');
  }, [activeTab, perms.canMap, perms.canSynthesis, perms.canSocialPages]);

  const handleRecordTreated = (updated: AnomalyRecord) => {
    setAnomalies((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    setSelectedRecord(updated);
  };

  if (!effectiveCircId || !caDef) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07111f] px-6 text-slate-100">
        <div className="max-w-md border border-slate-700 bg-[#0f2036] p-8 text-center">
          <WilayaLogo size="md" className="mx-auto" />
          <h1 className="mt-4 text-lg font-bold">Périmètre non attribué</h1>
          <p className="mt-2 text-sm text-slate-300">
            Aucune Circonscription Administrative n&apos;est associée à ce compte.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-6 border border-slate-600 px-4 py-2 text-xs font-semibold hover:bg-slate-800"
          >
            Se déconnecter
          </button>
        </div>
      </div>
    );
  }

  const canvasCls = darkMode
    ? 'bg-[#07111f] text-slate-100'
    : 'ca-light-mode bg-[#f2f6fb] text-[#0b1b33]';
  const navCls = darkMode
    ? 'border-slate-800/90 bg-[#07111f]/95 text-slate-100'
    : 'border-slate-200 bg-white text-[#0b1b33] shadow-[0_1px_12px_rgba(11,27,51,0.06)]';
  const panelCls = darkMode
    ? 'border-slate-800 bg-[#0f2036] text-slate-100'
    : 'border-slate-200 bg-white text-[#0b1b33]';
  const mutedCls = darkMode ? 'text-slate-400' : 'text-[#5b6b82]';

  const navTabCls = (isActive: boolean) =>
    `inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-4 text-xs font-semibold transition-colors ${
      isActive
        ? darkMode
          ? 'border-sky-400 bg-sky-500/10 text-white'
          : 'border-[#0b3a8f] bg-[#0b3a8f]/[0.05] text-[#0b3a8f]'
        : darkMode
          ? 'border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
          : 'border-transparent text-[#42536b] hover:bg-slate-100 hover:text-[#0b1b33]'
    }`;

  const iconBtnCls = darkMode
    ? 'cursor-pointer rounded-lg border border-slate-700/80 bg-[#0c1b2e] p-2 text-slate-200 transition-colors hover:border-sky-400/50 hover:bg-[#122640] hover:text-white'
    : 'cursor-pointer rounded-lg border border-slate-300 bg-white p-2 text-[#22344f] transition-colors hover:border-[#0b3a8f]/40 hover:bg-slate-50 hover:text-[#0b1b33]';

  return (
    <div
      dir={lang === 'ar' ? 'rtl' : 'ltr'}
      className={`ca-print-root min-h-screen transition-colors duration-200 print:min-h-0 print:bg-white print:text-slate-900 ${canvasCls}`}
    >
      {/* Top Institutional Navigation Bar */}
      <header className={`sticky top-0 z-30 border-b backdrop-blur-md print:hidden ${navCls}`}>
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex shrink-0 items-center gap-2.5">
              <WilayaLogo size="xs" />
              <span
                className={`hidden text-xs font-extrabold tracking-wider uppercase sm:inline ${
                  darkMode ? 'text-white' : 'text-[#0b1b33]'
                }`}
              >
                {lang === 'ar' ? 'فضاء المقاطعة' : 'Espace CA'}
              </span>
            </div>

            <nav className="no-scrollbar flex items-center gap-0.5 overflow-x-auto" aria-label="Navigation CA">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={navTabCls(activeTab === 'overview')}
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                <span>{lang === 'ar' ? 'نظرة عامة' : "Vue d'ensemble"}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('registry')}
                className={navTabCls(activeTab === 'registry')}
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span>{lang === 'ar' ? 'السجل' : 'Registre'}</span>
                {stats.untreated > 0 && (
                  <span
                    className={`font-mono text-[11px] font-bold tabular-nums ${
                      darkMode ? 'text-red-400' : 'text-red-600'
                    }`}
                  >
                    ({stats.untreated})
                  </span>
                )}
              </button>
              {perms.canMap && (
                <button
                  type="button"
                  onClick={() => setActiveTab('map')}
                  className={navTabCls(activeTab === 'map')}
                >
                  <MapIcon className="h-3.5 w-3.5" />
                  <span>{lang === 'ar' ? 'الخريطة' : 'Carte'}</span>
                </button>
              )}
              {perms.canSynthesis && (
                <button
                  type="button"
                  onClick={() => setActiveTab('synthesis')}
                  className={navTabCls(activeTab === 'synthesis')}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>{lang === 'ar' ? 'الحصيلة' : 'Synthèse'}</span>
                </button>
              )}
              {perms.canSocialPages && (
                <button
                  type="button"
                  onClick={() => setActiveTab('social')}
                  className={navTabCls(activeTab === 'social')}
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>{lang === 'ar' ? 'الصفحات' : 'Pages sociales'}</span>
                </button>
              )}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className={`cursor-pointer rounded-lg border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                  darkMode
                    ? 'border-amber-400/60 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
                    : 'border-amber-600 bg-amber-100 text-amber-950 hover:bg-amber-200'
                }`}
              >
                {lang === 'ar' ? 'إنهاء المعاينة' : "Quitter l'aperçu"}
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={refreshing}
              aria-label={lang === 'ar' ? 'تحديث' : 'Actualiser'}
              className={iconBtnCls}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === 'fr' ? 'ar' : 'fr'))}
              aria-label="Changer de langue FR/AR"
              className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition-colors ${
                darkMode
                  ? 'border-slate-700/80 bg-[#0c1b2e] text-slate-100 hover:border-sky-400/50 hover:bg-[#122640]'
                  : 'border-slate-300 bg-white text-[#0b1b33] hover:border-[#0b3a8f]/40 hover:bg-slate-50'
              }`}
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{lang === 'fr' ? 'AR' : 'FR'}</span>
            </button>
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Passer en thème clair' : 'Passer en thème sombre'}
              className={iconBtnCls}
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            {!isPreview && (
              <button
                type="button"
                onClick={() => void logout()}
                aria-label={lang === 'ar' ? 'تسجيل الخروج' : 'Se déconnecter'}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  darkMode
                    ? 'border-slate-700/80 bg-[#0c1b2e] text-slate-200 hover:border-red-500/50 hover:text-red-300'
                    : 'border-slate-300 bg-white text-[#22344f] hover:border-red-400 hover:bg-red-50 hover:text-red-700'
                }`}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden md:inline">
                  {lang === 'ar' ? 'خروج' : 'Déconnexion'}
                </span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Monumental Architectural Identity Header (hidden on synthesis, full-screen map, and print) */}
      {activeTab !== 'synthesis' && activeTab !== 'map' && (
        <div className="print:hidden">
          <CaIdentityBanner
            circonscriptionId={effectiveCircId}
            variant={activeTab === 'overview' ? 'hero' : 'compact'}
            lang={lang}
            darkMode={darkMode}
            stats={stats}
          />
        </div>
      )}

      {/* Main Content */}
      <main
        className={
          activeTab === 'map'
            ? 'relative w-full print:m-0 print:max-w-none print:p-0'
            : 'mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-8 print:m-0 print:max-w-none print:p-0'
        }
      >
        {errorMsg && activeTab !== 'map' && (
          <div
            className={`mb-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
              darkMode
                ? 'border-red-500/50 bg-red-500/10 text-red-300'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {loading ? (
          <div
            className={
              activeTab === 'map'
                ? `flex h-[calc(100dvh-3.5rem)] items-center justify-center text-sm ${panelCls}`
                : `ca-enter rounded-2xl border p-12 text-center text-sm ${panelCls}`
            }
          >
            {lang === 'ar' ? 'جاري تحميل بيانات المقاطعة...' : 'Chargement des signalements...'}
          </div>
        ) : (
          <div key={activeTab} className="ca-tab-panel">
            {activeTab === 'overview' ? (
              <CaDashboardView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canTreat={perms.canTreat}
                darkMode={darkMode}
                lang={lang}
                onOpenRecord={(rec) => setSelectedRecord(rec)}
                onOpenRegistry={() => setActiveTab('registry')}
              />
            ) : activeTab === 'registry' ? (
              <CaRegistryView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canTreat={perms.canTreat}
                canExport={perms.canExport}
                darkMode={darkMode}
                lang={lang}
                onOpenRecord={(rec) => setSelectedRecord(rec)}
              />
            ) : activeTab === 'map' && perms.canMap ? (
              <CaSatelliteView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canTreat={perms.canTreat}
                darkMode={darkMode}
                lang={lang}
                onTreatRecord={(rec) => setSelectedRecord(rec)}
              />
            ) : activeTab === 'synthesis' && perms.canSynthesis ? (
              <CaSynthesisView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                canExport={perms.canExport}
                isPreview={isPreview}
                darkMode={darkMode}
                lang={lang}
                onOpenRecord={(rec) => setSelectedRecord(rec)}
                onOpenRegistry={() => setActiveTab('registry')}
              />
            ) : activeTab === 'social' && perms.canSocialPages ? (
              <CaSocialPagesView
                circonscriptionId={effectiveCircId}
                anomalies={anomalies}
                isPreview={isPreview}
                darkMode={darkMode}
                lang={lang}
              />
            ) : null}
          </div>
        )}
      </main>

      {selectedRecord && (
        <CaTreatmentModal
          record={selectedRecord}
          canTreat={perms.canTreat}
          isPreview={isPreview}
          darkMode={darkMode}
          lang={lang}
          onClose={() => setSelectedRecord(null)}
          onTreated={handleRecordTreated}
        />
      )}
    </div>
  );
};
