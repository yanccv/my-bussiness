# Spec: mybusiness — Gastos

Módulo: `gastos`. Depende de `productos` (stock) y `ventas` (stock en ventas) (SPEC-core).

## Objective

Pestaña **Gastos** para registrar todos los gastos del negocio, con solo dos tipos:

- **Compra de producto** (`producto`): compra de un producto **ya existente** que
  aumenta su cantidad en stock. Hay que indicar **qué producto**, **su cantidad**
  y **su costo**. Algunos productos se compran en **bulto**: cada bulto trae cierta
  cantidad de unidades; en ese modo hay que especificar **cuántos bultos** se compran
  y **cuántas unidades trae cada bulto**.
- **Materia prima** (`materia_prima`): solo es un gasto. No toca ningún producto.

Usuario: dueño del negocio (uso personal, offline). Éxito = conocer en qué se gastó,
cuánto (monto) y que el stock de productos refleje las compras sin red.

## Tech Stack

Igual que SPEC-core: expo-sqlite + Drizzle, outbox idempotente para sync posterior.
Sin dependencias nuevas (números con `real`, fechas con `Date` local).

## Commands

```bash
npm run db:generate   # drizzle-kit generate → 000N_*.sql
npm run db:embed      # regenera src/db/migrations/index.ts
npx tsc --noEmit
npx expo lint
npx vitest run
npm run apk           # APK release (docker/build-apk.sh)
```

## Project Structure

```text
src/
  app/(tabs)/gastos.tsx              # pestaña Gastos (lista + total + anular)
  components/GastoFormModal.tsx      # form: producto (unidad/bulto) o materia prima
  services/gastos.ts                 # lógica pura (validación, monto, unidades)
  services/gastos.test.ts
  repositories/gastos.ts             # registrar/listar/anular + outbox + stock
  db/schema.ts                       # + tabla `gastos`
  db/migrations/0005_*.sql           # + índice en migrations/index.ts
  sync/types.ts                      # + 'gasto' en EntityType
  repositories/ventas.ts             # + descontar stock al confirmar venta
  components/ConfirmarVentaModal.tsx # + aviso de stock insuficiente (permitir)
  app/(tabs)/_layout.tsx             # + tab Gastos
```

## Code Style

Sin lógica de negocio en `app/` ni componentes: `services/gastos.ts` calcula
**monto** y **unidades de stock** y valida; el repo persiste y ajusta stock dentro
de la MISMA transacción **síncrona** (`db.transaction((tx) => { … })`) + 
`enqueueOutboxSync` (el `transaction` async de drizzle hace COMMIT antes de terminar).

Ejemplo (servicio puro):

```ts
// unidades que se suman a stock y monto total del gasto
resumenCompra({ modo: 'bulto', cantidadBultos: 2, unidadesPorBulto: 12, costoUnitario: 50 })
// → { monto: 100, unidades: 24 }
```

## Reglas de datos

- Tabla `gastos`: `id`, `tipo` (`producto|materia_prima`), `producto_id` (FK nullable),
  `modo` (`unidad|bulto`, solo producto), `cantidad_unidades`, `cantidad_bultos`,
  `unidades_por_bulto`, `costo_unitario`, `unidades` (total que sube/baja stock, solo
  producto), `monto` (total, redondeado 2 dec), `concepto` (título opcional / legado de
  fila única de materia prima), `notas`, `fecha_gasto` (UTC ISO), timestamps, `deleted_at`
  (soft), `version`.
- Tabla `gasto_lineas` (materia prima): `id`, `gasto_id` (FK), `nombre` (descripción
  libre), `cantidad`, `precio_unitario`, `subtotal` (redondeado 2 dec), timestamps,
  `deleted_at`, `version`. Una compra de materia prima tiene **1..N líneas**.
- **Producto modo `unidad`**: `cantidad_unidades > 0`, `costo_unitario ≥ 0`;
  `monto = redondear(cantidad_unidades × costo_unitario)`; `unidades = cantidad_unidades`.
