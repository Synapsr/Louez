CREATE TABLE `signing_links` (
	`id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`reservation_id` varchar(21) NOT NULL,
	`document_type` enum('contract','departure_inspection','return_inspection') NOT NULL,
	`inspection_id` varchar(21),
	`secret_hash` varchar(64) NOT NULL,
	`locale` varchar(10) NOT NULL,
	`document_version` int NOT NULL,
	`created_by_user_id` varchar(21),
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`expires_at` timestamp NOT NULL,
	`revoked_at` timestamp,
	`used_at` timestamp,
	`document_id` varchar(21),
	CONSTRAINT `signing_links_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `documents` MODIFY COLUMN `document_type` enum('contract','invoice','departure_inspection','return_inspection') NOT NULL;--> statement-breakpoint
ALTER TABLE `documents` ADD `version` int;--> statement-breakpoint
ALTER TABLE `documents` ADD `inspection_id` varchar(21);--> statement-breakpoint
ALTER TABLE `documents` ADD `content_hash` varchar(64);--> statement-breakpoint
ALTER TABLE `documents` ADD `locale` varchar(10);--> statement-breakpoint
ALTER TABLE `documents` ADD `signed_at` timestamp;--> statement-breakpoint
ALTER TABLE `documents` ADD `signer_name` varchar(255);--> statement-breakpoint
ALTER TABLE `documents` ADD `signature_method` varchar(20);--> statement-breakpoint
ALTER TABLE `documents` ADD `signature_ip` varchar(50);--> statement-breakpoint
ALTER TABLE `documents` ADD `signing_link_id` varchar(21);--> statement-breakpoint
ALTER TABLE `documents` ADD `initiated_by_user_id` varchar(21);--> statement-breakpoint
ALTER TABLE `reservations` ADD `signed_terms_hash` varchar(64);--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_signed_version_unique` UNIQUE(`reservation_id`,`document_type`,`version`);--> statement-breakpoint
CREATE INDEX `signing_links_reservation_idx` ON `signing_links` (`reservation_id`,`document_type`);--> statement-breakpoint
CREATE INDEX `signing_links_store_idx` ON `signing_links` (`store_id`);