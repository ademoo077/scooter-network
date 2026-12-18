import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppPalette } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { checkServerHealth } from '../utils/api';
import {
  hapticError,
  hapticLight,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';

interface LoginScreenProps {
  palette: AppPalette;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ palette }) => {
  const { serverUrl, setServerUrl, login } = useAuth();
  const { lang, isAr, toggleLang, t } = useI18n();

  const [urlInput, setUrlInput] = useState(serverUrl);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [testingServer, setTestingServer] = useState(false);
  const [serverTestStatus, setServerTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (serverUrl && !urlInput) {
      setUrlInput(serverUrl);
    }
  }, [serverUrl, urlInput]);

  const handleTestServer = async () => {
    hapticLight();
    setTestingServer(true);
    setServerTestStatus(null);
    setErrorMsg(null);
    const res = await checkServerHealth(urlInput);
    if (res.ok) {
      hapticSuccess();
      await setServerUrl(res.normalizedUrl);
      setUrlInput(res.normalizedUrl);
      setServerTestStatus({ ok: true, message: t('serverOk') });
    } else {
      hapticError();
      setServerTestStatus({
        ok: false,
        message: `${t('serverFail')}${res.error ? ` (${res.error})` : ''}`,
      });
    }
    setTestingServer(false);
  };

  const handleLogin = async () => {
    setErrorMsg(null);
    if (!urlInput.trim()) {
      hapticWarning();
      setErrorMsg(
        isAr
          ? 'يرجى إدخال عنوان خادم المنصة أولاً.'
          : 'Veuillez renseigner l’adresse du serveur API.'
      );
      return;
    }
    if (!username.trim() || !password) {
      hapticWarning();
      setErrorMsg(
        isAr
          ? 'يرجى إدخال اسم المستخدم وكلمة المرور.'
          : 'Veuillez saisir votre identifiant et mot de passe.'
      );
      return;
    }

    hapticLight();
    setSubmitting(true);
    try {
      const normalized = await setServerUrl(urlInput);
      setUrlInput(normalized);
      await login(username.trim(), password, normalized);
      hapticSuccess();
    } catch (err) {
      hapticError();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isAr
            ? 'تعذر تسجيل الدخول.'
            : 'Échec de connexion.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.canvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.topRow}>
            <View
              style={[
                styles.badgePill,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.line,
                },
              ]}
            >
              <Ionicons name="shield-checkmark" size={14} color={palette.emerald} />
              <Text style={[styles.badgeText, { color: palette.ink }]}>
                Wilaya d’Alger · 16
              </Text>
            </View>
            <Pressable
              onPress={() => {
                hapticSelection();
                toggleLang();
              }}
              style={[
                styles.langBtn,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.line,
                },
              ]}
            >
              <Ionicons name="language-outline" size={16} color={palette.primary} />
              <Text style={[styles.langText, { color: palette.primary }]}>
                {lang === 'fr' ? 'العربية' : 'Français'}
              </Text>
            </Pressable>
          </View>

          <View style={styles.heroBox}>
            <View style={styles.logoFrame}>
              <Image
                source={require('../../assets/wilaya-logo.png')}
                style={styles.logoImg}
                resizeMode="contain"
              />
            </View>
            <Text style={[styles.title, { color: palette.ink }]}>
              {t('appTitle')}
            </Text>
            <Text style={[styles.subtitle, { color: palette.muted }]}>
              {t('appSubtitle')}
            </Text>
          </View>

          <View
            style={[
              styles.card,
              {
                backgroundColor: palette.surface,
                borderColor: palette.line,
              },
            ]}
          >
            <Text
              style={[
                styles.cardHeading,
                { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
              ]}
            >
              {t('loginTitle')}
            </Text>
            <Text
              style={[
                styles.cardSub,
                { color: palette.muted, textAlign: isAr ? 'right' : 'left' },
              ]}
            >
              {t('loginSubtitle')}
            </Text>

            <View style={styles.fieldGroup}>
              <Text
                style={[
                  styles.label,
                  { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
                ]}
              >
                {t('serverUrlLabel')}
              </Text>
              <View style={styles.serverRow}>
                <TextInput
                  value={urlInput}
                  onChangeText={(txt) => {
                    setUrlInput(txt);
                    setServerTestStatus(null);
                  }}
                  placeholder={t('serverUrlPlaceholder')}
                  placeholderTextColor={palette.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  style={[
                    styles.input,
                    styles.serverInput,
                    {
                      backgroundColor: palette.canvasSoft,
                      borderColor: palette.line,
                      color: palette.ink,
                    },
                  ]}
                />
                <Pressable
                  onPress={handleTestServer}
                  disabled={testingServer}
                  style={[
                    styles.testBtn,
                    {
                      backgroundColor: palette.canvasSoft,
                      borderColor: palette.primary,
                    },
                  ]}
                >
                  {testingServer ? (
                    <ActivityIndicator size="small" color={palette.primary} />
                  ) : (
                    <Text style={[styles.testBtnText, { color: palette.primary }]}>
                      {t('testServer')}
                    </Text>
                  )}
                </Pressable>
              </View>
              {serverTestStatus ? (
                <Text
                  style={[
                    styles.serverFeedback,
                    {
                      color: serverTestStatus.ok
                        ? palette.emerald
                        : palette.ruby,
                    },
                  ]}
                >
                  {serverTestStatus.message}
                </Text>
              ) : (
                <Text style={[styles.hintText, { color: palette.muted }]}>
                  {isAr
                    ? 'مثال: https://scooter-alger.duckdns.org أو http://192.168.1.20:3000'
                    : 'Ex: https://scooter-alger.duckdns.org ou http://192.168.1.20:3000'}
                </Text>
              )}
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[
                  styles.label,
                  { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
                ]}
              >
                {t('username')}
              </Text>
              <TextInput
                value={username}
                onChangeText={setUsername}
                placeholder={isAr ? 'مثال: sc_sidimhamed' : 'ex: sc_sidimhamed'}
                placeholderTextColor={palette.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.canvasSoft,
                    borderColor: palette.line,
                    color: palette.ink,
                    textAlign: isAr ? 'right' : 'left',
                  },
                ]}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text
                style={[
                  styles.label,
                  { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
                ]}
              >
                {t('password')}
              </Text>
              <View style={styles.passwordWrap}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="••••••••"
                  placeholderTextColor={palette.muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  style={[
                    styles.input,
                    styles.passwordInput,
                    {
                      backgroundColor: palette.canvasSoft,
                      borderColor: palette.line,
                      color: palette.ink,
                      textAlign: isAr ? 'right' : 'left',
                    },
                  ]}
                />
                <Pressable
                  onPress={() => {
                    hapticLight();
                    setShowPassword((prev) => !prev);
                  }}
                  style={styles.eyeBtn}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={palette.muted}
                  />
                </Pressable>
              </View>
            </View>

            {errorMsg ? (
              <View
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: palette.dark ? '#3b0d1b' : '#fff1f2',
                    borderColor: palette.ruby,
                  },
                ]}
              >
                <Ionicons name="alert-circle" size={18} color={palette.ruby} />
                <Text style={[styles.errorText, { color: palette.ruby }]}>
                  {errorMsg}
                </Text>
              </View>
            ) : null}

            <Pressable
              onPress={handleLogin}
              disabled={submitting}
              style={[
                styles.submitBtn,
                {
                  backgroundColor: palette.primarySolid,
                  opacity: submitting ? 0.75 : 1,
                },
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <>
                  <Ionicons name="log-in-outline" size={20} color="#ffffff" />
                  <Text style={styles.submitText}>{t('signIn')}</Text>
                </>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 32,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  langBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  langText: {
    fontSize: 13,
    fontWeight: '700',
  },
  heroBox: {
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 18,
  },
  logoFrame: {
    width: 78,
    height: 78,
    borderRadius: 22,
    backgroundColor: '#ffffff',
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  logoImg: {
    width: '100%',
    height: '100%',
  },
  title: {
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
  },
  cardHeading: {
    fontSize: 18,
    fontWeight: '800',
  },
  cardSub: {
    fontSize: 12.5,
    marginTop: 3,
    marginBottom: 16,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
  },
  serverRow: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  serverInput: {
    flex: 1,
  },
  testBtn: {
    height: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  testBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  serverFeedback: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 5,
  },
  hintText: {
    fontSize: 11,
    marginTop: 4,
  },
  input: {
    height: 46,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    fontSize: 14.5,
  },
  passwordWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 44,
  },
  eyeBtn: {
    position: 'absolute',
    right: 12,
    padding: 6,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    padding: 11,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  submitBtn: {
    height: 50,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  submitText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
});
