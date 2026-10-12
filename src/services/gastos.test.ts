import { describe, expect, it } from 'vitest';
import { resumenCompra, resumenMateriaPrima, subtotalLinea, validarCompraProducto, validarMateriaPrima } from '@/services/gastos';

describe('resumenCompra', () => {
  it('modo unidad: monto = unidades × costo y unidades = cantidad', () => {
    expect(resumenCompra({ productoId: 'p1', modo: 'unidad', cantidadUnidades: 3, costoUnitario: 100 })).toEqual({
      monto: 300,
      unidades: 3,
    });
  });

  it('modo bulto: monto = bultos × costo por bulto y unidades = bultos × unidades por bulto', () => {
    expect(
      resumenCompra({ productoId: 'p1', modo: 'bulto', cantidadBultos: 2, unidadesPorBulto: 12, costoUnitario: 50 }),
    ).toEqual({ monto: 100, unidades: 24 });
  });

  it('redondea el monto a 2 decimales', () => {
    expect(resumenCompra({ productoId: 'p1', modo: 'unidad', cantidadUnidades: 3, costoUnitario: 0.333 }).monto).toBe(1);
  });

  it('trata datos faltantes como 0 sin romper', () => {
    expect(resumenCompra({ productoId: '', modo: 'bulto', costoUnitario: 10 })).toEqual({ monto: 0, unidades: 0 });
  });
});

describe('validarCompraProducto', () => {
  it('exige producto', () => {
    expect(validarCompraProducto({ productoId: '', modo: 'unidad', cantidadUnidades: 1, costoUnitario: 1 })).toBe(
      'Elige un producto',
    );
  });

  it('modo unidad exige cantidad y costo', () => {
    expect(validarCompraProducto({ productoId: 'p1', modo: 'unidad', cantidadUnidades: 0, costoUnitario: 5 })).toMatch(
      /cantidad/i,
    );
    expect(validarCompraProducto({ productoId: 'p1', modo: 'unidad', cantidadUnidades: 2, costoUnitario: 0 })).toMatch(
      /costo/i,
    );
  });

  it('modo bulto exige bultos, unidades por bulto y costo', () => {
    expect(
      validarCompraProducto({ productoId: 'p1', modo: 'bulto', cantidadBultos: 0, unidadesPorBulto: 12, costoUnitario: 5 }),
    ).toMatch(/bultos/i);
    expect(
      validarCompraProducto({ productoId: 'p1', modo: 'bulto', cantidadBultos: 2, unidadesPorBulto: 0, costoUnitario: 5 }),
    ).toMatch(/unidades/i);
    expect(
      validarCompraProducto({ productoId: 'p1', modo: 'bulto', cantidadBultos: 2, unidadesPorBulto: 12, costoUnitario: 0 }),
    ).toMatch(/costo/i);
  });

  it('devuelve null cuando la compra es válida', () => {
    expect(
      validarCompraProducto({ productoId: 'p1', modo: 'bulto', cantidadBultos: 2, unidadesPorBulto: 12, costoUnitario: 5 }),
    ).toBeNull();
    expect(validarCompraProducto({ productoId: 'p1', modo: 'unidad', cantidadUnidades: 3, costoUnitario: 100 })).toBeNull();
  });
});

describe('subtotalLinea', () => {
  it('multiplica cantidad × precio', () => {
    expect(subtotalLinea({ nombre: 'Harina', cantidad: 3, precioUnitario: 100 })).toBe(300);
  });

  it('redondea a 2 decimales', () => {
    expect(subtotalLinea({ nombre: 'X', cantidad: 3, precioUnitario: 0.333 })).toBe(1);
  });
});

describe('resumenMateriaPrima', () => {
  it('suma los subtotales y cuenta los ítems', () => {
    expect(
      resumenMateriaPrima([
        { nombre: 'Harina', cantidad: 2, precioUnitario: 100 },
        { nombre: 'Gas', cantidad: 1, precioUnitario: 50 },
      ]),
    ).toEqual({ monto: 250, items: 2 });
  });

  it('lista vacía da monto 0 y 0 ítems', () => {
    expect(resumenMateriaPrima([])).toEqual({ monto: 0, items: 0 });
  });
});

describe('validarMateriaPrima', () => {
  it('exige al menos una línea', () => {
    expect(validarMateriaPrima([])).toMatch(/al menos un producto/i);
  });

  it('exige nombre en cada producto', () => {
    expect(validarMateriaPrima([{ nombre: '   ', cantidad: 1, precioUnitario: 10 }])).toMatch(/nombre/i);
  });

  it('exige cantidad y precio mayores a cero', () => {
    expect(validarMateriaPrima([{ nombre: 'Harina', cantidad: 0, precioUnitario: 10 }])).toMatch(/cantidad/i);
    expect(validarMateriaPrima([{ nombre: 'Harina', cantidad: 1, precioUnitario: 0 }])).toMatch(/precio/i);
  });

  it('devuelve null cuando todas las líneas son válidas', () => {
    expect(
      validarMateriaPrima([
        { nombre: 'Harina', cantidad: 2, precioUnitario: 100 },
        { nombre: 'Gas', cantidad: 1, precioUnitario: 50 },
      ]),
    ).toBeNull();
  });
});