import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

export interface OfflineQueueItem {
  clientQueueId: string;
  type: 'relief_request' | 'driver_status';
  createdAtOffline: string;
  payload: Record<string, unknown>;
}

export interface SyncOutcome {
  clientQueueId: string;
  status: 'synced' | 'conflict';
  message: string;
}

interface OfflineContextValue {
  isOnline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (val: boolean) => void;
  effectiveOffline: boolean;
  queue: OfflineQueueItem[];
  lastSyncedAt: string | null;
  lastSyncOutcomes: SyncOutcome[];
  enqueueOfflineItem: (item: Omit<OfflineQueueItem, 'clientQueueId' | 'createdAtOffline'>) => OfflineQueueItem;
  syncNow: () => Promise<SyncOutcome[]>;
}

const QUEUE_KEY = 'resqflow_offline_queue_v1';
const SYNC_TS_KEY = 'resqflow_last_synced_at';

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [queue, setQueue] = useState<OfflineQueueItem[]>(() => {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      return raw ? (JSON.parse(raw) as OfflineQueueItem[]) : [];
    } catch {
      return [];
    }
  });
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => localStorage.getItem(SYNC_TS_KEY));
  const [lastSyncOutcomes, setLastSyncOutcomes] = useState<SyncOutcome[]>([]);

  const effectiveOffline = !isOnline || simulatedOffline;

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  function persistQueue(next: OfflineQueueItem[]) {
    setQueue(next);
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  }

  function enqueueOfflineItem(item: Omit<OfflineQueueItem, 'clientQueueId' | 'createdAtOffline'>) {
    const full: OfflineQueueItem = {
      ...item,
      clientQueueId: `off-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAtOffline: new Date().toISOString(),
    };
    persistQueue([...queue, full]);
    return full;
  }

  const syncNow = useCallback(async (): Promise<SyncOutcome[]> => {
    if (effectiveOffline || queue.length === 0) return [];
    const res = await apiFetch<{ syncedAt: string; results: SyncOutcome[] }>('/api/sync/offline-queue', {
      method: 'POST',
      body: JSON.stringify({ items: queue }),
    });
    setLastSyncOutcomes(res.results);
    setLastSyncedAt(res.syncedAt);
    localStorage.setItem(SYNC_TS_KEY, res.syncedAt);
    persistQueue([]);
    return res.results;
  }, [effectiveOffline, queue]);

  useEffect(() => {
    if (!effectiveOffline && queue.length > 0 && localStorage.getItem('resqflow_auth_token')) {
      syncNow().catch(() => undefined);
    }
  }, [effectiveOffline, queue.length, syncNow]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        simulatedOffline,
        setSimulatedOffline,
        effectiveOffline,
        queue,
        lastSyncedAt,
        lastSyncOutcomes,
        enqueueOfflineItem,
        syncNow,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  const ctx = useContext(OfflineContext);
  if (!ctx) throw new Error('useOffline must be used inside OfflineProvider');
  return ctx;
}
