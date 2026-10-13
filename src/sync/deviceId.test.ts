import { describe, expect, it, vi } from 'vitest';
import { LEGACY_DEVICE_ID, planDeviceId } from './deviceId';

describe('planDeviceId', () => {
  it('inserta un id nuevo cuando no hay filas', () => {
    const generate = vi.fn(() => 'nuevo-uuid');
    expect(planDeviceId([], generate)).toEqual({ action: 'insert', deviceId: 'nuevo-uuid' });
    expect(generate).toHaveBeenCalledOnce();
  });

  it('rota el id centinela legacy a un UUID real', () => {
    const generate = vi.fn(() => 'nuevo-uuid');
    expect(planDeviceId([LEGACY_DEVICE_ID], generate)).toEqual({ action: 'update', deviceId: 'nuevo-uuid' });
  });

  it('conserva el id real si ya existe', () => {
    const generate = vi.fn(() => 'no-debe-usarse');
    expect(planDeviceId(['uuid-real'], generate)).toEqual({ action: 'keep', deviceId: 'uuid-real' });
    expect(generate).not.toHaveBeenCalled();
  });

  it('si conviven legacy y real, conserva el real', () => {
    const generate = vi.fn(() => 'no-debe-usarse');
    expect(planDeviceId([LEGACY_DEVICE_ID, 'uuid-real'], generate)).toEqual({
      action: 'keep',
      deviceId: 'uuid-real',
    });
  });
});
