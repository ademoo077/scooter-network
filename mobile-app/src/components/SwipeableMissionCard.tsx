import { Ionicons } from '@expo/vector-icons';
import React, { useRef } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CIRCONSCRIPTIONS, formatDistance } from '../constants/referentiel';
import { AppPalette, scaleText, touchTargetHeight } from '../constants/theme';
import { useI18n } from '../context/I18nContext';
import { AnomalyRecord } from '../types/anomaly';
import { hapticLight, hapticMedium } from '../utils/haptics';
import { AuthPhoto } from './AuthPhoto';

interface SwipeableMissionCardProps {
  item: AnomalyRecord;
  distanceMeters?: number;
  palette: AppPalette;
  xlMode: boolean;
  onPress: () => void;
  onSwipeNavigate: () => void;
  onSwipePrimaryAction: () => void;
}

const SWIPE_THRESHOLD = 66;
const MAX_SWIPE = 104;

export const SwipeableMissionCard: React.FC<SwipeableMissionCardProps> = ({
  item,
  distanceMeters,
  palette,
  xlMode,
  onPress,
  onSwipeNavigate,
  onSwipePrimaryAction,
}) => {
  const { isAr, t } = useI18n();
  const translateX = useRef(new Animated.Value(0)).current;
  const pressScale = useRef(new Animated.Value(1)).current;
  const thresholdCrossedRef = useRef<'left' | 'right' | null>(null);

  const isInterception = item.reportNature === 'interception';
  const isTreated = item.status === 'treated';
  const isRejected = item.validationStatus === 'rejete';

  const thumb =
    item.photosApres?.[0]?.url ||
    item.photoAfter ||
    item.photosAvant?.[0]?.url ||
    item.photoBefore;

  const circ = CIRCONSCRIPTIONS.find((c) => c.id === item.circonscription);

  const prioLabel =
    item.priority === 'critique'
      ? isAr
        ? 'حرجة'
        : 'Critique'
      : item.priority === 'haute'
        ? isAr
          ? 'عالية'
          : 'Haute'
        : isAr
          ? 'عادية'
          : 'Normale';

  const prioColor =
    item.priority === 'critique'
      ? palette.ruby
      : item.priority === 'haute'
        ? palette.amber
        : palette.emerald;

  const primaryColor = isTreated
    ? palette.primarySolid
    : isInterception
      ? palette.amber
      : palette.emerald;

  const primaryLabel = isTreated
    ? isAr
      ? 'معاينة'
      : 'Voir'
    : isInterception
      ? t('captureInterception')
      : t('treatDirectly');

  const primaryIcon: keyof typeof Ionicons.glyphMap = isTreated
    ? 'eye-outline'
    : isInterception
      ? 'camera-outline'
      : 'checkmark-done-outline';

  const resetSpring = () => {
    Animated.spring(translateX, {
      toValue: 0,
      useNativeDriver: true,
      tension: 110,
      friction: 14,
    }).start();
  };

  // In RTL (Arabic), mirror left/right swipe actions so directional thumb muscle memory feels natural
  const leftRevealIsNav = !isAr;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gs) =>
        Math.abs(gs.dx) > 12 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.45,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        thresholdCrossedRef.current = null;
      },
      onPanResponderMove: (_, gs) => {
        const clamped = Math.max(-MAX_SWIPE, Math.min(MAX_SWIPE, gs.dx));
        translateX.setValue(clamped);

        if (clamped >= SWIPE_THRESHOLD && thresholdCrossedRef.current !== 'right') {
          thresholdCrossedRef.current = 'right';
          hapticMedium();
        } else if (
          clamped <= -SWIPE_THRESHOLD &&
          thresholdCrossedRef.current !== 'left'
        ) {
          thresholdCrossedRef.current = 'left';
          hapticMedium();
        } else if (Math.abs(clamped) < SWIPE_THRESHOLD - 10) {
          thresholdCrossedRef.current = null;
        }
      },
      onPanResponderRelease: (_, gs) => {
        if (gs.dx >= SWIPE_THRESHOLD) {
          resetSpring();
          if (leftRevealIsNav) {
            onSwipeNavigate();
          } else {
            onSwipePrimaryAction();
          }
          return;
        }
        if (gs.dx <= -SWIPE_THRESHOLD) {
          resetSpring();
          if (leftRevealIsNav) {
            onSwipePrimaryAction();
          } else {
            onSwipeNavigate();
          }
          return;
        }
        resetSpring();
      },
      onPanResponderTerminate: () => {
        resetSpring();
      },
    })
  ).current;

  const leftAction = leftRevealIsNav
    ? {
        bg: palette.primarySolid,
        icon: 'navigate-outline' as const,
        label: t('directions'),
      }
    : {
        bg: primaryColor,
        icon: primaryIcon,
        label: primaryLabel,
      };

  const rightAction = leftRevealIsNav
    ? {
        bg: primaryColor,
        icon: primaryIcon,
        label: primaryLabel,
      }
    : {
        bg: palette.primarySolid,
        icon: 'navigate-outline' as const,
        label: t('directions'),
      };

  const btnMinHeight = touchTargetHeight(44, xlMode);

  return (
    <View style={styles.outerWrap}>
      {/* Background Swipe Action Reveals */}
      <View
        style={[
          styles.actionsBackdrop,
          { borderColor: palette.line },
        ]}
      >
        <View style={[styles.revealSide, { backgroundColor: leftAction.bg }]}>
          <Ionicons name={leftAction.icon} size={20} color="#FFFFFF" />
          <Text style={styles.revealText} numberOfLines={1}>
            {leftAction.label}
          </Text>
        </View>
        <View
          style={[
            styles.revealSide,
            styles.revealRight,
            { backgroundColor: rightAction.bg },
          ]}
        >
          <Text style={styles.revealText} numberOfLines={1}>
            {rightAction.label}
          </Text>
          <Ionicons name={rightAction.icon} size={20} color="#FFFFFF" />
        </View>
      </View>

      {/* Foreground Card */}
      <Animated.View
        style={[
          {
            transform: [{ translateX }, { scale: pressScale }],
          },
        ]}
        {...panResponder.panHandlers}
      >
        <Pressable
          onPressIn={() => {
            Animated.timing(pressScale, {
              toValue: 0.985,
              duration: 90,
              useNativeDriver: true,
            }).start();
          }}
          onPressOut={() => {
            Animated.spring(pressScale, {
              toValue: 1,
              useNativeDriver: true,
              tension: 180,
              friction: 16,
            }).start();
          }}
          onPress={() => {
            hapticLight();
            onPress();
          }}
          style={[
            styles.card,
            {
              backgroundColor: palette.surface,
              borderColor: isRejected ? palette.ruby : palette.line,
              borderWidth: isRejected ? 1.5 : 1,
            },
          ]}
        >
          <View style={styles.cardRow}>
            <AuthPhoto
              uri={thumb}
              palette={palette}
              containerStyle={styles.thumb}
            />

            <View style={styles.metaCol}>
              {/* Zero-pill clean typographic metadata line */}
              <View style={styles.metaLine}>
                <Text
                  style={[
                    styles.metaRef,
                    { color: palette.primary, fontSize: scaleText(12, xlMode) },
                  ]}
                  numberOfLines={1}
                >
                  {item.reference} · {item.epic}
                </Text>
                {distanceMeters !== undefined ? (
                  <Text
                    style={[
                      styles.distanceText,
                      {
                        color: palette.emerald,
                        fontSize: scaleText(12, xlMode),
                      },
                    ]}
                  >
                    {formatDistance(distanceMeters)}
                  </Text>
                ) : null}
              </View>

              <Text
                style={[
                  styles.headline,
                  { color: palette.ink, fontSize: scaleText(15, xlMode) },
                ]}
                numberOfLines={1}
              >
                {item.commune} · {isAr ? circ?.labelAr : circ?.shortLabel}
              </Text>

              <Text
                style={[
                  styles.domainLine,
                  { color: palette.muted, fontSize: scaleText(12.5, xlMode) },
                ]}
                numberOfLines={1}
              >
                {item.domaineAr || item.type} ·{' '}
                <Text style={{ color: prioColor, fontWeight: '800' }}>
                  {prioLabel}
                </Text>
              </Text>

              <Text
                style={[
                  styles.locLine,
                  { color: palette.muted, fontSize: scaleText(12, xlMode) },
                ]}
                numberOfLines={1}
              >
                {item.location}
              </Text>
            </View>
          </View>

          {isRejected ? (
            <View
              style={[
                styles.rejectBanner,
                { backgroundColor: palette.rubyTint, borderColor: palette.ruby },
              ]}
            >
              <Ionicons name="alert-circle" size={16} color={palette.ruby} />
              <Text style={[styles.rejectText, { color: palette.ruby }]}>
                {isAr
                  ? 'مرفوضة — يرجى إعادة المعالجة'
                  : 'Rejetée par le Chef · reprise requise'}
              </Text>
            </View>
          ) : null}

          <View style={styles.cardFooter}>
            <Pressable
              onPress={() => {
                hapticLight();
                onSwipeNavigate();
              }}
              style={[
                styles.actionBtn,
                {
                  minHeight: btnMinHeight,
                  backgroundColor: palette.canvasSoft,
                  borderColor: palette.line,
                },
              ]}
            >
              <Ionicons
                name="navigate-outline"
                size={16}
                color={palette.primary}
              />
              <Text
                style={[
                  styles.actionBtnText,
                  { color: palette.primary, fontSize: scaleText(13, xlMode) },
                ]}
                numberOfLines={1}
              >
                {t('directions')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                hapticLight();
                onSwipePrimaryAction();
              }}
              style={[
                styles.actionBtn,
                {
                  minHeight: btnMinHeight,
                  backgroundColor: primaryColor,
                  borderColor: primaryColor,
                },
              ]}
            >
              <Ionicons name={primaryIcon} size={16} color="#FFFFFF" />
              <Text
                style={[
                  styles.actionBtnText,
                  { color: '#FFFFFF', fontSize: scaleText(13, xlMode) },
                ]}
                numberOfLines={1}
              >
                {primaryLabel}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrap: {
    position: 'relative',
    borderRadius: 18,
  },
  actionsBackdrop: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
  },
  revealSide: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    gap: 8,
  },
  revealRight: {
    justifyContent: 'flex-end',
  },
  revealText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  card: {
    borderRadius: 18,
    padding: 14,
    gap: 12,
  },
  cardRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  thumb: {
    width: 74,
    height: 74,
    borderRadius: 12,
  },
  metaCol: {
    flex: 1,
    gap: 3,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  metaRef: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  distanceText: {
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  headline: {
    fontWeight: '800',
  },
  domainLine: {
    fontWeight: '600',
  },
  locLine: {
    fontWeight: '500',
  },
  rejectBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  rejectText: {
    fontSize: 12,
    fontWeight: '800',
  },
  cardFooter: {
    flexDirection: 'row',
    gap: 10,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 6,
  },
  actionBtnText: {
    fontWeight: '800',
  },
});
