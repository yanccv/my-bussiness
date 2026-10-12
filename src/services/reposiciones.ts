import { redondear } from '@/services/promociones';

export interface LineaReposicion {
  productoId: string;
  cantidad: number;
}

export interface ResumenReposicion {
  items: number;
  unidades: number;
}

function n(v: number | null | undefined): number {
  return Number.isFinite(v) ? (v as number) : 0;
}

/** Número de ítems y total de unidades que suman a stock. */
export function resumenReposicion(lineas: LineaReposicion[]): ResumenReposicion {
  return {
    items: lineas.length,
    unidades: redondear(lineas.reduce((acc, l) => acc + n(l.cantidad), 0)),
  };
}

export function validarReposicion(lineas: LineaReposicion[]): string | null {
  if (lineas.length === 0) return 'Agrega al menos un producto';
  const vistos = new Set<string>();
  for (const linea of lineas) {
    if (!linea.productoId) return 'Elige un producto';
    if (vistos.has(linea.productoId)) return 'Cada producto solo puede aparecer una vez';
    vistos.add(linea.productoId);
    if (n(linea.cantidad) <= 0) return 'Indica la cantidad a reponer';
  }
  return null;
}