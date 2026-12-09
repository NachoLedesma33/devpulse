CREATE TABLE `rules` (
	`id` text PRIMARY KEY NOT NULL,
	`condition` text NOT NULL,
	`severity` text NOT NULL,
	`explanation` text NOT NULL,
	`test_case` text NOT NULL,
	`version` text DEFAULT '1.0.0' NOT NULL,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE `entities` ADD `matched_rule` text REFERENCES rules(id);