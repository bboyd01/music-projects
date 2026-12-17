-- Remove the old read-only "test" account and everything that points at it.
-- Foreign keys are paused while migrations run, so ON DELETE rules don't fire here.
DELETE FROM `sessions` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `read_only` = 1);--> statement-breakpoint
DELETE FROM `project_view_prefs` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `read_only` = 1);--> statement-breakpoint
DELETE FROM `project_members` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `read_only` = 1);--> statement-breakpoint
DELETE FROM `comment_mentions` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `read_only` = 1);--> statement-breakpoint
DELETE FROM `api_tokens` WHERE `user_id` IN (SELECT `id` FROM `users` WHERE `read_only` = 1);--> statement-breakpoint
UPDATE `comments` SET `resolved_by` = NULL WHERE `resolved_by` IN (SELECT `id` FROM `users` WHERE `read_only` = 1);--> statement-breakpoint
UPDATE `backgrounds` SET `uploaded_by` = NULL WHERE `uploaded_by` IN (SELECT `id` FROM `users` WHERE `read_only` = 1);--> statement-breakpoint
-- Can't happen (it couldn't comment or own projects), but if it ever did, lock it rather than delete.
UPDATE `users` SET `password_hash` = '!disabled' WHERE `read_only` = 1;--> statement-breakpoint
DELETE FROM `users` WHERE `read_only` = 1 AND `id` NOT IN (SELECT `author_id` FROM `comments`) AND `id` NOT IN (SELECT `owner_id` FROM `projects`);--> statement-breakpoint
ALTER TABLE `users` ADD `is_demo` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `users` DROP COLUMN `read_only`;
