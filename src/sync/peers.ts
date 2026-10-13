export { cursorKey, parseCursor };
import { eq } from 'drizzle-orm';
import { getDb } from '@/db/client';
import type { AppDatabase } from '@/db/client';
import { device_meta, sync_meta } from '@/db/schema';
import { newId, nowIsoUtc } from '@/repositories/base';
import { advanceCursor, cursorKey, parseCursor } from './cursor';


/** Dispositivo que origino esta instalacion (identidad estable para el sync). */
export function getDeviceId(db: AppDatabase = getDb()): string {
  const row = db.select({ device_id: device_meta.device_id }).from(device_meta).limit(1).get();
  if (!row) throw new Error('device_meta vacio: ensureDevice no se ejecuto');
  return row.device_id;
}

/**
 * Ultimo `seq` aplicado de un par (cursor por par). 0 = nunca se sincronizo con
 * ese par. Es la base para reanudar un sync cortado sin reenviar todo.
 */
export function getCursor(peerDeviceId: string, db: AppDatabase = getDb()): number {
  const row = db
    .select({ value: sync_meta.value })
    .from(sync_meta)
    .where(eq(sync_meta.key, cursorKey(peerDeviceId)))
    .get();
  return parseCursor(row?.value);
}

/** Avanza el cursor del par; nunca retrocede. Devuelve el valor resultante. */
export function setCursor(peerDeviceId: string, seq: number, db: AppDatabase = getDb()): number {
  const key = cursorKey(peerDeviceId);
  const actual = db
    .select({ value: sync_meta.value })
    .from(sync_meta)
    .where(eq(sync_meta.key, key))
    .get();
  const next = advanceCursor(parseCursor(actual?.value), seq);
  const now = nowIsoUtc();

  db.insert(sync_meta)
    .values({ id: newId(), key, value: String(next), updated_at: now })
    .onConflictDoUpdate({ target: sync_meta.key, set: { value: String(next), updated_at: now } })
    .run();

  return next;
}
