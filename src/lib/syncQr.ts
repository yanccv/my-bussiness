export interface PayloadQrSync {
  h: string;
  p: number;
  d: string;
  v: number;
}

export const QR_SYNC_VERSION = 1;

function esIPv4(valor: string): boolean {
  const partes = valor.split('.');
  if (partes.length !== 4) return false;
  return partes.every((parte) => /^\d{1,3}$/.test(parte) && Number(parte) <= 255);
}

export function crearPayloadQr(host: string, port: number, deviceId: string): string {
  const payload: PayloadQrSync = { h: host, p: port, d: deviceId, v: QR_SYNC_VERSION };
  return JSON.stringify(payload);
}

export function parsearPayloadQr(texto: string): PayloadQrSync | null {
  try {
    const obj = JSON.parse(texto) as Record<string, unknown>;
    if (!obj || typeof obj !== 'object') return null;
    const { h, p, d, v } = obj;
    if (typeof h !== 'string' || !esIPv4(h)) return null;
    if (typeof p !== 'number' || !Number.isInteger(p) || p < 1 || p > 65535) return null;
    if (typeof d !== 'string' || d.length === 0) return null;
    if (v !== QR_SYNC_VERSION) return null;
    return { h, p, d, v };
  } catch {
    return null;
  }
}
