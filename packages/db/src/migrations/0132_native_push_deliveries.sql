-- The phones an outbox row's native push reached while another phone still
-- waits for it, so its retry sends only to the others. One statement, its keys
-- and foreign key with it: the migration runner skips an existing table.
CREATE TABLE `native_push_deliveries` (
	`effect_id` varchar(21) NOT NULL,
	`device_id` varchar(21) NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `native_push_deliveries_effect_id_device_id_pk` PRIMARY KEY(`effect_id`,`device_id`),
	CONSTRAINT `native_push_deliveries_effect_id_api_effects_id_fk` FOREIGN KEY (`effect_id`) REFERENCES `api_effects`(`id`) ON DELETE cascade ON UPDATE no action
);
