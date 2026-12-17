import { useEffect, useRef, useState } from 'react';
import {
  AnomalyRecord,
  AnomalyStatus,
  UserRecord,
} from '../types/anomaly';
import { getCurrentWeekId } from './weekCalendar';
import { AnomalyPayload, api, ApiError } from './api';

const DB_NAME = 'wilaya_offline_queue_v1';
const STORE_NAME = 'operations';

export type OfflineQueuedOp =
  | {
      id: string;
      kind: 'create_anomaly';
      createdAt: string;
      payload: AnomalyPayload;
    }
  | {
      id: string;
      kind: 'update_status';
      createdAt: string;
      anomalyId: string;
      status: AnomalyStatus;
      comment?: string;
      afterPhotoDataUrl?: string;
    }
  | {
      id: string;
      kind: 'qualify_interception';
      createdAt: string;
      anomalyId: string;
      coordinates: { lat: number; lng: number };
      placeId?: string;
      location?: string;
      notes?: string;
      beforePhotoDataUrl?: string;
    }
  | {
      id: string;
      kind: 'patch_anomaly';
      createdAt: string;
      anomalyId: string;
      patch?: Parameters<typeof api.patchAnomaly>[1];
      beforePhotoDataUrl?: string;
      afterPhotoDataUrl?: string;
      nextStatus?: AnomalyStatus;
      comment?: string;
    };

export type NewOfflineQueuedOp =
  | { kind: 'create_anomaly'; payload: AnomalyPayload }
  | {
      kind: 'update_status';
      anomalyId: string;
      status: AnomalyStatus;
      comment?: string;
      afterPhotoDataUrl?: string;
    }
  | {
      kind: 'qualify_interception';
      anomalyId: string;
      coordinates: { lat: number; lng: number };
      placeId?: string;
      location?: string;
      notes?: string;
      beforePhotoDataUrl?: string;
    }
  | {
      kind: 'patch_anomaly';
      anomalyId: string;
      patch?: Parameters<typeof api.patchAnomaly>[1];
      beforePhotoDataUrl?: string;
      afterPhotoDataUrl?: string;
      nextStatus?: AnomalyStatus;
      comment?: string;
    };

