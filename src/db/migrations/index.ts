export interface Migration {
  name: string;
  statements: string[];
}

export const migrations: Migration[] = [
  {
    name: '0000_cheerful_riptide',
    statements: [
      `CREATE TABLE \`areas_venta\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`nombre\` text NOT NULL, 	\`activo\` integer DEFAULT true NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL );`,
      `CREATE TABLE \`cliente_area_venta\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`cliente_id\` text NOT NULL, 	\`area_venta_id\` text NOT NULL, 	\`asignado_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	FOREIGN KEY (\`cliente_id\`) REFERENCES \`clientes\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`area_venta_id\`) REFERENCES \`areas_venta\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `CREATE UNIQUE INDEX \`cliente_area_venta_uq\` ON \`cliente_area_venta\` (\`cliente_id\`,\`area_venta_id\`);`,
      `CREATE TABLE \`clientes\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`nombre\` text NOT NULL, 	\`telefono\` text, 	\`email\` text, 	\`direccion\` text, 	\`notas\` text, 	\`activo\` integer DEFAULT true NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL );`,
      `CREATE TABLE \`device_meta\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`device_id\` text NOT NULL, 	\`last_seq\` integer DEFAULT 0 NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL );`,
      `CREATE UNIQUE INDEX \`device_meta_device_id_unique\` ON \`device_meta\` (\`device_id\`);`,
      `CREATE TABLE \`outbox\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`operation_id\` text NOT NULL, 	\`entity_type\` text NOT NULL, 	\`entity_id\` text NOT NULL, 	\`action\` text NOT NULL, 	\`payload\` text, 	\`seq\` integer NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`last_attempt_at\` text, 	\`attempts\` integer DEFAULT 0 NOT NULL, 	\`next_attempt_at\` text, 	\`status\` text DEFAULT 'pending' NOT NULL, 	\`error\` text, 	\`lease_owner\` text, 	\`lease_until\` text );`,
      `CREATE TABLE \`pagos\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`venta_id\` text, 	\`cliente_id\` text, 	\`monto\` real DEFAULT 0 NOT NULL, 	\`fecha_pago\` text DEFAULT (datetime('now')) NOT NULL, 	\`metodo\` text, 	\`notas\` text, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`venta_id\`) REFERENCES \`ventas\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`cliente_id\`) REFERENCES \`clientes\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `CREATE TABLE \`productos\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`nombre\` text NOT NULL, 	\`codigo\` text, 	\`precio\` real DEFAULT 0 NOT NULL, 	\`stock\` real DEFAULT 0 NOT NULL, 	\`imagen_uri\` text, 	\`icono\` text, 	\`activo\` integer DEFAULT true NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL );`,
      `CREATE TABLE \`sync_meta\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`key\` text NOT NULL, 	\`value\` text, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL );`,
      `CREATE UNIQUE INDEX \`sync_meta_key_unique\` ON \`sync_meta\` (\`key\`);`,
      `CREATE TABLE \`venta_lineas\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`venta_id\` text NOT NULL, 	\`producto_id\` text NOT NULL, 	\`cantidad\` real DEFAULT 0 NOT NULL, 	\`precio_unitario\` real DEFAULT 0 NOT NULL, 	\`subtotal\` real DEFAULT 0 NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`venta_id\`) REFERENCES \`ventas\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`producto_id\`) REFERENCES \`productos\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `CREATE TABLE \`ventas\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`cliente_id\` text NOT NULL, 	\`area_venta_id\` text NOT NULL, 	\`numero\` text, 	\`tipo\` text DEFAULT 'credito' NOT NULL, 	\`estado\` text DEFAULT 'abierta' NOT NULL, 	\`total\` real DEFAULT 0 NOT NULL, 	\`saldo\` real DEFAULT 0 NOT NULL, 	\`fecha_venta\` text DEFAULT (datetime('now')) NOT NULL, 	\`notas\` text, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`cliente_id\`) REFERENCES \`clientes\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`area_venta_id\`) REFERENCES \`areas_venta\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
    ],
  },
  {
    name: '0001_absent_arclight',
    statements: [
      `CREATE TABLE \`promocion_items\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`promocion_id\` text NOT NULL, 	\`producto_id\` text NOT NULL, 	\`cantidad\` real DEFAULT 1 NOT NULL, 	\`orden\` integer DEFAULT 0 NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	FOREIGN KEY (\`promocion_id\`) REFERENCES \`promociones\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`producto_id\`) REFERENCES \`productos\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `CREATE UNIQUE INDEX \`promocion_items_uq\` ON \`promocion_items\` (\`promocion_id\`,\`producto_id\`);`,
      `CREATE TABLE \`promociones\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`nombre\` text NOT NULL, 	\`descripcion\` text, 	\`tipo_descuento\` text NOT NULL, 	\`valor\` real DEFAULT 0 NOT NULL, 	\`precio_calculado\` real, 	\`activa\` integer DEFAULT true NOT NULL, 	\`fecha_inicio\` text NOT NULL, 	\`fecha_fin\` text NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL );`,
      `CREATE INDEX \`promociones_vigencia_idx\` ON \`promociones\` (\`activa\`,\`fecha_inicio\`,\`fecha_fin\`);`,
    ],
  },
  {
    name: '0002_flaky_nightshade',
    statements: [
      `CREATE TABLE \`cliente_slot_productos\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`cliente_id\` text NOT NULL, 	\`slot\` integer NOT NULL, 	\`producto_id\` text NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	FOREIGN KEY (\`cliente_id\`) REFERENCES \`clientes\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`producto_id\`) REFERENCES \`productos\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `CREATE UNIQUE INDEX \`cliente_slot_productos_uq\` ON \`cliente_slot_productos\` (\`cliente_id\`,\`slot\`);`,
    ],
  },
  {
    name: '0003_heavy_sleeper',
    statements: [
      `PRAGMA foreign_keys=OFF;`,
      `CREATE TABLE \`__new_ventas\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`cliente_id\` text NOT NULL, 	\`area_venta_id\` text, 	\`numero\` text, 	\`tipo\` text DEFAULT 'credito' NOT NULL, 	\`estado\` text DEFAULT 'abierta' NOT NULL, 	\`total\` real DEFAULT 0 NOT NULL, 	\`saldo\` real DEFAULT 0 NOT NULL, 	\`fecha_venta\` text DEFAULT (datetime('now')) NOT NULL, 	\`notas\` text, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`cliente_id\`) REFERENCES \`clientes\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`area_venta_id\`) REFERENCES \`areas_venta\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `INSERT INTO \`__new_ventas\`("id", "cliente_id", "area_venta_id", "numero", "tipo", "estado", "total", "saldo", "fecha_venta", "notas", "created_at", "updated_at", "deleted_at", "version") SELECT "id", "cliente_id", "area_venta_id", "numero", "tipo", "estado", "total", "saldo", "fecha_venta", "notas", "created_at", "updated_at", "deleted_at", "version" FROM \`ventas\`;`,
      `-- El codigo antes metia el centinela 'sin-definir' en un campo que era NOT NULL con FK, -- por lo que SQLite rechazaba la venta. Como aqui las FKs estan desactivadas, se limpia -- cualquier valor huerfano para que no queden areas que no existen. UPDATE \`__new_ventas\` SET \`area_venta_id\` = NULL WHERE \`area_venta_id\` = 'sin-definir';`,
      `DROP TABLE \`ventas\`;`,
      `ALTER TABLE \`__new_ventas\` RENAME TO \`ventas\`;`,
      `PRAGMA foreign_keys=ON;`,
    ],
  },
  {
    name: '0004_melted_piledriver',
    statements: [
      `ALTER TABLE \`productos\` ADD \`nombre_corto\` text;`,
    ],
  },
  {
    name: '0005_lovely_zarek',
    statements: [
      `CREATE TABLE \`gastos\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`tipo\` text NOT NULL, 	\`producto_id\` text, 	\`modo\` text, 	\`cantidad_unidades\` real, 	\`cantidad_bultos\` real, 	\`unidades_por_bulto\` real, 	\`costo_unitario\` real, 	\`unidades\` real DEFAULT 0 NOT NULL, 	\`monto\` real DEFAULT 0 NOT NULL, 	\`concepto\` text, 	\`notas\` text, 	\`fecha_gasto\` text DEFAULT (datetime('now')) NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`producto_id\`) REFERENCES \`productos\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
    ],
  },
  {
    name: '0006_stiff_ultron',
    statements: [
      `CREATE TABLE \`gasto_lineas\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`gasto_id\` text NOT NULL, 	\`nombre\` text NOT NULL, 	\`cantidad\` real DEFAULT 0 NOT NULL, 	\`precio_unitario\` real DEFAULT 0 NOT NULL, 	\`subtotal\` real DEFAULT 0 NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`gasto_id\`) REFERENCES \`gastos\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
    ],
  },
  {
    name: '0007_easy_namorita',
    statements: [
      `CREATE TABLE \`reposicion_lineas\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`reposicion_id\` text NOT NULL, 	\`producto_id\` text NOT NULL, 	\`cantidad\` real DEFAULT 0 NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`reposicion_id\`) REFERENCES \`reposiciones\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`producto_id\`) REFERENCES \`productos\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `CREATE TABLE \`reposiciones\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`notas\` text, 	\`fecha\` text DEFAULT (datetime('now')) NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL );`,
      `ALTER TABLE \`productos\` ADD \`fabricado\` integer DEFAULT false NOT NULL;`,
    ],
  },
  {
    name: '0008_majestic_serpent_society',
    statements: [
      `ALTER TABLE \`outbox\` ADD \`origin_device_id\` text DEFAULT 'primary-device' NOT NULL;`,
    ],
  },
  {
    name: '0009_mushy_silver_fox',
    statements: [
      `CREATE TABLE \`applied_ops\` ( 	\`operation_id\` text PRIMARY KEY NOT NULL, 	\`origin_device_id\` text NOT NULL, 	\`entity_type\` text NOT NULL, 	\`entity_id\` text NOT NULL, 	\`applied_at\` text DEFAULT (datetime('now')) NOT NULL );`,
    ],
  },
  {
    name: '0010_adorable_mister_fear',
    statements: [
      `CREATE TABLE \`perdida_lineas\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`perdida_id\` text NOT NULL, 	\`producto_id\` text NOT NULL, 	\`cantidad\` real DEFAULT 0 NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL, 	FOREIGN KEY (\`perdida_id\`) REFERENCES \`perdidas\`(\`id\`) ON UPDATE no action ON DELETE no action, 	FOREIGN KEY (\`producto_id\`) REFERENCES \`productos\`(\`id\`) ON UPDATE no action ON DELETE no action );`,
      `CREATE TABLE \`perdidas\` ( 	\`id\` text PRIMARY KEY NOT NULL, 	\`motivo\` text NOT NULL, 	\`propietario\` text, 	\`notas\` text, 	\`fecha\` text DEFAULT (datetime('now')) NOT NULL, 	\`created_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`updated_at\` text DEFAULT (datetime('now')) NOT NULL, 	\`deleted_at\` text, 	\`version\` integer DEFAULT 1 NOT NULL );`,
    ],
  },
];
