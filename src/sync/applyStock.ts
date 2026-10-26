import { eq, sql } from 'drizzle-orm';
import type { AppDatabase } from '@/db/client';
import { productos } from '@/db/schema';
import { nowIsoUtc } from '@/repositories/base';

export function deltaStockVenta(lineas: { producto_id: string; cantidad: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lineas) {
    if (!l.producto_id || !l.cantidad) continue;
    m.set(l.producto_id, (m.get(l.producto_id) ?? 0) - l.cantidad);
  }
  return m;
}

export function deltaStockReposicion(lineas: { producto_id: string; cantidad: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lineas) {
    if (!l.producto_id || !l.cantidad) continue;
    m.set(l.producto_id, (m.get(l.producto_id) ?? 0) + l.cantidad);
  }
  return m;
}

export function deltaStockPerdida(lineas: { producto_id: string; cantidad: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lineas) {
    if (!l.producto_id || !l.cantidad) continue;
    m.set(l.producto_id, (m.get(l.producto_id) ?? 0) - l.cantidad);
  }
  return m;
}

export function deltaStockPerdidaDelete(lineas: { producto_id: string; cantidad: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lineas) {
    if (!l.producto_id || !l.cantidad) continue;
    m.set(l.producto_id, (m.get(l.producto_id) ?? 0) + l.cantidad);
  }
  return m;
}

export function deltaStockGasto(payload: any): Map<string, number> {
  const m = new Map<string, number>();
  if (payload?.tipo === 'producto' && payload.producto_id && payload.unidades) {
    m.set(payload.producto_id, (m.get(payload.producto_id) ?? 0) + payload.unidades);
  }
  return m;
}

export function deltaStockGastoDelete(payload: any): Map<string, number> {
  const m = new Map<string, number>();
  if (payload?.tipo === 'producto' && payload.producto_id && payload.unidades) {
    m.set(payload.producto_id, (m.get(payload.producto_id) ?? 0) - payload.unidades);
  }
  return m;
}

export function deltaStockVentaDelete(lineas: { producto_id: string; cantidad: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lineas) {
    if (!l.producto_id || !l.cantidad) continue;
    m.set(l.producto_id, (m.get(l.producto_id) ?? 0) + l.cantidad);
  }
  return m;
}

export function deltaStockReposicionDelete(lineas: { producto_id: string; cantidad: number }[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of lineas) {
    if (!l.producto_id || !l.cantidad) continue;
    m.set(l.producto_id, (m.get(l.producto_id) ?? 0) - l.cantidad);
  }
  return m;
}

export function applyStockDeltas(db: AppDatabase, deltas: Map<string, number>, at = nowIsoUtc()): void {
  for (const [pid, d] of deltas) {
    if (Math.abs(d) < 1e-9) continue;
    db.update(productos)
      .set({ stock: sql`${productos.stock} + ${d}`, updated_at: at })
      .where(eq(productos.id, pid))
      .run();
  }
}
