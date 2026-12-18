import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppPalette } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';

interface ForcePasswordChangeModalProps {
  visible: boolean;
  palette: AppPalette;
}

export const ForcePasswordChangeModal: React.FC<ForcePasswordChangeModalProps> = ({
  visible,
  palette,
}) => {
  const { settings, changePassword, logout } = useAuth();
  const { isAr, t } = useI18n();

  const minLen = settings?.minPasswordLength ?? 8;
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setError(null);
    if (!currentPwd || !newPwd) {
      setError(
        isAr
          ? 'يرجى ملء جميع الحقول.'
          : 'Veuillez remplir tous les champs.'
      );
      return;
    }
    if (newPwd.length < minLen) {
      setError(
        isAr
          ? `يجب أن تحتوي كلمة المرور على ${minLen} أحرف على الأقل.`
          : `Le nouveau mot de passe doit contenir au moins ${minLen} caractères.`
      );
      return;
    }
    if (newPwd !== confirmPwd) {
      setError(
        isAr
          ? 'كلمتا المرور غير متطابقتين.'
          : 'La confirmation ne correspond pas.'
      );
      return;
    }
    setSaving(true);
    try {
      await changePassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.line },
          ]}
        >
          <View style={styles.iconRow}>
            <View
              style={[
                styles.iconCircle,
                { backgroundColor: palette.canvasSoft },
              ]}
            >
              <Ionicons name="key-outline" size={24} color={palette.primary} />
            </View>
            <Text style={[styles.title, { color: palette.ink }]}>
              {t('mustChangePwdTitle')}
            </Text>
          </View>
          <Text style={[styles.desc, { color: palette.muted }]}>
            {t('mustChangePwdDesc')}
          </Text>

          <Text style={[styles.label, { color: palette.ink }]}>
            {t('currentPassword')}
          </Text>
          <TextInput
            value={currentPwd}
            onChangeText={setCurrentPwd}
            secureTextEntry
            placeholder="••••••••"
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

          <Text style={[styles.label, { color: palette.ink }]}>
            {t('newPassword')} ({minLen}+)
          </Text>
          <TextInput
            value={newPwd}
            onChangeText={setNewPwd}
            secureTextEntry
            placeholder="••••••••"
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

          <Text style={[styles.label, { color: palette.ink }]}>
            {t('confirmPassword')}
          </Text>
          <TextInput
            value={confirmPwd}
            onChangeText={setConfirmPwd}
            secureTextEntry
            placeholder="••••••••"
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

          {error ? (
            <Text style={[styles.errorText, { color: palette.ruby }]}>
              {error}
            </Text>
          ) : null}

          <Pressable
            onPress={handleSave}
            disabled={saving}
            style={[styles.primaryBtn, { backgroundColor: palette.primarySolid }]}
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.primaryBtnText}>{t('savePassword')}</Text>
            )}
          </Pressable>

          <Pressable onPress={logout} style={styles.logoutLink}>
            <Text style={[styles.logoutText, { color: palette.muted }]}>
              {t('logout')}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 15, 30, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    width: '100%',
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
  },
  desc: {
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 14,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 5,
  },
  input: {
    height: 44,
    borderWidth: 1,
    borderRadius: 11,
    paddingHorizontal: 12,
    marginBottom: 11,
    fontSize: 14,
  },
  errorText: {
    fontSize: 12.5,
    fontWeight: '700',
    marginBottom: 10,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    color: '#ffffff',
    fontSize: 14.5,
    fontWeight: '800',
  },
  logoutLink: {
    alignItems: 'center',
    marginTop: 12,
    paddingVertical: 6,
  },
  logoutText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
