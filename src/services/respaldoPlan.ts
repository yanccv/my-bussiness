/**
 * Logica pura del respaldo programado: sin base de datos, sin filesystem y sin
 * horarios del sistema. Todo lo que se puede probar con relojes controlados
 * vive aqui; el IO (crear/listar/restaurar archivos) vive en `@/services/respaldo`.
 */

export interface ProgramacionRespaldo {
  habilitado: boolean;
  /** Hora local en formato estricto `HH:MM` de 24h. */
  hora: string;
  /** Dias de la semana de 0 (Dom) a 6 (Sab). Vacio = nunca corre. */
  dias: number[];
}

export const RESPALDO_CONFIG_KEY = 'respaldo_config_v1';
export const RESPALDO_ULTIMO_PROGRAMADO_KEY = 'respaldo_ultimo_programado_v1';

/** Respaldos que se conservan antes de purgar los mas antiguos. */
export const RESPALDO_CONSERVAR = 10;

export const PROGRAMACION_DEFECTO: ProgramacionRespaldo = {
  habilitado: false,
  hora: '02:00',
  dias: [1, 2, 3, 4, 5],
};

export function esHoraValida(hora: unknown): hora is string {
  return typeof hora === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(hora);
}

function defecto(): ProgramacionRespaldo {
  return { ...PROGRAMACION_DEFECTO, dias: [...PROGRAMACION_DEFECTO.dias] };
}

function normalizarDias(dias: unknown): number[] {
  if (!Array.isArray(dias)) return [...PROGRAMACION_DEFECTO.dias];
  const validos = dias.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6);
  return [...new Set(validos)].sort((a, b) => a - b);
}

/**
 * Recupera la programacion guardada tolerando cualquier basura: el valor viene
 * de `sync_meta`, asi que un JSON corrupto tiene que caer al defecto y no
 * tirar la app.
 */
export function normalizarProgramacion(entrada: unknown): ProgramacionRespaldo {
  let crudo: unknown = entrada;
  if (typeof crudo === 'string') {
    if (crudo.trim() === '') return defecto();
    try {
      crudo = JSON.parse(crudo);
    } catch {
      return defecto();
    }
  }
  if (typeof crudo !== 'object' || crudo === null) {
    return defecto();
  }
  const obj = crudo as Record<string, unknown>;
  return {
    habilitado: obj.habilitado === true,
    hora: esHoraValida(obj.hora) ? obj.hora : PROGRAMACION_DEFECTO.hora,
    dias: normalizarDias(obj.dias),
  };
}

/** Serializa normalizando, para que lo guardado siempre sea un valor valido. */
export function serializarProgramacion(programacion: ProgramacionRespaldo): string {
  return JSON.stringify(normalizarProgramacion(programacion));
}

function enHoraLocal(dia: Date, hora: string): Date {
  const [h, m] = hora.split(':').map(Number);
  return new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), h, m, 0, 0);
}

/**
 * `true` cuando hoy esta programado, ya paso la hora y el ultimo respaldo
 * programado es anterior a esa franja de hoy. Solo una ejecucion por franja.
 */
export function debeEjecutarRespaldo(
  programacion: ProgramacionRespaldo,
  ahora: Date,
  ultimoProgramado: Date | null,
): boolean {
  if (!programacion.habilitado) return false;
  if (!programacion.dias.includes(ahora.getDay())) return false;
  const franja = enHoraLocal(ahora, programacion.hora);
  if (ahora.getTime() < franja.getTime()) return false;
  if (ultimoProgramado && ultimoProgramado.getTime() >= franja.getTime()) return false;
  return true;
}

/** Siguiente instante programado estricto posterior a `ahora`, o `null`. */
export function proximoRespaldo(
  programacion: ProgramacionRespaldo,
  ahora: Date,
): Date | null {
  if (!programacion.habilitado || programacion.dias.length === 0) return null;
  for (let i = 0; i < 8; i += 1) {
    const dia = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + i);
    if (!programacion.dias.includes(dia.getDay())) continue;
    const candidato = enHoraLocal(dia, programacion.hora);
    if (candidato.getTime() > ahora.getTime()) return candidato;
  }
  return null;
}

/**
 * Nombre de archivo con fecha local. Se ordena lexicograficamente igual que
 * cronologicamente, asi que basta con ordenar los nombres para purgar.
 */
export function nombreRespaldo(fecha: Date): string {
  const p2 = (n: number) => String(n).padStart(2, '0');
  return (
    `respaldo-${fecha.getFullYear()}-${p2(fecha.getMonth() + 1)}-${p2(fecha.getDate())}` +
    `-${p2(fecha.getHours())}${p2(fecha.getMinutes())}.db`
  );
}

const NOMBRE_RESPALDO = /^respaldo-(\d{4})-(\d{2})-(\d{2})-(\d{4})\.db$/;

export function esNombreRespaldo(nombre: string): boolean {
  return NOMBRE_RESPALDO.test(nombre);
}

export interface PurgaRespaldos<T> {
  /** Respaldos validos a conservar, del mas reciente al mas antiguo. */
  conservar: T[];
  /** Respaldos validos a borrar, del mas antiguo al mas reciente. */
  eliminar: T[];
}

/**
 * Particiona la lista de archivos: nunca toca los que nosotros no creamos
 * (cualquier nombre que no cumpla el patron queda fuera de ambas listas).
 */
export function purgarRespaldos<T extends { nombre: string }>(
  items: T[],
  conservar: number,
): PurgaRespaldos<T> {
  const propios = items.filter((i) => esNombreRespaldo(i.nombre));
  const ordenados = [...propios].sort((a, b) => (a.nombre < b.nombre ? 1 : -1));
  return {
    conservar: ordenados.slice(0, conservar),
    eliminar: ordenados.slice(conservar).reverse(),
  };
}

/** base64 de los primeros 15 bytes de un respaldo: "SQLite format 3". */
const CABECERA_SQLITE_B64 = 'U1FMaXRlIGZvcm1hdCAz';

/**
 * Detecta el texto de un respaldo exportado como base64 en lugar de binario.
 */
export function esTextoBase64Sqlite(texto: string): boolean {
  const limpio = texto.replace(/\s+/g, '');
  if (limpio.length === 0 || limpio.length % 4 !== 0) return false;
  if (!/^[A-Za-z0-9+/=]+$/.test(limpio)) return false;
  return limpio.startsWith(CABECERA_SQLITE_B64);
}

/** Tabla temporal que viaja dentro del respaldo con las imagenes referenciadas. */
export const TABLA_IMAGENES_RESPALDO = 'respaldo_imagenes';

const NOMBRE_ARCHIVO_SEGURO = /^[A-Za-z0-9._-]+$/;

/**
 * Nombre de archivo a partir de una uri local de imagen. Devuelve null si no
 * hay un nombre seguro usable (el archivo se omite en el respaldo).
 */
export function nombreImagenDeUri(uri: string): string | null {
  const sinExtras = uri.split(/[?#]/)[0];
  const nombre = sinExtras.slice(sinExtras.lastIndexOf('/') + 1);
  if (!NOMBRE_ARCHIVO_SEGURO.test(nombre)) return null;
  if (nombre === '.' || nombre === '..') return null;
  return nombre;
}
