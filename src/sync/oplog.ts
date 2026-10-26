import type { EntityType } from './types';
import type { OutboxOp } from './protocol';

const ORDEN_APLICACION: Record<EntityType, number> = {
  cliente: 0,
  producto: 1,
  area_venta: 2,
  promocion: 3,
  cliente_area_venta: 4,
  promocion_item: 5,
  cliente_slot_productos: 6,
  venta: 7,
  venta_linea: 8,
  reposicion: 9,
  gasto: 10,
  pago: 11,
  perdida: 12,
};

/**
 * Operaciones a ofrecer a un par: las posteriores al cursor `fromSeq`,
 * excluyendo las originadas por el propio par (anti-eco: no le devolvemos
 * sus propios cambios). No muta ni borra el log local.
 */
export function opsParaEnviar(
  ops: readonly OutboxOp[],
  fromSeq: number,
  peerDeviceId: string,
): OutboxOp[] {
  return ops
    .filter((op) => op.seq > fromSeq && op.originDeviceId !== peerDeviceId)
    .sort((a, b) => a.seq - b.seq);
}

export function maxSeq(ops: readonly OutboxOp[]): number {
  return ops.reduce((max, op) => (op.seq > max ? op.seq : max), 0);
}

/**
 * Orden de aplicacion seguro para un lote. Se aplican primero entidades sin
 * dependencias (clientes, productos, areas, promociones) y se dejan al final
 * las que dependen de otras o no son referenciadas (pagos). Esto evita fallos
 * por claves foraneas cuando el lote llega incompleto o desordenado.
 */
export function ordenarParaAplicar(ops: readonly OutboxOp[]): OutboxOp[] {
  return [...ops].sort((a, b) => {
    const pa = ORDEN_APLICACION[a.entityType] ?? 50;
    const pb = ORDEN_APLICACION[b.entityType] ?? 50;
    return pa - pb || a.seq - b.seq;
  });
}
