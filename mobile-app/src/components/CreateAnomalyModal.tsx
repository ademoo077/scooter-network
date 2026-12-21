import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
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
  ALL_EPICS,
  CIRCONSCRIPTIONS,
  DEFAULT_DOMAINS,
  DEFAULT_GROUPS,
  formatTodayFr,
  getCurrentWeekId,
  getSuggestedPriorityForDomain,
  matchAlgiersAdminFromText,
  matchQuickCategoryDomain,
  resolveEpicForDomainAndCirc,
  SCOOTER_QUICK_CATEGORIES,
} from '../constants/referentiel';
import { AppPalette, scaleText, touchTargetHeight } from '../constants/theme';
import { useI18n } from '../context/I18nContext';
import {
  AnomalyDomainMeta,
  AnomalyOrigin,
  AnomalyPriority,
  AnomalyRecord,
  CreateAnomalyPayload,
  CirconscriptionId,
  EffectiveScope,
  EpicCode,
  ReportNature,
  SocialPageRecord,
  TaxonomyData,
} from '../types/anomaly';
import { ApiError, isOfflineNetworkError, mobileApi } from '../utils/api';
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
  makeLocalAnomalyId,
  makeLocalOpId,
  OfflineOp,
} from '../utils/offlineStorage';

interface CreateAnomalyModalProps {
  visible: boolean;
  palette: AppPalette;
  xlMode: boolean;
  isOnline: boolean;
  scope: EffectiveScope | null;
  taxonomy: TaxonomyData | null;
  socialPages: SocialPageRecord[];
  gpsCoords: { lat: number; lng: number } | null;
  initialCoordinates?: { lat: number; lng: number } | null;
  enableQuickPresets?: boolean;
  enableVoiceNotes?: boolean;
  requestGpsNow: () => Promise<{ lat: number; lng: number } | null>;
  onClose: () => void;
  onCreatedOnline: (anomaly: AnomalyRecord) => void;
  onQueuedOffline: (op: OfflineOp) => void;
}

