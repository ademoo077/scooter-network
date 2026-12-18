import './src/services/backgroundLocation';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { LoginScreen } from './src/components/LoginScreen';
import { getPalette } from './src/constants/theme';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { I18nProvider, useI18n } from './src/context/I18nContext';
import {
  MainAppShell,
  usePersistedUiPrefs,
} from './src/navigation/MainAppShell';

const AppContent: React.FC = () => {
  const { isLoading, isAuthenticated } = useAuth();
  const { t } = useI18n();
  const { darkMode, xlMode, toggleDarkMode, toggleXlMode } =
    usePersistedUiPrefs();
  const palette = getPalette(darkMode);

  if (isLoading) {
    return (
      <View style={[styles.splash, { backgroundColor: palette.canvas }]}>
        <Image
          source={require('./assets/wilaya-logo.png')}
          style={styles.splashLogo}
          resizeMode="contain"
        />
        <ActivityIndicator
          size="large"
          color={palette.primary}
          style={{ marginTop: 18 }}
        />
        <Text style={[styles.splashText, { color: palette.muted }]}>
          {t('loading')}
        </Text>
      </View>
    );
  }

  return (
    <>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      {isAuthenticated ? (
        <MainAppShell
          darkMode={darkMode}
          xlMode={xlMode}
          onToggleDarkMode={toggleDarkMode}
          onToggleXlMode={toggleXlMode}
        />
      ) : (
        <LoginScreen palette={palette} />
      )}
    </>
  );
};

export default function App() {
  return (
    <SafeAreaProvider>
      <I18nProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  splashLogo: {
    width: 84,
    height: 84,
  },
  splashText: {
    marginTop: 10,
    fontSize: 13.5,
    fontWeight: '700',
  },
});
