import { describe, expect, it } from 'vitest';
import { maxSeq, opsParaEnviar } from './oplog';
import type { OutboxOp } from './protocol';

function op(seq: number, originDeviceId: string, id = `op-${seq}`): OutboxOp {
  return {
    operationId: id,
    originDeviceId,
    entityType: 'producto',
    entityId: `p-${seq}`,
    action: 'create',
    payload: { id: `p-${seq}` },
    seq,
  };
}

describe('opsParaEnviar', () => {
  it('excluye lo ya enviado (<= fromSeq) y lo originado por el propio par', () => {
    const ops = [op(1, 'dev-a'), op(2, 'dev-b'), op(3, 'dev-a'), op(4, 'dev-c')];

    expect(opsParaEnviar(ops, 2, 'dev-a').map((o) => o.seq)).toEqual([4]);
  });

  it('devuelve las ops ordenadas por seq aunque lleguen desordenadas', () => {
    const ops = [op(3, 'dev-c'), op(1, 'dev-a'), op(2, 'dev-b')];

    expect(opsParaEnviar(ops, 0, 'dev-z').map((o) => o.seq)).toEqual([1, 2, 3]);
  });

  it('con fromSeq=0 devuelve todo menos el eco del par', () => {
    const ops = [op(1, 'dev-a'), op(2, 'dev-b')];

    expect(opsParaEnviar(ops, 0, 'dev-b').map((o) => o.seq)).toEqual([1]);
  });

  it('no muta el arreglo de entrada', () => {
    const ops = [op(2, 'dev-a'), op(1, 'dev-a')];
    const copia = [...ops];

    opsParaEnviar(ops, 0, 'dev-z');
    expect(ops).toEqual(copia);
  });
});

describe('maxSeq', () => {
  it('devuelve el mayor seq o 0 si esta vacio', () => {
    expect(maxSeq([])).toBe(0);
    expect(maxSeq([op(1, 'a'), op(5, 'b'), op(3, 'c')])).toBe(5);
  });
});
