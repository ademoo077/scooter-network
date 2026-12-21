import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AnomalyDetailModal,
  DetailModalMode,
} from '../components/AnomalyDetailModal';
import { CreateAnomalyModal } from '../components/CreateAnomalyModal';
import { ForcePasswordChangeModal } from '../components/ForcePasswordChangeModal';
import { NotificationModal } from '../components/NotificationModal';
import { ScooterGuideModal } from '../components/ScooterGuideModal';
import { getPalette, scaleText } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { useScooterTelemetry } from '../hooks/useScooterTelemetry';
import { MapScreen } from '../screens/MapScreen';
import { MissionsScreen } from '../screens/MissionsScreen';
import { PerimeterScreen } from '../screens/PerimeterScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import {
  AnomalyRecord,
  FleetBroadcastRecord,
  NotificationRecord,
  SocialPageRecord,
  TaxonomyData,
  TreatmentHistoryItem,
} from '../types/anomaly';
import { mobileApi } from '../utils/api';
import {
  hapticError,
  hapticLight,
  hapticMedium,
  hapticSelection,
  hapticSuccess,
} from '../utils/haptics';
import {
  applyPendingOpsToAnomalies,
  loadCachedAnomalies,
  loadCachedBroadcasts,
  loadCachedSocialPages,
  loadCachedTaxonomy,
  loadDismissedBroadcastIds,
  loadOfflineQueue,
  loadUiPreferences,
  OfflineOp,
  removeOfflineOp,
  saveCachedAnomalies,
  saveCachedBroadcasts,
  saveCachedSocialPages,
  saveCachedTaxonomy,
  saveDismissedBroadcastIds,
  saveUiPreferences,
  syncOfflineQueue,
} from '../utils/offlineStorage';

type MainTab = 'todo' | 'perimeter' | 'map' | 'profile';

