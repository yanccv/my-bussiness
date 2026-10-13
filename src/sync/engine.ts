import type { OutboxOp } from './protocol';
import { opsParaEnviar, maxSeq } from './oplog';
import { nowIsoUtc } from '@/repositories/base';
import { marcarAplicada, yaAplicada } from '@/repositories/syncApplied';
import type { SyncStore, SyncConflict } from './store';

export interface RunSyncOptions {
  peerDeviceId: string;
  fromSeq?: number;
  maxBatch?: number;
}

const CRITICAL: string[] = ['venta', 'pago', 'gasto', 'reposicion'];

function isCritical(entityType: string): boolean {
  return CRITICAL.includes(entityType);
}

export async function runSync(store: SyncStore, ops: OutboxOp[], opts: RunSyncOptions) {
  const { peerDeviceId, fromSeq = store.getCursor(peerDeviceId), maxBatch = 100 } = opts;
  const toSend = opsParaEnviar(ops, fromSeq, peerDeviceId).slice(0, maxBatch);
  const applied: any[] = [];
  const conflicts: SyncConflict[] = [];

  for (const op of toSend) {
    if (yaAplicada(op.operationId) || store.isApplied(op.operationId)) {
      continue;
    }
  }

  return { sent: toSend, applied, conflicts };
}
