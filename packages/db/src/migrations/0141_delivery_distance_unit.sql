ALTER TABLE `reservations` MODIFY COLUMN `delivery_distance_km` decimal(9,3);--> statement-breakpoint
ALTER TABLE `reservations` MODIFY COLUMN `return_distance_km` decimal(9,3);--> statement-breakpoint
ALTER TABLE `reservations` ADD `delivery_distance_unit` enum('km','mi') DEFAULT 'km' NOT NULL;