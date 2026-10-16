import type { OutboxOp } from './protocol';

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
 * Orden de aplicacion seguro para un lote. El `seq` ya ordena las dependencias
 * (las entidades referenciadas se crean antes), salvo `pago`: puede venir antes
 * que su `venta` si quedo encolado mal, y `pagos.venta_id` tiene FK a `ventas`.
 * Nada depende de un pago, asi que se aplica al final.
 */
export function ordenarParaAplicar(ops: readonly OutboxOp[]): OutboxOp[] {
  return [...ops].sort((a, b) => {
    const pa = a.entityType === 'pago' ? 1 : 0;
    const pb = b.entityType === 'pago' ? 1 : 0;
    return pa - pb || a.seq - b.seq;
  });
}
