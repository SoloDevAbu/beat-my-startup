CREATE TABLE `plays` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`outcome` text NOT NULL,
	`accepted` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `prize_claims` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`play_id` text NOT NULL,
	`email` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `prize_claims_expires_at` ON `prize_claims` (`expires_at`);--> statement-breakpoint
CREATE TABLE `prizes` (
	`game_id` text PRIMARY KEY NOT NULL,
	`label` text NOT NULL,
	`code` text NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `winners` (
	`id` text PRIMARY KEY NOT NULL,
	`game_id` text NOT NULL,
	`email` text NOT NULL,
	`play_id` text NOT NULL,
	`prize_label` text NOT NULL,
	`prize_code` text NOT NULL,
	`verified_at` integer NOT NULL,
	`news_consent_at` integer,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `winners_playId_unique` ON `winners` (`play_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `winners_game_id_email` ON `winners` (`game_id`,`email`);