import { eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { sync_meta } from '@/db/schema';
import { newId, nowIsoUtc } from './base';

const TEMP_CARRITO_KEY = 'temp_carrito_v1';

export async function getTempCarrito(): Promise<Record<string, number> | null> {
  const db = getDb();
  const row = await db.select().from(sync_meta).where(eq(sync_meta.key, TEMP_CARRITO_KEY)).limit(1);
  if (row.length === 0) return null;
  try {
    const val = row[0].value;
    if (!val) return null;
    return JSON.parse(val) as Record<string, number>;
  } catch {
    return null;
  }
}

export async function setTempCarrito(carrito: Record<string, number>): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();
  const value = JSON.stringify(carrito);
  const existing = await db.select().from(sync_meta).where(eq(sync_meta.key, TEMP_CARRITO_KEY)).limit(1);
  if (existing.length > 0) {
    await db
      .update(sync_meta)
      .set({ value, updated_at: now })
      .where(eq(sync_meta.key, TEMP_CARRITO_KEY));
  } else {
    await db.insert(sync_meta).values({ id: newId(), key: TEMP_CARRITO_KEY, value, updated_at: now });
  }
}

export async function clearTempCarrito(): Promise<void> {
  const db = getDb();
  await db.delete(sync_meta).where(eq(sync_meta.key, TEMP_CARRITO_KEY));
}

const AREA_ABIERTA_KEY = 'temp_area_abierta_v1';

/** Clave del grupo de area actualmente desplegado en Ventas, o null si ninguno. */
export async function getAreaAbierta(): Promise<string | null> {
  const db = getDb();
  const row = await db.select().from(sync_meta).where(eq(sync_meta.key, AREA_ABIERTA_KEY)).limit(1);
  const value = row[0]?.value;
  return value ? value : null;
}

export async function setAreaAbierta(clave: string | null): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();
  if (clave === null) {
    await db.delete(sync_meta).where(eq(sync_meta.key, AREA_ABIERTA_KEY));
    return;
  }
  const existing = await db.select().from(sync_meta).where(eq(sync_meta.key, AREA_ABIERTA_KEY)).limit(1);
  if (existing.length > 0) {
    await db.update(sync_meta).set({ value: clave, updated_at: now }).where(eq(sync_meta.key, AREA_ABIERTA_KEY));
  } else {
    await db.insert(sync_meta).values({ id: newId(), key: AREA_ABIERTA_KEY, value: clave, updated_at: now });
  }
}

