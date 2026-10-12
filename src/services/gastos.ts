import { redondear } from '@/services/promociones';

export type TipoGasto = 'producto' | 'materia_prima';
export type ModoCompra = 'unidad' | 'bulto';

export interface CompraProductoDatos {
  productoId: string;
  modo: ModoCompra;
  cantidadUnidades?: number | null;
  cantidadBultos?: number | null;
  unidadesPorBulto?: number | null;
  costoUnitario: number;
}

export interface ResumenCompra {
  monto: number;
  unidades: number;
}

function n(v: number | null | undefined): number {
  return Number.isFinite(v) ? (v as number) : 0;
}

/** Monto total y unidades que se suman a stock de una compra de producto. */
export function resumenCompra(datos: CompraProductoDatos): ResumenCompra {
  if (datos.modo === 'bulto') {
    const bultos = n(datos.cantidadBultos);
    const porBulto = n(datos.unidadesPorBulto);
    return {
      monto: redondear(bultos * n(datos.costoUnitario)),
      unidades: Math.round(bultos * porBulto),
    };
  }
  const unidades = n(datos.cantidadUnidades);
  return { monto: redondear(unidades * n(datos.costoUnitario)), unidades };
}

export function validarCompraProducto(datos: CompraProductoDatos): string | null {
  if (!datos.productoId) return 'Elige un producto';
  if (!Number.isFinite(n(datos.costoUnitario)) || n(datos.costoUnitario) < 0) return 'Costo inválido';
  if (datos.modo === 'bulto') {
    if (n(datos.cantidadBultos) <= 0) return 'Indica cuántos bultos compras';
    if (n(datos.unidadesPorBulto) <= 0) return 'Indica cuántas unidades trae cada bulto';
    if (n(datos.costoUnitario) <= 0) return 'Indica el costo por bulto';
  } else {
    if (n(datos.cantidadUnidades) <= 0) return 'Indica la cantidad';
    if (n(datos.costoUnitario) <= 0) return 'Indica el costo por unidad';
  }
  return null;
}

export interface LineaMateriaPrima {
  nombre: string;
  cantidad: number;
  precioUnitario: number;
}

export interface ResumenMateriaPrima {
  monto: number;
  items: number;
}

/** Subtotal de una línea de materia prima. */
export function subtotalLinea(linea: LineaMateriaPrima): number {
  return redondear(n(linea.cantidad) * n(linea.precioUnitario));
}

/** Monto total (suma de cantidad × precio) y número de ítems. */
export function resumenMateriaPrima(lineas: LineaMateriaPrima[]): ResumenMateriaPrima {
  return {
    monto: redondear(lineas.reduce((acc, l) => acc + subtotalLinea(l), 0)),
    items: lineas.length,
  };
}

export function validarMateriaPrima(lineas: LineaMateriaPrima[]): string | null {
  if (lineas.length === 0) return 'Agrega al menos un producto';
  for (const linea of lineas) {
    const nombre = linea.nombre.trim() || 'producto';
    if (!linea.nombre.trim()) return 'Cada producto necesita un nombre';
    if (n(linea.cantidad) <= 0) return `Indica la cantidad de ${nombre}`;
    if (n(linea.precioUnitario) <= 0) return `Indica el precio de ${nombre}`;
  }
  return null;
}