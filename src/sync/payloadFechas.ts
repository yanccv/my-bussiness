import { eq } from 'drizzle-orm';

import type { AppDatabase } from '@/db/client';
import { gastos, pagos, reposiciones, ventas } from '@/db/schema';
import type { OutboxOp } from './protocol';

/**
 * Fechas de negocio de las filas locales. El op-log guarda las ops tal como se
 * generaron; las que se encolaron con versiones viejas no traen la fecha del
 * hecho, asi que se completa al servir la op con la fila local (la fuente de
 * verdad). Asi el receptor nunca tiene que inventarla con la hora del sync.
 */
export interface FuenteFechas {
  venta(id: string): string | null;
  pago(id: string): string | null;
  gasto(id: string): string | null;
  reposicion(id: string): string | null;
}

const CAMPO_FECHA: Partial<Record<OutboxOp['entityType'], keyof FuenteFechas>> = {
  venta: 'venta',
  pago: 'pago',
  gasto: 'gasto',
  reposicion: 'reposicion',
};

const COLUMNA_FECHA: Partial<Record<OutboxOp['entityType'], string>> = {
  venta: 'fecha_venta',
  pago: 'fecha_pago',
  gasto: 'fecha_gasto',
  reposicion: 'fecha',
};

export function fechasDeLaBase(db: AppDatabase): FuenteFechas {
  const fecha = (fila: { f: string | null } | undefined) => fila?.f ?? null;
  return {
    venta: (id) => fecha(db.select({ f: ventas.fecha_venta }).from(ventas).where(eq(ventas.id, id)).get()),
    pago: (id) => fecha(db.select({ f: pagos.fecha_pago }).from(pagos).where(eq(pagos.id, id)).get()),
    gasto: (id) => fecha(db.select({ f: gastos.fecha_gasto }).from(gastos).where(eq(gastos.id, id)).get()),
    reposicion: (id) => fecha(db.select({ f: reposiciones.fecha }).from(reposiciones).where(eq(reposiciones.id, id)).get()),
  };
}

export function conFechaDeNegocio(op: OutboxOp, fuente: FuenteFechas): OutboxOp {
  if (op.action !== 'create') return op;
  const clave = CAMPO_FECHA[op.entityType];
  const columna = COLUMNA_FECHA[op.entityType];
  if (!clave || !columna) return op;

  const payload = op.payload as Record<string, unknown> | null;
  if (!payload || typeof payload !== 'object') return op;

  const fecha = fuente[clave](op.entityId);
  if (!fecha || payload[columna] === fecha) return op;

  return { ...op, payload: { ...payload, [columna]: fecha } };
}

export function conFechasDeNegocio(ops: OutboxOp[], fuente: FuenteFechas): OutboxOp[] {
  return ops.map((op) => conFechaDeNegocio(op, fuente));
}
