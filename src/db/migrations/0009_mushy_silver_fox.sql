CREATE TABLE `applied_ops` (
	`operation_id` text PRIMARY KEY NOT NULL,
	`origin_device_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`applied_at` text DEFAULT (datetime('now')) NOT NULL
);
