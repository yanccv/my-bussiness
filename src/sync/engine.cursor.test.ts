import { describe, expect, it, vi } from 'vitest';
import { runSync } from './engine';
import { FrameDecoder, encodeMessage, PROTOCOL_VERSION } from './protocol';
import type { SyncMessage } from './protocol';
import type { SyncTransport, PeerState } from './transport';
import type { SyncStore } from './store';

vi.mock('./peers', () => ({ getDeviceId: () => 'me' }));
vi.mock('@/repositories/syncApplied', () => ({ marcarAplicada: () => {} }));

function makeStore() {
  const cursors = new Map<string, number>();
  const setCursorCalls: [string, number][] = [];
  const store = {
    db: {} as unknown,
    hasPendingLocalOp: () => false,
    isApplied: () => false,
    upsertGeneric: () => {},
    markApplied: () => {},
    markSent: () => {},
    recordConflict: () => {},
    getAppliedThroughSeq: () => 0,
    setCursor: (peer: string, seq: number) => {
      setCursorCalls.push([peer, seq]);
      cursors.set(peer, seq);
      return seq;
    },
    getCursor: (peer: string) => cursors.get(peer) ?? 0,
    getProducto: () => null,
    updateProductoStock: () => {},
    getVenta: () => null,
    createVentaFromRemote: () => {},
    deleteVentaFromRemote: () => {},
    getGasto: () => null,
    createGastoFromRemote: () => {},
    deleteGastoFromRemote: () => {},
    getReposicion: () => null,
    createReposicionFromRemote: () => {},
    deleteReposicionFromRemote: () => {},
  } as unknown as SyncStore;
  return { store, cursors, setCursorCalls };
}

class FakeTransport implements SyncTransport {
  readonly id = 'memory' as const;
  private frameHandlers = new Set<(frame: Uint8Array) => void>();
  private peerHandlers = new Set<(state: PeerState) => void>();
  readonly sent: SyncMessage[] = [];
  private decoder = new FrameDecoder();

