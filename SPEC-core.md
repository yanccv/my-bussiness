# Spec: mybusiness (core)

## Objective
App Android **offline-first** para uso personal (multi-dispositivo). Gestionar **venta + crédito** a clientes.
- 80% uso sin red → todo debe funcionar 100% offline (crear/editar/borrar todas las entidades)
- 20% sincronización → bidireccional cuando hay conexión, usando **fecha/hora** por entidad/operación para decidir. Resolución de **conflictos manual**

## Tech Stack
- Expo SDK **57.0.26** + React Native 0.86.3 + React 19.2.3 + TypeScript 6.0.3
- Expo Router (rutas en `src/app/`)
- **expo-sqlite** + **Drizzle ORM** (SQL-first, tipado, migraciones expand/contract)
- dayjs (comparar timestamps ISO8601 UTC)
- Sin auth (local/dispositivo personal)

## Commands
```bash
npx expo start
npx expo lint
npx tsc --noEmit
npx expo-doctor
npx expo install --fix
npx expo install <package>
bunx eas-cli@latest build --profile development
bunx eas-cli@latest build --profile preview
bunx eas-cli@latest build --profile production
bunx eas-cli@latest update
```

## Project Structure
```text
src/
  app/                # Expo Router (tabs: ventas, maestros, gastos, morosos, reportes)
  components/         # UI puro
  db/                 # schema, migrations, sqlite client
  repositories/       # datos + outbox
  services/           # lógica negocio pura (testeable) + insets.ts (contrato de barras)
  sync/               # outbox, sync engine, conflict resolver (manual)
  types/              # tipos compartidos
  lib/                # config/utils
  utils/              # helpers
tasks/
SPEC-core.md
```

## Code Style
- TypeScript strict
- Sin comentarios salvo pedido explícito
- Funcional + hooks
- Sin lógica negocio en `app/` ni componentes
- snake_case en SQLite
- PascalCase componentes, camelCase funciones/vars
- Cambios incrementales

## Modelo de datos MVP
Entidades: `clientes`, `productos`, `areas_venta`, `ventas`, `venta_lineas`, `pagos`, `morosos_view`, `outbox`, `sync_meta`, `device_meta`.

Campos clave:
- `id` UUID v4
- `created_at`, `updated_at` ISO8601 UTC (sync + resolución manual)
- `deleted_at` (soft delete, tombstones)
- `version` (int)

## Outbox + Idempotencia
Tabla `outbox` con: `id`, `operation_id` (UUIDv4, idempotente), `origin_device_id` (id del dispositivo que produjo la operación; anti-eco), `entity_type`, `entity_id`, `action` (create/update/delete), `payload` (json), `seq` (monotónico), `created_at`, `last_attempt_at`, `attempts`, `next_attempt_at`, `status` (pending/sending/failed/sent/aborted), `error`, `lease_owner`, `lease_until`.

`device_meta` guarda la identidad real del dispositivo: al arrancar, `ensureDevice` (`src/db/client.ts`) genera un `device_id` (UUID) por instalación y rota el centinela legacy `primary-device` conservando `last_seq` (ver `src/sync/deviceId.ts`).

Política: backoff exponencial + jitter 10–20%, cap 5–10 min, máx 10–12 intentos, retry solo red disponible, evitar doble envío con lease.

Sync bidireccional: pull por `updated_at > last_sync_at` con tombstones; push outbox ordenado. **Resolución manual de conflictos**: detectar solape, mostrar diff minimal (local vs remoto + timestamps), usuario elige (local/remoto/fusionar). Generar nueva operación tras resolución.

## Testing Strategy
- **Vitest** (no Jest): `vitest.config.mts`, `environment: 'node'`, incluye `src/**/*.test.ts`
- Unit: servicios puros (reglas negocio, geometría de insets)
- Integration: repos + Drizzle + `node:sqlite` (migraciones aplicadas de verdad)
- Manual/dispositivo Android: lo que un test unitario no puede cubrir (teclado,
  barras del sistema, `Dialog` de `<Modal>`). Medir con `adb shell uiautomator
  dump` y `dumpsys window`, no a ojo.
