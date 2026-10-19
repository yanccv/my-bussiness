import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { StorageAccessFramework, writeAsStringAsync } from 'expo-file-system/legacy';
import * as SQLite from 'expo-sqlite';
import { eq } from 'drizzle-orm';
import { bloquearBase, closeDb, getDb, getSqlite, rutaBaseDeDatos } from '@/db/client';
import { device_meta, sync_meta } from '@/db/schema';
import { newId, nowIsoUtc } from '@/repositories/base';
import { useSyncStore } from '@/sync/state/syncStore';
import {
  RESPALDO_CONFIG_KEY,
  RESPALDO_CONSERVAR,
  RESPALDO_ULTIMO_PROGRAMADO_KEY,
  debeEjecutarRespaldo,
  esNombreRespaldo,
  esTextoBase64Sqlite,
  nombreRespaldo,
  normalizarProgramacion,
  proximoRespaldo,
  purgarRespaldos,
  serializarProgramacion,
  TABLA_IMAGENES_RESPALDO,
  nombreImagenDeUri,
  type ProgramacionRespaldo,
} from './respaldoPlan';
import { guardarImagenLocal } from '@/lib/productoImagen';

const DIR_RESPALDOS = 'respaldos';
const NOMBRE_TEMPORAL = 'respaldo-temporal.db';

/** Tablas de la primera migracion: si no estan, el archivo no es de esta app. */
const TABLAS_REQUERIDAS = ['productos', 'device_meta', 'sync_meta'];

/** Los primeros 16 bytes de cualquier base SQLite: "SQLite format 3" + NUL. */
const CABECERA_SQLITE = [
  83, 81, 76, 105, 116, 101, 32, 102, 111, 114, 109, 97, 116, 32, 51, 0,
];

export interface RespaldoInfo {
  nombre: string;
  uri: string;
  tamano: number;
  modificadoEn: Date;
}

export type OrigenRespaldo = { nombre: string } | { archivo: File };

function dirRespaldos(): Directory {
  const dir = new Directory(Paths.document, DIR_RESPALDOS);
  if (!dir.exists) {
    dir.create({ intermediates: true });
  }
  return dir;
}

