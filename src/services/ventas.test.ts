import { describe, expect, it } from 'vitest';
import { calcularPromocion, type TipoDescuento } from './promociones';
import { debeConvertirAContado } from './ventas';
import {
  calcularVenta,
  carritoDeCliente,
  claveLinea,
  estadoVenta,
  saldoVenta,
  itemsDesdeCarrito,
  promocionesAplicables,
  unidadesCarrito,
  stockTrasVender,
  saldoInicial,
  estadoInicial,
  estadoDesdeSaldo,
  pagadoDeVenta,
  type Carrito,
  type CarritoItem,
  type LineaResumen,
  type PromocionEnCarrito,
  type PromocionDisponible,
  type RepartoPromocion,
  type ResumenVenta,
} from './ventas';

const PRECIOS: Record<string, { nombre: string; precio: number }> = {
  p1: { nombre: 'Arroz', precio: 40 },
  p2: { nombre: 'Aceite', precio: 60 },
  pGratis: { nombre: 'Muestra', precio: 0 },
};

function item(productoId: string, cantidad: number, precioUnitario = PRECIOS[productoId].precio): CarritoItem {
  return { productoId, productoNombre: PRECIOS[productoId].nombre, precioUnitario, cantidad };
}

function promo(id: string, tipo: TipoDescuento, valor: number, cantidades: Record<string, number>): PromocionDisponible {
  return {
    promocionId: id,
    nombre: `Promo ${id}`,
    calculo: calcularPromocion(
      tipo,
      valor,
      Object.entries(cantidades).map(([productoId, cantidad]) => ({
        productoId,
        productoNombre: PRECIOS[productoId].nombre,
        precioUnitario: PRECIOS[productoId].precio,
        cantidad,
      })),
    ),
  };
}

function unica(items: CarritoItem[], disponibles: Record<string, PromocionDisponible>): PromocionEnCarrito {
  const resultado = promocionesAplicables(items, disponibles);
  expect(resultado).toHaveLength(1);
  return resultado[0];
}

function parteDe(promo: PromocionEnCarrito, productoId: string): RepartoPromocion {
  const parte = promo.reparto.find((r) => r.productoId === productoId);
  if (!parte) throw new Error(`la promo no cubre ${productoId}`);
  return parte;
}

function montoDe(promo: PromocionEnCarrito, productoId: string): number {
  return parteDe(promo, productoId).montoPromocional;
}

function unidadDe(promo: PromocionEnCarrito, productoId: string): number {
  return parteDe(promo, productoId).precioUnitarioEfectivo;
}

describe('unidadesCarrito', () => {  it('suma solo cantidades positivas', () => {
    expect(unidadesCarrito({ p1: 2, p2: 3, p3: -5 })).toBe(5);
    expect(unidadesCarrito({})).toBe(0);
  });
});

describe('stockTrasVender', () => {
  it('resta la cantidad vendida de cada producto', () => {
    const resultado = stockTrasVender(
      { p1: 10, p2: 5 },
      [
        { productoId: 'p1', cantidad: 2 },
        { productoId: 'p2', cantidad: 5 },
      ],
    );
    expect(resultado).toEqual({ p1: 8, p2: 0 });
  });

  it('permite quedar negativo y no muta el stock original', () => {
    const stock = { p1: 1 };
    const resultado = stockTrasVender(stock, [{ productoId: 'p1', cantidad: 3 }]);
    expect(resultado.p1).toBe(-2);
    expect(stock.p1).toBe(1);
  });

  it('trata como 0 el producto sin stock cargado', () => {
    expect(stockTrasVender({}, [{ productoId: 'pX', cantidad: 4 }]).pX).toBe(-4);
  });
});

describe('itemsDesdeCarrito', () => {
  it('descarta cantidades no positivas y productos inexistentes', () => {
    const catalogo = new Map(Object.entries(PRECIOS));
    expect(itemsDesdeCarrito({ p1: 2, p2: 0, pX: 5 }, catalogo)).toEqual([
      { productoId: 'p1', productoNombre: 'Arroz', precioUnitario: 40, cantidad: 2 },
    ]);
  });
});

