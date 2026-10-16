import { describe, expect, it } from 'vitest';
import { crearPayloadQr, parsearPayloadQr, QR_SYNC_VERSION } from './syncQr';

describe('syncQr', () => {
  it('crea y parsea un payload válido (ida y vuelta)', () => {
    const texto = crearPayloadQr('192.168.0.6', 8779, '315ae5bc-12a8-47b5-bb34-ee25ccaf03a0');
    const payload = parsearPayloadQr(texto);
    expect(payload).toEqual({
      h: '192.168.0.6',
      p: 8779,
      d: '315ae5bc-12a8-47b5-bb34-ee25ccaf03a0',
      v: QR_SYNC_VERSION,
    });
  });

  it('rechaza texto que no es JSON', () => {
    expect(parsearPayloadQr('no-es-json')).toBeNull();
    expect(parsearPayloadQr('')).toBeNull();
  });

  it('rechaza versión desconocida', () => {
    expect(parsearPayloadQr(JSON.stringify({ h: '192.168.0.6', p: 8779, d: 'x', v: 2 }))).toBeNull();
  });

  it('rechaza IP inválida', () => {
    expect(parsearPayloadQr(JSON.stringify({ h: '192.168.0', p: 8779, d: 'x', v: 1 }))).toBeNull();
    expect(parsearPayloadQr(JSON.stringify({ h: '999.1.1.1', p: 8779, d: 'x', v: 1 }))).toBeNull();
    expect(parsearPayloadQr(JSON.stringify({ h: '', p: 8779, d: 'x', v: 1 }))).toBeNull();
  });

  it('rechaza puerto fuera de rango', () => {
    expect(parsearPayloadQr(JSON.stringify({ h: '192.168.0.6', p: 0, d: 'x', v: 1 }))).toBeNull();
    expect(parsearPayloadQr(JSON.stringify({ h: '192.168.0.6', p: 70000, d: 'x', v: 1 }))).toBeNull();
    expect(parsearPayloadQr(JSON.stringify({ h: '192.168.0.6', p: '8779', d: 'x', v: 1 }))).toBeNull();
  });

  it('rechaza deviceId vacío o faltante', () => {
    expect(parsearPayloadQr(JSON.stringify({ h: '192.168.0.6', p: 8779, d: '', v: 1 }))).toBeNull();
    expect(parsearPayloadQr(JSON.stringify({ h: '192.168.0.6', p: 8779, v: 1 }))).toBeNull();
  });
});
