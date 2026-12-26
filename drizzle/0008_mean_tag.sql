CREATE TABLE `subscription` (
	`user_id` text NOT NULL,
	`channel_id` text NOT NULL,
	`name` text NOT NULL,
	`handle` text,
	`thumbnail` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `channel_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `subscription_user_created_idx` ON `subscription` (`user_id`,`created_at`);