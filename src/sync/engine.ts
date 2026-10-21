import type { SyncMessage, OutboxOp, AckMessage as AckT, ByeMessage as ByeT, HelloAckMessage as HelloAckT, HelloMessage as HelloT, OpsMessage as OpsT, PullMessage as PullT } from './protocol';
import { FrameDecoder, MAX_FRAME_BYTES, PROTOCOL_VERSION, encodeMessage, isProtocolCompatible } from './protocol';
import { opsParaEnviar, ordenarParaAplicar } from './oplog';
import { getDeviceId } from './peers';
import { applyOp } from './apply';
import type { SyncStore, SyncConflict } from './store';
import type { SyncTransport } from './transport';

export interface RunSyncOptions {
  maxBatch?: number;
  schemaVersion?: number;
  appVersion?: string;
  role?: 'host' | 'client';
  timeoutMs?: number;
}

export interface RunSyncResult {
  sent: OutboxOp[];
  received: OutboxOp[];
  appliedThroughSeq: number;
  conflicts: SyncConflict[];
  peerId: string;
}

/**
 * Arma un lote de ops que quepa en un frame: corta por `maxBatch` y por tamano
 * aproximado, para que una op pesada (p.ej. con imagen en base64) no reviente
 * el frame. Siempre incluye la primera op, aunque sola supere el presupuesto.
 *
 * `hasMore` dice si quedaron ops fuera del lote: el receptor lo usa para pedir
 * el siguiente con otro `PULL`. Sin esto la sincronizacion se cortaba en el
 * primer lote (100 ops) y el resto nunca viajaba.
 */
function batchParaEnviar(
  localOps: OutboxOp[],
  fromSeq: number,
  peerDeviceId: string,
  maxBatch: number,
): { ops: OutboxOp[]; hasMore: boolean } {
  const candidates = opsParaEnviar(localOps, fromSeq, peerDeviceId);
  const budget = MAX_FRAME_BYTES - 64 * 1024;
  const batch: OutboxOp[] = [];
  let used = 0;
  for (const op of candidates) {
    if (batch.length >= maxBatch) break;
    const size = JSON.stringify(op).length + 2;
    if (batch.length > 0 && used + size > budget) break;
    batch.push(op);
    used += size;
  }
  return { ops: batch, hasMore: batch.length < candidates.length };
}

