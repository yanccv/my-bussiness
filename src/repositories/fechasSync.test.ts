import { cliente_area_venta, device_meta, outbox, pagos, ventas } from '@/db/schema';
import type { LineaResumen } from '@/services/ventas';
import { registrarPago } from './pagos';
import { crearVenta } from './ventas';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  db: null as any,
}));

vi.mock('@/db/client', () => ({ getDb: () => state.db }));


function linea(productoId: string, cantidad: number, precioUnitario: number): LineaResumen {
  const subtotal = cantidad * precioUnitario;
  return {
    productoId,
    productoNombre: productoId,
    cantidad,
    precioUnitario,
    subtotal,
    precioNormal: precioUnitario,
    totalNormal: subtotal,
    unidadesPromocion: 0,
    unidadesLista: cantidad,
    totalPromocion: 0,
    totalLista: subtotal,
    promociones: [],
  };
}

type Inserted = { kind: 'insert' | 'update'; table: unknown; values: any };

/**
 * Doble mínimo del driver drizzle expo-sqlite: cadenas sincrónicas
 * (`.run()`, `.get()`, `.all()`, `.returning()`) y `transaction` síncrona.
 */
function makeDb(opts: { venta?: any; abonos?: any[] } = {}) {
  const records: Inserted[] = [];
  let seq = 0;

  const db: any = {
    select: () => ({
      from: (table: unknown) => {
        const rows = () => {
          if (table === device_meta) return [{ device_id: 'dev-local' }];
          if (table === cliente_area_venta) return [] as any[];
          if (table === pagos) return (opts.abonos ?? []) as any[];
          if (table === ventas) return (opts.venta ? [opts.venta] : []) as any[];
          return [] as any[];
        };
        const query: any = {
          where: () => query,
          limit: () => Object.assign(rows().slice(), { get: () => rows()[0] }),
          get: () => rows()[0],
          all: () => rows(),
        };
        return query;
      },
    }),
    transaction: (cb: (tx: any) => void) => cb(db),
    insert: (table: unknown) => ({
      values: (values: any) => ({
        run: () => records.push({ kind: 'insert', table, values }),
      }),
    }),
    update: (table: unknown) => ({
      set: (values: any) => ({
        where: () => ({
          returning: () => ({
            all: () => {
              seq += 1;
              return [{ seq }];
            },
          }),
          run: () => records.push({ kind: 'update', table, values }),
        }),
      }),
    }),
  };

  return { db, records };
}

function outboxPayload(records: Inserted[], entityType: string) {
  const row = records.find(
    (r) => r.kind === 'insert' && r.table === outbox && r.values.entity_type === entityType,
  );
  return JSON.parse(row!.values.payload);
}

beforeEach(() => {
  state.db = null;
});

describe('payloads de sync con fecha real', () => {
  it('la venta encolada lleva su fecha_venta, estado y notas', async () => {
    const { db, records } = makeDb();
    state.db = db;

    await crearVenta({
      clienteId: 'c1',
      tipo: 'contado',
      lineas: [linea('p1', 2, 40)],
      notas: 'entregar el viernes',
    });

    const ventaRow = records.find((r) => r.kind === 'insert' && r.table === ventas)!.values;
    const payload = outboxPayload(records, 'venta');
    expect(payload.fecha_venta).toBe(ventaRow.fecha_venta);
    expect(payload.estado).toBe('cerrada');
    expect(payload.notas).toBe('entregar el viernes');
  });

  it('el abono inicial encolado lleva su fecha_pago', async () => {
    const { db, records } = makeDb();
    state.db = db;

    await crearVenta({
      clienteId: 'c1',
      tipo: 'credito',
      lineas: [linea('p1', 2, 40)],
      abono: 30,
    });

    const pagoRow = records.find((r) => r.kind === 'insert' && r.table === pagos)!.values;
    const payload = outboxPayload(records, 'pago');
    expect(payload.fecha_pago).toBe(pagoRow.fecha_pago);
  });

  it('el pago encolado lleva su fecha_pago', async () => {
    const { db, records } = makeDb({ venta: { id: 'v1', total: 100 }, abonos: [] });
    state.db = db;

    await registrarPago({ ventaId: 'v1', clienteId: 'c1', monto: 40 });

    const pagoRow = records.find((r) => r.kind === 'insert' && r.table === pagos)!.values;
    const payload = outboxPayload(records, 'pago');
    expect(payload.fecha_pago).toBe(pagoRow.fecha_pago);
  });

  it('pagar el saldo exacto deja la venta cerrada y en cero', async () => {
    const { db, records } = makeDb({
      venta: { id: 'v1', total: 100 },
      abonos: [{ monto: 40 }],
    });
    state.db = db;

    await registrarPago({ ventaId: 'v1', clienteId: 'c1', monto: 60 });

    const ventaActualizada = records.find((r) => r.kind === 'update' && r.table === ventas)!.values;
    expect(ventaActualizada.estado).toBe('cerrada');
    expect(ventaActualizada.saldo).toBe(0);
  });
});


describe('conversion de credito a contado el mismo dia', () => {
  it('convierte y encola la venta al pagar el total el mismo dia', async () => {
    const { db, records } = makeDb({
      venta: { id: 'v1', total: 100, tipo: 'credito', fecha_venta: new Date().toISOString() },
      abonos: [],
    });
    state.db = db;

    await registrarPago({ ventaId: 'v1', clienteId: 'c1', monto: 100 });

    const update = records.find((r) => r.kind === 'update' && r.table === ventas)!.values;
    expect(update.tipo).toBe('contado');
    expect(update.estado).toBe('cerrada');
    expect(outboxPayload(records, 'venta').tipo).toBe('contado');
  });

  it('no convierte si la venta es de otro dia', async () => {
    const { db, records } = makeDb({
      venta: { id: 'v1', total: 100, tipo: 'credito', fecha_venta: '2020-01-01T12:00:00.000Z' },
      abonos: [],
    });
    state.db = db;

    await registrarPago({ ventaId: 'v1', clienteId: 'c1', monto: 100 });

    const update = records.find((r) => r.kind === 'update' && r.table === ventas)!.values;
    expect(update.tipo).toBeUndefined();
    expect(records.some((r) => r.kind === 'insert' && r.table === outbox && r.values.entity_type === 'venta')).toBe(false);
  });
});


describe('abono inicial completo', () => {
  it('una venta de credito abonada por completo se crea como contado', async () => {
    const { db, records } = makeDb();
    state.db = db;

    await crearVenta({
      clienteId: 'c1',
      tipo: 'credito',
      lineas: [linea('p1', 1, 100)],
      abono: 100,
    });

    const ventaRow = records.find((r) => r.kind === 'insert' && r.table === ventas)!.values;
    expect(ventaRow.tipo).toBe('contado');
    expect(ventaRow.estado).toBe('cerrada');
    expect(ventaRow.saldo).toBe(0);
    expect(outboxPayload(records, 'venta').tipo).toBe('contado');
  });
});
