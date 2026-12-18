import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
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
  const { user, scope, settings, sessionToken } = useAuth();
  const { isAr, t } = useI18n();
  const palette = useMemo(() => getPalette(darkMode), [darkMode]);

  const [tab, setTab] = useState<MainTab>('todo');
  const [communeFilter, setCommuneFilter] = useState<string | null>(null);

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
    } finally {
      setRefreshing(false);
    }
  }, []);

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

  const switchTab = (next: MainTab) => {
    if (tab !== next) {
      hapticSelection();
      setTab(next);
    }
  };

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
              Env Réseaux 16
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
        </View>
      </View>

      {/* Main Content */}
      <View style={{ flex: 1, backgroundColor: palette.canvas }}>
        {tab === 'todo' ? (
          <MissionsScreen
            palette={palette}
            xlMode={xlMode}
            initialLoading={initialLoading}
            anomalies={displayedAnomalies}
            historyItems={historyItems}
            broadcasts={broadcasts}
            dismissedBroadcastIds={dismissedBroadcastIds}
            gpsCoords={telemetry.gpsCoords}
            communeFilter={communeFilter}
            refreshing={refreshing}
            defaultSort={settings?.defaultScooterSort ?? 'priority'}
            onClearCommuneFilter={() => setCommuneFilter(null)}
            onDismissBroadcast={handleDismissBroadcast}
            onRefresh={() => void refreshAllOnline()}
            onOpenAnomaly={handleOpenAnomaly}
          />
        ) : null}

        {tab === 'perimeter' ? (
          <PerimeterScreen
            palette={palette}
            xlMode={xlMode}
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
            xlMode={xlMode}
            anomalies={displayedAnomalies}
            offlineQueue={offlineQueue}
            syncingQueue={syncingQueue}
            telemetry={telemetry}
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
          xlMode={xlMode}
          onPress={() => switchTab('todo')}
        />
        <DockTab
          icon="grid-outline"
          activeIcon="grid"
          label={t('tabPerimeter')}
          active={tab === 'perimeter'}
          palette={palette}
          xlMode={xlMode}
          onPress={() => switchTab('perimeter')}
        />

        <Pressable
          onPress={() => {
            if (!canCreate) {
              hapticError();
              Alert.alert(
                t('reportNew'),
                isAr
                  ? 'إنشاء البلاغات معطل من الإدارة.'
                  : 'La création directe est désactivée par l’administration.'
              );
              return;
            }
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

        <DockTab
          icon="map-outline"
          activeIcon="map"
          label={t('tabMap')}
          active={tab === 'map'}
          palette={palette}
          xlMode={xlMode}
          onPress={() => switchTab('map')}
        />
        <DockTab
          icon="person-outline"
          activeIcon="person"
          label={t('tabProfile')}
          active={tab === 'profile'}
          palette={palette}
          xlMode={xlMode}
          onPress={() => switchTab('profile')}
        />
      </View>

      {/* Modals */}
      <CreateAnomalyModal
        visible={createOpen}
        palette={palette}
        xlMode={xlMode}
        isOnline={telemetry.isOnline}
        scope={scope}
        taxonomy={taxonomy}
        socialPages={socialPages}
        gpsCoords={telemetry.gpsCoords}
        initialCoordinates={createCoords}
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
        xlMode={xlMode}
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
});
