-- Late fees: the rule each reservation keeps from its creation (null: a late
-- return costs nothing), the money received for them, and their payment link
-- and history, what a captured deposit keeps, and what a capture under way
-- takes for them. Additive only. The enum values come first: run again, they
-- change nothing.
ALTER TABLE `payment_requests` MODIFY COLUMN `type` enum('rental','custom','late_fee') NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` MODIFY COLUMN `payment_type` enum('rental','deposit','deposit_hold','deposit_capture','deposit_return','damage','adjustment','late_fee') NOT NULL;--> statement-breakpoint
ALTER TABLE `reservation_activity` MODIFY COLUMN `activity_type` enum('created','confirmed','rejected','cancelled','picked_up','returned','note_updated','payment_added','payment_updated','payment_received','payment_initiated','payment_failed','payment_expired','deposit_authorized','deposit_captured','deposit_released','deposit_failed','access_link_sent','modified','inspection_departure_started','inspection_departure_completed','inspection_return_started','inspection_return_completed','inspection_damage_detected','inspection_signed','quote_accepted','quote_declined','contract_signed','archived','restored','partial_return','partial_return_cancelled','prepared','preparation_cleared','inspection_reopened','late_fee_applied','late_fee_adjusted','late_fee_waived') NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `retained_from_payment_id` varchar(21);--> statement-breakpoint
ALTER TABLE `payments` ADD `kept_amount` decimal(10,2);--> statement-breakpoint
ALTER TABLE `payments` ADD `late_fee_reserved` decimal(10,2);--> statement-breakpoint
ALTER TABLE `payments` ADD `late_fee_reserved_until` timestamp;--> statement-breakpoint
ALTER TABLE `payments` ADD `late_fee_capture_total` decimal(10,2);--> statement-breakpoint
ALTER TABLE `payments` ADD `late_fee_capture_attempt` varchar(21);--> statement-breakpoint
ALTER TABLE `reservations` ADD `late_fee_rule` json;
