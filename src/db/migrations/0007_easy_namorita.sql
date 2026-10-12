CREATE TABLE `reposicion_lineas` (
	`id` text PRIMARY KEY NOT NULL,
	`reposicion_id` text NOT NULL,
	`producto_id` text NOT NULL,
	`cantidad` real DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`reposicion_id`) REFERENCES `reposiciones`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`producto_id`) REFERENCES `productos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `reposiciones` (
	`id` text PRIMARY KEY NOT NULL,
	`notas` text,
	`fecha` text DEFAULT (datetime('now')) NOT NULL,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`deleted_at` text,
	`version` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
ALTER TABLE `productos` ADD `fabricado` integer DEFAULT false NOT NULL;