CREATE TABLE `store_credit_grants` (
	`store_id` varchar(21) NOT NULL,
	`version` int unsigned NOT NULL,
	`id` char(36) NOT NULL,
	`sms` int unsigned NOT NULL,
	`ai` int unsigned NOT NULL,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `store_credit_grants_store_id_version_pk` PRIMARY KEY(`store_id`,`version`),
	CONSTRAINT `store_credit_grants_id` UNIQUE(`id`),
	CONSTRAINT `store_credit_grants_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action
);
