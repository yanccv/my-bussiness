import { describe, expect, it } from 'vitest';
import { LanTransport } from '../lan';
import { BluetoothClassicTransport } from '../bluetoothClassic';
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

describe('reassembly de frames partidos', () => {
  it('LanTransport reensambla frame partido en 3 chunks', () => {
    const t = new LanTransport({ host: '0.0.0.0', port: 0 });
    const frames: Uint8Array[] = [];
    t.onFrame((f) => frames.push(f));
    const frame = encodeMessage(msg);
    const c1 = frame.subarray(0, 2);
    const c2 = frame.subarray(2, 6);
    const c3 = frame.subarray(6);
    (t as any).emitFrames(c1);
    (t as any).emitFrames(c2);
    (t as any).emitFrames(c3);
    expect(frames.length).toBe(1);
    expect(frames[0]).toEqual(frame);
  });

  it('BluetoothClassicTransport reensambla frame partido en 2 chunks', () => {
    const t = new BluetoothClassicTransport({ deviceName: 'x' });
    const frames: Uint8Array[] = [];
    t.onFrame((f) => frames.push(f));
    const frame = encodeMessage(msg);
    const c1 = frame.subarray(0, 4);
    const c2 = frame.subarray(4);
    (t as any).emitFrames(c1);
    (t as any).emitFrames(c2);
    expect(frames.length).toBe(1);
    expect(frames[0]).toEqual(frame);
  });
});
