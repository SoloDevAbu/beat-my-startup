DROP INDEX `plays_game_score`;--> statement-breakpoint
CREATE INDEX `plays_leaderboard` ON `plays` (`game_id`,"score" DESC,`created_at`) WHERE "plays"."player_name" IS NOT NULL;