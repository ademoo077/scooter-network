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
  SeededAccountInfo,
} from '../utils/api';

interface AuthContextValue {
  user: UserRecord | null;
  scope: EffectiveScopePayload | null;
  settings: AppSettings | null;
  loading: boolean;
  needsSetup: boolean;
  bootstrapAccounts: SeededAccountInfo[];
  clearBootstrapAccounts: () => void;
  refreshMe: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  bootstrapAdmin: (payload: {
    username: string;
    fullName: string;
    password: string;
    seedDemoTeam: boolean;
  }) => Promise<SeededAccountInfo[]>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [user, setUser] = useState<UserRecord | null>(null);
  const [scope, setScope] = useState<EffectiveScopePayload | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [bootstrapAccounts, setBootstrapAccounts] = useState<SeededAccountInfo[]>(
    []
  );

  const refreshMe = useCallback(async () => {
    try {
      const data = await api.me();
      setUser(data.user);
      setScope(data.scope);
      setSettings(data.settings);
      setNeedsSetup(false);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setScope(null);
        try {
          const status = await api.getBootstrapStatus();
          setNeedsSetup(status.needsSetup);
        } catch {
          setNeedsSetup(false);
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const login = async (username: string, password: string) => {
    await api.login(username, password);
    await refreshMe();
  };

  const bootstrapAdmin = async (payload: {
    username: string;
    fullName: string;
    password: string;
    seedDemoTeam: boolean;
  }) => {
    const res = await api.bootstrapAdmin(payload);
    setBootstrapAccounts(res.seededAccounts || []);
    await refreshMe();
    return res.seededAccounts || [];
  };

  const logout = async () => {
    try {
      await api.logout();
    } finally {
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
