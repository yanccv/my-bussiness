import { fechaIsoLocal, redondear } from './promociones';
import type { TipoGasto } from './gastos';
import type { TipoVenta } from './ventas';

export interface LineaReporte {
  productoId: string;
  productoNombre: string;
  cantidad: number;
  monto: number;
}

export interface VentaParaReporte {
  tipo: TipoVenta;
  total: number;
  fecha_venta: string;
  lineas: LineaReporte[];
}

export interface ProductoAgrupado {
  productoId: string;
  nombre: string;
  cantidad: number;
  monto: number;
  contado: number;
  credito: number;
}

export interface CeldaDia {
  cantidad: number;
  monto: number;
}

export interface FilaProducto {
  productoId: string;
  nombre: string;
  cantidad: number;
  monto: number;
  porDia: Record<number, CeldaDia>;
}

export interface TotalDia {
  cantidad: number;
  monto: number;
  contado: number;
  credito: number;
}

export interface ResumenDiario {
  fecha: string;
  total: number;
  totalContado: number;
  totalCredito: number;
  cantidadVentas: number;
  productos: ProductoAgrupado[];
}

export interface ResumenMensual {
  anio: number;
  mes: number;
  diasEnMes: number;
  total: number;
  totalContado: number;
  totalCredito: number;
  cantidadVentas: number;
  productos: FilaProducto[];
  totalesPorDia: Record<number, TotalDia>;
}

export interface GastoParaReporte {
  tipo: TipoGasto;
  monto: number;
  fecha_gasto: string;
}

export interface ResumenGastos {
  total: number;
  totalProducto: number;
  totalMateriaPrima: number;
  cantidad: number;
}

export interface PagoParaReporte {
  monto: number;
  fecha_pago: string;
  fecha_venta?: string;
  venta_id?: string;
  cliente_nombre?: string;
  venta_total?: number;
  lineas?: LineaReporte[];
}

export interface FacturaPagada {
  ventaId: string;
  clienteNombre: string;
  fechaVenta: string;
  monto: number;
  totalVenta: number;
  lineas: LineaReporte[];
}

export interface ResumenPagos {
  total: number;
  cantidad: number;
  delDia: number;
  anteriores: number;
  cantidadDelDia: number;
  cantidadAnteriores: number;
}

export interface RangoUtc {
  desde: string;
  hasta: string;
}

/** Día local ('YYYY-MM-DD') al que pertenece una fecha ISO8601 UTC. */
export function claveDia(fechaIso: string): string {
  return fechaIsoLocal(new Date(fechaIso));
}

export function diasDelMes(anio: number, mes: number): number {
  return new Date(anio, mes, 0).getDate();
}

function ordenarProductos<T extends { nombre: string; cantidad: number; monto: number }>(filas: T[]): T[] {
  return filas.sort(
    (a, b) => b.monto - a.monto || b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre),
  );
}

export function resumenDiario(ventas: VentaParaReporte[], fecha: string): ResumenDiario {
  const delDia = ventas.filter((v) => claveDia(v.fecha_venta) === fecha);
  const acumulado = new Map<string, ProductoAgrupado>();

  let total = 0;
  let totalContado = 0;
  let totalCredito = 0;

  for (const venta of delDia) {
    total = redondear(total + venta.total);
    if (venta.tipo === 'contado') totalContado = redondear(totalContado + venta.total);
    else totalCredito = redondear(totalCredito + venta.total);

    for (const linea of venta.lineas) {
      const actual = acumulado.get(linea.productoId);
      if (actual) {
        actual.cantidad = redondear(actual.cantidad + linea.cantidad);
        actual.monto = redondear(actual.monto + linea.monto);
        if (venta.tipo === 'contado') actual.contado = redondear(actual.contado + linea.monto);
        else actual.credito = redondear(actual.credito + linea.monto);
      } else {
        acumulado.set(linea.productoId, {
          productoId: linea.productoId,
          nombre: linea.productoNombre,
          cantidad: redondear(linea.cantidad),
          monto: redondear(linea.monto),
          contado: venta.tipo === 'contado' ? redondear(linea.monto) : 0,
          credito: venta.tipo === 'credito' ? redondear(linea.monto) : 0,
        });
      }
    }
  }

  return {
    fecha,
    total,
    totalContado,
    totalCredito,
    cantidadVentas: delDia.length,
    productos: ordenarProductos([...acumulado.values()]),
  };
}

/** Total de gastos de un periodo con desglose por tipo (`producto` | `materia_prima`). */
export function resumenGastos(gastos: GastoParaReporte[]): ResumenGastos {
  let total = 0;
  let totalProducto = 0;
  let totalMateriaPrima = 0;

  for (const gasto of gastos) {
    total = redondear(total + gasto.monto);
    if (gasto.tipo === 'producto') totalProducto = redondear(totalProducto + gasto.monto);
    else if (gasto.tipo === 'materia_prima') totalMateriaPrima = redondear(totalMateriaPrima + gasto.monto);
  }

  return { total, totalProducto, totalMateriaPrima, cantidad: gastos.length };
}

/** Facturas con cobros recibidos en el día, separadas por fecha de la venta. */
export function facturasPagadas(
  pagos: PagoParaReporte[],
  fecha: string,
): { delDia: FacturaPagada[]; anteriores: FacturaPagada[] } {
  const delDia: FacturaPagada[] = [];
  const anteriores: FacturaPagada[] = [];

  for (const pago of pagos) {
    const factura: FacturaPagada = {
      ventaId: pago.venta_id ?? '',
      clienteNombre: pago.cliente_nombre ?? 'Cliente',
      fechaVenta: pago.fecha_venta ?? pago.fecha_pago,
      monto: pago.monto,
      totalVenta: pago.venta_total ?? 0,
      lineas: pago.lineas ?? [],
    };
    if (claveDia(factura.fechaVenta) === fecha) delDia.push(factura);
    else anteriores.push(factura);
  }

  return { delDia, anteriores };
}