/** Directorio como ruta de sistema, que es lo que `openDatabaseSync` espera. */
function rutaDir(dir: Directory): string {
  return dir.uri.replace(/^file:\/\//, '');
}

function uriDe(rutaAbsoluta: string): string {
  return rutaAbsoluta.startsWith('file://') ? rutaAbsoluta : `file://${rutaAbsoluta}`;
}

function infoDe(archivo: File): RespaldoInfo {
  const inf = archivo.info();
  return {
    nombre: archivo.name,
    uri: archivo.uri,
    tamano: inf.size ?? 0,
    modificadoEn: new Date(inf.modificationTime ?? Date.now()),
  };
}

function borrarSiExiste(archivo: File): void {
  if (archivo.exists) archivo.delete();
}

// ---------------------------------------------------------------------------
// Programacion
// ---------------------------------------------------------------------------

async function leerClave(key: string): Promise<string | null> {
  const rows = await getDb()
    .select()
    .from(sync_meta)
    .where(eq(sync_meta.key, key))
    .limit(1);
  return rows.length > 0 ? (rows[0].value ?? null) : null;
}

async function escribirClave(key: string, value: string): Promise<void> {
  const db = getDb();
  const now = nowIsoUtc();
  const existing = await db.select().from(sync_meta).where(eq(sync_meta.key, key)).limit(1);
  if (existing.length > 0) {
    await db.update(sync_meta).set({ value, updated_at: now }).where(eq(sync_meta.key, key));
    return;
  }
  await db.insert(sync_meta).values({ id: newId(), key, value, updated_at: now });
}

export async function leerProgramacion(): Promise<ProgramacionRespaldo> {
  return normalizarProgramacion(await leerClave(RESPALDO_CONFIG_KEY));
}

export async function guardarProgramacion(programacion: ProgramacionRespaldo): Promise<void> {
  await escribirClave(RESPALDO_CONFIG_KEY, serializarProgramacion(programacion));
}

async function leerUltimoProgramado(): Promise<Date | null> {
  const crudo = await leerClave(RESPALDO_ULTIMO_PROGRAMADO_KEY);
  if (!crudo) return null;
  const fecha = new Date(crudo);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

export async function proximoRespaldoProgramado(): Promise<Date | null> {
  const programacion = await leerProgramacion();
  if (!programacion.habilitado) return null;
  const ultimo = await leerUltimoProgramado();
  if (debeEjecutarRespaldo(programacion, new Date(), ultimo)) return new Date();
  return proximoRespaldo(programacion, new Date());
}

// ---------------------------------------------------------------------------
// Listado
// ---------------------------------------------------------------------------

export function listarRespaldos(): RespaldoInfo[] {
  const dir = dirRespaldos();
  const infos: RespaldoInfo[] = [];
  for (const entrada of dir.list()) {
    if (!(entrada instanceof File) || !esNombreRespaldo(entrada.name)) continue;
    try {
      infos.push(infoDe(entrada));
    } catch {
      // Archivo ilegible: no puede ser un respaldo utilizable.
    }
  }
  return infos.sort((a, b) => (a.nombre < b.nombre ? 1 : -1));
}

export function borrarRespaldo(nombre: string): void {
  if (!esNombreRespaldo(nombre)) {
    throw new Error('Nombre de respaldo no valido');
  }
  const archivo = new File(dirRespaldos(), nombre);
  if (archivo.exists) archivo.delete();
}

// ---------------------------------------------------------------------------
// Creacion
// ---------------------------------------------------------------------------

/** Unica copia en vuelo: crear dos veces a la vez reabriria el mismo archivo. */
let respaldoEnCurso: Promise<RespaldoInfo> | null = null;

/**
 * Copia consistente de la base con el API de backup de SQLite (no un `cp` del
 * archivo, que en WAL podria quedar a medias). El destino se deja en modo
 * rollback-journal para que sea un unico archivo autocontenido.
 */
export function crearRespaldo(): Promise<RespaldoInfo> {
  if (respaldoEnCurso) return respaldoEnCurso;
  const promesa = crearRespaldoInterno().finally(() => {
    respaldoEnCurso = null;
  });
  respaldoEnCurso = promesa;
  return promesa;
}

async function crearRespaldoInterno(): Promise<RespaldoInfo> {
  const dir = dirRespaldos();
  const nombre = nombreRespaldo(new Date());
  const destino = new File(dir, nombre);
  borrarSiExiste(destino);

  const destinoDb = SQLite.openDatabaseSync(nombre, undefined, rutaDir(dir));
  try {
    await SQLite.backupDatabaseAsync({
      sourceDatabase: getSqlite(),
      destDatabase: destinoDb,
    });
    destinoDb.execSync('PRAGMA journal_mode = DELETE;');
    adjuntarImagenes(destinoDb);
  } catch (error) {
    await destinoDb.closeAsync().catch(() => {});
    borrarSiExiste(destino);
    throw error;
  }
  await destinoDb.closeAsync();

  for (const sufijo of ['-wal', '-shm']) {
    borrarSiExiste(new File(dir, `${nombre}${sufijo}`));
  }

  purgar();
  // Marcar la franja aqui hace que un respaldo manual cubra el programado del
  // dia. Si la marca falla no se avisa: el archivo si existe y lo peor que
  // puede pasar es que el programado repita mas tarde.
  await escribirClave(RESPALDO_ULTIMO_PROGRAMADO_KEY, new Date().toISOString()).catch(() => {});
  return infoDe(destino);
}

function purgar(): void {
  const { eliminar } = purgarRespaldos(listarRespaldos(), RESPALDO_CONSERVAR);
  for (const item of eliminar) {
    try {
      borrarRespaldo(item.nombre);
    } catch {
      // Un archivo que no se pudo borrar no debe abortar el respaldo nuevo.
    }
  }
}

/**
 * Si hoy esta programado, ya paso la hora y todavia no corrio, crea el
 * respaldo y lo marca. Devuelve `null` cuando no toca. Los errores se
 * propagan: no marcar como hecho un respaldo que fallo.
 */
export async function ejecutarRespaldoProgramado(): Promise<RespaldoInfo | null> {
  const programacion = await leerProgramacion();
  if (!programacion.habilitado) return null;
  const ultimo = await leerUltimoProgramado();
  if (!debeEjecutarRespaldo(programacion, new Date(), ultimo)) return null;
  return crearRespaldo();
}

/** Ejecuta un paso y deja en el log cual fue el que fallo. */
async function paso<T>(nombre: string, fn: () => Promise<T> | T): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.error(`[respaldo] fallo en "${nombre}"`, error);
    throw error;
  }
}

