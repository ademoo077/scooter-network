import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppPalette } from '../constants/theme';
import { useI18n } from '../context/I18nContext';

interface ScooterGuideModalProps {
  visible: boolean;
  palette: AppPalette;
  onClose: () => void;
}

export const ScooterGuideModal: React.FC<ScooterGuideModalProps> = ({
  visible,
  palette,
  onClose,
}) => {
  const { isAr, t } = useI18n();

  const steps = isAr
    ? [
        {
          icon: 'navigate-outline' as const,
          color: palette.primary,
          title: '1. التوجّه إلى النقطة المحددة',
          desc: 'من تبويب المهام أو الخريطة، اضغط "المسار" لفتح التوجيه عبر GPS نحو النقطة الأقرب.',
        },
        {
          icon: 'camera-outline' as const,
          color: palette.amber,
          title: '2. صورة قبل + تحديد الموقع (GPS)',
          desc: 'التقط صورة واضحة للنقطة السوداء مع تفعيل GPS التلقائي. يمكن تحويل الاعتراضات الواردة من الشبكات إلى بلاغات ميدانية.',
        },
        {
          icon: 'checkmark-done-circle-outline' as const,
          color: palette.emerald,
          title: '3. صورة بعد + إغلاق الملف',
          desc: 'بعد تنظيف أو معالجة الموقع، التقط صورة بعد وحدد النتيجة ثم احفظ. يعمل التطبيق حتى دون إنترنت وتتم المزامنة لاحقاً.',
        },
      ]
    : [
        {
          icon: 'navigate-outline' as const,
          color: palette.primary,
          title: '1. Rejoindre le point terrain',
          desc: 'Depuis Missions ou Carte, utilisez le tri « Plus proche » et appuyez sur « Y aller » pour lancer le guidage GPS.',
        },
        {
          icon: 'camera-outline' as const,
          color: palette.amber,
          title: '2. Photo AVANT & Qualification GPS',
          desc: 'Prenez une photo AVANT nette avec la position GPS. Pour les interceptions réseaux sociaux, qualifiez-les sur place pour générer un signalement.',
        },
        {
          icon: 'checkmark-done-circle-outline' as const,
          color: palette.emerald,
          title: '3. Photo APRÈS & Clôture (y compris hors ligne)',
          desc: 'Une fois l’intervention terminée, prenez la photo APRÈS et validez. Sans réseau, vos opérations restent gardées sur le téléphone jusqu’à la synchronisation.',
        },
      ];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.root, { backgroundColor: palette.canvas }]}>
        <View
          style={[
            styles.header,
            { backgroundColor: palette.surface, borderBottomColor: palette.line },
          ]}
        >
          <Text style={[styles.title, { color: palette.ink }]}>
            {t('scooterGuideTitle')}
          </Text>
          <Pressable onPress={onClose} style={styles.closeIconBtn}>
            <Ionicons name="close" size={24} color={palette.ink} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {steps.map((step) => (
            <View
              key={step.title}
              style={[
                styles.stepCard,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.line,
                },
              ]}
            >
              <View
                style={[styles.stepIcon, { backgroundColor: palette.canvasSoft }]}
              >
                <Ionicons name={step.icon} size={24} color={step.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.stepTitle,
                    { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
                  ]}
                >
                  {step.title}
                </Text>
                <Text
                  style={[
                    styles.stepDesc,
                    { color: palette.muted, textAlign: isAr ? 'right' : 'left' },
                  ]}
                >
                  {step.desc}
                </Text>
              </View>
            </View>
          ))}

          <View
            style={[
              styles.safetyBox,
              {
                backgroundColor: palette.surface,
                borderColor: palette.amber,
              },
            ]}
          >
            <Ionicons name="warning-outline" size={22} color={palette.amber} />
            <Text
              style={[
                styles.safetyText,
                { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
              ]}
            >
              {isAr
                ? 'تنبيه السلامة: أوقف الدراجة تماماً في مكان آمن قبل استعمال الهاتف أو التقاط الصور.'
                : 'Sécurité routière : arrêtez toujours votre scooter en lieu sûr avant de saisir un signalement ou prendre une photo.'}
            </Text>
          </View>
        </ScrollView>

        <View
          style={[
            styles.footer,
            { backgroundColor: palette.surface, borderTopColor: palette.line },
          ]}
        >
          <Pressable
            onPress={onClose}
            style={[styles.okBtn, { backgroundColor: palette.primarySolid }]}
          >
            <Text style={styles.okBtnText}>
              {isAr ? 'حسناً، فهمت' : 'Compris'}
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: '800' },
  closeIconBtn: { padding: 4 },
  content: { padding: 16, gap: 12 },
  stepCard: {
    flexDirection: 'row',
    gap: 12,
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
  },
  stepIcon: {
    width: 46,
    height: 46,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepTitle: { fontSize: 15, fontWeight: '800', marginBottom: 4 },
  stepDesc: { fontSize: 13, lineHeight: 19 },
  safetyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1.5,
    borderRadius: 14,
    padding: 14,
    marginTop: 6,
  },
  safetyText: { flex: 1, fontSize: 13, fontWeight: '600', lineHeight: 19 },
  footer: { padding: 14, borderTopWidth: 1 },
  okBtn: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  okBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '800' },
});
