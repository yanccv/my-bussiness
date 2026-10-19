import { describe, expect, it } from 'vitest';
import {
  PROGRAMACION_DEFECTO,
  RESPALDO_CONSERVAR,
  debeEjecutarRespaldo,
  esNombreRespaldo,
  esHoraValida,
  esTextoBase64Sqlite,
  nombreImagenDeUri,
  nombreRespaldo,
  normalizarProgramacion,
  proximoRespaldo,
  purgarRespaldos,
  serializarProgramacion,
} from './respaldoPlan';

const sabado17 = new Date(2026, 9, 17, 0, 0, 0); // Sab 2026-10-17 00:00

describe('esHoraValida', () => {
  it('acepta HH:MM en 24h con ceros', () => {
    expect(esHoraValida('00:00')).toBe(true);
    expect(esHoraValida('02:00')).toBe(true);
    expect(esHoraValida('23:59')).toBe(true);
    expect(esHoraValida('9:05')).toBe(false);
    expect(esHoraValida('24:00')).toBe(false);
    expect(esHoraValida('02:60')).toBe(false);
    expect(esHoraValida('02')).toBe(false);
    expect(esHoraValida('02:00:00')).toBe(false);
    expect(esHoraValida(null)).toBe(false);
    expect(esHoraValida(200)).toBe(false);
  });
});

describe('normalizarProgramacion', () => {
  it('devuelve el valor por defecto cuando no hay nada guardado', () => {
    expect(normalizarProgramacion(undefined)).toEqual(PROGRAMACION_DEFECTO);
    expect(normalizarProgramacion(null)).toEqual(PROGRAMACION_DEFECTO);
    expect(normalizarProgramacion('')).toEqual(PROGRAMACION_DEFECTO);
    expect(normalizarProgramacion('{ no es json')).toEqual(PROGRAMACION_DEFECTO);
    expect(normalizarProgramacion(42)).toEqual(PROGRAMACION_DEFECTO);
  });

  it('recupera una programacion guardada valida', () => {
    const guardada = { habilitado: true, hora: '23:45', dias: [0, 6] };
    expect(normalizarProgramacion(guardada)).toEqual(guardada);
    expect(normalizarProgramacion(JSON.stringify(guardada))).toEqual(guardada);
  });

  it('sanitiza hora y dias invalidos', () => {
    const r = normalizarProgramacion({ habilitado: true, hora: '99:99', dias: [1, 1, 9, -3, 'x'] });
    expect(r.hora).toBe(PROGRAMACION_DEFECTO.hora);
    expect(r.dias).toEqual([1]);
  });

  it('permite dias vacios: programada pero sin dias nunca corre', () => {
    const r = normalizarProgramacion({ habilitado: true, hora: '02:00', dias: [] });
    expect(r.dias).toEqual([]);
    expect(debeEjecutarRespaldo(r, new Date(2026, 9, 17, 3, 0), null)).toBe(false);
  });

  it('serializa de forma estable y reversible', () => {
    const p = { habilitado: true, hora: '05:30', dias: [5, 1, 3] };
    const json = serializarProgramacion(p);
    expect(JSON.parse(json)).toEqual({ habilitado: true, hora: '05:30', dias: [1, 3, 5] });
    expect(normalizarProgramacion(json)).toEqual(JSON.parse(json));
  });
});

