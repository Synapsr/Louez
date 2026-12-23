CREATE TABLE `document_sequences` (
	`id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`series` enum('contract','inspection') NOT NULL,
	`year` int NOT NULL,
	`next_number` int NOT NULL DEFAULT 1,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`updated_at` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `document_sequences_id` PRIMARY KEY(`id`),
	CONSTRAINT `document_sequences_store_series_year_unique` UNIQUE(`store_id`,`series`,`year`)
);
--> statement-breakpoint
CREATE TABLE `signing_links` (
	`id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`reservation_id` varchar(21) NOT NULL,
	`document_type` enum('contract','departure_inspection','return_inspection') NOT NULL,
	`inspection_id` varchar(21),
	`secret_hash` varchar(64) NOT NULL,
	`locale` varchar(10) NOT NULL,
	`document_version` int NOT NULL,
	`content_hash` varchar(64) NOT NULL,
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
ALTER TABLE `inspections` ADD `report_number` varchar(50);--> statement-breakpoint
ALTER TABLE `reservations` ADD `signed_terms_hash` varchar(64);--> statement-breakpoint
ALTER TABLE `reservations` ADD `contract_number` varchar(50);--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_signed_version_unique` UNIQUE(`reservation_id`,`document_type`,`version`);--> statement-breakpoint
CREATE INDEX `signing_links_reservation_idx` ON `signing_links` (`reservation_id`,`document_type`);--> statement-breakpoint
CREATE INDEX `signing_links_store_idx` ON `signing_links` (`store_id`);--> statement-breakpoint
-- A contract stored after its signature is the PDF the store has served as signed: it becomes the first signed version, byte for byte. Its fingerprint is unknown, and so are the terms it covered.
INSERT INTO `documents` (`id`, `reservation_id`, `document_type`, `number`, `file_url`, `file_name`, `cgv_snapshot`, `version`, `signed_at`, `signer_name`, `signature_method`, `signature_ip`, `generated_at`)
SELECT LEFT(REPLACE(UUID(), '-', ''), 21), d.`reservation_id`, 'contract', d.`number`, d.`file_url`, d.`file_name`, d.`cgv_snapshot`, 1, r.`signed_at`, s.`signer_name`, r.`signature_method`, r.`signature_ip`, d.`generated_at`
FROM `documents` d
INNER JOIN `reservations` r ON r.`id` = d.`reservation_id`
LEFT JOIN `reservation_contract_signatures` s ON s.`reservation_id` = r.`id`
WHERE d.`document_type` = 'contract' AND d.`version` IS NULL AND r.`signed_at` IS NOT NULL AND d.`generated_at` >= r.`signed_at`;--> statement-breakpoint
UPDATE `reservations` r
INNER JOIN `documents` d ON d.`reservation_id` = r.`id` AND d.`document_type` = 'contract' AND d.`version` IS NULL
SET r.`contract_number` = d.`number`;--> statement-breakpoint
-- Each store's series go on from the numbers already given.
INSERT INTO `document_sequences` (`id`, `store_id`, `series`, `year`, `next_number`)
SELECT LEFT(REPLACE(UUID(), '-', ''), 21), given.`store_id`, 'contract', given.`number_year`, given.`last_number` + 1
FROM (
	SELECT `store_id`, CAST(SUBSTRING_INDEX(`contract_number`, '-', 1) AS UNSIGNED) AS `number_year`, MAX(CAST(SUBSTRING_INDEX(`contract_number`, '-', -1) AS UNSIGNED)) AS `last_number`
	FROM `reservations`
	WHERE `contract_number` REGEXP '^[0-9]{4}-[0-9]+$'
	GROUP BY `store_id`, `number_year`
) given;--> statement-breakpoint
INSERT INTO `document_sequences` (`id`, `store_id`, `series`, `year`, `next_number`)
SELECT LEFT(REPLACE(UUID(), '-', ''), 21), `store_id`, 'inspection', YEAR(`created_at`), COUNT(*) + 1
FROM `inspections`
GROUP BY `store_id`, YEAR(`created_at`);
