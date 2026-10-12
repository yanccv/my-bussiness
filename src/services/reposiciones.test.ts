import { describe, expect, it } from 'vitest';
import { resumenReposicion, validarReposicion, type LineaReposicion } from './reposiciones';

describe('validarReposicion', () => {
  it('rechaza sin líneas', () => {
    expect(validarReposicion([])).toBe('Agrega al menos un producto');
  });

  it('rechaza una línea sin producto o con cantidad no positiva', () => {
    expect(validarReposicion([{ productoId: '', cantidad: 2 }])).toBe('Elige un producto');
    expect(validarReposicion([{ productoId: 'p1', cantidad: 0 }])).toBe('Indica la cantidad a reponer');
    expect(validarReposicion([{ productoId: 'p1', cantidad: -1 }])).toBe('Indica la cantidad a reponer');
  });

  it('rechaza repetir el mismo producto', () => {
    const lineas: LineaReposicion[] = [
      { productoId: 'p1', cantidad: 3 },
      { productoId: 'p1', cantidad: 2 },
    ];
    expect(validarReposicion(lineas)).toBe('Cada producto solo puede aparecer una vez');
  });

  it('acepta varias líneas válidas', () => {
    const lineas: LineaReposicion[] = [
      { productoId: 'p1', cantidad: 3 },
      { productoId: 'p2', cantidad: 0.5 },
    ];
    expect(validarReposicion(lineas)).toBeNull();
  });
});

describe('resumenReposicion', () => {
  it('suma unidades y cuenta ítems', () => {
    const lineas: LineaReposicion[] = [
      { productoId: 'p1', cantidad: 4 },
      { productoId: 'p2', cantidad: 1.5 },
      { productoId: 'p3', cantidad: 2 },
    ];
    expect(resumenReposicion(lineas)).toEqual({ items: 3, unidades: 7.5 });
  });
});