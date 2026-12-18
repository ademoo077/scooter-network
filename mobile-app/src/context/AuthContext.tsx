import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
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
  login: (
    username: string,
    password: string,
    serverUrlOverride?: string
  ) => Promise<UserRecord>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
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

  const setServerUrl = useCallback(async (url: string) => {
    const normalized = await setStoredServerUrl(url);
    setServerUrlState(normalized);
    return normalized;
  }, []);

  const refreshMe = useCallback(async () => {
    const token = getSessionTokenSync();
    const url = getServerUrlSync();
    if (!token || !url) {
      setUser(null);
      setScope(null);
      setSettings(null);
      return;
    }
    try {
      const me = await mobileApi.me();
      setUser(me.user);
      setScope(me.scope);
      setSettings(me.settings);
      setSessionTokenState(getSessionTokenSync());
    } catch (err) {
      if (err && typeof err === 'object' && 'status' in err && (err as { status: number }).status === 401) {
        await setStoredSessionToken(null);
        setSessionTokenState(null);
        setUser(null);
        setScope(null);
        setSettings(null);
      }
      // On offline network error while a token exists, preserve minimal fallback state or stay ready
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const hydrated = await hydrateAuthStorage();
        if (!active) return;
        setServerUrlState(hydrated.serverUrl);
        setSessionTokenState(hydrated.sessionToken);
        if (hydrated.serverUrl && hydrated.sessionToken) {
          await refreshMe();
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshMe]);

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
      if (res.settings) setSettings(res.settings);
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
        isAuthenticated: Boolean(user && sessionToken),
        login,
        logout,
        refreshMe,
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
