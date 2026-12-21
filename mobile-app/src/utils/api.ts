import * as SecureStore from 'expo-secure-store';
import {
  AnomalyEventRecord,
  AnomalyRecord,
  AnomalyStatus,
  AppSettings,
  CreateAnomalyPayload,
  EffectiveScope,
  FleetBroadcastRecord,
  MobileApkInfo,
  MobileChecklistSubmission,
  NotificationRecord,
  ReportNature,
  SocialPageRecord,
  TaxonomyData,
  TelemetryConnectionState,
  TelemetryGpsStatus,
  TelemetrySignalQuality,
  TreatmentHistoryItem,
  UserRecord,
  WeekId,
} from '../types/anomaly';

const TOKEN_STORE_KEY = 'wilaya_mobile_session_token_v1';
const SERVER_URL_STORE_KEY = 'wilaya_mobile_server_url_v1';

export const DEFAULT_SERVER_URL = 'https://scooter-network.tail9ac582.ts.net';

let memorySessionToken: string | null = null;
let memoryServerUrl: string = normalizeServerUrl(DEFAULT_SERVER_URL);

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const looksLocal =
    /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(trimmed) ||
    /:\d+$/.test(trimmed);
  return `${looksLocal ? 'http' : 'https'}://${trimmed}`;
}

export async function hydrateAuthStorage(): Promise<{
  serverUrl: string;
  sessionToken: string | null;
}> {
  try {
    const [storedUrl, storedToken] = await Promise.all([
      SecureStore.getItemAsync(SERVER_URL_STORE_KEY),
      SecureStore.getItemAsync(TOKEN_STORE_KEY),
    ]);
    if (storedUrl) {
      await SecureStore.deleteItemAsync(SERVER_URL_STORE_KEY);
    }
    memoryServerUrl = DEFAULT_SERVER_URL;
    if (storedToken) {
      memorySessionToken = storedToken;
    }
  } catch {
    // Fallback cleanly if SecureStore fails on simulator
  }
  return {
    serverUrl: memoryServerUrl,
    sessionToken: memorySessionToken,
  };
}

export async function setStoredServerUrl(url: string): Promise<string> {
  void url;
  memoryServerUrl = DEFAULT_SERVER_URL;
  try {
    await SecureStore.setItemAsync(SERVER_URL_STORE_KEY, DEFAULT_SERVER_URL);
  } catch {
    // ignore storage errors
  }
  return DEFAULT_SERVER_URL;
}

export function getServerUrlSync(): string {
  return memoryServerUrl;
}

export async function setStoredSessionToken(token: string | null): Promise<void> {
  memorySessionToken = token;
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_STORE_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_STORE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getSessionTokenSync(): string | null {
  return memorySessionToken;
}

export function resolveMediaUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl) return undefined;
  if (/^(https?:|file:|content:|data:)/i.test(rawUrl)) {
    return rawUrl;
  }
  const base = memoryServerUrl;
  if (!base) return rawUrl;
  const path = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  return `${base}${path}`;
}

export function buildTelemetryWsUrl(): string | null {
  if (!memoryServerUrl) return null;
  const wsBase = memoryServerUrl
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://');
  return `${wsBase}/api/telemetry/ws`;
}

export function isOfflineNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
  }
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('network') ||
      msg.includes('failed to fetch') ||
      msg.includes('abort') ||
      msg.includes('timeout') ||
      msg.includes('offline')
    );
  }
  return false;
}

