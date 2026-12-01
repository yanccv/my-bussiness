export interface LineaParaDeuda {
  producto_id?: string;
  cantidad: number;
  productoNombre: string;
  precio_unitario: number;
  subtotal: number;
}

export interface VentaParaDeuda {
  fecha_venta: string;
  total: number;
  pagosSum: number;
  saldo: number | null;
  estado: string;
  lineas: LineaParaDeuda[];
}

function fechaLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dia = d.getDate().toString().padStart(2, '0');
  const mes = (d.getMonth() + 1).toString().padStart(2, '0');
  return `${dia}/${mes}/${d.getFullYear()}`;
}

function horaLocal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const horas24 = d.getHours();
  const minutos = d.getMinutes().toString().padStart(2, '0');
  const periodo = horas24 >= 12 ? 'PM' : 'AM';
  const horas12 = horas24 % 12 || 12;
  return `${horas12.toString().padStart(2, '0')}:${minutos} ${periodo}`;
}

function tiempo(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Texto plano para compartir por SMS o WhatsApp el detalle de lo que debe un
 * cliente: compras pendientes agrupadas por fecha local, productos con
 * cantidad y monto, abonos y saldo de cada compra, y el total de la deuda.
 */
export function textoDeudaCliente(nombre: string, ventas: VentaParaDeuda[]): string {
  const pendientes = ventas
    .filter((v) => v.estado !== 'anulada' && (v.saldo ?? 0) > 1e-9)
    .sort((a, b) => tiempo(b.fecha_venta) - tiempo(a.fecha_venta));

  if (pendientes.length === 0) return '';

  const lineas = [`Deuda de ${nombre.trim() || 'cliente'}`, ''];
  let grupoActual: string | null = null;
  let totalDeuda = 0;

  for (const venta of pendientes) {
    const fecha = fechaLocal(venta.fecha_venta);
    if (fecha !== grupoActual) {
      if (grupoActual !== null) lineas.push('');
      lineas.push(fecha);
      grupoActual = fecha;
    }

    const saldo = venta.saldo ?? 0;
    const hora = horaLocal(venta.fecha_venta);
    lineas.push(`- Compra${hora ? ` ${hora}` : ''}`);
    for (const linea of venta.lineas) {
      lineas.push(
        `  ${linea.cantidad} x ${linea.productoNombre} (${linea.precio_unitario.toFixed(2)} c/u) = ${linea.subtotal.toFixed(2)}`,
      );
    }
    lineas.push(`  Total compra: ${venta.total.toFixed(2)}`);
    if (venta.pagosSum > 0) lineas.push(`  Abonado: ${venta.pagosSum.toFixed(2)}`);
    lineas.push(`  Saldo pendiente: ${saldo.toFixed(2)}`);
    totalDeuda += saldo;
  }

  lineas.push('', `Total deuda: ${totalDeuda.toFixed(2)}`);
  return lineas.join('\n');
}

export type MedioCompartir = 'sms' | 'whatsapp';

/** URL para abrir la app de mensajes o WhatsApp con el texto ya codificado. */
export function urlCompartirDeuda(medio: MedioCompartir, texto: string): string {
  const codificado = encodeURIComponent(texto);
  return medio === 'sms' ? `sms:?body=${codificado}` : `https://wa.me/?text=${codificado}`;
}


export interface ProductoEnDeuda {
  productoId: string;
  nombre: string;
  cantidad: number;
  monto: number;
}

/** Productos pendientes de pago del cliente, con la cantidad total de cada uno. */
export function productosEnDeuda(ventas: VentaParaDeuda[]): ProductoEnDeuda[] {
  const acumulado = new Map<string, ProductoEnDeuda>();

  for (const venta of ventas) {
    if (venta.estado === 'anulada' || (venta.saldo ?? 0) <= 1e-9) continue;
    for (const linea of venta.lineas) {
      const clave = linea.producto_id ?? linea.productoNombre;
      const actual = acumulado.get(clave);
      if (actual) {
        actual.cantidad += linea.cantidad;
        actual.monto += linea.subtotal;
      } else {
        acumulado.set(clave, {
          productoId: clave,
          nombre: linea.productoNombre,
          cantidad: linea.cantidad,
          monto: linea.subtotal,
        });
      }
    }
  }

  return [...acumulado.values()].sort(
    (a, b) => b.cantidad - a.cantidad || a.nombre.localeCompare(b.nombre),
  );
}
