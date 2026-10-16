import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from './base64';

function texto(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => String.fromCharCode(b))
    .join('');
}

describe('base64ToBytes', () => {
  it('decodifica ASCII sin padding', () => {
    expect(texto(base64ToBytes('aGVsbG8'))).toBe('hello');
  });

  it('decodifica con padding', () => {
    expect(texto(base64ToBytes('aGk='))).toBe('hi');
    expect(texto(base64ToBytes('Zm9vYmFy'))).toBe('foobar');
  });

  it('decodifica bytes binarios arbitrarios', () => {
    const bytes = new Uint8Array([0, 1, 127, 128, 200, 255]);
    const b64 = Buffer.from(bytes).toString('base64');
    expect(Array.from(base64ToBytes(b64))).toEqual(Array.from(bytes));
  });

  it('ignora saltos de linea y espacios', () => {
    expect(texto(base64ToBytes('aGVs\nbG8='))).toBe('hello');
  });

  it('cadena vacia devuelve vacio', () => {
    expect(base64ToBytes('').length).toBe(0);
  });
});

describe('bytesToBase64', () => {
  it('coincide con Buffer para bytes binarios arbitrarios', () => {
    const casos = [
      new Uint8Array([]),
      new Uint8Array([0]),
      new Uint8Array([0, 1]),
      new Uint8Array([0, 1, 127, 128, 200, 255]),
      new Uint8Array(Array.from({ length: 256 }, (_, i) => i)),
    ];
    for (const bytes of casos) {
      expect(bytesToBase64(bytes)).toBe(Buffer.from(bytes).toString('base64'));
    }
  });

  it('ida y vuelta con base64ToBytes', () => {
    const bytes = new Uint8Array([10, 13, 255, 0, 42, 7]);
    expect(Array.from(base64ToBytes(bytesToBase64(bytes)))).toEqual(Array.from(bytes));
  });
});
