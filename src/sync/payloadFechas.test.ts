import { describe, expect, it } from 'vitest';

import { gastos, pagos, reposiciones, ventas } from '@/db/schema';
import { conFechaDeNegocio, conFechasDeNegocio, fechasDeLaBase, type FuenteFechas } from './payloadFechas';
import type { OutboxOp } from './protocol';

function op(partial: Partial<OutboxOp> = {}): OutboxOp {
  return {
    operationId: 'op-1',
    originDeviceId: 'dev-otro',
    entityType: 'venta',
    entityId: 'v1',
    action: 'create',
    payload: { id: 'v1' },
    seq: 1,
    ...partial,
  };
}

function fuente(parcial: Partial<FuenteFechas> = {}): FuenteFechas {
  return {
    venta: () => null,
    pago: () => null,
    gasto: () => null,
    reposicion: () => null,
    ...parcial,
  };
}

describe('hidratar la fecha de negocio antes de enviar', () => {
  it('completa fecha_venta en una op vieja que no la traia', () => {
    const fecha = '2026-01-05T10:30:00.000Z';
    const salida = conFechaDeNegocio(op({ entityType: 'venta' }), fuente({ venta: () => fecha }));

    expect((salida.payload as any).fecha_venta).toBe(fecha);
  });

  it('pisa la fecha del payload con la de la fila local (la fila es la verdad)', () => {
    const fecha = '2026-01-05T10:30:00.000Z';
    const salida = conFechaDeNegocio(
      op({ payload: { id: 'v1', fecha_venta: '2026-10-22T12:00:00.000Z' } }),
      fuente({ venta: () => fecha }),
    );

    expect((salida.payload as any).fecha_venta).toBe(fecha);
  });

  it('cubre pago, gasto y reposicion con su propio campo', () => {
    const fecha = '2026-02-14T19:00:00.000Z';

    expect(
      (conFechaDeNegocio(op({ entityType: 'pago', entityId: 'p1' }), fuente({ pago: () => fecha })).payload as any)
        .fecha_pago,
    ).toBe(fecha);
    expect(
      (conFechaDeNegocio(op({ entityType: 'gasto', entityId: 'g1' }), fuente({ gasto: () => fecha })).payload as any)
        .fecha_gasto,
    ).toBe(fecha);
    expect(
      (conFechaDeNegocio(op({ entityType: 'reposicion', entityId: 'r1' }), fuente({ reposicion: () => fecha }))
        .payload as any).fecha,
    ).toBe(fecha);
  });

  it('no toca borrados, otras entidades ni ops sin fila local', () => {
    const borrado = op({ action: 'delete' });
    expect(conFechaDeNegocio(borrado, fuente({ venta: () => '2026-01-05T00:00:00.000Z' }))).toBe(borrado);

    const cliente = op({ entityType: 'cliente' });
    expect(conFechaDeNegocio(cliente, fuente())).toBe(cliente);

    const sinFila = op();
    expect(conFechaDeNegocio(sinFila, fuente())).toBe(sinFila);
  });

  it('no muta la op original', () => {
    const original = op();
    const salida = conFechaDeNegocio(original, fuente({ venta: () => '2026-01-05T00:00:00.000Z' }));

    expect(original.payload).toEqual({ id: 'v1' });
    expect(salida).not.toBe(original);
  });

  it('mapea la lista completa', () => {
    const salida = conFechasDeNegocio(
      [op({ operationId: 'a' }), op({ operationId: 'b', entityType: 'gasto', entityId: 'g1' })],
      fuente({ venta: () => '2026-01-05T00:00:00.000Z', gasto: () => '2026-02-14T00:00:00.000Z' }),
    );

    expect(salida.map((o) => (o.payload as any).fecha_venta ?? (o.payload as any).fecha_gasto)).toEqual([
      '2026-01-05T00:00:00.000Z',
      '2026-02-14T00:00:00.000Z',
    ]);
  });
});

describe('fechasDeLaBase', () => {
  function dbCon(filas: Map<unknown, string>) {
    return {
      select: () => ({
        from: (tabla: unknown) => {
          const query: any = {
            where: () => query,
            get: () => {
              const fecha = filas.get(tabla);
              return fecha === undefined ? undefined : { f: fecha };
            },
          };
          return query;
        },
      }),
    };
  }

  it('lee la fecha de cada tabla por id', () => {
    const fuente = fechasDeLaBase(
      dbCon(
        new Map<unknown, string>([
          [ventas, '2026-01-05T10:30:00.000Z'],
          [pagos, '2026-03-09T08:15:00.000Z'],
          [gastos, '2026-02-14T19:00:00.000Z'],
          [reposiciones, '2026-02-15T19:00:00.000Z'],
        ]),
      ) as any,
    );

    expect(fuente.venta('v1')).toBe('2026-01-05T10:30:00.000Z');
    expect(fuente.pago('p1')).toBe('2026-03-09T08:15:00.000Z');
    expect(fuente.gasto('g1')).toBe('2026-02-14T19:00:00.000Z');
    expect(fuente.reposicion('r1')).toBe('2026-02-15T19:00:00.000Z');
  });

  it('devuelve null cuando la fila no existe', () => {
    const fuente = fechasDeLaBase(dbCon(new Map()) as any);

    expect(fuente.venta('nada')).toBeNull();
    expect(fuente.pago('nada')).toBeNull();
    expect(fuente.gasto('nada')).toBeNull();
    expect(fuente.reposicion('nada')).toBeNull();
  });
});
