import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { AppSettings, CaPermissions, UserRecord } from '../types/anomaly';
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
import { setActiveAlgiersBounds } from '../utils/osm';

interface AuthContextValue {
  user: UserRecord | null;
  scope: EffectiveScopePayload | null;
  settings: AppSettings | null;
  caPermissions: CaPermissions | null;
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

// Keeps the current reference when the server returns identical data, so a
// session check does not re-trigger every effect that depends on it.
function keepIfEqual<T>(next: T): (prev: T) => T {
  return (prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
}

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
  const [caPermissions, setCaPermissions] = useState<CaPermissions | null>(() => {
    return loadOfflineAuthSnapshot()?.caPermissions ?? null;
  });
  const [loading, setLoading] = useState(() => !loadOfflineAuthSnapshot());
  const [needsSetup, setNeedsSetup] = useState(false);
  const [bootstrapAccounts, setBootstrapAccounts] = useState<SeededAccountInfo[]>(
    []
  );

  const verifyMe = useCallback(
    async (): Promise<{ ok: boolean; error?: unknown }> => {
      try {
        const data = await api.me();
        setUser(keepIfEqual<UserRecord | null>(data.user));
        setScope(keepIfEqual<EffectiveScopePayload | null>(data.scope));
        setSettings(keepIfEqual<AppSettings | null>(data.settings));
        setCaPermissions(keepIfEqual<CaPermissions | null>(data.caPermissions ?? null));
        setNeedsSetup(false);
        saveOfflineAuthSnapshot({
          user: data.user,
          scope: data.scope,
          settings: data.settings,
          caPermissions: data.caPermissions ?? null,
          savedAt: new Date().toISOString(),
        });
        return { ok: true };
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          clearOfflineAuthSnapshot();
          setUser(null);
          setScope(null);
          setCaPermissions(null);
          try {
            const status = await api.getBootstrapStatus();
            setNeedsSetup(status.needsSetup);
          } catch {
            setNeedsSetup(false);
          }
          return { ok: false, error: err };
        }

        if (isOfflineNetworkError(err)) {
          const cached = loadOfflineAuthSnapshot();
          if (cached) {
            setUser(keepIfEqual<UserRecord | null>(cached.user));
            setScope(keepIfEqual<EffectiveScopePayload | null>(cached.scope));
            setSettings(keepIfEqual<AppSettings | null>(cached.settings));
            setCaPermissions(keepIfEqual<CaPermissions | null>(cached.caPermissions ?? null));
            setNeedsSetup(false);
            return { ok: true };
          }
        }
        return { ok: false, error: err };
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const refreshMe = useCallback(async (): Promise<boolean> => {
    const res = await verifyMe();
    return res.ok;
  }, [verifyMe]);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  useEffect(() => {
    setActiveAlgiersBounds(settings?.gpsBounds, settings?.enforceGpsBounds);
  }, [settings?.gpsBounds, settings?.enforceGpsBounds]);

  // Silent sliding session keep-alive: keeps executive & active sessions connected
  useEffect(() => {
    if (!user) return;
    let lastRefreshMs = Date.now();
    const MIN_GAP_MS = 5 * 60 * 1000;
    const INTERVAL_MS = 15 * 60 * 1000;

    const silentRenew = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (Date.now() - lastRefreshMs < MIN_GAP_MS) return;
      lastRefreshMs = Date.now();
      void api.refreshSession().catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          void refreshMe();
        }
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        silentRenew();
      }
    };
    const onOnline = () => {
      silentRenew();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        silentRenew();
      }
    }, INTERVAL_MS);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
    };
  }, [user, refreshMe]);

  const hydrateFromVerifiedAuth = useCallback(
    (payload: {
      user: UserRecord;
      scope: EffectiveScopePayload;
      settings?: AppSettings | null;
      caPermissions?: CaPermissions | null;
    }) => {
      setUser(keepIfEqual<UserRecord | null>(payload.user));
      setScope(keepIfEqual<EffectiveScopePayload | null>(payload.scope));
      const nextSettings = payload.settings ?? null;
      const nextCaPerms = payload.caPermissions ?? null;
      setSettings(keepIfEqual<AppSettings | null>(nextSettings));
      setCaPermissions(keepIfEqual<CaPermissions | null>(nextCaPerms));
      if (
        nextSettings ||
        payload.user.role === 'responsable_general' ||
        payload.user.role === 'intercepteur_reseaux' ||
        payload.user.role === 'responsable_ca'
      ) {
        saveOfflineAuthSnapshot({
          user: payload.user,
          scope: payload.scope,
          settings: nextSettings,
          caPermissions: nextCaPerms,
          savedAt: new Date().toISOString(),
        });
      }
      setNeedsSetup(false);
      setLoading(false);
    },
    []
  );

  const login = async (
    username: string,
    password: string,
    antiSpam?: { website?: string; formStartedAt?: number }
  ) => {
    let loginRes: Awaited<ReturnType<typeof api.login>>;
    try {
      loginRes = await api.login(username, password, antiSpam);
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

    const meResult = await verifyMe();
    if (!meResult.ok) {
      const err = meResult.error;
      if (isOfflineNetworkError(err)) {
        hydrateFromVerifiedAuth(loginRes);
        setTimeout(() => {
          void refreshMe();
        }, 1500);
        return;
      }
      if (err instanceof ApiError) {
        if (err.status === 401) {
          throw new Error(
            'Connexion validée mais la session n’a pas pu être maintenue (cookie ou jeton bloqué par le navigateur/proxy). Rechargez la page et réessayez.'
          );
        }
        throw err;
      }
      throw new Error(
        'Connexion validée mais la vérification de session a échoué. Rechargez la page et réessayez.'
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
    const meResult = await verifyMe();
    if (!meResult.ok) {
      if (isOfflineNetworkError(meResult.error) && res.scope) {
        hydrateFromVerifiedAuth({
          user: res.user,
          scope: res.scope,
          settings: res.settings,
        });
        return res.seededAccounts || [];
      }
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
      setCaPermissions(null);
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
        caPermissions,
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
