import { describe, expect, it } from 'vitest';

import { etiquetaMotivo, resumenPerdida, validarPerdida } from './perdidas';

describe('resumenPerdida', () => {
  it('cuenta ítems y unidades que salen del stock', () => {
    expect(
      resumenPerdida([
        { productoId: 'p1', cantidad: 2 },
        { productoId: 'p2', cantidad: 1.5 },
      ]),
    ).toEqual({ items: 2, unidades: 3.5 });
  });

  it('sin líneas el resumen es cero', () => {
    expect(resumenPerdida([])).toEqual({ items: 0, unidades: 0 });
  });

  it('ignora cantidades inválidas al sumar', () => {
    expect(resumenPerdida([{ productoId: 'p1', cantidad: Number.NaN }]).unidades).toBe(0);
  });
});

describe('validarPerdida', () => {
  const linea = { productoId: 'p1', cantidad: 1 };

  it('exige al menos un producto', () => {
    expect(validarPerdida([], 'danado', null)).toBe('Agrega al menos un producto');
  });

  it('exige producto en cada línea', () => {
    expect(validarPerdida([{ productoId: '', cantidad: 1 }], 'danado', null)).toBe('Elige un producto');
  });

  it('no permite el mismo producto dos veces', () => {
    expect(validarPerdida([linea, linea], 'danado', null)).toBe(
      'Cada producto solo puede aparecer una vez',
    );
  });

  it('exige cantidad mayor a cero', () => {
    expect(validarPerdida([{ productoId: 'p1', cantidad: 0 }], 'danado', null)).toBe(
      'Indica la cantidad perdida',
    );
    expect(validarPerdida([{ productoId: 'p1', cantidad: -2 }], 'danado', null)).toBe(
      'Indica la cantidad perdida',
    );
  });

  it('exige el propietario cuando el motivo es consumo', () => {
    expect(validarPerdida([linea], 'consumo_propietario', null)).toBe('Indica quién lo consumió');
    expect(validarPerdida([linea], 'consumo_propietario', '   ')).toBe('Indica quién lo consumió');
    expect(validarPerdida([linea], 'consumo_propietario', 'Ana')).toBeNull();
  });

  it('el daño no exige propietario', () => {
    expect(validarPerdida([linea], 'danado', null)).toBeNull();
  });
});

describe('etiquetaMotivo', () => {
  it('traduce los dos motivos', () => {
    expect(etiquetaMotivo('danado')).toBe('Dañado');
    expect(etiquetaMotivo('consumo_propietario')).toBe('Consumido por propietario');
  });

  it('devuelve el valor crudo si no lo conoce', () => {
    expect(etiquetaMotivo('otro')).toBe('otro');
  });
});
