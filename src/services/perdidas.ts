import { redondear } from '@/services/promociones';

export type MotivoPerdida = 'danado' | 'consumo_propietario';

export interface OpcionMotivo {
  valor: MotivoPerdida;
  etiqueta: string;
}

export const MOTIVOS_PERDIDA: OpcionMotivo[] = [
  { valor: 'danado', etiqueta: 'Dañado' },
  { valor: 'consumo_propietario', etiqueta: 'Consumido por propietario' },
];

export interface LineaPerdida {
  productoId: string;
  cantidad: number;
}

export interface ResumenPerdida {
  items: number;
  unidades: number;
}

function n(v: number | null | undefined): number {
  return Number.isFinite(v) ? (v as number) : 0;
}

export function etiquetaMotivo(motivo: string): string {
  return MOTIVOS_PERDIDA.find((m) => m.valor === motivo)?.etiqueta ?? motivo;
}

/** Número de ítems y total de unidades que salen del stock. */
export function resumenPerdida(lineas: LineaPerdida[]): ResumenPerdida {
  return {
    items: lineas.length,
    unidades: redondear(lineas.reduce((acc, l) => acc + n(l.cantidad), 0)),
  };
}

export function validarPerdida(
  lineas: LineaPerdida[],
  motivo: MotivoPerdida,
  propietario: string | null | undefined,
): string | null {
  if (lineas.length === 0) return 'Agrega al menos un producto';
  const vistos = new Set<string>();
  for (const linea of lineas) {
    if (!linea.productoId) return 'Elige un producto';
    if (vistos.has(linea.productoId)) return 'Cada producto solo puede aparecer una vez';
    vistos.add(linea.productoId);
    if (n(linea.cantidad) <= 0) return 'Indica la cantidad perdida';
  }
  if (motivo !== 'danado' && motivo !== 'consumo_propietario') return 'Elige el motivo de la pérdida';
  if (motivo === 'consumo_propietario' && !propietario?.trim()) return 'Indica quién lo consumió';
  return null;
}
