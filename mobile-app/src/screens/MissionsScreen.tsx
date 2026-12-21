import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  DetailModalMode,
  openExternalNavigation,
} from '../components/AnomalyDetailModal';
import { MissionsSkeletonLoader } from '../components/SkeletonLoader';
import { SwipeableMissionCard } from '../components/SwipeableMissionCard';
import {
  formatDistance,
  getCurrentWeekId,
  haversineMeters,
} from '../constants/referentiel';
import { AppPalette, scaleText, touchTargetHeight } from '../constants/theme';
import { TranslationKey, useI18n } from '../context/I18nContext';
import {
  AnomalyRecord,
  FleetBroadcastRecord,
  TreatmentHistoryItem,
} from '../types/anomaly';
import { hapticLight, hapticSelection } from '../utils/haptics';

export type MissionsStage = 'captured' | 'reported' | 'treated' | 'history';

interface MissionsScreenProps {
  palette: AppPalette;
  xlMode: boolean;
  initialLoading?: boolean;
  anomalies: AnomalyRecord[];
  historyItems: TreatmentHistoryItem[];
  broadcasts: FleetBroadcastRecord[];
  dismissedBroadcastIds: number[];
  gpsCoords: { lat: number; lng: number } | null;
  communeFilter: string | null;
  refreshing: boolean;
  defaultSort: 'priority' | 'nearest';
  showHistoryTab?: boolean;
  onClearCommuneFilter: () => void;
  onDismissBroadcast: (id: number) => void;
  onRefresh: () => void;
  onOpenAnomaly: (anomaly: AnomalyRecord, mode: DetailModalMode) => void;
}

const PRIORITY_WEIGHT = { critique: 0, haute: 1, normale: 2 } as const;

