CREATE TABLE `changes` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`snapshot_id` text NOT NULL,
	`previous_snapshot_id` text,
	`change_type` text NOT NULL,
	`severity` text NOT NULL,
	`confidence` integer,
	`detected_at` integer NOT NULL,
	`summary` text,
	`changed_fields` text,
	`evidence_url` text,
	`dedupe_key` text NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`snapshot_id`) REFERENCES `snapshots`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`previous_snapshot_id`) REFERENCES `snapshots`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "changes_change_type_check" CHECK("changes"."change_type" IN ('CREATED', 'UPDATED', 'REMOVED', 'RESTORED', 'PRICE_CHANGED', 'LIMIT_CHANGED', 'AVAILABILITY_CHANGED', 'PROMOTION_STARTED', 'PROMOTION_EXTENDED', 'PROMOTION_ENDED', 'VERSION_RELEASED', 'FEATURE_ADDED', 'FEATURE_REMOVED', 'SECURITY_ADVISORY')),
	CONSTRAINT "changes_severity_check" CHECK("changes"."severity" IN ('critical', 'high', 'medium', 'low', 'info'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `changes_dedupe_key_unique` ON `changes` (`dedupe_key`);--> statement-breakpoint
CREATE INDEX `changes_detected_idx` ON `changes` (`detected_at`);--> statement-breakpoint
CREATE INDEX `changes_entity_idx` ON `changes` (`entity_id`);--> statement-breakpoint
CREATE TABLE `entities` (
	`id` text PRIMARY KEY NOT NULL,
	`platform_id` text NOT NULL,
	`source_id` text NOT NULL,
	`entity_type` text NOT NULL,
	`external_key` text NOT NULL,
	`canonical_url` text,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`state` text,
	FOREIGN KEY (`platform_id`) REFERENCES `platforms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_id`) REFERENCES `sources`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `entities_unique_idx` ON `entities` (`platform_id`,`entity_type`,`external_key`);--> statement-breakpoint
CREATE INDEX `entities_source_idx` ON `entities` (`source_id`);--> statement-breakpoint
CREATE TABLE `models` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`name` text NOT NULL,
	`provider` text NOT NULL,
	`input_price` text,
	`output_price` text,
	`currency` text,
	`context_window` integer,
	`capabilities` text,
	`free_state` text,
	`availability` text,
	`first_seen_at` integer NOT NULL,
	`last_updated_at` integer NOT NULL,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `models_entity_id_unique` ON `models` (`entity_id`);--> statement-breakpoint
CREATE INDEX `models_provider_idx` ON `models` (`provider`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text NOT NULL,
	`period_start` integer NOT NULL,
	`period_end` integer NOT NULL,
	`status` text NOT NULL,
	`sent_at` integer,
	`item_count` integer DEFAULT 0 NOT NULL,
	`provider_message_id` text,
	`error_code` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `notifications_channel_period_idx` ON `notifications` (`channel`,`period_start`);--> statement-breakpoint
CREATE TABLE `platforms` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`homepage_url` text
);
--> statement-breakpoint
CREATE TABLE `promotions` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`status` text NOT NULL,
	`starts_at` integer,
	`ends_at` integer,
	`conditions` text,
	`source_url` text,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "promotions_status_check" CHECK("promotions"."status" IN ('upcoming', 'active', 'extended', 'expired', 'cancelled', 'unknown'))
);
--> statement-breakpoint
CREATE INDEX `promotions_entity_idx` ON `promotions` (`entity_id`);--> statement-breakpoint
CREATE TABLE `releases` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`version` text NOT NULL,
	`channel` text NOT NULL,
	`published_at` integer,
	`notes_url` text,
	`highlights` text,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "releases_channel_check" CHECK("releases"."channel" IN ('desktop', 'cli', 'tui', 'sdk', 'api'))
);
--> statement-breakpoint
CREATE INDEX `releases_entity_idx` ON `releases` (`entity_id`);--> statement-breakpoint
CREATE TABLE `runs` (
	`id` text PRIMARY KEY NOT NULL,
	`job` text NOT NULL,
	`slot_key` text NOT NULL,
	`started_at` integer NOT NULL,
	`finished_at` integer,
	`status` text NOT NULL,
	`items_fetched` integer DEFAULT 0 NOT NULL,
	`changes_detected` integer DEFAULT 0 NOT NULL,
	`error_code` text,
	`error_message` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `runs_job_slot_idx` ON `runs` (`job`,`slot_key`);--> statement-breakpoint
CREATE TABLE `snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_id` text NOT NULL,
	`captured_at` integer NOT NULL,
	`content_hash` text NOT NULL,
	`payload` text NOT NULL,
	`source_url` text,
	`http_status` integer,
	FOREIGN KEY (`entity_id`) REFERENCES `entities`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `snapshots_entity_captured_idx` ON `snapshots` (`entity_id`,`captured_at`);--> statement-breakpoint
CREATE TABLE `sources` (
	`id` text PRIMARY KEY NOT NULL,
	`platform_id` text NOT NULL,
	`kind` text NOT NULL,
	`url` text NOT NULL,
	`interval_minutes` integer DEFAULT 30 NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`etag` text,
	`last_modified` text,
	`last_success_at` integer,
	`last_status` text,
	`config` text,
	FOREIGN KEY (`platform_id`) REFERENCES `platforms`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sources_kind_check" CHECK("sources"."kind" IN ('github_release', 'rss', 'html', 'model_catalog', 'pricing'))
);
--> statement-breakpoint
CREATE INDEX `sources_platform_idx` ON `sources` (`platform_id`);