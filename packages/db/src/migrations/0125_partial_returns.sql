-- Partial returns: part of an ongoing reservation's line given back before the
-- whole reservation is. Additive only. The enum values come first: run again,
-- they change nothing. Each table is one statement, its keys and foreign keys
-- with it, so a run stopped here leaves each table either whole or absent.
ALTER TABLE `product_unit_events` MODIFY COLUMN `type` enum('created','deleted','downtime_declared','downtime_updated','downtime_closed','downtime_deleted','retired','reinstated','assigned','unassigned','updated','returned','return_cancelled') NOT NULL;--> statement-breakpoint
ALTER TABLE `reservation_activity` MODIFY COLUMN `activity_type` enum('created','confirmed','rejected','cancelled','picked_up','returned','note_updated','payment_added','payment_updated','payment_received','payment_initiated','payment_failed','payment_expired','deposit_authorized','deposit_captured','deposit_released','deposit_failed','access_link_sent','modified','inspection_departure_started','inspection_departure_completed','inspection_return_started','inspection_return_completed','inspection_damage_detected','inspection_signed','quote_accepted','quote_declined','contract_signed','archived','restored','partial_return','partial_return_cancelled') NOT NULL;--> statement-breakpoint
CREATE TABLE `reservation_item_returns` (
	`id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`reservation_id` varchar(21) NOT NULL,
	`reservation_item_id` varchar(21) NOT NULL,
	`action_key` varchar(64) NOT NULL,
	`quantity` int NOT NULL,
	`returned_at` timestamp NOT NULL,
	`returned_by_user_id` varchar(21),
	`cancelled_at` timestamp,
	`cancelled_by_user_id` varchar(21),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reservation_item_returns_id` PRIMARY KEY(`id`),
	CONSTRAINT `reservation_item_returns_action_unique` UNIQUE(`reservation_item_id`,`action_key`),
	INDEX `reservation_item_returns_reservation_idx` (`reservation_id`),
	INDEX `reservation_item_returns_store_idx` (`store_id`),
	CONSTRAINT `rir_reservation_item_fk` FOREIGN KEY (`reservation_item_id`) REFERENCES `reservation_items`(`id`) ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
CREATE TABLE `reservation_item_return_units` (
	`id` varchar(21) NOT NULL,
	`return_id` varchar(21) NOT NULL,
	`product_unit_id` varchar(21),
	`identifier_snapshot` varchar(255) NOT NULL,
	`downtime_id` varchar(21),
	CONSTRAINT `reservation_item_return_units_id` PRIMARY KEY(`id`),
	CONSTRAINT `reservation_item_return_units_unique` UNIQUE(`return_id`,`product_unit_id`),
	INDEX `reservation_item_return_units_unit_idx` (`product_unit_id`),
	CONSTRAINT `riru_return_fk` FOREIGN KEY (`return_id`) REFERENCES `reservation_item_returns`(`id`) ON DELETE cascade ON UPDATE no action,
	CONSTRAINT `riru_product_unit_fk` FOREIGN KEY (`product_unit_id`) REFERENCES `product_units`(`id`) ON DELETE set null ON UPDATE no action,
	CONSTRAINT `riru_downtime_fk` FOREIGN KEY (`downtime_id`) REFERENCES `product_unit_downtimes`(`id`) ON DELETE set null ON UPDATE no action
);
