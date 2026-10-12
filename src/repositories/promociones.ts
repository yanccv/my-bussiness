import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { productos, promocion_items, promociones } from '@/db/schema';
import type { NewPromocionItem, Producto, Promocion, PromocionItem } from '@/db/schema';
import { calcularPromocion, hoyIso, type ItemPromocion, type ResultadoCalculo, type TipoDescuento } from '@/services/promociones';
import { newId, nowIsoUtc } from './base';
import { enqueueOutbox, enqueueOutboxSync } from './outbox';

export interface ItemInput {
  productoId: string;
  cantidad: number;
}

export interface PromocionInput {
  nombre: string;
  descripcion?: string | null;
  tipo_descuento: TipoDescuento;
  valor: number;
  fecha_inicio: string;
  fecha_fin: string;
  activa: boolean;
  items: ItemInput[];
}

export interface PromocionConDetalle extends Promocion {
  items: PromocionItem[];
  productos: Producto[];
  calculo: ResultadoCalculo | null;
}

async function itemsDe(promocionIds: string[]): Promise<Map<string, PromocionItem[]>> {
  const map = new Map<string, PromocionItem[]>();
  if (promocionIds.length === 0) return map;
  const db = getDb();
  const rows = await db
    .select()
    .from(promocion_items)
    .where(and(inArray(promocion_items.promocion_id, promocionIds), isNull(promocion_items.deleted_at)))
    .orderBy(asc(promocion_items.orden));
  for (const row of rows) {
    const list = map.get(row.promocion_id) ?? [];
    list.push(row);
    map.set(row.promocion_id, list);
  }
  return map;
}

function calcularPara(promo: Promocion, items: PromocionItem[], catalogo: Map<string, Producto>): ResultadoCalculo | null {
  if (items.length === 0) return null;
  const entrada: ItemPromocion[] = items.map((item) => {
    const producto = catalogo.get(item.producto_id);
    return {
      productoId: item.producto_id,
      productoNombre: producto?.nombre ?? 'Producto eliminado',
      precioUnitario: producto?.precio ?? 0,
      cantidad: item.cantidad,
    };
  });
  return calcularPromocion(promo.tipo_descuento as TipoDescuento, promo.valor, entrada);
}

async function hidratar(rows: Promocion[]): Promise<PromocionConDetalle[]> {
  const byPromo = await itemsDe(rows.map((r) => r.id));
  const productoIds = new Set<string>();
  for (const items of byPromo.values()) {
    for (const item of items) productoIds.add(item.producto_id);
  }

  const catalogo = new Map<string, Producto>();
  if (productoIds.size > 0) {
    const db = getDb();
    const prods = await db.select().from(productos).where(inArray(productos.id, [...productoIds]));
    for (const p of prods) catalogo.set(p.id, p);
  }

  return rows.map((row) => {
    const items = byPromo.get(row.id) ?? [];
    return {
      ...row,
      items,
      productos: items.map((i) => catalogo.get(i.producto_id)).filter((p): p is Producto => Boolean(p)),
      calculo: calcularPara(row, items, catalogo),
    };
  });
}

export async function listPromociones(): Promise<PromocionConDetalle[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(promociones)
    .where(isNull(promociones.deleted_at))
    .orderBy(desc(promociones.fecha_inicio), asc(promociones.nombre));
  return hidratar(rows);
}

export async function getPromocion(id: string): Promise<PromocionConDetalle | null> {
  const db = getDb();
  const rows = await db.select().from(promociones).where(eq(promociones.id, id));
  if (rows.length === 0) return null;
  const [detalle] = await hidratar(rows);
  return detalle ?? null;
}


type Executor = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

/** Reescribe los items dentro de la transacción que escribe la promoción. */
function escribirItems(tx: Executor, promocionId: string, items: ItemInput[], now: string): void {
  tx.delete(promocion_items).where(eq(promocion_items.promocion_id, promocionId)).run();
  for (const [index, item] of items.entries()) {
    const row: NewPromocionItem = {
      id: newId(),
      promocion_id: promocionId,
      producto_id: item.productoId,
      cantidad: item.cantidad,
      orden: index,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };
    tx.insert(promocion_items).values(row).run();
  }
}

