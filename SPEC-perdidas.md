# Spec: mybusiness — Pérdidas de inventario (Ajustes)

Módulo: `perdidas`. Depende de `productos` (stock) (SPEC-core).

## Objective

Cuarto botón del hub **Ajustes**: **Pérdidas**. Registra mercancía que sale del
inventario sin venta ni gasto, por dos motivos:

- **Dañado**: el producto se dañó, venció o se perdió.
- **Consumido por un propietario**: uno de los dueños lo tomó para uso propio.

En ambos casos el stock **baja** por cada línea. No mueve caja ni aparece en
gastos/reportes: es un ajuste de inventario con historial y opción de anular.

Usuario: dueño del negocio (uso personal, offline). Éxito = el stock refleja la
mercancía que ya no está disponible, con historial de qué se perdió y por qué.

## Tech Stack

Igual que SPEC-core: expo-sqlite + Drizzle, outbox idempotente. Sin dependencias
nuevas.

## Commands

```bash
npm run db:generate   # drizzle-kit generate → 0010_*.sql
npm run db:embed      # regenera src/db/migrations/index.ts
npx tsc --noEmit
npx expo lint
npx vitest run
npm run apk
```

## Project Structure

```text
src/
  app/(tabs)/ajustes/index.tsx          # + cuarto botón "Pérdidas"
  app/(tabs)/ajustes/_layout.tsx        # + pantalla "perdidas"
  app/(tabs)/ajustes/perdidas.tsx       # lista + anular + nueva
  components/PerdidaFormModal.tsx       # alta: productos, cantidades, motivo, propietario, notas
  services/perdidas.ts                  # lógica pura (motivos, validación, resumen)
  services/perdidas.test.ts
  repositories/perdidas.ts              # registrar/listar/anular + outbox + stock
  repositories/perdidas.test.ts
  db/schema.ts                          # + perdidas + perdida_lineas
  db/migrations/0010_*.sql
  sync/types.ts                         # + 'perdida' en EntityType
  sync/applyStock.ts                    # ± stock de pérdidas
  sync/store.ts                         # + get/create/deletePerdidaFromRemote
  sync/memoryStore.ts                   # implementación del receptor
  sync/apply.ts                         # case 'perdida' (create/delete) + CRITICAL
```

## Code Style

Sin lógica de negocio en `app/` ni componentes: `services/perdidas.ts` valida y
resume; el repo persiste y ajusta stock dentro de la MISMA transacción
**síncrona** (`db.transaction((tx) => { … })`) + `enqueueOutboxSync`.

## Reglas de datos

- `perdidas`: `id`, `motivo` (`'danado' | 'consumo_propietario'`), `propietario`
  (texto, obligatorio solo si el motivo es consumo), `notas`, `fecha` (UTC ISO),
  timestamps, `deleted_at` (soft), `version`.
- `perdida_lineas`: `id`, `perdida_id` (FK), `producto_id` (FK), `cantidad`
  (> 0), timestamps, `deleted_at` (soft), `version`. Una pérdida tiene **1..N
  líneas**; cada producto aparece una sola vez por pérdida.
- **Registrar pérdida** → por cada línea, `stock -= cantidad`, en la MISMA
  transacción. No genera monto ni afecta reportes.
- **Anular pérdida** (soft, con confirmación) → por cada línea,
  `stock += cantidad` (revierte). Idempotente.
- Puede quedar stock negativo (el sistema ya lo permite en ventas): no bloquear,
  es señal de conteo desactualizado.
- Sync: entidad `perdida` (create/delete) por outbox con payload completo
  (incluidas las líneas y el motivo). Las anuladas no se muestran en la lista.
- Lista ordenada por `fecha` desc; nombre del producto vía `LEFT JOIN` (si
  borrado, "Producto eliminado").

## Testing Strategy

- **Vitest** (`services/perdidas.test.ts`), unit puro:
  - `validarPerdida`: sin líneas, cantidad ≤ 0, producto repetido, motivo de
    consumo sin propietario; casos válidos con y sin propietario.
  - `resumenPerdida`: número de ítems y unidades que salen del stock.
- **Vitest** (`repositories/perdidas.test.ts`): registrar resta stock y encola
  un `perdida.create` con líneas; anular repone stock y encola `perdida.delete`;
  anular dos veces no vuelve a tocar stock.
- **Vitest** (`sync/applyStock.test.ts`): deltas de pérdida (resta) y anulación
  (suma).
- `migrations.test.ts` verde tras 0010 (aplica sin error, sin violar FK).
- Verificación manual en dispositivo: registrar daño y consumo → stock baja;
  anular → stock vuelve; persiste tras reinicio y viaja por sync.

## Boundaries

- Always: `npx expo lint` + `npx tsc --noEmit` antes de done; transacciones
  síncronas; validar inputs.
- Ask first: cambios de esquema (esta spec los define), dependencias nuevas.
- Never: stock alterado fuera de transacción+outbox; lógica de negocio en
  pantallas; tocar reportes/caja.

## Success Criteria

- [ ] El hub **Ajustes** muestra un cuarto botón **Pérdidas**.
- [ ] Registrar pérdida: 1..N productos + cantidad, motivo (dañado / consumo de
      propietario), propietario si es consumo, notas → stock **baja**.
- [ ] Lista de pérdidas (fecha desc) con motivo, propietario y productos;
      **anular** con confirmación repone stock.
- [ ] Sync: las pérdidas viajan a otros dispositivos (create/delete) y el
      receptor descuenta/repone stock sin duplicar.
- [ ] `tsc` + lint verdes; tests de `perdidas`, `applyStock` y migraciones verdes.
- [ ] Verificado en dispositivo Android.

## Open Questions

- ¿Las pérdidas deben valorizarse (costo/precio) en algún reporte? → fuera de
  alcance por ahora (solo stock).
- ¿Tabla de propietarios para elegir de una lista? → por ahora texto libre.
