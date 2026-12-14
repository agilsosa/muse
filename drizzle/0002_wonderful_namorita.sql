CREATE TABLE `liked_video` (
	`user_id` text NOT NULL,
	`video_id` text NOT NULL,
	`title` text NOT NULL,
	`channel` text NOT NULL,
	`thumbnail` text,
	`duration` text,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `video_id`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