- **Producto modo `bulto`**: `cantidad_bultos > 0`, `unidades_por_bulto > 0`,
  `costo_unitario ≥ 0` (costo **por bulto**);
  `monto = redondear(cantidad_bultos × costo_unitario)`; `unidades = cantidad_bultos × unidades_por_bulto`.
- **Registrar gasto producto** → `stock += unidades` del producto, en la misma transacción.
- **Materia prima**: **1..N líneas** con `nombre` no vacío, `cantidad > 0` y
  `precio_unitario > 0` en cada una; `monto = redondear(Σ cantidad × precio)` (automático,
  no se escribe a mano); `unidades = 0` (no toca stock). Cada línea se guarda en `gasto_lineas`.
- **Anular gasto** (soft `deleted_at`, con confirmación) → si era producto, `stock -= unidades`
  (revierte); las líneas de materia prima se marcan soft-deleted. Idempotente (reanular no
  vuelve a tocar stock).
- **Ventas ahora DESCUENTAN stock**: al confirmar una venta, cada línea hace
  `stock -= cantidad`. Si un producto queda con **stock negativo**, el modal de
  confirmación **avisa** (lista de productos y stock resultante) pero **permite** confirmar.
- Sync: entidad `gasto` (create/delete) por outbox con payload completo. Los gastos
  anulados no se muestran en la lista.
- Lista ordenada por `fecha_gasto` desc; total del periodo visible (suma `monto` de
  los no anulados); nombre del producto vía `LEFT JOIN` (si borrado, "Producto eliminado").

## Testing Strategy

- **Vitest** (`services/gastos.test.ts`), unit puro:
  - monto y unidades en modo unidad y bulto; redondeo.
  - validación: bulto sin unidades_por_bulto, producto inexistente, materia prima sin líneas,
    línea sin nombre/cantidad/precio.
  - materia prima: `monto = Σ cantidad × precio` (redondeo), número de ítems.
  - stock negativo en ventas: el aviso se computa en servicio puro (`stockResultante`).
- Migraciones: `migrations.test.ts` (embed + FK) debe seguir verde tras 0006.
- Verificación manual en dispositivo: registrar compra por unidad y por bulto → stock
  sube; vender → stock baja con aviso; anular gasto → stock revierte.

## Boundaries

- Always: `npx expo lint` + `npx tsc --noEmit` antes de done; transacciones síncronas;
  validar inputs.
- Ask first: cambios de esquema (esta spec los define), dependencias nuevas, `app.json`.
- Never: stock alterado fuera de transacción+outbox; lógica de negocio en pantallas;
  borrar tests sin justificación.

## Success Criteria

- [ ] Tab **Gastos** (barra: Ventas, Maestros, Gastos, Morosos, Reportes).
- [ ] Registrar gasto **producto** por unidades: producto + cantidad + costo → stock suma.
- [ ] Registrar gasto **producto** por bulto: bultos + unidades por bulto + costo por bulto
      → stock suma bultos × unidades_por_bulto.
- [ ] Registrar gasto **materia prima**: una o más líneas (nombre + cantidad + precio);
      `monto = Σ cantidad × precio` automático (gasto puro, no toca stock).
- [ ] Confirmar venta descuenta stock; si queda negativo, aviso (permite confirmar).
- [ ] Lista de gastos (fecha desc) con total; **anular** con confirmación revierte stock.
- [ ] `tsc` + lint verdes; tests de `gastos` + migraciones verdes.
- [ ] Verificado en dispositivo Android.

## Open Questions

- ¿Costos por unidad/bulto se quieren guardar también en el producto (margen)? → por
  ahora no; solo se registra en el gasto.
- ¿Reporte de gastos por tipo? **Implementado**: los reportes diario y mensual (hub Reportes) muestran el total y el desglose por tipo (`producto` / `materia_prima`) del periodo (ver `SPEC-core.md`).
- ¿Compras fraccionadas (medias unidades)? Stock está en `real`; hoy se permite, sin decimales forzados.