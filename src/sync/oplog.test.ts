import { describe, expect, it } from 'vitest';
import { maxSeq, opsParaEnviar, ordenarParaAplicar } from './oplog';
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

function conTipo(seq: number, entityType: OutboxOp['entityType']): OutboxOp {
  return { ...op(seq, 'dev-a', `op-${entityType}-${seq}`), entityType };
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

describe('ordenarParaAplicar', () => {
  it('aplica los pagos al final (su venta debe existir antes por la FK)', () => {
    const ops = [conTipo(4, 'pago'), conTipo(5, 'venta'), conTipo(1, 'cliente')];

    expect(ordenarParaAplicar(ops).map((o) => o.entityType)).toEqual(['cliente', 'venta', 'pago']);
  });

  it('aplica antes las entidades de las que dependen las demás (FK)', () => {
    // La venta (seq 2) referencia un producto (seq 3): si se respeta el orden
    // por seq la FK de la línea de venta falla al aplicar.
    const ops = [conTipo(3, 'producto'), conTipo(1, 'cliente'), conTipo(2, 'venta')];

    expect(ordenarParaAplicar(ops).map((o) => o.entityType)).toEqual(['cliente', 'producto', 'venta']);
  });

  it('ordena la cadena completa de dependencias', () => {
    const ops = [
      conTipo(1, 'pago'),
      conTipo(2, 'venta_linea'),
      conTipo(3, 'venta'),
      conTipo(4, 'cliente_slot_productos'),
      conTipo(5, 'cliente_area_venta'),
      conTipo(6, 'area_venta'),
      conTipo(7, 'producto'),
      conTipo(8, 'cliente'),
    ];

    expect(ordenarParaAplicar(ops).map((o) => o.entityType)).toEqual([
      'cliente',
      'producto',
      'area_venta',
      'cliente_area_venta',
      'cliente_slot_productos',
      'venta',
      'venta_linea',
      'pago',
    ]);
  });

  it('mantiene el orden por seq entre ops del mismo tipo', () => {
    const ops = [conTipo(5, 'cliente'), conTipo(1, 'cliente'), conTipo(3, 'cliente')];

    expect(ordenarParaAplicar(ops).map((o) => o.seq)).toEqual([1, 3, 5]);
  });

  it('no muta el arreglo de entrada', () => {
    const ops = [conTipo(1, 'pago'), conTipo(2, 'venta')];
    const copia = [...ops];

    ordenarParaAplicar(ops);
    expect(ops).toEqual(copia);
  });
});
