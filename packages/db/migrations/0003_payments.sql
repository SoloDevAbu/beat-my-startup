CREATE TABLE `payment_events` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`event` text NOT NULL,
	`received_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `payment_events_account_id` ON `payment_events` (`account_id`);--> statement-breakpoint
ALTER TABLE `games` ADD `sponsored_until` integer;