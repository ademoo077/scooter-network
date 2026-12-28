import {
  AnomalyEventRecord,
  AnomalyOrigin,
  AnomalyPriority,
  AnomalyRecord,
  AnomalyStatus,
  AnomalyTypeId,
  AppSettings,
  AssignmentProposalRecord,
  AssignmentRecord,
  AuditLogRecord,
  CaPermissionOverrides,
  CaPermissions,
  CirconscriptionId,
  EpicCode,
  NotificationRecord,
  PhotoRecord,
  ReportNature,
  RestoreBackupSummary,
  ScooterGpsTrackResponse,
  ScooterTelemetrySnapshot,
  ScooterTelemetryUnit,
  SectionRecord,
  SocialPageRecord,
  SocialPlatform,
  TelemetryConnectionState,
  TelemetrySignalQuality,
  TreatmentHistoryItem,
  UserRecord,
  UserRole,
  WeekId,
} from '../types/anomaly';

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

const LEGACY_SESSION_TOKEN_KEY = 'wilaya_session_token_v1';
let memorySessionToken: string | null = null;

function clearLegacyStoredSessionToken(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(LEGACY_SESSION_TOKEN_KEY);
    }
  } catch {
    // localStorage unavailable in restricted mode
  }
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(LEGACY_SESSION_TOKEN_KEY);
    }
  } catch {
    // sessionStorage unavailable in restricted mode
  }
}

clearLegacyStoredSessionToken();

export function isOfflineNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return true;
  }
  if (err instanceof ApiError) {
    return err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504;
  }
  if (err instanceof TypeError) {
    return true;
  }
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('failed to fetch') ||
      msg.includes('network') ||
      msg.includes('load failed') ||
      msg.includes('offline')
    );
  }
  return false;
}

export function setFallbackSessionToken(token: string | null): void {
  memorySessionToken = token;
  clearLegacyStoredSessionToken();
}

export function getFallbackSessionToken(): string | null {
  return memorySessionToken;
}

const RETRYABLE_AUTH_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/me',
  '/api/auth/bootstrap-status',
  '/api/auth/login-config',
]);

function isTransientStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