export const MainAppShell: React.FC<{
  darkMode: boolean;
  xlMode: boolean;
  onToggleDarkMode: () => void;
  onToggleXlMode: () => void;
}> = ({ darkMode, xlMode, onToggleDarkMode, onToggleXlMode }) => {
  const { user, scope, settings, serverUrl, sessionToken, applyRemoteSettings, refreshMe } = useAuth();
  const { isAr, t } = useI18n();
  const palette = useMemo(() => getPalette(darkMode), [darkMode]);

  const [tab, setTab] = useState<MainTab>('todo');
  const [communeFilter, setCommuneFilter] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [checklistSubmittedAt, setChecklistSubmittedAt] = useState<string | null>(null);
  const [submittingChecklist, setSubmittingChecklist] = useState(false);
  const [downloadingUpdate, setDownloadingUpdate] = useState(false);

  const [initialLoading, setInitialLoading] = useState(true);
  const [anomalies, setAnomalies] = useState<AnomalyRecord[]>([]);
  const [historyItems, setHistoryItems] = useState<TreatmentHistoryItem[]>([]);
  const [socialPages, setSocialPages] = useState<SocialPageRecord[]>([]);
  const [taxonomy, setTaxonomy] = useState<TaxonomyData | null>(null);
  const [broadcasts, setBroadcasts] = useState<FleetBroadcastRecord[]>([]);
  const [dismissedBroadcastIds, setDismissedBroadcastIds] = useState<number[]>(
    []
  );
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [offlineQueue, setOfflineQueue] = useState<OfflineOp[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [createCoords, setCreateCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [detailAnomaly, setDetailAnomaly] = useState<AnomalyRecord | null>(null);
  const [detailMode, setDetailMode] = useState<DetailModalMode>('view');
  const [notifOpen, setNotifOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const refreshAllOnline = useCallback(async () => {
    setRefreshing(true);
    try {
      const [anomRes, refRes, pagesRes, bcRes, notifRes, histRes] =
        await Promise.allSettled([
          mobileApi.listAnomalies(),
          mobileApi.getReferentiel(),
          mobileApi.listSocialPages(),
          mobileApi.listActiveBroadcasts(),
          mobileApi.listNotifications({ limit: 40 }),
          mobileApi.getTreatmentHistory({ mineOnly: true, limit: 100 }),
        ]);

      if (anomRes.status === 'fulfilled') {
        setAnomalies(anomRes.value.anomalies);
        void saveCachedAnomalies(anomRes.value.anomalies);
      }
      if (refRes.status === 'fulfilled') {
        const taxData: TaxonomyData = {
          groups: refRes.value.groups,
          domains: refRes.value.domains,
          epics: refRes.value.epics,
        };
        setTaxonomy(taxData);
        void saveCachedTaxonomy(taxData);
      }
      if (pagesRes.status === 'fulfilled') {
        setSocialPages(pagesRes.value.pages);
        void saveCachedSocialPages(pagesRes.value.pages);
      }
      if (bcRes.status === 'fulfilled') {
        setBroadcasts(bcRes.value.broadcasts);
        void saveCachedBroadcasts(bcRes.value.broadcasts);
      }
      if (notifRes.status === 'fulfilled') {
        setNotifications(notifRes.value.notifications);
        setUnreadCount(notifRes.value.unreadCount);
      }
      if (histRes.status === 'fulfilled') {
        setHistoryItems(histRes.value.history);
      }
      if (user?.role === 'scooter') {
        try {
          const chk = await mobileApi.getTodayMobileChecklist();
          if (chk.submission) {
            const nextChecked: Record<string, boolean> = {};
            for (const id of chk.submission.checkedIds) nextChecked[id] = true;
            setCheckedIds(nextChecked);
            setChecklistSubmittedAt(chk.submission.submittedAt);
          }
        } catch {
          // ignore offline checklist hydrate failure
        }
      }
    } finally {
      setRefreshing(false);
    }
  }, [user?.role]);

  const telemetry = useScooterTelemetry(
    settings?.telemetryEnabled !== false,
    sessionToken,
    settings?.telemetryIntervalSec ?? 25,
    {
      onBroadcastNew: (bc) => {
        setBroadcasts((prev) => {
          const exists = prev.some((x) => x.id === bc.id);
          return exists ? prev : [bc, ...prev];
        });
      },
      onBroadcastUpdated: () => {
        void mobileApi
          .listActiveBroadcasts()
          .then((r) => setBroadcasts(r.broadcasts))
          .catch(() => {});
      },
      onSettingsUpdated: (nextSettings) => {
        applyRemoteSettings(nextSettings);
      },
      onNotificationNew: (notif, count) => {
        setNotifications((prev) => [notif, ...prev.slice(0, 49)]);
        if (typeof count === 'number') {
          setUnreadCount(count);
        } else {
          setUnreadCount((c) => c + 1);
        }
      },
      onNotificationsSync: (count) => {
        setUnreadCount(count);
      },
      onAnomalyChanged: () => {
        void mobileApi
          .listAnomalies()
          .then((r) => {
            setAnomalies(r.anomalies);
            void saveCachedAnomalies(r.anomalies);
          })
          .catch(() => {});
      },
    }
  );

  // Hydrate offline caches on mount, then fetch online
  useEffect(() => {
    let active = true;
    (async () => {
      const [
        cachedAnoms,
        cachedPages,
        cachedTax,
        cachedBcs,
        dismissedIds,
        queue,
      ] = await Promise.all([
        loadCachedAnomalies(),
        loadCachedSocialPages(),
        loadCachedTaxonomy(),
        loadCachedBroadcasts(),
        loadDismissedBroadcastIds(),
        loadOfflineQueue(),
      ]);
      if (!active) return;
      if (cachedAnoms.length) setAnomalies(cachedAnoms);
      if (cachedPages.length) setSocialPages(cachedPages);
      if (cachedTax) setTaxonomy(cachedTax);
      if (cachedBcs.length) setBroadcasts(cachedBcs);
      setDismissedBroadcastIds(dismissedIds);
      setOfflineQueue(queue);
      await refreshAllOnline();
      if (active) setInitialLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [refreshAllOnline]);

  const handleSyncQueue = useCallback(async () => {
    if (syncingQueue || !telemetry.isOnline) return;
    setSyncingQueue(true);
    try {
      const res = await syncOfflineQueue();
      setOfflineQueue(res.remaining);
      if (res.synced > 0) {
        hapticSuccess();
        await refreshAllOnline();
      }
      if (res.errors.length > 0) {
        hapticError();
        Alert.alert(
          isAr ? 'مزامنة جزئية' : 'Synchronisation partielle',
          res.errors.join('\n')
        );
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [syncingQueue, telemetry.isOnline, refreshAllOnline, isAr]);

  // Auto-sync when connectivity returns and queue is non-empty
  const prevOnlineRef = useRef(telemetry.isOnline);
  useEffect(() => {
    const wasOnline = prevOnlineRef.current;
    prevOnlineRef.current = telemetry.isOnline;
    if (!wasOnline && telemetry.isOnline && offlineQueue.length > 0) {
      void handleSyncQueue();
    }
  }, [telemetry.isOnline, offlineQueue.length, handleSyncQueue]);

  const displayedAnomalies = useMemo(
    () => applyPendingOpsToAnomalies(anomalies, offlineQueue),
    [anomalies, offlineQueue]
  );

  const handleDismissBroadcast = (id: number) => {
    const next = [...dismissedBroadcastIds, id];
    setDismissedBroadcastIds(next);
    void saveDismissedBroadcastIds(next);
  };

  const handleRemoveQueueOp = async (opId: string) => {
    hapticLight();
    const next = await removeOfflineOp(opId);
    setOfflineQueue(next);
  };

  const handleOpenAnomaly = (anomaly: AnomalyRecord, mode: DetailModalMode) => {
    setDetailAnomaly(anomaly);
    setDetailMode(mode);
  };

  const handleMarkAllNotifRead = async () => {
    hapticSuccess();
    setUnreadCount(0);
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() }))
    );
    try {
      await mobileApi.markAllNotificationsRead();
    } catch {
      // ignore
    }
  };

  const handlePressNotification = async (n: NotificationRecord) => {
    hapticLight();
    if (!n.readAt) {
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === n.id
            ? { ...item, readAt: new Date().toISOString() }
            : item
        )
      );
      setUnreadCount((c) => Math.max(0, c - 1));
      try {
        await mobileApi.markNotificationRead(n.id);
      } catch {
        // ignore
      }
    }
    if (n.entityType === 'anomaly' && n.entityId) {
      const target = displayedAnomalies.find((a) => a.id === n.entityId);
      if (target) {
        setNotifOpen(false);
        handleOpenAnomaly(target, 'view');
      }
    }
  };

  const canCreate = settings?.scooterCanCreateAnomaly !== false;
  const showMapTab = settings?.mobileShowMapTab !== false;
  const showPerimeterTab = settings?.mobileShowPerimeterTab !== false;
  const showHistoryTab = settings?.mobileShowHistoryTab !== false;
  const showGuideBtn = settings?.mobileShowGuideButton !== false;
  const showBroadcasts = settings?.mobileShowBroadcastsBanner !== false;
  const allowXlMode = settings?.mobileEnableXlModeToggle !== false;
  const effectiveXlMode = allowXlMode && xlMode;
  const enableQuickPresets = settings?.mobileEnableQuickPresets !== false;
  const enableVoiceNotes = settings?.mobileEnableVoiceNotes !== false;
  const appTitle = settings?.mobileAppTitle?.trim() || 'Env Réseaux 16';
  const welcomeBanner = settings?.mobileWelcomeBanner?.trim() || '';
  const maintenanceActive =
    Boolean(settings?.mobileMaintenanceMode) && user?.role === 'scooter';
  const enabledCustomActions = useMemo(
    () => (settings?.mobileCustomActions ?? []).filter((a) => a.enabled),
    [settings?.mobileCustomActions]
  );
  const enabledChecklist = useMemo(
    () => (settings?.mobileChecklistItems ?? []).filter((c) => c.enabled),
    [settings?.mobileChecklistItems]
  );
  const requiredChecklistIds = useMemo(
    () => enabledChecklist.filter((c) => c.required).map((c) => c.id),
    [enabledChecklist]
  );
  const checkedCount = useMemo(
    () => enabledChecklist.filter((c) => Boolean(checkedIds[c.id])).length,
    [enabledChecklist, checkedIds]
  );
  const missingRequiredCount = useMemo(
    () => requiredChecklistIds.filter((id) => !checkedIds[id]).length,
    [requiredChecklistIds, checkedIds]
  );

  const currentAppVersion = Constants.expoConfig?.version || '1.0.0';
  const minAppVersion = settings?.mobileMinAppVersion?.trim() || '';
  const needsUpdate = useMemo(() => {
    if (!minAppVersion || !/^\d+\.\d+\.\d+$/.test(minAppVersion)) return false;
    const toNums = (v: string) => v.split('.').map((x) => Number(x) || 0);
    const [a1, a2, a3] = toNums(currentAppVersion);
    const [b1, b2, b3] = toNums(minAppVersion);
    if (a1 !== b1) return a1 < b1;
    if (a2 !== b2) return a2 < b2;
    return a3 < b3;
  }, [currentAppVersion, minAppVersion]);

  useEffect(() => {
    if (tab === 'map' && !showMapTab) setTab('todo');
    if (tab === 'perimeter' && !showPerimeterTab) setTab('todo');
  }, [tab, showMapTab, showPerimeterTab]);

  const handleRunCustomAction = (action: {
    label: string;
    labelAr?: string;
    kind: 'tel' | 'url' | 'note';
    value: string;
  }) => {
    hapticLight();
    const title = isAr && action.labelAr ? action.labelAr : action.label;
    if (action.kind === 'note') {
      Alert.alert(title, action.value);
      return;
    }
    if (action.kind === 'tel') {
      const cleaned = action.value.replace(/[^0-9+]/g, '');
      if (cleaned) void Linking.openURL(`tel:${cleaned}`);
      return;
    }
    if (action.kind === 'url' && /^https?:\/\//i.test(action.value)) {
      void Linking.openURL(action.value);
    }
  };

  const handleDownloadApkUpdate = async () => {
    if (downloadingUpdate) return;
    hapticLight();
    setDownloadingUpdate(true);
    try {
      const ticket = await mobileApi.requestApkDownloadTicket();
      const targetUrl = ticket.downloadUrl.startsWith('http')
        ? ticket.downloadUrl
        : `${serverUrl.replace(/\/+$/, '')}${ticket.downloadUrl}`;
      await Linking.openURL(targetUrl);
    } catch (err) {
      hapticError();
      Alert.alert(
        isAr ? 'التحديث غير متاح' : 'Mise à jour indisponible',
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر تحميل ملف APK حالياً.'
            : "Impossible d'ouvrir le téléchargement APK pour le moment."
      );
    } finally {
      setDownloadingUpdate(false);
    }
  };

  const handleSubmitChecklist = async () => {
    if (submittingChecklist) return;
    if (missingRequiredCount > 0) {
      hapticError();
      Alert.alert(
        isAr ? 'قائمة غير مكتملة' : 'Checklist incomplète',
        isAr
          ? `يرجى تحديد جميع النقاط الإلزامية (${missingRequiredCount} متبقية).`
          : `Veuillez cocher tous les points obligatoires (${missingRequiredCount} restant(s)).`
      );
      return;
    }
    setSubmittingChecklist(true);
    try {
      const selected = enabledChecklist
        .filter((c) => Boolean(checkedIds[c.id]))
        .map((c) => c.id);
      const res = await mobileApi.submitMobileChecklist({
        checkedIds: selected,
        appVersion: currentAppVersion,
      });
      setChecklistSubmittedAt(res.submission.submittedAt);
      hapticSuccess();
    } catch (err) {
      hapticError();
      Alert.alert(
        isAr ? 'خطأ في الإرسال' : 'Échec de validation',
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر حفظ القائمة على الخادم.'
            : "Impossible d'enregistrer la checklist sur le serveur."
      );
    } finally {
      setSubmittingChecklist(false);
    }
  };

  const switchTab = (next: MainTab) => {
    if (tab !== next) {
      hapticSelection();
      setTab(next);
    }
  };

  if (maintenanceActive) {
    return (
      <SafeAreaView
        style={[
          styles.root,
          {
            backgroundColor: palette.canvas,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
          },
        ]}
        edges={['top', 'bottom']}
      >
        <Ionicons name="construct-outline" size={48} color={palette.ruby} />
        <Text
          style={{
            marginTop: 14,
            fontSize: 20,
            fontWeight: '800',
            color: palette.ink,
            textAlign: 'center',
          }}
        >
          {isAr ? 'التطبيق في وضع الصيانة' : 'Maintenance en cours'}
        </Text>
        <Text
          style={{
            marginTop: 8,
            fontSize: 14,
            lineHeight: 21,
            color: palette.muted,
            textAlign: 'center',
          }}
        >
          {settings?.mobileMaintenanceMessage?.trim() ||
            (isAr
              ? 'تم تعليق الخدمة مؤقتاً من طرف الإدارة. يرجى المحاولة بعد قليل.'
              : "L'application terrain est temporairement en pause par l’administration.")}
        </Text>
        <Pressable
          onPress={() => void refreshMe()}
          style={{
            marginTop: 22,
            minHeight: 46,
            paddingHorizontal: 22,
            borderRadius: 12,
            backgroundColor: palette.primarySolid,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <Text style={{ color: '#fff', fontSize: 14, fontWeight: '800' }}>
            {isAr ? 'إعادة التحقق' : 'Vérifier à nouveau'}
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: palette.surface }]}
      edges={['top', 'bottom']}
    >
      {/* Compact Top Status Bar (15% mobile sticky cap compliant) */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: palette.surface, borderBottomColor: palette.line },
        ]}
      >
        <View style={styles.brandGroup}>
          <Image
            source={require('../../assets/wilaya-logo.png')}
            style={styles.smallLogo}
            resizeMode="contain"
          />
          <View>
            <Text style={[styles.brandName, { color: palette.ink }]}>
              {appTitle}
            </Text>
            <View style={styles.statusRow}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: telemetry.isOnline
                      ? palette.emerald
                      : palette.ruby,
                  },
                ]}
              />
              <Text style={[styles.statusText, { color: palette.muted }]}>
                {telemetry.isOnline ? t('online') : t('offline')} ·{' '}
                {telemetry.gpsCoords ? t('gpsActive') : t('gpsLocating')}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.topActions}>
          {offlineQueue.length > 0 ? (
            <Pressable
              onPress={handleSyncQueue}
              style={[
                styles.queuePill,
                { backgroundColor: palette.amber },
              ]}
            >
              <Ionicons name="cloud-upload-outline" size={15} color="#fff" />
              <Text style={styles.queuePillText}>{offlineQueue.length}</Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => {
              hapticLight();
              setNotifOpen(true);
            }}
            style={[
              styles.iconBtn,
              { backgroundColor: palette.canvasSoft },
            ]}
          >
            <Ionicons
              name="notifications-outline"
              size={20}
              color={palette.ink}
            />
            {unreadCount > 0 ? (
              <View style={[styles.badgeCount, { backgroundColor: palette.ruby }]}>
                <Text style={styles.badgeCountText}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </Text>
              </View>
            ) : null}
          </Pressable>

          {showGuideBtn ? (
            <Pressable
              onPress={() => {
                hapticLight();
                setGuideOpen(true);
              }}
              style={[
                styles.iconBtn,
                { backgroundColor: palette.canvasSoft },
              ]}
            >
              <Ionicons
                name="help-circle-outline"
                size={20}
                color={palette.primary}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Main Content */}
      <View style={{ flex: 1, backgroundColor: palette.canvas }}>
        {needsUpdate ? (
          <View
            style={[
              styles.remoteBanner,
              {
                backgroundColor: palette.amberTint,
                borderBottomColor: palette.amber,
              },
            ]}
          >
            <Ionicons name="arrow-up-circle-outline" size={16} color={palette.amber} />
            <Text style={[styles.remoteBannerText, { color: palette.ink }]}>
              {isAr
                ? `تحديث التطبيق مطلوب (الإصدار الأدنى ${minAppVersion}).`
                : `Mise à jour recommandée (version min. ${minAppVersion}).`}
            </Text>
            <Pressable
              onPress={() => void handleDownloadApkUpdate()}
              disabled={downloadingUpdate}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 8,
                backgroundColor: palette.amber,
                minHeight: 28,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              {downloadingUpdate ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>
                  {isAr ? 'تحديث' : 'Mettre à jour'}
                </Text>
              )}
            </Pressable>
          </View>
        ) : null}

        {welcomeBanner && tab === 'todo' ? (
          <View
            style={[
              styles.remoteBanner,
              {
                backgroundColor: palette.surface,
                borderBottomColor: palette.line,
              },
            ]}
          >
            <Ionicons name="megaphone-outline" size={16} color={palette.primary} />
            <Text
              style={[
                styles.remoteBannerText,
                { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
              ]}
            >
              {welcomeBanner}
            </Text>
          </View>
        ) : null}

        {tab === 'todo' && (enabledCustomActions.length > 0 || enabledChecklist.length > 0) ? (
          <View
            style={{
              backgroundColor: palette.surface,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: palette.line,
              paddingVertical: 8,
              paddingHorizontal: 12,
              gap: 8,
            }}
          >
            {enabledCustomActions.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8 }}
              >
                {enabledCustomActions.map((act) => (
                  <Pressable
                    key={act.id}
                    onPress={() => handleRunCustomAction(act)}
                    style={{
                      flexDirection: isAr ? 'row-reverse' : 'row',
                      alignItems: 'center',
                      gap: 6,
                      paddingHorizontal: 11,
                      paddingVertical: 7,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: palette.lineStrong,
                      backgroundColor: palette.canvasSoft,
                    }}
                  >
                    <Ionicons
                      name={
                        act.kind === 'tel'
                          ? 'call-outline'
                          : act.kind === 'url'
                            ? 'open-outline'
                            : 'information-circle-outline'
                      }
                      size={14}
                      color={
                        act.kind === 'tel'
                          ? palette.emerald
                          : act.kind === 'url'
                            ? palette.primary
                            : palette.amber
                      }
                    />
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: palette.ink,
                      }}
                    >
                      {isAr && act.labelAr ? act.labelAr : act.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            {enabledChecklist.length > 0 ? (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {enabledChecklist.map((item) => {
                    const done = Boolean(checkedIds[item.id]);
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => {
                          hapticSelection();
                          setChecklistSubmittedAt(null);
                          setCheckedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }));
                        }}
                        style={{
                          flexDirection: isAr ? 'row-reverse' : 'row',
                          alignItems: 'center',
                          gap: 5,
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: done
                            ? palette.emerald
                            : item.required
                              ? palette.amber
                              : palette.line,
                          backgroundColor: done ? palette.emeraldTint : palette.canvas,
                        }}
                      >
                        <Ionicons
                          name={done ? 'checkbox' : 'square-outline'}
                          size={14}
                          color={done ? palette.emerald : item.required ? palette.amber : palette.muted}
                        />
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: '600',
                            color: done ? palette.emerald : palette.ink,
                          }}
                        >
                          {isAr && item.labelAr ? item.labelAr : item.label}
                          {item.required ? ' *' : ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View
                  style={{
                    flexDirection: isAr ? 'row-reverse' : 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: palette.muted }}>
                    {checklistSubmittedAt
                      ? isAr
                        ? `تم تأكيد القائمة (${checkedCount}/${enabledChecklist.length}) · ${new Date(checklistSubmittedAt).toLocaleTimeString('ar-DZ', { hour: '2-digit', minute: '2-digit' })}`
                        : `Checklist validée (${checkedCount}/${enabledChecklist.length}) · ${new Date(checklistSubmittedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`
                      : isAr
                        ? `فحص قبل الجولة : ${checkedCount}/${enabledChecklist.length}`
                        : `Vérification départ : ${checkedCount}/${enabledChecklist.length}`}
                  </Text>
                  <Pressable
                    onPress={() => void handleSubmitChecklist()}
                    disabled={submittingChecklist || missingRequiredCount > 0}
                    style={{
                      paddingHorizontal: 11,
                      paddingVertical: 5,
                      borderRadius: 8,
                      backgroundColor: checklistSubmittedAt
                        ? palette.emerald
                        : missingRequiredCount > 0
                          ? palette.lineStrong
                          : palette.primarySolid,
                      opacity: submittingChecklist ? 0.65 : 1,
                    }}
                  >
                    <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>
                      {submittingChecklist
                        ? '...'
                        : checklistSubmittedAt
                          ? isAr
                            ? 'تم الإرسال ✓'
                            : 'Validée ✓'
                          : isAr
                            ? 'تأكيد الانطلاق'
                            : 'Valider le départ'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {tab === 'todo' ? (
          <MissionsScreen
            palette={palette}
            xlMode={effectiveXlMode}
            initialLoading={initialLoading}
            anomalies={displayedAnomalies}
            historyItems={historyItems}
            broadcasts={showBroadcasts ? broadcasts : []}
            dismissedBroadcastIds={dismissedBroadcastIds}
            gpsCoords={telemetry.gpsCoords}
            communeFilter={communeFilter}
            refreshing={refreshing}
            defaultSort={settings?.defaultScooterSort ?? 'priority'}
            showHistoryTab={showHistoryTab}
            onClearCommuneFilter={() => setCommuneFilter(null)}
            onDismissBroadcast={handleDismissBroadcast}
            onRefresh={() => void refreshAllOnline()}
            onOpenAnomaly={handleOpenAnomaly}
          />
        ) : null}

        {tab === 'perimeter' ? (
          <PerimeterScreen
            palette={palette}
            xlMode={effectiveXlMode}
            anomalies={displayedAnomalies}
            scope={scope}
            onSelectCommune={(com) => {
              setCommuneFilter(com);
              setTab('todo');
            }}
          />
        ) : null}

        {tab === 'map' ? (
          <MapScreen
            palette={palette}
            anomalies={displayedAnomalies}
            gpsCoords={telemetry.gpsCoords}
            gpsAccuracyM={telemetry.gpsAccuracyM}
            isOnline={telemetry.isOnline}
            requestGpsNow={telemetry.requestGpsNow}
            onOpenAnomaly={handleOpenAnomaly}
            onCreateAtLocation={(c) => {
              if (!canCreate) return;
              hapticMedium();
              setCreateCoords(c);
              setCreateOpen(true);
            }}
          />
        ) : null}

        {tab === 'profile' ? (
          <ProfileScreen
            palette={palette}
            darkMode={darkMode}
            xlMode={effectiveXlMode}
            anomalies={displayedAnomalies}
            offlineQueue={offlineQueue}
            syncingQueue={syncingQueue}
            telemetry={telemetry}
            allowXlMode={allowXlMode}
            appVersion={currentAppVersion}
            needsUpdate={needsUpdate}
            downloadingUpdate={downloadingUpdate}
            onDownloadUpdate={() => void handleDownloadApkUpdate()}
            onToggleDarkMode={onToggleDarkMode}
            onToggleXlMode={onToggleXlMode}
            onSyncQueue={() => void handleSyncQueue()}
            onRemoveQueueOp={(id) => void handleRemoveQueueOp(id)}
            onOpenGuide={() => setGuideOpen(true)}
          />
        ) : null}
      </View>

      {/* 5-slot Thumb Navigation Dock */}
      <View
        style={[
          styles.dock,
          { backgroundColor: palette.surface, borderTopColor: palette.line },
        ]}
      >
        <DockTab
          icon="list-outline"
          activeIcon="list"
          label={t('tabTodo')}
          active={tab === 'todo'}
          palette={palette}
          xlMode={effectiveXlMode}
          onPress={() => switchTab('todo')}
        />
        {showPerimeterTab ? (
          <DockTab
            icon="grid-outline"
            activeIcon="grid"
            label={t('tabPerimeter')}
            active={tab === 'perimeter'}
            palette={palette}
            xlMode={effectiveXlMode}
            onPress={() => switchTab('perimeter')}
          />
        ) : null}

        {canCreate ? (
          <Pressable
            onPress={() => {
              hapticMedium();
              setCreateCoords(telemetry.gpsCoords);
              setCreateOpen(true);
            }}
            style={[
              styles.createFab,
              { backgroundColor: palette.primarySolid },
            ]}
          >
            <Ionicons name="add" size={28} color="#ffffff" />
          </Pressable>
        ) : null}

        {showMapTab ? (
          <DockTab
            icon="map-outline"
            activeIcon="map"
            label={t('tabMap')}
            active={tab === 'map'}
            palette={palette}
            xlMode={effectiveXlMode}
            onPress={() => switchTab('map')}
          />
        ) : null}
        <DockTab
          icon="person-outline"
          activeIcon="person"
          label={t('tabProfile')}
          active={tab === 'profile'}
          palette={palette}
          xlMode={effectiveXlMode}
          onPress={() => switchTab('profile')}
        />
      </View>

      {/* Modals */}
      <CreateAnomalyModal
        visible={createOpen}
        palette={palette}
        xlMode={effectiveXlMode}
        isOnline={telemetry.isOnline}
        scope={scope}
        taxonomy={taxonomy}
        socialPages={socialPages}
        gpsCoords={telemetry.gpsCoords}
        initialCoordinates={createCoords}
        enableQuickPresets={enableQuickPresets}
        enableVoiceNotes={enableVoiceNotes}
        requestGpsNow={telemetry.requestGpsNow}
        onClose={() => setCreateOpen(false)}
        onCreatedOnline={(created) => {
          setAnomalies((prev) => {
            const next = [created, ...prev];
            void saveCachedAnomalies(next);
            return next;
          });
        }}
        onQueuedOffline={(op) => {
          setOfflineQueue((prev) => [...prev, op]);
        }}
      />

      <AnomalyDetailModal
        visible={Boolean(detailAnomaly)}
        anomaly={detailAnomaly}
        initialMode={detailMode}
        palette={palette}
        xlMode={effectiveXlMode}
        isOnline={telemetry.isOnline}
        settings={settings}
        gpsCoords={telemetry.gpsCoords}
        requestGpsNow={telemetry.requestGpsNow}
        onClose={() => setDetailAnomaly(null)}
        onUpdatedOnline={(updated) => {
          setAnomalies((prev) => {
            const next = prev.map((a) => (a.id === updated.id ? updated : a));
            void saveCachedAnomalies(next);
            return next;
          });
        }}
        onQueuedOffline={(op) => {
          setOfflineQueue((prev) => [...prev, op]);
        }}
      />

      <NotificationModal
        visible={notifOpen}
        notifications={notifications}
        unreadCount={unreadCount}
        palette={palette}
        onClose={() => setNotifOpen(false)}
        onMarkAllRead={() => void handleMarkAllNotifRead()}
        onPressNotification={(n) => void handlePressNotification(n)}
      />

      <ScooterGuideModal
        visible={guideOpen}
        palette={palette}
        onClose={() => setGuideOpen(false)}
      />

      <ForcePasswordChangeModal
        visible={Boolean(user?.mustChangePassword)}
        palette={palette}
      />
    </SafeAreaView>
  );
};

const DockTab: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
  label: string;
  active: boolean;
  palette: ReturnType<typeof getPalette>;
  xlMode: boolean;
  onPress: () => void;
}> = ({ icon, activeIcon, label, active, palette, xlMode, onPress }) => (
  <Pressable onPress={onPress} style={styles.dockTab}>
    <Ionicons
      name={active ? activeIcon : icon}
      size={22}
      color={active ? palette.primary : palette.muted}
    />
    <Text
      style={[
        styles.dockLabel,
        {
          color: active ? palette.primary : palette.muted,
          fontSize: scaleText(10.5, xlMode),
        },
      ]}
      numberOfLines={1}
    >
      {label}
    </Text>
  </Pressable>
);

export function usePersistedUiPrefs() {
  const [darkMode, setDarkMode] = useState(false);
  const [xlMode, setXlMode] = useState(false);

  useEffect(() => {
    void loadUiPreferences().then((p) => {
      setDarkMode(p.darkMode);
      setXlMode(p.xlMode);
    });
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      void saveUiPreferences({ darkMode: next, xlMode });
      return next;
    });
  }, [xlMode]);

  const toggleXlMode = useCallback(() => {
    setXlMode((prev) => {
      const next = !prev;
      void saveUiPreferences({ darkMode, xlMode: next });
      return next;
    });
  }, [darkMode]);

  return { darkMode, xlMode, toggleDarkMode, toggleXlMode };
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  brandGroup: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  smallLogo: { width: 32, height: 32, borderRadius: 8 },
  brandName: { fontSize: 14, fontWeight: '800' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 },
  statusDot: { width: 7, height: 7, borderRadius: 99 },
  statusText: { fontSize: 11, fontWeight: '700' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  queuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  queuePillText: { color: '#fff', fontSize: 11.5, fontWeight: '900' },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badgeCount: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 17,
    height: 17,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeCountText: { color: '#fff', fontSize: 9.5, fontWeight: '900' },
  dock: {
    height: 64,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 6,
  },
  dockTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 4,
  },
  dockLabel: { fontWeight: '800' },
  createFab: {
    width: 52,
    height: 52,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -16,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  remoteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  remoteBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
});
