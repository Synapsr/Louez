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
	CONSTRAINT `store_stripe_accounts_store_account_unique` UNIQUE(`store_id`,`stripe_account_id`)
);
--> statement-breakpoint
ALTER TABLE `store_stripe_accounts` ADD CONSTRAINT `store_stripe_accounts_store_id_stores_id_fk` FOREIGN KEY (`store_id`) REFERENCES `stores`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `store_stripe_accounts_store_status_idx` ON `store_stripe_accounts` (`store_id`,`status`);--> statement-breakpoint
CREATE INDEX `store_stripe_accounts_stripe_account_idx` ON `store_stripe_accounts` (`stripe_account_id`);--> statement-breakpoint
-- Stripe payments recorded before payments kept their account were taken on the
-- store's account of today: they keep it, so a later change of account leaves them
-- on the account that holds their money. Payments recorded by hand stay without one.
UPDATE `payments` p
JOIN `reservations` r ON r.`id` = p.`reservation_id`
JOIN `stores` s ON s.`id` = r.`store_id`
SET p.`stripe_account_id` = s.`stripe_account_id`
WHERE p.`stripe_account_id` IS NULL
  AND s.`stripe_account_id` IS NOT NULL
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
  );