- Sin % obligatorio; foco: no romper + casos críticos

### La UI de Android edge-to-edge necesita verificación en dispositivo
El teclado y las barras del sistema no se pueden probar en un test de Node: son
comportamiento nativo del `Dialog` de `<Modal>`. Un test puede fijar el contrato
(`src/services/insets.test.ts` lo hace para los insets), pero que el campo
enfocado quede visible solo se confirma en el móvil.

Medición útil, cuando algo "parece tapado":

```bash
adb shell dumpsys window | grep ITYPE_NAVIGATION_BAR   # frame real de la barra
adb shell dumpsys input_method | grep mInputShown       # teclado abierto
adb shell uiautomator dump /sdcard/ui.xml               # bounds reales de cada elemento
```

Cuidado con `dumpsys window displays`: el campo `app=...` no es el borde de la
barra de navegación y usarlo como tal da falsos positivos. La fuente fiable es
`ITYPE_NAVIGATION_BAR frame=[...]`. Ojo también con la densidad: el móvil de
pruebas usa density override 340 sobre 400, así que px y dp no son
intercambiables (51 px = 24 dp, no 51 dp).

## Boundaries
- Always: `npx expo lint` + `npx tsc --noEmit` antes de done. Soft delete + timestamps. Validar inputs.
- Ask first: deps nativos, app.json, perfiles EAS, tocar ios/android, schema breaking.
- Never: secretos, editar ios/android generados, borrar tests sin justificación, lógica en componentes/app.

## Success Criteria
- [ ] CRUD 100% offline: clientes, productos, áreas de venta
- [ ] Ventas con líneas + totales correctos
- [ ] Pagos + listado morosos (saldo pendiente)
- [ ] Validar stock, totales, fechas
- [x] Pantallas Expo Router: tabs **Ventas**, **Maestros** (hub con Productos/Clientes/Áreas/Promociones), **Gastos**, **Morosos**, **Reportes**
- [ ] Outbox + operation_id + backoff+jitter
- [ ] Sync bidireccional + resolución manual conflictos (UI)
- [ ] Migraciones locales expand/contract sin pérdida
- [ ] lint + typecheck pasan
- [ ] Funciona en dispositivo Android

## Open Questions
- Persistencia: Drizzle + expo-sqlite (aceptado)
- EAS profiles: decidir tras primer build (usar bunx eas-cli@latest en Linux+Bun)
- Sync destino: REST/JSON cuando exista backend
- Resolución manual: diff minimal (local vs remoto + timestamps) por defecto
- Fechas: UTC siempre

## Navegación

- La barra inferior tiene 6 pestañas: **Ventas**, **Maestros**, **Gastos**, **Morosos**, **Reportes**, **Ajustes**.
- **Maestros** es un `Stack` con un hub (`index`) y las pantallas de datos maestros:
  **Productos**, **Clientes**, **Áreas** y **Promociones** (antes eran pestañas propias).
  El tab lleva `headerShown: false` y el `Stack` anidado aporta el header y el botón «+».
- **Gastos** es una pestaña propia (lista + botón «+»), ver `SPEC-gastos.md`.
- **Reportes** sigue el mismo patrón (hub + `Stack` anidado).
- **Ajustes** es un `Stack` con hub y una sola acción: **Reposición de inventario**
  (productos fabricados), ver `SPEC-reposicion.md`.

## Modales y barras del sistema

Los formularios comparten `SheetModal` (`src/components/`). Los puntos que no son
obvios y cuestan una compilación de ~25 min cada vez que se olvidan:

- **`SheetModal` es el único que sabe de insets y teclado.** Ningún modal mide
  insets por su cuenta. Añadir un modal nuevo significa envolver su contenido en
  `SheetModal`, no reimplementar el manejo de teclado.
- **`KeyboardAvoidingView behavior="height"` va dentro del modal.** Con
  `targetSdk 35+` Android es edge-to-edge y el `Dialog` del `<Modal>` de React
  Native no se redimensiona con el teclado: mantiene su alto completo y el
  contenido que queda debajo es inalcanzable. Peor: el `ScrollView` interno
  tampoco scrollea, porque su contenido cabe en su viewport, así que el fallo no
  se ve como un fallo de scroll.
