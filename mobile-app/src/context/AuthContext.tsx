import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import {
  authenticateWithBiometrics,
  type BiometricKind,
  getBiometricAvailability,
  getBiometricPolicyAllowed,
  getBiometricPreference,
  setBiometricPolicyAllowed,
  setBiometricPreference,
} from '../services/biometrics';
import { AppSettings, EffectiveScope, UserRecord } from '../types/anomaly';
import {
  getServerUrlSync,
  getSessionTokenSync,
  hydrateAuthStorage,
  mobileApi,
  setStoredServerUrl,
  setStoredSessionToken,
} from '../utils/api';

interface AuthContextValue {
  serverUrl: string;
  setServerUrl: (url: string) => Promise<string>;
  sessionToken: string | null;
  user: UserRecord | null;
  scope: EffectiveScope | null;
  settings: AppSettings | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  biometricAvailable: boolean;
  biometricKind: BiometricKind;
  biometricEnabled: boolean;
  biometricLocked: boolean;
  setBiometricEnabled: (enabled: boolean) => Promise<void>;
  unlockWithBiometrics: (options: {
    promptMessage: string;
    cancelLabel: string;
    fallbackLabel: string;
  }) => Promise<boolean>;
  login: (
    username: string,
    password: string,
    serverUrlOverride?: string
  ) => Promise<UserRecord>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  applyRemoteSettings: (next: AppSettings) => void;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [serverUrl, setServerUrlState] = useState<string>(getServerUrlSync());
  const [sessionToken, setSessionTokenState] = useState<string | null>(
    getSessionTokenSync()
  );
  const [user, setUser] = useState<UserRecord | null>(null);
  const [scope, setScope] = useState<EffectiveScope | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricKind, setBiometricKind] = useState<BiometricKind>('generic');
  const [biometricEnabled, setBiometricEnabledState] = useState(false);
  const [biometricLocked, setBiometricLocked] = useState(false);
  const [biometricAllowed, setBiometricAllowed] = useState(true);

  const setServerUrl = useCallback(async (url: string) => {
    const normalized = await setStoredServerUrl(url);
    setServerUrlState(normalized);
    return normalized;
  }, []);

  const setBiometricEnabled = useCallback(async (enabled: boolean) => {
    setBiometricEnabledState(enabled);
    await setBiometricPreference(enabled);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getSessionTokenSync();
    const url = getServerUrlSync();
    if (!token || !url) {
      setUser(null);
      setScope(null);
      setSettings(null);
      setBiometricLocked(false);
      return;
    }
    try {
      const me = await mobileApi.me();
      setUser(me.user);
      setScope(me.scope);
      setSettings(me.settings);
      const allowed = me.settings?.mobileEnableBiometrics !== false;
      setBiometricAllowed(allowed);
      void setBiometricPolicyAllowed(allowed);
      if (!allowed) setBiometricLocked(false);
      setSessionTokenState(getSessionTokenSync());
    } catch (err) {
      if (
        err &&
        typeof err === 'object' &&
        'status' in err &&
        (err as { status: number }).status === 401
      ) {
        await setStoredSessionToken(null);
        setSessionTokenState(null);
        setUser(null);
        setScope(null);
        setSettings(null);
        setBiometricLocked(false);
      }
      // On offline network error while a token exists, preserve minimal fallback state or stay ready
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [hydrated, bioAvailability, bioPref, bioPolicy] = await Promise.all([
          hydrateAuthStorage(),
          getBiometricAvailability(),
          getBiometricPreference(),
          getBiometricPolicyAllowed(),
        ]);
        if (!active) return;
        setServerUrlState(hydrated.serverUrl);
        setSessionTokenState(hydrated.sessionToken);
        setBiometricAvailable(bioAvailability.available);
        setBiometricKind(bioAvailability.kind);
        setBiometricAllowed(bioPolicy);
        setBiometricEnabledState(bioAvailability.available && bioPolicy && bioPref);

        if (hydrated.serverUrl && hydrated.sessionToken) {
          if (bioAvailability.available && bioPolicy && bioPref) {
            // Gate access to stored SecureStore session token behind biometrics
            setBiometricLocked(true);
          } else {
            await refreshMe();
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshMe]);

  const unlockWithBiometrics = useCallback(
    async (options: {
      promptMessage: string;
      cancelLabel: string;
      fallbackLabel: string;
    }): Promise<boolean> => {
      if (!sessionToken || !biometricAvailable) return false;
      const ok = await authenticateWithBiometrics(options);
      if (!ok) return false;
      await refreshMe();
      if (getSessionTokenSync()) {
        setBiometricLocked(false);
        return true;
      }
      setBiometricLocked(false);
      return false;
    },
    [biometricAvailable, refreshMe, sessionToken]
  );

  const login = useCallback(
    async (
      username: string,
      password: string,
      serverUrlOverride?: string
    ): Promise<UserRecord> => {
      const targetUrl = serverUrlOverride ?? serverUrl;
      const res = await mobileApi.login(username, password, targetUrl);
      setServerUrlState(getServerUrlSync());
      setSessionTokenState(getSessionTokenSync());
      setUser(res.user);
      setScope(res.scope);
      if (res.settings) {
        setSettings(res.settings);
        const allowed = res.settings.mobileEnableBiometrics !== false;
        setBiometricAllowed(allowed);
        void setBiometricPolicyAllowed(allowed);
      }
      setBiometricLocked(false);
      return res.user;
    },
    [serverUrl]
  );

  const logout = useCallback(async () => {
    await mobileApi.logout();
    setSessionTokenState(null);
    setUser(null);
    setScope(null);
    setSettings(null);
    setBiometricLocked(false);
  }, []);

  const applyRemoteSettings = useCallback((next: AppSettings) => {
    setSettings((prev) => ({ ...(prev ?? ({} as AppSettings)), ...next }));
    if (typeof next.mobileEnableBiometrics === 'boolean') {
      const allowed = next.mobileEnableBiometrics !== false;
      setBiometricAllowed(allowed);
      void setBiometricPolicyAllowed(allowed);
      if (!allowed) setBiometricLocked(false);
    }
  }, []);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await mobileApi.changePassword(currentPassword, newPassword);
      setSessionTokenState(getSessionTokenSync());
      await refreshMe();
    },
    [refreshMe]
  );

  return (
    <AuthContext.Provider
      value={{
        serverUrl,
        setServerUrl,
        sessionToken,
        user,
        scope,
        settings,
        isLoading,
        isAuthenticated: Boolean(user && sessionToken && !biometricLocked),
        biometricAvailable: biometricAvailable && biometricAllowed,
        biometricKind,
        biometricEnabled: biometricEnabled && biometricAllowed,
        biometricLocked: biometricLocked && biometricAllowed,
        setBiometricEnabled,
        unlockWithBiometrics,
        login,
        logout,
        refreshMe,
        applyRemoteSettings,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
