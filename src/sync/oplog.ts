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
