import { describe, expect, it } from 'vitest';
import { completos, MAX_SLOTS, slotsDesdeCatalogo, slotsVacios } from '@/services/slots';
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

    expect(completos(catalogo, orden)).toEqual([catalogo.get('p1'), null, catalogo.get('p3'), null, null]);
  });

  it('deja null cuando el producto guardado ya no existe', () => {
    const orden = new Map([[1, 'borrado']]);
    expect(completos(new Map(), orden)[1]).toBeNull();
  });

  it('ignora indices fuera de rango en vez de desbordar', () => {
    const catalogo = new Map([['p1', producto('p1')]]);
    expect(completos(catalogo, new Map([[9, 'p1']]))).toEqual(slotsVacios());
  });
});

describe('slotsDesdeCatalogo', () => {
  it('rellena hasta cinco con los primeros productos', () => {
    const catalogo = [producto('a'), producto('b')];
    const slots = slotsDesdeCatalogo(catalogo);

    expect(slots).toHaveLength(MAX_SLOTS);
    expect(slots[0]?.id).toBe('a');
    expect(slots[1]?.id).toBe('b');
    expect(slots[2]).toBeNull();
  });

  it('no crece mas de MAX_SLOTS si el catalogo es enorme', () => {
    const catalogo = Array.from({ length: 12 }, (_, i) => producto(`p${i}`));
    expect(slotsDesdeCatalogo(catalogo)).toHaveLength(MAX_SLOTS);
  });

  it('devuelve los cinco huecos si no hay catalogo', () => {
    expect(slotsDesdeCatalogo([])).toEqual(slotsVacios());
  });
});
