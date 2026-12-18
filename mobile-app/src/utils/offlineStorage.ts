import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AnomalyRecord,
  AnomalyStatus,
  CreateAnomalyPayload,
  FleetBroadcastRecord,
  ReportNature,
  SocialPageRecord,
  TaxonomyData,
} from '../types/anomaly';
import { ApiError, isOfflineNetworkError, mobileApi } from './api';

const ANOMALIES_CACHE_KEY = 'wilaya_mobile_anomalies_cache_v1';
const SOCIAL_PAGES_CACHE_KEY = 'wilaya_mobile_social_cache_v1';
const TAXONOMY_CACHE_KEY = 'wilaya_mobile_taxonomy_cache_v1';
const BROADCASTS_CACHE_KEY = 'wilaya_mobile_broadcasts_cache_v1';
const DISMISSED_BROADCASTS_KEY = 'wilaya_mobile_dismissed_broadcasts_v1';
const OFFLINE_QUEUE_KEY = 'wilaya_mobile_offline_queue_v1';
const PREFS_KEY = 'wilaya_mobile_ui_prefs_v1';

export type OfflineOp =
  | {
      id: string;
      createdAt: string;
      kind: 'create_anomaly';
      localId: string;
      payload: CreateAnomalyPayload;
      localPhotoUri?: string;
      summary: string;
    }
  | {
      id: string;
      createdAt: string;
      kind: 'qualify_interception';
      anomalyId: string;
      payload: {
        coordinates: { lat: number; lng: number };
        placeId?: string;
        location?: string;
        notes?: string;
        photoBefore?: string;
      };
      localPhotoUri?: string;
      summary: string;
    }
  | {
      id: string;
      createdAt: string;
      kind: 'update_status';
      anomalyId: string;
      status: AnomalyStatus;
      comment?: string;
      localAfterPhotoUri?: string;
      summary: string;
    }
  | {
      id: string;
      createdAt: string;
      kind: 'patch_anomaly';
      anomalyId: string;
      payload: Partial<CreateAnomalyPayload> & {
        reportNature?: ReportNature;
        assignedTo?: number | null;
      };
      summary: string;
    };

export interface UiPreferences {
  darkMode: boolean;
  xlMode: boolean;
}

export async function loadUiPreferences(): Promise<UiPreferences> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (!raw) return { darkMode: false, xlMode: false };
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      darkMode: Boolean(parsed.darkMode),
      xlMode: Boolean(parsed.xlMode),
    };
  } catch {
    return { darkMode: false, xlMode: false };
  }
}