describe('debeEjecutarRespaldo', () => {
  it('no corre si esta deshabilitado', () => {
    const p = { ...PROGRAMACION_DEFECTO, habilitado: false, dias: [6] };
    expect(debeEjecutarRespaldo(p, new Date(2026, 9, 17, 3, 0), null)).toBe(false);
  });

  it('no corre si hoy no es dia programado', () => {
    const p = { ...PROGRAMACION_DEFECTO, habilitado: true, dias: [1, 2, 3, 4, 5] }; // Lun-Vie
    expect(debeEjecutarRespaldo(p, new Date(2026, 9, 17, 3, 0), null)).toBe(false); // sabado
  });

  it('no corre antes de la hora', () => {
    const p = { ...PROGRAMACION_DEFECTO, habilitado: true, dias: [6] };
    expect(debeEjecutarRespaldo(p, new Date(2026, 9, 17, 1, 59), null)).toBe(false);
    expect(debeEjecutarRespaldo(p, new Date(2026, 9, 17, 2, 0), null)).toBe(true);
  });

  it('corre una sola vez por franja horaria', () => {
    const p = { ...PROGRAMACION_DEFECTO, habilitado: true, dias: [6] };
    const yaCorrio = new Date(2026, 9, 17, 2, 0, 12);
    expect(debeEjecutarRespaldo(p, new Date(2026, 9, 17, 5, 0), yaCorrio)).toBe(false);
  });

  it('corre de nuevo si la ultima ejecucion fue en un dia previo', () => {
    const p = { ...PROGRAMACION_DEFECTO, habilitado: true, dias: [6] };
    const ayer = new Date(2026, 9, 10, 2, 0, 5);
    expect(debeEjecutarRespaldo(p, new Date(2026, 9, 17, 7, 30), ayer)).toBe(true);
  });
});

describe('proximoRespaldo', () => {
  it('devuelve hoy si ya paso la hora', () => {
    const p = { ...PROGRAMACION_DEFECTO, habilitado: true, dias: [6] };
    const prox = proximoRespaldo(p, new Date(2026, 9, 17, 3, 0));
    expect(prox).toEqual(new Date(2026, 9, 24, 2, 0));
    expect(proximoRespaldo(p, sabado17)).toEqual(new Date(2026, 9, 17, 2, 0));
  });

  it('salta hasta el siguiente dia programado', () => {
    const p = { ...PROGRAMACION_DEFECTO, habilitado: true, hora: '23:45', dias: [1] }; // solo lunes
    // Sabado 17/10/2026 -> lunes 19/10
    expect(proximoRespaldo(p, sabado17)).toEqual(new Date(2026, 9, 19, 23, 45));
  });

  it('devuelve null sin dias y si esta deshabilitado', () => {
    expect(proximoRespaldo({ ...PROGRAMACION_DEFECTO, dias: [] }, sabado17)).toBeNull();
    expect(proximoRespaldo({ ...PROGRAMACION_DEFECTO, habilitado: false }, sabado17)).toBeNull();
  });
});

describe('nombreRespaldo', () => {
  it('genera un nombre ordenable cronologicamente', () => {
    const nombre = nombreRespaldo(new Date(2026, 0, 2, 3, 4));
    expect(nombre).toBe('respaldo-2026-01-02-0304.db');
    expect(nombreRespaldo(new Date(2026, 11, 31, 23, 59))).toBe('respaldo-2026-12-31-2359.db');
    expect(nombreRespaldo(new Date(2026, 9, 7, 9, 5))).toBe('respaldo-2026-10-07-0905.db');
  });

  it('reconoce solo los nombres que genera', () => {
    expect(esNombreRespaldo('respaldo-2026-10-17-0200.db')).toBe(true);
    expect(esNombreRespaldo('respaldo-2026-10-17-0200.db-wal')).toBe(false);
    expect(esNombreRespaldo('otra-cosa.db')).toBe(false);
    expect(esNombreRespaldo('respaldo-2026-10-17.db')).toBe(false);
    expect(esNombreRespaldo('../escape.db')).toBe(false);
  });

  it('los nombres se ordenan de forma cronologica', () => {
    const nombres = [
      nombreRespaldo(new Date(2026, 9, 17, 2, 0)),
      nombreRespaldo(new Date(2025, 11, 31, 2, 0)),
      nombreRespaldo(new Date(2026, 0, 1, 2, 0)),
    ];
    expect([...nombres].sort()).toEqual([
      'respaldo-2025-12-31-0200.db',
      'respaldo-2026-01-01-0200.db',
      'respaldo-2026-10-17-0200.db',
    ]);
  });
});

