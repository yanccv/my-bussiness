import { fechaIsoLocal, redondear, type ResultadoCalculo } from './promociones';

export type TipoVenta = 'credito' | 'contado';

export interface CarritoItem {
  productoId: string;
  productoNombre: string;
  precioUnitario: number;
  cantidad: number;
}

export type Carrito = Record<string, number>;

export interface LineaVenta {
  productoId: string;
  productoNombre: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface PromocionDisponible {
  promocionId: string;
  nombre: string;
  calculo: ResultadoCalculo;
}

export interface RepartoPromocion {
  productoId: string;
  unidadesCubiertas: number;
  montoPromocional: number;
  precioUnitarioEfectivo: number;
}

export interface PromocionEnCarrito extends PromocionDisponible {
  reparto: RepartoPromocion[];
  subtotal: number;
}

export interface LineaResumen extends LineaVenta {
  precioNormal: number;
  totalNormal: number;
  unidadesPromocion: number;
  unidadesLista: number;
  totalPromocion: number;
  totalLista: number;
  promociones: PromocionEnCarrito[];
}

export interface ResumenVenta {
  lineas: LineaResumen[];
  total: number;
  totalNormal: number;
  ahorro: number;
  unidadesGratis: number;
}

export interface OpcionesResumen {
  usarPromocion: Record<string, boolean>;
}

function cantidadesPorProducto(items: CarritoItem[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of items) {
    if (item.cantidad <= 0) continue;
    map.set(item.productoId, (map.get(item.productoId) ?? 0) + item.cantidad);
  }
  return map;
}

/**
 * Una promoción es aplicable si el carrito contiene todas las líneas del
 * paquete. Se aplica por múltiplos completos del paquete: si el paquete es
 * "2 por 5000" y lleva 4 unidades, se aplican 2 paquetes (2×5000). Las unidades
 * que no formen un paquete completo se cobran a precio de lista.
 */
export function promocionesAplicables(
  items: CarritoItem[],
  disponibles: Record<string, PromocionDisponible>,
): PromocionEnCarrito[] {
  const enCarrito = cantidadesPorProducto(items);
  const aplicables: PromocionEnCarrito[] = [];

  for (const promo of Object.values(disponibles)) {
    const lineas = promo.calculo.lineas;
    if (lineas.length === 0) continue;

    let paquetes = Number.POSITIVE_INFINITY;
    for (const linea of lineas) {
      const disponible = enCarrito.get(linea.productoId) ?? 0;
      if (disponible < linea.cantidad) {
        paquetes = 0;
        break;
      }
      paquetes = Math.min(paquetes, Math.floor(disponible / linea.cantidad));
    }
    if (!Number.isFinite(paquetes) || paquetes < 1) continue;

    const lineasEscaladas = lineas.map((linea) => ({
      productoId: linea.productoId,
      productoNombre: linea.productoNombre,
      cantidad: redondear(linea.cantidad * paquetes),
      precioUnitario: linea.precioUnitario,
      subtotal: redondear(linea.cantidad * paquetes * linea.precioUnitario),
    }));

    const precioPromocionalTotal = redondear(promo.calculo.precioPromocional * paquetes);
    const precioListaEscalado = redondear(lineasEscaladas.reduce((acc, l) => acc + l.subtotal, 0));

    let acumulado = 0;
    const repartoFinal: RepartoPromocion[] = lineasEscaladas.map((linea, indice) => {
      const lineaOriginal = lineas.find((l) => l.productoId === linea.productoId);
      const unidadesCubiertas = redondear((lineaOriginal?.cantidad ?? 0) * paquetes);
      // Un paquete sin precio de lista se cobra en cero, nunca mas: la promo
      // no puede inventar un precio mayor al de lista.
      const monto =
        precioListaEscalado <= 0
          ? 0
          : indice === lineasEscaladas.length - 1
            ? redondear(precioPromocionalTotal - acumulado)
            : redondear((precioPromocionalTotal * linea.subtotal) / precioListaEscalado);
      acumulado = redondear(acumulado + monto);
      return {
        productoId: linea.productoId,
        unidadesCubiertas,
        montoPromocional: monto,
        precioUnitarioEfectivo: unidadesCubiertas > 0 ? redondear(monto / unidadesCubiertas) : 0,
      };
    });

    const subtotal = redondear(repartoFinal.reduce((acc, r) => acc + r.montoPromocional, 0));
    aplicables.push({ ...promo, reparto: repartoFinal, subtotal });
  }

  return aplicables;
}

export function calcularVenta(
  items: CarritoItem[],
  opciones: OpcionesResumen,
  disponibles: Record<string, PromocionDisponible>,
): ResumenVenta {
  const activadas = promocionesAplicables(items, disponibles).filter(
    (p) => opciones.usarPromocion[p.promocionId] === true,
  );

  const lineas: LineaResumen[] = [];

  for (const item of items) {
    const cantidad = redondear(item.cantidad);
    if (cantidad <= 0) continue;

    const queCubren = activadas.filter((p) => p.reparto.some((r) => r.productoId === item.productoId));
    const precioNormal = item.precioUnitario;

    let unidadesRestantes = cantidad;
    let totalPromocion = 0;
    const detalle: { promo: PromocionEnCarrito; unidades: number; monto: number }[] = [];

    for (const promo of queCubren) {
      if (unidadesRestantes <= 0) break;
      const parte = promo.reparto.find((r) => r.productoId === item.productoId);
      if (!parte || parte.unidadesCubiertas <= 0) continue;
      const unidades = Math.min(unidadesRestantes, parte.unidadesCubiertas);
      const monto = redondear(parte.precioUnitarioEfectivo * unidades);
      unidadesRestantes = redondear(unidadesRestantes - unidades);
      totalPromocion = redondear(totalPromocion + monto);
      detalle.push({ promo, unidades, monto });
    }

    const unidadesLista = unidadesRestantes;
    const totalLista = redondear(unidadesLista * precioNormal);
    const subtotal = redondear(totalPromocion + totalLista);

    lineas.push({
      productoId: item.productoId,
      productoNombre: item.productoNombre,
      cantidad,
      precioUnitario: redondear(precioNormal),
      subtotal,
      precioNormal,
      totalNormal: redondear(cantidad * precioNormal),
      unidadesPromocion: redondear(cantidad - unidadesLista),
      unidadesLista,
      totalPromocion,
      totalLista,
      promociones: detalle.map((d) => d.promo),
    });
  }

  const total = redondear(lineas.reduce((acc, l) => acc + l.subtotal, 0));
  const totalNormal = redondear(lineas.reduce((acc, l) => acc + l.totalNormal, 0));
  const unidadesGratis = redondear(activadas.reduce((acc, p) => acc + p.calculo.unidadesGratis, 0));

  return {
    lineas,
    total,
    totalNormal,
    ahorro: redondear(Math.max(0, totalNormal - total)),
    unidadesGratis,
  };
}

/**
 * `ventas.estado` sigue el ciclo del cobro, no el tipo de pago: una venta a
 * crédito queda `abierta` hasta que se salda, una de contado ya está `cerrada`.
 * `saldoCliente` solo suma las abiertas, así que escribir siempre `cerrada`
 * haría que el saldo del cliente fuera siempre 0.
 */
export type EstadoVenta = 'abierta' | 'cerrada' | 'anulada';

export function estadoVenta(tipo: TipoVenta): EstadoVenta {
  return tipo === 'credito' ? 'abierta' : 'cerrada';
}

export function saldoVenta(tipo: TipoVenta, total: number): number {
  return tipo === 'credito' ? total : 0;
}

/** Tolerancia para absorber redondeos de punto flotante al cobrar. */
export const TOLERANCIA_PAGO = 0.005;

/**
 * Saldo inicial de una venta recién creada. A crédito descuenta el abono inicial
 * (nunca negativo); a contado el saldo es 0.
 */
export function saldoInicial(tipo: TipoVenta, total: number, abono = 0): number {
  if (tipo !== 'credito') return 0;
  return Math.max(0, redondear(total - abono));
}

/**
 * Estado a partir del saldo pendiente: a contado siempre cierra; a credito solo
 * cuando no queda deuda. Lo usan el receptor del sync y las reparaciones, que no
 * tienen el payload original pero si el libro de pagos.
 */
export function estadoDesdeSaldo(tipo: TipoVenta, saldo: number): EstadoVenta {
  if (tipo !== 'credito') return 'cerrada';
  return saldo <= TOLERANCIA_PAGO ? 'cerrada' : 'abierta';
}

/**
 * Estado inicial: contado cierra; crédito queda abierta salvo que el abono cubra
 * el total (entonces cerrada).
 */
export function estadoInicial(tipo: TipoVenta, total: number, abono = 0): EstadoVenta {
  return estadoDesdeSaldo(tipo, saldoInicial(tipo, total, abono));
}

/** Un crédito pagado del todo el mismo día de la venta pasa a ser contado. */
export function debeConvertirAContado(
  tipo: string,
  fechaVentaIso: string,
  fechaPagoIso: string,
  saldoNuevo: number,
): boolean {
  return (
    tipo === 'credito' &&
    saldoNuevo <= TOLERANCIA_PAGO &&
    fechaIsoLocal(new Date(fechaVentaIso)) === fechaIsoLocal(new Date(fechaPagoIso))
  );
}

export interface VentaParaPagado {
  tipo: string;
  total: number;
  pagosSum: number;
  estado?: string;
}

/**
 * Monto pagado de una venta para reportes. Las de contado ya están pagadas por
 * su total aunque no tengan filas en `pagos`; a crédito se cuenta el libro de
 * abonos y, si está cerrada, se toma el total para que "pagado" cuadre con
 * "vendido" aun cuando haya redondeos.
 */
export function pagadoDeVenta(venta: VentaParaPagado): number {
  if (venta.tipo !== 'credito' || venta.estado === 'cerrada') return venta.total;
  return redondear(venta.pagosSum);
}

export function itemsDesdeCarrito(
  carrito: Carrito,
  catalogo: Map<string, { nombre: string; precio: number }>,
): CarritoItem[] {
  const items: CarritoItem[] = [];
  for (const [productoId, cantidad] of Object.entries(carrito)) {
    if (cantidad <= 0) continue;
    const producto = catalogo.get(productoId);
    if (!producto) continue;
    items.push({ productoId, productoNombre: producto.nombre, precioUnitario: producto.precio, cantidad });
  }
  return items;
}

/**
 * Clave de una unidad del carrito. El carrito es único para toda la pantalla, así
 * que las unidades de dos clientes que comparten producto no deben mezclarse.
 * El separador `|` no puede aparecer en los ids, que son UUID o nanoid.
 */
export function claveLinea(clienteId: string, productoId: string): string {
  return `${clienteId}|${productoId}`;
}

/** Extrae las unidades de un cliente, con las claves ya en forma de productoId. */
export function carritoDeCliente(carrito: Carrito, clienteId: string): Carrito {
  const prefijo = `${clienteId}|`;
  const propio: Carrito = {};
  for (const [clave, cantidad] of Object.entries(carrito)) {
    if (!clave.startsWith(prefijo)) continue;
    propio[clave.slice(prefijo.length)] = cantidad;
  }
  return propio;
}

export function unidadesCarrito(carrito: Carrito): number {
  return Object.values(carrito).reduce((acc, n) => acc + (n > 0 ? n : 0), 0);
}

/**
 * Stock resultante tras vender las lineas indicadas (se resta la cantidad de cada
 * una). Puede quedar negativo: el flujo avisa pero permite confirmar.
 */
export function stockTrasVender(
  stockActual: Record<string, number>,
  lineas: { productoId: string; cantidad: number }[],
): Record<string, number> {
  const resultado: Record<string, number> = { ...stockActual };
  for (const linea of lineas) {
    resultado[linea.productoId] = (resultado[linea.productoId] ?? 0) - linea.cantidad;
  }
  return resultado;
}
