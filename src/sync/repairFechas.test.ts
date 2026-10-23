import { describe, expect, it, vi } from 'vitest';

import { resetCursorsParaRepararFechas } from './peers';

vi.mock('@/db/client', () => ({
  getDb: () => {
    throw new Error('la reparacion recibe la base por parametro');
  },
}));

/**
 * Doble mínimo del driver: registra borrados e inserciones de `sync_meta`.
 * `filas` simula las claves ya guardadas.
 */
function makeDb(filas: Record<string, string> = {}, opts: { reparada?: boolean } = {}) {
  const guardadas = { ...filas };
  const borrados: string[] = [];
  const insertadas: { key: string; value: string }[] = [];

  const db: any = {
    select: () => ({
      from: () => {
        const query: any = {
          where: () => query,
          limit: () => Object.assign([], { get: () => undefined }),
          get: () => (opts.reparada ? { value: '1' } : undefined),
        };
        return query;
      },
    }),
    delete: (tabla: unknown) => {
      void tabla;
      const query: any = {
        where: () => query,
        returning: () => ({
          all: () => {
            const claves = Object.keys(guardadas).filter((k) => k.startsWith('peer:'));
            claves.forEach((k) => {
              delete guardadas[k];
              borrados.push(k);
            });
            return claves.map((k) => ({ id: k }));
          },
        }),
      };
      return query;
    },
    insert: (tabla: unknown) => {
      void tabla;
      return {
        values: (values: { key: string; value: string }) => ({
          onConflictDoUpdate: () => ({
            run: () => {
              guardadas[values.key] = values.value;
              insertadas.push(values);
            },
          }),
        }),
      };
    },
  };

  return { db, guardadas, borrados, insertadas };
}

describe('resetCursorsParaRepararFechas', () => {
  it('la primera vez borra los cursores y deja la marca', () => {
    const { db, guardadas, borrados, insertadas } = makeDb({
      'peer:dev-b': '300',
      'peer:dev-c': '10',
      otra: 'x',
    });

    expect(resetCursorsParaRepararFechas(db)).toBe(true);
    expect(borrados.sort()).toEqual(['peer:dev-b', 'peer:dev-c']);
    expect(guardadas['peer:dev-b']).toBeUndefined();
    expect(insertadas.map((i) => i.key)).toContain('reparacion_fechas_v1');
  });

  it('si ya se hizo, no vuelve a borrar nada', () => {
    const { db, guardadas, borrados } = makeDb({ 'peer:dev-b': '300' }, { reparada: true });

    expect(resetCursorsParaRepararFechas(db)).toBe(false);
    expect(borrados).toHaveLength(0);
    expect(guardadas['peer:dev-b']).toBe('300');
  });
});
