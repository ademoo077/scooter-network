import { Ionicons } from '@expo/vector-icons';
import React, { useRef, useState } from 'react';
import {
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AppPalette } from '../constants/theme';
import { useI18n } from '../context/I18nContext';
import { hapticLight, hapticSelection } from '../utils/haptics';
import { AuthPhoto } from './AuthPhoto';

interface BeforeAfterSliderProps {
  beforeUri?: string | null;
  afterUri?: string | null;
  palette: AppPalette;
  height?: number;
}

type ViewMode = 'compare' | 'avant' | 'apres';

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUri,
  afterUri,
  palette,
  height = 240,
}) => {
  const { isAr, t } = useI18n();
  const hasBefore = Boolean(beforeUri);
  const hasAfter = Boolean(afterUri);
  const bothAvailable = hasBefore && hasAfter;

  const [mode, setMode] = useState<ViewMode>(
    bothAvailable ? 'compare' : hasAfter ? 'apres' : 'avant'
  );
  const [containerWidth, setContainerWidth] = useState<number>(320);
  const [splitRatio, setSplitRatio] = useState<number>(0.5);

  const ratioRef = useRef(0.5);
  const startRatioRef = useRef(0.5);
  const widthRef = useRef(320);
  const edgeNotifiedRef = useRef<'left' | 'right' | null>(null);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        startRatioRef.current = ratioRef.current;
        edgeNotifiedRef.current = null;
        hapticSelection();
      },
      onPanResponderMove: (_, gs) => {
        const w = Math.max(120, widthRef.current);
        const next = Math.max(
          0.04,
          Math.min(0.96, startRatioRef.current + gs.dx / w)
        );
        ratioRef.current = next;
        setSplitRatio(next);
        if (next <= 0.06 && edgeNotifiedRef.current !== 'left') {
          edgeNotifiedRef.current = 'left';
          hapticLight();
        } else if (next >= 0.94 && edgeNotifiedRef.current !== 'right') {
          edgeNotifiedRef.current = 'right';
          hapticLight();
        } else if (next > 0.12 && next < 0.88) {
          edgeNotifiedRef.current = null;
        }
      },
    })
  ).current;

  const effectiveMode: ViewMode = bothAvailable
    ? mode
    : hasAfter
      ? 'apres'
      : 'avant';

  const handleX = Math.round(containerWidth * splitRatio);

  return (
    <View style={styles.wrapper}>
      {bothAvailable ? (
        <View
          style={[
            styles.modeSegmented,
            { backgroundColor: palette.canvasSoft, borderColor: palette.line },
          ]}
        >
          {(
            [
              { id: 'compare', label: isAr ? 'مقارنة' : 'Comparateur' },
              { id: 'avant', label: t('photoBefore') },
              { id: 'apres', label: t('photoAfter') },
            ] as { id: ViewMode; label: string }[]
          ).map((item) => {
            const active = effectiveMode === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => {
                  hapticSelection();
                  setMode(item.id);
                }}
                style={[
                  styles.segBtn,
                  active
                    ? {
                        backgroundColor: palette.surface,
                        borderColor: palette.line,
                        borderWidth: 1,
                      }
                    : null,
                ]}
              >
                <Text
                  style={[
                    styles.segText,
                    { color: active ? palette.ink : palette.muted },
                  ]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {effectiveMode === 'compare' && bothAvailable ? (
        <View
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0) {
              widthRef.current = w;
              setContainerWidth(w);
            }
          }}
          style={[
            styles.viewport,
            {
              height,
              borderColor: palette.line,
              direction: 'ltr',
            },
          ]}
          {...panResponder.panHandlers}
        >
          {/* Base Layer: Photo APRÈS */}
          <AuthPhoto
            uri={afterUri}
            palette={palette}
            containerStyle={StyleSheet.absoluteFill}
          />

          {/* Top Clipped Layer: Photo AVANT */}
          <View
            style={[
              styles.clipBefore,
              { width: handleX },
            ]}
          >
            <AuthPhoto
              uri={beforeUri}
              palette={palette}
              containerStyle={{ width: containerWidth, height }}
            />
          </View>

          {/* High-contrast Scrim Labels */}
          <View style={[styles.scrimBadge, styles.scrimLeft]}>
            <Text style={styles.scrimText}>{t('photoBefore')}</Text>
          </View>
          <View
            style={[
              styles.scrimBadge,
              styles.scrimRight,
              { backgroundColor: 'rgba(4, 120, 87, 0.88)' },
            ]}
          >
            <Text style={styles.scrimText}>{t('photoAfter')}</Text>
          </View>

          {/* Vertical Divider & Draggable Knob */}
          <View
            pointerEvents="none"
            style={[styles.dividerWrap, { left: handleX - 20 }]}
          >
            <View style={styles.dividerLine} />
            <View
              style={[
                styles.knob,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.primarySolid,
                },
              ]}
            >
              <Ionicons
                name="swap-horizontal"
                size={18}
                color={palette.primarySolid}
              />
            </View>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.viewport,
            { height, borderColor: palette.line },
          ]}
        >
          <AuthPhoto
            uri={effectiveMode === 'apres' ? afterUri : beforeUri}
            palette={palette}
            containerStyle={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.scrimBadge,
              styles.scrimLeft,
              effectiveMode === 'apres'
                ? { backgroundColor: 'rgba(4, 120, 87, 0.88)' }
                : null,
            ]}
          >
            <Text style={styles.scrimText}>
              {effectiveMode === 'apres' ? t('photoAfter') : t('photoBefore')}
            </Text>
          </View>
        </View>
      )}

      {bothAvailable && effectiveMode === 'compare' ? (
        <Text style={[styles.helperHint, { color: palette.muted }]}>
          {isAr
            ? 'اسحب المؤشر يميناً ويساراً للمقارنة بين قبل وبعد'
            : 'Glissez le curseur horizontalement pour comparer Avant / Après'}
        </Text>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  modeSegmented: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  segText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  viewport: {
    width: '100%',
    borderRadius: 16,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  clipBefore: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    overflow: 'hidden',
  },
  scrimBadge: {
    position: 'absolute',
    bottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(10, 22, 40, 0.82)',
  },
  scrimLeft: {
    left: 10,
  },
  scrimRight: {
    right: 10,
  },
  scrimText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '800',
  },
  dividerWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dividerLine: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2.5,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 0 },
  },
  knob: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
  },
  helperHint: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
  },
});
