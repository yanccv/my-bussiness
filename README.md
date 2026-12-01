# mybusiness

App Android **offline-first** para gestionar un negocio pequeño: ventas (contado y
crédito), clientes con crédito, stock, gastos, reposiciones y reportes. Todo
funciona sin red; la sincronización entre teléfonos es un extra que se hace cuando
los dispositivos se encuentran (Wi-Fi local/hotspot o Bluetooth) y nunca puede
romper ni perder datos.

- **Plataforma**: Android (APK propia). iOS queda fuera de alcance: la sync por
  Bluetooth Classic RFCOMM no tiene API pública en iOS.
- **Uso**: personal, un solo negocio. Sin cuentas ni servidor.
- **Fuente de verdad**: la base SQLite de cada dispositivo. ~80 % del uso es
  offline y el 20 % restante es sincronización.

## Funcionalidades

**Ventas**
- Lista agrupada por **área de venta** en acordeón (una abierta a la vez; se
  recuerda cuál). Áreas vacías ocultas y grupo «Sin área» al final.
- Una fila por cliente y hasta **10 productos de acceso rápido** con imagen, en
  scroll horizontal. Toque corto **+1**, toque largo **−1**.
- Venta a **crédito** (por defecto) o **contado**, con **abono inicial**
  opcional. El abono se registra como `pago` («Abono inicial») en la misma
  transacción que la venta.
- Descuenta stock; si queda negativo **avisa pero permite** guardar.
- Anular una venta devuelve el stock de sus líneas (idempotente).

**Maestros** (hub con `Stack` anidado)
- **Productos**: precio, stock, código, imagen, «fabricado» (se produce en casa).
- **Clientes**, **Áreas de venta** y **Promociones**.
- Promociones con tres tipos: `precio_fijo`, `porcentaje` y `n_gratis` (2×1,
  «2 por 5000», etc.). En `n_gratis` la promoción se aplica por **múltiplos
  completos** y el resto de unidades se cobra a precio de lista.
- Un cliente puede pertenecer a **varias áreas** (`cliente_area_venta`).

**Gastos**
- Compra de producto (modo **unidad** o **bulto** con unidades por bulto): suma
  stock y registra el monto gastado.
- **Materia prima**: solo gasto, con 1..N líneas; no toca stock.
- Anular un gasto de producto revierte el stock.

**Morosos**
- Ventas a crédito con saldo pendiente (`total − sum(pagos) > 0`).
- Detalle por cliente con abono manual y botón **Pago completo** (un toque,
  saldo exacto de la venta).
- **Compartir deuda** por SMS o WhatsApp: texto plano con las compras
  pendientes agrupadas por fecha, productos/cantidades/montos, abonos y saldo.
- **Resumen de productos en deuda**: cantidades totales pendientes agrupadas
  por producto en el detalle del moroso.
- Un crédito pagado por completo el mismo día se convierte automáticamente en
  **contado** y se sincroniza; el cobro sigue visible en el reporte.

**Reportes** (hub)
- **Diario**: ventas del día agrupadas por producto (monto contado y crédito
  por separado), desglose contado/crédito, gastos por tipo y **cobros del
  período** separando ventas de hoy vs. anteriores (con lista de facturas
  cobradas y monto por producto de las anteriores), más el detalle de cada
  venta (con opción de anular).
- **Mensual**: matriz producto × día con totales por producto y por día.
- **Por cliente**: historial completo con pagado, deuda y anulación.

**Ajustes**
- **Reposición de inventario**: suma stock de productos fabricados sin costo.
- **Pérdidas**: descuenta mercancía dañada o consumida por un propietario, con
  historial y anulación que repone el stock.
- **Sincronización**: LAN (el anfitrión muestra un QR para emparejar) o
  Bluetooth, con resolución manual de conflictos.
- **Respaldo**: copia de la base (+ imágenes), restauración, exportación y
  programación semanal (por defecto lunes a viernes 02:00); conserva los últimos
  10.

## Stack

| Pieza | Versión / elección |
| --- | --- |
| Expo SDK | 57.0.26 |
| React Native / React | 0.86.3 / 19.2.3 |
| TypeScript | 6.0.3 (strict) |
| Rutas | Expo Router (`src/app/`) |
| Base de datos | `expo-sqlite` + Drizzle ORM 0.44 |
| Estado de UI | Zustand 5 |
| Sync LAN | `react-native-tcp-socket` (TCP, puerto 8779) |
| Sync Bluetooth | `react-native-bluetooth-classic` (RFCOMM) + QR con `expo-camera` |
| Tests | Vitest 5 (`environment: 'node'`) |
| Build | Docker + Gradle release (sin EAS) |

Sin backend, sin autenticación, sin telemetría.

## Arquitectura

