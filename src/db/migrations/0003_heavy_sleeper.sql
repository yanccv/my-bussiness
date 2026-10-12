PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_ventas` (
	`id` text PRIMARY KEY NOT NULL,
	`cliente_id` text NOT NULL,
	`area_venta_id` text,
	`numero` text,
	`tipo` text DEFAULT 'credito' NOT NULL,
	`estado` text DEFAULT 'abierta' NOT NULL,
	`total` real DEFAULT 0 NOT NULL,
	`saldo` real DEFAULT 0 NOT NULL,
	`fecha_venta` text DEFAULT (datetime('now')) NOT NULL,
	`notas` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`cliente_id`) REFERENCES `clientes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`area_venta_id`) REFERENCES `areas_venta`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_ventas`("id", "cliente_id", "area_venta_id", "numero", "tipo", "estado", "total", "saldo", "fecha_venta", "notas", "created_at", "updated_at", "deleted_at", "version") SELECT "id", "cliente_id", "area_venta_id", "numero", "tipo", "estado", "total", "saldo", "fecha_venta", "notas", "created_at", "updated_at", "deleted_at", "version" FROM `ventas`;--> statement-breakpoint
-- El codigo antes metia el centinela 'sin-definir' en un campo que era NOT NULL con FK,
-- por lo que SQLite rechazaba la venta. Como aqui las FKs estan desactivadas, se limpia
-- cualquier valor huerfano para que no queden areas que no existen.
UPDATE `__new_ventas` SET `area_venta_id` = NULL WHERE `area_venta_id` = 'sin-definir';--> statement-breakpoint
DROP TABLE `ventas`;--> statement-breakpoint
ALTER TABLE `__new_ventas` RENAME TO `ventas`;--> statement-breakpoint
PRAGMA foreign_keys=ON;