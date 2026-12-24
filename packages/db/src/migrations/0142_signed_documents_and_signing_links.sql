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
ALTER TABLE `reservation_activity` MODIFY COLUMN `activity_type` enum('created','confirmed','rejected','cancelled','picked_up','returned','note_updated','payment_added','payment_updated','payment_received','payment_initiated','payment_failed','payment_expired','deposit_authorized','deposit_captured','deposit_released','deposit_failed','access_link_sent','modified','inspection_departure_started','inspection_departure_completed','inspection_return_started','inspection_return_completed','inspection_damage_detected','inspection_signed','quote_accepted','quote_declined','contract_signed','archived','restored','partial_return','partial_return_cancelled','prepared','preparation_cleared','inspection_reopened') NOT NULL;--> statement-breakpoint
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
ALTER TABLE `inspections` ADD `legacy_signature` json;--> statement-breakpoint
ALTER TABLE `reservations` ADD `signed_terms_hash` varchar(64);--> statement-breakpoint
ALTER TABLE `reservations` ADD `legacy_signed_terms` json;--> statement-breakpoint
ALTER TABLE `reservations` ADD `contract_number` varchar(50);--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_signed_version_unique` UNIQUE(`reservation_id`,`document_type`,`version`);--> statement-breakpoint
CREATE INDEX `signing_links_reservation_idx` ON `signing_links` (`reservation_id`,`document_type`);--> statement-breakpoint
CREATE INDEX `signing_links_store_idx` ON `signing_links` (`store_id`);--> statement-breakpoint
-- A reservation's stored contract is its oldest working copy: the one every later download read and wrote again. Stored after the signature, it is the PDF the store has served as signed, and becomes the first signed version, byte for byte; its fingerprint is unknown. Another copy also stored after the signature, by downloads at the same moment, makes it uncertain which one the customer was served: none becomes a version, and the signature stands without its PDF.
INSERT INTO `documents` (`id`, `reservation_id`, `document_type`, `number`, `file_url`, `file_name`, `cgv_snapshot`, `version`, `signed_at`, `signer_name`, `signature_method`, `signature_ip`, `generated_at`)
SELECT LEFT(REPLACE(UUID(), '-', ''), 21), d.`reservation_id`, 'contract', d.`number`, d.`file_url`, d.`file_name`, d.`cgv_snapshot`, 1, r.`signed_at`, s.`signer_name`, r.`signature_method`, r.`signature_ip`, d.`generated_at`
FROM (
	SELECT w.`id`,
		ROW_NUMBER() OVER (PARTITION BY w.`reservation_id` ORDER BY w.`id`) AS `place`,
		SUM(w.`generated_at` >= wr.`signed_at`) OVER (PARTITION BY w.`reservation_id`) AS `signed_copies`
	FROM `documents` w
	INNER JOIN `reservations` wr ON wr.`id` = w.`reservation_id`
	WHERE w.`document_type` = 'contract' AND w.`version` IS NULL AND wr.`signed_at` IS NOT NULL
) copies
INNER JOIN `documents` d ON d.`id` = copies.`id`
INNER JOIN `reservations` r ON r.`id` = d.`reservation_id`
LEFT JOIN `reservation_contract_signatures` s ON s.`reservation_id` = r.`id`
WHERE copies.`place` = 1 AND copies.`signed_copies` = 1 AND d.`generated_at` >= r.`signed_at`;--> statement-breakpoint
-- The contract's number is its stored copy's.
UPDATE `reservations` r
INNER JOIN (
	SELECT `reservation_id`, `number`, ROW_NUMBER() OVER (PARTITION BY `reservation_id` ORDER BY `id`) AS `place`
	FROM `documents`
	WHERE `document_type` = 'contract' AND `version` IS NULL
) copies ON copies.`reservation_id` = r.`id` AND copies.`place` = 1
SET r.`contract_number` = copies.`number`;--> statement-breakpoint
-- What each signature stood on, its fingerprint unknown: a change of these terms from now on makes it outdated.
UPDATE `reservations` r
LEFT JOIN `customers` c ON c.`id` = r.`customer_id`
SET r.`legacy_signed_terms` = JSON_OBJECT(
	'start', DATE_FORMAT(r.`start_date`, '%Y-%m-%d %H:%i:%s'),
	'end', DATE_FORMAT(r.`end_date`, '%Y-%m-%d %H:%i:%s'),
	'currency', r.`currency`,
	'amounts', JSON_OBJECT(
		'subtotal', CAST(r.`subtotal_amount` AS CHAR),
		'deposit', CAST(r.`deposit_amount` AS CHAR),
		'total', CAST(r.`total_amount` AS CHAR),
		'deliveryFee', CAST(r.`delivery_fee` AS CHAR),
		'discount', CAST(r.`discount_amount` AS CHAR),
		'subtotalExclTax', CAST(r.`subtotal_excl_tax` AS CHAR),
		'tax', CAST(r.`tax_amount` AS CHAR),
		'taxRate', CAST(r.`tax_rate` AS CHAR),
		'insurance', CAST(r.`tulip_insurance_amount` AS CHAR)
	),
	'outbound', JSON_OBJECT('method', r.`outbound_method`, 'address', r.`delivery_address`, 'city', r.`delivery_city`, 'postalCode', r.`delivery_postal_code`),
	'return', JSON_OBJECT('method', r.`return_method`, 'address', r.`return_address`, 'city', r.`return_city`, 'postalCode', r.`return_postal_code`),
	'items', COALESCE(
		(SELECT JSON_ARRAYAGG(JSON_OBJECT('id', i.`id`, 'quantity', i.`quantity`, 'unitPrice', CAST(i.`unit_price` AS CHAR), 'totalPrice', CAST(i.`total_price` AS CHAR)))
		FROM `reservation_items` i WHERE i.`reservation_id` = r.`id`),
		JSON_ARRAY()
	),
	'customer', JSON_OBJECT('firstName', c.`first_name`, 'lastName', c.`last_name`, 'address', c.`address`, 'city', c.`city`, 'postalCode', c.`postal_code`)
)
WHERE r.`signed_at` IS NOT NULL;--> statement-breakpoint
-- Each store's series go on after the last number printed on any of its stored contracts.
INSERT INTO `document_sequences` (`id`, `store_id`, `series`, `year`, `next_number`)
SELECT LEFT(REPLACE(UUID(), '-', ''), 21), given.`store_id`, 'contract', given.`number_year`, given.`last_number` + 1
FROM (
	SELECT r.`store_id`, CAST(SUBSTRING_INDEX(d.`number`, '-', 1) AS UNSIGNED) AS `number_year`, MAX(CAST(SUBSTRING_INDEX(d.`number`, '-', -1) AS UNSIGNED)) AS `last_number`
	FROM `documents` d
	INNER JOIN `reservations` r ON r.`id` = d.`reservation_id`
	WHERE d.`document_type` = 'contract' AND d.`number` REGEXP '^[0-9]{4}-[0-9]+$'
	GROUP BY r.`store_id`, `number_year`
) given;--> statement-breakpoint
INSERT INTO `document_sequences` (`id`, `store_id`, `series`, `year`, `next_number`)
SELECT LEFT(REPLACE(UUID(), '-', ''), 21), `store_id`, 'inspection', YEAR(`created_at`), COUNT(*) + 1
FROM `inspections`
GROUP BY `store_id`, YEAR(`created_at`);