export const PEER_CURSOR_PREFIX = 'peer:';
export const CURSOR_SUFFIX = ':last_seq';

/**
 * Clave en `sync_meta` donde se guarda el ultimo `seq` aplicado de un par.
 * Un cursor por par: cada dispositivo lleva su propio progreso con cada vecino.
 */
export function cursorKey(peerDeviceId: string): string {
  return `${PEER_CURSOR_PREFIX}${peerDeviceId}${CURSOR_SUFFIX}`;
}

/** Normaliza el valor guardado (texto nullable) a un entero >= 0. */
export function parseCursor(value: string | null | undefined): number {
  if (value == null) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

/** El cursor solo avanza: un valor menor (frame viejo) no lo hace retroceder. */
export function advanceCursor(current: number, incoming: number): number {
  return Math.max(parseCursor(String(current)), parseCursor(String(incoming)));
}
