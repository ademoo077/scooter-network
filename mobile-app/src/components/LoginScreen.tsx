import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ALL_EPICS, CIRCONSCRIPTIONS } from '../constants/referentiel';
import { AppPalette } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../context/I18nContext';
import { ApiError } from '../utils/api';
import {
  hapticError,
  hapticLight,
  hapticSelection,
  hapticSuccess,
  hapticWarning,
} from '../utils/haptics';

const TOTAL_COMMUNES = CIRCONSCRIPTIONS.reduce(
  (sum, c) => sum + c.communes.length,
  0
);

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function extractRetryAfterSec(err: ApiError): number {
  const details = err.details as { retryAfterSec?: unknown } | undefined;
  if (
    details &&
    typeof details.retryAfterSec === 'number' &&
    Number.isFinite(details.retryAfterSec) &&
    details.retryAfterSec > 0
  ) {
    return Math.ceil(details.retryAfterSec);
  }
  const minMatch = err.message.match(/(\d+)\s*min/i);
  if (minMatch) {
    return Number(minMatch[1]) * 60;
  }
  return 15 * 60;
}

type LoginErrorKey =
  | null
  | 'missingFields'
  | 'invalid'
  | 'network'
  | 'server'
  | 'locked'
  | 'rateLimited'
  | 'biometricFailed'
  | 'generic';

