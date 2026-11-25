import { fechaIsoLocal } from './promociones';

export const PLACEHOLDER_FECHA = 'DD/MM/AAAA';

export function esFechaValida(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const fecha = new Date(y, m - 1, d);
  return fecha.getFullYear() === y && fecha.getMonth() === m - 1 && fecha.getDate() === d;
}

/** Acepta DD/MM/AAAA, AAAA-MM-DD y DD-MM-AAAA. Devuelve ISO o null si no es una fecha real. */
export function parsearFecha(input: string): string | null {
  const limpio = input.trim();
  if (!limpio) return null;

  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(limpio);
  if (iso) {
    const candidato = `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
    return esFechaValida(candidato) ? candidato : null;
  }

  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(limpio);
  if (dmy) {
    const candidato = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
    return esFechaValida(candidato) ? candidato : null;
  }

  return null;
}

export function isoADisplay(iso: string): string {
  if (!esFechaValida(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function sumarDias(iso: string, dias: number): string {
  if (!esFechaValida(iso)) return iso;
  const [y, m, d] = iso.split('-').map(Number);
  const fecha = new Date(y, m - 1, d + dias);
  return fechaIsoLocal(fecha);
}


export function hora12(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const horas24 = d.getHours();
  const minutos = d.getMinutes().toString().padStart(2, '0');
  const periodo = horas24 >= 12 ? 'PM' : 'AM';
  const horas12 = horas24 % 12 || 12;
  return `${horas12.toString().padStart(2, '0')}:${minutos} ${periodo}`;
}

export function fechaHora12(iso: string): string {
  const fecha = isoADisplay(fechaIsoLocal(new Date(iso)));
  const hora = hora12(iso);
  if (!fecha) return hora || iso;
  return hora ? `${fecha} ${hora}` : fecha;
}
