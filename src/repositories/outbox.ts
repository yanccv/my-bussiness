import { eq, sql } from 'drizzle-orm';
import { getDb, type AppDatabase } from '@/db/client';
import { device_meta, outbox } from '@/db/schema';
import type { NewOutboxItem, OutboxItem } from '@/db/schema';
import { getDeviceId } from '@/sync/peers';
import { newId, nowIsoUtc, type OperationAction } from './base';

/** Tipo del executor que recibe `db.transaction(callback)`. */
type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

/**
 * Permite encolar dentro de la transacción que escribe la entidad. Sin esto el
 * item del outbox se_insertaba fuera del commit y quedaba huerfano si la
 * transacción fallaba despues.
 */
export type OutboxExecutor = AppDatabase | Transaction;

export type OutboxStatus = 'pending' | 'sending' | 'failed' | 'sent' | 'aborted';

export interface EnqueueInput {
  entity_type: string;
  entity_id: string;
  action: OperationAction;
  payload?: unknown;
  operationId?: string;
}

/**
 * Incrementa `last_seq` con un unico UPDATE ... RETURNING. Leer y luego escribir
 * dejaba ventana para que dos escrituras obtuvieran el mismo seq, y el outbox
 * necesita una secuencia monotona e irrepetible.
 */
async function nextSeq(executor: OutboxExecutor): Promise<number> {
  const rows = await executor
    .update(device_meta)
    .set({ last_seq: sql`${device_meta.last_seq} + 1`, updated_at: nowIsoUtc() })
    .where(eq(device_meta.device_id, getDeviceId()))
    .returning({ seq: device_meta.last_seq });
  return rows[0]?.seq ?? 0;
}

function buildRow(seq: number, input: EnqueueInput, operationId: string, now: string): NewOutboxItem {
  return {
    id: newId(),
    operation_id: operationId,
    origin_device_id: getDeviceId(),
    entity_type: input.entity_type,
    entity_id: input.entity_id,
    action: input.action,
    payload: input.payload === undefined ? null : JSON.stringify(input.payload),
    seq,
    created_at: now,
    attempts: 0,
    status: 'pending',
    next_attempt_at: now,
    last_attempt_at: null,
    error: null,
    lease_owner: null,
    lease_until: null,
  };
}

export async function enqueueOutbox(input: EnqueueInput, executor: OutboxExecutor = getDb()): Promise<string> {
  const db = executor;
  const operationId = input.operationId ?? newId();
  const now = nowIsoUtc();
  const seq = await nextSeq(db);
  await db.insert(outbox).values(buildRow(seq, input, operationId, now));
  return operationId;
}

/**
 * Variante sincrona de `enqueueOutbox`. El driver `drizzle-orm/expo-sqlite` es
 * sincrono: `db.transaction(async cb)` hace COMMIT antes de que el callback
 * asincrono termine y nunca revierte, dejando escrituras huerfanas. Dentro de
 * una transaccion hay que usar metodos sincronos (`.run()`/`.get()`/`.all()`).
 */
export function enqueueOutboxSync(input: EnqueueInput, executor: OutboxExecutor): string {
  const db = executor;
  const operationId = input.operationId ?? newId();
  const now = nowIsoUtc();
  const rows = db
    .update(device_meta)
    .set({ last_seq: sql`${device_meta.last_seq} + 1`, updated_at: now })
    .where(eq(device_meta.device_id, getDeviceId()))
    .returning({ seq: device_meta.last_seq })
    .all();
  const seq = rows[0]?.seq ?? 0;
  db.insert(outbox).values(buildRow(seq, input, operationId, now)).run();
  return operationId;
}

export async function countOutboxByStatus(status: OutboxStatus): Promise<number> {
  const db = getDb();
  const rows = await db
    .select({ value: sql<number>`count(*)` })
    .from(outbox)
    .where(eq(outbox.status, status));
  return rows[0]?.value ?? 0;
}

export interface OutboxOpRow extends OutboxItem {}

/** Devuelve las ops pendientes de enviar (para el motor de sync). */
export function listOutboxOps(executor: AppDatabase = getDb()): OutboxOpRow[] {
  return executor
    .select()
    .from(outbox)
    .where(sql`${outbox.status} IN ('pending', 'failed', 'sending', 'sent')`)
    .all() as OutboxOpRow[];
}