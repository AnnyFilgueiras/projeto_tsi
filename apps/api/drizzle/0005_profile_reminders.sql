UPDATE "profile_users" SET "reminder_types" = '["preparation"]'::jsonb WHERE "reminder_active" = false AND "reminder_types" = '[]'::jsonb;--> statement-breakpoint
ALTER TABLE "profile_users" ALTER COLUMN "reminder_types" SET DEFAULT '["preparation"]'::jsonb;--> statement-breakpoint
ALTER TABLE "profile_users" ALTER COLUMN "reminder_frequency" SET DATA TYPE jsonb USING '["on_day"]'::jsonb;--> statement-breakpoint
ALTER TABLE "profile_users" ALTER COLUMN "reminder_frequency" SET DEFAULT '["on_day"]'::jsonb;--> statement-breakpoint
ALTER TABLE "profile_users" ALTER COLUMN "reminder_frequency" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "profile_users" ADD COLUMN "reminder_time" text DEFAULT '09:00' NOT NULL;