- **Sin literales de `dp` para las barras.** La barra inferior cambia de alto
  según fabricante, tamaño de fuente y tipo de navegación. Se midió en un Motorola
  (Android 12) con `dumpsys window`: 51 px = 24 dp. Ese número solo es válido en
  ese móvil; con fuente grande crece. Todo sale de los insets en runtime, y
  `src/services/insets.ts` fija ese contrato con tests sobre varios perfiles.
- **`SafeAreaProvider` va dentro del modal**, no en la app: cada ventana de RN es
  un árbol de React aparte y el provider de la app no se ve desde el `Dialog`.
- **`KeyboardStickyView` NO debe usarse en estos modales.** Es tentador ponerlo en
  los footers, pero desde que `SheetModal` encoge el sheet con el teclado, el
  sticky se posiciona *sobre* el `ScrollView` y tapa los campos (medido: `Agregar`
  en y=893..936 contra el campo en 909..999). Los botones van en el flujo normal
  al final del sheet, y el `KeyboardAwareScrollView` lleva `style={{ flex: 1 }}` para
  reservarles el sitio. Un footer pegado al final del sheet nunca se superpone.
- Un `<Modal>` no debe anidarse dentro de otro: el picker de productos (`ProductoPicker`)
  se renderiza como hermano del modal padre, no dentro.

## Reglas de Ventas (no habituales)

- **Áreas de venta**: agrupaciones de clientes (grupos de compradores). Cada venta ocurre en un área concreta.
- **Agrupación en Ventas**: la lista se agrupa por área. Cada encabezado de área es **colapsable** y solo una área queda **abierta a la vez** (acordeón): al abrir otra se cierra la anterior. El estado (qué área está abierta) se **recuerda** localmente. Las **áreas sin clientes no se muestran**; los clientes sin ninguna área activa van a un único grupo **«Sin área»** al final. Un cliente en varias áreas aparece en cada una. Las áreas se ordenan alfabéticamente.
- **UI por filas**: en pantalla Ventas, cada fila = **nombre del cliente** (fijo a la izquierda). A la derecha se muestran los **productos de acceso rápido** con **scroll horizontal** (hasta **10**). Cada producto aparece con su **icono/imagen**. Un cliente **nuevo** (sin slots configurados) aparece con las tarjetas **vacías**, se configuren con «editar productos».
- **Incremento/Decremento**: toque corto sobre producto → **+1 unidad** para ese cliente en esa venta/área. Toque largo sobre producto → **-1 unidad** para ese cliente en esa venta/área.
- **Crédito por defecto**: este flujo está pensado para **clientes con crédito**. El conteo por toques acumula cantidad vendida a ese cliente (líneas de venta) sin exigir pago inmediato en ese acto.
- **Abono inicial (crédito)**: al confirmar una venta a crédito se habilita un campo **opcional** para abonar una cantidad. Si se deja vacío, toda la venta queda pendiente; si se abona, el saldo del cliente se reduce en ese monto. El abono no puede superar el total; si lo cubre completo, la venta queda `cerrada` (saldo 0). Se registra como `pago` con nota "Abono inicial" en la misma transacción que la venta.
- **Multi-área**: un mismo cliente puede pertenecer a **más de una área de venta**. Debe existir **registro de áreas** y permitir **asignar/agregar clientes a dichas áreas**.
- **Stock**: las ventas **descuentan stock** de cada producto vendido. Si queda por debajo de 0 se **avisa** (en el modal de confirmación) pero **se permite** guardar. Las compras de productos (pestaña **Gastos**, ver `SPEC-gastos.md`) **suman stock**, y anular un gasto de producto lo **revierte**. **Anular una venta devuelve el stock** de sus líneas (idempotente: reanular no vuelve a sumar). Ver `src/repositories/ventas.ts` y `src/repositories/gastos.ts`.
- **Morosos**: ventas a crédito con **saldo pendiente** (total venta > total pagos) se consideran morosos. Criterio base: `saldo = total_venta - sum(pagos) > 0` (con fechas). Refinar umbrales si necesario durante implementación.
- **Pago completo (Morosos)**: en el detalle de un moroso, cada venta pendiente tiene un botón **Pago completo** que registra un `pago` por el saldo exacto de esa venta con un solo toque (sin pedir monto ni confirmación), dejándola `cerrada`. El abono manual sigue disponible para pagos parciales.
- **Compartir deuda (Morosos)**: en el detalle de un moroso hay botones **SMS** y
  **WhatsApp** que envían un texto plano (`textoDeudaCliente`, sin adjuntos ni
  HTML) con las compras **pendientes** agrupadas por **fecha local**: por cada
  compra se listan producto, cantidad, precio unitario y monto, el abono si lo
  hubo y el saldo pendiente; al final, el total de la deuda. Se abre con
  `expo-linking` (`sms:?body=` / `https://wa.me/?text=`). No modifica datos.
