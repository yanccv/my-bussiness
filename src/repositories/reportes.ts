import { and, eq, gte, inArray, isNull, lt, ne, sql } from 'drizzle-orm';
import { getDb } from '@/db/client';
import { clientes, gastos, pagos, productos, venta_lineas, ventas } from '@/db/schema';
import type { GastoParaReporte, LineaReporte, PagoParaReporte, VentaParaReporte } from '@/services/reportes';
import type { TipoGasto } from '@/services/gastos';
import type { TipoVenta } from '@/services/ventas';

/**
 * Ventas no anuladas dentro de [desdeIso, hastaIso), con sus líneas y el nombre
 * de producto a mostrar (`nombre_corto` si existe). Solo lectura.
 */
export async function ventasParaReporte(desdeIso: string, hastaIso: string): Promise<VentaParaReporte[]> {
  const db = getDb();
  const filas = await db
    .select({
      id: ventas.id,
      tipo: ventas.tipo,
      total: ventas.total,
      fecha_venta: ventas.fecha_venta,
    })
    .from(ventas)
    .where(
      and(
        gte(ventas.fecha_venta, desdeIso),
        lt(ventas.fecha_venta, hastaIso),
        ne(ventas.estado, 'anulada'),
        isNull(ventas.deleted_at),
      ),
    )
    .orderBy(ventas.fecha_venta);

  if (filas.length === 0) return [];

  const ids = filas.map((f) => f.id);
  const lineas = await db
    .select({
      venta_id: venta_lineas.venta_id,
      producto_id: venta_lineas.producto_id,
      cantidad: venta_lineas.cantidad,
      subtotal: venta_lineas.subtotal,
      nombre: sql<string>`COALESCE(${productos.nombre_corto}, ${productos.nombre})`,
    })
    .from(venta_lineas)
    .leftJoin(productos, eq(productos.id, venta_lineas.producto_id))
    .where(and(inArray(venta_lineas.venta_id, ids), isNull(venta_lineas.deleted_at)));

  const porVenta = new Map<string, LineaReporte[]>();
  for (const linea of lineas) {
    const lista = porVenta.get(linea.venta_id) ?? [];
    lista.push({
      productoId: linea.producto_id,
      productoNombre: linea.nombre ?? 'Producto eliminado',
      cantidad: linea.cantidad,
      monto: linea.subtotal,
    });
    porVenta.set(linea.venta_id, lista);
  }

  return filas.map((f) => ({
    tipo: f.tipo as TipoVenta,
    total: f.total,
    fecha_venta: f.fecha_venta,
    lineas: porVenta.get(f.id) ?? [],
  }));
}

/**
 * Gastos no anulados dentro de [desdeIso, hastaIso) para los reportes.
 * Solo lectura.
 */
export async function gastosParaReporte(desdeIso: string, hastaIso: string): Promise<GastoParaReporte[]> {
  const db = getDb();
  const filas = await db
    .select({
      tipo: gastos.tipo,
      monto: gastos.monto,
      fecha_gasto: gastos.fecha_gasto,
    })
    .from(gastos)
    .where(
      and(
        gte(gastos.fecha_gasto, desdeIso),
        lt(gastos.fecha_gasto, hastaIso),
        isNull(gastos.deleted_at),
      ),
    )
    .orderBy(gastos.fecha_gasto);

  return filas.map((f) => ({
    tipo: f.tipo as TipoGasto,
    monto: f.monto,
    fecha_gasto: f.fecha_gasto,
  }));
}

/**
 * Cobros (pagos/abonos no anulados) dentro de [desdeIso, hastaIso). Excluye
 * pagos de ventas anuladas. Solo lectura.
 */
export async function pagosParaReporte(desdeIso: string, hastaIso: string): Promise<PagoParaReporte[]> {
  const db = getDb();
  const filas = await db
    .select({
      monto: pagos.monto,
      fecha_pago: pagos.fecha_pago,
      fecha_venta: ventas.fecha_venta,
      venta_id: ventas.id,
      cliente_nombre: clientes.nombre,
      venta_total: ventas.total,
    })
    .from(pagos)
    .innerJoin(ventas, eq(ventas.id, pagos.venta_id))
    .innerJoin(clientes, eq(clientes.id, ventas.cliente_id))
    .where(
      and(
        gte(pagos.fecha_pago, desdeIso),
        lt(pagos.fecha_pago, hastaIso),
        isNull(pagos.deleted_at),
        ne(ventas.estado, 'anulada'),
      ),
    )
    .orderBy(pagos.fecha_pago);

  if (filas.length === 0) return [];

  const ids = [...new Set(filas.map((f) => f.venta_id))];
  const lineas = await db
    .select({
      venta_id: venta_lineas.venta_id,
      producto_id: venta_lineas.producto_id,
      cantidad: venta_lineas.cantidad,
      subtotal: venta_lineas.subtotal,
      nombre: sql<string>`COALESCE(${productos.nombre_corto}, ${productos.nombre})`,
    })
    .from(venta_lineas)
    .leftJoin(productos, eq(productos.id, venta_lineas.producto_id))
    .where(and(inArray(venta_lineas.venta_id, ids), isNull(venta_lineas.deleted_at)));

  const porVenta = new Map<string, LineaReporte[]>();
  for (const linea of lineas) {
    const lista = porVenta.get(linea.venta_id) ?? [];
    lista.push({
      productoId: linea.producto_id,
      productoNombre: linea.nombre ?? 'Producto eliminado',
      cantidad: linea.cantidad,
      monto: linea.subtotal,
    });
    porVenta.set(linea.venta_id, lista);
  }

  return filas.map((f) => ({
    monto: f.monto,
    fecha_pago: f.fecha_pago,
    fecha_venta: f.fecha_venta,
    venta_id: f.venta_id,
    cliente_nombre: f.cliente_nombre,
    venta_total: f.venta_total,
    lineas: porVenta.get(f.venta_id) ?? [],
  }));
}
