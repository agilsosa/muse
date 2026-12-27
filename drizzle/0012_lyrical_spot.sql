CREATE TABLE `youtube_cache` (
	`cache_key` text PRIMARY KEY NOT NULL,
	`payload` text NOT NULL,
	`updated_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `youtube_cache_expiresAt_idx` ON `youtube_cache` (`expires_at`);