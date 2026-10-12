import { Directory, File, Paths } from 'expo-file-system';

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