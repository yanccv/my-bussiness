import { and, eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { areas_venta, cliente_area_venta, cliente_slot_productos, clientes, gasto_lineas, gastos, outbox, perdida_lineas, perdidas, productos, promocion_items, promociones, reposicion_lineas, reposiciones, sync_meta, venta_lineas, ventas } from '@/db/schema';
import { newId, nowIsoUtc } from '@/repositories/base';
import { estadoDesdeSaldo } from '@/services/ventas';
import { yaAplicada } from '@/repositories/syncApplied';
import { guardarImagenDesdeBase64 } from '@/lib/productoImagen';
import { getCursor as getPeerCursor, parseCursor, setCursor as setPeerCursor } from './peers';
import type { SyncStore } from './store';

/** Columnas editables por cada entidad genérica (payload = { id, ...input }). */
const GENERIC_COLUMNS: Record<string, string[]> = {
  cliente: ['nombre', 'telefono', 'email', 'direccion', 'notas'],
  producto: ['nombre', 'nombre_corto', 'codigo', 'precio', 'imagen_uri', 'fabricado'],
  area_venta: ['nombre'],
  promocion: ['nombre', 'descripcion', 'tipo_descuento', 'valor', 'activa', 'fecha_inicio', 'fecha_fin'],
  cliente_area_venta: ['cliente_id', 'area_venta_id'],
  cliente_slot_productos: [],
};

function pickColumns(payload: any, cols: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const c of cols) {
    if (payload[c] !== undefined && payload[c] !== null) out[c] = payload[c];
  }
  return out;
}

