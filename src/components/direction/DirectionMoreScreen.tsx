import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  FileDown,
  Globe,
  Loader2,
  LogOut,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
} from 'lucide-react';
import { CIRCONSCRIPTIONS } from '../../data/anomaliesData';
import { useAuth } from '../../context/AuthContext';
import { useI18n } from '../../i18n';
import type {
  AnomalyRecord,
  NotificationRecord,
  ScooterTelemetrySnapshot,
} from '../../types/anomaly';
import { api } from '../../utils/api';
import { exportElementToPdf } from '../../utils/pdfExport';
import { PWAInstallButton } from '../PWAInstallButton';
import { WilayaLogo } from '../WilayaLogo';
import {
  CONTENT_VISIBILITY_ITEM_STYLE,
  formatShortDateTime,
  getDirectionSurfaceClass,
} from './directionHelpers';
import type { DirectionStatsSummary } from './DirectionOverviewScreen';
import type { DirectionCoveragePayload } from './DirectionTerritoryScreen';

interface DirectionMoreScreenProps {
  isDark: boolean;
  online: boolean;
  onToggleTheme: () => void;
  anomalies: AnomalyRecord[];
  stats: DirectionStatsSummary | null;
  telemetry: ScooterTelemetrySnapshot | null;
  coverage: DirectionCoveragePayload | null;
  lastUpdatedAt: string | null;
  onExitPreview?: () => void;
}