/**
 * Copia las imagenes referenciadas por `productos.imagen_uri` dentro del
 * respaldo, en una tabla temporal, para que el archivo sea autocontenido.
 */
function adjuntarImagenes(db: SQLite.SQLiteDatabase): void {
  const filas = getSqlite().getAllSync<{ imagen_uri: string | null }>(
    'SELECT imagen_uri FROM productos WHERE imagen_uri IS NOT NULL',
  );
  const uris = [...new Set(filas.map((f) => f.imagen_uri ?? '').filter((u) => u.length > 0))];
  if (uris.length === 0) return;

  db.execSync(
    `CREATE TABLE IF NOT EXISTS ${TABLA_IMAGENES_RESPALDO} ` +
      '(uri TEXT PRIMARY KEY, nombre TEXT NOT NULL, datos BLOB NOT NULL)',
  );
  db.withTransactionSync(() => {
    for (const uri of uris) {
      const nombre = nombreImagenDeUri(uri);
      if (!nombre) continue;
      try {
        const archivo = new File(uri);
        if (!archivo.exists) continue;
        const datos = archivo.bytesSync();
        if (datos.length === 0) continue;
        db.runSync(
          `INSERT OR REPLACE INTO ${TABLA_IMAGENES_RESPALDO} (uri, nombre, datos) VALUES (?, ?, ?)`,
          [uri, nombre, datos],
        );
      } catch (error) {
        // Una imagen ilegible no debe impedir guardar el respaldo.
        console.warn('[respaldo] imagen omitida', uri, error);
      }
    }
  });
}

/**
 * Escribe en disco las imagenes que trajeron el respaldo, reescribe
 * `productos.imagen_uri` a la ruta local (los paths de otro dispositivo no
 * sirven) y borra la tabla temporal. Nunca falla la restauracion por esto.
 */
function restaurarImagenes(db: SQLite.SQLiteDatabase): void {
  const tabla = TABLA_IMAGENES_RESPALDO;
  const existe = db.getFirstSync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
    tabla,
  );
  if (!existe) return;

  const filas = db.getAllSync<{ uri: string; nombre: string; datos: Uint8Array }>(
    `SELECT uri, nombre, datos FROM ${tabla}`,
  );
  let restauradas = 0;
  for (const fila of filas) {
    try {
      const local = guardarImagenLocal(fila.nombre, fila.datos);
      if (!local) continue;
      if (local !== fila.uri) {
        db.runSync('UPDATE productos SET imagen_uri = ? WHERE imagen_uri = ?', [local, fila.uri]);
      }
      restauradas += 1;
    } catch (error) {
      console.warn('[respaldo] imagen no restaurada', fila.uri, error);
    }
  }
  db.execSync(`DROP TABLE ${tabla}`);
  console.log(`[respaldo] imagenes restauradas: ${restauradas}/${filas.length}`);
}