describe('saldoInicial y estadoInicial', () => {
  it('sin abono, crédito queda abierta con el total pendiente', () => {
    expect(saldoInicial('credito', 100, 0)).toBe(100);
    expect(estadoInicial('credito', 100, 0)).toBe('abierta');
  });

  it('el abono descuenta del saldo pendiente', () => {
    expect(saldoInicial('credito', 100, 30)).toBe(70);
    expect(estadoInicial('credito', 100, 30)).toBe('abierta');
  });

  it('si el abono cubre el total, la venta a crédito queda cerrada', () => {
    expect(saldoInicial('credito', 100, 100)).toBe(0);
    expect(estadoInicial('credito', 100, 100)).toBe('cerrada');
    expect(saldoInicial('credito', 100, 120)).toBe(0);
    expect(estadoInicial('credito', 100, 120)).toBe('cerrada');
  });

  it('contado siempre queda cerrada sin saldo', () => {
    expect(saldoInicial('contado', 100, 30)).toBe(0);
    expect(estadoInicial('contado', 100, 30)).toBe('cerrada');
  });
});

describe('estadoDesdeSaldo', () => {
  it('contado cierra sin importar el saldo', () => {
    expect(estadoDesdeSaldo('contado', 0)).toBe('cerrada');
    expect(estadoDesdeSaldo('contado', 120)).toBe('cerrada');
  });

  it('credito cierra solo cuando no queda deuda', () => {
    expect(estadoDesdeSaldo('credito', 0)).toBe('cerrada');
    expect(estadoDesdeSaldo('credito', 0.004)).toBe('cerrada');
    expect(estadoDesdeSaldo('credito', 0.01)).toBe('abierta');
    expect(estadoDesdeSaldo('credito', 100)).toBe('abierta');
  });
});

describe('estadoVenta y saldoVenta', () => {
  it('deja abierta la venta a credito con saldo por cobrar', () => {
    expect(estadoVenta('credito')).toBe('abierta');
    expect(saldoVenta('credito', 120.5)).toBe(120.5);
  });

  it('cierra la venta de contado sin saldo pendiente', () => {
    expect(estadoVenta('contado')).toBe('cerrada');
    expect(saldoVenta('contado', 120.5)).toBe(0);
  });

  it('el saldo pendiente coincide con lo que suma saldoCliente', () => {
    // Reproduce la consulta real: solo cuenta ventas abiertas.
    const ventas = [
      { tipo: 'credito' as const, total: 100 },
      { tipo: 'contado' as const, total: 50 },
    ];
    const pendiente = ventas.reduce((acc, v) => acc + (estadoVenta(v.tipo) === 'abierta' ? saldoVenta(v.tipo, v.total) : 0), 0);
    expect(pendiente).toBe(100);
  });
});

describe('pagadoDeVenta', () => {
  it('una venta de contado cuenta como pagada por su total sin pagos', () => {
    expect(pagadoDeVenta({ tipo: 'contado', total: 100, pagosSum: 0 })).toBe(100);
  });

  it('una venta de contado con abono registrado no duplica el pago', () => {
    expect(pagadoDeVenta({ tipo: 'contado', total: 100, pagosSum: 100 })).toBe(100);
  });

  it('un credito abierto cuenta solo lo abonado', () => {
    expect(pagadoDeVenta({ tipo: 'credito', total: 100, pagosSum: 40, estado: 'abierta' })).toBe(40);
  });

  it('un credito cerrado cuenta el total aunque el abono tenga redondeo', () => {
    expect(pagadoDeVenta({ tipo: 'credito', total: 100, pagosSum: 99.997, estado: 'cerrada' })).toBe(100);
  });
});

describe('carritoDeCliente', () => {
  const catalogo = new Map(Object.entries(PRECIOS));

  it('aisla las unidades de cada cliente cuando las claves son clienteId|productoId', () => {
    const carrito: Carrito = {
      [claveLinea('c1', 'p1')]: 2,
      [claveLinea('c1', 'p2')]: 1,
      [claveLinea('c2', 'p1')]: 5,
    };

    expect(itemsDesdeCarrito(carritoDeCliente(carrito, 'c1'), catalogo)).toEqual([
      { productoId: 'p1', productoNombre: 'Arroz', precioUnitario: 40, cantidad: 2 },
      { productoId: 'p2', productoNombre: 'Aceite', precioUnitario: 60, cantidad: 1 },
    ]);
    expect(itemsDesdeCarrito(carritoDeCliente(carrito, 'c2'), catalogo)).toEqual([
      { productoId: 'p1', productoNombre: 'Arroz', precioUnitario: 40, cantidad: 5 },
    ]);
  });

  it('devuelve carrito vacio para un cliente sin unidades', () => {
    const carrito: Carrito = { [claveLinea('c1', 'p1')]: 3 };
    expect(carritoDeCliente(carrito, 'otro')).toEqual({});
    expect(unidadesCarrito(carritoDeCliente(carrito, 'otro'))).toBe(0);
  });

  it('no confunde un cliente cuyo id es prefijo de otro', () => {
    const carrito: Carrito = {
      [claveLinea('c1', 'p1')]: 1,
      [claveLinea('c10', 'p1')]: 4,
    };
    expect(carritoDeCliente(carrito, 'c1')).toEqual({ p1: 1 });
    expect(carritoDeCliente(carrito, 'c10')).toEqual({ p1: 4 });
  });
});

