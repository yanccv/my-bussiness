# Spec: mybusiness — Sincronización (sync)

Módulo: `sync`. Depende de `outbox`, `device_meta`, `sync_meta` (SPEC-core) y de
todas las entidades persistidas por los repositorios.

## Objective

Sincronizar de forma **bidireccional** la base local **entre dispositivos que
tengan la app instalada**, sin depender de una LAN gestionada ni de un servidor
central. El dispositivo local sigue siendo la fuente de verdad; la red es un
extra. Cuando dos dispositivos se encuentran (misma red/hotspot o Bluetooth)
intercambian los cambios que cada uno produjo desde la última vez que se vieron.

Éxito = dos dispositivos **convergen** al mismo estado de datos, sin duplicar ni
perder operaciones, con idempotencia ante reintentos y con **resolución manual**
de los conflictos que afectan dinero/stock.

## Decisiones (confirmadas con el usuario)

1. **Topología inicial: 2 dispositivos (par a par).** Malla (A→B→C) fuera de
   alcance; se deja preparada la anti-eco para no bloquearla a futuro.
2. **Debe funcionar sin internet.** Transportes objetivo: **Wi-Fi local/hotspot**
   (primera sync completa) y **Bluetooth Classic RFCOMM** (sin red). Relay por
   internet queda como opción futura, no comprometida.
3. **Android-only.** Esto habilita Bluetooth Classic (RFCOMM); iOS queda fuera
   de alcance (no tiene API pública de RFCOMM).

### Supuestos que conviene revisar

- Solo hay **un negocio** (un conjunto de datos) compartido entre los pares; no
  hay multi-tenant ni particionado por usuario.
- El número de dispositivos es pequeño (2–3) y se conocen/emparejan a mano.
- El volumen total de la base es pequeño (decenas de MB), así que un snapshot
  inicial completo es viable por Wi-Fi.

## Capability Map

| Module id | Responsibility | Depends on |
|---|---|---|
| `sync-core` | Modelo de operaciones, protocolo, cursores por par, dedupe idempotente, motor push/pull | `outbox`, `device_meta`, `sync_meta` |
| `sync-transport` | Interfaz `SyncTransport` + framing (length-prefixed, chunking, compresión) | `sync-core` |
| `transport-lan` | Transporte por red local/hotspot entre 2 teléfonos | `sync-transport` |
| `transport-bt` | Transporte Bluetooth Classic RFCOMM (Android) | `sync-transport` |
| `conflict-ui` | Estado de sync, emparejar/descubrir, botón sincronizar, resolución manual | `sync-core` |

Build order: `sync-core` → `sync-transport` → (`transport-lan` ∥ `transport-bt`)
→ `conflict-ui`.

## Estado actual (punto de partida)

Ya existe (T005): `src/sync/types.ts` (`EntityType`, `Action`, `Conflict`,
`ConflictResolution`), `src/sync/outboxPolicy.ts` (backoff+jitter,
`maxAttempts()=12`, `shouldRetry`), el `outbox` con `operation_id`/`seq`/lease y
`sync_meta`/`device_meta` en el esquema.

**No existe todavía**: identidad de dispositivo real (hoy `DEVICE_ID` es la
constante `'primary-device'`, `src/repositories/outbox.ts:17`), motor de sync,
protocolo, cursores por par, dedupe de operaciones entrantes, transportes ni UI
de sync. (El todo T008 «Sync UI» figura como hecho, pero no hay componentes; se
reimplementa en `conflict-ui`.)

## Tech Stack

- Igual que SPEC-core: expo-sqlite + Drizzle, outbox idempotente, Vitest.
- **Sin decidir librerías de transporte**: se validan con
  `source-driven-development` antes de añadirlas (ver Open Questions). Cualquier
  dependencia nativa nueva es «Ask first».

## Commands

```bash
npx expo start
npx expo lint
npx tsc --noEmit
npx vitest run
npm run db:generate   # drizzle-kit generate → 000N_*.sql
npm run db:embed      # regenera src/db/migrations/index.ts
npm run apk
```

## Project Structure

```text
src/
  sync/
    types.ts                  # existente; ampliar con mensajes y op entrante
    outboxPolicy.ts           # existente
    protocol.ts               # SyncMessage + framing (length-prefix, chunk, gzip)
    transport.ts              # interfaz SyncTransport + registry de transportes
    peers.ts                  # identidad de dispositivo + cursores por par
    oplog.ts                  # servir ops > seq (anti-eco) + aplicar entrantes (dedupe)
    engine.ts                 # runSync(peer, transport): handshake + push + pull
    protocol.test.ts
    oplog.test.ts
    engine.test.ts
    transports/
      lan.ts                  # red local / hotspot (TCP/HTTP)
      bluetoothClassic.ts     # Bluetooth Classic RFCOMM (Android)
  repositories/
    syncApplied.ts            # tabla applied_ops (dedupe idempotente)
  components/sync/            # estado, selección de par, resolución de conflictos
  app/(tabs)/ajustes/sync.tsx # pantalla de sincronización (entrada desde Ajustes)
  db/migrations/000N_*.sql
```

