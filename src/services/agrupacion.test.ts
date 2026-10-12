import { describe, expect, it } from 'vitest';
import { agruparClientesPorArea } from '@/services/agrupacion';
import type { AreaVenta, Cliente } from '@/db/schema';

function cliente(id: string, nombre = id): Cliente {
  return {
    id,
    nombre,
    telefono: null,
    email: null,
    direccion: null,
    notas: null,
    activo: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
    version: 1,
  };
}

function area(id: string, nombre = id): AreaVenta {
  return {
    id,
    nombre,
    activo: true,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
    version: 1,
  };
}

describe('agruparClientesPorArea', () => {
  it('agrupa los clientes en el area a la que pertenecen', () => {
    const cancha = area('a1', 'Cancha');
    const tareas = area('a2', 'Tareas');
    const clientes = [cliente('c1', 'Ana'), cliente('c2', 'Beto'), cliente('c3', 'Carla')];
    const pertenencias = new Map([
      ['c1', [cancha]],
      ['c2', [tareas]],
      ['c3', [cancha]],
    ]);

    const grupos = agruparClientesPorArea(clientes, [tareas, cancha], pertenencias);

    expect(grupos.map((g) => g.nombre)).toEqual(['Cancha', 'Tareas']);
    expect(grupos[0].clientes.map((c) => c.id)).toEqual(['c1', 'c3']);
    expect(grupos[1].clientes.map((c) => c.id)).toEqual(['c2']);
  });

  it('ordena las areas alfabeticamente aunque lleguen desordenadas', () => {
    const b = area('b', 'Béisbol');
    const a = area('a', 'Atletismo');
    const grupos = agruparClientesPorArea(
      [cliente('c1')],
      [b, a],
      new Map([['c1', [b, a]]]),
    );
    expect(grupos.map((g) => g.nombre)).toEqual(['Atletismo', 'Béisbol']);
  });

  it('un cliente en varias areas aparece en cada una', () => {
    const cancha = area('a1', 'Cancha');
    const tareas = area('a2', 'Tareas');
    const grupos = agruparClientesPorArea(
      [cliente('c1', 'Ana')],
      [cancha, tareas],
      new Map([['c1', [cancha, tareas]]]),
    );
    expect(grupos).toHaveLength(2);
    for (const g of grupos) expect(g.clientes.map((c) => c.id)).toEqual(['c1']);
  });

  it('oculta las areas sin clientes', () => {
    const vacia = area('a1', 'Vacia');
    const conGente = area('a2', 'Con gente');
    const grupos = agruparClientesPorArea(
      [cliente('c1')],
      [vacia, conGente],
      new Map([['c1', [conGente]]]),
    );
    expect(grupos.map((g) => g.nombre)).toEqual(['Con gente']);
  });

  it('agrupa a los clientes sin area al final en "Sin área"', () => {
    const cancha = area('a1', 'Cancha');
    const grupos = agruparClientesPorArea(
      [cliente('c1', 'Ana'), cliente('c2', 'Beto'), cliente('c3', 'Carla')],
      [cancha],
      new Map([['c1', [cancha]]]),
    );

    expect(grupos.map((g) => g.nombre)).toEqual(['Cancha', 'Sin área']);
    const sinArea = grupos[grupos.length - 1];
    expect(sinArea.areaId).toBeNull();
    expect(sinArea.clientes.map((c) => c.id)).toEqual(['c2', 'c3']);
  });

  it('trata como "Sin área" al cliente cuya unica area ya no esta activa', () => {
    // `pertenencias` solo incluye areas activas; si la suya fue eliminada, el
    // cliente no aparece en el mapa y debe caer en "Sin área".
    const grupos = agruparClientesPorArea([cliente('c1', 'Ana')], [], new Map());
    expect(grupos).toEqual([
      { areaId: null, nombre: 'Sin área', clientes: [expect.objectContaining({ id: 'c1' })] },
    ]);
  });

  it('devuelve una lista vacia si no hay clientes', () => {
    expect(agruparClientesPorArea([], [area('a1')], new Map())).toEqual([]);
  });
});
