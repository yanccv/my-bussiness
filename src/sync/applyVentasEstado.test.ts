import { describe, expect, it, vi } from 'vitest';

import { pagos, ventas } from '@/db/schema';
import { applyOp } from './apply';
import { createDbStore } from './memoryStore';
import type { OutboxOp } from './protocol';

vi.mock('./peers', () => ({
  getCursor: () => 0,
  setCursor: () => 0,
  parseCursor: () => 0,
  advanceCursor: (a: number) => a,
  cursorKey: (s: string) => s,
  PEER_CURSOR_PREFIX: 'peer:',
  getDeviceId: () => 'dev-local',
  ensureDevice: () => {},
}));
vi.mock('@/repositories/syncApplied', () => ({
  yaAplicada: () => false,
  marcarAplicada: () => {},
}));
vi.mock('@/lib/productoImagen', () => ({ guardarImagenDesdeBase64: () => null }));

/**
 * Doble en memoria del driver drizzle: hay una sola venta por prueba, asi que
 * los `where` se ignoran y las consultas devuelven las filas de su tabla.
 */
function makeStore(opts: { venta?: any; pagos?: any[]; applied?: string[] } = {}) {
  const rowsVentas: any[] = opts.venta ? [{ ...opts.venta }] : [];
  const rowsPagos: any[] = [...(opts.pagos ?? [])];
  const updates: { table: unknown; values: any }[] = [];

  const insertRow = (table: unknown, values: any) => {
    if (table === ventas) {
      const i = rowsVentas.findIndex((v) => v.id === values.id);
      if (i >= 0) Object.assign(rowsVentas[i], values);
      else rowsVentas.push({ ...values });
      return;
    }
    if (table === pagos) {
      const i = rowsPagos.findIndex((p) => p.id === values.id);
      if (i >= 0) Object.assign(rowsPagos[i], values);
      else rowsPagos.push({ ...values });
    }
  };

  const db: any = {
    select: () => ({
      from: (table: unknown) => {
        const rows = () => (table === ventas ? rowsVentas : table === pagos ? rowsPagos : []);
        const query: any = {
          where: () => query,
          limit: () => Object.assign(rows().slice(), { get: () => rows()[0] }),
          get: () => rows()[0],
          all: () => rows(),
        };
        return query;
      },
    }),
    insert: (table: unknown) => ({
      values: (values: any) => ({
        run: () => insertRow(table, values),
        onConflictDoUpdate: () => ({ run: () => insertRow(table, values) }),
      }),
    }),
    update: (table: unknown) => ({
      set: (values: any) => ({
        where: () => ({
          run: () => {
            updates.push({ table, values });
            if (table === ventas && rowsVentas[0]) Object.assign(rowsVentas[0], values);
            if (table === pagos && rowsPagos[0]) Object.assign(rowsPagos[0], values);
          },
        }),
      }),
    }),
  };

  const store = createDbStore(db);
  const aplicadas = new Set(opts.applied ?? []);
  store.isApplied = (id: string) => aplicadas.has(id);

  return { store, db, rowsVentas, rowsPagos, updates };
}

function op(parcial: Partial<OutboxOp> & { payload?: any } = {}): OutboxOp {
  return {
    operationId: 'op-1',
    originDeviceId: 'dev-remoto',
    seq: 1,
    entityType: 'venta',
    entityId: 'v1',
    action: 'create',
    payload: { id: 'v1' },
    createdAt: '2026-01-01T00:00:00.000Z',
    ...parcial,
  } as OutboxOp;
}

describe('ventas de contado aplicadas desde el sync', () => {
  it('una op vieja sin estado (contado) no queda abierta', () => {
    const { store, rowsVentas } = makeStore();

    store.createVentaFromRemote(
      { id: 'v1', cliente_id: 'c1', tipo: 'contado', total: 100, saldo: 0, lineas: [] },
      '2026-01-02T00:00:00.000Z',
    );

    expect(rowsVentas[0].estado).toBe('cerrada');
    expect(rowsVentas[0].saldo).toBe(0);
  });

  it('una op vieja sin estado (credito con deuda) queda abierta', () => {
    const { store, rowsVentas } = makeStore();

    store.createVentaFromRemote(
      { id: 'v1', cliente_id: 'c1', tipo: 'credito', total: 100, saldo: 100, lineas: [] },
      '2026-01-02T00:00:00.000Z',
    );

    expect(rowsVentas[0].estado).toBe('abierta');
    expect(rowsVentas[0].saldo).toBe(100);
  });

  it('una op vieja sin estado (credito cubierta por el abono) queda cerrada', () => {
    const { store, rowsVentas } = makeStore();

    store.createVentaFromRemote(
      { id: 'v1', cliente_id: 'c1', tipo: 'credito', total: 100, saldo: 0, lineas: [] },
      '2026-01-02T00:00:00.000Z',
    );

    expect(rowsVentas[0].estado).toBe('cerrada');
  });
});

