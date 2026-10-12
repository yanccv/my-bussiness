import { and, eq, inArray, isNull } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { cliente_slot_productos, productos } from '@/db/schema';
import type { NewClienteSlotProducto, Producto } from '@/db/schema';
import { newId, nowIsoUtc } from './base';
import { enqueueOutbox } from './outbox';
import { completos, MAX_SLOTS, slotsVacios, type SlotsCliente } from '@/services/slots';

export { MAX_SLOTS, type SlotsCliente };

async function productosPorIds(ids: string[]): Promise<Map<string, Producto>> {
  const map = new Map<string, Producto>();
  if (ids.length === 0) return map;
  const db = getDb();
  const rows = await db.select().from(productos).where(inArray(productos.id, ids));
  for (const p of rows) map.set(p.id, p);
  return map;
}

/** Slots guardados del cliente; si no tiene ninguno, la fila aparece vacia. */
export async function getSlotsCliente(clienteId: string): Promise<SlotsCliente> {
  const db = getDb();
  const rows = await db
    .select()
    .from(cliente_slot_productos)
    .where(and(eq(cliente_slot_productos.cliente_id, clienteId), isNull(cliente_slot_productos.deleted_at)));

  if (rows.length === 0) return slotsVacios();

  const orden = new Map(rows.map((r) => [r.slot, r.producto_id]));
  const catalogo = await productosPorIds([...orden.values()]);
  return completos(catalogo, orden);
}

export async function getSlotsClientes(clienteIds: string[]): Promise<Map<string, SlotsCliente>> {
  const resultado = new Map<string, SlotsCliente>();
  if (clienteIds.length === 0) return resultado;

  const db = getDb();
  const rows = await db
    .select()
    .from(cliente_slot_productos)
    .where(and(inArray(cliente_slot_productos.cliente_id, clienteIds), isNull(cliente_slot_productos.deleted_at)));

  const porCliente = new Map<string, Map<number, string>>();
  for (const row of rows) {
    const orden = porCliente.get(row.cliente_id) ?? new Map<number, string>();
    orden.set(row.slot, row.producto_id);
    porCliente.set(row.cliente_id, orden);
  }

  const idsUnicos = [...new Set([...porCliente.values()].flatMap((o) => [...o.values()]))];
  const catalogo = await productosPorIds(idsUnicos);

  // Un cliente que aun no configuro sus slots aparece con la fila vacia.
  for (const clienteId of clienteIds) {
    const orden = porCliente.get(clienteId);
    resultado.set(clienteId, orden ? completos(catalogo, orden) : slotsVacios());
  }
  return resultado;
}

export async function setSlotsCliente(clienteId: string, slots: SlotsCliente): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();
  const registros: NewClienteSlotProducto[] = [];

  await db
    .delete(cliente_slot_productos)
    .where(eq(cliente_slot_productos.cliente_id, clienteId));

  slots.forEach((producto, indice) => {
    if (!producto) return;
    registros.push({
      id: newId(),
      cliente_id: clienteId,
      slot: indice,
      producto_id: producto.id,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    });
  });

  if (registros.length > 0) {
    await db.insert(cliente_slot_productos).values(registros);
  }

  await enqueueOutbox({
    entity_type: 'cliente_slot_productos',
    entity_id: clienteId,
    action: 'update',
    payload: { cliente_id: clienteId, producto_ids: registros.map((r) => r.producto_id) },
  });
}
