import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { productos } from '@/db/schema';
import type { Producto } from '@/db/schema';
import { newId, nowIsoUtc } from './base';
import { enqueueOutbox } from './outbox';

export interface ProductoInput {
  nombre: string;
  nombre_corto?: string | null;
  codigo?: string | null;
  precio: number;
  stock: number;
  imagen_uri?: string | null;
  fabricado?: boolean;
}

export async function listProductos(): Promise<Producto[]> {
  const db = getDb();
  return db
    .select()
    .from(productos)
    .where(and(eq(productos.activo, true), isNull(productos.deleted_at)))
    .orderBy(asc(productos.nombre));
}

export async function getProducto(id: string): Promise<Producto | null> {
  const db = getDb();
  const rows = await db.select().from(productos).where(eq(productos.id, id));
  return rows[0] ?? null;
}

export async function createProducto(input: ProductoInput): Promise<string> {
  const db = getDb();
  const id = newId();
  const now = nowIsoUtc();

  await db.insert(productos).values({
    id,
    nombre: input.nombre.trim(),
    nombre_corto: input.nombre_corto?.trim() || null,
    codigo: input.codigo?.trim() || null,
    precio: input.precio,
    stock: input.stock,
    imagen_uri: input.imagen_uri ?? null,
    icono: null,
    activo: true,
    fabricado: input.fabricado ?? false,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    version: 1,
  });

  const { stock, ...payload } = { id, ...input } as any;
  await enqueueOutbox({ entity_type: 'producto', entity_id: id, action: 'create', payload });
  return id;
}

export async function updateProducto(id: string, input: ProductoInput): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  await db
    .update(productos)
    .set({
      nombre: input.nombre.trim(),
      nombre_corto: input.nombre_corto?.trim() || null,
      codigo: input.codigo?.trim() || null,
      precio: input.precio,
      stock: input.stock,
      imagen_uri: input.imagen_uri ?? null,
      fabricado: input.fabricado ?? false,
      updated_at: now,
      version: sql`${productos.version} + 1`,
    })
    .where(eq(productos.id, id));

  const { stock, ...payload } = { id, ...input } as any;
  await enqueueOutbox({ entity_type: 'producto', entity_id: id, action: 'update', payload });
}

export async function softDeleteProducto(id: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();

  await db
    .update(productos)
    .set({ activo: false, deleted_at: now, updated_at: now, version: sql`${productos.version} + 1` })
    .where(eq(productos.id, id));

  await enqueueOutbox({ entity_type: 'producto', entity_id: id, action: 'delete', payload: { id } });
}

export async function adjustStock(id: string, delta: number): Promise<void> {
  const db = getDb();
  await db
    .update(productos)
    .set({ stock: sql`${productos.stock} + ${delta}`, updated_at: nowIsoUtc() })
    .where(eq(productos.id, id));
}