export async function runSync(
  peerDeviceId: string,
  localOps: OutboxOp[],
  transport: SyncTransport,
  store: SyncStore,
  opts: RunSyncOptions = {},
): Promise<RunSyncResult> {
  const {
    maxBatch = 100,
    schemaVersion = 0,
    appVersion = '1.0.0',
    role = 'client',
    timeoutMs = role === 'host' ? 60000 : 5000,
  } = opts;
  const deviceId = getDeviceId();
  const decoder = new FrameDecoder();

  const received: OutboxOp[] = [];
  const sentOps: OutboxOp[] = [];
  const conflicts: SyncConflict[] = [];
  let appliedThroughSeq = store.getCursor(peerDeviceId);

  let resolver: ((v: RunSyncResult) => void) | null = null;
  let rejecter: ((e: Error) => void) | null = null;
  let finished = false;
  const done = new Promise<RunSyncResult>((res, rej) => {
    resolver = res;
    rejecter = rej;
  });

  function reject(e: Error) {
    if (finished) return;
    finished = true;
    if (rejecter) {
      rejecter(e);
      rejecter = null;
      resolver = null;
    }
  }

  const unsubFrame = transport.onFrame((frame) => {
    for (const msg of decoder.push(frame)) {
      handle(msg);
    }
  });

  let peerGone = false;
  const unsubPeer = transport.onPeer((state) => {
    if (state === 'disconnected' && !peerGone) {
      peerGone = true;
      // Damos margen a que lleguen los ultimos frames (ACK/BYE) que el peer
      // emitio justo antes de cerrar el socket: si no, una sincronizacion
      // completa se reportaria como 'peer desconectado'.
      setTimeout(() => {
        if (!finished) reject(new Error('peer desconectado'));
      }, 500);
    }
  });

  let helloFrom: string | null = null;
  // Ops que enviamos y que el peer todavia no confirmo (seq -> operationId).
  const pendingSent = new Map<number, string>();
  // El peer ya no tiene mas ops para nosotros (recibimos OPS con hasMore=false).
  let peerExhausted = false;
  // Ya enviamos nuestro ultimo lote (hasMore=false) o un OPS vacio.
  let sentLastBatch = false;
  // Cursor de nuestras ops confirmado por el peer.
  let confirmedThrough = 0;

  function send(msg: SyncMessage) {
    transport.send(encodeMessage(msg)).catch(() => {});
  }

  function peerKey(): string {
    return helloFrom ?? peerDeviceId;
  }

  /**
   * Cierra el intercambio solo cuando las dos direcciones terminaron:
   * - el peer ya no tiene mas ops para nosotros (`peerExhausted`),
   * - nosotros ya enviamos nuestro ultimo lote (`sentLastBatch`),
   * - el peer confirmo TODAS nuestras ops (`pendingSent` vacio).
   */
  function maybeFinish() {
    if (!peerExhausted) return;
    if (!sentLastBatch) return;
    if (pendingSent.size > 0) return;
    send({ type: 'BYE', reason: 'ok' } as ByeT);
    resolve(peerKey());
  }

  function handle(msg: SyncMessage) {
    console.log(`[sync:${role}] recv ${msg.type}`);
    if (msg.type === 'HELLO') {
      helloFrom = (msg as HelloT).deviceId;
      if (!isProtocolCompatible((msg as HelloT).protocolVersion)) {
        send({ type: 'BYE', reason: 'incompatible-protocol' } as ByeT);
        reject(new Error('protocolo incompatible: actualiza la app en los dos dispositivos'));
        return;
      }
      send({
        type: 'HELLO_ACK',
        protocolVersion: PROTOCOL_VERSION,
        schemaVersion,
        deviceId,
        appVersion,
      } as HelloAckT);
      appliedThroughSeq = store.getCursor(helloFrom);
      send({ type: 'PULL', fromSeq: appliedThroughSeq } as PullT);
      return;
    }
    if (msg.type === 'HELLO_ACK') {
      const ackFrom = (msg as HelloAckT).deviceId;
      if (!isProtocolCompatible((msg as HelloAckT).protocolVersion)) {
        send({ type: 'BYE', reason: 'incompatible-protocol' } as ByeT);
        reject(new Error('protocolo incompatible: actualiza la app en los dos dispositivos'));
        return;
      }
      if (!helloFrom) helloFrom = ackFrom;
      appliedThroughSeq = store.getCursor(ackFrom);
      send({ type: 'PULL', fromSeq: appliedThroughSeq } as PullT);
      return;
    }
    if (msg.type === 'PULL') {
      const fromSeq = (msg as PullT).fromSeq;
      const { ops, hasMore } = batchParaEnviar(localOps, fromSeq, peerKey(), maxBatch);
      if (ops.length > 0) {
        for (const op of ops) pendingSent.set(op.seq, op.operationId);
        sentOps.push(...ops);
        // "Ya mandamos nuestro ultimo lote" es un hecho monotono: un PULL
        // atrasado no puede deshacerlo.
        if (!hasMore) sentLastBatch = true;
        send({ type: 'OPS', ops, hasMore } as OpsT);
      } else {
        // No hay nada que enviar: un OPS vacio con hasMore=false es el fin de
        // stream. Antes esto era un ACK y se confundia con la confirmacion de
        // nuestras propias ops (el peer cerraba antes de tiempo y se perdian
        // los lotes siguientes).
        sentLastBatch = true;
        send({ type: 'OPS', ops: [], hasMore: false } as OpsT);
      }
      return;
    }
    if (msg.type === 'OPS') {
      const lote = (msg as OpsT).ops ?? [];
      // Un lote vacio nunca continua el stream: evita un PULL infinito.
      const more = (msg as OpsT).hasMore === true && lote.length > 0;
      for (const op of ordenarParaAplicar(lote)) {
        received.push(op);
        try {
          const res = applyOp(op, store);
          if (res.conflicts.length) {
            conflicts.push(...res.conflicts);
          } else {
            for (const ap of res.applied) {
              store.markApplied(ap as any);
            }
          }
        } catch (e) {
          // Una op que falla (clave foranea, dato invalido) no puede abortar el
          // lote: el resto de las ops son validas y hay que conservarlas. Se
          // registra como conflicto para resolverlo a mano.
          const fallo: SyncConflict = {
            entityType: op.entityType,
            entityId: op.entityId,
            reason: 'apply-error',
            localUpdatedAt: null,
            remoteUpdatedAt: null,
            localPayload: null,
            remotePayload: op.payload,
            remoteOp: op,
          };
          conflicts.push(fallo);
          try {
            store.recordConflict(fallo);
          } catch {}
          console.log(`[sync:${role}] error aplicando ${op.entityType}/${op.entityId}: ${String(e)}`);
        }
        // El cursor avanza siempre: si la op quedo en conflicto o fallo, volver
        // a pedirla traeria el mismo error una y otra vez. El conflicto queda
        // registrado para resolverlo desde la UI.
        appliedThroughSeq = Math.max(appliedThroughSeq, op.seq);
      }
      // Persistimos cuanto hemos aplicado de ESTE par: es el cursor que enviaremos
      // en el proximo PULL (`fromSeq`) para que no nos repita sus ops.
      store.setCursor(peerKey(), appliedThroughSeq);
      send({ type: 'ACK', appliedThroughSeq } as AckT);
      if (more) {
        // Paginacion: pedimos el siguiente lote. Sin esto solo viajaba el
        // primer bloque de `maxBatch` ops y el resto se quedaba en el emisor.
        send({ type: 'PULL', fromSeq: appliedThroughSeq } as PullT);
      } else {
        peerExhausted = true;
        maybeFinish();
      }
      return;
    }
    if (msg.type === 'ACK') {
      // El ACK confirma Nuestras ops (un ACK por lote recibido). Marcamos como
      // enviadas las que el peer ya proceso.
      const through = (msg as AckT).appliedThroughSeq;
      if (through > confirmedThrough) confirmedThrough = through;
      const confirmadas: string[] = [];
      for (const [seq, id] of pendingSent) {
        if (seq <= confirmedThrough) {
          confirmadas.push(id);
          pendingSent.delete(seq);
        }
      }
      if (confirmadas.length) store.markSent(confirmadas);
      maybeFinish();
      return;
    }
    if (msg.type === 'BYE') {
      const reason = (msg as ByeT).reason;
      if (reason === 'incompatible-protocol') {
        reject(new Error('protocolo incompatible: actualiza la app en los dos dispositivos'));
        return;
      }
      resolve(peerKey());
      return;
    }
  }

  function resolve(targetKey: string) {
    if (finished) return;
    finished = true;
    unsubFrame();
    unsubPeer();
    if (resolver) {
      resolver({ sent: sentOps, received, appliedThroughSeq: store.getCursor(targetKey), conflicts, peerId: targetKey });
      resolver = null;
      rejecter = null;
    }
  }

  await transport.start({ role, deviceId });
  send({ type: 'HELLO', protocolVersion: PROTOCOL_VERSION, schemaVersion, deviceId, appVersion } as HelloT);

  try {
    const res = await Promise.race([
      done,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs)),
    ]);
    return res;
  } catch (e) {
    unsubFrame();
    unsubPeer();
    throw e;
  } finally {
    // Da un instante para que los últimos frames (p.ej. el ACK final) salgan
    // por el socket antes de cerrarlo; si no, el peer vería 'desconectado'.
    if (transport.id !== 'memory') {
      await new Promise((r) => setTimeout(r, 200));
    }
    try {
      await transport.stop();
    } catch {}
  }
}