export const MissionsScreen: React.FC<MissionsScreenProps> = ({
  palette,
  xlMode,
  initialLoading = false,
  anomalies,
  historyItems,
  broadcasts,
  dismissedBroadcastIds,
  gpsCoords,
  communeFilter,
  refreshing,
  defaultSort,
  showHistoryTab = true,
  onClearCommuneFilter,
  onDismissBroadcast,
  onRefresh,
  onOpenAnomaly,
}) => {
  const { isAr, t } = useI18n();
  const currentWeek = getCurrentWeekId();

  const [weekScope, setWeekScope] = useState<'current' | 'all'>('all');
  const [stage, setStage] = useState<MissionsStage>('reported');
  const [sortMode, setSortMode] = useState<'priority' | 'nearest'>(defaultSort);
  const [searchQuery, setSearchQuery] = useState('');
  const [tourIndex, setTourIndex] = useState(0);

  useEffect(() => {
    if (!showHistoryTab && stage === 'history') {
      setStage('reported');
    }
  }, [showHistoryTab, stage]);

  const visibleBroadcasts = useMemo(
    () =>
      broadcasts.filter(
        (b) => b.active && !dismissedBroadcastIds.includes(b.id)
      ),
    [broadcasts, dismissedBroadcastIds]
  );

  const scopedList = useMemo(() => {
    let list = anomalies;
    if (weekScope === 'current') {
      list = list.filter((a) => a.week === currentWeek);
    }
    if (communeFilter) {
      list = list.filter((a) => a.commune === communeFilter);
    }
    return list;
  }, [anomalies, weekScope, currentWeek, communeFilter]);

  const counts = useMemo(() => {
    let captured = 0;
    let reported = 0;
    let treated = 0;
    let rejected = 0;
    for (const a of scopedList) {
      if (a.validationStatus === 'rejete') rejected++;
      if (a.status === 'treated') {
        treated++;
      } else if (a.reportNature === 'interception') {
        captured++;
      } else {
        reported++;
      }
    }
    return {
      captured,
      reported,
      treated,
      rejected,
      total: scopedList.length,
    };
  }, [scopedList]);

  const distanceMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!gpsCoords) return map;
    for (const a of scopedList) {
      if (a.coordinates) {
        map.set(a.id, haversineMeters(gpsCoords, a.coordinates));
      }
    }
    return map;
  }, [scopedList, gpsCoords]);

  const tourQueue = useMemo(() => {
    const pending = scopedList.filter((a) => a.status !== 'treated');
    return [...pending].sort((a, b) => {
      if (a.validationStatus === 'rejete' && b.validationStatus !== 'rejete') {
        return -1;
      }
      if (b.validationStatus === 'rejete' && a.validationStatus !== 'rejete') {
        return 1;
      }
      if (gpsCoords) {
        const da = distanceMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const db = distanceMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
      }
      const pa = PRIORITY_WEIGHT[a.priority ?? 'normale'] ?? 2;
      const pb = PRIORITY_WEIGHT[b.priority ?? 'normale'] ?? 2;
      return pa - pb;
    });
  }, [scopedList, gpsCoords, distanceMap]);

  useEffect(() => {
    if (tourQueue.length === 0) {
      setTourIndex(0);
    } else if (tourIndex >= tourQueue.length) {
      setTourIndex(0);
    }
  }, [tourQueue.length, tourIndex]);

  const activeTourStop = tourQueue[tourIndex] ?? null;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = scopedList.filter((a) => {
      if (stage === 'captured') {
        if (!(a.status !== 'treated' && a.reportNature === 'interception')) {
          return false;
        }
      } else if (stage === 'reported') {
        if (!(a.status !== 'treated' && a.reportNature !== 'interception')) {
          return false;
        }
      } else if (stage === 'treated') {
        if (a.status !== 'treated') return false;
      }

      if (!q) return true;
      const haystack =
        `${a.reference} ${a.commune} ${a.location} ${a.domaineAr || ''} ${a.subTypeAr || ''} ${a.epic}`.toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (a.validationStatus === 'rejete' && b.validationStatus !== 'rejete') {
        return -1;
      }
      if (b.validationStatus === 'rejete' && a.validationStatus !== 'rejete') {
        return 1;
      }
      if (sortMode === 'nearest' && gpsCoords) {
        const da = distanceMap.get(a.id) ?? Number.MAX_SAFE_INTEGER;
        const db = distanceMap.get(b.id) ?? Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
      }
      const pa = PRIORITY_WEIGHT[a.priority ?? 'normale'] ?? 2;
      const pb = PRIORITY_WEIGHT[b.priority ?? 'normale'] ?? 2;
      return pa - pb;
    });
  }, [scopedList, stage, searchQuery, sortMode, gpsCoords, distanceMap]);

  const completionPct =
    counts.total > 0 ? Math.round((counts.treated / counts.total) * 100) : 0;

  if (initialLoading && anomalies.length === 0) {
    return (
      <View style={[styles.root, { backgroundColor: palette.canvas }]}>
        <MissionsSkeletonLoader palette={palette} />
      </View>
    );
  }

  return (
    <View style={[styles.root, { backgroundColor: palette.canvas }]}>
      {stage === 'history' ? (
        <FlatList
          data={historyItems}
          keyExtractor={(item) => String(item.id)}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={palette.primary}
            />
          }
          ListHeaderComponent={
            <MissionsHeader
              palette={palette}
              xlMode={xlMode}
              isAr={isAr}
              t={t}
              visibleBroadcasts={visibleBroadcasts}
              onDismissBroadcast={onDismissBroadcast}
              counts={counts}
              completionPct={completionPct}
              weekScope={weekScope}
              setWeekScope={setWeekScope}
              currentWeek={currentWeek}
              stage={stage}
              setStage={setStage}
              sortMode={sortMode}
              setSortMode={setSortMode}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              communeFilter={communeFilter}
              onClearCommuneFilter={onClearCommuneFilter}
              tourQueueLength={tourQueue.length}
              tourIndex={tourIndex}
              showHistoryTab={showHistoryTab}
              onStepTour={(delta) => {
                if (tourQueue.length <= 1) return;
                hapticLight();
                setTourIndex(
                  (prev) =>
                    (prev + delta + tourQueue.length) % tourQueue.length
                );
              }}
              activeTourStop={null}
              distanceMap={distanceMap}
              onOpenAnomaly={onOpenAnomaly}
            />
          }
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="time-outline" size={34} color={palette.muted} />
              <Text style={[styles.emptyText, { color: palette.muted }]}>
                {isAr
                  ? 'لا يوجد سجل معالجات مسجل بعد.'
                  : 'Aucun traitement enregistré pour le moment.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <View
              style={[
                styles.historyCard,
                { backgroundColor: palette.surface, borderColor: palette.line },
              ]}
            >
              <View style={styles.historyHead}>
                <Text
                  style={[
                    styles.refText,
                    { color: palette.primary, fontSize: scaleText(12, xlMode) },
                  ]}
                >
                  {item.reference} · {item.epic}
                </Text>
                <Text
                  style={[
                    styles.historyDate,
                    { color: palette.muted, fontSize: scaleText(11.5, xlMode) },
                  ]}
                >
                  {new Date(item.createdAt).toLocaleDateString(
                    isAr ? 'ar-DZ' : 'fr-FR'
                  )}
                </Text>
              </View>
              <Text
                style={[
                  styles.historyTitle,
                  { color: palette.ink, fontSize: scaleText(14.5, xlMode) },
                ]}
              >
                {item.commune} · {item.domaineAr || item.epic}
              </Text>
              <Text style={[styles.historyLoc, { color: palette.muted }]}>
                {item.location}
              </Text>
              {item.comment ? (
                <Text style={[styles.historyComment, { color: palette.ink }]}>
                  “{item.comment}”
                </Text>
              ) : null}
            </View>
          )}
        />
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={palette.primary}
            />
          }
          ListHeaderComponent={
            <MissionsHeader
              palette={palette}
              xlMode={xlMode}
              isAr={isAr}
              t={t}
              visibleBroadcasts={visibleBroadcasts}
              onDismissBroadcast={onDismissBroadcast}
              counts={counts}
              completionPct={completionPct}
              weekScope={weekScope}
              setWeekScope={setWeekScope}
              currentWeek={currentWeek}
              stage={stage}
              setStage={setStage}
              sortMode={sortMode}
              setSortMode={setSortMode}
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              communeFilter={communeFilter}
              onClearCommuneFilter={onClearCommuneFilter}
              tourQueueLength={tourQueue.length}
              tourIndex={tourIndex}
              showHistoryTab={showHistoryTab}
              onStepTour={(delta) => {
                if (tourQueue.length <= 1) return;
                hapticLight();
                setTourIndex(
                  (prev) =>
                    (prev + delta + tourQueue.length) % tourQueue.length
                );
              }}
              activeTourStop={activeTourStop}
              distanceMap={distanceMap}
              onOpenAnomaly={onOpenAnomaly}
            />
          }
          contentContainerStyle={styles.listPad}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons
                name="checkmark-done-circle-outline"
                size={38}
                color={palette.emerald}
              />
              <Text style={[styles.emptyText, { color: palette.muted }]}>
                {t('noAnomalies')}
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isInterception = item.reportNature === 'interception';
            const isTreated = item.status === 'treated';
            return (
              <SwipeableMissionCard
                item={item}
                distanceMeters={distanceMap.get(item.id)}
                palette={palette}
                xlMode={xlMode}
                onPress={() => onOpenAnomaly(item, 'view')}
                onSwipeNavigate={() => openExternalNavigation(item)}
                onSwipePrimaryAction={() =>
                  onOpenAnomaly(
                    item,
                    isTreated
                      ? 'view'
                      : isInterception
                        ? 'qualify'
                        : 'treat'
                  )
                }
              />
            );
          }}
        />
      )}
    </View>
  );
};

