import { describe, expect, it, vi } from 'vitest';
import { runSync } from './engine';
import { FrameDecoder, encodeMessage, PROTOCOL_VERSION } from './protocol';
import type { OutboxOp, SyncMessage } from './protocol';
import { MemoryTransport } from './transport';
import type { PeerState, SyncTransport } from './transport';
import type { SyncStore } from './store';

let deviceId = 'me';
vi.mock('./peers', () => ({ getDeviceId: () => deviceId }));
vi.mock('@/repositories/syncApplied', () => ({ marcarAplicada: () => {} }));

const tick = () => new Promise((r) => setTimeout(r, 0));

function makeStore() {
  const cursors = new Map<string, number>();
  const applied = new Set<string>();
  const conflicts: any[] = [];
  const sentBatches: string[][] = [];
  const store = {
    db: {} as unknown,
    hasPendingLocalOp: () => false,
    isApplied: (id: string) => applied.has(id),
    upsertGeneric: () => {},
    markApplied: (op: any) => {
      if (op?.operation_id) applied.add(op.operation_id);
    },
    markSent: (ids: string[]) => sentBatches.push(ids),
    recordConflict: (c: any) => conflicts.push(c),
    getAppliedThroughSeq: () => 0,
    setCursor: (peer: string, seq: number) => {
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
  return { store, cursors, applied, conflicts, sentBatches };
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
  opsMessages() {
    return this.sent.filter((m): m is Extract<SyncMessage, { type: 'OPS' }> => m.type === 'OPS');
  }
  pullMessages() {
    return this.sent.filter((m): m is Extract<SyncMessage, { type: 'PULL' }> => m.type === 'PULL');
  }
}

function opsClientes(cantidad: number, origin = 'me'): OutboxOp[] {
  return Array.from({ length: cantidad }, (_, i) => ({
    operationId: `op-${i + 1}`,
    originDeviceId: origin,
    entityType: 'cliente' as const,
    entityId: `c${i + 1}`,
    action: 'create' as const,
    payload: { nombre: `Cliente ${i + 1}` },
    seq: i + 1,
  }));
}

const HELLO_PEER = {
  type: 'HELLO' as const,
  protocolVersion: PROTOCOL_VERSION,
  schemaVersion: 0,
  deviceId: 'peer-1',
  appVersion: '1',
};

describe('runSync · paginación de las ops', () => {
  it('manda TODAS las ops en varios lotes, no solo el primero', async () => {
    const { store } = makeStore();
    const transport = new FakeTransport();
    const ops = opsClientes(250);

    const done = runSync('peer-1', ops, transport, store, { role: 'host', timeoutMs: 2000, maxBatch: 100 });
    await tick();

    transport.emit(HELLO_PEER);
    transport.emit({ type: 'PULL', fromSeq: 0 });

    // Primer lote: 100 ops y avisamos que hay más.
    let lotes = transport.opsMessages();
    expect(lotes).toHaveLength(1);
    expect(lotes[0].ops).toHaveLength(100);
    expect(lotes[0].hasMore).toBe(true);

    // El par pide el siguiente: vuelve a viajar otro lote.
    transport.emit({ type: 'PULL', fromSeq: 100 });
    lotes = transport.opsMessages();
    expect(lotes).toHaveLength(2);
    expect(lotes[1].ops).toHaveLength(100);
    expect(lotes[1].hasMore).toBe(true);

    transport.emit({ type: 'PULL', fromSeq: 200 });
    lotes = transport.opsMessages();
    expect(lotes).toHaveLength(3);
    expect(lotes[2].ops).toHaveLength(50);
    // Último lote: se avisa que no hay más.
    expect(lotes[2].hasMore).toBe(false);

    // En total viajaron las 250 ops, no solo las 100 del primer lote.
    const viajadas = lotes.flatMap((l) => l.ops.map((o) => o.operationId));
    expect(viajadas).toHaveLength(250);
    expect(new Set(viajadas).size).toBe(250);

    // El par agota su stream y confirma nuestras ops: cerramos.
    transport.emit({ type: 'OPS', ops: [], hasMore: false });
    transport.emit({ type: 'ACK', appliedThroughSeq: 250 });
    await done;
  });

  it('pide el siguiente lote cuando el par avisa que tiene más', async () => {
    const { store, cursors } = makeStore();
    const transport = new FakeTransport();

    const done = runSync('peer-1', [], transport, store, { role: 'client', timeoutMs: 2000 });
    await tick();

    transport.emit(HELLO_PEER);
    // El par nos pide nuestras ops: no tenemos ninguna (fin de stream).
    transport.emit({ type: 'PULL', fromSeq: 0 });
    transport.emit({
      type: 'OPS',
      ops: [
        {
          operationId: 'op-1',
          originDeviceId: 'peer-1',
          entityType: 'cliente',
          entityId: 'c1',
          action: 'create',
          payload: { nombre: 'Remoto' },
          seq: 1,
        },
      ],
      hasMore: true,
    });
    await tick();

    // El motor tiene que pedir el lote siguiente con el cursor ya aplicado.
    const pulls = transport.pullMessages();
    expect(pulls.at(-1)).toMatchObject({ type: 'PULL', fromSeq: 1 });
    expect(cursors.get('peer-1')).toBe(1);

    // Lote final del par.
    transport.emit({
      type: 'OPS',
      ops: [
        {
          operationId: 'op-2',
          originDeviceId: 'peer-1',
          entityType: 'cliente',
          entityId: 'c2',
          action: 'create',
          payload: { nombre: 'Remoto 2' },
          seq: 2,
        },
      ],
      hasMore: false,
    });
    await tick();
    expect(cursors.get('peer-1')).toBe(2);
    // Con el stream agotado no se pide más.
    expect(transport.pullMessages().at(-1)).toMatchObject({ fromSeq: 1 });

    transport.emit({ type: 'ACK', appliedThroughSeq: 0 });
    await done;
  });

  it('una op que falla no aborta el resto del lote', async () => {
    const { store, cursors, applied, conflicts } = makeStore();
    let fail = true;
    (store as any).upsertGeneric = () => {
      if (fail) {
        fail = false;
        throw new Error('FOREIGN KEY constraint failed');
      }
    };
    const transport = new FakeTransport();

    const done = runSync('peer-1', [], transport, store, { role: 'client', timeoutMs: 2000 });
    await tick();

    transport.emit(HELLO_PEER);
    transport.emit({ type: 'PULL', fromSeq: 0 });
    transport.emit({
      type: 'OPS',
      ops: [
        {
          operationId: 'op-1',
          originDeviceId: 'peer-1',
          entityType: 'cliente',
          entityId: 'c1',
          action: 'create',
          payload: { nombre: 'Rompe' },
          seq: 1,
        },
        {
          operationId: 'op-2',
          originDeviceId: 'peer-1',
          entityType: 'cliente',
          entityId: 'c2',
          action: 'create',
          payload: { nombre: 'Bien' },
          seq: 2,
        },
      ],
      hasMore: false,
    });
    await tick();

    // La op que falla queda como conflicto, pero la siguiente sí se aplica.
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].reason).toBe('apply-error');
    expect(applied.has('op-2')).toBe(true);
    // El cursor avanza igual: si no, el par volvería a pedir la op que falla.
    expect(cursors.get('peer-1')).toBe(2);

    transport.emit({ type: 'ACK', appliedThroughSeq: 0 });
    await done;
  });
});

describe('runSync · dos motores convergen con más de un lote', () => {
  it('el par recibe todas las ops, no solo las del primer lote', async () => {
    const a = new MemoryTransport();
    const b = new MemoryTransport();
    MemoryTransport.link(a, b);

    const storeA = makeStore();
    const storeB = makeStore();
    const opsA = opsClientes(250);

    deviceId = 'dev-a';
    const pA = runSync('dev-b', opsA, a, storeA.store, { role: 'host', timeoutMs: 5000, maxBatch: 100 });
    deviceId = 'dev-b';
    const pB = runSync('dev-a', [], b, storeB.store, { role: 'client', timeoutMs: 5000, maxBatch: 100 });

    const [resA, resB] = await Promise.all([pA, pB]);

    // B aplicó las 250 ops de A (no solo las 100 del primer lote).
    expect(storeB.applied.size).toBe(250);
    expect(resB.received).toHaveLength(250);
    // A no tenía nada que mandar, pero cierra limpio igual.
    expect(resA.peerId).toBe('dev-b');
    expect(resB.peerId).toBe('dev-a');
  });
});
