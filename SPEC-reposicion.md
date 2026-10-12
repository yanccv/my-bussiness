# Spec: mybusiness — Reposición de inventario (Ajustes)

Módulo: `reposiciones`. Depende de `productos` (stock + marca `fabricado`) (SPEC-core).

## Objective

Pestaña **Ajustes** con un botón **Reposición de inventario**. Sirve para los
productos que **no se compran sino que se fabrican** (producción propia): en vez
de registrar una compra en **Gastos**, se registra una **reposición** que **suma
stock** sin costo (la materia prima ya se registró en su propia pestaña).

Usuario: dueño del negocio (uso personal, offline). Éxito = el stock de los
productos fabricados refleja lo producido, con historial y opción de anular.

## Tech Stack

Igual que SPEC-core: expo-sqlite + Drizzle, outbox idempotente. Sin dependencias
nuevas.

## Commands

```bash
npm run db:generate   # drizzle-kit generate → 000N_*.sql
npm run db:embed      # regenera src/db/migrations/index.ts
npx tsc --noEmit
npx expo lint
npx vitest run
npm run apk
```

## Project Structure

```text
src/
  app/(tabs)/ajustes/_layout.tsx        # Stack del hub Ajustes
  app/(tabs)/ajustes/index.tsx          # hub con botón "Reposición de inventario"
  app/(tabs)/ajustes/reposicion.tsx     # lista de reposiciones + anular + nueva
  components/ReposicionFormModal.tsx    # alta: elegir producto(s) fabricado(s) + cantidad
  services/reposiciones.ts              # lógica pura (validación, unidades)
  services/reposiciones.test.ts
  repositories/reposiciones.ts          # registrar/listar/anular + outbox + stock
  db/schema.ts                          # + productos.fabricado + reposiciones + reposicion_lineas
  db/migrations/0007_*.sql
  sync/types.ts                         # + 'reposicion' en EntityType
  app/(tabs)/_layout.tsx                # + tab Ajustes
  app/(tabs)/maestros/productos.tsx     # + interruptor "fabricado"
  repositories/productos.ts             # + fabricado en crear/editar
```

## Code Style

Sin lógica de negocio en `app/` ni componentes: `services/reposiciones.ts` valida
y calcula unidades; el repo persiste y ajusta stock dentro de la MISMA
transacción **síncrona** (`db.transaction((tx) => { … })`) + `enqueueOutboxSync`.

## Reglas de datos

- `productos.fabricado` (integer boolean, default `false`): marca los productos
  que se producen en casa. Solo estos aparecen en el selector de reposición.
- Tabla `reposiciones`: `id`, `notas`, `fecha` (UTC ISO), timestamps, `deleted_at`
  (soft), `version`.
- Tabla `reposicion_lineas`: `id`, `reposicion_id` (FK), `producto_id` (FK),
  `cantidad` (> 0), timestamps, `deleted_at` (soft), `version`. Una reposición
  tiene **1..N líneas**.
- **Registrar reposición** → por cada línea, `stock += cantidad`, en la MISMA
  transacción. No genera monto ni afecta reportes/gastos.
- **Anular reposición** (soft, con confirmación) → por cada línea,
  `stock -= cantidad` (revierte). Idempotente (reanular no vuelve a tocar stock).
- Sync: entidad `reposicion` (create/delete) por outbox con payload completo
  (incluidas las líneas). Las anuladas no se muestran en la lista.
- Lista ordenada por `fecha` desc; nombre del producto vía `LEFT JOIN` (si
  borrado, "Producto eliminado").

## Testing Strategy

- **Vitest** (`services/reposiciones.test.ts`), unit puro:
  - `validarReposicion`: sin líneas, cantidad ≤ 0, producto vacío; caso válido.
  - `resumenReposicion`: número de ítems y suma de unidades.
- `migrations.test.ts` debe seguir verde tras 0007 (aplica sin error, sin violar FK).
- Verificación manual en dispositivo: marcar un producto como fabricado;
  reponer → stock sube; anular → stock revierte; persiste tras reinicio.

## Boundaries

- Always: `npx expo lint` + `npx tsc --noEmit` antes de done; transacciones
  síncronas; validar inputs.
- Ask first: cambios de esquema (esta spec los define), dependencias nuevas.
- Never: stock alterado fuera de transacción+outbox; lógica de negocio en pantallas.

## Success Criteria

- [ ] Tab **Ajustes** (barra: Ventas, Maestros, Gastos, Morosos, Reportes, Ajustes).
- [ ] Dentro de Ajustes, botón **Reposición de inventario**.
- [ ] Marcar productos como **fabricado** en Maestros → Productos.
- [ ] Registrar reposición: elegir 1..N productos fabricados + cantidad → stock suma.
- [ ] Lista de reposiciones (fecha desc); **anular** con confirmación revierte stock.
- [ ] `tsc` + lint verdes; tests de `reposiciones` + migraciones verdes.
- [ ] Verificado en dispositivo Android.

## Open Questions

- ¿Costo de producción aunque no sume a Gastos? → descartado por ahora (sin costo).
- ¿Materia prima ligada a la reposición (consumo)? → fuera de alcance; la materia
  prima se registra aparte en Gastos.
