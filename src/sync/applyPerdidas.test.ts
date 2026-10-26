import { describe, expect, it, vi } from 'vitest';

import { perdida_lineas, perdidas, productos } from '@/db/schema';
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

type Registro = { kind: 'insert' | 'update'; table: unknown; values: any };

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

function makeStore() {
  const registros: Registro[] = [];
  const db: any = {
    select: () => ({
      from: () => {
        const query: any = { where: () => query, get: () => undefined, all: () => [], limit: () => [] };
        return query;
      },
    }),
    insert: (table: unknown) => ({
      values: (values: any) => ({
        run: () => registros.push({ kind: 'insert', table, values }),
        onConflictDoUpdate: () => ({ run: () => registros.push({ kind: 'insert', table, values }) }),
      }),
    }),
    update: (table: unknown) => ({
      set: (values: any) => ({
        where: () => ({ run: () => registros.push({ kind: 'update', table, values }) }),
      }),
    }),
  };
  return { store: createDbStore(db), registros };
}

function op(parcial: Partial<OutboxOp> & { payload?: any }): OutboxOp {
  return {
    operationId: 'op-1',
    originDeviceId: 'dev-remoto',
    seq: 1,
    entityType: 'perdida',
    entityId: 'pe1',
    action: 'create',
    payload: { id: 'pe1' },
    createdAt: '2026-01-01T00:00:00.000Z',
    ...parcial,
  } as OutboxOp;
}

describe('perdidas aplicadas desde el sync', () => {
  it('el create remoto inserta cabecera y lineas y descuenta stock', () => {
    const { store, registros } = makeStore();

    applyOp(
      op({
        payload: {
          id: 'pe1',
          motivo: 'danado',
          fecha: '2026-02-01T10:00:00.000Z',
          lineas: [
            { id: 'l1', producto_id: 'p1', cantidad: 2 },
            { id: 'l2', producto_id: 'p2', cantidad: 4 },
          ],
        },
      }),
      store,
    );

    const cabecera = registros.find((r) => r.kind === 'insert' && r.table === perdidas)!.values;
    expect(cabecera).toMatchObject({ id: 'pe1', motivo: 'danado', fecha: '2026-02-01T10:00:00.000Z' });

    const lineas = registros.filter((r) => r.kind === 'insert' && r.table === perdida_lineas);
    expect(lineas.map((l) => l.values.id).sort()).toEqual(['l1', 'l2']);

    const stock = registros
      .filter((r) => r.kind === 'update' && r.table === productos)
      .flatMap((r) => numeros(r.values.stock) ?? []);
    expect(stock.sort((a, b) => a - b)).toEqual([-4, -2]);
  });

  it('el delete remoto marca anulada y repone el stock', () => {
    const { store, registros } = makeStore();

    applyOp(
      op({
        action: 'delete',
        payload: {
          id: 'pe1',
          lineas: [{ producto_id: 'p1', cantidad: 2 }],
        },
      }),
      store,
    );

    const cabecera = registros.find((r) => r.kind === 'update' && r.table === perdidas)!.values;
    expect(cabecera.deleted_at).toBeTruthy();

    const stock = registros
      .filter((r) => r.kind === 'update' && r.table === productos)
      .flatMap((r) => numeros(r.values.stock));
    expect(stock).toEqual([2]);
  });
});
