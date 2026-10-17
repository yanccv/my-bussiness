import type { SyncMessage, OutboxOp, AckMessage as AckT, HelloAckMessage as HelloAckT, HelloMessage as HelloT, OpsMessage as OpsT, PullMessage as PullT } from './protocol';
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
 */
function batchParaEnviar(
  localOps: OutboxOp[],
  fromSeq: number,
  peerDeviceId: string,
  maxBatch: number,
): OutboxOp[] {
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
  return batch;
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
  const conflicts: SyncConflict[] = [];
  let appliedThroughSeq = store.getCursor(peerDeviceId);

  let resolver: ((v: RunSyncResult) => void) | null = null;
  let rejecter: ((e: Error) => void) | null = null;
  const done = new Promise<RunSyncResult>((res, rej) => {
    resolver = res;
    rejecter = rej;
  });

  function reject(e: Error) {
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
      console.log(`[sync:${role}] peer desconectado`);
      reject(new Error('peer desconectado'));
    }
  });

  let helloFrom: string | null = null;
  let lastSentOpIds: string[] = [];
  // Acabamos de enviar OPS y aún no sabemos si el peer las recibió.
  let pendingOpsAck = false;
  // El peer nos ha enviado OPS en esta sesión (distinta de su respuesta a PULL).
  let peerSentOps = false;

  function send(msg: SyncMessage) {
    transport.send(encodeMessage(msg)).catch(() => {});
  }

  function peerKey(): string {
    return helloFrom ?? peerDeviceId;
  }

  function handle(msg: SyncMessage) {
    console.log(`[sync:${role}] recv ${msg.type}`);
    if (msg.type === 'HELLO') {
      helloFrom = (msg as HelloT).deviceId;
      if (!isProtocolCompatible((msg as HelloT).protocolVersion)) {
        send({ type: 'BYE', reason: 'incompatible-protocol' });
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
      if (!helloFrom) helloFrom = ackFrom;
      appliedThroughSeq = store.getCursor(ackFrom);
      send({ type: 'PULL', fromSeq: appliedThroughSeq } as PullT);
      return;
    }
    if (msg.type === 'PULL') {
      const fromSeq = (msg as PullT).fromSeq;
      const toSend = batchParaEnviar(localOps, fromSeq, peerKey(), maxBatch);
      if (toSend.length) {
        lastSentOpIds = toSend.map((op) => op.operationId);
        pendingOpsAck = true;
        send({ type: 'OPS', ops: toSend } as OpsT);
      } else {
        send({ type: 'ACK', appliedThroughSeq: store.getCursor(peerKey()) } as AckT);
      }
      return;
    }
    if (msg.type === 'OPS') {
      peerSentOps = true;
      for (const op of ordenarParaAplicar((msg as OpsT).ops)) {
        received.push(op);
        const res = applyOp(op, store);
        if (res.conflicts.length) {
          conflicts.push(...res.conflicts);
          continue;
        }
        for (const ap of res.applied) {
          store.markApplied(ap as any);
        }
        // Cuenta como procesada aunque fuera un duplicado (dedupe por operationId):
        // el cursor es "hasta donde procese", no "hasta donde inserte".
        appliedThroughSeq = Math.max(appliedThroughSeq, op.seq);
      }
      // Persistimos cuanto hemos aplicado de ESTE par: es el cursor que enviaremos
      // en el proximo PULL (`fromSeq`) para que no nos repita sus ops.
      store.setCursor(peerKey(), appliedThroughSeq);
      send({ type: 'ACK', appliedThroughSeq } as AckT);
      // Si no tenemos ops propias pendientes de confirmar, el intercambio ya
      // terminó: no esperaremos un ACK que quizá nunca llegue (el peer pudo
      // haber completado primero). Evita el falso 'peer desconectado' del host.
      if (lastSentOpIds.length === 0) {
        resolve(peerKey());
      }
      return;
    }
    if (msg.type === 'ACK') {
      // El peer manda un ACK tanto respondiendo a nuestro PULL (si no tiene ops
      // propias) como tras aplicar nuestros OPS. Si acabamos de enviar OPS y el
      // peer no nos ha mandado las suyas, este primer ACK es la respuesta a
      // nuestro PULL, no la confirmacion de las nuestras: cerrar aqui marcaria
      // como enviadas ops que aun viajan por el socket (medido: ~13 MB de OPS
      // truncados al destruir la conexion).
      if (pendingOpsAck && !peerSentOps) {
        pendingOpsAck = false;
        return;
      }
      const targetKey = peerKey();
      if (lastSentOpIds.length > 0) {
        store.markSent(lastSentOpIds);
        lastSentOpIds = [];
      }
      pendingOpsAck = false;
      resolve(targetKey);
      return;
    }
    if (msg.type === 'BYE') {
      resolve(peerKey());
      return;
    }
  }

  function resolve(targetKey: string) {
    unsubFrame();
    unsubPeer();
    if (resolver) {
      resolver({ sent: [], received, appliedThroughSeq: store.getCursor(targetKey), conflicts, peerId: targetKey });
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