```text
src/
  app/              # Expo Router: cada archivo es una pantalla; sin lógica de negocio
  components/       # UI puro (SheetModal, pickers, modales de formulario)
  services/         # lógica de negocio pura y testeable (totales, promociones, reportes…)
  repositories/     # acceso a datos + outbox (transacciones síncronas)
  db/               # schema Drizzle, cliente SQLite, migraciones embebidas
  sync/             # op-log, motor, protocolo, cursores, transportes, respaldo
  hooks/ lib/ types/
SPEC-*.md           # especificaciones por módulo
docs/               # notas técnicas (LAN, Bluetooth)
docker/             # compilación de la APK
```

Reglas:

- **Nada de lógica de negocio en `app/` ni en componentes.** La UI solo pinta;
  los servicios son funciones puras y los repositorios persisten.
- **Transacciones síncronas**: `db.transaction((tx) => { … })` con `.run()` /
  `.get()` / `.all()`. El driver `expo-sqlite` de Drizzle es síncrono: un callback
  `async` hace COMMIT antes de terminar y no revierte.
- Toda escritura que deba viajar al servidor/par se encola en el **outbox dentro
  de la misma transacción** (`enqueueOutboxSync`).
- SQLite en `snake_case`; componentes `PascalCase`; funciones `camelCase`.

### Modelo de datos

Migraciones en `src/db/migrations/000N_*.sql`, embebidas en el bundle por
`scripts/gen-migrations.mjs`. Tablas:

- Negocio: `clientes`, `areas_venta`, `cliente_area_venta`, `productos`,
  `promociones`, `promocion_items`, `cliente_slot_productos`, `ventas`,
  `venta_lineas`, `pagos`, `gastos`, `gasto_lineas`, `reposiciones`,
  `reposicion_lineas`.
- Sync: `outbox` (op-log), `applied_ops` (dedupe), `sync_meta` (cursores por par
  y respaldo), `device_meta` (identidad del dispositivo y `last_seq`).

Convenciones: `id` UUIDv4, `created_at`/`updated_at` ISO8601 **UTC**,
`deleted_at` para soft delete (tombstones), `version` entera.

## Sincronización

Par a par (2–3 dispositivos), sin servidor. El `outbox` **es** el op-log: cada
operación (`create`/`update`/`delete`) tiene `operation_id` (idempotente),
`origin_device_id` (anti-eco) y `seq` monótono.

- **Cursores**: `sync_meta` guarda `peer:<deviceId>:last_seq`, el mayor `seq` del
  par ya aplicado. Reanudable: si se corta, se retoma desde el último cursor.
- **Dedupe**: `applied_ops` por `operation_id`. Reintentar no duplica.
- **Protocolo v2** (`src/sync/protocol.ts`, frames length-prefixed + JSON):

  ```text
  HELLO / HELLO_ACK  { protocolVersion, schemaVersion, deviceId, appVersion }
  PULL               { fromSeq }
  OPS                { ops, hasMore }
  ACK                { appliedThroughSeq }
  BYE                { reason }   # 'ok' | 'incompatible-protocol'
  ```

  `OPS` va **paginado** (`hasMore`): el receptor pide otro `PULL` hasta que el
  emisor responde con un `OPS` vacío. La sesión cierra con `BYE 'ok'` cuando
  ambas direcciones terminaron. `protocolVersion` **2**: app vieja + nueva se
  rechazan explícitamente en vez de sincronizar a medias.

- **Transportes**: LAN TCP (`8779`, el anfitrión muestra un QR con IP/puerto/id y
  el invitado lo escanea) y Bluetooth Classic RFCOMM (Android↔Android, sin red).
  El motor no conoce el transporte: solo frames (`SyncTransport`).
- **Conflictos**: las entidades que mueven dinero/stock (`venta`, `pago`,
  `gasto`, `reposicion`) no se resuelven solas si hay solape; quedan como
  conflicto y el usuario elige **local** o **remoto** en Ajustes. El resto usa
  last-write-wins por `updated_at`.
- **Orden**: dentro de un lote se aplica por dependencia de claves foráneas, no
  por `seq`; una op que falla (por ejemplo, FK faltante) queda como conflicto
  `apply-error` y **no aborta el resto**.
- **Stock**: la columna `productos.stock` **no se sincroniza** (provocaría *lost
  update*). Cada dispositivo la deriva de los movimientos (`venta`, `gasto` de
  producto, `reposicion`), que sí viajan como operaciones.
- **Fechas de negocio**: el payload lleva la fecha real del hecho
  (`fecha_venta`, `fecha_pago`, `fecha_gasto`, `fecha`). Nunca se usa el instante
  del sync: un teléfono puede estar días offline y los reportes por día quedarían
  corridos.

«Forzar resincronización» borra los cursores por par (no `applied_ops`): se
re-ofrecen todas las ops y el dedupe evita re-aplicarlas.

Detalle completo en [`SPEC-sync.md`](SPEC-sync.md).

## Puesta en marcha

Requisitos: Node 22, Docker (solo para la APK), un dispositivo Android para
probar. El proyecto usa `npm` (`package-lock.json`).

