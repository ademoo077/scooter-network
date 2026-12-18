import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CIRCONSCRIPTIONS } from '../constants/referentiel';
import { AppPalette, scaleText, touchTargetHeight } from '../constants/theme';
import { useI18n } from '../context/I18nContext';
import { AnomalyRecord, EffectiveScope } from '../types/anomaly';
import { hapticLight, hapticSelection } from '../utils/haptics';

interface PerimeterScreenProps {
  palette: AppPalette;
  xlMode: boolean;
  anomalies: AnomalyRecord[];
  scope: EffectiveScope | null;
  onSelectCommune: (commune: string) => void;
}

export const PerimeterScreen: React.FC<PerimeterScreenProps> = ({
  palette,
  xlMode,
  anomalies,
  scope,
  onSelectCommune,
}) => {
  const { isAr } = useI18n();
  const [natureFilter, setNatureFilter] = useState<
    'all' | 'signalement' | 'interception'
  >('all');

  const rows = useMemo(() => {
    const filtered = anomalies.filter((a) => {
      if (natureFilter === 'all') return true;
      if (natureFilter === 'interception') {
        return a.reportNature === 'interception';
      }
      return a.reportNature !== 'interception';
    });

    const communesSet = new Set<string>();
    if (scope && !scope.all && scope.communes.length > 0) {
      scope.communes.forEach((c) => communesSet.add(c));
    } else {
      filtered.forEach((a) => communesSet.add(a.commune));
    }

    return Array.from(communesSet)
      .map((commune) => {
        const items = filtered.filter((a) => a.commune === commune);
        const treated = items.filter((a) => a.status === 'treated').length;
        const interceptions = items.filter(
          (a) => a.status !== 'treated' && a.reportNature === 'interception'
        ).length;
        const ready = items.filter(
          (a) => a.status !== 'treated' && a.reportNature !== 'interception'
        ).length;
        const total = items.length;
        const rate = total > 0 ? Math.round((treated / total) * 100) : 0;

        let circLabel = '';
        for (const c of CIRCONSCRIPTIONS) {
          const found = c.communeDetails.find((cd) => cd.nameFr === commune);
          if (found) {
            circLabel = isAr ? c.labelAr : c.shortLabel;
            break;
          }
        }

        return {
          commune,
          circLabel,
          total,
          interceptions,
          ready,
          treated,
          rate,
        };
      })
      .sort((a, b) => b.ready + b.interceptions - (a.ready + a.interceptions));
  }, [anomalies, scope, natureFilter, isAr]);

  const filterHeight = touchTargetHeight(40, xlMode);

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: palette.canvas }]}
      contentContainerStyle={styles.content}
    >
      <Text
        style={[
          styles.title,
          { color: palette.ink, fontSize: scaleText(18, xlMode) },
        ]}
      >
        {isAr ? 'البلديات المسندة لقطاعي' : 'Communes de mon secteur'}
      </Text>

      <View
        style={[
          styles.segmentedWrap,
          { backgroundColor: palette.canvasSoft, borderColor: palette.line },
        ]}
      >
        {(
          [
            { id: 'all', fr: 'Toutes', ar: 'الكل' },
            { id: 'signalement', fr: 'Signalements', ar: 'بلاغات' },
            { id: 'interception', fr: 'Interceptions', ar: 'اعتراضات' },
          ] as const
        ).map((f) => {
          const active = natureFilter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => {
                hapticSelection();
                setNatureFilter(f.id);
              }}
              style={[
                styles.segBtn,
                { minHeight: filterHeight },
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
                style={{
                  color: active ? palette.ink : palette.muted,
                  fontSize: scaleText(12.5, xlMode),
                  fontWeight: '800',
                }}
                numberOfLines={1}
              >
                {isAr ? f.ar : f.fr}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {rows.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="map-outline" size={34} color={palette.muted} />
          <Text style={{ color: palette.muted, fontWeight: '600' }}>
            {isAr ? 'لا توجد بلديات في هذا التصنيف.' : 'Aucune commune trouvée.'}
          </Text>
        </View>
      ) : (
        rows.map((r) => (
          <Pressable
            key={r.commune}
            onPress={() => {
              hapticLight();
              onSelectCommune(r.commune);
            }}
            style={[
              styles.card,
              { backgroundColor: palette.surface, borderColor: palette.line },
            ]}
          >
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.communeName,
                    { color: palette.ink, fontSize: scaleText(16, xlMode) },
                  ]}
                >
                  {r.commune}
                </Text>
                {r.circLabel ? (
                  <Text style={[styles.circSub, { color: palette.muted }]}>
                    {r.circLabel}
                  </Text>
                ) : null}
              </View>
              <View style={styles.rateWrap}>
                <Text
                  style={[
                    styles.rateText,
                    { color: palette.primary, fontSize: scaleText(16, xlMode) },
                  ]}
                >
                  {r.rate}%
                </Text>
                <Ionicons
                  name={isAr ? 'chevron-back' : 'chevron-forward'}
                  size={18}
                  color={palette.muted}
                />
              </View>
            </View>

            <View
              style={[
                styles.track,
                { backgroundColor: palette.canvasSoft },
              ]}
            >
              <View
                style={[
                  styles.fill,
                  {
                    width: `${r.rate}%`,
                    backgroundColor: palette.emerald,
                  },
                ]}
              />
            </View>

            <Text
              style={[
                styles.statsLine,
                { color: palette.muted, fontSize: scaleText(12.5, xlMode) },
              ]}
            >
              <Text style={{ color: palette.amber, fontWeight: '800' }}>
                {r.interceptions} {isAr ? 'اعتراض' : 'interceptions'}
              </Text>
              {'  ·  '}
              <Text style={{ color: palette.ruby, fontWeight: '800' }}>
                {r.ready} {isAr ? 'قيد التدخل' : 'prêts'}
              </Text>
              {'  ·  '}
              <Text style={{ color: palette.emerald, fontWeight: '800' }}>
                {r.treated} {isAr ? 'منجزة' : 'clôturés'}
              </Text>
            </Text>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 34 },
  title: { fontWeight: '800' },
  segmentedWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  empty: { alignItems: 'center', paddingVertical: 50, gap: 8 },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 15,
    gap: 11,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  communeName: { fontWeight: '800' },
  circSub: { fontSize: 12.5, marginTop: 2, fontWeight: '600' },
  rateWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rateText: { fontWeight: '900', fontVariant: ['tabular-nums'] },
  track: {
    height: 8,
    borderRadius: 99,
    overflow: 'hidden',
  },
  fill: { height: '100%' },
  statsLine: {
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  },
});