export function createDbStore(db: AppDatabase): SyncStore {
  const applied = new Set<string>();
  const conflicts: any[] = [];
  return {
    db,
    hasPendingLocalOp(entityType: string, entityId: string): boolean {
      const rows = db
        .select({ id: outbox.id })
        .from(outbox)
        .where(
          and(
            eq(outbox.entity_type, entityType),
            eq(outbox.entity_id, entityId),
            sql`${outbox.status} IN ('pending', 'sending', 'failed')`,
          ),
        )
        .all();
      return rows.length > 0;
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
      const tipo = payload.tipo ?? 'credito';
      const saldo = typeof payload.saldo === 'number' ? payload.saldo : tipo === 'credito' ? (payload.total ?? 0) : 0;
      db.insert(ventas)
        .values({
          id,
          cliente_id: payload.cliente_id,
          area_venta_id: payload.area_venta_id ?? null,
          tipo,
          estado: payload.estado ?? estadoDesdeSaldo(tipo, saldo),
          total: payload.total ?? 0,
          saldo,
          fecha_venta: payload.fecha_venta ?? at,
          notas: payload.notas ?? null,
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
        }
      }
    },
    deleteVentaFromRemote(id: string, payload: any, at: string) {
      db.update(ventas)
        .set({ estado: 'anulada', saldo: 0, updated_at: at, version: sql`${ventas.version} + 1`, deleted_at: at })
        .where(eq(ventas.id, id))
        .run();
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
          db.insert(gasto_lineas)
            .values({
              id: l.id ?? newId(),
              gasto_id: id,
              nombre: l.nombre,
              cantidad: l.cantidad ?? 0,
              precio_unitario: l.precio_unitario ?? 0,
              subtotal: l.subtotal ?? 0,
              created_at: at,
              updated_at: at,
              deleted_at: null,
              version: 1,
            })
            .run();
        }
      }
    },
    deleteGastoFromRemote(id: string, payload: any, at: string) {
      db.update(gastos)
        .set({ deleted_at: at, updated_at: at, version: sql`${gastos.version} + 1` })
        .where(eq(gastos.id, id))
        .run();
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
    },
    getPerdida(id: string) {
      const row = db.select().from(perdidas).where(eq(perdidas.id, id)).get() as any;
      if (!row || row.deleted_at) return null;
      return row;
    },
    createPerdidaFromRemote(payload: any, at: string) {
      const id = payload.id;
      db.insert(perdidas)
        .values({
          id,
          motivo: payload.motivo,
          propietario: payload.propietario ?? null,
          notas: payload.notas ?? null,
          fecha: payload.fecha ?? at,
          created_at: at,
          updated_at: at,
          deleted_at: null,
          version: 1,
        })
        .onConflictDoUpdate({ target: perdidas.id, set: { updated_at: at } })
        .run();
      if (Array.isArray(payload.lineas)) {
        for (const l of payload.lineas) {
          db.insert(perdida_lineas)
            .values({
              id: l.id ?? newId(),
              perdida_id: id,
              producto_id: l.producto_id,
              cantidad: l.cantidad,
              created_at: at,
              updated_at: at,
              deleted_at: null,
              version: 1,
            })
            .run();
        }
      }
    },
    deletePerdidaFromRemote(id: string, payload: any, at: string) {
      db.update(perdidas)
        .set({ deleted_at: at, updated_at: at, version: sql`${perdidas.version} + 1` })
        .where(eq(perdidas.id, id))
        .run();
      db.update(perdida_lineas)
        .set({ deleted_at: at, updated_at: at, version: sql`${perdida_lineas.version} + 1` })
        .where(eq(perdida_lineas.perdida_id, id))
        .run();
    },
    upsertGeneric(entityType: string, entityId: string, action: string, payload: any, at: string) {
      const cols = GENERIC_COLUMNS[entityType];
      if (!cols) return;
      const values = pickColumns(payload ?? {}, cols);

      if (entityType === 'cliente') {
        const base = { id: entityId, ...values };
        if (action === 'delete') {
          db.update(clientes)
            .set({ activo: false, deleted_at: at, updated_at: at })
            .where(eq(clientes.id, entityId))
            .run();
          return;
        }
        db.insert(clientes)
          .values({ ...base, activo: true, created_at: at, updated_at: at, deleted_at: null, version: 1 } as any)
          .onConflictDoUpdate({
            target: clientes.id,
            set: { ...values, activo: true, updated_at: at, deleted_at: null, version: sql`${clientes.version} + 1` },
          })
          .run();
        return;
      }

      if (entityType === 'producto') {
        if (action === 'delete') {
          db.update(productos)
            .set({ activo: false, deleted_at: at, updated_at: at })
            .where(eq(productos.id, entityId))
            .run();
          return;
        }
        // `imagen_uri` del payload apunta a la ruta del OTRO dispositivo: nunca
        // sirve aca. Si viene la imagen embebida, se escribe localmente; si no,
        // se conserva la que ya tuviera el producto en este dispositivo.
        const valores = { ...values };
        delete valores.imagen_uri;
        if (typeof payload?.imagen_base64 === 'string' && payload.imagen_base64.length > 0) {
          const local = guardarImagenDesdeBase64(payload.imagen_base64);
          if (local) valores.imagen_uri = local;
        }
        db.insert(productos)
          .values({ ...valores, id: entityId, activo: true, stock: Number(payload?.stock) || 0, created_at: at, updated_at: at, deleted_at: null, version: 1 } as any)
          .onConflictDoUpdate({
            target: productos.id,
            set: { ...valores, activo: true, updated_at: at, deleted_at: null, version: sql`${productos.version} + 1` },
          })
          .run();
        return;
      }

      if (entityType === 'area_venta') {
        if (action === 'delete') {
          db.update(areas_venta)
            .set({ activo: false, deleted_at: at, updated_at: at })
            .where(eq(areas_venta.id, entityId))
            .run();
          return;
        }
        const nombre = payload?.nombre ?? values.nombre;
        db.insert(areas_venta)
          .values({ id: entityId, nombre, activo: true, created_at: at, updated_at: at, deleted_at: null, version: 1 } as any)
          .onConflictDoUpdate({
            target: areas_venta.id,
            set: { ...values, activo: true, updated_at: at, deleted_at: null, version: sql`${areas_venta.version} + 1` },
          })
          .run();
        return;
      }

      if (entityType === 'promocion') {
        if (action === 'delete') {
          db.update(promociones)
            .set({ activa: false, deleted_at: at, updated_at: at })
            .where(eq(promociones.id, entityId))
            .run();
          return;
        }
        db.insert(promociones)
          .values({ ...values, id: entityId, precio_calculado: null, activa: payload?.activa ?? true, fecha_inicio: payload?.fecha_inicio ?? at, fecha_fin: payload?.fecha_fin ?? at, created_at: at, updated_at: at, deleted_at: null, version: 1 } as any)
          .onConflictDoUpdate({
            target: promociones.id,
            set: { ...values, activa: payload?.activa ?? true, updated_at: at, deleted_at: null, version: sql`${promociones.version} + 1` },
          })
          .run();
        // Los items viajan embebidos en el payload (`items: [{productoId, cantidad}]`).
        // Solo se reescriben si vienen: un update parcial (p.ej. activar/desactivar)
        // no trae `items` y no debe borrarlos.
        if (Array.isArray(payload?.items)) {
          db.delete(promocion_items).where(eq(promocion_items.promocion_id, entityId)).run();
          payload.items.forEach((item: any, index: number) => {
            if (!item?.productoId || !item?.cantidad) return;
            db.insert(promocion_items)
              .values({
                id: newId(),
                promocion_id: entityId,
                producto_id: item.productoId,
                cantidad: item.cantidad,
                orden: index,
                created_at: at,
                updated_at: at,
                deleted_at: null,
              })
              .run();
          });
        }
        return;
      }

      if (entityType === 'cliente_area_venta') {
        if (action === 'delete') {
          const { cliente_id, area_venta_id } = payload ?? {};
          if (cliente_id && area_venta_id) {
            db.update(cliente_area_venta)
              .set({ deleted_at: at, updated_at: at })
              .where(and(eq(cliente_area_venta.cliente_id, cliente_id), eq(cliente_area_venta.area_venta_id, area_venta_id)))
              .run();
          } else {
            db.update(cliente_area_venta)
              .set({ deleted_at: at, updated_at: at })
              .where(eq(cliente_area_venta.id, entityId))
              .run();
          }
          return;
        }
        const cliId = payload?.cliente_id;
        const areaId = payload?.area_venta_id;
        if (!cliId || !areaId) return;
        const existing = db
          .select()
          .from(cliente_area_venta)
          .where(and(eq(cliente_area_venta.cliente_id, cliId), eq(cliente_area_venta.area_venta_id, areaId)))
          .get() as any;
        const rowId = existing?.id ?? entityId ?? newId();
        db.insert(cliente_area_venta)
          .values({ id: rowId, cliente_id: cliId, area_venta_id: areaId, asignado_at: at, created_at: at, updated_at: at, deleted_at: null } as any)
          .onConflictDoUpdate({ target: cliente_area_venta.id, set: { deleted_at: null, updated_at: at } })
          .run();
        return;
      }

      if (entityType === 'cliente_slot_productos') {
        if (action === 'delete') return;
        const cliId = payload?.cliente_id;
        const slots: unknown[] = payload?.producto_ids ?? [];
        if (!cliId) return;
        db.delete(cliente_slot_productos)
          .where(eq(cliente_slot_productos.cliente_id, cliId))
          .run();
        slots.forEach((pid, indice) => {
          if (!pid) return;
          db.insert(cliente_slot_productos)
            .values({
              id: newId(),
              cliente_id: cliId,
              slot: indice,
              producto_id: pid as string,
              created_at: at,
              updated_at: at,
              deleted_at: null,
            })
            .run();
        });
        return;
      }
    },
    markApplied(op?: any) {
      if (op?.operation_id) applied.add(op.operation_id);
    },
    markSent(operationIds: string[]) {
      if (operationIds.length === 0) return;
      const now = nowIsoUtc();
      for (const id of operationIds) {
        db.update(outbox)
          .set({ status: 'sent', last_attempt_at: now, error: null })
          .where(eq(outbox.operation_id, id))
          .run();
      }
    },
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

/** Alias descriptivo: el store toca la DB real, no es memoria. */
export function createMemoryStore(db: AppDatabase): SyncStore {
  return createDbStore(db);
}