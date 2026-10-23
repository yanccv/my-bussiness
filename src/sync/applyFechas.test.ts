import { afterEach, describe, expect, it, vi } from 'vitest';

import { gastos, pagos, reposiciones, ventas } from '@/db/schema';
import { applyOp } from './apply';
import { createDbStore } from './memoryStore';
import type { OutboxOp } from './protocol';
import type { SyncStore } from './store';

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


type Inserted = { table: unknown; values: any };

/** Doble mínimo del driver drizzle: solo captura lo que se inserta. */
function fakeDb() {
  const inserts: Inserted[] = [];
  const updates: Inserted[] = [];
  const db = {
    select: () => ({
      from: () => {
        const query: any = { where: () => query, all: () => [], get: () => undefined, limit: () => [] };
        return query;
      },
    }),
    insert: (table: unknown) => ({
      values: (values: any) => ({
        run: () => inserts.push({ table, values }),
        onConflictDoUpdate: () => ({ run: () => inserts.push({ table, values }) }),
      }),
    }),
    update: (table: unknown) => ({
      set: (values: any) => ({
        where: () => ({ run: () => updates.push({ table, values }) }),
      }),
    }),
  };
  return { db, inserts, updates };
}

function makeStore(opts: { applied?: Set<string> } = {}) {
  const { db, inserts, updates } = fakeDb();
  const store: SyncStore = createDbStore(db as any);
  const applied = opts.applied ?? new Set<string>();
  store.isApplied = (id: string) => applied.has(id);
  return { store, inserts, updates };
}

function op(partial: Partial<OutboxOp>): OutboxOp {
  return {
    operationId: 'op-1',
    originDeviceId: 'dev-otro',
    entityType: 'venta',
    entityId: 'x',
    action: 'create',
    payload: {},
    seq: 1,
    ...partial,
  };
}

describe('reparar fechas de ops ya aplicadas', () => {
  it('corrige la fecha de una venta ya aplicada sin re-insertarla ni mover stock', () => {
    const { store, inserts, updates } = makeStore({ applied: new Set(['op-1']) });
    const fechaReal = '2026-01-05T10:30:00.000Z';

    applyOp(
      op({
        entityType: 'venta',
        entityId: 'v1',
        payload: {
          id: 'v1',
          cliente_id: 'c1',
          fecha_venta: fechaReal,
          lineas: [{ producto_id: 'p1', cantidad: 2 }],
        },
      }),
      store,
    );

    expect(inserts).toHaveLength(0);
    const cambio = updates.find((u) => u.table === ventas)!;
    expect(cambio.values).toEqual({ fecha_venta: fechaReal });
  });

  it('corrige la fecha de un pago ya aplicado', () => {
    const { store, updates } = makeStore({ applied: new Set(['op-1']) });
    const fechaReal = '2026-03-09T08:15:00.000Z';

    applyOp(
      op({
        entityType: 'pago',
        entityId: 'p1',
        payload: { id: 'p1', venta_id: 'v1', monto: 50, fecha_pago: fechaReal },
      }),
      store,
    );

    const cambio = updates.find((u) => u.table === pagos)!;
    expect(cambio.values).toEqual({ fecha_pago: fechaReal });
  });

  it('no toca nada si la op aplicada no trae fecha', () => {
    const { store, updates } = makeStore({ applied: new Set(['op-1']) });

    applyOp(op({ entityType: 'venta', entityId: 'v1', payload: { id: 'v1' } }), store);

    expect(updates).toHaveLength(0);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('fechas al aplicar ops remotas', () => {
  it('la venta sincronizada conserva la fecha real de la venta, no la del sync', () => {
    const { store, inserts } = makeStore();
    const fechaReal = '2026-01-05T10:30:00.000Z';

    applyOp(
      op({
        entityType: 'venta',
        entityId: 'v1',
        payload: {
          id: 'v1',
          cliente_id: 'c1',
          tipo: 'contado',
          total: 80,
          saldo: 0,
          estado: 'cerrada',
          fecha_venta: fechaReal,
          lineas: [{ producto_id: 'p1', cantidad: 2, precio_unitario: 40, subtotal: 80 }],
        },
      }),
      store,
    );

    const venta = inserts.find((i) => i.table === ventas)!.values;
    expect(venta.fecha_venta).toBe(fechaReal);
    expect(venta.estado).toBe('cerrada');
  });

  it('si la op vieja no trae fecha de venta, cae a la fecha de aplicación', () => {
    const { store, inserts } = makeStore();

    applyOp(
      op({
        entityType: 'venta',
        entityId: 'v2',
        payload: { id: 'v2', cliente_id: 'c1', tipo: 'credito', total: 50, saldo: 50, lineas: [] },
      }),
      store,
    );

    const venta = inserts.find((i) => i.table === ventas)!.values;
    expect(typeof venta.fecha_venta).toBe('string');
    expect(Number.isNaN(Date.parse(venta.fecha_venta))).toBe(false);
    expect(venta.estado).toBe('abierta');
  });

  it('el pago sincronizado conserva la fecha real del pago', () => {
    const { store, inserts } = makeStore();
    const fechaReal = '2026-03-09T08:15:00.000Z';

    applyOp(
      op({
        entityType: 'pago',
        entityId: 'p1',
        payload: { id: 'p1', venta_id: 'v1', cliente_id: 'c1', monto: 50, fecha_pago: fechaReal },
      }),
      store,
    );

    const pago = inserts.find((i) => i.table === pagos)!.values;
    expect(pago.fecha_pago).toBe(fechaReal);
  });

  it('el gasto sincronizado conserva la fecha real del gasto', () => {
    const { store, inserts } = makeStore();
    const fechaReal = '2026-02-14T19:00:00.000Z';

    store.createGastoFromRemote(
      { id: 'g1', tipo: 'producto', producto_id: 'p1', unidades: 4, monto: 400, fecha_gasto: fechaReal },
      '2026-10-22T12:00:00.000Z',
    );

    const gasto = inserts.find((i) => i.table === gastos)!.values;
    expect(gasto.fecha_gasto).toBe(fechaReal);
  });

  it('la reposición sincronizada conserva la fecha real de la reposición', () => {
    const { store, inserts } = makeStore();
    const fechaReal = '2026-02-14T19:00:00.000Z';

    store.createReposicionFromRemote({ id: 'r1', fecha: fechaReal, lineas: [] }, '2026-10-22T12:00:00.000Z');

    const reposicion = inserts.find((i) => i.table === reposiciones)!.values;
    expect(reposicion.fecha).toBe(fechaReal);
  });
});