/** Loguea estado del archivo de la base y si una reapertura independiente escribe. */
function registrarDiagnostico(ruta: string): void {
  try {
    const archivo = new File(uriDe(ruta));
    const inf = archivo.info();
    console.error(`[respaldo] diagnostico: ruta=${ruta} existe=${inf.exists} tam=${inf.size ?? -1}`);
  } catch (e) {
    console.error('[respaldo] diagnostico de archivo fallo', e);
  }
  try {
    const corte = ruta.lastIndexOf('/');
    const db = SQLite.openDatabaseSync(ruta.slice(corte + 1), { useNewConnection: true }, ruta.slice(0, corte));
    try {
      db.execSync('PRAGMA user_version');
      db.execSync('CREATE TABLE IF NOT EXISTS _sondeo_restauracion (x)');
      db.execSync('DROP TABLE IF EXISTS _sondeo_restauracion');
      console.error('[respaldo] diagnostico: reapertura independiente ESCRIBE bien');
    } finally {
      db.closeSync();
    }
  } catch (e) {
    console.error('[respaldo] diagnostico: reapertura independiente NO escribe', e);
  }
}

// ---------------------------------------------------------------------------
// Restauracion
// ---------------------------------------------------------------------------

const NOMBRE_CONVERTIDO = 'respaldo-convertido.db';

/**
 * El exportador viejo escribia el respaldo como texto base64 en vez de
 * binario. Esos archivos se convierten aqui a una copia binaria valida;
 * los binarios pasan tal cual.
 */
async function convertirASqliteSiBase64(fuente: File): Promise<File> {
  try {
    validarCabecera(fuente);
    return fuente;
  } catch (error) {
    const texto = await fuente.text();
    if (!esTextoBase64Sqlite(texto)) throw error;
    const convertido = new File(Paths.cache, NOMBRE_CONVERTIDO);
    borrarSiExiste(convertido);
    await writeAsStringAsync(convertido.uri, texto, { encoding: 'base64' });
    validarCabecera(convertido);
    return convertido;
  }
}

function validarCabecera(archivo: File): void {
  const tamano = archivo.info().size ?? 0;
  if (tamano < CABECERA_SQLITE.length) {
    throw new Error('El archivo es demasiado pequeno para ser un respaldo');
  }
  const handle = archivo.open(FileMode.ReadOnly);
  try {
    const bytes = handle.readBytes(CABECERA_SQLITE.length);
    // Check for SQLite magic
    let esSqlite = true;
    for (let i = 0; i < CABECERA_SQLITE.length; i += 1) {
      if (bytes[i] !== CABECERA_SQLITE[i]) {
        esSqlite = false;
        break;
      }
    }
    // Check for gzip magic 0x1f 0x8b
    if (!esSqlite && bytes[0] === 0x1f && bytes[1] === 0x8b) {
      throw new Error('El archivo parece estar comprimido (.gz). Descomprímelo antes de restaurarlo.');
    }
    if (!esSqlite) {
      throw new Error('El archivo no es una base de datos SQLite');
    }
  } finally {
    handle.close();
  }
}

/** Abre el candidato en un connection aparte y comprueba que es de esta app. */
function validarContenido(archivo: File): void {
  const db = SQLite.openDatabaseSync(
    archivo.name,
    { useNewConnection: true },
    rutaDir(archivo.parentDirectory),
  );
  try {
    const tablas = new Set(
      db.getAllSync<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'").map(
        (r) => r.name,
      ),
    );
    const faltan = TABLAS_REQUERIDAS.filter((t) => !tablas.has(t));
    if (faltan.length > 0) {
      throw new Error('El archivo no es un respaldo de esta aplicacion');
    }
  } finally {
    db.closeSync();
  }
}

/**
 * Reemplaza la base actual por el respaldo. La identidad del dispositivo
 * (`device_meta`) se conserva: es propia del equipo y reutilizar la de otro
 * dispositivo haria que dos equipos se presentaran con el mismo id en sync.
 */
