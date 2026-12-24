-- A day's traffic is kept at midnight UTC of its calendar day. A server whose time
-- zone was not UTC kept it at its own midnight: the nearest midnight UTC is that
-- day's, for every zone up to twelve hours away.
UPDATE IGNORE `daily_stats` SET `date` = DATE(`date` + INTERVAL 12 HOUR) WHERE TIME(`date`) <> '00:00:00';
--> statement-breakpoint
UPDATE IGNORE `product_stats` SET `date` = DATE(`date` + INTERVAL 12 HOUR) WHERE TIME(`date`) <> '00:00:00';
--> statement-breakpoint
-- These days were the server's, not the store's. Marked as last counted before they
-- were over, those whose page views are still kept (90 days) are counted again, on
-- the store's calendar, by the next hourly run. Older ones keep their figures.
UPDATE `daily_stats` SET `updated_at` = `date` WHERE `date` > NOW() - INTERVAL 90 DAY;