/** Montos por producto de las facturas anteriores cobradas en el día. */
export function productosDeFacturasCobradas(
  pagos: PagoParaReporte[],
  fecha: string,
): ProductoCobrado[] {
  const acumulado = new Map<string, ProductoCobrado>();
  const vistas = new Set<string>();

  for (const factura of facturasPagadas(pagos, fecha).anteriores) {
    if (vistas.has(factura.ventaId)) continue;
    vistas.add(factura.ventaId);
    for (const linea of factura.lineas) {
      const actual = acumulado.get(linea.productoId);
      if (actual) {
        actual.cantidad += linea.cantidad;
        actual.monto += linea.monto;
      } else {
        acumulado.set(linea.productoId, {
          productoId: linea.productoId,
          nombre: linea.productoNombre,
          cantidad: linea.cantidad,
          monto: linea.monto,
        });
      }
    }
  }

  return [...acumulado.values()].sort((a, b) => b.monto - a.monto || a.nombre.localeCompare(b.nombre));
}

export interface ProductoCobrado {
  productoId: string;
  nombre: string;
  cantidad: number;
  monto: number;
}

/**
 * Cobros (abonos/pagos recibidos) del periodo. Con `fecha` (día local
 * 'YYYY-MM-DD') separa lo cobrado de ventas del propio día de lo cobrado a
 * ventas anteriores; sin fecha, todo se considera del día (reporte mensual).
 */
export function resumenPagos(pagos: PagoParaReporte[], fecha?: string): ResumenPagos {
  let total = 0;
  let delDia = 0;
  let anteriores = 0;
  let cantidadDelDia = 0;
  let cantidadAnteriores = 0;

  for (const pago of pagos) {
    total = redondear(total + pago.monto);
    const esDelDia = !fecha || !pago.fecha_venta || claveDia(pago.fecha_venta) === fecha;
    if (esDelDia) {
      delDia = redondear(delDia + pago.monto);
      cantidadDelDia += 1;
    } else {
      anteriores = redondear(anteriores + pago.monto);
      cantidadAnteriores += 1;
    }
  }

  return { total, cantidad: pagos.length, delDia, anteriores, cantidadDelDia, cantidadAnteriores };
}

export function resumenMensual(ventas: VentaParaReporte[], anio: number, mes: number): ResumenMensual {
  const dias = diasDelMes(anio, mes);
  const delMes = ventas.filter((v) => {
    const d = new Date(v.fecha_venta);
    return d.getFullYear() === anio && d.getMonth() + 1 === mes;
  });

  const totalesPorDia: Record<number, TotalDia> = {};
  for (let dia = 1; dia <= dias; dia++) {
    totalesPorDia[dia] = { cantidad: 0, monto: 0, contado: 0, credito: 0 };
  }

  const acumulado = new Map<string, FilaProducto>();
  let total = 0;
  let totalContado = 0;
  let totalCredito = 0;

  for (const venta of delMes) {
    const dia = new Date(venta.fecha_venta).getDate();
    const totalDia = totalesPorDia[dia];

    totalDia.monto = redondear(totalDia.monto + venta.total);
    if (venta.tipo === 'contado') totalDia.contado = redondear(totalDia.contado + venta.total);
    else totalDia.credito = redondear(totalDia.credito + venta.total);

    total = redondear(total + venta.total);
    if (venta.tipo === 'contado') totalContado = redondear(totalContado + venta.total);
    else totalCredito = redondear(totalCredito + venta.total);

    for (const linea of venta.lineas) {
      totalDia.cantidad = redondear(totalDia.cantidad + linea.cantidad);

      let fila = acumulado.get(linea.productoId);
      if (!fila) {
        fila = { productoId: linea.productoId, nombre: linea.productoNombre, cantidad: 0, monto: 0, porDia: {} };
        acumulado.set(linea.productoId, fila);
      }
      fila.cantidad = redondear(fila.cantidad + linea.cantidad);
      fila.monto = redondear(fila.monto + linea.monto);

      const celda = fila.porDia[dia] ?? { cantidad: 0, monto: 0 };
      celda.cantidad = redondear(celda.cantidad + linea.cantidad);
      celda.monto = redondear(celda.monto + linea.monto);
      fila.porDia[dia] = celda;
    }
  }

  return {
    anio,
    mes,
    diasEnMes: dias,
    total,
    totalContado,
    totalCredito,
    cantidadVentas: delMes.length,
    productos: ordenarProductos([...acumulado.values()]),
    totalesPorDia,
  };
}

/** Rango UTC [desde, hasta) que cubre un día local 'YYYY-MM-DD'. */
export function rangoDiaUtc(fecha: string): RangoUtc {
  const [y, m, d] = fecha.split('-').map(Number);
  return {
    desde: new Date(y, m - 1, d, 0, 0, 0, 0).toISOString(),
    hasta: new Date(y, m - 1, d + 1, 0, 0, 0, 0).toISOString(),
  };
}

/** Rango UTC [desde, hasta) que cubre un mes local (mes 1..12). */
export function rangoMesUtc(anio: number, mes: number): RangoUtc {
  return {
    desde: new Date(anio, mes - 1, 1, 0, 0, 0, 0).toISOString(),
    hasta: new Date(anio, mes, 1, 0, 0, 0, 0).toISOString(),
  };
}