describe('purgarRespaldos', () => {
  const conNombre = (n: string) => ({ nombre: n });
  const nombres = (xs: { nombre: string }[]) => xs.map((x) => x.nombre);

  it('conserva los mas recientes y no purga nada si caben todos', () => {
    const items = [
      conNombre('respaldo-2026-01-01-0200.db'),
      conNombre('respaldo-2026-03-01-0200.db'),
      conNombre('respaldo-2026-02-01-0200.db'),
      conNombre('otro-archivo.db'),
    ];
    const { conservar, eliminar } = purgarRespaldos(items, RESPALDO_CONSERVAR);
    expect(conservar.map((c) => c.nombre)).toEqual([
      'respaldo-2026-03-01-0200.db',
      'respaldo-2026-02-01-0200.db',
      'respaldo-2026-01-01-0200.db',
    ]);
    expect(eliminar).toEqual([]);
    expect(nombres(conservar).length).toBe(3);
  });

  it('borra los mas antiguos cuando hay mas que el tope', () => {
    const items = Array.from({ length: RESPALDO_CONSERVAR + 3 }, (_, i) =>
      conNombre(nombreRespaldo(new Date(2026, 0, i + 1, 2, 0))),
    );
    const { conservar, eliminar } = purgarRespaldos(items, RESPALDO_CONSERVAR);
    expect(conservar.length).toBe(RESPALDO_CONSERVAR);
    expect(eliminar.length).toBe(3);
    expect(eliminar.map((e) => e.nombre)).toEqual([
      'respaldo-2026-01-01-0200.db',
      'respaldo-2026-01-02-0200.db',
      'respaldo-2026-01-03-0200.db',
    ]);
  });
});

describe('esTextoBase64Sqlite', () => {
  const b64Valido =
    'U1FMaXRlIGZvcm1hdCAzABAAAQEAQCAgAAAAAgAAADMAAAAAAAAAAAAAAAEAAAAE';
  const b64ConSaltos = b64Valido.slice(0, 20) + '\n' + b64Valido.slice(20);

  it('acepta base64 de un respaldo sqlite', () => {
    expect(esTextoBase64Sqlite(b64Valido)).toBe(true);
  });

  it('tolera espacios al inicio y final', () => {
    expect(esTextoBase64Sqlite(`  \n${b64Valido}\n `)).toBe(true);
  });

  it('no acepta texto plano de sqlite', () => {
    expect(esTextoBase64Sqlite('SQLite format 3')).toBe(false);
  });

  it('no acepta base64 de otra cosa', () => {
    expect(esTextoBase64Sqlite('bXkgZmlsZSBjb250ZW50')).toBe(false);
  });

  it('no acepta longitud que no es multiple de 4', () => {
    expect(esTextoBase64Sqlite(b64Valido.slice(0, 22))).toBe(false);
  });

  it('no acepta texto con caracteres invalidos', () => {
    expect(esTextoBase64Sqlite(`${b64Valido}!`)).toBe(false);
  });

  it('no acepta cadena vacia', () => {
    expect(esTextoBase64Sqlite('   ')).toBe(false);
  });

  it('acepta saltos de linea intermedios', () => {
    expect(esTextoBase64Sqlite(b64ConSaltos)).toBe(true);
  });
});

describe('nombreImagenDeUri', () => {
  it('extrae el nombre de una uri local', () => {
    expect(
      nombreImagenDeUri('file:///data/user/0/com.anonymous.mybusiness/files/productos/producto_abc123.jpg'),
    ).toBe('producto_abc123.jpg');
  });

  it('acepta ruta sin esquema file://', () => {
    expect(nombreImagenDeUri('/data/user/0/app/files/productos/a.jpg')).toBe('a.jpg');
  });

  it('descarta query y fragmento', () => {
    expect(nombreImagenDeUri('file:///x/productos/a.jpg?v=2#top')).toBe('a.jpg');
  });

  it('devuelve null cuando no hay nombre de archivo', () => {
    expect(nombreImagenDeUri('file:///x/productos/')).toBeNull();
    expect(nombreImagenDeUri('')).toBeNull();
  });

  it('devuelve null para rutas de directorio', () => {
    expect(nombreImagenDeUri('file:///x/productos/..')).toBeNull();
    expect(nombreImagenDeUri('file:///x/productos/.')).toBeNull();
  });

  it('devuelve null si el nombre trae caracteres raros', () => {
    expect(nombreImagenDeUri('file:///x/mi foto.jpg')).toBeNull();
    expect(nombreImagenDeUri('file:///x/café.png')).toBeNull();
  });
});