function shouldAutoRetry(url: string, method: string): boolean {
  const upper = method.toUpperCase();
  if (upper === 'GET' || upper === 'HEAD') return true;
  return RETRYABLE_AUTH_PATHS.has(url.split('?')[0]);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { json?: unknown } = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const canRetry = shouldAutoRetry(url, method);
  const maxAttempts = canRetry ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const headers = new Headers(options.headers || {});
    headers.set('X-Requested-With', 'XMLHttpRequest');
    const tokenUsed = getFallbackSessionToken();
    if (tokenUsed && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${tokenUsed}`);
    }

    let body = options.body;
    if (options.json !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(options.json);
    }

    let res: Response;
    try {
      res = await fetch(url, {
        ...options,
        headers,
        body,
        credentials: 'include',
      });
    } catch (networkErr) {
      const online = typeof navigator === 'undefined' || navigator.onLine !== false;
      if (attempt < maxAttempts && online) {
        await sleep(450);
        continue;
      }
      throw new ApiError(
        0,
        'NETWORK_ERROR',
        online
          ? 'Impossible de joindre le serveur ou le proxy HTTPS. Vérifiez la connexion et réessayez.'
          : 'Connexion Internet indisponible. Vérifiez votre réseau.',
        networkErr
      );
    }

    if (
      res.status === 401 &&
      url !== '/api/auth/login' &&
      url !== '/api/auth/bootstrap'
    ) {
      if (getFallbackSessionToken() === tokenUsed) {
        setFallbackSessionToken(null);
      }
    }

    if (isTransientStatus(res.status) && attempt < maxAttempts) {
      await sleep(450);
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
        isTransientStatus(res.status)
          ? 'Le serveur est momentanément indisponible (proxy HTTPS). Réessayez dans quelques secondes.'
          : `Erreur HTTP ${res.status}`
      );
    }

    if (res.status === 204) return undefined as T;
    if (!contentType.includes('application/json')) {
      throw new ApiError(res.status, 'INVALID_RESPONSE', 'Réponse serveur inattendue.');
    }
    return (await res.json()) as T;
  }

  throw new ApiError(0, 'NETWORK_ERROR', 'Impossible de joindre le serveur.');
}

export interface EffectiveScopePayload {
  all: boolean;
  circonscriptions: CirconscriptionId[];
  communes: string[];
}

export interface AuthMeResponse {
  user: UserRecord;
  scope: EffectiveScopePayload;
  settings: AppSettings | null;
  caPermissions?: CaPermissions;
}

export interface BootstrapStatusResponse {
  needsSetup: boolean;
  hasEnvAdminPassword: boolean;
}

export interface SeededAccountInfo {
  username: string;
  fullName: string;
  role: UserRole;
  temporaryPassword?: string;
}

export interface AnomalyPayload {
  week: WeekId;
  circonscription: CirconscriptionId;
  commune: string;
  type: AnomalyTypeId;
  groupeOrdre?: number;
  domaineOrdre?: number;
  domaineAr?: string;
  subTypeOrdre?: number;
  subTypeAr?: string;
  priority: AnomalyPriority;
  epic: EpicCode;
  status: AnomalyStatus;
  reportedAt?: string;
  location: string;
  notes?: string;
  coordinates?: { lat: number; lng: number };
  placeId?: string;
  origin: AnomalyOrigin;
  reportNature?: ReportNature;
  sourcePageId?: string;
  sourcePlatform?: SocialPlatform;
  sourceUrl?: string;
  photoBefore?: string;
  photoAfter?: string;
  confirmDuplicate?: boolean;
}

export type PatchAnomalyPayload = Partial<
  Omit<AnomalyPayload, 'sourcePageId' | 'sourcePlatform' | 'sourceUrl'>
> & {
  sourcePageId?: string | null;
  sourcePlatform?: SocialPlatform | null;
  sourceUrl?: string | null;
  assignedTo?: number | null;
};

export interface TaxonomyGroupPayload {
  ordre?: number;
  labelFr: string;
  labelAr: string;
  active?: boolean;
}

export interface TaxonomySubTypePayload {
  ordre?: number;
  labelFr?: string;
  labelAr: string;
  active?: boolean;
}

export interface TaxonomyDomainPayload {
  ordre?: number;
  groupeOrdre: number;
  labelFr?: string;
  domaineAr: string;
  macroType: string;
  suggestedEpic: string;
  priority?: AnomalyPriority;
  active?: boolean;
}

export interface TaxonomyTypePayload {
  id?: string;
  labelFr: string;
  labelAr: string;
  shortLabelAr?: string;
  color?: string;
  active?: boolean;
}

export interface TaxonomyEpicPayload {
  code?: string;
  displayCode: string;
  label: string;
  fullName?: string;
  missionsAr?: string[];
  missionsFr?: string[];
  scopeAr?: string;
  scopeFr?: string;
  allowedCirconscriptions?: CirconscriptionId[] | 'all';
  noteScope?: string;
  active?: boolean;
}

export interface TaxonomyGroup {
  ordre: number;
  labelFr: string;
  labelAr: string;
  active?: boolean;
}

export interface TaxonomySubType {
  ordre: number;
  labelFr?: string;
  labelAr: string;
  active?: boolean;
}

export interface TaxonomyDomain {
  ordre: number;
  groupeOrdre: number;
  labelFr?: string;
  domaineAr: string;
  macroType: string;
  suggestedEpic: string;
  priority?: AnomalyPriority;
  active?: boolean;
  types: TaxonomySubType[];
}

export interface TaxonomyType {
  id: string;
  labelFr: string;
  labelAr: string;
  shortLabelAr: string;
  color: string;
  active?: boolean;
}

export interface TaxonomyEpic {
  code: string;
  displayCode: string;
  label: string;
  fullName: string;
  missionsAr: string[];
  missionsFr: string[];
  scopeAr: string;
  scopeFr: string;
  allowedCirconscriptions: CirconscriptionId[] | 'all';
  noteScope?: string;
  active?: boolean;
}

export interface TaxonomyData {
  groups: TaxonomyGroup[];
  domains: TaxonomyDomain[];
  anomalyTypes: TaxonomyType[];
  epics: TaxonomyEpic[];
}

export interface ReferentielResponse extends TaxonomyData {
  circonscriptions: unknown[];
  weeks: { id: WeekId; label: string; startDate: string; endDate: string }[];
  socialPlatforms: { id: SocialPlatform; label: string }[];
}

export interface ScooterScoreBreakdown {
  resolutionPts: number;
  slaPts: number;
  evidencePts: number;
  qualityPts: number;
  volumePts: number;
}

export interface ScooterLeaderboardItem {
  rank: number;
  userId: number;
  username: string;
  fullName: string;
  sectionId: number | null;
  sectionName: string | null;
  active: boolean;
  assignedCommunes: string[];
  assignedCount: number;
  treatedCount: number;
  inProgressCount: number;
  openCount: number;
  overdueCount: number;
  criticalTreatedCount: number;
  weekTreatedCount: number;
  avgDelayDays: number | null;
  resolutionRate: number;
  onTimeRate: number;
  evidenceRate: number;
  rejectionRate: number;
  hasActivity: boolean;
  score: number;
  scoreBreakdown: ScooterScoreBreakdown;
}

export interface MobileApkInfo {
  available: boolean;
  filename: string;
  version: string | null;
  sizeBytes: number | null;
  updatedAt: string | null;
  downloadUrl: string;
}

export const api = {
  getMobileApkInfo: () => apiFetch<MobileApkInfo>('/api/mobile/apk/info'),
  getAdminMobileApkInfo: () => apiFetch<MobileApkInfo>('/api/admin/mobile-apk/info'),
  uploadMobileApk: async (file: File) => {
    const form = new FormData();
    form.append('apk', file);
    return apiFetch<MobileApkInfo & { ok?: boolean }>('/api/admin/mobile-apk', { method: 'POST', body: form });
  },
  getAdminMobileChecklists: (date?: string) =>
    apiFetch<{ date: string; submissions: import('../types/anomaly').MobileChecklistSubmission[] }>(
      `/api/admin/mobile-checklists${date ? `?date=${encodeURIComponent(date)}` : ''}`
    ),

  getBootstrapStatus: () =>
    apiFetch<BootstrapStatusResponse>('/api/auth/bootstrap-status'),
  bootstrapAdmin: async (payload: {
    username: string;
    fullName: string;
    password: string;
    seedDemoTeam: boolean;
    website?: string;
    formStartedAt?: number;
  }) => {
    const res = await apiFetch<{
      user: UserRecord;
      scope?: EffectiveScopePayload;
      settings?: AppSettings;
      seededAccounts: SeededAccountInfo[];
      sessionToken?: string;
    }>('/api/auth/bootstrap', { method: 'POST', json: payload });
    if (res.sessionToken) setFallbackSessionToken(res.sessionToken);
    return res;
  },
  login: async (
    username: string,
    password: string,
    antiSpam?: { website?: string; formStartedAt?: number }
  ) => {
    const res = await apiFetch<{
      user: UserRecord;
      scope: EffectiveScopePayload;
      settings?: AppSettings;
      sessionToken?: string;
    }>('/api/auth/login', {
      method: 'POST',
      json: { username, password, ...antiSpam },
    });
    if (res.sessionToken) setFallbackSessionToken(res.sessionToken);
    return res;
  },
  logout: async () => {
    try {
      return await apiFetch<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
      });
    } finally {
      setFallbackSessionToken(null);
    }
  },
  me: () => apiFetch<AuthMeResponse>('/api/auth/me'),
  refreshSession: async () => {
    const res = await apiFetch<{
      ok: boolean;
      sessionToken?: string;
      expiresInHours?: number;
    }>('/api/auth/refresh', { method: 'POST' });
    if (res.sessionToken) setFallbackSessionToken(res.sessionToken);
    return res;
  },
  changePassword: async (currentPassword: string, newPassword: string) => {
    const res = await apiFetch<{ ok: boolean; sessionToken?: string }>(
      '/api/auth/change-password',
      {
        method: 'POST',
        json: { currentPassword, newPassword },
      }
    );
    if (res.sessionToken) setFallbackSessionToken(res.sessionToken);
    return res;
  },

  getReferentiel: () => apiFetch<ReferentielResponse>('/api/referentiel'),
  getTaxonomy: () =>
    apiFetch<{ taxonomy: TaxonomyData }>('/api/admin/taxonomy'),

  createTaxonomyGroup: (payload: TaxonomyGroupPayload) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>('/api/admin/taxonomy/groups', {
      method: 'POST',
      json: payload,
    }),
  updateTaxonomyGroup: (ordre: number, payload: Partial<TaxonomyGroupPayload>) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/groups/${ordre}`,
      { method: 'PATCH', json: payload }
    ),
  deleteTaxonomyGroup: (ordre: number) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/groups/${ordre}`,
      { method: 'DELETE' }
    ),

  createTaxonomyDomain: (payload: TaxonomyDomainPayload) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>('/api/admin/taxonomy/domains', {
      method: 'POST',
      json: payload,
    }),
  updateTaxonomyDomain: (ordre: number, payload: Partial<TaxonomyDomainPayload>) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/domains/${ordre}`,
      { method: 'PATCH', json: payload }
    ),
  deleteTaxonomyDomain: (ordre: number) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/domains/${ordre}`,
      { method: 'DELETE' }
    ),

  createTaxonomySubtype: (domainOrdre: number, payload: TaxonomySubTypePayload) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/domains/${domainOrdre}/subtypes`,
      { method: 'POST', json: payload }
    ),
  updateTaxonomySubtype: (
    domainOrdre: number,
    ordre: number,
    payload: Partial<TaxonomySubTypePayload>
  ) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/domains/${domainOrdre}/subtypes/${ordre}`,
      { method: 'PATCH', json: payload }
    ),
  deleteTaxonomySubtype: (domainOrdre: number, ordre: number) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/domains/${domainOrdre}/subtypes/${ordre}`,
      { method: 'DELETE' }
    ),

  createTaxonomyType: (payload: TaxonomyTypePayload & { id: string }) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>('/api/admin/taxonomy/types', {
      method: 'POST',
      json: payload,
    }),
  updateTaxonomyType: (id: string, payload: Partial<TaxonomyTypePayload>) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/types/${encodeURIComponent(id)}`,
      { method: 'PATCH', json: payload }
    ),
  deleteTaxonomyType: (id: string) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/types/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  createTaxonomyEpic: (payload: TaxonomyEpicPayload & { code: string }) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>('/api/admin/taxonomy/epics', {
      method: 'POST',
      json: payload,
    }),
  updateTaxonomyEpic: (code: string, payload: Partial<TaxonomyEpicPayload>) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/epics/${encodeURIComponent(code)}`,
      { method: 'PATCH', json: payload }
    ),
  deleteTaxonomyEpic: (code: string) =>
    apiFetch<{ ok: boolean; taxonomy: TaxonomyData }>(
      `/api/admin/taxonomy/epics/${encodeURIComponent(code)}`,
      { method: 'DELETE' }
    ),

  listAnomalies: (params?: {
    week?: string;
    status?: string;
    circonscription?: string;
    commune?: string;
    validationStatus?: string;
    mine?: boolean;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && v !== false) {
          qs.set(k, String(v));
        }
      });
    }
    const query = qs.toString();
    return apiFetch<{ anomalies: AnomalyRecord[] }>(
      `/api/anomalies${query ? `?${query}` : ''}`
    );
  },

  createAnomaly: (payload: AnomalyPayload) =>
    apiFetch<{ anomaly: AnomalyRecord }>('/api/anomalies', {
      method: 'POST',
      json: payload,
    }),

  patchAnomaly: (id: string, payload: PatchAnomalyPayload) =>
    apiFetch<{ anomaly: AnomalyRecord }>(`/api/anomalies/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      json: payload,
    }),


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
      { method: 'POST', json: payload }
    ),

  updateAnomalyStatus: (
    id: string,
    status: AnomalyStatus,
    comment?: string,
    force?: boolean
  ) =>
    apiFetch<{ anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}/status`,
      { method: 'POST', json: { status, comment, force } }
    ),

  uploadAnomalyPhoto: (
    id: string,
    kind: 'avant' | 'apres',
    file: File | Blob
  ) => {
    const fd = new FormData();
    fd.append('kind', kind);
    fd.append('photo', file);
    return apiFetch<{ photoId: number; url: string; anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}/photos`,
      { method: 'POST', body: fd }
    );
  },

  /** Dedicated treatment call for responsable_ca: ONLY sends photo (APRÈS) and optional comment. */
  treatAnomalyCa: (id: string, photoFile: File | Blob, comment?: string) => {
    const fd = new FormData();
    fd.append('photo', photoFile);
    if (comment && comment.trim().length > 0) {
      fd.append('comment', comment.trim());
    }
    return apiFetch<{ anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}/treat`,
      { method: 'POST', body: fd }
    );
  },

  /** Scoped AI synthesis summary for responsable_ca (server computes stats & caches result). */
  getCaSynthesisSummary: (payload: {
    periodKey?: string;
    week?: string;
    dateFrom?: string;
    dateTo?: string;
    lang?: 'fr' | 'ar';
    force?: boolean;
  }) =>
    apiFetch<{
      headline: string;
      overview: string;
      achievements: string[];
      persistentHotspots: string[];
      recommendation: string;
      generatedAt: string;
      cached: boolean;
      periodKey: string;
      lang: 'fr' | 'ar';
      statsSnapshot: {
        total: number;
        treated: number;
        inProgress: number;
        untreated: number;
        rate: number;
      };
    }>('/api/ca/synthesis-summary', { method: 'POST', json: payload }),

  getCaAnomalyHistory: (id: string) =>
    apiFetch<{
      anomalyId: string;
      timeline: {
        id: number;
        eventType: string;
        fromStatus: string | null;
        toStatus: string | null;
        note: string | null;
        actorName: string;
        actorRole: string;
        createdAt: string;
      }[];
    }>(`/api/ca/anomalies/${encodeURIComponent(id)}/history`),

  validateAnomaly: (
    id: string,
    decision: 'valide' | 'rejete',
    comment?: string
  ) =>
    apiFetch<{ anomaly: AnomalyRecord }>(
      `/api/anomalies/${encodeURIComponent(id)}/validate`,
      { method: 'POST', json: { decision, comment } }
    ),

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

  deleteAnomaly: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/anomalies/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getStatsSummary: (week?: WeekId, period: 'week' | 'all' = 'all') => {
    const qs = new URLSearchParams();
    if (week) qs.set('week', week);
    if (period) qs.set('period', period);
    const q = qs.toString();
    return apiFetch<{
      period: 'week' | 'all';
      week: WeekId;
      overdueCount: number;
      overdueIds?: string[];
      pendingValidationCount: number;
      scooterLeaderboard: ScooterLeaderboardItem[];
    }>(`/api/stats/summary${q ? `?${q}` : ''}`);
  },

  listSocialPages: () =>
    apiFetch<{ pages: SocialPageRecord[] }>('/api/social-pages'),
  createSocialPage: (payload: Omit<SocialPageRecord, 'id' | 'createdAt'>) =>
    apiFetch<{ page: SocialPageRecord }>('/api/social-pages', {
      method: 'POST',
      json: payload,
    }),
  updateSocialPage: (
    id: string,
    payload: Partial<Omit<SocialPageRecord, 'id' | 'createdAt'>>
  ) =>
    apiFetch<{ page: SocialPageRecord }>(
      `/api/social-pages/${encodeURIComponent(id)}`,
      { method: 'PATCH', json: payload }
    ),
  deleteSocialPage: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/social-pages/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Admin & Chef endpoints
  listUsers: () =>
    apiFetch<{ users: (UserRecord & { activeAssignments: AssignmentRecord[] })[] }>(
      '/api/users'
    ),
  createUser: (payload: {
    username: string;
    fullName: string;
    role: UserRole;
    sectionId?: number | null;
    circonscriptionId?: CirconscriptionId | null;
    phone?: string | null;
    temporaryPassword?: string;
  }) =>
    apiFetch<{ user: UserRecord; temporaryPassword: string }>('/api/users', {
      method: 'POST',
      json: payload,
    }),
  patchUser: (
    id: number,
    payload: {
      username?: string;
      fullName?: string;
      role?: UserRole;
      sectionId?: number | null;
      circonscriptionId?: CirconscriptionId | null;
      phone?: string | null;
      active?: boolean;
    }
  ) =>
    apiFetch<{ ok?: boolean; username?: string; user?: UserRecord }>(`/api/users/${id}`, {
      method: 'PATCH',
      json: payload,
    }),

  // Admin 14-CA control console
  getAdminCaOverview: () =>
    apiFetch<{
      globalDefaults: CaPermissions;
      items: {
        id: CirconscriptionId;
        label: string;
        labelAr: string;
        communesCount: number;
        total: number;
        treated: number;
        inProgress: number;
        untreated: number;
        rate: number;
        rank: number;
        activeAccount: {
          id: number;
          username: string;
          fullName: string;
          phone: string;
          active: boolean;
          mustChangePassword: boolean;
        } | null;
        inactiveAccounts: {
          id: number;
          username: string;
          fullName: string;
          active: boolean;
        }[];
        overrides: CaPermissionOverrides;
        effectivePermissions: CaPermissions;
        lastActivityAt: string | null;
      }[];
      ranking: {
        id: CirconscriptionId;
        label: string;
        labelAr: string;
        total: number;
        treated: number;
        untreated: number;
        rate: number;
        rank: number;
      }[];
    }>('/api/admin/ca/overview'),

  provisionAdminCaAccounts: (
    accounts: {
      circonscriptionId: CirconscriptionId;
      action: 'create' | 'reset' | 'reactivate';
      userId?: number;
    }[]
  ) =>
    apiFetch<{
      accounts: {
        circonscriptionId: CirconscriptionId;
        label: string;
        labelAr: string;
        userId: number;
        username: string;
        temporaryPassword: string;
        action: 'create' | 'reset' | 'reactivate';
      }[];
      fileName: string;
      xlsxBase64: string;
    }>('/api/admin/ca/accounts/provision', {
      method: 'POST',
      json: { accounts },
    }),

  updateAdminCaGlobalPermissions: (patch: Partial<CaPermissions>) =>
    apiFetch<{ globalDefaults: CaPermissions }>('/api/admin/ca/permissions', {
      method: 'PATCH',
      json: patch,
    }),

  updateAdminCaPermissions: (
    circonscriptionId: CirconscriptionId,
    patch: Partial<CaPermissionOverrides>
  ) =>
    apiFetch<{
      circonscriptionId: CirconscriptionId;
      overrides: CaPermissionOverrides;
      effectivePermissions: CaPermissions;
    }>(`/api/admin/ca/${encodeURIComponent(circonscriptionId)}/permissions`, {
      method: 'PATCH',
      json: patch,
    }),

  getAdminCaActivity: (params?: {
    circonscriptionId?: CirconscriptionId;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.circonscriptionId) qs.set('circonscriptionId', params.circonscriptionId);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return apiFetch<{
      entries: {
        id: number;
        action: string;
        entity: string;
        entityId: string | null;
        circonscriptionId: string | null;
        actorName: string;
        actorUsername: string | null;
        details: Record<string, unknown>;
        createdAt: string;
      }[];
    }>(`/api/admin/ca/activity${q ? `?${q}` : ''}`);
  },
  resetUserPassword: (id: number, newPassword?: string) =>
    apiFetch<{ temporaryPassword: string }>(`/api/users/${id}/reset-password`, {
      method: 'POST',
      json: newPassword ? { newPassword } : {},
    }),
  revokeUserSessions: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/users/${id}/revoke-sessions`, {
      method: 'POST',
    }),
  deleteUser: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),

  getUserAssignmentsHistory: (id: number) =>
    apiFetch<{ history: AssignmentRecord[] }>(`/api/users/${id}/assignments/history`),

  replaceUserAssignments: (
    id: number,
    items: { circonscriptionId: CirconscriptionId; commune: string; isPrimary?: boolean }[],
    reason: string
  ) =>
    apiFetch<{ assignments: AssignmentRecord[] }>(`/api/users/${id}/assignments`, {
      method: 'PUT',
      json: { items, reason },
    }),

  transferAssignments: (fromUserId: number, toUserId: number, reason: string) =>
    apiFetch<{ transferredCount: number }>(
      `/api/users/${fromUserId}/transfer-assignments`,
      { method: 'POST', json: { toUserId, reason } }
    ),

  getCoverage: async () => {
    const raw = await apiFetch<{
      coverage: {
        circonscriptionId: CirconscriptionId;
        label: string;
        labelAr: string;
        communes: {
          commune: string;
          communeAr: string;
          scooters: {
            userId: number;
            username: string;
            fullName: string;
            isPrimary: boolean;
          }[];
          status: 'covered' | 'uncovered' | 'overcovered';
        }[];
      }[];
    }>('/api/assignments/coverage');

    const flat: {
      circonscriptionId: CirconscriptionId;
      circonscriptionName: string;
      circonscriptionNameAr: string;
      commune: string;
      assignedScooters: {
        userId: number;
        username: string;
        fullName: string;
        isPrimary: boolean;
      }[];
    }[] = [];

    for (const ca of raw.coverage) {
      for (const com of ca.communes) {
        flat.push({
          circonscriptionId: ca.circonscriptionId,
          circonscriptionName: ca.label,
          circonscriptionNameAr: ca.labelAr,
          commune: com.commune,
          assignedScooters: com.scooters,
        });
      }
    }

    const totalCommunes = flat.length;
    const coveredCommunes = flat.filter(
      (r) => r.assignedScooters.length > 0
    ).length;

    return {
      totalCommunes,
      coveredCommunes,
      uncoveredCount: totalCommunes - coveredCommunes,
      coverage: flat,
    };
  },

  listSections: () => apiFetch<{ sections: SectionRecord[] }>('/api/sections'),
  createSection: (payload: {
    name: string;
    nameAr?: string;
    chefUserId?: number | null;
  }) =>
    apiFetch<{ section: SectionRecord }>('/api/sections', {
      method: 'POST',
      json: payload,
    }),
  patchSection: (
    id: number,
    payload: { name?: string; nameAr?: string | null; chefUserId?: number | null }
  ) =>
    apiFetch<{ section: SectionRecord }>(`/api/sections/${id}`, {
      method: 'PATCH',
      json: payload,
    }),
  deleteSection: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/sections/${id}`, { method: 'DELETE' }),

  listProposals: () =>
    apiFetch<{ proposals: AssignmentProposalRecord[] }>(
      '/api/assignment-proposals'
    ),
  createProposal: (payload: {
    targetUserId: number;
    proposedCirconscriptionId: CirconscriptionId;
    proposedCommune: string;
    reason: string;
  }) =>
    apiFetch<{ id: number }>('/api/assignment-proposals', {
      method: 'POST',
      json: {
        userId: payload.targetUserId,
        communes: [
          {
            circonscriptionId: payload.proposedCirconscriptionId,
            commune: payload.proposedCommune,
          },
        ],
        reason: payload.reason,
      },
    }),
  decideProposal: (
    id: number,
    decision: 'approved' | 'rejected',
    comment?: string
  ) =>
    apiFetch<{ ok: boolean }>(`/api/assignment-proposals/${id}`, {
      method: 'PATCH',
      json: { decision, adminNote: comment },
    }),

  listAuditLogs: (params?: {
    userId?: number;
    action?: string;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.userId) qs.set('userId', String(params.userId));
    if (params?.action) qs.set('action', params.action);
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return apiFetch<{ logs: AuditLogRecord[] }>(
      `/api/audit${q ? `?${q}` : ''}`
    );
  },

  getSettings: () => apiFetch<{ settings: AppSettings }>('/api/settings'),
  getLoginConfig: () =>
    apiFetch<{ loginPageConfig: NonNullable<AppSettings['loginPageConfig']> }>(
      '/api/auth/login-config'
    ),
  updateSettings: (settings: Partial<AppSettings>) =>
    apiFetch<{ settings: AppSettings }>('/api/settings', {
      method: 'PATCH',
      json: settings,
    }),

  bulkAssignAnomalies: (anomalyIds: string[], assignedTo: number | null) =>
    apiFetch<{ ok: boolean; updatedCount: number }>(
      '/api/admin/anomalies/bulk-assign',
      { method: 'POST', json: { anomalyIds, assignedTo } }
    ),

  previewConvertInterceptions: () =>
    apiFetch<{
      totalInterceptions: number;
      withBeforePhotoAndGps: number;
      withBeforePhotoOnly: number;
    }>('/api/admin/anomalies/convert-interceptions/preview'),

  convertInterceptions: (requireGps: boolean) =>
    apiFetch<{
      ok: boolean;
      converted: number;
      convertedIds: string[];
      remainingInterceptions: number;
      withBeforePhotoAndGps: number;
      withBeforePhotoOnly: number;
    }>('/api/admin/anomalies/convert-interceptions', {
      method: 'POST',
      json: { requireGps },
    }),

  importLegacyData: (anomalies: unknown[], socialPages: unknown[]) =>
    apiFetch<{ importedAnomalies: number; importedPages: number }>(
      '/api/admin/import-legacy',
      { method: 'POST', json: { anomalies, socialPages } }
    ),

  getScooterTelemetry: () =>
    apiFetch<ScooterTelemetrySnapshot>('/api/telemetry/scooters'),

  sendTelemetryHeartbeat: (payload: {
    batteryLevel?: number | null;
    isCharging?: boolean | null;
    currentSpeedKmh?: number | null;
    avgSpeedKmh?: number | null;
    connectionState?: TelemetryConnectionState | null;
    signalQuality?: TelemetrySignalQuality | null;
    lat?: number | null;
    lng?: number | null;
    gpsStatus?: 'granted' | 'prompt' | 'denied' | 'unavailable' | 'unknown' | null;
    gpsAccuracyM?: number | null;
  }) =>
    apiFetch<{ ok: boolean; unit: ScooterTelemetryUnit }>(
      '/api/telemetry/heartbeat',
      { method: 'POST', json: payload }
    ),

  pingScooterTelemetry: () =>
    apiFetch<{
      ok: boolean;
      pingedSockets: number;
      snapshot: ScooterTelemetrySnapshot;
    }>('/api/telemetry/ping', { method: 'POST' }),

  resolveMapsLink: (url: string) =>
    apiFetch<{
      ok: boolean;
      lat: number;
      lng: number;
      resolvedUrl: string;
      label?: string;
    }>(`/api/geo/resolve-link?url=${encodeURIComponent(url)}`),

  checkSourceUrlDuplicate: (url: string, excludeId?: string) => {
    const params = new URLSearchParams({ url });
    if (excludeId) params.set('excludeId', excludeId);
    return apiFetch<{
      duplicate: {
        reference: string;
        commune: string;
        circonscription: CirconscriptionId;
        status: AnomalyStatus;
        reportNature: ReportNature;
        inScope: boolean;
        id?: string;
        location?: string;
      } | null;
    }>(`/api/anomalies/check-source-url?${params.toString()}`);
  },

  // Fleet broadcasts
  listActiveBroadcasts: () =>
    apiFetch<{ broadcasts: import('../types/anomaly').FleetBroadcastRecord[] }>(
      '/api/broadcasts'
    ),

  listAdminBroadcasts: () =>
    apiFetch<{ broadcasts: import('../types/anomaly').FleetBroadcastRecord[] }>(
      '/api/admin/broadcasts'
    ),

  createBroadcast: (payload: {
    title: string;
    message: string;
    priority: 'urgent' | 'normal' | 'info';
    targetType: 'all' | 'section' | 'circonscription' | 'commune' | 'scooter';
    targetSectionId?: number | null;
    targetCirconscription?: CirconscriptionId | null;
    targetCommunes?: { circonscriptionId: CirconscriptionId; commune: string }[];
    targetUserIds?: number[];
    expiresInHours?: number | null;
  }) =>
    apiFetch<{ broadcast: import('../types/anomaly').FleetBroadcastRecord }>(
      '/api/admin/broadcasts',
      { method: 'POST', json: payload }
    ),

  ackBroadcast: (id: number) =>
    apiFetch<{
      ok: boolean;
      receivedAt: string | null;
      readAt: string | null;
      receiptSummary: import('../types/anomaly').FleetBroadcastReceiptSummary;
    }>(`/api/broadcasts/${id}/ack`, { method: 'POST' }),

  markBroadcastRead: (id: number) =>
    apiFetch<{
      ok: boolean;
      receivedAt: string | null;
      readAt: string | null;
      receiptSummary: import('../types/anomaly').FleetBroadcastReceiptSummary;
    }>(`/api/broadcasts/${id}/read`, { method: 'POST' }),

  getBroadcastReceipts: (id: number) =>
    apiFetch<{
      broadcastId: number;
      receiptSummary: import('../types/anomaly').FleetBroadcastReceiptSummary;
      receipts: import('../types/anomaly').FleetBroadcastReceiptRecord[];
    }>(`/api/admin/broadcasts/${id}/receipts`),

  toggleBroadcast: (id: number, active: boolean) =>
    apiFetch<{ broadcast: import('../types/anomaly').FleetBroadcastRecord }>(
      `/api/admin/broadcasts/${id}`,
      { method: 'PATCH', json: { active } }
    ),

  deleteBroadcast: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/broadcasts/${id}`, {
      method: 'DELETE',
    }),

  // Admin duplicates detection & lossless merge
  listDuplicateClusters: (params?: {
    radiusMeters?: number;
    daysWindow?: number;
    includeTreated?: boolean;
  }) => {
    const qs = new URLSearchParams();
    if (params?.radiusMeters !== undefined) {
      qs.set('radiusMeters', String(params.radiusMeters));
    }
    if (params?.daysWindow !== undefined) {
      qs.set('daysWindow', String(params.daysWindow));
    }
    if (params?.includeTreated) {
      qs.set('includeTreated', '1');
    }
    const q = qs.toString();
    return apiFetch<{
      clusters: import('../types/anomaly').DuplicateClusterRecord[];
      scannedCount: number;
      radiusMeters: number;
      daysWindow: number;
    }>(`/api/admin/anomalies/duplicates${q ? `?${q}` : ''}`);
  },

  mergeDuplicateAnomalies: (primaryId: string, duplicateIds: string[]) =>
    apiFetch<{
      ok: boolean;
      mergedCount: number;
      anomaly: AnomalyRecord;
    }>('/api/admin/anomalies/merge', {
      method: 'POST',
      json: { primaryId, duplicateIds },
    }),

  // Real-time notifications
  listNotifications: (params?: {
    limit?: number;
    unreadOnly?: boolean;
    severity?: import('../types/anomaly').NotificationSeverity;
  }) => {
    const qs = new URLSearchParams();
    if (params?.limit !== undefined) qs.set('limit', String(params.limit));
    if (params?.unreadOnly) qs.set('unreadOnly', '1');
    if (params?.severity) qs.set('severity', params.severity);
    const q = qs.toString();
    return apiFetch<{
      notifications: NotificationRecord[];
      unreadCount: number;
      urgentUnreadCount?: number;
      totalCount?: number;
    }>(`/api/notifications${q ? `?${q}` : ''}`);
  },

  markNotificationRead: (id: number) =>
    apiFetch<{ ok: boolean; unreadCount?: number }>(
      `/api/notifications/${id}/read`,
      { method: 'POST' }
    ),

  markNotificationUnread: (id: number) =>
    apiFetch<{ ok: boolean; unreadCount?: number }>(
      `/api/notifications/${id}/unread`,
      { method: 'POST' }
    ),

  markAllNotificationsRead: () =>
    apiFetch<{ ok: boolean; updatedCount?: number; unreadCount?: number }>(
      '/api/notifications/read-all',
      { method: 'POST' }
    ),

  deleteNotification: (id: number) =>
    apiFetch<{ ok: boolean; unreadCount?: number }>(
      `/api/notifications/${id}`,
      { method: 'DELETE' }
    ),

  clearReadNotifications: () =>
    apiFetch<{ ok: boolean; deletedCount?: number; unreadCount?: number }>(
      '/api/notifications/clear-read',
      { method: 'DELETE' }
    ),

  // GPS route history
  getScooterGpsTracks: (userId: number, date?: string, limit?: number) => {
    const qs = new URLSearchParams();
    if (date) qs.set('date', date);
    if (limit !== undefined) qs.set('limit', String(limit));
    const q = qs.toString();
    return apiFetch<ScooterGpsTrackResponse>(
      `/api/telemetry/scooters/${userId}/tracks${q ? `?${q}` : ''}`
    );
  },

  // Admin ZIP backup restore
  restoreBackupZip: (file: File) => {
    const form = new FormData();
    form.append('backup', file);
    return apiFetch<{ ok: boolean; summary: RestoreBackupSummary }>(
      '/api/admin/restore',
      {
        method: 'POST',
        body: form,
      }
    );
  },

  // Internal privacy-first audience analytics
  getAdminAnalytics: (days: 7 | 30 | 90 = 30) =>
    apiFetch<{
      days: number;
      totalPageViews: number;
      uniqueVisitors: number;
      ctaClicks: number;
      featureUses: number;
      mobileViews: number;
      desktopViews: number;
      topPaths: { path: string; views: number }[];
      topCtas: { label: string; clicks: number }[];
      byRole: { role: string; views: number }[];
      dailySeries: { date: string; pageViews: number; ctaClicks: number }[];
      serverChecks: {
        httpsRedirectReady: boolean;
        secretsServerOnly: boolean;
        photoCompressionActive: boolean;
        sitemapAndRobotsActive: boolean;
        antiSpamActive: boolean;
        privacyFirstAnalytics: boolean;
      };
    }>(`/api/admin/analytics?days=${days}`),
};

