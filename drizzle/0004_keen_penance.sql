CREATE TABLE `recent_search` (
	`user_id` text NOT NULL,
	`term_key` text NOT NULL,
	`term` text NOT NULL,
	`searched_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `term_key`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `watch_history` (
	`user_id` text NOT NULL,
	`video_id` text NOT NULL,
	`title` text NOT NULL,
	`channel` text NOT NULL,
	`channel_id` text,
	`thumbnail` text,
	`duration` text,
	`position_seconds` real NOT NULL,
	`duration_seconds` real NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `video_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `watch_history_user_updated_idx` ON `watch_history` (`user_id`,`updated_at`);