import { describe, expect, it } from 'vitest';
import {
  calcularPromocion,
  evaluarVigencia,
  estaVigente,
  formatearFecha,
  redondear,
  unidadesACobrar,
  validarValor,
  type ItemPromocion,
} from './promociones';

const dosProductos: ItemPromocion[] = [
  { productoId: 'p1', productoNombre: 'Arroz 5lb', precioUnitario: 40, cantidad: 1 },
  { productoId: 'p2', productoNombre: 'Aceite 1L', precioUnitario: 60, cantidad: 1 },
];

describe('redondear', () => {
  it('evita error de coma flotante', () => {
    expect(redondear(0.1 + 0.2)).toBe(0.3);
    expect(redondear(19.999)).toBe(20);
    expect(redondear(1.005)).toBe(1.01);
  });
});

describe('unidadesACobrar', () => {
  it('1 gratis = 2x1', () => {
    expect(unidadesACobrar(2, 1)).toBe(1);
    expect(unidadesACobrar(3, 1)).toBe(2);
    expect(unidadesACobrar(1, 1)).toBe(1);
  });

  it('2 gratis = 3x2', () => {
    expect(unidadesACobrar(3, 2)).toBe(2);
    expect(unidadesACobrar(6, 2)).toBe(4);
  });

  it('no cobra unidades si la cantidad es invalida', () => {
    expect(unidadesACobrar(0, 1)).toBe(0);
    expect(unidadesACobrar(-3, 1)).toBe(0);
  });
});

describe('calcularPromocion - precio_fijo (2 productos por monto)', () => {
  it('el monto especificado es el precio del paquete', () => {
    const r = calcularPromocion('precio_fijo', 50, dosProductos);
    expect(r.precioLista).toBe(100);
    expect(r.precioPromocional).toBe(50);
    expect(r.descuento).toBe(50);
    expect(r.ahorroUnitario).toBe(25);
  });

  it('permite subir el monto sin dar descuento', () => {
    const r = calcularPromocion('precio_fijo', 150, dosProductos);
    expect(r.precioPromocional).toBe(150);
    expect(r.descuento).toBe(0);
  });

  it('respeta cantidades mayores a 1', () => {
    const items: ItemPromocion[] = [
      { productoId: 'p1', productoNombre: 'Arroz', precioUnitario: 10, cantidad: 3 },
      { productoId: 'p2', productoNombre: 'Aceite', precioUnitario: 20, cantidad: 1 },
    ];
    const r = calcularPromocion('precio_fijo', 40, items);
    expect(r.precioLista).toBe(50);
    expect(r.precioPromocional).toBe(40);
    expect(r.descuento).toBe(10);
  });
});

describe('calcularPromocion - porcentaje', () => {
  it('aplica el porcentaje sobre el precio de lista', () => {
    const r = calcularPromocion('porcentaje', 20, dosProductos);
    expect(r.precioLista).toBe(100);
    expect(r.descuento).toBe(20);
    expect(r.precioPromocional).toBe(80);
  });

  it('100% deja el paquete en cero', () => {
    const r = calcularPromocion('porcentaje', 100, dosProductos);
    expect(r.precioPromocional).toBe(0);
  });

  it('no deja que un porcentaje mayor a 100 produzca precio negativo', () => {
    const r = calcularPromocion('porcentaje', 150, dosProductos);
    expect(r.precioPromocional).toBe(0);
    expect(r.descuento).toBe(100);
  });

  it('redondea a centavos', () => {
    const items: ItemPromocion[] = [
      { productoId: 'p1', productoNombre: 'A', precioUnitario: 33.33, cantidad: 3 },
      { productoId: 'p2', productoNombre: 'B', precioUnitario: 66.67, cantidad: 1 },
    ];
    const r = calcularPromocion('porcentaje', 10, items);
    expect(r.precioLista).toBe(166.66);
    expect(r.precioPromocional).toBe(149.99);
  });
});