```bash
npm ci
npx expo start          # Metro + Expo Go (solo para iterar en JS)
npm run android         # build nativo de desarrollo (requiere Android SDK local)
```

Ojo: la app usa módulos nativos (SQLite, TCP, Bluetooth, cámara) que **no** están
en Expo Go. Para probar sync, cámara o una APK real hace falta un *development
build* (`npx expo run:android`) o la APK release.

`ios/` y `android/` son generados por `expo prebuild` (Continuous Native
Generation): no se editan a mano; los cambios nativos van en `app.json` y
config plugins.

## Comandos

```bash
npm test                # vitest run (suite completa)
npm run typecheck       # tsc --noEmit
npm run lint            # expo lint
npx expo-doctor         # dependencias/config

npm run db:generate     # drizzle-kit generate → nuevo 000N_*.sql
npm run db:embed        # regenera src/db/migrations/index.ts
npm run apk             # build de la APK release en ./artifacts
```

Antes de dar algo por terminado: `npm test && npm run typecheck && npm run lint`.

## Compilar la APK

La APK se compila en Docker, sin instalar JDK ni Android SDK en el host:

```bash
npm run apk                       # deja artifacts/mybusiness-release.apk
./docker/build-apk.sh --install   # además la instala por adb
./docker/build-apk.sh --clean     # borra android/, .docker-build y el volumen de Gradle
APP_ABI=x86_64 ./docker/build-apk.sh
```

Tiempos medidos: ~20–25 min el primer build, ~2–9 min los siguientes (la caché de
Gradle vive en el volumen `mybusiness-gradle`; los cambios de JS igual obligan a
re-empaquetar). Solo arm64-v8a por defecto: es un teléfono personal y compilar las
cuatro ABIs cuadruplica el tiempo.

La APK release se firma con el keystore de debug del template: sirve para uso
personal, **no** para publicar en Play. Detalles, troubleshooting y el flujo de
imágenes (`yanccv/mybusiness`, `yanccv/mybusiness-toolchain`) en
[`docker/README.md`](docker/README.md).

## Testing

Vitest, `environment: 'node'`, archivos `src/**/*.test.ts`.

- **Unitarios**: servicios puros (totales, promociones, reportes, fechas,
  insets, respaldo programado).
- **Integración**: migraciones sobre `node:sqlite`, framing del protocolo, motor
  de sync con `MemoryTransport` (paginación, corte/reanudación, convergencia de
  dos bases), aplicación de ops con dobles de Drizzle.
- **Dispositivo**: lo que un test de Node no puede ver (teclado sobre `<Modal>`,
  barras del sistema, sync real entre dos teléfonos). Se mide con
  `adb shell uiautomator dump` y `dumpsys window`, no a ojo.

## Especificaciones

| Documento | Alcance |
| --- | --- |
| [`SPEC-core.md`](SPEC-core.md) | Objetivo, modelo, navegación, ventas, modales/insets |
| [`SPEC-sync.md`](SPEC-sync.md) | Op-log, protocolo v2, cursores, transportes, conflictos |
| [`SPEC-gastos.md`](SPEC-gastos.md) | Compras de producto y materia prima |
| [`SPEC-reposicion.md`](SPEC-reposicion.md) | Reposición de productos fabricados |
| [`SPEC-perdidas.md`](SPEC-perdidas.md) | Pérdidas de inventario (dañado / consumo) |
| [`SPEC-reportes.md`](SPEC-reportes.md) | Diario, mensual y por cliente |
| [`docs/T037-lan-server.md`](docs/T037-lan-server.md) | Elección del servidor TCP para LAN |
| [`docs/T039-bt.md`](docs/T039-bt.md) | Notas de Bluetooth Classic |
| [`AGENTS.md`](AGENTS.md) | Reglas para agentes/colaboradores |
| [`docker/README.md`](docker/README.md) | Build de la APK en Docker |

## Estado y limitaciones conocidas

- Sync par a par (sin malla ni relay por internet). Los dos dispositivos deben
  tener la **misma versión** de protocolo.
- Al aplicar un pago remoto, el receptor recalcula `ventas.saldo`/`estado` desde
  su libro de `pagos`; no se envía un `update` de la venta, así que la
  reconciliación depende de que llegue la op del pago.
- Las fechas de negocio se hidratan al servir las ops desde la fila local, así
  que también se corrigen las ventas/pagos encolados por versiones viejas. Lo ya
  aplicado con datos incompletos se repara en el primer sync tras actualizar: se
  reinician los cursores una sola vez y el receptor corrige la fecha y recalcula
  saldo/estado desde el libro de pagos (sin re-aplicar líneas ni stock).
- Sin cálculo de «neto» (ventas − gastos) en reportes.
- Sin cifrado ni autenticación en el enlace LAN/BT: pensado para una red de
  confianza entre dispositivos propios.

## Licencia

MIT. Ver [`LICENSE`](LICENSE) (texto base del template de Expo).
