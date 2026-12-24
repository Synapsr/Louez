CREATE TABLE `store_payment_connections` (
	`id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`processor` varchar(32) NOT NULL,
	`mode` enum('live','test') NOT NULL,
	`account_name` varchar(255),
	`key_hint` varchar(32) NOT NULL,
	`credentials_encrypted` text NOT NULL,
	`key_version` int NOT NULL,
	`refused_at` timestamp,
	`connected_by_user_id` varchar(21),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `store_payment_connections_id` PRIMARY KEY(`id`),
	CONSTRAINT `store_payment_connections_store_processor_unique` UNIQUE(`store_id`,`processor`)
);
--> statement-breakpoint
ALTER TABLE `payments` MODIFY COLUMN `payment_method` enum('stripe','cash','card','transfer','check','other','online') NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `processor` varchar(32);--> statement-breakpoint
ALTER TABLE `payments` ADD `processor_payment_id` varchar(255);--> statement-breakpoint
ALTER TABLE `stores` ADD `payment_processor` varchar(32);--> statement-breakpoint
ALTER TABLE `store_payment_connections` ADD CONSTRAINT `store_payment_connections_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;