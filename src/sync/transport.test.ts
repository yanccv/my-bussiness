import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MemoryTransport,
  createTransport,
  listTransports,
  registerTransport,
} from './transport';

describe('MemoryTransport', () => {
  let a: MemoryTransport;
  let b: MemoryTransport;

  beforeEach(() => {
    a = new MemoryTransport();
    b = new MemoryTransport();
    MemoryTransport.link(a, b);
  });

  it('entrega un frame al peer enlazado', async () => {
    const received = vi.fn();
    b.onFrame(received);
    await a.start();
    await b.start();

    const frame = new Uint8Array([1, 2, 3]);
    await a.send(frame);
    expect(received).toHaveBeenCalledWith(frame);
  });

  it('avisa conexion cuando ambos extremos estan activos', async () => {
    const states: string[] = [];
    a.onPeer((s) => states.push(s));
    await a.start();
    expect(states).toEqual([]);
    await b.start();
    expect(states).toEqual(['connected']);
  });

  it('rechaza enviar sin peer activo o detenido', async () => {
    await a.start();
    await expect(a.send(new Uint8Array([1]))).rejects.toThrow(/peer/);
    await b.start();
    await a.stop();
    await expect(a.send(new Uint8Array([1]))).rejects.toThrow(/detenido/);
  });
});

describe('registro de transportes', () => {
  it('registra y crea por id', () => {
    const factory = vi.fn(() => new MemoryTransport());
    registerTransport('memory', factory);

    expect(listTransports()).toContain('memory');
    expect(createTransport('memory')).toBeInstanceOf(MemoryTransport);
    expect(factory).toHaveBeenCalledOnce();
  });

  it('falla si el transporte no esta registrado', () => {
    expect(() => createTransport('bluetooth-classic')).toThrow(/no registrado/);
  });
});