## Code Style

Sin lógica de negocio en `app/` ni componentes. El motor y el protocolo son
módulos puros y testeables; los transportes solo mueven bytes. El acceso a datos
entrantes reutiliza las transacciones **síncronas** (`db.transaction((tx) => { … })`)
y `enqueueOutboxSync` para los reenvíos, igual que el resto del proyecto.

## Modelo de sincronización (diseño)

### Identidad

- Cada instalación genera un `device_id` (UUIDv4) la primera vez y lo guarda en
  `device_meta`; deja de usarse la constante `'primary-device'`.
- Cada operación del outbox se etiqueta con `origin_device_id` (columna nueva en
  `outbox`).

### Log de operaciones (op-log)

- El `outbox` **es** el log de operaciones: un dispositivo sirve a un par todas
  las operaciones con `seq > cursor` en estado aplicable
  (`pending | sending | sent`).
- Los `outbox` ya enviados **no se borran** (o se archivan) para poder
  reenviarlos a un par nuevo. Regla: nunca borrar del op-log mientras algún par
  no haya confirmado el cursor.
- **Anti-eco**: no se sirve a un par una operación cuyo `origin_device_id` sea ese
  mismo par (evita devolverle lo suyo; prepara el terreno para relay futuro).

## Cursores por par

- `sync_meta` guarda `peer:<deviceId>:last_seq` = mayor `seq` del par que **ya
  apliqué** localmente.
- En cada sesión cada lado anuncia su `last_seq` propio, lee el cursor que el
  otro tiene de él y responde pidiendo `> cursor`. Así el intercambio es
  incremental y reanudable.

## Dedupe idempotente

- Tabla `applied_ops(operation_id PK, origin_device_id, entity_type, entity_id,
  applied_at)`. Antes de aplicar una operación entrante, si su `operation_id` ya
  está → se ignora. Reintentar no duplica.
- Aplicar = upsert local por `entity_id` según la regla de conflicto.

## Protocolo (transporte-agnóstico)

```text
HELLO      { protocolVersion, schemaVersion, deviceId, appVersion }
HELLO_ACK  { protocolVersion, schemaVersion, deviceId, appVersion }
PULL       { fromSeq }            # "mándame tus ops con seq > fromSeq"
OPS        { ops: OutboxOp[], hasMore }  # lote paginado; hasMore = "hay más"
ACK        { appliedThroughSeq }  # "apliqué tus ops hasta seq X"
BYE        { reason }             # 'ok' = intercambio completo | 'incompatible-protocol'
```

- **Framing** sobre stream: prefijo de longitud (u32 big-endian) + JSON UTF-8,
  con gzip opcional. Chunk máximo configurable.
- **Reanudable**: si se corta, se reintenta desde el último cursor confirmado.
- `protocolVersion` / `schemaVersion` incompatibles → se rechaza con `BYE`.

### Paginación del stream de ops (protocolo v2)

En v1 el emisor respondía a un `PULL` con **un único lote** (`maxBatch = 100`)
y no había forma de pedir el siguiente: con 55 clientes (más áreas, slots y
ventas) el par recibía solo las primeras 100 ops y el resto nunca viajaba
(medido: cursor del par clavado en «hasta seq 100»).

v2 lo resuelve:

- `OPS` lleva `hasMore`: el emisor avisa si quedan ops para ese par.
- El receptor, tras aplicar un lote con `hasMore=true`, manda **otro `PULL`**
  con `fromSeq = appliedThroughSeq` y sigue acumulando hasta el último lote.
- La respuesta a un `PULL` sin nada que enviar es un `OPS` **vacío** con
  `hasMore=false` (fin de stream). En v1 era un `ACK`, que se confundía con la
  confirmación de las propias ops: el par cerraba antes de tiempo y se perdían
  los lotes siguientes.
- `ACK` significa una sola cosa: «apliqué tus ops hasta `appliedThroughSeq`».
- La sesión termina con `BYE { reason: 'ok' }` cuando **las dos** direcciones
  terminaron: el par ya no tiene más ops, ya mandamos nuestro último lote y el
  par confirmó todas las nuestras. Antes cada lado cerraba por su cuenta y se
  truncaba lo que estaba en vuelo (~13 MB medidos).