export const DirectionMoreScreen: React.FC<DirectionMoreScreenProps> = React.memo(
  function DirectionMoreScreen({
    isDark,
    online,
    onToggleTheme,
    anomalies,
    stats,
    telemetry,
    coverage,
    lastUpdatedAt,
    onExitPreview,
  }) {
    const { user, logout } = useAuth();
    const { t, lang, toggleLang, dir } = useI18n();
    const isAr = lang === 'ar';

    const reportRef = useRef<HTMLDivElement | null>(null);
    const [reportPeriod, setReportPeriod] = useState<'week' | 'all'>('week');
    const [exportingPdf, setExportingPdf] = useState(false);
    const [mountPdfSheet, setMountPdfSheet] = useState(false);
    const [pdfFeedback, setPdfFeedback] = useState<{
      type: 'ok' | 'err';
      text: string;
    } | null>(null);

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [notifLoading, setNotifLoading] = useState(true);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    setNotifError(null);
    try {
      const res = await api.listNotifications({
        limit: 30,
        unreadOnly: unreadOnly || undefined,
      });
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch (err) {
      setNotifError(err instanceof Error ? err.message : t('directionErrorLoad'));
    } finally {
      setNotifLoading(false);
    }
  }, [unreadOnly, t]);

  useEffect(() => {
    if (!online) {
      setNotifLoading(false);
      return;
    }
    void loadNotifications();
  }, [online, loadNotifications]);

  const scopedAnomalies = useMemo(() => {
    if (reportPeriod === 'week' && stats?.week) {
      return anomalies.filter((a) => a.week === stats.week);
    }
    return anomalies;
  }, [anomalies, reportPeriod, stats?.week]);

    const coveredKeySet = useMemo(() => {
      if (!coverage) return null;
      const set = new Set<string>();
      for (const c of coverage.coverage) {
        if (c.assignedScooters.length > 0) {
          set.add(`${c.circonscriptionId}::${c.commune}`);
        }
      }
      return set;
    }, [coverage]);

    const reportMetrics = useMemo(() => {
      let treated = 0;
      let inProgress = 0;
      let untreated = 0;
      const byCa = new Map<
        string,
        { reported: number; treated: number; inProgress: number }
      >();

      for (const a of scopedAnomalies) {
        if (a.status === 'treated') treated += 1;
        else if (a.status === 'in_progress') inProgress += 1;
        else untreated += 1;

        const caId = a.circonscription;
        let bucket = byCa.get(caId);
        if (!bucket) {
          bucket = { reported: 0, treated: 0, inProgress: 0 };
          byCa.set(caId, bucket);
        }
        bucket.reported += 1;
        if (a.status === 'treated') bucket.treated += 1;
        else if (a.status === 'in_progress') bucket.inProgress += 1;
      }

      const reported = scopedAnomalies.length;
      const rate = reported > 0 ? Math.round((treated / reported) * 100) : 0;

      const caRows = CIRCONSCRIPTIONS.map((ca) => {
        const b = byCa.get(ca.id) ?? { reported: 0, treated: 0, inProgress: 0 };
        const caOpen = b.reported - b.treated;
        const caRate = b.reported > 0 ? Math.round((b.treated / b.reported) * 100) : 0;
        let covered: number | null = null;
        if (coveredKeySet) {
          covered = 0;
          for (const com of ca.communes) {
            if (coveredKeySet.has(`${ca.id}::${com}`)) covered += 1;
          }
        }
        return {
          id: ca.id,
          label: isAr ? ca.labelAr : ca.label,
          reported: b.reported,
          treated: b.treated,
          inProgress: b.inProgress,
          open: caOpen,
          rate: caRate,
          covered,
          totalCommunes: ca.communes.length,
        };
      }).sort((a, b) => {
        if (a.reported > 0 && b.reported === 0) return -1;
        if (b.reported > 0 && a.reported === 0) return 1;
        return b.rate - a.rate;
      });

      const criticalOpen = scopedAnomalies
        .filter((a) => a.priority === 'critique' && a.status !== 'treated')
        .slice(0, 8);

      return { reported, treated, inProgress, untreated, rate, caRows, criticalOpen };
    }, [scopedAnomalies, coveredKeySet, isAr]);

    const handleExportPdf = async () => {
      setExportingPdf(true);
      setMountPdfSheet(true);
      setPdfFeedback(null);
      try {
        // Wait for React to commit the offscreen printable report node
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
        );
        if (!reportRef.current) return;
        const stamp = new Date().toISOString().slice(0, 10);
        const suffix = reportPeriod === 'week' && stats?.week ? stats.week : 'global';
        await exportElementToPdf(reportRef.current, {
          filename: `rapport-direction-wilaya-${suffix}-${stamp}.pdf`,
          paperFormat: 'a4',
          backgroundColor: '#ffffff',
        });
        setPdfFeedback({ type: 'ok', text: t('directionMoreReportOk') });
      } catch (err) {
        setPdfFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : t('directionMoreReportErr'),
        });
      } finally {
        setExportingPdf(false);
        setMountPdfSheet(false);
      }
    };

  const handleMarkRead = async (id: number) => {
    try {
      const res = await api.markNotificationRead(id);
      setNotifications((prev) =>
        unreadOnly
          ? prev.filter((n) => n.id !== id)
          : prev.map((n) =>
              n.id === id ? { ...n, readAt: n.readAt ?? new Date().toISOString() } : n
            )
      );
      if (typeof res.unreadCount === 'number') setUnreadCount(res.unreadCount);
      else setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // ignore transient error
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await api.markAllNotificationsRead();
      const now = new Date().toISOString();
      setNotifications((prev) =>
        unreadOnly ? [] : prev.map((n) => ({ ...n, readAt: n.readAt ?? now }))
      );
      setUnreadCount(res.unreadCount ?? 0);
    } catch {
      // ignore
    }
  };

  const handleDeleteNotif = async (id: number) => {
    try {
      const res = await api.deleteNotification(id);
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      if (typeof res.unreadCount === 'number') setUnreadCount(res.unreadCount);
    } catch {
      // ignore
    }
  };

  const formatDateTime = (iso?: string | null) => formatShortDateTime(iso, isAr);

  const cardClass = getDirectionSurfaceClass(isDark);

  const primaryText = isDark ? 'text-white' : 'text-slate-950';
  const mutedText = isDark ? 'text-slate-300' : 'text-slate-600';
  const subtleText = isDark ? 'text-slate-400' : 'text-slate-500';
  const dividerClass = isDark ? 'border-white/10' : 'border-slate-200';

  const roleLabel =
    user?.role === 'responsable_general'
      ? t('roleResponsableGeneral')
      : user?.role === 'admin'
        ? `${t('roleAdmin')} · ${t('directionPreviewBadge')}`
        : user?.role ?? '';

  return (
    <div className="space-y-4">
      <div>
        <h2 className={`text-lg font-bold tracking-tight ${primaryText}`}>
          {t('directionNavMore')}
        </h2>
        <p className={`text-xs ${subtleText}`}>{t('directionMoreSubtitle')}</p>
      </div>

      {/* Account Summary */}
      <section className={`${cardClass} p-5`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            <WilayaLogo size="md" />
            <div className="min-w-0 space-y-0.5">
              <p className={`truncate text-base font-bold ${primaryText}`}>
                {user?.fullName}
              </p>
              <p className={`truncate text-xs ${mutedText}`}>
                @{user?.username} · {roleLabel}
              </p>
              <p className={`text-[11px] tabular-nums ${subtleText}`}>
                {t('directionMoreScopeLabel')}
                {lastUpdatedAt ? ` · ${formatDateTime(lastUpdatedAt)}` : ''}
              </p>
              {user?.role === 'responsable_general' ? (
                <p
                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                    isDark ? 'text-emerald-300' : 'text-emerald-700'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {isAr
                      ? 'جلسة متصلة دائمة (تجديد تلقائي 30 يوماً)'
                      : 'Session persistante active (renouvellement auto 30 j)'}
                  </span>
                </p>
              ) : null}
            </div>
          </div>

          {onExitPreview ? (
            <button
              type="button"
              onClick={onExitPreview}
              className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold cursor-pointer ${
                isDark
                  ? 'border-white/15 bg-white/5 text-slate-100 hover:bg-white/10'
                  : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
              }`}
            >
              <ArrowLeft
                className={`h-4 w-4 ${dir === 'rtl' ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
              {t('directionBackToAdmin')}
            </button>
          ) : null}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-12">
        {/* PDF Report Export */}
        <section className={`${cardClass} p-5 space-y-4 lg:col-span-5`}>
          <div className="space-y-1">
            <h3 className={`inline-flex items-center gap-2 text-sm font-bold ${primaryText}`}>
              <FileDown
                className={`h-4 w-4 ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
                aria-hidden="true"
              />
              {t('directionMoreReportTitle')}
            </h3>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              {t('directionMoreReportBody')}
            </p>
          </div>

          <div
            className={`inline-flex rounded-xl border p-1 ${
              isDark
                ? 'border-white/10 bg-[#07111f]/70'
                : 'border-slate-200 bg-slate-50'
            }`}
            role="group"
            aria-label={t('directionTerritoryPeriod')}
          >
            {(['week', 'all'] as const).map((opt) => {
              const active = reportPeriod === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setReportPeriod(opt)}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-lg px-3.5 text-xs font-semibold transition-colors motion-reduce:transition-none cursor-pointer ${
                    active
                      ? 'bg-[#0b3a8f] text-white'
                      : isDark
                        ? 'text-slate-300 hover:text-white'
                        : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {opt === 'week'
                    ? t('directionPeriodWeek')
                    : t('directionPeriodAll')}
                </button>
              );
            })}
          </div>

          <div className={`grid grid-cols-3 gap-2 border-y py-3 text-center ${dividerClass}`}>
            <div>
              <div className={`text-lg font-bold tabular-nums ${primaryText}`}>
                {reportMetrics.reported}
              </div>
              <div className={`text-[11px] ${subtleText}`}>{t('directionKpiReported')}</div>
            </div>
            <div>
              <div className={`text-lg font-bold tabular-nums ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                {reportMetrics.treated}
              </div>
              <div className={`text-[11px] ${subtleText}`}>{t('directionKpiTreated')}</div>
            </div>
            <div>
              <div className={`text-lg font-bold tabular-nums ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}>
                {reportMetrics.rate}%
              </div>
              <div className={`text-[11px] ${subtleText}`}>{t('directionTreatmentRate')}</div>
            </div>
          </div>

          {pdfFeedback ? (
            <p
              role={pdfFeedback.type === 'err' ? 'alert' : 'status'}
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                pdfFeedback.type === 'ok'
                  ? isDark
                    ? 'text-emerald-300'
                    : 'text-emerald-700'
                  : isDark
                    ? 'text-red-300'
                    : 'text-red-700'
              }`}
            >
              {pdfFeedback.type === 'ok' ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              )}
              {pdfFeedback.text}
            </p>
          ) : null}

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#0b3a8f] px-4 text-sm font-semibold text-white transition-colors motion-reduce:transition-none hover:bg-[#134cb5] disabled:opacity-50 cursor-pointer"
          >
            {exportingPdf ? (
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <FileDown className="h-4 w-4" aria-hidden="true" />
            )}
            {exportingPdf
              ? t('directionMoreReportExporting')
              : t('directionMoreReportExport')}
          </button>
        </section>

        {/* Preferences & Session */}
        <section className={`${cardClass} divide-y lg:col-span-7 ${dividerClass}`}>
          <div className="px-5 py-3.5">
            <h3 className={`text-sm font-bold ${primaryText}`}>
              {t('directionMorePrefsTitle')}
            </h3>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <span className={`inline-flex min-w-0 items-center gap-2.5 text-sm font-medium ${primaryText}`}>
              <Globe className={`h-4 w-4 shrink-0 ${subtleText}`} aria-hidden="true" />
              <span className="truncate">{t('directionMoreLanguage')}</span>
            </span>
            <button
              type="button"
              onClick={toggleLang}
              className={`min-h-[44px] whitespace-nowrap shrink-0 rounded-xl border px-4 text-xs font-bold cursor-pointer ${
                isDark
                  ? 'border-white/15 bg-white/5 text-white hover:bg-white/10'
                  : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100'
              }`}
            >
              {lang === 'fr' ? 'Français → العربية' : 'العربية → Français'}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <span className={`inline-flex min-w-0 items-center gap-2.5 text-sm font-medium ${primaryText}`}>
              {isDark ? (
                <Moon className={`h-4 w-4 shrink-0 ${subtleText}`} aria-hidden="true" />
              ) : (
                <Sun className={`h-4 w-4 shrink-0 ${subtleText}`} aria-hidden="true" />
              )}
              <span className="truncate">{t('directionMoreTheme')}</span>
            </span>
            <button
              type="button"
              onClick={onToggleTheme}
              className={`min-h-[44px] whitespace-nowrap shrink-0 rounded-xl border px-4 text-xs font-bold cursor-pointer ${
                isDark
                  ? 'border-white/15 bg-white/5 text-white hover:bg-white/10'
                  : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100'
              }`}
            >
              {isDark ? t('directionMoreThemeDark') : t('directionMoreThemeLight')}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
            <span className={`min-w-0 text-sm font-medium ${primaryText}`}>
              {t('directionMoreInstall')}
            </span>
            <div className="shrink-0">
              <PWAInstallButton />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <span className={`text-sm font-medium ${primaryText}`}>
              {t('directionMoreSessionTitle')}
            </span>
            {confirmLogout ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-red-600 px-4 text-xs font-bold text-white cursor-pointer"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {t('directionMoreLogoutConfirm')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmLogout(false)}
                  className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold cursor-pointer ${mutedText}`}
                >
                  {t('directionBroadcastCancel')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmLogout(true)}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-4 text-xs font-bold cursor-pointer ${
                  isDark
                    ? 'border-red-400/30 bg-red-500/10 text-red-300 hover:bg-red-500/20'
                    : 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                }`}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                {t('logout')}
              </button>
            )}
          </div>
        </section>
      </div>

      {/* Notifications Center */}
      <section className={`${cardClass} overflow-hidden`}>
        <div className={`flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3.5 ${dividerClass}`}>
          <h3 className={`inline-flex items-center gap-2 text-sm font-bold ${primaryText}`}>
            <Bell
              className={`h-4 w-4 ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}
              aria-hidden="true"
            />
            {t('directionMoreNotifTitle')}
            {unreadCount > 0 ? (
              <span className={`tabular-nums text-xs font-semibold ${isDark ? 'text-[#7aa7ff]' : 'text-[#0b3a8f]'}`}>
                ({unreadCount})
              </span>
            ) : null}
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`inline-flex rounded-xl border p-0.5 ${
                isDark ? 'border-white/10 bg-[#07111f]/70' : 'border-slate-200 bg-slate-50'
              }`}
            >
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                aria-pressed={!unreadOnly}
                className={`min-h-[34px] whitespace-nowrap shrink-0 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                  !unreadOnly ? 'bg-[#0b3a8f] text-white' : mutedText
                }`}
              >
                {t('directionMoreNotifAll')}
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly(true)}
                aria-pressed={unreadOnly}
                className={`min-h-[34px] whitespace-nowrap shrink-0 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                  unreadOnly ? 'bg-[#0b3a8f] text-white' : mutedText
                }`}
              >
                {t('directionMoreNotifUnread')}
              </button>
            </div>

            {unreadCount > 0 && online ? (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className={`inline-flex min-h-[40px] whitespace-nowrap shrink-0 items-center gap-1 rounded-xl border px-3 text-[11px] font-semibold cursor-pointer ${
                  isDark
                    ? 'border-white/12 bg-white/5 text-slate-200 hover:bg-white/10'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <CheckCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t('directionMoreNotifMarkAll')}
              </button>
            ) : null}

            <button
              type="button"
              disabled={!online}
              onClick={() => void loadNotifications()}
              aria-label={t('directionRefresh')}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border disabled:opacity-40 cursor-pointer ${
                isDark
                  ? 'border-white/12 bg-white/5 text-slate-200'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${notifLoading ? 'animate-spin motion-reduce:animate-none' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {notifLoading && notifications.length === 0 ? (
          <div className="space-y-2 p-4" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className={`h-14 rounded-xl animate-pulse motion-reduce:animate-none ${
                  isDark ? 'bg-white/5' : 'bg-slate-100'
                }`}
              />
            ))}
          </div>
        ) : notifError ? (
          <p className={`p-6 text-center text-xs ${isDark ? 'text-red-300' : 'text-red-700'}`}>
            {notifError}
          </p>
        ) : notifications.length === 0 ? (
          <p className={`p-8 text-center text-xs ${subtleText}`}>
            {unreadOnly
              ? t('directionMoreNotifEmptyUnread')
              : t('directionMoreNotifEmpty')}
          </p>
        ) : (
          <ul className={`divide-y ${dividerClass}`}>
            {notifications.map((n) => {
              const isUnread = !n.readAt;
              return (
                <li
                  key={n.id}
                  style={CONTENT_VISIBILITY_ITEM_STYLE}
                  className={`flex items-start justify-between gap-3 px-5 py-3.5 ${
                    isUnread
                      ? isDark
                        ? 'bg-[#0b3a8f]/14'
                        : 'bg-[#0b3a8f]/[0.04]'
                      : ''
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-2">
                      {isUnread ? (
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            isDark ? 'bg-[#7aa7ff]' : 'bg-[#0b3a8f]'
                          }`}
                          aria-hidden="true"
                        />
                      ) : null}
                      <p className={`truncate text-xs font-bold ${primaryText}`}>
                        {n.title}
                      </p>
                    </div>
                    <p className={`text-xs leading-relaxed ${mutedText}`}>
                      {n.body}
                    </p>
                    <p className={`text-[11px] tabular-nums ${subtleText}`}>
                      {formatDateTime(n.createdAt)}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isUnread ? (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(n.id)}
                        title={t('directionMoreNotifMarkRead')}
                        aria-label={t('directionMoreNotifMarkRead')}
                        className={`inline-flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer ${
                          isDark
                            ? 'text-[#7aa7ff] hover:bg-white/10'
                            : 'text-[#0b3a8f] hover:bg-slate-100'
                        }`}
                      >
                        <Check className="h-4 w-4" aria-hidden="true" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void handleDeleteNotif(n.id)}
                      title={t('directionBroadcastDelete')}
                      aria-label={t('directionBroadcastDelete')}
                      className={`inline-flex h-11 w-11 items-center justify-center rounded-xl cursor-pointer ${
                        isDark
                          ? 'text-slate-400 hover:bg-white/10 hover:text-red-300'
                          : 'text-slate-500 hover:bg-slate-100 hover:text-red-600'
                      }`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Offscreen A4 White Printable Report — mounted only during PDF export to keep DOM light */}
      {mountPdfSheet ? (
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-9999px',
          top: 0,
          width: '794px',
          pointerEvents: 'none',
          backgroundColor: '#ffffff',
        }}
      >
        <div
          ref={reportRef}
          style={{
            boxSizing: 'border-box',
            width: '794px',
            padding: '28px 34px',
            backgroundColor: '#ffffff',
            color: '#0f172a',
            fontFamily: 'system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif',
            lineHeight: 1.35,
          }}
        >
          {/* Official Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '16px',
              borderBottom: '3px solid #0b3a8f',
              paddingBottom: '14px',
              marginBottom: '18px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              <img
                src="/assets/wilaya-logo.png"
                alt="Wilaya d'Alger"
                width={48}
                height={48}
                style={{ width: '48px', height: '48px', borderRadius: '10px', objectFit: 'contain' }}
              />
              <div>
                <div style={{ fontSize: '19px', fontWeight: 800, color: '#0b3a8f', letterSpacing: '-0.02em' }}>
                  Wilaya d&apos;Alger · {t('directionTitle')}
                </div>
                <div style={{ fontSize: '11px', color: '#475569', marginTop: '2px' }}>
                  {t('directionMoreReportTitle')} ·{' '}
                  {reportPeriod === 'week' && stats?.week
                    ? `${t('directionPeriodWeek')} (${stats.week})`
                    : t('directionPeriodAll')}
                </div>
              </div>
            </div>
            <div style={{ textAlign: 'right', flexShrink: 0 }}>
              <div style={{ fontSize: '10px', color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {t('directionMoreGeneratedOn')}
              </div>
              <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
                {formatDateTime(new Date().toISOString())}
              </div>
            </div>
          </div>

          {/* Executive KPI Strip (5 cards, zero overlap, zero clipping) */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, minmax(0, 1fr))',
              gap: '10px',
              marginBottom: '18px',
            }}
          >
            {[
              { label: t('directionKpiReported'), value: String(reportMetrics.reported), color: '#0f172a', bg: '#f8fafc', border: '#cbd5e1' },
              { label: t('directionKpiInProgress'), value: String(reportMetrics.inProgress), color: '#b45309', bg: '#fffbeb', border: '#fcd34d' },
              { label: t('directionKpiTreated'), value: String(reportMetrics.treated), color: '#047857', bg: '#ecfdf5', border: '#6ee7b7' },
              { label: t('directionKpiOverdue'), value: String(stats?.overdueCount ?? 0), color: '#b91c1c', bg: '#fef2f2', border: '#fca5a5' },
              { label: t('directionTreatmentRate'), value: `${reportMetrics.rate}%`, color: '#0b3a8f', bg: '#eff6ff', border: '#93c5fd' },
            ].map((kpi) => (
              <div
                key={kpi.label}
                style={{
                  boxSizing: 'border-box',
                  borderRadius: '10px',
                  border: `1px solid ${kpi.border}`,
                  backgroundColor: kpi.bg,
                  padding: '10px 10px 12px',
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    fontSize: '9px',
                    fontWeight: 700,
                    color: kpi.color,
                    textTransform: 'uppercase',
                    letterSpacing: '0.03em',
                    minHeight: '22px',
                    lineHeight: 1.2,
                  }}
                >
                  {kpi.label}
                </div>
                <div
                  style={{
                    fontSize: '22px',
                    fontWeight: 800,
                    color: kpi.color,
                    marginTop: '6px',
                    lineHeight: 1,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {kpi.value}
                </div>
              </div>
            ))}
          </div>

          {/* Scooter Fleet Summary */}
          {telemetry ? (
            <div style={{ marginBottom: '18px' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a', marginBottom: '8px' }}>
                {t('directionMoreFleetSummary')}
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                  gap: '10px',
                }}
              >
                {[
                  { label: t('directionScootersFleetLabel'), value: String(telemetry.summary.totalFleet), color: '#0f172a', bg: '#f8fafc', border: '#cbd5e1' },
                  {
                    label: t('directionScootersFilterOnline'),
                    value: String(
                      telemetry.summary.onlineCount +
                        telemetry.summary.chargingCount +
                        telemetry.summary.idleCount
                    ),
                    color: '#047857',
                    bg: '#ecfdf5',
                    border: '#a7f3d0',
                  },
                  { label: t('directionScootersFilterOffline'), value: String(telemetry.summary.offlineCount), color: '#475569', bg: '#f8fafc', border: '#cbd5e1' },
                  { label: t('directionFleetLowBattery'), value: String(telemetry.summary.lowBatteryCount), color: '#b45309', bg: '#fffbeb', border: '#fde68a' },
                ].map((item) => (
                  <div
                    key={item.label}
                    style={{
                      boxSizing: 'border-box',
                      borderRadius: '8px',
                      border: `1px solid ${item.border}`,
                      backgroundColor: item.bg,
                      padding: '8px 10px',
                    }}
                  >
                    <div style={{ fontSize: '10px', fontWeight: 600, color: '#475569' }}>
                      {item.label}
                    </div>
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 800,
                        color: item.color,
                        marginTop: '3px',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {item.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* 14 CA Ranking Table */}
          <div style={{ marginBottom: '18px' }}>
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a', marginBottom: '8px' }}>
              {t('directionMoreCaRanking')}
            </div>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '11px',
                border: '1px solid #cbd5e1',
              }}
            >
              <thead>
                <tr style={{ backgroundColor: '#0b3a8f', color: '#ffffff' }}>
                  <th style={{ padding: '7px 10px', textAlign: 'left', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em' }}>CA</th>
                  <th style={{ padding: '7px 8px', textAlign: 'right', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase' }}>{t('directionKpiReported')}</th>
                  <th style={{ padding: '7px 8px', textAlign: 'right', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase' }}>{t('directionKpiInProgress')}</th>
                  <th style={{ padding: '7px 8px', textAlign: 'right', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase' }}>{t('directionKpiTreated')}</th>
                  <th style={{ padding: '7px 8px', textAlign: 'right', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase', width: '120px' }}>{t('directionTreatmentRate')}</th>
                  <th style={{ padding: '7px 10px', textAlign: 'right', fontSize: '9px', fontWeight: 700, textTransform: 'uppercase' }}>{t('directionTerritoryCoverageRatio')}</th>
                </tr>
              </thead>
              <tbody>
                {reportMetrics.caRows.map((row, idx) => {
                  const rateColor =
                    row.reported === 0
                      ? '#64748b'
                      : row.rate >= 70
                        ? '#047857'
                        : row.rate >= 40
                          ? '#b45309'
                          : '#b91c1c';
                  return (
                    <tr
                      key={row.id}
                      style={{
                        backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        borderBottom: '1px solid #e2e8f0',
                      }}
                    >
                      <td style={{ padding: '6px 10px', fontWeight: 600, color: '#0f172a' }}>
                        {row.label}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                        {row.reported}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: '#b45309', fontVariantNumeric: 'tabular-nums' }}>
                        {row.inProgress}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', color: '#047857', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                        {row.treated}
                      </td>
                      <td style={{ padding: '6px 8px', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px' }}>
                          <div style={{ width: '56px', height: '5px', backgroundColor: '#e2e8f0', borderRadius: '999px', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${row.reported > 0 ? Math.max(4, row.rate) : 0}%`,
                                height: '100%',
                                backgroundColor: rateColor,
                                borderRadius: '999px',
                              }}
                            />
                          </div>
                          <span style={{ fontWeight: 700, color: rateColor, minWidth: '30px' }}>
                            {row.reported > 0 ? `${row.rate}%` : '—'}
                          </span>
                        </div>
                      </td>
                      <td style={{ padding: '6px 10px', textAlign: 'right', color: '#334155', fontVariantNumeric: 'tabular-nums' }}>
                        {row.covered !== null ? `${row.covered}/${row.totalCommunes}` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Open Critical Alerts */}
          {reportMetrics.criticalOpen.length > 0 ? (
            <div style={{ marginBottom: '16px' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: '#b91c1c', marginBottom: '8px' }}>
                {t('directionCriticalAlerts')} ({reportMetrics.criticalOpen.length})
              </div>
              <div style={{ border: '1px solid #fecaca', borderRadius: '8px', overflow: 'hidden' }}>
                {reportMetrics.criticalOpen.map((a, idx) => (
                  <div
                    key={a.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      gap: '14px',
                      padding: '8px 10px',
                      backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fef2f2',
                      borderBottom:
                        idx < reportMetrics.criticalOpen.length - 1
                          ? '1px solid #fecaca'
                          : 'none',
                      fontSize: '11px',
                    }}
                  >
                    <div style={{ flex: 1, minWidth: 0, color: '#0f172a' }}>
                      <strong style={{ color: '#0f172a' }}>{a.commune}</strong>
                      <span style={{ color: '#64748b' }}> — </span>
                      <span dir="auto" style={{ color: '#1e293b' }}>
                        {a.location || t('directionNoLocation')}
                      </span>
                    </div>
                    <div style={{ flexShrink: 0, textAlign: 'right', fontSize: '10px', fontWeight: 600, color: '#475569' }}>
                      {a.reference} · {a.epic}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Official Footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTop: '1px solid #cbd5e1',
              paddingTop: '8px',
              marginTop: '12px',
              fontSize: '9px',
              color: '#64748b',
            }}
          >
            <span>Wilaya d&apos;Alger · Direction Générale · Env Réseaux</span>
            <span>{formatDateTime(new Date().toISOString())}</span>
          </div>
        </div>
      </div>
      ) : null}
    </div>
  );
});
