import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { AppSettings, UserRecord } from '../types/anomaly';
import {
  api,
  ApiError,
  EffectiveScopePayload,
  isOfflineNetworkError,
  SeededAccountInfo,
  setFallbackSessionToken,
} from '../utils/api';
import {
  clearOfflineAuthSnapshot,
  clearOfflineDataCache,
  loadOfflineAuthSnapshot,
  saveOfflineAuthSnapshot,
} from '../utils/offlineCache';
import { clearAuthorizedImageCache } from '../components/ui/AuthImg';

interface AuthContextValue {
  user: UserRecord | null;
  scope: EffectiveScopePayload | null;
  settings: AppSettings | null;
  loading: boolean;
  needsSetup: boolean;
  bootstrapAccounts: SeededAccountInfo[];
  clearBootstrapAccounts: () => void;
  refreshMe: () => Promise<boolean>;
  login: (
    username: string,
    password: string,
    antiSpam?: { website?: string; formStartedAt?: number }
  ) => Promise<void>;
  bootstrapAdmin: (payload: {
    username: string;
    fullName: string;
    password: string;
    seedDemoTeam: boolean;
    website?: string;
    formStartedAt?: number;
  }) => Promise<SeededAccountInfo[]>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<UserRecord | null>(() => {
    return loadOfflineAuthSnapshot()?.user ?? null;
  });
  const [scope, setScope] = useState<EffectiveScopePayload | null>(() => {
    return loadOfflineAuthSnapshot()?.scope ?? null;
  });
  const [settings, setSettings] = useState<AppSettings | null>(() => {
    return loadOfflineAuthSnapshot()?.settings ?? null;
  });
  const [loading, setLoading] = useState(() => !loadOfflineAuthSnapshot());
  const [needsSetup, setNeedsSetup] = useState(false);
  const [bootstrapAccounts, setBootstrapAccounts] = useState<SeededAccountInfo[]>(
    []
  );

  const refreshMe = useCallback(async (): Promise<boolean> => {
    try {
      const data = await api.me();
      setUser(data.user);
      setScope(data.scope);
      setSettings(data.settings);
      setNeedsSetup(false);
      saveOfflineAuthSnapshot({
        user: data.user,
        scope: data.scope,
        settings: data.settings,
        savedAt: new Date().toISOString(),
      });
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearOfflineAuthSnapshot();
        setUser(null);
        setScope(null);
        try {
          const status = await api.getBootstrapStatus();
          setNeedsSetup(status.needsSetup);
        } catch {
          setNeedsSetup(false);
        }
        return false;
      }

      if (isOfflineNetworkError(err)) {
        const cached = loadOfflineAuthSnapshot();
        if (cached) {
          setUser(cached.user);
          setScope(cached.scope);
          setSettings(cached.settings);
          setNeedsSetup(false);
          return true;
        }
      }
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const login = async (
    username: string,
    password: string,
    antiSpam?: { website?: string; formStartedAt?: number }
  ) => {
    try {
      await api.login(username, password, antiSpam);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        try {
          const status = await api.getBootstrapStatus();
          if (status.needsSetup) {
            setNeedsSetup(true);
            throw new Error(
              'La base en mémoire a été réinitialisée : créez votre compte administrateur ci-dessous.'
            );
          }
        } catch (innerErr) {
          if (innerErr instanceof Error && !(innerErr instanceof ApiError)) {
            throw innerErr;
          }
        }
      }
      throw err;
    }

    const ok = await refreshMe();
    if (!ok) {
      throw new Error(
        'Connexion validée mais session refusée. Rechargez la page et réessayez.'
      );
    }
  };

  const bootstrapAdmin = async (payload: {
    username: string;
    fullName: string;
    password: string;
    seedDemoTeam: boolean;
    website?: string;
    formStartedAt?: number;
  }) => {
    const res = await api.bootstrapAdmin(payload);
    setBootstrapAccounts(res.seededAccounts || []);
    const ok = await refreshMe();
    if (!ok) {
      throw new Error(
        'Compte créé mais la session n’a pas pu être ouverte. Reconnectez-vous.'
      );
    }
    return res.seededAccounts || [];
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // allow clean local logout even when offline
    } finally {
      setFallbackSessionToken(null);
      clearAuthorizedImageCache();
      clearOfflineAuthSnapshot();
      void clearOfflineDataCache();
      setUser(null);
      setScope(null);
    }
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string
  ) => {
    await api.changePassword(currentPassword, newPassword);
    await refreshMe();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        scope,
        settings,
        loading,
        needsSetup,
        bootstrapAccounts,
        clearBootstrapAccounts: () => setBootstrapAccounts([]),
        refreshMe,
        login,
        bootstrapAdmin,
        logout,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
