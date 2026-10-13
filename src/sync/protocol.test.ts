import { describe, expect, it } from 'vitest';
import {
  FrameDecoder,
  MAX_FRAME_BYTES,
  PROTOCOL_VERSION,
  encodeMessage,
  isProtocolCompatible,
  type OpsMessage,
  type SyncMessage,
} from './protocol';

const hello: SyncMessage = {
  type: 'HELLO',
  protocolVersion: PROTOCOL_VERSION,
  schemaVersion: 10,
  deviceId: 'dev-a',
  appVersion: '1.0.0',
};

const ops: OpsMessage = {
  type: 'OPS',
  ops: [
    {
      operationId: 'op-1',
      originDeviceId: 'dev-a',
      entityType: 'producto',
      entityId: 'p-1',
      action: 'create',
      payload: { nombre: 'Chupis' },
      seq: 1,
    },
  ],
};

function decodeAll(frames: Uint8Array[], decompress?: (b: Uint8Array) => Uint8Array): SyncMessage[] {
  const decoder = new FrameDecoder(decompress);
  return frames.flatMap((f) => decoder.push(f));
}

describe('encodeMessage / FrameDecoder', () => {
  it('round-trip de un mensaje', () => {
    expect(decodeAll([encodeMessage(hello)])).toEqual([hello]);
  });

  it('reensambla dos mensajes en un solo chunk', () => {
    const chunk = new Uint8Array([...encodeMessage(hello), ...encodeMessage(ops)]);
    expect(decodeAll([chunk])).toEqual([hello, ops]);
  });

  it('reensambla un mensaje partido en chunks arbitrarios', () => {
    const frame = encodeMessage(ops);
    const chunk1 = frame.subarray(0, 3);
    const chunk2 = frame.subarray(3, 10);
    const chunk3 = frame.subarray(10);

    expect(decodeAll([chunk1])).toEqual([]);
    expect(decodeAll([chunk1, chunk2])).toEqual([]);
    expect(decodeAll([chunk1, chunk2, chunk3])).toEqual([ops]);
  });

  it('rechaza un tipo de mensaje desconocido', () => {
    const frame = encodeMessage({ type: 'NO_EXISTE' } as unknown as SyncMessage);
    expect(() => decodeAll([frame])).toThrow(/desconocido/);
  });

  it('usa y valida el flag de compresion', () => {
    const xor = (b: Uint8Array) => Uint8Array.from(b, (x) => x ^ 0xff);
    const frame = encodeMessage(hello, xor);

    expect(decodeAll([frame], xor)).toEqual([hello]);
    expect(() => decodeAll([frame])).toThrow(/comprimido/);
  });

  it('excede el tamano maximo', () => {
    const enorme = { type: 'BYE', reason: 'x'.repeat(MAX_FRAME_BYTES + 1) } as SyncMessage;
    expect(() => encodeMessage(enorme)).toThrow(/demasiado grande/);
  });
});

describe('version del protocolo', () => {
  it('acepta la version actual y rechaza otras', () => {
    expect(isProtocolCompatible(PROTOCOL_VERSION)).toBe(true);
    expect(isProtocolCompatible(PROTOCOL_VERSION + 1)).toBe(false);
  });
});
