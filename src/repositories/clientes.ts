import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { cliente_area_venta, clientes } from '@/db/schema';
import type { Cliente } from '@/db/schema';
import { newId, nowIsoUtc } from './base';
import { enqueueOutbox } from './outbox';

export interface ClienteInput {
  nombre: string;
  telefono?: string | null;
  email?: string | null;
  direccion?: string | null;
  notas?: string | null;
}

export async function listClientes(): Promise<Cliente[]> {
  const db = getDb();
  return db
    .select()
    .from(clientes)
    .where(and(eq(clientes.activo, true), isNull(clientes.deleted_at)))
    .orderBy(asc(clientes.nombre));
}

export async function getCliente(id: string): Promise<Cliente | null> {
  const db = getDb();
  const rows = await db.select().from(clientes).where(eq(clientes.id, id));
  return rows[0] ?? null;
}

export async function createCliente(input: ClienteInput): Promise<string> {
  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();

  await db.insert(clientes).values({
    id,
    nombre: input.nombre.trim(),
    telefono: input.telefono?.trim() || null,
    email: input.email?.trim() || null,
    direccion: input.direccion?.trim() || null,
    notas: input.notas?.trim() || null,
    activo: true,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    version: 1,
  });

  await enqueueOutbox({ entity_type: 'cliente', entity_id: id, action: 'create', payload: { id, ...input } });
  return id;
}

export async function updateCliente(id: string, input: ClienteInput): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  await db
    .update(clientes)
    .set({
      nombre: input.nombre.trim(),
      telefono: input.telefono?.trim() || null,
      email: input.email?.trim() || null,
      direccion: input.direccion?.trim() || null,
      notas: input.notas?.trim() || null,
      updated_at: now,
      version: sql`${clientes.version} + 1`,
    })
    .where(eq(clientes.id, id));

  await enqueueOutbox({ entity_type: 'cliente', entity_id: id, action: 'update', payload: { id, ...input } });
}

export async function softDeleteCliente(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  await db
    .update(clientes)
    .set({ activo: false, deleted_at: now, updated_at: now, version: sql`${clientes.version} + 1` })
    .where(eq(clientes.id, id));

  await enqueueOutbox({ entity_type: 'cliente', entity_id: id, action: 'delete', payload: { id } });
}

export async function assignClienteToArea(clienteId: string, areaVentaId: string): Promise<void> {
  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();

  await db
    .insert(cliente_area_venta)
    .values({
      id,
      cliente_id: clienteId,
      area_venta_id: areaVentaId,
      asignado_at: now,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    })
    .onConflictDoNothing();

  await enqueueOutbox({
    entity_type: 'cliente_area_venta',
    entity_id: id,
    action: 'create',
    payload: { id, cliente_id: clienteId, area_venta_id: areaVentaId },
  });
}

export async function removeClienteFromArea(clienteId: string, areaVentaId: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  await db
    .update(cliente_area_venta)
    .set({ deleted_at: now, updated_at: now })
    .where(and(eq(cliente_area_venta.cliente_id, clienteId), eq(cliente_area_venta.area_venta_id, areaVentaId)));

  await enqueueOutbox({
    entity_type: 'cliente_area_venta',
    entity_id: `${clienteId}:${areaVentaId}`,
    action: 'delete',
    payload: { cliente_id: clienteId, area_venta_id: areaVentaId },
  });
}

export async function listClientesByArea(areaVentaId: string): Promise<Cliente[]> {
  const db = getDb();
  const rows = await db
    .select({ cliente: clientes })
    .from(cliente_area_venta)
    .innerJoin(clientes, eq(clientes.id, cliente_area_venta.cliente_id))
    .where(
      and(
        eq(cliente_area_venta.area_venta_id, areaVentaId),
        isNull(cliente_area_venta.deleted_at),
        isNull(clientes.deleted_at),
      ),
    )
    .orderBy(asc(clientes.nombre));
  return rows.map((r) => r.cliente);
}