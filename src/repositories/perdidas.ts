import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { perdida_lineas, perdidas, productos } from '@/db/schema';
import type { Perdida, PerdidaLinea } from '@/db/schema';
import { validarPerdida, type LineaPerdida, type MotivoPerdida } from '@/services/perdidas';
import { newId, nowIsoUtc } from './base';
import { enqueueOutboxSync } from './outbox';

export interface RegistrarPerdidaInput {
  motivo: MotivoPerdida;
  propietario?: string | null;
  notas?: string | null;
  lineas: LineaPerdida[];
}

export interface PerdidaConLineas extends Perdida {
  lineas: (PerdidaLinea & { productoNombre: string })[];
}

/**
 * Registra una pérdida de inventario: descuenta stock de cada producto en la
 * MISMA transacción síncrona y encola el outbox dentro de ella.
 */
export async function registrarPerdida(input: RegistrarPerdidaInput): Promise<string> {
  const error = validarPerdida(input.lineas, input.motivo, input.propietario);
  if (error) throw new Error(error);

  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();
  const propietario =
    input.motivo === 'consumo_propietario' ? (input.propietario?.trim() || null) : null;
  const lineas = input.lineas.map((l) => ({ id: newId(), ...l }));

  db.transaction((tx) => {
    tx.insert(perdidas)
      .values({
        id,
        motivo: input.motivo,
        propietario,
        notas: input.notas ?? null,
        fecha: now,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      })
      .run();

    for (const linea of lineas) {
      tx.insert(perdida_lineas)
        .values({
          id: linea.id,
          perdida_id: id,
          producto_id: linea.productoId,
          cantidad: linea.cantidad,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          version: 1,
        })
        .run();

      tx.update(productos)
        .set({ stock: sql`${productos.stock} - ${linea.cantidad}`, updated_at: now })
        .where(eq(productos.id, linea.productoId))
        .run();
    }

    enqueueOutboxSync(
      {
        entity_type: 'perdida',
        entity_id: id,
        action: 'create',
        payload: {
          id,
          motivo: input.motivo,
          propietario,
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

export async function listPerdidas(limite = 200): Promise<PerdidaConLineas[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(perdidas)
    .where(isNull(perdidas.deleted_at))
    .orderBy(desc(perdidas.fecha))
    .limit(limite);

  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const lineas = await db
    .select({ linea: perdida_lineas, nombre: productos.nombre })
    .from(perdida_lineas)
    .leftJoin(productos, eq(productos.id, perdida_lineas.producto_id))
    .where(and(inArray(perdida_lineas.perdida_id, ids), isNull(perdida_lineas.deleted_at)));

  const porPerdida = new Map<string, PerdidaConLineas['lineas']>();
  for (const { linea, nombre } of lineas) {
    const lista = porPerdida.get(linea.perdida_id) ?? [];
    lista.push({ ...linea, productoNombre: nombre ?? 'Producto eliminado' });
    porPerdida.set(linea.perdida_id, lista);
  }

  return rows.map((r) => ({ ...r, lineas: porPerdida.get(r.id) ?? [] }));
}

/**
 * Anula una pérdida (soft delete) y devuelve el stock de cada línea.
 * Idempotente: si ya estaba anulada no vuelve a tocar stock ni outbox.
 */
export async function anularPerdida(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  db.transaction((tx) => {
    const actual = tx
      .select({ id: perdidas.id })
      .from(perdidas)
      .where(and(eq(perdidas.id, id), isNull(perdidas.deleted_at)))
      .get();

    if (!actual) return;

    tx.update(perdidas)
      .set({ deleted_at: now, updated_at: now, version: sql`${perdidas.version} + 1` })
      .where(eq(perdidas.id, id))
      .run();

    const aReponer = tx
      .select({ productoId: perdida_lineas.producto_id, cantidad: perdida_lineas.cantidad })
      .from(perdida_lineas)
      .where(and(eq(perdida_lineas.perdida_id, id), isNull(perdida_lineas.deleted_at)))
      .all();

    tx.update(perdida_lineas)
      .set({ deleted_at: now, updated_at: now, version: sql`${perdida_lineas.version} + 1` })
      .where(and(eq(perdida_lineas.perdida_id, id), isNull(perdida_lineas.deleted_at)))
      .run();

    for (const linea of aReponer) {
      if (!linea.productoId || !linea.cantidad) continue;
      tx.update(productos)
        .set({ stock: sql`${productos.stock} + ${linea.cantidad}`, updated_at: now })
        .where(eq(productos.id, linea.productoId))
        .run();
    }

    enqueueOutboxSync(
      {
        entity_type: 'perdida',
        entity_id: id,
        action: 'delete',
        payload: {
          id,
          lineas: aReponer.map((l) => ({
            producto_id: l.productoId,
            cantidad: l.cantidad,
          })),
        },
      },
      tx,
    );
  });
}
