import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { AppPalette, scaleText } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { ScooterTelemetryState } from '../hooks/useScooterTelemetry';
import { AnomalyRecord } from '../types/anomaly';
import { OfflineOp } from '../utils/offlineStorage';

interface ProfileScreenProps {
  palette: AppPalette;
  darkMode: boolean;
  xlMode: boolean;
  anomalies: AnomalyRecord[];
  offlineQueue: OfflineOp[];
  syncingQueue: boolean;
  telemetry: ScooterTelemetryState;
  allowXlMode?: boolean;
  appVersion?: string;
  needsUpdate?: boolean;
  downloadingUpdate?: boolean;
  onDownloadUpdate?: () => void;
  onToggleDarkMode: () => void;
  onToggleXlMode: () => void;
  onSyncQueue: () => void;
  onRemoveQueueOp: (opId: string) => void;
  onOpenGuide: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  palette,
  darkMode,
  xlMode,
  anomalies,
  offlineQueue,
  syncingQueue,
  telemetry,
  allowXlMode = true,
  appVersion = '1.0.0',
  needsUpdate = false,
  downloadingUpdate = false,
  onDownloadUpdate,
  onToggleDarkMode,
  onToggleXlMode,
  onSyncQueue,
  onRemoveQueueOp,
  onOpenGuide,
}) => {
  const { user, scope, serverUrl, logout } = useAuth();
  const { lang, isAr, toggleLang, t } = useI18n();

  const total = anomalies.length;
  const treated = anomalies.filter((a) => a.status === 'treated').length;
  const rejected = anomalies.filter((a) => a.validationStatus === 'rejete').length;
  const rate = total > 0 ? Math.round((treated / total) * 100) : 0;

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: palette.canvas }]}
      contentContainerStyle={styles.content}
    >
      {/* Identity Card */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.line },
        ]}
      >
        <View style={styles.identityRow}>
          <View
            style={[styles.avatar, { backgroundColor: palette.primarySolid }]}
          >
            <Text style={styles.avatarText}>
              {(user?.fullName || 'S').slice(0, 2).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text
              style={[
                styles.nameText,
                { color: palette.ink, fontSize: scaleText(17, xlMode) },
              ]}
            >
              {user?.fullName}
            </Text>
            <Text style={[styles.subText, { color: palette.muted }]}>
              @{user?.username} ·{' '}
              {user?.role === 'scooter'
                ? isAr
                  ? 'مفتش دراجة'
                  : 'Inspecteur Scooter'
                : user?.role}
            </Text>
            {user?.sectionName ? (
              <Text style={[styles.sectionText, { color: palette.primary }]}>
                {isAr ? user.sectionNameAr || user.sectionName : user.sectionName}
              </Text>
            ) : null}
          </View>
        </View>

        {scope && !scope.all && scope.communes.length > 0 ? (
          <View style={styles.communeWrap}>
            {scope.communes.map((com) => (
              <View
                key={com}
                style={[
                  styles.communeChip,
                  { backgroundColor: palette.canvasSoft },
                ]}
              >
                <Text style={[styles.communeChipText, { color: palette.ink }]}>
                  {com}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>

      {/* Personal Stats */}
      <View style={styles.kpiGrid}>
        <View
          style={[
            styles.kpiItem,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Text style={[styles.kpiVal, { color: palette.ink }]}>{total}</Text>
          <Text style={[styles.kpiLbl, { color: palette.muted }]}>
            {isAr ? 'مسندة' : 'Secteur'}
          </Text>
        </View>
        <View
          style={[
            styles.kpiItem,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Text style={[styles.kpiVal, { color: palette.emerald }]}>
            {treated}
          </Text>
          <Text style={[styles.kpiLbl, { color: palette.muted }]}>
            {isAr ? 'معالجة' : 'Clôturés'}
          </Text>
        </View>
        <View
          style={[
            styles.kpiItem,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Text style={[styles.kpiVal, { color: palette.primary }]}>
            {rate}%
          </Text>
          <Text style={[styles.kpiLbl, { color: palette.muted }]}>
            {isAr ? 'نسبة الإنجاز' : 'Taux'}
          </Text>
        </View>
        <View
          style={[
            styles.kpiItem,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <Text style={[styles.kpiVal, { color: palette.ruby }]}>
            {rejected}
          </Text>
          <Text style={[styles.kpiLbl, { color: palette.muted }]}>
            {isAr ? 'مرفوضة' : 'Rejets'}
          </Text>
        </View>
      </View>

      {/* Preferences */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.line },
        ]}
      >
        <Text style={[styles.sectionHead, { color: palette.ink }]}>
          {isAr ? 'العرض واللغة' : 'Affichage & Langue'}
        </Text>

        <Pressable onPress={toggleLang} style={styles.prefRow}>
          <View style={styles.prefText}>
            <Text style={[styles.prefTitle, { color: palette.ink }]}>
              {isAr ? 'اللغة (العربية / الفرنسية)' : 'Langue (Français / العربية)'}
            </Text>
            <Text style={[styles.prefSub, { color: palette.muted }]}>
              {lang === 'fr' ? 'Français (LTR)' : 'العربية (RTL)'}
            </Text>
          </View>
          <View
            style={[
              styles.langBadge,
              { backgroundColor: palette.primarySolid },
            ]}
          >
            <Text style={styles.langBadgeText}>
              {lang === 'fr' ? 'FR → AR' : 'AR → FR'}
            </Text>
          </View>
        </Pressable>

        {allowXlMode ? (
          <View style={styles.prefRow}>
            <View style={styles.prefText}>
              <Text style={[styles.prefTitle, { color: palette.ink }]}>
                {t('scooterXlMode')}
              </Text>
              <Text style={[styles.prefSub, { color: palette.muted }]}>
                {t('scooterXlDesc')}
              </Text>
            </View>
            <Switch value={xlMode} onValueChange={onToggleXlMode} />
          </View>
        ) : null}

        <View style={styles.prefRow}>
          <View style={styles.prefText}>
            <Text style={[styles.prefTitle, { color: palette.ink }]}>
              {darkMode ? t('themeLight') : t('themeDark')}
            </Text>
            <Text style={[styles.prefSub, { color: palette.muted }]}>
              {darkMode ? 'Mode sombre actif' : 'Mode jour actif'}
            </Text>
          </View>
          <Switch value={darkMode} onValueChange={onToggleDarkMode} />
        </View>
      </View>

      {/* GPS & Telemetry Diagnostics */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.line },
        ]}
      >
        <Text style={[styles.sectionHead, { color: palette.ink }]}>
          {isAr ? 'تشخيص GPS والاتصال' : 'GPS & Télémétrie temps réel'}
        </Text>

        <View style={styles.diagLine}>
          <Text style={[styles.diagLbl, { color: palette.muted }]}>
            {isAr ? 'الشبكة / WebSocket' : 'Réseau / WebSocket'}
          </Text>
          <Text
            style={[
              styles.diagVal,
              {
                color: telemetry.wsConnected
                  ? palette.emerald
                  : telemetry.isOnline
                    ? palette.amber
                    : palette.ruby,
              },
            ]}
          >
            {telemetry.wsConnected
              ? 'WS Connecté'
              : telemetry.isOnline
                ? 'HTTP en ligne'
                : t('offline')}
          </Text>
        </View>

        <View style={styles.diagLine}>
          <Text style={[styles.diagLbl, { color: palette.muted }]}>GPS</Text>
          <Text style={[styles.diagVal, { color: palette.ink }]}>
            {telemetry.gpsCoords
              ? `${telemetry.gpsCoords.lat.toFixed(5)}, ${telemetry.gpsCoords.lng.toFixed(5)}${telemetry.gpsAccuracyM ? ` (±${telemetry.gpsAccuracyM}m)` : ''}`
              : telemetry.gpsStatus}
          </Text>
        </View>

        <View style={styles.diagLine}>
          <Text style={[styles.diagLbl, { color: palette.muted }]}>
            {isAr ? 'البطارية / السرعة' : 'Batterie / Vitesse'}
          </Text>
          <Text style={[styles.diagVal, { color: palette.ink }]}>
            {telemetry.batteryLevel !== null ? `${telemetry.batteryLevel}%` : '—'}
            {telemetry.isCharging ? ' ⚡' : ''} ·{' '}
            {telemetry.currentSpeedKmh !== null
              ? `${telemetry.currentSpeedKmh} km/h`
              : '0 km/h'}
          </Text>
        </View>

        <View style={styles.prefRow}>
          <View style={styles.prefText}>
            <Text style={[styles.prefTitle, { color: palette.ink }]}>
              {isAr
                ? 'تتبع GPS في الخلفية'
                : 'Suivi GPS en arrière-plan'}
            </Text>
            <Text style={[styles.prefSub, { color: palette.muted }]}>
              {isAr
                ? 'يرسل الموقع حتى عند إغلاق الشاشة'
                : 'Transmet la tournée même écran verrouillé'}
            </Text>
          </View>
          <Switch
            value={telemetry.backgroundTracking}
            onValueChange={() => void telemetry.toggleBackgroundTracking()}
          />
        </View>

        <Pressable
          onPress={() => void telemetry.requestGpsNow()}
          style={[
            styles.outlineBtn,
            { borderColor: palette.primary },
          ]}
        >
          <Ionicons name="locate-outline" size={18} color={palette.primary} />
          <Text style={[styles.outlineBtnText, { color: palette.primary }]}>
            {isAr ? 'تحديث موقع GPS الآن' : 'Actualiser le GPS maintenant'}
          </Text>
        </Pressable>
      </View>

      {/* Offline Queue */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.line },
        ]}
      >
        <View style={styles.queueHead}>
          <Text style={[styles.sectionHead, { color: palette.ink }]}>
            {t('offlineQueueTitle')} ({offlineQueue.length})
          </Text>
          {offlineQueue.length > 0 ? (
            <Pressable
              onPress={onSyncQueue}
              disabled={syncingQueue || !telemetry.isOnline}
              style={[
                styles.syncBtn,
                {
                  backgroundColor: telemetry.isOnline
                    ? palette.emerald
                    : palette.muted,
                },
              ]}
            >
              {syncingQueue ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.syncBtnText}>{t('syncNow')}</Text>
              )}
            </Pressable>
          ) : null}
        </View>

        {offlineQueue.length === 0 ? (
          <Text style={{ color: palette.muted, fontSize: 12.5 }}>
            {isAr
              ? 'لا توجد عمليات معلقة على الهاتف.'
              : 'Aucune opération en attente sur ce téléphone.'}
          </Text>
        ) : (
          offlineQueue.map((op) => (
            <View
              key={op.id}
              style={[styles.opRow, { borderBottomColor: palette.line }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.ink, fontSize: 13, fontWeight: '700' }}>
                  {op.summary}
                </Text>
                <Text style={{ color: palette.muted, fontSize: 11 }}>
                  {new Date(op.createdAt).toLocaleString(
                    isAr ? 'ar-DZ' : 'fr-FR'
                  )}
                </Text>
              </View>
              <Pressable onPress={() => onRemoveQueueOp(op.id)}>
                <Ionicons name="trash-outline" size={18} color={palette.ruby} />
              </Pressable>
            </View>
          ))
        )}
      </View>

      {/* Server Info, Guide & Logout */}
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.line },
        ]}
      >
        <Text style={{ color: palette.muted, fontSize: 12 }}>
          {t('serverUrlLabel')}: {serverUrl} · v{appVersion}
        </Text>
        {needsUpdate && onDownloadUpdate ? (
          <Pressable
            onPress={onDownloadUpdate}
            disabled={downloadingUpdate}
            style={[
              styles.outlineBtn,
              { borderColor: palette.amber, backgroundColor: palette.amberTint },
            ]}
          >
            {downloadingUpdate ? (
              <ActivityIndicator size="small" color={palette.amber} />
            ) : (
              <Ionicons name="cloud-download-outline" size={18} color={palette.amber} />
            )}
            <Text style={[styles.outlineBtnText, { color: palette.ink }]}>
              {isAr ? 'تحميل التحديث الجديد' : 'Mettre à jour l’application (APK)'}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={onOpenGuide}
          style={[styles.outlineBtn, { borderColor: palette.line }]}
        >
          <Ionicons name="help-circle-outline" size={18} color={palette.ink} />
          <Text style={[styles.outlineBtnText, { color: palette.ink }]}>
            {t('scooterGuideTitle')}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => void logout()}
          style={[styles.logoutBtn, { backgroundColor: palette.ruby }]}
        >
          <Ionicons name="log-out-outline" size={18} color="#fff" />
          <Text style={styles.logoutBtnText}>{t('logout')}</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { padding: 14, gap: 12, paddingBottom: 34 },
  card: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '900' },
  nameText: { fontWeight: '800' },
  subText: { fontSize: 12.5, marginTop: 1 },
  sectionText: { fontSize: 12.5, fontWeight: '800', marginTop: 2 },
  communeSummary: { fontSize: 12.5, fontWeight: '600', lineHeight: 18 },
  kpiGrid: { flexDirection: 'row', gap: 8 },
  kpiItem: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: 'center',
  },
  kpiVal: { fontSize: 18, fontWeight: '900', fontVariant: ['tabular-nums'] },
  kpiLbl: { fontSize: 11, fontWeight: '700', marginTop: 2 },
  sectionHead: { fontSize: 14.5, fontWeight: '800' },
  prefRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
  },
  prefText: { flex: 1 },
  prefTitle: { fontSize: 13.5, fontWeight: '700' },
  prefSub: { fontSize: 11.5, marginTop: 1 },
  langBadge: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  langBadgeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  diagLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  diagLbl: { fontSize: 12.5, fontWeight: '600' },
  diagVal: { fontSize: 12.5, fontWeight: '800', fontVariant: ['tabular-nums'] },
  outlineBtn: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  outlineBtnText: { fontSize: 13.5, fontWeight: '800' },
  queueHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  syncBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  syncBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  opRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  logoutBtn: {
    height: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  logoutBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
  communeWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  communeChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  communeChipText: { fontSize: 11, fontWeight: '700' },
});
