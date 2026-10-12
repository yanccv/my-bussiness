export type TipoDescuento = 'precio_fijo' | 'porcentaje' | 'n_gratis';

export const TIPOS_DESCUENTO: { value: TipoDescuento; label: string; ayuda: string }[] = [
  {
    value: 'precio_fijo',
    label: 'Monto fijo',
    ayuda: 'Todo el paquete cuesta el monto que indiques (ej. 2 productos por $50)',
  },
  {
    value: 'porcentaje',
    label: 'Porcentaje',
    ayuda: 'Se descuenta un % del precio de lista del paquete (ej. 20% off)',
  },
  {
    value: 'n_gratis',
    label: 'N gratis',
    ayuda: 'Por cada N+1 unidades se cobran N (1 = 2x1, 2 = 3x2)',
  },
];

export interface ItemPromocion {
  productoId: string;
  productoNombre: string;
  precioUnitario: number;
  cantidad: number;
}

export interface LineaCalculo {
  productoId: string;
  productoNombre: string;
  cantidad: number;
  aCobrar: number;
  gratis: number;
  precioUnitario: number;
  subtotal: number;
}

export interface ResultadoCalculo {
  tipo: TipoDescuento;
  valor: number;
  precioLista: number;
  descuento: number;
  precioPromocional: number;
  unidadesGratis: number;
  ahorroUnitario: number;
  lineas: LineaCalculo[];
}

export function redondear(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const cents = n * 100;
  const adjusted = cents + Number.EPSILON * Math.abs(cents);
  return Math.round(adjusted) / 100;
}

export function fechaIsoLocal(fecha: Date): string {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hoyIso(): string {
  return fechaIsoLocal(new Date());
}

/** Cuántas unidades se cobran por producto en el tipo "N gratis". */
export function unidadesACobrar(cantidad: number, n: number): number {
  if (!Number.isFinite(cantidad) || cantidad <= 0) return 0;
  const grupo = Math.max(1, Math.floor(n)) + 1;
  return Math.ceil(cantidad / grupo) * (grupo - 1);
}

export function validarValor(tipo: TipoDescuento, valor: number): string | null {
  if (!Number.isFinite(valor)) return 'El valor debe ser un número';
  if (valor < 0) return 'El valor no puede ser negativo';
  if (tipo === 'porcentaje' && valor > 100) return 'El porcentaje no puede ser mayor a 100';
  if (tipo === 'n_gratis' && valor < 1) return 'Debe ser al menos 1 unidad gratis';
  return null;
}

export function calcularPromocion(
  tipo: TipoDescuento,
  valor: number,
  items: ItemPromocion[],
): ResultadoCalculo {
  const lineas: LineaCalculo[] = items.map((item) => {
    const cantidad = Math.max(0, item.cantidad);
    const aCobrar = tipo === 'n_gratis' ? unidadesACobrar(cantidad, valor) : cantidad;
    const gratis = redondear(cantidad - aCobrar);
    return {
      productoId: item.productoId,
      productoNombre: item.productoNombre,
      cantidad,
      aCobrar,
      gratis,
      precioUnitario: item.precioUnitario,
      subtotal: redondear(aCobrar * item.precioUnitario),
    };
  });

  const precioLista = redondear(lineas.reduce((acc, l) => acc + l.cantidad * l.precioUnitario, 0));
  const unidadesGratis = redondear(lineas.reduce((acc, l) => acc + l.gratis, 0));

  let precioPromocional: number;
  switch (tipo) {
    case 'precio_fijo':
      precioPromocional = redondear(Math.max(0, valor));
      break;
    case 'porcentaje':
      precioPromocional = redondear(precioLista * (1 - Math.min(100, Math.max(0, valor)) / 100));
      break;
    case 'n_gratis':
      precioPromocional = redondear(lineas.reduce((acc, l) => acc + l.subtotal, 0));
      break;
  }

  const descuento = redondear(Math.max(0, precioLista - precioPromocional));
  const totalPagado = redondear(lineas.reduce((acc, l) => acc + l.subtotal, 0));
  const unidadesTotales = redondear(lineas.reduce((acc, l) => acc + l.cantidad, 0));
  const ahorroUnitario = unidadesTotales > 0 ? redondear(descuento / unidadesTotales) : 0;

  return {
    tipo,
    valor,
    precioLista,
    descuento,
    precioPromocional: tipo === 'n_gratis' ? totalPagado : precioPromocional,
    unidadesGratis,
    ahorroUnitario,
    lineas,
  };
}

export interface Vigencia {
  activa: boolean;
  fecha_inicio: string;
  fecha_fin: string;
}

export type MotivoVigencia = 'ok' | 'inactiva' | 'no_iniciada' | 'terminada' | 'fechas_invalidas';

export function evaluarVigencia(v: Vigencia, hoy: string = hoyIso()): MotivoVigencia {
  if (!v.activa) return 'inactiva';
  if (!v.fecha_inicio || !v.fecha_fin) return 'fechas_invalidas';
  if (v.fecha_fin < v.fecha_inicio) return 'fechas_invalidas';
  if (hoy < v.fecha_inicio) return 'no_iniciada';
  if (hoy > v.fecha_fin) return 'terminada';
  return 'ok';
}

export function estaVigente(v: Vigencia, hoy: string = hoyIso()): boolean {
  return evaluarVigencia(v, hoy) === 'ok';
}

export function etiquetaVigencia(motivo: MotivoVigencia): string {
  switch (motivo) {
    case 'ok':
      return 'Activa';
    case 'inactiva':
      return 'Desactivada';
    case 'no_iniciada':
      return 'Programada';
    case 'terminada':
      return 'Terminada';
    default:
      return 'Fechas inválidas';
  }
}

export function formatearFecha(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function formatearMonto(n: number): string {
  return redondear(n).toFixed(2);
}