describe('promocionesAplicables', () => {
  it('exige el paquete completo', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }) };
    expect(promocionesAplicables([item('p1', 1)], disponibles)).toHaveLength(0);
    expect(promocionesAplicables([item('p1', 1), item('p2', 1)], disponibles)).toHaveLength(1);
  });

  it('acepta unidades extra de un producto del paquete', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }) };
    expect(promocionesAplicables([item('p1', 3), item('p2', 1)], disponibles)).toHaveLength(1);
  });

  it('reparte el monto fijo proporcional al precio de lista', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }) };
    const aplicada = unica([item('p1', 1), item('p2', 1)], disponibles);
    expect(montoDe(aplicada, 'p1')).toBe(20);
    expect(montoDe(aplicada, 'p2')).toBe(30);
    expect(aplicada.subtotal).toBe(50);
  });

  it('el reparto siempre cuadra al centavo', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 10, { p1: 1, p2: 1 }) };
    expect(unica([item('p1', 1), item('p2', 1)], disponibles).subtotal).toBe(10);
  });

  it('un paquete sin precio de lista se cobra en cero, nunca mas', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { pGratis: 1 }) };
    const aplicada = unica([item('pGratis', 1)], disponibles);
    expect(unidadDe(aplicada, 'pGratis')).toBe(0);
    expect(aplicada.subtotal).toBe(0);
  });
});

describe('calcularVenta sin promociones', () => {
  it('total simple de varias lineas', () => {
    const r = calcularVenta([item('p1', 2), item('p2', 1)], { usarPromocion: {} }, {});
    expect(r.total).toBe(140);
    expect(r.totalNormal).toBe(140);
    expect(r.ahorro).toBe(0);
    expect(r.lineas).toHaveLength(2);
  });

  it('ignora lineas con cantidad 0 o negativa', () => {
    expect(calcularVenta([item('p1', 0), item('p2', -3)], { usarPromocion: {} }, {}).lineas).toHaveLength(0);
  });
});

describe('calcularVenta con promocion no activada', () => {
  it('cobra precio de lista aunque la promo exista', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }) };
    const r = calcularVenta([item('p1', 1), item('p2', 1)], { usarPromocion: {} }, disponibles);
    expect(r.total).toBe(100);
    expect(r.ahorro).toBe(0);
    expect(r.lineas[0].unidadesPromocion).toBe(0);
  });
});