export async function checkServerHealth(
  candidateUrl: string
): Promise<{ ok: boolean; normalizedUrl: string; error?: string }> {
  const normalizedUrl = normalizeServerUrl(candidateUrl);
  if (!normalizedUrl) {
    return {
      ok: false,
      normalizedUrl: '',
      error: 'Veuillez saisir l’adresse du serveur API.',
    };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const res = await fetch(`${normalizedUrl}/api/health`, {
      method: 'GET',
      headers: {
        'X-Client-Platform': 'mobile-native',
        'X-Requested-With': 'XMLHttpRequest',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        normalizedUrl,
        error: `Réponse HTTP ${res.status}`,
      };
    }
    const json = (await res.json()) as { ok?: boolean };
    if (!json?.ok) {
      return {
        ok: false,
        normalizedUrl,
        error: 'Le serveur ne répond pas correctement.',
      };
    }
    return { ok: true, normalizedUrl };
  } catch (err) {
    return {
      ok: false,
      normalizedUrl,
      error:
        err instanceof Error
          ? err.message
          : 'Impossible de contacter le serveur.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { json?: unknown; overrideBaseUrl?: string } = {}
): Promise<T> {
  const baseUrl = options.overrideBaseUrl
    ? normalizeServerUrl(options.overrideBaseUrl)
    : memoryServerUrl;

  if (!baseUrl) {
    throw new ApiError(
      0,
      'SERVER_URL_MISSING',
      'Adresse du serveur API non configurée.'
    );
  }

  const targetUrl = path.startsWith('http')
    ? path
    : `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const headers = new Headers(options.headers || {});
  headers.set('X-Client-Platform', 'mobile-native');
  headers.set('X-Requested-With', 'XMLHttpRequest');
  const tokenUsed = memorySessionToken;
  if (tokenUsed && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${tokenUsed}`);
  }

  let body = options.body;
  if (options.json !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(options.json);
  }

  const method = (options.method || 'GET').toUpperCase();
  const canRetry =
    method === 'GET' || method === 'HEAD' || path === '/api/auth/login';
  const maxAttempts = canRetry ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    let res: Response;
    try {
      res = await fetch(targetUrl, {
        ...options,
        headers,
        body,
        signal: options.signal ?? controller.signal,
      });
    } catch (networkErr) {
      clearTimeout(timer);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      throw new ApiError(
        0,
        'NETWORK_ERROR',
        'Connexion réseau impossible avec le serveur API.',
        networkErr
      );
    } finally {
      clearTimeout(timer);
    }

    if (res.status === 401 && path !== '/api/auth/login') {
      if (memorySessionToken === tokenUsed) {
        await setStoredSessionToken(null);
      }
    }

    if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, 450));
      continue;
    }

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok) {
      if (contentType.includes('application/json')) {
        try {
          const payload = (await res.json()) as {
            error?: string;
            code?: string;
            duplicates?: unknown;
          };
          throw new ApiError(
            res.status,
            payload.code || `HTTP_${res.status}`,
            payload.error || `Erreur HTTP ${res.status}`,
            payload
          );
        } catch (err) {
          if (err instanceof ApiError) throw err;
        }
      }
      throw new ApiError(
        res.status,
        `HTTP_${res.status}`,
        `Erreur serveur HTTP ${res.status}`
      );
    }

    if (res.status === 204) return undefined as T;
    if (!contentType.includes('application/json')) {
      throw new ApiError(
        res.status,
        'INVALID_RESPONSE',
        'Réponse serveur inattendue.'
      );
    }
    return (await res.json()) as T;
  }

  throw new ApiError(0, 'NETWORK_ERROR', 'Impossible de joindre le serveur.');
}

export interface ReferentielApiResponse extends TaxonomyData {
  circonscriptions: unknown[];
  weeks: { id: WeekId; label: string; startDate: string; endDate: string }[];
  socialPlatforms: { id: string; label: string }[];
}

export interface GeoSearchResult {
  place_id: number | string;
  display_name: string;
  lat: string;
  lon: string;
  address?: Record<string, string>;
}

export interface GeoReverseResult {
  place_id?: number | string;
  display_name?: string;
  address?: {
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    city_district?: string;
    town?: string;
    city?: string;
    county?: string;
    state?: string;
  };
}

