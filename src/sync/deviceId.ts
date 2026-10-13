export const LEGACY_DEVICE_ID = 'primary-device';

export type DeviceIdPlan =
  | { action: 'insert'; deviceId: string }
  | { action: 'update'; deviceId: string }
  | { action: 'keep'; deviceId: string };

/**
 * Decide que hacer con `device_meta` al arrancar. Instalaciones antiguas tienen
 * una unica fila con el id centinela `primary-device`; al migrar se rota a un
 * UUID real conservando `last_seq`. Si ya hay un id real, no se toca.
 */
export function planDeviceId(existingIds: readonly string[], generateId: () => string): DeviceIdPlan {
  const real = existingIds.find((id) => id !== LEGACY_DEVICE_ID);
  if (real !== undefined) return { action: 'keep', deviceId: real };
  if (existingIds.length > 0) return { action: 'update', deviceId: generateId() };
  return { action: 'insert', deviceId: generateId() };
}
