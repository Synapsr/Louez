-- Expo's tickets waiting for their receipt. One statement, its keys and foreign
-- key with it, and one table per migration: the runner skips a migration once
-- any of its tables exists.
CREATE TABLE `native_push_tickets` (
	`id` varchar(64) NOT NULL,
	`device_id` varchar(21) NOT NULL,
	`created_at` timestamp(3) NOT NULL DEFAULT (now()),
	CONSTRAINT `native_push_tickets_id` PRIMARY KEY(`id`),
	INDEX `native_push_tickets_device_idx` (`device_id`),
	INDEX `native_push_tickets_age_idx` (`created_at`),
	CONSTRAINT `native_push_tickets_device_id_native_push_tokens_id_fk` FOREIGN KEY (`device_id`) REFERENCES `native_push_tokens`(`id`) ON DELETE cascade ON UPDATE no action
);
