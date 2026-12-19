-- The migration runner skips an existing table. Create its keys and constraints with it.
CREATE TABLE `native_push_tokens` (
	`id` varchar(21) NOT NULL,
	`user_id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`token` varbinary(255) NOT NULL,
	`installation_id` varbinary(64) NOT NULL,
	`platform` enum('ios','android') NOT NULL,
	`device_name` varchar(120),
	`app_version` varchar(32) NOT NULL,
	`locale` varchar(16),
	`failure_count` int NOT NULL DEFAULT 0,
	`last_success_at` timestamp,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `native_push_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `native_push_tokens_token_store_unique` UNIQUE(`token`,`store_id`),
	INDEX `native_push_tokens_installation_idx` (`installation_id`),
	INDEX `native_push_tokens_user_idx` (`user_id`),
	INDEX `native_push_tokens_store_user_idx` (`store_id`,`user_id`),
	CONSTRAINT `native_push_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `native_push_tokens_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `native_push_tokens_membership_fk` FOREIGN KEY (`store_id`,`user_id`) REFERENCES `store_members`(`store_id`,`user_id`) ON DELETE cascade ON UPDATE no action
);