export async function restaurarRespaldo(origen: OrigenRespaldo): Promise<void> {
  const estado = useSyncStore.getState().status;
  if (estado === 'connecting' || estado === 'syncing') {
    throw new Error('Espera a que termine la sincronizacion antes de restaurar');
  }

  const temporal = new File(Paths.cache, NOMBRE_TEMPORAL);
  let fuente: File;
  if ('nombre' in origen) {
    if (!esNombreRespaldo(origen.nombre)) throw new Error('Nombre de respaldo no valido');
    fuente = new File(dirRespaldos(), origen.nombre);
    if (!fuente.exists) throw new Error('El respaldo ya no existe');
  } else {
    if (!origen.archivo.exists) throw new Error('No se pudo leer el archivo elegido');
    borrarSiExiste(temporal);
    try {
      await origen.archivo.copy(temporal);
    } catch (e) {
      borrarSiExiste(temporal);
      throw e;
    }
    fuente = temporal;
  }

  try {
    fuente = await convertirASqliteSiBase64(fuente);
    validarCabecera(fuente);
    validarContenido(fuente);

    const rutaPrincipal = rutaBaseDeDatos();
    const identidad = await getDb().select().from(device_meta);

    // Bloqueado hasta tener el archivo nuevo en su lugar: si otro consumidor
    // reabre la base durante los awaits de abajo, su conexion queda ligada al
    // archivo viejo (reemplazado) y SQLite falla con "read-only".
    bloquearBase(true);
    try {
      await paso('cerrar la base', () => closeDb());

      // La copia se hace a un archivo al lado y el cambio es un rename: la base
      // actual no se borra nunca antes de tener la nueva completa, asi que un
      // disco lleno deja la app arrancando con sus datos de siempre.
      const destino = new File(uriDe(`${rutaPrincipal}.nuevo`));
      borrarSiExiste(destino);
      try {
        await paso('copiar el respaldo', () => fuente.copy(destino));
      } catch (error) {
        borrarSiExiste(destino);
        throw error;
      }
      // El WAL del archivo viejo tiene que irse antes de poner el nuevo delante.
      for (const sufijo of ['-wal', '-shm']) {
        borrarSiExiste(new File(uriDe(`${rutaPrincipal}${sufijo}`)));
      }
      await paso('reemplazar la base', () =>
        destino.move(new File(uriDe(rutaPrincipal)), { overwrite: true }),
      );
    } finally {
      bloquearBase(false);
    }

    let restaurada;
    try {
      restaurada = getDb();
    } catch (error) {
      console.error('[respaldo] fallo en "reabrir la base"', error);
      registrarDiagnostico(rutaPrincipal);
      throw error;
    }
    await paso('restaurar la identidad', async () => {
      await restaurada.delete(device_meta);
      if (identidad.length > 0) {
        await restaurada.insert(device_meta).values(identidad);
      }
    });
    await paso('restaurar las imagenes', () => {
      restaurarImagenes(getSqlite());
      return undefined;
    });

    useSyncStore.getState().resetPeers();
  } finally {
    borrarSiExiste(temporal);
    borrarSiExiste(new File(Paths.cache, NOMBRE_CONVERTIDO));
  }
}

export async function exportarRespaldo(nombre: string): Promise<string> {
  if (!esNombreRespaldo(nombre)) {
    throw new Error('Nombre de respaldo no valido');
  }
  const origen = new File(dirRespaldos(), nombre);
  if (!origen.exists) {
    throw new Error('El respaldo ya no existe');
  }
  const permisos = await StorageAccessFramework.requestDirectoryPermissionsAsync();
  if (!permisos.granted || !permisos.directoryUri) {
    throw new Error('No se concedieron permisos para guardar el archivo');
  }
  const carpeta = permisos.directoryUri;
  const uriDestino = await StorageAccessFramework.createFileAsync(
    carpeta,
    nombre,
    'application/x-sqlite3',
  );
  // Escritura binaria: si se omite `encoding: 'base64'` el texto base64 se
  // graba tal cual y el archivo restaurado deja de ser una base de datos.
  await StorageAccessFramework.writeAsStringAsync(uriDestino, await origen.base64(), {
    encoding: 'base64',
  });
  return uriDestino;
}