export async function saveUiPreferences(prefs: UiPreferences): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export async function loadCachedAnomalies(): Promise<AnomalyRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(ANOMALIES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AnomalyRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveCachedAnomalies(items: AnomalyRecord[]): Promise<void> {
  try {
    // Strip embedded data URLs before caching bulk list to keep AsyncStorage lean
    const slim = items.map((a) => ({
      ...a,
      photoBefore:
        a.photoBefore && a.photoBefore.startsWith('data:') ? undefined : a.photoBefore,
      photoAfter:
        a.photoAfter && a.photoAfter.startsWith('data:') ? undefined : a.photoAfter,
    }));
    await AsyncStorage.setItem(ANOMALIES_CACHE_KEY, JSON.stringify(slim));
  } catch {
    // ignore storage quota errors
  }
}

export async function loadCachedSocialPages(): Promise<SocialPageRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(SOCIAL_PAGES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SocialPageRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveCachedSocialPages(pages: SocialPageRecord[]): Promise<void> {
  try {
    await AsyncStorage.setItem(SOCIAL_PAGES_CACHE_KEY, JSON.stringify(pages));
  } catch {
    // ignore
  }
}

export async function loadCachedTaxonomy(): Promise<TaxonomyData | null> {
  try {
    const raw = await AsyncStorage.getItem(TAXONOMY_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as TaxonomyData;
  } catch {
    return null;
  }
}

export async function saveCachedTaxonomy(taxonomy: TaxonomyData): Promise<void> {
  try {
    await AsyncStorage.setItem(TAXONOMY_CACHE_KEY, JSON.stringify(taxonomy));
  } catch {
    // ignore
  }
}

export async function loadCachedBroadcasts(): Promise<FleetBroadcastRecord[]> {
  try {
    const raw = await AsyncStorage.getItem(BROADCASTS_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FleetBroadcastRecord[]) : [];
  } catch {
    return [];
  }
}

export async function saveCachedBroadcasts(
  items: FleetBroadcastRecord[]
): Promise<void> {
  try {
    await AsyncStorage.setItem(BROADCASTS_CACHE_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export async function loadDismissedBroadcastIds(): Promise<number[]> {
  try {
    const raw = await AsyncStorage.getItem(DISMISSED_BROADCASTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as number[]) : [];
  } catch {
    return [];
  }
}

export async function saveDismissedBroadcastIds(ids: number[]): Promise<void> {
  try {
    await AsyncStorage.setItem(DISMISSED_BROADCASTS_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export async function loadOfflineQueue(): Promise<OfflineOp[]> {
  try {
    const raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineOp[]) : [];
  } catch {
    return [];
  }
}

export async function saveOfflineQueue(ops: OfflineOp[]): Promise<void> {
  try {
    await AsyncStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(ops));
  } catch {
    // ignore
  }
}

export async function enqueueOfflineOp(op: OfflineOp): Promise<OfflineOp[]> {
  const current = await loadOfflineQueue();
  const next = [...current, op];
  await saveOfflineQueue(next);
  return next;
}

export async function removeOfflineOp(opId: string): Promise<OfflineOp[]> {
  const current = await loadOfflineQueue();
  const next = current.filter((o) => o.id !== opId);
  await saveOfflineQueue(next);
  return next;
}

export function makeLocalOpId(): string {
  return `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function makeLocalAnomalyId(): string {
  return `OFF-${Date.now().toString().slice(-6)}`;
}

export function applyPendingOpsToAnomalies(
  baseList: AnomalyRecord[],
  ops: OfflineOp[]
): AnomalyRecord[] {
  let result = [...baseList];
  for (const op of ops) {
    if (op.kind === 'create_anomaly') {
      const existing = result.some((a) => a.id === op.localId);
      if (!existing) {
        const localRecord: AnomalyRecord = {
          id: op.localId,
          reference: `${op.localId} (Hors ligne)`,
          week: op.payload.week,
          circonscription: op.payload.circonscription,
          commune: op.payload.commune,
          type: op.payload.type,
          groupeOrdre: op.payload.groupeOrdre,
          domaineOrdre: op.payload.domaineOrdre,
          domaineAr: op.payload.domaineAr,
          subTypeOrdre: op.payload.subTypeOrdre,
          subTypeAr: op.payload.subTypeAr,
          priority: op.payload.priority,
          epic: op.payload.epic,
          status: op.payload.status,
          reportedAt: op.payload.reportedAt || new Date().toLocaleDateString('fr-FR'),
          location: op.payload.location,
          notes: op.payload.notes || '',
          coordinates: op.payload.coordinates,
          origin: op.payload.origin,
          reportNature: op.payload.reportNature || 'signalement',
          sourcePageId: op.payload.sourcePageId,
          sourcePlatform: op.payload.sourcePlatform,
          sourceUrl: op.payload.sourceUrl,
          photoBefore: op.localPhotoUri || op.payload.photoBefore,
          validationStatus: 'en_attente',
          updatedAt: op.createdAt,
        };
        result = [localRecord, ...result];
      }
    } else if (op.kind === 'qualify_interception') {
      result = result.map((a) =>
        a.id === op.anomalyId
          ? {
              ...a,
              reportNature: 'signalement',
              coordinates: op.payload.coordinates,
              location: op.payload.location || a.location,
              notes: op.payload.notes ?? a.notes,
              photoBefore: op.localPhotoUri || op.payload.photoBefore || a.photoBefore,
              updatedAt: op.createdAt,
            }
          : a
      );
    } else if (op.kind === 'update_status') {
      result = result.map((a) =>
        a.id === op.anomalyId
          ? {
              ...a,
              status: op.status,
              photoAfter: op.localAfterPhotoUri || a.photoAfter,
              resolvedAt:
                op.status === 'treated'
                  ? new Date().toLocaleDateString('fr-FR')
                  : a.resolvedAt,
              updatedAt: op.createdAt,
            }
          : a
      );
    } else if (op.kind === 'patch_anomaly') {
      result = result.map((a) =>
        a.id === op.anomalyId
          ? {
              ...a,
              ...op.payload,
              sourcePageId: op.payload.sourcePageId ?? a.sourcePageId,
              sourcePlatform: op.payload.sourcePlatform ?? a.sourcePlatform,
              sourceUrl: op.payload.sourceUrl ?? a.sourceUrl,
              updatedAt: op.createdAt,
            }
          : a
      );
    }
  }
  return result;
}

export async function syncOfflineQueue(
  onProgress?: (remainingCount: number) => void
): Promise<{
  synced: number;
  failed: number;
  remaining: OfflineOp[];
  errors: string[];
}> {
  const queue = await loadOfflineQueue();
  if (queue.length === 0) {
    return { synced: 0, failed: 0, remaining: [], errors: [] };
  }

  const idAliasMap = new Map<string, string>();
  const remaining: OfflineOp[] = [];
  const errors: string[] = [];
  let synced = 0;

  for (let i = 0; i < queue.length; i++) {
    const op = queue[i];
    try {
      if (op.kind === 'create_anomaly') {
        let res: { anomaly: AnomalyRecord };
        try {
          res = await mobileApi.createAnomaly(op.payload);
        } catch (err) {
          if (err instanceof ApiError && err.code === 'DUPLICATE_ANOMALY_WARNING') {
            res = await mobileApi.createAnomaly({
              ...op.payload,
              confirmDuplicate: true,
            });
          } else {
            throw err;
          }
        }
        idAliasMap.set(op.localId, res.anomaly.id);
        if (op.localPhotoUri && !op.payload.photoBefore) {
          await mobileApi.uploadAnomalyPhoto(res.anomaly.id, 'avant', op.localPhotoUri);
        }
        synced++;
      } else if (op.kind === 'qualify_interception') {
        const targetId = idAliasMap.get(op.anomalyId) ?? op.anomalyId;
        await mobileApi.qualifyInterception(targetId, op.payload);
        if (op.localPhotoUri && !op.payload.photoBefore) {
          await mobileApi.uploadAnomalyPhoto(targetId, 'avant', op.localPhotoUri);
        }
        synced++;
      } else if (op.kind === 'update_status') {
        const targetId = idAliasMap.get(op.anomalyId) ?? op.anomalyId;
        if (op.localAfterPhotoUri) {
          await mobileApi.uploadAnomalyPhoto(
            targetId,
            'apres',
            op.localAfterPhotoUri
          );
        }
        await mobileApi.updateAnomalyStatus(targetId, op.status, op.comment);
        synced++;
      } else if (op.kind === 'patch_anomaly') {
        const targetId = idAliasMap.get(op.anomalyId) ?? op.anomalyId;
        await mobileApi.patchAnomaly(targetId, op.payload);
        synced++;
      }
      onProgress?.(queue.length - i - 1);
    } catch (err) {
      if (isOfflineNetworkError(err)) {
        // Keep this op and all subsequent ops intact for later sync
        for (let j = i; j < queue.length; j++) {
          remaining.push(queue[j]);
        }
        errors.push('Réseau interrompu pendant la synchronisation.');
        break;
      }
      remaining.push(op);
      errors.push(
        `${op.summary}: ${err instanceof Error ? err.message : 'Erreur inconnue'}`
      );
    }
  }

  await saveOfflineQueue(remaining);
  return {
    synced,
    failed: remaining.length,
    remaining,
    errors,
  };
}
