import type { Producto } from '@/db/schema';

export const MAX_SLOTS = 5;

export type SlotsCliente = (Producto | null)[];

/** Cinco huecos vacios: los slots siempre tienen la misma forma. */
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

/**
 * Slots por defecto de un cliente que aun no configuro los suyos: los primeros
 * productos del catalogo y, si no alcanzan, huecos vacios hasta completar cinco.
 */
export function slotsDesdeCatalogo(catalogo: Producto[]): SlotsCliente {
  return [...catalogo, ...slotsVacios()].slice(0, MAX_SLOTS);
}
