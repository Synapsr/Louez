-- One statement: MySQL creates the table, its key and its foreign key together or
-- not at all, so a run stopped here leaves either nothing or the whole table.
CREATE TABLE `store_extra_features` (
	`store_id` varchar(21) NOT NULL,
	`feature` varchar(64) NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `store_extra_features_store_id_feature_pk` PRIMARY KEY(`store_id`,`feature`),
	CONSTRAINT `store_extra_features_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action
);
