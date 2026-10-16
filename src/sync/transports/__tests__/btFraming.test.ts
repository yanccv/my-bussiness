import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from '@/lib/base64';
import { encodeMessage, type SyncMessage } from '../../protocol';
import { BluetoothClassicTransport } from '../bluetoothClassic';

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

interface StubDevice {
  writes: string[];
  listener: ((e: { data: string }) => void) | null;
  write: (data: string, encoding?: string) => Promise<boolean>;
  onDataReceived: (l: (e: { data: string }) => void) => { remove: () => void };
  disconnect: () => Promise<boolean>;
}

function stubDevice(): StubDevice {
  const d: StubDevice = {
    writes: [],
    listener: null,
    write: async (data: string) => {
      d.writes.push(data);
      return true;
    },
    onDataReceived: (l) => {
      d.listener = l;
      return { remove: () => (d.listener = null) };
    },
    disconnect: async () => true,
  };
  return d;
}

describe('BluetoothClassicTransport framing (base64 + \\n)', () => {
  it('encola frames antes de conectar y los vacia al activar el device', async () => {
    const t = new BluetoothClassicTransport({ deviceName: 'x' });
    (t as any).running = true;
    const frame = encodeMessage(msg);
    await t.send(frame); // sin device → debe encolar

    const device = stubDevice();
    (t as any).activarDevice(device);

    expect(device.writes).toHaveLength(1);
    expect(device.writes[0].endsWith('\n')).toBe(true);
    expect(Array.from(base64ToBytes(device.writes[0].trim()))).toEqual(Array.from(frame));
  });

  it('escribe cada frame como base64 ASCII con delimitador \\n', async () => {
    const t = new BluetoothClassicTransport({ deviceName: 'x' });
    (t as any).running = true;
    const device = stubDevice();
    (t as any).activarDevice(device);

    const frame = encodeMessage(msg);
    await t.send(frame);

    expect(device.writes).toHaveLength(1);
    const escrito = device.writes[0];
    // Debe ser texto base64 puro (ASCII), terminado en salto de linea.
    expect(escrito).toMatch(/^[A-Za-z0-9+/]+={0,2}\n$/);
    expect(Array.from(base64ToBytes(escrito.trim()))).toEqual(Array.from(frame));
  });

  it('decodifica lineas entrantes y reensambla frames repartidos en varias lineas', () => {
    const t = new BluetoothClassicTransport({ deviceName: 'x' });
    const frames: Uint8Array[] = [];
    t.onFrame((f) => frames.push(f));

    (t as any).running = true;
    const device = stubDevice();
    (t as any).activarDevice(device);
    expect(device.listener).not.toBeNull();

    const frame = encodeMessage(msg);
    const c1 = frame.subarray(0, 4);
    const c2 = frame.subarray(4);
    device.listener?.({ data: `${bytesToBase64(c1)}\n${bytesToBase64(c2)}\n` });

    expect(frames).toHaveLength(1);
    expect(frames[0]).toEqual(frame);
  });

  it('descarta lineas vacias sin romper el decoder', () => {
    const t = new BluetoothClassicTransport({ deviceName: 'x' });
    const frames: Uint8Array[] = [];
    t.onFrame((f) => frames.push(f));
    (t as any).running = true;
    const device = stubDevice();
    (t as any).activarDevice(device);

    const frame = encodeMessage(msg);
    device.listener?.({ data: `\n${bytesToBase64(frame)}\n\n` });

    expect(frames).toHaveLength(1);
    expect(frames[0]).toEqual(frame);
  });

  it('tras stop() send() falla con "transporte detenido"', async () => {
    const t = new BluetoothClassicTransport({ deviceName: 'x' });
    const device = stubDevice();
    (t as any).activarDevice(device);
    (t as any).running = true;
    await t.stop();
    await expect(t.send(encodeMessage(msg))).rejects.toThrow(/transporte detenido/);
  });
});