export const mobileApi = {
  login: async (username: string, password: string, overrideBaseUrl?: string) => {
    const res = await apiFetch<{
      user: UserRecord;
      scope: EffectiveScope;
      settings?: AppSettings;
      sessionToken?: string;
    }>('/api/auth/login', {
      method: 'POST',
      overrideBaseUrl,
      json: { username, password },
    });
    if (overrideBaseUrl) {
      await setStoredServerUrl(overrideBaseUrl);
    }
    if (res.sessionToken) {
      await setStoredSessionToken(res.sessionToken);
    }
    return res;
  },

  logout: async () => {
    try {
      return await apiFetch<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
      });
    } finally {
      await setStoredSessionToken(null);
    }
  },

  me: () =>
    apiFetch<{
      user: UserRecord;
      scope: EffectiveScope;
      settings: AppSettings;
    }>('/api/auth/me'),

  changePassword: async (currentPassword: string, newPassword: string) => {
    const res = await apiFetch<{ ok: boolean; sessionToken?: string }>(
      '/api/auth/change-password',
      {
        method: 'POST',
        json: { currentPassword, newPassword },
      }
    );
    if (res.sessionToken) {
      await setStoredSessionToken(res.sessionToken);
    }
    return res;
  },

  getReferentiel: () => apiFetch<ReferentielApiResponse>('/api/referentiel'),

  listAnomalies: (params?: { week?: string; status?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.week) qs.set('week', params.week);
    if (params?.status) qs.set('status', params.status);
    if (params?.q) qs.set('q', params.q);
    const q = qs.toString();
    return apiFetch<{ anomalies: AnomalyRecord[] }>(
      `/api/anomalies${q ? `?${q}` : ''}`
    );
  },

  createAnomaly: (payload: CreateAnomalyPayload) =>
    apiFetch<{ anomaly: AnomalyRecord }>('/api/anomalies', {
      method: 'POST',
      json: payload,
    }),

  patchAnomaly: (
    id: string,
    payload: Partial<CreateAnomalyPayload> & {
      reportNature?: ReportNature;
      assignedTo?: number | null;
    }
  ) =>
    apiFetch<{ anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        json: payload,
      }
    ),

  qualifyInterception: (
    id: string,
    payload: {
      coordinates: { lat: number; lng: number };
      placeId?: string;
      location?: string;
      notes?: string;
      photoBefore?: string;
    }
  ) =>
    apiFetch<{ anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}/qualify`,
      {
        method: 'POST',
        json: payload,
      }
    ),

  updateAnomalyStatus: (
    id: string,
    status: AnomalyStatus,
    comment?: string,
    force?: boolean
  ) =>
    apiFetch<{ anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}/status`,
      {
        method: 'POST',
        json: { status, comment, force },
      }
    ),

  uploadAnomalyPhoto: (
    id: string,
    kind: 'avant' | 'apres',
    fileUri: string,
    mimeType = 'image/jpeg'
  ) => {
    const fd = new FormData();
    fd.append('kind', kind);
    fd.append('photo', {
      uri: fileUri,
      name: `${kind}_${Date.now()}.jpg`,
      type: mimeType,
    } as unknown as Blob);
    return apiFetch<{ photoId: number; url: string; anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}/photos`,
      {
        method: 'POST',
        body: fd,
      }
    );
  },

  getAnomalyEvents: (id: string) =>
    apiFetch<{ events: AnomalyEventRecord[] }>(
      `/api/anomalies/${encodeURIComponent(id)}/events`
    ),

  getTreatmentHistory: (params?: { mineOnly?: boolean; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.mineOnly) qs.set('mineOnly', '1');
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return apiFetch<{ history: TreatmentHistoryItem[] }>(
      `/api/anomalies/history${q ? `?${q}` : ''}`
    );
  },

  listSocialPages: () =>
    apiFetch<{ pages: SocialPageRecord[] }>('/api/social-pages'),

  listActiveBroadcasts: () =>
    apiFetch<{ broadcasts: FleetBroadcastRecord[] }>('/api/broadcasts'),

  listNotifications: (params?: { limit?: number; unreadOnly?: boolean }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.unreadOnly) qs.set('unreadOnly', '1');
    const q = qs.toString();
    return apiFetch<{
      notifications: NotificationRecord[];
      unreadCount: number;
      urgentUnreadCount?: number;
    }>(`/api/notifications${q ? `?${q}` : ''}`);
  },

  markNotificationRead: (id: number) =>
    apiFetch<{ ok: boolean; unreadCount?: number }>(
      `/api/notifications/${id}/read`,
      { method: 'POST' }
    ),

  markAllNotificationsRead: () =>
    apiFetch<{ ok: boolean; unreadCount?: number }>(
      '/api/notifications/read-all',
      { method: 'POST' }
    ),

  sendTelemetryHeartbeat: (payload: {
    batteryLevel?: number | null;
    isCharging?: boolean | null;
    currentSpeedKmh?: number | null;
    avgSpeedKmh?: number | null;
    connectionState?: TelemetryConnectionState | null;
    signalQuality?: TelemetrySignalQuality | null;
    lat?: number | null;
    lng?: number | null;
    gpsStatus?: TelemetryGpsStatus | null;
    gpsAccuracyM?: number | null;
    appVersion?: string | null;
  }) =>
    apiFetch<{ ok: boolean }>('/api/telemetry/heartbeat', {
      method: 'POST',
      json: payload,
    }),

  getMobileApkInfo: () => apiFetch<MobileApkInfo>('/api/mobile/apk/info'),

  requestApkDownloadTicket: () =>
    apiFetch<{ downloadUrl: string; expiresInSec: number }>(
      '/api/mobile/apk/download-ticket',
      { method: 'POST' }
    ),

  getTodayMobileChecklist: () =>
    apiFetch<{ submission: MobileChecklistSubmission | null }>(
      '/api/mobile/checklist-submissions/today'
    ),

  submitMobileChecklist: (payload: { checkedIds: string[]; appVersion?: string | null }) =>
    apiFetch<{ ok: boolean; submission: MobileChecklistSubmission }>(
      '/api/mobile/checklist-submissions',
      {
        method: 'POST',
        json: payload,
      }
    ),

  searchGeo: (q: string) =>
    apiFetch<GeoSearchResult[]>(
      `/api/geo/search?q=${encodeURIComponent(q)}`
    ),

  reverseGeo: (lat: number, lng: number) =>
    apiFetch<GeoReverseResult>(
      `/api/geo/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`
    ),

  resolveMapsLink: (url: string) =>
    apiFetch<{
      ok: boolean;
      lat: number;
      lng: number;
      resolvedUrl: string;
      label?: string;
    }>(`/api/geo/resolve-link?url=${encodeURIComponent(url)}`),
};
