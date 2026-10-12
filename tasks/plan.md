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
