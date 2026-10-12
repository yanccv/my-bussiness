import { describe, expect, it } from 'vitest';
import { completos, MAX_SLOTS, slotsVacios } from '@/services/slots';
import type { Producto } from '@/db/schema';

function producto(id: string, nombre = id): Producto {
  return {
    id,
    nombre,
    nombre_corto: null,
    codigo: null,
    precio: 10,
    stock: 1,
    imagen_uri: null,
    icono: null,
    activo: true,
    fabricado: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
    version: 1,
  };
}

describe('slotsVacios', () => {
  it('siempre devuelve MAX_SLOTS huecos', () => {
    expect(slotsVacios()).toHaveLength(MAX_SLOTS);
    expect(slotsVacios().every((s) => s === null)).toBe(true);
  });

  it('devuelve un array nuevo cada vez para que no se comparta estado', () => {
    const a = slotsVacios();
    a[0] = producto('p1');
    expect(slotsVacios()[0]).toBeNull();
  });
});

describe('completos', () => {
  it('respeta el indice guardado de cada slot', () => {
    const catalogo = new Map([
      ['p1', producto('p1')],
      ['p3', producto('p3')],
    ]);
    const orden = new Map([
      [0, 'p1'],
      [2, 'p3'],
    ]);

    const slots = completos(catalogo, orden);
    expect(slots[0]).toBe(catalogo.get('p1'));
    expect(slots[2]).toBe(catalogo.get('p3'));
    expect(slots.filter((s) => s !== null)).toHaveLength(2);
  });

  it('deja null cuando el producto guardado ya no existe', () => {
    const orden = new Map([[1, 'borrado']]);
    expect(completos(new Map(), orden)[1]).toBeNull();
  });

  it('ignora indices fuera de rango en vez de desbordar', () => {
    const catalogo = new Map([['p1', producto('p1')]]);
    expect(completos(catalogo, new Map([[MAX_SLOTS, 'p1']]))).toEqual(slotsVacios());
  });

  it('acepta el ultimo slot valido (MAX_SLOTS - 1)', () => {
    const catalogo = new Map([['p1', producto('p1')]]);
    const slots = completos(catalogo, new Map([[MAX_SLOTS - 1, 'p1']]));
    expect(slots[MAX_SLOTS - 1]).toBe(catalogo.get('p1'));
  });
});
