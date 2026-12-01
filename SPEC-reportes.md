# Spec: mybusiness — Reportes

Módulo: `reportes`. Depende de `ventas` + `venta_lineas`, `productos` (SPEC-core).

## Objective

Pestaña **Reportes** como hub: botones que abren reportes específicos. Primer
entregable: **Reporte diario** y **Reporte mensual** de ventas.

- **Diario**: para un día seleccionable, agrupar las ventas **por producto**
  (cantidad vendida y monto), más el **total del día** desglosado en **contado**
  y **crédito**.
- **Mensual**: para un mes seleccionable, **matriz producto × día** (cantidad y
  monto por celda) con **totales por producto** y **totales por día**, para
  estudiar **qué días son mejores para qué productos**. Incluye total del mes
  desglosado en contado y crédito.
- **Ventas por cliente**: seleccionar un cliente y ver **todas sus ventas**
  (fecha, tipo, estado, líneas, pagado y deuda, con totales), pudiendo
  **anular** una venta desde ahí. Incluye un interruptor "Ver anuladas".
- La estructura del hub debe permitir añadir reportes futuros sin rediseñar.

Usuario: dueño del negocio (uso personal, offline). Éxito = poder responder
"qué vendí hoy y por cuánto" y "qué días rinden más cada producto este mes"
sin red.

## Tech Stack

Igual que SPEC-core. Sin dependencias nuevas (fechas con `Date` local del
dispositivo; no se añade dayjs).

## Commands

```bash
npx tsc --noEmit
npx expo lint
npx vitest run
npm run apk          # APK release (docker/build-apk.sh)
```

## Project Structure

```text
src/
  app/(tabs)/reportes/
    _layout.tsx        # Stack del tab Reportes (header por pantalla)
    index.tsx          # hub con botones (Diario, Mensual, Por cliente; futuros)
    diario.tsx         # reporte diario
    mensual.tsx        # reporte mensual (matriz)
    clientes.tsx       # ventas por cliente (+ anular venta)
  services/reportes.ts       # lógica pura y testeable (agrupación)
  services/reportes.test.ts
  repositories/reportes.ts   # consulta de ventas + líneas en un rango
```

`src/app/(tabs)/reportes.tsx` (placeholder actual) se elimina al crear la carpeta.

## Code Style

Sin lógica de negocio en `app/` ni componentes: el agrupamiento vive en
`services/reportes.ts` (funciones puras); el repo solo consulta; las pantallas
solo pintan. TypeScript estricto, sin comentarios salvo pedido.

Ejemplo (servicio puro):

```ts
export interface FilaProductoDia {
  productoId: string;
  nombre: string;
  cantidad: number;
  monto: number;
}

export function resumenDiario(ventas: VentaParaReporte[], fechaLocal: string): ResumenDiario;
```

## Modelo / Reglas de datos

- Ventas consideradas: `estado <> 'anulada'` y `deleted_at IS NULL` (incluye
  **crédito y contado**).
- "Total vendido" = `SUM(ventas.total)` del periodo, **desglosado por
  `tipo`** (`contado` vs `credito`).
- En el **reporte diario**, el agrupado por producto muestra el monto de
  **contado** y de **crédito** en columnas separadas (`ProductoAgrupado.contado`
  / `.credito`). El bloque **Cobros del día** separa lo cobrado a ventas del
  propio día de lo cobrado a **ventas anteriores** (`resumenPagos(pagos, fecha)`
  compara `fecha_venta` del pago con el día del reporte).
- Adicionalmente, el reporte diario muestra una sección **Facturas cobradas
  hoy**: todos los cobros recibidos esa fecha (incluso abonos parciales), con
  cliente, fecha de la venta, total de la factura y monto cobrado, agrupados en
  **Ventas de hoy** y **Ventas anteriores** (`facturasPagadas`).
  Además, para las facturas anteriores se muestra el **monto total por
  producto** (`productosDeFacturasCobradas`, deduplicando ventas con varios
  cobros), con cantidad y monto.
- **Pagado por venta** (`pagadoDeVenta` en `services/ventas.ts`): las de
  **contado** ya están pagadas por su total aunque no tengan filas en `pagos`;
  a **crédito** se suma el libro de `pagos` y, si el estado es `cerrada`, se
  toma el total. Así "Pagado" = "Vendido" cuando el cliente pagó todo, sea
  contado o crédito (y se absorben redondeos). Las anuladas no suman.
- Cantidad por producto = `SUM(venta_lineas.cantidad)`; monto por producto =
  `SUM(venta_lineas.subtotal)`.
- Se cuenta la venta por su `fecha_venta` (momento de registro).
- **Agrupación por día/mes en hora LOCAL del dispositivo** (aunque `fecha_venta`
  se guarda en UTC ISO8601). El repo consulta por rango UTC calculado desde los
  límites locales; el servicio clasifica por `Date` local.
- Producto renombrado/eliminado: se toma el nombre actual vía `LEFT JOIN`;
  si no existe, "Producto eliminado". El nombre mostrado en el reporte es
  `nombre_corto ?? nombre` cuando aplique.

## Testing Strategy

- **Vitest** (`src/**/*.test.ts`), unit puro en `services/reportes.test.ts`:
  - límites de día/mes en hora local; desglose contado/crédito.
  - agrupación por producto (cantidad y monto) y orden por monto desc.
  - matriz mensual: celda por (producto, día), totales por producto y por día.
  - exclusión de anuladas y soft-deleted.
- Verificación manual en dispositivo (navegables día/mes, matriz con scroll
  horizontal) con `adb shell uiautomator dump`.

## Boundaries

- Always: `npx expo lint` + `npx tsc --noEmit` antes de done; reportes son
  **solo lectura** (no escriben en DB ni outbox).
- Ask first: dependencias nuevas, `app.json`, cambios de esquema.
- Never: lógica de negocio en pantallas/componentes; borrar tests sin
  justificación.

## Success Criteria

- [ ] Hub Reportes con botones a **Diario** y **Mensual** (y espacio para futuros).
- [ ] Diario: selector de día; lista por producto (cantidad + monto) y total del
      día con desglose **contado / crédito**.
- [ ] Mensual: selector de mes; matriz **producto × día** (cantidad y monto) con
      **totales por producto** y **totales por día**, y total del mes con desglose
      contado / crédito.
- [ ] No incluye ventas anuladas ni borradas.
- [ ] Día/mes navegables (anterior / siguiente).
- [ ] **Ventas por cliente**: elegir cliente, ver todas sus ventas con totales y
      **anular** una venta (con confirmación); las anuladas dejan de contar en
      reportes y morosos y se pueden ver con el interruptor.
- [ ] Funciones de reporte cubiertas por tests puros; `tsc` + lint en verde.
- [ ] Verificado en dispositivo Android.

## Open Questions

- ¿El "total por producto" del diario debe ser monto (`subtotal`) o solo
  cantidad? → por defecto **ambos** (cantidad + monto).
- ¿Se quieren exportar/compartir (CSV/PDF) más adelante? Fuera de alcance ahora.
- Reportes futuros (por área, por cliente, morosidad) se añadirán como rutas
  nuevas bajo el hub `reportes/`.