interface MissionsHeaderProps {
  palette: AppPalette;
  xlMode: boolean;
  isAr: boolean;
  t: (k: TranslationKey) => string;
  visibleBroadcasts: FleetBroadcastRecord[];
  onDismissBroadcast: (id: number) => void;
  counts: {
    captured: number;
    reported: number;
    treated: number;
    rejected: number;
    total: number;
  };
  completionPct: number;
  weekScope: 'current' | 'all';
  setWeekScope: (v: 'current' | 'all') => void;
  currentWeek: string;
  stage: MissionsStage;
  setStage: (s: MissionsStage) => void;
  sortMode: 'priority' | 'nearest';
  setSortMode: (s: 'priority' | 'nearest') => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  communeFilter: string | null;
  onClearCommuneFilter: () => void;
  tourQueueLength: number;
  tourIndex: number;
  showHistoryTab?: boolean;
  onStepTour: (delta: number) => void;
  activeTourStop: AnomalyRecord | null;
  distanceMap: Map<string, number>;
  onOpenAnomaly: (a: AnomalyRecord, mode: DetailModalMode) => void;
}

const MissionsHeader: React.FC<MissionsHeaderProps> = ({
  palette,
  xlMode,
  isAr,
  t,
  visibleBroadcasts,
  onDismissBroadcast,
  counts,
  completionPct,
  weekScope,
  setWeekScope,
  currentWeek,
  stage,
  setStage,
  sortMode,
  setSortMode,
  searchQuery,
  setSearchQuery,
  communeFilter,
  onClearCommuneFilter,
  tourQueueLength,
  tourIndex,
  showHistoryTab = true,
  onStepTour,
  activeTourStop,
  distanceMap,
  onOpenAnomaly,
}) => {
  const btnHeight = touchTargetHeight(48, xlMode);
  const controlHeight = touchTargetHeight(44, xlMode);

  return (
    <View style={styles.headerBlock}>
      {/* Targeted Fleet Broadcasts */}
      {visibleBroadcasts.map((bc) => {
        const bColor =
          bc.priority === 'urgent'
            ? palette.ruby
            : bc.priority === 'normal'
              ? palette.amber
              : palette.primary;
        return (
          <View
            key={bc.id}
            style={[
              styles.broadcastCard,
              {
                backgroundColor: palette.surface,
                borderColor: bColor,
              },
            ]}
          >
            <Ionicons name="megaphone-outline" size={20} color={bColor} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.broadcastTitle, { color: palette.ink }]}>
                {bc.title}
              </Text>
              <Text style={[styles.broadcastMsg, { color: palette.muted }]}>
                {bc.message}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                hapticLight();
                onDismissBroadcast(bc.id);
              }}
              hitSlop={10}
              style={styles.dismissBtn}
            >
              <Ionicons name="close" size={18} color={palette.muted} />
            </Pressable>
          </View>
        );
      })}

      {/* Guided Tour Focus Hero Card (High-Visibility, 1-Handed Ergonomics) */}
      <View
        style={[
          styles.tourHero,
          {
            backgroundColor: palette.surface,
            borderColor: palette.lineStrong,
          },
        ]}
      >
        {/* Sector Progress Header */}
        <View style={styles.tourTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.tourKicker, { color: palette.muted }]}>
              {isAr ? 'معدل إنجاز القطاع' : 'Avancement secteur'} ·{' '}
              <Text style={{ color: palette.ink, fontWeight: '800' }}>
                {counts.treated}/{counts.total}
              </Text>
            </Text>
            <View style={styles.progressWrap}>
              <View
                style={[
                  styles.progressTrack,
                  { backgroundColor: palette.canvasSoft },
                ]}
              >
                <View
                  style={[
                    styles.progressFill,
                    {
                      width: `${completionPct}%`,
                      backgroundColor: palette.emerald,
                    },
                  ]}
                />
              </View>
              <Text style={[styles.pctText, { color: palette.emerald }]}>
                {completionPct}%
              </Text>
            </View>
          </View>

          <View
            style={[
              styles.weekSegmented,
              {
                backgroundColor: palette.canvasSoft,
                borderColor: palette.line,
              },
            ]}
          >
            {(
              [
                { id: 'current', label: currentWeek },
                { id: 'all', label: isAr ? 'الكل' : 'Tout' },
              ] as const
            ).map((wk) => {
              const active = weekScope === wk.id;
              return (
                <Pressable
                  key={wk.id}
                  onPress={() => {
                    hapticSelection();
                    setWeekScope(wk.id);
                  }}
                  style={[
                    styles.weekSegBtn,
                    active ? { backgroundColor: palette.primarySolid } : null,
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '800',
                      color: active ? '#FFFFFF' : palette.ink,
                    }}
                    numberOfLines={1}
                  >
                    {wk.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {counts.rejected > 0 ? (
          <View
            style={[
              styles.rejectAlert,
              { backgroundColor: palette.rubyTint, borderColor: palette.ruby },
            ]}
          >
            <Ionicons name="alert-circle" size={16} color={palette.ruby} />
            <Text style={[styles.rejectAlertText, { color: palette.ruby }]}>
              {counts.rejected}{' '}
              {isAr
                ? 'ملف مرفوض يتطلب إعادة التصوير'
                : 'dossier(s) rejeté(s) à reprendre en priorité'}
            </Text>
          </View>
        ) : null}

        {activeTourStop ? (
          <View
            style={[
              styles.activeStopBox,
              { borderTopColor: palette.line },
            ]}
          >
            <View style={styles.stopHeaderRow}>
              <Text style={[styles.stopBadgeText, { color: palette.primary }]}>
                {isAr
                  ? `الجولة الميدانية · ${tourIndex + 1} / ${tourQueueLength}`
                  : `Tournée guidée · Étape ${tourIndex + 1} / ${tourQueueLength}`}
              </Text>
              {tourQueueLength > 1 ? (
                <View style={styles.stepControls}>
                  <Pressable
                    onPress={() => onStepTour(-1)}
                    style={[
                      styles.stepIconBtn,
                      {
                        backgroundColor: palette.canvasSoft,
                        borderColor: palette.line,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isAr ? 'chevron-forward' : 'chevron-back'}
                      size={18}
                      color={palette.ink}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => onStepTour(1)}
                    style={[
                      styles.stepIconBtn,
                      {
                        backgroundColor: palette.canvasSoft,
                        borderColor: palette.line,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isAr ? 'chevron-back' : 'chevron-forward'}
                      size={18}
                      color={palette.ink}
                    />
                  </Pressable>
                </View>
              ) : null}
            </View>

            <View style={styles.stopMainRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text
                  style={[
                    styles.stopTitle,
                    { color: palette.ink, fontSize: scaleText(16.5, xlMode) },
                  ]}
                  numberOfLines={1}
                >
                  {activeTourStop.commune} ·{' '}
                  {activeTourStop.domaineAr || activeTourStop.type}
                </Text>
                <Text
                  style={[
                    styles.stopAddress,
                    { color: palette.muted, fontSize: scaleText(13, xlMode) },
                  ]}
                  numberOfLines={1}
                >
                  {activeTourStop.location}
                </Text>
              </View>
              {distanceMap.has(activeTourStop.id) ? (
                <View
                  style={[
                    styles.distMetricBox,
                    {
                      backgroundColor: palette.emeraldTint,
                      borderColor: palette.emerald,
                    },
                  ]}
                >
                  <Text style={[styles.distMetricVal, { color: palette.emerald }]}>
                    {formatDistance(distanceMap.get(activeTourStop.id)!)}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={styles.tourCtaRow}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  openExternalNavigation(activeTourStop);
                }}
                style={[
                  styles.tourCtaBtn,
                  {
                    minHeight: btnHeight,
                    backgroundColor: palette.primarySolid,
                  },
                ]}
              >
                <Ionicons name="navigate" size={18} color="#FFFFFF" />
                <Text
                  style={[
                    styles.tourCtaText,
                    { fontSize: scaleText(14, xlMode) },
                  ]}
                  numberOfLines={1}
                >
                  {t('directions')}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticLight();
                  onOpenAnomaly(
                    activeTourStop,
                    activeTourStop.reportNature === 'interception'
                      ? 'qualify'
                      : 'treat'
                  );
                }}
                style={[
                  styles.tourCtaBtn,
                  {
                    minHeight: btnHeight,
                    backgroundColor:
                      activeTourStop.reportNature === 'interception'
                        ? palette.amber
                        : palette.emerald,
                  },
                ]}
              >
                <Ionicons
                  name={
                    activeTourStop.reportNature === 'interception'
                      ? 'camera'
                      : 'checkmark-done'
                  }
                  size={18}
                  color="#FFFFFF"
                />
                <Text
                  style={[
                    styles.tourCtaText,
                    { fontSize: scaleText(14, xlMode) },
                  ]}
                  numberOfLines={1}
                >
                  {activeTourStop.reportNature === 'interception'
                    ? t('captureInterception')
                    : t('treatDirectly')}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={[styles.allDoneRow, { borderTopColor: palette.line }]}>
            <Ionicons
              name="checkmark-circle"
              size={22}
              color={palette.emerald}
            />
            <Text style={[styles.allDoneText, { color: palette.emerald }]}>
              {t('allClear')}
            </Text>
          </View>
        )}
      </View>

      {/* Clean Segmented Stage Tabs */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}
      >
        {(
          [
            {
              id: 'reported',
              label: isAr
                ? `قيد التدخل (${counts.reported})`
                : `Prêts (${counts.reported})`,
            },
            {
              id: 'captured',
              label: isAr
                ? `اعتراضات (${counts.captured})`
                : `À localiser (${counts.captured})`,
            },
            {
              id: 'treated',
              label: isAr
                ? `منجزة (${counts.treated})`
                : `Clôturés (${counts.treated})`,
            },
            ...(showHistoryTab
              ? [
                  {
                    id: 'history' as MissionsStage,
                    label: t('tabMyDone'),
                  },
                ]
              : []),
          ] as { id: MissionsStage; label: string }[]
        ).map((tab) => {
          const active = stage === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                hapticSelection();
                setStage(tab.id);
              }}
              style={[
                styles.stageTab,
                {
                  minHeight: controlHeight,
                  backgroundColor: active
                    ? palette.primarySolid
                    : palette.surface,
                  borderColor: active ? palette.primarySolid : palette.line,
                },
              ]}
            >
              <Text
                style={[
                  styles.stageTabText,
                  {
                    color: active ? '#FFFFFF' : palette.ink,
                    fontSize: scaleText(13, xlMode),
                  },
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Search & Sort Controls */}
      {stage !== 'history' ? (
        <View style={styles.searchSortRow}>
          <View
            style={[
              styles.searchWrap,
              {
                minHeight: controlHeight,
                backgroundColor: palette.surface,
                borderColor: palette.line,
              },
            ]}
          >
            <Ionicons name="search" size={17} color={palette.muted} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={
                isAr
                  ? 'بحث بالبلدية، المرجع، العنوان…'
                  : 'Rechercher commune, réf, rue…'
              }
              placeholderTextColor={palette.muted}
              style={[
                styles.searchInput,
                { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
              ]}
            />
            {searchQuery ? (
              <Pressable
                onPress={() => {
                  hapticLight();
                  setSearchQuery('');
                }}
                hitSlop={8}
              >
                <Ionicons name="close-circle" size={18} color={palette.muted} />
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => {
              hapticSelection();
              setSortMode(sortMode === 'nearest' ? 'priority' : 'nearest');
            }}
            style={[
              styles.sortBtn,
              {
                minHeight: controlHeight,
                backgroundColor: palette.surface,
                borderColor: palette.line,
              },
            ]}
          >
            <Ionicons
              name={
                sortMode === 'nearest' ? 'locate-outline' : 'flame-outline'
              }
              size={17}
              color={palette.primary}
            />
            <Text
              style={[styles.sortText, { color: palette.primary }]}
              numberOfLines={1}
            >
              {sortMode === 'nearest' ? t('sortNearest') : t('sortPriority')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {communeFilter ? (
        <Pressable
          onPress={() => {
            hapticLight();
            onClearCommuneFilter();
          }}
          style={[
            styles.activeFilterPill,
            { backgroundColor: palette.primaryTint, borderColor: palette.primary },
          ]}
        >
          <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 12.5 }}>
            {isAr ? `البلدية: ${communeFilter} ✕` : `Commune : ${communeFilter} ✕`}
          </Text>
        </Pressable>
      ) : null}

      {stage !== 'history' && counts.total > 0 ? (
        <Text style={[styles.swipeHint, { color: palette.muted }]}>
          {isAr
            ? 'تلميح: اسحب أي بطاقة يميناً أو يساراً للتوجيه أو الإنهاء السريع'
            : 'Astuce : glissez une carte à gauche ou à droite pour agir vite'}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  listPad: { padding: 14, paddingBottom: 32, gap: 12 },
  headerBlock: { gap: 12, marginBottom: 2 },
  broadcastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderRadius: 16,
    padding: 13,
  },
  broadcastTitle: { fontSize: 13.5, fontWeight: '800' },
  broadcastMsg: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  dismissBtn: { minWidth: 36, minHeight: 36, alignItems: 'center', justifyContent: 'center' },
  tourHero: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 15,
    gap: 12,
  },
  tourTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tourKicker: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    marginBottom: 6,
  },
  progressWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  progressTrack: {
    flex: 1,
    height: 8,
    borderRadius: 99,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 99,
  },
  pctText: {
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  weekSegmented: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 11,
    borderWidth: 1,
    gap: 3,
  },
  weekSegBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  rejectAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  rejectAlertText: { fontSize: 12.5, fontWeight: '800', flex: 1 },
  activeStopBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    gap: 10,
  },
  stopHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stopBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  stepControls: { flexDirection: 'row', gap: 6 },
  stepIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopMainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stopTitle: { fontWeight: '800' },
  stopAddress: { fontWeight: '600' },
  distMetricBox: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  distMetricVal: {
    fontSize: 13,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  tourCtaRow: { flexDirection: 'row', gap: 10 },
  tourCtaBtn: {
    flex: 1,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  tourCtaText: { color: '#FFFFFF', fontWeight: '800' },
  allDoneRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  allDoneText: { fontSize: 13.5, fontWeight: '800' },
  stageTab: {
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageTabText: { fontWeight: '800' },
  searchSortRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchWrap: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  sortBtn: {
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sortText: { fontSize: 12.5, fontWeight: '800' },
  activeFilterPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  swipeHint: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  emptyBox: { alignItems: 'center', paddingVertical: 48, gap: 10 },
  emptyText: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  historyCard: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 4,
  },
  historyHead: { flexDirection: 'row', justifyContent: 'space-between' },
  refText: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  historyDate: { fontWeight: '600', fontVariant: ['tabular-nums'] },
  historyTitle: { fontWeight: '800' },
  historyLoc: { fontSize: 12.5 },
  historyComment: { fontSize: 13, fontStyle: 'italic', marginTop: 2 },
});
