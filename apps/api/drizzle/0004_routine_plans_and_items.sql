CREATE TABLE "routine_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"dish_id" uuid NOT NULL,
	"prep_date" date NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routine_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"period" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "routine_items" ADD CONSTRAINT "routine_items_plan_id_routine_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."routine_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "routine_items_plan_dish_uidx" ON "routine_items" USING btree ("plan_id","dish_id");--> statement-breakpoint
CREATE INDEX "routine_items_user_id_idx" ON "routine_items" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "routine_items_plan_prep_date_idx" ON "routine_items" USING btree ("plan_id","prep_date","id");--> statement-breakpoint
CREATE INDEX "routine_plans_user_dates_idx" ON "routine_plans" USING btree ("user_id","start_date","end_date");