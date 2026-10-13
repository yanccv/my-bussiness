- [x] T001: Setup base (carpetas + tipos base)
  - Acceptance: Estructura creada, tipos UUID/timestamps definidos
  - Verify: npx tsc --noEmit
  - Files: src/types/*, estructura dirs

- [x] T002: Drizzle + expo-sqlite (schema MVP + outbox + sync_meta + device_meta + cliente_area_venta)
  - Acceptance: Schema tipado (clientes, productos, areas_venta, cliente_area_venta N:N, ventas, venta_lineas, pagos, outbox, sync_meta, device_meta), conexión, migración inicial
  - Verify: npx tsc --noEmit
  - Files: src/db/schema.ts, src/db/client.ts, src/db/migrations/*, src/lib/config*

- [x] T003: Repositorios base (CRUD + soft delete + outbox enqueue)
  - Acceptance: operation_id + seq, soft delete, transacciones básicas
  - Verify: npx tsc --noEmit + tests integración mínimos
  - Files: src/repositories/*

- [x] T004: Servicios negocio (totales, stock, validaciones, morosos, ventas por áreas)
  - Acceptance: Reglas puras testeables. Soporta acumulado por toques (+1/-1), crédito por defecto, multi-área
  - Verify: npx tsc --noEmit + unit tests
  - Files: src/services/*

- [x] T005: Sync core (outbox retry + backoff+jitter + lease + conflict types)
  - Acceptance: Política reintentos definida + tipos conflicto manual
  - Verify: npx tsc --noEmit + unit tests
  - Files: src/sync/*

- [x] T006: Expo Router + 5 pantallas mínimas (productos/clientes/ventas/morosos/reportes)
  - Acceptance: Navegación funcional offline. Pantalla Ventas: filas por cliente con productos (icono/imagen, máx 5), toque corto +1, toque largo -1. Gestión Áreas de venta + asignación clientes a áreas
  - Verify: npx tsc --noEmit + npx expo lint
  - Files: src/app/**

- [x] T007: Integración repos→servicios→UI (ventas por filas + áreas + asignación)
  - Acceptance: Flujo Ventas por filas (cliente + productos con icono/imagen máx 5), toque corto +1, toque largo -1, crédito por defecto, soporte multi-área (cliente en varias áreas), asignación clientes a áreas
  - Verify: npx tsc --noEmit + npx expo lint
  - Files: src/components/*, src/app/**

- [x] T008: Sync UI (estado + conflictos manual)
  - Acceptance: UI para resolver conflictos (local/remoto/fusionar) con diff minimal
  - Verify: npx tsc --noEmit + npx expo lint
  - Files: src/components/sync/*, src/app/**

- [x] T009: Verificación integral (lint+typecheck + tests + Android)
  - Acceptance: Criterios éxito MVP cumplidos
  - Verify: npx expo lint && npx tsc --noEmit
  - Files: ajustes mínimos

## Reportes (SPEC-reportes.md)

- [x] T010: Servicio puro de reportes (agrupación diaria/mensual)
  - Acceptance: funciones puras para resumen diario y mensual (matriz producto × día + totales), desglose contado/crédito, rangos UTC desde hora local, exclusión de anuladas
  - Verify: npx tsc --noEmit + npx vitest run
  - Files: src/services/reportes.ts, src/services/reportes.test.ts

- [x] T011: Repositorio de reportes (consulta por rango)
  - Acceptance: ventas no anuladas con líneas y nombre de producto en un rango [desde, hasta)
  - Verify: npx tsc --noEmit
  - Files: src/repositories/reportes.ts

- [x] T012: Rutas Reportes (hub + diario + mensual)
  - Acceptance: pestaña Reportes = hub con botones; diario con día navegable; mensual con mes navegable y matriz con scroll; solo lectura
  - Verify: npx tsc --noEmit + npx expo lint
  - Files: src/app/(tabs)/reportes/*, src/app/(tabs)/_layout.tsx

- [x] T013: Verificación (lint + typecheck + tests)
  - Acceptance: npx expo lint && npx tsc --noEmit && npx vitest run en verde
  - Verify: comandos anteriores

- [x] T014: Build APK + verificación en dispositivo
  - Acceptance: APK instalada; diario y mensual muestran datos correctos y navegan
  - Verify: npm run apk + adb install + adb shell uiautomator dump

- [x] T015: Reporte Ventas por cliente (+ anular venta)
  - Acceptance: hub con acceso; elegir cliente; ver todas sus ventas (fecha, tipo, estado, líneas, pagado, deuda y totales); anular venta con confirmación; interruptor "Ver anuladas"; solo lectura salvo anular
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/app/(tabs)/reportes/clientes.tsx, src/app/(tabs)/reportes/index.tsx, src/app/(tabs)/reportes/_layout.tsx

- [x] T016: Slots de productos: 10 por cliente + scroll horizontal + vacío por defecto
  - Acceptance: MAX_SLOTS=10; cliente nuevo sin slots muestra tarjetas vacías; en Ventas el nombre del cliente queda fijo y los productos se desplazan en horizontal
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/services/slots.ts, src/repositories/slots.ts, src/components/VentaFila.tsx, src/app/(tabs)/ventas.tsx

- [x] T017: Agrupar la lista de Ventas por área (acordeón, una abierta a la vez)
  - Acceptance: encabezados colapsables por área; solo una abierta; se recuerda la última; áreas vacías ocultas; grupo «Sin área» al final; cliente multi-área en cada área
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/services/agrupacion.ts(+test), src/repositories/areas.ts, src/repositories/temp.ts, src/app/(tabs)/ventas.tsx

- [x] T018: Nueva pestaña Maestros (hub: Productos/Clientes/Áreas/Promociones)
  - Acceptance: tab Maestros junto a Ventas; dentro, hub + Stack con las 4 pantallas movidas; barra inferior queda Ventas/Maestros/Morosos/Reportes
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/app/(tabs)/_layout.tsx, src/app/(tabs)/maestros/**

## Gastos (SPEC-gastos.md)

- [x] T019: Pestaña Gastos (compra de producto suma stock / materia prima) + descuento de stock al vender
  - Acceptance: tab Gastos entre Maestros y Morosos; registrar compra de producto (modo unidad o bulto con unidades por bulto) que suma stock y crea el gasto; registrar materia prima (solo gasto); anular gasto revierte stock (idempotente); las ventas descuentan stock y avisan si queda negativo pero permiten guardar
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + npm run apk + adb install + uiautomator
  - Files: SPEC-gastos.md, src/db/schema.ts, src/db/migrations/0005_*.sql, src/sync/types.ts, src/services/gastos.ts(+test), src/repositories/gastos.ts, src/repositories/ventas.ts, src/services/ventas.ts(+test), src/components/GastoFormModal.tsx, src/components/ConfirmarVentaModal.tsx, src/app/(tabs)/gastos.tsx, src/app/(tabs)/_layout.tsx

- [x] T020: Materia prima con varias líneas (nombre + cantidad + precio)
  - Acceptance: un gasto de materia prima puede tener 1..N productos; cada uno con nombre, cantidad y precio; el monto total = Σ cantidad × precio (automático); no toca stock; las líneas se guardan en `gasto_lineas` y se listan (soft-delete al anular)
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + npm run apk + adb install + uiautomator
  - Files: src/db/schema.ts, src/db/migrations/0006_*.sql, src/services/gastos.ts(+test), src/repositories/gastos.ts, src/components/GastoFormModal.tsx, src/app/(tabs)/gastos.tsx, SPEC-gastos.md

- [x] T021: Abono inicial en venta a crédito
  - Acceptance: al confirmar venta a crédito se habilita campo opcional de abono; el saldo resultante = total − abono; abono ≤ total (si cubre el total, la venta queda cerrada); se guarda un pago "Abono inicial" en la misma transacción que la venta
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + npm run apk + adb install + uiautomator
  - Files: src/services/ventas.ts(+test), src/repositories/ventas.ts, src/components/ConfirmarVentaModal.tsx, src/app/(tabs)/ventas.tsx, SPEC-core.md

- [x] T022: Reporte diario con detalle de ventas y anular
  - Acceptance: el reporte diario lista cada venta del día (cliente, hora, tipo, estado, líneas, pagado, deuda) y permite anular una venta con confirmación; deja de contar en el resumen al anular
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + npm run apk + adb install + uiautomator
  - Files: src/repositories/ventas.ts (listVentasDelRango + hidratarVentas), src/app/(tabs)/reportes/diario.tsx, SPEC-core.md

- [x] T023: Pestaña Ajustes + Reposición de inventario (productos fabricados)
  - Acceptance: nueva pestaña Ajustes (barra: Ventas, Maestros, Gastos, Morosos, Reportes, Ajustes); botón "Reposición de inventario"; marcar productos como "fabricado" en Maestros → Productos; registrar reposición (1..N productos + cantidad) suma stock sin costo; anular revierte stock; outbox 'reposicion'
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + npm run apk + adb install + uiautomator
  - Files: SPEC-reposicion.md, src/db/schema.ts (fabricado + reposiciones + reposicion_lineas), 0007_easy_namorita.sql, src/services/reposiciones.ts+test, src/repositories/reposiciones.ts, src/components/ReposicionFormModal.tsx, src/app/(tabs)/ajustes/*, src/app/(tabs)/_layout.tsx, src/app/(tabs)/maestros/productos.tsx, src/repositories/productos.ts, src/sync/types.ts

- [x] T024: Anular venta devuelve stock + refresco al enfocar pestañas
  - Acceptance: anularVenta revierte stock de cada línea en la misma transacción síncrona con el outbox; idempotente (reanular no suma de nuevo); las pantallas de Reposición y Productos recargan al recuperar el foco (un producto marcado como fabricado en Maestros aparece sin reiniciar la app)
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + npm run apk + adb install + uiautomator (venta descuenta 1→0; anular devuelve 0→1)
  - Files: src/repositories/ventas.ts (anularVenta), src/app/(tabs)/reportes/diario.tsx, src/app/(tabs)/reportes/clientes.tsx, src/app/(tabs)/ajustes/reposicion.tsx (useFocusEffect), src/app/(tabs)/maestros/productos.tsx (useFocusEffect), SPEC-core.md

- [x] T025: Gastos por tipo en reportes diario y mensual
  - Acceptance: los reportes diario (día mostrado) y mensual (mes seleccionado) muestran el total de gastos no anulados y su desglose por tipo (producto / materia prima) y cantidad; se calcula con datos del periodo vía `gastosParaReporte` + `resumenGastos`
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (134 tests) + APK en dispositivo (desglose visible en diario y mensual; recarga al enfocar tras registrar/anular gasto)
  - Files: src/services/reportes.ts (+test), src/repositories/reportes.ts (gastosParaReporte), src/app/(tabs)/reportes/diario.tsx (+useFocusEffect), src/app/(tabs)/reportes/mensual.tsx (+useFocusEffect), SPEC-core.md, SPEC-gastos.md

- [x] T026: Fix picker de compra de gasto (refresco + ocultar fabricados)
  - Acceptance: al registrar un gasto, el selector de producto muestra los datos actualizados (recarga al enfocar la pestaña Gastos) y excluye los productos marcados como `fabricado` (se producen, no se compran)
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + APK en dispositivo (editar precio en Maestros se refleja sin reiniciar; no aparecen fabricados)
  - Files: src/app/(tabs)/gastos.tsx (useFocusEffect), src/components/GastoFormModal.tsx (filtro fabricado)

- [x] T027: Cobros (pagos/abonos) en reportes diario y mensual
  - Acceptance: los reportes diario (día mostrado) y mensual (mes seleccionado) muestran los cobros del periodo (pagos recibidos de crédito, incluido el abono inicial) con total y cantidad; excluye pagos de ventas anuladas; se calcula vía `pagosParaReporte` + `resumenPagos`
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (137 tests) + APK en dispositivo
  - Files: src/services/reportes.ts (+test), src/repositories/reportes.ts (pagosParaReporte), src/app/(tabs)/reportes/diario.tsx, src/app/(tabs)/reportes/mensual.tsx, SPEC-core.md

## Sincronización (SPEC-sync.md)

### Fase 1 — Fundamentos (sync-core)

- [x] T028: Identidad real de dispositivo + `origin_device_id` en outbox
  - Acceptance: cada instalación genera un `device_id` (UUID) y lo persiste en `device_meta` (fin de la constante `'primary-device'`); cada item del outbox guarda `origin_device_id`; migración aplica sin pérdida
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (identidad + migraciones verdes)
  - Files: src/db/schema.ts, src/db/migrations/0008_*.sql, src/repositories/outbox.ts, src/sync/peers.ts (+test), src/db/migrations/index.ts

- [x] T029: Dedupe idempotente (`applied_ops`)
  - Acceptance: tabla `applied_ops(operation_id PK, origin_device_id, entity_type, entity_id, applied_at)`; helpers `yaAplicada(operationId)` y `marcarAplicada(op)` que evitan reaplicar una operación entrante
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (aplicar 2 veces = 1 efecto)
  - Files: src/db/schema.ts, src/db/migrations/0009_*.sql, src/repositories/syncApplied.ts (+test), src/db/migrations/index.ts

- [x] T030: Protocolo y framing
  - Acceptance: `SyncMessage` (`HELLO`/`HELLO_ACK`/`PULL`/`OPS`/`ACK`/`BYE`) tipado y encode/decode con prefijo de longitud (u32 BE) + JSON UTF-8; chunking y gzip opcionales; rechazo por versión incompatible
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (round-trip y troceado de frames)
  - Files: src/sync/protocol.ts, src/sync/protocol.test.ts, src/sync/types.ts

- [x] T031: Interfaz `SyncTransport` + transporte en memoria
  - Acceptance: interfaz `SyncTransport` (start/send/onFrame/onPeer/stop) + `MemoryTransport` de dos extremos conectados in-process, reutilizable en tests; registro de transportes por `id`
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (echo de frames entre 2 MemoryTransport)
  - Files: src/sync/transport.ts, src/sync/transport.test.ts, src/sync/types.ts

- [x] Checkpoint Fase 1: identidad, dedupe, framing y transporte en memoria verdes (tsc + lint + 155 tests)

### Fase 2 — Motor de sync (sync-core)

- [x] T032: Cursores por par
  - Acceptance: lectura/escritura en `sync_meta` de `peer:<deviceId>:last_seq` (mayor seq aplicado del par) y del `last_seq` propio; API tipada `cursorDe(peer)` / `setCursor(peer, seq)`
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/sync/peers.ts (+test), src/db/schema.ts (si aplica)

- [x] T033: Op-log (servir operaciones + anti-eco)
  - Acceptance: `opsDesde(seq, peerDeviceId)` devuelve las operaciones del outbox con `seq > cursor` en estado `pending|sending|sent`, excluyendo las cuyo `origin_device_id` sea el par (anti-eco); no borra ops del log
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/sync/oplog.ts (+test)

- [x] T034: Payloads sin `stock` + derivación de stock al aplicar
  - Acceptance: el payload de `producto` en el outbox excluye `stock`; al aplicar una `venta`/`gasto`/`reposicion` entrante, el stock local se recalcula con el mismo delta (idempotente por `applied_ops`)
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/repositories/productos.ts, src/sync/applyStock.ts (+test), src/sync/types.ts

- [x] T035: Aplicar operación entrante (upsert + conflicto)
  - Acceptance: aplicar una op entrante hace upsert por `entity_id` según `action`; si la entidad es crítica (venta/pago/gasto/reposicion) y hay solape de `updated_at` → se registra `Conflict` y no se pisa; el resto resuelve LWW por `updated_at` con desempate `origin_device_id`
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (node:sqlite, integración)
  - Files: src/sync/apply.ts (+test)

- [x] T036: Motor `runSync` (handshake + push + pull)
  - Acceptance: `runSync(peer, transport)` hace `HELLO`/`HELLO_ACK`, sirve `OPS` desde el cursor pedido, aplica las ops recibidas (T035) y confirma con `ACK`; reanudable desde el último cursor si se corta
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run (2 bases convergen con MemoryTransport; reintento no duplica)
  - Files: src/sync/engine.ts (+test), src/sync/transport.ts (MemoryTransport)

### Checkpoint: sync-core
- [x] Tests verdes; dos bases convergen con `MemoryTransport`; reintento idempotente; conflicto crítico pendiente; stock correcto

### Fase 2 — Transporte LAN/hotspot

- [x] T037: Elegir servidor TCP/HTTP embebido en RN
  - Acceptance: comparar opciones compatibles con Expo 57 / RN 0.86 (source-driven) y documentar la elegida + su plugin/permissions en SPEC-sync.md
  - Verify: decisión registrada en SPEC-sync.md (Open Questions → Decisiones)
  - Files: SPEC-sync.md

- [ ] T038: `transport-lan` (host/cliente) + sync real en 2 dispositivos
  - Acceptance: `SyncTransport` sobre red local/hotspot (un teléfono host, otro cliente); `runSync` completo entre 2 teléfonos con datos reales
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + APK en 2 dispositivos (producto/venta/gasto convergen)
  - Files: src/sync/transports/lan.ts (+test), app.json, src/components/sync/* (mínimo)

### Fase 3 — Bluetooth Classic

- [x] T039: Validar Bluetooth Classic en Expo 57/RN 0.86
  - Acceptance: dev build con `react-native-bluetooth-classic` + `with-rn-bluetooth-classic` compila y expone accept/connect; permisos y plugin documentados
  - Verify: build de desarrollo + prueba de conexión RFCOMM entre 2 dispositivos (Ask first por dependencia nativa/permisos)
  - Files: app.json, package.json, SPEC-sync.md

- [ ] T040: `transport-bt` (RFCOMM)
  - Acceptance: `SyncTransport` sobre Bluetooth Classic (accept/connect); `runSync` entre 2 teléfonos sin red
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + 2 dispositivos sin red
  - Files: src/sync/transports/bluetoothClassic.ts (+test), app.json

### Fase 4 — UI de sync

- [x] T041: Estado/hook de sync
  - Acceptance: hook/store que expone progreso, errores, última sync por par y conflictos pendientes; sin lógica de red en componentes
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run
  - Files: src/sync/state.ts (+test), src/components/sync/*

- [x] T042: Pantalla Ajustes → Sincronización
  - Acceptance: elegir transporte/par y botón sincronizar; muestra estado (idle/sincronizando/OK/error)
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + APK en dispositivo
  - Files: src/app/(tabs)/ajustes/sincronizacion.tsx, src/app/(tabs)/ajustes/index.tsx, src/app/(tabs)/ajustes/_layout.tsx

- [x] T043: Resolución manual de conflictos (UI)
  - Acceptance: bandeja de conflictos con diff minimal (local vs remoto + timestamps) y elección local/remoto/fusionar; al resolver se encola nueva operación y se propaga
  - Verify: npx tsc --noEmit + npx expo lint + npx vitest run + APK en dispositivo
  - Files: src/components/sync/ConflictList.tsx, src/components/sync/*, src/sync/engine.ts (aplicar resolución), src/app/(tabs)/ajustes/sincronizacion.tsx

### Checkpoint final: Sincronización
- [ ] npx expo lint + npx tsc --noEmit + npx vitest run verdes
- [ ] Sync end-to-end verificado en dispositivo Android (LAN/hotspot y Bluetooth)
