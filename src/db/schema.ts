import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';
import { LEGACY_DEVICE_ID } from '@/sync/deviceId';

const nowUtc = () => sql`(datetime('now'))`;

export const clientes = sqliteTable('clientes', {
  id: text('id').primaryKey(), // UUIDv4
  nombre: text('nombre').notNull(),
  telefono: text('telefono'),
  email: text('email'),
  direccion: text('direccion'),
  notas: text('notas'),
  activo: integer('activo', { mode: 'boolean' }).notNull().default(true),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const productos = sqliteTable('productos', {
  id: text('id').primaryKey(),
  nombre: text('nombre').notNull(),
  nombre_corto: text('nombre_corto'),
  codigo: text('codigo'),
  precio: real('precio').notNull().default(0),
  stock: real('stock').notNull().default(0),
  imagen_uri: text('imagen_uri'),
  icono: text('icono'),
  activo: integer('activo', { mode: 'boolean' }).notNull().default(true),
  fabricado: integer('fabricado', { mode: 'boolean' }).notNull().default(false),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const areas_venta = sqliteTable('areas_venta', {
  id: text('id').primaryKey(),
  nombre: text('nombre').notNull(),
  activo: integer('activo', { mode: 'boolean' }).notNull().default(true),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const cliente_area_venta = sqliteTable('cliente_area_venta', {
  id: text('id').primaryKey(),
  cliente_id: text('cliente_id').notNull().references(() => clientes.id),
  area_venta_id: text('area_venta_id').notNull().references(() => areas_venta.id),
  asignado_at: text('asignado_at').notNull().default(nowUtc()),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
}, (t) => ({
  uq: uniqueIndex('cliente_area_venta_uq').on(t.cliente_id, t.area_venta_id),
}));

export const ventas = sqliteTable('ventas', {
  id: text('id').primaryKey(),
  cliente_id: text('cliente_id').notNull().references(() => clientes.id),
  // El area es opcional: los clientes se dan de alta sin area y se les asigna despues.
  // SQLite no admite "ALTER COLUMN ... DROP NOT NULL", asi que la migracion reconstruye la tabla.
  area_venta_id: text('area_venta_id').references(() => areas_venta.id),
  numero: text('numero'),
  tipo: text('tipo').notNull().default('credito'), // credito/contado
  estado: text('estado').notNull().default('abierta'), // abierta/cerrada/anulada
  total: real('total').notNull().default(0),
  saldo: real('saldo').notNull().default(0),
  fecha_venta: text('fecha_venta').notNull().default(nowUtc()),
  notas: text('notas'),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const venta_lineas = sqliteTable('venta_lineas', {
  id: text('id').primaryKey(),
  venta_id: text('venta_id').notNull().references(() => ventas.id),
  producto_id: text('producto_id').notNull().references(() => productos.id),
  cantidad: real('cantidad').notNull().default(0),
  precio_unitario: real('precio_unitario').notNull().default(0),
  subtotal: real('subtotal').notNull().default(0),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const pagos = sqliteTable('pagos', {
  id: text('id').primaryKey(),
  venta_id: text('venta_id').references(() => ventas.id),
  cliente_id: text('cliente_id').references(() => clientes.id),
  monto: real('monto').notNull().default(0),
  fecha_pago: text('fecha_pago').notNull().default(nowUtc()),
  metodo: text('metodo'),
  notas: text('notas'),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const cliente_slot_productos = sqliteTable('cliente_slot_productos', {
  id: text('id').primaryKey(),
  cliente_id: text('cliente_id').notNull().references(() => clientes.id),
  slot: integer('slot').notNull(), // 0..9 (hasta MAX_SLOTS)
  producto_id: text('producto_id').notNull().references(() => productos.id),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
}, (t) => ({
  uq: uniqueIndex('cliente_slot_productos_uq').on(t.cliente_id, t.slot),
}));

export const gastos = sqliteTable('gastos', {
  id: text('id').primaryKey(),
  tipo: text('tipo').notNull(), // producto | materia_prima
  producto_id: text('producto_id').references(() => productos.id),
  modo: text('modo'), // unidad | bulto (solo tipo producto)
  cantidad_unidades: real('cantidad_unidades'),
  cantidad_bultos: real('cantidad_bultos'),
  unidades_por_bulto: real('unidades_por_bulto'),
  costo_unitario: real('costo_unitario'),
  unidades: real('unidades').notNull().default(0), // solo producto: lo que suma/resta a stock
  monto: real('monto').notNull().default(0),
  concepto: text('concepto'), // materia prima (título opcional / legado de fila única)
  notas: text('notas'),
  fecha_gasto: text('fecha_gasto').notNull().default(nowUtc()),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const gasto_lineas = sqliteTable('gasto_lineas', {
  id: text('id').primaryKey(),
  gasto_id: text('gasto_id').notNull().references(() => gastos.id),
  nombre: text('nombre').notNull(), // materia prima: descripción libre
  cantidad: real('cantidad').notNull().default(0),
  precio_unitario: real('precio_unitario').notNull().default(0),
  subtotal: real('subtotal').notNull().default(0),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const reposiciones = sqliteTable('reposiciones', {
  id: text('id').primaryKey(),
  notas: text('notas'),
  fecha: text('fecha').notNull().default(nowUtc()),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const reposicion_lineas = sqliteTable('reposicion_lineas', {
  id: text('id').primaryKey(),
  reposicion_id: text('reposicion_id').notNull().references(() => reposiciones.id),
  producto_id: text('producto_id').notNull().references(() => productos.id),
  cantidad: real('cantidad').notNull().default(0),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const perdidas = sqliteTable('perdidas', {
  id: text('id').primaryKey(),
  motivo: text('motivo').notNull(), // danado | consumo_propietario
  propietario: text('propietario'), // obligatorio si motivo = consumo_propietario
  notas: text('notas'),
  fecha: text('fecha').notNull().default(nowUtc()),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const perdida_lineas = sqliteTable('perdida_lineas', {
  id: text('id').primaryKey(),
  perdida_id: text('perdida_id').notNull().references(() => perdidas.id),
  producto_id: text('producto_id').notNull().references(() => productos.id),
  cantidad: real('cantidad').notNull().default(0),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
});

export const promociones = sqliteTable('promociones', {
  id: text('id').primaryKey(),
  nombre: text('nombre').notNull(),
  descripcion: text('descripcion'),
  tipo_descuento: text('tipo_descuento').notNull(), // precio_fijo / porcentaje / n_gratis
  valor: real('valor').notNull().default(0), // monto fijo | porcentaje | unidades a cobrar por cada gratis+1
  precio_calculado: real('precio_calculado'), // cache del precio del paquete (solo informativo)
  activa: integer('activa', { mode: 'boolean' }).notNull().default(true),
  fecha_inicio: text('fecha_inicio').notNull(),
  fecha_fin: text('fecha_fin').notNull(),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
  version: integer('version').notNull().default(1),
}, (t) => ({
  vigenciaIdx: index('promociones_vigencia_idx').on(t.activa, t.fecha_inicio, t.fecha_fin),
}));

export const promocion_items = sqliteTable('promocion_items', {
  id: text('id').primaryKey(),
  promocion_id: text('promocion_id').notNull().references(() => promociones.id),
  producto_id: text('producto_id').notNull().references(() => productos.id),
  cantidad: real('cantidad').notNull().default(1),
  orden: integer('orden').notNull().default(0),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
  deleted_at: text('deleted_at'),
}, (t) => ({
  uq: uniqueIndex('promocion_items_uq').on(t.promocion_id, t.producto_id),
}));

export const outbox = sqliteTable('outbox', {
  id: text('id').primaryKey(),
  operation_id: text('operation_id').notNull(),
  // Dispositivo que origino la operacion. `primary-device` backfill-ea las filas
  // anteriores a la migracion (todas locales, no habia pares todavia).
  origin_device_id: text('origin_device_id').notNull().default(LEGACY_DEVICE_ID),
  entity_type: text('entity_type').notNull(),
  entity_id: text('entity_id').notNull(),
  action: text('action').notNull(), // create/update/delete
  payload: text('payload'), // JSON string
  seq: integer('seq').notNull(),
  created_at: text('created_at').notNull().default(nowUtc()),
  last_attempt_at: text('last_attempt_at'),
  attempts: integer('attempts').notNull().default(0),
  next_attempt_at: text('next_attempt_at'),
  status: text('status').notNull().default('pending'), // pending/sending/failed/sent/aborted
  error: text('error'),
  lease_owner: text('lease_owner'),
  lease_until: text('lease_until'),
});

export const applied_ops = sqliteTable('applied_ops', {
  operation_id: text('operation_id').primaryKey(),
  origin_device_id: text('origin_device_id').notNull(),
  entity_type: text('entity_type').notNull(),
  entity_id: text('entity_id').notNull(),
  applied_at: text('applied_at').notNull().default(nowUtc()),
});

export const sync_meta = sqliteTable('sync_meta', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  value: text('value'),
  updated_at: text('updated_at').notNull().default(nowUtc()),
});

export const device_meta = sqliteTable('device_meta', {
  id: text('id').primaryKey(),
  device_id: text('device_id').notNull().unique(),
  last_seq: integer('last_seq').notNull().default(0),
  created_at: text('created_at').notNull().default(nowUtc()),
  updated_at: text('updated_at').notNull().default(nowUtc()),
});

export type Cliente = typeof clientes.$inferSelect;
export type NewCliente = typeof clientes.$inferInsert;
export type Producto = typeof productos.$inferSelect;
export type NewProducto = typeof productos.$inferInsert;
export type AreaVenta = typeof areas_venta.$inferSelect;
export type NewAreaVenta = typeof areas_venta.$inferInsert;
export type Venta = typeof ventas.$inferSelect;
export type NewVenta = typeof ventas.$inferInsert;
export type VentaLinea = typeof venta_lineas.$inferSelect;
export type NewVentaLinea = typeof venta_lineas.$inferInsert;
export type Pago = typeof pagos.$inferSelect;
export type NewPago = typeof pagos.$inferInsert;
export type OutboxItem = typeof outbox.$inferSelect;
export type NewOutboxItem = typeof outbox.$inferInsert;
export type AppliedOp = typeof applied_ops.$inferSelect;
export type NewAppliedOp = typeof applied_ops.$inferInsert;
export type Promocion = typeof promociones.$inferSelect;
export type NewPromocion = typeof promociones.$inferInsert;
export type PromocionItem = typeof promocion_items.$inferSelect;
export type NewPromocionItem = typeof promocion_items.$inferInsert;
export type ClienteSlotProducto = typeof cliente_slot_productos.$inferSelect;
export type NewClienteSlotProducto = typeof cliente_slot_productos.$inferInsert;
export type Gasto = typeof gastos.$inferSelect;
export type NewGasto = typeof gastos.$inferInsert;
export type GastoLinea = typeof gasto_lineas.$inferSelect;
export type NewGastoLinea = typeof gasto_lineas.$inferInsert;
export type Reposicion = typeof reposiciones.$inferSelect;
export type NewReposicion = typeof reposiciones.$inferInsert;
export type ReposicionLinea = typeof reposicion_lineas.$inferSelect;
export type NewReposicionLinea = typeof reposicion_lineas.$inferInsert;
export type Perdida = typeof perdidas.$inferSelect;
export type NewPerdida = typeof perdidas.$inferInsert;
export type PerdidaLinea = typeof perdida_lineas.$inferSelect;
export type NewPerdidaLinea = typeof perdida_lineas.$inferInsert;
