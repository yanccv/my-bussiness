import { describe, expect, it } from 'vitest';
import {
  claveDia,
  diasDelMes,
  rangoDiaUtc,
  rangoMesUtc,
  facturasPagadas,
  productosDeFacturasCobradas,
  resumenDiario,
  resumenGastos,
  resumenMensual,
  resumenPagos,
  type GastoParaReporte,
  type LineaReporte,
  type PagoParaReporte,
  type VentaParaReporte,
} from '@/services/reportes';
import type { TipoVenta } from '@/services/ventas';

function venta(fechaLocal: Date, tipo: TipoVenta, total: number, lineas: LineaReporte[]): VentaParaReporte {
  return { tipo, total, fecha_venta: fechaLocal.toISOString(), lineas };
}

function linea(productoId: string, cantidad: number, monto: number, productoNombre = productoId): LineaReporte {
  return { productoId, productoNombre, cantidad, monto };
}

describe('claveDia', () => {
  it('agrupa por dia local aunque en UTC sea otro dia', () => {
    const local = new Date(2026, 2, 5, 0, 30, 0, 0);
    expect(claveDia(local.toISOString())).toBe('2026-03-05');
  });
});

describe('resumenDiario', () => {
  const ventas: VentaParaReporte[] = [
    venta(new Date(2026, 0, 15, 9, 0), 'contado', 30, [linea('p1', 2, 20), linea('p2', 1, 10)]),
    venta(new Date(2026, 0, 15, 18, 0), 'credito', 12, [linea('p1', 1, 12)]),
    venta(new Date(2026, 0, 16, 9, 0), 'contado', 99, [linea('p1', 9, 99)]),
  ];

  it('agrupa por producto sumando cantidad y monto entre ventas', () => {
    const r = resumenDiario(ventas, '2026-01-15');
    const p1 = r.productos.find((p) => p.productoId === 'p1');
    expect(p1).toMatchObject({ cantidad: 3, monto: 32 });
    expect(r.productos.map((p) => p.productoId)).toEqual(['p1', 'p2']);
  });

  it('Separa el monto por producto entre contado y credito', () => {
    const r = resumenDiario(ventas, '2026-01-15');
    expect(r.productos.find((p) => p.productoId === 'p1')).toMatchObject({ contado: 20, credito: 12 });
    expect(r.productos.find((p) => p.productoId === 'p2')).toMatchObject({ contado: 10, credito: 0 });
  });

  it('desglosa el total del dia en contado y credito', () => {
    const r = resumenDiario(ventas, '2026-01-15');
    expect(r.total).toBe(42);
    expect(r.totalContado).toBe(30);
    expect(r.totalCredito).toBe(12);
    expect(r.cantidadVentas).toBe(2);
  });

  it('excluye las ventas de otros dias', () => {
    expect(resumenDiario(ventas, '2026-01-16').total).toBe(99);
    expect(resumenDiario(ventas, '2026-01-14').cantidadVentas).toBe(0);
  });
});

describe('resumenMensual', () => {
  const ventas: VentaParaReporte[] = [
    venta(new Date(2026, 2, 3, 10, 0), 'contado', 20, [linea('p1', 2, 20)]),
    venta(new Date(2026, 2, 3, 20, 0), 'credito', 15, [linea('p2', 3, 15)]),
    venta(new Date(2026, 2, 5, 8, 0), 'contado', 12, [linea('p1', 1, 12)]),
    venta(new Date(2026, 3, 1, 8, 0), 'contado', 77, [linea('p1', 7, 77)]),
  ];

  it('construye la matriz producto x dia', () => {
    const r = resumenMensual(ventas, 2026, 3);
    const p1 = r.productos.find((p) => p.productoId === 'p1');
    expect(p1?.porDia[3]).toEqual({ cantidad: 2, monto: 20 });
    expect(p1?.porDia[5]).toEqual({ cantidad: 1, monto: 12 });
    expect(p1?.porDia[4]).toBeUndefined();
    expect(p1).toMatchObject({ cantidad: 3, monto: 32 });
  });

  it('suma totales por dia con desglose contado/credito', () => {
    const r = resumenMensual(ventas, 2026, 3);
    expect(r.totalesPorDia[3]).toEqual({ cantidad: 5, monto: 35, contado: 20, credito: 15 });
    expect(r.totalesPorDia[5]).toEqual({ cantidad: 1, monto: 12, contado: 12, credito: 0 });
    expect(r.totalesPorDia[4]).toEqual({ cantidad: 0, monto: 0, contado: 0, credito: 0 });
  });

  it('calcula el total del mes y excluye otros meses', () => {
    const r = resumenMensual(ventas, 2026, 3);
    expect(r.total).toBe(47);
    expect(r.totalContado).toBe(32);
    expect(r.totalCredito).toBe(15);
    expect(r.cantidadVentas).toBe(3);
    expect(r.diasEnMes).toBe(31);
    expect(Object.keys(r.totalesPorDia)).toHaveLength(31);
  });
});

describe('resumenGastos', () => {
  function gasto(tipo: GastoParaReporte['tipo'], monto: number): GastoParaReporte {
    return { tipo, monto, fecha_gasto: new Date(2026, 2, 5, 12, 0, 0).toISOString() };
  }

  it('suma el total y desglosa por tipo', () => {
    const r = resumenGastos([gasto('producto', 100), gasto('materia_prima', 40), gasto('producto', 60)]);
    expect(r).toEqual({ total: 200, totalProducto: 160, totalMateriaPrima: 40, cantidad: 3 });
  });

  it('devuelve ceros sin gastos', () => {
    expect(resumenGastos([])).toEqual({ total: 0, totalProducto: 0, totalMateriaPrima: 0, cantidad: 0 });
  });

  it('redondea a 2 decimales', () => {
    const r = resumenGastos([gasto('producto', 0.1), gasto('materia_prima', 0.2)]);
    expect(r.total).toBe(0.3);
  });
});

