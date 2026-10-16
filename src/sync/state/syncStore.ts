import { create } from 'zustand';

export type SyncStatus = 'idle' | 'connecting' | 'syncing' | 'ok' | 'error';

export interface SyncPeerState {
  lastSyncAt: string | null;
  appliedThrough: number;
}

export interface SyncConflictItem {
  id: string;
  entityType: string;
  entityId: string;
  reason?: string;
  localPayload?: unknown;
  remotePayload?: unknown;
  remoteOp?: unknown;
}

export interface SyncUiState {
  status: SyncStatus;
  lastSyncAt: string | null;
  lastError: string | null;
  peers: Record<string, SyncPeerState>;
  conflicts: SyncConflictItem[];
  setStatus: (s: SyncStatus) => void;
  setError: (e: string | null) => void;
  markSynced: (peerId: string, appliedThrough: number) => void;
  addConflict: (c: SyncConflictItem) => void;
  clearConflicts: () => void;
  removeConflict: (id: string) => void;
  resetPeers: () => void;
}

export const useSyncStore = create<SyncUiState>((set) => ({
  status: 'idle',
  lastSyncAt: null,
  lastError: null,
  peers: {},
  conflicts: [],
  setStatus: (status) => set({ status }),
  setError: (lastError) => set({ lastError }),
  markSynced: (peerId, appliedThrough) =>
    set((state) => ({
      status: 'ok',
      lastSyncAt: new Date().toISOString(),
      peers: {
        ...state.peers,
        [peerId]: { lastSyncAt: new Date().toISOString(), appliedThrough },
      },
    })),
  addConflict: (c) => set((state) => ({ conflicts: [...state.conflicts, c] })),
  clearConflicts: () => set({ conflicts: [] }),
  removeConflict: (id) =>
    set((state) => ({ conflicts: state.conflicts.filter((c) => c.id !== id) })),
  resetPeers: () => set({ peers: {} }),
}));
