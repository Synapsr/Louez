-- The Louez app's phones, one row per user and phone, removed with the session
-- that registered it. One statement, its keys and foreign keys with it, and one
-- table per migration: the runner skips a migration once any of its tables exists.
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
