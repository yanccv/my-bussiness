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
