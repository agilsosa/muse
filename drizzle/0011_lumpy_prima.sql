ALTER TABLE `user` ADD `avatar_data` text;--> statement-breakpoint
ALTER TABLE `user` ADD `avatar_version` integer DEFAULT 0;--> statement-breakpoint
ALTER TABLE `user` ADD `avatar_hash` text;