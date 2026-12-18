import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { AppPalette } from '../constants/theme';

interface SkeletonLoaderProps {
  palette: AppPalette;
}

export const MissionsSkeletonLoader: React.FC<SkeletonLoaderProps> = ({
  palette,
}) => {
  const pulse = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.95,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 650,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const blockStyle = {
    backgroundColor: palette.skeletonBase,
    opacity: pulse,
  };

  return (
    <View style={styles.container}>
      {/* Guided Tour Hero Skeleton */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: palette.surface, borderColor: palette.line },
        ]}
      >
        <View style={styles.heroTop}>
          <View style={{ flex: 1, gap: 8 }}>
            <Animated.View style={[styles.lineShort, blockStyle]} />
            <Animated.View style={[styles.lineTitle, blockStyle]} />
            <Animated.View style={[styles.lineMedium, blockStyle]} />
          </View>
          <Animated.View style={[styles.circleMetric, blockStyle]} />
        </View>
        <View style={styles.heroActions}>
          <Animated.View style={[styles.ctaBox, blockStyle]} />
          <Animated.View style={[styles.ctaBox, blockStyle]} />
        </View>
      </View>

      {/* Filter Bar Skeleton */}
      <View style={styles.filterRow}>
        <Animated.View style={[styles.chipSkel, blockStyle]} />
        <Animated.View style={[styles.chipSkel, blockStyle]} />
        <Animated.View style={[styles.chipSkel, blockStyle]} />
      </View>

      {/* List Card Skeletons */}
      {[0, 1, 2, 3].map((idx) => (
        <View
          key={idx}
          style={[
            styles.itemCard,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Animated.View style={[styles.thumb, blockStyle]} />
          <View style={{ flex: 1, gap: 8 }}>
            <Animated.View style={[styles.lineShort, blockStyle]} />
            <Animated.View style={[styles.lineTitle, blockStyle]} />
            <Animated.View style={[styles.lineMedium, blockStyle]} />
          </View>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 14,
    gap: 12,
  },
  heroCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 14,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  circleMetric: {
    width: 60,
    height: 60,
    borderRadius: 30,
  },
  heroActions: {
    flexDirection: 'row',
    gap: 10,
  },
  ctaBox: {
    flex: 1,
    height: 46,
    borderRadius: 12,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  chipSkel: {
    width: 96,
    height: 36,
    borderRadius: 10,
  },
  itemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
  },
  lineShort: {
    width: '42%',
    height: 11,
    borderRadius: 6,
  },
  lineTitle: {
    width: '82%',
    height: 15,
    borderRadius: 7,
  },
  lineMedium: {
    width: '64%',
    height: 12,
    borderRadius: 6,
  },
});
