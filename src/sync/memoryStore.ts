import { and, eq, isNull, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { gastos, productos, reposicion_lineas, reposiciones, sync_meta, venta_lineas, ventas } from '@/db/schema';
import { newId, nowIsoUtc } from '@/repositories/base';
import { yaAplicada } from '@/repositories/syncApplied';
import { cursorKey, getCursor as getPeerCursor, parseCursor, setCursor as setPeerCursor } from './peers';
import type { SyncStore } from './store';
import { getDeviceId } from './peers';

export function createMemoryStore(db: AppDatabase): SyncStore {
  const applied = new Set<string>();
  const conflicts: any[] = [];
  return {
    db,
    hasPendingLocalOp(): boolean {
      return false;
    },
    getProducto(id: string) {
      const row = db.select().from(productos).where(eq(productos.id, id)).get() as any;
      if (!row || row.deleted_at) return null;
      return row;
    },
    updateProductoStock(id: string, delta: number, at: string) {
      db.update(productos)
        .set({ stock: sql`${productos.stock} + ${delta}`, updated_at: at, version: sql`${productos.version} + 1` })
        .where(eq(productos.id, id))
        .run();
    },
    getVenta(id: string) {
      const row = db.select().from(ventas).where(eq(ventas.id, id)).get() as any;
      if (!row || row.deleted_at) return null;
      return row;
    },
    createVentaFromRemote(payload: any, at: string) {
      const id = payload.id;
      db.insert(ventas)
        .values({
          id,
          cliente_id: payload.cliente_id,
          area_venta_id: payload.area_venta_id ?? null,
          tipo: payload.tipo ?? 'credito',
          estado: 'abierta',
          total: payload.total ?? 0,
          saldo: payload.saldo ?? payload.total ?? 0,
          fecha_venta: at,
          notas: null,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          version: 1,
        })
        .onConflictDoUpdate({ target: ventas.id, set: { updated_at: at } })
        .run();
      if (Array.isArray(payload.lineas)) {
        for (const l of payload.lineas) {
          const lid = newId();
          db.insert(venta_lineas)
            .values({
              id: lid,
              venta_id: id,
              producto_id: l.producto_id,
              cantidad: l.cantidad,
              precio_unitario: l.precio_unitario,
              subtotal: l.subtotal,
              created_at: at,
              updated_at: at,
              deleted_at: null,
              version: 1,
            })
            .run();
          db.update(productos)
            .set({ stock: sql`${productos.stock} - ${l.cantidad}`, updated_at: at })
            .where(eq(productos.id, l.producto_id))
            .run();
        }
      }
    },
    deleteVentaFromRemote(id: string, payload: any, at: string) {
      db.update(ventas)
        .set({ estado: 'anulada', saldo: 0, updated_at: at, version: sql`${ventas.version} + 1`, deleted_at: at })
        .where(eq(ventas.id, id))
        .run();
      const lineas = payload?.lineas ?? [];
      for (const l of lineas) {
        if (!l.producto_id || !l.cantidad) continue;
        db.update(productos)
          .set({ stock: sql`${productos.stock} + ${l.cantidad}`, updated_at: at })
          .where(eq(productos.id, l.producto_id))
          .run();
      }
    },
    getGasto(id: string) {
      const row = db.select().from(gastos).where(eq(gastos.id, id)).get() as any;
      if (!row || row.deleted_at) return null;
      return row;
    },
    createGastoFromRemote(payload: any, at: string) {
      const id = payload.id;
      db.insert(gastos)
        .values({
          id,
          tipo: payload.tipo,
          producto_id: payload.producto_id ?? null,
          modo: payload.modo ?? null,
          cantidad_unidades: payload.cantidad_unidades ?? null,
          cantidad_bultos: payload.cantidad_bultos ?? null,
          unidades_por_bulto: payload.unidades_por_bulto ?? null,
          costo_unitario: payload.costo_unitario ?? null,
          unidades: payload.unidades ?? 0,
          monto: payload.monto ?? 0,
          concepto: payload.concepto ?? null,
          notas: payload.notas ?? null,
          fecha_gasto: payload.fecha_gasto ?? at,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          version: 1,
        })
        .onConflictDoUpdate({ target: gastos.id, set: { updated_at: at } })
        .run();
      if (payload.tipo === 'materia_prima' && Array.isArray(payload.lineas)) {
        for (const l of payload.lineas) {
          db.insert(reposicion_lineas)
            .values({
              id: l.id ?? newId(),
              reposicion_id: id,
              producto_id: l.producto_id ?? null,
            } as any)
            .run();
        }
      }
    },
    deleteGastoFromRemote(id: string, payload: any, at: string) {
      db.update(gastos)
        .set({ deleted_at: at, updated_at: at, version: sql`${gastos.version} + 1` })
        .where(eq(gastos.id, id))
        .run();
      if (payload?.tipo === 'producto' && payload.producto_id && payload.unidades) {
        db.update(productos)
          .set({ stock: sql`${productos.stock} - ${payload.unidades}`, updated_at: at })
          .where(eq(productos.id, payload.producto_id))
          .run();
      }
    },
    getReposicion(id: string) {
      const row = db.select().from(reposiciones).where(eq(reposiciones.id, id)).get() as any;
      if (!row || row.deleted_at) return null;
      return row;
    },
    createReposicionFromRemote(payload: any, at: string) {
      const id = payload.id;
      db.insert(reposiciones)
        .values({
          id,
          notas: payload.notas ?? null,
          fecha: payload.fecha ?? at,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          version: 1,
        })
        .onConflictDoUpdate({ target: reposiciones.id, set: { updated_at: at } })
        .run();
      if (Array.isArray(payload.lineas)) {
        for (const l of payload.lineas) {
          db.insert(reposicion_lineas)
            .values({
              id: l.id ?? newId(),
              reposicion_id: id,
              producto_id: l.producto_id,
              cantidad: l.cantidad,
              created_at: at,
              updated_at: at,
              deleted_at: null,
              version: 1,
            })
            .run();
          db.update(productos)
            .set({ stock: sql`${productos.stock} + ${l.cantidad}`, updated_at: at })
            .where(eq(productos.id, l.producto_id))
            .run();
        }
      }
    },
    deleteReposicionFromRemote(id: string, payload: any, at: string) {
      db.update(reposiciones)
        .set({ deleted_at: at, updated_at: at, version: sql`${reposiciones.version} + 1` })
        .where(eq(reposiciones.id, id))
        .run();
      db.update(reposicion_lineas)
        .set({ deleted_at: at, updated_at: at, version: sql`${reposicion_lineas.version} + 1` })
        .where(eq(reposicion_lineas.reposicion_id, id))
        .run();
      const lineas = payload?.lineas ?? [];
      for (const l of lineas) {
        if (!l.producto_id || !l.cantidad) continue;
        db.update(productos)
          .set({ stock: sql`${productos.stock} - ${l.cantidad}`, updated_at: at })
          .where(eq(productos.id, l.producto_id))
          .run();
      }
    },
    upsertGeneric() {},
    markApplied() {},
    isApplied(opId: string) {
      return yaAplicada(opId) || applied.has(opId);
    },
    recordConflict(c: any) {
      conflicts.push(c);
    },
    getAppliedThroughSeq() {
      const row = db.select().from(sync_meta).where(eq(sync_meta.key, 'applied_through')).get() as any;
      return parseCursor(row?.value);
    },
    setCursor(peer: string, seq: number) {
      return setPeerCursor(peer, seq, db);
    },
    getCursor(peer: string) {
      return getPeerCursor(peer, db);
    },
  } as any;
}
