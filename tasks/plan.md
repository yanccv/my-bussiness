# Plan Técnico: mybusiness (core)

## 1. Fundamentos
- Crear estructura carpetas: src/{db,repositories,services,sync,types,lib,utils,components}
- Revisar tsconfig (paths si necesarios con expo/tsconfig.base)
- Tipos base compartidos (UUID, timestamps ISO8601 UTC)

## 2. DB Layer (Drizzle + expo-sqlite)
- Schema MVP: clientes, productos, areas_venta, ventas, venta_lineas, pagos
- Tablas soporte: outbox, sync_meta, device_meta
- Conexión expo-sqlite + Drizzle
- Migración inicial + helpers expand/contract

## 3. Repositorios
- CRUD base + soft delete (deleted_at)
- Outbox enqueue con operation_id + seq monotónico
- Transacciones donde aplique

## 4. Servicios de Negocio (puros, testeables)
- Cálculo totales (ventas + líneas)
- Stock (reglas con nota: comportamiento detallado al implementar ventas)
- Validaciones (fechas, totales, datos obligatorios)
- Morosos (saldo pendiente por venta/cliente)

## 5. Sync Core
- Tipos sync (ChangeEvent, Conflict, ResolutionChoice)
- Outbox dequeue, backoff exponencial + jitter, lease/sending
- Conflict detector (solapes por updated_at vs cambios)
- Manual resolver (diff minimal local/remoto + timestamps)

## 6. UI Mínima (Expo Router)
- Layout + rutas: /(tabs)/_layout, productos, clientes, ventas, morosos, reportes
- Componentes UI puros (sin lógica negocio)

## 7. Integración
- Wiring repos→servicios→UI
- Validaciones + empty states
- Estados de carga mínimos

## 8. Sync UI
- Indicador estado sync
- UI de conflictos manual (bandeja simple)

## 9. Verificación
- npx expo lint + npx tsc --noEmit
- Tests unit/integration (servicios + repos)
- Prueba en dispositivo Android

## Riesgos
- SDK 57: usar siempre npx expo install, validar con expo-doctor
- CNG: no tocar ios/android
- Fechas: forzar UTC ISO8601
- Sync multi-dispositivo: conflicto manual por defecto

---

# Plan Técnico: Sincronización (SPEC-sync.md)

## Overview

Sync bidireccional **par a par** entre dispositivos con la app instalada, sin
servidor central. Motor **agnóstico de transporte** (una interfaz `SyncTransport`
con framing propio) y transportes enchufables: **Wi-Fi local/hotspot** (primera
sync completa) y **Bluetooth Classic RFCOMM** (sin red, Android-only). El op-log
es el propio `outbox`; los cursores son por par; las operaciones son idempotentes
por `operation_id`.

## Architecture Decisions

- **Motor separado del transporte.** `sync-core` no conoce TCP ni Bluetooth;
  habla mensajes. Los transportes solo mueven bytes. En tests se usa un
  `MemoryTransport` (dos instancias in-process).
- **Cursores por par**, no una secuencia global: `sync_meta["peer:<deviceId>:last_seq"]`.
- **Dedupe idempotente** con tabla `applied_ops(operation_id PK)`.
- **Identidad real de dispositivo** (`device_id` por instalación) y
  `origin_device_id` en cada op para anti-eco (fin de la constante `'primary-device'`).
- **Stock no se sincroniza como columna absoluta**; se deriva de ventas, gastos
  de producto y reposiciones (idempotente por `applied_ops`).
- **Conflictos**: LWW por `updated_at` con desempate por `device_id` (menor
  lexicográfico); **manual** para entidades críticas (venta, pago, gasto, reposición).
- **Framing** length-prefixed (u32 BE) + JSON UTF-8 con gzip opcional; reanudable
  desde el último cursor confirmado.
- **Orden bottom-up**: datos (identidad, dedupe) → protocolo → motor → LAN → BT → UI.

## Task List

### Fase 1: Fundamentos (datos + protocolo)
- [ ] T028: Identidad de dispositivo real + `origin_device_id` en outbox
- [ ] T029: Tabla `applied_ops` (dedupe) + repositorio
- [ ] T030: Protocolo y framing (`sync/protocol.ts`)
- [ ] T031: Interfaz `SyncTransport` + `MemoryTransport` + registry

### Checkpoint: Foundation
- [ ] Tests verdes: identidad, dedupe, framing, transporte en memoria
- [ ] `tsc` + lint verdes; migraciones aplican sin error

### Phase 2: Motor sync-core
- [ ] T032: Cursores por par en `sync_meta`
- [ ] T033: op-log: servir `seq > cursor` + anti-eco
- [ ] T034: Payload de sync sin `stock` + derivación de stock al aplicar
- [ ] T035: Aplicar op entrante (upsert + dedupe + regla de conflicto)
- [ ] T036: Motor `runSync` (handshake/push/pull/ACK) con `MemoryTransport`

### Checkpoint: Core Features
- [ ] Dos bases convergen con `MemoryTransport`
- [ ] Reintento no duplica; conflicto crítico queda pendiente de resolución manual
- [ ] Stock converge pese a movimientos en ambos lados

### Phase 4: Transporte LAN/hotspot
- [ ] T037: Elegir librería de servidor TCP/HTTP para Expo 57 (source-driven)
- [ ] T038: `transport-lan` (host/cliente) + sync real entre 2 dispositivos

### Checkpoint: LAN
- [ ] Sincronización completa entre 2 teléfonos por red local/hotspot

### Phase 5: Bluetooth Classic
- [ ] T039: Validar `react-native-bluetooth-classic` + plugin Expo (dev build)
- [ ] T040: `transport-bt` RFCOMM (accept/connect) + verificación en 2 dispositivos

### Checkpoint: Bluetooth
- [ ] Sync real por Bluetooth sin red

### Phase 6: UI de sync
- [ ] T041: Estado/hook de sync en la app
- [ ] T042: Pantalla Ajustes → Sincronización (par + botón + estado)
- [ ] T043: UI de resolución manual de conflictos (diff minimal)

### Checkpoint final
- [ ] `npx expo lint` + `npx tsc --noEmit` + `npx vitest run` verdes
- [ ] Sync end-to-end verificado en dispositivo Android

## Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Servidor TCP/HTTP embebido en RN no disponible en Expo 57 | Alto | Task T038 investiga opciones antes de implementar; fallback: Wi-Fi Direct o relay |
| `react-native-bluetooth-classic` incompatible con RN 0.86/Expo 57 | Medio | Task T039 valida con dev build antes de comprometer el transporte |
| `lost update` de stock | Alto | No sincronizar la columna; derivar de movimientos (decisión de la spec) |
| Aplicar ops fuera de orden / duplicadas | Alto | Dedupe por `operation_id` + upsert por entidad + tests de reintento |
| Reloj del dispositivo inconsistente | Medio | Desempate por `device_id`; conflicto manual en entidades críticas |
| Builds de ~25 min por cambio nativo | Medio | Agrupar cambios nativos (permisos BT, servidor) en la mínima cantidad de APKs |

## Open Questions

- Librería de servidor TCP/HTTP embebido para `transport-lan` (verificar Expo 57).
- Compatibilidad real de Bluetooth Classic con Expo 57 / RN 0.86.
- Entidades críticas exactas para conflicto manual frente a LWW automático.
- Tamaño de chunk, compresión y cifrado del enlace.
- Malla/relay: no comprometido.

