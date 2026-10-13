import type { OutboxOp, SyncMessage, AckMessage as AckT, HelloAckMessage as HelloAckT, HelloMessage as HelloT, OpsMessage as OpsT, PullMessage as PullT } from './protocol';
import { AckMessage, FrameDecoder, HelloAckMessage, HelloMessage, OpsMessage, PROTOCOL_VERSION, PullMessage, encodeMessage, isProtocolCompatible } from './protocol';
import { opsParaEnviar } from './oplog';
import { getDeviceId } from './peers';
import { applyOp } from './apply';
import type { SyncStore } from './store';
import type { SyncTransport } from './transport';
import { nowIsoUtc } from '@/repositories/base';
import { marcarAplicada } from '@/repositories/syncApplied';

export interface RunSyncOptions {
  maxBatch?: number;
  schemaVersion?: number;
  appVersion?: string;
}

export interface RunSyncResult {
  sent: OutboxOp[];
  received: OutboxOp[];
  appliedThroughSeq: number;
}

export async function runSync(
  peerDeviceId: string,
  localOps: OutboxOp[],
  transport: SyncTransport,
  store: SyncStore,
  opts: RunSyncOptions = {},
): Promise<RunSyncResult> {
  const { maxBatch = 100, schemaVersion = 0, appVersion = '1.0.0' } = opts;
  const deviceId = getDeviceId();
  const decoder = new FrameDecoder();

  const frames: Uint8Array[] = [];
  const received: OutboxOp[] = [];
  let appliedThroughSeq = store.getCursor(peerDeviceId);

  let resolver: ((v: any) => void) | null = null;
  const done = new Promise((res) => {
    resolver = res;
  });

  const unsubFrame = transport.onFrame((frame) => {
    for (const msg of decoder.push(frame)) {
      handle(msg);
    }
  });

  let step: 'idle' | 'hello' | 'pull' | 'recv' | 'bye' = 'idle';
  let helloFrom: string | null = null;

  function send(msg: SyncMessage) {
    transport.send(encodeMessage(msg)).catch(() => {});
  }

  function handle(msg: SyncMessage) {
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
      step = 'pull';
      send({ type: 'PULL', fromSeq: store.getCursor(peerDeviceId) } as PullT);
      return;
    }
    if (msg.type === 'HELLO_ACK') {
      step = 'pull';
      send({ type: 'PULL', fromSeq: store.getCursor(peerDeviceId) } as PullT);
      return;
    }
    if (msg.type === 'PULL') {
      const fromSeq = (msg as PullT).fromSeq;
      const toSend = opsParaEnviar(localOps, fromSeq, (helloFrom ?? peerDeviceId)).slice(0, maxBatch);
      if (toSend.length) {
        send({ type: 'OPS', ops: toSend } as OpsT);
      } else {
        send({ type: 'ACK', appliedThroughSeq: store.getCursor(peerDeviceId) } as AckT);
      }
      return;
    }
    if (msg.type === 'OPS') {
      for (const op of (msg as OpsT).ops) {
        received.push(op);
        const res = applyOp(op, store);
        if (res.conflicts.length) continue;
        for (const ap of res.applied) {
          marcarAplicada({ operation_id: ap.operation_id, origin_device_id: ap.origin_device_id, entity_type: ap.entity_type, entity_id: ap.entity_id });
          store.markApplied(ap as any);
          if (ap.operation_id === op.operationId) {
            appliedThroughSeq = Math.max(appliedThroughSeq, op.seq);
          }
        }
      }
      send({ type: 'ACK', appliedThroughSeq } as AckT);
      return;
    }
    if (msg.type === 'ACK') {
      const ats = (msg as AckT).appliedThroughSeq;
      if (ats > 0) store.setCursor(peerDeviceId, ats);
      unsubFrame();
      if (resolver) resolver({ sent: [], received, appliedThroughSeq: store.getCursor(peerDeviceId) });
      return;
    }
    if (msg.type === 'BYE') {
      unsubFrame();
      if (resolver) resolver({ sent: [], received, appliedThroughSeq: store.getCursor(peerDeviceId) });
      return;
    }
  }

  await transport.start({ role: 'client', deviceId });
  send({ type: 'HELLO', protocolVersion: PROTOCOL_VERSION, schemaVersion, deviceId, appVersion } as HelloT);

  try {
    const res = await Promise.race([
      done,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000)),
    ]);
    return res as RunSyncResult;
  } catch (e) {
    unsubFrame();
    throw e;
  } finally {
    try { await transport.stop(); } catch {}
  }
}