describe('calcularPromocion - n_gratis', () => {
  it('2x1 sobre dos productos de 1 unidad', () => {
    const r = calcularPromocion('n_gratis', 1, dosProductos);
    expect(r.precioLista).toBe(100);
    expect(r.unidadesGratis).toBe(0);
    expect(r.precioPromocional).toBe(100);
  });

  it('2x1 sobre dos unidades de cada producto', () => {
    const items: ItemPromocion[] = [
      { productoId: 'p1', productoNombre: 'Arroz', precioUnitario: 40, cantidad: 2 },
      { productoId: 'p2', productoNombre: 'Aceite', precioUnitario: 60, cantidad: 2 },
    ];
    const r = calcularPromocion('n_gratis', 1, items);
    expect(r.precioLista).toBe(200);
    expect(r.unidadesGratis).toBe(2);
    expect(r.precioPromocional).toBe(100);
    expect(r.descuento).toBe(100);
  });

  it('3x2 con 3 unidades', () => {
    const items: ItemPromocion[] = [
      { productoId: 'p1', productoNombre: 'Arroz', precioUnitario: 10, cantidad: 3 },
    ];
    const r = calcularPromocion('n_gratis', 2, items);
    expect(r.unidadesGratis).toBe(1);
    expect(r.precioPromocional).toBe(20);
  });

  it('el detalle por linea refleja lo gratis', () => {
    const items: ItemPromocion[] = [
      { productoId: 'p1', productoNombre: 'Arroz', precioUnitario: 10, cantidad: 4 },
    ];
    const r = calcularPromocion('n_gratis', 1, items);
    expect(r.lineas[0].aCobrar).toBe(2);
    expect(r.lineas[0].gratis).toBe(2);
    expect(r.lineas[0].subtotal).toBe(20);
  });
});

describe('validarValor', () => {
  it('rechaza valores no numericos o negativos', () => {
    expect(validarValor('porcentaje', Number.NaN)).toBeTruthy();
    expect(validarValor('porcentaje', -1)).toBeTruthy();
  });

  it('limita el porcentaje a 100', () => {
    expect(validarValor('porcentaje', 101)).toBeTruthy();
    expect(validarValor('porcentaje', 100)).toBeNull();
  });

  it('exige al menos 1 unidad en n_gratis', () => {
    expect(validarValor('n_gratis', 0)).toBeTruthy();
    expect(validarValor('n_gratis', 1)).toBeNull();
  });

  it('acepta cualquier monto no negativo en precio_fijo', () => {
    expect(validarValor('precio_fijo', 0)).toBeNull();
    expect(validarValor('precio_fijo', 999999)).toBeNull();
  });
});

describe('vigencia por fechas', () => {
  it('activa dentro del rango', () => {
    expect(estaVigente({ activa: true, fecha_inicio: '2026-10-01', fecha_fin: '2026-10-31' }, '2026-10-15')).toBe(true);
  });

  it('incluye los dias limite', () => {
    expect(estaVigente({ activa: true, fecha_inicio: '2026-10-01', fecha_fin: '2026-10-31' }, '2026-10-01')).toBe(true);
    expect(estaVigente({ activa: true, fecha_inicio: '2026-10-01', fecha_fin: '2026-10-31' }, '2026-10-31')).toBe(true);
  });

  it('programada antes de empezar', () => {
    expect(evaluarVigencia({ activa: true, fecha_inicio: '2026-11-01', fecha_fin: '2026-11-30' }, '2026-10-15')).toBe('no_iniciada');
  });

  it('terminada despues del fin', () => {
    expect(evaluarVigencia({ activa: true, fecha_inicio: '2026-09-01', fecha_fin: '2026-09-30' }, '2026-10-15')).toBe('terminada');
  });

  it('desactivada manualmente', () => {
    expect(evaluarVigencia({ activa: false, fecha_inicio: '2026-10-01', fecha_fin: '2026-10-31' }, '2026-10-15')).toBe('inactiva');
  });

  it('detecta rango invertido o vacio', () => {
    expect(evaluarVigencia({ activa: true, fecha_inicio: '2026-10-31', fecha_fin: '2026-10-01' }, '2026-10-15')).toBe('fechas_invalidas');
    expect(evaluarVigencia({ activa: true, fecha_inicio: '', fecha_fin: '' }, '2026-10-15')).toBe('fechas_invalidas');
  });
});

describe('formatearFecha', () => {
  it('pasa ISO a dd/mm/aaaa', () => {
    expect(formatearFecha('2026-10-04')).toBe('04/10/2026');
  });

  it('deja intacto lo que no es fecha ISO', () => {
    expect(formatearFecha('hoy')).toBe('hoy');
  });
});
