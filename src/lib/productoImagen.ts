import { Directory, File, Paths } from 'expo-file-system';
import { base64ToBytes } from './base64';

/** Tope para embeber una imagen en el payload de sync (~8MB en base64). */
export const MAX_IMAGEN_SYNC_BYTES = 6 * 1024 * 1024;

function dirProductos(): Directory {
  const dir = new Directory(Paths.document, 'productos');
  if (!dir.exists) {
    dir.create({ intermediates: true });
  }
  return dir;
}

/** Copia la imagen elegida (viene de la cache del picker) a almacenamiento duradero. */
export async function guardarImagenProducto(origenUri: string): Promise<string> {
  const origen = new File(origenUri);
  if (!origen.exists) {
    throw new Error('No se pudo leer la imagen seleccionada');
  }
  const nombre = `producto_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}.jpg`;
  const destino = new File(dirProductos(), nombre);
  await origen.copy(destino);
  return destino.uri;
}

/** Borra la imagen persistida de un producto, si existe y esta bajo nuestra carpeta. */
export function eliminarImagenProducto(uri: string | null | undefined): void {
  if (!uri) {
    return;
  }
  try {
    const dir = dirProductos();
    const archivo = new File(uri);
    if (archivo.exists && uri.startsWith(dir.uri)) {
      archivo.delete();
    }
  } catch {
    // La imagen no existe o no se puede tocar: no es bloqueante.
  }
}

/**
 * Lee la imagen local como base64 para enviarla por sync. Devuelve null si no
 * hay archivo, si la ruta no es local o si supera el tope (para no reventar el frame).
 */
export function leerImagenBase64(uri: string | null | undefined): string | null {
  if (!uri) return null;
  try {
    const archivo = new File(uri);
    if (!archivo.exists || archivo.size === 0 || archivo.size > MAX_IMAGEN_SYNC_BYTES) {
      return null;
    }
    return archivo.base64Sync();
  } catch {
    return null;
  }
}

/**
 * Escribe en disco una imagen recibida por sync y devuelve su URI local. La ruta
 * viene de otro dispositivo, por eso se guarda con nombre propio.
 */
export function guardarImagenDesdeBase64(base64: string): string | null {
  if (!base64) return null;
  try {
    const nombre = `producto_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}.jpg`;
    const destino = new File(dirProductos(), nombre);
    if (destino.exists) destino.delete();
    destino.create({ intermediates: true });
    destino.write(base64ToBytes(base64));
    return destino.uri;
  } catch {
    return null;
  }
}

/**
 * Escribe en el almacenamiento local una imagen recuperada de un respaldo y
 * devuelve su uri. El nombre viene del respaldo para que el cambio de uri en
 * `productos.imagen_uri` sea predecible.
 */
export function guardarImagenLocal(nombre: string, datos: Uint8Array): string | null {
  try {
    const destino = new File(dirProductos(), nombre);
    if (destino.exists) destino.delete();
    destino.create({ intermediates: true });
    destino.write(datos);
    return destino.uri;
  } catch {
    return null;
  }
}
