import { and, eq, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { outbox } from '@/db/schema';
import { listOutboxOps } from '@/repositories/outbox';
import { marcarAplicada } from '@/repositories/syncApplied';
import { nowIsoUtc } from '@/repositories/base';
import { runSync, type RunSyncResult } from '@/sync/engine';
import { createDbStore } from '@/sync/memoryStore';
import { applyEntityOp } from '@/sync/apply';
import { conFechasDeNegocio, fechasDeLaBase } from '@/sync/payloadFechas';
import { createTransport, type TransportId } from '@/sync/transport';
import { resetCursors, resetCursorsParaRepararOps } from '@/sync/peers';
import type { OutboxOp } from '@/sync/protocol';
import { useSyncStore } from './state/syncStore';

export interface SincronizarParams {
  transportId: TransportId;
  transportOptions?: unknown;
  peerDeviceId?: string;
  role?: 'host' | 'client';
}

/**
 * Fuerza una resincronizacion completa borrando los cursores por par. La
 * proxima sincronizacion volvera a ofrecer todas las ops; el dedupe por
 * operationId evita re-aplicar lo ya aplicado. Repara datos que quedaron sin
 * viajar por cursores corruptos.
 */
export function forzarResincronizacion(): number {
  const borrados = resetCursors();
  useSyncStore.getState().resetPeers();
  return borrados;
}

/** Ops del outbox listas para viajar (aún no enviadas o a reintentar). */
function pendingOpsForWire(): OutboxOp[] {
  return listOutboxOps(getDb())
    .filter((r) => r.status !== 'aborted')
    .map((r) => ({
      operationId: r.operation_id,
      originDeviceId: r.origin_device_id,
      entityType: r.entity_type as OutboxOp['entityType'],
      entityId: r.entity_id,
      action: r.action as OutboxOp['action'],
      payload: r.payload ? JSON.parse(r.payload) : null,
      seq: r.seq,
    }));
}

export async function sincronizarAhora(params: SincronizarParams): Promise<RunSyncResult> {
  const store = useSyncStore.getState();
  store.setStatus('connecting');
  store.setError(null);
  store.clearConflicts();

  try {
    const db = getDb();
    // Una sola vez tras actualizar la app: los cursores vuelven a 0 para que el
    // par reenvie su op-log y el receptor corrija las ops ya aplicadas (fecha y
    // estado de cobro).
    resetCursorsParaRepararOps(db);
    const dbStore = createDbStore(db);
    // Las ops encoladas por versiones viejas no llevan la fecha del hecho; se
    // completa con la fila local para que el par no use la hora del sync.
    const localOps = conFechasDeNegocio(pendingOpsForWire(), fechasDeLaBase(db));
    const transport = createTransport(params.transportId, params.transportOptions);

    const result = await runSync(params.peerDeviceId ?? '', localOps, transport, dbStore, {
      role: params.role ?? 'client',
      schemaVersion: 0,
      // Bluetooth clásico es mucho más lento que Wi-Fi, y un lote con imágenes
      // puede pesar varios MB (medido: ~13 MB de OPS en un frame). Con el
      // default de cliente (5 s) el motor agotaría el tiempo esperando la
      // confirmación de sus propias OPS, así que damos aire en ambos roles.
      // Por LAN también se sube: con la paginación el par ahora recibe TODAS
      // las ops (no solo el primer lote de 100), así que la transferencia
      // completa puede tardar bastante más que antes.
      ...(params.transportId === 'bluetooth-classic'
        ? { timeoutMs: 180000 }
        : { timeoutMs: 120000 }),
    });

    const peerId = result.peerId;
    useSyncStore.getState().markSynced(peerId, result.appliedThroughSeq);
    for (const c of result.conflicts) {
      const opId = (c.remoteOp as OutboxOp | undefined)?.operationId;
      useSyncStore.getState().addConflict({
        id: opId ?? `${c.entityType}:${c.entityId}:${result.appliedThroughSeq}`,
        entityType: c.entityType,
        entityId: c.entityId,
        reason: c.reason,
        localPayload: c.localPayload,
        remotePayload: c.remotePayload,
        remoteOp: c.remoteOp,
      });
    }
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    useSyncStore.getState().setError(msg);
    useSyncStore.getState().setStatus('error');
    throw e;
  }
}

/**
 * Resuelve un conflicto:
 * - 'local': se mantiene el cambio local; la op remota se marca aplicada para
 *   no re-procesarla en futuros syncs.
 * - 'remote': se aplica la op remota localmente y se descarta el conflicto.
 */
export function resolverConflicto(id: string, eleccion: 'local' | 'remote'): void {
  const ui = useSyncStore.getState();
  const conflicto = ui.conflicts.find((c) => c.id === id);
  if (!conflicto) return;

  const db = getDb();
  const remoteOp = conflicto.remoteOp as OutboxOp | undefined;
  if (!remoteOp) {
    ui.removeConflict(id);
    return;
  }

  if (eleccion === 'remote') {
    // Aplicar la op remota de forma forzada (sin el gate de conflicto).
    const store = createDbStore(db);
    applyEntityOp(remoteOp, store, nowIsoUtc());
    // La op local pendiente de la misma entidad queda abortada: no debe volver
    // a viajar, la version ganadora es la remota.
    db.update(outbox)
      .set({ status: 'aborted', error: 'resolved:remote' })
      .where(
        and(
          eq(outbox.entity_type, remoteOp.entityType),
          eq(outbox.entity_id, remoteOp.entityId),
          sql`${outbox.status} IN ('pending', 'sending', 'failed')`,
        ),
      )
      .run();
  }
  // En ambos casos la op remota queda registrada como aplicada: el dedupe
  // idempotente evita re-procesarla en futuros syncs.
  marcarAplicada({
    operation_id: remoteOp.operationId,
    origin_device_id: remoteOp.originDeviceId,
    entity_type: remoteOp.entityType,
    entity_id: remoteOp.entityId,
  });

  ui.removeConflict(id);
}