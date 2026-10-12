CREATE TABLE `gasto_lineas` (
	`id` text PRIMARY KEY NOT NULL,
	`gasto_id` text NOT NULL,
	`nombre` text NOT NULL,
	`cantidad` real DEFAULT 0 NOT NULL,
	`precio_unitario` real DEFAULT 0 NOT NULL,
	`subtotal` real DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`gasto_id`) REFERENCES `gastos`(`id`) ON UPDATE no action ON DELETE no action
);
