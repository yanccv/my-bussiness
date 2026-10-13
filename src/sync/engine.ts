import type { SyncMessage, OutboxOp, AckMessage as AckT, HelloAckMessage as HelloAckT, HelloMessage as HelloT, OpsMessage as OpsT, PullMessage as PullT } from './protocol';
import { FrameDecoder, PROTOCOL_VERSION, encodeMessage, isProtocolCompatible } from './protocol';
import { opsParaEnviar } from './oplog';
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
  const done = new Promise<RunSyncResult>((res) => {
    resolver = res;
  });

  const unsubFrame = transport.onFrame((frame) => {
    for (const msg of decoder.push(frame)) {
      handle(msg);
    }
  });

  let helloFrom: string | null = null;
  let lastSentOpIds: string[] = [];

  function send(msg: SyncMessage) {
    transport.send(encodeMessage(msg)).catch(() => {});
  }

  function peerKey(): string {
    return helloFrom ?? peerDeviceId;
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
      const toSend = opsParaEnviar(localOps, fromSeq, peerKey()).slice(0, maxBatch);
      if (toSend.length) {
        lastSentOpIds = toSend.map((op) => op.operationId);
        send({ type: 'OPS', ops: toSend } as OpsT);
      } else {
        send({ type: 'ACK', appliedThroughSeq: store.getCursor(peerKey()) } as AckT);
      }
      return;
    }
    if (msg.type === 'OPS') {
      for (const op of (msg as OpsT).ops) {
        received.push(op);
        const res = applyOp(op, store);
        if (res.conflicts.length) {
          conflicts.push(...res.conflicts);
          continue;
        }
        for (const ap of res.applied) {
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
      const targetKey = peerKey();
      if (ats > 0) store.setCursor(targetKey, ats);
      if (lastSentOpIds.length > 0) {
        store.markSent(lastSentOpIds);
        lastSentOpIds = [];
      }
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
    if (resolver) {
      resolver({ sent: [], received, appliedThroughSeq: store.getCursor(targetKey), conflicts, peerId: targetKey });
      resolver = null;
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
    throw e;
  } finally {
    try {
      await transport.stop();
    } catch {}
  }
}