DROP INDEX `games_owner_id`;--> statement-breakpoint
CREATE INDEX `games_owner` ON `games` (`owner_id`,`status`);--> statement-breakpoint
CREATE INDEX `games_status` ON `games` (`status`,`official`);