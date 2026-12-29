CREATE TABLE `site_bosses` (
	`site_key` text PRIMARY KEY NOT NULL,
	`prompt_version` integer NOT NULL,
	`config` text NOT NULL,
	`created_at` integer NOT NULL
);