- **Productos en deuda (Morosos)**: además del detalle por compra, la pantalla
  de detalle de un moroso muestra un resumen agrupado por producto con la
  **cantidad total pendiente** (`productosEnDeuda`, suma de líneas de ventas no
  anuladas con saldo > 0) y el monto correspondiente.
- **Crédito pagado el mismo día**: si una venta a crédito se paga **completa el
  mismo día** (por abono inicial o por un pago posterior), se convierte
  automáticamente a **contado** (`debeConvertirAContado`), queda `cerrada` con
  saldo 0 y se sincroniza como `venta.update`. El pago sigue registrado y
  aparece en «Cobros del día». Solo aplica a operaciones nuevas; no reescribe
  historial.
- **Reporte diario — detalle de ventas**: además del resumen (total, contado/crédito, productos agrupados), el reporte diario lista cada **venta del día** (cliente, hora, tipo, estado, líneas, pagado y deuda) y permite **anular** una venta con confirmación (soft-delete: pasa a `anulada`, deja de contar en reportes/morosos y **devuelve el stock** de sus líneas; el historial se conserva). Las ventas anuladas se muestran atenuadas y sin botón. Misma operación que en «Ventas por cliente» (`anularVenta`).
- **Gastos en reportes**: los reportes **diario** y **mensual** muestran el **desglose de gastos por tipo** (`producto` / `materia_prima`) del periodo, con total y número de gastos (gastos no anulados). El diario lo calcula para el día mostrado y el mensual para el mes seleccionado (`gastosParaReporte` + `resumenGastos`). No hay cálculo de «neto» (ventas − gastos) todavía.
- **Cobros en reportes**: los reportes **diario** y **mensual** muestran los **cobros del periodo** (dinero recibido de clientes por abonos/pagos de sus créditos, incluido el abono inicial), con total y cantidad de pagos. Se calculan con `pagosParaReporte` + `resumenPagos` y excluyen los pagos de ventas anuladas. Es distinto de «total vendido» (que cuenta la venta completa en su fecha, no el efectivo cobrado). No hay cálculo de «neto» todavía.

## Esquema (ampliación por reglas no habituales)
- `areas_venta` (id, nombre, activo, created_at, updated_at, deleted_at)
- `cliente_area_venta` (id o PK (cliente_id, area_venta_id), cliente_id FK, area_venta_id FK, asignado_at, created_at, updated_at) — relación N:N para permitir que un cliente esté en varias áreas

## Nota sobre UI Ventas (explicada)
- Lista agrupada por área (acordeón, una abierta a la vez; se recuerda la última). Áreas vacías ocultas; grupo «Sin área» al final.
- Dentro de cada área: filas por cliente. Derecha: productos (máx 10, scroll horizontal) con icono/imagen; cliente nuevo con tarjetas vacías.
- Toque corto: +1. Toque largo: -1. Acumula por cliente en área/venta.
- Crédito por defecto. Multi-área: cliente puede estar en varias áreas; asignación via cliente_area_venta.
