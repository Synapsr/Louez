-- The push providers an outbox row already reached. One statement, its keys and
-- foreign key with it, and one table per migration: the runner skips a migration
-- once any of its tables exists.
CREATE TABLE `push_deliveries` (
	`effect_id` varchar(21) NOT NULL,
	`provider` enum('browser','native') NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `push_deliveries_effect_id_provider_pk` PRIMARY KEY(`effect_id`,`provider`),
	CONSTRAINT `push_deliveries_effect_id_api_effects_id_fk` FOREIGN KEY (`effect_id`) REFERENCES `api_effects`(`id`) ON DELETE cascade ON UPDATE no action
);
