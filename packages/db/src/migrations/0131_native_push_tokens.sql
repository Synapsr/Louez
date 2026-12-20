-- The Louez app's phones, one row per user and phone, removed with the session
-- that registered it; Expo's tickets waiting for their receipt; the push
-- providers an outbox row already reached. Each table is one statement, its
-- keys and foreign keys with it: the migration runner skips an existing table.
CREATE TABLE `native_push_tokens` (
	`id` varchar(21) NOT NULL,
	`user_id` varchar(21) NOT NULL,
	`session_id` varchar(21) NOT NULL,
	`token` varbinary(255) NOT NULL,
	`installation_id` varbinary(64) NOT NULL,
	`platform` enum('ios','android') NOT NULL,
	`device_name` varchar(120),
	`app_version` varchar(32) NOT NULL,
	`locale` varchar(16),
	`failure_count` int NOT NULL DEFAULT 0,
	`last_success_at` timestamp,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	`registered_at` timestamp(3) NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `native_push_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `native_push_tokens_token_unique` UNIQUE(`token`),
	CONSTRAINT `native_push_tokens_user_installation_unique` UNIQUE(`user_id`,`installation_id`),
	INDEX `native_push_tokens_session_idx` (`session_id`),
	CONSTRAINT `native_push_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `native_push_tokens_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE TABLE `native_push_tickets` (
	`id` varchar(64) NOT NULL,
	`device_id` varchar(21) NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `native_push_tickets_id` PRIMARY KEY(`id`),
	INDEX `native_push_tickets_device_idx` (`device_id`),
	INDEX `native_push_tickets_age_idx` (`created_at`),
	CONSTRAINT `native_push_tickets_device_id_native_push_tokens_id_fk` FOREIGN KEY (`device_id`) REFERENCES `native_push_tokens`(`id`) ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE TABLE `push_deliveries` (
	`effect_id` varchar(21) NOT NULL,
	`provider` enum('browser','native') NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `push_deliveries_effect_id_provider_pk` PRIMARY KEY(`effect_id`,`provider`),
	CONSTRAINT `push_deliveries_effect_id_api_effects_id_fk` FOREIGN KEY (`effect_id`) REFERENCES `api_effects`(`id`) ON DELETE cascade ON UPDATE no action
);
