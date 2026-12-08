-- migration-runner: replay-data-if-table-exists
-- Its backfills can run again: each writes only what nothing has written yet.
-- One statement: MySQL creates the table, its keys and its foreign key together or
-- not at all, so a run stopped here leaves either nothing or the whole table.
CREATE TABLE `store_stripe_accounts` (
	`id` varchar(21) NOT NULL,
	`store_id` varchar(21) NOT NULL,
	`stripe_account_id` varchar(255) NOT NULL,
	`status` enum('active','onboarding','legacy_refund_only','canceled') NOT NULL,
	`created_at` timestamp NOT NULL DEFAULT (now()),
	`activated_at` timestamp,
	`deauthorized_at` timestamp,
	`updated_at` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `store_stripe_accounts_id` PRIMARY KEY(`id`),
	CONSTRAINT `store_stripe_accounts_store_account_unique` UNIQUE(`store_id`,`stripe_account_id`),
	INDEX `store_stripe_accounts_store_status_idx` (`store_id`,`status`),
	INDEX `store_stripe_accounts_stripe_account_idx` (`stripe_account_id`),
	CONSTRAINT `store_stripe_accounts_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
-- A payment its refund operations tie to one account was taken on that account: it
-- names it, whatever the store's account of today.
UPDATE `payments` p
JOIN (
  SELECT e.`payment_id`, MIN(e.`stripe_account_id`) AS `stripe_account_id`
  FROM (
    SELECT `payment_id`, `stripe_account_id` FROM `payment_refund_operations`
    UNION ALL
    SELECT `refund_payment_id`, `stripe_account_id` FROM `payment_refund_operations`
    WHERE `refund_payment_id` IS NOT NULL
  ) e
  GROUP BY e.`payment_id`
  HAVING COUNT(DISTINCT e.`stripe_account_id`) = 1
) proven ON proven.`payment_id` = p.`id`
SET p.`stripe_account_id` = proven.`stripe_account_id`
WHERE p.`stripe_account_id` IS NULL;--> statement-breakpoint
-- The other Stripe payments recorded before payments kept their account were taken
-- on the store's account of today: they keep it, so a later change of account leaves
-- them on the account that holds their money. A payment whose refund operations name
-- several accounts stays without one, as do payments recorded by hand.
UPDATE `payments` p
JOIN `reservations` r ON r.`id` = p.`reservation_id`
JOIN `stores` s ON s.`id` = r.`store_id`
LEFT JOIN (
  SELECT `payment_id` FROM `payment_refund_operations`
  UNION
  SELECT `refund_payment_id` FROM `payment_refund_operations` WHERE `refund_payment_id` IS NOT NULL
) refunded ON refunded.`payment_id` = p.`id`
SET p.`stripe_account_id` = s.`stripe_account_id`
WHERE p.`stripe_account_id` IS NULL
  AND s.`stripe_account_id` IS NOT NULL
  AND refunded.`payment_id` IS NULL
  AND (
    p.`payment_method` = 'stripe'
    OR p.`stripe_payment_intent_id` IS NOT NULL
    OR p.`stripe_checkout_session_id` IS NOT NULL
    OR p.`stripe_charge_id` IS NOT NULL
    OR p.`stripe_refund_id` IS NOT NULL
  );--> statement-breakpoint
-- Each store's connected account of today is its active one, since it could first
-- take payments when that is known. Stores sharing an account each get their row.
INSERT INTO `store_stripe_accounts`
  (`id`, `store_id`, `stripe_account_id`, `status`, `created_at`, `activated_at`, `updated_at`)
SELECT
  LEFT(SHA2(CONCAT(s.`id`, ':', s.`stripe_account_id`), 256), 21),
  s.`id`,
  s.`stripe_account_id`,
  'active',
  NOW(),
  COALESCE(s.`stripe_connect_completed_at`, s.`updated_at`, NOW()),
  NOW()
FROM `stores` s
WHERE s.`stripe_account_id` IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM `store_stripe_accounts` a
    WHERE a.`store_id` = s.`id` AND a.`stripe_account_id` = s.`stripe_account_id`
  );--> statement-breakpoint
-- Any other account a store's payments name is one the store left: it stays the
-- store's, for their refunds, holds and disputes, and is never charged again.
INSERT INTO `store_stripe_accounts`
  (`id`, `store_id`, `stripe_account_id`, `status`, `created_at`, `updated_at`)
SELECT
  LEFT(SHA2(CONCAT(named.`store_id`, ':', named.`stripe_account_id`), 256), 21),
  named.`store_id`,
  named.`stripe_account_id`,
  'legacy_refund_only',
  NOW(),
  NOW()
FROM (
  SELECT DISTINCT r.`store_id`, p.`stripe_account_id`
  FROM `payments` p
  JOIN `reservations` r ON r.`id` = p.`reservation_id`
  JOIN `stores` s ON s.`id` = r.`store_id`
  WHERE p.`stripe_account_id` IS NOT NULL
) named
WHERE NOT EXISTS (
  SELECT 1 FROM `store_stripe_accounts` a
  WHERE a.`store_id` = named.`store_id` AND a.`stripe_account_id` = named.`stripe_account_id`
);
