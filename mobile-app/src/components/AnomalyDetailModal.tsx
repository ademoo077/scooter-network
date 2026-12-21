import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import MapView, { Marker, MapPressEvent } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ALGIERS_CENTER,
  CIRCONSCRIPTIONS,
  QUICK_TREATMENT_PRESETS,
} from '../constants/referentiel';
import { AppPalette, scaleText, touchTargetHeight } from '../constants/theme';
import { useI18n } from '../context/I18nContext';
import {
  AnomalyEventRecord,
  AnomalyRecord,
  AnomalyStatus,
  AppSettings,
} from '../types/anomaly';
import { isOfflineNetworkError, mobileApi } from '../utils/api';
import {
  hapticError,
  hapticLight,
  hapticMedium,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';
import {
  capturePhotoFromCamera,
  PickedFieldPhoto,
  pickPhotoFromLibrary,
} from '../utils/imageHelpers';
import {
  enqueueOfflineOp,
  makeLocalOpId,
  OfflineOp,
} from '../utils/offlineStorage';
import { AuthPhoto } from './AuthPhoto';
import { BeforeAfterSlider } from './BeforeAfterSlider';

export type DetailModalMode = 'view' | 'qualify' | 'treat';

interface AnomalyDetailModalProps {
  visible: boolean;
  anomaly: AnomalyRecord | null;
  initialMode: DetailModalMode;
  palette: AppPalette;
  xlMode: boolean;
  isOnline: boolean;
  settings: AppSettings | null;
  gpsCoords: { lat: number; lng: number } | null;
  requestGpsNow: () => Promise<{ lat: number; lng: number } | null>;
  onClose: () => void;
  onUpdatedOnline: (updated: AnomalyRecord) => void;
  onQueuedOffline: (op: OfflineOp) => void;
}

export function openExternalNavigation(anomaly: AnomalyRecord): void {
  const coords = anomaly.coordinates;
  const label = encodeURIComponent(`${anomaly.commune} - ${anomaly.location}`);
  if (coords) {
    const url =
      Platform.OS === 'ios'
        ? `http://maps.apple.com/?daddr=${coords.lat},${coords.lng}&q=${label}`
        : `https://www.google.com/maps/dir/?api=1&destination=${coords.lat},${coords.lng}`;
    void Linking.openURL(url);
  } else {
    const q = encodeURIComponent(`${anomaly.location}, ${anomaly.commune}, Alger`);
    void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${q}`);
  }
}

export const AnomalyDetailModal: React.FC<AnomalyDetailModalProps> = ({
  visible,
  anomaly,
  initialMode,
  palette,
  xlMode,
  isOnline,
  settings,
  gpsCoords,
  requestGpsNow,
  onClose,
  onUpdatedOnline,
  onQueuedOffline,
}) => {
  const { isAr, t } = useI18n();

  const [mode, setMode] = useState<DetailModalMode>('view');

  // Qualification state
  const [qualCoords, setQualCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [qualLocation, setQualLocation] = useState('');
  const [qualNotes, setQualNotes] = useState('');
  const [qualPhoto, setQualPhoto] = useState<PickedFieldPhoto | null>(null);

  // Treatment state
  const [treatStatus, setTreatStatus] = useState<AnomalyStatus>('treated');
  const [treatComment, setTreatComment] = useState('');
  const [afterPhoto, setAfterPhoto] = useState<PickedFieldPhoto | null>(null);

  // Reposition state
  const [showReposition, setShowReposition] = useState(false);
  const [repositionCoords, setRepositionCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [repositionLoc, setRepositionLoc] = useState('');

  // Events timeline
  const [events, setEvents] = useState<AnomalyEventRecord[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !anomaly) return;
    setMode(initialMode);
    setErrorMsg(null);
    setShowReposition(false);

    setQualCoords(anomaly.coordinates ?? gpsCoords ?? null);
    setQualLocation(anomaly.location || '');
    setQualNotes(anomaly.notes || '');
    setQualPhoto(null);

    setTreatStatus('treated');
    setTreatComment('');
    setAfterPhoto(null);

    setRepositionCoords(anomaly.coordinates ?? gpsCoords ?? null);
    setRepositionLoc(anomaly.location || '');

    if (isOnline && !anomaly.id.startsWith('OFF-')) {
      setLoadingEvents(true);
      mobileApi
        .getAnomalyEvents(anomaly.id)
        .then((res) => setEvents(res.events))
        .catch(() => setEvents([]))
        .finally(() => setLoadingEvents(false));
    } else {
      setEvents([]);
    }
  }, [visible, anomaly?.id, initialMode]);

  if (!anomaly) return null;

  const beforeUri = anomaly.photosAvant?.[0]?.url || anomaly.photoBefore;
  const afterUri = anomaly.photosApres?.[0]?.url || anomaly.photoAfter;
  const circMeta = CIRCONSCRIPTIONS.find((c) => c.id === anomaly.circonscription);
  const isInterception = anomaly.reportNature === 'interception';
  const canQualify =
    isInterception && settings?.scooterCanQualifyInterception !== false;
  const ctaHeight = touchTargetHeight(48, xlMode);
  const controlHeight = touchTargetHeight(44, xlMode);

  const handleCapture = async (
    target: 'qualify' | 'treat',
    source: 'camera' | 'library'
  ) => {
    setErrorMsg(null);
    hapticLight();
    try {
      const picked =
        source === 'camera'
          ? await capturePhotoFromCamera()
          : await pickPhotoFromLibrary();
      if (!picked) return;
      hapticMedium();
      if (target === 'qualify') {
        setQualPhoto(picked);
        if (picked.exifCoords && !qualCoords) {
          setQualCoords(picked.exifCoords);
        }
      } else {
        setAfterPhoto(picked);
      }
    } catch (err) {
      hapticError();
      Alert.alert(
        'Photo',
        err instanceof Error ? err.message : 'Erreur photo'
      );
    }
  };

  const handleSubmitQualification = async () => {
    setErrorMsg(null);
    let finalCoords = qualCoords;
    if (!finalCoords) {
      finalCoords = await requestGpsNow();
      if (finalCoords) setQualCoords(finalCoords);
    }
    if (!finalCoords) {
      hapticWarning();
      setErrorMsg(
        isAr
          ? 'يرجى تحديد موقع GPS أو الضغط على الخريطة لتأهيل الاعتراض.'
          : 'Coordonnées GPS requises pour qualifier cette interception.'
      );
      return;
    }

    const payload = {
      coordinates: finalCoords,
      location: qualLocation.trim() || anomaly.location,
      notes: qualNotes.trim(),
    };

    setSubmitting(true);
    try {
      if (!isOnline || anomaly.id.startsWith('OFF-')) {
        throw new Error('OFFLINE');
      }
      const res = await mobileApi.qualifyInterception(anomaly.id, payload);
      let updated = res.anomaly;
      if (qualPhoto?.uri) {
        try {
          const up = await mobileApi.uploadAnomalyPhoto(
            anomaly.id,
            'avant',
            qualPhoto.uri
          );
          updated = up.anomaly;
        } catch {
          // keep qualified anomaly
        }
      }
      hapticSuccess();
      onUpdatedOnline(updated);
      onClose();
    } catch (err) {
      if (
        (err instanceof Error && err.message === 'OFFLINE') ||
        isOfflineNetworkError(err)
      ) {
        const op: OfflineOp = {
          id: makeLocalOpId(),
          createdAt: new Date().toISOString(),
          kind: 'qualify_interception',
          anomalyId: anomaly.id,
          payload,
          localPhotoUri: qualPhoto?.uri,
          summary: `${anomaly.reference} · Qualification`,
        };
        await enqueueOfflineOp(op);
        hapticSuccess();
        onQueuedOffline(op);
        onClose();
        return;
      }
      hapticError();
      setErrorMsg(
        err instanceof Error ? err.message : 'Erreur lors de la qualification.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitTreatment = async () => {
    setErrorMsg(null);
    const hasAfter = Boolean(afterPhoto?.uri || afterUri);
    if (
      treatStatus === 'treated' &&
      settings?.requireAfterPhoto &&
      !hasAfter
    ) {
      hapticWarning();
      setErrorMsg(
        isAr
          ? 'صورة "بعد" إجبارية لإغلاق هذا الملف.'
          : 'Une photo APRÈS est obligatoire pour clôturer cette anomalie.'
      );
      return;
    }

    if (
      treatStatus === 'treated' &&
      settings?.requireGpsOnTreatment &&
      !gpsCoords
    ) {
      const fresh = await requestGpsNow();
      if (!fresh) {
        hapticWarning();
        setErrorMsg(
          isAr
            ? 'يجب تفعيل GPS للتحقق من وجودك في عين المكان.'
            : 'Le GPS doit être actif sur place pour clôturer l’intervention.'
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      if (!isOnline || anomaly.id.startsWith('OFF-')) {
        throw new Error('OFFLINE');
      }
      if (afterPhoto?.uri) {
        await mobileApi.uploadAnomalyPhoto(
          anomaly.id,
          'apres',
          afterPhoto.uri
        );
      }
      const res = await mobileApi.updateAnomalyStatus(
        anomaly.id,
        treatStatus,
        treatComment.trim() || undefined
      );
      hapticSuccess();
      onUpdatedOnline(res.anomaly);
      onClose();
    } catch (err) {
      if (
        (err instanceof Error && err.message === 'OFFLINE') ||
        isOfflineNetworkError(err)
      ) {
        const op: OfflineOp = {
          id: makeLocalOpId(),
          createdAt: new Date().toISOString(),
          kind: 'update_status',
          anomalyId: anomaly.id,
          status: treatStatus,
          comment: treatComment.trim() || undefined,
          localAfterPhotoUri: afterPhoto?.uri,
          summary: `${anomaly.reference} · ${treatStatus === 'treated' ? 'Clôture' : 'En cours'}`,
        };
        await enqueueOfflineOp(op);
        hapticSuccess();
        onQueuedOffline(op);
        onClose();
        return;
      }
      hapticError();
      setErrorMsg(
        err instanceof Error ? err.message : 'Erreur lors de la mise à jour.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveReposition = async () => {
    if (!repositionCoords) return;
    setSubmitting(true);
    setErrorMsg(null);
    const payload = {
      coordinates: repositionCoords,
      location: repositionLoc.trim() || anomaly.location,
    };
    try {
      if (!isOnline || anomaly.id.startsWith('OFF-')) {
        throw new Error('OFFLINE');
      }
      const res = await mobileApi.patchAnomaly(anomaly.id, payload);
      hapticSuccess();
      onUpdatedOnline(res.anomaly);
      setShowReposition(false);
    } catch (err) {
      if (
        (err instanceof Error && err.message === 'OFFLINE') ||
        isOfflineNetworkError(err)
      ) {
        const op: OfflineOp = {
          id: makeLocalOpId(),
          createdAt: new Date().toISOString(),
          kind: 'patch_anomaly',
          anomalyId: anomaly.id,
          payload,
          summary: `${anomaly.reference} · Reposition GPS`,
        };
        await enqueueOfflineOp(op);
        hapticSuccess();
        onQueuedOffline(op);
        setShowReposition(false);
        return;
      }
      hapticError();
      setErrorMsg(err instanceof Error ? err.message : 'Erreur GPS');
    } finally {
      setSubmitting(false);
    }
  };

  const statusColor =
    anomaly.status === 'treated'
      ? palette.emerald
      : anomaly.status === 'in_progress'
        ? palette.amber
        : palette.ruby;

  const statusLabel =
    anomaly.status === 'treated'
      ? t('statusTreated')
      : anomaly.status === 'in_progress'
        ? t('statusInProgress')
        : t('statusUntreated');

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.root, { backgroundColor: palette.canvas }]}>
        {/* Sheet Drag Handle & Header */}
        <View
          style={[
            styles.headerWrap,
            { backgroundColor: palette.surface, borderBottomColor: palette.line },
          ]}
        >
          <View style={[styles.dragHandle, { backgroundColor: palette.lineStrong }]} />
          <View style={styles.header}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.metaHeader, { color: palette.primary }]}>
                {anomaly.reference} · {anomaly.epic} ·{' '}
                <Text style={{ color: statusColor }}>{statusLabel}</Text>
              </Text>
              <Text
                style={[
                  styles.titleText,
                  { color: palette.ink, fontSize: scaleText(17, xlMode) },
                ]}
                numberOfLines={1}
              >
                {anomaly.commune} · {isAr ? circMeta?.labelAr : circMeta?.shortLabel}
              </Text>
            </View>
            <Pressable
              onPress={() => {
                hapticLight();
                onClose();
              }}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={24} color={palette.ink} />
            </Pressable>
          </View>

          {/* Segmented Mode Tabs */}
          <View
            style={[
              styles.modeSegmented,
              {
                backgroundColor: palette.canvasSoft,
                borderColor: palette.line,
              },
            ]}
          >
            <Pressable
              onPress={() => {
                hapticSelection();
                setMode('view');
              }}
              style={[
                styles.modeSegBtn,
                mode === 'view'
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
                  styles.modeSegText,
                  { color: mode === 'view' ? palette.ink : palette.muted },
                ]}
                numberOfLines={1}
              >
                {isAr ? 'التفاصيل' : 'Détails'}
              </Text>
            </Pressable>
            {canQualify ? (
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setMode('qualify');
                }}
                style={[
                  styles.modeSegBtn,
                  mode === 'qualify'
                    ? {
                        backgroundColor: palette.amber,
                      }
                    : null,
                ]}
              >
                <Text
                  style={[
                    styles.modeSegText,
                    { color: mode === 'qualify' ? '#FFFFFF' : palette.ink },
                  ]}
                  numberOfLines={1}
                >
                  {t('captureInterception')}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                hapticSelection();
                setMode('treat');
              }}
              style={[
                styles.modeSegBtn,
                mode === 'treat'
                  ? {
                      backgroundColor: palette.emerald,
                    }
                  : null,
              ]}
            >
              <Text
                style={[
                  styles.modeSegText,
                  { color: mode === 'treat' ? '#FFFFFF' : palette.ink },
                ]}
                numberOfLines={1}
              >
                {t('treatDirectly')}
              </Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {anomaly.validationStatus === 'rejete' ? (
            <View
              style={[
                styles.rejectBox,
                {
                  backgroundColor: palette.rubyTint,
                  borderColor: palette.ruby,
                },
              ]}
            >
              <Ionicons name="alert-circle" size={20} color={palette.ruby} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.rejectTitle, { color: palette.ruby }]}>
                  {isAr ? 'مرفوض من طرف رئيس القسم' : 'Rejeté par le Chef de Section'}
                </Text>
                {anomaly.validationComment ? (
                  <Text style={[styles.rejectComment, { color: palette.ink }]}>
                    {anomaly.validationComment}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {mode === 'view' ? (
            <>
              {/* Interactive Before/After Photo Comparator */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.line },
                ]}
              >
                <BeforeAfterSlider
                  beforeUri={beforeUri}
                  afterUri={afterUri}
                  palette={palette}
                  height={240}
                />
              </View>

              {/* Details & Reposition */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.line },
                ]}
              >
                <Text
                  style={[
                    styles.cardTitle,
                    { color: palette.ink, fontSize: scaleText(15.5, xlMode) },
                  ]}
                >
                  {anomaly.domaineAr || anomaly.type}
                  {anomaly.subTypeAr ? ` · ${anomaly.subTypeAr}` : ''}
                </Text>
                <Text style={[styles.cardLine, { color: palette.ink }]}>
                  {anomaly.location}
                </Text>
                <Text style={[styles.metaMuted, { color: palette.muted }]}>
                  {isInterception
                    ? isAr
                      ? 'اعتراض شبكات'
                      : 'Interception réseaux'
                    : isAr
                      ? 'بلاغ ميداني'
                      : 'Signalement terrain'}
                  {anomaly.coordinates
                    ? ` · ${anomaly.coordinates.lat.toFixed(5)}, ${anomaly.coordinates.lng.toFixed(5)}`
                    : ''}
                </Text>
                {anomaly.notes ? (
                  <Text style={[styles.notesBox, { color: palette.ink }]}>
                    {anomaly.notes}
                  </Text>
                ) : null}

                <View style={styles.secondaryActions}>
                  {anomaly.sourceUrl ? (
                    <Pressable
                      onPress={() => {
                        hapticLight();
                        void Linking.openURL(anomaly.sourceUrl!);
                      }}
                      style={[
                        styles.outlineBtn,
                        {
                          minHeight: controlHeight,
                          borderColor: palette.lineStrong,
                        },
                      ]}
                    >
                      <Ionicons
                        name="open-outline"
                        size={17}
                        color={palette.primary}
                      />
                      <Text
                        style={[
                          styles.outlineBtnText,
                          { color: palette.primary },
                        ]}
                      >
                        {isAr ? 'المنشور' : 'Voir le post'}
                      </Text>
                    </Pressable>
                  ) : null}
                  {settings?.scooterCanEditLocation !== false ? (
                    <Pressable
                      onPress={() => {
                        hapticLight();
                        setShowReposition((v) => !v);
                      }}
                      style={[
                        styles.outlineBtn,
                        {
                          minHeight: controlHeight,
                          borderColor: palette.lineStrong,
                        },
                      ]}
                    >
                      <Ionicons
                        name="pin-outline"
                        size={17}
                        color={palette.primary}
                      />
                      <Text
                        style={[
                          styles.outlineBtnText,
                          { color: palette.primary },
                        ]}
                      >
                        {isAr ? 'تصحيح GPS' : 'Ajuster GPS'}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>

                {showReposition ? (
                  <View style={{ marginTop: 6, gap: 10 }}>
                    <MapView
                      style={styles.miniMap}
                      initialRegion={{
                        latitude:
                          repositionCoords?.lat ?? ALGIERS_CENTER.latitude,
                        longitude:
                          repositionCoords?.lng ?? ALGIERS_CENTER.longitude,
                        latitudeDelta: 0.012,
                        longitudeDelta: 0.012,
                      }}
                      onPress={(e: MapPressEvent) => {
                        hapticSelection();
                        setRepositionCoords({
                          lat: e.nativeEvent.coordinate.latitude,
                          lng: e.nativeEvent.coordinate.longitude,
                        });
                      }}
                    >
                      {repositionCoords ? (
                        <Marker
                          coordinate={{
                            latitude: repositionCoords.lat,
                            longitude: repositionCoords.lng,
                          }}
                        />
                      ) : null}
                    </MapView>
                    <TextInput
                      value={repositionLoc}
                      onChangeText={setRepositionLoc}
                      placeholder="Adresse / repère"
                      placeholderTextColor={palette.muted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: palette.canvasSoft,
                          borderColor: palette.line,
                          color: palette.ink,
                        },
                      ]}
                    />
                    <Pressable
                      onPress={handleSaveReposition}
                      disabled={submitting}
                      style={[
                        styles.saveSmallBtn,
                        {
                          minHeight: controlHeight,
                          backgroundColor: palette.primarySolid,
                        },
                      ]}
                    >
                      <Text style={styles.actionBtnText}>
                        {isAr ? 'حفظ الموقع الجديد' : 'Enregistrer la position'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {/* Timeline */}
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.surface, borderColor: palette.line },
                ]}
              >
                <Text style={[styles.sectionSub, { color: palette.ink }]}>
                  {isAr ? 'سجل التدخلات' : 'Historique du dossier'}
                </Text>
                {loadingEvents ? (
                  <ActivityIndicator size="small" color={palette.primary} />
                ) : events.length === 0 ? (
                  <Text style={{ color: palette.muted, fontSize: 13 }}>
                    {isAr ? 'لا توجد أحداث مسجلة.' : 'Aucun événement enregistré.'}
                  </Text>
                ) : (
                  events.slice(0, 12).map((ev) => (
                    <View
                      key={ev.id}
                      style={[
                        styles.eventRow,
                        { borderBottomColor: palette.line },
                      ]}
                    >
                      <Text style={[styles.eventTitle, { color: palette.ink }]}>
                        {ev.event} · {ev.userName || 'Système'}
                      </Text>
                      {ev.comment ? (
                        <Text style={{ color: palette.muted, fontSize: 12.5 }}>
                          {ev.comment}
                        </Text>
                      ) : null}
                      <Text
                        style={{
                          color: palette.muted,
                          fontSize: 11.5,
                          fontVariant: ['tabular-nums'],
                        }}
                      >
                        {new Date(ev.createdAt).toLocaleString(
                          isAr ? 'ar-DZ' : 'fr-FR'
                        )}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </>
          ) : null}

          {mode === 'qualify' ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.line },
              ]}
            >
              <Text style={[styles.sectionSub, { color: palette.ink }]}>
                {isAr
                  ? 'تأهيل الاعتراض إلى بلاغ ميداني'
                  : 'Qualification terrain (Photo AVANT + GPS)'}
              </Text>

              {qualPhoto ? (
                <AuthPhoto
                  uri={qualPhoto.uri}
                  palette={palette}
                  containerStyle={styles.photoViewer}
                />
              ) : null}

              <View style={styles.row2}>
                <Pressable
                  onPress={() => handleCapture('qualify', 'camera')}
                  style={[
                    styles.actionBtn,
                    { minHeight: ctaHeight, backgroundColor: palette.amber },
                  ]}
                >
                  <Ionicons name="camera-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.actionBtnText}>
                    {isAr ? 'التقاط صورة' : 'Caméra'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleCapture('qualify', 'library')}
                  style={[
                    styles.actionBtn,
                    {
                      minHeight: ctaHeight,
                      backgroundColor: palette.canvasSoft,
                      borderColor: palette.line,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Ionicons name="images-outline" size={18} color={palette.ink} />
                  <Text style={[styles.actionBtnText, { color: palette.ink }]}>
                    {isAr ? 'المعرض' : 'Galerie'}
                  </Text>
                </Pressable>
              </View>

              <View style={styles.gpsLine}>
                <Text
                  style={{
                    color: palette.ink,
                    fontSize: 13,
                    fontWeight: '700',
                    fontVariant: ['tabular-nums'],
                  }}
                >
                  {qualCoords
                    ? `GPS: ${qualCoords.lat.toFixed(5)}, ${qualCoords.lng.toFixed(5)}`
                    : 'GPS requis'}
                </Text>
                <Pressable
                  onPress={async () => {
                    hapticLight();
                    const p = await requestGpsNow();
                    if (p) setQualCoords(p);
                  }}
                  style={[
                    styles.gpsRefreshBtn,
                    { backgroundColor: palette.primaryTint },
                  ]}
                >
                  <Ionicons name="locate" size={16} color={palette.primary} />
                  <Text
                    style={{
                      color: palette.primary,
                      fontWeight: '800',
                      fontSize: 12.5,
                    }}
                  >
                    GPS
                  </Text>
                </Pressable>
              </View>

              <MapView
                style={styles.miniMap}
                initialRegion={{
                  latitude: qualCoords?.lat ?? ALGIERS_CENTER.latitude,
                  longitude: qualCoords?.lng ?? ALGIERS_CENTER.longitude,
                  latitudeDelta: 0.014,
                  longitudeDelta: 0.014,
                }}
                onPress={(e: MapPressEvent) => {
                  hapticSelection();
                  setQualCoords({
                    lat: e.nativeEvent.coordinate.latitude,
                    lng: e.nativeEvent.coordinate.longitude,
                  });
                }}
              >
                {qualCoords ? (
                  <Marker
                    coordinate={{
                      latitude: qualCoords.lat,
                      longitude: qualCoords.lng,
                    }}
                  />
                ) : null}
              </MapView>

              <TextInput
                value={qualLocation}
                onChangeText={setQualLocation}
                placeholder="Lieu précis"
                placeholderTextColor={palette.muted}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.canvasSoft,
                    borderColor: palette.line,
                    color: palette.ink,
                  },
                ]}
              />
              <TextInput
                value={qualNotes}
                onChangeText={setQualNotes}
                multiline
                placeholder="Notes terrain"
                placeholderTextColor={palette.muted}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: palette.canvasSoft,
                    borderColor: palette.line,
                    color: palette.ink,
                  },
                ]}
              />

              {errorMsg ? (
                <Text style={[styles.errorText, { color: palette.ruby }]}>
                  {errorMsg}
                </Text>
              ) : null}
            </View>
          ) : null}

          {mode === 'treat' ? (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.line },
              ]}
            >
              <Text style={[styles.sectionSub, { color: palette.ink }]}>
                {isAr ? 'معالجة وإغلاق الملف' : 'Traitement / Clôture sur place'}
              </Text>

              <View
                style={[
                  styles.modeSegmented,
                  {
                    backgroundColor: palette.canvasSoft,
                    borderColor: palette.line,
                  },
                ]}
              >
                {(
                  [
                    {
                      id: 'in_progress',
                      label: t('statusInProgress'),
                      color: palette.amber,
                    },
                    {
                      id: 'treated',
                      label: t('statusTreated'),
                      color: palette.emerald,
                    },
                  ] as const
                ).map((st) => {
                  const active = treatStatus === st.id;
                  return (
                    <Pressable
                      key={st.id}
                      onPress={() => {
                        hapticSelection();
                        setTreatStatus(st.id);
                      }}
                      style={[
                        styles.modeSegBtn,
                        active ? { backgroundColor: st.color } : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.modeSegText,
                          { color: active ? '#FFFFFF' : palette.ink },
                        ]}
                      >
                        {st.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.subLabel, { color: palette.ink }]}>
                {t('photoAfter')}
                {settings?.requireAfterPhoto && treatStatus === 'treated'
                  ? ' *'
                  : ''}
              </Text>
              {afterPhoto ? (
                <AuthPhoto
                  uri={afterPhoto.uri}
                  palette={palette}
                  containerStyle={styles.photoViewer}
                />
              ) : afterUri ? (
                <AuthPhoto
                  uri={afterUri}
                  palette={palette}
                  containerStyle={styles.photoViewer}
                />
              ) : null}

              <View style={styles.row2}>
                <Pressable
                  onPress={() => handleCapture('treat', 'camera')}
                  style={[
                    styles.actionBtn,
                    {
                      minHeight: ctaHeight,
                      backgroundColor: palette.primarySolid,
                    },
                  ]}
                >
                  <Ionicons name="camera-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.actionBtnText}>
                    {isAr ? 'صورة بعد' : 'Caméra APRÈS'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handleCapture('treat', 'library')}
                  style={[
                    styles.actionBtn,
                    {
                      minHeight: ctaHeight,
                      backgroundColor: palette.canvasSoft,
                      borderColor: palette.line,
                      borderWidth: 1,
                    },
                  ]}
                >
                  <Ionicons name="images-outline" size={18} color={palette.ink} />
                  <Text style={[styles.actionBtnText, { color: palette.ink }]}>
                    {isAr ? 'المعرض' : 'Galerie'}
                  </Text>
                </Pressable>
              </View>

              {settings?.mobileEnableQuickPresets !== false ? (
                <>
                  <Text style={[styles.subLabel, { color: palette.ink }]}>
                    {isAr ? 'ملخص سريع' : 'Phrases rapides'}
                  </Text>
                  <View style={styles.presetWrap}>
                    {QUICK_TREATMENT_PRESETS.map((pr) => (
                      <Pressable
                        key={pr.id}
                        onPress={() => {
                          hapticLight();
                          setTreatComment(isAr ? pr.labelAr : pr.labelFr);
                        }}
                        style={[
                          styles.presetBtn,
                          {
                            backgroundColor: palette.canvasSoft,
                            borderColor: palette.line,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            color: palette.ink,
                            fontSize: 12.5,
                            fontWeight: '700',
                          }}
                        >
                          {isAr ? pr.labelAr : pr.labelFr}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}

              <TextInput
                value={treatComment}
                onChangeText={setTreatComment}
                multiline
                placeholder={
                  isAr
                    ? settings?.mobileEnableVoiceNotes !== false
                      ? 'ملاحظات حول التدخل (يمكنك استخدام ميكروفون لوحة المفاتيح)…'
                      : 'ملاحظات حول التدخل الميداني…'
                    : settings?.mobileEnableVoiceNotes !== false
                      ? 'Commentaire d’intervention (dictée via micro du clavier)…'
                      : 'Commentaire d’intervention…'
                }
                placeholderTextColor={palette.muted}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: palette.canvasSoft,
                    borderColor: palette.line,
                    color: palette.ink,
                    textAlign: isAr ? 'right' : 'left',
                  },
                ]}
              />

              {errorMsg ? (
                <Text style={[styles.errorText, { color: palette.ruby }]}>
                  {errorMsg}
                </Text>
              ) : null}
            </View>
          ) : null}
        </ScrollView>

        {/* Sticky Thumb-Zone Bottom CTA Bar */}
        <View
          style={[
            styles.stickyFooter,
            { backgroundColor: palette.surface, borderTopColor: palette.line },
          ]}
        >
          {mode === 'view' ? (
            <View style={styles.row2}>
              <Pressable
                onPress={() => {
                  hapticLight();
                  openExternalNavigation(anomaly);
                }}
                style={[
                  styles.footerCta,
                  {
                    minHeight: ctaHeight,
                    backgroundColor: palette.primarySolid,
                  },
                ]}
              >
                <Ionicons name="navigate" size={18} color="#FFFFFF" />
                <Text style={styles.footerCtaText}>{t('directions')}</Text>
              </Pressable>
              {anomaly.status !== 'treated' ? (
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setMode(canQualify ? 'qualify' : 'treat');
                  }}
                  style={[
                    styles.footerCta,
                    {
                      minHeight: ctaHeight,
                      backgroundColor: canQualify
                        ? palette.amber
                        : palette.emerald,
                    },
                  ]}
                >
                  <Ionicons
                    name={canQualify ? 'camera' : 'checkmark-done'}
                    size={18}
                    color="#FFFFFF"
                  />
                  <Text style={styles.footerCtaText}>
                    {canQualify ? t('captureInterception') : t('treatDirectly')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : mode === 'qualify' ? (
            <Pressable
              onPress={handleSubmitQualification}
              disabled={submitting}
              style={[
                styles.footerCta,
                { minHeight: ctaHeight, backgroundColor: palette.amber },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.footerCtaText}>
                  {isAr
                    ? 'تأكيد وتأهيل البلاغ'
                    : 'Qualifier en signalement terrain'}
                </Text>
              )}
            </Pressable>
          ) : (
            <Pressable
              onPress={handleSubmitTreatment}
              disabled={submitting}
              style={[
                styles.footerCta,
                { minHeight: ctaHeight, backgroundColor: palette.emerald },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.footerCtaText}>
                  {isOnline
                    ? isAr
                      ? 'حفظ وإغلاق الملف'
                      : 'Valider l’intervention'
                    : isAr
                      ? 'حفظ محلياً للمزامنة'
                      : 'Enregistrer hors ligne'}
                </Text>
              )}
            </Pressable>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerWrap: {
    borderBottomWidth: 1,
    paddingTop: 8,
    paddingBottom: 12,
    paddingHorizontal: 16,
    gap: 10,
  },
  dragHandle: {
    width: 42,
    height: 5,
    borderRadius: 99,
    alignSelf: 'center',
    marginBottom: 2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  metaHeader: {
    fontSize: 12.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  titleText: { fontWeight: '800' },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeSegmented: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
  modeSegBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  modeSegText: { fontSize: 12.5, fontWeight: '800' },
  scroll: { padding: 14, gap: 14, paddingBottom: 28 },
  rejectBox: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 13,
  },
  rejectTitle: { fontSize: 13.5, fontWeight: '800' },
  rejectComment: { fontSize: 13, marginTop: 2 },
  card: {
    borderWidth: 1,
    borderRadius: 18,
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontWeight: '800' },
  cardLine: { fontSize: 13.5, fontWeight: '600' },
  metaMuted: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  notesBox: { fontSize: 13.5, lineHeight: 20 },
  secondaryActions: { flexDirection: 'row', gap: 10 },
  outlineBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  outlineBtnText: { fontSize: 13, fontWeight: '800' },
  row2: { flexDirection: 'row', gap: 10 },
  actionBtn: {
    flex: 1,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  actionBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  miniMap: { height: 175, borderRadius: 13, overflow: 'hidden' },
  input: {
    height: 46,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  textArea: {
    minHeight: 84,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  saveSmallBtn: {
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoViewer: { height: 210, borderRadius: 14 },
  sectionSub: { fontSize: 15, fontWeight: '800' },
  subLabel: { fontSize: 13.5, fontWeight: '700' },
  eventRow: {
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 3,
  },
  eventTitle: { fontSize: 13, fontWeight: '700' },
  gpsLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gpsRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  presetWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  presetBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  errorText: { fontSize: 13, fontWeight: '800' },
  stickyFooter: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  footerCta: {
    flex: 1,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
  },
  footerCtaText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
});
