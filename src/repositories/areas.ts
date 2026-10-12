import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { areas_venta, cliente_area_venta, clientes } from '@/db/schema';
import type { AreaVenta } from '@/db/schema';
import { newId, nowIsoUtc } from './base';
import { enqueueOutbox } from './outbox';

export interface AreaInput {
  nombre: string;
}

export interface AreaConConteo extends AreaVenta {
  cantidadClientes: number;
}

export async function listAreas(): Promise<AreaConConteo[]> {
  const db = getDb();
  // JOIN en vez de subconsulta correlacionada: dentro de un `sql` template
  // Drizzle renderiza `${tabla.id}` como `"id"` sin calificar, y eso es
  // ambiguo frente a las otras tablas del join ("ambiguous column name: id").
  const rows = await db
    .select({
      area: areas_venta,
      cantidadClientes: sql<number>`count(${clientes.id})`,
    })
    .from(areas_venta)
    .leftJoin(
      cliente_area_venta,
      and(eq(cliente_area_venta.area_venta_id, areas_venta.id), isNull(cliente_area_venta.deleted_at)),
    )
    .leftJoin(
      clientes,
      and(eq(clientes.id, cliente_area_venta.cliente_id), isNull(clientes.deleted_at)),
    )
    .where(and(eq(areas_venta.activo, true), isNull(areas_venta.deleted_at)))
    .groupBy(areas_venta.id)
    .orderBy(asc(areas_venta.nombre));

  return rows.map((r) => ({ ...r.area, cantidadClientes: r.cantidadClientes }));
}

export async function getArea(id: string): Promise<AreaVenta | null> {
  const db = getDb();
  const rows = await db.select().from(areas_venta).where(eq(areas_venta.id, id));
  return rows[0] ?? null;
}

export async function createArea(input: AreaInput): Promise<string> {
  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();

  await db.insert(areas_venta).values({
    id,
    nombre: input.nombre.trim(),
    activo: true,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    version: 1,
  });

  await enqueueOutbox({ entity_type: 'area_venta', entity_id: id, action: 'create', payload: { id, ...input } });
  return id;
}

export async function updateArea(id: string, input: AreaInput): Promise<void> {
  const db = getDb();
  await db
    .update(areas_venta)
    .set({
      nombre: input.nombre.trim(),
      updated_at: nowIsoUtc(),
      version: sql`${areas_venta.version} + 1`,
    })
    .where(eq(areas_venta.id, id));

  await enqueueOutbox({ entity_type: 'area_venta', entity_id: id, action: 'update', payload: { id, ...input } });
}

export async function softDeleteArea(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();
  await db
    .update(areas_venta)
    .set({ activo: false, deleted_at: now, updated_at: now, version: sql`${areas_venta.version} + 1` })
    .where(eq(areas_venta.id, id));

  await enqueueOutbox({ entity_type: 'area_venta', entity_id: id, action: 'delete', payload: { id } });
}

export async function listAreasDeCliente(clienteId: string): Promise<AreaVenta[]> {
  const db = getDb();
  return db
    .select({ area: areas_venta })
    .from(cliente_area_venta)
    .innerJoin(areas_venta, eq(areas_venta.id, cliente_area_venta.area_venta_id))
    .where(
      and(
        eq(cliente_area_venta.cliente_id, clienteId),
        isNull(cliente_area_venta.deleted_at),
        isNull(areas_venta.deleted_at),
      ),
    )
    .orderBy(asc(areas_venta.nombre))
    .then((rows) => rows.map((r) => r.area));
}

/**
 * Pertenencias de TODOS los clientes a sus areas activas, en una sola consulta:
 * agrupar en memoria evita el N+1 de llamar a `listAreasDeCliente` por cliente.
 * Un cliente sin filas aqui no pertenece a ninguna area (va al grupo "Sin area").
 */
export async function listAreasPorCliente(): Promise<Map<string, AreaVenta[]>> {
  const db = getDb();
  const rows = await db
    .select({ cliente_id: cliente_area_venta.cliente_id, area: areas_venta })
    .from(cliente_area_venta)
    .innerJoin(areas_venta, eq(areas_venta.id, cliente_area_venta.area_venta_id))
    .where(
      and(
        isNull(cliente_area_venta.deleted_at),
        isNull(areas_venta.deleted_at),
        eq(areas_venta.activo, true),
      ),
    )
    .orderBy(asc(areas_venta.nombre));

  const porCliente = new Map<string, AreaVenta[]>();
  for (const row of rows) {
    const areas = porCliente.get(row.cliente_id) ?? [];
    areas.push(row.area);
    porCliente.set(row.cliente_id, areas);
  }
  return porCliente;
}

