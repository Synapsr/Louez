-- What the late returns of a reservation cost its customer, apart from its
-- total. One statement, its keys, indexes and foreign key with it: the
-- migration runner skips a migration whose table exists.
CREATE TABLE `reservation_late_fees` (
	`id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`reservation_id` varchar(21) NOT NULL,
	`return_id` varchar(21),
	`reservation_item_id` varchar(21),
	`quantity` int,
	`tax_rate` decimal(5,2),
	`due_at` timestamp NOT NULL,
	`returned_at` timestamp NOT NULL,
	`computed_amount` decimal(10,2) NOT NULL,
	`amount` decimal(10,2) NOT NULL,
	`suggested` boolean NOT NULL DEFAULT false,
	`waived_at` timestamp,
	`waive_reason` varchar(255),
	`cancelled_at` timestamp,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reservation_late_fees_id` PRIMARY KEY(`id`),
	INDEX `reservation_late_fees_store_idx` (`store_id`),
	INDEX `reservation_late_fees_return_idx` (`return_id`),
	CONSTRAINT `rlf_reservation_fk` FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON DELETE cascade ON UPDATE no action
);