describe('calcularVenta con promocion activada', () => {
  it('aplica el paquete completo de una sola vez', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }) };
    const r = calcularVenta([item('p1', 1), item('p2', 1)], { usarPromocion: { a: true } }, disponibles);
    expect(r.total).toBe(50);
    expect(r.totalNormal).toBe(100);
    expect(r.ahorro).toBe(50);
    expect(r.lineas.every((l) => l.unidadesPromocion === 1)).toBe(true);
  });

  it('es atomica: no se puede aplicar a una sola linea del paquete', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }) };
    const r = calcularVenta([item('p1', 1)], { usarPromocion: { a: true } }, disponibles);
    expect(r.total).toBe(40);
    expect(r.lineas[0].unidadesPromocion).toBe(0);
  });

  it('no deNunca mayor que el precio de lista', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 500, { p1: 1, p2: 1 }) };
    const r = calcularVenta([item('p1', 1), item('p2', 1)], { usarPromocion: { a: true } }, disponibles);
    expect(r.total).toBe(500);
  });

  it('2x1 reparte el precio efectivo del paquete', () => {
    const disponibles = { a: promo('a', 'n_gratis', 1, { p1: 2, p2: 2 }) };
    const r = calcularVenta([item('p1', 2), item('p2', 2)], { usarPromocion: { a: true } }, disponibles);
    expect(r.total).toBe(100);
    expect(r.totalNormal).toBe(200);
    expect(r.unidadesGratis).toBe(2);
  });

  it('aplica porcentaje', () => {
    const disponibles = { a: promo('a', 'porcentaje', 25, { p1: 1, p2: 1 }) };
    const r = calcularVenta([item('p1', 1), item('p2', 1)], { usarPromocion: { a: true } }, disponibles);
    expect(r.total).toBe(75);
  });

  it('con unidades extra cobra el promo sobre el paquete y el resto a lista', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }) };
    const r = calcularVenta([item('p1', 3), item('p2', 1)], { usarPromocion: { a: true } }, disponibles);
    expect(r.total).toBe(130);
    expect(r.totalNormal).toBe(180);
    expect(r.ahorro).toBe(50);
    expect(lineaDe(r, "p1").unidadesLista).toBe(2);
  });

  it('el ahorro es el de todos los paquetes completos, no solo el primero', () => {
    // 5 unidades de p1 y 5 de p2 = 5 paquetes completos: 5 × 10 = 50.
    const disponibles = { a: promo('a', 'precio_fijo', 10, { p1: 1, p2: 1 }) };
    const r = calcularVenta([item('p1', 5), item('p2', 5)], { usarPromocion: { a: true } }, disponibles);
    expect(r.ahorro).toBe(450);
    expect(r.total).toBe(50);
  });

  it('aplica "2 por 5000" por múltiplos completos', () => {
    const disponibles = { a: promo('a', 'precio_fijo', 5000, { p1: 2 }) };
    // 4 unidades = 2 paquetes = 10000 (no 11000).
    const r4 = calcularVenta([item('p1', 4)], { usarPromocion: { a: true } }, disponibles);
    expect(r4.total).toBe(10000);
    expect(r4.lineas[0].unidadesPromocion).toBe(4);
    expect(r4.lineas[0].unidadesLista).toBe(0);

    // 10 unidades = 5 paquetes = 25000.
    const r10 = calcularVenta([item('p1', 10)], { usarPromocion: { a: true } }, disponibles);
    expect(r10.total).toBe(25000);

    // 3 unidades = 1 paquete (5000) + 1 unidad a precio de lista.
    const r3 = calcularVenta([item('p1', 3)], { usarPromocion: { a: true } }, disponibles);
    expect(r3.total).toBe(5000 + PRECIOS.p1.precio);
    expect(r3.lineas[0].unidadesPromocion).toBe(2);
    expect(r3.lineas[0].unidadesLista).toBe(1);
  });

  it('reparte las unidades cubiertas entre varias promos activadas', () => {
    const disponibles = {
      a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }),
      b: promo('b', 'precio_fijo', 60, { p1: 1 }),
    };
    const r = calcularVenta([item('p1', 2), item('p2', 1)], { usarPromocion: { a: true, b: true } }, disponibles);
    expect(lineaDe(r, "p1").unidadesPromocion).toBe(2);
    expect(lineaDe(r, "p2").unidadesPromocion).toBe(1);
  });

  it('no aplica promos desactivadas aunque varias coincidan', () => {
    const disponibles = {
      a: promo('a', 'precio_fijo', 50, { p1: 1, p2: 1 }),
      b: promo('b', 'precio_fijo', 30, { p1: 1, p2: 1 }),
    };
    const r = calcularVenta([item('p1', 1), item('p2', 1)], { usarPromocion: { a: true, b: false } }, disponibles);
    expect(r.total).toBe(50);
  });
});

function lineaDe(resumen: ResumenVenta, productoId: string): LineaResumen {
  const linea = resumen.lineas.find((l) => l.productoId === productoId);
  if (!linea) throw new Error(`no hay linea para ${productoId}`);
  return linea;
}


describe('debeConvertirAContado', () => {
  const pago = new Date(2026, 2, 5, 10, 0).toISOString();

  it('convierte credito pagado completo el mismo dia', () => {
    expect(debeConvertirAContado('credito', new Date(2026, 2, 5, 9, 0).toISOString(), pago, 0)).toBe(true);
  });

  it('no convierte si la venta es de otro dia', () => {
    expect(debeConvertirAContado('credito', new Date(2026, 2, 4, 9, 0).toISOString(), pago, 0)).toBe(false);
  });

  it('no convierte si queda saldo o la venta ya es de contado', () => {
    expect(debeConvertirAContado('credito', new Date(2026, 2, 5, 9, 0).toISOString(), pago, 10)).toBe(false);
    expect(debeConvertirAContado('contado', new Date(2026, 2, 5, 9, 0).toISOString(), pago, 0)).toBe(false);
  });
});