interface LoginScreenProps {
  palette: AppPalette;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ palette }) => {
  const {
    login,
    biometricAvailable,
    biometricKind,
    biometricEnabled,
    biometricLocked,
    setBiometricEnabled,
    unlockWithBiometrics,
  } = useAuth();
  const { lang, isAr, toggleLang, t } = useI18n();

  const passwordInputRef = useRef<TextInput>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<'username' | 'password' | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [unlockingBio, setUnlockingBio] = useState(false);
  const [errorKey, setErrorKey] = useState<LoginErrorKey>(null);
  const [rawError, setRawError] = useState<string | null>(null);
  const [lockoutSec, setLockoutSec] = useState(0);

  const keyFigures = [
    { value: String(CIRCONSCRIPTIONS.length), label: t('loginStatCirconscriptions') },
    { value: String(TOTAL_COMMUNES), label: t('loginStatCommunes') },
    { value: String(ALL_EPICS.length), label: t('loginStatOrganismes') },
  ];

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const timer = setInterval(() => {
      setLockoutSec((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setErrorKey((curr) => (curr === 'locked' ? null : curr));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [lockoutSec > 0]);

  const displayedError =
    errorKey === 'locked' && lockoutSec > 0
      ? `${t('loginErrorLockedPrefix')} ${formatCountdown(lockoutSec)}`
      : errorKey === 'missingFields'
        ? t('loginErrorMissingFields')
        : errorKey === 'invalid'
          ? t('loginErrorInvalid')
          : errorKey === 'network'
            ? t('loginErrorNetwork')
            : errorKey === 'server'
              ? t('loginErrorServer')
              : errorKey === 'rateLimited'
                ? t('loginErrorRateLimited')
                : errorKey === 'biometricFailed'
                  ? t('biometricFailed')
                  : errorKey === 'generic'
                    ? t('loginErrorGeneric')
                    : rawError;

  const isLocked = lockoutSec > 0;

  const handleBiometricUnlock = async () => {
    if (unlockingBio || submitting) return;
    setErrorKey(null);
    setRawError(null);
    hapticLight();
    setUnlockingBio(true);
    try {
      const ok = await unlockWithBiometrics({
        promptMessage: t('biometricPrompt'),
        cancelLabel: t('cancel'),
        fallbackLabel: t('biometricFallback'),
      });
      if (ok) {
        hapticSuccess();
      } else {
        hapticWarning();
        setErrorKey('biometricFailed');
      }
    } finally {
      setUnlockingBio(false);
    }
  };

  const handleLogin = async () => {
    if (submitting || isLocked) return;
    setErrorKey(null);
    setRawError(null);
    if (!username.trim() || !password) {
      hapticWarning();
      setErrorKey('missingFields');
      return;
    }

    hapticLight();
    setSubmitting(true);
    try {
      await login(username.trim(), password);
      hapticSuccess();
    } catch (err) {
      hapticError();
      if (err instanceof ApiError) {
        if (err.code === 'ACCOUNT_LOCKED') {
          setLockoutSec(extractRetryAfterSec(err));
          setErrorKey('locked');
        } else if (err.code === 'RATE_LIMITED' || err.status === 429) {
          setErrorKey('rateLimited');
        } else if (
          err.status === 401 ||
          err.code === 'INVALID_CREDENTIALS' ||
          err.code === 'ACCOUNT_DISABLED'
        ) {
          setErrorKey('invalid');
        } else if (err.code === 'NETWORK_ERROR' || err.status === 0) {
          setErrorKey('network');
        } else if (err.status >= 500) {
          setErrorKey('server');
        } else if (err.message) {
          setRawError(err.message);
        } else {
          setErrorKey('generic');
        }
      } else if (err instanceof Error) {
        if (/network|failed to fetch|abort|timeout/i.test(err.message)) {
          setErrorKey('network');
        } else {
          setErrorKey('generic');
        }
      } else {
        setErrorKey('generic');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const biometricLabel =
    biometricKind === 'face'
      ? t('biometricUnlockFaceBtn')
      : biometricKind === 'fingerprint'
        ? t('biometricUnlockFingerprintBtn')
        : t('biometricUnlockBtn');

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: palette.canvas }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            keyboardVisible && styles.scrollContentCompact,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Minimal single-row top bar */}
          <View
            style={[
              styles.topRow,
              { flexDirection: isAr ? 'row-reverse' : 'row' },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.brandText,
                { color: palette.primary, textAlign: isAr ? 'right' : 'left' },
              ]}
            >
              {t('loginBrand')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('loginLangAria')}
              onPress={() => {
                hapticSelection();
                toggleLang();
              }}
              style={({ pressed }) => [
                styles.langBtn,
                {
                  backgroundColor: palette.surface,
                  borderColor: palette.line,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <Ionicons name="globe-outline" size={16} color={palette.emerald} />
              <Text style={[styles.langText, { color: palette.ink }]}>
                {lang === 'fr' ? 'العربية' : 'Français'}
              </Text>
            </Pressable>
          </View>

          {/* Card 1: Institutional midnight-blue card (auto-hidden when keyboard opens on small screens) */}
          {!keyboardVisible && (
            <View style={styles.heroCardWrap}>
              <ImageBackground
                source={require('../../assets/algiers-bay-twilight.jpg')}
                resizeMode="cover"
                style={styles.heroBg}
                imageStyle={styles.heroBgImage}
              >
                <View style={styles.heroScrimTop} />
                <View style={styles.heroScrimBottom} />

                <View
                  style={[
                    styles.heroHeaderRow,
                    { flexDirection: isAr ? 'row-reverse' : 'row' },
                  ]}
                >
                  <View style={styles.logoFrame}>
                    <Image
                      source={require('../../assets/wilaya-logo.png')}
                      style={styles.logoImg}
                      resizeMode="contain"
                    />
                  </View>
                  <View style={styles.heroMeta}>
                    <Text
                      style={[
                        styles.heroRepublic,
                        { textAlign: isAr ? 'right' : 'left' },
                      ]}
                    >
                      {t('loginRepublic')}
                    </Text>
                    <Text
                      style={[
                        styles.heroAgency,
                        { textAlign: isAr ? 'right' : 'left' },
                      ]}
                    >
                      {t('loginAgency')}
                    </Text>
                  </View>
                </View>

                <Text
                  style={[
                    styles.heroTitle,
                    { textAlign: isAr ? 'right' : 'left' },
                  ]}
                >
                  {t('loginHeroTitle')}
                </Text>

                <View
                  style={[
                    styles.statsRow,
                    { flexDirection: isAr ? 'row-reverse' : 'row' },
                  ]}
                >
                  {keyFigures.map((figure) => (
                    <View key={figure.label} style={styles.statItem}>
                      <Text
                        style={[
                          styles.statValue,
                          { textAlign: isAr ? 'right' : 'left' },
                        ]}
                      >
                        {figure.value}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.statLabel,
                          { textAlign: isAr ? 'right' : 'left' },
                        ]}
                      >
                        {figure.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </ImageBackground>
            </View>
          )}

          {/* Card 2: Refined authentication card */}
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

            {biometricLocked && (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: unlockingBio, busy: unlockingBio }}
                onPress={handleBiometricUnlock}
                disabled={unlockingBio}
                style={({ pressed }) => [
                  styles.bioBtn,
                  {
                    backgroundColor: palette.emeraldTint,
                    borderColor: palette.emerald,
                    flexDirection: isAr ? 'row-reverse' : 'row',
                    opacity: unlockingBio ? 0.72 : pressed ? 0.9 : 1,
                  },
                ]}
              >
                {unlockingBio ? (
                  <ActivityIndicator size="small" color={palette.emerald} />
                ) : (
                  <Ionicons
                    name={biometricKind === 'face' ? 'scan-outline' : 'finger-print-outline'}
                    size={22}
                    color={palette.emerald}
                  />
                )}
                <Text style={[styles.bioBtnText, { color: palette.emerald }]}>
                  {biometricLabel}
                </Text>
              </Pressable>
            )}

            {displayedError ? (
              <View
                accessibilityRole="alert"
                style={[
                  styles.errorBox,
                  {
                    backgroundColor: palette.rubyTint,
                    borderColor: palette.ruby,
                    flexDirection: isAr ? 'row-reverse' : 'row',
                  },
                ]}
              >
                <Ionicons name="alert-circle" size={18} color={palette.ruby} />
                <Text
                  style={[
                    styles.errorText,
                    { color: palette.ruby, textAlign: isAr ? 'right' : 'left' },
                  ]}
                >
                  {displayedError}
                </Text>
              </View>
            ) : null}

            <View style={styles.fieldGroup}>
              <Text
                style={[
                  styles.label,
                  { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
                ]}
              >
                {t('username')}
              </Text>
              <View style={styles.inputWrap}>
                <Ionicons
                  name="person-outline"
                  size={18}
                  color={
                    focusedField === 'username'
                      ? palette.primaryBright
                      : palette.muted
                  }
                  style={[
                    styles.leadingIcon,
                    isAr ? { right: 14 } : { left: 14 },
                  ]}
                />
                <TextInput
                  value={username}
                  onChangeText={setUsername}
                  onFocus={() => setFocusedField('username')}
                  onBlur={() =>
                    setFocusedField((curr) => (curr === 'username' ? null : curr))
                  }
                  placeholder={t('loginUsernamePlaceholder')}
                  placeholderTextColor={palette.muted}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  textContentType="username"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordInputRef.current?.focus()}
                  blurOnSubmit={false}
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.surface,
                      borderColor:
                        focusedField === 'username'
                          ? palette.primaryBright
                          : palette.lineStrong,
                      borderWidth: focusedField === 'username' ? 2 : 1,
                      color: palette.ink,
                      textAlign: isAr ? 'right' : 'left',
                      paddingLeft: isAr ? 14 : 42,
                      paddingRight: isAr ? 42 : 14,
                    },
                  ]}
                />
              </View>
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
              <View style={styles.inputWrap}>
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={
                    focusedField === 'password'
                      ? palette.primaryBright
                      : palette.muted
                  }
                  style={[
                    styles.leadingIcon,
                    isAr ? { right: 14 } : { left: 14 },
                  ]}
                />
                <TextInput
                  ref={passwordInputRef}
                  value={password}
                  onChangeText={setPassword}
                  onFocus={() => setFocusedField('password')}
                  onBlur={() =>
                    setFocusedField((curr) => (curr === 'password' ? null : curr))
                  }
                  placeholder={t('loginPasswordPlaceholder')}
                  placeholderTextColor={palette.muted}
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={handleLogin}
                  style={[
                    styles.input,
                    {
                      backgroundColor: palette.surface,
                      borderColor:
                        focusedField === 'password'
                          ? palette.primaryBright
                          : palette.lineStrong,
                      borderWidth: focusedField === 'password' ? 2 : 1,
                      color: palette.ink,
                      textAlign: isAr ? 'right' : 'left',
                      paddingLeft: isAr ? 48 : 42,
                      paddingRight: isAr ? 42 : 48,
                    },
                  ]}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: showPassword }}
                  accessibilityLabel={
                    showPassword ? t('loginHidePassword') : t('loginShowPassword')
                  }
                  onPress={() => {
                    hapticLight();
                    setShowPassword((prev) => !prev);
                  }}
                  style={[
                    styles.eyeBtn,
                    isAr ? { left: 2 } : { right: 2 },
                  ]}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={palette.muted}
                  />
                </Pressable>
              </View>
            </View>

            {biometricAvailable && !biometricLocked && (
              <View
                style={[
                  styles.bioPrefRow,
                  {
                    borderColor: palette.line,
                    backgroundColor: palette.canvas,
                    flexDirection: isAr ? 'row-reverse' : 'row',
                  },
                ]}
              >
                <Ionicons
                  name={biometricKind === 'face' ? 'scan-outline' : 'finger-print-outline'}
                  size={18}
                  color={palette.primary}
                />
                <Text
                  style={[
                    styles.bioPrefLabel,
                    { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
                  ]}
                >
                  {t('biometricEnableLabel')}
                </Text>
                <Switch
                  value={biometricEnabled}
                  onValueChange={(val) => {
                    hapticSelection();
                    void setBiometricEnabled(val);
                  }}
                  trackColor={{ false: palette.lineStrong, true: palette.emerald }}
                  thumbColor="#FFFFFF"
                />
              </View>
            )}

            <Pressable
              accessibilityRole="button"
              accessibilityState={{
                disabled: submitting || isLocked,
                busy: submitting,
              }}
              onPress={handleLogin}
              disabled={submitting || isLocked}
              style={({ pressed }) => [
                styles.submitBtn,
                {
                  backgroundColor: palette.primarySolid,
                  opacity: submitting || isLocked ? 0.72 : pressed ? 0.92 : 1,
                },
              ]}
            >
              {submitting ? (
                <View
                  style={[
                    styles.submitInner,
                    { flexDirection: isAr ? 'row-reverse' : 'row' },
                  ]}
                >
                  <ActivityIndicator size="small" color="#FFFFFF" />
                  <Text style={styles.submitText}>{t('loginSubmitting')}</Text>
                </View>
              ) : (
                <View
                  style={[
                    styles.submitInner,
                    { flexDirection: isAr ? 'row-reverse' : 'row' },
                  ]}
                >
                  <Ionicons name="log-in-outline" size={20} color="#FFFFFF" />
                  <Text style={styles.submitText}>
                    {isLocked ? formatCountdown(lockoutSec) : t('signIn')}
                  </Text>
                </View>
              )}
            </Pressable>

            <View style={styles.forgotWrap}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: showForgotHelp }}
                onPress={() => {
                  hapticLight();
                  setShowForgotHelp((prev) => !prev);
                }}
                style={[
                  styles.forgotBtn,
                  { flexDirection: isAr ? 'row-reverse' : 'row' },
                ]}
              >
                <Ionicons
                  name="help-circle-outline"
                  size={16}
                  color={palette.muted}
                />
                <Text style={[styles.forgotText, { color: palette.muted }]}>
                  {t('loginForgotPassword')}
                </Text>
              </Pressable>
              {showForgotHelp && (
                <View
                  style={[
                    styles.forgotHintBox,
                    {
                      backgroundColor: palette.canvas,
                      borderColor: palette.line,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.forgotHintText,
                      { color: palette.ink, textAlign: isAr ? 'right' : 'left' },
                    ]}
                  >
                    {t('loginForgotHint')}
                  </Text>
                </View>
              )}
            </View>

            <View
              style={[
                styles.securityRow,
                {
                  borderTopColor: palette.line,
                  flexDirection: isAr ? 'row-reverse' : 'row',
                },
              ]}
            >
              <Ionicons
                name="checkmark-circle-outline"
                size={16}
                color={palette.emerald}
              />
              <Text
                style={[
                  styles.securityText,
                  { color: palette.muted, textAlign: isAr ? 'right' : 'left' },
                ]}
              >
                {t('loginSecurityNote')}
              </Text>
            </View>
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
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 24,
    gap: 14,
  },
  scrollContentCompact: {
    paddingTop: 6,
    paddingBottom: 16,
    gap: 10,
  },
  topRow: {
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  brandText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
  langBtn: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  langText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  heroCardWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#061C46',
    shadowColor: '#0B3A8F',
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  heroBg: {
    padding: 18,
    gap: 14,
  },
  heroBgImage: {
    borderRadius: 16,
    opacity: 0.62,
  },
  heroScrimTop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 28, 70, 0.56)',
  },
  heroScrimBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '52%',
    backgroundColor: 'rgba(6, 28, 70, 0.52)',
  },
  heroHeaderRow: {
    alignItems: 'center',
    gap: 12,
  },
  logoFrame: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    padding: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImg: {
    width: '100%',
    height: '100%',
  },
  heroMeta: {
    flex: 1,
  },
  heroRepublic: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 11,
    fontWeight: '600',
    lineHeight: 15,
  },
  heroAgency: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    marginTop: 2,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 26,
    letterSpacing: -0.3,
  },
  statsRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.30)',
    paddingTop: 12,
    gap: 12,
  },
  statItem: {
    flex: 1,
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
    lineHeight: 26,
  },
  statLabel: {
    color: 'rgba(255, 255, 255, 0.90)',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 2,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    shadowColor: '#0B3A8F',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  cardHeading: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  cardSub: {
    fontSize: 13.5,
    lineHeight: 19,
    marginTop: 4,
    marginBottom: 16,
  },
  bioBtn: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  bioBtnText: {
    fontSize: 14,
    fontWeight: '800',
  },
  bioPrefRow: {
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 12,
  },
  bioPrefLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 17,
  },
  fieldGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '700',
    marginBottom: 6,
  },
  inputWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  leadingIcon: {
    position: 'absolute',
    zIndex: 2,
  },
  input: {
    minHeight: 48,
    borderRadius: 10,
    fontSize: 16,
    paddingVertical: 10,
  },
  eyeBtn: {
    position: 'absolute',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  errorBox: {
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
    fontVariant: ['tabular-nums'],
  },
  submitBtn: {
    minHeight: 50,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginTop: 4,
  },
  submitInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  submitText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  forgotWrap: {
    marginTop: 10,
  },
  forgotBtn: {
    minHeight: 38,
    alignItems: 'center',
    gap: 6,
  },
  forgotText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  forgotHintBox: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 4,
  },
  forgotHintText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  securityRow: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    alignItems: 'flex-start',
    gap: 8,
  },
  securityText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
});
