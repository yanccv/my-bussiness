import { beforeEach, describe, expect, it, vi } from 'vitest';

import { device_meta, outbox, perdida_lineas, perdidas, productos } from '@/db/schema';
import { anularPerdida, registrarPerdida } from './perdidas';

const state = vi.hoisted(() => ({ db: null as any }));

vi.mock('@/db/client', () => ({ getDb: () => state.db }));

type Registro = { kind: 'insert' | 'update'; table: unknown; values: any };

/** Extrae los valores numericos embebidos en un template SQL de drizzle. */
function numeros(expr: any, out: number[] = []): number[] {
  if (expr == null) return out;
  if (typeof expr === 'number') {
    out.push(expr);
    return out;
  }
  if (typeof expr === 'object' && Object.getPrototypeOf(expr) === Number.prototype) {
    out.push(Number(expr));
    return out;
  }
  if (Array.isArray(expr.queryChunks)) {
    for (const chunk of expr.queryChunks) numeros(chunk, out);
  }
  return out;
}

function makeDb(opts: { perdida?: any; lineas?: any[] } = {}) {
  const registros: Registro[] = [];
  let seq = 0;

  const filas = (table: unknown) => {
    if (table === device_meta) return [{ device_id: 'dev-local' }];
    if (table === perdidas) return opts.perdida ? [opts.perdida] : [];
    if (table === perdida_lineas) return opts.lineas ?? [];
    return [];
  };

  const db: any = {
    select: () => ({
      from: (table: unknown) => {
        const query: any = {
          where: () => query,
          limit: () => Object.assign(filas(table).slice(), { get: () => filas(table)[0] }),
          get: () => filas(table)[0],
          all: () => filas(table),
        };
        return query;
      },
    }),
    transaction: (cb: (tx: any) => void) => cb(db),
    insert: (table: unknown) => ({
      values: (values: any) => ({
        run: () => registros.push({ kind: 'insert', table, values }),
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
          run: () => registros.push({ kind: 'update', table, values }),
        }),
      }),
    }),
  };

  return { db, registros };
}

function outboxPayload(registros: Registro[], action: string) {
  const row = registros.find(
    (r) => r.kind === 'insert' && r.table === outbox && r.values.action === action,
  );
  return JSON.parse(row!.values.payload);
}

beforeEach(() => {
  state.db = null;
});

describe('registrarPerdida', () => {
  it('descuenta stock por cada linea y encola el create con el motivo', async () => {
    const { db, registros } = makeDb();
    state.db = db;

    const id = await registrarPerdida({
      motivo: 'consumo_propietario',
      propietario: '  Ana  ',
      notas: 'se llevo dos',
      lineas: [
        { productoId: 'p1', cantidad: 2 },
        { productoId: 'p2', cantidad: 1 },
      ],
    });

    const cabecera = registros.find((r) => r.kind === 'insert' && r.table === perdidas)!.values;
    expect(cabecera).toMatchObject({
      id,
      motivo: 'consumo_propietario',
      propietario: 'Ana',
      notas: 'se llevo dos',
    });

    const lineas = registros.filter((r) => r.kind === 'insert' && r.table === perdida_lineas);
    expect(lineas.map((l) => l.values.producto_id).sort()).toEqual(['p1', 'p2']);

    const stock = registros.filter((r) => r.kind === 'update' && r.table === productos);
    expect(stock).toHaveLength(2);
    expect(stock.flatMap((s) => numeros(s.values.stock)).sort()).toEqual([1, 2]);

    const payload = outboxPayload(registros, 'create');
    expect(payload).toMatchObject({
      id,
      motivo: 'consumo_propietario',
      propietario: 'Ana',
      fecha: cabecera.fecha,
    });
    expect(payload.lineas).toHaveLength(2);
  });

  it('no guarda propietario si el motivo es dañado', async () => {
    const { db, registros } = makeDb();
    state.db = db;

    await registrarPerdida({
      motivo: 'danado',
      propietario: 'Ana',
      lineas: [{ productoId: 'p1', cantidad: 1 }],
    });

    const cabecera = registros.find((r) => r.kind === 'insert' && r.table === perdidas)!.values;
    expect(cabecera.propietario).toBeNull();
    expect(outboxPayload(registros, 'create').propietario).toBeNull();
  });

  it('no escribe nada si la validacion falla', async () => {
    const { db, registros } = makeDb();
    state.db = db;

    await expect(
      registrarPerdida({ motivo: 'consumo_propietario', propietario: '', lineas: [{ productoId: 'p1', cantidad: 1 }] }),
    ).rejects.toThrow('Indica quién lo consumió');
    expect(registros).toHaveLength(0);
  });
});

describe('anularPerdida', () => {
  it('repone stock, marca la perdida y encola el delete', async () => {
    const { db, registros } = makeDb({
      perdida: { id: 'pe1' },
      lineas: [
        { productoId: 'p1', cantidad: 2 },
        { productoId: 'p2', cantidad: 1 },
      ],
    });
    state.db = db;

    await anularPerdida('pe1');

    const cabecera = registros.find((r) => r.kind === 'update' && r.table === perdidas)!.values;
    expect(cabecera.deleted_at).toBeTruthy();

    const stock = registros.filter((r) => r.kind === 'update' && r.table === productos);
    expect(stock.flatMap((s) => numeros(s.values.stock)).sort()).toEqual([1, 2]);

    const payload = outboxPayload(registros, 'delete');
    expect(payload.lineas).toHaveLength(2);
  });

  it('si ya estaba anulada no toca stock ni outbox', async () => {
    const { db, registros } = makeDb();
    state.db = db;

    await anularPerdida('pe1');

    expect(registros).toHaveLength(0);
  });
});