`protocolVersion` pasó a **2**: un par con la app vieja y otro con la nueva ya
no hacen sync parcial en silencio, se rechazan con `BYE incompatible-protocol`.
Hay que actualizar la app en **los dos** dispositivos.

## Aplicación y conflictos

- Comparar `updated_at` (ISO8601 UTC). Si el registro entrante es más nuevo gana
  el remoto, **salvo** entidades críticas (impacto en dinero/stock:
  `venta`/`pago`/`gasto`/`reposicion`/`perdida` y sus líneas): si hay solape → `Conflict` y
  **resolución manual** (ya modelada en `sync/types.ts`).
- Desempate de timestamps iguales: `origin_device_id` (gana el menor
  lexicográfico). No confiar solo en el reloj del dispositivo.
- Tras resolver, se encola una nueva operación local (se propaga al resto).

### Orden de aplicación (claves foráneas)

Dentro de un lote las ops se aplican por dependencia, no por `seq`:
`cliente` → `producto` → `area_venta` → `promocion` → `cliente_area_venta` →
`promocion_item` → `cliente_slot_productos` → `venta` → `venta_linea` →
`reposicion` → `gasto` → `pago` → `perdida`. El `seq` solo desempata dentro del
mismo tipo.

Además, **una op que falla no aborta el lote**: se registra como conflicto con
motivo `apply-error` y el resto del lote se aplica igual. El cursor avanza
igual, así el par no vuelve a pedir la op que falla en bucle.

### Fechas de negocio en el payload

El instante en que se aplica una op (`at`) **no es** la fecha del hecho. Cada
payload que tiene fecha propia la lleva explícita y el receptor la usa:

- `venta` → `fecha_venta` (además `estado` y `notas`).
- `pago` → `fecha_pago` (además `metodo` y `notas`).
- `gasto` → `fecha_gasto`; `reposicion` → `fecha`; `perdida` → `fecha`.

Si una op vieja no trae el campo se cae a `at` (compatibilidad), pero el emisor
siempre debe incluirlo. Nunca derivar la fecha de negocio del momento del sync:
un dispositivo puede estar offline días y los reportes por día quedarían
corridos.

Como el op-log conserva ops encoladas por versiones viejas (sin fecha), el
emisor **hidrata el payload al servir** (`src/sync/payloadFechas.ts`): para cada
`create` de `venta`/`pago`/`gasto`/`reposicion` lee la fecha de la fila local y
la escribe en el payload. La fila local manda: si el payload traía otra fecha, se
pisa.

Para lo que ya se aplicó mal hay una reparación de una sola vez
(`resetCursorsParaRepararOps`): al actualizar la app se borran los cursores por
par, el par reenvía su op-log y el receptor corrige la fecha y recalcula
`saldo`/`estado` de las ops ya aplicadas (no re-inserta líneas ni mueve stock).
Las ops que nunca llegaron viajan ya completas.

## Estado de cobro en el receptor

`ventas.estado` sigue el cobro, no el tipo: contado nace `cerrada`, crédito
`abierta` hasta saldarse. El payload de una venta trae el estado **del momento
de creación**, así que el receptor no puede confiar en él para el saldo real:

- Al crear una venta remota sin `estado` (ops viejas), se deriva de `tipo` y
  `saldo` (`estadoDesdeSaldo`). Sin esto una venta de contado quedaba `abierta`
  y aparecía como deuda en Morosos.
- Al aplicar un pago se recalculan `saldo` y `estado` desde el libro de `pagos`
  local. Los pagos registrados en otro dispositivo deben cerrar la venta aunque
  el payload de la venta siga diciendo `abierta`.
- Nada de esto se aplica a ventas `anulada`.

## Stock (regla clave)

- `productos.stock` es un **valor absoluto**; sincronizarlo provoca *lost update*
  cuando ambos dispositivos venden offline.
- Regla: **no se sincroniza la columna `stock`**; el payload de `producto` la
  excluye. El stock se ajusta derivándolo de las operaciones que lo mueven
  (`venta`, `gasto` de producto, `reposicion` create/delete), que ya viajan como
  entidades y se aplican con el mismo delta de forma idempotente.

## Transportes

| Transporte | Escenario | Rol | Throughput aprox. | Notas |
|---|---|---|---|---|
| Wi-Fi local / hotspot | misma red o hotspot de un teléfono | host / cliente (TCP) | alto | primera sync completa; requiere servidor TCP/HTTP embebido en RN (verificar) |
| Bluetooth Classic RFCOMM | sin red, Android↔Android | accept / connect | ~100 KB/s–1 MB/s | `react-native-bluetooth-classic` + plugin Expo `with-rn-bluetooth-classic` |
| BLE GATT | descubrimiento/handshake | central (las libs no hacen peripheral) | bajo | no usar para bulk |
| Relay internet (futuro) | ambos con datos, sin LAN | relay rendezvous | alto | no comprometido |

