import type { Producto } from '@/db/schema';

export const MAX_SLOTS = 10;

export type SlotsCliente = (Producto | null)[];

/** MAX_SLOTS huecos vacios: los slots siempre tienen la misma forma. */
export function slotsVacios(): SlotsCliente {
  return Array.from({ length: MAX_SLOTS }, () => null);
}

/**
 * Coloca cada producto en su slot respetando el orden guardado. Un producto que
 * ya no existe o un indice fuera de rango se deja como null en vez de romper.
 */
export function completos(catalogo: Map<string, Producto>, orden: Map<number, string>): SlotsCliente {
  const slots = slotsVacios();
  for (const [indice, productoId] of orden) {
    const producto = catalogo.get(productoId);
    if (producto && indice >= 0 && indice < MAX_SLOTS) slots[indice] = producto;
  }
  return slots;
}
