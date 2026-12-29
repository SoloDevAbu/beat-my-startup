CREATE TABLE `game_days` (
	`game_id` text NOT NULL,
	`day` text NOT NULL,
	`plays` integer NOT NULL,
	`wins` integer NOT NULL,
	`shares` integer NOT NULL,
	PRIMARY KEY(`game_id`, `day`),
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `plays` (
	`id` text PRIMARY KEY NOT NULL,
	`share_id` text NOT NULL,
	`game_id` text NOT NULL,
	`revision` integer NOT NULL,
	`outcome` text NOT NULL,
	`score` integer NOT NULL,
	`duration_ms` integer NOT NULL,
	`accepted` integer NOT NULL,
	`player_name` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `games`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `plays_shareId_unique` ON `plays` (`share_id`);--> statement-breakpoint
CREATE INDEX `plays_game_score` ON `plays` (`game_id`,`accepted`,`score`);