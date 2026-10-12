CREATE TABLE `promocion_items` (
	`id` text PRIMARY KEY NOT NULL,
	`promocion_id` text NOT NULL,
	`producto_id` text NOT NULL,
	`cantidad` real DEFAULT 1 NOT NULL,
	`orden` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`promocion_id`) REFERENCES `promociones`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`producto_id`) REFERENCES `productos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `promocion_items_uq` ON `promocion_items` (`promocion_id`,`producto_id`);--> statement-breakpoint
CREATE TABLE `promociones` (
	`id` text PRIMARY KEY NOT NULL,
	`nombre` text NOT NULL,
	`descripcion` text,
	`tipo_descuento` text NOT NULL,
	`valor` real DEFAULT 0 NOT NULL,
	`precio_calculado` real,
	`activa` integer DEFAULT true NOT NULL,
	`fecha_inicio` text NOT NULL,
	`fecha_fin` text NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `promociones_vigencia_idx` ON `promociones` (`activa`,`fecha_inicio`,`fecha_fin`);