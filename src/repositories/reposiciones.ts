import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { productos, reposicion_lineas, reposiciones } from '@/db/schema';
import type { Reposicion, ReposicionLinea } from '@/db/schema';
import { validarReposicion, type LineaReposicion } from '@/services/reposiciones';
import { newId, nowIsoUtc } from './base';
import { enqueueOutboxSync } from './outbox';

export interface RegistrarReposicionInput {
  lineas: LineaReposicion[];
  notas?: string | null;
}

export interface ReposicionConLineas extends Reposicion {
  lineas: (ReposicionLinea & { productoNombre: string })[];
}

/**
 * Registra una reposición de inventario: suma stock de cada producto fabricado
 * en la MISMA transacción síncrona y encola el outbox dentro de ella.
 */
export async function registrarReposicion(input: RegistrarReposicionInput): Promise<string> {
  const error = validarReposicion(input.lineas);
  if (error) throw new Error(error);

  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();
  const lineas = input.lineas.map((l) => ({ id: newId(), ...l }));

  db.transaction((tx) => {
    tx.insert(reposiciones)
      .values({
        id,
        notas: input.notas ?? null,
        fecha: now,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      })
      .run();

    for (const linea of lineas) {
      tx.insert(reposicion_lineas)
        .values({
          id: linea.id,
          reposicion_id: id,
          producto_id: linea.productoId,
          cantidad: linea.cantidad,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          version: 1,
        })
        .run();

      tx.update(productos)
        .set({ stock: sql`${productos.stock} + ${linea.cantidad}`, updated_at: now })
        .where(eq(productos.id, linea.productoId))
        .run();
    }

    enqueueOutboxSync(
      {
        entity_type: 'reposicion',
        entity_id: id,
        action: 'create',
        payload: {
          id,
          notas: input.notas ?? null,
          fecha: now,
          lineas: lineas.map((l) => ({ id: l.id, producto_id: l.productoId, cantidad: l.cantidad })),
        },
      },
      tx,
    );
  });

  return id;
}

export async function listReposiciones(limite = 200): Promise<ReposicionConLineas[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(reposiciones)
    .where(isNull(reposiciones.deleted_at))
    .orderBy(desc(reposiciones.fecha))
    .limit(limite);

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const lineas = await db
    .select({ linea: reposicion_lineas, nombre: productos.nombre })
    .from(reposicion_lineas)
    .leftJoin(productos, eq(productos.id, reposicion_lineas.producto_id))
    .where(and(inArray(reposicion_lineas.reposicion_id, ids), isNull(reposicion_lineas.deleted_at)));

  const porReposicion = new Map<string, ReposicionConLineas['lineas']>();
  for (const { linea, nombre } of lineas) {
    const lista = porReposicion.get(linea.reposicion_id) ?? [];
    lista.push({ ...linea, productoNombre: nombre ?? 'Producto eliminado' });
    porReposicion.set(linea.reposicion_id, lista);
  }

  return rows.map((r) => ({ ...r, lineas: porReposicion.get(r.id) ?? [] }));
}

/**
 * Anula una reposición (soft delete) y revierte el stock por línea.
 * Idempotente: si ya estaba anulada no vuelve a tocar stock ni outbox.
 */
export async function anularReposicion(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  db.transaction((tx) => {
    const actual = tx
      .select({ id: reposiciones.id })
      .from(reposiciones)
      .where(and(eq(reposiciones.id, id), isNull(reposiciones.deleted_at)))
      .get();

    if (!actual) return;

    tx.update(reposiciones)
      .set({ deleted_at: now, updated_at: now, version: sql`${reposiciones.version} + 1` })
      .where(eq(reposiciones.id, id))
      .run();

    const aRevertir = tx
      .select({ productoId: reposicion_lineas.producto_id, cantidad: reposicion_lineas.cantidad })
      .from(reposicion_lineas)
      .where(and(eq(reposicion_lineas.reposicion_id, id), isNull(reposicion_lineas.deleted_at)))
      .all();

    tx.update(reposicion_lineas)
      .set({ deleted_at: now, updated_at: now, version: sql`${reposicion_lineas.version} + 1` })
      .where(and(eq(reposicion_lineas.reposicion_id, id), isNull(reposicion_lineas.deleted_at)))
      .run();

    for (const linea of aRevertir) {
      if (!linea.productoId || !linea.cantidad) continue;
      tx.update(productos)
        .set({ stock: sql`${productos.stock} - ${linea.cantidad}`, updated_at: now })
        .where(eq(productos.id, linea.productoId))
        .run();
    }

    enqueueOutboxSync(
      {
        entity_type: 'reposicion',
        entity_id: id,
        action: 'delete',
        payload: {
          id,
          lineas: aRevertir.map((l) => ({
            producto_id: l.productoId,
            cantidad: l.cantidad,
          })),
        },
      },
      tx,
    );
  });
}