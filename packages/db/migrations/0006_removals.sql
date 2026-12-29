CREATE TABLE `removal_requests` (
	`id` text PRIMARY KEY NOT NULL,
	`url` text NOT NULL,
	`email` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL
);