describe('resumenPagos', () => {
  function pago(monto: number, fechaVenta?: Date): PagoParaReporte {
    return {
      monto,
      fecha_pago: new Date(2026, 2, 5, 10, 0, 0).toISOString(),
      ...(fechaVenta ? { fecha_venta: fechaVenta.toISOString() } : {}),
    };
  }

  it('suma el total y cuenta los pagos', () => {
    expect(resumenPagos([pago(100), pago(250.5)])).toMatchObject({ total: 350.5, cantidad: 2 });
  });

  it('devuelve ceros sin pagos', () => {
    expect(resumenPagos([])).toMatchObject({ total: 0, cantidad: 0 });
  });

  it('redondea a 2 decimales', () => {
    expect(resumenPagos([pago(0.1), pago(0.2)]).total).toBe(0.3);
  });

  it('separa los abonos a ventas anteriores de los de ventas del dia', () => {
    const res = resumenPagos(
      [
        pago(30, new Date(2026, 2, 5, 9, 0)),
        pago(50, new Date(2026, 2, 3, 9, 0)),
        pago(20, new Date(2026, 2, 4, 23, 30)),
      ],
      '2026-03-05',
    );
    expect(res.total).toBe(100);
    expect(res.delDia).toBe(30);
    expect(res.cantidadDelDia).toBe(1);
    expect(res.anteriores).toBe(70);
    expect(res.cantidadAnteriores).toBe(2);
  });

  it('sin fecha considera todos los pagos del periodo', () => {
    const res = resumenPagos([pago(50, new Date(2026, 2, 3, 9, 0))]);
    expect(res.delDia).toBe(50);
    expect(res.anteriores).toBe(0);
  });
});

describe('diasDelMes', () => {
  it('respeta anios bisiestos', () => {
    expect(diasDelMes(2026, 2)).toBe(28);
    expect(diasDelMes(2024, 2)).toBe(29);
  });
});

describe('rangos UTC', () => {
  it('cubre exactamente el dia local', () => {
    const { desde, hasta } = rangoDiaUtc('2026-03-05');
    expect(claveDia(desde)).toBe('2026-03-05');
    expect(claveDia(hasta)).toBe('2026-03-06');
  });

  it('cubre exactamente el mes local', () => {
    const { desde, hasta } = rangoMesUtc(2026, 3);
    expect(new Date(desde).getDate()).toBe(1);
    expect(claveDia(desde)).toBe('2026-03-01');
    expect(claveDia(hasta)).toBe('2026-04-01');
  });
});


describe('facturasPagadas', () => {
  it('separa los cobros del dia de los de ventas anteriores', () => {
    const base = { fecha_pago: new Date(2026, 2, 5, 10, 0).toISOString() };
    const grupos = facturasPagadas(
      [
        { ...base, venta_id: 'v1', cliente_nombre: 'Ana', venta_total: 100, fecha_venta: new Date(2026, 2, 5, 9, 0).toISOString(), monto: 30 },
        { ...base, venta_id: 'v2', cliente_nombre: 'Luis', venta_total: 200, fecha_venta: new Date(2026, 2, 1, 9, 0).toISOString(), monto: 50 },
      ],
      '2026-03-05',
    );

    expect(grupos.delDia).toEqual([
      {
        ventaId: 'v1',
        clienteNombre: 'Ana',
        fechaVenta: new Date(2026, 2, 5, 9, 0).toISOString(),
        monto: 30,
        totalVenta: 100,
        lineas: [],
      },
    ]);
    expect(grupos.anteriores.map((f) => f.clienteNombre)).toEqual(['Luis']);
  });

  it('devuelve grupos vacios si no hay cobros', () => {
    expect(facturasPagadas([], '2026-03-05')).toEqual({ delDia: [], anteriores: [] });
  });
});


describe('productosDeFacturasCobradas', () => {
  it('agrupa el monto por producto de facturas anteriores sin duplicar ventas', () => {
    const pago = (ventaId: string, productoId: string, nombre: string): any => ({
      monto: 20,
      fecha_pago: new Date(2026, 2, 5, 10, 0).toISOString(),
      fecha_venta: new Date(2026, 2, 1, 10, 0).toISOString(),
      venta_id: ventaId,
      cliente_nombre: 'Ana',
      venta_total: 40,
      lineas: [{ productoId, productoNombre: nombre, cantidad: 2, monto: 40 }],
    });
    expect(productosDeFacturasCobradas([pago('v1', 'p1', 'Pan'), pago('v1', 'p1', 'Pan')], '2026-03-05')).toEqual([
      { productoId: 'p1', nombre: 'Pan', cantidad: 2, monto: 40 },
    ]);
  });

  it('ignora facturas pagadas el mismo dia', () => {
    expect(
      productosDeFacturasCobradas(
        [
          {
            monto: 20,
            fecha_pago: new Date(2026, 2, 5, 10, 0).toISOString(),
            fecha_venta: new Date(2026, 2, 5, 9, 0).toISOString(),
            venta_id: 'hoy',
            lineas: [{ productoId: 'p1', productoNombre: 'Pan', cantidad: 1, monto: 20 }],
          },
        ],
        '2026-03-05',
      ),
    ).toEqual([]);
  });
});
