import { useSyncStore } from './syncStore';

export type SyncStatus = 'idle' | 'connecting' | 'syncing' | 'ok' | 'error';

export interface SyncState {
  status: SyncStatus;
  lastSyncAt: string | null;
  lastError: string | null;
  peers: Record<string, { lastSyncAt: string | null; appliedThrough: number }>;
  conflicts: Array<{ id: string; entityType: string; entityId: string }>;
}

export const useSync = () => {
  const store = useSyncStore();
  return store;
};
