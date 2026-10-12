import type { AreaVenta, Cliente } from '@/db/schema';

export interface GrupoClientes {
  areaId: string | null;
  nombre: string;
  clientes: Cliente[];
}

/**
 * Agrupa clientes por area de venta. Un cliente en varias areas aparece en cada
 * una (la relacion es N:N). Las areas sin clientes no se muestran y los clientes
 * que no pertenecen a ninguna area activa caen en un unico grupo "Sin area" al
 * final. El orden de las areas es alfabetico por nombre.
 */
export function agruparClientesPorArea(
  clientes: Cliente[],
  areas: AreaVenta[],
  pertenencias: Map<string, AreaVenta[]>,
): GrupoClientes[] {
  const ordenadas = [...areas].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const grupos: GrupoClientes[] = [];
  const asignados = new Set<string>();

  for (const area of ordenadas) {
    const miembros = clientes.filter((c) => (pertenencias.get(c.id) ?? []).some((a) => a.id === area.id));
    if (miembros.length === 0) continue;
    for (const miembro of miembros) asignados.add(miembro.id);
    grupos.push({ areaId: area.id, nombre: area.nombre, clientes: miembros });
  }

  const sinArea = clientes.filter((c) => !asignados.has(c.id));
  if (sinArea.length > 0) grupos.push({ areaId: null, nombre: 'Sin área', clientes: sinArea });

  return grupos;
}
