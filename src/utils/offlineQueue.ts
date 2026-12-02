import { useEffect, useState } from 'react';
import { AnomalyStatus } from '../types/anomaly';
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
    };

type Listener = (items: OfflineQueuedOp[]) => void;
const listeners = new Set<Listener>();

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
  op:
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

export async function syncOfflineQueue(): Promise<{
  synced: number;
  failed: number;
}> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0 };
  }

  const ops = await listOfflineOps();
  let synced = 0;
  let failed = 0;

  for (const op of ops) {
    try {
      if (op.kind === 'create_anomaly') {
        await api.createAnomaly({ ...op.payload, confirmDuplicate: true });
      } else if (op.kind === 'qualify_interception') {
        await api.qualifyInterception(op.anomalyId, {
          coordinates: op.coordinates,
          placeId: op.placeId,
          location: op.location,
          notes: op.notes,
          photoBefore: op.beforePhotoDataUrl,
        });
      } else if (op.kind === 'update_status') {
        if (op.afterPhotoDataUrl) {
          const blob = dataUrlToBlob(op.afterPhotoDataUrl);
          await api.uploadAnomalyPhoto(op.anomalyId, 'apres', blob);
        }
        await api.updateAnomalyStatus(op.anomalyId, op.status, op.comment);
      }
      await removeOfflineOp(op.id);
      synced++;
    } catch (err) {
      // Drop permanently invalid 4xx operations so they don't wedge the queue forever
      if (err instanceof ApiError && err.status >= 400 && err.status < 500 && err.status !== 401) {
        await removeOfflineOp(op.id);
      }
      failed++;
    }
  }

  await notifyListeners();
  return { synced, failed };
}

export function useOfflineQueue(onSynced?: () => void) {
  const [pendingOps, setPendingOps] = useState<OfflineQueuedOp[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    let active = true;
    listOfflineOps().then((items) => {
      if (active) setPendingOps(items);
    });

    const sub: Listener = (items) => {
      if (active) setPendingOps(items);
    };
    listeners.add(sub);

    const handleOnline = async () => {
      setIsSyncing(true);
      try {
        const res = await syncOfflineQueue();
        if (res.synced > 0 && onSynced) {
          onSynced();
        }
      } finally {
        if (active) setIsSyncing(false);
      }
    };

    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      listeners.delete(sub);
      window.removeEventListener('online', handleOnline);
    };
  }, [onSynced]);

  const triggerSync = async () => {
    setIsSyncing(true);
    try {
      const res = await syncOfflineQueue();
      if (res.synced > 0 && onSynced) {
        onSynced();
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
