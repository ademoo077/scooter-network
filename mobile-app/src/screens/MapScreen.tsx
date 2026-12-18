import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Circle, Marker, LongPressEvent } from 'react-native-maps';
import {
  ALGIERS_CENTER,
  formatDistance,
  haversineMeters,
} from '../constants/referentiel';
import { AppPalette } from '../constants/theme';
import { useI18n } from '../context/I18nContext';
import { AnomalyRecord } from '../types/anomaly';
import { GeoSearchResult, mobileApi } from '../utils/api';
import { hapticLight, hapticMedium, hapticSelection } from '../utils/haptics';
import {
  DetailModalMode,
  openExternalNavigation,
} from '../components/AnomalyDetailModal';

interface MapScreenProps {
  palette: AppPalette;
  anomalies: AnomalyRecord[];
  gpsCoords: { lat: number; lng: number } | null;
  gpsAccuracyM: number | null;
  isOnline: boolean;
  requestGpsNow: () => Promise<{ lat: number; lng: number } | null>;
  onOpenAnomaly: (a: AnomalyRecord, mode: DetailModalMode) => void;
  onCreateAtLocation: (coords: { lat: number; lng: number }) => void;
}

type MapFilter = 'todo' | 'interception' | 'signalement' | 'treated' | 'all';