/** Precio del paquete segun el catálogo real, o null si no aplica. */
function precioCalculado(tx: Executor, tipo: TipoDescuento, valor: number, items: ItemInput[]): number | null {
  if (items.length === 0) return null;

  const ids = [...new Set(items.map((i) => i.productoId))];
  const catalogo = new Map(
    tx.select().from(productos).where(inArray(productos.id, ids)).all().map((p) => [p.id, p]),
  );

  const entrada: ItemPromocion[] = items.map((item) => {
    const producto = catalogo.get(item.productoId);
    return {
      productoId: item.productoId,
      productoNombre: producto?.nombre ?? '',
      precioUnitario: producto?.precio ?? 0,
      cantidad: item.cantidad,
    };
  });

  return calcularPromocion(tipo, valor, entrada).precioPromocional;
}

export async function createPromocion(input: PromocionInput): Promise<string> {
  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();

  // Una sola transicion: antes la promo, sus items, el precio y el outbox se
  // escribian por separado y un fallo a medias dejaba promos huerfanas.
  db.transaction((tx) => {
    tx.insert(promociones)
      .values({
        id,
        nombre: input.nombre.trim(),
        descripcion: input.descripcion?.trim() || null,
        tipo_descuento: input.tipo_descuento,
        valor: input.valor,
        precio_calculado: null,
        activa: input.activa,
        fecha_inicio: input.fecha_inicio,
        fecha_fin: input.fecha_fin,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        version: 1,
      })
      .run();

    escribirItems(tx, id, input.items, now);
    tx.update(promociones)
      .set({ precio_calculado: precioCalculado(tx, input.tipo_descuento, input.valor, input.items) })
      .where(eq(promociones.id, id))
      .run();

    enqueueOutboxSync(
      { entity_type: 'promocion', entity_id: id, action: 'create', payload: { id, ...input } },
      tx,
    );
  });

  return id;
}

export async function updatePromocion(id: string, input: PromocionInput): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  db.transaction((tx) => {
    tx.update(promociones)
      .set({
        nombre: input.nombre.trim(),
        descripcion: input.descripcion?.trim() || null,
        tipo_descuento: input.tipo_descuento,
        valor: input.valor,
        activa: input.activa,
        fecha_inicio: input.fecha_inicio,
        fecha_fin: input.fecha_fin,
        updated_at: now,
        version: sql`${promociones.version} + 1`,
      })
      .where(eq(promociones.id, id))
      .run();

    escribirItems(tx, id, input.items, now);
    tx.update(promociones)
      .set({ precio_calculado: precioCalculado(tx, input.tipo_descuento, input.valor, input.items) })
      .where(eq(promociones.id, id))
      .run();

    enqueueOutboxSync(
      { entity_type: 'promocion', entity_id: id, action: 'update', payload: { id, ...input } },
      tx,
    );
  });
}

export async function setPromocionActiva(id: string, activa: boolean): Promise<void> {
  const db = getDb();
  await db
    .update(promociones)
    .set({ activa, updated_at: nowIsoUtc(), version: sql`${promociones.version} + 1` })
    .where(eq(promociones.id, id));
  await enqueueOutbox({ entity_type: 'promocion', entity_id: id, action: 'update', payload: { id, activa } });
}

export async function softDeletePromocion(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();
  await db
    .update(promociones)
    .set({ deleted_at: now, updated_at: now, version: sql`${promociones.version} + 1` })
    .where(eq(promociones.id, id));
  await enqueueOutbox({ entity_type: 'promocion', entity_id: id, action: 'delete', payload: { id } });
}

export async function listPromocionesVigentes(hoy: string = hoyIso()): Promise<PromocionConDetalle[]> {
  const todas = await listPromociones();
  return todas.filter((p) => p.activa && p.fecha_inicio <= hoy && p.fecha_fin >= hoy);
}
