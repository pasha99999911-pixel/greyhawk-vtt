CREATE TABLE "compendium_entries" (
	"slug" text PRIMARY KEY NOT NULL,
	"category" text NOT NULL,
	"name" text NOT NULL,
	"name_en" text DEFAULT '' NOT NULL,
	"group_name" text DEFAULT '' NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"source_group" text DEFAULT 'Greyhawk Rebooted' NOT NULL,
	"homebrew" boolean DEFAULT true NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"access" jsonb DEFAULT '{"mode":"hidden","accounts":[]}'::jsonb NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "compendium_entries_cat_name_idx" ON "compendium_entries" USING btree ("category","name");--> statement-breakpoint
CREATE INDEX "compendium_entries_cat_group_idx" ON "compendium_entries" USING btree ("category","group_name");