type Listener = (items: OfflineQueuedOp[]) => void;
const listeners = new Set<Listener>();
let inFlightSyncPromise: Promise<{ synced: number; failed: number }> | null =
  null;

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listOfflineOps(): Promise<OfflineQueuedOp[]> {
  try {
    const db = await openQueueDb();
    return await new Promise<OfflineQueuedOp[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineQueuedOp[]) || [];
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function notifyListeners() {
  const items = await listOfflineOps();
  listeners.forEach((cb) => cb(items));
}

export async function enqueueOfflineOp(
  op: NewOfflineQueuedOp
): Promise<OfflineQueuedOp> {
  const entry: OfflineQueuedOp = {
    ...op,
    id: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  } as OfflineQueuedOp;

  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  await notifyListeners();
  return entry;
}

export async function removeOfflineOp(id: string): Promise<void> {
  const db = await openQueueDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  await notifyListeners();
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [meta, b64] = dataUrl.split(',');
  const mimeMatch = meta?.match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const binary = atob(b64 || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

async function runSyncOfflineQueue(): Promise<{
  synced: number;
  failed: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const ops = await listOfflineOps();
  if (ops.length === 0) {
    return { synced: 0, failed: 0 };
  }

  let synced = 0;
  let failed = 0;
  const idAliasMap = new Map<string, string>();

  for (const op of ops) {
    try {
      if (op.kind === 'create_anomaly') {
        const res = await api.createAnomaly({
          ...op.payload,
          confirmDuplicate: true,
        });
        if (res?.anomaly?.id) {
          idAliasMap.set(op.id, res.anomaly.id);
        }
      } else if (op.kind === 'qualify_interception') {
        const targetId = idAliasMap.get(op.anomalyId) ?? op.anomalyId;
        await api.qualifyInterception(targetId, {
          coordinates: op.coordinates,
          placeId: op.placeId,
          location: op.location,
          notes: op.notes,
          photoBefore: op.beforePhotoDataUrl,
        });
      } else if (op.kind === 'update_status') {
        const targetId = idAliasMap.get(op.anomalyId) ?? op.anomalyId;
        if (op.afterPhotoDataUrl && op.afterPhotoDataUrl.startsWith('data:')) {
          const blob = dataUrlToBlob(op.afterPhotoDataUrl);
          await api.uploadAnomalyPhoto(targetId, 'apres', blob);
        }
        await api.updateAnomalyStatus(targetId, op.status, op.comment);
      } else if (op.kind === 'patch_anomaly') {
        const targetId = idAliasMap.get(op.anomalyId) ?? op.anomalyId;
        if (op.beforePhotoDataUrl && op.beforePhotoDataUrl.startsWith('data:')) {
          const blob = dataUrlToBlob(op.beforePhotoDataUrl);
          await api.uploadAnomalyPhoto(targetId, 'avant', blob);
        }
        if (op.afterPhotoDataUrl && op.afterPhotoDataUrl.startsWith('data:')) {
          const blob = dataUrlToBlob(op.afterPhotoDataUrl);
          await api.uploadAnomalyPhoto(targetId, 'apres', blob);
        }
        if (op.patch && Object.keys(op.patch).length > 0) {
          await api.patchAnomaly(targetId, op.patch);
        }
        if (op.nextStatus) {
          await api.updateAnomalyStatus(targetId, op.nextStatus, op.comment);
        }
      }
      await removeOfflineOp(op.id);
      synced++;
    } catch (err) {
      // Drop permanently invalid 4xx operations so they don't wedge the queue forever
      // Keep 401 (auth), 408 (timeout), and 429 (rate limit) so they can retry safely
      if (
        err instanceof ApiError &&
        err.status >= 400 &&
        err.status < 500 &&
        err.status !== 401 &&
        err.status !== 408 &&
        err.status !== 429
      ) {
        await removeOfflineOp(op.id);
      }
      failed++;
    }
  }

  await notifyListeners();
  return { synced, failed };
}

export function syncOfflineQueue(): Promise<{
  synced: number;
  failed: number;
}> {
  if (inFlightSyncPromise) {
    return inFlightSyncPromise;
  }
  inFlightSyncPromise = runSyncOfflineQueue().finally(() => {
    inFlightSyncPromise = null;
  });
  return inFlightSyncPromise;
}

export function applyPendingOpsToAnomalies(
  anomalies: AnomalyRecord[],
  pendingOps: OfflineQueuedOp[],
  currentUser?: UserRecord | null
): AnomalyRecord[] {
  if (pendingOps.length === 0) return anomalies;

  const list = anomalies.map((item) => ({ ...item }));
  const byId = new Map<string, number>();
  list.forEach((item, idx) => byId.set(item.id, idx));

  for (const op of pendingOps) {
    if (op.kind === 'create_anomaly') {
      if (byId.has(op.id)) continue;
      const p = op.payload;
      const isSocialOrigin =
        p.origin === 'reseaux_sociaux' ||
        Boolean(p.sourcePageId) ||
        Boolean(p.sourceUrl?.trim());
      const origin = isSocialOrigin ? 'reseaux_sociaux' : 'terrain';
      const hasGps = Boolean(p.coordinates);
      const hasBefore = Boolean(p.photoBefore);
      const reportNature =
        p.status === 'treated'
          ? 'signalement'
          : origin === 'reseaux_sociaux'
            ? hasGps && hasBefore
              ? 'signalement'
              : 'interception'
            : 'signalement';

      const optimistic: AnomalyRecord = {
        id: op.id,
        reference: 'HORS-LIGNE',
        week: p.week || getCurrentWeekId(),
        reportedAt: p.reportedAt || new Date().toLocaleDateString('fr-FR'),
        circonscription: p.circonscription,
        commune: p.commune,
        type: p.type,
        groupeOrdre: p.groupeOrdre,
        domaineOrdre: p.domaineOrdre,
        domaineAr: p.domaineAr,
        subTypeOrdre: p.subTypeOrdre,
        subTypeAr: p.subTypeAr,
        priority: p.priority || 'normale',
        epic: p.epic,
        status: p.status || 'untreated',
        location: p.location,
        notes: p.notes || '',
        coordinates: p.coordinates,
        placeId: p.placeId,
        origin,
        reportNature,
        sourcePageId: p.sourcePageId,
        sourcePlatform: p.sourcePlatform,
        sourceUrl: p.sourceUrl,
        photoBefore: p.photoBefore,
        photoAfter: p.photoAfter,
        createdBy: currentUser?.id,
        createdByName: currentUser?.fullName,
        assignedTo: currentUser?.role === 'scooter' ? currentUser.id : undefined,
        assignedToName:
          currentUser?.role === 'scooter' ? currentUser.fullName : undefined,
        updatedAt: op.createdAt,
      };
      list.unshift(optimistic);
      list.forEach((item, idx) => byId.set(item.id, idx));
    } else if (op.kind === 'qualify_interception') {
      const idx = byId.get(op.anomalyId);
      if (idx === undefined) continue;
      const prev = list[idx];
      list[idx] = {
        ...prev,
        week: getCurrentWeekId(),
        reportedAt: new Date(op.createdAt).toLocaleDateString('fr-FR'),
        reportNature: 'signalement',
        coordinates: op.coordinates,
        placeId: op.placeId ?? prev.placeId,
        location: op.location || prev.location,
        notes: op.notes || prev.notes,
        photoBefore: op.beforePhotoDataUrl || prev.photoBefore,
        updatedAt: op.createdAt,
      };
    } else if (op.kind === 'update_status') {
      const idx = byId.get(op.anomalyId);
      if (idx === undefined) continue;
      const prev = list[idx];
      list[idx] = {
        ...prev,
        status: op.status,
        photoAfter: op.afterPhotoDataUrl || prev.photoAfter,
        notes: op.comment ? `${prev.notes ? `${prev.notes} · ` : ''}${op.comment}` : prev.notes,
        treatedBy:
          op.status === 'treated' ? currentUser?.id ?? prev.treatedBy : prev.treatedBy,
        treatedByName:
          op.status === 'treated'
            ? currentUser?.fullName ?? prev.treatedByName
            : prev.treatedByName,
        resolvedAt:
          op.status === 'treated'
            ? new Date(op.createdAt).toLocaleDateString('fr-FR')
            : prev.resolvedAt,
        updatedAt: op.createdAt,
      };
    } else if (op.kind === 'patch_anomaly') {
      const idx = byId.get(op.anomalyId);
      if (idx === undefined) continue;
      const prev = list[idx];
      const nextStatus = op.nextStatus ?? prev.status;
      list[idx] = {
        ...prev,
        ...(op.patch?.coordinates ? { coordinates: op.patch.coordinates } : {}),
        ...(op.patch?.placeId ? { placeId: op.patch.placeId } : {}),
        ...(op.patch?.location ? { location: op.patch.location } : {}),
        ...(op.patch?.sourcePageId !== undefined
          ? { sourcePageId: op.patch.sourcePageId ?? undefined }
          : {}),
        ...(op.patch?.sourcePlatform !== undefined
          ? { sourcePlatform: op.patch.sourcePlatform ?? undefined }
          : {}),
        ...(op.patch?.sourceUrl !== undefined
          ? { sourceUrl: op.patch.sourceUrl ?? undefined }
          : {}),
        ...(op.patch?.origin ? { origin: op.patch.origin } : {}),
        photoBefore: op.beforePhotoDataUrl || prev.photoBefore,
        photoAfter: op.afterPhotoDataUrl || prev.photoAfter,
        status: nextStatus,
        notes: op.comment ? `${prev.notes ? `${prev.notes} · ` : ''}${op.comment}` : prev.notes,
        treatedBy:
          nextStatus === 'treated' ? currentUser?.id ?? prev.treatedBy : prev.treatedBy,
        treatedByName:
          nextStatus === 'treated'
            ? currentUser?.fullName ?? prev.treatedByName
            : prev.treatedByName,
        resolvedAt:
          nextStatus === 'treated'
            ? new Date(op.createdAt).toLocaleDateString('fr-FR')
            : prev.resolvedAt,
        updatedAt: op.createdAt,
      };
    }
  }

  return list;
}

export function useOfflineQueue(onSynced?: () => void) {
  const [pendingOps, setPendingOps] = useState<OfflineQueuedOp[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const onSyncedRef = useRef(onSynced);
  onSyncedRef.current = onSynced;

  useEffect(() => {
    let active = true;
    listOfflineOps().then((items) => {
      if (active) setPendingOps(items);
    });

    const sub: Listener = (items) => {
      if (active) setPendingOps(items);
    };
    listeners.add(sub);

    const attemptSync = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      const current = await listOfflineOps();
      if (current.length === 0) return;
      if (active) setIsSyncing(true);
      try {
        const res = await syncOfflineQueue();
        if (res.synced > 0 && onSyncedRef.current) {
          onSyncedRef.current();
        }
      } finally {
        if (active) setIsSyncing(false);
      }
    };

    const handleOnline = () => {
      void attemptSync();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void attemptSync();
      }
    };

    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    const retryTimer = window.setInterval(() => {
      void attemptSync();
    }, 20_000);

    // Try syncing pending items on mount if already online
    void attemptSync();

    return () => {
      active = false;
      listeners.delete(sub);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.clearInterval(retryTimer);
    };
  }, []);

  const triggerSync = async () => {
    setIsSyncing(true);
    try {
      const res = await syncOfflineQueue();
      if (res.synced > 0 && onSyncedRef.current) {
        onSyncedRef.current();
      }
      return res;
    } finally {
      setIsSyncing(false);
    }
  };

  return {
    pendingOps,
    pendingCount: pendingOps.length,
    isSyncing,
    triggerSync,
    removeOfflineOp,
  };
}
