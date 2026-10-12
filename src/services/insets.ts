/**
 * Contrato geometrico de las barras del sistema para los sheets.
 *
 * Existe por una razon concreta: la barra inferior NO tiene altura fija. En este
 * proyecto se midio en un Motorola (Android 12) con `dumpsys window`:
 *
 *     InsetsSource type=ITYPE_NAVIGATION_BAR frame=[0,2409][1080,2460]
 *
 * o sea 51 px fisicos = 24 dp a densidad 340. En otro movil con fuente de
 * sistema mas grande esa barra crece (Medida: 66 px), y con barras altas
 *ematicas puede llegar a 96 px. Cualquier padding fijo (24 dp, 48 dp, lo que
 * sea) SOLO es correcto en el movil donde se midio.
 *
 * La regla del proyecto: el padding de los sheets SIEMPRE sale de los insets que
 * reporta el sistema en runtime. Este modulo no calcula el padding, solo declara
 * el contrato que los tests deben uphold:
 *
 *   paddingBottom >= insetBottomReal   (el contenido nunca queda bajo la barra)
 *   paddingTop    >= insetTopReal
 *
 * Los tests recorren varios perfiles de barra (pequena, fuente grande, alta,
 * gesto con inset 0, landscape) para demostrar que el layout se adapta. Un
 * valor fijo no puede pasar esa bateria, asi que la prueba protege contra
 * reintroducir un literal.
 */

/** Perfil de barras del sistema en dp, tal como lo entrega el sistema. */
export interface SystemBarInsets {
  /** dp bajo la barra de estado (cutout/notch). */
  top: number;
  /** dp bajo la barra de navegacion inferior. 0 con navegacion por gestos. */
  bottom: number;
  /** dp bajo la barra lateral en landscape con cutout. */
  left: number;
  /** dp bajo la barra lateral en landscape con cutout. */
  right: number;
}

/**
 * Perfiles reales de barras usados por los tests.
 *
 * Origen de los numeros: `dumpsys window` en el Motorola de pruebas y medidas
 * documentadas de barras de otros fabricantes. Sirven para simular en CI
 * dispositivos que no tenemos fisicamente.
 */
interface PerfilBarras {
  nombre: string;
  /** Barra de 3 botones, dp. */
  tresBotones: number;
  /** Navegacion por gestos: barra minima superpuesta, dp. */
  gestos: number;
}

export const PERFILES_BARRAS: readonly PerfilBarras[] = [
  // Medido en este proyecto: 51 px / (340/160) = 24 dp.
  { nombre: 'motorola-3-botones-medido', tresBotones: 24, gestos: 16 },
  // Mismo movil con fuente de sistema +30%: la barra crece.
  { nombre: 'motorola-fuente-grande', tresBotones: 31, gestos: 16 },
  // Barra alta tipica (Samsung One UI,-range alto, etc).
  { nombre: 'samsung-barra-alta', tresBotones: 48, gestos: 24 },
  // Barra muy alta: fuente de accesibilidad al maximo.
  { nombre: 'fuente-accesibilidad-max', tresBotones: 60, gestos: 24 },
  // Navegacion por gestos: inset pequeno pero no 0.
  { nombre: 'gestos-overlay', tresBotones: 0, gestos: 16 },
];

/**
 * Padding inferior que un sheet necesita para que su contenido no quede bajo
 * las barras del sistema.
 *
 * Devolver el inset crudo es lo correcto; la funcion existe para que los tests
 * tengan un punto unico contra el que comparar cualquier valor calculado.
 */
export function paddingInferiorRequerido(insets: SystemBarInsets): number {
  return Math.max(0, insets.bottom);
}

/** Padding superior que un sheet necesita para no quedar bajo el cutout. */
export function paddingSuperiorRequerido(insets: SystemBarInsets): number {
  return Math.max(0, insets.top);
}