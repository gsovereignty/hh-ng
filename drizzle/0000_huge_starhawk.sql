CREATE TABLE `notes` (
	`id` text PRIMARY KEY NOT NULL,
	`topic_id` integer,
	`pubkey` text NOT NULL,
	`content` text NOT NULL,
	`created_at` integer NOT NULL,
	`root_event_id` text,
	`reply_to_event_id` text,
	`reply_depth` integer DEFAULT 0 NOT NULL,
	`raw_event` text NOT NULL,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `notes_topic_created_idx` ON `notes` (`topic_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `notes_root_idx` ON `notes` (`root_event_id`);--> statement-breakpoint
CREATE TABLE `profiles` (
	`pubkey` text PRIMARY KEY NOT NULL,
	`name` text,
	`display_name` text,
	`picture` text,
	`about` text,
	`nip05` text,
	`cached_at` integer
);
--> statement-breakpoint
CREATE TABLE `topics` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`last_activity_at` integer NOT NULL,
	`preview_text` text,
	`recent_author_ids` text,
	`is_new` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topics_name_unique` ON `topics` (`name`);--> statement-breakpoint
CREATE INDEX `topics_last_activity_idx` ON `topics` (`last_activity_at`);