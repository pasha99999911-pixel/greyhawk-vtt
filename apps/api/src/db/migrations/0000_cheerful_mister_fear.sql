CREATE TABLE "accounts" (
	"id" text PRIMARY KEY NOT NULL,
	"username" text NOT NULL,
	"username_lower" text NOT NULL,
	"display_name" text NOT NULL,
	"character_name" text DEFAULT '' NOT NULL,
	"avatar_color" text DEFAULT '#38bdf8' NOT NULL,
	"avatar_url" text,
	"role" text DEFAULT 'player' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"password_algo" text DEFAULT 'scrypt' NOT NULL,
	"password_hash" text NOT NULL,
	"password_salt" text NOT NULL,
	"permissions" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "character_sheets" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"is_active_for_account" boolean DEFAULT false NOT NULL,
	"dm_notes" text DEFAULT '' NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"lss" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "combat_encounters" (
	"id" text PRIMARY KEY DEFAULT 'active' NOT NULL,
	"round" integer DEFAULT 1 NOT NULL,
	"active_turn_idx" integer DEFAULT 0 NOT NULL,
	"combatants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"dice_log" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compendium_feats" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_en" text DEFAULT '' NOT NULL,
	"has_req" boolean DEFAULT false NOT NULL,
	"homebrew" boolean DEFAULT false NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL,
	"is_overridden" boolean DEFAULT false NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"access" jsonb DEFAULT '{"mode":"all","accounts":[]}'::jsonb NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compendium_monsters" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_en" text DEFAULT '' NOT NULL,
	"cr" text DEFAULT '0' NOT NULL,
	"type" text DEFAULT 'humanoid' NOT NULL,
	"folder" text DEFAULT '' NOT NULL,
	"is_horde" boolean DEFAULT false NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "compendium_spells" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"name_en" text DEFAULT '' NOT NULL,
	"level" integer DEFAULT 0 NOT NULL,
	"school" text DEFAULT '' NOT NULL,
	"source_group" text DEFAULT '' NOT NULL,
	"homebrew" boolean DEFAULT false NOT NULL,
	"is_custom" boolean DEFAULT false NOT NULL,
	"is_overridden" boolean DEFAULT false NOT NULL,
	"is_deleted" boolean DEFAULT false NOT NULL,
	"access" jsonb DEFAULT '{"mode":"all","accounts":[]}'::jsonb NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "dm_notes_store" (
	"id" text PRIMARY KEY NOT NULL,
	"category" text DEFAULT 'note' NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"title" text NOT NULL,
	"player_name" text DEFAULT '' NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"dm_result" text DEFAULT '' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lore_entries" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"folder_id" text,
	"name" text NOT NULL,
	"subtitle" text DEFAULT '' NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"dm_notes" text DEFAULT '' NOT NULL,
	"access" jsonb DEFAULT '{"mode":"all","accounts":[]}'::jsonb NOT NULL,
	"meta" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lore_folders" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"parent_id" text,
	"name" text NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"access" jsonb DEFAULT '{"mode":"all","accounts":[]}'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "map_state_store" (
	"id" text PRIMARY KEY DEFAULT 'greyhawk' NOT NULL,
	"miles_per_hex30" integer DEFAULT 30 NOT NULL,
	"party_pos" jsonb NOT NULL,
	"markers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"routes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"regions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "party_store" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"party_name" text DEFAULT 'Отряд Серого Ястреба' NOT NULL,
	"coins" jsonb NOT NULL,
	"inventory" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"chronicle" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"account_id" text,
	"role" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "world_settings" (
	"id" text PRIMARY KEY DEFAULT 'default' NOT NULL,
	"world_seed" integer DEFAULT 591 NOT NULL,
	"current_minute" integer NOT NULL,
	"extra_seconds" integer DEFAULT 0 NOT NULL,
	"sync_round_time" boolean DEFAULT true NOT NULL,
	"active_region_id" text DEFAULT 'temperate' NOT NULL,
	"weather_regions" jsonb NOT NULL,
	"weather_overrides" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"calendar_notes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"custom_phrases" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "character_sheets" ADD CONSTRAINT "character_sheets_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_username_lower_uidx" ON "accounts" USING btree ("username_lower");--> statement-breakpoint
CREATE INDEX "sheets_account_idx" ON "character_sheets" USING btree ("account_id");--> statement-breakpoint
CREATE INDEX "monsters_folder_idx" ON "compendium_monsters" USING btree ("folder");--> statement-breakpoint
CREATE INDEX "monsters_name_idx" ON "compendium_monsters" USING btree ("name");--> statement-breakpoint
CREATE INDEX "spells_level_idx" ON "compendium_spells" USING btree ("level");--> statement-breakpoint
CREATE INDEX "spells_name_idx" ON "compendium_spells" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_token_hash_uidx" ON "sessions" USING btree ("token_hash");