Interfaz objetivo:

```ts
export interface SyncTransport {
  readonly id: 'lan' | 'bluetooth-classic';
  start(opts: { role: 'host' | 'client'; deviceId: string }): Promise<void>;
  stop(): Promise<void>;
  send(frame: Uint8Array): Promise<void>;
  onFrame(handler: (frame: Uint8Array) => void): () => void;
  onPeer(handler: (state: 'connected' | 'disconnected') => void): () => void;
}
```

Reutilizable en tests con un `MemoryTransport` (dos instancias conectadas
in-process) para probar el motor sin hardware.

## Testing Strategy

- **Vitest**, unit + integración con `node:sqlite`:
  - `protocol.test.ts`: framing length-prefixed, chunking, round-trip de mensajes.
  - `oplog.test.ts`: servir `seq > cursor`, anti-eco por `origin_device_id`,
    dedupe por `operation_id` (aplicar dos veces = un solo efecto).
  - `engine.test.ts`: dos bases con `MemoryTransport` → convergen; reanudar tras
    corte; conflicto de entidad crítica queda pendiente de resolución manual.
  - `peers.test.ts`: lectura/escritura de cursores en `sync_meta`.
- **Dispositivo Android** (no testeable en Node): emparejar, sincronizar un
  producto/venta/gasto entre 2 teléfonos, cortar a mitad y reanudar; verificar
  convergencia y que no se duplican operaciones.

## Boundaries

- **Always**: `npx expo lint` + `npx tsc --noEmit` + `npx vitest run` antes de
  done; toda op entrante pasa por dedupe; cursores y `seq` monotónicos.
- **Ask first**: dependencias nativas de transporte (Bluetooth/servidor TCP),
  permisos Android (Bluetooth/ubicación), cambios de esquema (esta spec los
  define), `app.json`.
- **Never**: sincronizar `stock` como valor absoluto; borrar del op-log antes de
  que los pares estén al día; poner lógica de sync en componentes o en `app/`;
  confiar solo en el reloj del dispositivo para resolver; commitear secretos.

## Success Criteria

- [ ] `device_id` real por instalación (fin de la constante `'primary-device'`).
- [ ] `applied_ops` + dedupe idempotente de operaciones entrantes.
- [ ] Protocolo con framing + cursores por par (`sync_meta`), reanudable.
- [ ] Motor `runSync` probado con `MemoryTransport` (convergencia, corte/reanudación).
- [ ] Regla de stock: `producto` sincroniza sin `stock`; movimientos derivan stock.
- [ ] Transporte Wi-Fi local/hotspot funcionando entre 2 dispositivos.
- [ ] Transporte Bluetooth Classic funcionando entre 2 dispositivos Android.
- [ ] UI de sync: estado, selección de par, botón sincronizar, resolución manual
      de conflictos (local/remoto/fusionar) con diff minimal.
- [ ] `tsc` + lint + tests verdes; verificado en 2 dispositivos Android.

## Plan por fases

- **F1 — `sync-core`**: identidad de dispositivo, `applied_ops`, protocolo,
  cursores, `oplog`, motor con `MemoryTransport`, regla de stock. Tests verdes.
- **F2 — `transport-lan`**: servidor/cliente por red local/hotspot; primera sync
  real entre 2 teléfonos.
- **F3 — `transport-bt`**: Bluetooth Classic RFCOMM (Android).
- **F4 — `conflict-ui`**: estado, emparejamiento, sincronizar y resolución manual.

## Open Questions

- Librería para **servidor TCP/HTTP embebido** en Expo/RN (para `transport-lan`):
  elegir `react-native-tcp-socket@6.4.3` (servidor TCP + cliente). Ver
  `docs/T037-lan-server.md` para análisis y justificación.
- Compatibilidad real de `react-native-bluetooth-classic` + `with-rn-bluetooth-classic`
  con Expo 57 / RN 0.86 (versión 1.73.x declara RN 0.73+/Android 34).
- Qué entidades son **críticas** (conflicto manual) frente a las que resuelve
  LWW automático por `updated_at`.
- Tamaño de chunk, compresión y **cifrado** del enlace (BT/local). `protocol.ts`
  ya expone un hook `Compressor`/`Decompressor` con flag en el frame; falta
  elegir la librería de gzip (sin dependencia nueva todavía).
- ¿Se llega a necesitar **malla/relay**? Por ahora no comprometido.
