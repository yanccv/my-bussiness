import { describe, expect, it } from 'vitest';
import { LanTransport } from '../lan';
import { encodeMessage, type SyncMessage } from '../../protocol';

const msg: SyncMessage = {
  type: 'OPS',
  ops: [
    {
      operationId: 'op-1',
      originDeviceId: 'dev-a',
      entityType: 'producto',
      entityId: 'p-1',
      action: 'create',
      payload: { nombre: 'Test' },
      seq: 1,
    },
  ],
} as any;

type PendingWrite = { cb?: () => void };

/** Socket falso que retiene el callback de escritura hasta que lo liberemos. */
function fakeSocket() {
  const writes: PendingWrite[] = [];
  let destroyed = false;
  return {
    writes,
    get destroyed() {
      return destroyed;
    },
    socket: {
      write: (_frame: Uint8Array, _enc: unknown, cb?: () => void) => {
        writes.push({ cb });
      },
      destroy: () => {
        destroyed = true;
      },
    },
  };
}

describe('drenaje de escrituras del LanTransport', () => {
  it('stop() espera a que salgan las escrituras pendientes antes de destruir el socket', async () => {
    const t = new LanTransport({ host: '0.0.0.0', port: 0 });
    const fake = fakeSocket();
    (t as any).running = true;
    (t as any).tcpSocket = fake.socket;
    (t as any).socketReady = true;

    await t.send(encodeMessage(msg));
    expect(fake.writes.length).toBe(1);
    expect((t as any).pendingWrites).toBe(1);

    let stopped = false;
    const stopPromise = t.stop().then(() => {
      stopped = true;
    });
    await new Promise((r) => setTimeout(r, 20));
    // Sin confirmación del socket, stop() no debe destruir nada todavía.
    expect(stopped).toBe(false);
    expect(fake.destroyed).toBe(false);

    fake.writes[0].cb?.();
    await stopPromise;
    expect(stopped).toBe(true);
    expect((t as any).pendingWrites).toBe(0);
  });

  it('drain() resuelve en cuanto la última escritura se confirma', async () => {
    const t = new LanTransport({ host: '0.0.0.0', port: 0 });
    const fake = fakeSocket();
    (t as any).running = true;
    (t as any).tcpSocket = fake.socket;
    (t as any).socketReady = true;

    await t.send(encodeMessage(msg));

    let drained = false;
    const drainPromise = t.drain(5000).then(() => {
      drained = true;
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(drained).toBe(false);

    fake.writes[0].cb?.();
    await drainPromise;
    expect(drained).toBe(true);
  });

  it('drain() no espera si no hay escrituras pendientes', async () => {
    const t = new LanTransport({ host: '0.0.0.0', port: 0 });
    await expect(t.drain(5000)).resolves.toBeUndefined();
  });
});