export const CreateAnomalyModal: React.FC<CreateAnomalyModalProps> = ({
  visible,
  palette,
  xlMode,
  isOnline,
  scope,
  taxonomy,
  socialPages,
  gpsCoords,
  initialCoordinates,
  enableQuickPresets = true,
  enableVoiceNotes = true,
  requestGpsNow,
  onClose,
  onCreatedOnline,
  onQueuedOffline,
}) => {
  const { isAr, t } = useI18n();

  const groups = taxonomy?.groups?.length ? taxonomy.groups : DEFAULT_GROUPS;
  const domains = taxonomy?.domains?.length ? taxonomy.domains : DEFAULT_DOMAINS;

  const allowedCircs = useMemo(() => {
    if (!scope || scope.all || scope.circonscriptions.length === 0) {
      return CIRCONSCRIPTIONS;
    }
    const set = new Set(scope.circonscriptions);
    const filtered = CIRCONSCRIPTIONS.filter((c) => set.has(c.id));
    return filtered.length ? filtered : CIRCONSCRIPTIONS;
  }, [scope]);

  const [step, setStep] = useState<1 | 2>(1);
  const [origin, setOrigin] = useState<AnomalyOrigin>('terrain');
  const [reportNature, setReportNature] = useState<ReportNature>('signalement');
  const [selectedPageId, setSelectedPageId] = useState<string>('');
  const [sourceUrl, setSourceUrl] = useState('');

  const [selectedQuickId, setSelectedQuickId] = useState<string>('ordures');
  const [showFullCatalog, setShowFullCatalog] = useState(!enableQuickPresets);
  const [selectedDomainOrdre, setSelectedDomainOrdre] = useState<number>(1);
  const [selectedSubTypeOrdre, setSelectedSubTypeOrdre] = useState<number | undefined>(
    undefined
  );
  const [priority, setPriority] = useState<AnomalyPriority>('haute');
  const [epic, setEpic] = useState<EpicCode>('NETCOM');

  const [circId, setCircId] = useState<CirconscriptionId>(
    allowedCircs[0]?.id ?? 'sidi_mhamed'
  );
  const [commune, setCommune] = useState<string>(
    allowedCircs[0]?.communes[0] ?? "Sidi M'Hamed"
  );

  const [photo, setPhoto] = useState<PickedFieldPhoto | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [showMapPin, setShowMapPin] = useState(false);
  const [locationText, setLocationText] = useState('');
  const [notes, setNotes] = useState('');
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  const allowedCommunesForCirc = useMemo(() => {
    const circMeta = CIRCONSCRIPTIONS.find((c) => c.id === circId);
    const allCom = circMeta?.communes ?? [];
    if (!scope || scope.all || scope.communes.length === 0) {
      return allCom;
    }
    const allowedSet = new Set(scope.communes);
    const filtered = allCom.filter((c) => allowedSet.has(c));
    return filtered.length ? filtered : allCom;
  }, [circId, scope]);

  const activeDomain: AnomalyDomainMeta = useMemo(() => {
    return (
      domains.find((d) => d.ordre === selectedDomainOrdre) ??
      domains[0] ??
      DEFAULT_DOMAINS[0]
    );
  }, [domains, selectedDomainOrdre]);

  const activeSubType = useMemo(() => {
    if (!activeDomain?.types?.length) return undefined;
    return (
      activeDomain.types.find((st) => st.ordre === selectedSubTypeOrdre) ??
      activeDomain.types[0]
    );
  }, [activeDomain, selectedSubTypeOrdre]);

  // Reset modal cleanly when opened
  useEffect(() => {
    if (!visible) return;
    setStep(1);
    setOrigin('terrain');
    setReportNature('signalement');
    setSelectedPageId('');
    setSourceUrl('');
    setSelectedQuickId('ordures');
    setShowFullCatalog(!enableQuickPresets);
    const firstCirc = allowedCircs[0];
    const firstCommune =
      (scope && !scope.all && scope.communes[0]) ||
      firstCirc?.communes[0] ||
      "Sidi M'Hamed";
    const resolvedCirc = firstCirc?.id ?? 'sidi_mhamed';
    setCircId(resolvedCirc);
    setCommune(firstCommune);

    const firstDomain = domains[0] ?? DEFAULT_DOMAINS[0];
    setSelectedDomainOrdre(firstDomain.ordre);
    setSelectedSubTypeOrdre(firstDomain.types[0]?.ordre);
    setEpic(resolveEpicForDomainAndCirc(firstDomain.suggestedEpic, resolvedCirc));
    setPriority(
      getSuggestedPriorityForDomain(
        firstDomain.groupeOrdre,
        firstDomain.macroType,
        firstDomain.ordre
      )
    );
    setPhoto(null);
    setCoords(initialCoordinates ?? gpsCoords ?? null);
    setShowMapPin(Boolean(initialCoordinates));
    setLocationText('');
    setNotes('');
    setErrorMsg(null);
    setDuplicateWarning(null);
  }, [visible]);

  // Sync commune when circonscription changes
  useEffect(() => {
    if (!allowedCommunesForCirc.includes(commune)) {
      setCommune(allowedCommunesForCirc[0] ?? '');
    }
    setEpic(resolveEpicForDomainAndCirc(activeDomain.suggestedEpic, circId));
  }, [circId, allowedCommunesForCirc]);

  const handleSelectQuickCategory = (catId: string) => {
    hapticSelection();
    setSelectedQuickId(catId);
    const cat = SCOOTER_QUICK_CATEGORIES.find((c) => c.id === catId);
    if (!cat) return;
    const matched = matchQuickCategoryDomain(cat, domains);
    if (matched) {
      setSelectedDomainOrdre(matched.ordre);
      setSelectedSubTypeOrdre(matched.types[0]?.ordre);
      setEpic(resolveEpicForDomainAndCirc(matched.suggestedEpic, circId));
      setPriority(
        getSuggestedPriorityForDomain(
          matched.groupeOrdre,
          matched.macroType,
          matched.ordre
        )
      );
    }
  };

  const handleSelectDomain = (dom: AnomalyDomainMeta) => {
    hapticSelection();
    setSelectedDomainOrdre(dom.ordre);
    setSelectedSubTypeOrdre(dom.types[0]?.ordre);
    setEpic(resolveEpicForDomainAndCirc(dom.suggestedEpic, circId));
    setPriority(
      getSuggestedPriorityForDomain(dom.groupeOrdre, dom.macroType, dom.ordre)
    );
  };

  const reverseFillLocation = async (lat: number, lng: number) => {
    if (!isOnline) return;
    try {
      const geo = await mobileApi.reverseGeo(lat, lng);
      const road = geo.address?.road;
      const area =
        geo.address?.neighbourhood ||
        geo.address?.suburb ||
        geo.address?.city_district ||
        geo.address?.town;
      const formatted = [road, area].filter(Boolean).join(', ');
      if (formatted && !locationText.trim()) {
        setLocationText(formatted);
      } else if (geo.display_name && !locationText.trim()) {
        setLocationText(geo.display_name.split(',').slice(0, 2).join(', '));
      }
      const adminMatch = matchAlgiersAdminFromText(
        `${geo.display_name ?? ''} ${area ?? ''} ${geo.address?.city ?? ''}`
      );
      if (adminMatch.circonscription && adminMatch.commune) {
        const canUse =
          !scope ||
          scope.all ||
          scope.communes.includes(adminMatch.commune);
        if (canUse) {
          setCircId(adminMatch.circonscription);
          setCommune(adminMatch.commune);
        }
      }
    } catch {
      // ignore offline or upstream Nominatim failure
    }
  };

  const handleDetectGps = async () => {
    hapticLight();
    setLocating(true);
    setErrorMsg(null);
    try {
      const pos = await requestGpsNow();
      if (pos) {
        hapticSuccess();
        setCoords(pos);
        await reverseFillLocation(pos.lat, pos.lng);
      } else {
        hapticWarning();
        setErrorMsg(
          isAr
            ? 'تعذر الحصول على إشارة GPS. حدد الموقع على الخريطة.'
            : 'Signal GPS indisponible. Vous pouvez placer le point sur la carte.'
        );
        setShowMapPin(true);
      }
    } finally {
      setLocating(false);
    }
  };

  const handlePickPhoto = async (mode: 'camera' | 'library') => {
    hapticLight();
    setErrorMsg(null);
    try {
      const picked =
        mode === 'camera'
          ? await capturePhotoFromCamera()
          : await pickPhotoFromLibrary();
      if (!picked) return;
      hapticMedium();
      setPhoto(picked);
      if (picked.exifCoords && !coords) {
        setCoords(picked.exifCoords);
        void reverseFillLocation(picked.exifCoords.lat, picked.exifCoords.lng);
      }
    } catch (err) {
      hapticError();
      Alert.alert(
        'Photo',
        err instanceof Error ? err.message : 'Erreur lors de la capture.'
      );
    }
  };

  const handleMapPress = (e: MapPressEvent) => {
    hapticLight();
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setCoords({ lat: latitude, lng: longitude });
    void reverseFillLocation(latitude, longitude);
  };

  const buildPayload = (confirmDuplicate = false): CreateAnomalyPayload => {
    const pageObj = socialPages.find((p) => p.id === selectedPageId);
    const trimmedLoc =
      locationText.trim() ||
      (coords
        ? `Point GPS (${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)})`
        : commune);

    return {
      week: getCurrentWeekId(),
      circonscription: circId,
      commune,
      type: activeDomain.macroType,
      groupeOrdre: activeDomain.groupeOrdre,
      domaineOrdre: activeDomain.ordre,
      domaineAr: activeDomain.domaineAr,
      subTypeOrdre: activeSubType?.ordre,
      subTypeAr: activeSubType?.labelAr,
      priority,
      epic,
      status: 'untreated',
      reportedAt: formatTodayFr(),
      location: trimmedLoc,
      notes: notes.trim(),
      coordinates: coords ?? undefined,
      origin,
      reportNature: origin === 'terrain' ? 'signalement' : reportNature,
      sourcePageId: origin === 'reseaux_sociaux' && pageObj ? pageObj.id : undefined,
      sourcePlatform:
        origin === 'reseaux_sociaux' && pageObj ? pageObj.platform : undefined,
      sourceUrl:
        origin === 'reseaux_sociaux' && sourceUrl.trim()
          ? sourceUrl.trim()
          : undefined,
      confirmDuplicate,
    };
  };

  const submitNow = async (confirmDuplicate = false) => {
    setErrorMsg(null);
    setDuplicateWarning(null);
    const payload = buildPayload(confirmDuplicate);
    if (!payload.location || payload.location.length < 2) {
      hapticWarning();
      setErrorMsg(
        isAr
          ? 'يرجى تحديد العنوان أو نقطة GPS.'
          : 'Veuillez indiquer le lieu ou le point GPS.'
      );
      return;
    }

    setSubmitting(true);
    try {
      if (!isOnline) {
        throw new ApiError(0, 'NETWORK_ERROR', 'Hors ligne');
      }
      const created = await mobileApi.createAnomaly(payload);
      let finalAnomaly = created.anomaly;
      if (photo?.uri) {
        try {
          const uploaded = await mobileApi.uploadAnomalyPhoto(
            created.anomaly.id,
            'avant',
            photo.uri
          );
          finalAnomaly = uploaded.anomaly;
        } catch {
          // photo upload failure shouldn't lose created anomaly
        }
      }
      hapticSuccess();
      onCreatedOnline(finalAnomaly);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'DUPLICATE_ANOMALY_WARNING') {
        hapticWarning();
        setDuplicateWarning(err.message);
        setSubmitting(false);
        return;
      }
      if (isOfflineNetworkError(err)) {
        const op: OfflineOp = {
          id: makeLocalOpId(),
          createdAt: new Date().toISOString(),
          kind: 'create_anomaly',
          localId: makeLocalAnomalyId(),
          payload,
          localPhotoUri: photo?.uri,
          summary: `${commune} · ${activeDomain.labelFr || activeDomain.domaineAr}`,
        };
        await enqueueOfflineOp(op);
        hapticSuccess();
        onQueuedOffline(op);
        onClose();
        return;
      }
      hapticError();
      setErrorMsg(
        err instanceof Error ? err.message : 'Impossible de créer le signalement.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.root, { backgroundColor: palette.canvas }]}>
        <View
          style={[
            styles.headerWrap,
            { backgroundColor: palette.surface, borderBottomColor: palette.line },
          ]}
        >
          <View style={styles.sheetHandleRow}>
            <View style={[styles.sheetHandle, { backgroundColor: palette.lineStrong }]} />
          </View>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text
                style={[
                  styles.headerTitle,
                  { color: palette.ink, fontSize: scaleText(17, xlMode) },
                ]}
              >
                {isAr ? 'تبليغ جديد عن نقطة سوداء' : 'Nouveau signalement terrain'}
              </Text>
              <Text style={[styles.headerStep, { color: palette.muted }]}>
                {step === 1
                  ? isAr
                    ? 'الخطوة 1 / 2 · الفئة والقطاع'
                    : 'Étape 1 / 2 · Nature & Secteur'
                  : isAr
                    ? 'الخطوة 2 / 2 · الصورة والموقع GPS'
                    : 'Étape 2 / 2 · Photo AVANT & GPS'}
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
          <View style={[styles.stepTrack, { backgroundColor: palette.canvasSoft }]}>
            <View
              style={[
                styles.stepFill,
                {
                  backgroundColor: palette.primarySolid,
                  width: step === 1 ? '50%' : '100%',
                },
              ]}
            />
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          {step === 1 ? (
            <>
              <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                {isAr ? 'المصدر' : 'Origine'}
              </Text>
              <View style={styles.row2}>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setOrigin('terrain');
                    setReportNature('signalement');
                  }}
                  style={[
                    styles.choiceBtn,
                    {
                      minHeight: touchTargetHeight(46, xlMode),
                      backgroundColor:
                        origin === 'terrain'
                          ? palette.primarySolid
                          : palette.surface,
                      borderColor:
                        origin === 'terrain'
                          ? palette.primarySolid
                          : palette.line,
                    },
                  ]}
                >
                  <Ionicons
                    name="bicycle-outline"
                    size={18}
                    color={origin === 'terrain' ? '#fff' : palette.ink}
                  />
                  <Text
                    style={[
                      styles.choiceText,
                      { color: origin === 'terrain' ? '#fff' : palette.ink },
                    ]}
                  >
                    {t('terrainCapture')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setOrigin('reseaux_sociaux');
                  }}
                  style={[
                    styles.choiceBtn,
                    {
                      minHeight: touchTargetHeight(46, xlMode),
                      backgroundColor:
                        origin === 'reseaux_sociaux'
                          ? palette.primarySolid
                          : palette.surface,
                      borderColor:
                        origin === 'reseaux_sociaux'
                          ? palette.primarySolid
                          : palette.line,
                    },
                  ]}
                >
                  <Ionicons
                    name="share-social-outline"
                    size={18}
                    color={origin === 'reseaux_sociaux' ? '#fff' : palette.ink}
                  />
                  <Text
                    style={[
                      styles.choiceText,
                      {
                        color:
                          origin === 'reseaux_sociaux' ? '#fff' : palette.ink,
                      },
                    ]}
                  >
                    {t('socialCapture')}
                  </Text>
                </Pressable>
              </View>

              {origin === 'reseaux_sociaux' ? (
                <View
                  style={[
                    styles.box,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.line,
                    },
                  ]}
                >
                  <Text style={[styles.subLabel, { color: palette.ink }]}>
                    {isAr ? 'طبيعة المعالجة' : 'Nature du dossier'}
                  </Text>
                  <View style={styles.row2}>
                    {(['signalement', 'interception'] as ReportNature[]).map(
                      (nat) => (
                        <Pressable
                          key={nat}
                          onPress={() => {
                            hapticSelection();
                            setReportNature(nat);
                          }}
                          style={[
                            styles.smallChip,
                            {
                              backgroundColor:
                                reportNature === nat
                                  ? palette.canvasSoft
                                  : palette.surface,
                              borderColor:
                                reportNature === nat
                                  ? palette.primary
                                  : palette.line,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.smallChipText,
                              {
                                color:
                                  reportNature === nat
                                    ? palette.primary
                                    : palette.ink,
                              },
                            ]}
                          >
                            {nat === 'signalement'
                              ? isAr
                                ? 'بلاغ محدد'
                                : 'Signalement localisé'
                              : isAr
                                ? 'اعتراض (بحاجة لموقع)'
                                : 'Interception (à localiser)'}
                          </Text>
                        </Pressable>
                      )
                    )}
                  </View>

                  {socialPages.length > 0 ? (
                    <>
                      <Text
                        style={[
                          styles.subLabel,
                          { color: palette.ink, marginTop: 10 },
                        ]}
                      >
                        {isAr ? 'الصفحة المصدر' : 'Page source'}
                      </Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                      >
                        {socialPages.slice(0, 20).map((pg) => {
                          const active = pg.id === selectedPageId;
                          return (
                            <Pressable
                              key={pg.id}
                              onPress={() =>
                                setSelectedPageId(active ? '' : pg.id)
                              }
                              style={[
                                styles.pillChip,
                                {
                                  backgroundColor: active
                                    ? palette.primarySolid
                                    : palette.canvasSoft,
                                  borderColor: active
                                    ? palette.primarySolid
                                    : palette.line,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.pillChipText,
                                  { color: active ? '#fff' : palette.ink },
                                ]}
                              >
                                {pg.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </>
                  ) : null}

                  <Text
                    style={[
                      styles.subLabel,
                      { color: palette.ink, marginTop: 10 },
                    ]}
                  >
                    {isAr ? 'رابط المنشور (اختياري)' : 'Lien du post (optionnel)'}
                  </Text>
                  <TextInput
                    value={sourceUrl}
                    onChangeText={setSourceUrl}
                    placeholder="https://facebook.com/..."
                    placeholderTextColor={palette.muted}
                    autoCapitalize="none"
                    keyboardType="url"
                    style={[
                      styles.input,
                      {
                        backgroundColor: palette.canvasSoft,
                        borderColor: palette.line,
                        color: palette.ink,
                      },
                    ]}
                  />
                </View>
              ) : null}

              {enableQuickPresets ? (
                <>
                  <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                    {isAr ? 'اختر نوع الخلل بسرعة' : 'Catégorie rapide (1 appui)'}
                  </Text>
                  <View style={styles.quickGrid}>
                    {SCOOTER_QUICK_CATEGORIES.map((cat) => {
                      const selected = selectedQuickId === cat.id && !showFullCatalog;
                      const toneColor =
                        cat.tone === 'emerald'
                          ? palette.emerald
                          : cat.tone === 'amber'
                            ? palette.amber
                            : cat.tone === 'ruby'
                              ? palette.ruby
                              : palette.primary;
                      return (
                        <Pressable
                          key={cat.id}
                          onPress={() => {
                            setShowFullCatalog(false);
                            handleSelectQuickCategory(cat.id);
                          }}
                          style={[
                            styles.quickCard,
                            {
                              backgroundColor: selected
                                ? palette.surface
                                : palette.surface,
                              borderColor: selected ? toneColor : palette.line,
                              borderWidth: selected ? 2 : 1,
                            },
                          ]}
                        >
                          <Ionicons name={cat.iconName} size={22} color={toneColor} />
                          <Text
                            style={[
                              styles.quickLabel,
                              {
                                color: palette.ink,
                                fontSize: scaleText(12.5, xlMode),
                              },
                            ]}
                            numberOfLines={2}
                          >
                            {isAr ? cat.labelAr : cat.labelFr}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setShowFullCatalog((v) => !v);
                    }}
                    style={[
                      styles.catalogToggle,
                      {
                        backgroundColor: palette.surface,
                        borderColor: palette.line,
                      },
                    ]}
                  >
                    <Text style={[styles.catalogToggleText, { color: palette.primary }]}>
                      {showFullCatalog
                        ? isAr
                          ? 'إخفاء التصنيف التفصيلي ▲'
                          : 'Masquer le catalogue complet ▲'
                        : isAr
                          ? 'اختيار من التصنيف الكامل (المجال / النوع / EPIC) ▼'
                          : 'Choisir domaine, sous-type & EPIC complet ▼'}
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {showFullCatalog || !enableQuickPresets ? (
                <View
                  style={[
                    styles.box,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.line,
                    },
                  ]}
                >
                  <Text style={[styles.subLabel, { color: palette.ink }]}>
                    {isAr ? 'المجال' : 'Domaine'}
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                  >
                    {domains.map((dom) => {
                      const active = dom.ordre === selectedDomainOrdre;
                      const grp = groups.find((g) => g.ordre === dom.groupeOrdre);
                      return (
                        <Pressable
                          key={dom.ordre}
                          onPress={() => handleSelectDomain(dom)}
                          style={[
                            styles.pillChip,
                            {
                              backgroundColor: active
                                ? palette.primarySolid
                                : palette.canvasSoft,
                              borderColor: active
                                ? palette.primarySolid
                                : palette.line,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.pillChipText,
                              { color: active ? '#fff' : palette.ink },
                            ]}
                          >
                            {isAr
                              ? dom.domaineAr
                              : dom.labelFr || dom.domaineAr}
                            {grp ? ` (${isAr ? grp.labelAr : grp.labelFr})` : ''}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  {activeDomain.types.length > 0 ? (
                    <>
                      <Text
                        style={[
                          styles.subLabel,
                          { color: palette.ink, marginTop: 10 },
                        ]}
                      >
                        {isAr ? 'التفصيل' : 'Sous-type'}
                      </Text>
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                      >
                        {activeDomain.types.map((st) => {
                          const active = st.ordre === activeSubType?.ordre;
                          return (
                            <Pressable
                              key={st.ordre}
                              onPress={() => {
                                hapticSelection();
                                setSelectedSubTypeOrdre(st.ordre);
                              }}
                              style={[
                                styles.pillChip,
                                {
                                  backgroundColor: active
                                    ? palette.primarySolid
                                    : palette.canvasSoft,
                                  borderColor: active
                                    ? palette.primarySolid
                                    : palette.line,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.pillChipText,
                                  { color: active ? '#fff' : palette.ink },
                                ]}
                              >
                                {isAr
                                  ? st.labelAr
                                  : st.labelFr || st.labelAr}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </>
                  ) : null}

                  <Text
                    style={[
                      styles.subLabel,
                      { color: palette.ink, marginTop: 10 },
                    ]}
                  >
                    EPIC
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
                  >
                    {ALL_EPICS.map((ep) => {
                      const active = ep === epic;
                      return (
                        <Pressable
                          key={ep}
                          onPress={() => {
                            hapticSelection();
                            setEpic(ep);
                          }}
                          style={[
                            styles.pillChip,
                            {
                              backgroundColor: active
                                ? palette.emerald
                                : palette.canvasSoft,
                              borderColor: active
                                ? palette.emerald
                                : palette.line,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.pillChipText,
                              { color: active ? '#fff' : palette.ink },
                            ]}
                          >
                            {ep}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : null}

              <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                {isAr ? 'الأولوية' : 'Priorité'}
              </Text>
              <View style={styles.row3}>
                {(
                  [
                    { id: 'critique', fr: 'Critique', ar: 'حرجة', color: palette.ruby },
                    { id: 'haute', fr: 'Haute', ar: 'عالية', color: palette.amber },
                    { id: 'normale', fr: 'Normale', ar: 'عادية', color: palette.emerald },
                  ] as const
                ).map((p) => {
                  const active = priority === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => {
                        hapticSelection();
                        setPriority(p.id);
                      }}
                      style={[
                        styles.prioBtn,
                        {
                          minHeight: touchTargetHeight(44, xlMode),
                          backgroundColor: active ? p.color : palette.surface,
                          borderColor: active ? p.color : palette.line,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.prioText,
                          { color: active ? '#fff' : palette.ink },
                        ]}
                      >
                        {isAr ? p.ar : p.fr}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                {isAr ? 'المقاطعة والبلدية' : 'Circonscription & Commune'}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
              >
                {allowedCircs.map((c) => {
                  const active = c.id === circId;
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => {
                        hapticSelection();
                        setCircId(c.id);
                      }}
                      style={[
                        styles.pillChip,
                        {
                          backgroundColor: active
                            ? palette.primarySolid
                            : palette.surface,
                          borderColor: active
                            ? palette.primarySolid
                            : palette.line,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pillChipText,
                          { color: active ? '#fff' : palette.ink },
                        ]}
                      >
                        {isAr ? c.labelAr : c.shortLabel}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingVertical: 6 }}
              >
                {allowedCommunesForCirc.map((com) => {
                  const active = com === commune;
                  const meta = CIRCONSCRIPTIONS.find(
                    (c) => c.id === circId
                  )?.communeDetails.find((cd) => cd.nameFr === com);
                  return (
                    <Pressable
                      key={com}
                      onPress={() => {
                        hapticSelection();
                        setCommune(com);
                      }}
                      style={[
                        styles.pillChip,
                        {
                          backgroundColor: active
                            ? palette.emerald
                            : palette.surface,
                          borderColor: active ? palette.emerald : palette.line,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pillChipText,
                          { color: active ? '#fff' : palette.ink },
                        ]}
                      >
                        {isAr ? meta?.nameAr || com : com}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              <Pressable
                onPress={() => {
                  hapticLight();
                  setStep(2);
                }}
                style={[
                  styles.nextBtn,
                  {
                    backgroundColor: palette.primarySolid,
                    minHeight: touchTargetHeight(52, xlMode),
                  },
                ]}
              >
                <Text style={styles.nextBtnText}>
                  {isAr ? 'التالي: الصورة والموقع GPS' : 'Suivant : Photo & GPS'}
                </Text>
                <Ionicons
                  name={isAr ? 'arrow-back' : 'arrow-forward'}
                  size={20}
                  color="#ffffff"
                />
              </Pressable>
            </>
          ) : (
            <>
              <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                {t('photoBefore')}
              </Text>
              {photo ? (
                <View
                  style={[
                    styles.photoPreviewWrap,
                    { borderColor: palette.line },
                  ]}
                >
                  <Image
                    source={{ uri: photo.uri }}
                    style={styles.photoPreview}
                    resizeMode="cover"
                  />
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setPhoto(null);
                    }}
                    style={[
                      styles.removePhotoBtn,
                      { backgroundColor: palette.ruby },
                    ]}
                  >
                    <Ionicons name="trash-outline" size={16} color="#fff" />
                  </Pressable>
                </View>
              ) : null}

              <View style={styles.row2}>
                <Pressable
                  onPress={() => handlePickPhoto('camera')}
                  style={[
                    styles.mediaBtn,
                    {
                      minHeight: touchTargetHeight(48, xlMode),
                      backgroundColor: palette.primarySolid,
                      borderColor: palette.primarySolid,
                    },
                  ]}
                >
                  <Ionicons name="camera-outline" size={20} color="#fff" />
                  <Text style={[styles.mediaBtnText, { color: '#fff' }]}>
                    {isAr ? 'التقاط صورة' : 'Appareil photo'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => handlePickPhoto('library')}
                  style={[
                    styles.mediaBtn,
                    {
                      minHeight: touchTargetHeight(48, xlMode),
                      backgroundColor: palette.surface,
                      borderColor: palette.line,
                    },
                  ]}
                >
                  <Ionicons name="images-outline" size={20} color={palette.ink} />
                  <Text style={[styles.mediaBtnText, { color: palette.ink }]}>
                    {isAr ? 'من المعرض' : 'Galerie'}
                  </Text>
                </Pressable>
              </View>

              <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                {isAr ? 'الموقع الجغرافي (GPS)' : 'Position GPS'}
              </Text>
              <View
                style={[
                  styles.box,
                  { backgroundColor: palette.surface, borderColor: palette.line },
                ]}
              >
                <View style={styles.gpsBar}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.gpsCoordsText,
                        { color: palette.ink, fontVariant: ['tabular-nums'] },
                      ]}
                    >
                      {coords
                        ? `${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`
                        : isAr
                          ? 'لم يتم التحديد بعد'
                          : 'Aucune coordonnée'}
                    </Text>
                  </View>
                  <Pressable
                    onPress={handleDetectGps}
                    disabled={locating}
                    style={[
                      styles.gpsActionBtn,
                      { backgroundColor: palette.canvasSoft },
                    ]}
                  >
                    {locating ? (
                      <ActivityIndicator size="small" color={palette.primary} />
                    ) : (
                      <>
                        <Ionicons
                          name="locate-outline"
                          size={16}
                          color={palette.primary}
                        />
                        <Text
                          style={[
                            styles.gpsActionText,
                            { color: palette.primary },
                          ]}
                        >
                          GPS
                        </Text>
                      </>
                    )}
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setShowMapPin((v) => !v);
                    }}
                    style={[
                      styles.gpsActionBtn,
                      { backgroundColor: palette.canvasSoft },
                    ]}
                  >
                    <Ionicons
                      name="map-outline"
                      size={16}
                      color={palette.emerald}
                    />
                    <Text
                      style={[styles.gpsActionText, { color: palette.emerald }]}
                    >
                      {isAr ? 'خريطة' : 'Carte'}
                    </Text>
                  </Pressable>
                </View>

                {showMapPin ? (
                  <View style={styles.miniMapWrap}>
                    <MapView
                      style={styles.miniMap}
                      initialRegion={{
                        latitude: coords?.lat ?? ALGIERS_CENTER.latitude,
                        longitude: coords?.lng ?? ALGIERS_CENTER.longitude,
                        latitudeDelta: 0.015,
                        longitudeDelta: 0.015,
                      }}
                      onPress={handleMapPress}
                    >
                      {coords ? (
                        <Marker
                          coordinate={{
                            latitude: coords.lat,
                            longitude: coords.lng,
                          }}
                        />
                      ) : null}
                    </MapView>
                    <Text style={[styles.mapHint, { color: palette.muted }]}>
                      {isAr
                        ? 'اضغط على الخريطة لتثبيت الموقع بدقة.'
                        : 'Appuyez sur la carte pour placer exactement le point.'}
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                {isAr ? 'العنوان / الشارع' : 'Lieu / Rue / Repère'}
              </Text>
              <TextInput
                value={locationText}
                onChangeText={setLocationText}
                placeholder={
                  isAr
                    ? 'مثال: شارع ديدوش مراد، قرب المحطة'
                    : 'Ex: Rue Didouche Mourad, face arrêt bus'
                }
                placeholderTextColor={palette.muted}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.line,
                    color: palette.ink,
                    textAlign: isAr ? 'right' : 'left',
                  },
                ]}
              />

              <Text style={[styles.sectionLabel, { color: palette.ink }]}>
                {isAr ? 'ملاحظات إضافية' : 'Observations terrain (optionnel)'}
              </Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                multiline
                numberOfLines={3}
                placeholder={
                  isAr
                    ? enableVoiceNotes
                      ? 'وصف سريع للوضعية (يمكنك الإملاء الصوتي عبر لوحة المفاتيح)…'
                      : 'وصف سريع للوضعية…'
                    : enableVoiceNotes
                      ? 'Précisions utiles (dictée via le micro du clavier)…'
                      : 'Précisions utiles pour l’équipe EPIC…'
                }
                placeholderTextColor={palette.muted}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: palette.surface,
                    borderColor: palette.line,
                    color: palette.ink,
                    textAlign: isAr ? 'right' : 'left',
                  },
                ]}
              />

              {duplicateWarning ? (
                <View
                  style={[
                    styles.warnBox,
                    {
                      backgroundColor: palette.surface,
                      borderColor: palette.amber,
                    },
                  ]}
                >
                  <Text style={[styles.warnText, { color: palette.ink }]}>
                    {duplicateWarning}
                  </Text>
                  <Pressable
                    onPress={() => submitNow(true)}
                    disabled={submitting}
                    style={[
                      styles.confirmDupBtn,
                      { backgroundColor: palette.amber },
                    ]}
                  >
                    <Text style={styles.confirmDupText}>
                      {isAr
                        ? 'تأكيد الإرسال رغم التشابه'
                        : 'Confirmer le signalement quand même'}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {errorMsg ? (
                <Text style={[styles.errorText, { color: palette.ruby }]}>
                  {errorMsg}
                </Text>
              ) : null}

              <View style={styles.row2}>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    setStep(1);
                  }}
                  style={[
                    styles.backBtn,
                    {
                      minHeight: touchTargetHeight(52, xlMode),
                      backgroundColor: palette.surface,
                      borderColor: palette.line,
                    },
                  ]}
                >
                  <Text style={[styles.backBtnText, { color: palette.ink }]}>
                    {isAr ? 'رجوع' : 'Retour'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => submitNow(false)}
                  disabled={submitting}
                  style={[
                    styles.submitMainBtn,
                    {
                      minHeight: touchTargetHeight(52, xlMode),
                      backgroundColor: palette.emerald,
                      opacity: submitting ? 0.75 : 1,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <>
                      <Ionicons name="checkmark-circle" size={20} color="#fff" />
                      <Text style={styles.submitMainText}>
                        {isOnline
                          ? isAr
                            ? 'إرسال البلاغ'
                            : 'Envoyer le signalement'
                          : isAr
                            ? 'حفظ محلياً (دون إنترنت)'
                            : 'Garder hors ligne'}
                      </Text>
                    </>
                  )}
                </Pressable>
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  headerWrap: {
    borderBottomWidth: 1,
  },
  sheetHandleRow: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 2,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 99,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 10,
  },
  stepTrack: {
    height: 3,
    width: '100%',
  },
  stepFill: {
    height: '100%',
  },
  headerTitle: { fontWeight: '800' },
  headerStep: { fontSize: 12, fontWeight: '600', marginTop: 2 },
  closeBtn: { padding: 6 },
  scroll: { padding: 15, paddingBottom: 40, gap: 10 },
  sectionLabel: { fontSize: 13.5, fontWeight: '800', marginTop: 6 },
  subLabel: { fontSize: 12.5, fontWeight: '700', marginBottom: 4 },
  row2: { flexDirection: 'row', gap: 10 },
  row3: { flexDirection: 'row', gap: 8 },
  choiceBtn: {
    flex: 1,
    height: 46,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  choiceText: { fontSize: 13.5, fontWeight: '700' },
  box: {
    borderWidth: 1,
    borderRadius: 15,
    padding: 12,
  },
  smallChip: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
  },
  smallChipText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  pillChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  pillChipText: { fontSize: 12.5, fontWeight: '700' },
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickCard: {
    width: '48.5%',
    borderRadius: 14,
    padding: 12,
    gap: 6,
    minHeight: 74,
    justifyContent: 'center',
  },
  quickLabel: { fontWeight: '800' },
  catalogToggle: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  catalogToggleText: { fontSize: 12.5, fontWeight: '800' },
  prioBtn: {
    flex: 1,
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prioText: { fontSize: 13, fontWeight: '800' },
  nextBtn: {
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  nextBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  photoPreviewWrap: {
    height: 190,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    position: 'relative',
  },
  photoPreview: { width: '100%', height: '100%' },
  removePhotoBtn: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 99,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaBtn: {
    flex: 1,
    height: 48,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  mediaBtnText: { fontSize: 13.5, fontWeight: '800' },
  gpsBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  gpsCoordsText: { fontSize: 13, fontWeight: '700' },
  gpsActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  gpsActionText: { fontSize: 12.5, fontWeight: '800' },
  miniMapWrap: { marginTop: 10 },
  miniMap: { height: 180, borderRadius: 12, overflow: 'hidden' },
  mapHint: { fontSize: 11.5, marginTop: 5, textAlign: 'center' },
  input: {
    height: 45,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  textArea: {
    minHeight: 80,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  warnBox: {
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  warnText: { fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  confirmDupBtn: {
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDupText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  errorText: { fontSize: 12.5, fontWeight: '700' },
  backBtn: {
    width: 96,
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnText: { fontSize: 14, fontWeight: '700' },
  submitMainBtn: {
    flex: 1,
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitMainText: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
