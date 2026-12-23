import {
  AnomalyRecord,
  AppSettings,
  CaPermissions,
  SocialPageRecord,
  UserRecord,
} from '../types/anomaly';
import type { EffectiveScopePayload, TaxonomyData } from './api';

const CACHE_DB_NAME = 'wilaya_offline_cache_v1';
const CACHE_STORE = 'datasets';
const AUTH_SNAPSHOT_KEY = 'wilaya_offline_auth_v1';
const TAXONOMY_SNAPSHOT_KEY = 'wilaya_offline_taxonomy_v1';

export interface OfflineAuthSnapshot {
  user: UserRecord;
  scope: EffectiveScopePayload;
  settings: AppSettings | null;
  caPermissions?: CaPermissions | null;
  savedAt: string;
}

export function saveOfflineAuthSnapshot(snapshot: OfflineAuthSnapshot): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(AUTH_SNAPSHOT_KEY, JSON.stringify(snapshot));
    }
  } catch {
    // ignore storage quota / private mode errors
  }
}

export function loadOfflineAuthSnapshot(): OfflineAuthSnapshot | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(AUTH_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineAuthSnapshot>;
    if (!parsed?.user || !parsed?.scope) return null;
    if (
      parsed.user.role !== 'responsable_general' &&
      parsed.user.role !== 'intercepteur_reseaux' &&
      parsed.user.role !== 'responsable_ca' &&
      !parsed.settings
    ) {
      return null;
    }
    return {
      user: parsed.user,
      scope: parsed.scope,
      settings: parsed.settings ?? null,
      caPermissions: parsed.caPermissions ?? null,
      savedAt: parsed.savedAt ?? '',
    };
  } catch {
    return null;
  }
}

export function clearOfflineAuthSnapshot(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(AUTH_SNAPSHOT_KEY);
    }
  } catch {
    // ignore
  }
}

export function saveOfflineTaxonomy(taxonomy: TaxonomyData): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        TAXONOMY_SNAPSHOT_KEY,
        JSON.stringify({ taxonomy, savedAt: new Date().toISOString() })
      );
    }
  } catch {
    // ignore
  }
}

export function loadOfflineTaxonomy(): TaxonomyData | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(TAXONOMY_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { taxonomy?: TaxonomyData };
    if (
      parsed?.taxonomy &&
      Array.isArray(parsed.taxonomy.groups) &&
      Array.isArray(parsed.taxonomy.domains) &&
      Array.isArray(parsed.taxonomy.epics)
    ) {
      return parsed.taxonomy;
    }
    return null;
  } catch {
    return null;
  }
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(CACHE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putDataset<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).put({
        key,
        value,
        updatedAt: new Date().toISOString(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore IndexedDB unavailability
  }
}

async function getDataset<T>(key: string): Promise<T | null> {
  try {
    const db = await openCacheDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readonly');
      const req = tx.objectStore(CACHE_STORE).get(key);
      req.onsuccess = () => {
        const record = req.result as { value?: T } | undefined;
        resolve(record?.value ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function saveOfflineAnomalies(
  userId: number,
  anomalies: AnomalyRecord[]
): Promise<void> {
  await putDataset(`anomalies:${userId}`, anomalies);
}

export async function loadOfflineAnomalies(
  userId: number
): Promise<AnomalyRecord[]> {
  const data = await getDataset<AnomalyRecord[]>(`anomalies:${userId}`);
  return Array.isArray(data) ? data : [];
}

export async function saveOfflineSocialPages(
  userId: number,
  pages: SocialPageRecord[]
): Promise<void> {
  await putDataset(`socialPages:${userId}`, pages);
}

export async function loadOfflineSocialPages(
  userId: number
): Promise<SocialPageRecord[]> {
  const data = await getDataset<SocialPageRecord[]>(`socialPages:${userId}`);
  return Array.isArray(data) ? data : [];
}

export interface DirectionOfflineRecord<T> {
  value: T;
  updatedAt: string;
}

export async function saveDirectionCache<T>(
  userId: number,
  slice: string,
  value: T
): Promise<string> {
  const updatedAt = new Date().toISOString();
  await putDataset(`direction:${userId}:${slice}`, { value, updatedAt });
  return updatedAt;
}

export async function loadDirectionCache<T>(
  userId: number,
  slice: string
): Promise<DirectionOfflineRecord<T> | null> {
  const data = await getDataset<DirectionOfflineRecord<T>>(
    `direction:${userId}:${slice}`
  );
  if (!data || data.value === undefined) return null;
  return data;
}

export async function clearOfflineDataCache(): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE, 'readwrite');
      tx.objectStore(CACHE_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
