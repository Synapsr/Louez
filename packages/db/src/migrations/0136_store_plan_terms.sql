CREATE TABLE `store_plan_terms` (
	`store_id` varchar(21) NOT NULL,
	`version` int unsigned NOT NULL,
	`terms` json,
	`state` enum('available','checkout','active','accepted','ended','blocked') NOT NULL,
	`started_at` datetime(3),
	`ends_at` datetime(3),
	`checkout_until` datetime(3),
	`checkout_id` varchar(255),
	CONSTRAINT `store_plan_terms_store_id` PRIMARY KEY(`store_id`),
	CONSTRAINT `store_plan_terms_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action,
	INDEX `store_plan_terms_expiry` (`state`, `ends_at`),
	INDEX `store_plan_terms_checkout` (`state`, `checkout_until`)
);