describe('pagos aplicados desde el sync', () => {
  it('un pago total cierra la venta en el receptor', () => {
    const { store, rowsVentas } = makeStore({
      venta: { id: 'v1', tipo: 'credito', total: 100, saldo: 100, estado: 'abierta' },
    });

    applyOp(
      op({
        entityType: 'pago',
        entityId: 'p1',
        payload: { id: 'p1', venta_id: 'v1', cliente_id: 'c1', monto: 100 },
      }),
      store,
    );

    expect(rowsVentas[0].saldo).toBe(0);
    expect(rowsVentas[0].estado).toBe('cerrada');
  });

  it('un abono parcial deja la venta abierta con el saldo restante', () => {
    const { store, rowsVentas } = makeStore({
      venta: { id: 'v1', tipo: 'credito', total: 100, saldo: 100, estado: 'abierta' },
    });

    applyOp(
      op({
        entityType: 'pago',
        entityId: 'p1',
        payload: { id: 'p1', venta_id: 'v1', cliente_id: 'c1', monto: 40 },
      }),
      store,
    );

    expect(rowsVentas[0].saldo).toBe(60);
    expect(rowsVentas[0].estado).toBe('abierta');
  });
});

describe('reparar ops de venta/pago ya aplicadas', () => {
  it('una venta de contado que quedo abierta se cierra sin re-aplicar lineas', () => {
    const { store, rowsVentas, updates } = makeStore({
      venta: { id: 'v1', tipo: 'contado', total: 100, saldo: 0, estado: 'abierta' },
      applied: ['op-1'],
    });

    applyOp(
      op({
        payload: { id: 'v1', tipo: 'contado', total: 100, saldo: 0, fecha_venta: '2026-01-05T10:00:00.000Z' },
      }),
      store,
    );

    expect(rowsVentas[0].estado).toBe('cerrada');
    expect(rowsVentas[0].saldo).toBe(0);
    expect(rowsVentas[0].fecha_venta).toBe('2026-01-05T10:00:00.000Z');
    // Solo se corrige la venta (fecha y ciclo de cobro): nada de lineas ni stock.
    expect(updates.every((u) => u.table === ventas)).toBe(true);
  });

  it('una venta a credito ya pagada localmente se cierra al reparar', () => {
    const { store, rowsVentas } = makeStore({
      venta: { id: 'v1', tipo: 'credito', total: 100, saldo: 100, estado: 'abierta' },
      pagos: [{ id: 'p1', venta_id: 'v1', monto: 100, deleted_at: null }],
      applied: ['op-1'],
    });

    applyOp(op({ payload: { id: 'v1', tipo: 'credito', total: 100, saldo: 100 } }), store);

    expect(rowsVentas[0].estado).toBe('cerrada');
    expect(rowsVentas[0].saldo).toBe(0);
  });

  it('no revive una venta anulada', () => {
    const { store, rowsVentas } = makeStore({
      venta: { id: 'v1', tipo: 'contado', total: 100, saldo: 0, estado: 'anulada' },
      applied: ['op-1'],
    });

    applyOp(op({ payload: { id: 'v1', tipo: 'contado', total: 100, saldo: 0 } }), store);

    expect(rowsVentas[0].estado).toBe('anulada');
  });

  it('un pago ya aplicado recalcula la venta al reparar', () => {
    const { store, rowsVentas } = makeStore({
      venta: { id: 'v1', tipo: 'credito', total: 100, saldo: 100, estado: 'abierta' },
      pagos: [{ id: 'p1', venta_id: 'v1', monto: 100, deleted_at: null }],
      applied: ['op-1'],
    });

    applyOp(
      op({
        entityType: 'pago',
        entityId: 'p1',
        payload: { id: 'p1', venta_id: 'v1', monto: 100 },
      }),
      store,
    );

    expect(rowsVentas[0].estado).toBe('cerrada');
    expect(rowsVentas[0].saldo).toBe(0);
  });
});


describe('actualizacion de tipo de venta desde el sync', () => {
  it('una op update convierte credito en contado y cierra la venta', () => {
    const { store, rowsVentas } = makeStore({
      venta: { id: 'v1', tipo: 'credito', total: 100, saldo: 100, estado: 'abierta' },
    });

    applyOp(op({ action: 'update', payload: { tipo: 'contado' } }), store);

    expect(rowsVentas[0].tipo).toBe('contado');
    expect(rowsVentas[0].estado).toBe('cerrada');
    expect(rowsVentas[0].saldo).toBe(0);
  });
});
