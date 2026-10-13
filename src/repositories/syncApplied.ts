import { eq } from 'drizzle-orm';
import { getDb, type AppDatabase } from '@/db/client';
import { applied_ops } from '@/db/schema';
import { nowIsoUtc } from './base';

type Transaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0];

/** Executor que puede ser la base o una transaccion (misma conexion). */
export type AppliedExecutor = AppDatabase | Transaction;

export interface AppliedOpInput {
  operation_id: string;
  origin_device_id: string;
  entity_type: string;
  entity_id: string;
}

/** ¿Ya se aplico esta operacion entrante? Base del dedupe idempotente. */
export function yaAplicada(operationId: string, executor: AppliedExecutor = getDb()): boolean {
  const row = executor
    .select({ operation_id: applied_ops.operation_id })
    .from(applied_ops)
    .where(eq(applied_ops.operation_id, operationId))
    .limit(1)
    .get();
  return row !== undefined;
}

/** Marca una operacion como aplicada. Debe ir en la misma transaccion que el efecto. */
export function marcarAplicada(input: AppliedOpInput, executor: AppliedExecutor = getDb()): void {
  executor
    .insert(applied_ops)
    .values({ ...input, applied_at: nowIsoUtc() })
    .run();
}