  async start(): Promise<void> {
    for (const h of this.peerHandlers) h('connected');
  }
  async stop(): Promise<void> {}
  async send(frame: Uint8Array): Promise<void> {
    for (const msg of this.decoder.push(frame)) this.sent.push(msg);
  }
  onFrame(handler: (frame: Uint8Array) => void): () => void {
    this.frameHandlers.add(handler);
    return () => this.frameHandlers.delete(handler);
  }
  onPeer(handler: (state: PeerState) => void): () => void {
    this.peerHandlers.add(handler);
    return () => this.peerHandlers.delete(handler);
  }
  emit(msg: SyncMessage): void {
    const frame = encodeMessage(msg);
    for (const h of this.frameHandlers) h(frame);
  }
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('runSync · cursor por par', () => {
  it('persiste el seq del par al aplicar sus OPS y no lo corrompe con el ACK', async () => {
    const { store, cursors, setCursorCalls } = makeStore();
    const transport = new FakeTransport();
    const localOp = {
      operationId: 'mine-1',
      originDeviceId: 'me',
      entityType: 'cliente' as const,
      entityId: 'mine',
      action: 'create' as const,
      payload: { nombre: 'Mío' },
      seq: 1,
    };

    const done = runSync('fallback', [localOp], transport, store, { role: 'host', timeoutMs: 1000 });
    await tick();

    transport.emit({
      type: 'HELLO',
      protocolVersion: PROTOCOL_VERSION,
      schemaVersion: 0,
      deviceId: 'peer-1',
      appVersion: '1',
    });
    // El par nos pide nuestras ops: respondemos OPS (queda un ACK pendiente).
    transport.emit({ type: 'PULL', fromSeq: 0 });
    // El par nos manda sus ops: debemos guardar el cursor con SU seq.
    transport.emit({
      type: 'OPS',
      ops: [
        {
          operationId: 'op-5',
          originDeviceId: 'peer-1',
          entityType: 'cliente',
          entityId: 'c1',
          action: 'create',
          payload: { nombre: 'Remoto' },
          seq: 5,
        },
      ],
    });

    expect(cursors.get('peer-1')).toBe(5);

    // ACK del par por NUESTRAS ops: no debe tocar el cursor del par (era el bug).
    transport.emit({ type: 'ACK', appliedThroughSeq: 999 });
    await done;

    expect(cursors.get('peer-1')).toBe(5);
    expect(setCursorCalls.filter(([peer]) => peer === 'peer-1').map(([, seq]) => seq)).toEqual([5]);
  });

  it('reanuda con fromSeq = lo ya aplicado del par (no reenvía todo)', async () => {
    const { store } = makeStore();
    const transport = new FakeTransport();
    store.setCursor('peer-1', 7);

    const done = runSync('peer-1', [], transport, store, { role: 'client', timeoutMs: 1000 });
    await tick();

    transport.emit({
      type: 'HELLO_ACK',
      protocolVersion: PROTOCOL_VERSION,
      schemaVersion: 0,
      deviceId: 'peer-1',
      appVersion: '1',
    });

    const pull = transport.sent.find((m) => m.type === 'PULL');
    expect(pull).toMatchObject({ type: 'PULL', fromSeq: 7 });

    // El par nos pide nuestras ops: no tenemos ninguna, asi que respondemos con
    // un OPS vacio (fin de stream).
    transport.emit({ type: 'PULL', fromSeq: 0 });

    // El par no tiene ops para nosotros: en v2 lo avisa con un OPS vacio
    // (hasMore=false). Antes era un ACK, que se confundia con la confirmacion
    // de nuestras propias ops.
    transport.emit({ type: 'OPS', ops: [], hasMore: false });
    await done;
  });
});

describe('runSync · ACK del par a nuestro PULL vs confirmación de nuestras OPS', () => {
  const localOp = {
    operationId: 'mine-1',
    originDeviceId: 'me',
    entityType: 'cliente' as const,
    entityId: 'mine',
    action: 'create' as const,
    payload: { nombre: 'Mío' },
    seq: 1,
  };

  it('no cierra con el ACK de confirmación: espera a que el par agote su stream', async () => {
    const { store } = makeStore();
    const markSentCalls: string[][] = [];
    (store as any).markSent = (ids: string[]) => markSentCalls.push(ids);
    const transport = new FakeTransport();

    let resolved = false;
    const done = runSync('peer-1', [localOp], transport, store, {
      role: 'client',
      timeoutMs: 2000,
    }).then((r) => {
      resolved = true;
      return r;
    });
    await tick();

    transport.emit({
      type: 'HELLO_ACK',
      protocolVersion: PROTOCOL_VERSION,
      schemaVersion: 0,
      deviceId: 'peer-1',
      appVersion: '1',
    });
    // El par nos pide nuestras ops: respondemos OPS (quedan pendientes de confirmar).
    transport.emit({ type: 'PULL', fromSeq: 0 });
    expect(transport.sent.filter((m) => m.type === 'OPS').length).toBe(1);

    // El peer confirma que aplicó nuestras OPS: las marca como enviadas pero
    // todavía puede tener más ops para nosotros, así que no cerramos.
    transport.emit({ type: 'ACK', appliedThroughSeq: 1 });
    await tick();
    expect(resolved).toBe(false);
    expect(markSentCalls).toEqual([['mine-1']]);

    // El par agota su stream (OPS vacio): ahora sí cerramos.
    transport.emit({ type: 'OPS', ops: [], hasMore: false });
    await done;
    expect(resolved).toBe(true);
  });

  it('cierra con el primer ACK cuando el par sí nos manda sus OPS', async () => {
    const { store } = makeStore();
    const markSentCalls: string[][] = [];
    (store as any).markSent = (ids: string[]) => markSentCalls.push(ids);
    const transport = new FakeTransport();

    const done = runSync('peer-1', [localOp], transport, store, {
      role: 'client',
      timeoutMs: 2000,
    });
    await tick();

    transport.emit({
      type: 'HELLO_ACK',
      protocolVersion: PROTOCOL_VERSION,
      schemaVersion: 0,
      deviceId: 'peer-1',
      appVersion: '1',
    });
    transport.emit({ type: 'PULL', fromSeq: 0 });

    // El par también tenía ops: en vez de un ACK nos manda OPS.
    transport.emit({
      type: 'OPS',
      ops: [
        {
          operationId: 'op-7',
          originDeviceId: 'peer-1',
          entityType: 'cliente',
          entityId: 'c7',
          action: 'create',
          payload: { nombre: 'Remoto' },
          seq: 7,
        },
      ],
      hasMore: false,
    });
    // El ACK que llega ahora confirma NUESTRAS ops (el par ya nos había mandado
    // las suyas, así que no hay que distinguirlo de un ACK de PULL).
    transport.emit({ type: 'ACK', appliedThroughSeq: 7 });
    await done;

    expect(markSentCalls).toEqual([['mine-1']]);
  });
});