export const MapScreen: React.FC<MapScreenProps> = ({
  palette,
  anomalies,
  gpsCoords,
  gpsAccuracyM,
  isOnline,
  requestGpsNow,
  onOpenAnomaly,
  onCreateAtLocation,
}) => {
  const { isAr, t } = useI18n();
  const mapRef = useRef<MapView | null>(null);

  const [filter, setFilter] = useState<MapFilter>('todo');
  const [mapType, setMapType] = useState<'standard' | 'hybrid'>('standard');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [geoQuery, setGeoQuery] = useState('');
  const [geoResults, setGeoResults] = useState<GeoSearchResult[]>([]);
  const [searchingGeo, setSearchingGeo] = useState(false);

  const geoAnomalies = useMemo(() => {
    return anomalies.filter((a) => {
      if (!a.coordinates) return false;
      if (filter === 'all') return true;
      if (filter === 'treated') return a.status === 'treated';
      if (filter === 'interception') {
        return a.status !== 'treated' && a.reportNature === 'interception';
      }
      if (filter === 'signalement') {
        return a.status !== 'treated' && a.reportNature !== 'interception';
      }
      return a.status !== 'treated';
    });
  }, [anomalies, filter]);

  const selectedAnomaly = useMemo(
    () => geoAnomalies.find((a) => a.id === selectedId) ?? null,
    [geoAnomalies, selectedId]
  );

  const recenterUser = async () => {
    hapticLight();
    const pos = gpsCoords ?? (await requestGpsNow());
    if (pos && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: pos.lat,
          longitude: pos.lng,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        },
        400
      );
    }
  };

  const focusNextNearest = () => {
    hapticSelection();
    const pending = anomalies.filter((a) => a.status !== 'treated' && a.coordinates);
    if (pending.length === 0) return;
    const origin = gpsCoords ?? {
      lat: ALGIERS_CENTER.latitude,
      lng: ALGIERS_CENTER.longitude,
    };
    const nearest = [...pending].sort((a, b) => {
      const da = haversineMeters(origin, a.coordinates!);
      const db = haversineMeters(origin, b.coordinates!);
      return da - db;
    })[0];
    if (nearest?.coordinates && mapRef.current) {
      setSelectedId(nearest.id);
      mapRef.current.animateToRegion(
        {
          latitude: nearest.coordinates.lat,
          longitude: nearest.coordinates.lng,
          latitudeDelta: 0.012,
          longitudeDelta: 0.012,
        },
        450
      );
    }
  };

  const handleSearchGeo = async () => {
    if (!isOnline || geoQuery.trim().length < 2) return;
    setSearchingGeo(true);
    try {
      const res = await mobileApi.searchGeo(geoQuery.trim());
      setGeoResults(res);
    } catch {
      setGeoResults([]);
    } finally {
      setSearchingGeo(false);
    }
  };

  const handleSelectGeoResult = (r: GeoSearchResult) => {
    hapticLight();
    const lat = Number(r.lat);
    const lng = Number(r.lon);
    setGeoResults([]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && mapRef.current) {
      mapRef.current.animateToRegion(
        {
          latitude: lat,
          longitude: lng,
          latitudeDelta: 0.015,
          longitudeDelta: 0.015,
        },
        450
      );
    }
  };

  const handleLongPressMap = (e: LongPressEvent) => {
    hapticMedium();
    const { latitude, longitude } = e.nativeEvent.coordinate;
    onCreateAtLocation({ lat: latitude, lng: longitude });
  };

  const markerColor = (a: AnomalyRecord) => {
    if (a.status === 'treated') return '#047857';
    if (a.reportNature === 'interception' || a.status === 'in_progress') {
      return '#B45309';
    }
    return '#BE123C';
  };

  return (
    <View style={styles.root}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        mapType={mapType}
        initialRegion={{
          latitude: gpsCoords?.lat ?? ALGIERS_CENTER.latitude,
          longitude: gpsCoords?.lng ?? ALGIERS_CENTER.longitude,
          latitudeDelta: 0.075,
          longitudeDelta: 0.075,
        }}
        onPress={() => setSelectedId(null)}
        onLongPress={handleLongPressMap}
      >
        {gpsCoords ? (
          <>
            <Circle
              center={{ latitude: gpsCoords.lat, longitude: gpsCoords.lng }}
              radius={Math.max(25, Math.min(250, gpsAccuracyM ?? 40))}
              fillColor="rgba(11, 58, 143, 0.14)"
              strokeColor="rgba(11, 58, 143, 0.55)"
              strokeWidth={1.5}
            />
            <Marker
              coordinate={{
                latitude: gpsCoords.lat,
                longitude: gpsCoords.lng,
              }}
              pinColor="#0B3A8F"
              title={t('myPosition')}
            />
          </>
        ) : null}

        {geoAnomalies.map((a) => (
          <Marker
            key={a.id}
            coordinate={{
              latitude: a.coordinates!.lat,
              longitude: a.coordinates!.lng,
            }}
            pinColor={markerColor(a)}
            onPress={() => {
              hapticLight();
              setSelectedId(a.id);
            }}
          />
        ))}
      </MapView>

      {/* Top search & filters */}
      <View style={styles.topOverlay}>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Ionicons name="search" size={16} color={palette.muted} />
          <TextInput
            value={geoQuery}
            onChangeText={setGeoQuery}
            onSubmitEditing={handleSearchGeo}
            returnKeyType="search"
            placeholder={
              isAr ? 'ابحث عن حي أو شارع…' : 'Chercher rue, quartier (Alger)…'
            }
            placeholderTextColor={palette.muted}
            style={[styles.searchInput, { color: palette.ink }]}
          />
          {searchingGeo ? (
            <ActivityIndicator size="small" color={palette.primary} />
          ) : geoQuery ? (
            <Pressable
              onPress={() => {
                setGeoQuery('');
                setGeoResults([]);
              }}
            >
              <Ionicons name="close-circle" size={18} color={palette.muted} />
            </Pressable>
          ) : null}
        </View>

        {geoResults.length > 0 ? (
          <View
            style={[
              styles.resultsCard,
              { backgroundColor: palette.surface, borderColor: palette.line },
            ]}
          >
            {geoResults.slice(0, 4).map((res) => (
              <Pressable
                key={String(res.place_id)}
                onPress={() => handleSelectGeoResult(res)}
                style={[styles.resultRow, { borderBottomColor: palette.line }]}
              >
                <Text
                  style={{ color: palette.ink, fontSize: 12.5 }}
                  numberOfLines={1}
                >
                  📍 {res.display_name}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6 }}
        >
          {(
            [
              { id: 'todo', fr: 'À traiter', ar: 'للمعالجة' },
              { id: 'signalement', fr: 'Signalements', ar: 'بلاغات' },
              { id: 'interception', fr: 'Interceptions', ar: 'اعتراضات' },
              { id: 'treated', fr: 'Traitées', ar: 'منجزة' },
              { id: 'all', fr: 'Toutes', ar: 'الكل' },
            ] as { id: MapFilter; fr: string; ar: string }[]
          ).map((f) => {
            const active = filter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => {
                  hapticSelection();
                  setFilter(f.id);
                }}
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: active
                      ? palette.primarySolid
                      : palette.surface,
                    borderColor: active ? palette.primarySolid : palette.line,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? '#fff' : palette.ink,
                    fontSize: 12,
                    fontWeight: '800',
                  }}
                >
                  {isAr ? f.ar : f.fr}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Map Floating Controls */}
      <View style={styles.sideControls}>
        <Pressable
          onPress={recenterUser}
          style={[
            styles.roundBtn,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Ionicons name="locate" size={20} color={palette.primary} />
        </Pressable>
        <Pressable
          onPress={() => {
            hapticSelection();
            setMapType((m) => (m === 'standard' ? 'hybrid' : 'standard'));
          }}
          style={[
            styles.roundBtn,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Ionicons name="layers-outline" size={20} color={palette.ink} />
        </Pressable>
        <Pressable
          onPress={focusNextNearest}
          style={[
            styles.roundBtn,
            { backgroundColor: palette.emerald, borderColor: palette.emerald },
          ]}
        >
          <Ionicons name="flash-outline" size={20} color="#fff" />
        </Pressable>
      </View>

      {/* Hint or Selected Anomaly Sheet */}
      {selectedAnomaly ? (
        <View
          style={[
            styles.bottomCard,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <View style={styles.bottomHead}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.primary, fontSize: 11.5, fontWeight: '800' }}>
                {selectedAnomaly.reference} · {selectedAnomaly.epic}
              </Text>
              <Text style={{ color: palette.ink, fontSize: 15, fontWeight: '800' }}>
                {selectedAnomaly.commune} ·{' '}
                {selectedAnomaly.domaineAr || selectedAnomaly.type}
              </Text>
              <Text
                style={{
                  color: palette.muted,
                  fontSize: 12,
                  fontVariant: ['tabular-nums'],
                }}
                numberOfLines={1}
              >
                📍 {selectedAnomaly.location}
                {gpsCoords && selectedAnomaly.coordinates
                  ? ` (${formatDistance(
                      haversineMeters(gpsCoords, selectedAnomaly.coordinates)
                    )})`
                  : ''}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                hapticLight();
                setSelectedId(null);
              }}
              hitSlop={8}
            >
              <Ionicons name="close" size={20} color={palette.muted} />
            </Pressable>
          </View>

          <View style={styles.bottomActions}>
            <Pressable
              onPress={() => {
                hapticLight();
                openExternalNavigation(selectedAnomaly);
              }}
              style={[
                styles.bottomBtn,
                { backgroundColor: palette.canvasSoft },
              ]}
            >
              <Ionicons name="navigate-outline" size={16} color={palette.primary} />
              <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 12.5 }}>
                {t('directions')}
              </Text>
            </Pressable>
            {selectedAnomaly.status !== 'treated' ? (
              <Pressable
                onPress={() => {
                  hapticLight();
                  onOpenAnomaly(
                    selectedAnomaly,
                    selectedAnomaly.reportNature === 'interception'
                      ? 'qualify'
                      : 'treat'
                  );
                }}
                style={[
                  styles.bottomBtn,
                  {
                    backgroundColor:
                      selectedAnomaly.reportNature === 'interception'
                        ? palette.amber
                        : palette.emerald,
                  },
                ]}
              >
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12.5 }}>
                  {selectedAnomaly.reportNature === 'interception'
                    ? t('captureInterception')
                    : t('treatDirectly')}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                hapticLight();
                onOpenAnomaly(selectedAnomaly, 'view');
              }}
              style={[
                styles.bottomBtn,
                { backgroundColor: palette.primarySolid },
              ]}
            >
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12.5 }}>
                {isAr ? 'فتح' : 'Ouvrir'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View
          style={[
            styles.tipBanner,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Text
            style={{
              color: palette.muted,
              fontSize: 11.5,
              fontWeight: '700',
              fontVariant: ['tabular-nums'],
            }}
          >
            {isAr
              ? `${geoAnomalies.length} نقطة على الخريطة · اضغط مطولاً للإبلاغ في موقع محدد`
              : `${geoAnomalies.length} point(s) affiché(s) · Appui long pour signaler ici`}
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  topOverlay: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    gap: 8,
  },
  searchBox: {
    height: 42,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    gap: 8,
    elevation: 2,
  },
  searchInput: { flex: 1, fontSize: 13.5 },
  resultsCard: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
  },
  resultRow: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  sideControls: {
    position: 'absolute',
    right: 12,
    top: 120,
    gap: 8,
  },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 99,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  bottomCard: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    borderRadius: 18,
    borderWidth: 1,
    padding: 13,
    gap: 10,
    elevation: 5,
  },
  bottomHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bottomActions: { flexDirection: 'row', gap: 8 },
  bottomBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  tipBanner: {
    position: 'absolute',
    alignSelf: 'center',
    bottom: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
});
